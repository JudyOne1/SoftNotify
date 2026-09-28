import type { Config } from './types'

/** 每套弹幕配色的主色：浮层用它做左侧强调条，设置页用它染分段控件的滑块 */
export const THEME_ACCENTS: Record<Config['theme'], string> = {
  sky: '#79a7ff',
  candy: '#e4a0ff',
  mono: '#cbd5e1'
}

export const THEME_LABELS: Record<Config['theme'], string> = {
  sky: '天空',
  candy: '糖果',
  mono: '素雅'
}
