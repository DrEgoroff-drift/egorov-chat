// Carbon registers a named hot key without listening to general keyboard events or asking for Accessibility.
use std::{ffi::c_void, mem::size_of, ptr::null_mut, sync::{mpsc, Mutex}};
use tauri::{Emitter, Manager, WebviewWindow};

type Ref = *mut c_void;
const KEYBOARD: u32 = u32::from_be_bytes(*b"keyb");
const PRESSED: u32 = 5;
const DIRECT_OBJECT: u32 = u32::from_be_bytes(*b"----");
const HOTKEY_TYPE: u32 = u32::from_be_bytes(*b"hkid");
const NOT_HANDLED: i32 = -9874;

#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(C)]
struct KeyId { signature: u32, id: u32 }
const PING: KeyId = KeyId { signature:u32::from_be_bytes(*b"egpg"), id:1 };
#[repr(C)]
struct EventType { class: u32, kind: u32 }

#[link(name = "Carbon", kind = "framework")]
extern "C" {
    fn GetApplicationEventTarget() -> Ref;
    fn InstallEventHandler(target: Ref, handler: extern "C" fn(Ref, Ref, Ref) -> i32, count: usize, types: *const EventType, data: Ref, handler_ref: *mut Ref) -> i32;
    fn RemoveEventHandler(handler: Ref) -> i32;
    fn RegisterEventHotKey(code: u32, modifiers: u32, id: KeyId, target: Ref, options: u32, hotkey: *mut Ref) -> i32;
    fn UnregisterEventHotKey(hotkey: Ref) -> i32;
    fn GetEventParameter(event: Ref, name: u32, desired_type: u32, actual_type: *mut u32, size: usize, actual_size: *mut usize, data: Ref) -> i32;
    fn CreateEvent(allocator: Ref, class: u32, kind: u32, when: f64, attributes: u32, event: *mut Ref) -> i32;
    fn SetEventParameter(event: Ref, name: u32, kind: u32, size: usize, data: *const c_void) -> i32;
    fn SendEventToEventTarget(event: Ref, target: Ref) -> i32;
    fn ReleaseEvent(event: Ref);
}

// Access to these handles and the callback is restricted to the main thread.
struct Registration { handler: usize, key: usize, app: usize }
#[derive(Default)]
pub struct PetHotkey(Mutex<Option<Registration>>);

extern "C" fn pressed(_: Ref, event: Ref, data: Ref) -> i32 {
    let mut id = KeyId { signature:0, id:0 };
    let status = unsafe { GetEventParameter(event, DIRECT_OBJECT, HOTKEY_TYPE, null_mut(), size_of::<KeyId>(), null_mut(), (&mut id as *mut KeyId).cast()) };
    if status != 0 || id != PING || data.is_null() { return NOT_HANDLED; }
    let app = unsafe { &*data.cast::<tauri::AppHandle>() };
    if !app.state::<crate::pet::Lens>().enabled() { return NOT_HANDLED; }
    if let Some(ping) = app.get_webview_window("ping") {
        if ping.is_visible().unwrap_or(false) { let _ = ping.hide(); }
        else { let _ = ping.show(); let _ = ping.set_focus(); }
    } else if let Some(chat) = app.get_webview_window("chat") {
        let _ = chat.show();
        let _ = chat.unminimize();
        let _ = chat.set_focus();
        let _ = app.emit_to("chat", "egorov-pet-show", ());
    }
    0
}

fn register(app: &tauri::AppHandle) -> bool {
    let state = app.state::<PetHotkey>();
    let Ok(mut held) = state.0.lock() else { return false; };
    if held.is_some() { return true; }
    let data = Box::into_raw(Box::new(app.clone()));
    let mut handler = null_mut();
    let mut key = null_mut();
    let event = EventType { class:KEYBOARD, kind:PRESSED };
    unsafe {
        let target = GetApplicationEventTarget();
        if InstallEventHandler(target, pressed, 1, &event, data.cast(), &mut handler) != 0 {
            drop(Box::from_raw(data)); return false;
        }
        let (code, modifiers) = if std::env::var_os("EGOROV_LAB_TEST").is_some() { (0x4f, (1<<11) | (1<<9)) } else { (0x31, 1<<11) };
        if RegisterEventHotKey(code, modifiers, PING, target, 1, &mut key) != 0 {
            if RemoveEventHandler(handler) == 0 { drop(Box::from_raw(data)); }
            return false;
        }
    }
    *held = Some(Registration { handler:handler as usize, key:key as usize, app:data as usize });
    true
}

pub fn unregister(app: &tauri::AppHandle) {
    let state = app.state::<PetHotkey>();
    let Ok(mut held) = state.0.lock() else { return; };
    if let Some(entry) = held.take() {
        unsafe {
            UnregisterEventHotKey(entry.key as Ref);
            if RemoveEventHandler(entry.handler as Ref) == 0 { drop(Box::from_raw(entry.app as *mut tauri::AppHandle)); }
        }
    }
}

pub(crate) async fn main_thread<T:Send+'static>(window: WebviewWindow, action: impl FnOnce(&tauri::AppHandle)->T + Send+'static) -> Result<T,String> {
    if window.label() != "chat" { return Err("Недоступно".into()); }
    let (send, recv) = mpsc::sync_channel(1);
    let app = window.app_handle().clone();
    window.run_on_main_thread(move || { let _ = send.send(action(&app)); }).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || recv.recv_timeout(std::time::Duration::from_secs(4)))
        .await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn configure_pet(window: WebviewWindow, enabled: bool, shortcut:bool, character:Option<String>, calm:Option<bool>) -> Result<serde_json::Value,String> {
    main_thread(window, move |app| {
        let state=app.state::<crate::pet::Lens>(); state.set_enabled(enabled);
        if !enabled || !shortcut { unregister(app); }
        if !enabled {
            if let Some(ping)=app.get_webview_window("ping") { ping.destroy().map_err(|e|e.to_string())?; }
            let _=app.emit_to("chat","egorov-pet-location",false);
        }
        state.configure(app,character.as_deref(),calm)?;
        Ok(serde_json::json!({"shortcutOk":!enabled || !shortcut || register(app),"desktop":app.get_webview_window("ping").is_some()}))
    }).await?
}

#[tauri::command]
pub async fn set_pet_shortcut(window: WebviewWindow, enabled: bool) -> Result<bool,String> {
    main_thread(window, move |app| if enabled { app.state::<crate::pet::Lens>().enabled() && register(app) } else { unregister(app); true }).await
}

#[tauri::command]
pub async fn test_pet_state(window: WebviewWindow, click_return:Option<bool>) -> Result<serde_json::Value,String> {
    if std::env::var_os("EGOROV_LAB_TEST").is_none() { return Err("Недоступно".into()); }
    if click_return==Some(true) {
        if window.label()!="chat" {return Err("Недоступно".into());}
        let ping=window.app_handle().get_webview_window("ping").ok_or("Нет окна Пинга")?;
        ping.eval(r#"
            (async()=>{
              const q=s=>document.querySelector(s),assert=(ok,msg)=>{if(!ok)throw Error(msg);};
              const wait=async fn=>{for(let i=0;i<80;i++){if(fn())return;await new Promise(r=>setTimeout(r,25));}throw Error('Native menu did not respond');};
              await wait(()=>q('#pet')?.onclick&&q('#trick-list button'));
              const pet=q('#pet'),menu=q('#menu'),list=q('#trick-list');
              assert(menu.hidden&&pet.getAttribute('aria-expanded')==='false','Idle window shows controls');
              pet.click();assert(!menu.hidden&&q('#actions').hidden===false&&q('#tail').hidden,'Wrong menu actions for owl');
              q('#tricks').click();assert(!list.hidden&&q('#actions').hidden&&list.scrollHeight>list.clientHeight,'Trick list must scroll');
              assert(list.firstElementChild.getBoundingClientRect().height<=27,'Trick row is too large');
              q('#back').click();assert(list.hidden&&!q('#actions').hidden,'Back did not restore actions');
              window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));assert(menu.hidden,'Escape did not dismiss menu');
              pet.click();q('#size').click();await wait(()=>innerWidth===182&&innerHeight===138&&menu.hidden);
              pet.click();assert(q('#size').textContent==='Увеличить'&&menu.getBoundingClientRect().bottom<=innerHeight-8,'Compact window clipped the menu');
              q('#size').click();await wait(()=>innerWidth===256&&innerHeight===192&&menu.hidden);
              pet.click();q('#dismiss').click();assert(menu.hidden,'Dismiss button did not close the menu');
              pet.click();q('#close').click();
            })().catch(console.error)
            "#).map_err(|e|e.to_string())?;
    }
    main_thread(window, |app| serde_json::json!({"enabled":app.state::<crate::pet::Lens>().enabled(),"character":app.state::<crate::pet::Lens>().character(),"window":app.get_webview_window("ping").is_some(),"shortcut":app.state::<PetHotkey>().0.lock().is_ok_and(|v|v.is_some())})).await
}

#[tauri::command]
pub async fn test_pet_shortcut(window: WebviewWindow) -> Result<bool,String> {
    if std::env::var_os("EGOROV_LAB_TEST").is_none() { return Err("Недоступно".into()); }
    main_thread(window, |app| {
        let Some(ping) = app.get_webview_window("ping") else { return false; };
        let before = ping.is_visible().unwrap_or(false);
        let mut event = null_mut();
        unsafe {
            if CreateEvent(null_mut(), KEYBOARD, PRESSED, 0., 0, &mut event) != 0 { return false; }
            let ok = SetEventParameter(event, DIRECT_OBJECT, HOTKEY_TYPE, size_of::<KeyId>(), (&PING as *const KeyId).cast()) == 0
                && SendEventToEventTarget(event, GetApplicationEventTarget()) == 0;
            ReleaseEvent(event);
            ok && before != ping.is_visible().unwrap_or(before)
        }
    }).await
}
