import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { AlarmClock, BellRing, House, PanelLeftClose, Search, Settings2, type LucideIcon } from 'lucide-react'
import type { Config, TrayPanelSnapshot, UpdateEvent } from '@shared/types'
import RemindersSection from './RemindersSection'
import SchedulesSection from './SchedulesSection'
import ProfilesSection from './ProfilesSection'
import FocusStatusBar from './FocusStatusBar'
import TodaySection, { type TodayView } from './TodaySection'
import SoundSection from './SoundSection'
import QuietSection from './QuietSection'
import DanmakuSection, { type DisplayInfo } from './DanmakuSection'
import AppSection from './AppSection'
import { SectionTitle } from './SettingsGroup'
import { ThemeToggle } from '@/components/theme-toggle'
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

type LeafKey = TodayView | 'reminders' | 'schedules' | 'profiles' | 'sound' | 'quiet' | 'danmaku' | 'app'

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

const REMINDERS_HINT = '管理周期提醒、固定日程和常用提醒组合'
const SETTINGS_HINT = '调整通知方式、免打扰、弹幕显示和应用偏好'

/** 一级分组 + 二级目的地，全部收在左侧栏，内容区不再重复一层标签 */
const NAV: NavGroup[] = [
  {
    icon: House,
    label: '今天',
    leaves: [
      { key: 'overview', label: '概览', title: '今天', hint: '当前状态与今天要做的事' },
      { key: 'stats', label: '统计', title: '统计', hint: '回顾打卡、专注与本机活跃情况' },
      { key: 'history', label: '历史', title: '历史', hint: '最近 50 条提醒记录，仅保存在本机' }
    ]
  },
  {
    icon: BellRing,
    label: '提醒',
    leaves: [
      { key: 'reminders', label: '间隔提醒', title: '间隔提醒', hint: REMINDERS_HINT },
      { key: 'schedules', label: '定时日程', title: '定时日程', hint: REMINDERS_HINT },
      { key: 'profiles', label: '模式', title: '模式', hint: REMINDERS_HINT }
    ]
  },
  {
    icon: Settings2,
    label: '设置',
    leaves: [
      { key: 'sound', label: '通知与声音', title: '通知与声音', hint: SETTINGS_HINT },
      { key: 'quiet', label: '免打扰', title: '免打扰', hint: SETTINGS_HINT },
      { key: 'danmaku', label: '弹幕与显示', title: '弹幕与显示', hint: SETTINGS_HINT },
      { key: 'app', label: '应用与数据', title: '应用与数据', hint: SETTINGS_HINT }
    ]
  }
]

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
  /** 今日各项打卡数，供提醒列表显示进度 */
  const [todayByItem, setTodayByItem] = useState<Record<string, number>>({})
  /** 生效主题（themeMode=system 时随系统切换），传给需要配色适配的分区 */
  const [effectiveTheme, setEffectiveTheme] = useState<'light' | 'dark'>('dark')
  /** 搜索跳转后需要定位并高亮的设置行 */
  const [pendingSetting, setPendingSetting] = useState<string | null>(null)
  const { toast, show } = useToast()
  const pomodoro = usePomodoroState()
  const mainRef = useRef<HTMLElement>(null)
  const [externalChange, setExternalChange] = useState(false)
  /** 侧栏收成图标栏；只活到本窗口关闭，不写进配置 */
  const [collapsed, setCollapsed] = useState(false)
  /** 递增一次就让搜索框抢一次焦点：图标栏状态下 ⌘F 要先展开才能聚焦 */
  const [searchFocus, setSearchFocus] = useState(0)
  /** 子菜单的错开进场要等第一次换组才解锁：闸门若挂在"过一帧之后"，
      解锁本身就会让当下展开的那一组补播一次进场 */
  const [navAnim, setNavAnim] = useState(false)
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

  /** 测量挂在回调 ref 上，不挂在 effect 依赖上：侧栏要等 config 到齐才挂载，
      而那时 leaf / collapsed 都没变，effect 不会再跑一次，指示层就永远量不到行 */
  const pillResize = useRef<ResizeObserver | null>(null)
  const measureActive = useCallback((row: HTMLButtonElement | null) => {
    pillResize.current?.disconnect()
    pillResize.current = null
    if (!row) {
      setPill(null)
      return
    }
    const sync = (): void => {
      setPill({ top: row.offsetTop, left: row.offsetLeft, width: row.offsetWidth, height: row.offsetHeight })
    }
    sync()
    // 刚换组时这一行还在 display:none 的收起态里，量出来是 0×0；
    // 盯住它自己的尺寸，Disclosure 把它放出来的那一刻尺寸从 0 变 32，再量一次
    const observer = new ResizeObserver(sync)
    observer.observe(row)
    pillResize.current = observer
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (key === 'b') {
        event.preventDefault()
        setCollapsed((value) => !value)
      } else if (key === 'f' && collapsed) {
        event.preventDefault()
        setCollapsed(false)
        setSearchFocus((value) => value + 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [collapsed])

  /** 包一层：写请求在飞期间收到的 config 广播算自己，飞完之后再收到的算别处 */
  const write = useCallback(<T,>(op: () => Promise<T>): Promise<T> => {
    inflight.current += 1
    return op().finally(() => {
      inflight.current -= 1
    })
  }, [])

  const actions = useSettingsActions({ config, setConfig, show, write })

  const { group, leaf: current } = findLeaf(leaf)

  const loadConfig = useCallback((): void => {
    setLoadError(false)
    void window.notifyAPI.getConfig()
      .then(setConfig)
      .catch(() => setLoadError(true))
  }, [])

  useEffect(() => {
    loadConfig()
    void window.notifyAPI.getAppVersion().then(setAppVersion).catch(() => undefined)
    void window.notifyAPI.getDisplays().then(
      (next) => { setDisplays(next); setDisplaysFailed(false) },
      () => setDisplaysFailed(true)
    )
    const refreshStatus = (): void => {
      void window.notifyAPI.getTrayPanelState().then(setStatusSnapshot).catch(() => undefined)
      void window.notifyAPI.getStats().then((next) => setTodayByItem(next.todayByItem)).catch(() => undefined)
    }
    refreshStatus()
    const statusTimer = window.setInterval(refreshStatus, 3000)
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
      clearInterval(statusTimer)
    }
  }, [loadConfig])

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
    if (pendingSetting) return
    mainRef.current?.scrollTo({ top: 0 })
    mainRef.current?.focus({ preventScroll: true })
  }, [leaf, pendingSetting])

  useEffect(() => {
    if (!pendingSetting) return
    const el = document.querySelector<HTMLElement>(`[data-setting="${CSS.escape(pendingSetting)}"]`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el?.classList.add('setting-flash')
    const timer = window.setTimeout(() => {
      el?.classList.remove('setting-flash')
      setPendingSetting(null)
    }, 1700)
    return () => window.clearTimeout(timer)
  }, [pendingSetting, leaf])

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
            theme={effectiveTheme}
            view={leaf}
            testingReminder={actions.testingReminder}
            onViewChange={setLeaf}
            onPatch={(next) => void actions.patch(next)}
            onStartFocus={(minutes) => void pomodoro.start(minutes)}
            onStopFocus={() => void pomodoro.stop()}
            onManageReminders={() => setLeaf('reminders')}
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
          />
        )
      case 'reminders':
        return (
          <RemindersSection
            todayByItem={todayByItem}
            reminders={cfg.reminders}
            onChange={(reminders) => void actions.patch({ reminders })}
            onTest={(id) => void actions.testReminder(id)}
          />
        )
      case 'schedules':
        return (
          <SchedulesSection
            todayByItem={todayByItem}
            schedules={cfg.schedules}
            onChange={(schedules) => void actions.patch({ schedules })}
            onTest={(id) => void actions.testReminder(id)}
          />
        )
      case 'profiles':
        return (
          <ProfilesSection
            profiles={cfg.profiles}
            activeProfile={cfg.activeProfile}
            profileAuto={cfg.profileAuto}
            reminders={cfg.reminders}
            schedules={cfg.schedules}
            onApply={(id) => void write(() => window.notifyAPI.applyProfile(id)).then(setConfig)}
            onClear={() => void write(() => window.notifyAPI.clearProfile()).then(setConfig)}
            onEnableAll={() => void write(() => window.notifyAPI.enableAllReminders()).then(setConfig)}
            onSave={(name) => void write(() => window.notifyAPI.saveProfile(name)).then(setConfig)}
            onDelete={(id) => void actions.deleteProfile(id)}
            onUpdateItems={(id, itemIds) => void write(() => window.notifyAPI.updateProfileItems(id, itemIds)).then(setConfig)}
            onAutoChange={(next) => void actions.patch({ profileAuto: next })}
          />
        )
      case 'sound':
        return <SoundSection config={cfg} actions={actions} />
      case 'quiet':
        return <QuietSection config={cfg} actions={actions} />
      case 'danmaku':
        return <DanmakuSection config={cfg} displays={displays} displaysFailed={displaysFailed} onRetryDisplays={() => void window.notifyAPI.getDisplays().then(setDisplays, () => setDisplaysFailed(true))} actions={actions} />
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
      <aside
        className="app-aside relative flex flex-none flex-col border-r border-border bg-card/40"
        data-collapsed={collapsed}
        style={{ width: collapsed ? 42 : 176 }}
      >
        <div className="px-2.5 pt-3 pb-2">
          <div className="flex items-center gap-2.5 overflow-hidden px-0.5 pb-2.5 text-sm font-semibold">
            <span className="flex size-6 flex-none items-center justify-center rounded-md bg-primary/15 text-primary">
              <AlarmClock className="size-4" />
            </span>
            <span className="nav-label min-w-0 flex-1 truncate">SoftNotify</span>
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="收起侧栏"
              title="收起侧栏 ⌘B"
              className="nav-label -mr-1 flex size-6 flex-none cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <PanelLeftClose className="size-3.5" aria-hidden />
            </button>
          </div>
          {collapsed ? (
            <button
              type="button"
              onClick={() => {
                setCollapsed(false)
                setSearchFocus((value) => value + 1)
              }}
              aria-label="搜索设置"
              title="搜索设置 ⌘F"
              className="mx-auto flex size-6 cursor-pointer items-center justify-center rounded-md bg-transparent text-muted-foreground shadow-[var(--neu-inset-sm)] transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <Search className="size-3.5" aria-hidden />
            </button>
          ) : (
            <SettingsSearch focusToken={searchFocus} onJump={(entry: SettingEntry) => {
              setPendingSetting(entry.label)
              setLeaf(entry.leaf as LeafKey)
            }} />
          )}
        </div>
        <nav aria-label="主导航" className="aside-nav relative min-h-0 flex-1 overflow-y-auto px-2.5 pt-2">

        {NAV.map((item) => {
          const Icon = item.icon
          const expanded = item === group
          const holdsActive = item.leaves.some((child) => child.key === leaf)
          return (
            <div key={item.label} className="mb-1">
              <button
                type="button"
                onClick={() => {
                  if (collapsed) setCollapsed(false)
                  setLeaf(item.leaves[0].key)
                }}
                aria-current={expanded ? 'page' : undefined}
                aria-expanded={expanded}
                title={collapsed ? item.label : undefined}
                className={cn(
                  'nav-item flex h-9 w-full cursor-pointer items-center gap-2.5 overflow-hidden rounded-md px-2.5 text-left text-ui transition-[background-color,color,scale] active:scale-[0.98]',
                  expanded
                    ? 'font-medium text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                <span
                  className={cn(
                    'flex size-[22px] flex-none items-center justify-center rounded-md transition-colors',
                    expanded ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                  )}
                >
                  <Icon className="size-3.5" />
                </span>
                <span className="nav-label min-w-0 truncate">{item.label}</span>
              </button>
              <Disclosure open={expanded && !collapsed} className="pl-2.5">
                <div className="nav-sub relative flex flex-col gap-px py-0.5" data-open={expanded && !collapsed} data-anim={navAnim}>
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
          <div className="flex items-center gap-1.5 overflow-hidden">
            <span className={cn('size-1.5 flex-none rounded-full', statusTone(sidebarStatus?.kind).dot)} />
            <span className="nav-label min-w-0 truncate">
              {sidebarStatus?.label ?? (config.paused ? '提醒已暂停' : '提醒运行中')}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between gap-1 overflow-hidden">
            <span className="nav-label min-w-0 truncate tabular-nums opacity-70">SoftNotify v{appVersion}</span>
            <ThemeToggle
              theme={effectiveTheme}
              onToggle={(next) => void actions.patch({ themeMode: next })}
              iconClassName="size-3.5"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((value) => !value)}
          aria-label={collapsed ? '展开侧栏' : '收起侧栏'}
          title={`${collapsed ? '展开' : '收起'}侧栏 ⌘B`}
          className="app-rail absolute inset-y-0 -right-1.5 z-10 w-3 cursor-col-resize border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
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
        <main ref={mainRef} id="main-content" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto outline-none">
          <div data-testid="settings-content" className="w-full px-6 pt-5 pb-6 lg:px-8">
            <div key={leaf} className="settings-section-enter">
              <SectionTitle title={current.title} hint={current.hint} />
              {renderLeaf()}
            </div>
          </div>
        </main>
      </div>

      <Toast toast={toast} />
    </div>
  )
}
