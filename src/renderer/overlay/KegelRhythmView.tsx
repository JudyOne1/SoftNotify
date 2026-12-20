import { useEffect, useRef } from 'react'
import {
  evaluateKegelSession,
  formatKegelClock,
  type KegelSession,
  type KegelTrackState
} from '@shared/kegel-charts'

interface Mote {
  x: number
  y: number
  vy: number
  life: number
  maxLife: number
  size: number
}

/**
 * 下落式提肛跟练视图（严格遵循医疗建议：收紧 N 秒 → 放松 N 秒 × M 次）：
 * - 顶部：工位火柴人（收紧时骨盆位置柔光微抬）+ 当前阶段与呼吸要点 + 完成度/倒计时
 * - 中部：Canvas 平缓下落长条（蓝条 = 收紧 N 秒，空档 = 放松 N 秒）+ 右侧秒数倒计时与次数
 * - 底部：逐次进度胶囊（一眼看清完成了几次、还剩几次）
 */
export function KegelTrackStage({
  session,
  elapsedMs,
  discreet,
  paused
}: {
  session: KegelSession
  elapsedMs: number
  discreet: boolean
  paused: boolean
}): React.JSX.Element {
  const state = evaluateKegelSession(session, elapsedMs, discreet)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const motesRef = useRef<Mote[]>([])
  const lastFrameTimeRef = useRef<number>(performance.now())
  const moteTickRef = useRef<number>(0)

  const squeezeWord = discreet ? '收紧' : '提肛'
  const statusWord = state.inLeadIn
    ? '准备'
    : state.isSqueezing
      ? squeezeWord
      : '放松'

  // 可视时间窗：让画面同时能看到当前条和下一条的衔接（收紧 3 秒时约 6.5 秒窗口）
  const lookaheadMs = Math.max(5500, session.holdSec * 2200)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const cssW = canvas.clientWidth || 296
    const cssH = canvas.clientHeight || 178
    const targetW = Math.round(cssW * dpr)
    const targetH = Math.round(cssH * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }

    ctx.save()
    ctx.scale(dpr, dpr)

    const now = performance.now()
    const dt = paused ? 0 : Math.min(0.05, Math.max(0.004, (now - lastFrameTimeRef.current) / 1000))
    lastFrameTimeRef.current = now

    const judgeY = cssH - 44
    const laneLeft = 16
    const laneWidth = cssW - 96 // 右侧留给大号秒数倒数与第 X/10 次
    const laneCenter = laneLeft + laneWidth / 2
    const barW = Math.max(108, laneWidth - 20)
    const barX = laneCenter - barW / 2
    const pxPerMs = (judgeY - 10) / lookaheadMs

    // 深蓝静谧底色，突出柔和青蓝光条
    const bgGrad = ctx.createLinearGradient(0, 0, 0, cssH)
    bgGrad.addColorStop(0, '#0a101d')
    bgGrad.addColorStop(1, '#0e172a')
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, cssW, cssH)

    // 轨道浅边框
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.09)'
    ctx.lineWidth = 1
    ctx.strokeRect(laneLeft + 0.5, 6.5, laneWidth - 1, judgeY + 32)

    // 绘制下落长条（收紧段）与空档提示（放松段）
    ctx.save()
    ctx.beginPath()
    ctx.rect(laneLeft + 1, 6, laneWidth - 2, judgeY - 4)
    ctx.clip()

    for (const bar of session.bars) {
      const startDiff = bar.startMs - elapsedMs
      const endDiff = bar.endMs - elapsedMs
      const nextStartDiff = bar.endMs + bar.holdMs - elapsedMs

      // 画「放松」空档柔和文字提示
      if (endDiff > -300 && endDiff < lookaheadMs) {
        const relaxMidMs = (endDiff + nextStartDiff) / 2
        const relaxY = judgeY - relaxMidMs * pxPerMs
        if (relaxY > 18 && relaxY < judgeY - 12) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.36)'
          ctx.font = '500 10px system-ui, "PingFang SC", sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(`放松 ${session.holdSec} 秒`, laneCenter, relaxY)
        }
      }

      if (endDiff < -40) continue
      if (startDiff > lookaheadMs + 120) break

      const headY = Math.min(judgeY, judgeY - startDiff * pxPerMs)
      const tailY = judgeY - endDiff * pxPerMs
      const bodyH = Math.max(14, headY - tailY)
      const active = startDiff <= 0 && endDiff >= 0

      // 柔和的青蓝渐层长条
      const barGrad = ctx.createLinearGradient(0, tailY, 0, headY)
      barGrad.addColorStop(0, active ? 'rgba(56, 189, 248, 0.36)' : 'rgba(56, 189, 248, 0.22)')
      barGrad.addColorStop(0.65, active ? 'rgba(56, 189, 248, 0.78)' : 'rgba(56, 189, 248, 0.54)')
      barGrad.addColorStop(1, active ? 'rgba(125, 211, 252, 0.96)' : 'rgba(56, 189, 248, 0.84)')
      roundRect(ctx, barX, tailY, barW, bodyH, 8)
      ctx.fillStyle = barGrad
      ctx.fill()

      ctx.strokeStyle = active ? 'rgba(186, 230, 253, 0.92)' : 'rgba(125, 211, 252, 0.52)'
      ctx.lineWidth = active ? 1.5 : 1
      ctx.stroke()

      // 条内文字（随剩余高度自然贴在可见中部）
      if (bodyH >= 22) {
        const textY = Math.max(tailY + 12, Math.min(headY - 12, (tailY + headY) / 2))
        ctx.fillStyle = '#061527'
        ctx.font = '600 11px system-ui, "PingFang SC", sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(
          active ? `${squeezeWord} ${state.phaseSecondsLeft}s` : `${squeezeWord} ${session.holdSec} 秒`,
          laneCenter,
          textY
        )
      }
    }

    // 顶部柔和渐隐雾层
    const topFade = ctx.createLinearGradient(0, 6, 0, 34)
    topFade.addColorStop(0, 'rgba(10, 16, 29, 0.96)')
    topFade.addColorStop(1, 'rgba(10, 16, 29, 0)')
    ctx.fillStyle = topFade
    ctx.fillRect(laneLeft, 6, laneWidth, 28)
    ctx.restore()

    // 准备期倒计时
    if (state.inLeadIn) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.92)'
      ctx.font = '600 15px system-ui, "PingFang SC", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`准备 · ${state.leadInSec}`, laneCenter, judgeY * 0.48)
    }

    // 判定线与收紧时的轻柔泛光
    if (state.isSqueezing) {
      const glow = ctx.createRadialGradient(laneCenter, judgeY, 4, laneCenter, judgeY, barW * 0.62)
      glow.addColorStop(0, 'rgba(56, 189, 248, 0.45)')
      glow.addColorStop(1, 'rgba(56, 189, 248, 0)')
      ctx.fillStyle = glow
      ctx.fillRect(laneLeft, judgeY - 24, laneWidth, 48)

      // 缓慢漂浮的柔和光点（呼吸感，非电玩爆裂）
      if (!paused) {
        moteTickRef.current += dt
        if (moteTickRef.current >= 0.14) {
          moteTickRef.current = 0
          motesRef.current.push({
            x: laneCenter + (Math.random() - 0.5) * barW * 0.8,
            y: judgeY,
            vy: -18 - Math.random() * 22,
            life: 0,
            maxLife: 0.7 + Math.random() * 0.35,
            size: 1.5 + Math.random() * 1.4
          })
        }
      }
    }

    ctx.strokeStyle = state.isSqueezing ? '#bae6fd' : 'rgba(125, 211, 252, 0.42)'
    ctx.lineWidth = state.isSqueezing ? 2.2 : 1.4
    ctx.beginPath()
    ctx.moveTo(laneLeft + 6, judgeY)
    ctx.lineTo(laneLeft + laneWidth - 6, judgeY)
    ctx.stroke()

    // 更新并绘制漂浮光点
    const alive: Mote[] = []
    for (const m of motesRef.current) {
      m.life += dt
      if (m.life >= m.maxLife) continue
      m.y += m.vy * dt
      const alpha = Math.sin((m.life / m.maxLife) * Math.PI) * 0.85
      ctx.fillStyle = `rgba(125, 211, 252, ${alpha.toFixed(2)})`
      ctx.beginPath()
      ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2)
      ctx.fill()
      alive.push(m)
    }
    motesRef.current = alive

    // 底部实时状态胶囊
    const padY = judgeY + 9
    const padH = 26
    roundRect(ctx, barX, padY, barW, padH, 7)
    if (state.isSqueezing) {
      const activeGrad = ctx.createLinearGradient(barX, padY, barX + barW, padY)
      activeGrad.addColorStop(0, '#0284c7')
      activeGrad.addColorStop(0.5, '#38bdf8')
      activeGrad.addColorStop(1, '#0284c7')
      ctx.fillStyle = activeGrad
      ctx.fill()
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.88)'
      ctx.lineWidth = 1
      ctx.stroke()
    } else {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.85)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)'
      ctx.lineWidth = 1
      ctx.stroke()
    }
    ctx.fillStyle = state.isSqueezing ? '#061527' : 'rgba(148, 163, 184, 0.9)'
    ctx.font = '600 11.5px system-ui, "PingFang SC", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const padLabel = state.inLeadIn
      ? `• 准备 ${state.leadInSec} 秒`
      : state.isSqueezing
        ? `• ${squeezeWord} · 保持`
        : '• 放松 · 呼吸'
    ctx.fillText(padLabel, laneCenter, padY + padH / 2 + 0.5)

    // 右侧医疗节奏读数：当前阶段秒数倒计时 + 第 X / 10 次
    const hudX = laneLeft + laneWidth + (cssW - (laneLeft + laneWidth)) / 2
    ctx.fillStyle = state.isSqueezing ? '#7dd3fc' : 'rgba(148, 163, 184, 0.78)'
    ctx.font = '600 10.5px system-ui, "PingFang SC", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(statusWord, hudX, judgeY - 46)

    ctx.fillStyle = state.isSqueezing ? '#38bdf8' : '#e2e8f0'
    ctx.font = '700 26px ui-monospace, SFMono-Regular, system-ui, sans-serif'
    ctx.fillText(state.phaseSecondsLeft > 0 ? `${state.phaseSecondsLeft}s` : '—', hudX, judgeY - 18)

    ctx.fillStyle = 'rgba(148, 163, 184, 0.8)'
    ctx.font = '600 10.5px ui-monospace, SFMono-Regular, system-ui, sans-serif'
    ctx.fillText(`${state.currentRep || 1} / ${session.reps} 次`, hudX, judgeY + 12)

    ctx.restore()
  }, [session, elapsedMs, paused, state, squeezeWord, statusWord, lookaheadMs])

  return (
    <div className="kegel-rhythm">
      {/* 顶部：工位火柴人 + 当前状态与医疗要点 + 完成度与剩余时长 */}
      <div className="kegel-rhythm-top">
        <WorkstationFigure active={state.isSqueezing} />
        <div className="kegel-rhythm-status">
          <div className="kegel-rhythm-status-row">
            <strong className={`kegel-rhythm-word${state.isSqueezing ? ' is-active' : ''}`}>
              {statusWord}
            </strong>
            <span className="kegel-rhythm-stage-pill">
              {state.inLeadIn ? `${session.holdSec}秒收 / ${session.holdSec}秒放` : `第 ${state.currentRep} / ${session.reps} 次`}
            </span>
          </div>
          <p className="kegel-rhythm-hint">{state.tip}</p>
        </div>
        <div className="kegel-rhythm-metrics">
          <span className="kegel-rhythm-pct">{state.progressPercent}%</span>
          <span className="kegel-rhythm-clock">{formatKegelClock(state.remainingMs)}</span>
        </div>
      </div>

      {/* 中部：下落节奏条 Canvas */}
      <div className="kegel-lane-wrap">
        <canvas
          ref={canvasRef}
          className="kegel-lane-canvas"
          aria-label={`${discreet ? '静力' : '提肛'}跟练轨道：当前${statusWord}，第 ${state.currentRep} / ${session.reps} 次`}
        />
      </div>

      {/* 底部：逐次进度指示条 */}
      <RepProgressStrip session={session} state={state} />
    </div>
  )
}

/** 坐姿工位火柴人：收紧时骨盆处亮起柔和青蓝光晕并轻抬 */
function WorkstationFigure({ active }: { active: boolean }): React.JSX.Element {
  return (
    <svg
      className={`kegel-figure${active ? ' is-active' : ''}`}
      viewBox="0 0 84 62"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="kegel-hip-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#0ea5e9" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* 桌子 + 笔记本电脑 */}
      <line x1="6" y1="42" x2="36" y2="42" stroke="currentColor" strokeOpacity="0.38" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="12" y1="42" x2="12" y2="57" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.4" strokeLinecap="round" />
      <line x1="31" y1="42" x2="31" y2="57" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.4" strokeLinecap="round" />
      <polyline points="17,31 20,40 29,40" fill="none" stroke="currentColor" strokeOpacity="0.62" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* 办公椅 */}
      <polyline points="62,28 62,46 47,46" fill="none" stroke="currentColor" strokeOpacity="0.34" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="55" y1="46" x2="55" y2="56" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="49" y1="56" x2="61" y2="56" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.5" strokeLinecap="round" />

      {/* 骨盆/臀部柔光区 */}
      <circle
        cx="54"
        cy="42"
        r={active ? 13 : 5}
        fill="url(#kegel-hip-glow)"
        className="kegel-figure-glow"
      />

      {/* 火柴人本体（收紧时微微上提） */}
      <g className="kegel-figure-body">
        <circle cx="53" cy="13" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M53 18 C55 25, 55 34, 54 41" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <polyline points="53,23 41,34 27,39" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <polyline points="54,41 39,43 39,56" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="54" cy="41.5" r={active ? 3.1 : 1.8} fill={active ? '#7dd3fc' : 'rgba(125,211,252,0.35)'} />
      </g>
    </svg>
  )
}

function RepProgressStrip({
  session,
  state
}: {
  session: KegelSession
  state: KegelTrackState
}): React.JSX.Element {
  if (session.reps > 15) {
    return (
      <div className="kegel-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={state.progressPercent}>
        <span className="kegel-bar-fill" style={{ width: `${state.progressPercent}%` }} />
      </div>
    )
  }
  return (
    <div className="kegel-reps-strip" aria-label={`已完成 ${state.completedReps} / ${session.reps} 次`}>
      {session.bars.map((bar) => {
        const done = bar.rep <= state.completedReps && !(bar.rep === state.currentRep && state.isSqueezing)
        const current = bar.rep === state.currentRep && !state.inLeadIn
        const fill = done
          ? 100
          : current
            ? Math.round((state.isSqueezing ? state.phaseRatio * 0.5 : 0.5 + state.phaseRatio * 0.5) * 100)
            : 0
        return (
          <div key={bar.rep} className={`kegel-rep-pip${current ? ' is-current' : ''}${done ? ' is-done' : ''}`}>
            <span className="kegel-rep-pip-fill" style={{ width: `${fill}%` }} />
          </div>
        )
      })}
    </div>
  )
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}
