use std::collections::HashMap;
use std::sync::{Arc, Condvar, Mutex};

use crate::config::Store;
use crate::history::History;
use crate::pomodoro::PomodoroHandle;
use crate::scheduler::SchedulerHandle;
use crate::stats::Stats;
use crate::strong::Strong;

pub struct AppState {
    pub store: Mutex<Store>,
    pub scheduler: Mutex<Option<SchedulerHandle>>,
    /// 每个已启用项的下一次触发时刻镜像（key: r:/s: 前缀），供设置页与托盘查询
    pub next_mirror: Arc<Mutex<HashMap<String, i64>>>,
    pub stats: Arc<Stats>,
    pub history: Arc<History>,
    /// 未处理的强提醒；浮层重建/应用重启后据此重放
    pub strong: Arc<Strong>,
    pub pomodoro: PomodoroHandle,
    /// 节日祝福当天是否已附加（日期串）
    pub festival_shown_on: Mutex<String>,
    /// 配置变更时唤醒后台时间监测线程，按最新暂停到期/模式规则重算休眠时长
    pub watcher_wake: Arc<(Mutex<u64>, Condvar)>,
}
