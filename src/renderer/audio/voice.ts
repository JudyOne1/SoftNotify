import type { ReminderPayload } from '@shared/types'
import { playReminderSound } from './player'

const DEFAULT_PACK = 'softnotify-zh-calm'
const DEFAULT_GAP_MS = 250
const DEFAULT_VOLUME = 0.6
const MAX_PENDING_JOBS = 3

type VoiceJob = Pick<ReminderPayload, 'sound' | 'volume' | 'audioUrl' | 'itemId' | 'soundPreset' | 'voiceClipId' | 'voiceVolume' | 'voiceGapMs'> & {
  voicePack?: string
}

let running = false
let currentKey: string | null = null
const pending: VoiceJob[] = []

function jobKey(job: VoiceJob): string {
  return job.itemId ?? job.voiceClipId ?? `sound:${job.audioUrl ?? job.soundPreset ?? 'global'}`
}

function clipUrl(pack: string, clipId: string): string {
  return `/voices/${encodeURIComponent(pack)}/clips/${encodeURIComponent(clipId)}.ogg`
}

async function playVoice(url: string, volume: number): Promise<void> {
  if (volume <= 0) return
  const audio = new Audio(url)
  audio.volume = Math.min(1, Math.max(0, volume))
  await new Promise<void>((resolve, reject) => {
    let settled = false
    const done = (): void => {
      if (settled) return
      settled = true
      resolve()
    }
    const failed = (): void => {
      if (settled) return
      settled = true
      reject(new Error('voice clip unavailable'))
    }
    audio.addEventListener('ended', done, { once: true })
    audio.addEventListener('error', failed, { once: true })
    void audio.play().catch(failed)
  })
}

async function run(job: VoiceJob): Promise<void> {
  if (job.sound) await playReminderSound(job.volume, job.audioUrl, job.soundPreset)
  if (!job.voiceClipId) return
  await new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, Math.min(1000, job.voiceGapMs ?? DEFAULT_GAP_MS))))
  try {
    await playVoice(clipUrl(job.voicePack ?? DEFAULT_PACK, job.voiceClipId), job.voiceVolume ?? DEFAULT_VOLUME)
  } catch {
    // Voice packs are optional. A missing clip must never break the reminder path.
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

export function previewVoiceClip(pack = DEFAULT_PACK, clipId = 'generic', volume = DEFAULT_VOLUME): Promise<void> {
  return playVoice(clipUrl(pack, clipId), volume)
}

/** 语音包入口是否真的可用：素材未入库时不要把它显示成现成可试听 */
export async function isVoicePackAvailable(pack = DEFAULT_PACK): Promise<boolean> {
  try {
    const res = await fetch(clipUrl(pack, 'generic'), { method: 'HEAD', cache: 'no-store' })
    const type = res.headers.get('content-type') ?? ''
    // Vite/SPA 静态服务对不存在的资源可能回退 index.html（200 text/html），不能只看 ok
    return res.ok && !type.includes('text/html')
  } catch {
    return false
  }
}
