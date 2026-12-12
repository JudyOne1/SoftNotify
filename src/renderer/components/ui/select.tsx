import { Check, ChevronDown } from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { useRowLabelId } from '@/components/row-label'
import { cn } from '@/lib/utils'

/**
 * 下拉选择：改编自 beUI 的 motion Select（MIT，beui.dev/licence）。
 *
 * 原版用 motion 的 spring 播这几段，这里换成等价时长的 CSS 曲线，不为此引一个
 * 动画库。时序照搬：
 *   面板高度 0 → 实测值 420ms（收起 260ms、延后 140ms）
 *   贴合的那条边两边同时是直角，然后各自长出圆角、让出 8px 缝
 *     （圆角 300ms 延后 140ms；缝隙 600ms 延后 120ms、带回弹）
 *   列表项逐个进场：整批延后 50ms，每项再隔 35ms，270ms + 3px 模糊收清
 *   箭头转 180°
 *
 * 面板常驻 DOM（收起只是高度归零 + inert），所以高度能连着播而不是凭空出现。
 * 这也是标签注册表必须一直活着的原因：否则面板一收起，触发器就会掉回占位文案。
 */

type Placement = 'bottom' | 'top'

type SelectCtx = {
  value: string | undefined
  open: boolean
  setOpen: (next: boolean) => void
  select: (next: string) => void
  register: (value: string, label: string) => void
  unregister: (value: string) => void
  labelFor: (value: string | undefined) => string | undefined
  triggerId: string
  listId: string
  disabled: boolean
  placement: Placement
  setPlacement: (next: Placement) => void
}

const Ctx = createContext<SelectCtx | null>(null)

function useSelect(which: string): SelectCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error(`${which} 必须放在 <Select> 里面`)
  return ctx
}

export interface SelectProps {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  disabled?: boolean
  className?: string
  children: ReactNode
}

export function Select({ value, defaultValue, onValueChange, disabled = false, className, children }: SelectProps): React.JSX.Element {
  const baseId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [internalOpen, setInternalOpen] = useState(false)
  const [internal, setInternal] = useState(defaultValue)
  const [labels, setLabels] = useState<Map<string, string>>(new Map())
  const [placement, setPlacement] = useState<Placement>('bottom')
  const controlled = value !== undefined
  const current = controlled ? value : internal

  const setOpen = useCallback(
    (next: boolean) => {
      setInternalOpen(next)
      // 收起后把焦点还给触发器，键盘用户才接得上；列表里的项是 tabIndex=-1 的
      if (!next) document.getElementById(`${baseId}-trigger`)?.focus()
    },
    [baseId]
  )

  const select = useCallback(
    (next: string) => {
      if (!controlled) setInternal(next)
      onValueChange?.(next)
      setOpen(false)
    },
    [controlled, onValueChange, setOpen]
  )

  const register = useCallback((v: string, label: string) => {
    setLabels((m) => (m.get(v) === label ? m : new Map(m).set(v, label)))
  }, [])
  const unregister = useCallback((v: string) => {
    setLabels((m) => {
      if (!m.has(v)) return m
      const next = new Map(m)
      next.delete(v)
      return next
    })
  }, [])

  useEffect(() => {
    if (!internalOpen) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onPointer = (event: PointerEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [internalOpen, setOpen])

  const ctx = useMemo<SelectCtx>(
    () => ({
      value: current,
      open: internalOpen,
      setOpen,
      select,
      register,
      unregister,
      labelFor: (v) => (v === undefined ? undefined : labels.get(v)),
      triggerId: `${baseId}-trigger`,
      listId: `${baseId}-list`,
      disabled,
      placement,
      setPlacement
    }),
    [current, internalOpen, setOpen, select, register, unregister, labels, baseId, disabled, placement]
  )

  return (
    <Ctx.Provider value={ctx}>
      <div ref={rootRef} className={cn('sel-root relative inline-flex w-fit max-w-full', className)}>
        {children}
      </div>
    </Ctx.Provider>
  )
}

export function SelectTrigger({
  className,
  children,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  ...props
}: React.ComponentProps<'button'>): React.JSX.Element {
  const ctx = useSelect('SelectTrigger')
  const rowLabelId = useRowLabelId()
  const labelledBy = ariaLabel ? undefined : (ariaLabelledBy ?? rowLabelId)
  return (
    <button
      type="button"
      id={ctx.triggerId}
      disabled={ctx.disabled}
      aria-label={ariaLabel}
      aria-labelledby={labelledBy}
      aria-haspopup="listbox"
      aria-expanded={ctx.open}
      aria-controls={ctx.listId}
      data-state={ctx.open ? 'open' : 'closed'}
      onClick={() => ctx.setOpen(!ctx.open)}
      className={cn(
        'sel-trigger flex h-9 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md bg-transparent px-3 text-sm whitespace-nowrap text-foreground shadow-[var(--neu-raised-sm)] transition-shadow hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      {children}
      <ChevronDown
        aria-hidden
        data-open={ctx.open}
        className="size-4 flex-none text-muted-foreground transition-transform duration-[var(--dur-standard)] ease-[var(--ease-spring)] data-[open=true]:rotate-180"
      />
    </button>
  )
}

export function SelectValue({ placeholder, className }: { placeholder?: string; className?: string }): React.JSX.Element {
  const ctx = useSelect('SelectValue')
  const label = ctx.labelFor(ctx.value)
  return <span className={cn('min-w-0 flex-1 truncate text-left', label ? 'text-foreground' : 'text-muted-foreground', className)}>{label ?? placeholder}</span>
}

export function SelectContent({ className, children }: { className?: string; children: ReactNode }): React.JSX.Element {
  const ctx = useSelect('SelectContent')
  const rootRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  /** 选定那一侧还剩多少空间：面板比它高就限高、列表自己滚 */
  const [room, setRoom] = useState(0)
  /** 收起方向的两拍（内容化掉、触发器重新压平）只在"开过之后"才该播，
      否则首屏每个收起的面板都会先演一遍退场 */
  const [visited, setVisited] = useState(false)

  useEffect(() => {
    if (ctx.open) setVisited(true)
  }, [ctx.open])

  useLayoutEffect(() => {
    const node = innerRef.current
    if (!node) return
    const measure = (): void => setHeight(node.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  // 朝哪边开：面板是 absolute 在触发器下面的，滚不动的容器（弹层、抽屉）会把超出的一截裁掉，
  // 所以能用的空间要按最近的滚动容器算，而不是按整个窗口算。
  // 两边都塞不下时不硬撑：把内层限高到这一侧剩下的空间，列表自己滚。
  useLayoutEffect(() => {
    if (!ctx.open) return
    const trigger = document.getElementById(ctx.triggerId)
    if (!trigger || !height) return
    const rect = trigger.getBoundingClientRect()
    let top = 0
    let bottom = window.innerHeight
    let node: HTMLElement | null = rootRef.current?.parentElement ?? null
    while (node && node !== document.body) {
      if (['auto', 'scroll'].includes(getComputedStyle(node).overflowY)) {
        const box = node.getBoundingClientRect()
        top = Math.max(top, box.top)
        bottom = Math.min(bottom, box.bottom)
      }
      node = node.parentElement
    }
    const below = bottom - rect.bottom
    const above = rect.top - top
    const goTop = below < height + 24 && above > below
    ctx.setPlacement(goTop ? 'top' : 'bottom')
    setRoom(Math.max(120, (goTop ? above : below) - 12))
  }, [ctx.open, ctx.triggerId, ctx.setPlacement, height])

  // 卡片为了圆角把 overflow 设成了 hidden，面板会被裁掉一截。展开期间沿祖先链
  // 把这些"只为圆角而裁"的层临时放行，收起再还原。
  // 真正要滚动的容器在这个应用里一律是 overflow-y-auto，不在放行范围内。
  useEffect(() => {
    if (!ctx.open) return
    const restore: Array<() => void> = []
    let next = rootRef.current?.parentElement ?? null
    while (next && next !== document.body) {
      const node = next
      const ov = getComputedStyle(node).overflow
      if (ov === 'hidden' || ov === 'clip') {
        const prev = node.style.overflow
        node.style.overflow = 'visible'
        restore.push(() => {
          node.style.overflow = prev
        })
      }
      next = node.parentElement
    }
    return () => restore.forEach((fn) => fn())
  }, [ctx.open])

  // Tab 走出列表就把面板收起来。
  // 但"焦点跑到触发器上"不算走开：再点一次触发器时，浏览器会先把焦点从列表项
  // 移走，那一刻如果就把它收起，随后的 click 读到的还是"已关闭"，会立刻再展开，
  // 一次点击翻两次状态，看上去就是点不动。
  //
  // WebKit 上还有另一半：Safari 点按钮不把焦点给按钮，焦点会掉到 body，
  // relatedTarget 既不是触发器也拿不到，于是 mousedown 时先收起、click 再展开，
  // 表现同样是"点第二下收不回来"。所以指针按下期间一律不靠 focusout 收面板：
  // 点触发器由 click 自己翻、点选项由 select() 收、点外面有全局 pointerdown，
  // focusout 只负责键盘 Tab 走开这一种。
  useEffect(() => {
    if (!ctx.open) return
    const node = rootRef.current
    let pointerDown = false
    const onPointerDown = (): void => {
      pointerDown = true
    }
    const onPointerUp = (): void => {
      pointerDown = false
    }
    const onBlur = (event: FocusEvent): void => {
      if (pointerDown) return
      const to = event.relatedTarget
      // 再点触发器的那一下由 click 自己负责，这里不能抢
      if (to instanceof HTMLElement && to.id === ctx.triggerId) return
      // 点到面板自己的空白处，焦点掉回 body：不算离开
      if (!(to instanceof Node)) return
      if (to === node || node?.contains(to)) return
      ctx.setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointerup', onPointerUp, true)
    window.addEventListener('pointercancel', onPointerUp, true)
    node?.addEventListener('focusout', onBlur)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointerup', onPointerUp, true)
      window.removeEventListener('pointercancel', onPointerUp, true)
      node?.removeEventListener('focusout', onBlur)
    }
  }, [ctx.open, ctx])

  return (
    <div
      ref={rootRef}
      id={ctx.listId}
      role="listbox"
      aria-labelledby={ctx.triggerId}
      aria-hidden={!ctx.open}
      inert={!ctx.open}
      data-state={ctx.open ? 'open' : 'closed'}
      data-side={ctx.placement}
      data-visited={visited || undefined}
      style={{ height: ctx.open ? height : 0 }}
      className={cn(
        'sel-panel absolute left-0 right-0 z-50 overflow-hidden rounded-md bg-popover text-popover-foreground shadow-[var(--neu-raised)] ring-1 ring-[var(--border)]',
        ctx.placement === 'top' ? 'bottom-full' : 'top-full',
        className
      )}
    >
      <div
        ref={innerRef}
        className="max-h-[70vh] overflow-y-auto p-1"
        style={room ? { maxHeight: Math.min(room, window.innerHeight * 0.7) } : undefined}
      >
        {children}
      </div>
    </div>
  )
}

export function SelectItem({
  value,
  disabled = false,
  className,
  textValue,
  children
}: {
  value: string
  disabled?: boolean
  className?: string
  /** 子节点不是纯字符串时，用它作为触发器回显；否则会回退成内部 value（如 custom） */
  textValue?: string
  children: ReactNode
}): React.JSX.Element {
  const ctx = useSelect('SelectItem')
  const ref = useRef<HTMLButtonElement>(null)
  const selected = ctx.value === value
  const label = textValue ?? (typeof children === 'string' ? children : value)

  useLayoutEffect(() => {
    ctx.register(value, label)
    return () => ctx.unregister(value)
  }, [ctx.register, ctx.unregister, value, label])

  // 展开时把焦点放到选中项上，方向键从它开始走
  useEffect(() => {
    if (ctx.open && selected) ref.current?.focus()
  }, [ctx.open, selected])

  const siblings = (): HTMLButtonElement[] =>
    Array.from(document.querySelectorAll<HTMLButtonElement>(`#${CSS.escape(ctx.listId)} [role=option]:not([disabled])`))

  const move = (delta: number): void => {
    const items = siblings()
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    items[(at + delta + items.length) % items.length]?.focus()
  }

  return (
    <button
      ref={ref}
      type="button"
      role="option"
      aria-selected={selected}
      disabled={disabled}
      data-state={selected ? 'checked' : 'unchecked'}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
          event.preventDefault()
          move(1)
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
          event.preventDefault()
          move(-1)
        } else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault()
          siblings()[event.key === 'Home' ? 0 : -1]?.focus()
        }
      }}
      onClick={() => ctx.select(value)}
      className={cn(
        'sel-item flex w-full cursor-pointer select-none items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm outline-none transition-colors',
        'text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground',
        selected && 'bg-muted text-foreground',
        'disabled:pointer-events-none disabled:opacity-50',
        className
      )}
    >
      {children}
      {selected ? <Check className="size-3.5 flex-none text-primary" aria-hidden /> : <span aria-hidden className="size-3.5 flex-none" />}
    </button>
  )
}
