import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * 本项目的字号档位（--text-ui / note / micro）要登记成 font-size 组。
 * tailwind-merge 默认只认内置刻度，text-ui 会被归到「颜色」那一组，
 * 于是 cn('text-ui text-muted-foreground') 认为二者冲突、把字号丢掉，
 * 元素悄悄退回继承的 16px——分段控件的滑动文字层和按钮文字因此差 3px，
 * 看起来就像选中文字下面压了一层重影。
 */
const twMerge = extendTailwindMerge({
  extend: { classGroups: { 'font-size': [{ text: ['ui', 'note', 'micro'] }] } }
})

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
