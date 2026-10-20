import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Flame, Timer } from 'lucide-react'
import { ActivityCalendar } from 'react-activity-calendar'
import type { Config, StatsSummary } from '@shared/types'
import { computeStreak } from '@shared/streak-core'
import { Button } from '@/components/ui/button'
import { ErrorBlock } from '@/components/error-block'
import { Disclosure } from '@/components/disclosure'
import { cn } from '@/lib/utils'
import { Segmented } from '@/components/ui/segmented'

const METRIC_OPTIONS = [
  { value: 'checkins' as const, label: '打卡次数' },
  { value: 'usage' as const, label: '活跃时长' }
]

type Metric = 'checkins' | 'usage'

/** 回顾视图：活跃图 + 今日进度 + 导出。theme 为主窗口当前生效主题。 */
export default function StatsSection({ theme }: { theme: 'light' | 'dark' }): React.JSX.Element {
  const [stats, setStats] = useState<StatsSummary | null>(null)
  const [config, setConfig] = useState<Config | null>(null)
  const [statsFailed, setStatsFailed] = useState(false)
  const [configFailed, setConfigFailed] = useState(false)
  const [metric, setMetric] = useState<Metric>('checkins')
  const [exported, setExported] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)

  const load = useCallback((): void => {
    setStatsFailed(false)
    setConfigFailed(false)
    void window.notifyAPI.getStats().then(
      (next) => setStats(next),
      () => setStatsFailed(true)
    )
    void window.notifyAPI.getConfig().then(
      (next) => setConfig(next),
      () => setConfigFailed(true)
    )
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const calendar = useMemo(() => {
    if (!stats) return []
    const today = new Date()
    const byDate = new Map(stats.checkinsPerDay.map((d) => [d.date, d.count]))
    const out: Array<{ date: string; count: number; level: number }> = []
    for (let i = 364; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(d.getDate() - i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      if (metric === 'checkins') {
        const count = byDate.get(key) ?? 0
        out.push({ date: key, count, level: count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 10 ? 3 : 4 })
      } else {
        const minutes = stats.activeMinutes[key] ?? 0
        out.push({ date: key, count: minutes, level: minutes === 0 ? 0 : minutes < 120 ? 1 : minutes < 240 ? 2 : minutes < 360 ? 3 : 4 })
      }
    }
    return out
  }, [stats, metric])

  /* 53 周网格约 440px 宽，最小窗里溢出的那 116px 全在最右边 —— 也就是最近三周和「今天」。
     默认 scrollLeft=0 恰好把最该看的东西留在屏幕外，所以画出来就先滚到头。 */
  const calRef = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const el = calRef.current
    if (el && el.scrollWidth > el.clientWidth) el.scrollLeft = el.scrollWidth
  }, [calendar])

  const allItems = [...(config?.reminders ?? []), ...(config?.schedules ?? [])]
  const goalItems = allItems.filter((item) => item.enabled && item.dailyGoal)
  const otherItems = allItems.filter((item) => item.enabled && !item.dailyGoal)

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
      <div className="flex items-center justify-end gap-2">
        <Segmented label="统计口径" value={metric} options={METRIC_OPTIONS} onChange={setMetric} className="w-44" />
        <Button variant="secondary" size="sm" onClick={() => void exportStats()}>
          导出 JSON
        </Button>
        {exported && <span className="text-xs text-success">已导出</span>}
        {exportFailed && (
          <span className="text-xs text-destructive">没能写入该位置，换一个文件夹再试</span>
        )}
      </div>

      <div ref={calRef} className="overflow-x-auto rounded-lg bg-card p-4 shadow-[var(--neu-raised)]">
        {stats ? (
          /* 53 周网格固定约 440px：不给 min-width 的话窄窗口下 SVG 直接被容器裁掉，
             容器又因为子元素宽度 100% 而报不出 overflow，后几个月既看不见也滚不到 */
          <div className="min-w-[440px]">
            <ActivityCalendar
            data={calendar}
            theme={{
              light: ['#e3e6ec', '#c6e9fb', '#7dd3fc', '#38bdf8', '#0284c7'],
              dark: ['#1e2430', '#164e63', '#0e7490', '#22d3ee', '#67e8f9']
            }}
            colorScheme={theme}
            fontSize={11}
            blockSize={6}
            blockMargin={2}
            blockRadius={2}
            labels={{
              // 数据窗口固定是「最近 365 天」，跨年时 {{year}} 会写成首日年份（如 2025）
              totalCount: metric === 'checkins' ? '最近一年共 {{count}} 次打卡' : '最近一年共 {{count}} 分钟活跃',
              months: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'],
              weekdays: ['日', '一', '二', '三', '四', '五', '六'],
              legend: { less: '少', more: '多' }
            }}
            />
          </div>
        ) : statsFailed ? (
          <Disclosure open animateOnMount>
            <ErrorBlock text="统计数据读取失败，重试即可恢复" onRetry={load} className="py-3" />
          </Disclosure>
        ) : (
          <div className="flex flex-col gap-2 py-2" aria-busy="true">
            {[0, 1, 2, 3, 4, 5, 6].map((row) => (
              <div key={row} className="h-1.5 w-full animate-pulse rounded-full bg-muted" />
            ))}
            <div className="pt-3 text-center text-xs text-muted-foreground">正在读取最近 365 天…</div>
          </div>
        )}
        {stats && calendar.every((d) => d.count === 0) && (
          <p className="pt-2 text-center text-note text-muted-foreground">
            {metric === 'checkins' ? '最近 365 天还没有打卡记录' : '最近 365 天还没有活跃时长记录'}
          </p>
        )}
      </div>

      <h2 className="mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">今日进度</h2>
      <div className="flex flex-col gap-2.5">
        <Disclosure open={configFailed}>
          <ErrorBlock text="读不到提醒配置，今日进度暂不可用" onRetry={load} />
        </Disclosure>
        {config && !configFailed && goalItems.length === 0 && otherItems.length === 0 && (
          <div className="rounded-lg p-4 text-center text-ui text-muted-foreground shadow-[var(--neu-inset-sm)]">
            没有启用中的提醒 · 启用一条后即可在此查看进度
          </div>
        )}
        {goalItems.map((r) => {
          const done = stats?.todayByItem[r.id] ?? 0
          const pct = Math.min(100, Math.round((done / (r.dailyGoal ?? 1)) * 100))
          const streak = computeStreak(stats?.itemDaily[r.id] ?? {}, r.dailyGoal ?? 1)
          return (
            <div key={r.id} className="flex items-center gap-3 rounded-lg bg-card px-3 py-2.5 shadow-[var(--neu-raised-sm)]">
              <span className="min-w-0 flex-1 truncate text-ui">
                {r.name}
                {streak > 0 && (
                  <span className="ml-1.5 inline-flex items-center gap-0.5 align-middle text-warning">
                    <Flame className="size-3" />
                    {streak}
                  </span>
                )}
              </span>
              <div className="h-1.5 w-28 flex-none overflow-hidden rounded-full bg-muted">
                <div className={cn('h-full rounded-full transition-[width] duration-[400ms] ease-[var(--ease-signature)]', pct >= 100 ? 'bg-success' : 'bg-primary')} style={{ width: `${pct}%` }} />
              </div>
              <span className={cn('w-10 flex-none text-right text-xs tabular-nums', pct >= 100 ? 'text-success' : 'text-muted-foreground')}>
                {done}/{r.dailyGoal}
              </span>
            </div>
          )
        })}
        {otherItems.length > 0 && (
          <div className="rounded-lg bg-card px-3 py-1 shadow-[var(--neu-raised-sm)]">
            <p className="py-2 text-xs text-muted-foreground">其他已启用的提醒</p>
            {otherItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 border-t border-border py-2 text-ui">
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <span className="flex-none tabular-nums text-muted-foreground">{stats?.todayByItem[item.id] ?? 0} 次</span>
              </div>
            ))}
          </div>
        )}
        {stats && stats.todayFocus > 0 && (
          <div className="flex items-center gap-2 rounded-lg bg-card p-3 text-ui text-muted-foreground shadow-[var(--neu-raised-sm)]">
            <Timer className="size-4 text-primary" />
            今日专注 {stats.todayFocus} 个
          </div>
        )}
        {stats?.todayTotal === 0 && (
          <div className="rounded-lg p-4 text-center text-ui text-muted-foreground shadow-[var(--neu-inset-sm)]">
            今天还没有打卡，点一下飘过的提醒就算完成
          </div>
        )}
      </div>
    </div>
  )
}
