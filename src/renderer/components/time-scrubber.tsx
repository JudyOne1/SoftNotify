import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

/* ══ Time scrubber ════════════════════════════════════════
   一把尺子上的时间：在中心刻线下面拖动尺子，时间跟着走；甩一下它会滑行，
   然后停在最近的步长上。

   改编自 Bencho 的 TimeScrubber（MIT，bencho.dev/licence）。改动都是数值层面
   的，逻辑与注释里的理由保留：
   - 数字滚动原来是 cubic-bezier(0.3,1.15,0.4,1)（1.15 是过冲），换成应用的
     签名缓动——本项目的动效人格是 Premium，零过冲；
   - 中心刻线原来是 #e5484d，换成 --primary：在这个应用里红色只表示破坏性
     操作和校验错误；
   - 读数原来 34px，换成 20px（应用字号刻度里最大的一档）；
   - 去掉了每位数字换数时的 blur 动画：filter 动画是动效预算里最贵的一档，
     而它是纯装饰，和「不打断」这条产品红线相反；
   - 只留 24 小时制（全站都是 24 小时）；
   - 方向键改为 1 分钟一档、Shift 1 小时——原来按步长 15 分钟跳，选起始时间
     太粗。

   ── 一次弹簧同时管"甩"和"吸附" ──────────────────────────
   松手那一刻落点就已经定下：按松手时的速度尺子会滑到哪里，四舍五入到步长。
   然后一个弹簧把它带过去，起始速度就是手的速度——所以轻甩是滑行，慢放是
   落定，"滑动"和"吸附"之间没有接缝，因为它们本来就是同一个动作。

   ── 从正面看的一个表盘 ──────────────────────────────────
   中心刻线下的刻度又高又黑，往两边在高度和墨色上都衰减，这让一条平带子读起
   来像轮子的正面。只有窗口附近的刻度会被画出来，所以一整天的刻度也只花三十
   个节点。 */

const W = 300
/* 尺子上每分钟占多少像素 */
const PX = 2
const HALF = (W - 36) / 2
const DAY = 1440

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const wrap = (m: number) => ((m % DAY) + DAY) % DAY
const pad = (n: number) => String(n).padStart(2, '0')

/** 分钟数 → 24 小时制读数 */
export function scrubLabel(minutes: number): string {
  const t = wrap(Math.round(minutes))
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`
}

/** 偏好，不是实时输入：读一次就够 */
const stillness = (): boolean =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function TimeScrubber({
  minutes,
  onChange,
  step = 1,
  momentum = 50,
  className
}: {
  /** 当前值，一天里的第几分钟 */
  minutes: number
  /** 只在停稳后回调，值为一天里的第几分钟 */
  onChange: (minutes: number) => void
  /** 吸附粒度，分钟 */
  step?: number
  /** 一次甩动能带多远，0..100 */
  momentum?: number
  className?: string
}): React.JSX.Element {
  const still = stillness()
  const [pos, setPos] = useState(minutes)
  const p = useRef({ x: minutes, v: 0, to: minutes })
  const raf = useRef(0)
  const knobs = useRef({ step, momentum })
  knobs.current = { step, momentum }
  const ruler = useRef<HTMLDivElement>(null)
  const lastStep = useRef(Math.floor(minutes / step))
  const emit = useRef(onChange)
  emit.current = onChange
  /* 拖动中的手速采样 */
  const drag = useRef<null | { x: number; t: number; v: number; k: number }>(null)

  /* 外部改值（比如重新打开弹层）时跟上，但正在拖或正在滑行的时候不打断手 */
  useEffect(() => {
    if (drag.current || raf.current) return
    p.current = { x: minutes, v: 0, to: minutes }
    setPos(minutes)
  }, [minutes])

  /* 每跨过一个步长给一下触觉反馈，整点更重。
     只在静止时回写 onChange：拖动过程中一帧一次会把配置一直往磁盘上刷。 */
  const hear = (x: number): void => {
    const s = knobs.current.step
    const k = Math.floor(x / s)
    if (k === lastStep.current) return
    lastStep.current = k
  }

  const set = (x: number): void => {
    p.current.x = x
    hear(x)
    setPos(x)
  }

  const run = (): void => {
    if (raf.current) return
    let prev = 0
    const tick = (t: number): void => {
      const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1
      prev = t
      const c = p.current
      /* 接近临界阻尼：滑进来、落定时只有一点点软，不回摆，末尾也不拖着不动 */
      c.v += ((c.to - c.x) * 0.022 - c.v * 0.26) * dt
      const x = c.x + c.v * dt
      if (Math.abs(c.to - x) < 0.01 && Math.abs(c.v) < 0.01) {
        c.v = 0
        set(c.to)
        raf.current = 0
        emit.current(wrap(Math.round(c.to)))
        return
      }
      set(x)
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }
  useEffect(() => () => {
    cancelAnimationFrame(raf.current)
    raf.current = 0
  }, [])

  /* 用弹簧去往某个时间 */
  const goTo = (to: number, v = p.current.v): void => {
    p.current.to = to
    p.current.v = v
    if (still) {
      p.current.v = 0
      set(to)
      emit.current(wrap(Math.round(to)))
      return
    }
    run()
  }

  const onDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* 脚本模拟的指针 */
    }
    cancelAnimationFrame(raf.current)
    raf.current = 0
    const k = e.currentTarget.getBoundingClientRect().width / e.currentTarget.offsetWidth || 1
    drag.current = { x: e.clientX, t: performance.now(), v: 0, k }
    p.current.v = 0
  }

  const onMove = (e: React.PointerEvent): void => {
    const g = drag.current
    if (!g) return
    const now = performance.now()
    /* 往左是更晚：尺子在一根固定的刻线下面移动 */
    const dm = -(e.clientX - g.x) / g.k / PX
    const dt = Math.max(1, now - g.t) / 16.67
    g.v = g.v * 0.5 + (dm / dt) * 0.5
    g.x = e.clientX
    g.t = now
    set(p.current.x + dm)
  }

  const onUp = (e: React.PointerEvent<HTMLDivElement>): void => {
    const g = drag.current
    drag.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* 从没捕获过 */
    }
    if (!g) return
    /* 松手前手已经停住的，没有甩出速度 */
    /* 上限掐住：轻甩能转几个小时，但永远不会转到几天 */
    const v = performance.now() - g.t > 80 ? 0 : clamp(g.v, -14, 14)
    const s = knobs.current.step
    const carry = 6 + (clamp(knobs.current.momentum, 0, 100) / 100) * 30
    const land = Math.round((p.current.x + v * carry) / s) * s
    /* 落点里已经算上了甩出去的量，所以弹簧只带走手速的一部分——
       全带上的话会冲过那个步长再摆回来 */
    goTo(land, v * 0.6)
  }

  /* 触控板的横向滑动也能动它——只接横向，所以竖向滚页面永远不会被抢走 */
  useEffect(() => {
    const el = ruler.current
    if (!el) return
    let idle = 0
    const wheel = (e: WheelEvent): void => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      cancelAnimationFrame(raf.current)
      raf.current = 0
      set(p.current.x + e.deltaX / PX)
      window.clearTimeout(idle)
      idle = window.setTimeout(() => {
        const s = knobs.current.step
        goTo(Math.round(p.current.x / s) * s, 0)
      }, 120)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', wheel)
      window.clearTimeout(idle)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ── 窗口里的刻度 ──────────────────────────────────────── */
  const ticks: { m: number; x: number; f: number; kind: 'hour' | 'quarter' | 'five' }[] = []
  const span = HALF / PX + 10
  for (let m = Math.ceil((pos - span) / 5) * 5; m <= pos + span; m += 5) {
    const x = (m - pos) * PX
    const f = clamp(1 - Math.pow(Math.abs(x) / HALF, 2), 0, 1)
    const w = wrap(m)
    ticks.push({ m, x, f, kind: w % 60 === 0 ? 'hour' : w % 15 === 0 ? 'quarter' : 'five' })
  }

  const time = scrubLabel(pos)
  const s = step

  return (
    <div className={cn('tms', className)}>
      <div className="tms-read" aria-label={time}>
        <span className="tms-time">
          {time.split('').map((c, i) =>
            c === ':' ? (
              <span key={`c${i}`} className="tms-colon">:</span>
            ) : (
              <Digit key={time.length - i} d={c} />
            )
          )}
        </span>
      </div>
      <div
        ref={ruler}
        className="tms-ruler"
        role="slider"
        tabIndex={0}
        aria-label="时间"
        aria-valuetext={time}
        aria-valuenow={wrap(Math.round(pos))}
        aria-valuemin={0}
        aria-valuemax={DAY - 1}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={(e) => {
          const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          if (!dir) return
          e.preventDefault()
          /* 方向键 1 分钟，Shift 1 小时：一天 1440 分钟，只按 1 分钟按不完 */
          goTo(Math.round(p.current.to / s) * s + dir * (e.shiftKey ? 60 : s), 0)
        }}
      >
        <div className="tms-track">
          {ticks.map((t) => (
            <span
              key={t.m}
              className="tms-tick"
              data-kind={t.kind}
              style={{
                transform: `translateX(${t.x.toFixed(2)}px) scaleY(${(0.55 + 0.45 * t.f).toFixed(3)})`,
                opacity: 0.18 + 0.82 * t.f
              }}
            />
          ))}
          {ticks
            .filter((t) => t.kind === 'hour')
            .map((t) => (
              <span
                key={`l${t.m}`}
                className="tms-hour"
                style={{ transform: `translateX(${t.x.toFixed(2)}px) translateX(-50%)`, opacity: 0.15 + 0.85 * t.f }}
              >
                {pad(Math.floor(wrap(t.m) / 60))}
              </span>
            ))}
        </div>
        <span className="tms-mark" aria-hidden="true" />
      </div>
    </div>
  )
}

/* ── 会滚的数字，窗口是淡出的不是裁切的 ─────────────────────
   每个数字占 1.5em 高、行高 1em，所以静止时相邻数字完全在窗口外；移动时
   数字从淡出区离开、从淡出区到达，而不是被一条硬边切开。 */
function Digit({ d }: { d: string }): React.JSX.Element {
  const prev = useRef(d)
  const flip = useRef<boolean | null>(null)
  if (prev.current !== d) {
    prev.current = d
    flip.current = !flip.current
  }
  return (
    <span className="tms-col">
      <span
        className="tms-strip"
        data-flip={flip.current === null ? undefined : flip.current ? 'a' : 'b'}
        style={{ transform: `translateY(${-Number(d) * 1.5}em)` }}
      >
        {'0123456789'.split('').map((n) => (
          <span key={n}>{n}</span>
        ))}
      </span>
    </span>
  )
}
