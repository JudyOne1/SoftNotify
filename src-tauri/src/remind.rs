use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_notification::NotificationExt;

use crate::schedule::{in_quiet_hours, pick_escalation, pick_template, pick_text};

use crate::state::AppState;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ReminderPayload {
    pub text: String,
    pub sound: bool,
    pub preview: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delivery_id: Option<u64>,
    pub volume: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub item_id: Option<String>,
    /// 条目类型：reminder / schedule / todo；弹幕「完成了」据此决定是否勾掉待办
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sound_preset: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice_clip_id: Option<String>,
    /// 语音升级档：L1 常规 / L2 第二次贪睡。渲染层据此选 `id__L1` / `id__L2`。
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice_level: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice_volume: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice_gap_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strict: Option<bool>,
    /// 常驻不消失：浮层侧飘完再飘 / 卡片一直留着
    #[serde(skip_serializing_if = "Option::is_none")]
    pub persist: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub escalate: Option<u32>,
    /// 强提醒：严格模式，或重要提醒开启了追到点。手动测试与待办不进来
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strong: Option<bool>,
    /// 强提醒只在发声的那块浮层里渲染，避免多屏各挂一份
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strong_host: Option<bool>,
    /// 今天已打卡次数，让弹幕上的「完成了」有落点
    #[serde(skip_serializing_if = "Option::is_none")]
    pub today_count: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub daily_goal: Option<u32>,
}

fn voice_clip_id(item_id: Option<&str>, name: Option<&str>, text: &str) -> &'static str {
    // 预设名精确匹配优先：自定义文案不该把类别带偏
    match name.unwrap_or_default() {
        "喝水" => return "water",
        "护眼" => return "eye",
        "拉伸" => return "stretch",
        "该睡觉啦" => return "sleep",
        "午休一下" => return "nap",
        "下班打卡" => return "offwork",
        _ => {}
    }
    let value = format!(
        "{} {} {}",
        item_id.unwrap_or_default(),
        name.unwrap_or_default(),
        text
    );
    let lower = value.to_ascii_lowercase();
    if value.contains("水") || lower.contains("water") {
        "water"
    } else if value.contains("眼睛") || value.contains("屏幕") || value.contains("护眼") || value.contains("远处") || value.contains("窗外") {
        "eye"
    } else if value.contains("拉伸") || value.contains("伸展") || value.contains("肩颈") || value.contains("伸个懒腰") {
        "stretch"
    } else if value.contains("姿势") || value.contains("坐直") || value.contains("站起来") || value.contains("坐久") || value.contains("走两步") {
        "posture"
    } else if value.contains("专注") || value.contains("番茄") {
        "focus-complete"
    } else if value.contains("休息结束") || value.contains("继续加油") || value.contains("准备好再继续") {
        "break-end"
    } else if value.contains("睡") || value.contains("晚安") {
        "sleep"
    } else if value.contains("午休") || value.contains("中午") {
        "nap"
    } else if value.contains("下班") || value.contains("打卡") {
        "offwork"
    } else if value.contains("待办") || value.contains("事项") || lower.contains("todo") {
        "todo"
    } else if value.contains("休息") || value.contains("放松") || value.contains("歇") {
        "rest"
    } else {
        "generic"
    }
}

/// 语音升级档：只在第二次贪睡播 L2；追到点的 nag 不播语音（视觉已经在追）。
fn voice_level_for(escalate_enabled: bool, escalate_level: u32, from_nag: bool) -> Option<String> {
    if from_nag {
        return None;
    }
    if escalate_enabled && escalate_level == 2 {
        Some("L2".into())
    } else {
        Some("L1".into())
    }
}

fn resolve_voice_clip(
    choice: Option<&str>,
    item_id: Option<&str>,
    name: Option<&str>,
    text: &str,
    default_off: bool,
) -> Option<String> {
    match choice {
        Some("off") => None,
        Some(clip) => Some(clip.to_string()),
        None if default_off => None,
        None => Some(voice_clip_id(item_id, name, text).to_string()),
    }
}

/** 同一提醒的系统通知用固定 id：追到点重复触发时替换旧通知，而不是堆一串 */
fn notification_id(item_id: &str) -> i32 {
    let mut hash: u32 = 2_166_136_261;
    for byte in item_id.as_bytes() {
        hash ^= u32::from(*byte);
        hash = hash.wrapping_mul(16_777_619);
    }
    (hash & 0x7fff_ffff) as i32
}

/** 自定义音频：file 模式且已选文件时下发绝对路径，bridge 层转 asset 协议 URL */
fn audio_url(app: &AppHandle, cfg: &crate::config::Config) -> Option<String> {
    if cfg.audio_mode == "file" && !cfg.audio_file_name.is_empty() {
        crate::audio::audio_path(app, &cfg.audio_file_name).map(|p| p.to_string_lossy().to_string())
    } else {
        None
    }
}

/// 强提醒只包括「不处理就会持续打扰」的两类：严格模式与开启追到点的重要提醒。
/// 手动测试只响一次，待办另有提前量语义，都不进常驻栈。
fn is_strong(strict: bool, high: bool, important_repeat: bool, manual: bool, is_todo: bool) -> bool {
    !manual && !is_todo && (strict || (high && important_repeat))
}

#[derive(PartialEq, Eq)]
pub enum Delivery {
    Overlay,
    System,
    Suppressed,
    Failed,
}

/// 测试使用实际样式，但不参与调度、节日计数、历史与强提醒存储。
pub fn remind(
    app: &AppHandle,
    item_id: &str,
    manual: bool,
    escalate_level: u32,
    from_nag: bool,
) -> Delivery {
    let state: State<AppState> = app.state();
    let cfg = state.store.lock().unwrap().config.clone();

    let now = chrono::Local::now();
    let temporary_pause = cfg
        .paused_until
        .is_some_and(|until| until > now.timestamp_millis());
    if !manual {
        let Some(item) = cfg.find_item(item_id) else { return Delivery::Failed };
        // 一次性日程首次触发后会自动停用，仍应允许这次提醒的延后或追提醒。
        let retry_once = escalate_level > 0
            && matches!(item, crate::config::ItemRef::Schedule(s) if s.date.is_some());
        if !item.enabled() && !retry_once {
            return Delivery::Failed;
        }
    }
    static NEXT_DELIVERY: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let mut payload = ReminderPayload {
        text: String::new(),
        preview: manual,
        delivery_id: (!manual).then(|| NEXT_DELIVERY.fetch_add(1, std::sync::atomic::Ordering::Relaxed)),
        sound: cfg.sound_enabled,
        volume: cfg.volume,
        audio_url: audio_url(app, &cfg),
        item_id: Some(item_id.to_string()),
        source: cfg.find_item(item_id).map(|item| item.source().to_string()),
        name: None,
        priority: None,
        sound_preset: None,
        voice_clip_id: None,
        voice_level: None,
        voice_volume: Some(cfg.voice_volume),
        voice_gap_ms: Some(cfg.voice_gap_ms),
        strict: None,
        persist: None,
        escalate: None,
        strong: None,
        strong_host: None,
        today_count: None,
        daily_goal: None,
    };

    let is_todo = matches!(cfg.find_item(item_id), Some(item) if item.is_todo());
    let (ignore_quiet, high, strict, voice_choice, per_item_notify) = match cfg.find_item(item_id) {
        Some(item) => {
            let (texts, night_texts, priority, preset, voice_clip, strict) = item.texts();
            // 待办的文案是算出来的一句人话，其余来源从文本池里随机挑
            payload.text = item
                .danmaku_text(now.timestamp_millis())
                .unwrap_or_else(|| pick_text(texts, night_texts, now));
            payload.name = Some(item.name().to_string());
            payload.priority = priority.map(|s| s.to_string());
            payload.sound_preset = preset.map(|s| s.to_string());
            payload.daily_goal = item.daily_goal().filter(|goal| *goal > 0);
            if !item.is_todo() {
                payload.today_count = Some(state.stats.today_count_for(item_id));
            }
            (
                item.ignore_quiet(),
                priority == Some("high"),
                strict,
                voice_clip.map(str::to_owned),
                item.system_notify(),
            )
        }
        None => {
            payload.text = pick_template();
            payload.item_id = None;
            (false, false, false, None, false)
        }
    };
    if strict {
        payload.strict = Some(true);
    }
    if !manual && cfg.find_item(item_id).is_some_and(|item| item.persist()) {
        payload.persist = Some(true);
    }
    // 提肛提醒走节奏卡：不飘弹幕，直接像严格模式那样进强提醒栈（并被持久化），
    // 手动测试同样如此——用户点「测试这条」要看到的就是那张卡。
    if cfg.find_item(item_id).is_some_and(|item| item.is_kegel()) {
        payload.strong = Some(true);
    }
    if is_strong(strict, high, cfg.important_repeat, manual, is_todo) {
        payload.strong = Some(true);
    }

    if !manual {
        let now_ms = now.timestamp_millis();
        let reason = if cfg.paused || temporary_pause {
            Some("paused")
        } else if cfg
            .muted_items
            .get(item_id)
            .is_some_and(|until| *until > now_ms)
        {
            Some("muted")
        } else if escalate_level == 0 && !from_nag && crate::snooze::is_snoozing(item_id, now_ms) {
            Some("snoozed")
        } else if state.pomodoro.is_suppressing() {
            Some("focus")
        } else if crate::meeting::is_meeting() {
            Some("meeting")
        } else if cfg.fullscreen_detect && crate::fullscreen::is_fullscreen_app() {
            Some("fullscreen")
        } else if !ignore_quiet && in_quiet_hours(cfg.quiet_enabled, &cfg.quiet_start, &cfg.quiet_end, now) {
            Some("quiet")
        } else {
            None
        };
        if let Some(reason) = reason {
            state.history.add(crate::history::HistoryEntry {
                text: payload.text,
                name: payload.name,
                item_id: payload.item_id,
                at: now.timestamp_millis(),
                result: Some(reason.into()),
            });
            crate::tray::refresh_tray(app);
            return Delivery::Suppressed;
        }
    }

    let escalate = cfg.escalate_enabled && escalate_level >= 2;
    if escalate && rand::random::<f64>() < 0.6 {
        payload.text = pick_escalation();
    }
    if escalate {
        payload.escalate = Some(escalate_level);
    }

    if cfg.voice_enabled {
        payload.voice_clip_id = resolve_voice_clip(
            voice_choice.as_deref(),
            payload.item_id.as_deref(),
            payload.name.as_deref(),
            &payload.text,
            is_todo,
        );
        payload.voice_level = voice_level_for(cfg.escalate_enabled, escalate_level, from_nag);
    }

    // 节日祝福只附加在当天第一条弹幕上
    if !manual && cfg.festival_enabled {
        let today = crate::stats::today_str(now.date_naive());
        let mut shown = state.festival_shown_on.lock().unwrap();
        if *shown != today {
            if let Some(greeting) = crate::festivals::festival_greeting(now) {
                payload.text = format!("{greeting}！{}", payload.text);
                *shown = today;
            }
        }
    }

    let name = cfg.find_item(item_id).map(|i| i.name().to_string());
    let delivered = crate::overlay::broadcast(app, &cfg, payload.clone());
    // 强提醒要「处理完才消失」：先落到后端，浮层重建或应用重启时还能重放。
    // 只在真的投递到浮层时记，避免浮层不可用时留下一张永远点不掉的卡片。
    if !manual && payload.strong == Some(true) && delivered > 0 {
        state.strong.upsert(crate::strong::PendingStrong {
            id: item_id.to_string(),
            name: payload.name.clone(),
            text: payload.text.clone(),
            strict: payload.strict == Some(true),
            at: now.timestamp_millis(),
        });
    }
    // 重要的那条没被点就追：每 2 分钟一次、最多 3 次，完成或忽略即停。
    // 手动测试与待办本身不追（待办的事后提醒另有它自己的提前量语义）。
    if high && cfg.important_repeat && delivered > 0 && !manual && !is_todo && !from_nag {
        let nag_app = app.clone();
        let nag_id = item_id.to_string();
        crate::nag::arm(&nag_id, move |id, level| {
            remind(&nag_app, &id, false, level, true);
        });
    }
    // 弹幕没送达时系统通知是兜底；此外「这条提醒勾了」或「重要提醒 + 全局开关」都会额外发一条
    let request_system = delivered == 0 || (!manual && (per_item_notify || (high && cfg.high_priority_notify)));

    let system_notified = if request_system {
        let title = cfg
            .find_item(item_id)
            .map(|i| format!("SoftNotify · {}", i.name()))
            .unwrap_or_else(|| "SoftNotify".into());
        let builder = app
            .notification()
            .builder()
            .title(title)
            .body(payload.text.clone());
        // 追到点会重复触发；固定 id + group 让同一条提醒替换旧通知而不是堆在通知中心
        let builder = if manual || item_id.is_empty() {
            builder
        } else {
            builder.id(notification_id(item_id)).group("softnotify")
        };
        builder.show().is_ok()
    } else {
        false
    };
    let delivery = if delivered > 0 {
        Delivery::Overlay
    } else if system_notified {
        Delivery::System
    } else {
        Delivery::Failed
    };
    if manual {
        return delivery;
    }

    let result = match (delivered > 0, system_notified) {
        (true, true) => "overlay+system",
        (true, false) => "overlay",
        (false, true) => "system",
        (false, false) => "failed",
    };
    state.history.add(crate::history::HistoryEntry {
        text: payload.text.clone(),
        name,
        item_id: Some(item_id.to_string()),
        at: now.timestamp_millis(),
        result: Some(result.into()),
    });

    drop(state);
    crate::tray::refresh_tray(app);
    delivery
}

/// 直接广播弹幕（番茄钟结束/补打卡确认等，豁免静默规则）。
/// `voice_clip` 显式指定语音类别；None = 不播语音（不再按关键词猜，避免庆祝/报错被朗读）。
pub fn send_direct(app: &AppHandle, text: &str, sound: bool, volume: f64, voice_clip: Option<&str>) {
    let cfg = app.state::<AppState>().store.lock().unwrap().config.clone();
    let payload = ReminderPayload {
        text: text.to_string(),
        preview: false,
        delivery_id: None,
        sound,
        volume,
        audio_url: audio_url(app, &cfg),
        item_id: None,
        source: None,
        name: None,
        priority: None,
        sound_preset: Some(cfg.sound_preset.clone()),
        voice_clip_id: cfg
            .voice_enabled
            .then(|| voice_clip.map(|s| s.to_string()))
            .flatten(),
        voice_level: voice_clip.map(|_| "L1".to_string()),
        voice_volume: Some(cfg.voice_volume),
        voice_gap_ms: Some(cfg.voice_gap_ms),
        strict: None,
        persist: None,
        escalate: None,
        strong: None,
        strong_host: None,
        today_count: None,
        daily_goal: None,
    };
    if crate::overlay::broadcast(app, &cfg, payload) == 0 {
        let _ = app
            .notification()
            .builder()
            .title("SoftNotify")
            .body(text)
            .show();
    }
}

/// 听觉健康提醒的语音：全局语音开启时使用内部 hearing clip（L1）。
fn health_voice(cfg: &crate::config::Config) -> (Option<String>, Option<String>, Option<f64>, Option<u64>) {
    if cfg.voice_enabled {
        (
            Some("hearing".into()),
            Some("L1".into()),
            Some(cfg.voice_volume),
            Some(cfg.voice_gap_ms),
        )
    } else {
        (None, None, None, None)
    }
}

/// 听觉健康提醒：弹幕优先；全局语音开启时追加 internal hearing 语音。
pub fn send_health(app: &AppHandle, text: &str) {
    let cfg = app
        .state::<AppState>()
        .store
        .lock()
        .unwrap()
        .config
        .clone();
    let (voice_clip_id, voice_level, voice_volume, voice_gap_ms) = health_voice(&cfg);
    let payload = ReminderPayload {
        text: text.to_string(),
        preview: false,
        delivery_id: None,
        sound: false,
        volume: 0.0,
        audio_url: None,
        item_id: None,
        source: None,
        name: Some("听觉健康".into()),
        priority: None,
        sound_preset: None,
        voice_clip_id,
        voice_level,
        voice_volume,
        voice_gap_ms,
        strict: None,
        persist: None,
        escalate: None,
        strong: None,
        strong_host: None,
        today_count: None,
        daily_goal: None,
    };
    let delivered = crate::overlay::broadcast(app, &cfg, payload);
    let result = if delivered > 0 {
        "overlay"
    } else {
        let _ = app
            .notification()
            .builder()
            .title("SoftNotify · 听觉健康")
            .body(text)
            .show();
        "system"
    };
    app.state::<AppState>()
        .history
        .add(crate::history::HistoryEntry {
            text: text.to_string(),
            name: Some("听觉健康".into()),
            item_id: None,
            at: chrono::Local::now().timestamp_millis(),
            result: Some(result.into()),
        });
}

#[cfg(test)]
mod tests {
    use super::{health_voice, is_strong, notification_id, resolve_voice_clip, voice_clip_id, voice_level_for};

    #[test]
    fn notification_id_is_stable_per_item() {
        assert_eq!(notification_id("r1"), notification_id("r1"));
        assert_ne!(notification_id("r1"), notification_id("r2"));
    }

    #[test]
    fn strong_covers_strict_and_nagging_important() {
        assert!(is_strong(true, false, false, false, false), "严格模式必须进常驻栈");
        assert!(is_strong(false, true, true, false, false), "重要 + 追到点必须进常驻栈");
        assert!(!is_strong(false, true, false, false, false), "重要但没开追到点只是普通提醒");
        assert!(!is_strong(true, false, false, true, false), "手动试听不该留下常驻卡片");
        assert!(!is_strong(true, false, false, false, true), "待办预警另有语义，不并进来");
    }

    #[test]
    fn maps_common_voice_clips() {
        assert_eq!(
            voice_clip_id(Some("water"), Some("喝水"), "该提醒了"),
            "water"
        );
        assert_eq!(voice_clip_id(None, None, "休息一下眼睛"), "eye");
        assert_eq!(
            voice_clip_id(None, None, "专注完成，休息一下"),
            "focus-complete"
        );
        assert_eq!(voice_clip_id(None, None, "休息结束，继续加油"), "break-end");
        assert_eq!(voice_clip_id(None, None, "该提醒了"), "generic");
    }

    #[test]
    fn maps_all_twelve_categories() {
        assert_eq!(voice_clip_id(None, Some("该睡觉啦"), "睡觉时间到啦"), "sleep");
        assert_eq!(voice_clip_id(None, Some("午休一下"), "午休时间到了"), "nap");
        assert_eq!(voice_clip_id(None, Some("下班打卡"), "下班时间到咯"), "offwork");
        assert_eq!(voice_clip_id(None, None, "坐久了，起来走两步"), "posture");
        assert_eq!(voice_clip_id(None, None, "起来伸个懒腰"), "stretch");
        assert_eq!(voice_clip_id(None, None, "有条提醒，看一眼吧"), "generic");
        assert_eq!(voice_clip_id(None, Some("待办"), "有件事快到点了"), "todo");
    }

    #[test]
    fn preset_name_wins_over_custom_text() {
        // 自定义文案含「水」但预设是护眼，不应被带偏
        assert_eq!(voice_clip_id(None, Some("护眼"), "喝口水吧"), "eye");
    }

    #[test]
    fn respects_per_item_voice_choice() {
        assert_eq!(
            resolve_voice_clip(Some("eye"), Some("water"), Some("喝水"), "喝口水吧", false),
            Some("eye".into())
        );
        assert_eq!(
            resolve_voice_clip(Some("off"), Some("water"), Some("喝水"), "喝口水吧", false),
            None
        );
        assert_eq!(
            resolve_voice_clip(None, Some("water"), Some("喝水"), "喝口水吧", false),
            Some("water".into())
        );
    }

    #[test]
    fn todo_defaults_to_silent_but_can_be_enabled() {
        assert_eq!(
            resolve_voice_clip(None, Some("t1"), Some("写报告"), "「写报告」时间到了", true),
            None
        );
        assert_eq!(
            resolve_voice_clip(Some("todo"), Some("t1"), Some("写报告"), "「写报告」时间到了", true),
            Some("todo".into())
        );
    }

    #[test]
    fn voice_level_only_second_snooze_and_no_nag() {
        assert_eq!(voice_level_for(true, 1, false), Some("L1".into()));
        assert_eq!(voice_level_for(true, 2, false), Some("L2".into()));
        assert_eq!(voice_level_for(true, 3, false), Some("L1".into()));
        assert_eq!(voice_level_for(false, 2, false), Some("L1".into()));
        assert_eq!(voice_level_for(true, 4, true), None);
        assert_eq!(voice_level_for(true, 2, true), None);
    }

    #[test]
    fn health_voice_follows_global_voice() {
        let mut cfg: crate::config::Config =
            serde_json::from_value(serde_json::json!({})).unwrap();
        cfg.voice_enabled = false;
        assert_eq!(health_voice(&cfg), (None, None, None, None));

        cfg.voice_enabled = true;
        cfg.voice_volume = 0.7;
        cfg.voice_gap_ms = 250;
        assert_eq!(
            health_voice(&cfg),
            (
                Some("hearing".into()),
                Some("L1".into()),
                Some(0.7),
                Some(250)
            )
        );
    }
}
