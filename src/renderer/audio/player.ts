import type { SoundPreset } from '@shared/types'
import { playPreset, SOUND_PRESETS } from './chime'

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

/** 播放提醒音：配置了自定义音频则播放之，失败或未配置时播放所选音色 */
export function playReminderSound(volume: number, audioUrl?: string, preset?: SoundPreset): Promise<void> {
  if (volume <= 0) return Promise.resolve()
  // 配置里可能还留着已经下掉的音色（风铃、水滴…）：回退到经典双音，别变成哑的
  const selectedPreset = preset && SOUND_PRESETS.some((item) => item.value === preset) ? preset : 'classic'
  if (!audioUrl) {
    playPreset(selectedPreset, volume)
    return new Promise((resolve) => window.setTimeout(resolve, PRESET_DURATION_MS[selectedPreset]))
  }
  const audio = new Audio(audioUrl)
  audio.volume = Math.min(1, Math.max(0, volume))
  return new Promise((resolve) => {
    let settled = false
    const done = (): void => {
      if (settled) return
      settled = true
      resolve()
    }
    audio.addEventListener('ended', done, { once: true })
    const fallback = (): void => {
      if (settled) return
      settled = true
      playPreset(selectedPreset, volume)
      window.setTimeout(resolve, PRESET_DURATION_MS[selectedPreset])
    }
    audio.addEventListener('error', fallback, { once: true })
    void audio.play().catch(fallback)
  })
}
