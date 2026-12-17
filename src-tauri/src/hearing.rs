use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::config::Config;

/** 采样间隔；10 秒足够算分钟级时长，也远比一次音频采集轻 */
const POLL_SECS: u64 = 10;
/** 停顿超过这个时长才算一次真正的休息；几分钟的暂停不重置累计 */
const SESSION_GAP_SECS: u64 = 10 * 60;
/** 两次采样相隔超过这个时长，多半是休眠/卡顿，直接重置，避免把睡眠算成听歌 */
const MAX_TICK_SECS: u64 = 2 * 60;
/** 刚还在播、下一拍没探到「正在播放」时的宽限：切歌间隙、蓝牙抖动都按还在听算 */
const PLAY_GRACE_SECS: u64 = 30;

/** 正在播放媒体（macOS 全屏免打扰判断「全屏 + 在播媒体」时读它） */
static MEDIA_PLAYING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

pub fn is_media_playing() -> bool {
    MEDIA_PLAYING.load(std::sync::atomic::Ordering::Relaxed)
}

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HearingStatus {
    pub supported: bool,
    pub device_name: Option<String>,
    /// 最终判断（已叠加用户对这台设备的纠正）
    pub headphones: bool,
    /// 自动判断的结果（未叠加纠正）；界面用它解释「为什么算耳机」
    pub auto_headphones: bool,
    /// 用户对这台设备的指定：auto / headphones / speakers
    pub override_kind: String,
    pub playing: bool,
    pub accumulated_seconds: u64,
    pub interval_minutes: u32,
    pub pending: bool,
    pub suppressed: bool,
    pub last_error: Option<String>,
}

fn status_cell() -> &'static Mutex<HearingStatus> {
    static CELL: OnceLock<Mutex<HearingStatus>> = OnceLock::new();
    CELL.get_or_init(|| Mutex::new(HearingStatus::default()))
}

pub fn snapshot() -> HearingStatus {
    status_cell().lock().unwrap().clone()
}

fn publish(status: HearingStatus) {
    *status_cell().lock().unwrap() = status;
}

#[derive(Clone)]
struct Probe {
    supported: bool,
    device_name: Option<String>,
    headphones: bool,
    playing: bool,
    error: Option<String>,
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn unsupported(error: &str) -> Probe {
    Probe {
        supported: false,
        device_name: None,
        headphones: false,
        playing: false,
        error: Some(error.into()),
    }
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
fn probe_error(error: String) -> Probe {
    Probe {
        supported: true,
        device_name: None,
        headphones: false,
        playing: false,
        error: Some(error),
    }
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
fn is_headphone_name(name: &str) -> bool {
    let name = name.to_lowercase();
    ["headphone", "headset", "earbud", "airpods", "buds", "耳机", "耳麦"]
        .iter()
        .any(|word| name.contains(word))
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
fn is_speaker_name(name: &str) -> bool {
    let name = name.to_lowercase();
    ["speaker", "soundbar", "homepod", "display", "monitor", "tv", "电视", "音响", "音箱"]
        .iter()
        .any(|word| name.contains(word))
}

/** 累计的是“耳机实际在播放”的秒数，不是墙上时间；短停顿不清零。 */
#[derive(Default)]
struct Tracker {
    accumulated: u64,
    gap: u64,
    pending: bool,
    /** 还剩多少秒的「当作还在播」宽限，用来跨过切歌间隙 */
    grace: u64,
}

impl Tracker {
    fn reset(&mut self) {
        *self = Tracker::default();
    }

    fn tick(&mut self, elapsed: u64, probe: &Probe, interval_secs: u64) {
        if !probe.supported {
            self.reset();
            return;
        }
        if elapsed > MAX_TICK_SECS {
            self.reset();
            return;
        }
        let delta = elapsed;
        if probe.headphones && probe.playing {
            self.accumulated += delta;
            self.gap = 0;
            self.grace = PLAY_GRACE_SECS;
        } else if probe.headphones && self.grace > 0 {
            // macOS 的「设备是否在运行」在切歌、缓冲区排空的瞬间会掉成 false；
            // 刚播过的 30 秒内仍按在听算，否则一首歌下来只记到几十秒
            let counted = delta.min(self.grace);
            self.accumulated += counted;
            self.grace -= counted;
            self.gap += delta;
        } else {
            self.gap += delta;
            if self.gap > SESSION_GAP_SECS {
                self.reset();
            }
        }
        if self.accumulated >= interval_secs {
            self.pending = true;
        }
    }

    fn take_fire(&mut self) -> bool {
        if !self.pending {
            return false;
        }
        self.reset();
        true
    }
}

fn is_suppressed(app: &AppHandle, cfg: &Config) -> bool {
    let now = chrono::Local::now();
    if cfg.paused
        || cfg
            .paused_until
            .is_some_and(|until| until > now.timestamp_millis())
    {
        return true;
    }
    if cfg.headphone_ignore_dnd {
        return false;
    }
    let pomodoro = app
        .state::<crate::state::AppState>()
        .pomodoro
        .is_suppressing();
    pomodoro
        || crate::meeting::is_meeting()
        || (cfg.fullscreen_detect && crate::fullscreen::is_fullscreen_app())
        || crate::schedule::in_quiet_hours(cfg.quiet_enabled, &cfg.quiet_start, &cfg.quiet_end, now)
}

pub fn start(app: AppHandle) {
    std::thread::spawn(move || {
        platform::init();
        let mut tracker = Tracker::default();
        let mut last = Instant::now();
        let mut was_gaining = false;
        loop {
            let now = Instant::now();
            let elapsed = now.duration_since(last).as_secs();
            last = now;

            let cfg = {
                let state = app.state::<crate::state::AppState>();
                let cfg = state.store.lock().unwrap().config.clone();
                cfg
            };
            let mut probe = platform::probe();
            // 自动判断只认设备名与连接方式，认错的时候由用户逐台纠正；
            // 纠正表挂在设备名上，换回别的设备自然回到自动判断。
            let override_kind = probe
                .device_name
                .as_ref()
                .and_then(|name| {
                    cfg.headphone_devices
                        .iter()
                        .find(|device| &device.name == name)
                        .map(|device| device.kind.clone())
                })
                .unwrap_or_else(|| "auto".into());
            let auto_headphones = probe.headphones;
            match override_kind.as_str() {
                "headphones" => probe.headphones = true,
                "speakers" => probe.headphones = false,
                _ => {}
            }
            if cfg.headphone_reminder {
                let before = tracker.accumulated;
                tracker.tick(
                    elapsed,
                    &probe,
                    cfg.headphone_interval_minutes as u64 * 60,
                );
                /* 用前后差值只记「这一拍真正听进去的秒数」：tick 里长停顿或休眠会
                   reset 掉累计，差值天然把被丢掉的部分排除在外。
                   cfg 的 store 锁在上面就已经放掉了，这里只碰 stats 自己的锁，
                   两把锁不会互相等。 */
                let gained = tracker.accumulated.saturating_sub(before);
                if gained > 0 {
                    app.state::<crate::state::AppState>()
                        .stats
                        .add_hearing_seconds_throttled(gained);
                    was_gaining = true;
                } else if was_gaining {
                    app.state::<crate::state::AppState>().stats.flush();
                    was_gaining = false;
                }
            } else {
                tracker.reset();
                if was_gaining {
                    app.state::<crate::state::AppState>().stats.flush();
                    was_gaining = false;
                }
            }

            let suppressed = is_suppressed(&app, &cfg);
            if cfg.headphone_reminder && tracker.pending && !suppressed {
                let listened_minutes = tracker.accumulated / 60;
                tracker.take_fire();
                app.state::<crate::state::AppState>().stats.flush();
                was_gaining = false;
                let text = format!(
                    "已经戴耳机听了约 {listened_minutes} 分钟，摘下来让耳朵休息几分钟吧。"
                );
                crate::remind::send_health(&app, &text);
            }

            MEDIA_PLAYING.store(probe.playing, std::sync::atomic::Ordering::Relaxed);
            publish(HearingStatus {
                supported: probe.supported,
                device_name: probe.device_name,
                headphones: probe.headphones,
                auto_headphones,
                override_kind,
                playing: probe.playing,
                accumulated_seconds: tracker.accumulated,
                interval_minutes: cfg.headphone_interval_minutes,
                pending: tracker.pending,
                suppressed,
                last_error: probe.error,
            });
            std::thread::sleep(Duration::from_secs(POLL_SECS));
        }
    });
}

#[cfg(target_os = "windows")]
mod platform {
    use super::{is_headphone_name, is_speaker_name, probe_error, Probe};
    use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
    use windows::Win32::Media::Audio::Endpoints::{IAudioEndpointVolume, IAudioMeterInformation};
    use windows::Win32::Media::Audio::{
        eMultimedia, eRender, Headphones, Headset, IMMDeviceEnumerator, MMDeviceEnumerator,
        PKEY_AudioEndpoint_FormFactor, Speakers,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED, STGM_READ,
    };
    use windows::Win32::System::Variant::{VT_LPWSTR, VT_UI4};

    pub fn init() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
    }

    pub fn probe() -> Probe {
        unsafe { probe_inner() }
    }

    unsafe fn probe_inner() -> Probe {
        let enumerator: IMMDeviceEnumerator =
            match CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL) {
                Ok(value) => value,
                Err(error) => return probe_error(format!("音频设备枚举失败: {error}")),
            };
        let device = match enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia) {
            Ok(value) => value,
            Err(error) => return probe_error(format!("默认输出设备读取失败: {error}")),
        };
        let store = match device.OpenPropertyStore(STGM_READ) {
            Ok(value) => value,
            Err(error) => return probe_error(format!("输出设备属性读取失败: {error}")),
        };

        let form = store
            .GetValue(&PKEY_AudioEndpoint_FormFactor)
            .ok()
            .map(|value| {
                let inner = &value.Anonymous.Anonymous;
                (inner.vt == VT_UI4).then(|| inner.Anonymous.uintVal)
            })
            .flatten();

        let name_value = store.GetValue(&PKEY_Device_FriendlyName).ok();
        let name = name_value
            .as_ref()
            .map(|value| {
                let inner = &value.Anonymous.Anonymous;
                if inner.vt == VT_LPWSTR {
                    inner.Anonymous.pwszVal.to_string().unwrap_or_default()
                } else {
                    String::new()
                }
            })
            .unwrap_or_default();

        let meter: IAudioMeterInformation = match device.Activate(CLSCTX_ALL, None) {
            Ok(value) => value,
            Err(error) => return probe_error(format!("音频峰值计读取失败: {error}")),
        };
        let volume: IAudioEndpointVolume = match device.Activate(CLSCTX_ALL, None) {
            Ok(value) => value,
            Err(error) => return probe_error(format!("输出音量读取失败: {error}")),
        };
        let peak = meter.GetPeakValue().unwrap_or(0.0);
        let muted = volume.GetMute().map(|value| value.as_bool()).unwrap_or(false);

        let by_form = form.is_some_and(|value| {
            value == Headphones.0 as u32 || value == Headset.0 as u32
        });
        let speakers = form.is_some_and(|value| value == Speakers.0 as u32);
        let headphones = if by_form {
            true
        } else if speakers {
            false
        } else {
            is_headphone_name(&name) && !is_speaker_name(&name)
        };

        Probe {
            supported: true,
            device_name: (!name.is_empty()).then_some(name),
            headphones,
            playing: !muted && peak > 0.0005,
            error: None,
        }
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use super::{is_headphone_name, is_speaker_name, probe_error, Probe};
    use coreaudio::{
        AudioObject, MissingElement, Scope, System, TransportType, DEVICE_DATA_SOURCE,
        DEVICE_IS_RUNNING_SOMEWHERE, DEVICE_NAME, DEVICE_OUTPUT_MUTE, DEVICE_TRANSPORT_TYPE,
    };

    pub fn init() {}

    pub fn probe() -> Probe {
        let system = AudioObject::<System>::default();
        let device = match system.current_device(Scope::Output) {
            Ok(value) => value,
            Err(error) => return probe_error(format!("默认输出设备读取失败: {error:?}")),
        };
        let name: String = device.get_property(DEVICE_NAME).unwrap_or_default();
        let transport: TransportType = device
            .get_property(DEVICE_TRANSPORT_TYPE)
            .unwrap_or(TransportType::Unknown(0));
        let running: bool = device
            .get_property(DEVICE_IS_RUNNING_SOMEWHERE)
            .unwrap_or(false);
        let muted: bool = device
            .get_property(DEVICE_OUTPUT_MUTE.for_element(0))
            .unwrap_or(false);

        let headphones = match transport {
            TransportType::BuiltIn => match device.get_property(DEVICE_DATA_SOURCE.for_element(0)) {
                Ok(source) if source == fourcc(b"hdpn") => true,
                Ok(source) if source == fourcc(b"ispk") => false,
                _ => is_headphone_name(&name) && !is_speaker_name(&name),
            },
            /* 蓝牙音箱确实会被当耳机；先按名字排除 common speaker，再默认蓝牙为耳机 */
            TransportType::Bluetooth | TransportType::BluetoothLE => !is_speaker_name(&name),
            TransportType::USB | TransportType::Thunderbolt | TransportType::FireWire => {
                is_headphone_name(&name) && !is_speaker_name(&name)
            }
            _ => false,
        };

        Probe {
            supported: true,
            device_name: (!name.is_empty()).then_some(name),
            headphones,
            playing: running && !muted,
            error: None,
        }
    }

    fn fourcc(bytes: &[u8; 4]) -> u32 {
        u32::from_be_bytes(*bytes)
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
mod platform {
    use super::{unsupported, Probe};

    pub fn init() {}
    pub fn probe() -> Probe {
        unsupported("听觉健康检测仅支持 Windows / macOS")
    }
}

#[cfg(test)]
mod tests {
    use super::{Probe, Tracker};

    fn probe(headphones: bool, playing: bool) -> Probe {
        Probe {
            supported: true,
            device_name: None,
            headphones,
            playing,
            error: None,
        }
    }

    fn play(tracker: &mut Tracker, seconds: u64) {
        for _ in 0..seconds / 10 {
            tracker.tick(10, &probe(true, true), 60 * 60);
        }
    }

    fn pause(tracker: &mut Tracker, seconds: u64) {
        for _ in 0..seconds / 10 {
            tracker.tick(10, &probe(true, false), 60 * 60);
        }
    }

    #[test]
    fn short_gaps_between_tracks_still_count() {
        let mut tracker = Tracker::default();
        // 每 30 秒里只有前 10 秒探到在播：像切歌间隙 / 蓝牙抖动
        for _ in 0..60 {
            tracker.tick(10, &probe(true, true), 60 * 60);
            tracker.tick(10, &probe(true, false), 60 * 60);
            tracker.tick(10, &probe(true, false), 60 * 60);
        }
        assert!(tracker.accumulated >= 29 * 60, "宽限应把间隙盖住，实际 {}", tracker.accumulated);
    }

    #[test]
    fn short_break_does_not_reset_accumulation() {
        let mut tracker = Tracker::default();
        play(&mut tracker, 30 * 60);
        pause(&mut tracker, 3 * 60);
        play(&mut tracker, 30 * 60);
        assert!(tracker.pending, "3 分钟停顿不应清掉前 30 分钟");
    }

    #[test]
    fn long_break_resets_accumulation() {
        let mut tracker = Tracker::default();
        play(&mut tracker, 30 * 60);
        pause(&mut tracker, 11 * 60);
        play(&mut tracker, 30 * 60);
        assert!(!tracker.pending, "11 分钟停顿应视为一次休息");
    }

    #[test]
    fn speaker_time_does_not_count() {
        let mut tracker = Tracker::default();
        for _ in 0..(60 * 60 / 10) {
            tracker.tick(10, &probe(false, true), 60 * 60);
        }
        assert!(!tracker.pending, "扬声器播放不应累计耳机时长");
    }

    #[test]
    fn firing_resets_for_the_next_interval() {
        let mut tracker = Tracker::default();
        play(&mut tracker, 60 * 60);
        assert!(tracker.pending);
        assert!(tracker.take_fire());
        assert_eq!(tracker.accumulated, 0);
        play(&mut tracker, 60 * 60);
        assert!(tracker.pending);
    }

    #[test]
    #[ignore = "需要真实音频设备，手动诊断用"]
    fn platform_probe_smoke() {
        super::platform::init();
        let probe = super::platform::probe();
        println!(
            "hearing probe: supported={} name={:?} headphones={} playing={} error={:?}",
            probe.supported, probe.device_name, probe.headphones, probe.playing, probe.error
        );
    }

    #[test]
    fn sleep_jump_resets() {
        let mut tracker = Tracker::default();
        play(&mut tracker, 600);
        tracker.tick(5 * 60, &probe(true, true), 60 * 60);
        assert_eq!(tracker.accumulated, 0);
    }
}
