import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'
import { cn } from '@/lib/utils'

export const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), max)

export const fullFmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 })

/** 容器宽度：首帧给一个合理值，挂载后立刻用真实宽度覆盖（layout effect，来不及闪） */
export function useElementWidth<T extends HTMLElement>(initial: number): readonly [RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(initial)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = (): void => setWidth(Math.round(el.clientWidth) || initial)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [initial])
  return [ref, width] as const
}

/** 触摸端没有 mouseleave，点图表外面时收掉选中的格子 */
export function useDismissOutside(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent): void => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    document.addEventListener('pointerdown', down)
    return () => document.removeEventListener('pointerdown', down)
  }, [ref, open, close])
}

/**
 * 图表内跟手气泡。首帧直接落在目标位置（否则会从左上角滑进来），
 * 之后换格子才走 transform 过渡；过渡曲线与时长由使用方的 CSS 类提供。
 */
export function Tooltip({
  pos,
  boundsWidth,
  className,
  children
}: {
  pos: { x: number; y: number } | null
  boundsWidth: number
  className?: string
  children: ReactNode
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useRef(false)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const [follow, setFollow] = useState(false)

  useLayoutEffect(() => {
    if (!pos) {
      seen.current = false
      setFollow(false)
      return
    }
    const w = ref.current?.offsetWidth ?? 130
    const h = ref.current?.offsetHeight ?? 56
    const tx = clamp(pos.x - w / 2, 0, Math.max(0, boundsWidth - w))
    let ty = pos.y - h - 12
    if (ty < 0) ty = pos.y + 18
    setAt({ x: tx, y: ty })
    if (!seen.current) {
      seen.current = true
      setFollow(false)
      const frame = requestAnimationFrame(() => setFollow(true))
      return () => cancelAnimationFrame(frame)
    }
  }, [pos, boundsWidth])

  return (
    <div
      ref={ref}
      aria-hidden
      data-follow={follow}
      className={cn(
        'pointer-events-none absolute left-0 top-0 z-20 min-w-[112px] rounded-xl bg-white/95 px-3 py-2 text-[12px] shadow-lg ring-1 ring-black/[0.07] backdrop-blur dark:bg-neutral-900/95 dark:ring-white/[0.07]',
        className
      )}
      style={{ transform: at ? `translate(${at.x}px, ${at.y}px)` : undefined, opacity: pos ? 1 : 0 }}
    >
      {children}
    </div>
  )
}