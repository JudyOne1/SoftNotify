import { describe, expect, it } from 'vitest'
import { DEFAULT_THEME_ACCENT, THEME_ACCENTS, themeAccent } from '../src/shared/theme-accents'

describe('themeAccent', () => {
  it('uses the default accent for the default theme', () => {
    expect(THEME_ACCENTS.default).toBe(DEFAULT_THEME_ACCENT)
    expect(themeAccent('default')).toBe(DEFAULT_THEME_ACCENT)
  })

  it('uses the chosen color for the custom theme', () => {
    expect(themeAccent('custom', '#112233')).toBe('#112233')
  })

  it('falls back to the default accent when the custom color is not a hex color', () => {
    expect(themeAccent('custom', 'red')).toBe(DEFAULT_THEME_ACCENT)
    expect(themeAccent('custom')).toBe(DEFAULT_THEME_ACCENT)
  })
})