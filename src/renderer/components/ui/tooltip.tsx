import { useEffect, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'

interface TooltipProps {
  label: string
  children: ReactElement
}

/** 气泡与锚点的间距，以及距窗口边缘的最小距离 */
const GAP = 8
const EDGE = 8
/** 上方放不下就翻到下方所需的最小余量：气泡高约 27px + 间距 + 边缘 */
const ABOVE_MIN = 44

/**
 * 悬停提示。气泡 portal 到 body 并用 fixed 定位 —— 列表行要裁剪高度（卡片圆角、
 * 展开动画的 overflow-hidden），住在行里的气泡会被切掉一截。
 */
export function Tooltip({ label, children }: TooltipProps): ReactElement {
  const anchorRef = useRef<HTMLSpanElement | null>(null)
  const [pos, setPos] = useState<{ right: number; top?: number; bottom?: number } | null>(null)

  useEffect(() => {
    if (!pos) return
    // 位置是悬停那一刻算出来的，一滚动就会和锚点脱节，直接收掉更干净
    const close = (): void => setPos(null)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [pos])

  const show = (): void => {
    const node = anchorRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const right = Math.max(EDGE, window.innerWidth - rect.right)
    if (rect.top > ABOVE_MIN) setPos({ right, bottom: Math.max(EDGE, window.innerHeight - rect.top + GAP) })
    else setPos({ right, top: Math.max(EDGE, rect.bottom + GAP) })
  }

  return (
    <span
      ref={anchorRef}
      className="relative inline-flex"
      onMouseEnter={show}
      onMouseLeave={() => setPos(null)}
      onFocus={show}
      onBlur={() => setPos(null)}
    >
      {children}
      {pos &&
        createPortal(
          <span
            role="tooltip"
            className="ui-tooltip-content pointer-events-none fixed z-50 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-note text-popover-foreground shadow-[var(--neu-raised-sm)]"
            style={{ right: pos.right, top: pos.top, bottom: pos.bottom }}
          >
            {label}
          </span>,
          document.body
        )}
    </span>
  )
}
