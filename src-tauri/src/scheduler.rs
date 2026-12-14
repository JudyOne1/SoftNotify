use std::collections::HashMap;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use chrono::Local;
use tauri::AppHandle;

use crate::config::{ReminderItem, ScheduleItem, TodoItem};
use crate::schedule::{apply_jitter, compute_anchored_next, compute_schedule_at};

#[derive(Clone, Copy, PartialEq)]
pub enum Source {
    Reminder,
    Schedule,
    Todo,
}

pub struct SyncData {
    pub reminders: Vec<ReminderItem>,
    pub schedules: Vec<ScheduleItem>,
    pub todos: Vec<TodoItem>,
    pub missed_policy: String,
}

pub struct SchedulerHandle {
    tx: Sender<SyncData>,
}

impl SchedulerHandle {
    pub fn sync(&self, data: SyncData) {
        let _ = self.tx.send(data);
    }
}

fn now_ms() -> i64 {
    Local::now().timestamp_millis()
}

/// 双源调度（移植自 Electron 版 scheduler.ts）：
/// 单线程循环只对准最近一次触发，按 key+签名差量更新。
pub fn spawn(
    app: AppHandle,
    mirror: Arc<Mutex<HashMap<String, i64>>>,
    on_fire: impl Fn(Source, &str) + Send + 'static,
) -> SchedulerHandle {
    let (tx, rx) = channel::<SyncData>();
    std::thread::spawn(move || run_loop(app, rx, mirror, on_fire));
    SchedulerHandle { tx }
}

struct State {
    next_at: HashMap<String, i64>,
    sigs: HashMap<String, String>,
    intervals_ms: HashMap<String, i64>,
    anchors: HashMap<String, i64>,
    schedule_items: HashMap<String, ScheduleItem>,
    jitter_ratio: f64,
    /// 休眠错过提醒的策略：'fire' 唤醒后补发，'skip' 丢弃
    missed_policy: String,
}

impl State {
    fn new() -> Self {
        State {
            next_at: HashMap::new(),
            sigs: HashMap::new(),
            intervals_ms: HashMap::new(),
            anchors: HashMap::new(),
            schedule_items: HashMap::new(),
            jitter_ratio: 0.0,
            missed_policy: "fire".into(),
        }
    }

    fn next_interval_at(&self, interval_ms: i64, anchor_at: i64, now: i64) -> i64 {
        if anchor_at > 0 {
            compute_anchored_next(anchor_at, interval_ms, now)
        } else {
            apply_jitter(now + interval_ms, interval_ms, self.jitter_ratio)
        }
    }

    fn sync(&mut self, data: SyncData) {
        self.missed_policy = data.missed_policy;
        let mut desired: HashMap<String, String> = HashMap::new();
        for r in &data.reminders {
            if r.enabled {
                desired.insert(
                    format!("r:{}", r.id),
                    format!(
                        "{}|{}",
                        r.interval_seconds,
                        r.anchor_at.map(|a| a.to_string()).unwrap_or_default()
                    ),
                );
            }
        }
        for s in &data.schedules {
            if s.enabled {
                let mut wds = s.weekdays.clone();
                wds.sort();
                let wd_str = wds
                    .iter()
                    .map(|d| d.to_string())
                    .collect::<Vec<_>>()
                    .join(",");
                desired.insert(
                    format!("s:{}", s.id),
                    format!(
                        "{}|{}|{}",
                        s.time,
                        wd_str,
                        s.date.clone().unwrap_or_default()
                    ),
                );
            }
        }

        for t in &data.todos {
            // 勾掉的、已经响过的都不排；触发点 = 事情时刻 - 提前量
            if t.done_at.is_some() || t.notified {
                continue;
            }
            desired.insert(
                format!("t:{}", t.id),
                format!("{}|{}", t.due_at, t.lead_minutes),
            );
        }

        self.next_at
            .retain(|k, _| desired.get(k) == self.sigs.get(k));
        self.sigs = desired;
        self.intervals_ms.retain(|key, _| self.next_at.contains_key(key));
        self.schedule_items.clear();
        self.anchors.clear();

        for s in &data.schedules {
            if s.enabled {
                self.schedule_items.insert(s.id.clone(), s.clone());
            }
        }
        for r in &data.reminders {
            if r.enabled {
                if let Some(a) = r.anchor_at {
                    self.anchors.insert(format!("r:{}", r.id), a as i64);
                }
            }
        }

        let now = now_ms();
        for r in &data.reminders {
            if !r.enabled {
                continue;
            }
            let key = format!("r:{}", r.id);
            if self.next_at.contains_key(&key) {
                continue;
            }
            let ms = r.interval_seconds as i64 * 1000;
            self.intervals_ms.insert(key.clone(), ms);
            let anchor = r.anchor_at.map(|a| a as i64).unwrap_or(0);
            self.next_at
                .insert(key, self.next_interval_at(ms, anchor, now));
        }
        for s in &data.schedules {
            if !s.enabled {
                continue;
            }
            let key = format!("s:{}", s.id);
            if self.next_at.contains_key(&key) {
                continue;
            }
            let at = compute_schedule_at(&s.time, &s.weekdays, s.date.as_deref(), Local::now());
            if at > now {
                self.next_at.insert(key, at);
            }
        }
        for t in &data.todos {
            if t.done_at.is_some() || t.notified {
                continue;
            }
            let key = format!("t:{}", t.id);
            if self.next_at.contains_key(&key) {
                continue;
            }
            // 提前时间已过、事情还没开始时，保留到点提醒的机会。
            let early = t.due_at - t.lead_minutes as i64 * 60_000;
            let at = if early > now { early } else { t.due_at };
            if at > now {
                self.next_at.insert(key, at);
            }
        }
    }

    fn earliest(&self) -> Option<i64> {
        self.next_at.values().min().copied()
    }

    fn earliest_key(&self) -> Option<String> {
        let at = self.earliest()?;
        self.next_at
            .iter()
            .find(|(_, t)| **t == at)
            .map(|(k, _)| k.clone())
    }

    fn fire(&mut self, key: &str) -> Option<(Source, String, i64)> {
        let fired_at = now_ms();
        if let Some(id) = key.strip_prefix("r:") {
            let ms = *self.intervals_ms.get(key)?;
            let anchor = self.anchors.get(key).copied().unwrap_or(0);
            let prev_planned = self.next_at.get(key).copied().unwrap_or(fired_at);
            let next = if anchor > 0 {
                compute_anchored_next(anchor, ms, fired_at)
            } else {
                self.next_interval_at(ms, 0, fired_at)
            };
            self.next_at.insert(key.to_string(), next);
            Some((Source::Reminder, id.to_string(), fired_at - prev_planned))
        } else if let Some(id) = key.strip_prefix("s:") {
            let item = self.schedule_items.get(id)?.clone();
            let prev_planned = self.next_at.get(key).copied().unwrap_or(fired_at);
            if item.date.is_some() {
                self.next_at.remove(key);
            } else {
                let next = compute_schedule_at(&item.time, &item.weekdays, None, Local::now());
                if next > fired_at {
                    self.next_at.insert(key.to_string(), next);
                } else {
                    self.next_at.remove(key);
                }
            }
            Some((Source::Schedule, id.to_string(), fired_at - prev_planned))
        } else if let Some(id) = key.strip_prefix("t:") {
            let prev_planned = self.next_at.get(key).copied().unwrap_or(fired_at);
            // 一次性：排过就摘掉，重复触发交给「追提醒」那条规则，不靠调度器
            self.next_at.remove(key);
            Some((Source::Todo, id.to_string(), fired_at - prev_planned))
        } else {
            None
        }
    }
}

fn run_loop(
    app: AppHandle,
    rx: Receiver<SyncData>,
    mirror: Arc<Mutex<HashMap<String, i64>>>,
    on_fire: impl Fn(Source, &str) + Send,
) {
    let mut st = State::new();
    loop {
        let update = match st.earliest() {
            Some(at) => {
                // 周期性复核系统时钟，避免休眠或校时后仍按旧的相对时间等待。
                let wait = Duration::from_millis((at - now_ms()).clamp(0, 60_000) as u64);
                match rx.recv_timeout(wait) {
                    Ok(data) => Some(data),
                    Err(RecvTimeoutError::Timeout) => None,
                    Err(RecvTimeoutError::Disconnected) => break,
                }
            }
            None => match rx.recv() {
                Ok(data) => Some(data),
                Err(_) => break,
            },
        };
        if let Some(data) = update {
            // 每条消息都是完整快照。先更新镜像，再通知窗口读取「下一个」。
            st.sync(rx.try_iter().last().unwrap_or(data));
            mirror.lock().unwrap().clone_from(&st.next_at);
            crate::tray::refresh_tray(&app);
            continue;
        }
        let Some(key) = st.earliest_key() else { continue };
        if st.next_at[&key] > now_ms() {
            continue;
        }
        if let Some((source, id, overdue)) = st.fire(&key) {
            mirror.lock().unwrap().clone_from(&st.next_at);
            if st.missed_policy != "skip" || overdue <= 90_000 {
                on_fire(source, &id);
            } else if source == Source::Todo {
                // 被跳过的是提前提醒时，仍可在事情开始时提醒。
                crate::resync_reminders(&app);
            } else {
                crate::tray::refresh_tray(&app);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn anchored_replay_skips_to_next_future_slot() {
        let mut st = State::new();
        let anchor = now_ms() - 30 * 60_000;
        st.anchors.insert("r:test".into(), anchor);
        st.intervals_ms.insert("r:test".into(), 60_000);
        st.next_at.insert("r:test".into(), anchor + 60_000);
        st.fire("r:test").unwrap();
        assert_eq!(st.earliest(), Some(anchor + 31 * 60_000));
    }

    #[test]
    fn missed_advance_notice_falls_back_to_due_time() {
        let due = now_ms() + 600_000;
        let todo = serde_json::from_value(serde_json::json!({
            "id":"t1", "dueAt":due, "leadMinutes":15
        })).unwrap();
        let mut st = State::new();
        st.sync(SyncData {
            reminders: vec![],
            schedules: vec![],
            todos: vec![todo],
            missed_policy: "fire".into(),
        });
        assert_eq!(st.earliest(), Some(due));
    }
}
