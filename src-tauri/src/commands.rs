use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::remind;
use crate::state::AppState;

fn current_config_value(state: &State<AppState>) -> Value {
    let cfg = state.store.lock().unwrap().config.clone();
    serde_json::to_value(&cfg).unwrap_or(Value::Null)
}

#[tauri::command]
pub fn config_get(state: State<AppState>) -> Value {
    current_config_value(&state)
}

#[tauri::command]
pub fn config_set(app: AppHandle, state: State<AppState>, mut patch: Value) -> Result<Value, String> {
    if patch.get("autostart").and_then(Value::as_bool).is_some() {
        if let Some(values) = patch.as_object_mut() {
            values.insert("autostartConfirmed".into(), Value::Bool(true));
        }
    }
    let autostart = patch.get("autostart").is_some();
    let refresh = [
        "reminders", "schedules", "todos", "profiles", "activeProfile", "profileAuto",
        "missedPolicy", "paused", "pausedUntil", "quietStart", "quietEnd", "quietEnabled",
        "meetingDetect", "fullscreenDetect", "pomodoroAutoLoop", "todoKeepHistory",
        "intervalScheduleMode", "intervalFixedTime",
    ].iter().any(|key| patch.get(*key).is_some());
    state.store.lock().unwrap().apply_patch(patch)?;
    if autostart {
        crate::sync_autostart(&app)?;
    }
    if refresh {
        crate::apply_config_change(&app);
    } else {
        let _ = app.emit("config:changed", current_config_value(&state));
    }
    Ok(current_config_value(&state))
}

#[tauri::command]
pub fn notify_test(app: AppHandle, state: State<AppState>, item_id: Option<String>) -> Result<Value, String> {
    let id = item_id.unwrap_or_else(|| {
        let cfg = &state.store.lock().unwrap().config;
        cfg.reminders
            .iter()
            .find(|r| !r.kegel)
            .map(|r| r.id.clone())
            .or_else(|| cfg.schedules.first().map(|s| s.id.clone()))
            .unwrap_or_default()
    });
    drop(state);
    let delivered = remind::remind(&app, &id, true, 0, false);
    if delivered == remind::Delivery::Failed {
        return Err("测试提醒发送失败".into());
    }
    Ok(json!({ "overlayDelivered": delivered == remind::Delivery::Overlay }))
}

/// 无条件发一条系统通知：macOS 第一次调用会触发授权框，也是用户验证权限的唯一办法。
/// 桌面端拿不到真实权限状态（插件 permission_state 在 desktop 恒返回 Granted），所以只能试。
/// 记下这次点击，供设置里的「系统权限」显示「上次验证：……」；不广播 config:changed，
/// 否则主窗口会把它当成别的窗口改过配置而弹提示。
#[tauri::command]
pub fn notify_system_test(app: AppHandle, state: State<AppState>) -> Result<Value, String> {
    use tauri_plugin_notification::NotificationExt;
    app
        .notification()
        .builder()
        .title("SoftNotify · 测试系统通知")
        .body("看到这条说明系统通知可用；没看到请检查系统设置里的通知权限")
        .show()
        .map_err(|error| error.to_string())?;
    let verified_at = chrono::Local::now().timestamp_millis();
    state.store.lock().unwrap().apply_patch(json!({ "notificationVerifiedAt": verified_at }))?;
    Ok(json!({ "verifiedAt": verified_at }))
}

/// 开机自启的真实状态：enable() 在权限被拒或企业管控下不报错也不生效，只能回读系统。
#[tauri::command]
pub fn autostart_status(app: AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
pub fn open_notification_settings() {
    #[cfg(target_os = "macos")]
    let _ = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.notifications")
        .spawn();
    #[cfg(target_os = "windows")]
    let _ = std::process::Command::new("explorer")
        .arg("ms-settings:notifications")
        .spawn();
}

#[tauri::command]
pub fn remind_next(state: State<AppState>, item_id: String) -> Option<i64> {
    let mirror = state.next_mirror.lock().unwrap();
    mirror
        .get(&format!("r:{item_id}"))
        .or_else(|| mirror.get(&format!("s:{item_id}")))
        .or_else(|| mirror.get(&format!("t:{item_id}")))
        .copied()
}

/// 勾掉 / 取消勾掉一条待办。走配置变更那条统一收尾：调度器会把它摘下来，
/// 托盘与「下一个」也会一起重算。
#[tauri::command]
pub fn todo_done(app: AppHandle, state: State<AppState>, id: String, done: bool) -> Result<(), String> {
    {
        let mut store = state.store.lock().unwrap();
        let mut next = store.config.clone();
        if let Some(t) = next.todos.iter_mut().find(|t| t.id == id) {
            if t.done_at.is_some() == done {
                return Ok(());
            }
            t.done_at = if done {
                Some(chrono::Local::now().timestamp_millis())
            } else {
                None
            };
            store.replace(next)?;
            if done {
                crate::snooze::reset(&id);
                let _ = app.emit("notify:handled", &id);
            }
        } else {
            return Err("待办不存在".into());
        }
    }
    drop(state);
    crate::apply_config_change(&app);
    Ok(())
}

#[tauri::command]
pub fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn ui_env() -> Value {
    json!({ "nativeMaterial": false })
}

#[tauri::command]
pub fn headphone_status() -> crate::hearing::HearingStatus {
    crate::hearing::snapshot()
}

#[tauri::command]
pub fn displays_list(app: AppHandle) -> Vec<Value> {
    let mut out = Vec::new();
    if let Ok(monitors) = app.available_monitors() {
        let primary = app.primary_monitor().ok().flatten();
        // 按物理 x 从左到右排序（同 x 按 y）：返回的 index 即左→右位置，
        // 与 overlay_targets 对 customDisplays 序号的解释一致
        let mut indexed: Vec<(usize, &tauri::Monitor)> = monitors.iter().enumerate().collect();
        indexed.sort_by_key(|(_, m)| (m.position().x, m.position().y));
        for (i, (_, m)) in indexed.iter().enumerate() {
            let scale = m.scale_factor();
            let is_primary = primary
                .as_ref()
                .map(|p| p.position() == m.position() && p.size() == m.size())
                .unwrap_or(i == 0);
            out.push(json!({
                "index": i,
                "primary": is_primary,
                "width": (m.size().width as f64 / scale).round(),
                "height": (m.size().height as f64 / scale).round()
            }));
        }
    }
    out
}

#[tauri::command]
pub fn open_external(url: String) {
    if url.starts_with("https://github.com") {
        let _ = tauri_plugin_opener::open_url(url, None::<&str>);
    }
}

// —— M2 待实现：自定义音频 / 更新检查 ——

#[tauri::command]
pub fn audio_choose(app: AppHandle) -> Value {
    crate::audio::choose_audio(&app)
}

#[tauri::command]
pub fn audio_missing(app: AppHandle, file_name: String) -> bool {
    crate::audio::is_missing(&app, &file_name)
}

#[tauri::command]
pub fn app_limits() -> Value {
    json!({
        "reminders": crate::config::MAX_REMINDERS,
        "schedules": crate::config::MAX_SCHEDULES,
        "todos": crate::config::MAX_TODOS,
        "profiles": crate::config::MAX_PROFILES
    })
}

/// 设置页试听自定义音频用的绝对路径；bridge 层再转 asset URL。
/// 返回 None 表示文件已不在应用目录，和 audio_missing 的口径一致。
#[tauri::command]
pub fn audio_url(app: AppHandle, file_name: String) -> Option<String> {
    crate::audio::audio_path(&app, &file_name)
        .filter(|path| path.is_file())
        .map(|path| path.to_string_lossy().to_string())
}

/// 只用数字三段比较，避免为一次更新检查引入依赖；None 表示格式不认识
fn version_newer(candidate: &str, current: &str) -> Option<bool> {
    let parse = |s: &str| -> Option<Vec<u64>> {
        s.split('-').next()?.split('.').map(|p| p.parse::<u64>().ok()).collect()
    };
    let a = parse(candidate)?;
    let b = parse(current)?;
    for i in 0..a.len().max(b.len()) {
        let (x, y) = (a.get(i).copied().unwrap_or(0), b.get(i).copied().unwrap_or(0));
        if x != y {
            return Some(x > y);
        }
    }
    Some(false)
}

#[tauri::command]
pub fn update_check(app: AppHandle) -> Value {
    if cfg!(debug_assertions) {
        return json!({ "status": "unsupported" });
    }
    let current = app.package_info().version.to_string();
    std::thread::spawn(move || {
        use tauri::Emitter;
        let result = ureq::get("https://api.github.com/repos/JudyOne1/SoftNotify/releases/latest")
            .set("User-Agent", "SoftNotify")
            .timeout(std::time::Duration::from_secs(10))
            .call();
        // 有新版本 / 已是最新 / 请求被拒 / 完全连不上，四种结果必须分开说
        let (status, version) = match result {
            Ok(resp) => {
                let latest = resp
                    .into_json::<serde_json::Value>()
                    .ok()
                    .and_then(|j| j.get("tag_name")?.as_str().map(|s| s.trim_start_matches('v').to_string()));
                match latest {
                    Some(v) => match version_newer(&v, &current) {
                        Some(true) => ("available", Some(v)),
                        Some(false) => ("up-to-date", None),
                        None => ("error", None),
                    },
                    None => ("error", None),
                }
            }
            Err(ureq::Error::Status(_, _)) => ("error", None),
            Err(_) => ("offline", None),
        };
        let _ = app.emit("update:status", json!({ "status": status, "version": version }));
    });
    json!({ "status": "checking" })
}

#[tauri::command]
pub fn history_get(state: State<AppState>) -> Value {
    state.history.get()
}

#[tauri::command]
pub fn checkin(app: AppHandle, state: State<AppState>, item_id: String, delivery_id: Option<u64>) {
    if !state.stats.add_checkin(&item_id, delivery_id) {
        return;
    }
    state.strong.remove(&item_id);
    crate::snooze::reset(&item_id);
    crate::nag::clear(&item_id);
    // 常驻强提醒可能挂在某个浮层窗口里；在别处点完成也要让那边同步摘掉
    let _ = app.emit("notify:handled", &item_id);
    // Streak 里程碑庆祝（3/7/14/30/50/100 天连续达标）
    let (name, goal) = match state.store.lock().unwrap().config.find_item(&item_id) {
        Some(i) => (i.name().to_string(), i.daily_goal()),
        None => (String::new(), None),
    };
    if let Some(g) = goal.filter(|g| *g > 0) {
        let streak = crate::stats::compute_streak(&state.stats.item_daily_counts(&item_id), g as u64);
        let milestone = crate::stats::STREAK_MILESTONES
            .iter()
            .rev()
            .find(|n| streak >= **n && !state.stats.is_celebrated(&format!("{item_id}-{n}")));
        if let Some(m) = milestone {
            state.stats.mark_celebrated(&format!("{item_id}-{m}"));
            let cfg = state.store.lock().unwrap().config.clone();
            crate::remind::send_direct(&app, &format!("🔥 连续 {m} 天达成「{name}」目标！"), cfg.sound_enabled, cfg.volume, None);
            state.history.add(crate::history::HistoryEntry {
                text: format!("🔥 连续 {m} 天达成「{name}」"),
                name: Some(name),
                item_id: Some(item_id.clone()),
                at: chrono::Local::now().timestamp_millis(),
                result: Some("direct".into()),
            });
        }
    }
    drop(state);
    crate::tray::refresh_tray(&app);
}

/// 弹幕上点「忽略」：前端本地就把卡片摘了，主进程这边也得知道，否则追提醒停不下来
#[tauri::command]
pub fn nag_dismiss(app: AppHandle, state: State<AppState>, item_id: String) {
    state.strong.remove(&item_id);
    drop(state);
    crate::snooze::reset(&item_id);
    crate::nag::clear(&item_id);
    let _ = app.emit("notify:handled", &item_id);
}

#[tauri::command]
pub fn snooze(app: AppHandle, state: State<AppState>, item_id: String, minutes: Option<u32>) {
    state.strong.remove(&item_id);
    let mins = {
        let store = state.store.lock().unwrap();
        minutes
            .unwrap_or(store.config.snooze_minutes)
            .clamp(1, 720)
    };
    drop(state);
    let _ = app.emit("notify:handled", &item_id);
    // 贪睡后旧的追到点链必须停，否则「最多 3 次」和 L2 次数都不可预测
    crate::nag::clear(&item_id);
    crate::snooze::snooze_item(&item_id, u64::from(mins) * 60_000, move |id, level| {
        crate::remind::remind(&app, &id, false, level, false);
    });
}

/// 单条提醒临时静默：until_ms 为 None 时默认静默至次日零点（「今天不再提醒」）；
/// 传入 Some(0) 或已过时间戳表示立即恢复。
#[tauri::command]
pub fn mute_item(
    app: AppHandle,
    state: State<AppState>,
    item_id: String,
    until_ms: Option<i64>,
) -> Result<Value, String> {
    let now_ms = chrono::Local::now().timestamp_millis();
    let target = match until_ms {
        None => Some(crate::config::start_of_tomorrow_ms()),
        Some(ts) if ts > now_ms => Some(ts),
        Some(_) => None,
    };
    if target.is_some() {
        state.strong.remove(&item_id);
        crate::snooze::reset(&item_id);
        crate::nag::clear(&item_id);
    }
    let next = {
        let mut store = state.store.lock().unwrap();
        let mut cfg = store.config.clone();
        match target {
            Some(ts) => {
                cfg.muted_items.insert(item_id.clone(), ts);
            }
            None => {
                cfg.muted_items.remove(&item_id);
            }
        }
        store.replace(cfg)?;
        serde_json::to_value(&store.config).unwrap_or(Value::Null)
    };
    drop(state);
    if target.is_some() {
        let _ = app.emit("notify:handled", &item_id);
    }
    crate::apply_config_change(&app);
    Ok(next)
}

#[tauri::command]
pub fn stats_get(state: State<AppState>) -> Value {
    state.stats.get_stats(365)
}

#[tauri::command]
pub fn tray_panel_state(state: State<AppState>) -> Value {
    crate::tray::panel_snapshot(&state)
}

#[tauri::command]
pub fn meeting_toggle(app: AppHandle) -> bool {
    let next = !crate::meeting::is_manual_meeting();
    crate::meeting::set_manual_meeting(next);
    crate::tray::refresh_tray(&app);
    next
}

#[tauri::command]
pub fn app_quit(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
pub fn open_main_window(app: AppHandle, section: String) {
    // On Windows, creating a second WebView before the tray WebView's IPC turn returns can leave a blank window shell.
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(25));
        let window_app = app.clone();
        let _ = app.run_on_main_thread(move || {
            crate::settings::open_settings_to(&window_app, &section);
        });
    });
}

/// 欢迎页结束/跳过：先把当前配置落盘（跳过也算看过），稍后关掉欢迎窗，再打开唯一的主设置窗。
#[tauri::command]
pub fn finish_welcome(app: AppHandle, state: State<AppState>) -> Result<(), String> {
    state.store.lock().unwrap().save()?;
    drop(state);
    // 先让 IPC 响应回到前端，再关窗；关窗与创建下一个 WebView 也要拉开间隔，避免 Windows 空白窗壳
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(30));
        if let Some(win) = app.get_webview_window("welcome") {
            let _ = win.close();
        }
        std::thread::sleep(std::time::Duration::from_millis(120));
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || crate::settings::open_settings_to(&handle, "today"));
    });
    Ok(())
}

#[tauri::command]
pub fn open_welcome_tour(app: AppHandle) {
    crate::settings::open_welcome_tour(&app);
}

#[tauri::command]
pub fn history_clear(app: AppHandle, state: State<AppState>) -> Value {
    state.history.clear();
    let _ = app.emit("tray:refresh", ());
    json!({ "ok": true })
}

#[tauri::command]
pub fn stats_clear(app: AppHandle, state: State<AppState>) -> Value {
    state.stats.clear();
    drop(state);
    crate::tray::refresh_tray(&app);
    json!({ "ok": true })
}

/// 导出完整配置（提醒、日程、待办、模式、偏好）；统计/历史不包含在内
#[tauri::command]
pub fn config_export(app: AppHandle, state: State<AppState>) -> Value {
    use tauri_plugin_dialog::DialogExt;
    let cfg = state.store.lock().unwrap().config.clone();
    let payload = json!({
        "kind": "softnotify-config",
        "version": 1,
        "config": cfg
    });
    let data = serde_json::to_string_pretty(&payload).unwrap_or_default();
    let (tx, rx) = std::sync::mpsc::channel();
    let default = format!("softnotify-config-{}.json", chrono::Local::now().format("%Y-%m-%d"));
    app.dialog()
        .file()
        .set_title("导出配置")
        .set_file_name(default)
        .add_filter("JSON", &["json"])
        .save_file(move |path| {
            let outcome: &'static str = match path {
                Some(p) => match p.into_path() {
                    Ok(fp) => {
                        if std::fs::write(fp, data).is_ok() { "ok" } else { "failed" }
                    }
                    Err(_) => "failed",
                },
                None => "canceled",
            };
            let _ = tx.send(outcome);
        });
    match rx.recv_timeout(std::time::Duration::from_secs(60)) {
        Ok("ok") => json!({ "canceled": false }),
        Ok("failed") => json!({ "canceled": false, "failed": true }),
        _ => json!({ "canceled": true }),
    }
}

/// 导入完整配置。文件内容可以是导出的包装对象，也可以是裸 Config。
/// 先反序列化+清洗，成功后才替换，避免坏文件把当前配置冲掉。
#[tauri::command]
pub fn config_import(app: AppHandle, state: State<AppState>) -> Value {
    use tauri_plugin_dialog::DialogExt;
    enum Picked {
        Canceled,
        Io,
        Invalid,
        Value(Value),
    }
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("导入配置")
        .add_filter("JSON", &["json"])
        .pick_file(move |path| {
            let picked = match path {
                Some(p) => match p.into_path() {
                    Ok(fp) => {
                        let too_large = std::fs::metadata(&fp).map(|m| m.len() > 2 * 1024 * 1024).unwrap_or(true);
                        if too_large {
                            Picked::Invalid
                        } else {
                            match std::fs::read_to_string(&fp) {
                                Ok(text) => match serde_json::from_str::<Value>(&text) {
                                    Ok(value) => Picked::Value(value),
                                    Err(_) => Picked::Invalid,
                                },
                                Err(_) => Picked::Io,
                            }
                        }
                    }
                    Err(_) => Picked::Io,
                },
                None => Picked::Canceled,
            };
            let _ = tx.send(picked);
        });
    let picked = match rx.recv_timeout(std::time::Duration::from_secs(60)) {
        Ok(p) => p,
        _ => Picked::Canceled,
    };
    let value = match picked {
        Picked::Canceled => return json!({ "canceled": true }),
        Picked::Io => return json!({ "canceled": false, "ok": false, "reason": "io" }),
        Picked::Invalid => return json!({ "canceled": false, "ok": false, "reason": "invalid" }),
        Picked::Value(v) => v,
    };
    if let Err(reason) = state.store.lock().unwrap().import_backup(value) {
        return json!({ "canceled": false, "ok": false, "reason": reason });
    }
    let _ = crate::sync_autostart(&app);
    drop(state);
    crate::apply_config_change(&app);
    json!({ "canceled": false, "ok": true })
}

#[tauri::command]
pub fn stats_export(app: AppHandle, state: State<AppState>) -> Value {
    use tauri_plugin_dialog::DialogExt;
    let data = serde_json::to_string_pretty(&state.stats.get_stats(365)).unwrap_or_default();
    let (tx, rx) = std::sync::mpsc::channel();
    let default = format!("notify-stats-{}.json", chrono::Local::now().format("%Y-%m-%d"));
    app.dialog()
        .file()
        .set_title("导出统计数据")
        .set_file_name(default)
        .add_filter("JSON", &["json"])
        .save_file(move |path| {
            let outcome: &'static str = match path {
                Some(p) => match p.into_path() {
                    Ok(fp) => {
                        if std::fs::write(fp, data).is_ok() { "ok" } else { "failed" }
                    }
                    Err(_) => "failed",
                },
                None => "canceled",
            };
            let _ = tx.send(outcome);
        });
    match rx.recv_timeout(std::time::Duration::from_secs(60)) {
        Ok("ok") => json!({ "canceled": false }),
        // 用户选了位置但写盘失败（磁盘满 / 只读 / 权限）不能和「取消」同形
        Ok("failed") => json!({ "canceled": false, "failed": true }),
        _ => json!({ "canceled": true }),
    }
}

#[tauri::command]
pub fn pomodoro_start(app: AppHandle, state: State<AppState>, minutes: u32) {
    state.pomodoro.start(minutes.clamp(1, 180));
    drop(state);
    crate::tray::refresh_tray(&app);
}

#[tauri::command]
pub fn pomodoro_stop(app: AppHandle, state: State<AppState>) {
    state.pomodoro.stop();
    drop(state);
    crate::tray::refresh_tray(&app);
}

#[tauri::command]
pub fn pomodoro_state(state: State<AppState>) -> Value {
    json!({
        "active": state.pomodoro.is_active(),
        "phase": state.pomodoro.phase(),
        "remainingMs": state.pomodoro.remaining_ms(),
        "todayFocus": state.stats.today_focus_count()
    })
}

/// 应用模式 = 只切换「当前哪个模式参与」，不再改写每条提醒自己的开关
#[tauri::command]
pub fn profile_apply(app: AppHandle, state: State<AppState>, id: String) -> Result<Value, String> {
    {
        let mut store = state.store.lock().unwrap();
        if !store.config.profiles.iter().any(|p| p.id == id) {
            return Err("模式不存在".into());
        }
        store.apply_patch(json!({ "activeProfile": id }))?;
    }
    drop(state);
    crate::apply_config_change(&app);
    let state: State<AppState> = app.state();
    Ok(current_config_value(&state))
}

/** 不限制模式：只解除模式绑定，保留每条提醒各自的开关 */
#[tauri::command]
pub fn profile_clear(app: AppHandle, state: State<AppState>) -> Result<Value, String> {
    state.store.lock().unwrap().apply_patch(json!({ "activeProfile": null }))?;
    drop(state);
    crate::apply_config_change(&app);
    let state: State<AppState> = app.state();
    Ok(current_config_value(&state))
}

/** 全部启用：所有提醒与日程置为启用，同时解除模式绑定 */
#[tauri::command]
pub fn profile_enable_all(app: AppHandle, state: State<AppState>) -> Result<Value, String> {
    {
        let mut store = state.store.lock().unwrap();
        let mut next = store.config.clone();
        for reminder in &mut next.reminders {
            reminder.enabled = true;
        }
        for schedule in &mut next.schedules {
            schedule.enabled = true;
        }
        next.active_profile = None;
        store.replace(next)?;
    }
    drop(state);
    crate::apply_config_change(&app);
    let state: State<AppState> = app.state();
    Ok(current_config_value(&state))
}

#[tauri::command]
pub fn profile_save(app: AppHandle, state: State<AppState>, name: String) -> Result<Value, String> {
    {
        let mut store = state.store.lock().unwrap();
        let cfg = &store.config;
        let mut item_ids: Vec<String> = Vec::new();
        let now = chrono::Local::now();
        // 「把现在存成一个模式」存的是此刻真正会响的那批，不是所有开关打开的
        for s in cfg.schedules.iter().filter(|s| cfg.item_in_effect(&format!("s:{}", s.id), s.enabled, now)) {
            item_ids.push(format!("s:{}", s.id));
        }
        for r in cfg.reminders.iter().filter(|r| cfg.item_in_effect(&format!("r:{}", r.id), r.enabled, now)) {
            item_ids.push(format!("r:{}", r.id));
        }
        let id = format!("p-{}", chrono::Local::now().timestamp_millis());
        let profiles: Vec<Value> = cfg
            .profiles
            .iter()
            .map(|p| serde_json::to_value(p).unwrap())
            .chain(std::iter::once(json!({
                "id": id,
                "name": name.trim(),
                "itemIds": item_ids
            })))
            .collect();
        let patch = json!({ "profiles": profiles, "activeProfile": id });
        store.apply_patch(patch)?;
    }
    drop(state);
    crate::apply_config_change(&app);
    let state: State<AppState> = app.state();
    Ok(current_config_value(&state))
}

#[tauri::command]
pub fn profile_update_items(app: AppHandle, state: State<AppState>, id: String, item_ids: Vec<String>) -> Result<Value, String> {
    {
        let mut store = state.store.lock().unwrap();
        let profiles: Vec<Value> = store
            .config
            .profiles
            .iter()
            .map(|p| {
                let mut v = serde_json::to_value(p).unwrap();
                if p.id == id {
                    v["itemIds"] = json!(item_ids);
                }
                v
            })
            .collect();
        store.apply_patch(json!({ "profiles": profiles }))?;
    }
    drop(state);
    crate::apply_config_change(&app);
    let state: State<AppState> = app.state();
    Ok(current_config_value(&state))
}

#[tauri::command]
pub fn profile_rename(app: AppHandle, state: State<AppState>, id: String, name: String) -> Result<Value, String> {
    let clean: String = name.trim().chars().take(20).collect();
    if clean.is_empty() {
        return Ok(current_config_value(&state));
    }
    {
        let mut store = state.store.lock().unwrap();
        let profiles: Vec<Value> = store
            .config
            .profiles
            .iter()
            .map(|p| {
                let mut v = serde_json::to_value(p).unwrap();
                if p.id == id {
                    v["name"] = json!(clean.clone());
                }
                v
            })
            .collect();
        store.apply_patch(json!({ "profiles": profiles }))?;
    }
    drop(state);
    crate::apply_config_change(&app);
    let state: State<AppState> = app.state();
    Ok(current_config_value(&state))
}

#[cfg(test)]
mod tests {
    use super::version_newer;

    #[test]
    fn newer_only_when_ahead() {
        assert_eq!(version_newer("1.4.0", "1.3.9"), Some(true));
        assert_eq!(version_newer("1.3.9", "1.4.0"), Some(false));
        assert_eq!(version_newer("1.4.0", "1.4.0"), Some(false));
        // 数字段比较，不是字符串比较
        assert_eq!(version_newer("1.10.0", "1.9.0"), Some(true));
    }

    #[test]
    fn shorter_and_prerelease_tags_compare() {
        assert_eq!(version_newer("1.5", "1.4.9"), Some(true));
        assert_eq!(version_newer("1.5.0-beta.2", "1.4.0"), Some(true));
        assert_eq!(version_newer("v1.5.0", "1.4.0"), None);
    }
}
