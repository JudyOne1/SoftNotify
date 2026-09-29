import { describe, expect, it } from 'vitest'
import { scrubLabel } from '../src/renderer/components/time-scrubber'

describe('scrubLabel', () => {
  it('24 小时制补零', () => {
    expect(scrubLabel(0)).toBe('00:00')
    expect(scrubLabel(9 * 60 + 5)).toBe('09:05')
    expect(scrubLabel(23 * 60 + 59)).toBe('23:59')
  })

  it('尺子可以拖出当天两头，读数按 24 小时绕回', () => {
    expect(scrubLabel(-10)).toBe('23:50')
    expect(scrubLabel(1450)).toBe('00:10')
    expect(scrubLabel(2880 + 60)).toBe('01:00')
  })

  it('滑行中的小数读数取整，不会出现 09:57.4 这种值', () => {
    expect(scrubLabel(597.4)).toBe('09:57')
    expect(scrubLabel(597.6)).toBe('09:58')
  })
})
