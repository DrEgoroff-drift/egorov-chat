mod chat;
mod chrome;
mod hotkey;
mod pet;

use std::{process::Command, thread};
use tauri::{Manager, RunEvent};

#[tauri::command]
fn ping_ready(
    window: tauri::WebviewWindow,
    frames: u32,
    character: String,
    alpha: bool,
    visible_pixels: u32,
    transparent_pixels: u32,
) {
    if window.label() != "ping" || std::env::var_os("EGOROV_LAB_SMOKE").is_none() {
        return;
    }
    let topmost = window.is_always_on_top().unwrap_or(false);
    let decorated = window.is_decorated().unwrap_or(true);
    let expected = window.state::<pet::Lens>().character();
    let ok = character == expected && frames >= 3 && alpha && visible_pixels > 100 && transparent_pixels > 100 && topmost && !decorated;
    println!("PING character={character} frames={frames} alpha={alpha} visible_pixels={visible_pixels} transparent_pixels={transparent_pixels} topmost={topmost} decorated={decorated} valid={ok}");
    window.app_handle().exit(if ok { 0 } else { 1 });
}

fn run_probe() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let script = exe.parent().unwrap().join("../Resources/probe.sh");
    let out = Command::new("/bin/bash")
        .env_clear().env("PATH", "/usr/bin:/bin").arg(script).output()
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err("Не удалось проверить встроенный Pi".into());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn startup_error(app: tauri::AppHandle, error: &str) {
    eprintln!("{error}");
    if std::env::var_os("EGOROV_LAB_TEST").is_none() {
        let _ = Command::new("/usr/bin/osascript")
            .arg("-e")
            .arg("on run argv\n display alert \"Не удалось открыть Egorov Chat\" message (item 1 of argv) as critical\nend run")
            .arg(error)
            .status();
    }
    app.exit(1);
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--probe-pi") {
        match run_probe() {
            Ok(s) => println!("{s}"),
            Err(e) => { eprintln!("{e}"); std::process::exit(1); }
        }
        return;
    }
    tauri::Builder::default()
        .manage(chat::Backend::default())
        .manage(pet::Lens::default())
        .manage(hotkey::PetHotkey::default())
        .invoke_handler(tauri::generate_handler![ping_ready, pet::resize_pet, pet::open_pet, pet::return_pet, pet::close_pet, pet::arm_pet_lens, pet::move_pet_lens, pet::drop_pet_lens, hotkey::configure_pet, hotkey::set_pet_shortcut, hotkey::test_pet_shortcut, hotkey::test_pet_state])
        .setup(|app| {
            if std::env::var_os("EGOROV_LAB_SMOKE").is_some() {
                let character=std::env::var("EGOROV_LAB_CHARACTER").ok();
                app.state::<pet::Lens>().configure(app.handle(),character.as_deref(),None).map_err(std::io::Error::other)?;
                pet::window(app.handle(), true)?;
            } else {
                let h = app.handle().clone();
                thread::spawn(move || {
                    if let Err(error) = chat::launch(h.clone()) {
                        startup_error(h, &error);
                    }
                });
            }
            Ok(())
        })
        .build(tauri::generate_context!()).expect("Egorov Chat")
        .run(|app, event| match event {
            RunEvent::Exit => { hotkey::unregister(app); app.state::<chat::Backend>().stop(); },
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => {
                if let Some(chat) = app.get_webview_window("chat") {
                    let _ = chat.show();
                    let _ = chat.unminimize();
                    let _ = chat.set_focus();
                }
            }
            _ => {}
        });
}
