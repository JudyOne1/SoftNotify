import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  /** 传入时滑块染成这一项自己的颜色，用于选项本身带语义色的场合（如配色主题） */
  accent?: string
}

/** pill = 圆角胶囊槽；segment = 方角分段条（iOS 分段控件那种紧排的样子） */
export type SegmentedVariant = 'pill' | 'segment'

/**
 * 滑块行程。文字遮罩层用的是同一个时长、同一条曲线，
 * 所以擦除边缘始终贴着滑块边缘；两边都从这一个常量取，避免走偏。
 */
const TRAVEL = '420ms cubic-bezier(0.22, 1, 0.36, 1)'

const GEOMETRY: Record<SegmentedVariant, { track: string; thumb: string; pad: number; cell: string }> = {
  pill: { track: 'rounded-full p-1', thumb: 'rounded-full', pad: 4, cell: 'rounded-full' },
  segment: { track: 'rounded-lg p-0.5', thumb: 'rounded-md', pad: 2, cell: 'rounded-md' }
}

/**
 * 分段选择器：滑块跟着选中的那一段走。
 *
 * 视觉上沿用 iOS 分段控件的做法（等宽网格 + 一枚滑动的 thumb），但底层是
 * 真按钮 + role=radiogroup：整组只有一个 Tab 停靠点，方向键在段间切换，
 * 而不是把控件藏进 display:none 的原生 input 里。
 *
 * 选中项的文字不是"变色"出来的，是**擦**出来的：上面盖一层同样排布、
 * 只有选中色的文字副本，用 clip-path 裁成滑块那一格，让它和滑块同曲线滑行。
 * 交叉淡入淡出会有一刻灰字压在亮底上读不清，擦除不会。
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  variant = 'pill',
  className
}: {
  value: T
  options: readonly SegmentedOption<T>[]
  onChange: (value: T) => void
  label: string
  variant?: SegmentedVariant
  className?: string
}): React.JSX.Element {
  const index = options.findIndex((option) => option.value === value)
  /** 当前值可能不在选项里（比如速度被精调成了非预设值）：这时一格都不点亮 */
  const lit = index >= 0
  const at = Math.max(index, 0)
  const { track, thumb, pad, cell } = GEOMETRY[variant]
  const col = 100 / options.length
  const active = options[at]
  // 滑块染成选项主色时，主色都是浅色，字必须换成深色才读得清
  const ink = active?.accent ? '#101418' : undefined
  const grid = `repeat(${options.length}, minmax(0, 1fr))`

  const step = (delta: number): void => {
    if (!lit) {
      onChange(options[0].value)
      return
    }
    const next = options[(index + delta + options.length) % options.length]
    if (next && next.value !== value) onChange(next.value)
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('relative grid bg-muted/70 shadow-[var(--neu-inset-sm)]', track, className)}
      style={{ gridTemplateColumns: grid }}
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
        className={cn('pointer-events-none absolute bg-primary', thumb)}
        style={{
          top: pad,
          bottom: pad,
          left: pad,
          width: `calc((100% - ${pad * 2}px) / ${options.length})`,
          translate: `${at * 100}% 0`,
          opacity: lit ? 1 : 0,
          transition: `translate ${TRAVEL}, opacity 150ms linear`,
          ...(active?.accent ? { backgroundColor: active.accent } : {})
        }}
      />
      {/* 选中色的文字副本：裁到滑块那一格，跟着滑块一起滑 */}
      <span
        aria-hidden
        inert
        className="pointer-events-none absolute z-[2] grid text-primary-foreground"
        style={{
          top: pad,
          right: pad,
          bottom: pad,
          left: pad,
          gridTemplateColumns: grid,
          clipPath: lit
            ? `inset(0 ${((options.length - index - 1) * col).toFixed(3)}% 0 ${(index * col).toFixed(3)}%)`
            : 'inset(0 0 0 100%)',
          transition: `clip-path ${TRAVEL}`,
          ...(ink ? { color: ink } : {})
        }}
      >
        {options.map((option) => (
          <span key={option.value} className="flex items-center justify-center whitespace-nowrap px-2 text-ui font-semibold">
            {option.label}
          </span>
        ))}
      </span>
      {options.map((option, i) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          tabIndex={i === at ? 0 : -1}
          onClick={() => onChange(option.value)}
          className={cn(
            'relative z-[1] flex h-7 w-full cursor-pointer items-center justify-center whitespace-nowrap px-2 text-ui font-semibold text-muted-foreground outline-none transition-colors duration-[260ms] hover:text-foreground focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
            cell
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
