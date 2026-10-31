import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { AlarmClock, BarChart3, BellRing, ChevronDown, House, Pause, Play, Settings2, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import type { AppLimits, Config, TrayPanelSnapshot, UpdateEvent } from '@shared/types'
import RemindersSection from './RemindersSection'
import SchedulesSection from './SchedulesSection'
import TodosSection from './TodosSection'
import ProfilesSection from './ProfilesSection'
import FocusStatusBar from './FocusStatusBar'
import TodaySection, { type TodayView } from './TodaySection'
import SoundSection from './SoundSection'
import QuietSection from './QuietSection'
import DanmakuSection, { type DisplayInfo } from './DanmakuSection'
import AppSection from './AppSection'
import { SectionTitle } from './SettingsGroup'
import { ThemeToggle } from '@/components/theme-toggle'
import { Tooltip } from '@/components/ui/tooltip'
import { MorphingIcon } from '@/components/ui/morphing-icon'
import { usePomodoroState } from './usePomodoroState'
import { useSettingsActions } from './useSettingsActions'
import { Toast, useToast } from '@/components/toast'
import { Disclosure } from '@/components/disclosure'
import { SettingsSearch } from '@/components/settings-search'
import type { SettingEntry } from '@/lib/settings-index'
import { Button } from '@/components/ui/button'
import { statusTone } from '@/lib/status'
import { describeProfile, toRefs } from '@/lib/profile'
import { cn } from '@/lib/utils'
import { motionMs } from '@/lib/motion'
import { startVisiblePolling } from '@/lib/poll'

type LeafKey = TodayView | 'reminders' | 'schedules' | 'todos' | 'profiles' | 'sound' | 'quiet' | 'danmaku' | 'app'

interface NavLeaf {
  key: LeafKey
  label: string
  title: string
  hint: string
}

interface NavGroup {
  icon: LucideIcon
  label: string
  leaves: NavLeaf[]
}

/** 一级分组 + 二级目的地，全部收在左侧栏，内容区不再重复一层标签。
    hint 是每个叶子自己的一句话 —— 之前两个共享常量被 ×3 和 ×4 复用，
    七/十一 个页头因此在描述别的页。 */
const NAV: NavGroup[] = [
  {
    icon: House,
    label: '今天',
    leaves: [
      { key: 'overview', label: '概览', title: '今天', hint: '当前状态与今天要做的事' }
    ]
  },
  {
    icon: BarChart3,
    label: '回顾',
    leaves: [
      { key: 'stats', label: '统计', title: '统计', hint: '回顾打卡、专注与本机活跃情况' },
      { key: 'history', label: '历史', title: '历史', hint: '最近 50 条提醒记录，仅保存在本机' }
    ]
  },
  {
    icon: BellRing,
    label: '提醒',
    leaves: [
      { key: 'reminders', label: '间隔提醒', title: '间隔提醒', hint: '按固定间隔反复提醒，可以设每天做几次' },
      { key: 'schedules', label: '定时日程', title: '定时日程', hint: '在每天或某一天的固定时刻提醒你' },
      { key: 'todos', label: '待办提醒', title: '待办提醒', hint: '给一件事定个时刻，提前多久提醒' },
      { key: 'profiles', label: '模式', title: '模式', hint: '把常用的提醒组合成套，随时整体切换或按时自动换' }
    ]
  },
  {
    icon: Settings2,
    label: '设置',
    leaves: [
      { key: 'sound', label: '通知与声音', title: '通知与声音', hint: '提醒怎么响：系统通知、提示音还是语音播报' },
      { key: 'quiet', label: '免打扰', title: '免打扰', hint: '什么时候不响：安静时段、会议中与全屏应用' },
      { key: 'danmaku', label: '弹幕与显示', title: '弹幕与显示', hint: '弹幕长什么样、在哪块屏、飘多快、停多久' },
      { key: 'app', label: '应用与数据', title: '应用与数据', hint: '开机自启、界面主题、更新与本机数据' }
    ]
  }
]

const FOOTER_ICON_BUTTON =
  'flex size-6 flex-none cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

const LEAVES = NAV.flatMap((group) => group.leaves)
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

export default function SettingsApp(): React.JSX.Element {
  const [config, setConfig] = useState<Config | null>(null)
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
  const [todayByItem, setTodayByItem] = useState<Record<string, number>>({})
  /** 生效主题（themeMode=system 时随系统切换），传给需要配色适配的分区 */
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>('dark')
  /** 搜索跳转后需要定位并高亮的设置行 */
  const [pendingSetting, setPendingSetting] = useState<string | null>(null)
  /** 从历史记录跳回来源条目时，需要定位并高亮的列表行 */
  const [pendingItem, setPendingItem] = useState<string | null>(null)
  const { toast, show, dismiss } = useToast()
  const pomodoro = usePomodoroState()
  const mainRef = useRef<HTMLElement>(null)
  const [externalChange, setExternalChange] = useState(false)
  /** 内容还有一截在下面时，给内容区底部一道渐隐，避免卡片像被硬切断 */
  const [canScroll, setCanScroll] = useState(false)
  /** 子菜单的错开进场要等第一次换组才解锁：闸门若挂在"过一帧之后"，
      解锁本身就会让当下展开的那一组补播一次进场 */
  const [navAnim, setNavAnim] = useState(false)
  /** 各组独立展开：默认全部展开，用户不必先记住统计/历史属于哪个组再点开 */
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(NAV.map((item) => item.label)))
  /** 选中行的高亮是一枚会滑动的指示层，不再是每行各自换底色 */
  const [pill, setPill] = useState<{ top: number; left: number; width: number; height: number } | null>(null)
  /** 本窗口自己发起的写请求数；用于区分 config:changed 是别人改的还是自己改的 */
  const inflight = useRef(0)

  const groupLabel = NAV.find((item) => item.leaves.some((child) => child.key === leaf))?.label
  const lastGroup = useRef(groupLabel)
  useEffect(() => {
    if (lastGroup.current === groupLabel) return
    lastGroup.current = groupLabel
    setNavAnim(true)
  }, [groupLabel])

  /** 从搜索或托盘跳到一个被收起的组时，先把它的子项放出来 */
  useEffect(() => {
    if (!groupLabel) return
    setOpenGroups((prev) => (prev.has(groupLabel) ? prev : new Set(prev).add(groupLabel)))
  }, [groupLabel])

  const toggleGroup = (label: string): void => {
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  }

  /** 测量挂在回调 ref 上，不挂在 effect 依赖上：侧栏要等 config 到齐才挂载，
      而那时 leaf 没变，effect 不会再跑一次，指示层就永远量不到行 */
  const pillResize = useRef<ResizeObserver | null>(null)
  const measureActive = useCallback((row: HTMLButtonElement | null) => {
    pillResize.current?.disconnect()
    pillResize.current = null
    if (!row) {
      setPill(null)
      return
    }
    const sync = (): void => {
      // 0×0 不是"这一行在哪"，是"这一行还没被放出来"。把它当位置交给指示层，
      // 高亮块就会从容器左上角滑过来（逐帧实测：一帧 0/0/0，然后 top 0 → 目标）。
      if (!row.offsetWidth || !row.offsetHeight) {
        setPill(null)
        return
      }
      setPill({ top: row.offsetTop, left: row.offsetLeft, width: row.offsetWidth, height: row.offsetHeight })
    }
    sync()
    // 刚换组时这一行还在 display:none 的收起态里，量出来是 0×0；
    // 盯住它自己的尺寸，Disclosure 把它放出来的那一刻尺寸从 0 变 32，再量一次
    const observer = new ResizeObserver(sync)
    observer.observe(row)
    pillResize.current = observer
  }, [])

  /** 包一层：写请求在飞期间收到的 config 广播算自己，飞完之后再收到的算别处 */
  const write = useCallback(<T,>(op: () => Promise<T>): Promise<T> => {
    inflight.current += 1
    return op().finally(() => {
      inflight.current -= 1
    })
  }, [])

  const actions = useSettingsActions({ config, setConfig, show, write })

  /** 桌面效率工具的核心动作不该只能靠鼠标：N 新建、Space 暂停/恢复、Ctrl/⌘ F 搜索 */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (document.documentElement.dataset.editorOpen === 'true') return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target?.closest('input, textarea, select, button, a, [contenteditable="true"], [role="switch"], [role="slider"], [role="checkbox"], [role="combobox"]')) return
      if (event.code === 'Space') {
        if (!config) return
        event.preventDefault()
        const currentlyPaused = config.paused || Boolean(config.pausedUntil && config.pausedUntil > Date.now())
        void window.notifyAPI.setConfig({ paused: !currentlyPaused, pausedUntil: null }).then(
          () => show(currentlyPaused ? '已恢复提醒' : '已暂停提醒', 'info'),
          () => show('暂停状态没有保存成功', 'error')
        )
        return
      }
      if (event.key === 'n' || event.key === 'N') {
        const add = document.querySelector<HTMLElement>('[data-new-item]')
        if (!add) {
          show('在间隔提醒、定时日程、待办或模式页按 N 新建', 'info')
          return
        }
        event.preventDefault()
        if (add instanceof HTMLInputElement || add instanceof HTMLTextAreaElement) {
          add.focus()
          if (add instanceof HTMLInputElement) add.select()
          return
        }
        if (add instanceof HTMLButtonElement && add.disabled) {
          show('当前不能新建，可能已达数量上限', 'info')
          return
        }
        add.click()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [config, show])

  const { leaf: current } = findLeaf(leaf)

  const loadConfig = useCallback((): void => {
    setLoadError(false)
    void window.notifyAPI.getConfig()
      .then(setConfig)
      .catch(() => setLoadError(true))
  }, [])

  /** 状态标签与今日进度：托盘快照是权威来源，所以它一变我们就要重读 */
  const refreshStatus = useCallback((): void => {
    void window.notifyAPI.getTrayPanelState().then(setStatusSnapshot).catch(() => undefined)
    void window.notifyAPI.getStats().then((next) => setTodayByItem(next.todayByItem)).catch(() => undefined)
  }, [])

  useEffect(() => {
    loadConfig()
    void window.notifyAPI.getAppVersion().then(setAppVersion).catch(() => undefined)
    void window.notifyAPI.getLimits().then(setLimits).catch(() => undefined)
    void window.notifyAPI.getDisplays().then(
      (next) => { setDisplays(next); setDisplaysFailed(false) },
      () => setDisplaysFailed(true)
    )
    refreshStatus()
    const stopStatusPolling = startVisiblePolling(refreshStatus, 3000)
    const offUpdate = window.notifyAPI.onUpdateStatus(setUpdate)
    const offNavigate = window.notifyAPI.onUiNavigate((section) => {
      const next = resolveSection(section)
      if (next) setLeaf(next)
    })
    const offConfig = window.notifyAPI.onConfigChanged((next) => {
      if (inflight.current === 0) setExternalChange(true)
      setConfig(next)
      refreshStatus()
    })
    /* 专注开始/停止、休息相位这些不改配置的状态变化，只有 tray:refresh 会告诉我们 */
    const offTrayRefresh = window.notifyAPI.onTrayRefresh(refreshStatus)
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
    /**
     * 目标行可能在同一页的另一个 tab 里：页面已经切过去，但行还没挂载。
     * 这里重试到行出现再滚动，避免只切 tab、不把目标带到视口中间。
     */
    const attempt = (tries: number): void => {
      if (canceled) return
      const el = document.querySelector<HTMLElement>(selector)
      if (!el) {
        if (tries < 20) retry = window.setTimeout(() => attempt(tries + 1), 30)
        return
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.classList.add('setting-flash')
      flashTimer = window.setTimeout(() => {
        el.classList.remove('setting-flash')
        setPendingSetting(null)
      }, motionMs('--dur-flash', 1600) + 100)
    }
    attempt(0)
    return () => {
      canceled = true
      window.clearTimeout(retry)
      window.clearTimeout(flashTimer)
    }
  }, [pendingSetting, leaf])

  /** 历史记录 → 来源列表：切到对应分区后把那一行滚到中间并闪一下 */
  useEffect(() => {
    if (!pendingItem) return
    const selector = `[data-item-id="${CSS.escape(pendingItem)}"]`
    let canceled = false
    let retry = 0
    let flashTimer = 0
    const attempt = (tries: number): void => {
      if (canceled) return
      const el = document.querySelector<HTMLElement>(selector)
      if (!el) {
        if (tries < 20) retry = window.setTimeout(() => attempt(tries + 1), 30)
        return
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.classList.add('setting-flash')
      flashTimer = window.setTimeout(() => {
        el.classList.remove('setting-flash')
        setPendingItem(null)
      }, motionMs('--dur-flash', 1600) + 100)
    }
    attempt(0)
    return () => {
      canceled = true
      window.clearTimeout(retry)
      window.clearTimeout(flashTimer)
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

  function renderLeaf(): React.JSX.Element {
    switch (leaf) {
      case 'overview':
      case 'stats':
      case 'history':
        return (
          <TodaySection
            config={cfg}
            state={pomodoro.state}
            status={statusSnapshot?.status ?? null}
            today={statusSnapshot?.today ?? null}
            view={leaf}
            testingReminder={actions.testingReminder}
            onViewChange={setLeaf}
            onPatch={(next) => void actions.patch(next)}
            onStartFocus={(minutes) => void pomodoro.start(minutes)}
            onStopFocus={() => void pomodoro.stop()}
            focusUnreachable={pomodoro.unreachable}
            onRetryFocusRead={pomodoro.refresh}
            onManageReminders={() => setLeaf('reminders')}
            onManageTodos={() => setLeaf('todos')}
            onTodoDone={(id, done) => void actions.todoDone(id, done)}
            onApplyProfile={(id) => {
              const profile = cfg.profiles.find((item) => item.id === id)
              if (profile) {
                show(`已切到「${profile.name}」· ${describeProfile(toRefs(cfg.reminders, cfg.schedules), profile)}`, 'info')
              }
              void write(() => window.notifyAPI.applyProfile(id)).then(setConfig)
            }}
            onClearProfile={() => {
              show('已解除模式 · 每条提醒按自己的开关走', 'info')
              void write(() => window.notifyAPI.clearProfile()).then(setConfig)
            }}
            onTestReminder={() => void actions.testReminder()}
            onOpenSource={locateItem}
          />
        )
      case 'reminders':
        return (
          <RemindersSection
            todayByItem={todayByItem}
            limit={limits.reminders}
            reminders={cfg.reminders}
            onChange={(reminders) => void actions.patch({ reminders })}
            onTest={(id) => void actions.testReminder(id)}
          />
        )
      case 'schedules':
        return (
          <SchedulesSection
            todayByItem={todayByItem}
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
            onChange={(todos) => void actions.patch({ todos })}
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
          />
        )
    }
  }

  return (
    <div className="flex h-full w-full min-w-0 bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-popover focus:px-3 focus:py-2 focus:text-sm focus:shadow-[var(--neu-raised)]"
      >
        跳到主要内容
      </a>
      <aside className="flex w-44 flex-none flex-col border-r border-border bg-card/40">
        <div className="px-2.5 pt-3 pb-2">
          <div className="flex items-center gap-2.5 overflow-hidden px-0.5 pb-2.5 text-sm font-semibold">
            <span className="flex size-6 flex-none items-center justify-center rounded-md bg-primary/15 text-primary">
              <AlarmClock className="size-4" />
            </span>
            <span className="min-w-0 flex-1 truncate">SoftNotify</span>
          </div>
          <SettingsSearch
            onJump={(entry: SettingEntry) => {
              setPendingSetting(entry.label)
              setLeaf(entry.leaf as LeafKey)
            }}
          />
        </div>
        <nav aria-label="主导航" className="min-h-0 flex-1 overflow-y-auto px-2.5 pt-2">

        {NAV.map((item, groupIndex) => {
          const Icon = item.icon
          const expanded = openGroups.has(item.label)
          const holdsActive = item.leaves.some((child) => child.key === leaf)
          const subId = `nav-sub-${groupIndex}`
          return (
            <div key={item.label} className="mb-1">
              <button
                type="button"
                onClick={() => toggleGroup(item.label)}
                aria-expanded={expanded}
                aria-controls={subId}
                className={cn(
                  'nav-item flex h-9 w-full cursor-pointer items-center gap-2.5 overflow-hidden rounded-md px-2.5 text-left text-ui transition-[background-color,color,scale] active:scale-[0.98]',
                  holdsActive
                    ? 'font-medium text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                <span
                  className={cn(
                    'flex size-[22px] flex-none items-center justify-center rounded-md transition-colors',
                    holdsActive ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                  )}
                >
                  <Icon className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn('size-3 flex-none opacity-60 transition-transform duration-200', !expanded && '-rotate-90')}
                />
              </button>
              <Disclosure open={expanded} className="pl-2.5">
                <div id={subId} className="nav-sub relative flex flex-col gap-px py-0.5" data-open={expanded} data-anim={navAnim}>
                  {pill && holdsActive && (
                    <span
                      aria-hidden
                      className="nav-pill pointer-events-none absolute rounded-md bg-primary/10 before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary"
                      style={{ top: pill.top, left: pill.left, width: pill.width, height: pill.height }}
                    />
                  )}
                  {item.leaves.map((child, index) => (
                    <button
                      key={child.key}
                      ref={child.key === leaf ? measureActive : undefined}
                      type="button"
                      onClick={() => setLeaf(child.key)}
                      aria-current={child.key === leaf ? 'page' : undefined}
                      style={{ '--i': index, '--r': item.leaves.length - 1 - index } as CSSProperties}
                      className={cn(
                        'nav-sub-item relative z-[1] h-8 cursor-pointer rounded-md pl-4 pr-2 text-left text-xs transition-[background-color,color,scale] active:scale-[0.98]',
                        child.key === leaf ? 'font-medium text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                      )}
                    >
                      {child.label}
                    </button>
                  ))}
                </div>
              </Disclosure>
            </div>
          )
        })}

        </nav>
        <div className="border-t border-border px-2.5 py-2.5 text-micro text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <span className={cn('size-1.5 flex-none rounded-full', statusTone(sidebarStatus?.kind).dot)} />
            {sidebarStatus?.label ?? (paused ? '提醒已暂停' : '提醒运行中')}
          </div>
          <div className="mt-1 flex items-center justify-between gap-1">
            <span className="tabular-nums opacity-70" title={`SoftNotify v${appVersion}`}>v{appVersion}</span>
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
        </div>
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        <Disclosure open={!!pomodoro.state?.active} className="shrink-0">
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
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-destructive/10 px-6 py-2 text-note text-destructive"
          >
            <span className="min-w-0 flex-1">
              「{actions.saveError?.field ?? '设置'}」没有保存成功。改动还留在界面上，可以直接重试；反复失败时检查磁盘空间或文件权限。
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
              {renderLeaf()}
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

      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  )
}
