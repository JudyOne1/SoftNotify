import { useId, type ReactNode } from 'react'
import { RowErrorId, RowLabelId } from '@/components/row-label'
import { HelpTip } from '@/components/help-tip'
import { cn } from '@/lib/utils'

/**
 * 全站唯一的「分组卡片 + 设置行」原语：设置页与编辑面板共用同一套表面、
 * 行高、说明字号与控件槽，避免同一个应用里出现两种密度。
 */
function SectionCard({
  title,
  hint,
  help,
  icon,
  children,
  className
}: {
  title: string
  hint?: string
  /** 标题旁的小问号说明（悬停/聚焦可见），收纳不常驻的详细规则 */
  help?: string
  /** 标题左侧的小图标：给每张卡一个视觉锚点，页面不再是一堆同款标题 */
  icon?: ReactNode
  children: ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <section className={cn('mb-4 overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]', className)}>
      <div className="border-b border-border px-4 py-2.5">
        <div className="flex items-center gap-2">
          {icon && (
            <span aria-hidden="true" className="flex size-5 flex-none items-center justify-center rounded-md bg-primary/12 text-primary [&_svg]:size-3">
              {icon}
            </span>
          )}
          <h2 className="text-sm font-semibold">{title}</h2>
          {help && <HelpTip label={title} text={help} />}
        </div>
        {hint && <p className={cn('mt-0.5 text-xs leading-normal text-muted-foreground', icon && 'pl-7')}>{hint}</p>}
      </div>
      <div className="divide-y divide-border px-4">{children}</div>
    </section>
  )
}

function SectionRow({
  label,
  hint,
  help,
  error,
  children,
  wide,
  className
}: {
  label: string
  hint?: string
  /** 标签旁的小问号说明（悬停/聚焦可见）；保留动态状态说明用 hint，静态细节收到这里 */
  help?: string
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
      className={cn(
        'flex min-h-[52px] items-center justify-between gap-x-5 py-2.5 text-sm',
        wide && 'flex-col items-stretch',
        className
      )}
    >
      <div className={cn('min-w-0', wide ? 'w-full' : 'flex-1')}>
        <div id={labelId} className="flex items-center gap-1">
          <span>{label}</span>
          {help && <HelpTip label={label} text={help} />}
        </div>
        {hint && <p className="mt-0.5 text-xs leading-normal text-muted-foreground">{hint}</p>}
        {error && (
          <p id={errorId} role="alert" className="mt-0.5 text-xs leading-normal text-destructive">
            {error}
          </p>
        )}
      </div>
      {/* 控件统一靠右：标签区可以收缩换行，但不把控件/下拉挤到下一行；
          这样所有设置行在窄窗里也是同一种「左标签、右控件」排布。 */}
      <RowLabelId.Provider value={labelId}>
        <RowErrorId.Provider value={error ? errorId : null}>
          <div className={cn(
            'flex flex-none items-center justify-end gap-2',
            wide ? 'w-full min-w-0 flex-wrap' : undefined
          )}>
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
  help,
  error,
  children
}: {
  label: string
  hint?: string
  help?: string
  error?: string
  children: ReactNode
}): React.JSX.Element {
  const labelId = useId()
  const errorId = useId()
  return (
    <label data-setting={label} className="flex flex-col gap-1.5 py-2.5">
      <span id={labelId} className="flex items-center gap-1.5 text-sm">
        <span>{label}</span>
        {help && <HelpTip label={label} text={help} />}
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
