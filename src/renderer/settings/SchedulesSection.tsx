import { useEffect, useId, useRef, useState } from 'react'
import { Bell, CalendarDays, Flag, Pencil, Play, Repeat2, Target, Trash2 } from 'lucide-react'
import type { ScheduleItem, SoundPreset, VoiceClipChoice } from '@shared/types'
import { SCHEDULE_PRESETS } from '@shared/templates'
import { CreateMenu, type CreateMenuOption } from '@/components/create-menu'
import { Disclosure } from '@/components/disclosure'
import { useArrivedIds } from '@/lib/arrived'
import { EditorRow, EditorSection, EditorSheet } from '@/components/editor-sheet'
import { GoalInput } from '@/components/goal-input'
import { TimeField } from '@/components/time-picker'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { SettingsSwitch } from '@/components/settings-switch'
import { RowErrorId as FieldErrorId } from '@/components/row-label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { SOUND_PRESETS } from '../audio/chime'
import { VOICE_CLIP_OPTIONS } from '../audio/voice-options'
import { newId, timeIso, todayIso } from './util'

const WEEKDAYS = [
  { value: 1, label: '一' },
  { value: 2, label: '二' },
  { value: 3, label: '三' },
  { value: 4, label: '四' },
  { value: 5, label: '五' },
  { value: 6, label: '六' },
  { value: 0, label: '日' }
]

const CREATE_OPTIONS: Array<CreateMenuOption<'countdown' | 'blank' | number>> = [
  { value: 'countdown', label: '30 分钟倒计时', hint: '创建今天触发的一次性日程' },
  { value: 'blank', label: '空白日程', hint: '从每天 09:00 开始配置' },
  ...SCHEDULE_PRESETS.map((preset, index) => ({
    value: index,
    label: preset.name,
    hint: `${preset.time} · ${describeRepeat(preset.weekdays)}`
  }))
]

interface Props {
  /** 今日各项打卡数 */
  todayByItem?: Record<string, number>
  schedules: ScheduleItem[]
  onChange: (next: ScheduleItem[]) => void
  onTest: (id: string) => void
}

export default function SchedulesSection({ todayByItem = {}, schedules, onChange, onTest }: Props): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const arrived = useArrivedIds(schedules.map((item) => item.id))
  const selected = schedules.find((item) => item.id === selectedId) ?? null

  function update(id: string, patch: Partial<ScheduleItem>): void {
    onChange(schedules.map((schedule) => (schedule.id === id ? { ...schedule, ...patch } : schedule)))
  }

  function add(presetIndex: 'blank' | 'countdown' | number): void {
    const id = newId()
    let item: ScheduleItem
    if (presetIndex === 'countdown') {
      item = {
        id,
        name: '倒计时',
        enabled: true,
        time: timeIso(30),
        weekdays: [],
        date: todayIso(30),
        texts: ['时间到啦！'],
        ignoreQuiet: false
      }
    } else if (presetIndex === 'blank') {
      item = { id, name: '新日程', enabled: true, time: '09:00', weekdays: [], texts: [], ignoreQuiet: false }
    } else {
      const preset = SCHEDULE_PRESETS[presetIndex]
      item = {
        id,
        name: preset.name,
        enabled: true,
        time: preset.time,
        weekdays: [...preset.weekdays],
        texts: [...preset.texts],
        ignoreQuiet: preset.ignoreQuiet === true
      }
    }
    onChange([...schedules, item])
    setSelectedId(id)
  }

  useEffect(() => {
    if (selectedId && !schedules.some((item) => item.id === selectedId)) setSelectedId(null)
  }, [schedules, selectedId])

  return (
    <>
      <div className="mb-3 flex justify-end">
        <CreateMenu label="添加日程" options={CREATE_OPTIONS} onSelect={add} />
      </div>

      {schedules.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
          {schedules.map((item, index) => (
            <Disclosure key={item.id} open animateOnMount={arrived.has(item.id)}>
              <ScheduleRow
                item={item}
                done={todayByItem[item.id] ?? 0}
                selected={item.id === selectedId}
                divided={index > 0}
                onChange={(patch) => update(item.id, patch)}
                onEdit={() => setSelectedId(item.id)}
                onTest={() => onTest(item.id)}
              />
            </Disclosure>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
          <p className="text-sm font-medium">还没有定时日程</p>
          <p className="mt-1 text-xs text-muted-foreground">添加倒计时、空白日程或使用预设</p>
        </div>
      )}

      {selected && (
        <ScheduleEditor
          key={selected.id}
          item={selected}
          onChange={(patch) => update(selected.id, patch)}
          onClose={() => setSelectedId(null)}
          onDelete={() => onChange(schedules.filter((schedule) => schedule.id !== selected.id))}
        />
      )}
    </>
  )
}

function ScheduleRow({ item, done, selected, divided, onChange, onEdit, onTest }: {
  item: ScheduleItem
  done: number
  selected: boolean
  divided: boolean
  onChange: (patch: Partial<ScheduleItem>) => void
  onEdit: () => void
  onTest: () => void
}): React.JSX.Element {
  return (
    <article className={cn(
      'flex min-h-[70px] items-center gap-3 px-3.5 py-2.5 transition-colors',
      divided && 'border-t border-border',
      selected && 'bg-accent/55',
      !item.enabled && 'opacity-60'
    )}>
      <Switch
        checked={item.enabled}
        aria-label={item.enabled ? `停用${item.name}` : `启用${item.name}`}
        onCheckedChange={(value) => onChange({ enabled: value })}
      />
      <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" onClick={onEdit}>
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium">{item.name || '未命名日程'}</span>
          {item.priority === 'high' && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-warning/12 px-1.5 py-0.5 text-note text-warning">
              <Flag className="size-3" />重要
            </span>
          )}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-note text-muted-foreground">
          <span className="inline-flex min-w-0 items-center gap-1 tabular-nums" title={item.date ? `${item.date} ${item.time}` : item.time}>
            <CalendarDays className="size-3 flex-none" />
            <span className="truncate">{item.date ? `${item.date} ${item.time}` : item.time}</span>
          </span>
          <span className="inline-flex items-center gap-1"><Repeat2 className="size-3" />{item.date ? '单次' : describeRepeat(item.weekdays)}</span>
          {item.dailyGoal && (
            <span className={cn('inline-flex items-center gap-1', done >= item.dailyGoal && 'text-success')}>
              <Target className="size-3" />{done}/{item.dailyGoal}
            </span>
          )}
          {item.systemNotify && (
            <span className="inline-flex items-center gap-1" title="这条提醒会额外发送系统通知">
              <Bell className="size-3" />系统通知
            </span>
          )}
        </span>
      </button>
      <div className="flex shrink-0 items-center">
        <Tooltip label="发送测试日程">
          <Button variant="ghost" size="icon" title="发送测试日程" aria-label={`测试${item.name}`} onClick={onTest}>
            <Play />
          </Button>
        </Tooltip>
        <Tooltip label="编辑日程">
          <Button variant="ghost" size="icon" title="编辑日程" aria-label={`编辑${item.name}`} onClick={onEdit}>
            <Pencil />
          </Button>
        </Tooltip>
      </div>
    </article>
  )
}

function ScheduleEditor({ item, onChange, onClose, onDelete }: {
  item: ScheduleItem
  onChange: (patch: Partial<ScheduleItem>) => void
  onClose: () => void
  onDelete: () => void
}): React.JSX.Element {
  const [name, setName] = useState(item.name)
  const [texts, setTexts] = useState(item.texts.join('\n'))
  const [nightTexts, setNightTexts] = useState((item.nightTexts ?? []).join('\n'))
  const [deleteArmed, setDeleteArmed] = useState(false)
  const lastCommitted = useRef({ name: item.name, texts: item.texts.join('\n'), nightTexts: (item.nightTexts ?? []).join('\n') })
  const isOnce = !!item.date

  function commitDrafts(): void {
    const previous = lastCommitted.current
    if (name === previous.name && texts === previous.texts && nightTexts === previous.nightTexts) return
    lastCommitted.current = { name, texts, nightTexts }
    onChange({
      name: name.trim() || '未命名日程',
      texts: splitLines(texts),
      nightTexts: splitLines(nightTexts)
    })
  }

  function close(): void {
    commitDrafts()
    onClose()
  }

  function toggleWeekday(value: number): void {
    const selected = new Set(item.weekdays)
    if (selected.has(value)) selected.delete(value)
    else selected.add(value)
    onChange({ weekdays: [...selected] })
  }

  return (
    <EditorSheet open title={name || '未命名日程'} description="定时日程" onClose={close}>
      <EditorSection title="基础">
        <Field label="名称">
          <Input
            value={name}
            maxLength={20}
            placeholder="日程名称"
            onChange={(event) => setName(event.target.value)}
            onBlur={commitDrafts}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </Field>
        <EditorRow label="启用日程">
          <SettingsSwitch checked={item.enabled} onCheckedChange={(value) => onChange({ enabled: value })} />
        </EditorRow>
        <EditorRow label="触发时间">
          <TimeField value={item.time} onChange={(value) => onChange({ time: value })} />
        </EditorRow>
        <EditorRow label="单次日程" hint="触发后自动停用；关闭则按星期重复">
          <SettingsSwitch checked={isOnce} onCheckedChange={(value) => onChange(value ? { date: item.date ?? todayIso() } : { date: undefined })} />
        </EditorRow>
        {isOnce ? (
          <EditorRow label="触发日期">
            <input
              type="date"
              className="h-9 rounded-md bg-transparent px-2 text-sm shadow-[var(--neu-inset-sm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              value={item.date}
              min={todayIso()}
              onChange={(event) => onChange({ date: event.target.value || todayIso() })}
            />
          </EditorRow>
        ) : (
          <Field label="重复日期" hint={describeRepeat(item.weekdays)}>
            <div className="flex flex-wrap items-center gap-1.5">
              {WEEKDAYS.map((weekday) => {
                const selected = item.weekdays.includes(weekday.value)
                return (
                  <button
                    key={weekday.value}
                    type="button"
                    aria-label={`星期${weekday.label}`}
                    aria-pressed={selected}
                    onClick={() => toggleWeekday(weekday.value)}
                    className={cn(
                      'flex size-9 cursor-pointer items-center justify-center rounded-md text-xs transition-colors',
                      selected ? 'bg-primary/15 font-medium text-primary' : 'border border-border text-muted-foreground hover:bg-accent hover:text-foreground'
                    )}
                  >
                    {weekday.label}
                  </button>
                )
              })}
            </div>
          </Field>
        )}
      </EditorSection>

      <EditorSection title="内容" hint="每行一条，触发时随机选取；留空则使用内置文案">
        <Field label="普通文案">
          <Textarea rows={4} value={texts} placeholder="例如：该准备出发了" onChange={(event) => setTexts(event.target.value)} onBlur={commitDrafts} />
        </Field>
        <Field label="夜间文案" hint="22:00 至 06:00 优先使用，留空则沿用普通文案">
          <Textarea rows={3} value={nightTexts} placeholder="例如：今天辛苦了，早点休息" onChange={(event) => setNightTexts(event.target.value)} onBlur={commitDrafts} />
        </Field>
      </EditorSection>

      <EditorSection title="目标与提醒方式">
        <EditorRow label="每日目标" hint="留空表示不设打卡目标">
          <GoalInput value={item.dailyGoal} onChange={(value) => onChange({ dailyGoal: value })} />
        </EditorRow>
        <EditorRow label="重要程度" hint="重要提醒显示更醒目，可联动系统通知">
          <Select value={item.priority ?? 'normal'} onValueChange={(value) => onChange({ priority: value === 'high' ? 'high' : undefined })}>
            <SelectTrigger className="min-w-28 text-ui"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">普通</SelectItem>
              <SelectItem value="high">重要</SelectItem>
            </SelectContent>
          </Select>
        </EditorRow>
        <EditorRow label="提示音色">
          <Select value={item.soundPreset ?? 'global'} onValueChange={(value) => onChange({ soundPreset: value === 'global' ? undefined : (value as SoundPreset) })}>
            <SelectTrigger className="min-w-32 text-ui"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="global">跟随全局</SelectItem>
              {SOUND_PRESETS.map((preset) => <SelectItem key={preset.value} value={preset.value}>{preset.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </EditorRow>
        <EditorRow label="语音内容" hint="自动匹配会根据日程名称和文案选择；可单独关闭这条日程的语音">
          <Select
            value={item.voiceClip ?? 'auto'}
            onValueChange={(value) => onChange({ voiceClip: value === 'auto' ? undefined : (value as VoiceClipChoice) })}
          >
            <SelectTrigger className="min-w-32 text-ui"><SelectValue /></SelectTrigger>
            <SelectContent>
              {VOICE_CLIP_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </EditorRow>
      </EditorSection>

      <EditorSection title="高级">
        <EditorRow label="忽略安静时段" hint="适合睡觉、服药等必须触发的日程">
          <SettingsSwitch checked={item.ignoreQuiet} onCheckedChange={(value) => onChange({ ignoreQuiet: value })} />
        </EditorRow>
        <EditorRow label="系统通知" hint="除弹幕外再发一条系统通知，弹幕被拦截时也能收到">
          <SettingsSwitch
            checked={item.systemNotify ?? false}
            onCheckedChange={(value) => onChange({ systemNotify: value || undefined })}
          />
        </EditorRow>
      </EditorSection>

      <EditorSection title="危险操作" tone="danger">
        {deleteArmed ? (
          <div className="flex flex-wrap items-center justify-end gap-2 rounded-md bg-destructive/8 px-3 py-2.5">
            <span className="mr-auto text-xs text-destructive">确定删除“{item.name}”？</span>
            <Button variant="ghost" size="sm" onClick={() => setDeleteArmed(false)}>取消</Button>
            <Button variant="destructive" size="sm" onClick={onDelete}>确认删除</Button>
          </div>
        ) : (
          <Button variant="destructive" size="sm" className="self-start" onClick={() => setDeleteArmed(true)}>
            <Trash2 />删除日程
          </Button>
        )}
      </EditorSection>
    </EditorSheet>
  )
}

function Field({
  label,
  hint,
  error,
  children
}: {
  label: string
  hint?: string
  /** 行内校验错误：role=alert 播报，并作为控件的 aria-describedby */
  error?: string
  children: React.ReactNode
}): React.JSX.Element {
  const errorId = useId()
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm">{label}</span>
      {hint && <span className="-mt-1 text-note leading-relaxed text-muted-foreground">{hint}</span>}
      <FieldErrorId.Provider value={error ? errorId : null}>{children}</FieldErrorId.Provider>
      {error && (
        <span id={errorId} role="alert" className="text-note leading-relaxed text-destructive">
          {error}
        </span>
      )}
    </label>
  )
}

function splitLines(value: string): string[] {
  return value.split('\n').map((text) => text.trim())
}

function describeRepeat(weekdays: number[]): string {
  if (weekdays.length === 0 || weekdays.length === 7) return '每天'
  const workdays = [1, 2, 3, 4, 5]
  if (workdays.every((day) => weekdays.includes(day)) && weekdays.length === workdays.length) return '工作日'
  const ordered = WEEKDAYS.filter((weekday) => weekdays.includes(weekday.value)).map((weekday) => weekday.label)
  return `周${ordered.join('、')}`
}
