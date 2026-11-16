import { describe, expect, it } from 'vitest'
import { builtinTextsForReminder, REMINDER_PRESETS, REMINDER_TEMPLATES } from '../src/shared/templates'

describe('builtinTextsForReminder', () => {
  it('同名预设返回该预设的文案', () => {
    const preset = REMINDER_PRESETS[0]
    expect(builtinTextsForReminder(preset.name)).toEqual({ label: preset.name, texts: preset.texts })
  })

  it('自定义名称回退到通用提醒文案', () => {
    expect(builtinTextsForReminder('接水')).toEqual({ label: '通用', texts: REMINDER_TEMPLATES })
  })

  it('忽略名称两侧空格', () => {
    const preset = REMINDER_PRESETS[0]
    expect(builtinTextsForReminder(`  ${preset.name}  `).label).toBe(preset.name)
  })
})
