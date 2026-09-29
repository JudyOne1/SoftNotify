import { useId } from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { Disclosure } from '@/components/disclosure'
import { cn } from '@/lib/utils'

export type AccordionEntry = {
  id: string
  title: string
  icon: LucideIcon
  /** 展开后的正文，可以是文字加一个按钮 */
  body: React.ReactNode
}

/** 卡片末端的圆角：比界面的 rounded-lg 大一点，脱开的那张卡要读得出是独立一张 */
const RADIUS = 14

/**
 * 一次只展开一项的折叠列表。改编自 beUI 的 Bouncy Accordion（MIT，beui.dev/licence）。
 *
 * 原版让「展开的那张卡」从整叠里脱开：上下各让出 12px 缝、四角弹成圆角，
 * 相邻两项贴着它的那一角同时收回方角。它用 motion 的 spring 播这段，
 * 这里换成一条带回弹的 cubic-bezier，高度复用 Disclosure 的实测高度 ——
 * 为一页欢迎页再引一个动画库不值。
 */
export function BouncyAccordion({
  entries,
  value,
  onValueChange,
  className
}: {
  entries: AccordionEntry[]
  /** 当前展开项的 id；null 表示全收起 */
  value: string | null
  onValueChange: (next: string | null) => void
  className?: string
}): React.JSX.Element {
  const baseId = useId()
  const active = entries.findIndex((e) => e.id === value)

  return (
    <div className={cn('wacc overflow-hidden rounded-[14px] shadow-[var(--neu-raised-sm)]', className)}>
      {entries.map((entry, index) => {
        const open = index === active
        const prevOpen = active === index - 1
        const nextOpen = active === index + 1
        // 与上一行之间让出缝的两种情况：自己就是展开的那行，或者上一行是
        const gap = index > 0 && (open || prevOpen)
        const Icon = entry.icon
        const triggerId = `${baseId}-${entry.id}-trigger`
        const contentId = `${baseId}-${entry.id}-content`
        return (
          <div
            key={entry.id}
            data-state={open ? 'open' : 'closed'}
            className="wacc-row overflow-hidden bg-card"
            style={{
              marginTop: gap ? 12 : 0,
              borderTopLeftRadius: open || index === 0 || prevOpen ? RADIUS : 0,
              borderTopRightRadius: open || index === 0 || prevOpen ? RADIUS : 0,
              borderBottomLeftRadius: open || index === entries.length - 1 || nextOpen ? RADIUS : 0,
              borderBottomRightRadius: open || index === entries.length - 1 || nextOpen ? RADIUS : 0
            }}
          >
            {/* 贴成一张时才画分隔线；让出缝的两行之间本来就有 12px 空档 */}
            {index > 0 && !gap && <div className="h-px bg-border" />}
            <button
              type="button"
              id={triggerId}
              aria-expanded={open}
              aria-controls={contentId}
              onClick={() => onValueChange(open ? null : entry.id)}
              className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 text-left outline-none transition-colors duration-[var(--dur-quick)] ease-[var(--ease-signature)] hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
            >
              <span className="grid size-7 flex-none place-items-center text-muted-foreground" aria-hidden>
                <Icon className="size-[15px]" />
              </span>
              <span className="min-w-0 flex-1 truncate text-ui font-medium">{entry.title}</span>
              <span className={cn('wacc-chevron grid size-5 flex-none place-items-center text-muted-foreground', open && 'wacc-chevron-open')}>
                <ChevronDown className="size-3.5" />
              </span>
            </button>
            <div id={contentId} role="region" aria-labelledby={triggerId}>
              <Disclosure open={open} className="wacc-panel">
                <div data-open={open} className="wacc-desc px-4 pb-3.5 text-note leading-relaxed text-muted-foreground">
                  {entry.body}
                </div>
              </Disclosure>
            </div>
          </div>
        )
      })}
    </div>
  )
}
