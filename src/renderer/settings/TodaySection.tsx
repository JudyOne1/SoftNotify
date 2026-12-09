import { useEffect, useMemo, useRef, useState } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import {
  AlarmClock,
  BellRing,
  CheckCircle2,
  ChevronRight,
  CirclePause,
  Flag,
  Layers3,
  Play,
  Repeat2,
  Settings2,
  Timer
} from 'lucide-react'
import type { Config, StatsSummary, TodoItem, TrayPanelSnapshot } from '@shared/types'
import { computeScheduleAt } from '@shared/schedule-core'
import { itemInEffect, profileInEffect, reminderKey, scheduleKey } from '@shared/profile-core'
import { inQuietHours } from '@shared/quiet'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DragStepper } from '@/components/drag-stepper'
import { SettingsSwitch } from '@/components/settings-switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { nextReminderBlock, statusTone } from '@/lib/status'
import { formatClock, formatCountdown, formatDistance, formatListTime, formatResumeAt } from '@/lib/format'
import { nextTodo, overdueTodos, todosDueToday } from '@shared/todo-core'
import { memberCount, toRefs } from '@/lib/profile'
import HistorySection from './HistorySection'
import StatsSection from './StatsSection'
import type { PomodoroState } from './usePomodoroState'

export type TodayView = 'overview' | 'stats' | 'history'

interface NextItem {
  id: string
  name: string
  at: number
  kind: 'interval' | 'schedule' | 'todo'
}

const FOCUS_PRESETS = [25, 45, 60]

interface Props {
  config: Config
  state: PomodoroState | null
  status: TrayPanelSnapshot['status'] | null
  today: TrayPanelSnapshot['today'] | null
  view: TodayView
  testingReminder: boolean
  onViewChange: (view: TodayView) => void
  onPatch: (patch: Partial<Config>) => void
  onStartFocus: (minutes: number) => void
  onStopFocus: () => void
  /** 专注状态读不到了：倒计时停在旧读数上，要说明而不是假装还在走 */
  focusUnreachable?: boolean
  onRetryFocusRead?: () => void
  onManageReminders: () => void
  onManageTodos: () => void
  onTodoDone: (id: string, done: boolean) => void
  onApplyProfile: (id: string) => void
  onClearProfile: () => void
  onTestReminder: () => void
  /** 历史记录点回来源提醒：跳到对应列表并高亮 */
  onOpenSource?: (itemId: string) => void
}

export default function TodaySection({
  config,
  state,
  status: statusSnapshot,
  today: todaySnapshot,
  view,
  testingReminder,
  onViewChange,
  onPatch,
  onStartFocus,
  onStopFocus,
  focusUnreachable,
  onRetryFocusRead,
  onManageReminders,
  onManageTodos,
  onTodoDone,
  onApplyProfile,
  onClearProfile,
  onTestReminder,
  onOpenSource
}: Props): React.JSX.Element {
  const [stats, setStats] = useState<StatsSummary | null>(null)
  const [nextItem, setNextItem] = useState<NextItem | null>(null)
  const [now, setNow] = useState(Date.now())
  const [ringBell, setRingBell] = useState(false)
  /* 自定义专注时长：默认只露三个预设，点「自定义」才把步进器摊出来，
     常用路径仍然是一次点击就开始，不多一步确认 */
  const [customFocus, setCustomFocus] = useState(false)
  const [customMinutes, setCustomMinutes] = useState(25)
  const ringTimer = useRef(0)

  useEffect(() => {
    if (view !== 'overview') return
    let alive = true

    const refresh = async (): Promise<void> => {
      const intervalItems = await Promise.all(
        config.reminders
          .filter((item) => itemInEffect(config, reminderKey(item.id), item.enabled))
          .map(async (item): Promise<NextItem | null> => {
            const at = await window.notifyAPI.nextFireFor(item.id)
            return at ? { id: item.id, name: item.name, at, kind: 'interval' } : null
          })
      )
      const scheduleItems = config.schedules
        .filter((item) => itemInEffect(config, scheduleKey(item.id), item.enabled))
        .map((item): NextItem | null => {
          const at = computeScheduleAt(item)
          return at > Date.now() ? { id: item.id, name: item.name, at, kind: 'schedule' } : null
        })
      const nextPendingTodo = nextTodo(config.todos)
      const todoItems: NextItem[] = nextPendingTodo
        ? [{ id: nextPendingTodo.todo.id, name: nextPendingTodo.todo.name, at: nextPendingTodo.at, kind: 'todo' }]
        : []
      const closest = [...intervalItems, ...scheduleItems, ...todoItems]
        .filter((item): item is NextItem => item !== null)
        .sort((a, b) => a.at - b.at)[0] ?? null
      const summary = await window.notifyAPI.getStats()
      if (alive) {
        setNextItem(closest)
        setStats(summary)
        setNow(Date.now())
      }
    }

    void refresh()
    const timer = setInterval(() => void refresh(), 30_000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [config.reminders, config.schedules, config.todos, view])

  const quietNow = inQuietHours(config.quietEnabled, config.quietStart, config.quietEnd)
  const pauseActive = config.paused || Boolean(config.pausedUntil && config.pausedUntil > Date.now())
  const fallbackStatus: TrayPanelSnapshot['status'] = state?.active
    ? state.phase === 'break'
      ? { kind: 'break', label: '休息中', detail: '休息结束后会提醒你', resumeAt: null }
      : { kind: 'focus', label: '专注中', detail: quietNow ? `其他提醒暂时静默 · 专注结束后仍静默到 ${config.quietEnd}` : '其他提醒暂时静默', resumeAt: null }
    : pauseActive
      ? { kind: 'paused', label: '已暂停', detail: '所有自动提醒暂时停止', resumeAt: config.pausedUntil ?? null }
      : quietNow
        ? { kind: 'quiet', label: '安静时段', detail: `${config.quietStart} - ${config.quietEnd} 自动静默`, resumeAt: null }
        : { kind: 'running', label: '正常运行', detail: '提醒会按计划出现', resumeAt: null }
  const status = statusSnapshot ?? fallbackStatus
  const tone = statusTone(status.kind)

  // 今日目标跟着「自己的开关」走，不跟着模式：打卡是通用的，
  // 工作模式不提醒你护眼，不代表你今天没护眼。和托盘的补打卡保持同一口径。
  const goalItems = useMemo(
    () => [...config.reminders, ...config.schedules].filter((item) => item.enabled && item.dailyGoal),
    [config.reminders, config.schedules]
  )
  const todayTodos = useMemo(() => todosDueToday(config.todos, new Date(now)), [config.todos, now])
  const overdue = useMemo(() => overdueTodos(config.todos, new Date(now)), [config.todos, now])
  const nextBlock = nextReminderBlock(status.kind)
  const inEffect = profileInEffect(config)
  const activeProfile = inEffect.profile
  const memberTotal = activeProfile
    ? memberCount(toRefs(config.reminders, config.schedules), activeProfile.itemIds)
    : 0
  const goalsCompleted = todaySnapshot?.goalsCompleted
    ?? goalItems.filter((item) => (stats?.todayByItem[item.id] ?? 0) >= (item.dailyGoal ?? 1)).length

  if (view === 'stats') return <StatsSection />
  if (view === 'history') return <HistorySection onOpenSource={onOpenSource} />

  return (
    <>
<section data-tour="overview" className="mb-3 overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
              <div className="flex items-center gap-3 px-4 py-3">
                <span className={cn('flex size-8 flex-none items-center justify-center rounded-md bg-primary/10', tone.text)}>
                  {pauseActive ? <CirclePause className="size-4.5" /> : <BellRing className="size-4.5" />}
                </span>
                <div className="min-w-0">
                  <div className={cn('text-sm font-semibold', tone.text)}>{status.label}</div>
                  <div className="mt-0.5 truncate text-xs text-muted-foreground">
                    {status.detail}
                    {status.resumeAt ? ` · ${formatResumeAt(status.resumeAt)}` : ''}
                  </div>
                </div>
                <PopoverPrimitive.Root>
                  <PopoverPrimitive.Trigger asChild>
                    <Button className="ml-auto flex-none" variant={pauseActive ? 'default' : 'secondary'} size="sm">
                      {pauseActive ? <Play /> : <CirclePause />}
                      {pauseActive ? '恢复提醒' : '暂停提醒'}
                    </Button>
                  </PopoverPrimitive.Trigger>
                  <PopoverPrimitive.Portal>
                    <PopoverPrimitive.Content
                      align="end"
                      side="bottom"
                      sideOffset={8}
                      className="anim-pop-in z-50 w-52 rounded-lg border border-border bg-popover p-1.5 shadow-[var(--neu-raised)]"
                    >
                      {pauseActive ? (
                        <PopoverPrimitive.Close asChild>
                          <button
                            type="button"
                            className="flex w-full cursor-pointer rounded-md px-3 py-2 text-left text-ui hover:bg-accent"
                            onClick={() => onPatch({ paused: false, pausedUntil: null })}
                          >
                            立即恢复提醒
                          </button>
                        </PopoverPrimitive.Close>
                      ) : (
                        <>
                          {[30, 60, 120].map((minutes) => (
                            <PopoverPrimitive.Close key={minutes} asChild>
                              <button
                                type="button"
                                className="flex w-full cursor-pointer rounded-md px-3 py-2 text-left text-ui hover:bg-accent"
                                onClick={() => onPatch({ paused: false, pausedUntil: Date.now() + minutes * 60_000 })}
                              >
                                暂停 {minutes >= 60 ? `${minutes / 60} 小时` : `${minutes} 分钟`}
                              </button>
                            </PopoverPrimitive.Close>
                          ))}
                          <PopoverPrimitive.Close asChild>
                            <button
                              type="button"
                              className="flex w-full cursor-pointer rounded-md px-3 py-2 text-left text-ui text-muted-foreground hover:bg-accent hover:text-foreground"
                              onClick={() => onPatch({ paused: true, pausedUntil: null })}
                            >
                              暂停直到手动恢复
                            </button>
                          </PopoverPrimitive.Close>
                        </>
                      )}
                    </PopoverPrimitive.Content>
                  </PopoverPrimitive.Portal>
                </PopoverPrimitive.Root>
              </div>

              <div className="divide-y divide-border border-t border-border">
                <div className="flex items-center gap-3 px-4 py-2.5 text-ui">
                  <span className="flex w-16 flex-none items-center gap-1.5 text-xs text-muted-foreground">
                    <AlarmClock className="size-3.5" />
                    下一个
                  </span>
                  {nextItem ? (
                    <>
                      <span className="min-w-0 flex-1 truncate text-value font-medium">{nextItem.name}</span>
                      {nextBlock.blocked ? (
                        <>
                          <span className="flex-none font-medium text-warning" title={`${nextBlock.label}：这条提醒不会响`}>
                            不会响
                          </span>
                          <span className="flex-none text-xs tabular-nums text-muted-foreground">
                            原定 {formatClock(nextItem.at)}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="flex-none text-value font-medium text-primary">{formatDistance(nextItem.at, now)}</span>
                          <span className="flex-none text-xs tabular-nums text-muted-foreground">{formatClock(nextItem.at)}</span>
                        </>
                      )}
                    </>
                  ) : (
                    <span className="text-muted-foreground">暂无启用的提醒</span>
                  )}
                </div>
                <div className="flex items-center gap-3 px-4 py-2.5 text-ui">
                  <span className="flex w-16 flex-none items-center gap-1.5 text-xs text-muted-foreground">
                    <CheckCircle2 className="size-3.5" />
                    今日
                  </span>
                  <span className="text-value font-medium">{stats?.todayTotal ?? 0} 次打卡</span>
                  <span className="text-xs text-muted-foreground">
                    {goalItems.length > 0
                    ? `${goalsCompleted}/${todaySnapshot?.goalItems ?? goalItems.length} 项目标达成`
                    : '尚未设置每日目标'}
                  </span>
                  {(todaySnapshot?.todosToday ?? 0) > 0 && (
                    <span className="text-xs text-muted-foreground">
                      待办 {todaySnapshot?.todosDoneToday ?? 0}/{todaySnapshot?.todosToday}
                    </span>
                  )}
                </div>
              </div>
</section>

<section className="mb-3 overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
                <span className="flex w-[76px] flex-none items-center gap-1.5 text-xs text-muted-foreground">
                  <Play className="size-3.5" />
                  {state?.active ? '专注中' : '开始专注'}
                </span>
                {state?.active ? (
                  <>
                    <span className={cn('font-mono text-sm font-semibold tabular-nums', focusUnreachable ? 'text-muted-foreground' : 'text-primary')}>
                      {formatCountdown(state.remainingMs)}
                    </span>
                    <span className={cn('text-xs', focusUnreachable ? 'text-warning' : 'text-muted-foreground')}>
                      {focusUnreachable
                        ? '状态读不到 · 这个时间可能已经停了'
                        : state.phase === 'break' ? '休息中，结束后提醒你' : '进行中，其他提醒已静默'}
                    </span>
                    {focusUnreachable && onRetryFocusRead && (
                      <button
                        type="button"
                        onClick={onRetryFocusRead}
                        className="ml-auto flex-none cursor-pointer rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                      >
                        重试
                      </button>
                    )}
                    <Button className="ml-auto flex-none" variant="secondary" size="sm" onClick={onStopFocus}>
                      停止
                    </Button>
                  </>
                ) : (
                  <>
                    {customFocus ? (
                      <>
                        <DragStepper
                          label="专注分钟"
                          allowEmpty={false}
                          value={customMinutes}
                          min={1}
                          max={180}
                          onChange={(v) => setCustomMinutes(v ?? 1)}
                        />
                        <span className="text-xs text-muted-foreground">分钟</span>
                        <Button size="sm" onClick={() => onStartFocus(customMinutes)}>开始</Button>
                        <button
                          type="button"
                          className="cursor-pointer rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                          onClick={() => setCustomFocus(false)}
                        >
                          收起
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="flex flex-wrap gap-1.5">
                          {FOCUS_PRESETS.map((minutes) => (
                            <button
                              key={minutes}
                              type="button"
                              onClick={() => onStartFocus(minutes)}
                              aria-label={`开始 ${minutes} 分钟专注`}
                              className="flex-none cursor-pointer whitespace-nowrap rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            >
                              {minutes} 分
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setCustomFocus(true)}
                            aria-label="自定义专注时长"
                            className="flex-none cursor-pointer whitespace-nowrap rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                          >
                            自定义…
                          </button>
                        </span>
                        <span className="ml-auto flex-none flex items-center gap-2 text-xs">
                          {focusUnreachable ? (
                            <>
                              <span className="text-warning">状态读不到 · 不知道现在是不是在专注</span>
                              {onRetryFocusRead && (
                                <button
                                  type="button"
                                  onClick={onRetryFocusRead}
                                  className="cursor-pointer rounded-md border border-border px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                >
                                  重试
                                </button>
                              )}
                            </>
                          ) : (state?.todayFocus ?? 0) > 0 ? (
                            <>
                              <Timer className="size-3.5" />
                              今日 {state?.todayFocus} 个
                            </>
                          ) : '开始后自动静默'}
                        </span>
                      </>
                    )}
                  </>
                )}
              </div>
              <div className="flex items-center gap-3 border-t border-border px-4 py-2.5">
                <span className="flex w-16 flex-none items-center gap-1.5 text-xs text-muted-foreground">
                  <Layers3 className="size-3.5" />
                  模式
                </span>
                <Select value={activeProfile?.id ?? 'custom'} onValueChange={(value) => {
                  if (value === 'custom') onClearProfile()
                  else onApplyProfile(value)
                }}>
                  <SelectTrigger className="h-8 w-40 text-ui leading-normal" aria-label="当前模式">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="custom">自定义组合</SelectItem>
                    {config.profiles.map((profile) => (
                      <SelectItem key={profile.id} value={profile.id}>{profile.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <span className="text-xs text-muted-foreground">
                  {activeProfile
                    ? `包含 ${memberTotal} 项${inEffect.source === 'auto' ? ' · 定时切换中' : ''}`
                    : `${config.reminders.filter((item) => item.enabled).length + config.schedules.filter((item) => item.enabled).length} 项提醒各自独立`}
                </span>
              </div>
              <div className="flex items-center gap-3 border-t border-border px-4 py-2.5">
                <span className="flex w-16 flex-none items-center gap-1.5 text-xs text-muted-foreground">
                  <Repeat2 className="size-3.5" />
                  循环
                </span>
                <span className="min-w-0 flex-1 text-ui">
                  自动循环
                  <span className="ml-2 text-xs text-muted-foreground">休息结束后自动开始下一轮</span>
                </span>
                <SettingsSwitch
                  aria-label="自动循环"
                  checked={config.pomodoroAutoLoop}
                  onCheckedChange={(value) => onPatch({ pomodoroAutoLoop: value })}
                />
              </div>
</section>

{(todayTodos.length > 0 || overdue.length > 0) && (
              <section className="mb-3 overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
                <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                  <h2 className="text-ui font-semibold">{todayTodos.length > 0 ? '今日待办' : '过期待办'}</h2>
                  <button
                    type="button"
                    className="flex min-h-6 cursor-pointer items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground"
                    onClick={onManageTodos}
                  >
                    查看全部 <ChevronRight className="size-3.5" />
                  </button>
                </div>
                <div className="px-4">
                  {todayTodos.length > 0 ? (
                    <>
                      {todayTodos.slice(0, 3).map((todo) => (
                        <TodoRow key={todo.id} todo={todo} now={now} onTodoDone={onTodoDone} />
                      ))}
                      {todayTodos.length > 3 && (
                        <button
                          type="button"
                          className="flex cursor-pointer items-center gap-0.5 py-2 text-left text-note text-muted-foreground transition-colors hover:text-foreground"
                          onClick={onManageTodos}
                        >
                          另有 {todayTodos.length - 3} 条今日待办 <ChevronRight className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {overdue.length > 0 && (
                        <button
                          type="button"
                          className="flex cursor-pointer items-center gap-0.5 py-2 text-left text-note text-warning transition-colors hover:opacity-80"
                          onClick={onManageTodos}
                        >
                          另有 {overdue.length} 条已过期 <ChevronRight className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="py-2 text-note text-muted-foreground">今天没有到点的待办；下面是之前还没勾掉的。</p>
                      {overdue.slice(0, 3).map((todo) => (
                        <TodoRow key={todo.id} todo={todo} now={now} onTodoDone={onTodoDone} />
                      ))}
                      {overdue.length > 3 && (
                        <button
                          type="button"
                          className="flex cursor-pointer items-center gap-0.5 py-2 text-left text-note text-warning transition-colors hover:opacity-80"
                          onClick={onManageTodos}
                        >
                          另有 {overdue.length - 3} 条过期待办 <ChevronRight className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </section>
)}

{goalItems.length > 0 && (
              <section className="mb-3 overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
                <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                  <h2 className="text-ui font-semibold">今日目标</h2>
                  <button
                    type="button"
                    className="flex min-h-6 cursor-pointer items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => onViewChange('stats')}
                  >
                    查看统计 <ChevronRight className="size-3.5" />
                  </button>
                </div>
                <div className="px-4">
                  {goalItems.slice(0, 3).map((item) => {
                    const done = stats?.todayByItem[item.id] ?? 0
                    const goal = item.dailyGoal ?? 1
                    const reached = done >= goal
                    return (
                      <div key={item.id} className="flex items-center gap-3 border-b border-border py-2 last:border-b-0">
                        <span className="min-w-0 flex-1 truncate text-ui" title={item.name}>{item.name}</span>
                        {item.priority === 'high' && <Flag className="size-3 flex-none text-warning" aria-label="重要提醒" />}
                        <div className="h-1.5 w-24 flex-none overflow-hidden rounded-full bg-muted">
                          <div
                            className={cn('h-full rounded-full transition-[width] duration-[400ms] ease-[var(--ease-signature)]', reached ? 'bg-success' : 'bg-primary')}
                            style={{ width: `${Math.min(100, Math.round((done / goal) * 100))}%` }}
                          />
                        </div>
                        <span className={cn('w-10 flex-none text-right text-xs tabular-nums', reached ? 'text-success' : 'text-muted-foreground')}>
                          {done}/{goal}
                        </span>
                      </div>
                    )
                  })}
                  {goalItems.length > 3 && (
                    <button
                      type="button"
                      className="flex cursor-pointer items-center gap-0.5 py-2 text-left text-note text-muted-foreground transition-colors hover:text-foreground"
                      onClick={() => onViewChange('stats')}
                    >
                      另有 {goalItems.length - 3} 项设有目标 <ChevronRight className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </section>
)}

{/* 一条目标都没设时说明打卡去了哪里，否则今日页看起来像漏了这块 */}
{goalItems.length === 0 && config.reminders.length + config.schedules.length > 0 && (
  <p className="mb-3 rounded-lg border border-dashed border-border px-4 py-2.5 text-ui leading-relaxed text-muted-foreground">
    这些提醒都没设每日目标，打卡仍会记进统计
  </p>
)}

<section className="flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
              <Button onClick={onManageReminders}>
                <Settings2 />
                管理提醒
              </Button>
              <Button
                variant="secondary"
                disabled={testingReminder}
                onClick={onTestReminder}
                onMouseEnter={() => {
                  window.clearTimeout(ringTimer.current)
                  ringTimer.current = window.setTimeout(() => setRingBell(true), 150)
                }}
                onMouseLeave={() => {
                  window.clearTimeout(ringTimer.current)
                  setRingBell(false)
                }}
              >
                <BellRing className={cn(ringBell && 'anim-bell-ring')} onAnimationEnd={() => setRingBell(false)} />
                {testingReminder ? '发送中…' : '预览弹幕'}
              </Button>
</section>
    </>
  )
}

function TodoRow({ todo, now, onTodoDone }: {
  todo: TodoItem
  now: number
  onTodoDone: (id: string, done: boolean) => void
}): React.JSX.Element {
  const done = Boolean(todo.doneAt)
  const overdue = !done && todo.dueAt < now
  return (
    <div className="flex items-center gap-2.5 border-b border-border py-2 last:border-b-0">
      <Checkbox
        checked={done}
        aria-label={done ? `取消完成「${todo.name}」` : `完成「${todo.name}」`}
        onCheckedChange={(value) => onTodoDone(todo.id, Boolean(value))}
      />
      <span className={cn('min-w-0 flex-1 truncate text-ui', done && 'text-muted-foreground line-through')} title={todo.name}>
        {todo.name}
      </span>
      {todo.priority === 'P0' && <Flag className="size-3 flex-none text-warning" aria-label="重要待办" />}
      <span className={cn('flex-none text-note tabular-nums', overdue ? 'text-warning' : 'text-muted-foreground')} title={formatClock(todo.dueAt, new Date(now))}>
        {done ? '已完成' : overdue ? '已过期' : formatListTime(todo.dueAt, new Date(now))}
      </span>
    </div>
  )
}
