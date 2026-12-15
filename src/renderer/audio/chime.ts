import type { SoundPreset } from '@shared/types'

export const SOUND_PRESETS: Array<{ value: SoundPreset; label: string; group: '清亮' | '柔和' }> = [
  { value: 'classic', label: '经典双音', group: '清亮' },
  { value: 'musicbox', label: '八音盒', group: '清亮' },
  { value: 'dingdong', label: '叮咚', group: '清亮' },
  { value: 'bell', label: '银铃', group: '清亮' },
  { value: 'crystal', label: '水晶', group: '清亮' },
  { value: 'zen', label: '禅钟', group: '清亮' },
  { value: 'flute', label: '短笛', group: '清亮' },
  { value: 'boarding', label: '登机', group: '柔和' },
  { value: 'soft', label: '轻响', group: '柔和' },
  { value: 'fall', label: '落下', group: '柔和' },
  { value: 'fifth', label: '五度', group: '柔和' },
  { value: 'triplet', label: '三连', group: '柔和' },
  { value: 'echo', label: '回声', group: '柔和' }
]

export function isValidPreset(v: unknown): v is SoundPreset {
  return typeof v === 'string' && SOUND_PRESETS.some((p) => p.value === v)
}

let ctx: AudioContext | null = null
/** 最近一批合成音最后一个音的结束时刻（相对调用时的毫秒数） */
let tonesEndAt = 0
let suspendTimer: number | undefined

function cancelSuspend(): void {
  if (suspendTimer !== undefined) {
    window.clearTimeout(suspendTimer)
    suspendTimer = undefined
  }
}

function audioCtx(): AudioContext | null {
  try {
    if (!ctx) ctx = new AudioContext()
    cancelSuspend()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

/** 首次用户手势时调用，提前解锁 AudioContext（overlay 窗口平时没有焦点） */
export function unlockAudio(): void {
  audioCtx()
  // 只是解锁、并没有马上播放时别让上下文一直占着输出设备
  scheduleAudioSuspend(2000)
}

/** 语音也走同一个 AudioContext：不用 <audio>，免得被系统当成媒体会话抢走媒体键 */
export function sharedAudioContext(): AudioContext | null {
  return audioCtx()
}

/**
 * 一段声音播完后让共享 AudioContext 休眠。
 * macOS 的听觉健康靠 CoreAudio「设备是否在运行」判断在播；上下文一直 running 会让
 * 我们自己的输出把设备钉在运行态，导致停止播放后仍被算作一直在听。
 */
export function scheduleAudioSuspend(delayMs = 600): void {
  cancelSuspend()
  suspendTimer = window.setTimeout(() => {
    suspendTimer = undefined
    if (ctx && ctx.state === 'running') void ctx.suspend().catch(() => undefined)
  }, Math.max(0, delayMs))
}

interface ToneOpts {
  type: OscillatorType
  from: number
  to?: number
  start: number
  dur: number
  attack?: number
  peak?: number
  lowpass?: number
}

function tone(ac: AudioContext, volume: number, opts: ToneOpts): void {
  tonesEndAt = Math.max(tonesEndAt, (opts.start + opts.dur + 0.05) * 1000)
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = opts.type
  const peak = (opts.peak ?? 0.35) * volume
  const t0 = ac.currentTime + opts.start
  osc.frequency.setValueAtTime(opts.from, t0)
  if (opts.to !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.to), t0 + opts.dur)
  }
  gain.gain.setValueAtTime(0, t0)
  gain.gain.linearRampToValueAtTime(peak, t0 + (opts.attack ?? 0.02))
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.dur)
  /* 低通削掉高频的「亮」：同一条旋律，过了 1kHz 就不再扎耳朵 */
  if (opts.lowpass) {
    const lp = ac.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(opts.lowpass, t0)
    lp.Q.setValueAtTime(0.4, t0)
    osc.connect(lp)
    lp.connect(gain)
  } else {
    osc.connect(gain)
  }
  gain.connect(ac.destination)
  osc.start(t0)
  osc.stop(t0 + opts.dur + 0.05)
}

/**
 * 短促轻柔、不刺耳的合成提示音，全部离线零依赖。
 * 全部音色为原创音高序列与包络设计，不复制任何知名铃声旋律。
 */
export function playPreset(preset: SoundPreset, volume: number, retried = false): void {
  if (volume <= 0) return
  const ac = audioCtx()
  if (!ac) return
  // 上下文尚未解锁时稍后重试一次（无手势的 overlay 窗口可能处于 suspended）
  if (ac.state === 'suspended' && !retried) {
    setTimeout(() => playPreset(preset, volume, true), 150)
    return
  }
  tonesEndAt = 0

  switch (preset) {
    case 'boarding': {
      // 低八度的三音：G3 → C4 → E4。起音 90ms，低通 1.2kHz，峰值 0.14
      tone(ac, volume, { type: 'sine', from: 196.0, start: 0, dur: 2.2, attack: 0.09, peak: 0.14, lowpass: 1200 })
      tone(ac, volume, { type: 'sine', from: 261.63, start: 0.34, dur: 2.2, attack: 0.09, peak: 0.14, lowpass: 1200 })
      tone(ac, volume, { type: 'sine', from: 329.63, start: 0.68, dur: 2.4, attack: 0.09, peak: 0.13, lowpass: 1200 })
      break
    }
    case 'soft': {
      // 只有两次触发：C4 → G4 纯四度。起音 110ms，低通 1kHz，最不容易惊到人
      tone(ac, volume, { type: 'sine', from: 261.63, start: 0, dur: 2.4, attack: 0.11, peak: 0.13, lowpass: 1000 })
      tone(ac, volume, { type: 'sine', from: 392.0, start: 0.45, dur: 2.6, attack: 0.11, peak: 0.13, lowpass: 1000 })
      break
    }
    case 'fall': {
      // 落下：E4 → A3 下行，收束感
      tone(ac, volume, { type: 'sine', from: 329.63, start: 0, dur: 2.2, attack: 0.10, peak: 0.14, lowpass: 1100 })
      tone(ac, volume, { type: 'sine', from: 220.0, start: 0.40, dur: 2.8, attack: 0.12, peak: 0.13, lowpass: 900 })
      break
    }
    case 'fifth': {
      // 五度：C4 + G4 同时轻响一记
      tone(ac, volume, { type: 'sine', from: 261.63, start: 0, dur: 2.8, attack: 0.12, peak: 0.11, lowpass: 1000 })
      tone(ac, volume, { type: 'sine', from: 392.0, start: 0, dur: 2.8, attack: 0.12, peak: 0.10, lowpass: 1000 })
      break
    }
    case 'triplet': {
      // 三连：A3 → C4 → E4，快而轻
      tone(ac, volume, { type: 'sine', from: 220.0, start: 0, dur: 1.8, attack: 0.08, peak: 0.10, lowpass: 1000 })
      tone(ac, volume, { type: 'sine', from: 261.63, start: 0.28, dur: 1.8, attack: 0.08, peak: 0.10, lowpass: 1000 })
      tone(ac, volume, { type: 'sine', from: 329.63, start: 0.56, dur: 2.2, attack: 0.08, peak: 0.10, lowpass: 1000 })
      break
    }
    case 'echo': {
      // 回声：G4 一记，半秒后更轻地重复
      tone(ac, volume, { type: 'sine', from: 392.0, start: 0, dur: 1.6, attack: 0.10, peak: 0.13, lowpass: 1200 })
      tone(ac, volume, { type: 'sine', from: 392.0, start: 0.55, dur: 2.2, attack: 0.14, peak: 0.07, lowpass: 900 })
      break
    }
    case 'classic': {
      // A5 → D6 双音
      tone(ac, volume, { type: 'sine', from: 880, start: 0, dur: 0.9 })
      tone(ac, volume, { type: 'sine', from: 1174.66, start: 0.28, dur: 0.9 })
      break
    }
    case 'windchime': {
      // 五声上行琶音
      const notes = [1046.5, 1174.7, 1396.9, 1568.0, 2093.0]
      notes.forEach((f, i) => {
        tone(ac, volume, { type: 'sine', from: f, start: i * 0.09, dur: 1.1, attack: 0.008, peak: 0.22 })
      })
      break
    }
    case 'water': {
      // 两声水滴：频率快速下滑
      tone(ac, volume, { type: 'sine', from: 1300, to: 420, start: 0, dur: 0.16, attack: 0.005, peak: 0.4 })
      tone(ac, volume, { type: 'sine', from: 1100, to: 380, start: 0.22, dur: 0.16, attack: 0.005, peak: 0.32 })
      break
    }
    case 'knock': {
      // 木鱼：短促低频敲击
      tone(ac, volume, { type: 'triangle', from: 190, to: 140, start: 0, dur: 0.11, attack: 0.003, peak: 0.55 })
      tone(ac, volume, { type: 'triangle', from: 190, to: 140, start: 0.18, dur: 0.11, attack: 0.003, peak: 0.4 })
      break
    }
    case 'musicbox': {
      // 八音盒：E6 → G6 双音慢衰减，加一个高八度泛音
      tone(ac, volume, { type: 'triangle', from: 1318.5, start: 0, dur: 1.4, attack: 0.004, peak: 0.26 })
      tone(ac, volume, { type: 'sine', from: 2637, start: 0, dur: 0.7, attack: 0.004, peak: 0.08 })
      tone(ac, volume, { type: 'triangle', from: 1568, start: 0.3, dur: 1.5, attack: 0.004, peak: 0.22 })
      break
    }
    case 'marimba': {
      // 马林巴：温暖木键敲击，G4→C5→E5→G5 上行，短衰减
      const notes = [392, 523.25, 659.25, 783.99]
      notes.forEach((f, i) => {
        tone(ac, volume, { type: 'triangle', from: f, start: i * 0.1, dur: 0.45, attack: 0.004, peak: 0.34 })
        tone(ac, volume, { type: 'sine', from: f * 3.9, start: i * 0.1, dur: 0.12, attack: 0.003, peak: 0.05 })
      })
      break
    }
    case 'kalimba': {
      // 拇指琴：清亮金属拨片，C6→A5→E5 下行，余音较长
      const notes = [1046.5, 880, 659.25]
      notes.forEach((f, i) => {
        tone(ac, volume, { type: 'sine', from: f, start: i * 0.14, dur: 1.1, attack: 0.003, peak: 0.28 })
        tone(ac, volume, { type: 'sine', from: f * 3.01, start: i * 0.14, dur: 0.4, attack: 0.003, peak: 0.06 })
      })
      break
    }
    case 'dingdong': {
      // 叮咚：门铃式双音，E5 落下接 C5 延长
      tone(ac, volume, { type: 'sine', from: 659.25, start: 0, dur: 0.55, attack: 0.006, peak: 0.34 })
      tone(ac, volume, { type: 'sine', from: 1318.5, start: 0, dur: 0.3, attack: 0.006, peak: 0.08 })
      tone(ac, volume, { type: 'sine', from: 523.25, start: 0.4, dur: 0.95, attack: 0.006, peak: 0.32 })
      tone(ac, volume, { type: 'sine', from: 1046.5, start: 0.4, dur: 0.5, attack: 0.006, peak: 0.07 })
      break
    }
    case 'bell': {
      // 银铃：小铃铛两击，非整数泛音营造金属感
      const strike = (start: number, f: number, peak: number): void => {
        tone(ac, volume, { type: 'sine', from: f, start, dur: 1.2, attack: 0.002, peak })
        tone(ac, volume, { type: 'sine', from: f * 2.76, start, dur: 0.7, attack: 0.002, peak: peak * 0.28 })
        tone(ac, volume, { type: 'sine', from: f * 5.4, start, dur: 0.3, attack: 0.002, peak: peak * 0.1 })
      }
      strike(0, 1318.5, 0.3)
      strike(0.35, 1568, 0.22)
      break
    }
    case 'crystal': {
      // 水晶：极高音玻璃质感双响
      tone(ac, volume, { type: 'sine', from: 2093, start: 0, dur: 0.7, attack: 0.002, peak: 0.22 })
      tone(ac, volume, { type: 'sine', from: 4186, start: 0, dur: 0.35, attack: 0.002, peak: 0.07 })
      tone(ac, volume, { type: 'sine', from: 2637, start: 0.24, dur: 0.9, attack: 0.002, peak: 0.18 })
      break
    }
    case 'birds': {
      // 鸟鸣：两组上滑啁啾
      tone(ac, volume, { type: 'sine', from: 2400, to: 3600, start: 0, dur: 0.14, attack: 0.006, peak: 0.2 })
      tone(ac, volume, { type: 'sine', from: 2800, to: 3900, start: 0.22, dur: 0.12, attack: 0.006, peak: 0.18 })
      tone(ac, volume, { type: 'sine', from: 3300, to: 2600, start: 0.38, dur: 0.13, attack: 0.006, peak: 0.15 })
      break
    }
    case 'bubble': {
      // 气泡：三颗短促上浮泡
      tone(ac, volume, { type: 'sine', from: 350, to: 720, start: 0, dur: 0.09, attack: 0.004, peak: 0.34 })
      tone(ac, volume, { type: 'sine', from: 460, to: 940, start: 0.13, dur: 0.09, attack: 0.004, peak: 0.3 })
      tone(ac, volume, { type: 'sine', from: 580, to: 1180, start: 0.26, dur: 0.1, attack: 0.004, peak: 0.26 })
      break
    }
    case 'zen': {
      // 禅钟：低频颂钵，微失谐泛音产生缓慢颤动，长衰减
      tone(ac, volume, { type: 'sine', from: 196, start: 0, dur: 2.8, attack: 0.04, peak: 0.3 })
      tone(ac, volume, { type: 'sine', from: 392.8, start: 0, dur: 2.4, attack: 0.05, peak: 0.12 })
      tone(ac, volume, { type: 'sine', from: 197.4, start: 0, dur: 2.8, attack: 0.06, peak: 0.1 })
      tone(ac, volume, { type: 'sine', from: 588, start: 0, dur: 1.4, attack: 0.05, peak: 0.05 })
      break
    }
    case 'harp': {
      // 竖琴：C 大调琶音轻拨，三角波短余韵
      const notes = [523.25, 659.25, 783.99, 1046.5]
      notes.forEach((f, i) => {
        tone(ac, volume, { type: 'triangle', from: f, start: i * 0.08, dur: 0.85, attack: 0.005, peak: 0.26 })
      })
      break
    }
    case 'sparkle': {
      // 星芒：上行滑音微光 + 高八度回响
      tone(ac, volume, { type: 'sine', from: 1568, to: 3136, start: 0, dur: 0.4, attack: 0.01, peak: 0.2 })
      tone(ac, volume, { type: 'sine', from: 2093, to: 4186, start: 0.26, dur: 0.32, attack: 0.01, peak: 0.13 })
      break
    }
    case 'flute': {
      // 短笛：柔和气声双音，慢起音
      tone(ac, volume, { type: 'sine', from: 987.77, start: 0, dur: 0.45, attack: 0.06, peak: 0.26 })
      tone(ac, volume, { type: 'sine', from: 1174.66, start: 0.38, dur: 0.55, attack: 0.06, peak: 0.24 })
      break
    }
  }
  // 留够语音间隙（最长 1 秒）再休眠：语音真正开播时会再次唤醒并取消这个计时
  scheduleAudioSuspend(tonesEndAt + 2000)
}

/** 兼容旧调用：经典双音 */
export function playChime(volume: number): void {
  playPreset('classic', volume)
}
