import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bell, BellOff, CheckCircle2, ChevronRight, Clock3, ListChecks, Minus, Pencil, Plus } from 'lucide-react'
import type { TodoItem, VoiceClipChoice } from '@shared/types'
import { Checkbox } from '@/components/ui/checkbox'
import { Disclosure } from '@/components/disclosure'
import { PageMenu } from '@/components/page-menu'
import { EditorRow, EditorSection, EditorSheet, Field } from '@/components/editor-sheet'
import { DatePicker } from '@/components/date-picker'
import { TimeField } from '@/components/time-picker'
import { SettingsSwitch } from '@/components/settings-switch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import PageActions from '@/components/page-actions'
import { CreateMenu, type CreateMenuOption } from '@/components/create-menu'
import SegmentedControl from '@/components/arc/segmented-control/segmented-control'
import { SettingsRow } from './SettingsGroup'
import { VOICE_CLIP_OPTIONS } from '../audio/voice-options'
import { useArrivedIds } from '@/lib/arrived'
import { motionMs } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { newId } from './util'
import { nextTodo, todoReminderAt } from '@shared/todo-core'
import SummaryStrip from '@/components/summary-strip'

const DAY_MS = 86_400_000

const pad = (n: number): string => String(n).padStart(2, '0')

/** 拆成一个时刻的「哪天」与「几点几分」，界面上分两个控件 */
function partsOf(ms: number): { date: string; time: string } {
  const d = new Date(ms)
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
}

function mergeParts(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  return new Date(y || 1970, (m || 1) - 1, d || 1, hh || 0, mm || 0).getTime()
}

/** 事情时刻的说法：今天/明天/后天用中文，再远就写日期 */
function describeDue(ms: number, now: number): string {
  const day = new Date(ms)
  const offset = Math.round(
    (new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
      - new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate()).getTime()) / DAY_MS
  )
  const clock = `${pad(day.getHours())}:${pad(day.getMinutes())}`
  if (offset === 0) return `今天 ${clock}`
  if (offset === 1) return `明天 ${clock}`
  if (offset === 2) return `后天 ${clock}`
  return `${day.getMonth() + 1}月${day.getDate()}日 ${clock}`
}

const GRADES = [
  { value: 'P0', label: 'P0' },
  { value: 'P1', label: 'P1' },
  { value: 'P2', label: 'P2' }
] as const

const GRADE_HINT: Record<string, string> = {
  P0: '重要：弹幕更醒目，并按全局规则联动系统通知',
  P1: '普通：只飘弹幕',
  P2: '不着急：只飘弹幕'
}

const LEADS = [
  { value: '0', label: '到点' },
  { value: '5', label: '5 分' },
  { value: '15', label: '15 分' },
  { value: '30', label: '30 分' },
  { value: '60', label: '1 时' }
] as const

type TodoCreate = 'blank' | 'hour' | 'tomorrow'

/** 勾选动效约 0.6 秒；等它播完再把行移进已完成区 */
const COMPLETION_MS = 620

/** 和提醒/日程共用一套「新建 + 模板」入口，模板按待办的时间语义来。
    预设只回答「几点」，名字与提前量留默认值。第三条原先是「明天上午 9:00」：
    9 点对没有固定作息的人等于凭空冒出来的，还和「一小时后」抢同一类需求，
    改成「明天这个时间」——同一时刻顺延一天，才是「明天再提醒我一次」。 */
const CREATE_OPTIONS: Array<CreateMenuOption<TodoCreate>> = [
  { value: 'blank', label: '空白待办', hint: '落在下一个整点，提前 15 分钟提醒' },
  { value: 'hour', label: '一小时后', hint: '现在 +1 小时，提前 15 分钟提醒' },
  { value: 'tomorrow', label: '明天这个时间', hint: '现在 +24 小时，提前 15 分钟提醒' }
]

interface Props {
  todos: TodoItem[]
  /** 后端上限；到顶时禁用新增，避免新行被静默截掉 */
  limit: number
  keepHistory: boolean
  onChange: (next: TodoItem[]) => Promise<void>
  onKeepHistoryChange: (next: boolean) => void
}

export default function TodosSection({ todos, limit, keepHistory, onChange, onKeepHistoryChange }: Props): React.JSX.Element {
  const [sort, setSort] = useState<'created' | 'priority'>('created')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  /** 新建后还没被改过的草稿：关闭面板时自动丢掉，避免留下「新待办」占位提醒 */
  const [draft, setDraft] = useState<{ id: string; signature: string } | null>(null)
  const arrived = useArrivedIds(todos.map((todo) => todo.id))
  /* 页面可能开着一整天：倒计时/过期状态要自己走，不能停在首次 render 的时刻 */
  const [now, setNow] = useState(() => Date.now())
  const [showCompleted, setShowCompleted] = useState(false)
  const [completingIds, setCompletingIds] = useState<Set<string>>(() => new Set())
  const [flyingId, setFlyingId] = useState<string | null>(null)
  const completionTimers = useRef<Map<string, number>>(new Map())
  const flightQueue = useRef<string[]>([])
  const flightRef = useRef<{ id: string; clone: HTMLElement; animation?: Animation } | null>(null)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => () => {
    for (const timer of completionTimers.current.values()) window.clearTimeout(timer)
    completionTimers.current.clear()
    const flight = flightRef.current
    if (flight) {
      flight.animation?.cancel()
      flight.clone.remove()
      flightRef.current = null
    }
    flightQueue.current = []
  }, [])
  useLayoutEffect(() => {
    if (!flyingId) return
    const flight = flightRef.current
    if (!flight || flight.id !== flyingId) return
    const timer = window.setTimeout(() => {
      if (flightRef.current !== flight) return
      const header = document.querySelector<HTMLElement>('[aria-controls="todos-completed"]')
      const expanded = header?.getAttribute('aria-expanded') === 'true'
      const destination = expanded ? findRow(flyingId) : null
      const target = destination?.closest('#todos-completed') ? destination : header
      if (!target) {
        finishFlight()
        return
      }
      const targetRect = target.getBoundingClientRect()
      const sourceRect = flight.clone.getBoundingClientRect()
      if (targetRect.width === 0 || targetRect.height === 0) {
        finishFlight()
        return
      }
      const toRow = Boolean(destination && target === destination)
      const dx = toRow
        ? targetRect.left - sourceRect.left
        : targetRect.left + targetRect.width / 2 - (sourceRect.left + sourceRect.width / 2)
      const dy = toRow
        ? targetRect.top - sourceRect.top
        : targetRect.top + targetRect.height / 2 - (sourceRect.top + sourceRect.height / 2)
      const easing = getComputedStyle(document.documentElement).getPropertyValue('--ease-signature').trim() || 'ease'
      const animation = flight.clone.animate(
        [
          { transform: 'translate(0, 0)', opacity: 1 },
          toRow
            ? { transform: `translate(${dx}px, ${dy}px)`, opacity: 1 }
            : { transform: `translate(${dx}px, ${dy}px) scale(0.92)`, opacity: 0 }
        ],
        { duration: motionMs('--dur-complete', 280), easing, fill: 'forwards' }
      )
      flight.animation = animation
      animation.onfinish = () => {
        if (flightRef.current === flight) finishFlight()
      }
    }, 0)
    return () => window.clearTimeout(timer)
  }, [flyingId])

  /* 完成状态先落盘；等原地动效播完，再把行从活动的 key 里移到已完成区。 */
  const { active, completed } = useMemo(() => {
    const byCreated = (a: TodoItem, b: TodoItem): number => b.createdAt - a.createdAt
    const byPriority = (a: TodoItem, b: TodoItem): number =>
      (a.priority ?? 'P1').localeCompare(b.priority ?? 'P1') || a.dueAt - b.dueAt
    const sorted = [...todos].sort(sort === 'priority' ? byPriority : byCreated)
    return {
      active: sorted.filter((todo) => !todo.doneAt || completingIds.has(todo.id)),
      completed: sorted
        .filter((todo) => todo.doneAt && !completingIds.has(todo.id))
        .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
    }
  }, [todos, sort, completingIds])
  useEffect(() => {
    if (completed.length === 0) setShowCompleted(false)
  }, [completed.length])
  const selected = todos.find((todo) => todo.id === selectedId)

  // 后端整表保存。失焦、切换优先级和关闭可能连续发生，后一次编辑要接着尚未落盘的列表改。
  const pending = useRef<TodoItem[] | null>(null)
  const writes = useRef(Promise.resolve())
  function save(next: TodoItem[]): void {
    pending.current = next
    writes.current = writes.current.then(() => onChange(next)).finally(() => {
      if (pending.current === next) pending.current = null
    })
  }

  function update(id: string, patch: Partial<TodoItem>): void {
    const current = pending.current ?? todos
    save(current.map((todo) => (todo.id === id ? { ...todo, ...patch } : todo)))
  }

  function findRow(id: string): HTMLElement | null {
    return document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`)
  }

  function removeCompleting(id: string): void {
    setCompletingIds((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      return next
    })
  }

  function cancelCompleting(id: string): void {
    const timer = completionTimers.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      completionTimers.current.delete(id)
    }
    flightQueue.current = flightQueue.current.filter((queued) => queued !== id)
    const flight = flightRef.current
    if (flight?.id === id) {
      flight.animation?.cancel()
      flight.clone.remove()
      flightRef.current = null
      setFlyingId(null)
      const next = flightQueue.current.shift()
      if (next) startFlight(next)
    }
    removeCompleting(id)
  }

  function makeFlightClone(id: string): HTMLElement | null {
    const source = findRow(id)
    if (!source) return null
    const rect = source.getBoundingClientRect()
    const clone = source.cloneNode(true) as HTMLElement
    clone.removeAttribute('data-item-id')
    clone.setAttribute('data-static', 'true')
    clone.setAttribute('data-flight', 'true')
    clone.setAttribute('aria-hidden', 'true')
    clone.setAttribute('inert', '')
    Object.assign(clone.style, {
      position: 'fixed',
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      margin: '0',
      boxSizing: 'border-box',
      border: '0',
      borderRadius: '8px',
      background: 'var(--card)',
      boxShadow: 'var(--neu-raised-sm)',
      zIndex: '60',
      pointerEvents: 'none',
      willChange: 'transform, opacity'
    })
    document.body.appendChild(clone)
    return clone
  }

  function finishFlight(): void {
    const flight = flightRef.current
    if (!flight) return
    flight.animation = undefined
    flight.clone.remove()
    flightRef.current = null
    setFlyingId(null)
    const next = flightQueue.current.shift()
    if (next) startFlight(next)
  }

  function startFlight(id: string): void {
    if (flightRef.current) {
      flightQueue.current.push(id)
      return
    }
    const source = findRow(id)
    if (!source || source.closest('#todos-completed') || source.getAttribute('data-done') !== 'true') {
      removeCompleting(id)
      const next = flightQueue.current.shift()
      if (next) startFlight(next)
      return
    }
    const header = document.querySelector<HTMLElement>('[aria-controls="todos-completed"]')
    const clone = makeFlightClone(id)
    if (!clone) {
      removeCompleting(id)
      const next = flightQueue.current.shift()
      if (next) startFlight(next)
      return
    }
    flightRef.current = { id, clone }
    if (!header) setShowCompleted(true)
    setFlyingId(id)
    removeCompleting(id)
  }

  function queueFlight(id: string): void {
    completionTimers.current.delete(id)
    flightQueue.current.push(id)
    if (!flightRef.current) {
      const next = flightQueue.current.shift()
      if (next) startFlight(next)
    }
  }

  const draftSignature = (todo: TodoItem): string => JSON.stringify({
    name: todo.name,
    dueAt: todo.dueAt,
    leadMinutes: todo.leadMinutes,
    priority: todo.priority,
    voiceClip: todo.voiceClip,
    doneAt: todo.doneAt
  })

  function closeEditor(name: string): void {
    const current = pending.current ?? todos
    const latest = current.find((todo) => todo.id === selectedId)
    if (latest) {
      // Esc 不一定触发失焦，判断空草稿时必须包含输入框里的最后一次修改。
      const finalItem = { ...latest, name }
      if (draft?.id === latest.id && draft.signature === draftSignature(finalItem)) {
        save(current.filter((todo) => todo.id !== latest.id))
      } else if (name !== latest.name) {
        update(latest.id, { name })
      }
    }
    setDraft(null)
    setSelectedId(null)
  }

  function deleteSelected(): void {
    if (!selected) return
    cancelCompleting(selected.id)
    save((pending.current ?? todos).filter((todo) => todo.id !== selected.id))
    setDraft(null)
    setSelectedId(null)
  }

  function toggleDone(item: TodoItem, done: boolean): void {
    if (done) {
      if (completionTimers.current.has(item.id)) return
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        update(item.id, { doneAt: Date.now() })
        if (!document.querySelector('[aria-controls="todos-completed"]')) setShowCompleted(true)
        return
      }
      update(item.id, { doneAt: Date.now() })
      setCompletingIds((prev) => new Set(prev).add(item.id))
      const timer = window.setTimeout(() => queueFlight(item.id), COMPLETION_MS)
      completionTimers.current.set(item.id, timer)
      return
    }
    cancelCompleting(item.id)
    update(item.id, { doneAt: undefined })
  }

  function add(preset: TodoCreate): void {
    const current = pending.current ?? todos
    if (current.length >= limit) return
    let dueAt: number
    if (preset === 'hour') {
      dueAt = Date.now() + 60 * 60_000
    } else if (preset === 'tomorrow') {
      // 本地日期 +1 而不是 +24h：夏令时切换那天 +24h 会把 9:00 变成 10:00
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)
      dueAt = tomorrow.getTime()
    } else {
      // 空白待办默认落在「下一个整点」，填名字就能用，不用先挑时间
      const next = new Date()
      next.setMinutes(0, 0, 0)
      next.setHours(next.getHours() + 1)
      dueAt = next.getTime()
    }
    const todo: TodoItem = {
      id: newId(),
      name: '新待办',
      dueAt,
      leadMinutes: 15,
      priority: 'P1',
      createdAt: Date.now(),
      notified: false
    }
    save([todo, ...current])
    setDraft({ id: todo.id, signature: draftSignature(todo) })
    setSelectedId(todo.id)
  }

  const upcoming = nextTodo(todos, now)

  return (
    <>
      {todos.length > 0 && (
        <SummaryStrip
          items={[
            { label: '未完成', value: `${active.length} 条`, icon: <ListChecks /> },
            { label: '已完成', value: `${completed.length} 条`, icon: <CheckCircle2 /> },
            { label: '下次提醒', value: upcoming ? describeDue(upcoming.at, now) : '暂无', tone: upcoming ? 'primary' : 'default', icon: <Clock3 /> }
          ]}
        />
      )}
      <PageActions>
        {todos.length > 1 && (
          <SegmentedControl
            label="未完成排序"
            value={sort}
            onValueChange={(next) => setSort(next as 'created' | 'priority')}
            options={[
              { value: 'created', label: '创建时间' },
              { value: 'priority', label: '优先级' }
            ]}
          />
        )}
        <CreateMenu
          label="新建待办"
          options={CREATE_OPTIONS}
          disabled={todos.length >= limit}
          title={todos.length >= limit ? `最多 ${limit} 条待办` : undefined}
          onSelect={add}
        />
        {todos.length >= limit && (
          <span className="text-note text-muted-foreground">已达上限 {limit} 条</span>
        )}
        <PageMenu label="待办设置">
          <SettingsRow
            label="已完成保留 30 天"
            hint="勾掉的待办保留 30 天可回看，关掉则当天结束就清掉，未完成的始终保留"
          >
            <SettingsSwitch checked={keepHistory} onCheckedChange={onKeepHistoryChange} />
          </SettingsRow>
        </PageMenu>
      </PageActions>

      <p className="mb-3 text-note leading-relaxed text-muted-foreground">
        待办按你定的时刻提醒，不受模式影响，默认不播语音；要临时全部安静请用暂停。
      </p>

      <div role="group" aria-label="待办列表">
        {todos.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
            <ListChecks className="mx-auto size-5 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">还没有待办</p>
            <p className="mt-1 text-xs text-muted-foreground">
              比如有个 12 点的会，设成提前 15 分钟提醒；勾掉就安静
            </p>
          </div>
        ) : (
          <>
            {active.length > 0 ? (
              <div className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
                {active.map((item, index) => (
                  <Disclosure key={item.id} open animateOnMount={arrived.has(item.id)}>
                    <TodoRow
                      item={item}
                      now={now}
                      divided={index > 0}
                      onToggleDone={(done) => toggleDone(item, done)}
                      onEdit={() => setSelectedId(item.id)}
                      completing={completingIds.has(item.id)}
                    />
                  </Disclosure>
                ))}
              </div>
            ) : completed.length > 0 ? (
              <div className="rounded-lg border border-dashed border-border px-5 py-3.5 text-center text-note text-muted-foreground">
                未完成的待办都清空了
              </div>
            ) : null}

            {/* 已完成永远接在「活跃列表」或「都清空了」那块下面，所以恒留 3 个单位；
                之前只在 active 非空时才留，两个待办都勾掉后两块会贴在一起 */}
            {completed.length > 0 && (
              <div className="mt-3 overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
                <button
                  type="button"
                  aria-expanded={showCompleted}
                  aria-controls="todos-completed"
                  onClick={() => setShowCompleted((value) => !value)}
                  className="flex w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left text-sm font-medium transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
                >
                  <ChevronRight
                    className={cn('size-4 flex-none text-muted-foreground transition-transform', showCompleted && 'rotate-90')}
                    aria-hidden="true"
                  />
                  <span>已完成</span>
                  <span className="text-note font-normal text-muted-foreground">{completed.length}</span>
                  <span className="ml-auto text-note font-normal text-muted-foreground">{showCompleted ? '收起' : '展开'}</span>
                </button>
                <div id="todos-completed">
                  <Disclosure open={showCompleted}>
                    <div>
                      {completed.map((item, index) => (
                        <TodoRow
                          key={item.id}
                          item={item}
                          now={now}
                          divided={index > 0}
                          onToggleDone={(done) => toggleDone(item, done)}
                          onEdit={() => setSelectedId(item.id)}
                          flying={flyingId === item.id}
                        />
                      ))}
                    </div>
                  </Disclosure>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {selected && (
        <TodoEditor
          key={selected.id}
          item={selected}
          isDraft={draft?.id === selected.id}
          onChange={(patch) => update(selected.id, patch)}
          onClose={closeEditor}
          onDelete={deleteSelected}
        />
      )}
    </>
  )
}

function TodoRow({ item, now, divided, onToggleDone, onEdit, completing = false, flying = false }: {
  item: TodoItem
  now: number
  divided: boolean
  onToggleDone: (done: boolean) => void
  onEdit: () => void
  completing?: boolean
  flying?: boolean
}): React.JSX.Element {
  const finished = !!item.doneAt
  const visuallyDone = finished || completing
  const grade = item.priority ?? 'P1'
  const overdue = !visuallyDone && item.dueAt < now
  const minutesLeft = Math.round((item.dueAt - now) / 60_000)
  /* 右侧那一小列：平时是发生时刻，临近一小时换成倒计时，过期就只说过期。
     提前量、勾掉时间、是否提醒过都收进悬停说明里 —— 行不靠第二行说话。 */
  const when = visuallyDone
    ? describeDue(item.dueAt, now)
    : overdue
      ? '已过期'
      : minutesLeft <= 60
        ? `还剩 ${Math.max(minutesLeft, 0)} 分`
        : describeDue(item.dueAt, now)
  const tone = overdue ? 'text-warning' : minutesLeft <= 60 && !visuallyDone ? 'text-primary' : 'text-muted-foreground'
  const detail = [
    `${describeDue(item.dueAt, now)} · 提前 ${item.leadMinutes} 分钟提醒`,
    item.notified ? '已经提醒过' : '还没提醒',
    completing ? '正在完成' : finished ? `已于 ${describeDue(item.doneAt ?? now, now)} 勾掉` : null
  ].filter(Boolean).join(' · ')

  return (
    <div
      data-item-id={item.id}
      data-done={visuallyDone}
      data-static={finished && !completing ? 'true' : undefined}
      title={detail}
      style={flying ? { visibility: 'hidden' } : undefined}
      className={cn(
        'group/row flex items-center gap-2.5 px-4 py-2 text-sm transition-colors hover:bg-accent/40',
        divided && 'border-t border-border'
      )}
    >
      <Checkbox
        checked={visuallyDone}
        aria-label={visuallyDone ? `取消完成「${item.name}」` : `完成「${item.name}」`}
        onCheckedChange={(value) => onToggleDone(Boolean(value))}
      />
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="todo-label min-w-0">
          <span className={cn('block truncate font-medium', visuallyDone && 'text-muted-foreground')} title={item.name}>{item.name}</span>
        </span>
        {grade !== 'P1' && (
          <span
            className={cn(
              'flex-none rounded-sm px-1 text-micro font-semibold',
              grade === 'P0' ? 'bg-warning/15 text-warning' : 'bg-muted text-muted-foreground'
            )}
          >
            {grade}
          </span>
        )}
      </span>
      {!visuallyDone && item.notified && <BellOff className="size-3.5 flex-none text-muted-foreground" aria-label="已提醒过" />}
      <span className={cn('flex-none text-note tabular-nums', tone)}>{when}</span>
      <Button variant="ghost" size="icon" aria-label={`编辑「${item.name}」`} onClick={onEdit} className="opacity-60 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100">
        <Pencil />
      </Button>
    </div>
  )
}

/**
 * 自定义提前量：一个能直接敲的数字 + 一对 ±5。
 * 原来用的是按住 260ms 才变滑轨的步进器——手势藏在时间里，扫一下和点一下
 * 走的是两套逻辑，改次数还行，改 0–1440 分钟这种跨度就纯靠运气了。
 * 这里换回最熟的那套：想输就输，想微调就按，不猜手势。
 */
function LeadMinutesInput({ value, onChange }: {
  value: number
  onChange: (next: number) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(String(value))
  // 外部改动（换条目、套用模板）要把草稿跟上
  useEffect(() => {
    setDraft(String(value))
  }, [value])

  const commit = (raw: string): void => {
    const parsed = Math.round(Number(raw))
    const next = Number.isFinite(parsed) ? Math.min(1440, Math.max(0, parsed)) : value
    setDraft(String(next))
    if (next !== value) onChange(next)
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        variant="secondary"
        size="icon"
        aria-label="提前时间减少 5 分钟"
        disabled={value <= 0}
        onClick={() => commit(String(value - 5))}
      >
        <Minus />
      </Button>
      <div className="relative">
        <Input
          value={draft}
          inputMode="numeric"
          maxLength={4}
          aria-label="提前多少分钟"
          className="w-24 pr-10 text-center tabular-nums"
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, ''))}
          onBlur={() => commit(draft)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commit(draft)
              event.currentTarget.blur()
            }
          }}
        />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">分钟</span>
      </div>
      <Button
        variant="secondary"
        size="icon"
        aria-label="提前时间增加 5 分钟"
        disabled={value >= 1440}
        onClick={() => commit(String(value + 5))}
      >
        <Plus />
      </Button>
    </div>
  )
}

function TodoEditor({ item, isDraft, onChange, onClose, onDelete }: {
  item: TodoItem
  isDraft: boolean
  onChange: (patch: Partial<TodoItem>) => void
  onClose: (name: string) => void
  onDelete: () => void
}): React.JSX.Element {
  const [name, setName] = useState(item.name)
  const [customLead, setCustomLead] = useState(!LEADS.some((lead) => Number(lead.value) === item.leadMinutes))
  const [armed, setArmed] = useState(false)

  const finalName = name.trim() || (isDraft ? '新待办' : '待办')
  const commitName = (): void => {
    if (finalName !== item.name) onChange({ name: finalName })
  }

  // 时刻一改就回写（与轮盘「滚动即保存」同一节奏），不留在草稿里等失焦
  const { date, time } = partsOf(item.dueAt)
  const commitDue = (next: { date?: string; time?: string }): void =>
    onChange({ dueAt: mergeParts(next.date ?? date, next.time ?? time), notified: false })
  const grade = item.priority ?? 'P1'

  return (
    <EditorSheet
      open
      title={item.name || '待办'}
      description="一件事、它几点发生、提前多久提醒"
      onClose={() => onClose(finalName)}
      deletion={{
        label: '删除这条待办',
        confirmText: '删除后不再提醒，这条记录也会消失。',
        armed,
        onArm: setArmed,
        onConfirm: onDelete
      }}
    >
      <EditorSection icon={<ListChecks />} title="事情">
        <Field label="名称" hint="最多 20 字">
          <Input
            value={name}
            maxLength={20}
            placeholder="例如：接孩子"
            onChange={(event) => setName(event.target.value)}
            onBlur={commitName}
          />
        </Field>
        <Field label="发生时刻" hint="事情本身几点开始">
          <div className="flex flex-wrap items-center gap-2">
            <DatePicker value={date} onChange={(next) => commitDue({ date: next })} label="发生日期" />
            <TimeField value={time} onChange={(next) => commitDue({ time: next })} />
          </div>
        </Field>
      </EditorSection>

      <EditorSection icon={<Bell />} title="提醒" hint="弹幕文案按这两项自动算，例如「接孩子」还有 15 分钟">
        <EditorRow
          label="提前提醒"
          hint={!item.notified && !item.doneAt && item.dueAt > Date.now() && todoReminderAt(item) <= Date.now()
            ? '提前时间已过，将在事情开始时提醒'
            : undefined}
        >
          <SegmentedControl
            label="提前提醒"
            wrap
            value={customLead ? 'custom' : String(item.leadMinutes)}
            onValueChange={(value) => {
              if (value === 'custom') {
                setCustomLead(true)
                return
              }
              setCustomLead(false)
              onChange({ leadMinutes: Number(value), notified: false })
            }}
            options={[...LEADS.map((lead) => ({ value: lead.value, label: lead.label })), { value: 'custom', label: '自定义' }]}
          />
        </EditorRow>
        {customLead && (
          <Field label="提前多少分钟" hint="0 到 1440 分钟，可以直接输入，也可以按 ±5 调">
            <LeadMinutesInput
              value={item.leadMinutes}
              onChange={(value) => onChange({ leadMinutes: value, notified: false })}
            />
          </Field>
        )}
        <EditorRow label="优先级" hint={GRADE_HINT[grade]}>
          <SegmentedControl
            label="优先级"
            value={grade}
            onValueChange={(value) => onChange({ priority: value as typeof grade })}
            options={GRADES}
          />
        </EditorRow>
        <EditorRow label="语音内容" hint="待办默认不播语音；开启全局语音后，可为这条待办单独选一句">
          <Select
            value={item.voiceClip ?? 'off'}
            onValueChange={(value) => onChange({ voiceClip: value === 'off' ? undefined : (value as VoiceClipChoice) })}
          >
            <SelectTrigger className="min-w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              {VOICE_CLIP_OPTIONS.filter((option) => option.value !== 'auto').map((option) => (
                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </EditorRow>
      </EditorSection>

      <EditorSection icon={<CheckCircle2 />} title="状态">
        <EditorRow label="已完成" hint="留多久看页角齿轮里的「已完成保留 30 天」">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {item.doneAt ? `已勾掉 · ${describeDue(item.doneAt, Date.now())}` : '还没完成'}
            </span>
            <Button
              variant={item.doneAt ? 'secondary' : 'default'}
              size="sm"
              onClick={() => onChange({ doneAt: item.doneAt ? undefined : Date.now() })}
            >
              {item.doneAt ? '取消完成' : '标记完成'}
            </Button>
          </div>
        </EditorRow>
        {item.notified && (
          <EditorRow label="已提醒" hint="想再听一次，把提前提醒改一下就会重新排">
            <span className="text-xs text-muted-foreground">这条已经响过一次了</span>
          </EditorRow>
        )}
      </EditorSection>
    </EditorSheet>
  )
}
