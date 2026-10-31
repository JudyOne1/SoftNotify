import * as Popover from '@radix-ui/react-popover'
import { CalendarDays } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { Calendar, type CalendarOptions, type DateRange } from '@/components/calendar'
import { pickerPanelBaseClass, pickerTriggerClass } from '@/components/picker'
import { useControllableState } from '@/lib/use-controllable-state'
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

/** 选中后留 160ms 让 pill 落位，再开始退场 */
const CLOSE_DELAY_MS = 160
/** 退场动画 120ms，Root 多开 140ms 再真正卸载 */
const POPOVER_EXIT_MS = 140

/** Root 保持打开到退场播完，motion 才有完整的关闭窗口 */
function useDatePopover(): {
  open: boolean
  visible: boolean
  onOpenChange: (open: boolean) => void
  closeSoon: () => void
} {
  const [open, setOpen] = useState(false)
  const [visible, setVisible] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const show = useCallback(() => {
    window.clearTimeout(timer.current)
    setOpen(true)
    setVisible(true)
  }, [])
  const hide = useCallback(() => {
    window.clearTimeout(timer.current)
    setVisible(false)
    timer.current = window.setTimeout(() => setOpen(false), POPOVER_EXIT_MS)
  }, [])
  const closeSoon = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(hide, CLOSE_DELAY_MS)
  }, [hide])
  const onOpenChange = useCallback(
    (next: boolean) => {
      if (next) show()
      else hide()
    },
    [show, hide]
  )

  return { open, visible, onOpenChange, closeSoon }
}

/** 日期弹层：Radix 端口负责定位/裁切，motion 负责从触发器边缘长出和退场 */
function DatePopover({
  open,
  visible,
  label,
  align,
  side,
  children
}: {
  open: boolean
  visible: boolean
  label: string
  align: 'start' | 'end'
  side: 'bottom' | 'top'
  children: ReactNode
}): React.JSX.Element {
  return (
    <Popover.Portal>
      {open && (
        <Popover.Content
          asChild
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={8}
          aria-label={label}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            const content = event.currentTarget as HTMLElement | null
            content?.querySelector<HTMLElement>('[data-date][tabindex="0"]')?.focus()
          }}
        >
          <motion.div
            className={cn(pickerPanelBaseClass, 'p-0')}
            style={{ transformOrigin: `${side === 'top' ? 'bottom' : 'top'} ${align === 'end' ? 'right' : 'left'}` }}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={visible ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.97 }}
            transition={
              visible
                ? { type: 'spring', stiffness: 520, damping: 38, mass: 0.7 }
                : { duration: 0.12, ease: [0.4, 0, 0.2, 1] }
            }
          >
            {children}
          </motion.div>
        </Popover.Content>
      )}
    </Popover.Portal>
  )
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

/** 单日期：触发器沿用设置页的紧凑样式，日历面板走 Radix 端口，卡片裁切不影响浮层 */
export function DatePicker({ value, min, onChange, label = '日期' }: DatePickerProps): React.JSX.Element {
  const today = useMemo(() => new Date(), [])
  const selected = fromIso(value)
  const { open, visible, onOpenChange, closeSoon } = useDatePopover()
  const minDate = min ? fromIso(min) : undefined

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <button type="button" className={cn(pickerTriggerClass, 'border border-border')} aria-label={label}>
          <CalendarDays className="size-3.5 shrink-0 text-muted-foreground" />
          {describeDay(selected, today)}
        </button>
      </Popover.Trigger>
      <DatePopover open={open} visible={visible} label={label} align="start" side="bottom">
        <Calendar
          mode="single"
          value={selected}
          minDate={minDate}
          weekStartsOn={1}
          locale="zh-CN"
          onChange={(next) => {
            if (!next) return
            onChange(toIso(next))
            closeSoon()
          }}
        />
      </DatePopover>
    </Popover.Root>
  )
}

export interface DateRangePickerProps extends CalendarOptions {
  value?: DateRange
  defaultValue?: DateRange
  onChange?: (range: DateRange) => void
  placeholder?: string
  align?: 'start' | 'end'
  side?: 'bottom' | 'top' | 'auto'
  disabled?: boolean
  label?: string
  className?: string
}

const EMPTY_RANGE: DateRange = { from: null, to: null }

/** 日期区间：两端都选完后停留一拍再关浮层；选中区间时按天筛选 */
export function DateRangePicker({
  value,
  defaultValue,
  onChange,
  placeholder = '选择日期范围',
  align = 'start',
  side = 'auto',
  disabled,
  label = '日期范围',
  className,
  ...calendar
}: DateRangePickerProps): React.JSX.Element {
  const today = useMemo(() => new Date(), [])
  const [range, setRange] = useControllableState<DateRange>(value, defaultValue ?? EMPTY_RANGE, onChange)
  const { open, visible, onOpenChange, closeSoon } = useDatePopover()
  const text = range.from
    ? `${describeDay(range.from, today)} – ${range.to ? describeDay(range.to, today) : '…'}`
    : null

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(pickerTriggerClass, 'border border-border', className)}
          aria-label={label}
          title={text ?? placeholder}
        >
          <CalendarDays className="size-3.5 shrink-0 text-muted-foreground" />
          <span className={cn('min-w-0 truncate', !text && 'text-muted-foreground')}>{text ?? placeholder}</span>
        </button>
      </Popover.Trigger>
      <DatePopover open={open} visible={visible} label={label} align={align} side={side === 'top' ? 'top' : 'bottom'}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2">
          <span className="text-note text-muted-foreground">
            {!range.from ? '点选开始日期' : !range.to ? '再点结束日期' : '已选好区间'}
          </span>
          {(range.from || range.to) && (
            <button
              type="button"
              aria-label="清除日期范围"
              className="cursor-pointer text-note text-muted-foreground transition-colors hover:text-foreground"
              onClick={() => setRange(EMPTY_RANGE)}
            >
              清除
            </button>
          )}
        </div>
        <Calendar
          mode="range"
          value={range}
          onChange={(next) => {
            setRange(next)
            if (next.from && next.to) closeSoon()
          }}
          {...calendar}
          weekStartsOn={calendar.weekStartsOn ?? 1}
          locale={calendar.locale ?? 'zh-CN'}
        />
      </DatePopover>
    </Popover.Root>
  )
}