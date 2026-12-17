use chrono::{Datelike, Timelike};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const MAX_CHECKINS: usize = 5000;
/** 听觉健康每 10 秒增量写入内存，磁盘按 60 秒节流落盘（停播/提醒/退出时立即 flush） */
const HEARING_FLUSH_INTERVAL: Duration = Duration::from_secs(60);

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Checkin {
    pub date: String,
    pub item_id: String,
    pub at: i64,
}

#[derive(Default)]
struct StatsFile {
    checkins: Vec<Checkin>,
    // 同次广播的多屏点击只计一次。投递编号在进程内有效，无需写入统计文件。
    recent_deliveries: VecDeque<u64>,
    active_minutes: HashMap<String, u64>,
    celebrated: Vec<String>,
    focus_sessions: HashMap<String, u64>,
    /** 每天「戴耳机且在播放」的秒数，key 为 YYYY-MM-DD；缺字段按空表处理 */
    hearing_daily: HashMap<String, u64>,
    /** 是否有尚未落盘的增量统计 */
    dirty: bool,
    /** 上一次成功序列化落盘的时刻 */
    last_saved: Option<Instant>,
}

pub struct Stats {
    path: PathBuf,
    data: Mutex<StatsFile>,
    io_lock: Mutex<()>,
}

pub fn today_str(now: chrono::NaiveDate) -> String {
    now.format("%Y-%m-%d").to_string()
}

fn today() -> String {
    today_str(chrono::Local::now().date_naive())
}

impl Stats {
    pub fn load(path: PathBuf) -> Self {
        let data = std::fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .map(|v| {
                let mut f = StatsFile::default();
                if let Some(list) = v.get("checkins").and_then(|c| c.as_array()) {
                    f.checkins = list
                        .iter()
                        .filter_map(|c| serde_json::from_value::<Checkin>(c.clone()).ok())
                        .collect();
                    if f.checkins.len() > MAX_CHECKINS {
                        f.checkins.drain(0..f.checkins.len() - MAX_CHECKINS);
                    }
                }
                if let Some(m) = v.get("activeMinutes").and_then(|m| m.as_object()) {
                    for (k, val) in m {
                        if let Some(n) = val.as_u64() {
                            f.active_minutes.insert(k.clone(), n);
                        }
                    }
                }
                if let Some(list) = v.get("celebrated").and_then(|c| c.as_array()) {
                    f.celebrated = list
                        .iter()
                        .filter_map(|c| c.as_str().map(|s| s.to_string()))
                        .collect();
                }
                if let Some(m) = v.get("focusSessions").and_then(|m| m.as_object()) {
                    for (k, val) in m {
                        if let Some(n) = val.as_u64() {
                            f.focus_sessions.insert(k.clone(), n);
                        }
                    }
                }
                // 旧 stats.json 没有这个键，缺就留空表，不当作损坏
                if let Some(m) = v.get("hearingDaily").and_then(|m| m.as_object()) {
                    for (k, val) in m {
                        if let Some(n) = val.as_u64() {
                            f.hearing_daily.insert(k.clone(), n);
                        }
                    }
                }
                f
            })
            .unwrap_or_default();
        Stats {
            path,
            data: Mutex::new(data),
            io_lock: Mutex::new(()),
        }
    }

    fn save(&self) {
        let _io = self.io_lock.lock().unwrap();
        let bytes = {
            let mut d = self.data.lock().unwrap();
            let mut checkins = Vec::with_capacity(d.checkins.len());
            for c in &d.checkins {
                checkins.push(json!({ "date": c.date, "itemId": c.item_id, "at": c.at }));
            }
            let mut active = Map::new();
            for (k, v) in &d.active_minutes {
                active.insert(k.clone(), Value::from(*v));
            }
            let mut focus = Map::new();
            for (k, v) in &d.focus_sessions {
                focus.insert(k.clone(), Value::from(*v));
            }
            let mut hearing = Map::new();
            for (k, v) in &d.hearing_daily {
                hearing.insert(k.clone(), Value::from(*v));
            }
            let value = json!({
                "checkins": checkins,
                "activeMinutes": active,
                "celebrated": d.celebrated,
                "focusSessions": focus,
                "hearingDaily": hearing,
            });
            d.dirty = false;
            d.last_saved = Some(Instant::now());
            serde_json::to_vec(&value).unwrap_or_default()
        };
        if let Err(error) = crate::config::write_atomic(&self.path, &bytes) {
            eprintln!("[stats] failed to save: {error}");
        }
    }

    /// 存在未落盘的节流数据时立即原子写盘（停播、提醒触发或应用退出时调用）。
    pub fn flush(&self) {
        let needs_save = self.data.lock().unwrap().dirty;
        if needs_save {
            self.save();
        }
    }

    /// 清空打卡、活跃时长、里程碑、专注计数与耳机时长；调用方负责二次确认
    pub fn clear(&self) {
        *self.data.lock().unwrap() = StatsFile::default();
        self.save();
    }

    pub fn add_checkin(&self, item_id: &str, delivery_id: Option<u64>) -> bool {
        let at = chrono::Local::now().timestamp_millis();
        {
            let mut d = self.data.lock().unwrap();
            if let Some(id) = delivery_id {
                if d.recent_deliveries.contains(&id) {
                    return false;
                }
                if d.recent_deliveries.len() >= 256 {
                    d.recent_deliveries.pop_front();
                }
                d.recent_deliveries.push_back(id);
            }
            d.checkins.push(Checkin {
                date: today(),
                item_id: item_id.to_string(),
                at,
            });
            if d.checkins.len() > MAX_CHECKINS {
                let n = d.checkins.len() - MAX_CHECKINS;
                d.checkins.drain(0..n);
            }
        }
        self.save();
        true
    }

    pub fn today_checkin_count(&self) -> usize {
        let t = today();
        self.data
            .lock()
            .unwrap()
            .checkins
            .iter()
            .filter(|c| c.date == t)
            .count()
    }

    pub fn today_by_item(&self) -> HashMap<String, usize> {
        let day = today();
        let mut counts = HashMap::new();
        for entry in &self.data.lock().unwrap().checkins {
            if entry.date == day {
                *counts.entry(entry.item_id.clone()).or_default() += 1;
            }
        }
        counts
    }

    pub fn today_count_for(&self, item_id: &str) -> usize {
        let t = today();
        self.data
            .lock()
            .unwrap()
            .checkins
            .iter()
            .filter(|c| c.date == t && c.item_id == item_id)
            .count()
    }

    pub fn item_daily_counts(&self, item_id: &str) -> HashMap<String, u64> {
        let mut out = HashMap::new();
        for c in self.data.lock().unwrap().checkins.iter() {
            if c.item_id == item_id {
                *out.entry(c.date.clone()).or_insert(0) += 1;
            }
        }
        out
    }

    pub fn is_celebrated(&self, key: &str) -> bool {
        self.data
            .lock()
            .unwrap()
            .celebrated
            .iter()
            .any(|c| c == key)
    }

    pub fn mark_celebrated(&self, key: &str) {
        {
            let mut d = self.data.lock().unwrap();
            if !d.celebrated.iter().any(|c| c == key) {
                d.celebrated.push(key.to_string());
            }
        }
        self.save();
    }

    pub fn add_focus_session(&self) {
        {
            let mut d = self.data.lock().unwrap();
            *d.focus_sessions.entry(today()).or_insert(0) += 1;
        }
        self.save();
    }

    pub fn today_focus_count(&self) -> u64 {
        *self
            .data
            .lock()
            .unwrap()
            .focus_sessions
            .get(&today())
            .unwrap_or(&0)
    }

    /// 把「戴耳机且在播放」的秒数记到今天的键上并立即落盘。
    #[cfg(test)]
    pub fn add_hearing_seconds(&self, secs: u64) {
        if secs == 0 {
            return;
        }
        {
            let mut d = self.data.lock().unwrap();
            *d.hearing_daily.entry(today()).or_insert(0) += secs;
        }
        self.save();
    }

    /// 听觉健康 10 秒采样专用：内存实时累加，磁盘按 60 秒节流聚合写入，避免高频全量重写 stats.json。
    pub fn add_hearing_seconds_throttled(&self, secs: u64) {
        if secs == 0 {
            return;
        }
        let should_flush = {
            let mut d = self.data.lock().unwrap();
            *d.hearing_daily.entry(today()).or_insert(0) += secs;
            d.dirty = true;
            d.last_saved
                .is_none_or(|last| last.elapsed() >= HEARING_FLUSH_INTERVAL)
        };
        if should_flush {
            self.save();
        }
    }

    /// 今天已累计的耳机秒数（测试用；界面走 get_stats，不另开一条读路径）
    #[cfg(test)]
    pub fn today_hearing_seconds(&self) -> u64 {
        *self
            .data
            .lock()
            .unwrap()
            .hearing_daily
            .get(&today())
            .unwrap_or(&0)
    }

    /// 活跃时长采集：1 分钟内有过输入计 1 分钟（GetLastInputInfo）
    pub fn start_usage_tracking(self: &std::sync::Arc<Self>) {
        let stats = self.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_secs(60));
            if idle_seconds() < 60 {
                {
                    let mut d = stats.data.lock().unwrap();
                    *d.active_minutes.entry(today()).or_insert(0) += 1;
                }
                stats.save();
            }
        });
    }

    /// 统计页数据，形状与 Electron 版 getStats 完全一致
    pub fn get_stats(&self, days: usize) -> Value {
        let d = self.data.lock().unwrap();
        let mut counts: HashMap<String, u64> = HashMap::new();
        for c in &d.checkins {
            *counts.entry(c.date.clone()).or_insert(0) += 1;
        }
        let mut checkins_per_day = Vec::with_capacity(days);
        let now = chrono::Local::now().date_naive();
        for i in (0..days).rev() {
            let date = now - chrono::Duration::days(i as i64);
            let key = today_str(date);
            checkins_per_day
                .push(json!({ "date": key, "count": counts.get(&key).copied().unwrap_or(0) }));
        }
        let t = today();
        let mut today_by_item: Map<String, Value> = Map::new();
        let mut today_total = 0u64;
        for c in &d.checkins {
            if c.date != t {
                continue;
            }
            let n = today_by_item
                .entry(c.item_id.clone())
                .or_insert(Value::from(0));
            *n = Value::from(n.as_u64().unwrap_or(0) + 1);
            today_total += 1;
        }
        let mut item_daily: Map<String, Value> = Map::new();
        for c in &d.checkins {
            let per = item_daily
                .entry(c.item_id.clone())
                .or_insert_with(|| Value::Object(Map::new()))
                .as_object_mut()
                .unwrap();
            let n = per.entry(c.date.clone()).or_insert(Value::from(0));
            *n = Value::from(n.as_u64().unwrap_or(0) + 1);
        }
        let mut active = Map::new();
        for (k, v) in &d.active_minutes {
            active.insert(k.clone(), Value::from(*v));
        }
        /* 星期 × 小时打卡分布（行 0 = 周日），窗口与 checkinsPerDay 一致。
           打卡记录带时间戳，够画「我一般在几点完成提醒」，不必另存一份矩阵。 */
        let span = days.max(1) as i64;
        let cutoff = today_str(now - chrono::Duration::days(span - 1));
        /* 耳机时长只发窗口内的日期：一年的秒数表前端用不上，也没必要撑大 IPC 与导出文件 */
        let mut hearing_daily = Map::new();
        for (k, v) in &d.hearing_daily {
            if k.as_str() >= cutoff.as_str() {
                hearing_daily.insert(k.clone(), Value::from(*v));
            }
        }
        let mut checkins_by_hour = vec![vec![0u64; 24]; 7];
        for c in &d.checkins {
            if c.date.as_str() < cutoff.as_str() {
                continue;
            }
            let Some(dt) = chrono::DateTime::from_timestamp_millis(c.at) else {
                continue;
            };
            let local = dt.with_timezone(&chrono::Local);
            let row = local.weekday().num_days_from_sunday() as usize;
            checkins_by_hour[row][local.hour() as usize] += 1;
        }
        json!({
            "checkinsPerDay": checkins_per_day,
            "checkinsByHour": checkins_by_hour,
            "activeMinutes": active,
            "todayByItem": today_by_item,
            "todayTotal": today_total,
            "itemDaily": item_daily,
            "todayFocus": d.focus_sessions.get(&t).copied().unwrap_or(0),
            "hearingDaily": hearing_daily,
        })
    }
}

/** 达成即是里程碑的天数档位 */
pub const STREAK_MILESTONES: [u64; 6] = [3, 7, 14, 30, 50, 100];

/** 连续达标天数；goal = 0 恒为 0。今天未达标不断签（算到昨天为止） */
pub fn compute_streak(daily: &HashMap<String, u64>, goal: u64) -> u64 {
    if goal == 0 {
        return 0;
    }
    let mut streak = 0u64;
    let mut cursor = chrono::Local::now().date_naive();
    if daily.get(&today_str(cursor)).copied().unwrap_or(0) < goal {
        cursor -= chrono::Duration::days(1);
    }
    while daily.get(&today_str(cursor)).copied().unwrap_or(0) >= goal {
        streak += 1;
        cursor -= chrono::Duration::days(1);
        if streak > 3650 {
            break;
        }
    }
    streak
}

#[cfg(target_os = "windows")]
fn idle_seconds() -> u32 {
    use std::mem::MaybeUninit;
    #[repr(C)]
    struct LastInputInfo {
        cb_size: u32,
        dw_time: u32,
    }
    extern "system" {
        fn GetLastInputInfo(plii: *mut LastInputInfo) -> i32;
        fn GetTickCount() -> u32;
    }
    unsafe {
        let mut lii = MaybeUninit::<LastInputInfo>::uninit();
        (*lii.as_mut_ptr()).cb_size = std::mem::size_of::<LastInputInfo>() as u32;
        if GetLastInputInfo(lii.as_mut_ptr()) == 0 {
            return u32::MAX;
        }
        let lii = lii.assume_init();
        GetTickCount().wrapping_sub(lii.dw_time) / 1000
    }
}

/**
 * macOS 空闲时长：IORegistry 的 IOHIDSystem/HIDIdleTime，单位纳秒。
 * 与 Windows 分支一致，探测失败返回 u32::MAX（宁可少计活跃时长也不虚增）。
 */
#[cfg(target_os = "macos")]
fn idle_seconds() -> u32 {
    use core_foundation::base::TCFType;
    use core_foundation::string::CFString;
    use std::ffi::c_void;
    use std::os::raw::c_char;

    #[link(name = "IOKit", kind = "framework")]
    extern "C" {
        fn IOServiceMatching(name: *const c_char) -> *const c_void;
        fn IOServiceGetMatchingService(mainPort: u32, matching: *const c_void) -> u32;
        fn IORegistryEntryCreateCFProperty(
            entry: u32,
            key: *const c_void,
            allocator: *const c_void,
            options: u32,
        ) -> *const c_void;
        fn IOObjectRelease(object: u32) -> i32;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFNumberGetValue(number: *const c_void, theType: u32, valuePtr: *mut c_void) -> i8;
        fn CFRelease(cf: *const c_void);
    }

    const K_CF_NUMBER_SINT64_TYPE: u32 = 4;
    let key = CFString::new("HIDIdleTime");
    unsafe {
        let matching = IOServiceMatching(b"IOHIDSystem\0".as_ptr() as *const c_char);
        if matching.is_null() {
            return u32::MAX;
        }
        // IOServiceGetMatchingService 会替调用方释放 matching，不能再 CFRelease
        let service = IOServiceGetMatchingService(0, matching);
        if service == 0 {
            return u32::MAX;
        }
        let value = IORegistryEntryCreateCFProperty(
            service,
            key.as_concrete_TypeRef() as *const c_void,
            std::ptr::null(),
            0,
        );
        IOObjectRelease(service);
        if value.is_null() {
            return u32::MAX;
        }
        let mut nanos: i64 = 0;
        let ok =
            CFNumberGetValue(value, K_CF_NUMBER_SINT64_TYPE, &mut nanos as *mut i64 as *mut c_void);
        CFRelease(value);
        if ok == 0 {
            return u32::MAX;
        }
        (nanos.max(0) / 1_000_000_000) as u32
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn idle_seconds() -> u32 {
    u32::MAX
}

#[cfg(test)]
mod tests {
    use super::{today, Stats};
    use std::sync::atomic::{AtomicU64, Ordering};

    static SEQ: AtomicU64 = AtomicU64::new(0);

    /** 每个用例一个独立的临时文件，避免踩到真实 stats.json，也避免测试之间互相串数据 */
    fn temp_path() -> std::path::PathBuf {
        let n = SEQ.fetch_add(1, Ordering::Relaxed);
        std::env::temp_dir().join(format!(
            "softnotify-stats-test-{}-{n}.json",
            std::process::id()
        ))
    }

    #[test]
    fn hearing_seconds_accumulate_and_survive_reload() {
        let path = temp_path();
        let stats = Stats::load(path.clone());
        stats.add_hearing_seconds(90);
        stats.add_hearing_seconds(30);
        // 0 秒不该建出今天的键，也不该白落一次盘
        stats.add_hearing_seconds(0);
        assert_eq!(stats.today_hearing_seconds(), 120);

        let reloaded = Stats::load(path.clone());
        assert_eq!(reloaded.today_hearing_seconds(), 120);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn hearing_seconds_are_cleared_with_the_rest() {
        let path = temp_path();
        let stats = Stats::load(path.clone());
        stats.add_hearing_seconds(600);
        stats.clear();
        assert_eq!(stats.today_hearing_seconds(), 0);
        let reloaded = Stats::load(path.clone());
        assert_eq!(reloaded.today_hearing_seconds(), 0);
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn hearing_daily_in_stats_window_only_carries_recent_days() {
        let path = temp_path();
        // 旧版本写下的 stats.json（没有 hearingDaily）也要能读，这里顺便塞一条窗口外的记录
        std::fs::write(&path, r#"{"hearingDaily":{"2020-01-01":50}}"#).unwrap();
        let stats = Stats::load(path.clone());
        stats.add_hearing_seconds(60);

        let daily = stats.get_stats(7);
        let map = daily["hearingDaily"].as_object().unwrap();
        assert_eq!(
            map.get(&today()).and_then(|v| v.as_u64()),
            Some(60),
            "今天的秒数要带出来"
        );
        assert!(
            !map.contains_key("2020-01-01"),
            "窗口外的日期不该随包发给前端"
        );
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn hearing_throttled_writes_buffer_until_flush() {
        let path = temp_path();
        let stats = Stats::load(path.clone());
        // 首次节流写入立即建立文件
        stats.add_hearing_seconds_throttled(10);
        assert_eq!(stats.today_hearing_seconds(), 10);
        assert_eq!(Stats::load(path.clone()).today_hearing_seconds(), 10);

        // 60 秒内的后续增量先记在内存，不立即重写磁盘
        stats.add_hearing_seconds_throttled(10);
        stats.add_hearing_seconds_throttled(10);
        assert_eq!(stats.today_hearing_seconds(), 30);
        assert_eq!(Stats::load(path.clone()).today_hearing_seconds(), 10);

        // flush 后完整原子落盘
        stats.flush();
        assert_eq!(Stats::load(path.clone()).today_hearing_seconds(), 30);
        let _ = std::fs::remove_file(&path);
    }
}

#[test]
fn duplicate_overlay_clicks_are_counted_once_but_manual_checkins_are_independent() {
    let dir = tempfile::tempdir().unwrap();
    let stats = Stats::load(dir.path().join("stats.json"));
    assert!(stats.add_checkin("water", Some(42)));
    assert!(!stats.add_checkin("water", Some(42)));
    assert!(stats.add_checkin("water", Some(43)));
    assert!(stats.add_checkin("water", None));
    assert!(stats.add_checkin("water", None));
    assert_eq!(stats.today_by_item()["water"], 4);
}
