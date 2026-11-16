import { describe, expect, it } from 'vitest'
import { todayFallbacks } from '../src/renderer/lib/tray-fallback'

const now = new Date(2026, 10, 1, 12, 0, 0).getTime()
const today = (hour: number): number => new Date(2026, 10, 1, hour, 0, 0).getTime()
const yesterday = new Date(2026, 9, 31, 23, 0, 0).getTime()

describe('todayFallbacks', () => {
  it('只统计今天的 system 结果', () => {
    const result = todayFallbacks([
      { at: today(9), result: 'system' },
      { at: today(10), result: 'system' },
      { at: today(11), result: 'overlay' },
      { at: today(11), result: 'overlay+system' },
      { at: today(11), result: 'direct' },
      { at: yesterday, result: 'system' }
    ], now)
    expect(result).toEqual({ count: 2, latestAt: today(10) })
  })

  it('直达消息不算弹幕失败', () => {
    expect(todayFallbacks([{ at: today(10), result: 'direct' }], now)).toEqual({ count: 0, latestAt: 0 })
  })

  it('没有记录时返回零', () => {
    expect(todayFallbacks([], now)).toEqual({ count: 0, latestAt: 0 })
  })
})
