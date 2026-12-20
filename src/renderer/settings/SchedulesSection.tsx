import { useEffect, useRef, useState } from 'react'
import { Bell, BellOff, CalendarDays, Flag, MessageSquareText, Pencil, Play, Repeat2, Settings2, SlidersHorizontal, Target } from 'lucide-react'
import type { ScheduleItem, SoundPreset, VoiceClipChoice } from '@shared/types'
import { NIGHT_TEXT_PRESETS, SCHEDULE_PRESETS, SCHEDULE_TEXT_PRESETS } from '@shared/templates'
import PageActions from '@/components/page-actions'
import { CreateMenu, type CreateMenuOption } from '@/components/create-menu'
import { DatePicker } from '@/components/date-picker'
import { Disclosure } from '@/components/disclosure'
import { useArrivedIds } from '@/lib/arrived'
import { EditorRow, EditorSection, EditorSheet, Field } from '@/components/editor-sheet'
import { DragStepper } from '@/components/drag-stepper'
import { TimeField } from '@/components/time-picker'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { SettingsSwitch } from '@/components/settings-switch'
import { TextPoolEditor } from '@/components/text-pool-editor'
import { cn } from '@/lib/utils'
import { computeScheduleAt } from '@shared/schedule-core'
import { formatDistance } from '@/lib/format'
import SummaryStrip from '@/components/summary-strip'
import { WEEKDAYS, describeRepeat } from '@/lib/weekday'
import { SOUND_PRESETS } from '../audio/chime'
import { VOICE_CLIP_OPTIONS } from '../audio/voice-options'
import { newId, timeIso, todayIso } from './util'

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
  /** 单条临时静默截止时间（itemId -> Unix 毫秒） */
  mutedItems?: Record<string, number>
  onUnmute?: (id: string) => void
  /** 后端上限；到顶时禁用新增，避免静默截断 */
  limit: number
  schedules: ScheduleItem[]
  onChange: (next: ScheduleItem[]) => void
  onTest: (id: string) => void
}

export default function SchedulesSection({ todayByItem = {}, mutedItems = {}, onUnmute, limit, schedules, onChange, onTest }: Props): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ id: string; signature: string } | null>(null)
  const arrived = useArrivedIds(schedules.map((item) => item.id))
  const selected = schedules.find((item) => item.id === selectedId) ?? null
  /** 摘要条要的两个数：今天已经打卡多少次、下一条什么时候响 */
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const nextAt = schedules
    .filter((item) => item.enabled)
    .map((item) => computeScheduleAt(item, new Date(now)))
    .filter((at) => at > now)
    .sort((a, b) => a - b)[0] ?? null
  const createOptions = CREATE_OPTIONS.map((option) => {
    if (typeof option.value !== 'number') return option
    const preset = SCHEDULE_PRESETS[option.value]
    return schedules.some((item) => item.name.trim() === preset.name)
      ? { ...option, hint: `${option.hint} · 已有同名日程` }
      : option
  })

  function update(id: string, patch: Partial<ScheduleItem>): void {
    onChange(schedules.map((schedule) => (schedule.id === id ? { ...schedule, ...patch } : schedule)))
  }

  const draftSignature = (item: ScheduleItem): string => JSON.stringify({ ...item, id: '' })

  function closeEditor(): void {
    if (selected && draft?.id === selected.id && draft.signature === draftSignature(selected)) {
      onChange(schedules.filter((schedule) => schedule.id !== selected.id))
    }
    setDraft(null)
    setSelectedId(null)
  }

  function deleteSelected(): void {
    if (!selected) return
    onChange(schedules.filter((schedule) => schedule.id !== selected.id))
    setDraft(null)
    setSelectedId(null)
  }

  function add(presetIndex: 'blank' | 'countdown' | number): void {
    if (schedules.length >= limit) return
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
    setDraft(presetIndex === 'blank' ? { id, signature: draftSignature(item) } : null)
    setSelectedId(id)
  }

  useEffect(() => {
    if (selectedId && !schedules.some((item) => item.id === selectedId)) setSelectedId(null)
    if (draft && !schedules.some((item) => item.id === draft.id)) setDraft(null)
  }, [schedules, selectedId, draft])

  return (
    <>
      {schedules.length > 0 && (
        <SummaryStrip
          items={[
            { label: '已启用', value: `${schedules.filter((item) => item.enabled).length}/${schedules.length}`, icon: <Bell /> },
            { label: '今日打卡', value: `${schedules.reduce((sum, item) => sum + (todayByItem[item.id] ?? 0), 0)} 次`, icon: <Target /> },
            { label: '下一个', value: nextAt ? formatDistance(nextAt, now) : '暂无', tone: nextAt ? 'primary' : 'default', icon: <CalendarDays /> }
          ]}
        />
      )}
      <PageActions>
        <div className="flex items-center gap-2.5">
          {schedules.length >= limit && (
            <span className="text-note text-muted-foreground">已达上限 {limit} 条</span>
          )}
          <CreateMenu
            label="新建日程"
            options={createOptions}
            disabled={schedules.length >= limit}
            title={schedules.length >= limit ? `最多 ${limit} 条日程` : undefined}
            onSelect={add}
          />
        </div>
      </PageActions>

      {schedules.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
          {schedules.map((item, index) => (
            <Disclosure key={item.id} open animateOnMount={arrived.has(item.id)}>
              <ScheduleRow
                item={item}
                done={todayByItem[item.id] ?? 0}
                muted={(mutedItems[item.id] ?? 0) > now}
                onUnmute={onUnmute ? () => onUnmute(item.id) : undefined}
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
          onClose={closeEditor}
          onDelete={deleteSelected}
        />
      )}
    </>
  )
}

function ScheduleRow({ item, done, muted, onUnmute, selected, divided, onChange, onEdit, onTest }: {
  item: ScheduleItem
  done: number
  muted: boolean
  onUnmute?: () => void
  selected: boolean
  divided: boolean
  onChange: (patch: Partial<ScheduleItem>) => void
  onEdit: () => void
  onTest: () => void
}): React.JSX.Element {
  return (
    <article data-item-id={item.id} className={cn(
      'group/row flex min-h-[70px] items-center gap-3 px-3.5 py-2.5 transition-colors',
      divided && 'border-t border-border',
      !selected && 'hover:bg-accent/40',
      selected && 'bg-accent/55'
    )}>
      <Switch
        checked={item.enabled}
        aria-label={item.enabled ? `停用${item.name}` : `启用${item.name}`}
        onCheckedChange={(value) => onChange({ enabled: value })}
      />
      <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" title={item.name} onClick={onEdit}>
        <span className="flex min-w-0 items-center gap-2">
          <span className={cn('truncate text-sm font-medium', !item.enabled && 'text-muted-foreground')}>{item.name || '未命名日程'}</span>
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
      {muted && (
        <Tooltip label="点击恢复今日提醒">
          <button
            type="button"
            onClick={onUnmute}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-warning/30 bg-warning/10 px-2 py-1 text-note text-warning transition-colors hover:bg-warning/20"
          >
            <BellOff className="size-3" />
            今日已静默
          </button>
        </Tooltip>
      )}
      <div className={cn('flex shrink-0 items-center opacity-60 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100', selected && 'opacity-100')}>
        <Tooltip label="测试这条">
          <Button variant="ghost" size="icon" aria-label={`测试${item.name}`} onClick={onTest}>
            <Play />
          </Button>
        </Tooltip>
        <Tooltip label="编辑日程">
          <Button variant="ghost" size="icon" aria-label={`编辑${item.name}`} onClick={onEdit}>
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
  const [texts, setTexts] = useState<string[]>(item.texts)
  const [nightTexts, setNightTexts] = useState<string[]>(item.nightTexts ?? [])
  const [deleteArmed, setDeleteArmed] = useState(false)
  const lastCommitted = useRef({ name: item.name, texts: item.texts, nightTexts: item.nightTexts ?? [] })
  const isOnce = !!item.date
  const onceAt = isOnce ? new Date(`${item.date}T${item.time}:00`).getTime() : 0
  const onceInPast = isOnce && Number.isFinite(onceAt) && onceAt <= Date.now()

  function commitDrafts(): void {
    const previous = lastCommitted.current
    if (
      name === previous.name &&
      JSON.stringify(texts) === JSON.stringify(previous.texts) &&
      JSON.stringify(nightTexts) === JSON.stringify(previous.nightTexts)
    ) return
    lastCommitted.current = { name, texts, nightTexts }
    onChange({
      name: name.trim() || '未命名日程',
      texts,
      nightTexts
    })
  }

  function close(): void {
    commitDrafts()
    onClose()
  }

  function saveTexts(next: string[]): void {
    setTexts(next)
    lastCommitted.current = { ...lastCommitted.current, texts: next }
    onChange({ texts: next })
  }

  function saveNightTexts(next: string[]): void {
    setNightTexts(next)
    lastCommitted.current = { ...lastCommitted.current, nightTexts: next }
    onChange({ nightTexts: next })
  }

  function toggleWeekday(value: number): void {
    const selected = new Set(item.weekdays)
    if (selected.has(value)) selected.delete(value)
    else selected.add(value)
    onChange({ weekdays: [...selected] })
  }

  return (
    <EditorSheet
      open
      title={name || '未命名日程'}
      description="定时日程"
      onClose={close}
      deletion={{
        label: '删除日程',
        confirmText: `确定删除“${item.name}”？删除后这条日程的打卡记录仍留在统计里。`,
        armed: deleteArmed,
        onArm: setDeleteArmed,
        onConfirm: onDelete
      }}
    >
      <EditorSection icon={<Settings2 />} title="基础">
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
        <EditorRow
          label="触发时间"
          error={onceInPast ? '这个时刻已经过去，单次日程不会触发；请改时间或关闭单次' : undefined}
        >
          <TimeField value={item.time} onChange={(value) => onChange({ time: value })} label="触发时间" />
        </EditorRow>
        <EditorRow label="单次日程" hint="触发后自动停用，关闭则按星期重复">
          <SettingsSwitch checked={isOnce} onCheckedChange={(value) => onChange(value ? { date: item.date ?? todayIso() } : { date: undefined })} />
        </EditorRow>
        {isOnce ? (
          <EditorRow label="触发日期">
            <DatePicker value={item.date ?? todayIso()} min={todayIso()} onChange={(date) => onChange({ date })} label="触发日期" />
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

      <EditorSection icon={<MessageSquareText />} title="内容">
        <TextPoolEditor
          label="普通文案"
          value={texts}
          onChange={saveTexts}
          maxItems={20}
          presets={SCHEDULE_TEXT_PRESETS}
          suggestedPreset={name.trim() || item.name}
          placeholder="输入自定义文案，回车添加"
          emptyHint="留空时使用内置文案"
          hint="触发时随机抽一条显示"
        />
        <TextPoolEditor
          label="夜间文案"
          value={nightTexts}
          onChange={saveNightTexts}
          maxItems={10}
          presets={NIGHT_TEXT_PRESETS}
          suggestedPreset={name.trim() || item.name}
          placeholder="输入夜间文案，回车添加"
          emptyHint="留空时沿用普通文案"
          hint="22:00 至 06:00 优先使用"
        />
      </EditorSection>

      <EditorSection icon={<Target />} title="目标与提醒方式">
        <EditorRow label="每日目标" hint={item.dailyGoal ? undefined : '关闭后仍记录打卡'}>
          <SettingsSwitch
            checked={Boolean(item.dailyGoal)}
            onCheckedChange={(value) => onChange({ dailyGoal: value ? (item.dailyGoal ?? 1) : undefined })}
          />
        </EditorRow>
        {Boolean(item.dailyGoal) && (
          <EditorRow label="目标次数">
            <DragStepper value={item.dailyGoal} min={1} max={99} allowEmpty={false} onChange={(value) => onChange({ dailyGoal: value })} />
          </EditorRow>
        )}
        <EditorRow label="重要程度">
          <Select value={item.priority ?? 'normal'} onValueChange={(value) => onChange({ priority: value === 'high' ? 'high' : undefined })}>
            <SelectTrigger className="min-w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">普通</SelectItem>
              <SelectItem value="high">重要</SelectItem>
            </SelectContent>
          </Select>
        </EditorRow>
        <EditorRow label="提示音色">
          <Select value={item.soundPreset ?? 'global'} onValueChange={(value) => onChange({ soundPreset: value === 'global' ? undefined : (value as SoundPreset) })}>
            <SelectTrigger className="min-w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="global">跟随全局</SelectItem>
              {SOUND_PRESETS.map((preset) => <SelectItem key={preset.value} value={preset.value}>{preset.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </EditorRow>
        <EditorRow label="语音内容" hint="按名称和文案自动匹配">
          <Select
            value={item.voiceClip ?? 'auto'}
            onValueChange={(value) => onChange({ voiceClip: value === 'auto' ? undefined : (value as VoiceClipChoice) })}
          >
            <SelectTrigger className="min-w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              {VOICE_CLIP_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </EditorRow>
      </EditorSection>

      <EditorSection icon={<SlidersHorizontal />} title="高级">
        <EditorRow label="忽略安静时段" hint="适合睡觉、服药等必须触发的日程">
          <SettingsSwitch checked={item.ignoreQuiet} onCheckedChange={(value) => onChange({ ignoreQuiet: value })} />
        </EditorRow>
        <EditorRow label="系统通知" hint="除弹幕外额外发一条系统通知">
          <SettingsSwitch
            checked={item.systemNotify ?? false}
            onCheckedChange={(value) => onChange({ systemNotify: value || undefined })}
          />
        </EditorRow>
      </EditorSection>

    </EditorSheet>
  )
}


