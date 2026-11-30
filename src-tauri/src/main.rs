// release 构建走 GUI 子系统：双击 exe 不会弹出控制台黑框，也不会被误关。
// debug 构建保留控制台，方便接调试输出。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const SNAPSHOT_KEEP: usize = 30;

/* ---------------- 防息屏 ---------------- */

#[cfg(windows)]
mod power {
    const ES_CONTINUOUS: u32 = 0x8000_0000;
    const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
    const ES_DISPLAY_REQUIRED: u32 = 0x0000_0002;

    unsafe extern "system" {
        fn SetThreadExecutionState(flags: u32) -> u32;
    }

    pub fn keep_awake(on: bool) {
        let flags = if on {
            ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED
        } else {
            ES_CONTINUOUS
        };
        unsafe {
            SetThreadExecutionState(flags);
        }
    }
}

#[cfg(not(windows))]
mod power {
    pub fn keep_awake(_on: bool) {}
}

/* ---------------- 运行时自检结果 ---------------- */

#[derive(Default)]
struct SelfCheck {
    tray: Mutex<bool>,
    hotkey: Mutex<bool>,
}

/* ---------------- 路径与落盘 ---------------- */

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn board_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("board.json"))
}

/// 每天第一次写入前，把旧文件留一份到 snapshots/，用于回滚
fn snapshot_once_per_day(dir: &Path, current: &Path, day: &str) -> Result<(), String> {
    if !current.exists() || day.is_empty() {
        return Ok(());
    }
    let snap_dir = dir.join("snapshots");
    fs::create_dir_all(&snap_dir).map_err(|e| e.to_string())?;

    let safe_day: String = day
        .chars()
        .filter(|c| c.is_ascii_digit() || *c == '-')
        .collect();
    if safe_day.is_empty() {
        return Ok(());
    }

    let target = snap_dir.join(format!("board-{safe_day}.json"));
    if !target.exists() {
        fs::copy(current, &target).map_err(|e| e.to_string())?;
        prune_snapshots(&snap_dir);
    }
    Ok(())
}

fn prune_snapshots(snap_dir: &Path) {
    let Ok(entries) = fs::read_dir(snap_dir) else {
        return;
    };
    let mut files: Vec<PathBuf> = entries
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.extension().map(|x| x == "json").unwrap_or(false))
        .collect();
    if files.len() <= SNAPSHOT_KEEP {
        return;
    }
    files.sort();
    let drop_count = files.len() - SNAPSHOT_KEEP;
    for p in files.into_iter().take(drop_count) {
        let _ = fs::remove_file(p);
    }
}

#[derive(Serialize)]
struct Snapshot {
    name: String,
    size: u64,
    mtime: u64,
}

/* ---------------- 命令 ---------------- */

#[tauri::command]
fn load_state(app: AppHandle) -> Result<Option<String>, String> {
    let file = board_file(&app)?;
    match fs::read_to_string(&file) {
        Ok(s) if !s.trim().is_empty() => Ok(Some(s)),
        Ok(_) => Ok(None),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn save_state(app: AppHandle, payload: String, day: String) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(&payload)
        .map_err(|e| format!("数据格式不对：{e}"))?;

    let dir = data_dir(&app)?;
    let file = dir.join("board.json");
    let tmp = dir.join("board.json.tmp");

    snapshot_once_per_day(&dir, &file, &day)?;

    fs::write(&tmp, payload.as_bytes()).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &file).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn list_snapshots(app: AppHandle) -> Result<Vec<Snapshot>, String> {
    let dir = data_dir(&app)?.join("snapshots");
    if !dir.exists() {
        return Ok(vec![]);
    }
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(&dir) {
        for e in entries.flatten() {
            let path = e.path();
            if path.extension().map(|x| x == "json").unwrap_or(false) {
                let meta = match e.metadata() {
                    Ok(m) => m,
                    Err(_) => continue,
                };
                let mtime = meta
                    .modified()
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| d.as_secs())
                    .unwrap_or(0);
                out.push(Snapshot {
                    name: path
                        .file_name()
                        .map(|n| n.to_string_lossy().into_owned())
                        .unwrap_or_default(),
                    size: meta.len(),
                    mtime,
                });
            }
        }
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out.reverse();
    Ok(out)
}

#[tauri::command]
fn read_snapshot(app: AppHandle, name: String) -> Result<String, String> {
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err("非法文件名".into());
    }
    let path = data_dir(&app)?.join("snapshots").join(name);
    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_data_dir(app: AppHandle) -> Result<String, String> {
    let dir = data_dir(&app)?;
    let shown = dir.to_string_lossy().into_owned();
    std::process::Command::new("explorer")
        .arg(&dir)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(shown)
}

#[tauri::command]
fn data_path(app: AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.to_string_lossy().into_owned())
}

#[tauri::command]
fn set_awake(on: bool) {
    power::keep_awake(on);
}

#[tauri::command]
fn set_fullscreen(app: AppHandle, on: bool) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        w.set_fullscreen(on).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn set_autostart(app: AppHandle, on: bool) -> Result<bool, String> {
    let al = app.autolaunch();
    let r = if on { al.enable() } else { al.disable() };
    r.map_err(|e| e.to_string())?;
    al.is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
fn autostart_enabled(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn app_info(app: AppHandle) -> serde_json::Value {
    let check = app.state::<SelfCheck>();
    serde_json::json!({
        "version": app.package_info().version.to_string(),
        "tauri": tauri::VERSION,
        "dataDir": data_dir(&app).map(|p| p.to_string_lossy().into_owned()).unwrap_or_default(),
        "tray": *check.tray.lock().unwrap(),
        "hotkey": *check.hotkey.lock().unwrap(),
        "autostart": app.autolaunch().is_enabled().unwrap_or(false),
    })
}

/* ---------------- 启动 ---------------- */

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(SelfCheck::default())
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            list_snapshots,
            read_snapshot,
            open_data_dir,
            data_path,
            set_awake,
            set_fullscreen,
            set_autostart,
            autostart_enabled,
            app_info
        ])
        .setup(|app| {
            let handle = app.handle().clone();

            /* 托盘 */
            let show = MenuItem::with_id(app, "show", "显示作业板", true, None::<&str>)?;
            let board = MenuItem::with_id(app, "board", "全屏展示", true, None::<&str>)?;
            let folder = MenuItem::with_id(app, "folder", "打开数据目录", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let auto_on = handle.autolaunch().is_enabled().unwrap_or(false);
            let autostart =
                CheckMenuItem::with_id(app, "autostart", "开机自启", true, auto_on, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&show, &board, &sep, &folder, &autostart, &sep, &quit],
            )?;

            let mut builder = TrayIconBuilder::with_id("main")
                .tooltip("班级作业板")
                .menu(&menu)
                .show_menu_on_left_click(false);

            if let Some(icon) = app.default_window_icon().cloned() {
                builder = builder.icon(icon);
            }

            let tray_ok = builder
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "quit" => {
                        power::keep_awake(false);
                        app.exit(0);
                    }
                    "show" => reveal(app, false),
                    "board" => reveal(app, true),
                    "folder" => {
                        let _ = open_data_dir(app.clone());
                    }
                    "autostart" => {
                        let al = app.autolaunch();
                        let now = al.is_enabled().unwrap_or(false);
                        let _ = if now { al.disable() } else { al.enable() };
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        reveal(tray.app_handle(), false);
                    }
                })
                .build(app)
                .is_ok();

            *app.state::<SelfCheck>().tray.lock().unwrap() = tray_ok;

            /* 全局热键 Ctrl+Alt+H */
            let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyH);
            let hotkey_ok = handle
                .global_shortcut()
                .on_shortcut(shortcut, move |app, _s, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        reveal(app, false);
                    }
                })
                .is_ok();
            *app.state::<SelfCheck>().hotkey.lock().unwrap() = hotkey_ok;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // 关窗不退出，缩回托盘
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("启动失败");
}

fn reveal(app: &AppHandle, fullscreen: bool) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = w.set_fullscreen(fullscreen);
    }
}
