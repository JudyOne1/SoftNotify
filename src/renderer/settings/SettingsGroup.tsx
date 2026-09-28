import { useId, type JSX, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { RowLabelId, RowErrorId } from '@/components/row-label'

function SectionTitle({ title, hint }: { title: string; hint?: string }): JSX.Element {
  return (
    <div className="mb-5">
      <h1 className="text-xl font-semibold">{title}</h1>
      {hint && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

function SettingsGroup({
  title,
  hint,
  children,
  className
}: {
  title: string
  hint?: string
  children: ReactNode
  className?: string
}): JSX.Element {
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

function SettingsRow({
  label,
  hint,
  error,
  children,
  className
}: {
  label: string
  hint?: string
  /** 行内校验错误；会用 role=alert 播报并作为行内控件的 aria-describedby */
  error?: string
  children: ReactNode
  className?: string
}): JSX.Element {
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
      {/* 槽位按内容取宽，不再写死 208px：一个 44px 的开关不该占掉半行，
          省下来的宽度全部还给标签和说明，长说明因此从折 4 行变成折 2 行。
          上限 14rem（224px）刚好够「选择器 + 试听」并排一行；
          再宽就在槽内换行，标签因此永远不比改造前更窄。 */}
      <RowLabelId.Provider value={labelId}>
        <RowErrorId.Provider value={error ? errorId : null}>
          <div className="flex max-w-56 shrink-0 flex-wrap items-center justify-end gap-2">{children}</div>
        </RowErrorId.Provider>
      </RowLabelId.Provider>
    </div>
  )
}

export { SectionTitle, SettingsGroup, SettingsRow }
