import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { playReminderSoundMock } = vi.hoisted(() => ({ playReminderSoundMock: vi.fn(async () => undefined) }))
const { headphoneStatusMock } = vi.hoisted(() => ({
  headphoneStatusMock: vi.fn(async () => ({ supported: true, headphones: false }))
}))
const { fakeAudioContext } = vi.hoisted(() => ({
  fakeAudioContext: {
    state: 'running',
    destination: {},
    resume: async () => undefined,
  } as Record<string, unknown>
}))
vi.mock('../src/renderer/audio/player', () => ({ playReminderSound: playReminderSoundMock }))
vi.mock('../src/renderer/audio/chime', () => ({ sharedAudioContext: () => fakeAudioContext }))

type AudioBehavior = 'ended' | 'error' | 'hang'
const behaviors: AudioBehavior[] = []
const instances: FakeSource[] = []
let lastUrl = ''

/** 语音现在走 Web Audio（AudioBufferSourceNode），不再用 <audio> */
class FakeSource {
  url = lastUrl
  buffer: unknown = null
  onended: (() => void) | null = null
  constructor() {
    instances.push(this)
  }
  stopped = false
  connect(): void {}
  disconnect(): void {}
  stop(): void {
    this.stopped = true
  }
  start(): void {
    const behavior = behaviors.shift() ?? 'ended'
    if (behavior === 'error') throw new Error('clip missing')
    if (behavior === 'ended') setTimeout(() => this.onended?.(), 100)
  }
}

let voice: typeof import('../src/renderer/audio/voice')

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubGlobal('window', {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    notifyAPI: { getHeadphoneStatus: headphoneStatusMock }
  })
  vi.stubGlobal('fetch', async (url: string) => {
    lastUrl = url
    return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }
  })
  fakeAudioContext.createBufferSource = () => new FakeSource()
  fakeAudioContext.createGain = () => ({ gain: { value: 0 }, connect(): void {}, disconnect(): void {} })
  fakeAudioContext.decodeAudioData = async (data: ArrayBuffer) => data
  voice = await import('../src/renderer/audio/voice')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  playReminderSoundMock.mockClear()
  headphoneStatusMock.mockReset()
  headphoneStatusMock.mockResolvedValue({ supported: true, headphones: false })
  behaviors.length = 0
  instances.length = 0
})

const job = (overrides: Partial<Parameters<typeof voice.playReminderSequence>[0]> = {}) => ({
  sound: false,
  volume: 0.5,
  voiceClipId: 'water',
  voiceOverlap: 'all' as const,
  ...overrides
})

describe('clipStem / clipUrl', () => {
  it('level 拼在 id 后面，缺省就是裸 id', () => {
    expect(voice.clipStem('water')).toBe('water')
    expect(voice.clipStem('water', 'L2')).toBe('water__L2')
  })

  it('url 指向包内 clips，level 与特殊字符都编码', () => {
    expect(voice.clipUrl('softnotify-zh-announce', 'water', 'L1'))
      .toBe('/voices/softnotify-zh-announce/clips/water__L1.ogg')
    expect(voice.clipUrl('softnotify-zh-announce', 'water'))
      .toBe('/voices/softnotify-zh-announce/clips/water.ogg')
    expect(voice.clipUrl('a b', 'c d')).toBe('/voices/a%20b/clips/c%20d.ogg')
  })
})

describe('jobKey', () => {
  it('优先 itemId，其次 voiceClipId，最后声音来源', () => {
    expect(voice.jobKey(job({ itemId: 'r1', voiceClipId: 'water' }))).toBe('r1')
    expect(voice.jobKey(job({ voiceClipId: 'water' }))).toBe('water')
    expect(voice.jobKey({ sound: true, volume: 0.5, soundPreset: 'bell' })).toBe('sound:bell')
  })

  it('level 不同算两条语音，L1 的冷却挡不住 L2', () => {
    expect(voice.jobKey(job({ itemId: 'r1', voiceLevel: 'L1' }))).toBe('r1:L1')
    expect(voice.jobKey(job({ itemId: 'r1', voiceLevel: 'L2' }))).toBe('r1:L2')
  })
})

describe('shouldPlayVoice', () => {
  it('没播过就播；10 秒内重复跳过；满 10 秒放行', () => {
    expect(voice.shouldPlayVoice(100_000, undefined)).toBe(true)
    expect(voice.shouldPlayVoice(100_000 + voice.VOICE_COALESCE_MS - 1, 100_000)).toBe(false)
    expect(voice.shouldPlayVoice(100_000 + voice.VOICE_COALESCE_MS, 100_000)).toBe(true)
  })
})

describe('shouldPlayForHeadphones', () => {
  const status = (supported: boolean, headphones: boolean) => ({ supported, headphones } as never)

  it('关闭时永远播；开启时只有耳机播，检测不可用照常播', () => {
    expect(voice.shouldPlayForHeadphones(false, status(true, false))).toBe(true)
    expect(voice.shouldPlayForHeadphones(true, status(true, true))).toBe(true)
    expect(voice.shouldPlayForHeadphones(true, status(true, false))).toBe(false)
    expect(voice.shouldPlayForHeadphones(true, status(false, false))).toBe(true)
  })
})

describe('播放队列', () => {
  it('L2 素材缺失时回退裸 id', async () => {
    behaviors.push('error', 'ended')
    voice.playReminderSequence(job({ voiceLevel: 'L2' }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(instances.map((a) => a.url)).toEqual([
      '/voices/softnotify-zh-announce/clips/water__L2.ogg',
      '/voices/softnotify-zh-announce/clips/water.ogg'
    ])
  })

  it('两个 stem 都失败也静默收场，提示音照播', async () => {
    behaviors.push('error', 'error')
    voice.playReminderSequence(job({ sound: true, voiceLevel: 'L1' }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(playReminderSoundMock).toHaveBeenCalledTimes(1)
    expect(instances).toHaveLength(2)
    // 队列没有卡死：下一条能立刻开始
    behaviors.push('ended')
    voice.playReminderSequence(job({ itemId: 'r2', voiceClipId: 'eye' }))
    await vi.advanceTimersByTimeAsync(250)
    expect(instances).toHaveLength(3)
  })

  it('同一提醒 10 秒内只播一次，冷却过后放行', async () => {
    behaviors.push('ended', 'ended')
    const reminder = job({ itemId: 'r1' })
    voice.playReminderSequence(reminder)
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(instances).toHaveLength(1)

    voice.playReminderSequence(reminder)
    await vi.advanceTimersByTimeAsync(250)
    expect(instances).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(10_000)
    voice.playReminderSequence(reminder)
    await vi.advanceTimersByTimeAsync(250)
    expect(instances).toHaveLength(2)
  })

  it('first 模式不同提醒 10 秒内只播第一条；all 模式各播各的', async () => {
    behaviors.push('ended', 'ended', 'ended')
    voice.playReminderSequence(job({ itemId: 'r1', voiceOverlap: 'first' }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(instances).toHaveLength(1)

    voice.playReminderSequence(job({ itemId: 'r2', voiceClipId: 'eye', voiceOverlap: 'first' }))
    await vi.advanceTimersByTimeAsync(250)
    expect(instances).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(10_000)
    voice.playReminderSequence(job({ itemId: 'r3', voiceClipId: 'eye', voiceOverlap: 'first' }))
    await vi.advanceTimersByTimeAsync(250)
    expect(instances).toHaveLength(2)
  })

  it('all 模式不同提醒各播各的', async () => {
    behaviors.push('ended', 'ended')
    voice.playReminderSequence(job({ itemId: 'r1', voiceOverlap: 'all' }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(instances).toHaveLength(1)

    voice.playReminderSequence(job({ itemId: 'r2', voiceClipId: 'eye', voiceOverlap: 'all' }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(instances).toHaveLength(2)
  })

  it('仅在耳机时播放：扬声器跳过，耳机放行', async () => {
    headphoneStatusMock.mockResolvedValueOnce({ supported: true, headphones: false })
    voice.playReminderSequence(job({ itemId: 'r1', voiceHeadphonesOnly: true }))
    await vi.advanceTimersByTimeAsync(250)
    expect(instances).toHaveLength(0)

    headphoneStatusMock.mockResolvedValueOnce({ supported: true, headphones: true })
    behaviors.push('ended')
    voice.playReminderSequence(job({ itemId: 'r2', voiceClipId: 'eye', voiceHeadphonesOnly: true }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(instances).toHaveLength(1)
  })

  it('卡死的播放被看门狗复位，排队的下一条接着播', async () => {
    behaviors.push('hang', 'ended')
    voice.playReminderSequence(job({ itemId: 'r1' }))
    await vi.advanceTimersByTimeAsync(250)
    expect(instances).toHaveLength(1)

    voice.playReminderSequence(job({ itemId: 'r2', voiceClipId: 'eye' }))
    await vi.advanceTimersByTimeAsync(voice.VOICE_WATCHDOG_MS)
    expect(instances[0].stopped).toBe(true)

    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(instances.map((a) => a.url)).toEqual([
      '/voices/softnotify-zh-announce/clips/water.ogg',
      '/voices/softnotify-zh-announce/clips/eye.ogg'
    ])
  })
})