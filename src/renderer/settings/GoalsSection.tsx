import type { Config } from '@shared/types'
import { Target } from 'lucide-react'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { cn } from '@/lib/utils'

interface GoalItem {
  id: string
  name: string
  goal: number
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
  todayByItem
}: {
  config: Config
  todayByItem: Record<string, number>
}): React.JSX.Element {
  const goals: GoalItem[] = [
    ...config.reminders.map((item) => ({ id: item.id, name: item.name, goal: item.dailyGoal ?? 0, enabled: item.enabled })),
    ...config.schedules.map((item) => ({ id: item.id, name: item.name, goal: item.dailyGoal ?? 0, enabled: item.enabled }))
  ]
    .filter((item) => item.enabled && item.goal > 0)
    .map(({ id, name, goal }) => ({ id, name, goal }))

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
                return (
                  <div key={item.id} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1 truncate text-ui">{item.name}</span>
                    <div className="h-2 w-32 flex-none overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          'h-full rounded-full transition-[width] duration-[400ms] ease-[var(--ease-signature)]',
                          reached ? 'bg-success' : 'bg-primary'
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className={cn('w-12 flex-none text-right text-xs tabular-nums', reached ? 'text-success' : 'text-muted-foreground')}>
                      {done}/{item.goal}
                    </span>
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
