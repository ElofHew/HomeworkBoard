// release 构建走 GUI 子系统：双击 exe 不会弹出控制台黑框，也不会被误关。
// debug 构建保留控制台，方便接调试输出。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
#[cfg(windows)]
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_3, ICoreWebView2TrySuspendCompletedHandler,
};
#[cfg(windows)]
use windows_core::Interface;
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const SNAPSHOT_KEEP: usize = 30;

/// 快照保留天数：读 app.json 里的 snapshotKeep（7 / 14 / 30），读不到就用默认 30
fn snapshot_keep(dir: &Path) -> usize {
    let v = read_json(&dir.join("app.json"))
        .and_then(|c| {
            c.get("settings")
                .and_then(|s| s.get("snapshotKeep"))
                .and_then(|x| x.as_u64())
        })
        .unwrap_or(SNAPSHOT_KEEP as u64) as usize;
    v.clamp(1, 365)
}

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

/// 数据结构版本：读到的版本号对不上就当没有数据，不猜也不迁
const SCHEMA: u64 = 2;

/// 背景图最多留 30 张
const BG_KEEP: usize = 30;

#[derive(Default)]
struct SelfCheck {
    tray: Mutex<bool>,
    hotkey: Mutex<bool>,
}

/* ---------------- WebView2 挂起 / 恢复 ---------------- */

#[cfg(windows)]
fn suspend_webview(w: &tauri::WebviewWindow) {
    let _ = w.with_webview(|pw| {
        let controller = pw.controller();
        unsafe {
            if let Ok(core) = controller.CoreWebView2() {
                if let Ok(core3) = core.cast::<ICoreWebView2_3>() {
                    let _ = core3.TrySuspend(None::<&ICoreWebView2TrySuspendCompletedHandler>);
                }
            }
        }
    });
}

#[cfg(not(windows))]
fn suspend_webview(_w: &tauri::WebviewWindow) {}

#[cfg(windows)]
fn resume_webview(w: &tauri::WebviewWindow) {
    let _ = w.with_webview(|pw| {
        let controller = pw.controller();
        unsafe {
            if let Ok(core) = controller.CoreWebView2() {
                if let Ok(core3) = core.cast::<ICoreWebView2_3>() {
                    let _ = core3.Resume();
                }
            }
        }
    });
}

#[cfg(not(windows))]
fn resume_webview(_w: &tauri::WebviewWindow) {}

/// 隐藏后延迟挂起，留出时间让前端 pagehide/visibilitychange 把数据落盘
fn schedule_suspend(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(450));
        if let Some(w) = app.get_webview_window("main") {
            if !w.is_visible().unwrap_or(true) {
                suspend_webview(&w);
            }
        }
    });
}

/* ---------------- 路径与落盘 ---------------- */

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    // 自动化测试用独立目录，避免脚本写到用户真实数据；正常启动时该变量不存在
    if let Ok(p) = std::env::var("HW_DATA_DIR") {
        if !p.trim().is_empty() {
            let dir = PathBuf::from(p);
            fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            return Ok(dir);
        }
    }
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// 数据文件损坏时先留一份，再让前端按“全新数据”继续，避免提示说已保留却没留
fn preserve_bad_file(dir: &Path, name: &str) -> Option<String> {
    let src = dir.join(name);
    if !src.exists() {
        return None;
    }
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let mut i = 0;
    let target = loop {
        let suffix = if i == 0 { String::new() } else { format!("-{i}") };
        let p = dir.join(format!("{name}.invalid-{stamp}{suffix}"));
        if !p.exists() {
            break p;
        }
        i += 1;
    };
    fs::copy(&src, &target).ok()?;
    Some(target.to_string_lossy().into_owned())
}

/// 每天第一次写入前，把旧文件留一份到 snapshots/，用于回滚
fn snapshot_once_per_day(dir: &Path, day: &str) -> Result<(), String> {
    if day.is_empty() {
        return Ok(());
    }
    let safe = safe_day(day);
    if safe.is_empty() {
        return Ok(());
    }
    let snap_dir = dir.join("snapshots");
    fs::create_dir_all(&snap_dir).map_err(|e| e.to_string())?;
    let target = snap_dir.join(format!("board-{safe}.json"));
    if target.exists() {
        return Ok(());
    }
    let full = assemble(dir);
    write_atomic(&target, &serde_json::to_string_pretty(&full).unwrap_or_default())?;
    prune_snapshots(dir);
    Ok(())
}

/// 只留最近 N 份（每天一份，所以 N 份 ≈ N 天）；N 由设置里的保留天数决定
fn prune_snapshots(dir: &Path) {
    let snap_dir = dir.join("snapshots");
    let Ok(entries) = fs::read_dir(&snap_dir) else {
        return;
    };
    let keep = snapshot_keep(dir);
    let mut files: Vec<PathBuf> = entries
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.extension().map(|x| x == "json").unwrap_or(false))
        .collect();
    if files.len() <= keep {
        return;
    }
    // 文件名是 board-YYYY-MM-DD.json，字典序就是时间顺序
    files.sort();
    let drop_count = files.len() - keep;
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

/* ---------------- 存储：配置与按天数据分文件 ---------------- */

/// 设置、最近用过的句子、schema 版本都放在这一个文件里
fn app_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("app.json"))
}

fn safe_day(day: &str) -> String {
    day.chars()
        .filter(|c| c.is_ascii_digit() || *c == '-')
        .collect()
}

fn read_json(path: &Path) -> Option<serde_json::Value> {
    let text = fs::read_to_string(path).ok()?;
    if text.trim().is_empty() {
        return None;
    }
    serde_json::from_str(&text).ok()
}

fn write_atomic(path: &Path, payload: &str) -> Result<(), String> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, payload.as_bytes()).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}

/// 校验后统一整理成好看点的 JSON，方便直接打开文件看
fn pretty(payload: &str) -> Result<String, String> {
    let v: serde_json::Value = serde_json::from_str(payload)
        .map_err(|e| format!("数据格式不对：{e}"))?;
    Ok(serde_json::to_string_pretty(&v).unwrap_or_else(|_| payload.to_string()))
}

/// 按天数据的两个集合：作业在 days，早读在 reads；别的值一律当 days
fn kind_sub(kind: Option<&str>) -> &'static str {
    match kind {
        Some("reads") => "reads",
        _ => "days",
    }
}

/// 把某个按天子目录读成一个 { 日期: 数据 } 对象
fn read_day_dir(dir: &Path) -> serde_json::Value {
    let mut map = serde_json::Map::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for e in entries.flatten() {
            let path = e.path();
            if path.extension().map(|x| x == "json").unwrap_or(false) {
                let name = path.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                if let Some(v) = read_json(&path) {
                    map.insert(name, v);
                }
            }
        }
    }
    serde_json::Value::Object(map)
}

/// 把 JSON 里的 { 日期: 数据 } 写进暂存目录的某个按天子目录
fn write_day_map(staging: &Path, sub: &str, src: Option<&serde_json::Value>) -> Result<(), String> {
    let Some(map) = src.and_then(|d| d.as_object()) else {
        return Ok(());
    };
    for (day, data) in map {
        let key = safe_day(day);
        if key.is_empty() {
            continue;
        }
        write_atomic(
            &staging.join(sub).join(format!("{key}.json")),
            &serde_json::to_string_pretty(data).unwrap_or_default(),
        )?;
    }
    Ok(())
}

/// 把 app.json + days + reads 组装成一份完整状态，快照和导出都用它
fn assemble(dir: &Path) -> serde_json::Value {
    let mut root = serde_json::Map::new();
    root.insert("schema".into(), serde_json::json!(SCHEMA));

    let app = read_json(&dir.join("app.json"));
    let (settings, recent) = match app {
        Some(v) => (
            v.get("settings").cloned().unwrap_or(serde_json::json!({})),
            v.get("recent").cloned().unwrap_or(serde_json::json!([])),
        ),
        None => (serde_json::json!({}), serde_json::json!([])),
    };
    root.insert("settings".into(), settings);
    root.insert("recent".into(), recent);
    root.insert("days".into(), read_day_dir(&dir.join("days")));
    root.insert("reads".into(), read_day_dir(&dir.join("reads")));
    serde_json::Value::Object(root)
}

#[tauri::command]
fn load_state(app: AppHandle) -> Result<serde_json::Value, String> {
    let dir = data_dir(&app)?;
    fs::create_dir_all(dir.join("days")).map_err(|e| e.to_string())?;
    fs::create_dir_all(dir.join("reads")).map_err(|e| e.to_string())?;

    let app_json = dir.join("app.json");
    let has_any = |sub: &str| {
        fs::read_dir(dir.join(sub))
            .map(|it| it.flatten().any(|e| e.path().extension().map(|x| x == "json").unwrap_or(false)))
            .unwrap_or(false)
    };
    // 只有早读、没有作业时也算「有数据」，别把老用户当成全新安装
    let has_days = has_any("days") || has_any("reads");

    if !app_json.exists() {
        // 没有设置文件时按默认关闭处理：不继承旧安装或异常退出留下的自启项
        let _ = app.autolaunch().disable();
        if !has_days {
            return Ok(serde_json::json!({ "state": null, "issue": null }));
        }
    }

    // 文件存在但读不出 / schema 不符：不要让前端当成“全新安装”静默吞掉
    if app_json.exists() {
        let issue = match fs::read_to_string(&app_json) {
            Err(e) => Some(serde_json::json!({ "kind": "read", "file": "app.json", "detail": e.to_string() })),
            Ok(text) if text.trim().is_empty() => Some(serde_json::json!({ "kind": "parse", "file": "app.json", "detail": "文件为空" })),
            Ok(text) => match serde_json::from_str::<serde_json::Value>(&text) {
                Err(e) => Some(serde_json::json!({ "kind": "parse", "file": "app.json", "detail": e.to_string() })),
                Ok(v) => {
                    let got = v.get("schema").and_then(|x| x.as_u64());
                    if got != Some(SCHEMA) {
                        Some(serde_json::json!({
                            "kind": "schema",
                            "file": "app.json",
                            "detail": format!("schema {} != {}", got.map(|x| x.to_string()).unwrap_or_else(|| "缺失".into()), SCHEMA),
                        }))
                    } else {
                        None
                    }
                }
            },
        };
        if let Some(mut issue) = issue {
            if let Some(preserved) = preserve_bad_file(&dir, "app.json") {
                if let Some(obj) = issue.as_object_mut() {
                    obj.insert("preserved".into(), serde_json::json!(preserved));
                }
            }
            return Ok(serde_json::json!({ "state": null, "issue": issue }));
        }
    }

    Ok(serde_json::json!({ "state": assemble(&dir).to_string(), "issue": null }))
}

#[tauri::command]
fn save_settings(app: AppHandle, payload: String, today: String) -> Result<(), String> {
    let payload = pretty(&payload)?;
    let dir = data_dir(&app)?;
    snapshot_once_per_day(&dir, &today)?;
    write_atomic(&app_file(&app)?, &payload)?;
    // 保留天数可能刚被改小，这里立刻按新值清一遍
    prune_snapshots(&dir);
    Ok(())
}

#[tauri::command]
fn save_day(app: AppHandle, date: String, payload: String, today: String, kind: Option<String>) -> Result<(), String> {
    let payload = pretty(&payload)?;
    let name = safe_day(&date);
    if name.is_empty() {
        return Err("日期不对".into());
    }
    let sub = kind_sub(kind.as_deref());
    let dir = data_dir(&app)?;
    fs::create_dir_all(dir.join(sub)).map_err(|e| e.to_string())?;
    snapshot_once_per_day(&dir, &today)?;
    write_atomic(&dir.join(sub).join(format!("{name}.json")), &payload)?;
    prune_snapshots(&dir);
    Ok(())
}

/// 用某份 JSON 备份覆盖当前数据；覆盖前自动导出新的备份
#[tauri::command]
fn restore_backup(app: AppHandle, name: String, today: Option<String>) -> Result<String, String> {
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err("非法文件名".into());
    }
    let dir = data_dir(&app)?;
    let path = dir.join("backups").join(&name);
    let Some(v) = read_json(&path) else {
        return Err("备份读不出来".into());
    };
    if v.get("schema").and_then(|x| x.as_u64()) != Some(SCHEMA) {
        return Err("这份备份不是本版本的格式".into());
    }
    let Some(settings) = v.get("settings") else {
        return Err("备份内容不完整".into());
    };

    let backup = export_backup(app.clone(), today).unwrap_or_default();

    let staging = dir.join("import-tmp");
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(staging.join("days")).map_err(|e| e.to_string())?;
    fs::create_dir_all(staging.join("reads")).map_err(|e| e.to_string())?;
    let payload = serde_json::json!({
        "schema": SCHEMA,
        "settings": settings.clone(),
        "recent": v.get("recent").cloned().unwrap_or(serde_json::json!([])),
    });
    write_atomic(
        &staging.join("app.json"),
        &serde_json::to_string_pretty(&payload).unwrap_or_default(),
    )?;
    write_day_map(&staging, "days", v.get("days"))?;
    write_day_map(&staging, "reads", v.get("reads"))?;
    let result = commit_staging_tree(&dir, &staging);
    let _ = fs::remove_dir_all(&staging);
    result?;
    Ok(backup)
}

/// 用某份快照覆盖当前数据；覆盖前自动导出一份备份
#[tauri::command]
fn restore_snapshot(app: AppHandle, name: String, today: Option<String>) -> Result<String, String> {
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err("非法文件名".into());
    }
    let dir = data_dir(&app)?;
    let path = dir.join("snapshots").join(&name);
    let Some(v) = read_json(&path) else {
        return Err("快照读不出来".into());
    };
    if v.get("schema").and_then(|x| x.as_u64()) != Some(SCHEMA) {
        return Err("这份快照不是本版本的格式".into());
    }
    let Some(settings) = v.get("settings") else {
        return Err("快照内容不完整".into());
    };

    let backup = export_backup(app.clone(), today).unwrap_or_default();

    // 先把快照完整写到暂存目录，全部成功后再整体换入，避免中途失败把旧数据删掉
    let staging = dir.join("import-tmp");
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(staging.join("days")).map_err(|e| e.to_string())?;
    fs::create_dir_all(staging.join("reads")).map_err(|e| e.to_string())?;
    let payload = serde_json::json!({
        "schema": SCHEMA,
        "settings": settings.clone(),
        "recent": v.get("recent").cloned().unwrap_or(serde_json::json!([])),
    });
    write_atomic(
        &staging.join("app.json"),
        &serde_json::to_string_pretty(&payload).unwrap_or_default(),
    )?;
    write_day_map(&staging, "days", v.get("days"))?;
    write_day_map(&staging, "reads", v.get("reads"))?;
    let result = commit_staging_tree(&dir, &staging);
    let _ = fs::remove_dir_all(&staging);
    result?;
    Ok(backup)
}

/* ---------------- 数据打包 / 恢复 ---------------- */

fn zip_dir(dir: &Path, out: &Path) -> Result<(), String> {
    let file = fs::File::create(out).map_err(|e| e.to_string())?;
    let mut zw = zip::ZipWriter::new(file);
    let opts: zip::write::FileOptions<'_, ()> =
        zip::write::FileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    fn walk(base: &Path, dir: &Path, zw: &mut zip::ZipWriter<fs::File>, opts: &zip::write::FileOptions<'_, ()>) -> Result<(), String> {
        for e in fs::read_dir(dir).map_err(|x| x.to_string())?.flatten() {
            let p = e.path();
            let rel = p.strip_prefix(base).map_err(|x| x.to_string())?;
            let name = rel.to_string_lossy().replace('\\', "/");
            // 导出物、旧备份、导入暂存都不进包，不然包越滚越大
            if matches!(name.as_str(), "exports" | "backups" | "import-tmp") {
                continue;
            }
            if p.is_dir() {
                zw.add_directory(format!("{name}/"), *opts).map_err(|x| x.to_string())?;
                walk(base, &p, zw, opts)?;
            } else if matches!(
                p.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase().as_str(),
                "json" | "png" | "jpg" | "jpeg" | "webp"
            ) {
                zw.start_file(name, *opts).map_err(|x| x.to_string())?;
                use std::io::Write;
                zw.write_all(&fs::read(&p).map_err(|x| x.to_string())?).map_err(|x| x.to_string())?;
            }
        }
        Ok(())
    }

    walk(dir, dir, &mut zw, &opts)?;
    zw.finish().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn export_data_zip(app: AppHandle, today: Option<String>) -> Result<String, String> {
    let dir = data_dir(&app)?;
    let stamp = safe_date_hint(today);
    let target = rfd::FileDialog::new()
        .set_file_name(format!("homework-board-{stamp}.zip"))
        .add_filter("Zip", &["zip"])
        .save_file();
    let Some(target) = target else { return Ok(String::new()) };

    let tmp = std::env::temp_dir().join(format!("homework-board-export-{}.zip", std::process::id()));
    zip_dir(&dir, &tmp)?;
    let copied = fs::copy(&tmp, &target);
    let _ = fs::remove_file(&tmp);
    copied.map_err(|e| e.to_string())?;
    Ok(target.to_string_lossy().into_owned())
}

/// 把暂存目录整体换进数据目录：先挪走旧目录，再 rename 新目录；失败按相反顺序回滚。
fn commit_staging_tree(dir: &Path, staging: &Path) -> Result<(), String> {
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let old_root = dir.join(format!(".import-old-{}-{stamp}", std::process::id()));
    fs::create_dir_all(&old_root).map_err(|e| e.to_string())?;

    let remove_path = |p: &Path| {
        if p.is_dir() {
            let _ = fs::remove_dir_all(p);
        } else if p.exists() {
            let _ = fs::remove_file(p);
        }
    };

    let mut moved: Vec<(PathBuf, Option<PathBuf>)> = Vec::new();
    let mut move_into = |from: &Path, to: &Path| -> Result<(), String> {
        let backup = old_root.join(to.file_name().ok_or("目标路径没有文件名")?);
        let had_old = to.exists();
        if had_old {
            fs::rename(to, &backup).map_err(|e| e.to_string())?;
        }
        if let Err(e) = fs::rename(from, to) {
            if had_old {
                let _ = fs::rename(&backup, to);
            }
            return Err(e.to_string());
        }
        moved.push((to.to_path_buf(), had_old.then_some(backup)));
        Ok(())
    };

    let result = (|| -> Result<(), String> {
        for sub in ["days", "reads", "backgrounds", "snapshots"] {
            let from = staging.join(sub);
            if from.exists() {
                move_into(&from, &dir.join(sub))?;
            }
        }
        let app_src = staging.join("app.json");
        if !app_src.exists() {
            return Err("数据包缺少 app.json".into());
        }
        move_into(&app_src, &dir.join("app.json"))?;
        Ok(())
    })();

    if result.is_err() {
        for (to, backup) in moved.iter().rev() {
            remove_path(to);
            if let Some(backup) = backup {
                let _ = fs::rename(backup, to);
            }
        }
        let _ = fs::remove_dir_all(&old_root);
        return result;
    }
    let _ = fs::remove_dir_all(&old_root);
    Ok(())
}

/// 把一个数据包解到数据目录：暂存、校验、整体换入；失败时旧数据保持原样。
fn apply_data_zip(dir: &Path, src: &Path) -> Result<(), String> {
    let file = fs::File::open(src).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
    let staging = dir.join("import-tmp");
    let _ = fs::remove_dir_all(&staging);
    fs::create_dir_all(&staging).map_err(|e| e.to_string())?;

    let result = (|| -> Result<(), String> {
        zip.extract(&staging).map_err(|e| e.to_string())?;
        // 只接受本版本导出的包（根目录必须有 app.json），别的 zip 一律不解
        if !staging.join("app.json").exists() {
            return Err("这个压缩包里没有 app.json，不是本版本的数据包".into());
        }
        let schema = read_json(&staging.join("app.json"))
            .and_then(|v| v.get("schema").and_then(|x| x.as_u64()));
        if schema != Some(SCHEMA) {
            return Err(format!(
                "这个包的数据版本是 {}，当前程序只认 {}，不能直接导入",
                schema.map(|n| n.to_string()).unwrap_or_else(|| "未知".into()),
                SCHEMA
            ));
        }
        commit_staging_tree(dir, &staging)
    })();

    let _ = fs::remove_dir_all(&staging);
    result
}

#[tauri::command]
fn import_data_zip(app: AppHandle, stamp: Option<String>) -> Result<String, String> {
    let Some(src) = rfd::FileDialog::new().add_filter("Zip", &["zip"]).pick_file() else {
        return Ok(String::new());
    };
    let dir = data_dir(&app)?;

    // 先把当前数据打成一份保险，再解压覆盖
    let stamp = safe_stamp_hint(stamp);
    let backup = dir.join("backups").join(format!("before-import-{stamp}.zip"));
    fs::create_dir_all(dir.join("backups")).ok();
    let _ = zip_dir(&dir, &backup);

    apply_data_zip(&dir, &src)?;
    Ok(src.to_string_lossy().into_owned())
}

/// 把前端画好的 PNG 存到 exports/ 下
#[tauri::command]
fn save_png(app: AppHandle, name: String, bytes: Vec<u8>) -> Result<String, String> {
    let out = data_dir(&app)?.join("exports");
    fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let safe: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
        .collect();
    if safe.is_empty() {
        return Err("文件名不对".into());
    }
    let path = out.join(safe);
    fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

/* ---------------- 背景图 ---------------- */

fn bg_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = data_dir(app)?.join("backgrounds");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn is_bg_ext(ext: &str) -> bool {
    matches!(ext, "jpg" | "jpeg" | "png" | "webp")
}

/// 文件名里的时间戳（秒）。老文件叫 bg-YYYYMMDD.ext，取不到就返回 None
fn bg_stamp(name: &str) -> Option<u64> {
    name.split('.').next()?.parse::<u64>().ok()
}

/// 列出背景图，按时间戳从新到旧排
fn bg_files(dir: &Path) -> Vec<(PathBuf, u64)> {
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for e in entries.flatten() {
            let p = e.path();
            let ext = p
                .extension()
                .and_then(|x| x.to_str())
                .unwrap_or("")
                .to_lowercase();
            if !is_bg_ext(&ext) {
                continue;
            }
            let name = p
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default();
            let mtime = e
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            out.push((p, bg_stamp(&name).unwrap_or(mtime)));
        }
    }
    out.sort_by(|a, b| b.1.cmp(&a.1));
    out
}

fn prune_backgrounds(dir: &Path) {
    for (p, _) in bg_files(dir).into_iter().skip(BG_KEEP) {
        let _ = fs::remove_file(p);
    }
}

#[derive(Serialize)]
struct BgFile {
    name: String,
    stamp: u64,
}

/// 选一张图片，复制进数据目录并用时间戳命名，返回文件名
#[tauri::command]
fn pick_background(app: AppHandle) -> Result<String, String> {
    let Some(src) = rfd::FileDialog::new()
        .add_filter("图片", &["jpg", "jpeg", "png", "webp"])
        .pick_file() else {
        return Ok(String::new());
    };
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_lowercase();
    if !is_bg_ext(&ext) {
        return Err("只支持 jpg / jpeg / png / webp".into());
    }
    let dir = bg_dir(&app)?;
    let mut stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let mut name = format!("{stamp}.{ext}");
    // 同一秒里连着导入两张就往后顺延，免得互相覆盖
    while dir.join(&name).exists() {
        stamp += 1;
        name = format!("{stamp}.{ext}");
    }
    fs::copy(&src, dir.join(&name)).map_err(|e| e.to_string())?;
    prune_backgrounds(&dir);
    Ok(name)
}

/// 已导入的背景图列表，新的在前
#[tauri::command]
fn list_backgrounds(app: AppHandle) -> Result<Vec<BgFile>, String> {
    let dir = bg_dir(&app)?;
    Ok(bg_files(&dir)
        .into_iter()
        .map(|(p, stamp)| BgFile {
            name: p
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_default(),
            stamp,
        })
        .collect())
}

/// 删掉一张背景图
#[tauri::command]
fn delete_background(app: AppHandle, name: String) -> Result<(), String> {
    let safe: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
        .collect();
    if safe.is_empty() {
        return Err("文件名不对".into());
    }
    let path = bg_dir(&app)?.join(&safe);
    match fs::remove_file(path) {
        Ok(_) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// 把背景图读成 data URL，前端直接写到元素的 background-image 上
/// （不能塞进 CSS 自定义属性：Chromium 会把超长的变量值截断，约 1.9MB，
///  2MB 以上的图会渲染不出来、回退成纯色）
#[tauri::command]
fn load_background(app: AppHandle, name: String) -> Result<String, String> {
    let safe: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
        .collect();
    if safe.is_empty() {
        return Ok(String::new());
    }
    let path = bg_dir(&app)?.join(&safe);
    let Ok(bytes) = fs::read(&path) else { return Ok(String::new()) };
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("png").to_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        _ => "image/png",
    };
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(format!("data:{mime};base64,{b64}"))
}

/// 写一个导出文件（HTML 之类）到 exports/ 并返回路径
#[tauri::command]
fn save_export(app: AppHandle, name: String, content: Vec<u8>) -> Result<String, String> {
    let out = data_dir(&app)?.join("exports");
    fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let safe: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_' || *c == '.')
        .collect();
    if safe.is_empty() {
        return Err("文件名不对".into());
    }
    let path = out.join(safe);
    fs::write(&path, &content).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
fn open_exports(app: AppHandle) -> Result<String, String> {
    let out = data_dir(&app)?.join("exports");
    fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    std::process::Command::new("explorer")
        .arg(out.as_os_str())
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(out.to_string_lossy().into_owned())
}

#[tauri::command]
fn data_stats(app: AppHandle) -> Result<serde_json::Value, String> {
    let dir = data_dir(&app)?;
    let count_json = |sub: &str| -> usize {
        fs::read_dir(dir.join(sub))
            .map(|it| {
                it.flatten()
                    .filter(|e| e.path().extension().map(|x| x == "json").unwrap_or(false))
                    .count()
            })
            .unwrap_or(0)
    };
    let mut bytes = fs::metadata(dir.join("app.json")).map(|m| m.len()).unwrap_or(0);
    for sub in ["days", "reads"] {
        if let Ok(it) = fs::read_dir(dir.join(sub)) {
            for e in it.flatten() {
                bytes += e.metadata().map(|m| m.len()).unwrap_or(0);
            }
        }
    }
    Ok(serde_json::json!({
        "days": count_json("days"),
        "reads": count_json("reads"),
        "snapshots": count_json("snapshots"),
        "bytes": bytes,
    }))
}

/// 把当前全部数据导出成一个文件，返回路径
#[tauri::command]
fn export_backup(app: AppHandle, today: Option<String>) -> Result<String, String> {
    let dir = data_dir(&app)?;
    // exports 留给「导出」功能（PNG / HTML / CSV / ZIP），备份单独放 backups
    let out = dir.join("backups");
    fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let full = assemble(&dir);
    let stamp = safe_date_hint(today);
    let mut path = out.join(format!("backup-{stamp}.json"));
    let mut i = 2;
    while path.exists() {
        path = out.join(format!("backup-{stamp}-{i}.json"));
        i += 1;
    }
    write_atomic(&path, &serde_json::to_string_pretty(&full).unwrap_or_default())?;
    Ok(path.to_string_lossy().into_owned())
}

/// 清空所有作业与设置，清之前先自动导出一份
#[tauri::command]
fn clear_all(app: AppHandle, today: Option<String>) -> Result<String, String> {
    let backup = export_backup(app.clone(), today).unwrap_or_default();
    let dir = data_dir(&app)?;
    let _ = fs::remove_file(dir.join("app.json"));
    // 按天数据、快照、壁纸一起清：这些都算「全部数据」
    for sub in ["days", "reads", "snapshots", "backgrounds"] {
        let _ = fs::remove_dir_all(dir.join(sub));
        let _ = fs::create_dir_all(dir.join(sub));
    }
    Ok(backup)
}

#[tauri::command]
fn delete_day(app: AppHandle, date: String, kind: Option<String>) -> Result<(), String> {
    let name = safe_day(&date);
    if name.is_empty() {
        return Ok(());
    }
    let path = data_dir(&app)?.join(kind_sub(kind.as_deref())).join(format!("{name}.json"));
    match fs::remove_file(path) {
        Ok(_) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// 前端传本地日期时优先用它；格式不对再退回 UTC
fn safe_date_hint(v: Option<String>) -> String {
    let ok = v.as_ref().map(|s| {
        s.len() == 10
            && s.chars().enumerate().all(|(i, c)| {
                if i == 4 || i == 7 { c == '-' } else { c.is_ascii_digit() }
            })
    }).unwrap_or(false);
    if ok { v.unwrap() } else { today_hint() }
}

/// 导入前备份的完整时间戳；只接受数字和连字符，避免带进路径
fn safe_stamp_hint(v: Option<String>) -> String {
    let ok = v.as_ref().map(|s| {
        !s.is_empty()
            && s.len() <= 24
            && s.chars().all(|c| c.is_ascii_digit() || c == '-')
    }).unwrap_or(false);
    if ok { v.unwrap() } else { format!("{}-{}", today_hint(), now_hms()) }
}

/// UTC 日期字符串：前端未传本地日期时的文件名兜底
fn today_hint() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    // 粗略换算：本地时区差异不重要，同一天保持一致即可
    let days = now / 86400;
    let (y, m, d) = civil_from_days(days as i64);
    format!("{y:04}-{m:02}-{d:02}")
}

/// 1970-01-01 起的天数换算成年月日（Howard Hinnant 的算法）
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy as u64 + 2) / 153;
    let d = (doy as u64 - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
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
fn list_backups(app: AppHandle) -> Result<Vec<Snapshot>, String> {
    let dir = data_dir(&app)?.join("backups");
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
    out.sort_by(|a, b| b.mtime.cmp(&a.mtime));
    out.truncate(5);
    Ok(out)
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

/// 用系统默认浏览器打开一个网页（关于页的仓库按钮用）
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let u = url.trim();
    if !u.starts_with("https://") || u.chars().any(|c| c.is_whitespace() || c == '"') {
        return Err("只允许打开 https 网页链接".into());
    }
    std::process::Command::new("explorer")
        .arg(u)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// 打开内置使用说明：独立窗口，保留帮助页自己的版式与目录。
/// 只在用户点开时创建，关闭后由系统销毁，不在后台常驻 WebView。
#[tauri::command]
async fn open_help(app: AppHandle) -> Result<(), String> {
    let w = app
        .get_webview_window("help")
        .ok_or_else(|| "帮助窗口未创建".to_string())?;
    // 已经打开且内容在：只提到前台；关闭后帮助窗会回到 blank，再重新导航
    let opened = w.is_visible().unwrap_or(false)
        && w.url()
            .map(|u| u.as_str().contains("help/index.html"))
            .unwrap_or(false);
    if !opened {
        let url = tauri::Url::parse("http://tauri.localhost/help/index.html")
            .map_err(|e| e.to_string())?;
        w.navigate(url).map_err(|e| e.to_string())?;
    }
    let _ = w.show();
    let _ = w.unminimize();
    let _ = w.set_focus();
    Ok(())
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

/// 开机自启拉起时要不要直接缩到托盘：读 app.json 里的 ui.startHidden
fn start_hidden(dir: &Path) -> bool {
    read_json(&dir.join("app.json"))
        .and_then(|c| c.get("settings").and_then(|s| s.get("ui")).and_then(|u| u.get("startHidden")).cloned())
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
}

/// UTC 时分秒：仅当前端没有传本地时间戳时兜底
fn now_hms() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    // 与 today_hint 用同一把尺子（UTC），日期和时间不会互相打架
    let secs = now % 86_400;
    format!("{:02}{:02}{:02}", secs / 3600, (secs % 3600) / 60, secs % 60)
}

/// 全局快捷键 Ctrl+Alt+H
fn hotkey_short() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyH)
}

/// 快捷键是否启用：读 app.json 的 ui.hotkey，读不到就当作开
fn hotkey_enabled(dir: &Path) -> bool {
    read_json(&dir.join("app.json"))
        .and_then(|c| c.get("settings").and_then(|s| s.get("ui")).and_then(|u| u.get("hotkey")).cloned())
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
}

#[tauri::command]
fn set_hotkey(app: AppHandle, on: bool) -> Result<bool, String> {
    let gs = app.global_shortcut();
    let sc = hotkey_short();
    // 先注销再注册，避免重复注册报错
    let _ = gs.unregister(sc);
    if on {
        gs.on_shortcut(sc, move |app, _s, ev| {
            if ev.state() == ShortcutState::Pressed {
                reveal(app, false);
            }
        })
        .map_err(|e| e.to_string())?;
    }
    *app.state::<SelfCheck>().hotkey.lock().unwrap() = on;
    Ok(on)
}

#[tauri::command]
fn set_autostart(app: AppHandle, on: bool) -> Result<bool, String> {
    let al = app.autolaunch();
    let r = if on { al.enable() } else { al.disable() };
    r.map_err(|e| e.to_string())?;
    al.is_enabled().map_err(|e| e.to_string())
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
        "windowVisible": app.get_webview_window("main").map(|w| w.is_visible().unwrap_or(true)).unwrap_or(false),
        "autostartArg": std::env::args().any(|a| a == "--autostart"),
        "startHidden": start_hidden(&data_dir(&app).unwrap_or_default()),
    })
}

/* ---------------- 启动 ---------------- */

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                resume_webview(&w);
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
            save_settings,
            save_day,
            delete_day,
            data_stats,
            restore_snapshot,
            restore_backup,
            list_backups,
            save_png,
            save_export,
            open_exports,
            export_data_zip,
            import_data_zip,
            pick_background,
            load_background,
            list_backgrounds,
            delete_background,
            export_backup,
            clear_all,
            list_snapshots,
            open_data_dir,
            data_path,
            open_url,
            open_help,
            set_awake,
            set_fullscreen,
            set_autostart,
            set_hotkey,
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

            /* 全局热键 Ctrl+Alt+H（设置里关掉就不注册） */
            let hotkey_on = hotkey_enabled(&data_dir(&handle).unwrap_or_default());
            let hotkey_ok = hotkey_on
                && handle
                    .global_shortcut()
                    .on_shortcut(hotkey_short(), move |app, _s, ev| {
                        if ev.state() == ShortcutState::Pressed {
                            reveal(app, false);
                        }
                    })
                    .is_ok();
            *app.state::<SelfCheck>().hotkey.lock().unwrap() = hotkey_ok;

            /* 开机自启拉起时：按设置决定显示主页还是缩到托盘。
               窗口在 tauri.conf.json 里是 visible:false，这里统一决定何时显示。 */
            let by_autostart = std::env::args().any(|a| a == "--autostart");
            let hide = by_autostart && start_hidden(&data_dir(&handle).unwrap_or_default());
            if let Some(w) = app.get_webview_window("main") {
                if hide {
                    let _ = w.hide();
                    schedule_suspend(handle.clone());
                } else {
                    let _ = w.show();
                }
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // 帮助窗口关闭后卸载页面，只留一个空白 WebView，避免后台挂整页
                if window.label() == "help" {
                    api.prevent_close();
                    let _ = window.hide();
                    if let Ok(url) = tauri::Url::parse("http://tauri.localhost/help/blank.html") {
                        if let Some(w) = window.app_handle().get_webview_window("help") {
                            let _ = w.navigate(url);
                        }
                    }
                    return;
                }
                // 主窗关窗不退出，缩回托盘；随后挂起 WebView2
                api.prevent_close();
                let _ = window.hide();
                schedule_suspend(window.app_handle().clone());
            }
        })
        .run(tauri::generate_context!())
        .expect("启动失败");
}

fn reveal(app: &AppHandle, fullscreen: bool) {
    if let Some(w) = app.get_webview_window("main") {
        resume_webview(&w);
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        if fullscreen {
            let _ = w.set_fullscreen(true);
            // 托盘「全屏展示」要直接进展示页；普通唤回不碰全屏状态
            let _ = w.eval("location.hash='#/display'");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn write_zip(path: &Path, entries: &[(&str, &str)]) {
        let file = fs::File::create(path).unwrap();
        let mut zw = zip::ZipWriter::new(file);
        let opts: zip::write::FileOptions<'_, ()> = zip::write::FileOptions::default();
        use std::io::Write;
        for (name, body) in entries {
            if body.is_empty() && name.ends_with('/') {
                zw.add_directory(*name, opts).unwrap();
            } else {
                zw.start_file(*name, opts).unwrap();
                zw.write_all(body.as_bytes()).unwrap();
            }
        }
        zw.finish().unwrap();
    }

    #[test]
    fn apply_data_zip_replaces_whole_dataset() {
        let base = std::env::temp_dir().join(format!("hwb-import-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let dir = base.join("data");
        fs::create_dir_all(dir.join("days")).unwrap();
        fs::create_dir_all(dir.join("snapshots")).unwrap();
        fs::write(dir.join("app.json"), r#"{"schema":2,"settings":{}}"#).unwrap();
        fs::write(dir.join("days").join("2026-12-05.json"), r#"{"date":"2026-12-05"}"#).unwrap();

        let src = base.join("pkg.zip");
        write_zip(&src, &[
            ("app.json", r#"{"schema":2,"settings":{"theme":"dark"}}"#),
            ("days/", ""),
            ("days/2026-12-06.json", r#"{"date":"2026-12-06"}"#),
            ("backgrounds/", ""),
            ("backgrounds/1796479513.png", "png-bytes"),
            ("snapshots/board-2026-12-06.json", r#"{"schema":2}"#),
        ]);

        apply_data_zip(&dir, &src).unwrap();

        // app.json 被整份替换
        let app = fs::read_to_string(dir.join("app.json")).unwrap();
        assert!(app.contains("dark"), "app.json 没有被覆盖：{app}");
        // 旧的那天被清掉，新的那天在
        assert!(!dir.join("days").join("2026-12-05.json").exists(), "旧的按天数据没清掉");
        assert!(dir.join("days").join("2026-12-06.json").exists(), "新的按天数据没导进来");
        assert!(dir.join("backgrounds").join("1796479513.png").exists(), "背景图没导进来");
        assert!(dir.join("snapshots").join("board-2026-12-06.json").exists(), "快照没导进来");
        // 临时目录清干净
        assert!(!dir.join("import-tmp").exists(), "import-tmp 没清理");

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn zip_dir_skips_exports_and_backups() {
        let base = std::env::temp_dir().join(format!("hwb-zip-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let dir = base.join("data");
        for sub in ["days", "exports", "backups", "import-tmp"] {
            fs::create_dir_all(dir.join(sub)).unwrap();
            fs::write(dir.join(sub).join("x.json"), "{}").unwrap();
        }
        fs::write(dir.join("app.json"), "{}").unwrap();

        let out = base.join("out.zip");
        zip_dir(&dir, &out).unwrap();

        let file = fs::File::open(&out).unwrap();
        let mut za = zip::ZipArchive::new(file).unwrap();
        let names: Vec<String> = (0..za.len()).map(|i| za.by_index(i).unwrap().name().to_string()).collect();
        assert!(names.iter().any(|n| n == "app.json"), "{names:?}");
        assert!(names.iter().any(|n| n.starts_with("days/")), "{names:?}");
        assert!(!names.iter().any(|n| n.starts_with("exports/")), "exports 不该进包：{names:?}");
        assert!(!names.iter().any(|n| n.starts_with("backups/")), "backups 不该进包：{names:?}");
        assert!(!names.iter().any(|n| n.starts_with("import-tmp/")), "import-tmp 不该进包：{names:?}");

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn apply_data_zip_rejects_other_schema() {
        let base = std::env::temp_dir().join(format!("hwb-import-schema-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let dir = base.join("data");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("app.json"), r#"{"schema":2}"#).unwrap();

        let src = base.join("old.zip");
        write_zip(&src, &[("app.json", r#"{"schema":1,"settings":{}}"#)]);

        let err = apply_data_zip(&dir, &src).unwrap_err();
        assert!(err.contains("数据版本"), "提示不够明确：{err}");
        assert_eq!(fs::read_to_string(dir.join("app.json")).unwrap(), r#"{"schema":2}"#);

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn apply_data_zip_rejects_foreign_package() {
        let base = std::env::temp_dir().join(format!("hwb-import-bad-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let dir = base.join("data");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("app.json"), r#"{"schema":2}"#).unwrap();
        fs::create_dir_all(dir.join("days")).unwrap();
        fs::write(dir.join("days").join("2026-12-05.json"), r#"{"date":"2026-12-05"}"#).unwrap();

        let src = base.join("other.zip");
        write_zip(&src, &[("readme.txt", "not a data package")]);

        assert!(apply_data_zip(&dir, &src).is_err());
        // 失败时不能动到现有数据
        assert!(dir.join("days").join("2026-12-05.json").exists(), "失败的导入改动了数据");
        assert_eq!(fs::read_to_string(dir.join("app.json")).unwrap(), r#"{"schema":2}"#);

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn preserve_bad_file_keeps_original_content() {
        let base = std::env::temp_dir().join(format!("hwb-preserve-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        let bad = r#"{"schema":1,"settings":{}}"#;
        fs::write(base.join("app.json"), bad).unwrap();

        let kept = preserve_bad_file(&base, "app.json").unwrap();
        assert!(fs::read_to_string(&kept).unwrap().contains("schema"));
        assert_eq!(fs::read_to_string(&kept).unwrap(), bad);
        assert!(Path::new(&kept).file_name().unwrap().to_string_lossy().contains("app.json.invalid-"));

        let _ = fs::remove_dir_all(&base);
    }
}
