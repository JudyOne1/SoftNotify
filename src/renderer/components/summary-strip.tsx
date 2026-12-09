import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface SummaryStat {
  label: string
  value: string
  /** 读数要强调时用（达标、已过期）；默认中性色 */
  tone?: 'default' | 'primary' | 'success' | 'warning'
  icon?: ReactNode
}

const TONE: Record<NonNullable<SummaryStat['tone']>, string> = {
  default: 'text-foreground',
  primary: 'text-primary',
  success: 'text-success',
  warning: 'text-warning'
}

/**
 * 列表页顶部的三格摘要：把「这个页面现在是什么状态」直接摆在第一屏，
 * 而不是让用户从下面那几行里自己数。
 */
export default function SummaryStrip({ items, className }: { items: SummaryStat[]; className?: string }): React.JSX.Element {
  return (
    <div className={cn('mb-3 grid grid-cols-3 gap-2', className)}>
      {items.map((item) => (
        <div
          key={item.label}
          className="flex min-w-0 flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2 shadow-[var(--neu-raised-sm)]"
        >
          <span className="flex items-center gap-1.5 text-note text-muted-foreground [&_svg]:size-3">
            {item.icon}
            {item.label}
          </span>
          <span className={cn('truncate text-value font-semibold tabular-nums', TONE[item.tone ?? 'default'])}>{item.value}</span>
        </div>
      ))}
    </div>
  )
}
