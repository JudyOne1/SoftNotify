import type { Config } from './types'

/** 默认弹幕配色（白/灰）的强调色；原来的天空/糖果预设已收掉 */
export const DEFAULT_THEME_ACCENT = '#cbd5e1'

export const THEME_ACCENTS = { default: DEFAULT_THEME_ACCENT } as const

export const THEME_LABELS = { default: '默认' } as const

const HEX = /^#[0-9a-f]{6}$/i

/** 主题的强调色；custom 走用户选的颜色，非法值回落到默认灰 */
export function themeAccent(theme: Config['theme'], customColor?: string): string {
  if (theme === 'custom') return customColor && HEX.test(customColor) ? customColor : DEFAULT_THEME_ACCENT
  return DEFAULT_THEME_ACCENT
}