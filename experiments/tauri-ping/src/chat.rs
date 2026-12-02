use std::{
    io::{BufRead, BufReader},
    process::{Child, Command, Stdio},
    sync::Mutex,
};
use tauri::{webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

#[derive(Default)]
pub struct Backend(Mutex<Option<(Child, String, String)>>);

impl Backend {
    pub fn stop(&self) {
        if let Ok(mut state) = self.0.lock() {
            if let Some((mut child, _, _)) = state.take() {
                drop(child.stdin.take());
                std::thread::spawn(move || { let _ = child.wait(); });
            }
        }
    }
}

pub fn launch(app: tauri::AppHandle) -> Result<(), String> {
    let state = app.state::<Backend>();
    let mut hold = state.0.lock().map_err(|_| "Адаптер занят")?;
    if hold.as_mut().is_some_and(|(child, _, _)| !matches!(child.try_wait(), Ok(None))) {
        *hold = None;
    }
    if hold.is_none() {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let mut child = Command::new("/bin/bash")
            .arg(exe.parent().unwrap().join("../Resources/start-chat.sh"))
            .stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
        let mut line = String::new();
        let handshake = BufReader::new(child.stdout.take().unwrap()).read_line(&mut line);
        let parsed = handshake.ok().and_then(|_| serde_json::from_str::<serde_json::Value>(&line).ok());
        let port = parsed.as_ref().and_then(|v| v["port"].as_u64()).filter(|&p| p > 0 && p <= 65535);
        let token = parsed.as_ref().and_then(|v| v["token"].as_str())
            .filter(|t| t.len() == 64 && t.bytes().all(|c| c.is_ascii_hexdigit()));
        let (Some(port), Some(token)) = (port, token) else {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Не удалось запустить локальный Pi. Проверьте, не открыт ли уже Egorov Chat Tauri.".into());
        };
        *hold = Some((child, format!("http://127.0.0.1:{port}"), token.into()));
    }
    let (_, origin, token) = hold.as_ref().unwrap();
    let url: tauri::Url = format!("{origin}/c/new").parse().map_err(|_| "Адрес чата")?;
    let test = std::env::var_os("EGOROV_LAB_TEST").is_some();
    let script = include_str!("../chat-init.js")
        .replace("__ORIGIN__", &format!("\"{origin}\""))
        .replace("__TOKEN__", &format!("\"{token}\""))
        .replace("__LINK_SMOKE__", if test { "true" } else { "false" });
    let expected = url.origin();
    // Give the local chat only the window actions it needs; never native shell/filesystem APIs.
    let cap = tauri::ipc::CapabilityBuilder::new(format!("chat-chrome-{}", url.port().unwrap()))
        .local(false).window("chat").remote(format!("{origin}/*"))
        .permission("core:window:allow-start-dragging").permission("core:window:allow-toggle-maximize")
        .permission("core:event:allow-listen").permission("core:event:allow-unlisten")
        .permission("allow-open-pet").permission("allow-return-pet").permission("allow-set-pet-shortcut").permission("allow-configure-pet");
    let cap = if test { cap.permission("core:window:allow-close").permission("allow-test-pet-shortcut").permission("allow-test-pet-state") } else { cap };
    app.add_capability(cap).map_err(|e| e.to_string())?;
    let builder = WebviewWindowBuilder::new(&app, "chat", WebviewUrl::External(url))
        .title("Egorov Chat").title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true)
        .traffic_light_position(tauri::LogicalPosition::new(17., 32.)).inner_size(1400., 900.)
        .min_inner_size(900., 600.).on_navigation(move |u| u.origin() == expected)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .initialization_script(&script);
    let builder = if test {
        builder.initialization_script(include_str!("../chat-smoke.js")).position(-12000., -12000.).focused(false)
    } else { builder };
    let win = builder.build().map_err(|e| e.to_string())?;
    let w = win.clone();
    win.on_window_event(move |event| match event {
        WindowEvent::Focused(true) | WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
            crate::chrome::settle(&w);
        }
        WindowEvent::CloseRequested { api, .. } => {
            // The red button hides the chat and keeps any active answers running. Dock reopens it.
            api.prevent_close();
            let _ = w.hide();
            if test {
                if let Some(home) = std::env::var_os("HOME") {
                    let mut labels: Vec<_> = w.app_handle().webview_windows().into_keys().collect();
                    labels.sort();
                    let data = serde_json::json!({"labels": labels, "visible": w.is_visible().unwrap_or(true)});
                    let _ = std::fs::write(std::path::PathBuf::from(home).join("close-smoke.json"), data.to_string());
                }
            }
        }
        _ => {}
    });
    win.show().map_err(|e| e.to_string())?;
    crate::chrome::settle(&win);
    Ok(())
}
