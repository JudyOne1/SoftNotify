import type { SoundPreset } from '@shared/types'
import { playPreset, scheduleAudioSuspend, sharedAudioContext, SOUND_PRESETS } from './chime'

/** 自定义提示音最长播放时间；超时主动停止，避免超长或异常音频卡死语音队列 */
export const CUSTOM_SOUND_WATCHDOG_MS = 15_000

const PRESET_DURATION_MS: Record<SoundPreset, number> = {
  /* 新加的两个尾巴长，但指数衰减到 2 秒时基本听不见了，别让语音等太久 */
  boarding: 2200,
  soft: 2300,
  fall: 2400,
  fifth: 2600,
  triplet: 2200,
  echo: 2400,
  classic: 1200,
  windchime: 1500,
  water: 500,
  knock: 450,
  musicbox: 1900,
  marimba: 900,
  kalimba: 1400,
  dingdong: 1500,
  bell: 1600,
  crystal: 1200,
  birds: 650,
  bubble: 500,
  zen: 2900,
  harp: 1200,
  sparkle: 800,
  flute: 1100
}

let activePreviewStop: (() => void) | null = null

function playDecodedBuffer(
  ac: AudioContext,
  buffer: AudioBuffer,
  volume: number,
  onRegisterStop?: (stop: () => void) => void
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const source = ac.createBufferSource()
    source.buffer = buffer
    const gain = ac.createGain()
    gain.gain.value = Math.min(1, Math.max(0, volume))
    source.connect(gain)
    gain.connect(ac.destination)
    let settled = false
    let timer: number | undefined
    const finish = (ok: boolean): void => {
      if (settled) return
      settled = true
      if (timer !== undefined) window.clearTimeout(timer)
      try {
        source.stop()
      } catch {
        // 已经自然播完
      }
      source.disconnect()
      gain.disconnect()
      if (ok) resolve()
      else reject(new Error('custom audio unavailable'))
    }
    onRegisterStop?.(() => finish(true))
    // 超时视为主动截断而非播放失败：释放串行队列，也不再叠播兜底提示音
    timer = window.setTimeout(() => finish(true), CUSTOM_SOUND_WATCHDOG_MS)
    source.onended = () => finish(true)
    try {
      source.start()
    } catch {
      finish(false)
    }
  })
}

function playAudioElement(
  url: string,
  volume: number,
  onRegisterStop?: (stop: () => void) => void
): Promise<void> {
  if (typeof Audio === 'undefined') return Promise.reject(new Error('audio unavailable'))
  const audio = new Audio(url)
  audio.volume = Math.min(1, Math.max(0, volume))
  return new Promise<void>((resolve, reject) => {
    let settled = false
    let timer: number | undefined
    const finish = (ok: boolean): void => {
      if (settled) return
      settled = true
      if (timer !== undefined) window.clearTimeout(timer)
      audio.pause()
      audio.removeAttribute('src')
      if (ok) resolve()
      else reject(new Error('custom audio unavailable'))
    }
    onRegisterStop?.(() => finish(true))
    timer = window.setTimeout(() => finish(true), CUSTOM_SOUND_WATCHDOG_MS)
    audio.addEventListener('ended', () => finish(true), { once: true })
    audio.addEventListener('error', () => finish(false), { once: true })
    void audio.play().catch(() => finish(false))
  })
}

/**
 * 播放自定义音频 URL：优先走共享 Web Audio（不抢占 macOS F8 媒体键，且避免 CoreAudio 长时间 running），
 * 解码或上下文失败时回退 `<audio>`，两条路径均带超时看门狗和资源清理。
 * 用户可能用同名 `custom.<ext>` 覆盖文件，因此 fetch 禁用缓存且不长期驻留解码结果。
 */
export async function playCustomAudioUrl(
  audioUrl: string,
  volume: number,
  options?: { interruptPrevious?: boolean }
): Promise<void> {
  if (volume <= 0) return
  if (options?.interruptPrevious) {
    activePreviewStop?.()
    activePreviewStop = null
  }
  let cancelled = false
  let innerStop: (() => void) | null = null
  const cancel = (): void => {
    cancelled = true
    innerStop?.()
  }
  const registerStop = options?.interruptPrevious
    ? (stop: () => void): void => {
        innerStop = stop
      }
    : undefined
  if (options?.interruptPrevious) {
    activePreviewStop = cancel
  }
  const clearPreview = (): void => {
    if (options?.interruptPrevious && activePreviewStop === cancel) {
      activePreviewStop = null
    }
  }

  try {
    const ac = sharedAudioContext()
    if (ac) {
      try {
        if (ac.state === 'suspended') {
          await Promise.race([
            ac.resume(),
            new Promise<void>((resolve) => window.setTimeout(resolve, 300))
          ])
        }
        if (cancelled) return
        if (ac.state === 'running') {
          const response = await fetch(audioUrl, { cache: 'no-store' })
          if (!response.ok) throw new Error(`custom audio ${response.status}`)
          const raw = await response.arrayBuffer()
          if (cancelled) return
          const buffer = await ac.decodeAudioData(raw)
          if (cancelled) return
          try {
            await playDecodedBuffer(ac, buffer, volume, registerStop)
          } finally {
            // 留够语音间隙（最长 1 秒）再休眠，与 chime.ts 保持一致
            scheduleAudioSuspend(2000)
          }
          return
        }
      } catch {
        if (cancelled) return
        // Web Audio 不可用或解码失败时退回 <audio>
      }
    }
    if (cancelled) return
    try {
      await playAudioElement(audioUrl, volume, registerStop)
    } finally {
      scheduleAudioSuspend(200)
    }
  } finally {
    clearPreview()
  }
}

/** 播放提醒音：配置了自定义音频则播放之，失败或未配置时播放所选音色 */
export async function playReminderSound(volume: number, audioUrl?: string, preset?: SoundPreset): Promise<void> {
  if (volume <= 0) return
  // 配置里可能还留着已经下掉的音色（风铃、水滴…）：回退到经典双音，别变成哑的
  const selectedPreset = preset && SOUND_PRESETS.some((item) => item.value === preset) ? preset : 'classic'
  if (audioUrl) {
    try {
      await playCustomAudioUrl(audioUrl, volume)
      return
    } catch {
      // 自定义音频读取或播放失败时回退内置音色
    }
  }
  playPreset(selectedPreset, volume)
  await new Promise<void>((resolve) => window.setTimeout(resolve, PRESET_DURATION_MS[selectedPreset]))
}
