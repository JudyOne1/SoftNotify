use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 同时最多记多少条；强提醒本来就少，超出只保留最新的
const MAX: usize = 20;
/// 超过一天还没处理的强提醒多半是昨天的旧事，重启时不再翻出来
const MAX_AGE_MS: i64 = 24 * 60 * 60 * 1000;

/// 尚未处理的强提醒。浮层窗口重建、应用重启后要能原样回到右下角常驻栈。
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PendingStrong {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    pub text: String,
    #[serde(default)]
    pub strict: bool,
    /// 第一次弹出的时间；追到点重复触发时保留原时间，卡片不会一直「刚刚」
    pub at: i64,
}

pub struct Strong {
    path: PathBuf,
    items: Mutex<Vec<PendingStrong>>,
    io_lock: Mutex<()>,
}

impl Strong {
    pub fn load(path: PathBuf) -> Self {
        let cutoff = chrono::Local::now().timestamp_millis() - MAX_AGE_MS;
        let mut items = std::fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<Vec<PendingStrong>>(&raw).ok())
            .unwrap_or_default();
        items.retain(|item| item.at >= cutoff);
        if items.len() > MAX {
            let drop_count = items.len() - MAX;
            items.drain(0..drop_count);
        }
        Strong {
            path,
            items: Mutex::new(items),
            io_lock: Mutex::new(()),
        }
    }

    /// 当前待处理的条目，按首次出现顺序（测试用）
    #[cfg(test)]
    pub fn list(&self) -> Vec<PendingStrong> {
        self.items.lock().unwrap().clone()
    }

    /// 同一条提醒再次触发（含追到点）只更新文案与严格标记，不重置首次时间
    pub fn upsert(&self, item: PendingStrong) {
        {
            let mut list = self.items.lock().unwrap();
            if let Some(existing) = list.iter_mut().find(|current| current.id == item.id) {
                existing.name = item.name;
                existing.text = item.text;
                existing.strict = item.strict;
            } else {
                list.push(item);
                if list.len() > MAX {
                    let drop_count = list.len() - MAX;
                    list.drain(0..drop_count);
                }
            }
        }
        self.save();
    }

    /// 完成 / 贪睡 / 忽略：这条不再属于「未处理」
    pub fn remove(&self, id: &str) {
        let changed = {
            let mut list = self.items.lock().unwrap();
            let before = list.len();
            list.retain(|item| item.id != id);
            list.len() != before
        };
        if changed {
            self.save();
        }
    }

    /// 丢掉已删除或已停用的条目，返回仍可展示的那些
    pub fn retain_live(&self, keep: impl FnMut(&PendingStrong) -> bool) -> Vec<PendingStrong> {
        let (live, changed) = {
            let mut list = self.items.lock().unwrap();
            let before = list.len();
            list.retain(keep);
            (list.clone(), list.len() != before)
        };
        if changed {
            self.save();
        }
        live
    }

    fn save(&self) {
        let _io = self.io_lock.lock().unwrap();
        let bytes = {
            let list = self.items.lock().unwrap();
            serde_json::to_vec(&*list).unwrap_or_default()
        };
        write(&self.path, &bytes);
    }
}

fn write(path: &Path, bytes: &[u8]) {
    if let Err(error) = crate::config::write_atomic(path, bytes) {
        eprintln!("[strong] failed to save: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::{Strong, MAX};

    fn temp_path(tag: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!(
            "softnotify-strong-{tag}-{}.json",
            chrono::Local::now().timestamp_nanos_opt().unwrap_or_default()
        ))
    }

    fn now_ms() -> i64 {
        chrono::Local::now().timestamp_millis()
    }

    #[test]
    fn upsert_keeps_first_seen_time_and_reloads() {
        let path = temp_path("upsert");
        let store = Strong::load(path.clone());
        let first = now_ms();
        store.upsert(super::PendingStrong {
            id: "r1".into(),
            name: Some("喝水".into()),
            text: "该喝水了".into(),
            strict: true,
            at: first,
        });
        store.upsert(super::PendingStrong {
            id: "r1".into(),
            name: Some("喝水".into()),
            text: "还没喝呢".into(),
            strict: false,
            at: first + 2_000,
        });
        let loaded = Strong::load(path.clone());
        let list = loaded.list();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].text, "还没喝呢");
        assert_eq!(list[0].at, first, "追到点不该把首次时间刷新掉");
        assert!(!list[0].strict);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn remove_and_cap() {
        let path = temp_path("cap");
        let store = Strong::load(path.clone());
        let at = now_ms();
        for n in 0..(MAX + 2) {
            store.upsert(super::PendingStrong {
                id: format!("r{n}"),
                name: None,
                text: "提醒".into(),
                strict: false,
                at,
            });
        }
        assert_eq!(store.list().len(), MAX);
        store.remove("r2");
        assert!(store.list().iter().all(|item| item.id != "r2"));
        let _ = std::fs::remove_file(path);
    }
}
