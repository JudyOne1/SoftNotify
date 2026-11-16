/**
 * Framework-free particle dissolve used by the todo row delete action.
 * Adapted from the supplied ParticleDelete component; no React/framer-motion dependency.
 */

export type ParticleDeleteOptions = {
  /** Dissolve duration in ms (default 1100) */
  duration?: number;
  /** Particles per 1,000 px² of the element (default 14) */
  density?: number;
  /** Hard cap on particles (default 1400, lower on touch / low-power devices) */
  maxParticles?: number;
  /** Which way the dissolve sweeps and the dust drifts (default "right") */
  direction?: 'right' | 'left' | 'up' | 'down';
  /** Override the colors. Defaults to light/dark compatible neutral greys */
  colors?: string[];
}

const DEFAULT_PARTICLE_COLORS = ['#8a8a8e', '#71717a', '#9ca3af', '#6b7280', '#78716c']

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

export function restoreParticleDelete(el: HTMLElement): void {
  el.style.removeProperty('mask-image')
  el.style.removeProperty('-webkit-mask-image')
  el.style.filter = ''
  el.style.opacity = ''
  el.style.willChange = ''
}

export function particleDelete(el: HTMLElement, options: ParticleDeleteOptions = {}): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()

  const coarse = window.matchMedia('(pointer: coarse)').matches
  const lowPower = (navigator.hardwareConcurrency ?? 8) <= 4
  const {
    duration = 1100,
    density = 14,
    maxParticles = coarse || lowPower ? 700 : 1400,
    direction = 'right',
    colors
  } = options

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return el
      .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' })
      .finished.then(() => {
        el.style.opacity = '0'
      })
  }

  const rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return Promise.resolve()

  const palette = (colors?.length ? colors : DEFAULT_PARTICLE_COLORS).map((c) => ({ c, w: 1 }))
  const total = palette.reduce((s, p) => s + p.w, 0)
  const pick = (): number => {
    let r = Math.random() * total
    for (let i = 0; i < palette.length; i++) {
      r -= palette[i].w
      if (r <= 0) return i
    }
    return palette.length - 1
  }

  const pad = Math.round(Math.min(140, Math.max(60, Math.max(rect.width, rect.height) * 0.35)))
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const cw = rect.width + pad * 2
  const ch = rect.height + pad * 2
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(cw * dpr)
  canvas.height = Math.round(ch * dpr)
  Object.assign(canvas.style, {
    position: 'absolute',
    left: `${rect.left + window.scrollX - pad}px`,
    top: `${rect.top + window.scrollY - pad}px`,
    width: `${cw}px`,
    height: `${ch}px`,
    pointerEvents: 'none',
    zIndex: '2147483000'
  })
  canvas.setAttribute('aria-hidden', 'true')
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve()
  ctx.scale(dpr, dpr)
  ctx.translate(pad, pad)
  document.body.appendChild(canvas)

  const horizontal = direction === 'right' || direction === 'left'
  const sgn = direction === 'right' || direction === 'down' ? 1 : -1
  const length = horizontal ? rect.width : rect.height
  const cross = horizontal ? rect.height : rect.width
  const angle = { right: 90, left: 270, down: 180, up: 0 }[direction]
  const soft = 14

  type Particle = {
    t0: number; x: number; y: number; vx: number; vy: number;
    life: number; age: number; size: number; ph: number; a0: number; ci: number;
  }

  const count = Math.round(Math.min(maxParticles, Math.max(80, (rect.width * rect.height * density) / 1000)))
  const queue: Particle[] = Array.from({ length: count }, () => {
    const u = Math.random()
    const f = (u * 100 + soft) / (100 + soft)
    const t0 = (Math.acos(1 - 2 * f) / Math.PI) * duration
    const a = u * length + (Math.random() - 0.5) * 3
    const c = Math.random() * cross
    const along = sgn * (24 + Math.random() ** 2 * 210)
    const crossV = horizontal ? -(10 + Math.random() * 80) + (Math.random() - 0.5) * 40 : (Math.random() - 0.5) * 100
    const big = Math.random() < 0.06
    return {
      t0,
      x: horizontal ? (sgn === 1 ? a : length - a) : c,
      y: horizontal ? c : sgn === 1 ? a : length - a,
      vx: horizontal ? along : crossV,
      vy: horizontal ? crossV : along,
      life: 520 + Math.random() * 620,
      age: 0,
      size: big ? 2.4 + Math.random() * 1.2 : 0.7 + Math.random() * 1.5,
      ph: Math.random() * Math.PI * 2,
      a0: 0.55 + Math.random() * 0.45,
      ci: pick()
    }
  }).sort((p, q) => p.t0 - q.t0)

  const active: Particle[][] = palette.map(() => [])
  let next = 0
  let live = 0

  el.style.willChange = 'mask-image, filter'

  return new Promise<void>((resolve) => {
    const start = performance.now()
    let last = start
    let done = false

    const finish = (): void => {
      if (done) return
      done = true
      canvas.remove()
      el.style.willChange = ''
      resolve()
    }

    const frame = (now: number): void => {
      if (done) return
      const t = now - start
      const dt = Math.min(0.033, (now - last) / 1000)
      last = now
      const sec = t / 1000

      const p = clamp01(t / duration)
      const f = 0.5 * (1 - Math.cos(Math.PI * p))
      const pos = f * (100 + soft)
      const mask = `linear-gradient(${angle}deg, transparent ${(pos - soft).toFixed(2)}%, #000 ${pos.toFixed(2)}%)`
      el.style.setProperty('mask-image', mask)
      el.style.setProperty('-webkit-mask-image', mask)
      el.style.filter = `blur(${(f * 1.4).toFixed(2)}px)`

      while (next < queue.length && queue[next].t0 <= t) {
        const q = queue[next++]
        active[q.ci].push(q)
        live++
      }

      ctx.clearRect(-pad, -pad, cw, ch)
      for (let ci = 0; ci < active.length; ci++) {
        const bucket = active[ci]
        if (!bucket.length) continue
        ctx.fillStyle = palette[ci].c
        for (let i = bucket.length - 1; i >= 0; i--) {
          const q = bucket[i]
          q.age += dt * 1000
          if (q.age >= q.life) {
            bucket[i] = bucket[bucket.length - 1]
            bucket.pop()
            live--
            continue
          }
          q.vx += Math.sin(q.y * 0.021 + sec * 3.1 + q.ph) * 70 * dt
          q.vy += (Math.cos(q.x * 0.019 + sec * 2.4 + q.ph) * 70 - 20) * dt
          const damp = 1 - 0.6 * dt
          q.vx *= damp
          q.vy *= damp
          q.x += q.vx * dt
          q.y += q.vy * dt
          const k = q.age / q.life
          const s = q.size * (1 - 0.5 * k)
          ctx.globalAlpha = q.a0 * (1 - k) ** 1.6
          ctx.fillRect(q.x - s / 2, q.y - s / 2, s, s)
        }
      }
      ctx.globalAlpha = 1

      if (p >= 1 && next >= queue.length && live <= 0) {
        el.style.setProperty('mask-image', 'linear-gradient(0deg, transparent, transparent)')
        el.style.setProperty('-webkit-mask-image', 'linear-gradient(0deg, transparent, transparent)')
        finish()
        return
      }
      requestAnimationFrame(frame)
    }

    requestAnimationFrame(frame)
    setTimeout(finish, duration + 2600)
  })
}
