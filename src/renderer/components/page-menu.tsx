import * as PopoverPrimitive from '@radix-ui/react-popover'
import type { ReactNode } from 'react'
import { Settings, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * 页面自己的设置：页角一个齿轮，点开是几行设置。
 * 给「只有一两条、摊在列表下面反而跟列表抢位置」的项用。
 * 行仍用 SettingsRow —— 设置搜索的索引是从它的 label 抽的，换成别的控件这条就搜不到了。
 */
function PageMenu({ label, children, icon: Icon = Settings, className }: {
  label: string
  children: ReactNode
  icon?: LucideIcon
  /** 齿轮偶尔要跟同一行里的别的控件对齐（如 ml-auto 推到最右） */
  className?: string
}): React.JSX.Element {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} title={label} className={className}>
          <Icon />
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={6}
          className="anim-pop-in z-50 w-80 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-[var(--neu-raised)]"
        >
          {/* 标题与行共用同一层内缩：标题单独挂在外层会比内容凸出来一截。
              内缩放在这层而不是每一行上 —— 行原语本身不带左右内距，漏一次就贴边一次。 */}
          <div className="px-2.5">
            <p className="pt-1 pb-1.5 text-note font-medium text-muted-foreground">{label}</p>
            {children}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

export { PageMenu }
