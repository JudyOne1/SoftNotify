/* 临时 UI 预览壳：在纯浏览器里渲染真实前端组件，用于设计走查。不参与打包与发布。 */
import type { Config, HeadphoneStatus, PendingStrong, ReminderPayload, StatsSummary, TrayPanelSnapshot } from '@shared/types'
import { todosDueToday } from '@shared/todo-core'
import { itemInEffect, reminderKey, scheduleKey } from '@shared/profile-core'

const now = Date.now()
const todayAt = (hour: number, minute: number): number => new Date(now).setHours(hour, minute, 0, 0)

const baseConfig: Config = {
  reminders: [
    { id: 'r1', name: '喝水', enabled: true, intervalSeconds: 3600, texts: ['起来喝口水吧'], dailyGoal: 6, priority: undefined },
    { id: 'r2', name: '护眼', enabled: true, intervalSeconds: 2700, texts: ['看看 20 米外的地方'], dailyGoal: 8, nightTexts: ['夜深了，让眼睛休息下'] },
    { id: 'r3', name: '拉伸', enabled: true, intervalSeconds: 5400, texts: ['活动一下肩颈'], soundPreset: 'marimba', systemNotify: true, dailyGoal: 4 },
    { id: 'r4', name: '久坐提醒', enabled: false, intervalSeconds: 1800, texts: ['站起来走两步'], strict: true },
    { id: 'r5', name: '提肛练习', enabled: true, intervalSeconds: 10800, texts: ['别划走，就差你一个打卡'], dailyGoal: 3, kegel: true }
  ],
  schedules: [
    { id: 's1', name: '下班打卡', enabled: true, time: '18:30', weekdays: [1, 2, 3, 4, 5], texts: ['到点了，收拾收拾下班吧'], ignoreQuiet: false, dailyGoal: 1 },
    { id: 's2', name: '该睡觉啦', enabled: true, time: '23:00', weekdays: [], texts: ['放下手机，早点休息'], ignoreQuiet: true, priority: 'high' }
  ],
  todos: [
    { id: 't1', name: '接孩子', dueAt: todayAt(17, 30), leadMinutes: 15, priority: 'P0', createdAt: todayAt(8, 0), notified: false },
    { id: 't2', name: '交周报', dueAt: todayAt(23, 45), leadMinutes: 60, createdAt: todayAt(8, 0), notified: false },
    { id: 't3', name: '回消息', dueAt: 1790725469775, leadMinutes: 0, createdAt: 1790718269775, doneAt: 1790725469775, notified: true }
  ],
  todoKeepHistory: false,
  importantRepeat: false,
  profiles: [
    { id: 'p1', name: '工作', itemIds: ['r:r1', 'r:r2', 'r:r3', 's:s1'] },
    { id: 'p2', name: '周末', itemIds: ['r:r1', 's:s2'] }
  ],
  activeProfile: 'p1',
  profileAuto: { enabled: false, rules: [] },
  soundEnabled: true,
  volume: 0.6,
  autostart: true,
  paused: false,
  pausedUntil: null,
  quietEnabled: true,
  quietStart: '22:30',
  quietEnd: '07:00',
  meetingDetect: true,
  fullscreenDetect: true,
  headphoneReminder: true,
  headphoneIntervalMinutes: 60,
  headphoneIgnoreDnd: false,
  headphoneDevices: [
    { name: 'AirPods Pro', kind: 'auto' as const, seenAt: Date.now() },
    { name: 'TANCHJIM-ZERO ULTIMA DSP', kind: 'headphones' as const, seenAt: Date.now() - 86_400_000 }
  ],
  pomodoroAutoLoop: false,
  missedPolicy: 'skip',
  intervalScheduleMode: 'open',
  intervalFixedTime: '09:00',
  theme: 'default',
  danmakuColor: '#7dd3fc',
  speedSeconds: 11,
  danmaku: { opacity: 0.95, fontScale: 1.1, stroke: true, capsule: true, form: 'danmaku', cardCorner: 'bottom-right', cardSeconds: 12 },
  festivalEnabled: true,
  highPriorityNotify: true,
  hoverInteraction: true,
  hoverActionStyle: 'inline',
  snoozeMinutes: 15,
  escalateEnabled: true,
  displayMode: 'all',
  customDisplays: [0],
  danmakuZone: 'top-half',
  zoneStart: 0,
  zoneEnd: 30,
  themeMode: 'dark',
  danmakuFollowTheme: false,
  audioMode: 'synth',
  audioFileName: '',
  soundPreset: 'classic',
  voiceEnabled: false,
  voicePack: 'softnotify-zh-announce',
  voiceVolume: 0.8,
  voiceGapMs: 400,
  voiceOverlap: 'first',
  voiceHeadphonesOnly: false
}

let config: Config = baseConfig
/* 与 Rust 的 PomodoroHandle 同构：存"什么时候结束"，每次读再按当前时间算剩余。
   上一版这里直接存了一个固定的 remainingMs，预览里点 25 分钟就永远停在 25:00——
   把"倒计时坏了"演成了真的，而真正的 Rust 路径一直在正常走。 */
const BREAK_MS = 5 * 60_000
let pomodoroRun = { phase: null as 'focus' | 'break' | null, endsAt: 0, focusMinutes: 25 }

function pomodoro(): TrayPanelSnapshot['pomodoro'] {
  if (pomodoroRun.phase && Date.now() >= pomodoroRun.endsAt) {
    if (pomodoroRun.phase === 'focus') {
      pomodoroRun.phase = 'break'
      pomodoroRun.endsAt = Date.now() + BREAK_MS
    } else if (config.pomodoroAutoLoop) {
      pomodoroRun.phase = 'focus'
      pomodoroRun.endsAt = Date.now() + pomodoroRun.focusMinutes * 60_000
    } else {
      pomodoroRun.phase = null
      pomodoroRun.endsAt = 0
    }
  }
  return {
    active: pomodoroRun.phase !== null,
    phase: pomodoroRun.phase,
    remainingMs: pomodoroRun.phase ? Math.max(0, pomodoroRun.endsAt - Date.now()) : 0
  }
}
const handledListeners = new Set<(itemId: string) => void>()
const emitHandled = (id: string): void => handledListeners.forEach((cb) => cb(id))
const reminderListeners = new Set<(payload: ReminderPayload) => void>()
const strongPendingListeners = new Set<(items: PendingStrong[]) => void>()
/* 预览专用：手动投递一条提醒，用来测强提醒栈的合并与宿主逻辑 */
;(window as typeof window & { __previewReminder?: (payload: ReminderPayload) => void }).__previewReminder = (payload) => {
  reminderListeners.forEach((cb) => cb(payload))
}
const configListeners = new Set<(c: Config) => void>()
/* 真 app 里 refresh_tray 会广播 tray:refresh；预览桩也要发这个事件，
   否则「点了专注状态标签立刻翻身」这条路径在预览里永远测不到 */
const trayRefreshListeners = new Set<() => void>()
const emitTrayRefresh = (): void => {
  for (const cb of trayRefreshListeners) cb()
}

function stats(): StatsSummary {
  const perDay: Array<{ date: string; count: number }> = []
  /* 同一批打卡同时喂给按天和按时段，两个视图的总数才对得上 */
  const checkinsByHour = Array.from({ length: 7 }, () => new Array<number>(24).fill(0))
  for (let i = 0; i < 365; i++) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const count = Math.max(0, Math.round(8 * Math.abs(Math.sin(i * 1.7))))
    perDay.push({ date: key, count })
    const wd = d.getDay()
    for (let k = 0; k < count; k++) {
      const hour = wd >= 1 && wd <= 5 ? 9 + ((i * 7 + k * 5) % 11) : 8 + ((i * 3 + k * 5) % 14)
      checkinsByHour[wd][hour] += 1
    }
  }
  /* 近 7 天的耳机时长：与后端 getStats 同形状，给听觉健康页的柱状图喂样例 */
  const hearingDaily: Record<string, number> = {}
  for (let i = 0; i < 7; i++) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    hearingDaily[key] = Math.round(3 * 3600 * Math.abs(Math.sin(i * 2.3 + 1)))
  }
  return {
    checkinsPerDay: perDay,
    checkinsByHour,
    activeMinutes: {},
    todayByItem: { ...counts },
    todayTotal: Object.values(counts).reduce((total, n) => total + n, 0),
    itemDaily: {},
    todayFocus: 2,
    hearingDaily
  }
}

let manualMeeting = false
function snapshot(): TrayPanelSnapshot {
  const focus = pomodoro()
  const todos = todosDueToday(config.todos)
  const goals = [...config.reminders, ...config.schedules].filter((item) => item.enabled && item.dailyGoal)
  return {
    status: focus.active
      ? { kind: focus.phase === 'break' ? 'break' : 'focus', label: focus.phase === 'break' ? '休息中' : '专注中', detail: focus.phase === 'break' ? '其他提醒按计划出现' : '其他提醒暂时静默', resumeAt: null, manualMeeting }
      : config.paused || (config.pausedUntil ?? 0) > Date.now()
        ? { kind: 'paused', label: '已暂停', detail: '所有自动提醒暂时停止', resumeAt: config.pausedUntil ?? null, manualMeeting }
        : manualMeeting
          ? { kind: 'meeting', label: '会议模式', detail: '手动免打扰已开启', resumeAt: null, manualMeeting }
          : { kind: 'running', label: '正常运行', detail: '提醒会按计划出现', resumeAt: null, manualMeeting },
    next: config.reminders.length ? { id: 'r1', name: config.reminders[0].name, at: now + 18 * 60_000, kind: 'interval' } : null,
    today: {
      byItem: { ...counts },
      checkins: Object.values(counts).reduce((total, n) => total + n, 0),
      goalItems: goals.length,
      goalsCompleted: goals.filter((item) => (counts[item.id] ?? 0) >= item.dailyGoal!).length,
      focusSessions: 2,
      todosToday: todos.length,
      todosDoneToday: todos.filter((item) => item.doneAt).length
    },
    pomodoro: focus
  }
}

let agentEnabled = false
const mock = {
  agentSettings: async (enabled?: boolean) => {
    if (enabled !== undefined) agentEnabled = enabled
    return { enabled: agentEnabled, config: { mcpServers: { softnotify: { command: 'softnotify', args: ['--mcp', 'preview'] } } } }
  },
  getConfig: async (): Promise<Config> => config,
  setConfig: async (patch: Partial<Config>): Promise<Config> => {
    if (q.get('fail') === 'config') return Promise.reject(new Error('io'))
    config = { ...config, ...patch }
    // 模拟系统拒绝自启：请求写进去了，回读时又变回 false
    if (q.get('fail') === 'autostart' && patch.autostart) config = { ...config, autostart: false }
    // 真后端写盘后会广播 config:changed；预览桩也要发，浮层才能跟上配色等改动
    configListeners.forEach((cb) => cb(config))
    // 真后端 apply_config_change 会刷新托盘状态；暂停/恢复暂停要靠它反映到概览
    emitTrayRefresh()
    return config
  },
  testReminder: async (): Promise<{ overlayDelivered: boolean }> => ({ overlayDelivered: true }),
  testSystemNotification: async (): Promise<{ verifiedAt: number }> => ({ verifiedAt: Date.now() }),
  /** fail=drift 模拟记录与系统不一致：配置里写着开，系统那边其实没开 */
  autostartStatus: async (): Promise<boolean> =>
    q.get('fail') === 'drift' ? !config.autostart : config.autostart,
  openNotificationSettings: async (): Promise<void> => undefined,
  nextFireFor: async (itemId: string): Promise<number | null> =>
    itemId === 'r3' ? now + 3 * 3_600_000 : now + 18 * 60_000,
  chooseAudio: async () => ({ canceled: true }),
  audioMissing: async (): Promise<boolean> => q.get('edge') === '1',
  /** 与 Rust profile_apply 一致：只切换过滤器，不碰每条提醒自己的 enabled */
  applyProfile: async (id: string): Promise<Config> => {
    if (!config.profiles.some((item) => item.id === id)) return config
    config = { ...config, activeProfile: id }
    return config
  },
  clearProfile: async (): Promise<Config> => {
    config = { ...config, activeProfile: null }
    return config
  },
  enableAllReminders: async (): Promise<Config> => {
    config = {
      ...config,
      activeProfile: null,
      reminders: config.reminders.map((item) => ({ ...item, enabled: true })),
      schedules: config.schedules.map((item) => ({ ...item, enabled: true }))
    }
    return config
  },
  saveProfile: async (name: string): Promise<Config> => {
    // 存的是「此刻真正会响的那批」，不是所有开关打开的
    const itemIds = [
      ...config.reminders.filter((item) => itemInEffect(config, reminderKey(item.id), item.enabled)).map((item) => reminderKey(item.id)),
      ...config.schedules.filter((item) => itemInEffect(config, scheduleKey(item.id), item.enabled)).map((item) => scheduleKey(item.id))
    ]
    const id = `p${Date.now()}`
    config = { ...config, profiles: [...config.profiles, { id, name: name.trim(), itemIds }], activeProfile: id }
    return config
  },
  updateProfileItems: async (id: string, itemIds: string[]): Promise<Config> => {
    config = {
      ...config,
      profiles: config.profiles.map((p) => (p.id === id ? { ...p, itemIds } : p))
    }
    return config
  },
  renameProfile: async (id: string, name: string): Promise<Config> => {
    config = {
      ...config,
      profiles: config.profiles.map((p) => (p.id === id ? { ...p, name: name.trim().slice(0, 20) } : p))
    }
    configListeners.forEach((cb) => cb(config))
    return config
  },
  getAppVersion: async (): Promise<string> => '0.8.6',
  getLimits: async () => ({ reminders: 20, schedules: 20, todos: 60, profiles: 10 }),
  openExternal: async (): Promise<void> => undefined,
  checkUpdate: async () => (q.get('fail') === 'update'
    ? new Promise((resolve) => window.setTimeout(() => resolve({ status: 'checking' as const }), 60))
    : { status: 'up-to-date' as const }),
  onUpdateStatus: (_cb: (s: never) => void) => () => undefined,
  onUiNavigate: (_cb: (s: string) => void) => () => undefined,
  getHistory: async () => {
    if (q.get('fail') === 'history') throw new Error('io')
    if (q.get('edge') === '1') {
      return [
        { text: EDGE_TEXT, name: LONG.slice(0, 20), at: now - 60_000, result: 'overlay' as const },
        { text: EDGE_TEXT, at: now - 90 * 24 * 3_600_000, result: 'system' as const }
      ]
    }
    return [
      { text: '起来喝口水吧', name: '喝水', itemId: 'r1', at: now - 5 * 60_000, result: 'overlay' as const },
      { text: '看看 20 米外的地方', name: '护眼', itemId: 'r2', at: now - 42 * 60_000, result: 'overlay+system' as const },
      { text: '放下手机，早点休息', name: '该睡觉啦', itemId: 's2', at: now - 26 * 3_600_000, result: 'system' as const },
      { text: '活动一下肩颈', name: '拉伸', itemId: 'r3', at: now - 30 * 3_600_000 }
    ]
  },
  getUiEnv: async () => ({ nativeMaterial: false }),
  startFocus: async (minutes: number): Promise<void> => {
    pomodoroRun = { phase: 'focus', endsAt: Date.now() + minutes * 60_000, focusMinutes: minutes }
    emitTrayRefresh()
  },
  stopPomodoro: async (): Promise<void> => {
    pomodoroRun = { ...pomodoroRun, phase: null, endsAt: 0 }
    emitTrayRefresh()
  },
  getPomodoroState: async () => (q.get('fail') === 'pomodoro'
    ? Promise.reject(new Error('io'))
    : { ...pomodoro(), todayFocus: 2 }),
  getDisplays: async (): Promise<Array<{ index: number; primary: boolean; width: number; height: number }>> => (q.get('fail') === 'displays' ? Promise.reject(new Error('io')) : [
    { index: 0, primary: true, width: 1512, height: 982 },
    { index: 1, primary: false, width: 1920, height: 1080 }
  ]),
  setOverlayUiRects: (): void => undefined,
  overlayReady: (): void => {
    // ?strong=1 时把高优先级/严格模式样例标成强提醒，方便在预览里走查右下角常驻栈
    const strongPreview = q.get('strong') === '1'
    const samples: ReminderPayload[] = [
      { text: '起来喝口水吧', sound: false, volume: 0, itemId: 'r1', name: '喝水', todayCount: 3, dailyGoal: 6 },
      {
        text: '该睡觉啦：放下手机，早点休息',
        sound: false,
        volume: 0,
        itemId: 's2',
        name: '该睡觉啦',
        priority: 'high',
        todayCount: 0,
        dailyGoal: 1,
        strong: strongPreview,
        strongHost: strongPreview
      },
      {
        text: '活动一下肩颈，看看窗外',
        sound: false,
        volume: 0,
        itemId: 'r3',
        name: '拉伸',
        escalate: 2,
        todayCount: 2,
        strong: strongPreview,
        strongHost: strongPreview
      },
      ...(q.get('kegel') === '1'
        ? [{
            text: '别划走，就差你一个打卡',
            sound: false,
            volume: 0,
            itemId: 'r5',
            name: '提肛练习',
            strong: true,
            strongHost: true
          }]
        : []),
      ...(strongPreview
        ? [{
            text: '站起来走两步，肩颈也该松一松',
            sound: false,
            volume: 0,
            itemId: 'r4',
            name: '久坐提醒',
            strict: true,
            strong: true,
            strongHost: true
          }]
        : [])
    ]
    samples.forEach((payload, index) => {
      setTimeout(() => reminderListeners.forEach((cb) => cb(payload)), 300 + index * 900)
    })
    // ?pending=1：模拟应用重启后从后端重放未处理强提醒
    if (q.get('pending') === '1') {
      const replayed: PendingStrong[] = [
        {
          id: 'r4',
          name: '久坐提醒',
          text: '站起来走两步，肩颈也该松一松',
          strict: true,
          at: Date.now() - 8 * 60_000
        },
        {
          id: 's2',
          name: '该睡觉啦',
          text: '放下手机，早点休息',
          strict: false,
          at: Date.now() - 23 * 60_000
        }
      ]
      window.setTimeout(() => strongPendingListeners.forEach((cb) => cb(replayed)), 1600)
    }
    // ?expand=1：预览没有 Rust 命中轮询，等样例到齐后模拟指针落在强提醒栈上
    if (q.get('expand') === '1') {
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('preview:overlay-hover', { detail: -1_000_000 }))
      }, 4500)
    }
  },
  checkin: async (id: string): Promise<void> => {
    counts[id] = (counts[id] ?? 0) + 1
    emitHandled(id)
    emitTrayRefresh()
  },
  dismissReminder: async (id: string): Promise<void> => emitHandled(id),
  todoDone: async (id: string, done: boolean): Promise<void> => {
    if (!config.todos.some((item) => item.id === id)) return
    config = {
      ...config,
      todos: config.todos.map((item) =>
        item.id === id ? { ...item, doneAt: done ? Date.now() : undefined } : item
      )
    }
    if (done) emitHandled(id)
    configListeners.forEach((cb) => cb(config))
    emitTrayRefresh()
  },
  snoozeReminder: async (id: string, _minutes?: number): Promise<void> => emitHandled(id),
  muteItem: async (id: string, untilMs?: number): Promise<Config> => {
    const nowMs = Date.now()
    const tomorrow = new Date()
    tomorrow.setHours(24, 0, 0, 0)
    const nextMuted = { ...(config.mutedItems ?? {}) }
    if (untilMs === undefined) {
      nextMuted[id] = tomorrow.getTime()
      emitHandled(id)
    } else if (untilMs > nowMs) {
      nextMuted[id] = untilMs
      emitHandled(id)
    } else {
      delete nextMuted[id]
    }
    config = { ...config, mutedItems: nextMuted }
    configListeners.forEach((cb) => cb(config))
    emitTrayRefresh()
    return config
  },
  getStats: async (): Promise<StatsSummary> => (q.get('fail') === 'stats' ? Promise.reject(new Error('io')) : stats()),
  getHeadphoneStatus: async (): Promise<HeadphoneStatus> => ({
    supported: q.get('fail') !== 'headphone',
    deviceName: 'AirPods Pro',
    headphones: true,
    autoHeadphones: true,
    overrideKind: 'auto',
    playing: true,
    accumulatedSeconds: 23 * 60,
    intervalMinutes: config.headphoneIntervalMinutes,
    pending: false,
    suppressed: false,
    lastError: q.get('fail') === 'headphone' ? '仅支持 Windows / macOS' : null
  }),
  getTrayPanelState: async (): Promise<TrayPanelSnapshot> =>
    (q.get('fail') === 'tray' ? Promise.reject(new Error('io')) : snapshot()),
  toggleManualMeeting: async (): Promise<boolean> => {
    manualMeeting = !manualMeeting
    emitTrayRefresh()
    return manualMeeting
  },
  quitApp: async (): Promise<void> => undefined,
  openMain: async (): Promise<void> => undefined,
  finishWelcome: async (): Promise<void> => {
    window.location.hash = '#/settings?section=overview'
    window.location.reload()
  },
  openWelcomeTour: async (): Promise<void> => {
    window.location.hash = '#/welcome?tour=1'
    window.location.reload()
  },
  onTrayRefresh: (cb: () => void) => {
    trayRefreshListeners.add(cb)
    return () => trayRefreshListeners.delete(cb)
  },
  onTrayOpen: (_cb: () => void) => () => undefined,
  exportStats: async () => (q.get('fail') === 'export' ? { canceled: false, failed: true } : { canceled: false }),
  exportConfig: async () => ({ canceled: false }),
  importConfig: async () => ({ canceled: false, ok: true }),
  clearHistory: async () => ({ ok: true }),
  clearStats: async () => ({ ok: true }),
  onReminder: (callback: (payload: ReminderPayload) => void, onReady?: () => void) => {
    reminderListeners.add(callback)
    onReady?.()
    return () => reminderListeners.delete(callback)
  },
  onStrongPending: (cb: (items: PendingStrong[]) => void, onReady?: () => void) => {
    strongPendingListeners.add(cb)
    onReady?.()
    return () => strongPendingListeners.delete(cb)
  },
  onConfigChanged: (cb: (c: Config) => void) => {
    configListeners.add(cb)
    return () => configListeners.delete(cb)
  },
  onReminderHandled: (cb: (itemId: string) => void) => {
    handledListeners.add(cb)
    return () => handledListeners.delete(cb)
  },
  /** 预览里没有 Rust 命中轮询，用 window 事件模拟：dispatchEvent(new CustomEvent('preview:overlay-hover', { detail: -1000000 })) */
  onOverlayHover: (cb: (info: { id: number | null; x: number; y: number }) => void) => {
    const handler = (event: Event): void => {
      const detail = (event as CustomEvent<number | null | { id: number | null; x: number; y: number }>).detail
      cb(typeof detail === 'object' && detail !== null ? detail : { id: detail, x: 0, y: 0 })
    }
    window.addEventListener('preview:overlay-hover', handler)
    return () => window.removeEventListener('preview:overlay-hover', handler)
  }
}

const LONG = '提醒名称顶到二十字上限的超长中文名字不够看'
const EDGE_TEXT = '这是一条长得离谱的弹幕文案，用来检验胶囊在极端长度下会不会把屏幕撑爆或者把文字吞掉，后面还跟着更多内容'

/** 极端数据档：?edge=1 注入超长文本、空列表、无显示器、接口失败 */
function applyEdge(): void {
  const longName = LONG.slice(0, 20)
  config = {
    ...config,
    reminders: [
      { id: 'r1', name: longName, enabled: true, intervalSeconds: 86400, texts: [EDGE_TEXT], dailyGoal: 99, priority: 'high' },
      { id: 'r2', name: 'x'.repeat(20), enabled: true, intervalSeconds: 5, texts: [] },
      { id: 'r3', name: '', enabled: false, intervalSeconds: 604800, texts: [EDGE_TEXT, EDGE_TEXT, EDGE_TEXT], dailyGoal: 1 }
    ],
    schedules: [
      { id: 's1', name: longName, enabled: true, time: '00:00', weekdays: [0, 1, 2, 3, 4, 5, 6], texts: [EDGE_TEXT], ignoreQuiet: true, date: '2099-12-31' }
    ],
    profiles: [
      { id: 'p1', name: longName, itemIds: ['r:r1', 'r:ghost', 's:gone', 's:s1'] },
      { id: 'p2', name: '空模式', itemIds: [] }
    ],
    volume: 0,
    voiceVolume: 1,
    danmaku: { opacity: 0.3, fontScale: 1.6, stroke: false, capsule: true, form: 'danmaku', cardCorner: 'bottom-right', cardSeconds: 12 },
    speedSeconds: 30,
    quietStart: '23:00',
    quietEnd: '07:00',
    audioMode: 'file',
    audioFileName: 'missing-file.mp3'
  }
}

/** 预览开关：?capsule=0 裸文字，?mode=light|dark|system 明暗主题，?theme= 强调色，?edge=1 极端数据 */
const q = new URLSearchParams(location.search)
const counts: Record<string, number> = q.get('edge') === '1'
  ? { r1: 1234, r2: 999, r3: 7, s1: 0, s2: 3 }
  : { r1: 4, r2: 5, r3: 1, s1: 0, s2: 0 }
if (q.get('edge') === '1') applyEdge()
if (q.get('edge') === 'empty') {
  config = { ...config, reminders: [], schedules: [], profiles: [], activeProfile: null }
}
if (q.get('capsule') === '0') config = { ...config, danmaku: { ...config.danmaku, capsule: false } }
if (q.get('stroke') === '0') config = { ...config, danmaku: { ...config.danmaku, stroke: false } }
if (q.get('style') === 'card') config = { ...config, danmaku: { ...config.danmaku, form: 'card' } }
if (q.get('dwell')) config = { ...config, danmaku: { ...config.danmaku, form: 'card', cardSeconds: Number(q.get('dwell')) } }
if (q.get('corner')) config = { ...config, danmaku: { ...config.danmaku, form: 'card', cardCorner: q.get('corner') as 'bottom-right' } }
if (q.get('theme')) config = { ...config, theme: q.get('theme') as Config['theme'] }
// 预览用：auto=1 让定时切换在工作日全天命中
if (q.get('auto') === '1') {
  config = {
    ...config,
    profileAuto: {
      enabled: true,
      rules: [{ id: 'a1', profileId: 'p1', weekdays: [1, 2, 3, 4, 5], start: '00:00', end: '23:59' }]
    }
  }
}
if (q.get('mode')) config = { ...config, themeMode: q.get('mode') as Config['themeMode'] }
/** 预览默认把主窗口引导标成已看（否则每次打开都自动播，挡住要验收的页面）；?tour=1 时清掉标记让它自动播 */
try {
  if (q.get('tour') === '1') window.localStorage.removeItem('softnotify.tour')
  else window.localStorage.setItem('softnotify.tour', 'done')
} catch {
  // 存储被禁用时忽略：只是预览壳
}
/** 预览用：follow=1 打开「弹幕外观跟随主题」，用来在浏览器里验收胶囊/角落卡片的明暗两套 */
if (q.get('follow') === '1') config = { ...config, danmakuFollowTheme: true }
if (q.get('fail') === 'displays') config = { ...config, displayMode: 'custom' }

window.notifyAPI = mock as unknown as typeof window.notifyAPI
/** 预览专用：模拟「别的窗口改了设置」，用来验证并发提示 */
;(window as unknown as Record<string, unknown>).__broadcastConfig = (patch: Partial<Config>): void => {
  config = { ...config, ...patch }
  configListeners.forEach((cb) => cb(config))
}
