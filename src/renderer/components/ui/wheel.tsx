import { useEffect, useMemo, useRef } from 'react'
import { WheelPicker, WheelPickerWrapper } from '@ncdai/react-wheel-picker'
import type { WheelPickerOption } from '@ncdai/react-wheel-picker'
import { cn } from '@/lib/utils'
import { useRowErrorId } from '@/components/row-label'

interface WheelProps {
  /** 当前值（受控） */
  value: number
  min: number
  max: number
  /** 步进（默认 1） */
  step?: number
  onChange: (value: number) => void
  label: string
  className?: string
}

/**
 * 滚轮选择器：基于 @ncdai/react-wheel-picker（iOS 风格，惯性滚动 + 吸附，
 * 原生支持鼠标滚轮/拖拽/触摸），套用拟物皮肤（凹槽容器 + 中心高亮带）。
 *
 * 库在自己的根节点上用 `{ passive: false }` 监听 wheel 并 preventDefault，所以
 * 轮盘绝不能常驻在可滚动面板里（触控板一滑就连改好几格，页面还纹丝不动）——
 * 现在所有 Wheel 都只出现在 time-picker 的弹层里，那里没有别的可滚内容。
 *
 * 滚轮只喂给**当前聚焦的那一列**（凹槽亮着的那列）：弹层打开时第一列已经聚焦，
 * 所以常用路径不需要额外点击；指针压在别的列上滑动则放行给页面，避免
 * 「想改分、手滑到秒」这种串列误改。
 */
export function Wheel({ value, min, max, step = 1, onChange, label, className }: WheelProps): React.JSX.Element {
  const count = Math.floor((max - min) / step) + 1

  const options = useMemo<WheelPickerOption<number>[]>(
    () =>
      Array.from({ length: count }, (_, i) => {
        const v = min + i * step
        return { value: v, label: String(v) }
      }),
    [min, max, step, count]
  )

  const groupRef = useRef<HTMLDivElement>(null)
  const errorId = useRowErrorId()

  // 库的可聚焦根节点不转发任何 props，spinbutton 语义只能挂载后补写
  useEffect(() => {
    const node = groupRef.current?.querySelector<HTMLElement>('[data-rwp]')
    if (!node) return
    node.setAttribute('role', 'spinbutton')
    node.setAttribute('aria-label', label)
    node.setAttribute('aria-valuemin', String(min))
    node.setAttribute('aria-valuemax', String(max))
    node.setAttribute('aria-valuenow', String(value))
    node.setAttribute('aria-valuetext', `${value} ${label}`)
    if (errorId) node.setAttribute('aria-describedby', errorId)
    else node.removeAttribute('aria-describedby')
    // 两列滚动的可视列表是装饰性的，读屏只需 spinbutton 的当前值
    for (const list of node.querySelectorAll<HTMLElement>('[data-rwp-options], [data-rwp-highlight-list]')) {
      list.setAttribute('aria-hidden', 'true')
    }
  }, [label, min, max, value, errorId])

  return (
    <div
      ref={groupRef}
      className={cn('flex flex-col items-center gap-0.5', className)}
      role="group"
      aria-label={label}
      onPointerDown={() => {
        // 库在自己的 mousedown 里 preventDefault，浏览器默认的聚焦会被一起吞掉
        groupRef.current?.querySelector<HTMLElement>('[data-rwp]')?.focus()
      }}
      onWheelCapture={(event) => {
        const picker = groupRef.current?.querySelector<HTMLElement>('[data-rwp]')
        if (picker && document.activeElement !== picker) event.stopPropagation()
      }}
    >
      {/* 拟物凹槽窗口：高度为轮盘的 1/3，居中裁切（透过窗口看轮盘正中的选中值）；亮起一圈表示键盘焦点在这里 */}
      <WheelPickerWrapper className="h-[85px] w-full items-center rounded-md shadow-[var(--neu-inset-sm)] transition-shadow focus-within:ring-2 focus-within:ring-[var(--ring)]">
        <WheelPicker
          options={options}
          value={value}
          onValueChange={(v) => onChange(Number(v))}
          optionItemHeight={32}
          visibleCount={8}
          classNames={{
            optionItem: 'text-ui tabular-nums text-muted-foreground',
            highlightItem: 'text-sm tabular-nums font-semibold text-primary',
            highlightWrapper:
              'before:content-[""] before:absolute before:inset-x-1 before:inset-y-0 before:rounded-md before:bg-primary/10'
          }}
        />
      </WheelPickerWrapper>
      <span className="text-note text-muted-foreground">{label}</span>
    </div>
  )
}
