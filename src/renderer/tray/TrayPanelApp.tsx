import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  AlarmClock,
  BellOff,
  BellRing,
  Check,
  ChevronLeft,
  CirclePause,
  Layers3,
  Play,
  Plus,
  Settings2,
  Square,
  Timer,
  X
} from 'lucide-react'
import type { Config, TrayPanelSnapshot } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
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

/** 面板中部的展开区：一次只展开一个，避免浮层被固定尺寸窗口裁切 */
type Panel = 'status' | 'pause' | 'checkin' | 'focus'

const PAUSE_OPTIONS = [30, 60, 120]
const FOCUS_OPTIONS = [25, 45, 60]

export default function TrayPanelApp(): React.JSX.Element {
  const [config, setConfig] = useState<Config | null>(null)
  const [snapshot, setSnapshot] = useState<TrayPanelSnapshot | null>(null)
  const [panel, setPanel] = useState<Panel>('status')
  const [recent, setRecent] = useState<Awaited<ReturnType<typeof window.notifyAPI.getHistory>>>([])
  const [loadFailed, setLoadFailed] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [dismissedFallbackAt, setDismissedFallbackAt] = useState(0)
  const { toast, show, dismiss } = useToast()

  const requestId = useRef(0)
  const refresh = useCallback(async (): Promise<void> => {
    try {
      const id = ++requestId.current
      const next = await window.notifyAPI.getTrayPanelState()
      if (id === requestId.current) setSnapshot(next)
    } catch {
      // 保留上一次状态，下次刷新时重试；轮询失败不该刷屏
    }
  }, [])

  const refreshHistory = useCallback((): void => {
    void window.notifyAPI.getHistory().then((list) => setRecent(list.slice(0, 8))).catch(() => undefined)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target instanceof HTMLElement ? event.target : null
      // 下拉/弹层自己会处理 Esc，别顺手把整个托盘面板也关掉
      if (target?.closest('[data-radix-popper-content-wrapper], [role="dialog"], [role="listbox"]')) return
      event.preventDefault()
      try {
        void getCurrentWindow().hide().catch(() => undefined)
      } catch {
        // 纯浏览器预览没有 Tauri 窗口；Esc 只影响真实托盘
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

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

    void window.notifyAPI.getHistory().then((list) => alive && setRecent(list.slice(0, 8))).catch(() => undefined)
    const offConfig = window.notifyAPI.onConfigChanged((next) => {
      setConfig(next)
    })
    const offRefresh = window.notifyAPI.onTrayRefresh(() => {
      if (document.hidden) return
      void refresh()
      // 托盘可能一直开着：新提醒产生后「最近」也要跟着变，不能只刷新快照
      refreshHistory()
    })
    return () => {
      alive = false
      offConfig()
      offRefresh()
    }
  }, [refresh, refreshHistory, nonce])

  useEffect(() => {
    if (!config) return
    const media = window.matchMedia('(prefers-color-scheme: light)')
    const apply = (): void => {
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
      if (!document.hidden) refreshHistory()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [refreshHistory])

  const enabledItems = useMemo(
    () => config ? [...config.reminders, ...config.schedules].filter((item) => item.enabled) : [],
    [config]
  )

  /** 「最近」这块在固定高度里只有 71px：还有内容压在下面时给它一道渐隐 */
  const recentRef = useRef<HTMLDivElement | null>(null)
  const [recentMore, setRecentMore] = useState(false)
  const syncRecentMore = useCallback((): void => {
    const el = recentRef.current
    if (!el) return
    setRecentMore(el.scrollTop + el.clientHeight < el.scrollHeight - 1)
  }, [])
  useLayoutEffect(() => {
    const el = recentRef.current
    if (!el) return
    syncRecentMore()
    const observer = new ResizeObserver(syncRecentMore)
    observer.observe(el)
    return () => observer.disconnect()
  }, [recent, syncRecentMore])

  /** 托盘是全产品最后一个还没接错误面的窗口。这些动作的成功 toast 都排在 await 之后，
      不兜住异常就等于「点了没反应，再点还是没反应」，用户无从知道发生了什么。 */
  async function run(failMessage: string, op: () => Promise<void>): Promise<void> {
    try {
      await op()
    } catch {
      show(failMessage, 'error')
    }
  }

  function patch(p: Partial<Config>, message: string, kind: 'success' | 'info' = 'success'): Promise<void> {
    return run('保存失败，请重试', async () => {
      if (!config) return
      setConfig(await window.notifyAPI.setConfig(p))
      await refresh()
      show(message, kind)
      setPanel('status')
    })
  }

  function checkin(itemId: string, name: string): Promise<void> {
    return run('补打卡失败，请重试', async () => {
      await window.notifyAPI.checkin(itemId)
      await refresh()
      show(`已补打卡：${name}`)
      setPanel('status')
    })
  }

  /** 暂停态的「恢复」必须真的恢复，而不是再打开一次暂停时长 */
  function resume(): Promise<void> {
    return patch({ paused: false, pausedUntil: null }, '已恢复提醒')
  }

  function startFocus(minutes: number): Promise<void> {
    return run('开始专注失败，请重试', async () => {
      await window.notifyAPI.startFocus(minutes)
      await refresh()
      show(`已开始 ${minutes} 分钟专注`)
      setPanel('status')
    })
  }

  function stopFocus(): Promise<void> {
    return run('停止专注失败，请重试', async () => {
      await window.notifyAPI.stopPomodoro()
      await refresh()
      show('专注已停止', 'info')
    })
  }

  function applyProfile(id: string): Promise<void> {
    return run('切换模式失败，请重试', async () => {
      if (!config) return
      const profile = config.profiles.find((item) => item.id === id)
      const summary = profile ? describeProfile(toRefs(config.reminders, config.schedules), profile) : '模式已切换'
      setConfig(await window.notifyAPI.applyProfile(id))
      await refresh()
      show(profile ? `已切到「${profile.name}」· ${summary}` : summary, 'info')
    })
  }

  function clearProfile(): Promise<void> {
    return run('解除模式失败，请重试', async () => {
      if (!config) return
      setConfig(await window.notifyAPI.clearProfile())
      await refresh()
      show('已解除模式 · 每条提醒按自己的开关走', 'info')
    })
  }

  if (!config || !snapshot) {
    return (
      <div className="flex h-screen items-center justify-center bg-background px-3.5 text-sm text-muted-foreground">
        {loadFailed ? (
          <div className="w-full">
            <ErrorBlock text="读不到提醒状态" onRetry={() => setNonce((n) => n + 1)} />
          </div>
        ) : '正在载入…'}
      </div>
    )
  }

  const inEffect = profileInEffect(config)
  const activeProfile = inEffect.profile
  const autoControlled = inEffect.source === 'auto' && Boolean(activeProfile)
  const memberTotal = activeProfile
    ? memberCount(toRefs(config.reminders, config.schedules), activeProfile.itemIds)
    : 0
  /** 只把真正的系统通知兜底算作降级；直达消息不是失败，旧记录也不该常驻 */
  const fallback = todayFallbacks(recent)
  const showFallback = fallback.count > 0 && fallback.latestAt > dismissedFallbackAt
  const { status, pomodoro, today } = snapshot
  const tone = statusTone(status.kind)
  const nextBlock = nextReminderBlock(status.kind, snapshot.next?.ignoreQuiet)
  const pauseActive = config.paused || Boolean(config.pausedUntil && config.pausedUntil > Date.now())
  const progress = today.goalItems > 0
    ? Math.round((today.goalsCompleted / today.goalItems) * 100)
    : Math.min(100, today.checkins * 10)

  const toggle = (next: Panel): void => setPanel((current) => (current === next ? 'status' : next))

  return (
    <div className="anim-panel-in relative flex h-screen select-none flex-col overflow-hidden bg-background text-foreground">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3.5">
        <h1 className="sr-only">SoftNotify 托盘面板</h1>
        <span className="flex size-6 items-center justify-center rounded-md bg-primary/12 text-primary">
          <BellRing className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1 truncate text-ui font-semibold">SoftNotify</span>
        <Tooltip label="打开设置">
          <Button variant="ghost" size="icon" className="size-7" aria-label="打开设置" onClick={() => void window.notifyAPI.openMain('settings')}>
            <Settings2 className="size-4" />
          </Button>
        </Tooltip>
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <section className="flex shrink-0 items-center gap-2.5 border-b border-border px-3.5 py-2.5">
          <span className={cn('size-2 flex-none rounded-full', tone.dot)} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className={cn('text-ui font-semibold leading-tight', tone.text)}>{status.label}</div>
            <div className="mt-0.5 truncate text-note leading-tight text-muted-foreground">
              {pomodoro.active
                ? `还剩 ${formatCountdown(remainingMs)}`
                : status.resumeAt
                  ? formatResumeAt(status.resumeAt)
                  : status.detail}
            </div>
          </div>
          {!pomodoro.active && (
            <Button
              variant={pauseActive ? 'default' : 'secondary'}
              size="sm"
              className="flex-none"
              onClick={() => {
                if (pauseActive) void resume()
                else toggle('pause')
              }}
              aria-expanded={pauseActive ? undefined : panel === 'pause'}
            >
              {pauseActive ? <Play /> : <CirclePause />}
              {pauseActive ? '恢复' : '暂停'}
            </Button>
          )}
        </section>

        {showFallback && (
          <section className="flex shrink-0 items-center gap-1.5 border-b border-border bg-warning/10 px-3.5 py-1.5 text-note leading-tight text-warning">
            <BellOff className="size-3.5 flex-none" aria-hidden="true" />
            <button
              type="button"
              className="min-w-0 flex-1 cursor-pointer text-left"
              onClick={() => void window.notifyAPI.openMain('history')}
              title="查看提醒历史"
            >
              <span className="block truncate">最近 {fallback.count} 条提醒没走弹幕</span>
              <span className="block truncate text-[10px] font-normal opacity-85">已尝试系统通知 · 点此查看记录</span>
            </button>
            <button
              type="button"
              className="flex size-6 flex-none cursor-pointer items-center justify-center rounded-md hover:bg-warning/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              aria-label="关闭这条提示"
              title="关闭提示"
              onClick={() => setDismissedFallbackAt(fallback.latestAt)}
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </section>
        )}

        {panel === 'pause' ? (
          <section className="flex min-h-0 flex-1 flex-col border-b border-border px-2 py-2">
            <p className="flex-none px-1.5 pb-1 text-note text-muted-foreground">暂停后不会有任何提醒飘过</p>
            {pauseActive && (
              <button
                type="button"
                className="flex w-full flex-1 cursor-pointer items-center rounded-md bg-primary/12 px-2.5 text-left text-ui font-medium text-primary hover:bg-primary/18"
                onClick={() => void resume()}
              >
                恢复提醒
              </button>
            )}
            {PAUSE_OPTIONS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className="flex w-full flex-1 cursor-pointer items-center rounded-md flex-1 px-2.5 text-left text-ui hover:bg-accent"
                onClick={() => void patch(
                  { paused: false, pausedUntil: Date.now() + minutes * 60_000 },
                  `已暂停 ${minutes >= 60 ? `${minutes / 60} 小时` : `${minutes} 分钟`}`,
                  'info'
                )}
              >
                暂停 {minutes >= 60 ? `${minutes / 60} 小时` : `${minutes} 分钟`}
              </button>
            ))}
            <button
              type="button"
              className="flex w-full flex-1 cursor-pointer items-center rounded-md flex-1 px-2.5 text-left text-ui text-muted-foreground hover:bg-accent hover:text-foreground"
              onClick={() => void patch({ paused: true, pausedUntil: null }, '提醒已暂停', 'info')}
            >
              暂停直到手动恢复
            </button>
          </section>
        ) : panel === 'checkin' ? (
          <section className="flex min-h-0 flex-1 flex-col border-b border-border px-2 py-2">
            <p className="flex-none px-1.5 pb-1 text-note text-muted-foreground">补打卡</p>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {enabledItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="flex w-full cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-ui hover:bg-accent"
                  onClick={() => void checkin(item.id, item.name)}
                >
                  <Plus className="size-3.5 flex-none text-muted-foreground" aria-hidden="true" />
                  <span className="sr-only">补一次打卡：</span>
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  <span className="flex-none text-note tabular-nums text-muted-foreground">
                    {item.dailyGoal
                      ? `今天 ${today.byItem[item.id] ?? 0}/${item.dailyGoal}`
                      : `今天已记 ${today.byItem[item.id] ?? 0} 次`}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : panel === 'focus' ? (
          <section className="flex min-h-0 flex-1 flex-col border-b border-border px-2 py-2">
            <p className="flex-none px-1.5 pb-1 text-note text-muted-foreground">开始专注，期间自动静默其他提醒</p>
            {FOCUS_OPTIONS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className="flex w-full cursor-pointer items-center justify-between rounded-md px-1.5 py-2 text-left text-ui hover:bg-accent"
                onClick={() => void startFocus(minutes)}
              >
                专注 {minutes} 分钟
                <Timer className="size-3.5 text-muted-foreground" />
              </button>
            ))}
          </section>
        ) : (
          <section className="grid shrink-0 grid-cols-2 divide-x divide-border border-b border-border">
            <div className="min-w-0 px-3.5 py-2.5">
              <div className="mb-1 flex items-center gap-1.5 text-note text-muted-foreground">
                <AlarmClock className="size-3.5" />下一个提醒
              </div>
              {snapshot.next ? (
                <>
                  <div className="truncate text-ui font-medium" title={snapshot.next.name}>{snapshot.next.name}</div>
                  {nextBlock.blocked ? (
                    <div
                      className="mt-0.5 truncate text-xs font-medium text-warning"
                      title={`${nextBlock.label} · 原定 ${formatListTime(snapshot.next.at)}`}
                    >
                      原定 {formatListTime(snapshot.next.at)}
                    </div>
                  ) : (
                    <div className="mt-0.5 text-xs font-medium text-primary">{formatDistance(snapshot.next.at)}</div>
                  )}
                </>
              ) : (
                <div className="text-ui text-muted-foreground">暂无提醒</div>
              )}
            </div>
            <div className="min-w-0 px-3.5 py-2.5">
              <div className="mb-1 text-note text-muted-foreground">今日 {today.checkins} 次打卡</div>
              <div className="h-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-[width] duration-[400ms] ease-[var(--ease-signature)]" style={{ width: `${progress}%` }} />
              </div>
              <div className="mt-1 text-micro text-muted-foreground">
                {today.goalItems > 0
                  ? `${today.goalsCompleted}/${today.goalItems} 项目标完成`
                  : today.focusSessions > 0 ? `${today.focusSessions} 个专注` : '继续保持'}
              </div>
            </div>
          </section>
        )}

        <section className="grid shrink-0 grid-cols-2 gap-2 border-b border-border px-3.5 py-2.5">
          <Button
            variant={panel === 'checkin' ? 'default' : 'secondary'}
            size="sm"
            disabled={enabledItems.length === 0}
            aria-expanded={panel === 'checkin'}
            onClick={() => toggle('checkin')}
          >
            <Check />
            补打卡
          </Button>
          {pomodoro.active ? (
            <Button variant="secondary" size="sm" onClick={() => void stopFocus()}>
              <Square />
              停止专注
            </Button>
          ) : (
            <Button
              variant={panel === 'focus' ? 'default' : 'secondary'}
              size="sm"
              aria-expanded={panel === 'focus'}
              onClick={() => toggle('focus')}
            >
              <Timer />
              专注
            </Button>
          )}
        </section>

        {panel === 'status' && (
        <section className="flex min-h-0 flex-1 flex-col border-b border-border px-3.5 pt-1.5 pb-2">
          <div className="mb-0.5 flex flex-none items-center justify-between gap-2">
            <p className="text-note text-muted-foreground">最近</p>
            <button
              type="button"
              className="cursor-pointer rounded-sm px-1 text-note text-primary transition-colors hover:bg-accent hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              onClick={() => void window.notifyAPI.openMain('history')}
            >
              查看全部
            </button>
          </div>
          {/* 托盘窗口尺寸是定死的（360×460），列表能拿到的只有 71px：
              行距收到 23.5 才刚好放下 3 整行 —— 之前 27.5 的行高只能露 2.4 行，
              第 3 行整条被切在视野外，看起来像"只有两条记录"。
              还有内容在下面时压一道底部渐隐，明示这块能滚。 */}
          <div
            ref={recentRef}
            data-more={recentMore ? 'true' : undefined}
            onScroll={syncRecentMore}
            tabIndex={0}
            role="group"
            aria-label="最近提醒记录"
            className="tray-recent min-h-0 flex-1 overflow-y-auto rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            {recent.length === 0 ? (
              <p className="py-1 text-ui text-muted-foreground">还没有提醒记录</p>
            ) : (
              recent.map((entry) => (
                <div key={`${entry.at}`} className="flex items-center gap-2 py-0.5 text-ui">
                  <span className="min-w-0 flex-1 truncate" title={entry.text}>{entry.text}</span>
                  <span className="flex-none text-note tabular-nums text-muted-foreground">{formatListTime(entry.at)}</span>
                </div>
              ))
            )}
          </div>
        </section>
        )}

        <section className="flex shrink-0 items-center gap-2.5 px-3.5 py-2.5">
          <Layers3 className="size-4 flex-none text-muted-foreground" />
          <span
            className="min-w-0 flex-1 truncate text-ui"
            title={autoControlled ? '当前模式由定时规则控制；手动切换会在规则结束后生效' : undefined}
          >
            模式
            <span className="ml-1.5 text-note text-muted-foreground">
              {activeProfile ? `包含 ${memberTotal} 项${autoControlled ? ' · 定时' : ''}` : '各自独立'}
            </span>
          </span>
          {config.profiles.length > 0 && (
            <Select
              value={activeProfile?.id ?? config.activeProfile ?? 'custom'}
              disabled={autoControlled}
              onValueChange={(value) => {
                if (value === 'custom') void clearProfile()
                else void applyProfile(value)
              }}
            >
              <SelectTrigger
                className="h-8 w-28 text-xs"
                aria-label={autoControlled ? '当前模式由定时规则控制' : '切换模式'}
                title={autoControlled ? '定时规则生效中，手动切换会在规则结束后生效' : '切换模式'}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="custom">自定义组合</SelectItem>
                {config.profiles.map((profile) => <SelectItem key={profile.id} value={profile.id}>{profile.name}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
        </section>
      </main>

      <Toast toast={toast} position="tray-bar" onDismiss={dismiss} />

      <footer className="flex h-11 shrink-0 items-center gap-2 border-t border-border px-3">
        {panel !== 'status' ? (
          <Button variant="ghost" size="sm" onClick={() => setPanel('status')}>
            <ChevronLeft />
            返回
          </Button>
        ) : (
          <span className="px-1 text-note text-muted-foreground">今日 {today.focusSessions} 个专注</span>
        )}
        <Button className="ml-auto" variant="ghost" size="sm" onClick={() => void window.notifyAPI.openMain('today')}>
          打开 SoftNotify
        </Button>
      </footer>
    </div>
  )
}
