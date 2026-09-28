use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

pub const MAX_REMINDERS: usize = 20;
pub const MAX_SCHEDULES: usize = 20;
pub const MAX_PROFILES: usize = 10;
pub const MAX_PROFILE_RULES: usize = 8;

const SOUND_PRESETS: &[&str] = &[
    "classic",
    "windchime",
    "water",
    "knock",
    "musicbox",
    "marimba",
    "kalimba",
    "dingdong",
    "bell",
    "crystal",
    "birds",
    "bubble",
    "zen",
    "harp",
    "sparkle",
    "flute",
];

fn default_true() -> bool {
    true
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
    "sky".into()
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
    "softnotify-zh-calm".into()
}
fn default_voice_volume() -> f64 {
    0.6
}
fn default_voice_gap_ms() -> u64 {
    250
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

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    #[serde(default = "default_reminders")]
    pub reminders: Vec<ReminderItem>,
    #[serde(default)]
    pub schedules: Vec<ScheduleItem>,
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
    #[serde(default = "default_true")]
    pub quiet_enabled: bool,
    #[serde(default = "default_quiet_start")]
    pub quiet_start: String,
    #[serde(default = "default_quiet_end")]
    pub quiet_end: String,
    #[serde(default)]
    pub meeting_detect: bool,
    #[serde(default = "default_true")]
    pub fullscreen_detect: bool,
    #[serde(default)]
    pub pomodoro_auto_loop: bool,
    #[serde(default = "default_missed_policy")]
    pub missed_policy: String,
    #[serde(default = "default_theme")]
    pub theme: String,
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
        if self
            .paused_until
            .is_some_and(|until| until <= chrono::Local::now().timestamp_millis())
        {
            self.paused_until = None;
        }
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
        if !["full", "top-half", "top-30", "custom"].contains(&self.danmaku_zone.as_str()) {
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
        self.voice_volume = self.voice_volume.clamp(0.0, 1.0);
        self.voice_gap_ms = self.voice_gap_ms.clamp(0, 1000);
        if !["fire", "skip"].contains(&self.missed_policy.as_str()) {
            self.missed_policy = "fire".into();
        }
    }

    pub fn find_item(&self, item_id: &str) -> Option<ItemRef<'_>> {
        if let Some(r) = self.reminders.iter().find(|r| r.id == item_id) {
            return Some(ItemRef::Reminder(r));
        }
        if let Some(s) = self.schedules.iter().find(|s| s.id == item_id) {
            return Some(ItemRef::Schedule(s));
        }
        None
    }
}

pub enum ItemRef<'a> {
    Reminder(&'a ReminderItem),
    Schedule(&'a ScheduleItem),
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
        }
    }
    pub fn name(&self) -> &str {
        match self {
            ItemRef::Reminder(r) => &r.name,
            ItemRef::Schedule(s) => &s.name,
        }
    }
    pub fn ignore_quiet(&self) -> bool {
        matches!(self, ItemRef::Schedule(s) if s.ignore_quiet)
    }
    pub fn system_notify(&self) -> bool {
        match self {
            ItemRef::Reminder(r) => r.system_notify,
            ItemRef::Schedule(s) => s.system_notify,
        }
    }
    pub fn daily_goal(&self) -> Option<u32> {
        match self {
            ItemRef::Reminder(r) => r.daily_goal,
            ItemRef::Schedule(s) => s.daily_goal,
        }
    }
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
    if !voice_clip.as_deref().map_or(false, |clip| {
        matches!(
            clip,
            "generic" | "water" | "eye" | "stretch" | "posture" | "rest" | "off"
        )
    }) {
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

    pub fn save(&self) {
        if let Some(dir) = self.path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string_pretty(&self.config) {
            let _ = fs::write(&self.path, text);
        }
    }

    /// 顶层键浅合并 + 清洗 + 落盘（与 Electron updateConfig 对齐）
    pub fn apply_patch(&mut self, patch: Value) {
        let mut current =
            serde_json::to_value(&self.config).unwrap_or(Value::Object(Default::default()));
        if let (Some(base), Some(p)) = (current.as_object_mut(), patch.as_object()) {
            for (k, v) in p {
                base.insert(k.clone(), v.clone());
            }
        }
        let mut next: Config =
            serde_json::from_value(current).unwrap_or_else(|_| Config::default());
        next.normalize();
        self.config = next;
        self.save();
    }
}

#[cfg(test)]
mod tests {
    use super::Config;

    #[test]
    fn requires_explicit_autostart_confirmation() {
        let mut config: Config = serde_json::from_value(serde_json::json!({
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

    fn at(ymd_hm: &str) -> chrono::DateTime<chrono::Local> {
        chrono::DateTime::parse_from_rfc3339(&format!("{ymd_hm}:00+08:00"))
            .unwrap()
            .with_timezone(&chrono::Local)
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
}
