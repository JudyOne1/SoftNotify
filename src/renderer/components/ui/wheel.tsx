import { useEffect, useMemo, useRef, useState } from 'react'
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
 * 滚轮只在轮盘聚焦后生效（凹槽亮起一圈即已生效），未聚焦时放行给页面滚动；
 * 拖拽和 ↑↓ 不受此限制，因为它们本身就是按在轮盘上的动作。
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
  const [armed, setArmed] = useState(false)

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
        // 库在自己的 mousedown 里 preventDefault，焦点会被吞掉，所以先自己聚焦
        groupRef.current?.querySelector<HTMLElement>('[data-rwp]')?.focus()
      }}
      onFocusCapture={() => setArmed(true)}
      onBlurCapture={() => setArmed(false)}
      onWheelCapture={(event) => {
        // 没聚焦就不吃滚轮：触控板两指一滑会连发几十个 wheel，指针压在哪个轮盘上，
        // 哪个就被改掉好几格，而页面纹丝不动。放行给页面滚动，点一下才生效。
        if (!armed) event.stopPropagation()
      }}
    >
      {/* 拟物凹槽窗口：高度为轮盘的 1/3，居中裁切（透过窗口看轮盘正中的选中值） */}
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
