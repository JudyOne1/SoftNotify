use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager};

/**
 * 全屏免打扰：前台窗口矩形铺满任一显示器（≥98%）即视为全屏（观影/游戏）。
 * DPI：GetWindowRect 返回物理像素，monitor.position/size 同为物理像素，
 * 但前台窗口矩形在 PerMonitorV2 进程下对其它 DPI 的显示器也是物理口径，
 * 为稳妥仍按 1x 与 scaleFactor 两档比例匹配（与 Electron 版一致）。
 */
static FULLSCREEN: AtomicBool = AtomicBool::new(false);

pub fn is_fullscreen_app() -> bool {
    FULLSCREEN.load(Ordering::Relaxed)
}

#[cfg(target_os = "windows")]
mod win {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;

    #[repr(C)]
    pub struct Rect {
        pub left: i32,
        pub top: i32,
        pub right: i32,
        pub bottom: i32,
    }

    extern "system" {
        pub fn GetForegroundWindow() -> isize;
        pub fn GetWindowRect(hwnd: isize, rect: *mut Rect) -> i32;
        pub fn GetWindowThreadProcessId(hwnd: isize, process_id: *mut u32) -> u32;
        pub fn GetClassNameW(hwnd: isize, class: *mut u16, max: i32) -> i32;
        pub fn GetCurrentProcessId() -> u32;
    }

    pub fn class_name(hwnd: isize) -> String {
        let mut buf = vec![0u16; 256];
        let n = unsafe { GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
        if n <= 0 {
            return String::new();
        }
        OsString::from_wide(&buf[..n as usize])
            .to_string_lossy()
            .into_owned()
    }

    pub fn foreground() -> Option<(isize, u32, String, Rect)> {
        unsafe {
            let hwnd = GetForegroundWindow();
            if hwnd == 0 {
                return None;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, &mut pid);
            let mut rect = Rect {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
            };
            if GetWindowRect(hwnd, &mut rect) == 0 {
                return None;
            }
            Some((hwnd, pid, class_name(hwnd), rect))
        }
    }
}

#[cfg(target_os = "windows")]
fn covers_display(b: &win::Rect, x: f64, y: f64, w: f64, h: f64, scale: f64) -> bool {
    let cx = b.left as f64 + (b.right - b.left) as f64 / 2.0;
    let cy = b.top as f64 + (b.bottom - b.top) as f64 / 2.0;
    if !(cx >= x && cx <= x + w && cy >= y && cy <= y + h) {
        return false;
    }
    let bw = (b.right - b.left) as f64;
    let bh = (b.bottom - b.top) as f64;
    [1.0, scale]
        .into_iter()
        .any(|s| (bw - w * s).abs() <= w * s * 0.02 && (bh - h * s).abs() <= h * s * 0.02)
}

/**
 * macOS：OnScreenOnly 只返回当前 Space 的在屏窗口，layer 0 是普通应用窗口
 * （菜单栏 24、控制中心 25、Dock 与壁纸为负层级），所以「存在 layer 0 且铺满某显示器的
 * 非自身窗口」就是前台正在全屏。CG 用点、tauri 的 monitor 用物理像素，统一换算到点再比。
 */
#[cfg(target_os = "macos")]
mod mac {
    use core_graphics::geometry::CGRect;
    use core_graphics::window::{
        kCGWindowBounds, kCGWindowLayer, kCGWindowListOptionOnScreenOnly, kCGWindowOwnerPID,
        kCGNullWindowID, CGWindowListCopyWindowInfo,
    };
    use std::ffi::c_void;

    const K_CF_NUMBER_SINT64_TYPE: u32 = 4;

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFArrayGetCount(theArray: *const c_void) -> isize;
        fn CFArrayGetValueAtIndex(theArray: *const c_void, idx: isize) -> *const c_void;
        fn CFDictionaryGetValue(theDict: *const c_void, key: *const c_void) -> *const c_void;
        fn CFNumberGetValue(number: *const c_void, theType: u32, valuePtr: *mut c_void) -> i8;
        fn CFRelease(cf: *const c_void);
    }
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGRectMakeWithDictionaryRepresentation(dict: *const c_void, rect: *mut CGRect) -> i8;
    }

    pub struct Window {
        pub pid: i64,
        pub layer: i64,
        pub rect: CGRect,
    }

    unsafe fn number(dict: *const c_void, key: *const c_void) -> Option<i64> {
        let value = CFDictionaryGetValue(dict, key);
        if value.is_null() {
            return None;
        }
        let mut n: i64 = 0;
        let ok = CFNumberGetValue(value, K_CF_NUMBER_SINT64_TYPE, &mut n as *mut i64 as *mut c_void);
        if ok == 0 {
            None
        } else {
            Some(n)
        }
    }

    pub fn onscreen_windows() -> Vec<Window> {
        let mut out = Vec::new();
        unsafe {
            let list = CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly, kCGNullWindowID);
            if list.is_null() {
                return out;
            }
            for i in 0..CFArrayGetCount(list as *const c_void) {
                let dict = CFArrayGetValueAtIndex(list as *const c_void, i);
                if dict.is_null() {
                    continue;
                }
                let Some(pid) = number(dict, kCGWindowOwnerPID as *const c_void) else {
                    continue;
                };
                let Some(layer) = number(dict, kCGWindowLayer as *const c_void) else {
                    continue;
                };
                let bounds = CFDictionaryGetValue(dict, kCGWindowBounds as *const c_void);
                if bounds.is_null() {
                    continue;
                }
                let mut rect = CGRect::default();
                if CGRectMakeWithDictionaryRepresentation(bounds, &mut rect) == 0 {
                    continue;
                }
                out.push(Window { pid, layer, rect });
            }
            CFRelease(list as *const c_void);
        }
        out
    }
}

#[cfg(target_os = "macos")]
mod apps {
    use core_foundation::base::TCFType;
    use core_foundation::string::{CFString, CFStringRef};
    use std::cell::RefCell;
    use std::collections::HashMap;
    use std::ffi::c_void;
    use std::path::Path;

    const MAX_CACHE_ENTRIES: usize = 128;

    #[link(name = "proc")]
    extern "C" {
        fn proc_pidpath(pid: i32, buffer: *mut u8, buffersize: u32) -> i32;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFDataCreate(allocator: *const c_void, bytes: *const u8, length: isize) -> *const c_void;
        fn CFPropertyListCreateWithData(
            allocator: *const c_void,
            data: *const c_void,
            options: usize,
            format: *mut isize,
            error: *mut *const c_void,
        ) -> *const c_void;
        fn CFGetTypeID(cf: *const c_void) -> usize;
        fn CFDictionaryGetTypeID() -> usize;
        fn CFStringGetTypeID() -> usize;
        fn CFDictionaryGetValue(theDict: *const c_void, key: *const c_void) -> *const c_void;
        fn CFRelease(cf: *const c_void);
    }

    thread_local! {
        /// `.app` 包路径 → 是不是游戏：按 bundle 路径而非 pid 缓存，既规避 PID 复用误判，也避免跨次启动重复读盘
        static CACHE: RefCell<HashMap<String, bool>> = RefCell::new(HashMap::new());
    }

    /// 从可执行文件路径提取 `.app` 包根路径：`/Applications/Foo.app/Contents/MacOS/Foo` → `/Applications/Foo.app`
    pub fn app_bundle_path(exec_path: &str) -> Option<&str> {
        let idx = exec_path.find("/Contents/MacOS/")?;
        Some(&exec_path[..idx])
    }

    /// 全屏的是不是游戏：进程内直接用 CoreFoundation 解析 `Info.plist`（兼容 XML 与二进制 plist），
    /// 读 `LSApplicationCategoryType` 是否以 `public.app-category.games` 开头，无需 fork `/usr/bin/defaults`。
    pub fn is_game(pid: i64) -> bool {
        let mut buf = vec![0u8; 4096];
        let len = unsafe { proc_pidpath(pid as i32, buf.as_mut_ptr(), buf.len() as u32) };
        if len <= 0 {
            return false;
        }
        let path = String::from_utf8_lossy(&buf[..len as usize]);
        let Some(bundle) = app_bundle_path(&path) else {
            return false;
        };
        if let Some(hit) = CACHE.with(|c| c.borrow().get(bundle).copied()) {
            return hit;
        }
        let result = is_game_plist(Path::new(bundle).join("Contents/Info.plist").as_path());
        CACHE.with(|c| {
            let mut map = c.borrow_mut();
            if map.len() >= MAX_CACHE_ENTRIES {
                map.clear();
            }
            map.insert(bundle.to_string(), result);
        });
        result
    }

    pub fn is_game_plist(plist_path: &Path) -> bool {
        let Ok(bytes) = std::fs::read(plist_path) else {
            return false;
        };
        if bytes.is_empty() {
            return false;
        }
        unsafe {
            let data = CFDataCreate(std::ptr::null(), bytes.as_ptr(), bytes.len() as isize);
            if data.is_null() {
                return false;
            }
            let plist = CFPropertyListCreateWithData(
                std::ptr::null(),
                data,
                0,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            );
            CFRelease(data);
            if plist.is_null() {
                return false;
            }
            let mut is_game = false;
            if CFGetTypeID(plist) == CFDictionaryGetTypeID() {
                let key = CFString::new("LSApplicationCategoryType");
                let value = CFDictionaryGetValue(plist, key.as_concrete_TypeRef() as *const c_void);
                if !value.is_null() && CFGetTypeID(value) == CFStringGetTypeID() {
                    let category = CFString::wrap_under_get_rule(value as CFStringRef).to_string();
                    is_game = category.trim().starts_with("public.app-category.games");
                }
            }
            CFRelease(plist);
            is_game
        }
    }

    #[cfg(test)]
    mod tests {
        use super::{app_bundle_path, is_game_plist};

        #[test]
        fn extracts_bundle_path() {
            assert_eq!(
                app_bundle_path("/Applications/Hades.app/Contents/MacOS/Hades"),
                Some("/Applications/Hades.app")
            );
            assert_eq!(app_bundle_path("/usr/bin/python3"), None);
        }

        #[test]
        fn parses_xml_info_plist_category() {
            let dir = tempfile::tempdir().unwrap();
            let game_plist = dir.path().join("game.plist");
            std::fs::write(
                &game_plist,
                r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>LSApplicationCategoryType</key>
  <string>public.app-category.games.action</string>
</dict></plist>"#,
            )
            .unwrap();
            assert!(is_game_plist(&game_plist));

            let editor_plist = dir.path().join("editor.plist");
            std::fs::write(
                &editor_plist,
                r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>LSApplicationCategoryType</key>
  <string>public.app-category.developer-tools</string>
</dict></plist>"#,
            )
            .unwrap();
            assert!(!is_game_plist(&editor_plist));
        }
    }
}

#[cfg(target_os = "macos")]
fn covers(x: f64, y: f64, w: f64, h: f64, mx: f64, my: f64, mw: f64, mh: f64) -> bool {
    // 原生全屏窗口被菜单栏下推（实测 y=33、高 = 屏高-33），所以按底边对齐判铺满，
    // 而不是直接比高度；这与 Windows 侧「≥98% 覆盖」的口径等价。
    w > 0.0
        && h > 0.0
        && (x - mx).abs() <= 2.0
        && (w - mw).abs() <= mw * 0.02
        && y >= my - 2.0
        && ((y + h) - (my + mh)).abs() <= mh * 0.02
}

fn probe(app: &AppHandle) -> bool {
    #[cfg(target_os = "windows")]
    {
        let Some((_hwnd, pid, class, rect)) = win::foreground() else {
            return false;
        };
        // 桌面/任务栏/自身窗口不算全屏应用
        if pid == unsafe { win::GetCurrentProcessId() } {
            return false;
        }
        if [
            "Progman",
            "WorkerW",
            "Shell_TrayWnd",
            "Shell_InputCanvasTopLevelWindowClass",
        ]
        .contains(&class.as_str())
        {
            return false;
        }
        if let Ok(monitors) = app.available_monitors() {
            return monitors.iter().any(|m| {
                let p = m.position();
                let s = m.size();
                covers_display(
                    &rect,
                    p.x as f64,
                    p.y as f64,
                    s.width as f64,
                    s.height as f64,
                    m.scale_factor(),
                )
            });
        }
        false
    }
    #[cfg(target_os = "macos")]
    {
        let own = std::process::id() as i64;
        let Ok(monitors) = app.available_monitors() else {
            return false;
        };
        // macOS 上全屏本身不再一律免打扰：浏览器 / 编辑器全屏时你还在干活。
        // 只认两类：全屏 + 正在播放媒体（视频），或全屏的是游戏（按 App 类别自动认，
        // 不用用户填白名单）；全屏会议另外由 meeting 的麦克风占用检测负责。
        let playing = crate::hearing::is_media_playing();
        let windows = mac::onscreen_windows();
        windows.iter().any(|w| {
            // 只看普通应用窗口层（0）：菜单栏 24、控制中心 25、全屏附属条 26、
            // 通知中心 21 以及壁纸/Dock 的负层级窗口都可能整屏大小，必须排除。
            if w.layer != 0 || w.pid == own {
                return false;
            }
            let covered = monitors.iter().any(|m| {
                let s = m.scale_factor();
                let p = m.position();
                let sz = m.size();
                covers(
                    w.rect.origin.x,
                    w.rect.origin.y,
                    w.rect.size.width,
                    w.rect.size.height,
                    p.x as f64 / s,
                    p.y as f64 / s,
                    sz.width as f64 / s,
                    sz.height as f64 / s,
                )
            });
            if !covered {
                return false;
            }
            playing || apps::is_game(w.pid)
        })
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let _ = app;
        false
    }
}

/** 3s 轮询；配置关闭时复位。onChange 在状态变化时触发 */
pub fn start_polling(app: AppHandle, on_change: impl Fn() + Send + 'static) {
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_secs(3));
        let detect = {
            let state = app.state::<crate::state::AppState>();
            let guard = state.store.lock().unwrap();
            guard.config.fullscreen_detect
        };
        if !detect {
            if FULLSCREEN.swap(false, Ordering::Relaxed) {
                on_change();
            }
            continue;
        }
        let fs = probe(&app);
        if FULLSCREEN.swap(fs, Ordering::Relaxed) != fs {
            on_change();
        }
    });
}
