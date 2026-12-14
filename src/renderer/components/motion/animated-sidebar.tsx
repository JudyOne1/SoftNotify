import {
  AnimatePresence,
  motion,
  useReducedMotion
} from 'motion/react'
import {
  Children,
  createContext,
  useContext,
  useId,
  type ReactNode
} from 'react'
import { ChevronDown } from 'lucide-react'
import { EASE_OUT, SPRING_LAYOUT } from '@/lib/ease'
import { cn } from '@/lib/utils'

/** 桌面版侧栏：只保留我们需要的折叠/子菜单/活动项动效，不搬移动抽屉。 */
export const SIDEBAR_WIDTH = 184
export const SIDEBAR_COLLAPSED_WIDTH = 64

const PANEL_TRANSITION = { duration: 0.28, ease: EASE_OUT } as const
const SIDEBAR_MORPH = { type: 'spring', stiffness: 380, damping: 35, mass: 0.75 } as const
const LABEL_ENTER = { duration: 0.18, delay: 0.06, ease: EASE_OUT } as const
const LABEL_EXIT = { duration: 0.1, ease: EASE_OUT } as const

interface AnimatedSidebarContextValue {
  open: boolean
  reduce: boolean
  layoutId: string
}

const AnimatedSidebarContext = createContext<AnimatedSidebarContextValue | null>(null)

function useAnimatedSidebar(): AnimatedSidebarContextValue {
  const context = useContext(AnimatedSidebarContext)
  if (!context) throw new Error('AnimatedSidebar parts must be used inside AnimatedSidebarProvider')
  return context
}

export function AnimatedSidebarProvider({
  open,
  children
}: {
  open: boolean
  children: ReactNode
}): React.JSX.Element {
  const reduce = useReducedMotion() ?? false
  const layoutId = `${useId()}-active`

  return (
    <AnimatedSidebarContext.Provider value={{ open, reduce, layoutId }}>
      {children}
    </AnimatedSidebarContext.Provider>
  )
}

export function AnimatedSidebar({
  children,
  className
}: {
  children: ReactNode
  className?: string
}): React.JSX.Element {
  const { open, reduce } = useAnimatedSidebar()
  return (
    <motion.aside
      initial={false}
      aria-label="侧栏"
      data-state={open ? 'expanded' : 'collapsed'}
      animate={{ width: open ? SIDEBAR_WIDTH : SIDEBAR_COLLAPSED_WIDTH }}
      transition={reduce ? { duration: 0 } : SIDEBAR_MORPH}
      className={cn('relative flex h-full min-h-0 shrink-0 flex-col', className)}
    >
      <div className="sidebar-surface flex h-full min-h-0 w-full flex-col border-r border-border bg-card/40">
        {children}
      </div>
    </motion.aside>
  )
}

export function AnimatedSidebarHeader({ children, className }: { children: ReactNode; className?: string }): React.JSX.Element {
  return <div data-slot="sidebar-header" className={cn('flex shrink-0 flex-col gap-2 px-2.5 py-2.5', className)}>{children}</div>
}

export function AnimatedSidebarContent({ children, className }: { children: ReactNode; className?: string }): React.JSX.Element {
  return (
    <div
      data-slot="sidebar-content"
      className={cn('flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-2', className)}
    >
      {children}
    </div>
  )
}

export function AnimatedSidebarFooter({ children, className }: { children: ReactNode; className?: string }): React.JSX.Element {
  return <div data-slot="sidebar-footer" className={cn('shrink-0 border-t border-border px-2.5 py-2.5', className)}>{children}</div>
}

export function AnimatedSidebarMenu({ children }: { children: ReactNode }): React.JSX.Element {
  return <ul data-slot="sidebar-menu" className="m-0 flex w-full min-w-0 list-none flex-col gap-0.5 p-0">{children}</ul>
}

export function AnimatedSidebarGroup({
  icon,
  label,
  active = false,
  expanded = false,
  single = false,
  tourId,
  onSelect,
  children
}: {
  icon: ReactNode
  label: string
  active?: boolean
  expanded?: boolean
  single?: boolean
  /** 新手引导要指的位置；写进 data-tour */
  tourId?: string
  onSelect: () => void
  children: ReactNode
}): React.JSX.Element {
  const { open, reduce } = useAnimatedSidebar()
  const collapsed = !open
  return (
    <li data-slot="sidebar-group" className="relative min-w-0">
      <button
        type="button"
        data-tour={tourId}
        onClick={onSelect}
        aria-expanded={collapsed || single ? undefined : expanded}
        aria-current={single && active ? 'page' : undefined}
        aria-label={collapsed ? label : undefined}
        title={collapsed ? label : undefined}
        className={cn(
          'group/menu flex h-8 w-full min-w-0 cursor-pointer items-center overflow-hidden rounded-lg text-left text-ui outline-none transition-colors',
          'focus-visible:bg-accent/70 focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
          collapsed ? 'justify-center gap-0 px-0' : 'gap-2.5 px-2.5',
          active ? 'text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'flex size-6 flex-none items-center justify-center rounded-md transition-colors',
            active ? 'bg-primary/15 text-primary' : 'bg-muted/70 text-muted-foreground'
          )}
        >
          {icon}
        </span>
        <motion.span
          initial={false}
          animate={{ opacity: collapsed ? 0 : 1, x: collapsed ? -4 : 0 }}
          transition={reduce ? { duration: 0 } : collapsed ? LABEL_EXIT : LABEL_ENTER}
          aria-hidden={collapsed}
          className={cn(collapsed ? 'pointer-events-none w-0 flex-none overflow-hidden' : 'min-w-0 flex-1 truncate')}
        >
          {label}
        </motion.span>
        {!collapsed && !single && (
          <motion.span
            aria-hidden="true"
            initial={false}
            animate={{ rotate: expanded ? 0 : -90 }}
            transition={reduce ? { duration: 0 } : PANEL_TRANSITION}
            className="grid size-4 flex-none place-items-center text-muted-foreground"
          >
            <ChevronDown className="size-3.5" />
          </motion.span>
        )}
      </button>
      {!single && <AnimatedSidebarMenuSub open={expanded}>{children}</AnimatedSidebarMenuSub>}
    </li>
  )
}

function AnimatedSidebarMenuSub({ open, children }: { open: boolean; children: ReactNode }): React.JSX.Element {
  const { open: sidebarOpen, reduce } = useAnimatedSidebar()
  const items = Children.toArray(children)
  return (
    <AnimatePresence initial={false}>
      {open && sidebarOpen && (
        <motion.ul
          initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={reduce ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
          // 退场期间还留在 DOM 里，别让它挡住下面刚露出来的分组按钮
          exit={reduce ? { opacity: 0, pointerEvents: 'none' } : { height: 0, opacity: 0, pointerEvents: 'none' }}
          transition={reduce ? { duration: 0.12 } : { duration: 0.2, ease: EASE_OUT }}
          className="m-0 mt-0.5 ml-4 flex list-none flex-col gap-px overflow-hidden border-l border-border p-0 pl-2"
        >
          {items.map((child, index) => (
            <motion.li
              key={(child as React.ReactElement).key ?? index}
              initial={reduce ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduce ? { duration: 0 } : { duration: 0.18, delay: index * 0.012, ease: EASE_OUT }}
              className="min-w-0 list-none"
            >
              {child}
            </motion.li>
          ))}
        </motion.ul>
      )}
    </AnimatePresence>
  )
}

export function AnimatedSidebarMenuSubButton({
  active = false,
  onClick,
  children
}: {
  active?: boolean
  onClick: () => void
  children: ReactNode
}): React.JSX.Element {
  const { reduce, layoutId } = useAnimatedSidebar()
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex h-[29px] [@media(max-height:665px)]:h-[26px] w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs outline-none transition-colors',
        'focus-visible:bg-accent/70 focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
        active ? 'font-medium text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
      )}
    >
      {active && (
        <motion.span
          aria-hidden="true"
          layoutId={layoutId}
          transition={reduce ? { duration: 0 } : SPRING_LAYOUT}
          className="nav-active-surface pointer-events-none absolute inset-0 rounded-md before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-primary"
        />
      )}
      <span
        aria-hidden="true"
        className={cn('relative z-10 size-1 flex-none rounded-full', active ? 'bg-primary' : 'bg-current opacity-60')}
      />
      <span className="relative z-10 min-w-0 flex-1 truncate">{children}</span>
    </button>
  )
}
