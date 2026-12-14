use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

/// 追一次隔多久、最多追几次。做成常量而不是两个设置项：
/// 界面里把节奏写在说明上，用户只需要决定「要不要追」。
pub const NAG_INTERVAL_MS: u64 = 2 * 60_000;
pub const NAG_MAX: u32 = 3;

/// item_id → (代际, 已经追了几次)
type Pending = (u64, u32);

fn reg() -> &'static Mutex<HashMap<String, Pending>> {
    static REG: OnceLock<Mutex<HashMap<String, Pending>>> = OnceLock::new();
    REG.get_or_init(|| Mutex::new(HashMap::new()))
}

/**
 * 到点时该不该再追一次：代际对得上、而且没超上限才算数。
 * 抽成纯函数是为了不真睡两分钟也能测到「点掉就停」和「追满三次就停」。
 */
fn should_nag(entry: Option<&Pending>, gen: u64) -> Option<u32> {
    match entry {
        Some((g, n)) if *g == gen && *n + 1 <= NAG_MAX => Some(*n + 1),
        _ => None,
    }
}

/**
 * 重要提醒追到点为止：一条弹幕飘过去没被点，就每隔一会儿再来一条，
 * 点完成或点忽略立刻停，最多追 NAG_MAX 次就不再打扰。
 */
pub fn arm(item_id: &str, fire: impl Fn(String, u32) + Send + 'static) {
    let gen = {
        let mut m = reg().lock().unwrap();
        static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
        let next = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        m.insert(item_id.to_string(), (next, 0));
        next
    };
    let id = item_id.to_string();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(NAG_INTERVAL_MS));
        let count = {
            let mut m = reg().lock().unwrap();
            match should_nag(m.get(&id), gen) {
                Some(count) => {
                    m.insert(id.clone(), (gen, count));
                    count
                }
                // 被点掉了、或已经追满：这条就到此为止
                None => {
                    if m.get(&id).is_some_and(|(g, _)| *g == gen) {
                        m.remove(&id);
                    }
                    return;
                }
            }
        };
        fire(id.clone(), NAG_MAX + count);
    });
}

/** 完成 / 忽略 / 又弹了一条新的：都让在途的追提醒立刻作废 */
pub fn clear(item_id: &str) {
    reg().lock().unwrap().remove(item_id);
}

#[cfg(test)]
mod tests {
    use super::{should_nag, NAG_MAX};

    const MAX: u32 = NAG_MAX;

    #[test]
    fn a_pending_nag_keeps_going_until_the_cap() {
        for n in 0..MAX {
            assert_eq!(should_nag(Some(&(7, n)), 7), Some(n + 1), "第 {} 次追还在额度内", n + 1);
        }
        assert_eq!(should_nag(Some(&(7, MAX)), 7), None, "追满就该闭嘴");
    }

    #[test]
    fn an_ack_voids_the_whole_chain() {
        // 点掉之后 clear() 把条目摘走：下一次到点什么都不会发生
        assert_eq!(should_nag(None, 7), None);
    }

    #[test]
    fn a_stale_generation_does_not_double_up() {
        // 同一条提醒又弹了一次（新的代际），旧线程不能再替它续命
        assert_eq!(should_nag(Some(&(8, 0)), 7), None);
    }

    #[test]
    fn the_cap_counts_nags_not_blasts() {
        // 第一次弹是提醒本身，之后最多再追 NAG_MAX 次
        assert_eq!(should_nag(Some(&(1, NAG_MAX - 1)), 1), Some(NAG_MAX));
        assert_eq!(should_nag(Some(&(1, NAG_MAX)), 1), None);
    }
}
