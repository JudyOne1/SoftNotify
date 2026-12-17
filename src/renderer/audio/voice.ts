import type { HeadphoneStatus, ReminderPayload, VoiceLevel, VoiceOverlap } from '@shared/types'
import { playReminderSound } from './player'
import { scheduleAudioSuspend, sharedAudioContext } from './chime'

const DEFAULT_PACK = 'softnotify-zh-announce'
const DEFAULT_GAP_MS = 250
const DEFAULT_VOLUME = 0.6
const MAX_PENDING_JOBS = 3
/** 解码后的 PCM AudioBuffer LRU 上限，避免常驻浮层无限占用内存 */
export const MAX_VOICE_BUFFER_CACHE = 24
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

/** 语音包内「槽位 → 变体 stem 列表」；例如 `water__L1: ['water__L1__v1', ...]`。 */
export type PackVariants = Record<string, string[]>

export interface VariantPlan {
  slot: string
  stems: string[]
  /** L2 变体播放失败时回退到的 L1 变体 */
  fallback: string[]
}

export function manifestUrl(pack: string): string {
  return `/voices/${encodeURIComponent(pack)}/manifest.json`
}

/** 兼容 v5 的 `{variants:{slot:[{stem}|string]}}`；旧包（只有 clips）或非法结构返回 null。 */
export function parsePackVariants(data: unknown): PackVariants | null {
  if (!data || typeof data !== 'object') return null
  const raw = (data as { variants?: unknown }).variants
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out: PackVariants = {}
  for (const [slot, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue
    const stems = value
      .map((item) => {
        if (typeof item === 'string') return item.trim()
        if (item && typeof item === 'object' && typeof (item as { stem?: unknown }).stem === 'string') {
          return (item as { stem: string }).stem.trim()
        }
        return ''
      })
      .filter(Boolean)
    if (stems.length > 0) out[slot] = stems
  }
  return Object.keys(out).length > 0 ? out : null
}

/** 避开上一次播过的变体，从其余变体里均匀随机挑一条 */
export function pickClipStem(stems: string[], last?: string, rand: () => number = Math.random): string {
  if (stems.length === 0) return ''
  if (stems.length === 1) return stems[0]
  const pool = last !== undefined && stems.includes(last) ? stems.filter((stem) => stem !== last) : stems
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(rand() * pool.length)))
  return pool[index]
}

/**
 * 解析某个 clip 在 manifest 里对应的变体槽位。
 * - 命中 id__level：返回该槽位，L2 另带同 id 的 L1 作为失败兜底；
 * - L2 缺档（sleep/nap 等只有 L1）：回退到 L1 槽位；
 * - 无 manifest 或没有对应槽位：null，调用方走旧的文件名逻辑。
 */
export function resolveVariantPlan(
  variants: PackVariants | null | undefined,
  clipId: string,
  level?: VoiceLevel
): VariantPlan | null {
  if (!variants) return null
  const primary = level ? `${clipId}__${level}` : clipId
  const l1 = `${clipId}__L1`
  if (variants[primary]?.length) {
    const fallback = level === 'L2' && variants[l1]?.length ? variants[l1] : []
    return { slot: primary, stems: variants[primary], fallback }
  }
  if ((level === 'L2' || !level) && variants[l1]?.length) {
    return { slot: l1, stems: variants[l1], fallback: [] }
  }
  return null
}

const packVariantsCache = new Map<string, Promise<PackVariants | null>>()

/** 每个包的 manifest 只拉一次；失败按「无 manifest」处理，继续走旧逻辑 */
export function loadPackVariants(pack: string): Promise<PackVariants | null> {
  const cached = packVariantsCache.get(pack)
  if (cached) return cached
  const pending = (async () => {
    try {
      const res = await fetch(manifestUrl(pack), { cache: 'no-store' })
      const type = res.headers?.get?.('content-type') ?? ''
      // Vite/SPA 对不存在的路径可能回退 index.html（200 text/html）
      if (!res.ok || type.includes('text/html')) return null
      if (typeof res.json !== 'function') return null
      return parsePackVariants(await res.json())
    } catch {
      return null
    }
  })()
  packVariantsCache.set(pack, pending)
  return pending
}

/** 槽位最近一次成功播放的 stem（按「语音包:槽位」隔离，仅进程内生命周期） */
const lastVariantBySlot = new Map<string, string>()

function slotCacheKey(pack: string, slot: string): string {
  return `${pack}:${slot}`
}

function orderStems(pack: string, stems: string[], slot: string): string[] {
  if (stems.length === 0) return []
  const first = pickClipStem(stems, lastVariantBySlot.get(slotCacheKey(pack, slot)))
  return [first, ...stems.filter((stem) => stem !== first)]
}

type Attempt = { pack: string; slot: string; stem: string }

function variantAttempts(pack: string, clipId: string, plan: VariantPlan): Attempt[] {
  const fallbackSlot = `${clipId}__L1`
  return [
    ...orderStems(pack, plan.stems, plan.slot).map((stem) => ({ pack, slot: plan.slot, stem })),
    ...orderStems(pack, plan.fallback, fallbackSlot).map((stem) => ({ pack, slot: fallbackSlot, stem }))
  ]
}

function recordPlayedSlot(attempt: Attempt): void {
  if (attempt.slot) lastVariantBySlot.set(slotCacheKey(attempt.pack, attempt.slot), attempt.stem)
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

/** 解码后的语音缓存（LRU 上限）：同一个片段重复播放不用重新 fetch + decode，也不会无限涨内存 */
const voiceBuffers = new Map<string, AudioBuffer>()

/** 供测试检查缓存规模 */
export function voiceBufferCacheSize(): number {
  return voiceBuffers.size
}

async function loadVoiceBuffer(ac: AudioContext, url: string): Promise<AudioBuffer> {
  const cached = voiceBuffers.get(url)
  if (cached) {
    // 命中时移到队尾，维持最近使用顺序
    voiceBuffers.delete(url)
    voiceBuffers.set(url, cached)
    return cached
  }
  const response = await fetch(url)
  if (!response.ok) throw new Error(`voice clip ${response.status}`)
  const buffer = await ac.decodeAudioData(await response.arrayBuffer())
  if (voiceBuffers.has(url)) {
    voiceBuffers.delete(url)
  } else if (voiceBuffers.size >= MAX_VOICE_BUFFER_CACHE) {
    const oldest = voiceBuffers.keys().next().value
    if (oldest !== undefined) voiceBuffers.delete(oldest)
  }
  voiceBuffers.set(url, buffer)
  return buffer
}

interface PlayControl {
  isCancelled?: () => boolean
  onRegisterStop?: (stop: () => void) => void
}

function playBuffer(ac: AudioContext, buffer: AudioBuffer, volume: number, control?: PlayControl): Promise<void> {
  if (control?.isCancelled?.()) return Promise.resolve()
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
      else reject(new Error('voice clip unavailable'))
    }
    control?.onRegisterStop?.(() => finish(true))
    timer = window.setTimeout(() => finish(false), VOICE_WATCHDOG_MS)
    source.onended = () => finish(true)
    try {
      source.start()
    } catch {
      finish(false)
    }
  })
}

/** Web Audio 不可用或上下文一直起不来时的兜底：至少让真实提醒还能出声 */
function playVoiceElement(url: string, volume: number, control?: PlayControl): Promise<void> {
  if (control?.isCancelled?.()) return Promise.resolve()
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
      else reject(new Error('voice clip unavailable'))
    }
    control?.onRegisterStop?.(() => finish(true))
    timer = window.setTimeout(() => finish(false), VOICE_WATCHDOG_MS)
    audio.addEventListener('ended', () => finish(true), { once: true })
    audio.addEventListener('error', () => finish(false), { once: true })
    void audio.play().catch(() => finish(false))
  })
}

/**
 * 用 Web Audio 播语音，不用 <audio>。
 *
 * WebKit 里 <audio> 一出声，这扇窗口就会被系统登记成「正在播放」的应用：macOS 会把
 * F8（播放/暂停媒体键）路由给它，用户按 F8 想开音乐软件时反而被我们接住。
 * AudioBufferSourceNode 不参与媒体会话，出声一样，但不会抢媒体键。
 */
async function playVoice(url: string, volume: number, control?: PlayControl): Promise<void> {
  if (volume <= 0 || control?.isCancelled?.()) return
  const ac = sharedAudioContext()
  if (ac) {
    try {
      if (ac.state === 'suspended') {
        // 无用户手势的浮层里 resume() 可能永远 pending，不能让它卡住整条语音队列
        await Promise.race([
          ac.resume(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 300))
        ])
      }
      if (control?.isCancelled?.()) return
      if (ac.state === 'running') {
        const buffer = await loadVoiceBuffer(ac, url)
        if (control?.isCancelled?.()) return
        try {
          await playBuffer(ac, buffer, volume, control)
        } finally {
          scheduleAudioSuspend(600)
        }
        return
      }
    } catch {
      if (control?.isCancelled?.()) return
      // 解码或播放失败：退回 <audio>，语音比媒体键归属更重要
    }
  }
  if (control?.isCancelled?.()) return
  try {
    await playVoiceElement(url, volume, control)
  } finally {
    scheduleAudioSuspend(200)
  }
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
  const variants = await loadPackVariants(pack)
  const plan = resolveVariantPlan(variants, job.voiceClipId, job.voiceLevel)
  // 新包走 manifest 变体（避开上次）；旧包或 manifest 加载失败保持 id__level → id 的老逻辑
  const attempts: Attempt[] = plan
    ? variantAttempts(pack, job.voiceClipId, plan)
    : (job.voiceLevel
        ? [clipStem(job.voiceClipId, job.voiceLevel), job.voiceClipId]
        : [job.voiceClipId]
      ).map((stem) => ({ pack, slot: '', stem }))
  const startedAt = Date.now()
  for (const attempt of attempts) {
    try {
      await playVoice(clipUrl(pack, attempt.stem), volume)
      recordPlayedSlot(attempt)
      lastVoiceAt.set(key, startedAt)
      lastAnyVoiceAt = startedAt
      return
    } catch {
      // 同槽位其余变体 / L1 兜底依次尝试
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

let activePreviewCancel: (() => void) | null = null

export async function previewVoiceClip(pack = DEFAULT_PACK, clipId = 'generic', volume = DEFAULT_VOLUME, level?: VoiceLevel): Promise<void> {
  // 新试听先停掉上一次未播完的试听，避免引导页/设置页连点叠音
  activePreviewCancel?.()
  activePreviewCancel = null
  let cancelled = false
  let stopCurrent: (() => void) | null = null
  const cancel = (): void => {
    cancelled = true
    stopCurrent?.()
  }
  activePreviewCancel = cancel
  const control: PlayControl = {
    isCancelled: () => cancelled,
    onRegisterStop: (stop) => {
      stopCurrent = stop
    }
  }
  try {
    const variants = await loadPackVariants(pack)
    if (cancelled) return
    const plan = resolveVariantPlan(variants, clipId, level)
    if (!plan) {
      await playVoice(clipUrl(pack, clipId, level), volume, control)
      return
    }
    const attempts = variantAttempts(pack, clipId, plan)
    let lastError: unknown
    for (const attempt of attempts) {
      if (cancelled) return
      try {
        await playVoice(clipUrl(pack, attempt.stem), volume, control)
        if (!cancelled) recordPlayedSlot(attempt)
        return
      } catch (error) {
        lastError = error
      }
    }
    if (!cancelled) throw lastError ?? new Error('voice clip unavailable')
  } finally {
    if (activePreviewCancel === cancel) activePreviewCancel = null
  }
}

/** 语音包入口是否真的可用：素材未入库时不要把它显示成现成可试听 */
export async function isVoicePackAvailable(pack = DEFAULT_PACK): Promise<boolean> {
  // 新包 manifest 有 variants 就算可用；旧包没有 variants，继续用 HEAD 探测
  if (await loadPackVariants(pack)) return true
  // 新包用 generic__L1 探测；旧包/alias 用 generic。两者都失败才算不可用。
  for (const stem of ['generic__L1', 'generic']) {
    try {
      const res = await fetch(`/voices/${encodeURIComponent(pack)}/clips/${stem}.ogg`, { method: 'HEAD', cache: 'no-store' })
      const type = res.headers?.get?.('content-type') ?? ''
      // Vite/SPA 静态服务对不存在的资源可能回退 index.html（200 text/html），不能只看 ok
      if (res.ok && !type.includes('text/html')) return true
    } catch {
      // try next
    }
  }
  return false
}
