#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agent;
mod audio;
mod commands;
mod config;
mod festivals;
mod fullscreen;
mod hearing;
mod history;
mod meeting;
mod overlay;
mod nag;
mod pomodoro;
mod remind;
mod schedule;
mod scheduler;
mod settings;
mod snooze;
mod state;
mod stats;
mod strong;
mod tray;

use std::sync::Mutex;
use tauri::{Emitter, Manager, State};

use pomodoro::{PomodoroEvent, PomodoroHandle};
use scheduler::Source;
use state::AppState;

/// 把当前配置推给调度器（含模式过滤）并刷新托盘。不发 config:changed，
/// 因为定时切换是软件自己按表做的，广播出去会让主窗口以为别的窗口改过设置。
pub fn resync_reminders(app: &tauri::AppHandle) {
    let state: State<AppState> = app.state();
    let cfg = state.store.lock().unwrap().config.clone();
    let now = chrono::Local::now();
    if let Some(s) = state.scheduler.lock().unwrap().as_ref() {
        let interval_anchor_at = cfg.interval_anchor_at(now);
        // 调度器只看 enabled，所以模式在这里以「不参与就不交给它」的方式生效
        let reminders = cfg.reminders.iter()
            .filter(|r| cfg.item_in_effect(&format!("r:{}", r.id), r.enabled, now))
            .cloned().collect();
        let schedules = cfg.schedules.iter()
            .filter(|s| cfg.item_in_effect(&format!("s:{}", s.id), s.enabled, now))
            .cloned().collect();
        s.sync(scheduler::SyncData {
            reminders,
            schedules,
            todos: cfg.todos,
            missed_policy: cfg.missed_policy,
            interval_anchor_at,
        });
    };
}

/// 配置变更后的统一收尾：同步调度器 + 广播前端 + 刷新托盘
pub fn apply_config_change(app: &tauri::AppHandle) {
    let state: State<AppState> = app.state();
    let cfg = {
        let mut store = state.store.lock().unwrap();
        // 切换到「每天打开软件」或首次启动：保证今天有起算锚点并落盘。
        // 全新安装先别落盘：首次引导结束时会整体保存，提前写会让下次启动误以为不是首次。
        if store.config.ensure_daily_anchor(chrono::Local::now()) && !store.fresh {
            store.save_runtime_state();
        }
        store.config.clone()
    };
    state.pomodoro.set_auto_loop(cfg.pomodoro_auto_loop);
    resync_reminders(app);
    let _ = app.emit("config:changed", cfg);
}

// 只在启动、导入、用户切换自启时访问系统登录项。
pub fn sync_autostart(app: &tauri::AppHandle) -> Result<(), String> {
    let state: State<AppState> = app.state();
    let requested = state.store.lock().unwrap().config.autostart;
    let actual = apply_autostart(app, requested);
    if actual != requested {
        let mut store = state.store.lock().unwrap();
        store.apply_patch(serde_json::json!({ "autostart": actual }))?;
    }
    Ok(())
}

/// 定时切换模式的表：跨过边界时重新问一次调度器要这份清单，不写配置
fn start_profile_auto_watcher(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let mut last: Option<String> = None;
        let mut primed = false;
        loop {
            std::thread::sleep(std::time::Duration::from_secs(20));
            let state: State<AppState> = app.state();
            let current = state
                .store
                .lock()
                .unwrap()
                .config
                .profile_in_effect(chrono::Local::now())
                .map(|p| p.id.clone());
            drop(state);
            // 第一轮不重同步：启动时 apply_config_change 刚做过
            if primed && current != last {
                resync_reminders(&app);
            }
            last = current;
            primed = true;
        }
    });
}

/// 间隔提醒的每日起算：跨过本地零点后换锚点并重新排程。
/// fixed 模式按新的日期算今天的固定时刻；open 模式把锚点重置为新一天的时刻
/// （应用一直开着时没有新的「打开」事件，按零点后的第一次检查起算）。
fn start_daily_anchor_watcher(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let mut last_day = chrono::Local::now().date_naive();
        loop {
            std::thread::sleep(std::time::Duration::from_secs(20));
            let now = chrono::Local::now();
            let state: State<AppState> = app.state();
            let changed_anchor = {
                let mut store = state.store.lock().unwrap();
                let changed = store.config.ensure_daily_anchor(now);
                if changed {
                    store.save_runtime_state();
                }
                changed
            };
            let day_changed = now.date_naive() != last_day;
            last_day = now.date_naive();
            if day_changed || changed_anchor {
                resync_reminders(&app);
                tray::refresh_tray(&app);
            }
        }
    });
}

/// 开机自启（移植自 Electron autostart.ts 的 setLoginItemSettings）
fn apply_autostart(app: &tauri::AppHandle, enable: bool) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    let m = app.autolaunch();
    if enable {
        let _ = m.enable();
    } else {
        let _ = m.disable();
    }
    // enable() 在权限被拒或企业管控下不报错但也不生效，只能回读系统实际状态
    m.is_enabled().unwrap_or(false)
}

/// 临时暂停到期后清理状态并刷新所有窗口与托盘。
fn start_temporary_pause_watcher(app: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(1));
        let state: State<AppState> = app.state();
        let expired = {
            let mut store = state.store.lock().unwrap();
            let expired = store
                .config
                .paused_until
                .is_some_and(|until| until <= chrono::Local::now().timestamp_millis());
            if expired {
                store.config.paused_until = None;
                store.save_runtime_state();
            }
            expired
        };
        drop(state);
        if expired {
            apply_config_change(&app);
        }
    });
}

/** 一次性日程过期后自动停用（含应用关闭期间错过的） */
fn expire_once_schedules(app: &tauri::AppHandle) {
    let state: State<AppState> = app.state();
    let now = chrono::Local::now();
    let changed = {
        let mut store = state.store.lock().unwrap();
        let mut changed = false;
        for s in store.config.schedules.iter_mut() {
            if let Some(date) = &s.date {
                if s.enabled {
                    if let Ok(d) = chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d") {
                        let at = d.and_time(
                            chrono::NaiveTime::parse_from_str(&format!("{}:00", &s.time), "%H:%M:%S")
                                .unwrap_or(chrono::NaiveTime::MIN),
                        );
                        if at <= now.naive_local() {
                            s.enabled = false;
                            changed = true;
                        }
                    }
                }
            }
        }
        if changed {
            store.save_runtime_state();
        }
        changed
    };
    if changed {
        drop(state);
        apply_config_change(app);
    }
}

fn main() {
    let mut args = std::env::args_os().skip(1);
    if args.next().as_deref() == Some(std::ffi::OsStr::new("--mcp")) {
        if let Some(dir) = args.next() {
            agent::serve(dir.into());
        } else {
            eprintln!("请使用「应用与数据」提供的 MCP 启动参数");
        }
        return;
    }
    let builder = tauri::Builder::default();
    // 弹幕窗口要转成 NSPanel 才能浮在别 App 的原生全屏 Space 上，面板登记表由这个 plugin 持有
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(tauri_nspanel::init());
    builder
        // 第二个进程只聚焦已有设置窗，避免两套托盘/overlay 同时跑
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if !agent::handle_call(app, &argv) {
                crate::settings::open_settings(app);
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .invoke_handler(tauri::generate_handler![
            agent::agent_settings,
            commands::config_get,
            commands::config_set,
            commands::notify_test,
            commands::notify_system_test,
            commands::autostart_status,
            commands::open_notification_settings,
            commands::remind_next,
            commands::app_version,
            commands::app_limits,
            commands::ui_env,
            commands::headphone_status,
            commands::displays_list,
            commands::open_external,
            commands::audio_choose,
            commands::audio_missing,
            commands::audio_url,
            commands::history_get,
            commands::checkin,
            commands::nag_dismiss,
            commands::todo_done,
            commands::snooze,
            commands::stats_get,
            commands::tray_panel_state,
            commands::open_main_window,
            commands::finish_welcome,
            commands::open_welcome_tour,
            commands::stats_export,
            commands::pomodoro_start,
            commands::pomodoro_stop,
            commands::pomodoro_state,
            commands::profile_apply,
            commands::profile_clear,
            commands::profile_enable_all,
            commands::profile_save,
            commands::profile_update_items,
            commands::profile_rename,
            commands::config_export,
            commands::config_import,
            commands::history_clear,
            commands::stats_clear,
            commands::update_check
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            let data_dir = app.path().app_data_dir()?;
            let store = config::Store::load(&data_dir);
            let fresh = store.fresh;
            let corrupted = store.corrupted;
            let auto_loop = store.config.pomodoro_auto_loop;

            let stats = std::sync::Arc::new(stats::Stats::load(data_dir.join("stats.json")));
            let history = std::sync::Arc::new(history::History::load(data_dir.join("history.json")));
            let strong = std::sync::Arc::new(strong::Strong::load(data_dir.join("strong.json")));

            // 番茄钟：结束/休息通知豁免静默，直接广播
            let pomo_app = handle.clone();
            let pomodoro = PomodoroHandle::spawn(auto_loop, move |ev| {
                let state: State<AppState> = pomo_app.state();
                let cfg = state.store.lock().unwrap().config.clone();
                match ev {
                    PomodoroEvent::FocusEnd(mins) => {
                        state.stats.add_focus_session();
                        crate::remind::send_direct(
                            &pomo_app,
                            &format!("🍅 专注 {mins} 分钟完成！休息 5 分钟，起来走走"),
                            cfg.sound_enabled,
                            cfg.volume,
                            Some("focus-complete"),
                        );
                        state.history.add(history::HistoryEntry {
                            text: format!("🍅 专注 {mins} 分钟完成"),
                            name: None,
                            item_id: None,
                            at: chrono::Local::now().timestamp_millis(),
                            result: Some("direct".into()),
                        });
                    }
                    PomodoroEvent::BreakEnd => {
                        crate::remind::send_direct(&pomo_app, "休息结束，继续加油！", cfg.sound_enabled, cfg.volume, Some("break-end"));
                        state.history.add(history::HistoryEntry {
                            text: "休息结束".into(),
                            name: None,
                            item_id: None,
                            at: chrono::Local::now().timestamp_millis(),
                            result: Some("direct".into()),
                        });
                    }
                }
                drop(state);
                tray::refresh_tray(&pomo_app);
            });

            app.manage(AppState {
                store: Mutex::new(store),
                scheduler: Mutex::new(None),
                next_mirror: Default::default(),
                stats,
                history,
                strong,
                pomodoro,
                festival_shown_on: Mutex::new(String::new()),
            });

            expire_once_schedules(&handle);
            overlay::register_ui_rects_listener(&handle);
            overlay::register_overlay_ready_listener(&handle);
            overlay::create_overlays(&handle);
            overlay::start_hover_polling(&handle);
            tray::create_tray(&handle)?;

            let state: State<AppState> = app.state();
            let fire_app = handle.clone();
            let sched = scheduler::spawn(
                handle.clone(),
                state.next_mirror.clone(),
                move |source, id| {
                    crate::snooze::reset(id);
                    let delivery = remind::remind(&fire_app, id, false, 0, false);
                    if source == Source::Todo {
                        let st: State<AppState> = fire_app.state();
                        if matches!(delivery, remind::Delivery::Overlay | remind::Delivery::System) {
                            let mut store = st.store.lock().unwrap();
                            if let Some(t) = store.config.todos.iter_mut().find(|t| t.id == id) {
                                t.notified = true;
                                store.save_runtime_state();
                            }
                            drop(store);
                            crate::apply_config_change(&fire_app);
                        } else {
                            // 提前提醒被静默时重排，不广播配置改动。
                            crate::resync_reminders(&fire_app);
                        }
                    }
                    // 一次性日程触发后自动停用
                    if source == Source::Schedule {
                        let st: State<AppState> = fire_app.state();
                        let mut store = st.store.lock().unwrap();
                        if let Some(schedule) = store.config.schedules.iter_mut()
                            .find(|s| s.id == id && s.date.is_some() && s.enabled)
                        {
                            schedule.enabled = false;
                            store.save_runtime_state();
                            drop(store);
                            crate::apply_config_change(&fire_app);
                        }
                    }
                },
            );
            *state.scheduler.lock().unwrap() = Some(sched);
            let usage_stats = state.stats.clone();
            drop(state);
            usage_stats.start_usage_tracking();

            // 会议/全屏免打扰检测：状态变化只影响提醒静默与托盘展示
            let tray_app = handle.clone();
            meeting::start_polling(handle.clone(), move || tray::refresh_tray(&tray_app));
            let tray_app2 = handle.clone();
            fullscreen::start_polling(handle.clone(), move || tray::refresh_tray(&tray_app2));
            hearing::start(handle.clone());
            start_temporary_pause_watcher(handle.clone());
            start_profile_auto_watcher(handle.clone());
            start_daily_anchor_watcher(handle.clone());

            let _ = sync_autostart(&handle);
            apply_config_change(&handle);

            // Agent 也可以在桌面端未运行时唤起应用，等调度器就绪后再提交。
            agent::handle_call(&handle, &std::env::args().collect::<Vec<_>>());

            if corrupted {
                let msg_app = handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(2500));
                    remind::send_direct(&msg_app, "配置文件损坏，已自动重置（旧文件保留为 .bak）", false, 0.0, None);
                });
            }
            if fresh {
                settings::open_welcome(&handle);
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running SoftNotify");
}
