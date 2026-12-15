import * as PopoverPrimitive from '@radix-ui/react-popover'
import { Check, ChevronDown, Play } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'

export interface GridSelectOption<T extends string> {
  value: T
  label: string
  /** 分段标题：开了 grouped 时按它分成几块，顺序按第一次出现的先后 */
  group?: string
}

/**
 * 选项很多时的单选：下拉改成两列网格。
 *
 * 一行一个的 Select 在 10 项以上会拉出一条很长的面板，眼睛要上下扫两遍才找得到；
 * 两列网格把高度砍掉一半，还能在每一项右侧挂一个只属于它的动作（这里用来试听）。
 */
export function GridSelect<T extends string>({
  value,
  options,
  onValueChange,
  onPreview,
  disabled = false,
  label,
  className,
  columns = 2,
  common,
  grouped = false
}: {
  value: T
  options: Array<GridSelectOption<T>>
  onValueChange: (value: T) => void
  /** 每一项右侧的次要动作；不传就不显示那一列 */
  onPreview?: (value: T) => void
  disabled?: boolean
  label: string
  className?: string
  columns?: 2 | 3
  /** 常用几项排在上面，其余收进「更多」：十几个选项时先给最常见的四个 */
  common?: T[]
  /** 按 option.group 分段渲染：原有的一批和新增的一批分开看 */
  grouped?: boolean
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const current = options.find((option) => option.value === value)
  const commonSet = new Set(common ?? [])
  const head = common ? options.filter((option) => commonSet.has(option.value)) : options
  const tail = common ? options.filter((option) => !commonSet.has(option.value)) : []
  const selectedInTail = tail.some((option) => option.value === value)
  const gridClass = cn('grid gap-1', columns === 3 ? 'grid-cols-3' : 'grid-cols-2')

  const sections = grouped
    ? options.reduce<Array<{ title: string; items: Array<GridSelectOption<T>> }>>((acc, option) => {
        const title = option.group ?? ''
        const last = acc[acc.length - 1]
        if (last && last.title === title) last.items.push(option)
        else acc.push({ title, items: [option] })
        return acc
      }, [])
    : null

  const renderOption = (option: GridSelectOption<T>): React.JSX.Element => {
    const selected = option.value === value
    return (
      <div key={option.value} className="flex min-w-0 items-center rounded-md hover:bg-accent focus-within:bg-accent">
        <button
          type="button"
          role="option"
          aria-selected={selected}
          onClick={() => {
            onValueChange(option.value)
            setOpen(false)
          }}
          className={cn(
            'flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-ui',
            selected ? 'font-medium text-primary' : 'text-foreground'
          )}
        >
          <span className={cn('flex size-3.5 flex-none items-center justify-center', !selected && 'opacity-0')}>
            <Check className="size-3.5" aria-hidden="true" />
          </span>
          <span className="truncate">{option.label}</span>
        </button>
        {onPreview && (
          <button
            type="button"
            onClick={() => onPreview(option.value)}
            aria-label={`试听${option.label}`}
            title={`试听${option.label}`}
            className="mr-1 flex size-6 flex-none cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-background/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <Play className="size-3" aria-hidden="true" />
          </button>
        )}
      </div>
    )
  }

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        // 当前值藏在「更多」里时直接展开，免得用户以为没选中
        if (next) setShowAll(selectedInTail)
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={label}
          className={cn(
            'flex h-9 min-w-32 cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-sm text-foreground shadow-[var(--neu-raised-sm)] transition-shadow hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50',
            className
          )}
        >
          <span className="truncate">{current?.label ?? '未选择'}</span>
          <ChevronDown className="size-4 flex-none text-muted-foreground" aria-hidden="true" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="anim-pop-in z-50 max-h-[var(--radix-popover-content-available-height)] w-[300px] overflow-y-auto rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-[var(--neu-raised)]"
        >
          <div className="flex flex-col gap-1" role="listbox" aria-label={label}>
            {sections
              ? sections.map((section, index) => (
                  <div key={`${section.title}-${index}`}>
                    {section.title && (
                      <div className="px-2 pt-0.5 pb-1 text-note text-muted-foreground">{section.title}</div>
                    )}
                    <div className={gridClass}>{section.items.map(renderOption)}</div>
                  </div>
                ))
              : (
                  <>
                    <div className={gridClass}>{head.map(renderOption)}</div>
                    {showAll && tail.length > 0 && <div className={gridClass}>{tail.map(renderOption)}</div>}
                  </>
                )}
          </div>
          {!sections && tail.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="mt-1 flex w-full cursor-pointer items-center justify-center gap-1 rounded-md py-1.5 text-note text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              {showAll ? '收起' : `更多 ${tail.length} 项`}
              <ChevronDown className={cn('size-3 transition-transform', showAll && 'rotate-180')} aria-hidden="true" />
            </button>
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
