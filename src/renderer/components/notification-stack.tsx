import { ArrowUpRight, BellOff } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react'
import {
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useRef,
  useState
} from 'react'
import { EASE_OUT, SPRING_LAYOUT } from '@/lib/ease'
import { useDismiss } from '@/lib/hooks/use-dismiss'
import { isHoveringPointer } from '@/lib/touch'
import { useControllableState } from '@/lib/use-controllable-state'
import { cn } from '@/lib/utils'

/**
 * 通知堆：改编自 beUI 的 notification-stack（MIT，beui.dev/licence）。
 *
 * 收起时只露最新一条，后面的卡片向右下错开一层层叠着；悬停、聚焦或点击
 * 展开成完整列表，底部是条数与动作。动效照搬原版：卡片位置用布局弹簧、
 * 裁切与圆角用 EASE_OUT，底部标签换字时纵向滚过。
 *
 * compact 是给 360px 托盘面板的密度档：内边距、字号和行数收紧，
 * 折叠高度固定，展开时整摞向上生长，不改窗口尺寸。
 */

export type NotificationStackItem = {
  id: string
  title: ReactNode
  description?: ReactNode
  trailing?: ReactNode
}

export type NotificationStackClassNames = {
  stack?: string
  card?: string
  content?: string
  title?: string
  description?: string
  trailing?: string
  footer?: string
  count?: string
  actions?: string
}

export interface NotificationStackProps {
  items: NotificationStackItem[]
  expanded?: boolean
  defaultExpanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
  onViewAll?: () => void
  maxVisible?: number
  collapsedLabel?: string
  expandedLabel?: string
  emptyLabel?: string
  className?: string
  classNames?: NotificationStackClassNames
  /** 窄容器密度档：更小的内边距与字号，折叠时描述只占一行 */
  compact?: boolean
  /** 每条卡片底部的操作区；传了以后整摞改用 div，避免按钮套按钮 */
  renderActions?: (item: NotificationStackItem) => ReactNode
  /** 点击卡片正文（操作区之外），例如标记完成 */
  onItemActivate?: (item: NotificationStackItem) => void
  /** 弹幕浮层这类由命中区驱动展开的场景，关掉组件自带的悬停展开 */
  hoverExpand?: boolean
  /** 与普通卡片混排时，展开的内容也参与布局。 */
  inFlow?: boolean
}

const STACK_PEEK = 8
const STACK_INSET = 12

function CardContent({
  item,
  compact,
  clamp,
  classNames
}: {
  item: NotificationStackItem
  compact: boolean
  clamp: boolean
  classNames?: NotificationStackClassNames
}): React.JSX.Element {
  return (
    <span className={cn('flex min-w-0 flex-col', compact ? 'gap-0.5 py-1.5' : 'gap-1.5 py-4', classNames?.content)}>
      <span className="flex min-w-0 items-start justify-between gap-3">
        <span
          className={cn(
            'min-w-0 font-medium leading-snug',
            compact ? 'line-clamp-1 text-ui' : 'text-sm',
            classNames?.title
          )}
        >
          {item.title}
        </span>
        {item.trailing ? (
          <span className={cn('shrink-0', compact ? 'text-micro' : 'text-xs', classNames?.trailing)}>
            {item.trailing}
          </span>
        ) : null}
      </span>
      {item.description ? (
        <span
          className={cn(
            'text-muted-foreground',
            compact ? 'text-note leading-snug' : 'text-xs leading-relaxed',
            compact && (clamp ? 'line-clamp-1' : 'line-clamp-2'),
            classNames?.description
          )}
        >
          {item.description}
        </span>
      ) : null}
    </span>
  )
}

/** 底部标签的纵向滚字；原版用 ActionSwapText 的 roll，这里只换文案不引整套组件 */
function StackLabel({
  expanded,
  collapsedLabel,
  expandedLabel
}: {
  expanded: boolean
  collapsedLabel: string
  expandedLabel: string
}): React.JSX.Element {
  const reduce = useReducedMotion()
  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.span
        key={expanded ? 'expanded' : 'collapsed'}
        initial={reduce ? false : { y: 6, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={reduce ? { opacity: 0 } : { y: -6, opacity: 0 }}
        transition={{ duration: reduce ? 0 : 0.16, ease: EASE_OUT }}
        className="inline-flex items-center gap-1"
      >
        {expanded ? (
          <>
            {expandedLabel}
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </>
        ) : (
          collapsedLabel
        )}
      </motion.span>
    </AnimatePresence>
  )
}

export function NotificationStack({
  items,
  expanded,
  defaultExpanded = false,
  onExpandedChange,
  onViewAll,
  maxVisible = 3,
  collapsedLabel = 'Notifications',
  expandedLabel = 'View all',
  emptyLabel = 'All caught up',
  className,
  classNames,
  compact = false,
  renderActions,
  onItemActivate,
  hoverExpand = true,
  inFlow = false
}: NotificationStackProps): React.JSX.Element {
  const reduce = useReducedMotion()
  const hasFocus = useRef(false)
  const rootRef = useRef<HTMLElement | null>(null)
  const interactive = Boolean(renderActions || onItemActivate)
  // 记录最近一次按下时的展开态与指针类型：触摸的第一次点击要展开，
  // 鼠标在悬停时已经展开，再点就落到“查看全部”
  const tap = useRef<{ state: boolean; pointerType: string } | null>(null)
  const [isExpanded, setIsExpanded] = useControllableState(expanded, defaultExpanded, onExpandedChange)
  // 触摸/笔展开后没有“指针离开”可等，靠点击外部收起
  const [tapExpanded, setTapExpanded] = useState(false)

  const collapse = useCallback(() => {
    setTapExpanded(false)
    setIsExpanded(false)
  }, [setIsExpanded])

  // 带操作区的常驻栈不受“点外部收起”影响；它由外部展开或自身卡片操作驱动
  useDismiss(!interactive && tapExpanded && isExpanded, collapse, rootRef, { behavior: 'consume' })

  const visibleItems = items.slice(0, Math.max(1, maxVisible))
  const primaryItem = visibleItems[0]
  const transition: Transition = reduce ? { duration: 0 } : SPRING_LAYOUT
  const cardTransition: Transition = reduce ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }
  const backgroundTransition: Transition = reduce ? { duration: 0 } : { duration: 0.26, ease: EASE_OUT }

  if (!primaryItem) {
    return (
      <div
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-3xl bg-muted/70 font-medium text-muted-foreground',
          compact ? 'max-w-none px-4 py-5 text-note' : 'max-w-[22rem] px-5 py-8 text-sm',
          className
        )}
      >
        <BellOff className="size-4" aria-hidden="true" />
        {emptyLabel}
      </div>
    )
  }

  const handleBlur = (event: FocusEvent<HTMLElement>): void => {
    if (event.currentTarget.contains(event.relatedTarget)) return
    hasFocus.current = false
    collapse()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    // 键盘按下不是一次触摸；清掉未完成的 tap，避免把它当成点击展开
    tap.current = null
    if (event.key !== 'Escape') return
    event.preventDefault()
    collapse()
  }

  const handleClick = (): void => {
    const gesture = tap.current
    tap.current = null
    // 读手势按下时的展开态：浏览器会在按下时先把按钮聚焦并展开，
    // 若读当前值，第一次触摸会直接跳到“查看全部”
    const wasExpanded = gesture ? gesture.state : isExpanded

    if (!wasExpanded) {
      setIsExpanded(true)
      if (gesture && gesture.pointerType !== 'mouse') setTapExpanded(true)
      return
    }

    if (onViewAll) {
      onViewAll()
      return
    }

    collapse()
  }

  const rootClass = cn(
    'relative z-10 block w-full rounded-3xl text-left text-foreground outline-none',
    'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    interactive ? 'cursor-default' : 'cursor-pointer',
    compact ? 'max-w-none' : 'max-w-[22rem]',
    className
  )

  const stackBody = (
    <>
      {/* 看不见的首卡只负责撑出折叠态的高度，真正的内容都在下面的绝对层里 */}
      {!inFlow && (
        <span aria-hidden="true" className={cn('invisible block', compact ? 'p-1.5' : 'p-3')}>
          <span className="block">
            <span className={cn('block rounded-2xl border border-transparent px-4', compact && 'px-3', classNames?.card)}>
              <CardContent item={primaryItem} compact={compact} clamp classNames={classNames} />
              {interactive && renderActions ? (
                <span className={cn('mt-1 block border-t border-border/60 pt-1.5 pb-2', classNames?.actions)}>
                  {renderActions(primaryItem)}
                </span>
              ) : null}
            </span>
          </span>
          <span className={cn('block', compact ? 'mt-0.5 h-6' : 'mt-2 h-9')} />
        </span>
      )}

      <span className={cn('block', !inFlow && 'absolute inset-x-0 bottom-0', compact ? 'p-1.5' : 'p-3')}>
        <motion.span
          aria-hidden="true"
          layout
          initial={false}
          transition={backgroundTransition}
          className="absolute inset-0 rounded-3xl bg-muted"
        />
        <span
          className={cn(
            'relative z-10 grid gap-1',
            !isExpanded && 'pb-2',
            classNames?.stack
          )}
        >
          {visibleItems.map((item, index) => {
            const isPrimary = index === 0

            return (
              <motion.span
                key={item.id}
                layout="position"
                /* 新卡片淡入并轻轻上浮 8px（200ms）；已有卡片不会重播，因为只在挂载时跑一次 initial */
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{
                  y: isExpanded ? 0 : index * STACK_PEEK,
                  opacity: 1,
                  clipPath: isExpanded
                    ? 'inset(0px 0px round 16px)'
                    : `inset(0px ${index * STACK_INSET}px round 16px)`
                }}
                transition={cardTransition}
                className={cn(
                  'block rounded-2xl border border-border/60 bg-background px-4',
                  compact && 'px-3',
                  classNames?.card
                )}
                style={{
                  zIndex: visibleItems.length - index,
                  gridColumn: 1,
                  gridRow: isExpanded ? index + 1 : 1
                }}
              >
                <span className={cn('block', !isPrimary && !isExpanded && 'invisible')}>
                  {interactive ? (
                    <button
                      type="button"
                      className="block w-full cursor-pointer text-left outline-none"
                      onClick={(event) => {
                        event.stopPropagation()
                        onItemActivate?.(item)
                      }}
                      title={onItemActivate ? '点击完成提醒' : undefined}
                    >
                      <CardContent
                        item={item}
                        compact={compact}
                        clamp={compact && !isExpanded}
                        classNames={classNames}
                      />
                    </button>
                  ) : (
                    <CardContent
                      item={item}
                      compact={compact}
                      clamp={compact && !isExpanded}
                      classNames={classNames}
                    />
                  )}
                  {interactive && renderActions ? (
                    <span className={cn('mt-1 block border-t border-border/60 pt-1.5 pb-2', classNames?.actions)}>
                      {renderActions(item)}
                    </span>
                  ) : null}
                </span>
              </motion.span>
            )
          })}
        </span>

        <motion.span
          layout="position"
          transition={transition}
          className={cn(
            'relative z-10 flex items-center gap-2 px-1',
            compact ? 'mt-0.5 min-h-6' : 'mt-2 min-h-9',
            classNames?.footer
          )}
        >
          <span
            className={cn(
              'grid shrink-0 place-items-center rounded-full bg-orange-600 font-medium text-white shadow-[inset_0_1px_2px_rgb(0_0_0/0.2),inset_0_-1px_0_rgb(255_255_255/0.16)] dark:bg-orange-500',
              compact ? 'size-6 text-note' : 'size-7 text-xs',
              classNames?.count
            )}
          >
            {items.length}
          </span>
          <span className={cn('flex items-center font-medium', compact ? 'text-ui' : 'text-sm')}>
            {interactive ? (
              collapsedLabel
            ) : (
              <StackLabel expanded={isExpanded} collapsedLabel={collapsedLabel} expandedLabel={expandedLabel} />
            )}
          </span>
        </motion.span>
      </span>
    </>
  )

  if (interactive) {
    return (
      <motion.div
        ref={(el) => {
          rootRef.current = el
        }}
        role="group"
        aria-label={`${items.length} 条提醒`}
        aria-expanded={isExpanded}
        tabIndex={0}
        onFocus={() => {
          hasFocus.current = true
          setIsExpanded(true)
        }}
        onBlur={handleBlur}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'Escape') {
            event.preventDefault()
            collapse()
            return
          }
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            setIsExpanded(!isExpanded)
          }
        }}
        onPointerEnter={hoverExpand ? (event) => {
          if (isHoveringPointer(event)) setIsExpanded(true)
        } : undefined}
        onPointerLeave={hoverExpand ? (event) => {
          if (event.pointerType === 'touch') return
          if (!hasFocus.current) collapse()
        } : undefined}
        className={rootClass}
      >
        {stackBody}
      </motion.div>
    )
  }

  return (
    <motion.button
      ref={(el) => {
        rootRef.current = el
      }}
      type="button"
      initial={false}
      aria-expanded={isExpanded}
      aria-label={
        isExpanded
          ? `${items.length} 条最近提醒，${expandedLabel}`
          : `${items.length} 条最近提醒，展开查看`
      }
      onPointerEnter={(event: PointerEvent<HTMLButtonElement>) => {
        if (isHoveringPointer(event)) setIsExpanded(true)
      }}
      onPointerLeave={(event: PointerEvent<HTMLButtonElement>) => {
        // 触摸抬起也会产生 leave，不能让它把刚点开的堆收回去
        if (event.pointerType === 'touch') return
        if (!hasFocus.current) collapse()
      }}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        tap.current = { state: isExpanded, pointerType: event.pointerType }
      }}
      onPointerCancel={() => {
        tap.current = null
      }}
      onFocus={() => {
        hasFocus.current = true
        setIsExpanded(true)
      }}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onClick={handleClick}
      className={rootClass}
    >
      {stackBody}
    </motion.button>
  )
}
