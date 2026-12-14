import type { HeadphoneStatus, ReminderPayload, VoiceLevel, VoiceOverlap } from '@shared/types'
import { playReminderSound } from './player'
import { sharedAudioContext } from './chime'

const DEFAULT_PACK = 'softnotify-zh-announce'
const DEFAULT_GAP_MS = 250
const DEFAULT_VOLUME = 0.6
const MAX_PENDING_JOBS = 3
/** 同一条语音开始后这段时间内，新的语音直接跳过（提示音/弹幕照常） */
export const VOICE_COALESCE_MS = 10_000
/** 单条语音最长播放时间；超时强制复位，避免队列卡死 */
export const VOICE_WATCHDOG_MS = 15_000

type VoiceJob = Pick<ReminderPayload, 'sound' | 'volume' | 'audioUrl' | 'itemId' | 'soundPreset' | 'voiceClipId' | 'voiceLevel' | 'voiceVolume' | 'voiceGapMs'> & {
  voicePack?: string
  voiceOverlap?: VoiceOverlap
  voiceHeadphonesOnly?: boolean
}

let running = false
let currentKey: string | null = null
const pending: VoiceJob[] = []
const lastVoiceAt = new Map<string, number>()
let lastAnyVoiceAt: number | undefined

export function jobKey(job: VoiceJob): string {
  const base = job.itemId ?? job.voiceClipId ?? `sound:${job.audioUrl ?? job.soundPreset ?? 'global'}`
  return job.voiceLevel ? `${base}:${job.voiceLevel}` : base
}

export function clipStem(clipId: string, level?: VoiceLevel): string {
  return level ? `${clipId}__${level}` : clipId
}

export function clipUrl(pack: string, clipId: string, level?: VoiceLevel): string {
  return `/voices/${encodeURIComponent(pack)}/clips/${encodeURIComponent(clipStem(clipId, level))}.ogg`
}

export function shouldPlayVoice(now: number, last?: number): boolean {
  return last === undefined || now - last >= VOICE_COALESCE_MS
}

/** 耳机开关：检测不可用时不误伤（照常播放）；扬声器模式才跳过。 */
export function shouldPlayForHeadphones(headphonesOnly: boolean, status?: HeadphoneStatus): boolean {
  if (!headphonesOnly) return true
  if (!status?.supported) return true
  return status.headphones
}

/** 解码后的语音缓存：同一个片段重复播放不用重新 fetch + decode */
const voiceBuffers = new Map<string, AudioBuffer>()

async function loadVoiceBuffer(ac: AudioContext, url: string): Promise<AudioBuffer> {
  const cached = voiceBuffers.get(url)
  if (cached) return cached
  const response = await fetch(url)
  if (!response.ok) throw new Error(`voice clip ${response.status}`)
  const buffer = await ac.decodeAudioData(await response.arrayBuffer())
  voiceBuffers.set(url, buffer)
  return buffer
}

/**
 * 用 Web Audio 播语音，不用 <audio>。
 *
 * WebKit 里 <audio> 一出声，这扇窗口就会被系统登记成「正在播放」的应用：macOS 会把
 * F8（播放/暂停媒体键）路由给它，用户按 F8 想开音乐软件时反而被我们接住。
 * AudioBufferSourceNode 不参与媒体会话，出声一样，但不会抢媒体键。
 */
async function playVoice(url: string, volume: number): Promise<void> {
  if (volume <= 0) return
  const ac = sharedAudioContext()
  if (!ac) throw new Error('audio context unavailable')
  if (ac.state === 'suspended') {
    try {
      await ac.resume()
    } catch {
      // 恢复失败就在下面用当前状态继续试一次
    }
  }
  const buffer = await loadVoiceBuffer(ac, url)
  await new Promise<void>((resolve, reject) => {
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
      else reject(new Error('voice clip unavailable'))
    }
    timer = window.setTimeout(() => finish(false), VOICE_WATCHDOG_MS)
    source.onended = () => finish(true)
    try {
      source.start()
    } catch {
      finish(false)
    }
  })
}

async function run(job: VoiceJob): Promise<void> {
  if (job.sound) await playReminderSound(job.volume, job.audioUrl, job.soundPreset)
  if (!job.voiceClipId) return
  await new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, Math.min(1000, job.voiceGapMs ?? DEFAULT_GAP_MS))))

  const key = jobKey(job)
  const now = Date.now()
  if (!shouldPlayVoice(now, lastVoiceAt.get(key))) return
  if ((job.voiceOverlap ?? 'first') === 'first' && !shouldPlayVoice(now, lastAnyVoiceAt)) return
  if (job.voiceHeadphonesOnly) {
    try {
      const status = await window.notifyAPI.getHeadphoneStatus()
      if (!shouldPlayForHeadphones(true, status)) return
    } catch {
      // 检测失败不阻断语音
    }
  }

  const pack = job.voicePack ?? DEFAULT_PACK
  const volume = job.voiceVolume ?? DEFAULT_VOLUME
  // 优先 id__level；旧包/缺档时回退 id。两个都失败就静默跳过，不阻断提示音。
  const stems = job.voiceLevel
    ? [clipStem(job.voiceClipId, job.voiceLevel), job.voiceClipId]
    : [job.voiceClipId]
  const startedAt = Date.now()
  for (const stem of stems) {
    try {
      await playVoice(clipUrl(pack, stem), volume)
      lastVoiceAt.set(key, startedAt)
      lastAnyVoiceAt = startedAt
      return
    } catch {
      // try next stem
    }
  }
}

function start(job: VoiceJob): void {
  running = true
  currentKey = jobKey(job)
  void run(job).finally(() => {
    const next = pending.shift()
    if (next) start(next)
    else {
      running = false
      currentKey = null
    }
  })
}

/** 播放完整提醒；最多排队三条，同一提醒类型在队列中只保留最新一次。 */
export function playReminderSequence(job: VoiceJob): void {
  if (!job.sound && !job.voiceClipId) return
  const key = jobKey(job)
  if (!running) {
    start(job)
    return
  }
  if (currentKey === key) return
  const duplicateIndex = pending.findIndex((candidate) => jobKey(candidate) === key)
  if (duplicateIndex >= 0) {
    pending[duplicateIndex] = job
    return
  }
  if (pending.length >= MAX_PENDING_JOBS) pending.shift()
  pending.push(job)
}

export function previewVoiceClip(pack = DEFAULT_PACK, clipId = 'generic', volume = DEFAULT_VOLUME, level?: VoiceLevel): Promise<void> {
  return playVoice(clipUrl(pack, clipId, level), volume)
}

/** 语音包入口是否真的可用：素材未入库时不要把它显示成现成可试听 */
export async function isVoicePackAvailable(pack = DEFAULT_PACK): Promise<boolean> {
  // 新包用 generic__L1 探测；旧包/alias 用 generic。两者都失败才算不可用。
  for (const stem of ['generic__L1', 'generic']) {
    try {
      const res = await fetch(`/voices/${encodeURIComponent(pack)}/clips/${stem}.ogg`, { method: 'HEAD', cache: 'no-store' })
      const type = res.headers.get('content-type') ?? ''
      // Vite/SPA 静态服务对不存在的资源可能回退 index.html（200 text/html），不能只看 ok
      if (res.ok && !type.includes('text/html')) return true
    } catch {
      // try next
    }
  }
  return false
}
