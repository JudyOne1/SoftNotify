import * as Popover from '@radix-ui/react-popover'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { pickerPanelClass, pickerTriggerClass } from '@/components/picker'
import { WEEKDAYS } from '@/lib/weekday'
import { cn } from '@/lib/utils'

const pad = (n: number): string => String(n).padStart(2, '0')

/* 只用年月日往返，不经过字符串时区解析：new Date('2026-10-03') 按 UTC 零点算，
   在东八区会读成 03 日 08:00 之前的某个本地时刻，跨零点时选出来的日子会差一格。 */
function toIso(day: Date): string {
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
}

function fromIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y || 1970, (m || 1) - 1, d || 1)
}

function addDays(day: Date, n: number): Date {
  const next = new Date(day)
  next.setDate(next.getDate() + n)
  return next
}

/** 31 号跳到只有 30 号的月份时落在月末，而不是顺出下个月 */
function addMonths(day: Date, n: number): Date {
  const target = new Date(day.getFullYear(), day.getMonth() + n, 1)
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(day.getDate(), last))
  return target
}

const monthStart = (day: Date): Date => new Date(day.getFullYear(), day.getMonth(), 1)
const weekColumn = (day: Date): number => (day.getDay() + 6) % 7

function dayOffset(day: Date, today: Date): number {
  const a = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const b = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  return Math.round((a - b) / 86_400_000)
}

/** 触发器与页脚的说法：近三天用「今天/明天/后天」，其余用「10月3日 · 周六」 */
function describeDay(day: Date, today: Date): string {
  const offset = dayOffset(day, today)
  if (offset === 0) return '今天'
  if (offset === 1) return '明天'
  if (offset === 2) return '后天'
  const week = WEEKDAYS.find((item) => item.value === day.getDay())?.label ?? ''
  const year = day.getFullYear() === today.getFullYear() ? '' : `${day.getFullYear()}年`
  return `${year}${day.getMonth() + 1}月${day.getDate()}日 · 周${week}`
}

interface DatePickerProps {
  /** 'YYYY-MM-DD' */
  value: string
  /** 最早可选的那天（含）；之前的格子置灰 */
  min?: string
  onChange: (iso: string) => void
  /** 不在设置行里时的可访问名称 */
  label?: string
}

/**
 * 月历浮层：替代原生 input[type=date]。
 * 原生控件在 WKWebView 里是系统表面（暗色下尤其突兀），字段顺序还跟着系统 locale 走；
 * 这里读数固定「今天 / 10月3日 · 周六」，键盘能整月走格，不引任何新依赖。
 */
export function DatePicker({ value, min, onChange, label = '日期' }: DatePickerProps): React.JSX.Element {
  const today = useMemo(() => new Date(), [])
  const floor = min ? fromIso(min) : null
  const selected = fromIso(value)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(() => monthStart(selected))
  /* 键盘的落点（roving tabindex）：整个网格只占一个 Tab 位，方向键在格子里走 */
  const [active, setActive] = useState(() => value)
  const gridRef = useRef<HTMLDivElement>(null)
  /* 翻页方向：只有点两个箭头才演（换 key 让整块网格重挂载，动画才会重播）。
     键盘走格跨月时不 bump —— 那一改会把当前聚焦的格子毁掉，动效也不该抢
     键盘操作的手感。 */
  const [turns, setTurns] = useState(0)
  const [turnTo, setTurnTo] = useState<'next' | 'prev'>('next')

  function turn(delta: 1 | -1): void {
    setTurnTo(delta > 0 ? 'next' : 'prev')
    setTurns((n) => n + 1)
    setView(addMonths(view, delta))
  }

  useEffect(() => {
    if (!open) return
    /* 依赖里只能用 min 那个字符串：floor 是每次渲染新造的 Date，
       把它写进依赖会让这个 effect 每帧都跑，方向键刚挪一步就被拽回选中日 */
    const iso = min && fromIso(value) < fromIso(min) ? min : value
    setActive(iso)
    setView(monthStart(fromIso(iso)))
  }, [open, value, min])

  useLayoutEffect(() => {
    if (!open) return
    gridRef.current?.querySelector<HTMLElement>(`[data-day="${active}"]`)?.focus()
  }, [open, active])

  const cells = useMemo(() => {
    const first = monthStart(view)
    const total = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate()
    const list: (Date | null)[] = Array.from({ length: weekColumn(first) }, () => null)
    for (let d = 1; d <= total; d += 1) list.push(new Date(view.getFullYear(), view.getMonth(), d))
    while (list.length % 7 !== 0) list.push(null)
    return list
  }, [view])

  const clamp = (day: Date): Date => (floor && day < floor ? floor : day)
  const stepMonth = view.getFullYear() * 12 + view.getMonth()
  const floorMonth = floor ? floor.getFullYear() * 12 + floor.getMonth() : null

  function goTo(day: Date): void {
    const next = clamp(day)
    setActive(toIso(next))
    setView(monthStart(next))
  }

  function pick(day: Date): void {
    const next = clamp(day)
    setActive(toIso(next))
    onChange(toIso(next))
    setOpen(false)
  }

  function onKeyDown(event: React.KeyboardEvent): void {
    const current = fromIso(active)
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (event.key in steps) {
      event.preventDefault()
      goTo(addDays(current, steps[event.key]))
    } else if (event.key === 'Home') {
      event.preventDefault()
      goTo(new Date(current.getFullYear(), current.getMonth(), 1))
    } else if (event.key === 'End') {
      event.preventDefault()
      goTo(new Date(current.getFullYear(), current.getMonth() + 1, 0))
    } else if (event.key === 'PageUp') {
      event.preventDefault()
      goTo(addMonths(current, -1))
    } else if (event.key === 'PageDown') {
      event.preventDefault()
      goTo(addMonths(current, 1))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      pick(current)
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className={cn(pickerTriggerClass, 'border border-border')} aria-label={label}>
          <CalendarDays className="size-3.5 text-muted-foreground" />
          {describeDay(selected, today)}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={6}
          /* 焦点交给我们自己：打开时落在当前选中的那格，而不是浮层容器——
             否则方向键要先把焦点从容器挪进格子才能走。
             就在这一帧做：grid 此刻已经挂载，而 [open, active] 的 effect 在挂载那一帧错过了。 */
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            gridRef.current?.querySelector<HTMLElement>(`[data-day="${active}"]`)?.focus()
          }}
          className={cn(pickerPanelClass, 'w-[246px]')}
        >
          <div className="flex items-center gap-1 pb-1.5">
            <button
              type="button"
              aria-label="上个月"
              disabled={floorMonth !== null && stepMonth <= floorMonth}
              onClick={() => turn(-1)}
              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="flex-1 text-center text-ui font-semibold tabular-nums">
              {view.getFullYear()} 年 {view.getMonth() + 1} 月
            </span>
            <button
              type="button"
              aria-label="下个月"
              onClick={() => turn(1)}
              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          <div
            key={turns}
            ref={gridRef}
            role="grid"
            aria-label={`${label} · 方向键走格，回车选定`}
            onKeyDown={onKeyDown}
            className={turns === 0 ? undefined : turnTo === 'next' ? 'anim-month-next' : 'anim-month-prev'}
          >
            <div role="row" className="grid grid-cols-7">
              {WEEKDAYS.map((item) => (
                <span key={item.value} role="columnheader" className="h-6 text-center text-note leading-6 text-muted-foreground">
                  {item.label}
                </span>
              ))}
            </div>
            {Array.from({ length: cells.length / 7 }, (_, row) => (
              <div key={row} role="row" className="grid grid-cols-7">
                {cells.slice(row * 7, row * 7 + 7).map((day, col) =>
                  day
                    ? (
                        <span key={col} role="gridcell" className="contents">
                          <button
                            type="button"
                            data-day={toIso(day)}
                            tabIndex={toIso(day) === active ? 0 : -1}
                            disabled={!!floor && day < floor}
                            aria-selected={toIso(day) === value}
                            aria-current={toIso(day) === toIso(today) ? 'date' : undefined}
                            aria-label={describeDay(day, today)}
                            onFocus={() => setActive(toIso(day))}
                            onClick={() => pick(day)}
                            className={cn(
                              'm-0.5 flex size-8 cursor-pointer items-center justify-center rounded-md text-ui tabular-nums transition-colors',
                              'text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                              'disabled:pointer-events-none disabled:text-muted-foreground disabled:opacity-40',
                              toIso(day) === value && 'bg-primary font-semibold text-primary-foreground hover:bg-primary',
                              toIso(day) !== value && toIso(day) === toIso(today) && 'font-semibold text-primary'
                            )}
                          >
                            {day.getDate()}
                          </button>
                        </span>
                      )
                    : (
                        <span key={col} role="gridcell" aria-hidden="true" className="m-0.5 size-8" />
                      )
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 border-t border-border pt-2 mt-2">
            <span className="min-w-0 flex-1 truncate text-note text-muted-foreground">
              已选 {describeDay(selected, today)}
              {floor && dayOffset(selected, today) < 0 ? ' · 已过，按最早那天算' : ''}
            </span>
            <button
              type="button"
              onClick={() => pick(today)}
              className="flex-none cursor-pointer rounded-md px-2 py-1 text-note text-primary transition-colors hover:bg-accent"
            >
              今天
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
