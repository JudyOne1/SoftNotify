import { useId, type ReactNode } from 'react'
import { RowErrorId, RowLabelId } from '@/components/row-label'
import { cn } from '@/lib/utils'

/**
 * 全站唯一的「分组卡片 + 设置行」原语：设置页与编辑面板共用同一套表面、
 * 行高、说明字号与控件槽，避免同一个应用里出现两种密度。
 */
function SectionCard({
  title,
  hint,
  children,
  className
}: {
  title: string
  hint?: string
  children: ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <section className={cn('mb-4 overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]', className)}>
      <div className="border-b border-border px-4 py-2.5">
        <h2 className="text-ui font-semibold">{title}</h2>
        {hint && <p className="mt-0.5 text-xs leading-normal text-muted-foreground">{hint}</p>}
      </div>
      <div className="divide-y divide-border px-4">{children}</div>
    </section>
  )
}

function SectionRow({
  label,
  hint,
  error,
  children,
  wide,
  className
}: {
  label: string
  hint?: string
  /** 行内校验错误；会用 role=alert 播报并作为行内控件的 aria-describedby */
  error?: string
  children: ReactNode
  /** 控件需要横向铺开时（如带刻度与气泡的滑杆）让出剩余整行宽度 */
  wide?: boolean
  className?: string
}): React.JSX.Element {
  const labelId = useId()
  const errorId = useId()
  return (
    <div
      data-setting={label}
      className={cn('flex min-h-[52px] items-center justify-between gap-5 py-2.5 text-sm', className)}
    >
      <div className="min-w-0">
        <div id={labelId}>{label}</div>
        {hint && <p className="mt-0.5 text-xs leading-normal text-muted-foreground">{hint}</p>}
        {error && (
          <p id={errorId} role="alert" className="mt-0.5 text-xs leading-normal text-destructive">
            {error}
          </p>
        )}
      </div>
      {/* 默认槽位按内容取宽，上限 14rem（224px）刚好够「选择器 + 试听」并排一行；
          wide 行把剩余宽度全给控件，滑杆这类需要行程的控件才不会被挤窄。 */}
      <RowLabelId.Provider value={labelId}>
        <RowErrorId.Provider value={error ? errorId : null}>
          <div className={cn('flex flex-wrap items-center justify-end gap-2', wide ? 'min-w-0 flex-1' : 'max-w-56 shrink-0')}>
            {children}
          </div>
        </RowErrorId.Provider>
      </RowLabelId.Provider>
    </div>
  )
}

/** 整行放不下的输入类字段：标签在上、控件占满整行，但行内节奏与 SectionRow 一致 */
function SectionField({
  label,
  hint,
  error,
  children
}: {
  label: string
  hint?: string
  error?: string
  children: ReactNode
}): React.JSX.Element {
  const labelId = useId()
  const errorId = useId()
  return (
    <label data-setting={label} className="flex flex-col gap-1.5 py-2.5">
      <span id={labelId} className="text-sm">
        {label}
      </span>
      {hint && <span className="-mt-1 text-xs leading-normal text-muted-foreground">{hint}</span>}
      <RowLabelId.Provider value={labelId}>
        <RowErrorId.Provider value={error ? errorId : null}>{children}</RowErrorId.Provider>
      </RowLabelId.Provider>
      {error && (
        <span id={errorId} role="alert" className="text-xs leading-normal text-destructive">
          {error}
        </span>
      )}
    </label>
  )
}

export { SectionCard, SectionRow, SectionField }
