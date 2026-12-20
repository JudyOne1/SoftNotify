import type { KegelMode } from './kegel-charts'

export type { KegelMode }

/** 合成提示音音色（chime.ts 引擎渲染） */
export type SoundPreset =
  | 'boarding' | 'soft' | 'fall' | 'fifth' | 'triplet' | 'echo'
  | 'classic' | 'windchime' | 'water' | 'knock' | 'musicbox'
  | 'marimba' | 'kalimba' | 'dingdong' | 'bell' | 'crystal' | 'birds'
  | 'bubble' | 'zen' | 'harp' | 'sparkle' | 'flute'

/** 单条提醒使用的预生成语音；未设置时自动匹配，off 表示不播放。 */
export type VoiceClipChoice =
  | 'generic' | 'water' | 'eye' | 'stretch' | 'posture' | 'rest'
  | 'todo' | 'sleep' | 'nap' | 'offwork' | 'focus-complete' | 'break-end' | 'off'

/** 语音升级档：L1 常规 / L2 第二次贪睡 */
export type VoiceLevel = 'L1' | 'L2'

/** 多条提醒同时到达：first=只播第一条，all=每条都播 */
export type VoiceOverlap = 'first' | 'all'

export interface ReminderItem {
  /** 稳定标识，调度与差量更新依赖它 */
  id: string
  /** 显示名，如「喝水」「护眼」「拉伸」 */
  name: string
  enabled: boolean
  /** 提醒间隔（秒），5 ~ 7 天 */
  intervalSeconds: number
  /**
   * 起始锚点（epoch ms）：下次提醒 = 锚点后第一个整周期，后续按间隔顺延；
   * 为空表示「从现在起算」。持久化，重启后仍按锚点排程。
   */
  anchorAt?: number
  /** 自定义文案，随机抽取；为空时回退内置通用文案 */
  texts: string[]
  /** 夜间文案（22:00-06:00 优先使用）；为空回退 texts */
  nightTexts?: string[]
  /** 每日打卡目标次数（1-99）；为空不设目标 */
  dailyGoal?: number
  /** 重要提醒：弹幕更大更慢，可联动系统通知 */
  priority?: 'high'
  /** 提示音音色；为空跟随全局 */
  soundPreset?: SoundPreset
  /** 语音内容；为空自动匹配，off 表示不播放 */
  voiceClip?: VoiceClipChoice
  /** 严格模式：弹幕不可忽略，只能完成或贪睡 */
  strict?: boolean
  /** 常驻不消失：弹幕飘完再飘 / 角落卡片一直留着，直到完成或忽略 */
  persist?: boolean
  /** 除弹幕外额外发一条系统通知 */
  systemNotify?: boolean
  /** 提肛提醒：不飘弹幕，进强提醒栈渲染成一张跟练的节奏卡 */
  kegel?: boolean
  /** 节奏卡：收紧秒数（放松用同样秒数），默认 3 */
  kegelHoldSec?: number
  /** 节奏卡：一组次数，默认 10 */
  kegelReps?: number
  /** 节奏卡：低调文案，标题显示「静力练习」而不是「提肛练习」 */
  kegelDiscreet?: boolean
  /** 节奏卡样式：classic = 经典呼吸圆环（默认），track = 下落轨道（可选） */
  kegelMode?: KegelMode
  /** 节奏卡是否开启柔和收紧/放松提示音（默认开） */
  kegelSound?: boolean
}

/** 定时日程：按钟点触发（每天/每周几/一次性），与间隔提醒分开管理 */
export interface ScheduleItem {
  id: string
  name: string
  enabled: boolean
  /** 触发时刻 HH:MM */
  time: string
  /** 周几（0-6，周日=0）；空数组 = 每天 */
  weekdays: number[]
  /** 一次性日程的日期 YYYY-MM-DD；为空 = 周期性。触发后自动停用 */
  date?: string
  texts: string[]
  /** 夜间文案（22:00-06:00 优先使用）；为空回退 texts */
  nightTexts?: string[]
  /** 每日打卡目标次数（1-99）；为空不设目标 */
  dailyGoal?: number
  /** 重要提醒：弹幕更大更慢，可联动系统通知 */
  priority?: 'high'
  /** 提示音音色；为空跟随全局 */
  soundPreset?: SoundPreset
  /** 语音内容；为空自动匹配，off 表示不播放 */
  voiceClip?: VoiceClipChoice
  /** 忽略安静时段（如 23:00 睡前提醒落在安静时段内） */
  ignoreQuiet: boolean
  /** 除弹幕外额外发一条系统通知 */
  systemNotify?: boolean
}

/**
 * 模式：引用式容器——一组「参与响的提醒项」（r:/s: 前缀）。
 * 项本体只有一份，编辑在提醒分区进行，所有模式共享；
 * 切换模式只换这个过滤器，不改每条提醒自己的 enabled。
 */
/** 一条待办：事情本身几点发生，提前多久提醒 */
export interface TodoItem {
  id: string
  /** 事情名，最多 20 字 */
  name: string
  /** 事情发生的时刻（Unix 毫秒） */
  dueAt: number
  /** 提前多少分钟提醒；0 = 到点提醒 */
  leadMinutes: number
  /** P0 就是「重要」：弹幕更醒目，可联动系统通知 */
  priority?: 'P0' | 'P1' | 'P2'
  /** 语音内容；undefined = 待办默认不播语音（可单条开启） */
  voiceClip?: VoiceClipChoice
  /** 创建时刻，用于「按创建时间排序」 */
  createdAt: number
  /** 勾掉的时刻；undefined = 还没完成 */
  doneAt?: number
  /** 提醒已经发过（重启后不再对着过期的事响） */
  notified: boolean
}

export interface Profile {
  id: string
  name: string
  itemIds: string[]
}

/** 一条定时切换规则：这些星期几的 start–end 之间，用这个模式 */
export interface ProfileAutoRule {
  id: string
  profileId: string
  /** 0 = 周日，与定时日程同一套编号；空数组表示每天 */
  weekdays: number[]
  start: string
  end: string
}

export interface ProfileAuto {
  enabled: boolean
  rules: ProfileAutoRule[]
}

/** 弹幕外观自定义 */
export interface DanmakuStyle {
  /** 不透明度 0.3-1 */
  opacity: number
  /** 字号缩放 0.8-1.6 */
  fontScale: number
  /** 文字描边/阴影 */
  stroke: boolean
  /** 半透明胶囊样式；关闭后保留旧版裸文字外观 */
  capsule: boolean
  /** 呈现形态：横飘 or 固定在角落的卡片 */
  form: 'danmaku' | 'card'
  /** 卡片形态停靠的角落 */
  cardCorner: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
  /** 卡片形态停留秒数 */
  cardSeconds: number
}

export interface Config {
  /** 间隔提醒计划 */
  reminders: ReminderItem[]
  /** 定时日程计划 */
  schedules: ScheduleItem[]
  /** 待办：一件事 + 它发生的时刻 + 提前多久提醒 */
  todos: TodoItem[]
  /** 勾掉的待办保留 30 天，而不是当天结束就清掉 */
  todoKeepHistory: boolean
  /** 重要提醒没被点就每隔 2 分钟再弹一次，最多 3 次；点完成或忽略立刻停 */
  importantRepeat: boolean
  /** 已保存的 Profile */
  profiles: Profile[]
  /** 当前激活的 Profile id（手动选的那个） */
  activeProfile: string | null
  /** 定时启用：命中规则时用规则里的模式，否则回到 activeProfile */
  profileAuto: ProfileAuto
  /** 是否播放提示音 */
  soundEnabled: boolean
  /** 提示音音量 0-1 */
  volume: number
  /** 开机自启 */
  autostart: boolean
  /** 是否由用户明确确认过开机自启，仅用于兼容迁移 */
  autostartConfirmed?: boolean
  /** 上次主动发测试通知的时间（Unix 毫秒）；通知权限读不到，只能记用户自己验过 */
  notificationVerifiedAt?: number
  /** 暂停提醒 */
  paused: boolean
  /** 临时暂停截止时间（Unix 毫秒），到期自动恢复 */
  pausedUntil?: number | null
  /** 单条提醒的临时静默截止时间（itemId -> Unix 毫秒，例如「今天不再提醒」到次日零点） */
  mutedItems?: Record<string, number>
  /** 安静时段开关 */
  quietEnabled: boolean
  /** 安静时段开始 HH:MM */
  quietStart: string
  /** 安静时段结束 HH:MM */
  quietEnd: string
  /** 检测到麦克风被占用时自动免打扰（Windows 读设备占用，macOS 读输入设备采音状态） */
  meetingDetect: boolean
  /** 前台应用全屏（观影/游戏）时自动免打扰 */
  fullscreenDetect: boolean
  /** 戴耳机播放达到间隔后提醒休息（默认开） */
  headphoneReminder: boolean
  /** 听觉健康提醒间隔（分钟，10-180） */
  headphoneIntervalMinutes: number
  /** 安静时段/会议/专注/全屏时也提醒（默认关闭，跟随免打扰） */
  headphoneIgnoreDnd: boolean
  /** 设备识别表：见过的输出设备 + 用户对「这台算不算耳机」的纠正 */
  headphoneDevices: HeadphoneDevice[]
  /** 番茄钟：休息结束后自动开始下一轮专注 */
  pomodoroAutoLoop: boolean
  /** 休眠错过提醒的策略：补发 / 丢弃 */
  missedPolicy: 'fire' | 'skip'
  /** 间隔提醒的每日起算方式：open = 当天第一次打开软件；fixed = 每天固定时刻 */
  intervalScheduleMode: 'open' | 'fixed'
  /** 固定起算时刻 HH:MM（intervalScheduleMode 为 fixed 时生效） */
  intervalFixedTime: string
  /** 弹幕颜色主题；default 是白/灰，custom 使用 danmakuColor */
  theme: 'default' | 'custom'
  /** 自定义弹幕颜色（#rrggbb），theme 为 custom 时生效 */
  danmakuColor: string
  /** 弹幕速度：遍历屏幕基准秒数（3-30，越小越快） */
  speedSeconds: number
  /** 弹幕外观 */
  danmaku: DanmakuStyle
  /** 节日祝福：当天首次提醒自动附加节日问候 */
  festivalEnabled: boolean
  /** 重要提醒同时发 Windows 系统通知 */
  highPriorityNotify: boolean
  /** 弹幕悬停交互：鼠标移入弹幕暂停并浮出打卡按钮 */
  hoverInteraction: boolean
  /** 悬停操作的形式：inline 原地展开 / pill 贴边胶囊条 */
  hoverActionStyle: 'inline' | 'pill'
  /** 一键点「稍后」时的默认延迟分钟数（5/15/30/60，默认 5） */
  snoozeMinutes?: number
  /** 逐级升级：同一提醒连续贪睡后弹幕加码（默认开） */
  escalateEnabled: boolean
  /** 弹幕输出屏幕：全部 / 仅主屏 / 自定义 */
  displayMode: 'all' | 'primary' | 'custom'
  /** 自定义输出屏幕（按屏幕 x 坐标从左到右的序号，从 0 开始） */
  customDisplays: number[]
  /** 弹幕显示区域：全屏 / 上半屏 / 顶部 30% / 自定义 */
  danmakuZone: 'full' | 'top-half' | 'bottom-half' | 'custom'
  /** 自定义区域起始（垂直百分比 0-80） */
  zoneStart: number
  /** 自定义区域结束（垂直百分比 20-100） */
  zoneEnd: number
  /** 界面主题：跟随系统 / 亮色 / 暗色 */
  themeMode: 'system' | 'light' | 'dark'
  /** 弹幕胶囊与角落卡片是否跟随明暗主题；关闭时固定深底白字（默认关） */
  danmakuFollowTheme: boolean
  /** 设置窗口尺寸记忆 */
  settingsWindow?: { width: number; height: number }
  /** 提示音来源：合成 / 自定义音频文件 */
  audioMode: 'synth' | 'file'
  /** 自定义音频文件名（存于 userData/audio/ 下），空表示未选择 */
  audioFileName: string
  /** 全局合成音色（audioMode 为 synth 时生效） */
  soundPreset: SoundPreset
  /** 是否在提示音后播放预生成语音 */
  voiceEnabled: boolean
  /** 语音包标识，例如 softnotify-zh-announce */
  voicePack: string
  /** 语音音量 0-1 */
  voiceVolume: number
  /** 提示音结束后到语音开始前的间隔（毫秒） */
  voiceGapMs: number
  /** 多条提醒同时到达：first=只播第一条，all=每条都播；同一条提醒 10 秒内仍只播一次 */
  voiceOverlap: VoiceOverlap
  /** 仅在检测到耳机时播放语音；扬声器模式只播提示音和弹幕 */
  voiceHeadphonesOnly: boolean
}

/** 后端清洗上限；前端用它提前禁用新增，避免静默截断 */
export interface AppLimits {
  reminders: number
  schedules: number
  todos: number
  profiles: number
}

export interface ReminderPayload {
  preview?: boolean
  deliveryId?: number
  text: string
  sound: boolean
  volume: number
  /** 自定义音频地址（media:// 协议），未配置时为空 */
  audioUrl?: string
  /** 来源提醒项 id，用于打卡 */
  itemId?: string
  /** 条目类型：弹幕「完成了」据此决定是否勾掉待办 */
  source?: 'reminder' | 'schedule' | 'todo'
  /** 来源提醒项名称，用于弹幕语义图标与可读性增强 */
  name?: string
  /** 重要提醒：更大更慢展示 */
  priority?: 'high'
  /** 今天已打卡次数，让弹幕上的「完成了」有落点 */
  todayCount?: number
  /** 这条提醒的每日目标；未设表示只记次数 */
  dailyGoal?: number
  /** 提示音音色（提醒项单独配置，空则全局） */
  soundPreset?: SoundPreset
  /** 预生成语音片段标识，由提醒类型映射而来 */
  voiceClipId?: string
  /** 语音升级档：渲染层据此选 `id__L1` / `id__L2`，缺省回退 `id` */
  voiceLevel?: VoiceLevel
  /** 语音播放音量（0-1） */
  voiceVolume?: number
  /** 提示音与语音之间的间隔（毫秒） */
  voiceGapMs?: number
  /** 严格模式：不显示「忽略」按钮 */
  strict?: boolean
  persist?: boolean
  /** 逐级升级等级（≥2 时弹幕加码） */
  escalate?: number
  /** 强提醒：严格模式，或重要提醒开启了追到点；进右下角常驻栈 */
  strong?: boolean
  /** 强提醒只在一块浮层（发声的那块）里渲染，避免多屏重复 */
  strongHost?: boolean
}

/** 后端记下的未处理强提醒；浮层重建或应用重启后据此重放 */
export interface PendingStrong {
  id: string
  name?: string
  text: string
  strict: boolean
  /** 第一次弹出的时间 */
  at: number
}

/** 选择自定义音频的结果 */
export interface AudioChoiceResult {
  canceled: boolean
  /** 选择成功时的文件名（已复制到 userData/audio/） */
  fileName?: string
  /** 失败原因：超过大小限制 / 格式不支持 / 写不进应用目录 */
  reason?: 'size' | 'ext' | 'io'
}

/** 一台「见过」的输出设备 */
export interface HeadphoneDevice {
  /** 设备名（系统 friendly name）；同名视为同一台 */
  name: string
  /** 用户对这台设备的判断：auto = 跟随自动识别 */
  kind: 'auto' | 'headphones' | 'speakers'
  /** 最近一次见到的时刻（Unix 毫秒），列表按它倒序 */
  seenAt: number
}

/** 听觉健康探测器当前快照（设置页诊断用） */
export interface HeadphoneStatus {
  /** 当前平台是否支持探测（仅 Windows / macOS） */
  supported: boolean
  deviceName: string | null
  /** 最终判断：已叠加用户对这台设备的纠正 */
  headphones: boolean
  /** 自动识别结果（未叠加纠正），用来解释「为什么算耳机」 */
  autoHeadphones: boolean
  /** 用户对当前设备的指定：auto / headphones / speakers */
  overrideKind: 'auto' | 'headphones' | 'speakers'
  /** 设备是否正在播放音频 */
  playing: boolean
  /** 当前累计的耳机播放秒数 */
  accumulatedSeconds: number
  intervalMinutes: number
  /** 已到提醒点，但因免打扰暂未发出 */
  pending: boolean
  suppressed: boolean
  lastError?: string | null
}

/** 自动更新状态 */
export type UpdateStatus = 'idle' | 'checking' | 'downloading' | 'downloaded' | 'up-to-date' | 'available' | 'offline' | 'error' | 'unsupported'

export interface UpdateEvent {
  status: UpdateStatus
  version?: string
}

/** 统计页数据 */
export interface StatsSummary {
  /** 近一年每日打卡次数 */
  checkinsPerDay: Array<{ date: string; count: number }>
  /** 近一年「星期 × 小时」打卡分布，行 0 = 周日，共 7×24 */
  checkinsByHour: number[][]
  /** 每日活跃分钟数 */
  activeMinutes: Record<string, number>
  /** 今日各提醒项打卡次数 */
  todayByItem: Record<string, number>
  todayTotal: number
  /** 每个提醒项的每日打卡次数（统计页算 streak 用） */
  itemDaily: Record<string, Record<string, number>>
  /** 今日完成的番茄钟数 */
  todayFocus: number
  /** 每天戴耳机听的秒数（YYYY-MM-DD → 秒），只含 getStats 请求窗口内的日期 */
  hearingDaily?: Record<string, number>
}

export interface TrayUpcomingItem {
  id: string
  name: string
  at: number
  kind: 'interval' | 'schedule' | 'todo'
  ignoreQuiet?: boolean
}

export interface TrayPanelSnapshot {
  status: {
    kind: 'running' | 'paused' | 'focus' | 'break' | 'meeting' | 'fullscreen' | 'quiet' | 'empty'
    label: string
    detail: string
    resumeAt?: number | null
    manualMeeting?: boolean
  }
  next: TrayUpcomingItem | null
  /** 即将触发的提醒预告（按时间排序，最多 4 条） */
  upcoming?: TrayUpcomingItem[]
  today: {
    byItem: Record<string, number>
    checkins: number
    goalItems: number
    goalsCompleted: number
    focusSessions: number
    /** 发生时刻在今天之内的待办，以及其中已勾掉的数量 */
    todosToday: number
    todosDoneToday: number
  }
  pomodoro: {
    active: boolean
    phase: 'focus' | 'break' | null
    remainingMs: number
  }
  /** 听觉健康实时摘要（仅开启且支持时用于托盘轻量展示） */
  hearing?: {
    enabled: boolean
    supported: boolean
    headphones: boolean
    playing: boolean
    deviceName: string | null
    accumulatedSeconds: number
    intervalMinutes: number
  }
}
