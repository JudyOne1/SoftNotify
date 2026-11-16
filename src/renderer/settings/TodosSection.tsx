import { useEffect, useMemo, useRef, useState } from 'react'
import { BellOff, ChevronRight, ListChecks, Pencil, Trash2 } from 'lucide-react'
import type { TodoItem, VoiceClipChoice } from '@shared/types'
import { Checkbox } from '@/components/ui/checkbox'
import { Disclosure } from '@/components/disclosure'
import { PageMenu } from '@/components/page-menu'
import { DragStepper } from '@/components/drag-stepper'
import { EditorRow, EditorSection, EditorSheet, Field } from '@/components/editor-sheet'
import { DatePicker } from '@/components/date-picker'
import { TimeField } from '@/components/time-picker'
import { SettingsSwitch } from '@/components/settings-switch'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CreateMenu, type CreateMenuOption } from '@/components/create-menu'
import SegmentedControl from '@/components/arc/segmented-control/segmented-control'
import { SettingsRow } from './SettingsGroup'
import { VOICE_CLIP_OPTIONS } from '../audio/voice-options'
import { useArrivedIds } from '@/lib/arrived'
import { cn } from '@/lib/utils'
import { newId } from './util'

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

type PendingUndo =
  | { kind: 'delete'; todo: TodoItem; index: number }
  | { kind: 'complete'; id: string; name: string }

/** 和提醒/日程共用一套「新建 + 模板」入口，模板按待办的时间语义来 */
const CREATE_OPTIONS: Array<CreateMenuOption<TodoCreate>> = [
  { value: 'blank', label: '空白待办', hint: '落在下一个整点，提前 15 分钟提醒' },
  { value: 'hour', label: '一小时后', hint: '现在 +1 小时，提前 15 分钟提醒' },
  { value: 'tomorrow', label: '明天上午 9:00', hint: '明天 09:00，提前 15 分钟提醒' }
]

interface Props {
  todos: TodoItem[]
  /** 后端上限；到顶时禁用新增，避免新行被静默截掉 */
  limit: number
  keepHistory: boolean
  onChange: (next: TodoItem[]) => void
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
  const [pendingUndo, setPendingUndo] = useState<PendingUndo | null>(null)
  const undoTimer = useRef<number | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const completedToggleRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => () => {
    if (undoTimer.current !== null) window.clearTimeout(undoTimer.current)
  }, [])

  /* 活动项仍走同一批 key，勾掉只影响自己；已完成单独按勾掉时间倒序。 */
  const { active, completed } = useMemo(() => {
    const byCreated = (a: TodoItem, b: TodoItem): number => b.createdAt - a.createdAt
    const byPriority = (a: TodoItem, b: TodoItem): number =>
      (a.priority ?? 'P1').localeCompare(b.priority ?? 'P1') || a.dueAt - b.dueAt
    const sorted = [...todos].sort(sort === 'priority' ? byPriority : byCreated)
    return {
      active: sorted.filter((todo) => !todo.doneAt),
      completed: sorted
        .filter((todo) => todo.doneAt)
        .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
    }
  }, [todos, sort])
  useEffect(() => {
    if (completed.length === 0) setShowCompleted(false)
  }, [completed.length])
  const selected = todos.find((todo) => todo.id === selectedId)

  function update(id: string, patch: Partial<TodoItem>): void {
    onChange(todos.map((todo) => (todo.id === id ? { ...todo, ...patch } : todo)))
  }

  function armUndo(next: PendingUndo): void {
    if (undoTimer.current !== null) window.clearTimeout(undoTimer.current)
    setPendingUndo(next)
    undoTimer.current = window.setTimeout(() => {
      setPendingUndo(null)
      undoTimer.current = null
    }, 8000)
  }

  function clearUndo(): void {
    if (undoTimer.current !== null) {
      window.clearTimeout(undoTimer.current)
      undoTimer.current = null
    }
    setPendingUndo(null)
  }

  function undoPending(): void {
    if (!pendingUndo) return
    if (pendingUndo.kind === 'delete') {
      if (!todos.some((todo) => todo.id === pendingUndo.todo.id)) {
        const next = [...todos]
        next.splice(Math.min(pendingUndo.index, next.length), 0, pendingUndo.todo)
        onChange(next)
      }
    } else {
      update(pendingUndo.id, { doneAt: undefined })
    }
    clearUndo()
    window.setTimeout(() => listRef.current?.focus({ preventScroll: true }), 0)
  }

  useEffect(() => {
    if (!pendingUndo || selectedId) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, [contenteditable="true"]')) return
      event.preventDefault()
      undoPending()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingUndo, selectedId, todos, undoPending])

  const draftSignature = (todo: TodoItem): string => JSON.stringify({
    name: todo.name,
    dueAt: todo.dueAt,
    leadMinutes: todo.leadMinutes,
    priority: todo.priority,
    doneAt: todo.doneAt
  })

  function closeEditor(): void {
    if (selected && draft?.id === selected.id && draft.signature === draftSignature(selected)) {
      onChange(todos.filter((todo) => todo.id !== selected.id))
    }
    setDraft(null)
    setSelectedId(null)
  }

  function deleteSelected(): void {
    if (!selected) return
    clearUndo()
    onChange(todos.filter((todo) => todo.id !== selected.id))
    setDraft(null)
    setSelectedId(null)
  }

  function deleteTodo(item: TodoItem): void {
    const index = todos.findIndex((todo) => todo.id === item.id)
    if (index < 0) return
    onChange(todos.filter((todo) => todo.id !== item.id))
    if (selectedId === item.id) {
      setDraft(null)
      setSelectedId(null)
    }
    armUndo({ kind: 'delete', todo: item, index })
    window.setTimeout(() => listRef.current?.focus({ preventScroll: true }), 0)
  }

  function toggleDone(item: TodoItem, done: boolean): void {
    update(item.id, { doneAt: done ? Date.now() : undefined })
    if (done) {
      armUndo({ kind: 'complete', id: item.id, name: item.name })
      window.setTimeout(() => completedToggleRef.current?.focus({ preventScroll: true }), 0)
      return
    }
    if (pendingUndo?.kind === 'complete' && pendingUndo.id === item.id) clearUndo()
    window.setTimeout(() => listRef.current?.focus({ preventScroll: true }), 0)
  }

  function add(preset: TodoCreate): void {
    if (todos.length >= limit) return
    let dueAt: number
    if (preset === 'hour') {
      dueAt = Date.now() + 60 * 60_000
    } else if (preset === 'tomorrow') {
      const tomorrow = new Date()
      tomorrow.setDate(tomorrow.getDate() + 1)
      tomorrow.setHours(9, 0, 0, 0)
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
    onChange([todo, ...todos])
    setDraft({ id: todo.id, signature: draftSignature(todo) })
    setSelectedId(todo.id)
  }

  return (
    <>
      <div className="mb-3 flex items-center gap-2">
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
        <div className="ml-auto flex items-center gap-2">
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
          <PageMenu label="待办设置">
            <SettingsRow
              label="已完成保留 30 天"
              hint="勾掉的待办保留 30 天可回看，关掉则当天结束就清掉，未完成的始终保留"
            >
              <SettingsSwitch checked={keepHistory} onCheckedChange={onKeepHistoryChange} />
            </SettingsRow>
          </PageMenu>
        </div>
      </div>

      <p className="mb-3 text-note leading-relaxed text-muted-foreground">
        待办按你定的时刻提醒，不受模式影响，默认不播语音；要临时全部安静请用暂停。
      </p>

      <div
        ref={listRef}
        role="group"
        aria-label="待办列表"
        tabIndex={-1}
        className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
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
                      onDelete={() => deleteTodo(item)}
                    />
                  </Disclosure>
                ))}
              </div>
            ) : completed.length > 0 ? (
              <div className="rounded-lg border border-dashed border-border px-5 py-3.5 text-center text-note text-muted-foreground">
                未完成的待办都清空了
              </div>
            ) : null}

            {completed.length > 0 && (
              <div className={cn(
                'overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]',
                active.length > 0 && 'mt-3'
              )}>
                <button
                  ref={completedToggleRef}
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
                          onDelete={() => deleteTodo(item)}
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

      {pendingUndo && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="mt-3 flex items-center gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2 text-note"
        >
          <span className="min-w-0 flex-1 truncate">
            {pendingUndo.kind === 'delete' ? `已删除「${pendingUndo.todo.name}」` : `已完成「${pendingUndo.name}」`}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={undoPending}>撤销</Button>
        </div>
      )}

      {selected && (
        <TodoEditor
          key={selected.id}
          item={selected}
          onChange={(patch) => update(selected.id, patch)}
          onClose={closeEditor}
          onDelete={deleteSelected}
        />
      )}
    </>
  )
}

function TodoRow({ item, now, divided, onToggleDone, onEdit, onDelete }: {
  item: TodoItem
  now: number
  divided: boolean
  onToggleDone: (done: boolean) => void
  onEdit: () => void
  onDelete: () => void
}): React.JSX.Element {
  const finished = !!item.doneAt
  const grade = item.priority ?? 'P1'
  const overdue = !finished && item.dueAt < now
  const minutesLeft = Math.round((item.dueAt - now) / 60_000)
  /* 右侧那一小列：平时是发生时刻，临近一小时换成倒计时，过期就只说过期。
     提前量、勾掉时间、是否提醒过都收进悬停说明里 —— 行不靠第二行说话。 */
  const when = finished
    ? describeDue(item.dueAt, now)
    : overdue
      ? '已过期'
      : minutesLeft <= 60
        ? `还剩 ${Math.max(minutesLeft, 0)} 分`
        : describeDue(item.dueAt, now)
  const tone = overdue ? 'text-warning' : minutesLeft <= 60 && !finished ? 'text-primary' : 'text-muted-foreground'
  const detail = [
    `${describeDue(item.dueAt, now)} · 提前 ${item.leadMinutes} 分钟提醒`,
    item.notified ? '已经提醒过' : '还没提醒',
    finished ? `已于 ${describeDue(item.doneAt ?? now, now)} 勾掉` : null
  ].filter(Boolean).join(' · ')

  return (
    <div
      data-item-id={item.id}
      data-done={finished}
      title={detail}
      className={cn(
        'group flex items-center gap-2.5 px-4 py-2 text-sm transition-colors',
        divided && 'border-t border-border'
      )}
    >
      <Checkbox
        checked={finished}
        aria-label={finished ? `取消完成「${item.name}」` : `完成「${item.name}」`}
        onCheckedChange={(value) => onToggleDone(Boolean(value))}
      />
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="todo-label min-w-0">
          <span className={cn('block truncate font-medium', finished && 'text-muted-foreground')} title={item.name}>{item.name}</span>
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
      {!finished && item.notified && <BellOff className="size-3.5 flex-none text-muted-foreground" aria-label="已提醒过" />}
      <span className={cn('flex-none text-note tabular-nums', tone)}>{when}</span>
      <Button variant="ghost" size="icon" aria-label={`编辑「${item.name}」`} onClick={onEdit}>
        <Pencil />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={`删除「${item.name}」`}
        className="pointer-events-none text-muted-foreground opacity-0 transition-opacity duration-150 hover:text-destructive group-hover:pointer-events-auto group-hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
        onClick={onDelete}
      >
        <Trash2 />
      </Button>
    </div>
  )
}

function TodoEditor({ item, onChange, onClose, onDelete }: {
  item: TodoItem
  onChange: (patch: Partial<TodoItem>) => void
  onClose: () => void
  onDelete: () => void
}): React.JSX.Element {
  const [name, setName] = useState(item.name)
  const [customLead, setCustomLead] = useState(!LEADS.some((lead) => Number(lead.value) === item.leadMinutes))
  const [armed, setArmed] = useState(false)

  const commitName = (): void => {
    const next = name.trim() || '待办'
    if (next !== item.name) onChange({ name: next })
  }

  // 其他编辑面板都是「关闭即保存」；这里也把名称草稿收一下，Escape 才不会白改
  const close = (): void => {
    commitName()
    onClose()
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
      onClose={close}
      deletion={{
        label: '删除这条待办',
        confirmText: '删除后不再提醒，这条记录也会消失。',
        armed,
        onArm: setArmed,
        onConfirm: onDelete
      }}
    >
      <EditorSection title="事情">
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

      <EditorSection title="提醒" hint="弹幕文案按这两项自动算，例如「接孩子」还有 15 分钟">
        <EditorRow label="提前提醒">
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
          <Field label="提前多少分钟" hint="0 到 1440 分钟，按住 −/＋ 横扫可快速改">
            <DragStepper
              label="提前分钟"
              allowEmpty={false}
              value={item.leadMinutes}
              min={0}
              max={1440}
              onChange={(value) => onChange({ leadMinutes: value ?? 0, notified: false })}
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

      <EditorSection title="状态">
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
