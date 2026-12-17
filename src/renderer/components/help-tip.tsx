import { useEffect, useRef, useState, type ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { HelpCircle } from 'lucide-react'

const GAP = 8
const EDGE = 8
/** 气泡最大宽度；配合视口夹紧避免长说明贴边溢出 */
const MAX_WIDTH = 288

/**
 * 设置项旁的小问号：悬停 / 聚焦 / 点击都能看到详细说明。
 * 气泡 portal 到 body 并用 fixed 定位（列表卡片有 overflow-hidden，住在行里会被裁掉）。
 */
export function HelpTip({ label, text }: { label: string; text: string }): ReactElement {
  const anchorRef = useRef<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null)

  useEffect(() => {
    if (!open) return
    const close = (): void => {
      setOpen(false)
      setPos(null)
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  const show = (): void => {
    const node = anchorRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const width = Math.min(MAX_WIDTH, window.innerWidth - EDGE * 2)
    const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - width - EDGE))
    // 下方留得出约三行说明就放下方，否则翻到上方
    if (window.innerHeight - rect.bottom >= 120) {
      setPos({ left, top: rect.bottom + GAP })
    } else {
      setPos({ left, bottom: Math.max(EDGE, window.innerHeight - rect.top + GAP) })
    }
    setOpen(true)
  }

  const hide = (): void => {
    setOpen(false)
    setPos(null)
  }

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        aria-label={`关于${label}的说明`}
        aria-expanded={open}
        className="inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground/65 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        onClick={() => (open ? hide() : show())}
      >
        <HelpCircle className="size-3.5" aria-hidden="true" />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            role="tooltip"
            className="pointer-events-none fixed z-50 rounded-md border border-border bg-popover px-2.5 py-1.5 text-note leading-relaxed text-popover-foreground shadow-[var(--neu-raised-sm)]"
            style={{ left: pos.left, top: pos.top, bottom: pos.bottom, maxWidth: MAX_WIDTH }}
          >
            {text}
          </div>,
          document.body
        )}
    </>
  )
}
