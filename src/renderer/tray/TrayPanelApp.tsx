import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  AlarmClock,
  ArrowUpRight,
  BellOff,
  Check,
  CheckCircle2,
  ChevronLeft,
  Circle,
  CirclePause,
  Headphones,
  Layers3,
  ListChecks,
  LogOut,
  MicOff,
  Play,
  Plus,
  Settings2,
  Square,
  Timer,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import type { Config, TodoItem, TrayPanelSnapshot } from '@shared/types'
import { buildTrayCheckinRows, summarizeGoals, type TrayCheckinRow } from '@shared/goals-core'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ThemeToggle } from '@/components/theme-toggle'
import { Tooltip } from '@/components/ui/tooltip'
import { Toast, useToast } from '@/components/toast'
import { ErrorBlock } from '@/components/error-block'
import { cn } from '@/lib/utils'
import { nextReminderBlock, statusTone } from '@/lib/status'
import { todayFallbacks } from '@/lib/tray-fallback'
import { formatCountdown, formatDistance, formatListTime, formatResumeAt } from '@/lib/format'
import { describeProfile, memberCount, toRefs } from '@/lib/profile'
import { profileInEffect } from '@shared/profile-core'
import { startVisiblePolling } from '@/lib/poll'
import { useRemainingMs } from '../settings/usePomodoroState'

/** 控制磁贴展开的内联子视图：一次最多展开一个 */
type SubView = 'none' | 'pause' | 'focus'
/** 主列表卡的三个安静标签：一键打卡 / 勾选待办 / 最近记录 */
type FeedTab = 'checkin' | 'todos' | 'recent'

const PAUSE_OPTIONS = [
  { minutes: 30, label: '30 分钟', desc: '小憩或短会' },
  { minutes: 60, label: '1 小时', desc: '专注工作一段' },
  { minutes: 120, label: '2 小时', desc: '半天免打扰' }
]
const FOCUS_OPTIONS = [
  { minutes: 25, label: '25 分钟', desc: '标准番茄钟' },
  { minutes: 45, label: '45 分钟', desc: '长专注时段' },
  { minutes: 60, label: '60 分钟', desc: '整小时沉浸' }
]

/** 迷你环形进度：在菜单栏里一眼看清今日目标完成比例（与目标页口径一致） */
function MiniRing({ percent, done }: { percent: number; done: boolean }): React.JSX.Element {
  const r = 17
  const c = 2 * Math.PI * r
  const clamped = Math.max(0, Math.min(100, percent))
  const offset = c * (1 - clamped / 100)
  return (
    <div className="relative flex size-10 flex-none items-center justify-center">
      <svg viewBox="0 0 42 42" className="size-10 -rotate-90" aria-hidden="true">
        <circle cx="21" cy="21" r={r} fill="none" stroke="var(--secondary)" strokeWidth="3.5" />
        {clamped > 0 && (
          <circle
            cx="21"
            cy="21"
            r={r}
            fill="none"
            stroke={done ? 'var(--success)' : 'var(--primary)'}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 400ms var(--ease-signature)' }}
          />
        )}
      </svg>
      <span className={cn('absolute text-[10px] font-semibold tabular-nums', done ? 'text-success' : 'text-foreground')}>
        {clamped}%
      </span>
    </div>
  )
}

function formatHearingMinutes(seconds: number): string {
  if (seconds < 60) return `${seconds} 秒`
  const mins = Math.floor(seconds / 60)
  if (mins < 60) return `${mins} 分钟`
  const h = Math.floor(mins / 60)
  const rest = mins % 60
  return rest === 0 ? `${h} 小时` : `${h}h ${rest}m`
}

export default function TrayPanelApp(): React.JSX.Element {
  const [config, setConfig] = useState<Config | null>(null)
  const [snapshot, setSnapshot] = useState<TrayPanelSnapshot | null>(null)
  const [subView, setSubView] = useState<SubView>('none')
  const [feedTab, setFeedTab] = useState<FeedTab>('checkin')
  const [recent, setRecent] = useState<Awaited<ReturnType<typeof window.notifyAPI.getHistory>>>([])
  const [loadFailed, setLoadFailed] = useState(false)
  const [nonce, setNonce] = useState(0)
  /** 每次菜单栏弹出时递增，驱动弹出动效重播 */
  const [openSeq, setOpenSeq] = useState(0)
  const [systemLight, setSystemLight] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches
  )
  const [dismissedFallbackAt, setDismissedFallbackAt] = useState(0)
  const [pendingCheckins, setPendingCheckins] = useState<Record<string, boolean>>({})
  const { toast, show, dismiss } = useToast()

  const requestId = useRef(0)
  const refresh = useCallback(async (syncConfig = false): Promise<void> => {
    try {
      const id = ++requestId.current
      if (syncConfig) {
        const [nextConfig, nextSnapshot] = await Promise.all([
          window.notifyAPI.getConfig(),
          window.notifyAPI.getTrayPanelState()
        ])
        if (id === requestId.current) {
          setConfig(nextConfig)
          setSnapshot(nextSnapshot)
        }
        return
      }
      const next = await window.notifyAPI.getTrayPanelState()
      if (id === requestId.current) setSnapshot(next)
    } catch {
      // 保留上一次状态，下次刷新时重试
    }
  }, [])

  const refreshHistory = useCallback((): void => {
    void window.notifyAPI.getHistory().then((list) => setRecent(list.slice(0, 10))).catch(() => undefined)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target instanceof HTMLElement ? event.target : null
      if (target?.closest('[data-radix-popper-content-wrapper], [role="dialog"], [role="listbox"]')) return
      event.preventDefault()
      if (subView !== 'none') {
        setSubView('none')
        return
      }
      try {
        void getCurrentWindow().hide().catch(() => undefined)
      } catch {
        // 浏览器预览环境无 Tauri 窗口
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [subView])

  useEffect(() => {
    let alive = true
    setLoadFailed(false)
    void Promise.all([
      window.notifyAPI.getConfig(),
      window.notifyAPI.getTrayPanelState(),
      window.notifyAPI.getUiEnv()
    ]).then(([nextConfig, nextSnapshot, env]) => {
      if (!alive) return
      setConfig(nextConfig)
      setSnapshot(nextSnapshot)
      if (env.nativeMaterial) document.body.classList.add('native-material')
    }, () => alive && setLoadFailed(true))

    void window.notifyAPI.getHistory().then((list) => alive && setRecent(list.slice(0, 10))).catch(() => undefined)
    const offConfig = window.notifyAPI.onConfigChanged((next) => {
      setConfig(next)
    })
    const offRefresh = window.notifyAPI.onTrayRefresh(() => {
      if (document.hidden) return
      void refresh()
      refreshHistory()
    })
    const offOpen = window.notifyAPI.onTrayOpen(() => {
      setSubView('none')
      setOpenSeq((seq) => seq + 1)
      void refresh(true)
      refreshHistory()
    })
    return () => {
      alive = false
      offConfig()
      offRefresh()
      offOpen()
    }
  }, [refresh, refreshHistory, nonce])

  useEffect(() => {
    if (!config) return
    const media = window.matchMedia('(prefers-color-scheme: light)')
    const apply = (): void => {
      setSystemLight(media.matches)
      document.documentElement.dataset.theme = config.themeMode === 'system'
        ? media.matches ? 'light' : 'dark'
        : config.themeMode
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [config])

  const remainingMs = useRemainingMs(snapshot, refresh)
  useEffect(() => startVisiblePolling(refresh, 15_000), [refresh])
  useEffect(() => {
    const onShow = (): void => {
      if (!document.hidden) {
        void refresh(true)
        refreshHistory()
      }
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [refresh, refreshHistory])

  /** 打卡列表与今日目标共用同一口径，达标或定时日程打满后锁定不可无限点击 */
  const checkinRows = useMemo<TrayCheckinRow[]>(
    () => (config && snapshot ? buildTrayCheckinRows(config, snapshot.today.byItem) : []),
    [config, snapshot]
  )

  const goalSummary = useMemo(
    () => (config && snapshot ? summarizeGoals(config, snapshot.today.byItem) : null),
    [config, snapshot]
  )

  const trayTodos = useMemo<TodoItem[]>(() => {
    if (!config) return []
    const now = new Date()
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const dayEnd = dayStart + 86_400_000
    const open = config.todos.filter((t) => !t.doneAt).sort((a, b) => a.dueAt - b.dueAt)
    const doneToday = config.todos
      .filter((t) => Boolean(t.doneAt) && t.dueAt >= dayStart && t.dueAt < dayEnd)
      .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
    return [...open, ...doneToday].slice(0, 10)
  }, [config])

  const openTodoCount = useMemo(
    () => (config ? config.todos.filter((t) => !t.doneAt).length : 0),
    [config]
  )

  const feedRef = useRef<HTMLDivElement | null>(null)
  const [feedMore, setFeedMore] = useState(false)
  const syncFeedMore = useCallback((): void => {
    const el = feedRef.current
    if (!el) return
    setFeedMore(el.scrollTop + el.clientHeight < el.scrollHeight - 1)
  }, [])
  useLayoutEffect(() => {
    const el = feedRef.current
    if (!el) return
    syncFeedMore()
    const observer = new ResizeObserver(syncFeedMore)
    observer.observe(el)
    return () => observer.disconnect()
  }, [recent, trayTodos, checkinRows, feedTab, syncFeedMore])

  async function run(failMessage: string, op: () => Promise<void>): Promise<void> {
    try {
      await op()
    } catch {
      show(failMessage, 'error')
    }
  }

  function patch(p: Partial<Config>, message?: string, kind: 'success' | 'info' = 'success', resetSub = true): Promise<void> {
    return run('保存失败，请重试', async () => {
      if (!config) return
      setConfig(await window.notifyAPI.setConfig(p))
      await refresh()
      if (message) show(message, kind)
      if (resetSub) setSubView('none')
    })
  }

  function checkin(row: TrayCheckinRow): Promise<void> {
    if (row.reached || pendingCheckins[row.id]) return Promise.resolve()
    setPendingCheckins((prev) => ({ ...prev, [row.id]: true }))
    return run('打卡失败，请重试', async () => {
      try {
        await window.notifyAPI.checkin(row.id)
        await refresh()
        show(row.count + 1 >= row.dailyCap ? `已完成：${row.name}` : `已打卡：${row.name}`)
      } finally {
        setPendingCheckins((prev) => {
          const next = { ...prev }
          delete next[row.id]
          return next
        })
      }
    })
  }

  function toggleTodo(todo: TodoItem): Promise<void> {
    const nextDone = !todo.doneAt
    return run('更新待办失败，请重试', async () => {
      await window.notifyAPI.todoDone(todo.id, nextDone)
      await refresh()
      show(nextDone ? `已完成：${todo.name}` : `已恢复：${todo.name}`, nextDone ? 'success' : 'info')
    })
  }

  function resume(): Promise<void> {
    return patch({ paused: false, pausedUntil: null }, '已恢复提醒')
  }

  function startFocus(minutes: number): Promise<void> {
    return run('开始专注失败，请重试', async () => {
      await window.notifyAPI.startFocus(minutes)
      await refresh()
      show(`已开始 ${minutes} 分钟专注`)
      setSubView('none')
    })
  }

  function stopFocus(): Promise<void> {
    return run('停止专注失败，请重试', async () => {
      await window.notifyAPI.stopPomodoro()
      await refresh()
      show('专注已停止', 'info')
    })
  }

  function toggleMeeting(): Promise<void> {
    return run('切换会议模式失败，请重试', async () => {
      const on = await window.notifyAPI.toggleManualMeeting()
      await refresh()
      show(on ? '已开启会议静默' : '已关闭会议静默', 'info')
      setSubView('none')
    })
  }

  function applyProfile(id: string): Promise<void> {
    return run('切换模式失败，请重试', async () => {
      if (!config) return
      const profile = config.profiles.find((item) => item.id === id)
      const summary = profile ? describeProfile(toRefs(config.reminders, config.schedules), profile) : '模式已切换'
      setConfig(await window.notifyAPI.applyProfile(id))
      await refresh()
      show(profile ? `已切到「${profile.name}」` : summary, 'info')
    })
  }

  function clearProfile(): Promise<void> {
    return run('解除模式失败，请重试', async () => {
      if (!config) return
      setConfig(await window.notifyAPI.clearProfile())
      await refresh()
      show('已切换为各自独立', 'info')
    })
  }

  if (!config || !snapshot) {
    return (
      <div className="flex h-screen items-center justify-center rounded-[14px] border border-border/80 bg-background px-4 text-sm text-muted-foreground">
        {loadFailed ? (
          <div className="w-full">
            <ErrorBlock text="读不到提醒状态" onRetry={() => setNonce((n) => n + 1)} />
          </div>
        ) : '正在载入…'}
      </div>
    )
  }

  const effectiveTheme: 'light' | 'dark' = config.themeMode === 'system'
    ? (systemLight ? 'light' : 'dark')
    : config.themeMode
  const inEffect = profileInEffect(config)
  const activeProfile = inEffect.profile
  const autoControlled = inEffect.source === 'auto' && Boolean(activeProfile)
  const memberTotal = activeProfile
    ? memberCount(toRefs(config.reminders, config.schedules), activeProfile.itemIds)
    : 0
  const fallback = todayFallbacks(recent)
  const showFallback = fallback.count > 0 && fallback.latestAt > dismissedFallbackAt
  const { status, pomodoro, today } = snapshot
  const upcoming = snapshot.upcoming ?? (snapshot.next ? [snapshot.next] : [])
  const secondUpcoming = upcoming[1] ?? null
  const hearing = snapshot.hearing
  const showHearingMeta = Boolean(
    hearing && hearing.enabled && hearing.supported && (hearing.headphones || hearing.accumulatedSeconds > 0)
  )

  const tone = statusTone(status.kind)
  const nextBlock = nextReminderBlock(status.kind, snapshot.next?.ignoreQuiet)
  const pauseActive = config.paused || Boolean(config.pausedUntil && config.pausedUntil > Date.now())
  const hasGoals = (goalSummary?.goalItems ?? 0) > 0
  const progress = goalSummary?.percent ?? 0
  const allGoalsDone = goalSummary?.allDone ?? false

  const toggleSub = (next: SubView): void => setSubView((current) => (current === next ? 'none' : next))

  return (
    <div
      key={openSeq}
      className="anim-tray-open relative flex h-screen select-none flex-col overflow-hidden rounded-[14px] border border-border/80 bg-background text-foreground"
    >
      {/* 顶栏：干净的状态锚点 + 静音 / 明暗切换 / 设置 */}
      <header className="flex h-11 shrink-0 items-center gap-2 px-3.5 pt-0.5">
        <h1 className="sr-only">SoftNotify 菜单栏面板</h1>
        <span className={cn('size-2 flex-none rounded-full', tone.dot)} aria-hidden="true" />
        <div className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className={cn('truncate text-ui font-semibold', tone.text)}>{status.label}</span>
          {!pomodoro.active && status.resumeAt && (
            <span className="truncate text-micro tabular-nums text-muted-foreground">
              {formatResumeAt(status.resumeAt)}
            </span>
          )}
        </div>
        <div className="flex flex-none items-center gap-0.5">
          <Tooltip label={config.soundEnabled ? '声音已开 · 点击静音' : '已静音 · 点击恢复声音'}>
            <button
              type="button"
              aria-label={config.soundEnabled ? '切换为静音' : '恢复提示音'}
              onClick={() => void patch(
                { soundEnabled: !config.soundEnabled },
                config.soundEnabled ? '已静音提示音' : '已开启提示音',
                'info',
                false
              )}
              className={cn(
                'flex size-7 flex-none cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                config.soundEnabled ? 'text-muted-foreground hover:text-foreground' : 'text-warning'
              )}
            >
              {config.soundEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
            </button>
          </Tooltip>
          <ThemeToggle
            theme={effectiveTheme}
            onToggle={(next) => void patch({ themeMode: next }, undefined, 'info', false)}
            className="size-7"
            iconClassName="size-3.5"
          />
          <Tooltip label="打开设置">
            <button
              type="button"
              aria-label="打开设置"
              onClick={() => void window.notifyAPI.openMain('settings')}
              className="flex size-7 flex-none cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <Settings2 className="size-3.5" />
            </button>
          </Tooltip>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden px-3 pt-0.5 pb-2.5">
        {showFallback && (
          <section className="flex shrink-0 items-center gap-1.5 rounded-lg border border-warning/25 bg-warning/10 px-2.5 py-1.5 text-note text-warning">
            <BellOff className="size-3.5 flex-none" aria-hidden="true" />
            <button
              type="button"
              className="min-w-0 flex-1 cursor-pointer truncate text-left"
              onClick={() => void window.notifyAPI.openMain('history')}
            >
              最近 {fallback.count} 条提醒走系统通知兜底
            </button>
            <button
              type="button"
              className="flex size-5 flex-none cursor-pointer items-center justify-center rounded hover:bg-warning/15"
              aria-label="关闭这条提示"
              onClick={() => setDismissedFallbackAt(fallback.latestAt)}
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </section>
        )}

        {/* 区域 ① · 核心聚焦卡 */}
        {pomodoro.active ? (
          <section className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-primary/20 bg-card px-3.5 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-note text-primary">
                <Timer className="size-3.5" />
                <span>{pomodoro.phase === 'break' ? '专注休息中' : '专注计时中 · 其他提醒已静默'}</span>
              </div>
              <div className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">
                {formatCountdown(remainingMs)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void stopFocus()}
              className="inline-flex h-8 flex-none cursor-pointer items-center gap-1.5 rounded-lg bg-muted/80 px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              <Square className="size-3" />
              停止
            </button>
          </section>
        ) : (
          <section className="grid shrink-0 grid-cols-[1.2fr_1fr] divide-x divide-border/70 rounded-xl border border-border/70 bg-card">
            <div className="min-w-0 px-3 py-2.5">
              <div className="flex items-center gap-1 text-note text-muted-foreground">
                <AlarmClock className="size-3 text-primary" />
                <span>下一个</span>
              </div>
              {snapshot.next ? (
                <>
                  <div className="mt-1 truncate text-ui font-semibold" title={snapshot.next.name}>
                    {snapshot.next.name}
                  </div>
                  {nextBlock.blocked ? (
                    <div className="mt-0.5 truncate text-xs font-medium text-warning">
                      {nextBlock.label} · {formatListTime(snapshot.next.at)}
                    </div>
                  ) : (
                    <div className="mt-0.5 text-xs font-semibold tabular-nums text-primary">
                      {formatDistance(snapshot.next.at)}
                    </div>
                  )}
                </>
              ) : (
                <div className="mt-1 text-note text-muted-foreground">暂无排期</div>
              )}
              {showHearingMeta && hearing ? (
                <button
                  type="button"
                  onClick={() => void window.notifyAPI.openMain('hearing')}
                  className="mt-1.5 inline-flex max-w-full cursor-pointer items-center gap-1 text-micro text-muted-foreground transition-colors hover:text-foreground"
                  title="查看听觉健康"
                >
                  <Headphones className="size-3 flex-none text-primary/80" />
                  <span className="truncate tabular-nums">
                    已听 {formatHearingMinutes(hearing.accumulatedSeconds)} / {hearing.intervalMinutes}分
                  </span>
                </button>
              ) : secondUpcoming ? (
                <div className="mt-1.5 truncate text-micro text-muted-foreground">
                  随后 · {secondUpcoming.name} {formatListTime(secondUpcoming.at)}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => void window.notifyAPI.openMain(hasGoals ? 'goals' : 'stats')}
              className="flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
              title={hasGoals ? '查看今日目标' : '查看今日统计'}
            >
              {hasGoals ? (
                <>
                  <MiniRing percent={progress} done={allGoalsDone} />
                  <div className="min-w-0 flex-1">
                    <div className="text-note text-muted-foreground">今日目标</div>
                    <div className="text-value font-semibold leading-snug tabular-nums">
                      {goalSummary!.totalDone}
                      <span className="text-xs font-normal text-muted-foreground">/{goalSummary!.totalGoal}</span>
                    </div>
                    <div className={cn('truncate text-micro tabular-nums', allGoalsDone ? 'text-success' : 'text-muted-foreground')}>
                      {goalSummary!.goalsCompleted}/{goalSummary!.goalItems} 项达标
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <span className="flex size-10 flex-none items-center justify-center rounded-full bg-secondary text-primary">
                    <CheckCircle2 className="size-4.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-note text-muted-foreground">今日打卡</div>
                    <div className="text-value font-semibold leading-snug tabular-nums">
                      {today.checkins}
                      <span className="ml-0.5 text-micro font-normal text-muted-foreground">次</span>
                    </div>
                    <div className="truncate text-micro text-muted-foreground">
                      {today.focusSessions > 0 ? `${today.focusSessions} 次专注` : '未设每日目标'}
                    </div>
                  </div>
                </>
              )}
            </button>
          </section>
        )}

        {/* 区域 ② · macOS Control Center 风格双磁贴：暂停 / 专注 */}
        <section className="grid shrink-0 grid-cols-2 gap-2">
          <button
            type="button"
            disabled={pomodoro.active}
            aria-expanded={subView === 'pause'}
            data-tone={pauseActive ? 'warning' : subView === 'pause' ? 'primary' : undefined}
            onClick={() => {
              if (pauseActive && subView !== 'pause') void resume()
              else toggleSub('pause')
            }}
            className="tray-tile flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span
              className={cn(
                'flex size-7 flex-none items-center justify-center rounded-full transition-colors',
                pauseActive
                  ? 'bg-warning/25 text-warning'
                  : subView === 'pause'
                    ? 'bg-primary text-primary-foreground'
                    : 'tray-tile-icon'
              )}
            >
              {pauseActive ? <Play className="size-3.5" /> : <CirclePause className="size-3.5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium leading-tight">
                {pauseActive ? '恢复提醒' : '暂停'}
              </span>
              <span className="mt-0.5 block truncate text-[10px] leading-tight opacity-75">
                {pauseActive
                  ? (status.resumeAt ? formatResumeAt(status.resumeAt) : '点击恢复')
                  : status.manualMeeting ? '会议静默中' : '临时免打扰'}
              </span>
            </span>
          </button>

          <button
            type="button"
            aria-expanded={subView === 'focus'}
            data-tone={pomodoro.active || subView === 'focus' ? 'primary' : undefined}
            onClick={() => {
              if (pomodoro.active) void stopFocus()
              else toggleSub('focus')
            }}
            className="tray-tile flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-foreground transition-colors"
          >
            <span
              className={cn(
                'flex size-7 flex-none items-center justify-center rounded-full transition-colors',
                pomodoro.active || subView === 'focus'
                  ? 'bg-primary text-primary-foreground'
                  : 'tray-tile-icon'
              )}
            >
              {pomodoro.active ? <Square className="size-3" /> : <Timer className="size-3.5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium leading-tight">
                {pomodoro.active ? '专注中' : '专注'}
              </span>
              <span className="mt-0.5 block truncate text-[10px] leading-tight tabular-nums opacity-75">
                {pomodoro.active ? `剩余 ${formatCountdown(remainingMs)}` : `今日 ${today.focusSessions} 次`}
              </span>
            </span>
          </button>
        </section>

        {/* 区域 ③ · 统一列表区（或控制磁贴展开后的内联选择） */}
        {subView === 'pause' ? (
          <section className="flex min-h-0 flex-1 flex-col gap-0.5 rounded-xl border border-border/70 bg-card p-2">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-note text-muted-foreground">选择暂停时长</span>
              <button
                type="button"
                onClick={() => setSubView('none')}
                className="inline-flex cursor-pointer items-center gap-0.5 text-note text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="size-3" />返回
              </button>
            </div>
            {PAUSE_OPTIONS.map((option) => (
              <button
                key={option.minutes}
                type="button"
                className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-ui transition-colors hover:bg-muted/70"
                onClick={() => void patch(
                  { paused: false, pausedUntil: Date.now() + option.minutes * 60_000 },
                  `已暂停 ${option.label}`,
                  'info'
                )}
              >
                <span>暂停 {option.label}</span>
                <span className="text-note text-muted-foreground">{option.desc}</span>
              </button>
            ))}
            <button
              type="button"
              className={cn(
                'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-ui transition-colors hover:bg-muted/70',
                status.manualMeeting && 'bg-warning/10 text-warning'
              )}
              onClick={() => void toggleMeeting()}
            >
              <span>{status.manualMeeting ? '关闭会议静默' : '开启会议静默'}</span>
              <MicOff className="size-3.5 opacity-75" />
            </button>
            <button
              type="button"
              className="mt-auto flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-ui text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
              onClick={() => void patch({ paused: true, pausedUntil: null }, '提醒已暂停', 'info')}
            >
              <span>暂停直到手动恢复</span>
              <CirclePause className="size-3.5 opacity-75" />
            </button>
          </section>
        ) : subView === 'focus' ? (
          <section className="flex min-h-0 flex-1 flex-col gap-0.5 rounded-xl border border-border/70 bg-card p-2">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-note text-muted-foreground">开始番茄专注（期间静默提醒）</span>
              <button
                type="button"
                onClick={() => setSubView('none')}
                className="inline-flex cursor-pointer items-center gap-0.5 text-note text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="size-3" />返回
              </button>
            </div>
            {FOCUS_OPTIONS.map((option) => (
              <button
                key={option.minutes}
                type="button"
                className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2.5 text-left text-ui transition-colors hover:bg-muted/70"
                onClick={() => void startFocus(option.minutes)}
              >
                <span className="font-medium">专注 {option.label}</span>
                <span className="text-note text-muted-foreground">{option.desc}</span>
              </button>
            ))}
          </section>
        ) : (
          <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/70 bg-card px-2.5 pt-2 pb-1.5">
            <div className="mb-1.5 flex flex-none items-center justify-between gap-2">
              <div role="tablist" aria-label="快捷列表" className="inline-flex items-center gap-0.5 rounded-lg bg-muted/65 p-0.5">
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedTab === 'checkin'}
                  onClick={() => setFeedTab('checkin')}
                  className={cn(
                    'cursor-pointer rounded-md px-2.5 py-0.5 text-note transition-colors',
                    feedTab === 'checkin' ? 'bg-card font-medium text-foreground shadow-xs dark:bg-secondary' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  打卡
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedTab === 'todos'}
                  onClick={() => setFeedTab('todos')}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-0.5 text-note transition-colors',
                    feedTab === 'todos' ? 'bg-card font-medium text-foreground shadow-xs dark:bg-secondary' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  待办
                  {openTodoCount > 0 && (
                    <span className="rounded-full bg-primary/15 px-1 text-[10px] font-medium tabular-nums text-primary">
                      {openTodoCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedTab === 'recent'}
                  onClick={() => setFeedTab('recent')}
                  className={cn(
                    'cursor-pointer rounded-md px-2.5 py-0.5 text-note transition-colors',
                    feedTab === 'recent' ? 'bg-card font-medium text-foreground shadow-xs dark:bg-secondary' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  最近
                </button>
              </div>
              <button
                type="button"
                className="cursor-pointer rounded px-1.5 py-0.5 text-note text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
                onClick={() => void window.notifyAPI.openMain(
                  feedTab === 'todos' ? 'todos' : feedTab === 'recent' ? 'history' : 'goals'
                )}
              >
                {feedTab === 'todos' ? '管理' : feedTab === 'recent' ? '全部' : '目标'}
              </button>
            </div>

            <div
              ref={feedRef}
              data-more={feedMore ? 'true' : undefined}
              onScroll={syncFeedMore}
              tabIndex={0}
              className="tray-recent min-h-0 flex-1 overflow-y-auto outline-none"
            >
              {feedTab === 'checkin' ? (
                checkinRows.length === 0 ? (
                  <p className="py-6 text-center text-note text-muted-foreground">还没有设置今日打卡目标</p>
                ) : (
                  <div className="divide-y divide-border/50">
                    {checkinRows.map((row) => {
                      const busy = Boolean(pendingCheckins[row.id])
                      const displayCount = Math.min(row.count, row.dailyCap)
                      return (
                        <div key={row.id} className="flex items-center gap-2.5 py-1.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className={cn('truncate text-ui', row.reached && 'text-muted-foreground')}>
                                  {row.name}
                                </span>
                                {row.scheduleTime && !row.hasDailyGoal && (
                                  <span className="flex-none rounded bg-secondary px-1 py-px text-[10px] tabular-nums text-muted-foreground">
                                    {row.scheduleTime}
                                  </span>
                                )}
                              </div>
                              <span className={cn('flex-none text-micro tabular-nums', row.reached ? 'text-success' : 'text-muted-foreground')}>
                                {row.hasDailyGoal
                                  ? `${displayCount}/${row.dailyCap}`
                                  : row.reached ? '已打卡' : '未打卡'}
                              </span>
                            </div>
                            {row.hasDailyGoal && (
                              <div className="mt-1 h-1 overflow-hidden rounded-full bg-secondary">
                                <div
                                  className={cn('h-full rounded-full transition-[width] duration-300', row.reached ? 'bg-success' : 'bg-primary/85')}
                                  style={{ width: `${row.percent}%` }}
                                />
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={row.reached || busy}
                            onClick={() => void checkin(row)}
                            aria-label={row.reached ? `「${row.name}」今日已完成` : `给「${row.name}」打卡一次`}
                            title={row.reached ? '今日已完成' : '点一下记一次完成'}
                            className={cn(
                              'flex size-6 flex-none items-center justify-center rounded-full transition-colors',
                              row.reached
                                ? 'cursor-default bg-success/15 text-success'
                                : 'cursor-pointer bg-secondary text-foreground/80 hover:bg-primary/20 hover:text-primary disabled:opacity-50'
                            )}
                          >
                            {row.reached ? <Check className="size-3" /> : <Plus className="size-3.5" />}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )
              ) : feedTab === 'todos' ? (
                trayTodos.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-6 text-center">
                    <ListChecks className="size-4 text-muted-foreground/60" />
                    <p className="mt-1 text-note text-muted-foreground">当前没有待办事项</p>
                  </div>
                ) : (
                  <div className="divide-y divide-border/50">
                    {trayTodos.map((todo) => {
                      const done = Boolean(todo.doneAt)
                      return (
                        <button
                          key={todo.id}
                          type="button"
                          onClick={() => void toggleTodo(todo)}
                          className="flex w-full cursor-pointer items-center gap-2 py-1.5 text-left text-ui transition-colors hover:text-primary"
                        >
                          {done
                            ? <CheckCircle2 className="size-3.5 flex-none text-success" />
                            : <Circle className="size-3.5 flex-none text-muted-foreground" />}
                          <span className={cn('min-w-0 flex-1 truncate', done && 'text-muted-foreground line-through')} title={todo.name}>
                            {todo.name}
                          </span>
                          <span className="flex-none text-micro tabular-nums text-muted-foreground">
                            {formatListTime(todo.dueAt)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )
              ) : recent.length === 0 ? (
                <p className="py-6 text-center text-note text-muted-foreground">还没有提醒记录</p>
              ) : (
                <div className="divide-y divide-border/50">
                  {recent.map((entry, idx) => (
                    <div key={`${entry.at}-${idx}`} className="flex items-center gap-2 py-1.5 text-ui">
                      <span
                        className={cn(
                          'size-1.5 flex-none rounded-full',
                          entry.result === 'failed'
                            ? 'bg-destructive'
                            : entry.result === 'system'
                              ? 'bg-warning'
                              : entry.result === 'overlay' || entry.result === 'overlay+system' || entry.result === 'direct'
                                ? 'bg-primary/70'
                                : 'bg-muted-foreground/40'
                        )}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate" title={entry.text}>{entry.text}</span>
                      <span className="flex-none text-micro tabular-nums text-muted-foreground">{formatListTime(entry.at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      <Toast toast={toast} position="tray-bar" onDismiss={dismiss} />

      {/* 极简底栏：模式切换 + 打开主窗 + 退出 */}
      <footer className="flex h-10 shrink-0 items-center gap-2 border-t border-border/70 px-3">
        {config.profiles.length > 0 ? (
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <Layers3 className="size-3.5 flex-none text-muted-foreground" />
            <Select
              value={activeProfile?.id ?? config.activeProfile ?? 'custom'}
              disabled={autoControlled}
              onValueChange={(value) => {
                if (value === 'custom') void clearProfile()
                else void applyProfile(value)
              }}
            >
              <SelectTrigger
                className="h-7 w-28 border border-border/70 bg-secondary/85 text-xs shadow-none"
                aria-label={autoControlled ? '当前模式由定时规则控制' : '切换模式'}
                title={activeProfile ? `包含 ${memberTotal} 项${autoControlled ? ' · 定时自动' : ''}` : '各自独立'}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="custom">各自独立</SelectItem>
                {config.profiles.map((profile) => <SelectItem key={profile.id} value={profile.id}>{profile.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <span className="truncate text-note text-muted-foreground">SoftNotify</span>
        )}
        <Button
          className="ml-auto h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
          variant="ghost"
          size="sm"
          onClick={() => void window.notifyAPI.openMain('today')}
        >
          打开主窗
          <ArrowUpRight className="size-3.5" />
        </Button>
        <Tooltip label="退出 SoftNotify">
          <button
            type="button"
            aria-label="退出 SoftNotify"
            onClick={() => void window.notifyAPI.quitApp()}
            className="flex size-7 flex-none cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <LogOut className="size-3.5" />
          </button>
        </Tooltip>
      </footer>
    </div>
  )
}
