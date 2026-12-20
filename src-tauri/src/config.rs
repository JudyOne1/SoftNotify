use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

pub const MAX_REMINDERS: usize = 20;
pub const MAX_SCHEDULES: usize = 20;
pub const MAX_PROFILES: usize = 10;
pub const MAX_TODOS: usize = 60;
pub const MAX_PROFILE_RULES: usize = 8;

const SOUND_PRESETS: &[&str] = &[
    "classic",
    "musicbox",
    "dingdong",
    "bell",
    "crystal",
    "zen",
    "flute",
    "boarding",
    "soft",
    "fall",
    "fifth",
    "triplet",
    "echo",
];

/// 语音内容可选类别（12 类 + off）。与 public/voices 的 clip id 对齐。
const VOICE_CLIPS: &[&str] = &[
    "generic",
    "water",
    "eye",
    "stretch",
    "posture",
    "rest",
    "todo",
    "sleep",
    "nap",
    "offwork",
    "focus-complete",
    "break-end",
    "off",
];

fn default_true() -> bool {
    true
}
fn default_headphone_interval() -> u32 {
    60
}
fn default_name() -> String {
    "提醒".into()
}
fn default_interval() -> u64 {
    3600
}
fn default_volume() -> f64 {
    0.7
}
fn default_quiet_start() -> String {
    "22:00".into()
}
fn default_quiet_end() -> String {
    "08:00".into()
}
fn default_theme() -> String {
    "default".into()
}
fn default_danmaku_color() -> String {
    "#7dd3fc".into()
}
fn default_speed_seconds() -> f64 {
    11.0
}
fn default_missed_policy() -> String {
    "fire".into()
}
fn default_display_mode() -> String {
    "all".into()
}
fn default_hover_action_style() -> String {
    "inline".into()
}
fn default_snooze_minutes() -> u32 {
    5
}

fn default_danmaku_zone() -> String {
    "full".into()
}
fn default_zone_end() -> u32 {
    30
}
fn default_theme_mode() -> String {
    "system".into()
}
fn default_audio_mode() -> String {
    "synth".into()
}
fn default_sound_preset() -> String {
    "classic".into()
}
fn default_voice_pack() -> String {
    "softnotify-zh-announce".into()
}
fn default_voice_volume() -> f64 {
    0.6
}
fn default_voice_gap_ms() -> u64 {
    250
}
fn default_voice_overlap() -> String {
    "first".into()
}
fn default_interval_schedule_mode() -> String {
    "open".into()
}
fn default_interval_fixed_time() -> String {
    "09:00".into()
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Danmaku {
    #[serde(default = "default_true_f")]
    pub opacity: f64,
    #[serde(default = "default_font_scale")]
    pub font_scale: f64,
    #[serde(default = "default_true")]
    pub stroke: bool,
    /// 是否使用半透明胶囊样式；旧配置缺失时默认开启。
    #[serde(default = "default_true")]
    pub capsule: bool,
    /// 呈现形态：danmaku = 横飘（默认）；card = 固定在屏幕角落的小卡片，不移动。
    #[serde(default = "default_form")]
    pub form: String,
    /// 卡片形态的停靠角落。
    #[serde(default = "default_card_corner")]
    pub card_corner: String,
    /// 卡片形态的停留秒数。
    #[serde(default = "default_card_seconds")]
    pub card_seconds: u64,
}
fn default_true_f() -> f64 {
    1.0
}
fn default_form() -> String {
    "danmaku".into()
}
fn default_card_corner() -> String {
    "bottom-right".into()
}
fn default_card_seconds() -> u64 {
    12
}
fn default_font_scale() -> f64 {
    1.0
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ReminderItem {
    #[serde(default)]
    pub id: String,
    #[serde(default = "default_name")]
    pub name: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default = "default_interval")]
    pub interval_seconds: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub anchor_at: Option<u64>,
    #[serde(default)]
    pub texts: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub night_texts: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub daily_goal: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sound_preset: Option<String>,
    /// 预生成语音内容；缺省时按名称和文案自动匹配，off 表示关闭。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_clip: Option<String>,
    /// 这条提醒除弹幕外额外发一条系统通知（与「重要提醒」全局开关是或的关系）。
    #[serde(default)]
    pub system_notify: bool,
    #[serde(default)]
    pub strict: bool,
    /// 常驻不消失：弹幕飘完再飘、角落卡片一直留着，直到完成或忽略
    #[serde(default)]
    pub persist: bool,
    /// 提肛提醒：不飘弹幕，进强提醒栈渲染成一张跟练的节奏卡。
    #[serde(default, skip_serializing_if = "is_false")]
    pub kegel: bool,
    /// 节奏卡：收紧秒数（放松用同样秒数）；缺省按 3 秒。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kegel_hold_sec: Option<u32>,
    /// 节奏卡：一组次数；缺省按 10 次。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kegel_reps: Option<u32>,
    /// 节奏卡：低调文案，标题显示「静力练习」。
    #[serde(default, skip_serializing_if = "is_false")]
    pub kegel_discreet: bool,
    /// 节奏卡样式：classic = 经典呼吸圆环（缺省），track = 下落节奏条（可选）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kegel_mode: Option<String>,
    /// 节奏卡是否开启柔和收紧/放松提示音（缺省开启）。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kegel_sound: Option<bool>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleItem {
    #[serde(default)]
    pub id: String,
    #[serde(default = "default_name")]
    pub name: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default = "default_quiet_start")]
    pub time: String,
    #[serde(default)]
    pub weekdays: Vec<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    #[serde(default)]
    pub texts: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub night_texts: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub daily_goal: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sound_preset: Option<String>,
    /// 预生成语音内容；缺省时按名称和文案自动匹配，off 表示关闭。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_clip: Option<String>,
    /// 这条提醒除弹幕外额外发一条系统通知（与「重要提醒」全局开关是或的关系）。
    #[serde(default)]
    pub system_notify: bool,
    #[serde(default)]
    pub ignore_quiet: bool,
}

/// 一条待办：一件事 + 它发生的时间 + 提前多久提醒
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TodoItem {
    #[serde(default)]
    pub id: String,
    #[serde(default = "default_name")]
    pub name: String,
    /// 事情本身发生在什么时候（Unix 毫秒）
    #[serde(default)]
    pub due_at: i64,
    /// 提前多少分钟提醒；0 = 到点提醒
    #[serde(default)]
    pub lead_minutes: u32,
    /// P0 / P1 / P2。P0 就是现有「重要提醒」的三档写法，其余两档不发系统通知。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    /// 语音内容；None = 待办默认不播语音（可单条开启）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_clip: Option<String>,
    #[serde(default)]
    pub created_at: i64,
    /// 勾掉的时间；None = 还没完成
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub done_at: Option<i64>,
    /// 提醒已经发过。重启时靠它决定要不要对着过期的待办再响一次。
    #[serde(default)]
    pub notified: bool,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub item_ids: Vec<String>,
}

/// 一条定时切换规则：在指定的星期几、指定的时间段内，让某个模式生效
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProfileAutoRule {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub profile_id: String,
    /// 0 = 周日（与定时日程的 weekdays 同一套编号）；空数组表示每天
    #[serde(default)]
    pub weekdays: Vec<u32>,
    #[serde(default = "default_quiet_start")]
    pub start: String,
    #[serde(default = "default_quiet_end")]
    pub end: String,
}

impl ProfileAutoRule {
    /// start > end 表示跨零点；start == end 是零长度区间，不命中任何时刻
    pub fn matches(&self, now: chrono::DateTime<chrono::Local>) -> bool {
        if !self.weekdays.is_empty()
            && !self
                .weekdays
                .contains(&chrono::Datelike::weekday(&now).num_days_from_sunday())
        {
            return false;
        }
        if self.start == self.end {
            return false;
        }
        let clock = now.format("%H:%M").to_string();
        if self.start < self.end {
            clock >= self.start && clock < self.end
        } else {
            clock >= self.start || clock < self.end
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct ProfileAuto {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub rules: Vec<ProfileAutoRule>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SettingsWindow {
    pub width: u32,
    pub height: u32,
}

/// 一台见过的输出设备。
#[derive(Serialize, Deserialize, Clone, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HeadphoneDevice {
    /// 设备名（系统报的 friendly name）；同名视为同一台，够用且不怕驱动换 id
    pub name: String,
    /// auto / headphones / speakers：用户可以把自动判断改掉
    #[serde(default = "default_device_kind")]
    pub kind: String,
    /// 最近一次见到的时刻（Unix 毫秒），列表按它倒序，常用的排前面
    #[serde(default)]
    pub seen_at: i64,
}

fn default_device_kind() -> String {
    "auto".into()
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    #[serde(default = "default_reminders")]
    pub reminders: Vec<ReminderItem>,
    #[serde(default)]
    pub schedules: Vec<ScheduleItem>,
    #[serde(default)]
    pub todos: Vec<TodoItem>,
    /// 勾掉的待办保留 30 天，而不是当天结束就清掉
    #[serde(default)]
    pub todo_keep_history: bool,
    /// 重要提醒没被点就每隔 2 分钟再弹一次，最多 3 次；点完成或忽略立刻停。
    #[serde(default)]
    pub important_repeat: bool,
    #[serde(default)]
    pub profiles: Vec<Profile>,
    #[serde(default)]
    pub active_profile: Option<String>,
    /// 定时启用模式：命中规则时用规则里的模式，否则回到手动选的那个
    #[serde(default)]
    pub profile_auto: ProfileAuto,
    #[serde(default = "default_true")]
    pub sound_enabled: bool,
    #[serde(default = "default_volume")]
    pub volume: f64,
    /// 开机自启必须由用户明确开启，避免首次运行即写系统启动项。
    #[serde(default)]
    pub autostart: bool,
    /// 用于区分旧版本的隐式默认值与用户主动选择。
    #[serde(default, skip_serializing_if = "is_false")]
    pub autostart_confirmed: bool,
    /// 用户上次主动发测试通知的时间（Unix 毫秒）。桌面端读不到真实授权状态
    /// （插件在 desktop 恒返回 Granted），这是唯一拿得到的证据：他自己验过。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notification_verified_at: Option<i64>,
    #[serde(default)]
    pub paused: bool,
    /// 临时暂停截止时间（Unix 毫秒）；到期后自动恢复。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub paused_until: Option<i64>,
    /// 单条提醒的临时静默截止时间（item_id -> Unix 毫秒，例如「今天不再提醒」到次日零点）
    #[serde(default, skip_serializing_if = "std::collections::HashMap::is_empty")]
    pub muted_items: std::collections::HashMap<String, i64>,
    #[serde(default = "default_true")]
    pub quiet_enabled: bool,
    #[serde(default = "default_quiet_start")]
    pub quiet_start: String,
    #[serde(default = "default_quiet_end")]
    pub quiet_end: String,
    /// 检测到麦克风被占用时自动免打扰（Windows 读设备占用，macOS 读输入设备采音状态）
    #[serde(default)]
    pub meeting_detect: bool,
    #[serde(default = "default_true")]
    pub fullscreen_detect: bool,
    /// 戴耳机播放达到间隔后提醒休息（默认开）
    #[serde(default = "default_true")]
    pub headphone_reminder: bool,
    /// 听觉健康提醒间隔（分钟，10-180）
    #[serde(default = "default_headphone_interval")]
    pub headphone_interval_minutes: u32,
    /// 安静时段/会议/专注/全屏时也提醒（默认关闭，跟随免打扰）
    #[serde(default)]
    pub headphone_ignore_dnd: bool,
    /// 设备识别表：见过的输出设备 + 用户对「这台算不算耳机」的纠正。
    /// 系统只告诉我们「当前默认输出是哪台」，所以这里不做监听目标选择器，
    /// 只让用户逐台纠正自动判断——判断错的那台插上就会出现在这里。
    #[serde(default)]
    pub headphone_devices: Vec<HeadphoneDevice>,
    #[serde(default)]
    pub pomodoro_auto_loop: bool,
    #[serde(default = "default_missed_policy")]
    pub missed_policy: String,
    /// 间隔提醒的每日起算方式：open = 当天第一次打开软件；fixed = 每天固定时刻
    #[serde(default = "default_interval_schedule_mode")]
    pub interval_schedule_mode: String,
    /// 固定起算时刻 HH:MM（仅 fixed 模式使用）
    #[serde(default = "default_interval_fixed_time")]
    pub interval_fixed_time: String,
    /// open 模式当天的起算时间戳（Unix 毫秒，运行时状态，随配置落盘）
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub daily_anchor_at: Option<i64>,
    #[serde(default = "default_theme")]
    pub theme: String,
    /// 自定义弹幕颜色（#rrggbb）；theme = "custom" 时生效
    #[serde(default = "default_danmaku_color")]
    pub danmaku_color: String,
    #[serde(default = "default_speed_seconds")]
    pub speed_seconds: f64,
    /// 旧版速度档位，仅用于迁移旧配置；迁移后清除且不序列化
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed: Option<String>,
    #[serde(default = "default_danmaku")]
    pub danmaku: Danmaku,
    #[serde(default = "default_true")]
    pub festival_enabled: bool,
    #[serde(default)]
    pub high_priority_notify: bool,
    #[serde(default = "default_true")]
    pub hover_interaction: bool,
    /// 悬停操作的形式：inline 原地展开 / pill 贴边胶囊条
    #[serde(default = "default_hover_action_style")]
    pub hover_action_style: String,
    /// 一键点「稍后」的默认延迟分钟数（默认 5 分钟，常用 5/15/30/60）
    #[serde(default = "default_snooze_minutes")]
    pub snooze_minutes: u32,
    #[serde(default = "default_true")]
    pub escalate_enabled: bool,
    #[serde(default = "default_display_mode")]
    pub display_mode: String,
    #[serde(default)]
    pub custom_displays: Vec<u32>,
    #[serde(default = "default_danmaku_zone")]
    pub danmaku_zone: String,
    #[serde(default)]
    pub zone_start: u32,
    #[serde(default = "default_zone_end")]
    pub zone_end: u32,
    #[serde(default = "default_theme_mode")]
    pub theme_mode: String,
    /// 弹幕胶囊与角落卡片是否跟随明暗主题；默认跟随（浅色界面下深底白字太突兀）
    #[serde(default = "default_true")]
    pub danmaku_follow_theme: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub settings_window: Option<SettingsWindow>,
    #[serde(default = "default_audio_mode")]
    pub audio_mode: String,
    #[serde(default)]
    pub audio_file_name: String,
    #[serde(default = "default_sound_preset")]
    pub sound_preset: String,
    /// 是否在提示音后播放预生成语音。
    #[serde(default)]
    pub voice_enabled: bool,
    /// 语音包目录标识。
    #[serde(default = "default_voice_pack")]
    pub voice_pack: String,
    /// 语音音量 0-1。
    #[serde(default = "default_voice_volume")]
    pub voice_volume: f64,
    /// 提示音与语音之间的间隔（毫秒）。
    #[serde(default = "default_voice_gap_ms")]
    pub voice_gap_ms: u64,
    /// 多条提醒同时到达时：first=只播第一条，all=每条都播。
    #[serde(default = "default_voice_overlap")]
    pub voice_overlap: String,
    /// 仅在检测到耳机时播放语音；扬声器模式跳过语音，提示音/弹幕照常。
    #[serde(default)]
    pub voice_headphones_only: bool,
}

fn default_reminders() -> Vec<ReminderItem> {
    vec![ReminderItem {
        id: "water".into(),
        name: "喝水".into(),
        enabled: true,
        interval_seconds: 3600,
        anchor_at: None,
        texts: vec![],
        night_texts: None,
        daily_goal: None,
        priority: None,
        sound_preset: None,
        voice_clip: None,
        system_notify: false,
        strict: false,
        persist: false,
        kegel: false,
        kegel_hold_sec: None,
        kegel_reps: None,
        kegel_discreet: false,
        kegel_mode: None,
        kegel_sound: None,
    }]
}
fn default_danmaku() -> Danmaku {
    Danmaku {
        opacity: 1.0,
        font_scale: 1.0,
        stroke: true,
        capsule: true,
        form: default_form(),
        card_corner: default_card_corner(),
        card_seconds: default_card_seconds(),
    }
}

impl Default for Config {
    fn default() -> Self {
        serde_json::from_value(Value::Object(Default::default())).unwrap()
    }
}

impl Config {
    /// 文件导入会替换整份配置。先识别备份结构，避免 serde 默认值把无关 JSON 补成新配置。
    fn from_backup(mut value: Value) -> Option<Self> {
        let wrapped = ["kind", "version", "config"]
            .iter()
            .any(|key| value.get(key).is_some());
        if wrapped {
            if value["kind"] != "softnotify-config" || value["version"] != 1 {
                return None;
            }
            value = value.get_mut("config")?.take();
        }

        // 最早的裸配置还没有待办。各列表允许为空，但条目必须具备对应的核心字段。
        let legacy = !wrapped && value.get("todoKeepHistory").is_none();
        for (list, field) in [
            ("reminders", "intervalSeconds"),
            ("schedules", "time"),
            ("profiles", "itemIds"),
            ("todos", "dueAt"),
        ] {
            if list == "todos" && legacy && value.get(list).is_none() {
                continue;
            }
            for item in value.get(list)?.as_array()? {
                item.get("id")?.as_str()?;
                item.get("name")?.as_str()?;
                item.get(field)?;
            }
        }
        value.get("danmaku")?.as_object()?;
        let config: Self = serde_json::from_value(value).ok()?;
        if config.todos.iter().any(|todo| todo.due_at <= 0) {
            return None;
        }
        Some(config)
    }

    /// 当前生效的模式。id 指向一个已不存在的模式时必须当作「没有模式」，
    /// 否则模式一旦变成过滤器，悬空 id 会让所有提醒静默。
    pub fn active_profile_ref(&self) -> Option<&Profile> {
        self.active_profile
            .as_ref()
            .and_then(|id| self.profiles.iter().find(|p| &p.id == id))
    }

    /// 此刻生效的模式：定时规则命中就用规则里的，否则用手动选的那个
    pub fn profile_in_effect(&self, now: chrono::DateTime<chrono::Local>) -> Option<&Profile> {
        if self.profile_auto.enabled {
            if let Some(rule) = self.profile_auto.rules.iter().find(|r| r.matches(now)) {
                if let Some(p) = self.profiles.iter().find(|p| p.id == rule.profile_id) {
                    return Some(p);
                }
            }
        }
        self.active_profile_ref()
    }

    /// 模式只决定「这条参不参与响」，不再改写每条提醒自己的开关
    pub fn profile_allows(&self, key: &str, now: chrono::DateTime<chrono::Local>) -> bool {
        match self.profile_in_effect(now) {
            None => true,
            Some(p) => p.item_ids.iter().any(|k| k == key),
        }
    }

    /// 一条提醒此刻到底会不会响：自己开着，且在当前模式里
    pub fn item_in_effect(
        &self,
        key: &str,
        enabled: bool,
        now: chrono::DateTime<chrono::Local>,
    ) -> bool {
        enabled && self.profile_allows(key, now)
    }

    /// 字段清洗，与 Electron 版 store.ts 的 normalize/update 对齐
    pub fn normalize(&mut self) {
        if !self.autostart_confirmed {
            self.autostart = false;
        }
        // 旧版的三套预设（sky/candy/mono）已收成默认白/灰；只有 custom 保留
        if self.theme != "custom" {
            self.theme = "default".into();
        }
        self.reminders.truncate(MAX_REMINDERS);
        let mut seen = std::collections::HashSet::new();
        for r in &mut self.reminders {
            clean_common(
                &mut r.id,
                &mut r.name,
                &mut r.texts,
                &mut r.night_texts,
                &mut r.daily_goal,
                &mut r.priority,
                &mut r.sound_preset,
                &mut r.voice_clip,
                &mut seen,
            );
            r.interval_seconds = r.interval_seconds.clamp(5, 7 * 86_400);
            // 节奏卡的两个参数：导入的备份可能给出任意值，先收到能播的范围里
            if let Some(sec) = r.kegel_hold_sec {
                r.kegel_hold_sec = Some(sec.clamp(1, 60));
            }
            if let Some(reps) = r.kegel_reps {
                r.kegel_reps = Some(reps.clamp(1, 99));
            }
            if let Some(mode) = r.kegel_mode.as_deref() {
                if !["track", "classic"].contains(&mode) {
                    r.kegel_mode = None;
                }
            }
        }
        self.schedules.truncate(MAX_SCHEDULES);
        for s in &mut self.schedules {
            clean_common(
                &mut s.id,
                &mut s.name,
                &mut s.texts,
                &mut s.night_texts,
                &mut s.daily_goal,
                &mut s.priority,
                &mut s.sound_preset,
                &mut s.voice_clip,
                &mut seen,
            );
            s.time = clean_time(&s.time);
            s.weekdays.retain(|d| *d <= 6);
            s.weekdays.sort();
            s.weekdays.dedup();
            if let Some(d) = &s.date {
                if !is_valid_date(d) {
                    s.date = None;
                }
            }
        }
        // 待办：没勾掉的永远留着（过期由界面标出来，不静默删用户没做的事）；
        // 勾掉的按「保留 30 天」开关决定留多久。
        self.todos.truncate(MAX_TODOS);
        let now_ms = chrono::Local::now().timestamp_millis();
        let keep_done_since = if self.todo_keep_history {
            now_ms - 30 * 86_400_000
        } else {
            start_of_today_ms()
        };
        self.todos.retain(|t| t.due_at > 0 && t.done_at.map_or(true, |at| at >= keep_done_since));
        for t in &mut self.todos {
            if t.id.is_empty() || seen.contains(&t.id) {
                t.id = unique_id(&mut seen);
            } else {
                seen.insert(t.id.clone());
            }
            t.name = t.name.trim().chars().take(20).collect();
            if t.name.is_empty() {
                t.name = "待办".into();
            }
            t.lead_minutes = t.lead_minutes.min(1440);
            if !matches!(t.priority.as_deref(), Some("P0") | Some("P1") | Some("P2")) {
                t.priority = None;
            }
            if !t
                .voice_clip
                .as_deref()
                .map_or(false, |clip| VOICE_CLIPS.contains(&clip))
            {
                t.voice_clip = None;
            }
            if t.created_at == 0 {
                t.created_at = now_ms;
            }
        }
        self.profiles.truncate(MAX_PROFILES);
        for p in &mut self.profiles {
            if p.id.is_empty() {
                p.id = unique_id(&mut seen);
            }
            seen.insert(p.id.clone());
            p.name = p.name.trim().chars().take(20).collect();
            if p.name.is_empty() {
                p.name = "模式".into();
            }
            p.item_ids
                .retain(|v| v.starts_with("r:") || v.starts_with("s:"));
            p.item_ids.truncate(40);
        }
        if self
            .active_profile
            .as_ref()
            .is_some_and(|id| !self.profiles.iter().any(|p| &p.id == id))
        {
            self.active_profile = None;
        }
        self.profile_auto.rules.truncate(MAX_PROFILE_RULES);
        // 指向已删除模式的规则没有意义，留着会让定时切到一个空清单上
        self.profile_auto
            .rules
            .retain(|r| self.profiles.iter().any(|p| p.id == r.profile_id));
        for r in &mut self.profile_auto.rules {
            if r.id.is_empty() {
                r.id = unique_id(&mut seen);
            }
            seen.insert(r.id.clone());
            r.start = clean_time(&r.start);
            r.end = clean_time(&r.end);
            r.weekdays.retain(|d| *d <= 6);
            r.weekdays.sort();
            r.weekdays.dedup();
        }
        if let Some(s) = self.speed.take() {
            // 旧档位一次性迁移：slow→17s / normal→11s / fast→7s
            self.speed_seconds = match s.as_str() {
                "slow" => 17.0,
                "fast" => 7.0,
                _ => 11.0,
            };
        }
        self.speed_seconds = self.speed_seconds.clamp(3.0, 30.0);
        self.volume = self.volume.clamp(0.0, 1.0);
        self.headphone_interval_minutes = self.headphone_interval_minutes.clamp(10, 180);
        // 设备识别表：清掉空名与非法取值，同名只留最近见到的那条，最多记 12 台
        self.headphone_devices
            .retain(|device| !device.name.trim().is_empty());
        for device in &mut self.headphone_devices {
            device.name = device.name.trim().chars().take(120).collect();
            if !["auto", "headphones", "speakers"].contains(&device.kind.as_str()) {
                device.kind = default_device_kind();
            }
        }
        self.headphone_devices.sort_by(|a, b| b.seen_at.cmp(&a.seen_at));
        let mut seen_names = std::collections::HashSet::new();
        self.headphone_devices
            .retain(|device| seen_names.insert(device.name.clone()));
        self.headphone_devices.truncate(12);
        let now_ms = chrono::Local::now().timestamp_millis();
        if self.paused_until.is_some_and(|until| until <= now_ms) {
            self.paused_until = None;
        }
        // 清理已过期或对应提醒已删除的单条静默记录
        let valid_ids: std::collections::HashSet<String> = self
            .reminders
            .iter()
            .map(|r| r.id.clone())
            .chain(self.schedules.iter().map(|s| s.id.clone()))
            .chain(self.todos.iter().map(|t| t.id.clone()))
            .collect();
        self.muted_items
            .retain(|id, until| *until > now_ms && valid_ids.contains(id));
        self.snooze_minutes = self.snooze_minutes.clamp(1, 720);
        self.quiet_start = clean_time(&self.quiet_start);
        self.quiet_end = clean_time(&self.quiet_end);
        self.danmaku.opacity = self.danmaku.opacity.clamp(0.3, 1.0);
        self.danmaku.font_scale = self.danmaku.font_scale.clamp(0.8, 1.6);
        if !["danmaku", "card"].contains(&self.danmaku.form.as_str()) {
            self.danmaku.form = default_form();
        }
        let corners = ["bottom-right", "bottom-left", "top-right", "top-left"];
        if !corners.contains(&self.danmaku.card_corner.as_str()) {
            self.danmaku.card_corner = default_card_corner();
        }
        self.danmaku.card_seconds = self.danmaku.card_seconds.clamp(3, 120);
        if !["all", "primary", "custom"].contains(&self.display_mode.as_str()) {
            self.display_mode = "all".into();
        }
        self.custom_displays.retain(|d| *d < 8);
        self.custom_displays.sort();
        self.custom_displays.dedup();
        if !["inline", "pill"].contains(&self.hover_action_style.as_str()) {
            self.hover_action_style = "inline".into();
        }
        if !["full", "top-half", "bottom-half", "custom"].contains(&self.danmaku_zone.as_str()) {
            self.danmaku_zone = "full".into();
        }
        self.zone_start = self.zone_start.clamp(0, 80);
        self.zone_end = self.zone_end.clamp(20, 100);
        if !["system", "light", "dark"].contains(&self.theme_mode.as_str()) {
            self.theme_mode = "system".into();
        }
        if self.audio_mode != "file" {
            self.audio_mode = "synth".into();
        }
        if !self
            .audio_file_name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '-')
        {
            self.audio_file_name.clear();
        }
        if !SOUND_PRESETS.contains(&self.sound_preset.as_str()) {
            self.sound_preset = "classic".into();
        }
        self.voice_pack = self
            .voice_pack
            .trim()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .take(64)
            .collect();
        if self.voice_pack.is_empty() {
            self.voice_pack = default_voice_pack();
        }
        // 旧 IndexTTS 包已作废归档；存量配置迁移到 Qwen3-TTS 新包
        if self.voice_pack == "softnotify-zh-calm" {
            self.voice_pack = default_voice_pack();
        }
        self.voice_volume = self.voice_volume.clamp(0.0, 1.0);
        self.voice_gap_ms = self.voice_gap_ms.clamp(0, 1000);
        if !["first", "all"].contains(&self.voice_overlap.as_str()) {
            self.voice_overlap = default_voice_overlap();
        }
        if !["fire", "skip"].contains(&self.missed_policy.as_str()) {
            self.missed_policy = "fire".into();
        }
        if !["open", "fixed"].contains(&self.interval_schedule_mode.as_str()) {
            self.interval_schedule_mode = default_interval_schedule_mode();
        }
        self.interval_fixed_time = clean_time(&self.interval_fixed_time);
    }

    /// 「按每天打开软件」起算时保证当天已有锚点：没有或还是前一天就重置为 now。
    /// 返回 true 表示写入了新的运行时状态，调用方负责落盘。
    pub fn ensure_daily_anchor(&mut self, now: chrono::DateTime<chrono::Local>) -> bool {
        if self.interval_schedule_mode != "open" {
            return false;
        }
        let same_day = self
            .daily_anchor_at
            .and_then(|at| chrono::TimeZone::timestamp_millis_opt(&chrono::Local, at).single())
            .is_some_and(|at| at.date_naive() == now.date_naive());
        if same_day {
            return false;
        }
        self.daily_anchor_at = Some(now.timestamp_millis());
        true
    }

    /// 今天所有间隔提醒共用的起算时刻（Unix 毫秒）。
    /// fixed：今天的固定时刻（早于 now 也返回今天那个时刻，交给整周期顺延）；
    /// open：当天首次打开软件的时间。
    pub fn interval_anchor_at(&self, now: chrono::DateTime<chrono::Local>) -> i64 {
        if self.interval_schedule_mode == "fixed" {
            let mut parts = self.interval_fixed_time.split(':');
            let h = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(9).min(23);
            let m = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0).min(59);
            return now
                .date_naive()
                .and_hms_opt(h, m, 0)
                .and_then(|dt| dt.and_local_timezone(chrono::Local).earliest())
                .map(|t| t.timestamp_millis())
                .unwrap_or(0);
        }
        self.daily_anchor_at
            .unwrap_or_else(|| now.timestamp_millis())
    }

    pub fn find_item(&self, item_id: &str) -> Option<ItemRef<'_>> {
        if let Some(r) = self.reminders.iter().find(|r| r.id == item_id) {
            return Some(ItemRef::Reminder(r));
        }
        if let Some(s) = self.schedules.iter().find(|s| s.id == item_id) {
            return Some(ItemRef::Schedule(s));
        }
        if let Some(t) = self.todos.iter().find(|t| t.id == item_id) {
            return Some(ItemRef::Todo(t));
        }
        None
    }
}

pub enum ItemRef<'a> {
    Reminder(&'a ReminderItem),
    Schedule(&'a ScheduleItem),
    Todo(&'a TodoItem),
}

impl ItemRef<'_> {
    pub fn texts(
        &self,
    ) -> (
        &[String],
        Option<&[String]>,
        Option<&str>,
        Option<&str>,
        Option<&str>,
        bool,
    ) {
        match self {
            ItemRef::Reminder(r) => (
                &r.texts,
                r.night_texts.as_deref(),
                r.priority.as_deref(),
                r.sound_preset.as_deref(),
                r.voice_clip.as_deref(),
                r.strict,
            ),
            ItemRef::Schedule(s) => (
                &s.texts,
                s.night_texts.as_deref(),
                s.priority.as_deref(),
                s.sound_preset.as_deref(),
                s.voice_clip.as_deref(),
                false,
            ),
            // 待办的文案是算出来的（见 danmaku_text），这里只把 P0 折进现有「重要」语义
            ItemRef::Todo(t) => (
                &[],
                None,
                (t.priority.as_deref() == Some("P0")).then_some("high"),
                None,
                t.voice_clip.as_deref(),
                false,
            ),
        }
    }

    /** 待办的弹幕文案不是文本池里挑的，是按提前量算的一句人话 */
    pub fn danmaku_text(&self, now: i64) -> Option<String> {
        match self {
            ItemRef::Todo(t) => {
                let left = (t.due_at - now) / 60_000;
                Some(if t.lead_minutes == 0 || left <= 0 {
                    format!("「{}」时间到了", t.name)
                } else {
                    format!("「{}」还有 {} 分钟", t.name, t.lead_minutes)
                })
            }
            _ => None,
        }
    }
    pub fn name(&self) -> &str {
        match self {
            ItemRef::Reminder(r) => &r.name,
            ItemRef::Schedule(s) => &s.name,
            ItemRef::Todo(t) => &t.name,
        }
    }
    pub fn ignore_quiet(&self) -> bool {
        matches!(self, ItemRef::Schedule(s) if s.ignore_quiet)
    }
    pub fn system_notify(&self) -> bool {
        match self {
            ItemRef::Reminder(r) => r.system_notify,
            ItemRef::Schedule(s) => s.system_notify,
            // P0 走「重要提醒系统通知」那条全局规则
            ItemRef::Todo(_) => false,
        }
    }
    pub fn daily_goal(&self) -> Option<u32> {
        match self {
            ItemRef::Reminder(r) => r.daily_goal,
            ItemRef::Schedule(s) => s.daily_goal,
            ItemRef::Todo(_) => None,
        }
    }

    pub fn is_todo(&self) -> bool {
        matches!(self, ItemRef::Todo(_))
    }

    /// 常驻不消失（只有间隔提醒有这个开关）
    pub fn persist(&self) -> bool {
        matches!(self, ItemRef::Reminder(r) if r.persist)
    }

    /// 提肛提醒：浮层不飘弹幕，改渲染成节奏卡（只有间隔提醒有这个概念）
    pub fn is_kegel(&self) -> bool {
        matches!(self, ItemRef::Reminder(r) if r.kegel)
    }

    /// 条目自身的开关；待办没有 enabled，用「还没完成」代替
    pub fn enabled(&self) -> bool {
        match self {
            ItemRef::Reminder(r) => r.enabled,
            ItemRef::Schedule(s) => s.enabled,
            ItemRef::Todo(t) => t.done_at.is_none(),
        }
    }

    /// 渲染层用它区分「完成了」对待办要做什么；调度来源与条目类型不是一回事
    pub fn source(&self) -> &'static str {
        match self {
            ItemRef::Reminder(_) => "reminder",
            ItemRef::Schedule(_) => "schedule",
            ItemRef::Todo(_) => "todo",
        }
    }
}

pub(crate) fn start_of_today_ms() -> i64 {
    chrono::Local::now()
        .date_naive()
        .and_hms_opt(0, 0, 0)
        .and_then(|midnight| midnight.and_local_timezone(chrono::Local).single())
        .map(|t| t.timestamp_millis())
        .unwrap_or(0)
}

/// 明天零点（本地时区 Unix 毫秒）：用于「今天不再提醒」截止时刻，跨日自动恢复
pub(crate) fn start_of_tomorrow_ms() -> i64 {
    let tomorrow = chrono::Local::now().date_naive() + chrono::Duration::days(1);
    tomorrow
        .and_hms_opt(0, 0, 0)
        .and_then(|midnight| midnight.and_local_timezone(chrono::Local).earliest())
        .map(|t| t.timestamp_millis())
        .unwrap_or_else(|| start_of_today_ms() + 86_400_000)
}

fn unique_id(seen: &mut std::collections::HashSet<String>) -> String {
    use rand::Rng;
    let mut rng = rand::thread_rng();
    loop {
        let id = format!(
            "r-{}-{}",
            chrono::Local::now().timestamp_millis(),
            rng.gen_range(100_000..999_999)
        );
        if !seen.contains(&id) {
            seen.insert(id.clone());
            return id;
        }
    }
}

fn clean_common(
    id: &mut String,
    name: &mut String,
    texts: &mut Vec<String>,
    night_texts: &mut Option<Vec<String>>,
    daily_goal: &mut Option<u32>,
    priority: &mut Option<String>,
    sound_preset: &mut Option<String>,
    voice_clip: &mut Option<String>,
    seen: &mut std::collections::HashSet<String>,
) {
    if id.is_empty() || seen.contains(id) {
        *id = unique_id(seen);
    } else {
        seen.insert(id.clone());
    }
    *name = name.trim().chars().take(20).collect();
    if name.is_empty() {
        *name = "提醒".into();
    }
    clean_texts(texts, 20);
    if let Some(nt) = night_texts {
        clean_texts(nt, 10);
        if nt.is_empty() {
            *night_texts = None;
        }
    }
    if let Some(g) = daily_goal {
        if *g < 1 {
            *daily_goal = None;
        } else {
            *g = (*g).min(99);
        }
    }
    if priority.as_deref() != Some("high") {
        *priority = None;
    }
    if !sound_preset
        .as_deref()
        .map_or(false, |p| SOUND_PRESETS.contains(&p))
    {
        *sound_preset = None;
    }
    if !voice_clip
        .as_deref()
        .map_or(false, |clip| VOICE_CLIPS.contains(&clip))
    {
        *voice_clip = None;
    }
}

fn clean_texts(texts: &mut Vec<String>, max: usize) {
    let mut out: Vec<String> = Vec::new();
    for t in texts.iter().take(max) {
        let v: String = t.trim().chars().take(100).collect();
        if !v.is_empty() && !out.contains(&v) {
            out.push(v);
        }
    }
    *texts = out;
}

fn clean_time(value: &str) -> String {
    let mut parts = value.split(':');
    let (h, m) = (parts.next(), parts.next());
    match (
        h.and_then(|s| s.parse::<u32>().ok()),
        m.and_then(|s| s.parse::<u32>().ok()),
    ) {
        (Some(h), Some(m)) if h < 24 && m < 60 && value.len() == 5 => value.to_string(),
        _ => "09:00".into(),
    }
}

fn is_valid_date(d: &str) -> bool {
    chrono::NaiveDate::parse_from_str(d, "%Y-%m-%d").is_ok()
}

fn is_false(value: &bool) -> bool {
    !*value
}

pub struct Store {
    path: PathBuf,
    pub config: Config,
    pub fresh: bool,
    pub corrupted: bool,
}

/// 原子写盘：先写同目录临时文件并 fsync，再原子替换目标路径，避免异常退出留下半截 JSON。
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let dir = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let mut file = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
    std::io::Write::write_all(&mut file, bytes).map_err(|e| e.to_string())?;
    file.as_file().sync_all().map_err(|e| e.to_string())?;
    file.persist(path).map_err(|e| e.error.to_string())?;
    Ok(())
}

impl Store {
    pub fn load(data_dir: &Path) -> Self {
        let path = data_dir.join("config.json");
        match fs::read_to_string(&path) {
            Ok(text) => {
                let mut corrupted = false;
                let config: Config = serde_json::from_str(&text).unwrap_or_else(|_| {
                    // 损坏自愈：备份现场，以默认值启动
                    let bak = path.with_extension(format!(
                        "json.bak-{}",
                        chrono::Local::now().timestamp_millis()
                    ));
                    let _ = fs::rename(&path, &bak);
                    corrupted = true;
                    Config::default()
                });
                let mut config = config;
                config.normalize();
                Store {
                    path,
                    config,
                    fresh: false,
                    corrupted,
                }
            }
            Err(_) => {
                let config = Config::default();
                Store {
                    path,
                    config,
                    fresh: true,
                    corrupted: false,
                }
            }
        }
    }

    fn persist(&self, config: &Config) -> Result<(), String> {
        let bytes = serde_json::to_vec_pretty(config).map_err(|e| e.to_string())?;
        write_atomic(&self.path, &bytes)
    }

    pub fn save(&self) -> Result<(), String> {
        self.persist(&self.config)
    }

    // 自动触发后的运行状态已经生效，保留内存状态避免本次运行重复提醒。
    pub fn save_runtime_state(&self) {
        if let Err(error) = self.save() {
            eprintln!("[config] failed to save runtime state: {error}");
        }
    }

    // 写入成功才替换内存，失败时仍能读到上一次确认的配置。
    pub fn replace(&mut self, mut config: Config) -> Result<(), String> {
        config.normalize();
        self.persist(&config)?;
        self.config = config;
        self.fresh = false;
        self.corrupted = false;
        Ok(())
    }

    pub fn import_backup(&mut self, value: Value) -> Result<(), &'static str> {
        let config = Config::from_backup(value).ok_or("invalid")?;
        self.replace(config).map_err(|_| "io")
    }

    pub fn apply_patch(&mut self, patch: Value) -> Result<(), String> {
        let mut current = serde_json::to_value(&self.config).map_err(|e| e.to_string())?;
        let changes = patch.as_object().ok_or("配置变更必须是对象")?;
        let base = current.as_object_mut().ok_or("配置格式错误")?;
        base.extend(changes.clone());
        let next = serde_json::from_value(current).map_err(|e| e.to_string())?;
        self.replace(next)
    }
}

#[cfg(test)]
mod tests {
    use super::{Config, ItemRef};
    use serde_json::json;

    #[test]
    fn imports_exported_config_and_legacy_bare_config() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = super::Store::load(dir.path());
        let mut config = json!(Config::default());
        config["reminders"] = json!([]);
        config["todos"] = json!([{"id": "t1", "name": "开会", "dueAt": 1_800_000_000_000_i64}]);
        store
            .import_backup(json!({
                "kind": "softnotify-config", "version": 1, "config": config
            }))
            .unwrap();
        assert_eq!(super::Store::load(dir.path()).config.todos[0].name, "开会");
        assert!(store.config.reminders.is_empty());
        config.as_object_mut().unwrap().remove("todos");
        config.as_object_mut().unwrap().remove("todoKeepHistory");
        config["volume"] = json!(0.25);
        store.import_backup(config).unwrap();
        assert!(store.config.todos.is_empty());
        assert_eq!(super::Store::load(dir.path()).config.volume, 0.25);
    }

    #[test]
    fn invalid_import_preserves_memory_and_disk() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = super::Store::load(dir.path());
        store
            .apply_patch(json!({
                "reminders": [{"id": "custom", "name": "喝水"}],
                "todos": [{"id": "t1", "name": "开会", "dueAt": 1_800_000_000_000_i64}]
            }))
            .unwrap();
        let before = json!(store.config);
        let bytes = std::fs::read(&store.path).unwrap();
        let mut malformed = json!(Config::default());
        malformed["reminders"] = json!([{}]);
        let mut missing_todos = json!(Config::default());
        missing_todos.as_object_mut().unwrap().remove("todos");
        let stats = crate::stats::Stats::load(dir.path().join("stats.json"));
        for invalid in [
            json!({}),
            json!([]),
            json!({"other": true}),
            stats.get_stats(365),
            json!({"reminders": []}),
            malformed,
            missing_todos,
            json!({"config": before}),
            json!({"kind": "other", "version": 1, "config": before}),
            json!({"kind": "softnotify-config", "version": 2, "config": before}),
            json!({"kind": "softnotify-config", "version": 1, "config": {}}),
        ] {
            assert_eq!(store.import_backup(invalid), Err("invalid"));
            assert_eq!(json!(store.config), before);
            assert_eq!(std::fs::read(&store.path).unwrap(), bytes);
        }
        store.path = dir.path().to_owned();
        assert_eq!(store.import_backup(json!(Config::default())), Err("io"));
        assert_eq!(json!(store.config), before);
        assert_eq!(std::fs::read(dir.path().join("config.json")).unwrap(), bytes);
    }

    #[test]
    fn invalid_or_unwritable_patch_preserves_previous_configuration() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = super::Store::load(dir.path());
        store.apply_patch(serde_json::json!({"volume": 0.3})).unwrap();
        assert!(store.apply_patch(serde_json::json!({"volume": "bad"})).is_err());
        assert_eq!(store.config.volume, 0.3);
        store.path = dir.path().to_owned();
        assert!(store.apply_patch(serde_json::json!({"volume": 0.9})).is_err());
        assert_eq!(store.config.volume, 0.3);
        assert_eq!(super::Store::load(dir.path()).config.volume, 0.3);
    }

    /** 待办的清洗：非法档位丢掉、提前量封顶、名字兜底 */
    #[test]
    fn todo_fields_get_cleaned() {
        let mut config: Config = serde_json::from_value(serde_json::json!({
            "todos": [
                { "name": "  开会  ", "dueAt": 1_800_000_000_000i64, "leadMinutes": 99_999, "priority": "P7" },
                { "name": "", "dueAt": 0 }
            ]
        }))
        .unwrap();
        config.normalize();
        assert_eq!(config.todos.len(), 1, "dueAt=0 的待办没有意义，直接丢掉");
        let todo = &config.todos[0];
        assert_eq!(todo.name, "开会");
        assert_eq!(todo.lead_minutes, 1440, "提前量封顶在一天");
        assert_eq!(todo.priority, None, "P7 不在 P0/P1/P2 里，不认");
        assert!(!todo.id.is_empty());
        assert!(todo.created_at > 0, "创建时间补上，排序要用");
    }

    /** 设备识别表：空名丢掉、同名留最近那条、非法取值回落 auto */
    #[test]
    fn headphone_devices_are_cleaned() {
        let now = chrono::Local::now().timestamp_millis();
        let mut config: Config = serde_json::from_value(serde_json::json!({
            "headphoneDevices": [
                { "name": "  小尾巴  ", "kind": "headphones", "seenAt": now },
                { "name": "小尾巴", "kind": "speakers", "seenAt": now - 1000 },
                { "name": "   ", "kind": "headphones" },
                { "name": "显示器音箱", "kind": "nonsense", "seenAt": 0 }
            ]
        }))
        .unwrap();
        config.normalize();
        assert_eq!(config.headphone_devices.len(), 2, "空名与重名都该收掉");
        assert_eq!(config.headphone_devices[0].name, "小尾巴");
        assert_eq!(
            config.headphone_devices[0].kind, "headphones",
            "同名保留最近见到的那条"
        );
        assert!(config
            .headphone_devices
            .iter()
            .any(|d| d.name == "显示器音箱" && d.kind == "auto"));
    }

    /** 勾掉的待办：默认只留当天，开了保留开关才留 30 天 */
    #[test]
    fn completed_todos_follow_the_retention_option() {
        let day = 86_400_000;
        let now = chrono::Local::now().timestamp_millis();
        let build = || -> Config {
            serde_json::from_value(serde_json::json!({
            "todos": [
                { "id": "a", "name": "刚勾掉的", "dueAt": now, "doneAt": now - 2 * day },
                { "id": "b", "name": "没勾掉的", "dueAt": now - 90 * day }
            ]
            }))
            .unwrap()
        };

        // 保留期是清洗时就剪掉的，所以两种设置要各拿一份新数据
        let mut today_only = build();
        today_only.normalize();
        assert_eq!(today_only.todos.len(), 1, "默认只留当天：2 天前勾掉的该走");
        assert_eq!(today_only.todos[0].id, "b", "没做完的永远留着，过期由界面标出来");

        let mut kept = build();
        kept.todo_keep_history = true;
        kept.normalize();
        assert_eq!(kept.todos.len(), 2, "保留 30 天的开关打开后，2 天前的还在");
    }

    /** P0 折进现有的「重要提醒」语义，弹幕尺寸与系统通知都复用那条路 */
    #[test]
    fn p0_is_the_existing_high_priority() {
        let mut config: Config = serde_json::from_value(serde_json::json!({
            "todos": [
                { "id": "p0", "name": "接孩子", "dueAt": 1, "priority": "P0" },
                { "id": "p2", "name": "回消息", "dueAt": 2, "priority": "P2" }
            ]
        }))
        .unwrap();
        config.normalize();
        let urgent = config.find_item("p0").unwrap();
        let (_, _, high, _, _, _) = urgent.texts();
        assert_eq!(high, Some("high"));
        let minor = config.find_item("p2").unwrap();
        let (_, _, plain, _, _, _) = minor.texts();
        assert_eq!(plain, None);
        assert!(matches!(config.find_item("p0"), Some(ItemRef::Todo(_))));
    }

    /** 待办的弹幕文案是算出来的 */
    #[test]
    fn todo_danmaku_text_names_the_lead() {
        let mut config: Config = serde_json::from_value(serde_json::json!({
            "todos": [
                { "id": "m", "name": "开会", "dueAt": 1_000_000, "leadMinutes": 15 },
                { "id": "z", "name": "吃药", "dueAt": 1_000_000 }
            ]
        }))
        .unwrap();
        config.normalize();
        let lead = config.find_item("m").unwrap();
        assert_eq!(
            lead.danmaku_text(900_000).unwrap(),
            "「开会」还有 15 分钟"
        );
        let on_time = config.find_item("z").unwrap();
        assert_eq!(
            on_time.danmaku_text(1_000_000).unwrap(),
            "「吃药」时间到了"
        );
        let late = config.find_item("m").unwrap();
        assert!(
            late.danmaku_text(1_100_000).unwrap().contains("时间到了"),
            "已经过了点就不该再说「还有几分钟」"
        );
    }

    #[test]
    fn requires_explicit_autostart_confirmation() {        let mut config: Config = serde_json::from_value(serde_json::json!({
            "autostart": true
        }))
        .unwrap();
        config.normalize();
        assert!(!config.autostart);

        config.autostart = true;
        config.autostart_confirmed = true;
        config.normalize();
        assert!(config.autostart);
    }

    #[test]
    fn clears_expired_temporary_pause() {
        let mut config = Config::default();
        config.paused_until = Some(chrono::Local::now().timestamp_millis() - 1);
        config.normalize();
        assert_eq!(config.paused_until, None);
    }

    #[test]
    fn keeps_active_temporary_pause() {
        let until = chrono::Local::now().timestamp_millis() + 60_000;
        let mut config = Config::default();
        config.paused_until = Some(until);
        config.normalize();
        assert_eq!(config.paused_until, Some(until));
    }

    #[test]
    fn normalizes_snooze_minutes_and_prunes_muted_items() {
        let now = chrono::Local::now().timestamp_millis();
        let mut config = Config::default();
        config.snooze_minutes = 0;
        config.reminders.push(super::ReminderItem {
            id: "r1".into(),
            name: "喝水".into(),
            enabled: true,
            interval_seconds: 3600,
            texts: vec!["喝水".into()],
            night_texts: None,
            daily_goal: None,
            priority: None,
            sound_preset: None,
            voice_clip: None,
            system_notify: false,
            strict: false,
            persist: false,
            kegel: false,
            kegel_hold_sec: None,
            kegel_reps: None,
            kegel_discreet: false,
            kegel_mode: None,
            kegel_sound: None,
            anchor_at: None,
        });
        config.muted_items.insert("r1".into(), now + 60_000);
        config.muted_items.insert("expired".into(), now - 1);
        config.muted_items.insert("ghost".into(), now + 60_000);
        config.normalize();
        assert_eq!(config.snooze_minutes, 1);
        assert_eq!(config.muted_items.get("r1").copied(), Some(now + 60_000));
        assert!(!config.muted_items.contains_key("expired"));
        assert!(!config.muted_items.contains_key("ghost"));
    }

    #[test]
    fn profile_filters_without_rewriting_enabled() {
        let mut config: Config = serde_json::from_value(serde_json::json!({
            "reminders": [
                { "id": "a", "name": "喝水", "intervalSeconds": 3600, "enabled": true },
                { "id": "b", "name": "久坐", "intervalSeconds": 3600, "enabled": true }
            ],
            "profiles": [{ "id": "p1", "name": "工作", "itemIds": ["r:a"] }],
            "activeProfile": "p1"
        }))
        .unwrap();
        config.normalize();
        let now = chrono::Local::now();
        assert!(config.item_in_effect("r:a", true, now));
        assert!(!config.item_in_effect("r:b", true, now));
        // 关键：模式外的那条只是不参与，它自己的开关没被动过
        assert!(config.reminders.iter().all(|r| r.enabled));
        assert!(!config.item_in_effect("r:a", false, now));
    }

    /** 节奏卡字段：旧配置缺这一组也能读，新配置按 camelCase 写回且不带多余的 false */
    #[test]
    fn kegel_fields_round_trip() {
        let mut old: Config = serde_json::from_value(serde_json::json!({
            "reminders": [{ "id": "r1", "name": "喝水", "intervalSeconds": 3600 }]
        }))
        .unwrap();
        old.normalize();
        assert!(!old.reminders[0].kegel);
        assert_eq!(old.reminders[0].kegel_hold_sec, None);
        assert!(!old.reminders[0].kegel_discreet);

        let mut config: Config = serde_json::from_value(serde_json::json!({
            "reminders": [{
                "id": "r9",
                "name": "提肛练习",
                "intervalSeconds": 10800,
                "kegel": true,
                "kegelHoldSec": 5,
                "kegelReps": 15,
                "kegelDiscreet": true
            }]
        }))
        .unwrap();
        config.normalize();
        let saved = serde_json::to_value(&config).unwrap();
        let saved_item = &saved["reminders"][0];
        assert_eq!(saved_item["kegel"], serde_json::json!(true));
        assert_eq!(saved_item["kegelHoldSec"], serde_json::json!(5));
        assert_eq!(saved_item["kegelReps"], serde_json::json!(15));
        assert_eq!(saved_item["kegelDiscreet"], serde_json::json!(true));
        assert!(matches!(config.find_item("r9"), Some(item) if item.is_kegel()));

        // 关掉低调后不该再往配置里塞一个 false
        config.reminders[0].kegel_discreet = false;
        let saved = serde_json::to_value(&config).unwrap();
        assert!(saved["reminders"][0].get("kegelDiscreet").is_none());
    }

    #[test]
    fn dangling_active_profile_stops_filtering() {
        let mut config: Config = serde_json::from_value(serde_json::json!({
            "profiles": [],
            "activeProfile": "gone"
        }))
        .unwrap();
        config.normalize();
        assert_eq!(config.active_profile, None);
        assert!(config.item_in_effect("r:a", true, chrono::Local::now()));
    }

    /// 测试里的时刻按「本地墙上时间」解释。
    /// 之前固定写成 +08:00 再换算成本地时区，在 UTC 的 CI 上 09:00 会变成 01:00，
    /// 规则窗口于是永远不命中；这里直接用本地时区构造，测试才与运行环境无关。
    fn at(ymd_hm: &str) -> chrono::DateTime<chrono::Local> {
        use chrono::TimeZone;
        let naive =
            chrono::NaiveDateTime::parse_from_str(&format!("{ymd_hm}:00"), "%Y-%m-%dT%H:%M:%S")
                .unwrap();
        chrono::Local
            .from_local_datetime(&naive)
            .earliest()
            .expect("本地时间可构造")
    }

    fn auto_config() -> Config {
        let mut config: Config = serde_json::from_value(serde_json::json!({
            "profiles": [
                { "id": "work", "name": "工作", "itemIds": ["r:a"] },
                { "id": "rest", "name": "休息", "itemIds": ["r:b"] }
            ],
            "activeProfile": "rest",
            "profileAuto": {
                "enabled": true,
                "rules": [
                    { "id": "r1", "profileId": "work", "weekdays": [1, 2, 3, 4, 5], "start": "08:00", "end": "18:00" }
                ]
            }
        }))
        .unwrap();
        config.normalize();
        config
    }

    #[test]
    fn auto_rule_wins_inside_its_window_and_yields_outside() {
        let config = auto_config();
        // 2026-09-28 是周一
        assert_eq!(
            config.profile_in_effect(at("2026-09-28T09:00")).map(|p| p.id.clone()),
            Some("work".into())
        );
        assert_eq!(
            config.profile_in_effect(at("2026-09-28T19:00")).map(|p| p.id.clone()),
            Some("rest".into())
        );
        assert_eq!(
            config.profile_in_effect(at("2026-09-27T09:00")).map(|p| p.id.clone()),
            Some("rest".into()),
            "周日不在工作日规则里，回到手动选的"
        );
    }

    #[test]
    fn auto_rule_handles_cross_midnight() {
        let mut config = auto_config();
        config.profile_auto.rules[0].weekdays = vec![];
        config.profile_auto.rules[0].start = "22:00".into();
        config.profile_auto.rules[0].end = "06:00".into();
        assert_eq!(
            config.profile_in_effect(at("2026-09-28T23:30")).map(|p| p.id.clone()),
            Some("work".into())
        );
        assert_eq!(
            config.profile_in_effect(at("2026-09-28T03:00")).map(|p| p.id.clone()),
            Some("work".into()),
            "跨零点规则在凌晨这段也算命中"
        );
        assert_eq!(
            config.profile_in_effect(at("2026-09-28T12:00")).map(|p| p.id.clone()),
            Some("rest".into())
        );
    }

    #[test]
    fn auto_can_be_switched_off() {
        let mut config = auto_config();
        config.profile_auto.enabled = false;
        assert_eq!(
            config.profile_in_effect(at("2026-09-28T09:00")).map(|p| p.id.clone()),
            Some("rest".into())
        );
    }

    #[test]
    fn rules_pointing_at_a_deleted_profile_are_dropped() {
        let mut config: Config = serde_json::from_value(serde_json::json!({
            "profiles": [{ "id": "rest", "name": "休息", "itemIds": [] }],
            "profileAuto": {
                "enabled": true,
                "rules": [{ "id": "x", "profileId": "gone", "weekdays": [], "start": "08:00", "end": "18:00" }]
            }
        }))
        .unwrap();
        config.normalize();
        assert!(config.profile_auto.rules.is_empty());
    }

    #[test]
    fn daily_anchor_is_set_once_per_day_in_open_mode() {
        let mut config = Config::default();
        let morning = at("2026-12-16T09:20");
        assert!(config.ensure_daily_anchor(morning), "当天第一次打开应写入锚点");
        assert_eq!(config.daily_anchor_at, Some(morning.timestamp_millis()));
        assert!(!config.ensure_daily_anchor(at("2026-12-16T23:00")), "同一天重开沿用已有锚点");
        assert_eq!(config.interval_anchor_at(at("2026-12-16T23:00")), morning.timestamp_millis());
        assert!(config.ensure_daily_anchor(at("2026-12-17T08:00")), "跨天后应换新锚点");
        assert_eq!(
            config.daily_anchor_at,
            Some(at("2026-12-17T08:00").timestamp_millis())
        );
    }

    #[test]
    fn fixed_mode_anchor_is_todays_clock_time() {
        let mut config = Config::default();
        config.interval_schedule_mode = "fixed".into();
        config.interval_fixed_time = "07:30".into();
        assert!(!config.ensure_daily_anchor(at("2026-12-16T09:20")), "固定模式不需要运行时锚点");
        assert_eq!(
            config.interval_anchor_at(at("2026-12-16T09:20")),
            at("2026-12-16T07:30").timestamp_millis()
        );
    }
}
