use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Condvar, Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::{AppHandle, Emitter, Listener, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use crate::config::Config;
use crate::remind::ReminderPayload;
use crate::state::AppState;

/// 每个显示器一个透明置顶穿透弹幕窗口（移植自 Electron 版 overlay.ts）
pub fn create_overlays(app: &AppHandle) {
    let monitors = app.available_monitors().unwrap_or_default();
    for (i, m) in monitors.iter().enumerate() {
        spawn_overlay(app, i, &m);
    }
}

/**
 * 本机实测：主屏 overlay 可能被外部进程在创建后 ~1s 内销毁（移到原点、尺寸清零后 WM_CLOSE，
 * 与透明/置顶/尺寸/加载方式均无关，副屏不复现）。销毁后延迟重建作为兜底，限次防止死循环。
 */
static RECREATE_COUNT: OnceLock<Mutex<HashMap<usize, u32>>> = OnceLock::new();
static CREATE_PENDING: AtomicBool = AtomicBool::new(false);
const MAX_RECREATE: u32 = 3;

fn spawn_overlay(app: &AppHandle, i: usize, m: &tauri::Monitor) {
    let label = format!("overlay-{i}");
    if app.get_webview_window(&label).is_some() {
        return;
    }
    let scale = m.scale_factor();
    let size = m.size();
    let pos = m.position();
    let win = WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html#/overlay".into()))
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .always_on_top(true)
        .focused(false)
        .resizable(false)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        // 浮层永远不是活跃窗口（非激活面板 / 用户正在别的应用里），而 macOS 14+ 的 WKWebView
        // 默认会对非活跃页面挂起定时器：命中区上报的 interval、提示音后等语音的 timeout
        // 都会停摆，表现为悬停操作和真实提醒的语音一起「消失」。浮层必须显式关掉节流。
        .background_throttling(BackgroundThrottlingPolicy::Disabled)
        .position(pos.x as f64 / scale, pos.y as f64 / scale)
        .inner_size(size.width as f64 / scale, size.height as f64 / scale)
        .build();
    match win {
        Ok(w) => {
            #[cfg(target_os = "macos")]
            convert_to_danmaku_panel(&w);
            let _ = w.set_ignore_cursor_events(true);
            let app2 = app.clone();
            let label2 = label.clone();
            w.on_window_event(move |ev| {
                if matches!(ev, WindowEvent::Destroyed) {
                    ready().lock().unwrap().remove(&label2);
                    rects().lock().unwrap().remove(&label2);
                    schedule_recreate(app2.clone(), i);
                }
            });
        }
        Err(e) => eprintln!("[overlay] create {label} failed: {e}"),
    }
}

#[cfg(target_os = "macos")]
tauri_nspanel::tauri_panel! {
    panel!(DanmakuPanel {
        config: {
            can_become_key_window: false,
            is_floating_panel: true
        }
    })
}

/**
 * 弹幕要浮在别 App 的原生全屏 Space 上，实测三件事缺一不可：窗口必须是 NSPanel（同样的属性
 * 打在普通 NSWindow 上不出现，但 NSPanel 不需要进程转 Accessory，Dock 图标得以保留）、
 * 要有 CanJoinAllSpaces|FullScreenAuxiliary（tao 只给前者）、level 要抬到 24（tao 默认给 5）。
 */
#[cfg(target_os = "macos")]
fn convert_to_danmaku_panel(w: &tauri::WebviewWindow) {
    use tauri_nspanel::objc2_app_kit::NSWindowStyleMask;
    use tauri_nspanel::{CollectionBehavior, PanelLevel, WebviewWindowExt};
    let Ok(handle) = w.to_panel::<DanmakuPanel>() else {
        eprintln!("[overlay] to_panel failed, danmaku cannot cover native fullscreen");
        return;
    };
    let panel = handle.as_panel();
    panel.setStyleMask(panel.styleMask() | NSWindowStyleMask::NonactivatingPanel);
    panel.setBecomesKeyOnlyIfNeeded(true);
    panel.setHidesOnDeactivate(false);
    panel.setCollectionBehavior(
        CollectionBehavior::new()
            .can_join_all_spaces()
            .full_screen_auxiliary()
            .value(),
    );
    panel.setLevel(PanelLevel::MainMenu.value() as isize);
}

fn schedule_recreate(app: AppHandle, i: usize) {
    let attempt = {
        let mut map = RECREATE_COUNT.get_or_init(Default::default).lock().unwrap();
        let n = map.entry(i).or_insert(0);
        *n += 1;
        *n
    };
    if attempt > MAX_RECREATE {
        eprintln!("[overlay] overlay-{i} destroyed repeatedly, giving up recreation");
        return;
    }
    eprintln!("[overlay] overlay-{i} destroyed by environment, recreating (attempt {attempt})");
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(1500));
        if let Some(m) = app
            .available_monitors()
            .unwrap_or_default()
            .into_iter()
            .nth(i)
        {
            spawn_overlay(&app, i, &m);
        }
    });
}

fn schedule_create_overlays(app: AppHandle) {
    if CREATE_PENDING.swap(true, Ordering::AcqRel) {
        return;
    }
    std::thread::spawn(move || {
        // Let a WebView-originated IPC call return before creating another WebView on Windows.
        std::thread::sleep(Duration::from_millis(25));
        let create_app = app.clone();
        if app
            .run_on_main_thread(move || {
                create_overlays(&create_app);
                CREATE_PENDING.store(false, Ordering::Release);
            })
            .is_err()
        {
            CREATE_PENDING.store(false, Ordering::Release);
        }
    });
}

#[derive(Deserialize, Clone, Copy)]
struct UiRect {
    id: i64,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
}

/** 各 overlay 窗口的可交互区域（窗口内容坐标），由渲染层上报 */
static HAS_RECTS: Condvar = Condvar::new();
static UI_RECTS: OnceLock<Mutex<HashMap<String, Vec<UiRect>>>> = OnceLock::new();
static READY: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();

fn rects() -> &'static Mutex<HashMap<String, Vec<UiRect>>> {
    UI_RECTS.get_or_init(Default::default)
}

fn ready() -> &'static Mutex<HashSet<String>> {
    READY.get_or_init(Default::default)
}

pub fn register_overlay_ready_listener(app: &AppHandle) {
    let handle = app.clone();
    app.listen("overlay:ready", move |event| {
        let Ok(label) = serde_json::from_str::<String>(event.payload()) else {
            return;
        };
        ready().lock().unwrap().insert(label.clone());
        replay_pending_strong(&handle, &label);
    });
}

/**
 * 浮层重建/应用重启后把尚未处理的强提醒送回宿主窗口。
 * 只发给发声的那块浮层（与 broadcast 的 strong_host 规则一致），并顺手清掉
 * 已删除或已停用的条目，避免重启后冒出一条早已不存在的提醒。
 */
fn replay_pending_strong(app: &AppHandle, label: &str) {
    let state: tauri::State<AppState> = app.state();
    let cfg = state.store.lock().unwrap().config.clone();
    let targets = overlay_targets(app, &cfg);
    let host = targets
        .iter()
        .find(|(_, is_primary)| *is_primary)
        .or_else(|| targets.first())
        .map(|(target, _)| target.as_str());
    if host != Some(label) {
        return;
    }
    let pending = state.strong.retain_live(|item| {
        cfg.find_item(&item.id)
            .map(|source| source.enabled())
            .unwrap_or(false)
    });
    drop(state);
    if pending.is_empty() {
        return;
    }
    let _ = app.emit_to(label, "notify:strong-pending", pending);
}

pub fn register_ui_rects_listener(app: &AppHandle) {
    #[derive(Deserialize)]
    struct Payload {
        rects: Vec<UiRect>,
        label: String,
    }
    app.listen("overlay:set-ui-rects", |event| {
        let Ok(p) = serde_json::from_str::<Payload>(event.payload()) else {
            return;
        };
        let mut map = rects().lock().unwrap();
        if p.rects.is_empty() {
            map.remove(&p.label);
        } else {
            map.insert(p.label, p.rects);
            HAS_RECTS.notify_one();
        }
    });
}

#[cfg(target_os = "windows")]
mod win {
    #[repr(C)]
    pub struct Point {
        pub x: i32,
        pub y: i32,
    }

    extern "system" {
        pub fn GetCursorPos(p: *mut Point) -> i32;
    }

    pub fn cursor() -> Option<(i32, i32)> {
        unsafe {
            let mut p = Point { x: 0, y: 0 };
            if GetCursorPos(&mut p) == 0 {
                None
            } else {
                Some((p.x, p.y))
            }
        }
    }
}

/**
 * 悬停检测：轮询光标位置，命中弹幕交互区则关闭该窗口穿透（接收点击），否则保持穿透。
 * 与 Electron 版一致用轮询而非事件转发（Electron 的 forward 模式在本机触发渲染崩溃）。
 */
/// overlay:hover 的载荷：命中的弹幕 id + 光标在窗口内的逻辑坐标。
/// 环形操作菜单要画在鼠标当前位置，但 macOS 上浮层不是 key window、
/// 渲染层收不到 pointermove，只能借 Rust 这边的命中轮询把坐标带过去。
#[derive(Clone, Serialize)]
struct HoverInfo {
    id: Option<i64>,
    x: i32,
    y: i32,
}

/// 把系统光标坐标换算到目标浮层窗口的 CSS 逻辑坐标。
/// - Windows：`GetCursorPos` 与 `outer_position` 均使用物理像素，直接相减再除以窗口 `scale`。
/// - macOS：`tao` 的 `cursor_position()` 用主屏缩放比 `primary_scale` 换算，而 `outer_position()`
///   用目标窗口自己的 `win_scale` 换算；多屏混合 DPI（如 Retina 2x + 外接屏 1x）下必须各自先还原到
///   全局逻辑点再相减，否则非主屏缩放比显示器上的命中坐标会整体偏移。
fn cursor_to_window_logical(
    cursor: (f64, f64),
    win_pos: (i32, i32),
    win_scale: f64,
    primary_scale: Option<f64>,
) -> (i32, i32) {
    let win_scale = if win_scale > 0.0 { win_scale } else { 1.0 };
    if let Some(ps) = primary_scale.filter(|s| *s > 0.0) {
        let lx = (cursor.0 / ps - win_pos.0 as f64 / win_scale).floor() as i32;
        let ly = (cursor.1 / ps - win_pos.1 as f64 / win_scale).floor() as i32;
        (lx, ly)
    } else {
        let lx = ((cursor.0 - win_pos.0 as f64) / win_scale).floor() as i32;
        let ly = ((cursor.1 - win_pos.1 as f64) / win_scale).floor() as i32;
        (lx, ly)
    }
}

pub fn start_hover_polling(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let mut last_ignore: HashMap<String, bool> = HashMap::new();
        let mut last_hover: HashMap<String, Option<i64>> = HashMap::new();
        loop {
            // 空屏时先恢复穿透，再休眠至下一条交互区上报。
            if rects().lock().unwrap().is_empty() {
                for (label, ignored) in last_ignore.drain() {
                    if !ignored {
                        if let Some(win) = app.get_webview_window(&label) {
                            let _ = win.set_ignore_cursor_events(true);
                            let _ = app.emit_to(label.as_str(), "overlay:hover", HoverInfo { id: None, x: 0, y: 0 });
                        }
                    }
                }
                last_hover.clear();
                let guard = rects().lock().unwrap();
                drop(HAS_RECTS.wait_while(guard, |map| map.is_empty()).unwrap());
            } else {
                std::thread::sleep(Duration::from_millis(80));
            }
            #[cfg(target_os = "windows")]
            let (cursor, primary_scale): (Option<(f64, f64)>, Option<f64>) =
                (win::cursor().map(|(x, y)| (x as f64, y as f64)), None);
            #[cfg(target_os = "macos")]
            let (cursor, primary_scale): (Option<(f64, f64)>, Option<f64>) = (
                app.cursor_position().ok().map(|p| (p.x, p.y)),
                app.primary_monitor()
                    .ok()
                    .flatten()
                    .map(|m| m.scale_factor())
                    .or(Some(1.0)),
            );
            #[cfg(not(any(target_os = "windows", target_os = "macos")))]
            let (cursor, primary_scale): (Option<(f64, f64)>, Option<f64>) = (None, None);
            let Some((cx, cy)) = cursor else {
                continue;
            };
            for (label, win) in app.webview_windows() {
                if !label.starts_with("overlay-") {
                    continue;
                }
                let ui = rects()
                    .lock()
                    .unwrap()
                    .get(&label)
                    .cloned()
                    .unwrap_or_default();
                let mut hit: Option<i64> = None;
                let mut pos = (0i32, 0i32);
                if !ui.is_empty() {
                    if let (Ok(p), Ok(s), Ok(scale)) =
                        (win.outer_position(), win.outer_size(), win.scale_factor())
                    {
                        let (lx, ly) =
                            cursor_to_window_logical((cx, cy), (p.x, p.y), scale, primary_scale);
                        pos = (lx, ly);
                        let sw = (s.width as f64 / scale).floor() as i32;
                        let sh = (s.height as f64 / scale).floor() as i32;
                        if lx >= 0 && ly >= 0 && lx < sw && ly < sh {
                            hit = ui
                                .iter()
                                .find(|r| {
                                    lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h
                                })
                                .map(|r| r.id);
                        }
                    }
                }
                let ignore = hit.is_none();
                if last_ignore.get(&label) != Some(&ignore) {
                    last_ignore.insert(label.to_string(), ignore);
                    let _ = win.set_ignore_cursor_events(ignore);
                }
                // 把命中的弹幕回传给渲染层驱动高亮：macOS 上 :hover 需要 key window，
                // 靠 CSS 永远等不到鼠标移动事件，只有 Rust 侧的命中结果是可靠的。
                if last_hover.get(&label) != Some(&hit) {
                    last_hover.insert(label.to_string(), hit);
                    let _ = app.emit_to(
                        label.as_str(),
                        "overlay:hover",
                        HoverInfo {
                            id: hit,
                            x: pos.0,
                            y: pos.1,
                        },
                    );
                }
            }
        }
    });
}

/// 按配置解析本次弹幕应投递的 overlay 窗口（label, 是否主屏）
pub fn overlay_targets(app: &AppHandle, cfg: &Config) -> Vec<(String, bool)> {
    let monitors = app.available_monitors().unwrap_or_default();
    let primary = app.primary_monitor().ok().flatten();
    let mut entries: Vec<(usize, bool, i32)> = monitors
        .iter()
        .enumerate()
        .map(|(i, m)| {
            let is_primary = primary
                .as_ref()
                .map(|p| p.position() == m.position() && p.size() == m.size())
                .unwrap_or(i == 0);
            (i, is_primary, m.position().x)
        })
        .collect();
    match cfg.display_mode.as_str() {
        "primary" => entries.retain(|e| e.1),
        "custom" => {
            // customDisplays 序号 = 按屏幕 x 从左到右排序后的位置（与 displays_list 返回顺序一致）
            let mut sorted: Vec<usize> = (0..entries.len()).collect();
            sorted.sort_by_key(|i| entries[*i].2);
            let chosen: Vec<usize> = cfg
                .custom_displays
                .iter()
                .filter_map(|idx| sorted.get(*idx as usize).copied())
                .collect();
            // 配置的序号全部失配（显示器变动）→ 回退全部
            if !chosen.is_empty() {
                entries.retain(|e| chosen.contains(&e.0));
            }
        }
        _ => {}
    }
    entries
        .into_iter()
        .map(|(i, is_primary, _)| (format!("overlay-{i}"), is_primary))
        .collect()
}

/// 按 displayMode 定向广播弹幕；返回实际收到事件的窗口数。
/// 提示音和语音只由恰好一个窗口播放（优先主屏，目标里没有主屏时回退第一个）。
pub fn broadcast(app: &AppHandle, cfg: &Config, payload: ReminderPayload) -> usize {
    let ready = ready().lock().unwrap();
    let targets: Vec<_> = overlay_targets(app, cfg)
        .into_iter()
        .filter(|(label, _)| app.get_webview_window(label).is_some() && ready.contains(label))
        .collect();
    drop(ready);
    if targets.is_empty() {
        // 安全软件可能关闭透明窗；下一次提醒前主动再尝试恢复。
        schedule_create_overlays(app.clone());
        return 0;
    }
    let sound_idx = targets
        .iter()
        .position(|(_, is_primary)| *is_primary)
        .unwrap_or(0);
    let mut delivered = 0;
    for (i, (label, _)) in targets.iter().enumerate() {
        let mut p = payload.clone();
        p.sound = p.sound && i == sound_idx;
        if i != sound_idx {
            p.voice_clip_id = None;
        }
        // 强提醒只在发声的那块浮层里挂常驻栈，别让多屏各出一份、点掉一份还剩另一份
        if p.strong == Some(true) {
            p.strong_host = Some(i == sound_idx);
        }
        if p.strong == Some(true) && i != sound_idx {
            continue;
        }
        if app.emit_to(label, "notify:reminder", &p).is_ok() {
            delivered += 1;
        }
    }
    delivered
}

#[cfg(test)]
mod tests {
    use super::cursor_to_window_logical;

    #[test]
    fn macos_mixed_dpi_secondary_monitor_maps_cursor_accurately() {
        // 主屏 Retina 2x（宽 1440pt），副屏 1x 位于右侧 x=1440pt；光标在副屏逻辑 (1600, 200)
        // tao cursor_position 返回 (1600*2, 200*2) = (3200, 400)；副屏 outer_position = (1440*1, 0)
        assert_eq!(
            cursor_to_window_logical((3200.0, 400.0), (1440, 0), 1.0, Some(2.0)),
            (160, 200)
        );
        // 主屏自身 2x 同样准确
        assert_eq!(
            cursor_to_window_logical((1000.0, 600.0), (0, 0), 2.0, Some(2.0)),
            (500, 300)
        );
        // 主屏 1x + 副屏 2x（位于右侧 x=1920pt），光标在副屏逻辑 (2100, 150)
        // tao cursor_position = (2100*1, 150*1)，副屏 outer_position = (1920*2, 0) = (3840, 0)
        assert_eq!(
            cursor_to_window_logical((2100.0, 150.0), (3840, 0), 2.0, Some(1.0)),
            (180, 150)
        );
    }

    #[test]
    fn windows_physical_cursor_divides_by_window_scale() {
        assert_eq!(
            cursor_to_window_logical((2400.0, 300.0), (1920, 0), 1.5, None),
            (320, 200)
        );
    }
}
