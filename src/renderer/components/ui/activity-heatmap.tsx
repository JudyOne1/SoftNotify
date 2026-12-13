import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { ChevronRight } from 'lucide-react'
import { Disclosure } from '@/components/disclosure'
import { clamp, fullFmt, Tooltip, useDismissOutside, useElementWidth } from '@/lib/chart-primitives'
import { cn } from '@/lib/utils'

export interface HeatDay {
  /** "YYYY-MM-DD" 或 Date */
  date: string | Date
  value: number
}

export interface ActivityHeatmapProps {
  /** calendar：一天一格（GitHub 风格）· hours：星期 × 小时网格 */
  mode?: 'calendar' | 'hours'
  /** calendar 模式的数据 */
  data?: HeatDay[]
  /** hours 模式：7 行 × 24 列 */
  matrix?: number[][]
  /** hours 模式的行名 */
  rowLabels?: string[]
  /** 最多显示多少周；容器变窄时会自动少显示几周，而不是把格子压扁 */
  weeks?: number
  /** 最后一天（默认取数据里的最新日期） */
  endDate?: string | Date
  /** 0 = 周日，1 = 周一 */
  weekStart?: 0 | 1
  color?: string
  /** 气泡与汇总里的量词，如「次」「分钟」 */
  unit?: string
  /** hours 模式的统计窗口，如「最近一年」；不传则汇总只说总数 */
  rangeLabel?: string
  /** 小于这个格子边长（px）时开始丢周（默认 11） */
  minCell?: number
  animated?: boolean
  ariaLabel?: string
  className?: string
}

const DAY_MS = 86_400_000
const toDay = (d: string | Date): number | null => {
  if (d instanceof Date) return isNaN(+d) ? null : Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS)
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d)
  if (m) return Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS)
  const p = new Date(d)
  return isNaN(+p) ? null : toDay(p)
}
/** 0 = 周日 */
const weekday = (day: number): number => (((day + 4) % 7) + 7) % 7
/* zh-CN 的 numeric month+day 会输出 12/26，这里自己拼成 12月26日 */
const dayTitle = (date: Date): string => `${date.getUTCMonth() + 1}月${date.getUTCDate()}日`
const weekdayFmt = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'UTC' })
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const LEVEL_MIX = [0, 28, 52, 76, 100]
/* 默认值必须是稳定引用：否则每次 hover 重渲染都会生成新数组，
   model 的 useMemo 跟着整张图重算 */
const HOUR_ROWS = ['一', '二', '三', '四', '五', '六', '日']
const NO_DATA: HeatDay[] = []

interface HeatCell {
  c: number
  r: number
  v: number
  title: string
  /** calendar 模式的 UTC 日序号，供按月汇总使用 */
  day?: number
}

export function ActivityHeatmap({
  mode = 'calendar',
  data = NO_DATA,
  matrix,
  rowLabels = HOUR_ROWS,
  weeks = 53,
  endDate,
  weekStart = 0,
  color = '#34d399',
  unit = '次',
  rangeLabel,
  minCell = 11,
  animated = true,
  ariaLabel,
  className
}: ActivityHeatmapProps): React.JSX.Element {
  const [rootRef, width] = useElementWidth<HTMLDivElement>(720)
  const [active, setActive] = useState<{ c: number; r: number } | null>(null)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  useDismissOutside(wrapRef, active !== null, useCallback(() => setActive(null), []))
  /* 换视图时旧格子的行列含义已经变了，选中态必须清掉 */
  useEffect(() => {
    setActive(null)
  }, [mode])

  const hours = mode === 'hours'
  const narrow = width < 440
  const LW = hours ? (narrow ? 30 : 36) : narrow ? 18 : 30
  const TOP = 18
  /* 行间距跟着窗口收一档：默认 680px 窗口下能把「最近一年」留住大半，
     再窄才靠少显示几周来保格子尺寸 */
  const gap = hours ? (narrow ? 2 : 3) : narrow ? 2 : 3
  const innerW = Math.max(40, width - LW)

  /* 能塞下几列；放不下就少显示最近的周，而不是横向溢出 */
  const cols = hours ? 24 : clamp(Math.min(weeks, Math.floor((innerW + gap) / (minCell + gap))), 4, weeks)
  const cw = (innerW - (cols - 1) * gap) / cols
  const cell = hours ? cw : Math.min(cw, 16)
  const ch = hours ? clamp(cw, 10, 22) : cell
  const cwEff = hours ? cw : cell

  const model = useMemo(() => {
    const out: HeatCell[] = []
    let first = 0
    let endDay = 0
    if (hours) {
      const m = matrix ?? []
      for (let r = 0; r < 7; r++)
        for (let c = 0; c < 24; c++) {
          const v = Math.max(0, Number(m[r]?.[c]) || 0)
          const name = rowLabels[r] ?? ''
          out.push({ c, r, v, title: `${name.length === 1 ? `周${name}` : name} · ${String(c).padStart(2, '0')}:00` })
        }
    } else {
      const map = new Map<number, number>()
      let maxDay = -Infinity
      for (const d of data) {
        const day = toDay(d.date)
        if (day === null) continue
        map.set(day, (map.get(day) ?? 0) + (Number.isFinite(d.value) ? Math.max(0, d.value) : 0))
        maxDay = Math.max(maxDay, day)
      }
      endDay = (endDate ? toDay(endDate) : null) ?? (isFinite(maxDay) ? maxDay : (toDay(new Date()) as number))
      const lastColStart = endDay - ((weekday(endDay) - weekStart + 7) % 7)
      first = lastColStart - (cols - 1) * 7
      for (let c = 0; c < cols; c++)
        for (let r = 0; r < 7; r++) {
          const day = first + c * 7 + r
          if (day > endDay) continue
          const date = new Date(day * DAY_MS)
          out.push({ c, r, v: map.get(day) ?? 0, title: `${dayTitle(date)} ${weekdayFmt.format(date)}`, day })
        }
    }
    /* 分位阈值让 0 之外的颜色铺得开；只有一天有数时它仍是 1 级，靠汇总和气泡兜底可读性 */
    const nz = out.filter((x) => x.v > 0).map((x) => x.v).sort((a, b) => a - b)
    const q = (p: number): number => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] ?? 0
    const t1 = q(0.25)
    const t2 = q(0.5)
    const t3 = q(0.75)
    const level = (v: number): number => (v <= 0 ? 0 : v <= t1 ? 1 : v <= t2 ? 2 : v <= t3 ? 3 : 4)
    const total = out.reduce((s, x) => s + x.v, 0)
    const best = out.reduce<HeatCell | null>((b, x) => (!b || x.v > b.v ? x : b), null)
    return { cells: out, level, total, best, first, endDay, active: nz.length }
  }, [hours, matrix, rowLabels, data, endDate, weekStart, cols])

  const byKey = useMemo(() => new Map(model.cells.map((x) => [`${x.c}:${x.r}`, x])), [model.cells])
  const gx = (c: number): number => LW + c * (cwEff + gap)
  const gy = (r: number): number => TOP + r * (ch + gap)
  const svgH = TOP + 7 * ch + 6 * gap + 2

  const topLabels = useMemo(() => {
    const out: { c: number; text: string }[] = []
    if (hours) {
      const every = cwEff < 14 ? 6 : 3
      for (let c = 0; c < 24; c += every) out.push({ c, text: String(c) })
    } else {
      let prev = -1
      let lastC = -9
      /* 末尾那个月常常只剩一两列：标签按列宽估算下来会顶出 svg 右边界，
         被卡片的 overflow 裁掉半个字。放不下就不画这个标签。 */
      const fits = (c: number, text: string): boolean => LW + c * (cwEff + gap) + text.length * 9 <= width
      for (let c = 0; c < cols; c++) {
        const m = new Date((model.first + c * 7) * DAY_MS).getUTCMonth()
        if (m !== prev) {
          const text = `${m + 1}月`
          if (prev !== -1 && c - lastC >= 3 && c <= cols - 2 && fits(c, text)) {
            out.push({ c, text })
            lastC = c
          } else if (prev === -1 && cols > 6 && fits(c, text)) {
            out.push({ c, text })
            lastC = c
          }
          prev = m
        }
      }
    }
    return out
  }, [hours, cols, cwEff, model.first, width])

  const rowNames = hours
    ? rowLabels.map((l, r) => ({ r, text: narrow ? l.slice(0, 1) : l })).filter((x) => !narrow || x.r % 2 === 0)
    : [1, 3, 5].map((k) => {
        const r = (k - weekStart + 7) % 7
        return { r, text: WEEKDAYS[k] }
      })

  const locate = (e: ReactPointerEvent<SVGRectElement>): void => {
    /* 覆盖层自己就从 (LW, TOP) 起算，box.left/top 已经含了这段偏移；
       再减一次会整体歪到左上（大约左 3 列、上 2 行）—— 上游源码就是这里错了 */
    const box = e.currentTarget.getBoundingClientRect()
    const c = Math.floor((e.clientX - box.left) / (cwEff + gap))
    const r = Math.floor((e.clientY - box.top) / (ch + gap))
    if (c < 0 || r < 0 || c >= cols || r > 6 || !byKey.has(`${c}:${r}`)) {
      setActive(null)
      return
    }
    setActive({ c, r })
  }
  const onKey = (e: ReactKeyboardEvent): void => {
    const dc = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    const dr = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (e.key === 'Escape') {
      setActive(null)
      return
    }
    if (!dc && !dr) return
    e.preventDefault()
    setActive((a) => {
      const from = a ?? { c: cols - 1, r: 0 }
      const next = { c: clamp(from.c + dc, 0, cols - 1), r: clamp(from.r + dr, 0, 6) }
      return byKey.has(`${next.c}:${next.r}`) ? next : from
    })
  }

  const cur = active ? byKey.get(`${active.c}:${active.r}`) : null
  const total = model.total
  const shownWeeks = Math.ceil((model.endDay - model.first + 1) / 7)
  const summary = hours
    ? `${rangeLabel ? `${rangeLabel}共` : '共'} ${fullFmt.format(total)} ${unit}`
    : shownWeeks >= 52
      ? `最近一年共 ${fullFmt.format(total)} ${unit}`
      : `最近 ${shownWeeks} 周共 ${fullFmt.format(total)} ${unit}`
  const lvlFill = (l: number): CSSProperties =>
    l === 0 ? {} : { fill: `color-mix(in srgb, ${color} ${LEVEL_MIX[l]}%, transparent)` }

  /** 给键盘/读屏一份不依赖悬停的读数：按月（日历）或按星期（时段）汇总 */
  const summaryRows = useMemo(() => {
    if (hours) {
      return Array.from({ length: 7 }, (_, r) => {
        let rowTotal = 0
        let peakHour = -1
        let peakValue = 0
        for (const x of model.cells) {
          if (x.r !== r) continue
          rowTotal += x.v
          if (x.v > peakValue) {
            peakValue = x.v
            peakHour = x.c
          }
        }
        const raw = rowLabels[r] ?? ''
        return {
          key: `row-${r}`,
          label: raw.length === 1 ? `周${raw}` : raw,
          total: rowTotal,
          peak: peakValue > 0 ? `${String(peakHour).padStart(2, '0')}:00 · ${peakValue} ${unit}` : '—'
        }
      })
    }
    const groups = new Map<string, { label: string; total: number; best: HeatCell | null }>()
    for (const x of model.cells) {
      if (x.day === undefined) continue
      const date = new Date(x.day * DAY_MS)
      const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}`
      let entry = groups.get(key)
      if (!entry) {
        entry = { label: `${date.getUTCFullYear()} 年 ${date.getUTCMonth() + 1} 月`, total: 0, best: null }
        groups.set(key, entry)
      }
      entry.total += x.v
      if (!entry.best || x.v > entry.best.v) entry.best = x
    }
    return [...groups.entries()].map(([key, entry]) => ({
      key,
      label: entry.label,
      total: entry.total,
      peak: entry.best && entry.best.v > 0 ? `${entry.best.title} · ${entry.best.v} ${unit}` : '—'
    }))
  }, [hours, model.cells, rowLabels, unit])

  /* 一行都没有的月份/星期不进表：整张表大半是 0，读者还得自己挑出有数的那几行 */
  const summaryVisible = summaryRows.filter((row) => row.total > 0)

  const hintId = useId()
  const summaryId = useId()

  return (
    <div ref={rootRef} className={cn('w-full', className)}>
      <style
        dangerouslySetInnerHTML={{
          __html:
            '@keyframes ah-cell{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:scale(1)}}' +
            '.ah-cell{transform-box:fill-box;transform-origin:center;animation:ah-cell .55s cubic-bezier(.23,1,.32,1) both;animation-delay:var(--d,0s)}' +
            '.ah-tip{transition:opacity .14s linear,transform .14s cubic-bezier(.23,1,.32,1)}' +
            ".ah-tip[data-follow='false']{transition:opacity .14s linear}" +
            '.ah-cross{transition:transform .13s cubic-bezier(.23,1,.32,1),opacity .13s linear}' +
            '@media (prefers-reduced-motion:reduce){.ah-cell{animation:none}.ah-tip,.ah-cross{transition:none}}'
        }}
      />

      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-[13px] font-medium tabular-nums text-foreground">{summary}</p>
        {model.best && model.best.v > 0 && (
          <p className="text-[12px] text-muted-foreground">
            最多 {model.best.title} · <span className="tabular-nums">{fullFmt.format(model.best.v)} {unit}</span>
          </p>
        )}
      </div>

      <p id={hintId} className="sr-only">
        聚焦图表后，用左右方向键逐天移动、上下方向键换星期；当前格子的日期与次数会实时播报。下方还有一份可展开的汇总表。
      </p>

      <div ref={wrapRef} className="relative" style={{ height: svgH }}>
        <svg
          width={width}
          height={svgH}
          role="group"
          aria-roledescription="可交互热力图"
          aria-label={ariaLabel ?? `活跃热力图。${summary}`}
          aria-describedby={hintId}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
          className="block touch-pan-y overflow-visible rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          {topLabels.map((l) => (
            <text key={l.c} x={gx(l.c)} y={11} className="fill-muted-foreground text-[11px]">
              {l.text}
            </text>
          ))}
          {rowNames.map((l) => (
            <text key={l.r} x={0} y={gy(l.r) + ch / 2} dominantBaseline="middle" className="fill-muted-foreground text-[10.5px]">
              {l.text}
            </text>
          ))}

          {hours && (
            <>
              <rect
                x={LW - 2}
                width={24 * (cwEff + gap)}
                height={ch + 4}
                rx={5}
                className="ah-cross fill-black/[0.035] dark:fill-white/[0.04]"
                style={{ transform: `translateY(${gy(active?.r ?? 0) - 2}px)`, opacity: active ? 1 : 0 }}
              />
              <rect
                y={TOP - 2}
                width={cwEff + 4}
                height={7 * (ch + gap)}
                rx={5}
                className="ah-cross fill-black/[0.035] dark:fill-white/[0.04]"
                style={{ transform: `translateX(${gx(active?.c ?? 0) - 2}px)`, opacity: active ? 1 : 0 }}
              />
            </>
          )}

          {model.cells.map((x) => {
            const l = model.level(x.v)
            return (
              <rect
                /* key 带上 mode：两种视图的格子复用同一批 DOM 时，延迟公式相同的边界行
                  （按天的最后一行、按时段的第一行）不会重播 CSS 动画，会僵在原地 */
                key={`${mode}:${x.c}:${x.r}`}
                x={gx(x.c)}
                y={gy(x.r)}
                width={cwEff}
                height={ch}
                rx={Math.min(3, cwEff / 4)}
                className={cn(animated && 'ah-cell', l === 0 && 'fill-black/[0.05] dark:fill-white/[0.06]')}
                style={
                  {
                    ...lvlFill(l),
                    ['--d' as string]: animated ? `${(x.c * 0.012 + x.r * 0.02).toFixed(3)}s` : undefined
                  } as CSSProperties
                }
              />
            )
          })}

          <rect
            width={cwEff + 2}
            height={ch + 2}
            rx={Math.min(4, cwEff / 3)}
            fill="none"
            strokeWidth={1.5}
            className="ah-cross stroke-foreground"
            style={{
              transform: `translate(${gx(active?.c ?? 0) - 1}px, ${gy(active?.r ?? 0) - 1}px)`,
              opacity: active ? 1 : 0
            }}
          />

          <rect
            x={LW}
            y={TOP}
            width={cols * (cwEff + gap)}
            height={7 * (ch + gap)}
            fill="transparent"
            onPointerMove={locate}
            onPointerDown={locate}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
          />
        </svg>

        <Tooltip
          className="ah-tip"
          pos={active ? { x: gx(active.c) + cwEff / 2, y: gy(active.r) } : null}
          boundsWidth={width}
        >
          {cur && (
            <>
              <p className="font-medium tabular-nums text-foreground">
                {fullFmt.format(cur.v)} <span className="font-normal text-muted-foreground">{unit}</span>
              </p>
              <p className="mt-0.5 text-muted-foreground">{cur.title}</p>
            </>
          )}
        </Tooltip>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {cur ? `${cur.title}：${fullFmt.format(cur.v)} ${unit}` : ''}
      </p>

      <div className="mt-3 flex items-center justify-end gap-2 text-[11.5px] text-muted-foreground">
        少
        <span className="flex gap-[3px]" aria-hidden>
          {LEVEL_MIX.map((m, i) => (
            <span
              key={i}
              className={cn('h-[11px] w-[11px] rounded-[3px]', i === 0 && 'bg-black/[0.05] dark:bg-white/[0.06]')}
              style={i === 0 ? undefined : { background: `color-mix(in srgb, ${color} ${m}%, transparent)` }}
            />
          ))}
        </span>
        多
      </div>

      {/* 一行都没打过卡时整块不出现：空表只是把「没有数据」说了两遍 */}
      {summaryVisible.length > 0 && (
        <div className="mt-2 text-[11.5px] text-muted-foreground">
          <button
            type="button"
            aria-expanded={summaryOpen}
            aria-controls={summaryId}
            onClick={() => setSummaryOpen((value) => !value)}
            className="flex w-fit cursor-pointer items-center gap-1 rounded px-1 py-0.5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <ChevronRight
              className={cn('size-3 flex-none transition-transform', summaryOpen && 'rotate-90')}
              aria-hidden="true"
            />
            {hours ? '按星期汇总' : '按月汇总'}
          </button>
          <Disclosure open={summaryOpen}>
            <div id={summaryId} className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[18rem] border-collapse text-left">
                <caption className="sr-only">{hours ? '按时段热力图的星期汇总' : '打卡热力图的按月汇总'}</caption>
                <thead>
                  <tr className="border-b border-border">
                    <th scope="col" className="py-1 pr-3 font-medium">{hours ? '星期' : '月份'}</th>
                    <th scope="col" className="py-1 pr-3 text-right font-medium">打卡次数</th>
                    <th scope="col" className="py-1 font-medium">{hours ? '最多时段' : '最多的一天'}</th>
                  </tr>
                </thead>
                <tbody>
                  {summaryVisible.map((row) => (
                    <tr key={row.key} className="border-b border-border/60 last:border-0">
                      <th scope="row" className="py-1 pr-3 font-normal text-foreground/90">{row.label}</th>
                      <td className="py-1 pr-3 text-right tabular-nums">{fullFmt.format(row.total)}</td>
                      <td className="py-1">{row.peak}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Disclosure>
        </div>
      )}
    </div>
  )
}