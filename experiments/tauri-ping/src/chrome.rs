// NSWindow traffic lights are genuine AppKit controls. Wry's inset is an inset of the
// titlebar *container*, not the top of the button; AppKit may lay it out again after zoom.
use objc2_app_kit::{NSWindow,NSWindowButton as Button,NSWindowStyleMask as Mask,NSWindowTitleVisibility};
use std::sync::atomic::{AtomicBool,Ordering};
static PENDING:AtomicBool=AtomicBool::new(false);
pub fn settle(win:&tauri::WebviewWindow){if PENDING.swap(true,Ordering::AcqRel){return;}let win=win.clone();std::thread::spawn(move||{
 std::thread::sleep(std::time::Duration::from_millis(150));let w=win.clone();let res=win.run_on_main_thread(move||{
 PENDING.store(false,Ordering::Release);let Ok(raw)=w.ns_window() else{return};let ns=unsafe{&*raw.cast::<NSWindow>()};if ns.styleMask().contains(Mask::FullScreen){return;}
 let Some(close)=ns.standardWindowButton(Button::CloseButton) else{return};let current=close.convertRect_toView(close.bounds(),None);let height=ns.frame().size.height;let (dx,dy)=(17.-current.origin.x,height-14.-current.size.height-current.origin.y);
 for kind in [Button::CloseButton,Button::MiniaturizeButton,Button::ZoomButton]{if let Some(b)=ns.standardWindowButton(kind){if let Some(parent)=unsafe{b.superview()}{let mut rect=b.convertRect_toView(b.bounds(),None);rect.origin.x+=dx;rect.origin.y+=dy;b.setFrameOrigin(parent.convertRect_fromView(rect,None).origin);}}}
 if std::env::var_os("EGOROV_LAB_TEST").is_some(){let r=close.convertRect_toView(close.bounds(),None);let data=serde_json::json!({"overlay":ns.styleMask().contains(Mask::FullSizeContentView),"hiddenTitle":ns.titleVisibility()==NSWindowTitleVisibility::Hidden,"x":r.origin.x,"y":height-r.origin.y-r.size.height,"buttonWidth":r.size.width});if let Some(home)=std::env::var_os("HOME"){let _=std::fs::write(std::path::PathBuf::from(home).join("chrome-smoke.json"),data.to_string());}}
 });if res.is_err(){PENDING.store(false,Ordering::Release);}
});}
