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
vi.mock('../src/renderer/audio/chime', () => ({
  sharedAudioContext: () => fakeAudioContext,
  scheduleAudioSuspend: (): void => undefined
}))

type AudioBehavior = 'ended' | 'error' | 'hang'
const behaviors: AudioBehavior[] = []
const instances: FakeSource[] = []
let lastUrl = ''
let manifestByPack: Record<string, { variants?: unknown } | 'missing' | 'html'> = {}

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
    const manifest = url.match(/\/voices\/([^/]+)\/manifest\.json$/)
    if (manifest) {
      const entry = manifestByPack[decodeURIComponent(manifest[1])]
      if (entry === 'html') {
        return { ok: true, status: 200, headers: { get: () => 'text/html' }, json: async () => ({}) }
      }
      if (entry) {
        return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => entry }
      }
      return { ok: false, status: 404, headers: { get: () => 'text/plain' } }
    }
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
  manifestByPack = {}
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

  it('AudioContext 一直起不来时退回 <audio>，不卡住队列', async () => {
    const played: string[] = []
    class FakeAudioElement {
      volume = 1
      src: string
      private listeners = new Map<string, () => void>()
      constructor(url: string) {
        this.src = url
        played.push(url)
      }
      addEventListener(name: string, cb: () => void): void {
        this.listeners.set(name, cb)
      }
      play(): Promise<void> {
        setTimeout(() => this.listeners.get('ended')?.(), 10)
        return Promise.resolve()
      }
      pause(): void {}
      removeAttribute(): void {}
    }
    vi.stubGlobal('Audio', FakeAudioElement)
    fakeAudioContext.state = 'suspended'
    fakeAudioContext.resume = () => new Promise<void>(() => undefined)
    behaviors.push('hang')
    voice.playReminderSequence(job({ itemId: 'r1' }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(300)
    await vi.advanceTimersByTimeAsync(20)
    expect(played).toEqual(['/voices/softnotify-zh-announce/clips/water.ogg'])
    fakeAudioContext.state = 'running'
    fakeAudioContext.resume = async () => undefined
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

describe('manifest 变体', () => {
  it('manifestUrl 编码包名', () => {
    expect(voice.manifestUrl('a b')).toBe('/voices/a%20b/manifest.json')
  })

  it('parsePackVariants 兼容字符串与 { stem } 对象；空/非法返回 null', () => {
    expect(voice.parsePackVariants({ variants: { water__L1: [{ stem: 'x' }, 'y', { stem: '' }] } }))
      .toEqual({ water__L1: ['x', 'y'] })
    expect(voice.parsePackVariants({ clips: { water__L1: '旧包无变体' } })).toBeNull()
    expect(voice.parsePackVariants({ variants: {} })).toBeNull()
    expect(voice.parsePackVariants(null)).toBeNull()
    expect(voice.parsePackVariants({ variants: { water__L1: [] } })).toBeNull()
  })

  it('pickClipStem 避开上一次，池中均匀随机；单条/空数组直返', () => {
    expect(voice.pickClipStem([], undefined, () => 0)).toBe('')
    expect(voice.pickClipStem(['a'], 'a', () => 0)).toBe('a')
    expect(voice.pickClipStem(['a', 'b', 'c'], 'a', () => 0)).toBe('b')
    expect(voice.pickClipStem(['a', 'b', 'c'], 'a', () => 0.99)).toBe('c')
    expect(voice.pickClipStem(['a', 'b', 'c'], undefined, () => 0)).toBe('a')
    expect(voice.pickClipStem(['a', 'b', 'c'], '其他', () => 0)).toBe('a')
  })

  it('resolveVariantPlan：L2 带 L1 兜底、缺 L2 回退 L1、未知返回 null', () => {
    const variants = {
      water__L1: ['x1'],
      water__L2: ['w1', 'w2'],
      sleep__L1: ['s1', 's2']
    }
    expect(voice.resolveVariantPlan(variants, 'water', 'L2')).toEqual({
      slot: 'water__L2', stems: ['w1', 'w2'], fallback: ['x1']
    })
    expect(voice.resolveVariantPlan(variants, 'sleep', 'L2')).toEqual({
      slot: 'sleep__L1', stems: ['s1', 's2'], fallback: []
    })
    expect(voice.resolveVariantPlan(variants, 'generic', 'L1')).toBeNull()
    expect(voice.resolveVariantPlan(null, 'water', 'L1')).toBeNull()
  })

  it('同槽位连续播放避开上一次（v1 → v2 → v3）', async () => {
    manifestByPack['softnotify-zh-vvxi'] = {
      variants: { water__L1: ['water__L1__v1', 'water__L1__v2', 'water__L1__v3'] }
    }
    const random = vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(0.99)
    const play = async (): Promise<void> => {
      behaviors.push('ended')
      voice.playReminderSequence(job({
        itemId: 'r1', voiceClipId: 'water', voiceLevel: 'L1', voicePack: 'softnotify-zh-vvxi'
      }))
      await vi.advanceTimersByTimeAsync(250)
      await vi.advanceTimersByTimeAsync(100)
    }
    await play()
    await vi.advanceTimersByTimeAsync(10_000)
    await play()
    await vi.advanceTimersByTimeAsync(10_000)
    await play()
    random.mockRestore()
    expect(instances.map((item) => item.url)).toEqual([
      '/voices/softnotify-zh-vvxi/clips/water__L1__v1.ogg',
      '/voices/softnotify-zh-vvxi/clips/water__L1__v2.ogg',
      '/voices/softnotify-zh-vvxi/clips/water__L1__v3.ogg'
    ])
  })

  it('首条变体失败时自动尝试同槽位下一条', async () => {
    manifestByPack['softnotify-zh-vvxi'] = {
      variants: { water__L1: ['water__L1__v1', 'water__L1__v2'] }
    }
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    behaviors.push('error', 'ended')
    voice.playReminderSequence(job({
      itemId: 'r1', voiceClipId: 'water', voiceLevel: 'L1', voicePack: 'softnotify-zh-vvxi'
    }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    random.mockRestore()
    expect(instances.map((item) => item.url)).toEqual([
      '/voices/softnotify-zh-vvxi/clips/water__L1__v1.ogg',
      '/voices/softnotify-zh-vvxi/clips/water__L1__v2.ogg'
    ])
  })

  it('L2 缺档时回退到同 id 的 L1 变体', async () => {
    manifestByPack['softnotify-zh-vvxi'] = {
      variants: { sleep__L1: ['sleep__L1__v1', 'sleep__L1__v2'] }
    }
    behaviors.push('ended')
    voice.playReminderSequence(job({
      itemId: 'r1', voiceClipId: 'sleep', voiceLevel: 'L2', voicePack: 'softnotify-zh-vvxi'
    }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(instances).toHaveLength(1)
    expect(instances[0].url).toMatch(/\/voices\/softnotify-zh-vvxi\/clips\/sleep__L1__v[12]\.ogg$/)
  })

  it('L2 播放失败后回退到 L1 变体', async () => {
    manifestByPack['softnotify-zh-vvxi'] = {
      variants: { water__L1: ['water__L1__v1'], water__L2: ['water__L2__v1'] }
    }
    behaviors.push('error', 'ended')
    voice.playReminderSequence(job({
      itemId: 'r1', voiceClipId: 'water', voiceLevel: 'L2', voicePack: 'softnotify-zh-vvxi'
    }))
    await vi.advanceTimersByTimeAsync(250)
    await vi.advanceTimersByTimeAsync(100)
    expect(instances.map((item) => item.url)).toEqual([
      '/voices/softnotify-zh-vvxi/clips/water__L2__v1.ogg',
      '/voices/softnotify-zh-vvxi/clips/water__L1__v1.ogg'
    ])
  })

  it('isVoicePackAvailable 与 previewVoiceClip 都走 manifest 变体', async () => {
    manifestByPack['softnotify-zh-vvxi'] = {
      variants: { generic__L1: ['generic__L1__v1', 'generic__L1__v2'] }
    }
    await expect(voice.isVoicePackAvailable('softnotify-zh-vvxi')).resolves.toBe(true)
    const random = vi.spyOn(Math, 'random').mockReturnValue(0)
    behaviors.push('ended')
    const pending = voice.previewVoiceClip('softnotify-zh-vvxi', 'generic', 0.6, 'L1')
    await vi.advanceTimersByTimeAsync(100)
    await pending
    random.mockRestore()
    expect(instances[0].url).toBe('/voices/softnotify-zh-vvxi/clips/generic__L1__v1.ogg')
  })

  it('manifest 返回 HTML 时视为无 manifest，旧包走 HEAD/旧路径', async () => {
    manifestByPack['softnotify-zh-vvxi'] = 'html'
    await expect(voice.isVoicePackAvailable('softnotify-zh-vvxi')).resolves.toBe(true)
  })

  it('解码缓存遵守 LRU 上限，不随语音包轮换无限增长', async () => {
    const total = voice.MAX_VOICE_BUFFER_CACHE + 6
    for (let i = 0; i < total; i += 1) {
      behaviors.push('ended')
      const p = voice.previewVoiceClip('softnotify-zh-announce', `clip-${i}`, 0.6)
      await vi.advanceTimersByTimeAsync(100)
      await p
    }
    expect(voice.voiceBufferCacheSize()).toBe(voice.MAX_VOICE_BUFFER_CACHE)
  })

  it('连续点击试听会打断上一条正在播放的语音，避免叠音且不抛错', async () => {
    behaviors.push('hang', 'ended')
    const first = voice.previewVoiceClip('softnotify-zh-announce', 'water', 0.6)
    await vi.advanceTimersByTimeAsync(10)
    expect(instances).toHaveLength(1)

    const second = voice.previewVoiceClip('softnotify-zh-announce', 'eye', 0.6)
    await first
    expect(instances[0].stopped).toBe(true)
    await vi.advanceTimersByTimeAsync(100)
    await second
    expect(instances).toHaveLength(2)
  })
})