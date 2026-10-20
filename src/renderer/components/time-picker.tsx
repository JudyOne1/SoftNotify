import * as Popover from '@radix-ui/react-popover'
import { Clock3 } from 'lucide-react'
import { useRowLabelId } from '@/components/row-label'
import { Wheel } from '@/components/ui/wheel'
import { pickerPanelClass, pickerTriggerClass } from '@/components/picker'
import { TimeScrubber, scrubLabel } from '@/components/time-scrubber'
import { cn } from '@/lib/utils'

const pad = (n: number): string => String(n).padStart(2, '0')

function parseTime(value: string): { h: number; m: number } {
  const [h, m] = value.split(':').map((s) => Number(s))
  return {
    h: Number.isFinite(h) && h >= 0 && h < 24 ? h : 9,
    m: Number.isFinite(m) && m >= 0 && m < 60 ? m : 0
  }
}

/** 拟物凹槽触发条：显示当前值，点开轮盘弹层 */
function Trigger({
  text,
  disabled,
  className,
  label
}: {
  text: string
  disabled?: boolean
  className?: string
  /** 显式名称优先；没传时继承所在设置行的标签 */
  label?: string
}): React.JSX.Element {
  const rowLabelId = useRowLabelId()
  return (
    <Popover.Trigger asChild>
      <button
        type="button"
        disabled={disabled}
        aria-label={label ?? (rowLabelId ? undefined : '时间')}
        aria-labelledby={label ? undefined : rowLabelId}
        className={cn(pickerTriggerClass, className)}
      >
        <Clock3 aria-hidden className="size-3.5 flex-none text-muted-foreground" />
        {text}
      </button>
    </Popover.Trigger>
  )
}

/** 时刻选择（HH:MM）：时 + 分双轮盘，滚动即保存 */
export function TimeField({
  value,
  onChange,
  disabled,
  className,
  label
}: {
  value: string
  onChange: (v: string) => void
  disabled?: boolean
  className?: string
  label?: string
}): React.JSX.Element {
  const { h, m } = parseTime(value)
  return (
    <Popover.Root>
      <Trigger text={`${pad(h)}:${pad(m)}`} disabled={disabled} className={className} label={label} />
      <Popover.Portal>
        <Popover.Content sideOffset={6} className={pickerPanelClass}>
          <div className="grid w-36 grid-cols-2 gap-2">
            <Wheel label="时" value={h} min={0} max={23} onChange={(v) => onChange(`${pad(v)}:${pad(m)}`)} />
            <Wheel label="分" value={m} min={0} max={59} onChange={(v) => onChange(`${pad(h)}:${pad(v)}`)} />
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** 精确间隔（天/时/分/秒）：触发器显示摘要，点开才出轮盘 —— 常驻在编辑面板里会被触控板误滚 */
export function IntervalField({
  text,
  parts,
  onParts,
  className
}: {
  text: string
  parts: { d: number; h: number; m: number; s: number }
  onParts: (part: Partial<{ d: number; h: number; m: number; s: number }>) => void
  className?: string
}): React.JSX.Element {
  return (
    <Popover.Root>
      <Trigger text={text} className={className} />
      <Popover.Portal>
        <Popover.Content sideOffset={6} className={pickerPanelClass}>
          <div className="grid w-52 grid-cols-4 gap-1.5">
            <Wheel label="天" value={parts.d} min={0} max={7} onChange={(v) => onParts({ d: v })} />
            <Wheel label="时" value={parts.h} min={0} max={23} onChange={(v) => onParts({ h: v })} />
            <Wheel label="分" value={parts.m} min={0} max={59} onChange={(v) => onParts({ m: v })} />
            <Wheel label="秒" value={parts.s} min={0} max={59} step={5} onChange={(v) => onParts({ s: v })} />
          </div>
          <p className="mt-2.5 text-note leading-normal text-muted-foreground">
            滚轮压在哪个刻度上就改哪个，也可以按住拖动；已聚焦的那一列用 ↑↓ 微调
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/**
 * 起始时间（epoch ms）：一把直接摊在面板上的时间尺，取「今天的这个时刻」。
 * 不再需要点进弹层挑天——间隔提醒的锚点要的是一天里的相位，
 * 锚点落在过去也没关系，调度器会按整周期顺延到将来。
 */
export function AnchorTimeField({
  value,
  onChange,
  className
}: {
  value: number | undefined
  onChange: (ms: number) => void
  className?: string
}): React.JSX.Element {
  const shown = value ? new Date(value) : new Date()
  const minutes = shown.getHours() * 60 + shown.getMinutes()

  function commit(mins: number): void {
    const d = new Date()
    d.setHours(Math.floor(mins / 60), mins % 60, 0, 0)
    onChange(d.getTime())
  }

  return (
    <div className={cn('flex flex-col items-start gap-1.5', className)}>
      <TimeScrubber minutes={minutes} onChange={commit} />
      <span className="text-note leading-normal text-muted-foreground">
        {value ? `今天 ${scrubLabel(minutes)} 起算` : '未设置 · 从现在起算'}
      </span>
    </div>
  )
}
