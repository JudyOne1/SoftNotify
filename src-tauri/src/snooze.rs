use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

#[derive(Default)]
struct Snooze {
    count: u32,
    pending: Option<Arc<()>>,
    /** 贪睡等待截止时刻（Unix 毫秒）；期间用于屏蔽常规周期的重复触发 */
    due_at_ms: Option<i64>,
}

fn reg() -> &'static Mutex<HashMap<String, Snooze>> {
    static REG: OnceLock<Mutex<HashMap<String, Snooze>>> = OnceLock::new();
    REG.get_or_init(Default::default)
}

// 计数跨轮保留，每次等待有独立标识。重置后旧计时器不能唤醒新一轮。
fn schedule(item_id: &str, delay_ms: u64) -> Arc<()> {
    let token = Arc::new(());
    let now_ms = chrono::Local::now().timestamp_millis();
    let mut entries = reg().lock().unwrap();
    let entry = entries.entry(item_id.to_owned()).or_default();
    entry.count = entry.count.saturating_add(1);
    entry.pending = Some(token.clone());
    entry.due_at_ms = Some(now_ms.saturating_add(delay_ms as i64));
    token
}

fn take_due(item_id: &str, token: &Arc<()>) -> Option<u32> {
    let mut entries = reg().lock().unwrap();
    let entry = entries.get_mut(item_id)?;
    if !Arc::ptr_eq(entry.pending.as_ref()?, token) {
        return None;
    }
    entry.pending = None;
    entry.due_at_ms = None;
    Some(entry.count)
}

pub fn snooze_item(item_id: &str, delay_ms: u64, fire: impl Fn(String, u32) + Send + 'static) {
    let delay = delay_ms.max(1_000);
    let token = schedule(item_id, delay);
    let id = item_id.to_string();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(delay));
        if let Some(count) = take_due(&id, &token) {
            fire(id, count);
        }
    });
}

/// 当前条目是否正处于「稍后提醒」的等待窗口内（避免等待期间常规排程重复弹出）
pub fn is_snoozing(item_id: &str, now_ms: i64) -> bool {
    let entries = reg().lock().unwrap();
    entries
        .get(item_id)
        .is_some_and(|e| e.pending.is_some() && e.due_at_ms.is_some_and(|due| due > now_ms))
}

pub fn reset(item_id: &str) {
    reg().lock().unwrap().remove(item_id);
}

#[test]
fn snoozes_escalate_without_reusing_cancelled_timers() {
    let id = "snooze-test";
    let old = schedule(id, 300_000);
    assert!(is_snoozing(id, chrono::Local::now().timestamp_millis()));
    reset(id);
    assert!(!is_snoozing(id, chrono::Local::now().timestamp_millis()));
    let first = schedule(id, 900_000);
    assert_eq!(take_due(id, &old), None);
    assert!(is_snoozing(id, chrono::Local::now().timestamp_millis()));
    assert_eq!(take_due(id, &first), Some(1));
    assert!(!is_snoozing(id, chrono::Local::now().timestamp_millis()));
    let second = schedule(id, 1_800_000);
    assert_eq!(take_due(id, &second), Some(2));
    assert_eq!(take_due(id, &second), None);
    reset(id);
}
