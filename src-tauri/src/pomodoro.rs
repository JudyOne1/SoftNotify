use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::Duration;

const BREAK_MS: i64 = 5 * 60_000;

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    Focus,
    Break,
}

use serde::Serialize;

#[derive(Default)]
struct Inner {
    phase: Option<Phase>,
    ends_at: i64,
    focus_minutes: u32,
    auto_loop: bool,
}

enum Cmd {
    Start(u32),
    Stop,
    SetAutoLoop(bool),
}

pub struct PomodoroHandle {
    tx: mpsc::Sender<Cmd>,
    inner: Arc<Mutex<Inner>>,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum PomodoroEvent {
    FocusEnd(u32),
    BreakEnd,
}

/**
 * 到期之后该发生什么。抽成纯函数是为了能测：
 * 留在线程里就只能真的等 60 秒才能验证一次相位转换。
 */
fn advance(s: &mut Inner, now: i64) -> Option<PomodoroEvent> {
    /* 只在真的到期时才推进。工作线程的唤醒时间是按 ends_at 算的，但 start()
       会提前改写 ends_at，于是一次旧的超时可能在新截止点之前醒过来。 */
    if s.phase.is_none() || s.ends_at > now {
        return None;
    }
    match s.phase {
        Some(Phase::Focus) => {
            s.phase = Some(Phase::Break);
            s.ends_at = now + BREAK_MS;
            Some(PomodoroEvent::FocusEnd(s.focus_minutes))
        }
        Some(Phase::Break) => {
            if s.auto_loop {
                s.phase = Some(Phase::Focus);
                s.ends_at = now + s.focus_minutes as i64 * 60_000;
            } else {
                s.phase = None;
                s.ends_at = 0;
            }
            Some(PomodoroEvent::BreakEnd)
        }
        None => None,
    }
}

impl PomodoroHandle {
    pub fn spawn(auto_loop: bool, on_event: impl Fn(PomodoroEvent) + Send + 'static) -> Self {
        let (tx, rx) = mpsc::channel::<Cmd>();
        let inner = Arc::new(Mutex::new(Inner {
            auto_loop,
            ..Default::default()
        }));
        let state = inner.clone();
        std::thread::spawn(move || {
            let on_event = Arc::new(on_event);
            loop {
                let timeout = {
                    let s = state.lock().unwrap();
                    s.phase.map(|_| (s.ends_at - now_ms()).max(0))
                };
                let cmd = match timeout {
                    Some(ms) => rx.recv_timeout(Duration::from_millis(ms as u64)),
                    None => rx.recv().map_err(|_| mpsc::RecvTimeoutError::Disconnected),
                };
                match cmd {
                    Ok(Cmd::Start(mins)) => {
                        let mut s = state.lock().unwrap();
                        s.phase = Some(Phase::Focus);
                        s.focus_minutes = mins;
                        s.ends_at = now_ms() + mins as i64 * 60_000;
                    }
                    Ok(Cmd::Stop) => {
                        let mut s = state.lock().unwrap();
                        s.phase = None;
                        s.ends_at = 0;
                    }
                    Ok(Cmd::SetAutoLoop(v)) => {
                        state.lock().unwrap().auto_loop = v;
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => {
                        let event = {
                            let mut s = state.lock().unwrap();
                            advance(&mut s, now_ms())
                        };
                        if let Some(e) = event {
                            on_event(e);
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                }
            }
        });
        PomodoroHandle { tx, inner }
    }

    pub fn start(&self, minutes: u32) {
        /* 先写共享状态，再叫醒工作线程：命令一返回，紧跟其后的 refresh_tray
           （托盘图标、tooltip）和 tray_panel_state（窗口里那枚状态标签）就要能读到
           「专注中」。只靠通道的话，它们会读到旧值，然后等下一次轮询才纠正——
           那就是「点了要过几秒才变」。 */
        {
            let mut s = self.inner.lock().unwrap();
            s.phase = Some(Phase::Focus);
            s.focus_minutes = minutes;
            s.ends_at = now_ms() + minutes as i64 * 60_000;
        }
        let _ = self.tx.send(Cmd::Start(minutes));
    }

    pub fn stop(&self) {
        {
            let mut s = self.inner.lock().unwrap();
            s.phase = None;
            s.ends_at = 0;
        }
        let _ = self.tx.send(Cmd::Stop);
    }

    pub fn set_auto_loop(&self, v: bool) {
        let _ = self.tx.send(Cmd::SetAutoLoop(v));
    }

    pub fn is_active(&self) -> bool {
        self.inner.lock().unwrap().phase.is_some()
    }

    /** 专注期静默其他提醒（休息期不静默） */
    pub fn is_suppressing(&self) -> bool {
        self.inner.lock().unwrap().phase == Some(Phase::Focus)
    }

    pub fn phase(&self) -> Option<Phase> {
        self.inner.lock().unwrap().phase
    }

    pub fn remaining_ms(&self) -> i64 {
        let s = self.inner.lock().unwrap();
        if s.phase.is_some() {
            (s.ends_at - now_ms()).max(0)
        } else {
            0
        }
    }
}

fn now_ms() -> i64 {
    chrono::Local::now().timestamp_millis()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread::sleep;

    fn staged(phase: Option<Phase>, ends_at: i64, minutes: u32, auto_loop: bool) -> Inner {
        Inner {
            phase,
            ends_at,
            focus_minutes: minutes,
            auto_loop,
        }
    }

    fn wait_until(label: &str, ready: impl Fn() -> bool) {
        for _ in 0..200 {
            if ready() {
                return;
            }
            sleep(Duration::from_millis(10));
        }
        panic!("专注状态没在 2 秒内变成{label}——工作线程多半没收到命令");
    }

    #[test]
    fn focus_expiry_opens_a_five_minute_break() {
        let mut s = staged(Some(Phase::Focus), 1_000, 25, true);
        assert_eq!(advance(&mut s, 2_000), Some(PomodoroEvent::FocusEnd(25)));
        assert_eq!(s.phase, Some(Phase::Break));
        assert_eq!(s.ends_at, 2_000 + BREAK_MS);
    }

    #[test]
    fn break_loops_back_only_when_auto_loop_is_on() {
        let mut looping = staged(Some(Phase::Break), 1_000, 45, true);
        assert_eq!(advance(&mut looping, 2_000), Some(PomodoroEvent::BreakEnd));
        assert_eq!(looping.phase, Some(Phase::Focus));
        assert_eq!(looping.ends_at, 2_000 + 45 * 60_000);

        let mut once = staged(Some(Phase::Break), 1_000, 45, false);
        assert_eq!(advance(&mut once, 2_000), Some(PomodoroEvent::BreakEnd));
        assert_eq!(once.phase, None);
        assert_eq!(once.ends_at, 0);
    }

    #[test]
    fn idle_expiry_does_nothing() {
        let mut s = staged(None, 0, 25, true);
        assert_eq!(advance(&mut s, 5_000), None);
        assert_eq!(s.phase, None);
    }

    /** 延长中的专注：旧的超时提前醒过来时不能把还在跑的专注推进到休息 */
    #[test]
    fn a_deadline_that_moved_forward_is_not_expired() {
        let mut s = staged(Some(Phase::Focus), 10_000, 25, true);
        assert_eq!(advance(&mut s, 5_000), None);
        assert_eq!(s.phase, Some(Phase::Focus));
        assert_eq!(s.ends_at, 10_000);
    }

    /** 命令返回的那一刻就要读得到：这是「点了要过几秒才变」的回归测试 */
    #[test]
    fn start_is_readable_without_waiting_for_the_worker() {
        let handle = PomodoroHandle::spawn(false, |_| {});
        handle.start(25);
        assert!(handle.is_active(), "start() 返回后立刻就该是专注中");
        assert!(handle.is_suppressing());
        let remaining = handle.remaining_ms();
        assert!(
            remaining > 24 * 60_000 && remaining <= 25 * 60_000,
            "读数应接近整段，实得 {remaining}"
        );
        handle.stop();
        assert!(!handle.is_active(), "stop() 返回后立刻就该回到正常运行");
        assert_eq!(handle.remaining_ms(), 0);
    }

    /** 走真的线程与通道：这条就是「点了不倒数」那个报告的回归测试 */
    #[test]
    fn a_running_focus_counts_down_until_stopped() {
        let handle = PomodoroHandle::spawn(false, |_| {});
        handle.start(30);
        wait_until("开始", || handle.is_active());
        assert!(handle.is_suppressing(), "专注期要静默其他提醒");

        let first = handle.remaining_ms();
        assert!(
            first > 29 * 60_000 && first <= 30 * 60_000,
            "刚开时应接近整段，实得 {first}"
        );
        sleep(Duration::from_millis(50));
        assert!(handle.remaining_ms() < first, "读数没随时间变小，界面就会冻在某一格");

        handle.stop();
        wait_until("停止", || !handle.is_active());
        assert_eq!(handle.remaining_ms(), 0);
        assert!(!handle.is_suppressing(), "休息期不该再静默");
    }
}
