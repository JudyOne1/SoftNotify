import { useCallback, useEffect, useRef, useState } from 'react'
import { AlarmClock, BarChart3, BellRing, House, PanelLeftClose, PanelLeftOpen, Pause, Play, Search, Settings2, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import type { AppLimits, Config, TrayPanelSnapshot, UpdateEvent } from '@shared/types'
import RemindersSection from './RemindersSection'
import SchedulesSection from './SchedulesSection'
import TodosSection from './TodosSection'
import ProfilesSection from './ProfilesSection'
import FocusStatusBar from './FocusStatusBar'
import TodaySection, { type TodayView } from './TodaySection'
import SoundSection from './SoundSection'
import HearingSection from './HearingSection'
import QuietSection from './QuietSection'
import DanmakuSection, { type DisplayInfo } from './DanmakuSection'
import AppSection from './AppSection'
import { SectionTitle } from './SettingsGroup'
import { ThemeToggle } from '@/components/theme-toggle'
import { Tooltip } from '@/components/ui/tooltip'
import { MorphingIcon } from '@/components/ui/morphing-icon'
import { usePomodoroState } from './usePomodoroState'
import GoalsSection from './GoalsSection'
import { useSettingsActions } from './useSettingsActions'
import { Toast, useToast } from '@/components/toast'
import { EditorSaveError } from '@/components/editor-sheet'
import { Disclosure } from '@/components/disclosure'
import { SettingsSearch } from '@/components/settings-search'
import { ProductTour, type TourCloseReason } from '@/components/product-tour'
import { MAIN_TOUR_STEPS } from './tour-steps'
import type { SettingEntry } from '@/lib/settings-index'
import { Button } from '@/components/ui/button'
import { statusTone } from '@/lib/status'
import { describeProfile, toRefs } from '@/lib/profile'
import { cn } from '@/lib/utils'
import { motionMs } from '@/lib/motion'
import { startVisiblePolling } from '@/lib/poll'
import {
  AnimatedSidebar,
  AnimatedSidebarContent,
  AnimatedSidebarFooter,
  AnimatedSidebarGroup,
  AnimatedSidebarHeader,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuSubButton,
  AnimatedSidebarProvider
} from '@/components/motion/animated-sidebar'

type LeafKey = TodayView | 'goals' | 'reminders' | 'schedules' | 'todos' | 'profiles' | 'hearing' | 'sound' | 'quiet' | 'danmaku' | 'app'

interface NavLeaf {
  key: LeafKey
  label: string
  title: string
  hint?: string
}

interface NavGroup {
  icon: LucideIcon
  label: string
  /** 新手引导要指向这一组时写这里 */
  tourId?: string
  leaves: NavLeaf[]
}

/** 一级分组 + 二级目的地，全部收在左侧栏，内容区不再重复一层标签。 */
const NAV: NavGroup[] = [
  {
    icon: House,
    label: '今天',
    leaves: [
      { key: 'overview', label: '今天', title: '今天' }
    ]
  },
  {
    icon: BarChart3,
    label: '回顾',
    leaves: [
      { key: 'stats', label: '统计', title: '统计', hint: '打卡、专注与本机活跃记录' },
      { key: 'goals', label: '目标', title: '目标', hint: '今日各项每日目标的完成进度' },
      { key: 'history', label: '历史', title: '历史', hint: '最近 50 条提醒记录，仅保存在本机' }
    ]
  },
  {
    icon: BellRing,
    label: '提醒',
    tourId: 'remind-group',
    leaves: [
      { key: 'reminders', label: '间隔提醒', title: '间隔提醒', hint: '按固定间隔循环提醒，可设每日目标' },
      { key: 'schedules', label: '定时日程', title: '定时日程', hint: '在每天或指定日期的固定时刻提醒' },
      { key: 'todos', label: '待办提醒', title: '待办提醒', hint: '给具体事项定时刻并设置提前提醒' },
      { key: 'profiles', label: '模式', title: '模式', hint: '把提醒组合成套，随时切换或按时自动换' },
      { key: 'hearing', label: '听觉健康', title: '听觉健康', hint: '耳机识别、累计播放时长与设备纠正' }
    ]
  },
  {
    icon: Settings2,
    label: '设置',
    leaves: [
      { key: 'sound', label: '通知与声音', title: '通知与声音', hint: '提示音、语音播报、听觉健康与系统通知' },
      { key: 'quiet', label: '免打扰', title: '免打扰', hint: '安静时段、会议与全屏自动静默' },
      { key: 'danmaku', label: '弹幕与显示', title: '弹幕与显示', hint: '弹幕形态、外观、屏幕区域与悬停交互' },
      { key: 'app', label: '应用与数据', title: '应用与数据', hint: '启动项、本机 Agent 配置、数据备份与更新' }
    ]
  }
]

const FOOTER_ICON_BUTTON =
  'flex size-6 flex-none cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

const LEAVES = NAV.flatMap((group) => group.leaves)

/** 主窗口引导看过没有；和侧栏折叠一样是纯界面偏好，放 localStorage 不进用户配置 */
const TOUR_KEY = 'softnotify.tour'

/** 搜索跳到某一行后，焦点交给行里的第一个控件；纯说明行则让行本身接住 */
function focusSettingRow(row: HTMLElement): void {
  // 先找真正承载设置值的控件；音量行里还有一个静音按钮，别让焦点落到它上面
  const value = row.querySelector<HTMLElement>(
    'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [role="switch"]:not([aria-disabled="true"]), [role="slider"]:not([aria-disabled="true"]), [role="combobox"]:not([aria-disabled="true"])'
  )
  const button = row.querySelector<HTMLElement>('button:not([disabled]), a[href]')
  const target = value ?? button
  if (target) {
    target.focus({ preventScroll: true })
    return
  }
  if (!row.hasAttribute('tabindex')) row.tabIndex = -1
  row.focus({ preventScroll: true })
}

const findLeaf = (key: LeafKey): { group: NavGroup; leaf: NavLeaf } => {
  for (const group of NAV) {
    const leaf = group.leaves.find((item) => item.key === key)
    if (leaf) return { group, leaf }
  }
  return { group: NAV[0], leaf: NAV[0].leaves[0] }
}

/** 托盘与菜单发来的旧分区名，映射到新的二级目的地 */
function resolveSection(section: string): LeafKey | null {
  if (section === 'today' || section === 'focus') return 'overview'
  if (section === 'settings') return 'sound'
  if (section === 'about') return 'app'
  return LEAVES.some((leaf) => leaf.key === section) ? (section as LeafKey) : null
}

/** 只有这些集合会被右侧编辑抽屉持有草稿并整组写回，外部仅切主题/静音/暂停时不应弹覆盖警告 */
function hasEditableCollectionChange(prev: Config, next: Config): boolean {
  return (
    JSON.stringify(prev.reminders) !== JSON.stringify(next.reminders) ||
    JSON.stringify(prev.schedules) !== JSON.stringify(next.schedules) ||
    JSON.stringify(prev.todos) !== JSON.stringify(next.todos) ||
    JSON.stringify(prev.profiles) !== JSON.stringify(next.profiles) ||
    JSON.stringify(prev.profileAuto) !== JSON.stringify(next.profileAuto)
  )
}

export default function SettingsApp(): React.JSX.Element {
  const [config, setConfig] = useState<Config | null>(null)
  const configRef = useRef<Config | null>(null)
  configRef.current = config
  const [loadError, setLoadError] = useState(false)
  const [leaf, setLeaf] = useState<LeafKey>('overview')
  const [displays, setDisplays] = useState<DisplayInfo[] | null>(null)
  const [displaysFailed, setDisplaysFailed] = useState(false)
  const [statusSnapshot, setStatusSnapshot] = useState<TrayPanelSnapshot | null>(null)
  const [update, setUpdate] = useState<UpdateEvent>({ status: 'idle' })
  const [appVersion, setAppVersion] = useState('')
  /** 后端上限；先给同值默认，读到后覆盖，避免首帧允许越界新增 */
  const [limits, setLimits] = useState<AppLimits>({ reminders: 20, schedules: 20, todos: 60, profiles: 10 })
  /** 今日各项打卡数，供提醒列表显示进度 */
  const todayByItem = statusSnapshot?.today.byItem ?? {}
  /** 从目标页点进来时要展开编辑的那条提醒；用完即清 */
  const [focusReminder, setFocusReminder] = useState<string | null>(null)
  /** 生效主题（themeMode=system 时随系统切换），传给需要配色适配的分区 */
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>('dark')
  /** 搜索跳转后需要定位并高亮的设置行 */
  const [pendingSetting, setPendingSetting] = useState<string | null>(null)
  /** 从历史记录跳回来源条目时，需要定位并高亮的列表行 */
  const [pendingItem, setPendingItem] = useState<string | null>(null)
  const { toast, show, dismiss } = useToast()
  const [statusFailed, setStatusFailed] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const [externalChange, setExternalChange] = useState(false)
  /** 内容还有一截在下面时，给内容区底部一道渐隐，避免卡片像被硬切断 */
  const [canScroll, setCanScroll] = useState(false)
  /** 各组独立展开：默认全部展开，用户不必先记住统计/历史属于哪个组再点开 */
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(NAV.map((item) => item.label)))
  /** 侧栏折叠是纯界面偏好，放 localStorage，不写进用户配置 */
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      return window.localStorage.getItem('softnotify.sidebar') !== 'collapsed'
    } catch {
      return true
    }
  })
  const [searchFocusSignal, setSearchFocusSignal] = useState(0)
  /** 主窗口聚光灯引导：首次进入自动播一次，之后可从「应用与数据」重看 */
  const [tourOpen, setTourOpen] = useState(false)
  const tourAutoTried = useRef(false)
  /** 本窗口自己发起的写请求数；用于区分 config:changed 是别人改的还是自己改的 */
  const inflight = useRef(0)
  /** 上一次轮询拿到的快照指纹：内容没变就不触发重渲染 */
  const statusSig = useRef('')
  const requestId = useRef(0)

  useEffect(() => {
    try {
      window.localStorage.setItem('softnotify.sidebar', sidebarOpen ? 'expanded' : 'collapsed')
    } catch {
      // 隐私模式/存储被禁用时只影响偏好记忆，不影响使用
    }
  }, [sidebarOpen])

  /** 引导里前两步指向侧栏，侧栏收着时搜索框不在，所以开演前先展开并回到概览 */
  const startTour = useCallback((): void => {
    setSidebarOpen(true)
    setLeaf('overview')
    setTourOpen(true)
  }, [])

  const closeTour = useCallback((_reason: TourCloseReason): void => {
    setTourOpen(false)
    try {
      window.localStorage.setItem(TOUR_KEY, 'done')
    } catch {
      // 存不了就下次再播一次，不影响使用
    }
  }, [])

  useEffect(() => {
    if (!config || tourAutoTried.current) return
    tourAutoTried.current = true
    let seen = true
    try {
      seen = window.localStorage.getItem(TOUR_KEY) === 'done'
    } catch {
      seen = true
    }
    if (!seen) startTour()
  }, [config, startTour])

  const groupLabel = NAV.find((item) => item.leaves.some((child) => child.key === leaf))?.label

  /** 从搜索或托盘跳到一个被收起的组时，先把它的子项放出来 */
  useEffect(() => {
    if (!groupLabel) return
    setOpenGroups((prev) => (prev.has(groupLabel) ? prev : new Set(prev).add(groupLabel)))
  }, [groupLabel])

  /** 侧栏版本号 → 应用与数据页的「关于与更新」：切页后滚过去并闪一下 */
  const goToAbout = (): void => {
    setLeaf('app')
    let tries = 0
    const focus = (): void => {
      const el = document.getElementById('about-section')
      if (!el) {
        if (tries++ < 16) requestAnimationFrame(focus)
        return
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      el.classList.add('about-flash')
      window.setTimeout(() => el.classList.remove('about-flash'), 1500)
    }
    requestAnimationFrame(focus)
  }

  const toggleGroup = (label: string): void => {
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }

  /** 包一层：写请求在飞期间收到的 config 广播算自己，飞完之后再收到的算别处 */
  const write = useCallback(<T,>(op: () => Promise<T>): Promise<T> => {
    inflight.current += 1
    return op().finally(() => {
      inflight.current -= 1
    })
  }, [])

  const actions = useSettingsActions({ config, setConfig, show, write })

  const { leaf: current } = findLeaf(leaf)

  const loadConfig = useCallback((): void => {
    setLoadError(false)
    void window.notifyAPI.getConfig()
      .then(setConfig)
      .catch(() => setLoadError(true))
  }, [])

  /** 状态标签与今日进度：托盘快照是权威来源，所以它一变我们就要重读 */
  const refreshStatus = useCallback((): void => {
    const id = ++requestId.current
    void window.notifyAPI.getTrayPanelState().then((next) => {
      if (id !== requestId.current) return
      setStatusFailed(false)
      const sig = JSON.stringify(next)
      if (sig === statusSig.current) return
      statusSig.current = sig
      setStatusSnapshot(next)
    }).catch(() => {
      if (id === requestId.current) setStatusFailed(true)
    })
  }, [])
  const pomodoro = usePomodoroState(statusSnapshot, refreshStatus, () => show('专注操作失败，请重试', 'error'))

  useEffect(() => {
    loadConfig()
    void window.notifyAPI.getAppVersion().then(setAppVersion).catch(() => undefined)
    void window.notifyAPI.getLimits().then(setLimits).catch(() => undefined)
    void window.notifyAPI.getDisplays().then(
      (next) => { setDisplays(next); setDisplaysFailed(false) },
      () => setDisplaysFailed(true)
    )
    refreshStatus()
    const stopStatusPolling = startVisiblePolling(refreshStatus, 15_000)
    const offUpdate = window.notifyAPI.onUpdateStatus(setUpdate)
    const offNavigate = window.notifyAPI.onUiNavigate((section) => {
      const next = resolveSection(section)
      if (next) setLeaf(next)
    })
    const offConfig = window.notifyAPI.onConfigChanged((next) => {
      const prev = configRef.current
      configRef.current = next
      if (
        inflight.current === 0 &&
        document.documentElement.dataset.editorOpen === 'true' &&
        prev !== null &&
        hasEditableCollectionChange(prev, next)
      ) {
        setExternalChange(true)
      }
      setConfig(next)
    })
    const onEditorChange = (): void => {
      if (document.documentElement.dataset.editorOpen !== 'true') {
        setExternalChange(false)
      }
    }
    window.addEventListener('editor-sheet:change', onEditorChange)
    /* 专注开始/停止、休息相位这些不改配置的状态变化，只有 tray:refresh 会告诉我们 */
    const offTrayRefresh = window.notifyAPI.onTrayRefresh(() => {
      if (!document.hidden) refreshStatus()
    })
    const query = window.location.hash.split('?')[1]
    const initial = query ? resolveSection(new URLSearchParams(query).get('section') ?? '') : null
    if (initial) setLeaf(initial)
    void window.notifyAPI.getUiEnv().then((env) => {
      if (env.nativeMaterial) document.body.classList.add('native-material')
    }).catch(() => undefined)
    return () => {
      offUpdate()
      offNavigate()
      offConfig()
      offTrayRefresh()
      window.removeEventListener('editor-sheet:change', onEditorChange)
      stopStatusPolling()
    }
  }, [loadConfig, refreshStatus])

  /** 主题应用：跟随系统（matchMedia）或手动指定 */
  const themeMode = config?.themeMode ?? 'system'
  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: light)')
    const apply = (): void => {
      const theme = themeMode === 'system' ? (mql.matches ? 'light' : 'dark') : themeMode
      document.documentElement.dataset.theme = theme
      setEffectiveTheme(theme)
    }
    apply()
    mql.addEventListener('change', apply)
    return () => mql.removeEventListener('change', apply)
  }, [themeMode])

  useEffect(() => {
    // 只在换页时回顶；搜索跳转或历史定位完成后 pending 会清空，
    // 若把它们放进依赖，会在闪烁结束时把刚滚到的目标又拽回顶部。
    if (pendingSetting || pendingItem) return
    mainRef.current?.scrollTo({ top: 0 })
    mainRef.current?.focus({ preventScroll: true })
  }, [leaf])

  useEffect(() => {
    const el = mainRef.current
    if (!el) return
    const sync = (): void => {
      setCanScroll(el.scrollHeight > el.clientHeight + 4 && el.scrollTop + el.clientHeight < el.scrollHeight - 8)
    }
    sync()
    el.addEventListener('scroll', sync, { passive: true })
    const observer = new ResizeObserver(sync)
    observer.observe(el)
    const content = el.querySelector('[data-testid="settings-content"]')
    if (content) observer.observe(content)
    return () => {
      el.removeEventListener('scroll', sync)
      observer.disconnect()
    }
  }, [leaf])

  useEffect(() => {
    if (!pendingSetting) return
    const selector = `[data-setting="${CSS.escape(pendingSetting)}"]`
    let canceled = false
    let retry = 0
    let flashTimer = 0
    let flashed: HTMLElement | null = null
    /**
     * 目标行可能在同一页的另一个 tab 里：页面已经切过去，但行还没挂载。
     * 这里重试到行出现再滚动，避免只切 tab、不把目标带到视口中间。
     */
    const attempt = (tries: number): void => {
      if (canceled) return
      const el = document.querySelector<HTMLElement>(selector)
      if (!el) {
        if (tries < 20) {
          retry = window.setTimeout(() => attempt(tries + 1), 30)
        } else {
          // 目标行最终没挂载（例如音频文件这类按配置才出现的行）：别让 pending 永久占着，
          // 否则之后每次换页都会跳过回顶和 main 聚焦。
          setPendingSetting(null)
          mainRef.current?.scrollTo({ top: 0 })
          mainRef.current?.focus({ preventScroll: true })
          show('这项设置在当前配置下没有显示，已带你到对应页面', 'info')
        }
        return
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      // 搜索是从侧栏跳过来的，焦点要落到目标行，而不是留在搜索框或 body 上
      focusSettingRow(el)
      // 连续搜同一行时旧的 flash class 还在，先移除并强制重排，动画才会重播
      el.classList.remove('setting-flash')
      void el.offsetWidth
      el.classList.add('setting-flash')
      flashed = el
      flashTimer = window.setTimeout(() => {
        el.classList.remove('setting-flash')
        flashed = null
        setPendingSetting(null)
      }, motionMs('--dur-flash', 1600) + 100)
    }
    attempt(0)
    return () => {
      canceled = true
      window.clearTimeout(retry)
      window.clearTimeout(flashTimer)
      flashed?.classList.remove('setting-flash')
    }
  }, [pendingSetting, leaf])

  /** 历史记录 → 来源列表：切到对应分区后把那一行滚到中间并闪一下 */
  useEffect(() => {
    if (!pendingItem) return
    const selector = `[data-item-id="${CSS.escape(pendingItem)}"]`
    let canceled = false
    let retry = 0
    let flashTimer = 0
    let flashed: HTMLElement | null = null
    const attempt = (tries: number): void => {
      if (canceled) return
      const el = document.querySelector<HTMLElement>(selector)
      if (!el) {
        if (tries < 20) {
          retry = window.setTimeout(() => attempt(tries + 1), 30)
        } else {
          setPendingItem(null)
          mainRef.current?.scrollTo({ top: 0 })
          mainRef.current?.focus({ preventScroll: true })
        }
        return
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      if (!el.hasAttribute('tabindex')) el.tabIndex = -1
      el.focus({ preventScroll: true })
      el.classList.remove('setting-flash')
      void el.offsetWidth
      el.classList.add('setting-flash')
      flashed = el
      flashTimer = window.setTimeout(() => {
        el.classList.remove('setting-flash')
        flashed = null
        setPendingItem(null)
      }, motionMs('--dur-flash', 1600) + 100)
    }
    attempt(0)
    return () => {
      canceled = true
      window.clearTimeout(retry)
      window.clearTimeout(flashTimer)
      flashed?.classList.remove('setting-flash')
    }
  }, [pendingItem, leaf])

  if (loadError) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-background text-center">
        <p className="text-sm text-destructive">读取配置失败，软件当前不会触发提醒</p>
        <Button variant="secondary" size="sm" onClick={loadConfig}>重新加载</Button>
      </div>
    )
  }

  if (!config) {
    return <div className="flex h-screen items-center justify-center text-sm text-muted-foreground">加载中…</div>
  }

  const sidebarStatus = statusSnapshot?.status
  const cfg = config
  const paused = cfg.paused || Boolean(cfg.pausedUntil && cfg.pausedUntil > Date.now())

  /** 侧栏快捷开关：静音只动全局声音开关，运行/暂停只动手动暂停与临时暂停 */
  const toggleSound = (): void => {
    void actions.patch({ soundEnabled: !cfg.soundEnabled })
  }
  const togglePaused = (): void => {
    void actions.patch(paused ? { paused: false, pausedUntil: null } : { paused: true, pausedUntil: null })
  }

  /** 历史记录里的「定位来源」：按 id 找它是提醒、日程还是待办 */
  function locateItem(itemId: string): void {
    if (cfg.reminders.some((item) => item.id === itemId)) {
      setPendingItem(itemId)
      setLeaf('reminders')
      return
    }
    if (cfg.schedules.some((item) => item.id === itemId)) {
      setPendingItem(itemId)
      setLeaf('schedules')
      return
    }
    if (cfg.todos.some((item) => item.id === itemId)) {
      setPendingItem(itemId)
      setLeaf('todos')
      return
    }
    show('这条记录对应的提醒已经删除，无法定位', 'info')
  }

  /** 唯一联网动作：命令立刻返回 checking/unsupported，真实结果稍后由 update:status 事件推回 */
  async function checkUpdate(): Promise<void> {
    if (update.status === 'checking') return
    try {
      setUpdate(await window.notifyAPI.checkUpdate())
    } catch {
      setUpdate({ status: 'error' })
    }
  }

  async function checkin(id: string): Promise<void> {
    try {
      await window.notifyAPI.checkin(id)
      show('已打卡')
    } catch {
      show('打卡失败，请重试', 'error')
    }
  }

  function renderLeaf(): React.JSX.Element {
    switch (leaf) {
      case 'goals':
        return (
          <GoalsSection
            config={cfg}
            todayByItem={todayByItem}
            onOpenItem={(id, source) => {
              if (source === 'reminder') setFocusReminder(id)
              setLeaf(source === 'reminder' ? 'reminders' : 'schedules')
            }}
            onCheckin={(_, id) => void checkin(id)}
            onChangeGoal={(source, id, goal) => {
              if (source === 'reminder') {
                void actions.patch({
                  reminders: cfg.reminders.map((item) => (item.id === id ? { ...item, dailyGoal: goal } : item))
                })
              } else {
                void actions.patch({
                  schedules: cfg.schedules.map((item) => (item.id === id ? { ...item, dailyGoal: goal } : item))
                })
              }
            }}
          />
        )
      case 'overview':
      case 'stats':
      case 'history':
        return (
          <TodaySection
            config={cfg}
            state={pomodoro.state}
            status={statusSnapshot?.status ?? null}
            today={statusSnapshot?.today ?? null}
            nextItem={statusSnapshot?.next ?? null}
            onCheckin={(id) => void checkin(id)}
            view={leaf}
            testingReminder={actions.testingReminder}
            onViewChange={setLeaf}
            onPatch={(next) => void actions.patch(next)}
            onStartFocus={(minutes) => void pomodoro.start(minutes)}
            onStopFocus={() => void pomodoro.stop()}
            statusFailed={statusFailed}
            onRetryStatus={refreshStatus}
            onManageReminders={() => setLeaf('reminders')}
            onManageTodos={() => setLeaf('todos')}
            onTodoDone={(id, done) => void actions.todoDone(id, done)}
            onApplyProfile={(id) => {
              const profile = cfg.profiles.find((item) => item.id === id)
              void write(() => window.notifyAPI.applyProfile(id)).then((next) => {
                setConfig(next)
                if (profile) show(`已切到「${profile.name}」· ${describeProfile(toRefs(cfg.reminders, cfg.schedules), profile)}`, 'info')
              }).catch(() => show('切换模式失败，请重试', 'error'))
            }}
            onClearProfile={() => {
              void write(() => window.notifyAPI.clearProfile()).then((next) => {
                setConfig(next)
                show('已解除模式 · 每条提醒按自己的开关走', 'info')
              }).catch(() => show('解除模式失败，请重试', 'error'))
            }}
            onTestReminder={() => void actions.testReminder()}
            onOpenSource={locateItem}
          />
        )
      case 'reminders':
        return (
          <RemindersSection
            todayByItem={todayByItem}
            mutedItems={cfg.mutedItems}
            onUnmute={(id) => {
              void write(() => window.notifyAPI.muteItem(id, 0)).then((next) => {
                setConfig(next)
                show('已恢复今日提醒', 'info')
              }).catch(() => show('恢复提醒失败，请重试', 'error'))
            }}
            scheduleMode={cfg.intervalScheduleMode}
            fixedTime={cfg.intervalFixedTime}
            onScheduleModeChange={(intervalScheduleMode) => void actions.patch({ intervalScheduleMode })}
            onFixedTimeChange={(intervalFixedTime) => void actions.patch({ intervalFixedTime })}
            limit={limits.reminders}
            reminders={cfg.reminders}
            focusId={focusReminder}
            onFocusHandled={() => setFocusReminder(null)}
            onChange={(reminders) => void actions.patch({ reminders })}
            onTest={(id) => void actions.testReminder(id)}
          />
        )
      case 'schedules':
        return (
          <SchedulesSection
            todayByItem={todayByItem}
            mutedItems={cfg.mutedItems}
            onUnmute={(id) => {
              void write(() => window.notifyAPI.muteItem(id, 0)).then((next) => {
                setConfig(next)
                show('已恢复今日提醒', 'info')
              }).catch(() => show('恢复提醒失败，请重试', 'error'))
            }}
            limit={limits.schedules}
            schedules={cfg.schedules}
            onChange={(schedules) => void actions.patch({ schedules })}
            onTest={(id) => void actions.testReminder(id)}
          />
        )
      case 'todos':
        return (
          <TodosSection
            todos={cfg.todos}
            limit={limits.todos}
            keepHistory={cfg.todoKeepHistory}
            onChange={(todos) => actions.patch({ todos })}
            onKeepHistoryChange={(todoKeepHistory) => void actions.patch({ todoKeepHistory })}
          />
        )
      case 'profiles':
        return (
          <ProfilesSection
            profiles={cfg.profiles}
            limit={limits.profiles}
            activeProfile={cfg.activeProfile}
            profileAuto={cfg.profileAuto}
            reminders={cfg.reminders}
            schedules={cfg.schedules}
            onApply={(id) => void write(() => window.notifyAPI.applyProfile(id)).then(setConfig).catch(() => show('切换模式失败，请重试', 'error'))}
            onClear={() => void write(() => window.notifyAPI.clearProfile()).then(setConfig).catch(() => show('解除模式失败，请重试', 'error'))}
            onEnableAll={() => void write(() => window.notifyAPI.enableAllReminders()).then(setConfig).catch(() => show('启用全部提醒失败，请重试', 'error'))}
            onSave={async (name) => {
              try {
                setConfig(await write(() => window.notifyAPI.saveProfile(name)))
              } catch (error) {
                show('创建模式失败，请重试', 'error')
                throw error
              }
            }}
            onRename={async (id, name) => {
              try {
                setConfig(await write(() => window.notifyAPI.renameProfile(id, name)))
              } catch (error) {
                show('重命名模式失败，请重试', 'error')
                throw error
              }
            }}
            onDelete={(id) => void actions.deleteProfile(id)}
            onUpdateItems={(id, itemIds) => void write(() => window.notifyAPI.updateProfileItems(id, itemIds)).then(setConfig).catch(() => show('更新模式失败，请重试', 'error'))}
            onAutoChange={(next) => void actions.patch({ profileAuto: next })}
          />
        )
      case 'sound':
        return <SoundSection config={cfg} actions={actions} focusSetting={pendingSetting} />
      case 'hearing':
        return <HearingSection config={cfg} actions={actions} />
      case 'quiet':
        return <QuietSection config={cfg} actions={actions} />
      case 'danmaku':
        return <DanmakuSection config={cfg} displays={displays} displaysFailed={displaysFailed} onRetryDisplays={() => void window.notifyAPI.getDisplays().then(setDisplays, () => setDisplaysFailed(true))} actions={actions} focusSetting={pendingSetting} />
      default:
        return (
          <AppSection
            config={cfg}
            actions={actions}
            appVersion={appVersion}
            update={update}
            onCheckUpdate={() => void checkUpdate()}
            onOpenReview={(view) => setLeaf(view)}
            onOpenTour={startTour}
          />
        )
    }
  }

  return (
    <AnimatedSidebarProvider open={sidebarOpen}>
    <div className="flex h-full w-full min-w-0 bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-popover focus:px-3 focus:py-2 focus:text-sm focus:shadow-[var(--neu-raised)]"
      >
        跳到主要内容
      </a>
      <AnimatedSidebar>
        <AnimatedSidebarHeader className={cn(sidebarOpen ? 'px-2.5 pt-3 pb-2' : 'items-center px-2 pt-2 pb-2')}>
          <div className={cn('flex items-center', sidebarOpen ? 'w-full gap-2.5 overflow-hidden pb-0.5' : 'w-full flex-col items-center gap-1.5')}>
            <span className="flex size-7 flex-none items-center justify-center rounded-md bg-primary/15 text-primary">
              <AlarmClock className="size-4" />
            </span>
            {sidebarOpen && <span className="min-w-0 flex-1 truncate text-sm font-semibold">SoftNotify</span>}
            <button
              type="button"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label={sidebarOpen ? '收起侧栏' : '展开侧栏'}
              aria-expanded={sidebarOpen}
              aria-controls="settings-sidebar-nav"
              title={sidebarOpen ? '收起侧栏' : '展开侧栏'}
              className={cn(
                'flex size-8 flex-none cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                sidebarOpen && 'ml-auto'
              )}
            >
              {sidebarOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
            </button>
          </div>
          {sidebarOpen ? (
            <SettingsSearch
              focusSignal={searchFocusSignal}
              onJump={(entry: SettingEntry) => {
                setLeaf(entry.leaf as LeafKey)
                // 页面级 / 编辑面板内 / 齿轮菜单里的条目在列表上找不到对应行，
                // 设了 pending 只会一直重试、并把后续换页的回顶与聚焦一起卡住。
                if (entry.page || entry.inEditor || entry.inMenu) setPendingSetting(null)
                else setPendingSetting(entry.label)
              }}
            />
          ) : (
            <div className="flex w-full justify-center">
              <Tooltip label="搜索设置">
                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(true)
                    setSearchFocusSignal((value) => value + 1)
                  }}
                  aria-label="搜索设置"
                  title="搜索设置"
                  className={cn(FOOTER_ICON_BUTTON, 'size-8')}
                >
                  <Search className="size-4" />
                </button>
              </Tooltip>
            </div>
          )}
        </AnimatedSidebarHeader>

        <AnimatedSidebarContent>
          <nav id="settings-sidebar-nav" data-tour="nav" aria-label="主导航">
            <AnimatedSidebarMenu>
              {NAV.map((item) => {
                const Icon = item.icon
                const expanded = openGroups.has(item.label)
                const holdsActive = item.leaves.some((child) => child.key === leaf)
                return (
                  <AnimatedSidebarGroup
                    key={item.label}
                    tourId={item.tourId}
                    icon={<Icon className="size-3.5" />}
                    label={item.label}
                    active={holdsActive}
                    single={item.leaves.length === 1}
                    expanded={expanded}
                    onSelect={() => {
                      if (item.leaves.length === 1) {
                        setLeaf(item.leaves[0].key)
                        return
                      }
                      if (!sidebarOpen) {
                        setSidebarOpen(true)
                        setOpenGroups((prev) => new Set(prev).add(item.label))
                        // 折叠时图标就是入口：没停在本组就一并切到本组第一页，
                        // 否则只有侧栏展开、内容没换，看起来像按钮没反应。
                        if (!holdsActive) setLeaf(item.leaves[0].key)
                        return
                      }
                      toggleGroup(item.label)
                    }}
                  >
                    {item.leaves.map((child) => (
                      <AnimatedSidebarMenuSubButton
                        key={child.key}
                        active={child.key === leaf}
                        onClick={() => setLeaf(child.key)}
                      >
                        {child.label}
                      </AnimatedSidebarMenuSubButton>
                    ))}
                  </AnimatedSidebarGroup>
                )
              })}
            </AnimatedSidebarMenu>
          </nav>
        </AnimatedSidebarContent>

        <AnimatedSidebarFooter className={cn('text-micro text-muted-foreground', !sidebarOpen && 'flex flex-col items-center gap-1 px-1.5 py-2')}>
          {sidebarOpen ? (
            <>
              <div className="flex items-center gap-1.5">
                <span className={cn('size-1.5 flex-none rounded-full', statusTone(sidebarStatus?.kind).dot)} />
                {statusFailed ? '状态更新失败' : sidebarStatus?.label ?? '正在读取状态'}
              </div>
              <div className="mt-1 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={goToAbout}
                  title="关于与更新：版本、更新记录与源码"
                  className="cursor-pointer rounded-sm tabular-nums transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                >
                  v{appVersion}
                </button>
                <div className="flex items-center gap-0.5">
                  <Tooltip label={cfg.soundEnabled ? '静音' : '开启声音'}>
                    <button
                      type="button"
                      onClick={toggleSound}
                      aria-label={cfg.soundEnabled ? '静音' : '开启声音'}
                      title={cfg.soundEnabled ? '静音' : '开启声音'}
                      className={cn(FOOTER_ICON_BUTTON, !cfg.soundEnabled && 'text-destructive hover:text-destructive')}
                    >
                      <MorphingIcon
                        from={<Volume2 className="size-3.5" />}
                        to={<VolumeX className="size-3.5" />}
                        active={!cfg.soundEnabled}
                        size={14}
                      />
                    </button>
                  </Tooltip>
                  <Tooltip label={paused ? '恢复提醒' : '暂停提醒'}>
                    <button
                      type="button"
                      onClick={togglePaused}
                      aria-label={paused ? '恢复提醒' : '暂停提醒'}
                      title={paused ? '恢复提醒' : '暂停提醒'}
                      className={FOOTER_ICON_BUTTON}
                    >
                      <MorphingIcon
                        from={<Play className="size-3.5" />}
                        to={<Pause className="size-3.5" />}
                        active={!paused}
                        size={14}
                      />
                    </button>
                  </Tooltip>
                  <ThemeToggle
                    theme={effectiveTheme}
                    onToggle={(next) => void actions.patch({ themeMode: next })}
                    iconClassName="size-3.5"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <span
                className="flex size-6 items-center justify-center"
                title={statusFailed ? '状态更新失败' : sidebarStatus?.label ?? '正在读取状态'}
              >
                <span className={cn('size-1.5 rounded-full', statusTone(sidebarStatus?.kind).dot)} />
              </span>
              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  onClick={toggleSound}
                  aria-label={cfg.soundEnabled ? '静音' : '开启声音'}
                  title={cfg.soundEnabled ? '静音' : '开启声音'}
                  className={cn(FOOTER_ICON_BUTTON, 'size-7', !cfg.soundEnabled && 'text-destructive hover:text-destructive')}
                >
                  <MorphingIcon
                    from={<Volume2 className="size-3.5" />}
                    to={<VolumeX className="size-3.5" />}
                    active={!cfg.soundEnabled}
                    size={14}
                  />
                </button>
                <button
                  type="button"
                  onClick={togglePaused}
                  aria-label={paused ? '恢复提醒' : '暂停提醒'}
                  title={paused ? '恢复提醒' : '暂停提醒'}
                  className={cn(FOOTER_ICON_BUTTON, 'size-7')}
                >
                  <MorphingIcon
                    from={<Play className="size-3.5" />}
                    to={<Pause className="size-3.5" />}
                    active={!paused}
                    size={14}
                  />
                </button>
                <ThemeToggle
                  theme={effectiveTheme}
                  onToggle={(next) => void actions.patch({ themeMode: next })}
                  className="size-7"
                  iconClassName="size-3.5"
                />
              </div>
            </>
          )}
        </AnimatedSidebarFooter>
      </AnimatedSidebar>

      <div className="content-ambient relative flex min-w-0 flex-1 flex-col">
        <Disclosure open={leaf !== 'overview' && !!pomodoro.state?.active} className="shrink-0">
          {pomodoro.state && <FocusStatusBar state={pomodoro.state} onStop={() => void pomodoro.stop()} />}
        </Disclosure>
        <Disclosure open={externalChange} className="shrink-0">
          <div
            role="status"
            className="flex items-center gap-3 border-b border-border bg-warning/10 px-6 py-2 text-note text-warning"
          >
            <span className="min-w-0 flex-1">
              设置刚刚在别处改动过（比如托盘面板）。如果这里有开着没关的编辑面板，建议先关掉重开，免得保存时盖掉那一次改动。
            </span>
            <Button variant="ghost" size="sm" onClick={() => setExternalChange(false)}>
              知道了
            </Button>
          </div>
        </Disclosure>
        <Disclosure open={Boolean(actions.saveError)} className="shrink-0">
          <div
            role="alert"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-destructive/10 px-6 py-2 text-note text-destructive-strong"
          >
            <span className="min-w-0 flex-1">
              「{actions.saveError?.field ?? '设置'}」保存失败，请重试或检查磁盘空间与文件权限。
            </span>
            <Button variant="ghost" size="sm" onClick={() => actions.saveError?.retry()}>
              重试
            </Button>
            <Button variant="ghost" size="sm" onClick={actions.clearSaveError}>
              知道了
            </Button>
          </div>
        </Disclosure>
        <main ref={mainRef} id="main-content" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto outline-none">
          <div data-testid="settings-content" className="mx-auto w-full max-w-[760px] px-6 pt-5 pb-6 lg:px-8">
            <div key={leaf} className="settings-section-enter">
              <SectionTitle title={current.title} hint={current.hint} />
              <EditorSaveError.Provider value={actions.saveError}>
                {renderLeaf()}
              </EditorSaveError.Provider>
            </div>
          </div>
        </main>
        {canScroll && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-background to-transparent"
          />
        )}
      </div>

      <ProductTour
        open={tourOpen}
        steps={MAIN_TOUR_STEPS}
        onClose={closeTour}
        onStepChange={(index) => {
          const next = MAIN_TOUR_STEPS[index]?.leaf
          if (next) setLeaf(next)
        }}
      />

      <Toast toast={toast} onDismiss={dismiss} />
    </div>
    </AnimatedSidebarProvider>
  )
}
