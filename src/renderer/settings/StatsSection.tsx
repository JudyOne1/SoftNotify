import { useMemo, useState } from 'react'
import { Flame, Timer } from 'lucide-react'
import type { Config, TrayPanelSnapshot } from '@shared/types'
import { computeStreak } from '@shared/streak-core'
import { ActivityHeatmap } from '@/components/ui/activity-heatmap'
import PageActions from '@/components/page-actions'
import { Button } from '@/components/ui/button'
import { ErrorBlock } from '@/components/error-block'
import { Disclosure } from '@/components/disclosure'
import { cn } from '@/lib/utils'
import SegmentedControl from '@/components/arc/segmented-control/segmented-control'
import { useReviewData } from './useReviewData'

const VIEW_OPTIONS = [
  { value: 'calendar' as const, label: '按天' },
  { value: 'hours' as const, label: '按时段' }
]

type HeatView = 'calendar' | 'hours'

/** 回顾视图：活跃图 + 今日进度 + 导出。 */
export default function StatsSection({ config, today, statusFailed }: {
  config: Config
  today: TrayPanelSnapshot['today'] | null
  statusFailed: boolean
}): React.JSX.Element {
  // 只在打卡数变化时重读全年数据，专注倒计时等托盘更新直接使用今日快照。
  const { data: stats, failed: statsFailed, refresh } = useReviewData(window.notifyAPI.getStats, today?.checkins)
  const snapshot = statusFailed && stats ? null : today
  const byItem = snapshot?.byItem ?? stats?.todayByItem
  const total = snapshot?.checkins ?? stats?.todayTotal
  const focus = snapshot?.focusSessions ?? stats?.todayFocus
  const [view, setView] = useState<HeatView>('calendar')
  const [exported, setExported] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)

  const calendar = useMemo(() => {
    if (!stats) return []
    const today = new Date()
    const byDate = new Map(stats.checkinsPerDay.map((d) => [d.date, d.count]))
    const out: Array<{ date: string; value: number }> = []
    for (let i = 364; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(d.getDate() - i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      out.push({ date: key, value: byDate.get(key) ?? 0 })
    }
    return out
  }, [stats])

  const enabledItems = [...config.reminders, ...config.schedules].filter((item) => item.enabled)
  const goalItems = enabledItems.filter((item) => item.dailyGoal)
  const otherItems = enabledItems.filter((item) => !item.dailyGoal)

  async function exportStats(): Promise<void> {
    setExportFailed(false)
    try {
      const res = await window.notifyAPI.exportStats()
      if (res.failed) setExportFailed(true)
      else if (!res.canceled) {
        setExported(true)
        setTimeout(() => setExported(false), 1800)
      }
    } catch {
      setExportFailed(true)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageActions>
        <SegmentedControl
          label="活跃图视角"
          value={view}
          options={VIEW_OPTIONS}
          onValueChange={(next) => setView(next as HeatView)}
        />
        <Button variant="secondary" size="sm" onClick={() => void exportStats()}>
          导出 JSON
        </Button>
      </PageActions>

      <span role="status" aria-live="polite" className="empty:hidden text-right text-xs text-success">
        {exported ? '已导出' : ''}
      </span>
      {exportFailed && (
        <p className="text-right text-xs text-destructive">没能写入该位置，换一个文件夹再试</p>
      )}

      <div className="rounded-lg border border-border bg-card p-4 shadow-[var(--neu-raised)]">
        <Disclosure open={statsFailed}>
          <ErrorBlock text={stats ? '刷新失败，正在显示上次读取的活跃图' : '统计数据读取失败'} onRetry={refresh} className="py-3" />
        </Disclosure>
        {stats ? (
          <>
            <ActivityHeatmap
              mode={view}
              data={calendar}
              matrix={stats.checkinsByHour}
              rowLabels={['日', '一', '二', '三', '四', '五', '六']}
              weeks={53}
              minCell={7}
              weekStart={0}
              unit="次"
              rangeLabel="最近一年"
            />
            {calendar.every((d) => d.value === 0) && (
              <p className="pt-2 text-center text-note text-muted-foreground">最近 365 天还没有打卡记录</p>
            )}
          </>
        ) : !statsFailed && (
          <div className="flex flex-col gap-2 py-2" aria-busy="true">
            {[0, 1, 2, 3, 4, 5, 6].map((row) => (
              <div key={row} className="h-1.5 w-full animate-pulse rounded-full bg-muted" />
            ))}
            <div className="pt-3 text-center text-xs text-muted-foreground">正在读取最近 365 天…</div>
          </div>
        )}
      </div>

      <h2 className="mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">今日进度</h2>
      <div className="flex flex-col gap-2.5">
        {enabledItems.length === 0 && (
          <div className="rounded-lg p-4 text-center text-ui text-muted-foreground shadow-[var(--neu-inset-sm)]">
            没有启用中的提醒 · 启用一条后即可在此查看进度
          </div>
        )}
        {/* 与概览页「今日目标」同一份数据、同一套呈现：一张卡 + 分隔线，
            不要每条进度各占一张卡把页面拉长 */}
        {enabledItems.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
            <div className="divide-y divide-border px-4">
              {goalItems.map((r) => {
                const done = byItem?.[r.id] ?? 0
                const pct = Math.min(100, Math.round((done / (r.dailyGoal ?? 1)) * 100))
                const streak = computeStreak(stats?.itemDaily[r.id] ?? {}, r.dailyGoal ?? 1)
                return (
                  <div key={r.id} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1 truncate text-ui">
                      {r.name}
                      {streak > 0 && (
                        <span className="ml-1.5 inline-flex items-center gap-0.5 align-middle text-warning">
                          <Flame className="size-3" />
                          {streak}
                        </span>
                      )}
                    </span>
                    <div className={cn('h-2 w-28 flex-none overflow-hidden rounded-full bg-muted', !byItem && 'invisible')}>
                      <div className={cn('h-full rounded-full transition-[width] duration-[400ms] ease-[var(--ease-signature)]', pct >= 100 ? 'bg-success' : 'bg-primary')} style={{ width: `${pct}%` }} />
                    </div>
                    <span className={cn('w-10 flex-none text-right text-xs tabular-nums', pct >= 100 ? 'text-success' : 'text-muted-foreground')}>
                      {byItem ? done : '—'}/{r.dailyGoal}
                    </span>
                  </div>
                )
              })}
              {otherItems.length > 0 && (
                <>
                  <p className="py-2 text-xs text-muted-foreground">其他已启用的提醒</p>
                  {otherItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 py-2 text-ui">
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span className="flex-none tabular-nums text-muted-foreground">{byItem ? (byItem[item.id] ?? 0) : '—'} 次</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        )}
        {focus !== undefined && focus > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-3 text-ui text-muted-foreground shadow-[var(--neu-raised-sm)]">
            <Timer className="size-4 text-primary" />
            今日专注 {focus} 个
          </div>
        )}
        {total === 0 && (
          <div className="rounded-lg p-4 text-center text-ui text-muted-foreground shadow-[var(--neu-inset-sm)]">
            今天还没有打卡，点一下飘过的提醒就算完成
          </div>
        )}
      </div>
    </div>
  )
}
