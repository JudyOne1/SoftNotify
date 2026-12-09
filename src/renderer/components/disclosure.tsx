import { useLayoutEffect, useRef, useState } from 'react'
import { motionMs } from '@/lib/motion'

/* 收起动画的兜底收尾：CSS 播完会有 transitionend，这条只是漏掉事件的保险，
   所以比 .anim-disclose 的时长多给 40ms。两边读同一个令牌，不再各写一遍。 */
const collapseMs = (): number => motionMs('--dur-disclose', 220) + 40

/**
 * 展开/收起容器：让「空间」跟着内容一起动，而不是单帧把下方内容顶开。
 *
 * 收起过程中内容仍挂载（否则没有可过渡的起点），播完后再移出布局 ——
 * 不然 flex 的 gap、divide 边框会在 0 高度上留下一道缝。
 * 期间用 inert 把它移出 Tab 顺序与无障碍树。
 *
 * animateOnMount 用于新插入的一块：先以 0 高度画一帧，再撑到实测高度。
 */
export function Disclosure({
  open,
  animateOnMount = false,
  className,
  children
}: {
  open: boolean
  animateOnMount?: boolean
  className?: string
  children: React.ReactNode
}): React.JSX.Element {
  const contentRef = useRef<HTMLDivElement | null>(null)
  const [contentHeight, setContentHeight] = useState(0)
  const [inFlow, setInFlow] = useState(open)
  const [grown, setGrown] = useState(open && !animateOnMount)

  useLayoutEffect(() => {
    const node = contentRef.current
    if (!node) return
    const sync = (): void => {
      // 移出布局时 offsetHeight 是 0，别让它覆盖掉上一次的真实高度
      const height = node.offsetHeight
      if (height > 0) setContentHeight(height)
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    if (open) {
      setInFlow(true)
      if (grown) return
      // 需要先有一帧 0 高度作为过渡起点
      const frame = requestAnimationFrame(() => setGrown(true))
      return () => cancelAnimationFrame(frame)
    }
    setGrown(false)
    const timer = window.setTimeout(() => setInFlow(false), collapseMs())
    return () => window.clearTimeout(timer)
  }, [open, grown])

  /* 挂载时不能先给 0 高度：contentHeight 还没量出来，写 0 会让浏览器把「0 → 实测值」
     当成一次高度过渡，于是页面一进来整块内容就从上往下弹一遍（实测 0→70px 约 220ms）。
     只有显式要 animateOnMount（新插入的一块）才从 0 长起来。 */
  const height = !grown ? 0 : contentHeight > 0 ? contentHeight : undefined

  return (
    <div
      className={`anim-disclose overflow-hidden ${className ?? ''}`}
      style={{ display: inFlow ? undefined : 'none', height }}
      inert={!open}
      aria-hidden={!open}
      onTransitionEnd={(event) => {
        if (!open && event.propertyName === 'height' && event.target === event.currentTarget) setInFlow(false)
      }}
    >
      <div ref={contentRef}>{children}</div>
    </div>
  )
}
