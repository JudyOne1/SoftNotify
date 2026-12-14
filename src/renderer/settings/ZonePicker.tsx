import { useRef, useState } from 'react'
import { cn } from '@/lib/utils'

interface Props {
  start: number
  end: number
  onChange: (start: number, end: number) => void
}

type Handle = 'start' | 'end'

/**
 * 弹幕显示区域可视化选择：缩小版屏幕 + 高亮区域 + 上下拖拽手柄（类似视频裁剪）。
 * 值对齐到 5%，start ∈ [0,80]、end ∈ [20,100]、最小带宽 10%。
 * 手柄支持拖拽，也支持方向键/PageUp/PageDown/Home/End，键盘用户不必依赖鼠标。
 */
export default function ZonePicker({ start: savedStart, end: savedEnd, onChange }: Props): React.JSX.Element {
  const [draft, setDraft] = useState<{ start: number; end: number } | null>(null)
  const start = draft?.start ?? savedStart
  const end = draft?.end ?? savedEnd
  const trackRef = useRef<HTMLDivElement>(null)
  const dragging = useRef<Handle | null>(null)
  const [draggingNow, setDraggingNow] = useState<Handle | null>(null)

  function posPct(clientY: number): number {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect) return start
    const p = ((clientY - rect.top) / rect.height) * 100
    return Math.round(Math.min(100, Math.max(0, p)) / 5) * 5
  }

  /** 单个手柄的数值变化统一从这里走，拖拽和键盘共用同一套边界规则 */
  function setHandle(handle: Handle, value: number): void {
    const v = Math.round(Math.min(100, Math.max(0, value)) / 5) * 5
    const next = handle === 'start'
      ? { start: Math.min(v, end - 10, 80), end }
      : { start, end: Math.max(v, start + 10, 20) }
    if (start === next.start && end === next.end) return
    if (dragging.current) setDraft(next)
    else onChange(next.start, next.end)
  }

  function beginDrag(handle: Handle, e: React.PointerEvent<HTMLDivElement>): void {
    dragging.current = handle
    setDraggingNow(handle)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onMove(e: React.PointerEvent<HTMLDivElement>): void {
    const handle = dragging.current
    if (!handle) return
    setHandle(handle, posPct(e.clientY))
  }

  function endDrag(commit: boolean): void {
    if (commit && dragging.current && (start !== savedStart || end !== savedEnd)) {
      onChange(start, end)
    }
    setDraft(null)
    dragging.current = null
    setDraggingNow(null)
  }

  function onHandleKeyDown(handle: Handle, e: React.KeyboardEvent<HTMLDivElement>): void {
    const current = handle === 'start' ? start : end
    let next: number | null = null
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = current + 5
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = current - 5
    else if (e.key === 'PageUp') next = current + 10
    else if (e.key === 'PageDown') next = current - 10
    else if (e.key === 'Home') next = handle === 'start' ? 0 : start + 10
    else if (e.key === 'End') next = handle === 'start' ? end - 10 : 100
    if (next === null) return
    e.preventDefault()
    setHandle(handle, next)
  }

  return (
    <div
      ref={trackRef}
      className="relative mx-auto aspect-video w-full max-w-[320px] select-none overflow-hidden rounded-lg bg-muted shadow-[var(--neu-inset)]"
      role="group"
      aria-label="弹幕显示区域，可拖拽手柄或使用方向键调整"
    >
      {/* 屏幕示意：中排吸管的假想内容 */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-note text-muted-foreground/50">
        屏幕示意
      </div>
      {/* 高亮区域 */}
      <div
        className="pointer-events-none absolute inset-x-0 border-y border-primary/60 bg-primary/15"
        style={{ top: `${start}%`, height: `${end - start}%` }}
      >
        <div className="pointer-events-none absolute inset-x-0 top-1 text-center text-micro text-primary">
          弹幕区域 {start}%-{end}%
        </div>
      </div>
      {/* 上下拖拽手柄 */}
      {(['start', 'end'] as const).map((handle) => {
        const value = handle === 'start' ? start : end
        return (
          <div
            key={handle}
            role="slider"
            aria-label={handle === 'start' ? '区域开始' : '区域结束'}
            aria-orientation="vertical"
            aria-valuemin={handle === 'start' ? 0 : Math.max(start + 10, 20)}
            aria-valuemax={handle === 'start' ? Math.min(end - 10, 80) : 100}
            aria-valuenow={value}
            aria-valuetext={`${value}%`}
            tabIndex={0}
            onPointerDown={(e) => beginDrag(handle, e)}
            onPointerMove={onMove}
            onPointerUp={() => endDrag(true)}
            onPointerCancel={() => endDrag(false)}
            onLostPointerCapture={() => endDrag(false)}
            onKeyDown={(e) => onHandleKeyDown(handle, e)}
            className={cn(
              'absolute inset-x-0 flex h-4 cursor-ns-resize items-center justify-center rounded touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-inset',
              draggingNow === handle && 'z-10'
            )}
            style={{ top: `calc(${value}% - 8px)` }}
          >
            <div className="h-1.5 w-16 rounded-full bg-primary shadow-[var(--neu-raised-sm)]" />
          </div>
        )
      })}
    </div>
  )
}
