import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  /** 传入时滑块染成这一项自己的颜色，用于选项本身带语义色的场合（如配色主题） */
  accent?: string
}

/**
 * 分段选择器：滑块跟着选中的那一段走。
 *
 * 视觉上沿用 iOS 分段控件的做法（等宽网格 + 一枚滑动的 thumb），但底层是
 * 真按钮 + role=radiogroup：整组只有一个 Tab 停靠点，方向键在段间切换，
 * 而不是把控件藏进 display:none 的原生 input 里。
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className
}: {
  value: T
  options: readonly SegmentedOption<T>[]
  onChange: (value: T) => void
  label: string
  className?: string
}): React.JSX.Element {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  )

  const step = (delta: number): void => {
    const next = options[(index + delta + options.length) % options.length]
    if (next && next.value !== value) onChange(next.value)
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'relative grid p-1 rounded-full bg-muted/70 shadow-[var(--neu-inset-sm)]',
        className
      )}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          event.preventDefault()
          step(1)
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          event.preventDefault()
          step(-1)
        }
      }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-1 left-1 rounded-full bg-primary transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{
          width: `calc((100% - 8px) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
          ...(options[index]?.accent ? { backgroundColor: options[index]?.accent } : {})
        }}
      />
      {options.map((option) => {
        const active = option.value === value
        // 滑块染成选项主色时，主色都是浅色，字必须换成深色才读得清
        const ink = active && option.accent ? '#101418' : undefined
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative z-[1] flex h-7 w-full cursor-pointer items-center justify-center whitespace-nowrap rounded-full px-2 text-ui font-semibold outline-none transition-colors duration-[260ms]',
              'focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
              active ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
            style={ink ? { color: ink } : undefined}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
