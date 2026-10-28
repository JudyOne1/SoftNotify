import { useEffect, useRef, useState } from 'react'
import { Volume1, Volume2, VolumeX } from 'lucide-react'
import { Slider } from '@/components/arc/slider/slider'
import { useRowLabelId } from '@/components/row-label'
import { cn } from '@/lib/utils'

const percent = (value: number): string => `${Math.round(value * 100)}%`

/**
 * 音量滑杆：静音按钮 + uiarc Slider。
 * 拖动只改本地草稿，松手才落盘并试听；静音时记住上一次的非零音量。
 */
export function VolumeSlider({
  value,
  disabled,
  onCommit
}: {
  value: number
  disabled?: boolean
  onCommit: (value: number) => void
}): React.JSX.Element {
  const rowLabelId = useRowLabelId()
  const [draft, setDraft] = useState<number | null>(null)
  /** 等 config 回读到提交值再清草稿，避免滑杆先弹回旧值再弹回来 */
  const pending = useRef<number | null>(null)
  const lastAudible = useRef(value > 0 ? value : 0.6)
  const shown = draft ?? value
  const muted = shown === 0

  useEffect(() => {
    if (value > 0) lastAudible.current = value
    if (pending.current !== null && Math.abs(value - pending.current) < 1e-6) {
      pending.current = null
      setDraft(null)
    }
  }, [value])

  const commit = (next: number): void => {
    if (Math.abs(next - value) < 1e-6) {
      setDraft(null)
      pending.current = null
      onCommit(next)
      return
    }
    pending.current = next
    setDraft(next)
    onCommit(next)
  }

  return (
    <Slider
      className="w-full"
      label="音量"
      hideHeader
      labelledBy={rowLabelId}
      value={shown}
      min={0}
      max={1}
      step={0.05}
      marks={[0, 0.5, 1]}
      format={percent}
      disabled={disabled}
      start={
        <button
          type="button"
          disabled={disabled}
          onClick={() => commit(muted ? lastAudible.current || 0.6 : 0)}
          aria-label={muted ? '取消静音' : '静音'}
          title={muted ? '取消静音' : '静音'}
          className={cn(
            'flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors duration-[120ms]',
            'hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
            'disabled:pointer-events-none disabled:opacity-50'
          )}
        >
          {muted ? <VolumeX className="size-4" /> : shown < 0.66 ? <Volume1 className="size-4" /> : <Volume2 className="size-4" />}
        </button>
      }
      end={<span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{percent(shown)}</span>}
      onValueChange={setDraft}
      onValueCommit={commit}
    />
  )
}