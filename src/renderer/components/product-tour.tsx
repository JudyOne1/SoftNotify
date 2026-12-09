import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from 'motion/react'

/* --------------------------------------------------------------------------
 *  聚光灯引导：整屏压暗，在目标元素上挖一个洞，卡片跟着目标走。
 *
 *  移植自 Judy 提供的 ProductTour 源码（framer-motion 版），按源码原样保留：
 *  弹簧参数、缓动、挖洞入场、滚动等待、卡片高度测量、滚动/缩放跟随、
 *  滚轮锁定、键盘 ← → Esc、焦点陷阱与还原。
 *  只做三处适配：依赖换成项目已装的 motion/react、配色换成项目语义令牌、文案中文化。
 *
 *  <ProductTour open={open} steps={steps} onClose={(reason) => setOpen(false)} />
 *  步骤的 target 是 CSS 选择器或 getter；不写 target 就是居中的说明卡。
 * -------------------------------------------------------------------------- */

export type TourPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right'
export type TourTarget = string | (() => HTMLElement | null)

export type TourStep = {
  target?: TourTarget
  title: string
  body: ReactNode
  placement?: TourPlacement
  /** 目标与挖洞边缘的间距（默认 8） */
  padding?: number
  /** 挖洞圆角；默认取元素自己的圆角 + 间距 */
  radius?: number
  /** 设成 false 就永远不自动滚动到这个目标 */
  scroll?: boolean
}

export type TourCloseReason = 'done' | 'skip' | 'dismiss'

export interface ProductTourProps {
  steps: TourStep[]
  open: boolean
  onClose: (reason: TourCloseReason) => void
  onStepChange?: (index: number) => void
  startAt?: number
  closeOnOverlayClick?: boolean
}

type Rect = { x: number; y: number; w: number; h: number; r: number }

const CARD_W = 340
const SHEET_W = 440 // 窄屏下卡片停靠底部时的最大宽度
const SMALL = 640 // 低于这个宽度卡片停靠底部
const cardWidth = (vw: number): number => (vw < SMALL ? Math.min(SHEET_W, vw - 24) : CARD_W)
const EASE_OUT = [0.23, 1, 0.32, 1] as const
const SPOT = { type: 'spring', stiffness: 380, damping: 38, mass: 0.9 } as const
const CARD = { type: 'spring', stiffness: 320, damping: 34, mass: 0.9 } as const

const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), max)
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()))

/* ------------------------------ DOM helpers -------------------------------- */

function resolve(t?: TourTarget): HTMLElement | null {
  if (!t) return null
  return typeof t === 'string' ? document.querySelector<HTMLElement>(t) : t()
}

function rectOf(el: HTMLElement, s: TourStep): Rect {
  const b = el.getBoundingClientRect()
  const p = s.padding ?? 8
  const w = b.width + p * 2
  const h = b.height + p * 2
  const cs = getComputedStyle(el).borderTopLeftRadius
  let br = parseFloat(cs) || 0
  if (cs.includes('%')) br = (br / 100) * Math.min(b.width, b.height)
  const r = s.radius ?? Math.min(Math.max(br + p, 8), Math.min(w, h) / 2)
  return { x: b.left - p, y: b.top - p, w, h, r }
}

// 找到元素（可能挂载得晚）、滚进视口、等滚动停稳
async function prepare(s: TourStep, instant: boolean, bottomInset = 0): Promise<HTMLElement | null> {
  if (!s.target) return null
  let el = resolve(s.target)
  for (let i = 0; !el && i < 36; i++) {
    await frame()
    el = resolve(s.target)
  }
  if (!el) return null

  const b = el.getBoundingClientRect()
  const M = 24
  const visible =
    b.top >= M && b.bottom <= window.innerHeight - M - bottomInset && b.left >= 0 && b.right <= window.innerWidth
  if (s.scroll !== false && !visible) {
    // scroll-margin 让「居中」落在停靠卡片上方的区域里
    const prevMargin = el.style.scrollMarginBottom
    if (bottomInset) el.style.scrollMarginBottom = `${bottomInset}px`
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: instant ? 'auto' : 'smooth' })
    let last = el.getBoundingClientRect().top
    let still = 0
    const t0 = performance.now()
    while (still < 6 && performance.now() - t0 < 1000) {
      await frame()
      const top = el.getBoundingClientRect().top
      still = Math.abs(top - last) < 0.5 ? still + 1 : 0
      last = top
    }
    el.style.scrollMarginBottom = prevMargin
  }
  return el
}

// 先看偏好那侧放不放得下，再夹回视口内
function place(
  r: Rect | null,
  cw: number,
  ch: number,
  vw: number,
  vh: number,
  pref: TourPlacement = 'auto',
  dock?: number
): { x: number; y: number } {
  const M = 16
  const G = 14
  if (!r) return { x: (vw - cw) / 2, y: (vh - ch) / 2 }
  if (dock !== undefined) return { x: (vw - cw) / 2, y: Math.max(12, vh - ch - dock) } // 窄屏：底部卡片

  const room = {
    bottom: vh - (r.y + r.h) - M - ch - G,
    top: r.y - M - ch - G,
    right: vw - (r.x + r.w) - M - cw - G,
    left: r.x - M - cw - G
  }
  const all = ['bottom', 'top', 'right', 'left'] as const
  const order = pref === 'auto' ? all : [pref, ...all.filter((s) => s !== pref)]
  const side = order.find((s) => room[s] >= 0) ?? all.reduce((a, b) => (room[a] > room[b] ? a : b))

  let x = r.x + r.w / 2 - cw / 2
  let y = r.y + r.h / 2 - ch / 2
  if (side === 'bottom') y = r.y + r.h + G
  if (side === 'top') y = r.y - G - ch
  if (side === 'right') x = r.x + r.w + G
  if (side === 'left') x = r.x - G - cw

  return { x: clamp(x, M, Math.max(M, vw - cw - M)), y: clamp(y, M, Math.max(M, vh - ch - M)) }
}

/* -------------------------------- Component -------------------------------- */

const slide = {
  enter: (d: number) => ({ opacity: 0, x: d * 20, filter: 'blur(3px)' }),
  center: { opacity: 1, x: 0, filter: 'blur(0px)' },
  exit: (d: number) => ({ opacity: 0, x: d * -20, filter: 'blur(3px)' })
}

export function ProductTour({
  steps,
  open,
  onClose,
  onStepChange,
  startAt = 0,
  closeOnOverlayClick = false
}: ProductTourProps): React.JSX.Element | null {
  const uid = useId().replace(/:/g, '')
  const reduce = useReducedMotion()

  const [mounted, setMounted] = useState(false)
  const [index, setIndex] = useState(startAt)
  const [ready, setReady] = useState(false)
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) setIndex(clamp(startAt, 0, steps.length - 1))
    else setReady(false)
  }

  // 挖洞与卡片全部走 motion value 手动驱动
  const sx = useMotionValue(0)
  const sy = useMotionValue(0)
  const sw = useMotionValue(0)
  const sh = useMotionValue(0)
  const sr = useMotionValue(0)
  const cx = useMotionValue(0)
  const cy = useMotionValue(0)
  const regionH = useMotionValue(0)

  // SVG <rect> 不接受负的宽高与 rx
  const safeW = useTransform(sw, (v) => Math.max(0, v))
  const safeH = useTransform(sh, (v) => Math.max(0, v))
  const safeR = useTransform(sr, (v) => Math.max(0, v))

  const rectRef = useRef<Rect | null>(null)
  const elRef = useRef<HTMLElement | null>(null)
  const cardHRef = useRef(0)
  const firstRef = useRef(true)
  const preparingRef = useRef(false)
  const movingRef = useRef(false)
  const dirRef = useRef(1)
  const moveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const roRef = useRef<ResizeObserver | null>(null)
  const prevFocus = useRef<Element | null>(null)

  const cardRef = useRef<HTMLDivElement>(null)
  const regionRef = useRef<HTMLDivElement>(null)
  const contentEl = useRef<HTMLDivElement | null>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const safeRef = useRef<HTMLDivElement>(null)

  const step = steps[index]
  const stepRef = useRef(step)
  stepRef.current = step

  const move = (mv: MotionValue<number>, to: number, mode: 'spring' | 'instant', spring: typeof SPOT | typeof CARD = SPOT): void => {
    if (mode === 'instant' || reduce) {
      mv.stop()
      mv.set(to)
    } else animate(mv, to, spring)
  }

  const layoutCut = (mode: 'spring' | 'instant', intro = false): void => {
    const r = rectRef.current
    const c = r ?? { x: window.innerWidth / 2, y: window.innerHeight / 2, w: 0, h: 0, r: 0 }
    if (intro && !reduce && r) {
      // 洞一开始很大，再收拢到目标上
      sx.set(c.x - 48)
      sy.set(c.y - 48)
      sw.set(Math.max(0, c.w + 96))
      sh.set(Math.max(0, c.h + 96))
      sr.set(Math.max(0, c.r + 16))
    }
    move(sx, c.x, mode)
    move(sy, c.y, mode)
    move(sw, Math.max(0, c.w), mode)
    move(sh, Math.max(0, c.h), mode)
    move(sr, Math.max(0, c.r), mode)
  }

  const layoutCard = (mode: 'spring' | 'instant'): void => {
    const vw = window.innerWidth
    const vh = window.innerHeight
    const cw = cardWidth(vw)
    const safe = parseFloat(getComputedStyle(safeRef.current ?? document.body).paddingBottom) || 0
    const dock = vw < SMALL ? 12 + safe : undefined
    const p = place(rectRef.current, cw, cardHRef.current, vw, vh, stepRef.current.placement, dock)
    move(cx, p.x, mode, CARD)
    move(cy, p.y, mode, CARD)
  }

  const go = (i: number): void => {
    if (i < 0) return
    if (i >= steps.length) return onClose('done')
    dirRef.current = i > index ? 1 : -1
    setIndex(i)
    onStepChange?.(i)
  }

  useEffect(() => setMounted(true), [])

  // 1) 步骤变化：找目标 → 滚动 → 测量 → 把洞弹过去
  useEffect(() => {
    if (!open || !mounted) return
    let cancelled = false
    preparingRef.current = true
    void (async () => {
      const s = steps[index]
      const compact = window.innerWidth < SMALL
      if (compact) await frame() // 先让新卡片内容报出高度
      if (cancelled) return
      const safe = parseFloat(getComputedStyle(safeRef.current ?? document.body).paddingBottom) || 0
      const inset = compact ? Math.max(cardHRef.current, 200) + 12 + safe + 12 : 0
      const el = await prepare(s, !!reduce, inset)
      if (cancelled) return
      elRef.current = el
      rectRef.current = el ? rectOf(el, s) : null
      roRef.current?.disconnect()
      if (el) roRef.current?.observe(el)
      preparingRef.current = false

      movingRef.current = true // 移动期间，滚动/缩放让弹簧重新追目标而不是瞬移
      clearTimeout(moveTimer.current)
      moveTimer.current = setTimeout(() => (movingRef.current = false), 700)

      const intro = firstRef.current
      firstRef.current = false
      layoutCut('spring', intro)
      layoutCard(intro ? 'instant' : 'spring')
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index, mounted])

  // 2) 量卡片内容，卡片才能做高度动画并被正确定位
  useEffect(() => {
    if (!open || !mounted) return
    const el = contentEl.current
    if (!el) return
    const report = (): void => {
      const card = cardRef.current
      const region = regionRef.current
      if (!card || !region) return
      const vh = window.innerHeight
      const cap = window.innerWidth < SMALL ? vh * 0.4 : vh - 160 // 长文案在卡片内部滚
      const contentH = Math.min(el.offsetHeight, Math.max(96, cap))
      const chrome = card.offsetHeight - region.offsetHeight // 页眉 + 页脚
      const first = cardHRef.current === 0
      cardHRef.current = contentH + chrome
      move(regionH, contentH, first ? 'instant' : 'spring', CARD)
      if (!preparingRef.current) layoutCard(first ? 'instant' : 'spring')
      setReady(true)
    }
    const ro = new ResizeObserver(report)
    ro.observe(el)
    report()
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index, mounted])

  // 3) 滚动/缩放时让洞粘住目标
  useEffect(() => {
    if (!open || !mounted) return
    let raf = 0
    const update = (): void => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        if (preparingRef.current) return
        const s = stepRef.current
        const el = elRef.current?.isConnected ? elRef.current : resolve(s.target)
        if (el) {
          elRef.current = el
          rectRef.current = rectOf(el, s)
        }
        const mode = movingRef.current ? 'spring' : 'instant'
        layoutCut(mode)
        layoutCard(mode)
      })
    }
    roRef.current = new ResizeObserver(update)
    if (elRef.current) roRef.current.observe(elRef.current)
    window.addEventListener('scroll', update, { capture: true, passive: true })
    window.addEventListener('resize', update)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      cancelAnimationFrame(raf)
      window.visualViewport?.removeEventListener('resize', update)
      roRef.current?.disconnect()
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mounted])

  // 锁住用户滚动（程序化 scrollIntoView 仍可用），关闭时复原
  useEffect(() => {
    if (!open) {
      firstRef.current = true
      cardHRef.current = 0
      rectRef.current = null
      elRef.current = null
      return
    }
    const stop = (e: Event): void => {
      if (cardRef.current?.contains(e.target as Node)) return // 卡片里的文案还能滚
      e.preventDefault()
    }
    window.addEventListener('wheel', stop, { passive: false })
    window.addEventListener('touchmove', stop, { passive: false })
    return () => {
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchmove', stop)
    }
  }, [open])

  // 键盘：← → 翻页，Esc 关闭
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose('dismiss')
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        go(index + 1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        go(index - 1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index])

  // 焦点：就绪后进卡片，关闭时还回原处
  useEffect(() => {
    if (!open) return
    prevFocus.current = document.activeElement
    return () => (prevFocus.current as HTMLElement | null)?.focus?.({ preventScroll: true })
  }, [open])
  useEffect(() => {
    if (open && ready) nextRef.current?.focus({ preventScroll: true })
  }, [open, ready])

  const trapTab = (e: ReactKeyboardEvent): void => {
    if (e.key !== 'Tab') return
    const f = cardRef.current?.querySelectorAll<HTMLElement>('button')
    if (!f?.length) return
    const first = f[0]
    const last = f[f.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  if (!mounted) return null
  const isLast = index === steps.length - 1
  const btn =
    'rounded-lg px-3 py-1.5 max-sm:px-4 max-sm:py-2.5 max-sm:text-sm [-webkit-tap-highlight-color:transparent] text-ui font-medium outline-none transition-transform duration-150 ease-out active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="tour"
          className="fixed inset-0 z-[70]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
        >
          {/* 压暗层 + 带弹簧的挖洞（同时挡住对页面的操作） */}
          <svg
            className="absolute inset-0 h-full w-full"
            aria-hidden
            onClick={closeOnOverlayClick ? () => onClose('dismiss') : undefined}
          >
            <defs>
              <mask id={`${uid}-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
                <rect width="100%" height="100%" fill="white" />
                <motion.rect x={sx} y={sy} width={safeW} height={safeH} rx={safeR} fill="black" />
              </mask>
            </defs>
            <rect width="100%" height="100%" fill="black" fillOpacity={0.6} mask={`url(#${uid}-mask)`} />
            <motion.rect
              x={sx}
              y={sy}
              width={safeW}
              height={safeH}
              rx={safeR}
              fill="none"
              stroke="white"
              strokeOpacity={0.35}
              strokeWidth={1.5}
            />
          </svg>

          {/* 读 env(safe-area-inset-bottom)，停靠底部的卡片才不会压到系统横条 */}
          <div ref={safeRef} aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} />

          {/* 提示卡跟着目标走 */}
          <motion.div
            ref={cardRef}
            role="dialog"
            aria-modal="true"
            aria-label="新手引导"
            onKeyDown={trapTab}
            className="absolute left-0 top-0 w-[calc(100vw-24px)] max-w-[440px] overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-[var(--neu-raised)] sm:w-[340px] sm:max-w-none"
            style={{ x: cx, y: cy }}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: ready ? 1 : 0, scale: ready ? 1 : 0.96 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
          >
            <div className="flex items-center justify-between px-4 pt-3 text-note tabular-nums text-muted-foreground">
              <span>
                {index + 1} / {steps.length}
              </span>
              <button
                type="button"
                onClick={() => onClose('skip')}
                className="-my-1.5 -mr-2 rounded px-2 py-1.5 outline-none transition-colors duration-150 [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-[var(--ring)] [@media(hover:hover)]:hover:text-foreground"
              >
                跳过
              </button>
            </div>

            <motion.div ref={regionRef} className="relative overflow-y-auto overflow-x-hidden overscroll-contain" style={{ height: regionH }} aria-live="polite">
              <AnimatePresence mode="popLayout" initial={false} custom={dirRef.current}>
                <motion.div
                  key={index}
                  ref={(el) => {
                    if (el) contentEl.current = el
                  }}
                  custom={dirRef.current}
                  variants={slide}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ duration: 0.2, ease: EASE_OUT }}
                  className="px-4 pb-1 pt-2"
                >
                  <h2 className="text-sm font-semibold tracking-tight text-foreground">{step.title}</h2>
                  <div className="mt-1 text-ui leading-relaxed text-muted-foreground">{step.body}</div>
                </motion.div>
              </AnimatePresence>
            </motion.div>

            <div className="flex items-center justify-between px-4 pb-3 pt-2">
              <div className="flex items-center">
                {steps.map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`跳到第 ${i + 1} 步`}
                    aria-current={i === index}
                    onClick={() => go(i)}
                    className="group px-[3px] py-2 outline-none [-webkit-tap-highlight-color:transparent] max-sm:px-1 max-sm:py-3"
                  >
                    <span
                      className={`block h-1.5 rounded-full transition-[width,background-color] duration-200 ease-out group-focus-visible:ring-2 group-focus-visible:ring-[var(--ring)] ${
                        i === index ? 'w-4 bg-primary' : 'w-1.5 bg-border'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {index > 0 && (
                  <button
                    type="button"
                    onClick={() => go(index - 1)}
                    className={`${btn} text-muted-foreground [@media(hover:hover)]:hover:bg-accent [@media(hover:hover)]:hover:text-foreground`}
                  >
                    上一步
                  </button>
                )}
                <button
                  ref={nextRef}
                  type="button"
                  onClick={() => go(index + 1)}
                  className={`${btn} bg-primary text-primary-foreground`}
                >
                  {isLast ? '完成' : '下一步'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  )
}
