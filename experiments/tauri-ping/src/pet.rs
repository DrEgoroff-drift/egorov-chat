use objc2_app_kit::NSWindow;
use std::{ffi::c_void, ptr, process::Command, sync::{Mutex, atomic::{AtomicBool, AtomicU64, Ordering}}, time::Instant};
use tauri::{Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

#[derive(Clone, Copy)]
#[repr(C)]
struct Point { x: f64, y: f64 }

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventCreate(source: *const c_void) -> *const c_void;
    fn CGEventGetLocation(event: *const c_void) -> Point;
}
#[link(name = "CoreFoundation", kind = "framework")]
extern "C" { fn CFRelease(value: *const c_void); }

fn quartz_cursor() -> Option<Point> {
    unsafe {
        let event = CGEventCreate(ptr::null());
        if event.is_null() { return None; }
        let point = CGEventGetLocation(event);
        CFRelease(event);
        Some(point)
    }
}

struct Drag { at: Instant, point: Point, dx: f64, dy: f64, capture: bool }
const PET_SIZE: (f64, f64) = (256., 192.);
const PET_COMPACT_SIZE: (f64, f64) = (182., 138.);
fn pet_size(compact: bool) -> (f64, f64) { if compact { PET_COMPACT_SIZE } else { PET_SIZE } }
#[derive(Clone, Copy, PartialEq, Eq)]
struct PetConfig { character: &'static str, calm: bool }
impl Default for PetConfig { fn default() -> Self { Self { character: "dolphin", calm: false } } }
impl PetConfig {
    fn script(self) -> String {
        format!("window.__EGOROV_PET__={{character:'{}',calm:{}}};window.egorovSetPet?.(window.__EGOROV_PET__);", self.character, self.calm)
    }
}
#[derive(Default)]
pub struct Lens { drag: Mutex<Option<Drag>>, capturing: AtomicBool, enabled:AtomicBool, compact:AtomicBool, epoch:AtomicU64, config:Mutex<PetConfig> }
impl Lens {
    pub fn enabled(&self)->bool { self.enabled.load(Ordering::Acquire) }
    pub fn set_enabled(&self,on:bool) { self.enabled.store(on,Ordering::Release); if !on { self.cancel_capture(); } }
    fn cancel_capture(&self) { self.epoch.fetch_add(1,Ordering::AcqRel); if let Ok(mut drag)=self.drag.lock(){drag.take();} }
    pub fn configure(&self, app: &tauri::AppHandle, character: Option<&str>, calm: Option<bool>) -> Result<(),String> {
        let mut config=self.config.lock().map_err(|_| "Настройки питомца недоступны")?;
        let next=PetConfig { character:match character {
            Some("mermaid")=>"mermaid",Some("kitsune")=>"kitsune",Some("owl")=>"owl",Some("hedgehog")=>"hedgehog",Some("dolphin")=>"dolphin",_=>config.character,
        }, calm:calm.unwrap_or(config.calm) };
        if *config!=next {
            if config.character!=next.character { self.cancel_capture(); }
            *config=next;
            if let Some(ping)=app.get_webview_window("ping") { ping.eval(&next.script()).map_err(|e|e.to_string())?; }
        }
        Ok(())
    }
    pub fn character(&self) -> &'static str { self.config.lock().map(|c|c.character).unwrap_or("dolphin") }
}

pub fn window(app: &tauri::AppHandle, headless: bool) -> tauri::Result<WebviewWindow> {
    let state=app.state::<Lens>();
    let mut script=state.config.lock().map(|c|c.script()).unwrap_or_default();
    if std::env::var_os("EGOROV_LAB_SMOKE").is_some() { script.push_str("window.__EGOROV_PET_SMOKE__=true;"); }
    let compact=state.compact.load(Ordering::Acquire);
    if compact { script.push_str("window.__EGOROV_PET_COMPACT__=true;"); }
    let (w,h)=pet_size(compact);
    let builder = WebviewWindowBuilder::new(app, "ping", WebviewUrl::App("ping.html".into()))
        .initialization_script(&script).title("Питомец · Egorov Chat").inner_size(w,h).transparent(true)
        .decorations(false).shadow(false).resizable(false).always_on_top(true).focused(false);
    if headless { builder.position(-12000., -12000.).build() } else { builder.build() }
}

#[tauri::command]
pub async fn open_pet(window: WebviewWindow) -> Result<(), String> {
    crate::hotkey::main_thread(window, |app| {
        if !app.state::<Lens>().enabled() {return Err("Питомец выключен в настройках".into());}
        if let Some(ping) = app.get_webview_window("ping") {
            ping.show().map_err(|e| e.to_string())?;
        } else {
            self::window(app, std::env::var_os("EGOROV_LAB_TEST").is_some()).map_err(|e| e.to_string())?;
        }
        app.emit_to("chat","egorov-pet-location",true).map_err(|e|e.to_string())
    }).await?
}

#[tauri::command]
pub fn return_pet(window: WebviewWindow) -> Result<(),String> {
    if window.label()!="chat" {return Err("Недоступно".into());}
    if let Some(ping)=window.app_handle().get_webview_window("ping"){ping.destroy().map_err(|e|e.to_string())?;}
    window.app_handle().emit_to("chat","egorov-pet-location",false).map_err(|e|e.to_string())
}

#[tauri::command]
pub fn close_pet(window: WebviewWindow) -> Result<(),String> {
    if window.label()!="ping" {return Err("Недоступно".into());}
    let app=window.app_handle().clone();
    window.destroy().map_err(|e|e.to_string())?;
    if let Some(chat)=app.get_webview_window("chat") {let _=chat.show();let _=chat.unminimize();let _=chat.set_focus();}
    app.emit_to("chat","egorov-pet-location",false).map_err(|e|e.to_string())
}

#[tauri::command]
pub fn resize_pet(window: WebviewWindow, compact: bool) -> Result<(), String> {
    if window.label() != "ping" { return Err("Недоступно".into()); }
    let (w,h)=pet_size(compact);
    window.set_size(LogicalSize::new(w,h)).map_err(|e|e.to_string())?;
    window.state::<Lens>().compact.store(compact,Ordering::Release);
    if let (Ok(Some(monitor)),Ok(pos))=(window.current_monitor(),window.outer_position()) {
        let area=monitor.work_area();
        let right=area.position.x+(area.size.width as i32-(w*monitor.scale_factor()).ceil() as i32).max(0);
        let bottom=area.position.y+(area.size.height as i32-(h*monitor.scale_factor()).ceil() as i32).max(0);
        // Keep the window on its current display, but leave the headless probe off-screen.
        if pos.x>=area.position.x&&pos.y>=area.position.y && (pos.x>right||pos.y>bottom) {
            let _=window.set_position(PhysicalPosition::new(pos.x.min(right),pos.y.min(bottom)));
        }
    }
    Ok(())
}

#[tauri::command]
pub fn arm_pet_lens(window: WebviewWindow, capture: bool) -> Result<(), String> {
    if window.label() != "ping" { return Err("Недоступно".into()); }
    let state=window.state::<Lens>();
    if !state.enabled() { return Err("Питомец выключен".into()); }
    if capture && state.character()!="dolphin" { return Err("Снимок окна доступен только у Пинга".into()); }
    let point = quartz_cursor().ok_or("Не найдена позиция курсора")?;
    let position = window.outer_position().map_err(|e| e.to_string())?;
    let cursor = window.cursor_position().map_err(|e| e.to_string())?;
    *window.state::<Lens>().drag.lock().map_err(|_| "Объектив занят")? = Some(Drag {
        at: Instant::now(), point, dx: cursor.x - f64::from(position.x), dy: cursor.y - f64::from(position.y), capture,
    });
    Ok(())
}

#[tauri::command]
pub fn move_pet_lens(window: WebviewWindow) {
    if window.label() != "ping" { return; }
    if let Ok(drag) = window.state::<Lens>().drag.lock() {
        if let (Some(drag), Ok(cursor)) = (drag.as_ref(), window.cursor_position()) {
            let _ = window.set_position(PhysicalPosition::new((cursor.x - drag.dx) as i32, (cursor.y - drag.dy) as i32));
        }
    }
}

#[tauri::command]
pub fn drop_pet_lens(window: WebviewWindow, cancelled: bool) -> Result<(), String> {
    if window.label() != "ping" { return Err("Недоступно".into()); }
    let state = window.state::<Lens>();
    let Some(drag) = state.drag.lock().map_err(|_| "Объектив занят")?.take() else { return Ok(()); };
    if !drag.capture || cancelled || !state.enabled() || state.character()!="dolphin" { return Ok(()); }
    let point = quartz_cursor().ok_or("Не найдена позиция курсора")?;
    if drag.at.elapsed().as_secs() > 90 || (drag.point.x - point.x).hypot(drag.point.y - point.y) < 8. {
        return Ok(());
    }
    let raw = window.ns_window().map_err(|e| e.to_string())?;
    let skip = unsafe { &*raw.cast::<NSWindow>() }.windowNumber();
    if skip <= 0 { return Err("Не удалось исключить окно Пинга".into()); }
    if state.capturing.swap(true, Ordering::AcqRel) { return Err("Объектив уже снимает окно".into()); }
    let epoch=state.epoch.load(Ordering::Acquire);
    let app = window.app_handle().clone();
    std::thread::spawn(move || {
        let result = capture(point, skip).unwrap_or_else(|error| serde_json::json!({"error": error}));
        let state=app.state::<Lens>();state.capturing.store(false, Ordering::Release);
        if !state.enabled() || state.epoch.load(Ordering::Acquire)!=epoch {return;}
        if let Some(chat) = app.get_webview_window("chat") {
            let _ = chat.show(); let _ = chat.unminimize(); let _ = chat.set_focus();
            let _ = app.emit_to("chat", "egorov-pet-shot", result);
        }
    });
    Ok(())
}

fn capture(point: Point, skip: isize) -> Result<serde_json::Value, String> {
    let helper = std::env::current_exe().map_err(|e| e.to_string())?.parent().unwrap().join("../Resources/ping-window-shot");
    let output = Command::new(helper).args([point.x.to_string(), point.y.to_string(), skip.to_string()])
        .output().map_err(|_| "Не удалось запустить захват окна")?;
    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        return Err(if error.is_empty() { "Не удалось получить кадр окна".into() } else { error });
    }
    let data: serde_json::Value = serde_json::from_slice(&output.stdout).map_err(|_| "Некорректный снимок окна")?;
    if data["mimeType"].as_str() != Some("image/jpeg") || !data["data"].as_str().is_some_and(|s| s.len() < 4_700_000 && s.starts_with("/9j/")) {
        return Err("Некорректный снимок окна".into());
    }
    Ok(data)
}
