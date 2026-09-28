import { Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * 删除按钮：静止是一个圆形图标，指针靠近或键盘聚焦时横向展开成胶囊 ——
 * 图标从下方滑出、文字从上方滑入，危险动作在你要用它的时候才说出自己的名字。
 *
 * 展开只加宽不加密：静止时文字就在 DOM 里（被 overflow 裁掉），所以读屏始终
 * 能报到「删除提醒」；聚焦态与悬停态同一条规则，键盘用户不会错过这个字。
 */
export function DeleteButton({
  label,
  onClick,
  className
}: {
  label: string
  onClick: () => void
  className?: string
}): React.JSX.Element {
  // 按钮自身的展开用 hover/focus-visible；内部图标与文字跟着 group 走
  const expand =
    'hover:w-[140px] hover:bg-destructive hover:text-destructive-foreground focus-visible:w-[140px] focus-visible:bg-destructive focus-visible:text-destructive-foreground'

  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        'group relative flex h-[50px] w-[50px] flex-none cursor-pointer items-center justify-center overflow-hidden rounded-full',
        'bg-card text-muted-foreground shadow-[var(--neu-inset-sm)]',
        'transition-[width,background-color,color] duration-[280ms] ease-[var(--ease-signature)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
        expand,
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          'flex items-center justify-center transition-transform duration-[280ms] ease-[var(--ease-signature)]',
          'group-hover:translate-y-[220%] group-focus-visible:translate-y-[220%]'
        )}
      >
        <Trash2 className="size-4" />
      </span>
      <span
        aria-hidden
        className={cn(
          'absolute inset-0 flex -translate-y-full items-center justify-center whitespace-nowrap text-ui font-semibold',
          'transition-transform duration-[280ms] ease-[var(--ease-signature)]',
          'group-hover:translate-y-0 group-focus-visible:translate-y-0'
        )}
      >
        {label}
      </span>
    </button>
  )
}
