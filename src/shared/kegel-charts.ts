/**
 * 提肛跟练节奏排程与帧状态求值器（严格遵循医疗建议：收紧 N 秒 → 放松 N 秒 × M 次，默认 3 秒 / 10 次）。
 * 纯函数实现，无 DOM 依赖，便于单元测试。
 */

export type KegelMode = 'track' | 'classic'

export interface KegelRepBar {
  /** 第几次（1-based） */
  rep: number
  /** 本次收紧开始（碰判定线）的时刻（ms） */
  startMs: number
  /** 收紧持续时长（ms） */
  holdMs: number
  /** 收紧结束（开始放松）的时刻（ms） */
  endMs: number
}

export interface KegelSession {
  holdSec: number
  reps: number
  /** 开局准备倒计时（ms），让第一根收紧条从轨道上方平缓落到判定线 */
  leadInMs: number
  /** 整组总时长（ms）：leadIn + reps * (holdSec * 2 * 1000) */
  durationMs: number
  bars: KegelRepBar[]
}

export interface KegelTrackState {
  inLeadIn: boolean
  /** 准备期剩余整秒（3 / 2 / 1），非准备期为 0 */
  leadInSec: number
  /** 当前所处阶段：准备 / 收紧 / 放松 */
  phase: 'ready' | 'squeeze' | 'relax'
  /** 是否处于收紧态 */
  isSqueezing: boolean
  /** 当前正在进行的第几次（1..reps；准备期为 0） */
  currentRep: number
  /** 已完成的次数（松开一次记完成 1 次） */
  completedReps: number
  /** 当前阶段剩余整秒（收紧或放松倒数 3 → 2 → 1） */
  phaseSecondsLeft: number
  /** 当前阶段已走进度 0..1 */
  phaseRatio: number
  /** 当前轮换的柔和注意事项提示 */
  tip: string
  /** 0..100 整组完成度 */
  progressPercent: number
  remainingMs: number
  finished: boolean
}

const MEDICAL_TIPS = [
  '只收骨盆底肌，别收肚子、大腿和臀部',
  '全程正常呼吸，收紧时不要憋气',
  '松开后彻底放松，再接下一次'
]

const DISCREET_TIPS = [
  '保持自然呼吸，不要憋气',
  '专注核心底层肌群，放松肩颈与腹部',
  '松开后充分放松，节奏平稳即可'
]

/**
 * 按医疗参数生成一整组「收紧 holdSec 秒 → 放松 holdSec 秒 × reps 次」的下落条排程。
 */
export function buildKegelSession(holdSec = 3, reps = 10): KegelSession {
  const safeHold = Math.min(60, Math.max(1, Math.round(holdSec)))
  const safeReps = Math.min(99, Math.max(1, Math.round(reps)))
  const leadInMs = 2400
  const holdMs = safeHold * 1000
  const cycleMs = holdMs * 2

  const bars: KegelRepBar[] = []
  for (let i = 0; i < safeReps; i++) {
    const startMs = leadInMs + i * cycleMs
    bars.push({
      rep: i + 1,
      startMs,
      holdMs,
      endMs: startMs + holdMs
    })
  }

  return {
    holdSec: safeHold,
    reps: safeReps,
    leadInMs,
    durationMs: leadInMs + safeReps * cycleMs,
    bars
  }
}

/** 格式化分:秒（如 01:00） */
export function formatKegelClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/**
 * 给定当前已播放毫秒数，计算这一帧的跟练状态（纯函数）。
 */
export function evaluateKegelSession(
  session: KegelSession,
  elapsedMs: number,
  discreet = false
): KegelTrackState {
  const clamped = Math.max(0, Math.min(session.durationMs, elapsedMs))
  const finished = elapsedMs >= session.durationMs
  const tips = discreet ? DISCREET_TIPS : MEDICAL_TIPS
  const holdMs = session.holdSec * 1000
  const cycleMs = holdMs * 2

  if (clamped < session.leadInMs) {
    const leadInSec = Math.max(1, Math.min(3, Math.ceil(((session.leadInMs - clamped) / session.leadInMs) * 3)))
    return {
      inLeadIn: true,
      leadInSec,
      phase: 'ready',
      isSqueezing: false,
      currentRep: 0,
      completedReps: 0,
      phaseSecondsLeft: leadInSec,
      phaseRatio: clamped / session.leadInMs,
      tip: discreet ? '蓝条碰线时收紧，离开时放松' : '蓝条碰线时提肛，离开时放松',
      progressPercent: 0,
      remainingMs: session.durationMs - clamped,
      finished: false
    }
  }

  const activeElapsed = clamped - session.leadInMs
  const activeTotal = Math.max(1, session.durationMs - session.leadInMs)
  const repIndex = Math.min(session.reps - 1, Math.floor(activeElapsed / cycleMs))
  const inside = finished ? cycleMs : activeElapsed - repIndex * cycleMs
  const isSqueezing = !finished && inside < holdMs
  const phase: KegelTrackState['phase'] = isSqueezing ? 'squeeze' : 'relax'
  const phaseElapsed = isSqueezing ? inside : inside - holdMs
  const phaseRatio = Math.max(0, Math.min(1, phaseElapsed / holdMs))
  const phaseSecondsLeft = finished
    ? 0
    : Math.max(1, Math.ceil(((holdMs - phaseElapsed) / 1000)))
  const completedReps = finished
    ? session.reps
    : isSqueezing
      ? repIndex
      : repIndex + 1

  // 每 3 次轮换一条简短呼吸/发力要点，最后一次提醒收尾放松
  const tip = repIndex === session.reps - 1 && !isSqueezing
    ? '最后一次放松，马上完成本组'
    : tips[Math.floor(repIndex / 3) % tips.length]

  return {
    inLeadIn: false,
    leadInSec: 0,
    phase,
    isSqueezing,
    currentRep: repIndex + 1,
    completedReps,
    phaseSecondsLeft,
    phaseRatio,
    tip,
    progressPercent: Math.min(100, Math.round((activeElapsed / activeTotal) * 100)),
    remainingMs: Math.max(0, session.durationMs - clamped),
    finished
  }
}
