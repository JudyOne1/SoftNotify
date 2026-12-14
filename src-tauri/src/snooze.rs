use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

const SNOOZE_MS: u64 = 5 * 60_000;

#[derive(Default)]
struct Snooze {
    count: u32,
    pending: Option<Arc<()>>,
}

fn reg() -> &'static Mutex<HashMap<String, Snooze>> {
    static REG: OnceLock<Mutex<HashMap<String, Snooze>>> = OnceLock::new();
    REG.get_or_init(Default::default)
}

// 计数跨轮保留，每次等待有独立标识。重置后旧计时器不能唤醒新一轮。
fn schedule(item_id: &str) -> Arc<()> {
    let token = Arc::new(());
    let mut entries = reg().lock().unwrap();
    let entry = entries.entry(item_id.to_owned()).or_default();
    entry.count = entry.count.saturating_add(1);
    entry.pending = Some(token.clone());
    token
}

fn take_due(item_id: &str, token: &Arc<()>) -> Option<u32> {
    let mut entries = reg().lock().unwrap();
    let entry = entries.get_mut(item_id)?;
    if !Arc::ptr_eq(entry.pending.as_ref()?, token) {
        return None;
    }
    entry.pending = None;
    Some(entry.count)
}

pub fn snooze_item(item_id: &str, fire: impl Fn(String, u32) + Send + 'static) {
    let token = schedule(item_id);
    let id = item_id.to_string();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(SNOOZE_MS));
        if let Some(count) = take_due(&id, &token) {
            fire(id, count);
        }
    });
}

pub fn reset(item_id: &str) {
    reg().lock().unwrap().remove(item_id);
}

#[test]
fn snoozes_escalate_without_reusing_cancelled_timers() {
    let id = "snooze-test";
    let old = schedule(id);
    reset(id);
    let first = schedule(id);
    assert_eq!(take_due(id, &old), None);
    assert_eq!(take_due(id, &first), Some(1));
    let second = schedule(id);
    assert_eq!(take_due(id, &second), Some(2));
    assert_eq!(take_due(id, &second), None);
    reset(id);
}
