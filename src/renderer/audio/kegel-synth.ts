/**
 * 提肛跟练柔和呼吸提示音引擎（非音游旋律，仅提供安静的收紧/放松声学提示）：
 * - 开始收紧：温暖上行双音（C5 → E5）
 * - 收紧中每秒：极轻柔的木琴秒拍（闭眼也能跟准 3 秒）
 * - 开始放松：舒缓下行双音（E5 → C5）
 * - 完成一组：柔和收尾和弦
 * 复用 chime.ts 的 sharedAudioContext，暂停/结束时主动休眠释放 CoreAudio。
 */

import type { KegelSession } from '@shared/kegel-charts'
import { evaluateKegelSession } from '@shared/kegel-charts'
import { scheduleAudioSuspend, sharedAudioContext } from './chime'

export interface KegelAudioCueController {
  sync: (elapsedMs: number) => void
  playComplete: () => void
  setMuted: (muted: boolean) => void
  setVolume: (volume: number) => void
  pause: () => void
  dispose: () => void
}

export function createKegelAudioCue(
  session: KegelSession,
  initialVolume: number,
  initialMuted: boolean
): KegelAudioCueController {
  let muted = initialMuted
  let volume = Math.min(1, Math.max(0, initialVolume))
  let master: GainNode | null = null
  let lastLeadSec = -1
  let lastPhaseKey = ''
  let lastSecondTickKey = ''

  function ensureMaster(): { ac: AudioContext; out: GainNode } | null {
    const ac = sharedAudioContext()
    if (!ac) return null
    if (ac.state === 'suspended') {
      void ac.resume().catch(() => undefined)
    }
    if (!master || master.context !== ac) {
      master = ac.createGain()
      master.gain.setValueAtTime(muted ? 0 : volume * 0.42, ac.currentTime)
      master.connect(ac.destination)
    }
    return { ac, out: master }
  }

  function tone(
    ac: AudioContext,
    out: GainNode,
    t: number,
    freq: number,
    peak: number,
    dur: number,
    type: OscillatorType = 'sine'
  ): void {
    const osc = ac.createOscillator()
    const gain = ac.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    gain.gain.setValueAtTime(0.0008, t)
    gain.gain.linearRampToValueAtTime(peak, t + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur)
    osc.connect(gain)
    gain.connect(out)
    osc.start(t)
    osc.stop(t + dur + 0.03)
  }

  return {
    sync(elapsedMs: number): void {
      const state = evaluateKegelSession(session, elapsedMs)
      const phaseKey = `${state.currentRep}:${state.phase}`
      const secKey = `${state.currentRep}:${state.phase}:${state.phaseSecondsLeft}`

      if (muted || volume <= 0.005) {
        if (state.inLeadIn) lastLeadSec = state.leadInSec
        lastPhaseKey = phaseKey
        lastSecondTickKey = secKey
        return
      }

      const ctx = ensureMaster()
      if (!ctx) return
      const { ac, out } = ctx
      const now = ac.currentTime

      if (state.inLeadIn) {
        if (state.leadInSec !== lastLeadSec) {
          lastLeadSec = state.leadInSec
          // 准备 3-2-1 轻叩
          tone(ac, out, now, state.leadInSec === 1 ? 659.25 : 523.25, 0.14, 0.14)
        }
        return
      }

      if (state.finished) return

      if (phaseKey !== lastPhaseKey) {
        lastPhaseKey = phaseKey
        lastSecondTickKey = secKey
        if (state.phase === 'squeeze') {
          // 柔和上行双音：提示「开始收紧」
          tone(ac, out, now, 523.25, 0.2, 0.22)
          tone(ac, out, now + 0.08, 659.25, 0.22, 0.28)
        } else if (state.phase === 'relax') {
          // 舒缓下行双音：提示「慢慢放松」
          tone(ac, out, now, 587.33, 0.16, 0.22)
          tone(ac, out, now + 0.09, 440.0, 0.18, 0.3)
        }
        return
      }

      // 收紧阶段每秒一次极轻的秒拍，闭眼也能感知 3-2-1
      if (state.phase === 'squeeze' && secKey !== lastSecondTickKey) {
        lastSecondTickKey = secKey
        tone(ac, out, now, 783.99, 0.06, 0.09, 'triangle')
      }
    },

    playComplete(): void {
      if (muted || volume <= 0.005) return
      const ctx = ensureMaster()
      if (!ctx) return
      const { ac, out } = ctx
      const now = ac.currentTime
      tone(ac, out, now, 523.25, 0.16, 0.35)
      tone(ac, out, now + 0.09, 659.25, 0.16, 0.38)
      tone(ac, out, now + 0.18, 783.99, 0.18, 0.45)
      scheduleAudioSuspend(1600)
    },

    setMuted(next: boolean): void {
      muted = next
      if (master) {
        const now = master.context.currentTime
        master.gain.cancelScheduledValues(now)
        master.gain.setTargetAtTime(muted ? 0 : volume * 0.42, now, 0.02)
      }
      if (muted) scheduleAudioSuspend(1200)
    },

    setVolume(next: number): void {
      volume = Math.min(1, Math.max(0, next))
      if (master && !muted) {
        const now = master.context.currentTime
        master.gain.cancelScheduledValues(now)
        master.gain.setTargetAtTime(volume * 0.42, now, 0.02)
      }
    },

    pause(): void {
      scheduleAudioSuspend(1200)
    },

    dispose(): void {
      if (master) {
        try {
          master.disconnect()
        } catch {
          // ignore
        }
        master = null
      }
      scheduleAudioSuspend(1500)
    }
  }
}
