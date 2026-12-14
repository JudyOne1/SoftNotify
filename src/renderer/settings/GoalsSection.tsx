import { useEffect, useMemo, useState } from 'react'
import type { Config, StatsSummary } from '@shared/types'
import { computeStreak } from '@shared/streak-core'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { Flame, MoreHorizontal, Target } from 'lucide-react'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { cn } from '@/lib/utils'

/** 最近 N 天的 YYYY-MM-DD（含今天），按时间从旧到新 */
function lastDays(count: number): string[] {
  const out: string[] = []
  const today = new Date()
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
  }
  return out
}

interface GoalItem {
  id: string
  name: string
  goal: number
  source: 'reminder' | 'schedule'
}

/**
 * 目标页：把设了「每日目标」的提醒集中看。
 *
 * 顶部一个环形总览（今日所有目标的完成比例），下面每条目标一行横向进度条——
 * 多个目标要互相比较，对齐在同一基线上的横条一眼就能比出长短；环形只适合
 * 表达一个「总计」比例。
 */
export default function GoalsSection({
  config,
  todayByItem,
  onOpenItem,
  onChangeGoal,
  onCheckin
}: {
  config: Config
  todayByItem: Record<string, number>
  onOpenItem: (id: string, source: 'reminder' | 'schedule') => void
  onChangeGoal: (source: 'reminder' | 'schedule', id: string, goal: number) => void
  /** 不在弹幕上点完成、自己另外完成了一次：手动记一笔 */
  onCheckin: (source: 'reminder' | 'schedule', id: string) => void
}): React.JSX.Element {
  const [stats, setStats] = useState<StatsSummary | null>(null)
  const dayKeys = useMemo(() => lastDays(7), [])
  // itemDaily 只在 stats 里（今日进度已经从设置页传进来了），自己取一次，30 秒刷新
  useEffect(() => {
    let alive = true
    const load = (): void => {
      void window.notifyAPI
        .getStats()
        .then((next) => {
          if (alive) setStats(next)
        })
        .catch(() => undefined)
    }
    load()
    const timer = window.setInterval(load, 30_000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [todayByItem])

  const goals: GoalItem[] = [
    ...config.reminders.flatMap((item) =>
      item.enabled && (item.dailyGoal ?? 0) > 0
        ? [{ id: item.id, name: item.name, goal: item.dailyGoal ?? 0, source: 'reminder' as const }]
        : []
    ),
    ...config.schedules.flatMap((item) =>
      item.enabled && (item.dailyGoal ?? 0) > 0
        ? [{ id: item.id, name: item.name, goal: item.dailyGoal ?? 0, source: 'schedule' as const }]
        : []
    )
  ]

  const totalGoal = goals.reduce((sum, item) => sum + item.goal, 0)
  const totalDone = goals.reduce((sum, item) => sum + Math.min(item.goal, todayByItem[item.id] ?? 0), 0)
  const percent = totalGoal > 0 ? Math.min(1, totalDone / totalGoal) : 0
  const doneGoals = goals.filter((item) => (todayByItem[item.id] ?? 0) >= item.goal).length

  return (
    <>
      {goals.length === 0 ? (
        <SettingsGroup icon={<Target />} title="还没有目标" hint="在间隔提醒或定时日程里给一条提醒设「每天做几次」，它就会出现在这里">
          <SettingsRow label="怎么设置目标" hint="打开任意一条提醒的编辑面板，填上「每日目标」次数即可">
            <span className="text-note text-muted-foreground">去「间隔提醒」里看看</span>
          </SettingsRow>
        </SettingsGroup>
      ) : (
        <>
          <section className="mb-4 flex items-center gap-5 overflow-hidden rounded-lg border border-border bg-card px-5 py-5 shadow-[var(--neu-raised-sm)]">
            <ProgressRing percent={percent} />
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">今日总进度</p>
              <p className="mt-0.5 text-2xl font-semibold tabular-nums">
                {totalDone}
                <span className="text-base font-normal text-muted-foreground"> / {totalGoal} 次</span>
              </p>
              <p className="mt-1 text-note text-muted-foreground tabular-nums">
                {doneGoals} / {goals.length} 项已达标
              </p>
            </div>
          </section>

          <section className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
            <div className="divide-y divide-border px-4">
              {goals.map((item) => {
                const done = todayByItem[item.id] ?? 0
                const pct = Math.min(100, Math.round((done / item.goal) * 100))
                const reached = done >= item.goal
                const streak = computeStreak(stats?.itemDaily[item.id] ?? {}, item.goal)
                return (
                  <div key={`${item.source}:${item.id}`} className="flex items-center gap-2.5 py-3">
                    {/* 名字块：名字（点了跳去提醒）+ 连续达标天数 + 近 7 天点阵 */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenItem(item.id, item.source)}
                          className="min-w-0 truncate text-left text-ui transition-colors hover:text-primary"
                          title="去这条提醒里修改"
                        >
                          {item.name}
                        </button>
                        {streak > 0 && (
                          <span className="inline-flex flex-none items-center gap-0.5 text-xs text-warning tabular-nums" title={`连续 ${streak} 天达标`}>
                            <Flame className="size-3" />
                            {streak}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex items-center gap-1">
                        {dayKeys.map((key, index) => {
                          const count = stats?.itemDaily[item.id]?.[key] ?? 0
                          const hit = count >= item.goal
                          return (
                            <span
                              key={key}
                              title={`${key === dayKeys[dayKeys.length - 1] ? '今天' : key}：${Math.min(count, item.goal)}/${item.goal}`}
                              className={cn(
                                'size-1.5 rounded-full',
                                hit ? 'bg-success' : count > 0 ? 'bg-primary/50' : 'bg-muted-foreground/25',
                                index === dayKeys.length - 1 && 'ring-1 ring-foreground/20 ring-offset-1 ring-offset-card'
                              )}
                            />
                          )
                        })}
                      </div>
                    </div>
                    <div className="h-2 w-32 flex-none overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          'h-full rounded-full transition-[width] duration-[400ms] ease-[var(--ease-signature)]',
                          reached ? 'bg-success' : 'bg-primary'
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className={cn('w-10 flex-none text-right text-xs tabular-nums', reached ? 'text-success' : 'text-muted-foreground')}>
                      {done}/{item.goal}
                    </span>
                    {/* 手动记一笔：没有在弹幕上点完成、但自己完成了也能加进度 */}
                    <button
                      type="button"
                      onClick={() => onCheckin(item.source, item.id)}
                      title="自己完成了一次，手动记一笔"
                      aria-label={`给「${item.name}」记一次完成`}
                      className="flex-none rounded-full border border-border px-2 py-0.5 text-xs tabular-nums text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
                    >
                      ＋1
                    </button>
                    {/* 目标次数收进一个小菜单里改，不再摊在行外面 */}
                    <PopoverPrimitive.Root>
                      <PopoverPrimitive.Trigger asChild>
                        <button
                          type="button"
                          aria-label={`调整「${item.name}」的每日目标`}
                          title="调整每日目标"
                          className="grid size-6 flex-none place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <MoreHorizontal className="size-4" />
                        </button>
                      </PopoverPrimitive.Trigger>
                      <PopoverPrimitive.Portal>
                        <PopoverPrimitive.Content
                          align="end"
                          sideOffset={6}
                          className="anim-pop-in z-50 w-52 rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-[var(--neu-raised)]"
                        >
                          <p className="px-1 pb-1 text-note text-muted-foreground">每日目标</p>
                          <div className="flex items-center justify-between gap-2 px-1">
                            <button
                              type="button"
                              aria-label="减少每天的目标次数"
                              disabled={item.goal <= 1}
                              onClick={() => onChangeGoal(item.source, item.id, item.goal - 1)}
                              className="grid size-7 place-items-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                            >
                              −
                            </button>
                            <span className="text-ui tabular-nums">{item.goal} 次 / 天</span>
                            <button
                              type="button"
                              aria-label="增加每天的目标次数"
                              disabled={item.goal >= 99}
                              onClick={() => onChangeGoal(item.source, item.id, item.goal + 1)}
                              className="grid size-7 place-items-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                            >
                              +
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenItem(item.id, item.source)}
                            className="mt-1.5 w-full rounded-md px-1 py-1 text-left text-note text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            去修改这条提醒 →
                          </button>
                        </PopoverPrimitive.Content>
                      </PopoverPrimitive.Portal>
                    </PopoverPrimitive.Root>
                  </div>
                )
              })}
            </div>
          </section>
        </>
      )}
    </>
  )
}

/** 环形进度：从 12 点方向顺时针画，进度用 stroke-dashoffset 过渡 */
function ProgressRing({ percent }: { percent: number }): React.JSX.Element {
  const radius = 34
  const circumference = 2 * Math.PI * radius
  const offset = circumference * (1 - Math.max(0, Math.min(1, percent)))
  return (
    <svg viewBox="0 0 88 88" className="size-24 flex-none" role="img" aria-label={`今日总进度 ${Math.round(percent * 100)}%`}>
      <circle cx="44" cy="44" r={radius} fill="none" stroke="var(--muted)" strokeWidth="9" />
      <circle
        cx="44"
        cy="44"
        r={radius}
        fill="none"
        stroke="var(--primary)"
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform="rotate(-90 44 44)"
        style={{ transition: 'stroke-dashoffset 600ms var(--ease-decel)' }}
      />
      <text x="44" y="49" textAnchor="middle" className="fill-foreground text-[17px] font-semibold tabular-nums">
        {Math.round(percent * 100)}%
      </text>
    </svg>
  )
}
