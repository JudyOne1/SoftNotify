import { useState, type ReactNode } from 'react'
import { useRowLabelId } from '@/components/row-label'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'

interface Props {
  value: number
  min: number
  max: number
  step: number
  disabled?: boolean
  /** 拖动结束才落盘与提示，避免逐帧写配置 */
  onCommit: (value: number) => void
  onDraft?: (value: number | null) => void
  /** 传入时在滑块右侧显示数值，保证同一页的读数反馈一致 */
  format?: (value: number) => string
  /** 轨道左侧的语义图标（音量类控件用） */
  icon?: ReactNode
  className?: string
  trackClassName?: string
}

export function DebouncedSlider({
  value,
  min,
  max,
  step,
  disabled,
  onCommit,
  onDraft,
  format,
  icon,
  className,
  trackClassName
}: Props): React.JSX.Element {
  const [draft, setDraft] = useState<number | null>(null)
  const rowLabelId = useRowLabelId()
  const shown = draft ?? value

  return (
    <div className={cn('flex items-center gap-3', className)}>
      {icon && <span className='flex-none text-muted-foreground'>{icon}</span>}
      <div className={cn('flex-1', trackClassName)}>
        <Slider
          value={[shown]}
          ariaLabelledBy={rowLabelId}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onValueChange={([next]) => {
            setDraft(next)
            onDraft?.(next)
          }}
          onValueCommit={([next]) => {
            setDraft(null)
            onDraft?.(null)
            onCommit(next)
          }}
        />
      </div>
      {format && (
        <span className="w-12 flex-none text-right text-xs tabular-nums text-muted-foreground">
          {format(shown)}
        </span>
      )}
    </div>
  )
}
