import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { playPresetMock, scheduleAudioSuspendMock, fakeAudioContext } = vi.hoisted(() => ({
  playPresetMock: vi.fn(),
  scheduleAudioSuspendMock: vi.fn(),
  fakeAudioContext: {
    state: 'running',
    destination: {},
    resume: async () => undefined
  } as Record<string, unknown>
}))

vi.mock('../src/renderer/audio/chime', () => ({
  SOUND_PRESETS: [
    { value: 'classic', label: '经典双音', group: '清亮' },
    { value: 'bell', label: '银铃', group: '清亮' }
  ],
  playPreset: playPresetMock,
  sharedAudioContext: () => fakeAudioContext,
  scheduleAudioSuspend: scheduleAudioSuspendMock
}))

type SourceBehavior = 'ended' | 'error' | 'hang'
const behaviors: SourceBehavior[] = []
const sources: FakeSource[] = []

class FakeSource {
  buffer: unknown = null
  onended: (() => void) | null = null
  stopped = false
  constructor() {
    sources.push(this)
  }
  connect(): void {}
  disconnect(): void {}
  stop(): void {
    this.stopped = true
  }
  start(): void {
    const behavior = behaviors.shift() ?? 'ended'
    if (behavior === 'error') throw new Error('start failed')
    if (behavior === 'ended') setTimeout(() => this.onended?.(), 50)
  }
}

let player: typeof import('../src/renderer/audio/player')

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.stubGlobal('window', {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout
  })
  vi.stubGlobal('fetch', async () => ({
    ok: true,
    status: 200,
    arrayBuffer: async () => new ArrayBuffer(8)
  }))
  fakeAudioContext.state = 'running'
  fakeAudioContext.resume = async () => undefined
  fakeAudioContext.createBufferSource = () => new FakeSource()
  fakeAudioContext.createGain = () => ({ gain: { value: 0 }, connect(): void {}, disconnect(): void {} })
  fakeAudioContext.decodeAudioData = async (data: ArrayBuffer) => data
  player = await import('../src/renderer/audio/player')
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  playPresetMock.mockClear()
  scheduleAudioSuspendMock.mockClear()
  behaviors.length = 0
  sources.length = 0
})

describe('playReminderSound / playCustomAudioUrl', () => {
  it('自定义音频优先走 Web Audio 播放并在结束后安排休眠', async () => {
    behaviors.push('ended')
    const p = player.playReminderSound(0.6, 'asset://localhost/custom.mp3', 'bell')
    await vi.advanceTimersByTimeAsync(50)
    await p
    expect(sources).toHaveLength(1)
    expect(playPresetMock).not.toHaveBeenCalled()
    expect(scheduleAudioSuspendMock).toHaveBeenCalledWith(2000)
  })

  it('自定义音频播放超时会被看门狗安全停止而不阻塞队列，也不叠播内置音色', async () => {
    behaviors.push('hang')
    const p = player.playReminderSound(0.6, 'asset://localhost/long.mp3', 'bell')
    await vi.advanceTimersByTimeAsync(player.CUSTOM_SOUND_WATCHDOG_MS)
    await p
    expect(sources[0].stopped).toBe(true)
    expect(playPresetMock).not.toHaveBeenCalled()
  })

  it('Web Audio 解码失败时退回 <audio> 并清理 src，双失败时回退内置音色', async () => {
    const cleaned: string[] = []
    class FailingAudio {
      volume = 1
      private listeners = new Map<string, () => void>()
      addEventListener(name: string, cb: () => void): void {
        this.listeners.set(name, cb)
      }
      play(): Promise<void> {
        setTimeout(() => this.listeners.get('error')?.(), 10)
        return Promise.resolve()
      }
      pause(): void {
        cleaned.push('pause')
      }
      removeAttribute(attr: string): void {
        cleaned.push(`rm:${attr}`)
      }
    }
    vi.stubGlobal('Audio', FailingAudio)
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 404 }))

    const p = player.playReminderSound(0.7, 'asset://localhost/missing.mp3', 'bell')
    await vi.advanceTimersByTimeAsync(2000)
    await p
    expect(cleaned).toEqual(['pause', 'rm:src'])
    expect(playPresetMock).toHaveBeenCalledWith('bell', 0.7)
  })

  it('试听模式新一次播放会立刻停掉上一次未播完的自定义音频', async () => {
    behaviors.push('hang', 'ended')
    const first = player.playCustomAudioUrl('asset://localhost/a.mp3', 0.6, { interruptPrevious: true })
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(sources).toHaveLength(1)

    const second = player.playCustomAudioUrl('asset://localhost/b.mp3', 0.6, { interruptPrevious: true })
    await first
    expect(sources[0].stopped).toBe(true)
    await vi.advanceTimersByTimeAsync(50)
    await second
    expect(sources).toHaveLength(2)
  })
})
