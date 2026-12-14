import { useEffect, useRef, useState } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { Activity, Bell, Clock3, Flag, HelpCircle, Lock, MessageSquareText, Pencil, Play, Plus, Settings2, SlidersHorizontal, Target } from 'lucide-react'
import type { ReminderItem, SoundPreset, VoiceClipChoice } from '@shared/types'
import { builtinTextsForReminder, isKegelPreset, REMINDER_PRESETS } from '@shared/templates'
import { CreateMenu, type CreateMenuOption } from '@/components/create-menu'
import { GridSelect } from '@/components/grid-select'
import PageActions from '@/components/page-actions'
import { Disclosure } from '@/components/disclosure'
import { useArrivedIds } from '@/lib/arrived'
import { EditorRow, EditorSection, EditorSheet, Field } from '@/components/editor-sheet'
import { DragStepper } from '@/components/drag-stepper'
import { AnchorTimeField, IntervalField } from '@/components/time-picker'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { SettingsSwitch } from '@/components/settings-switch'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { formatClock, formatDistance } from '@/lib/format'
import SummaryStrip from '@/components/summary-strip'
import { SOUND_PRESETS } from '../audio/chime'
import { VOICE_CLIP_OPTIONS } from '../audio/voice-options'
import { newId, splitLines } from './util'

/** 间隔里最常用的四项，展开时排在最上面 */
const INTERVAL_COMMON = ['900', '1800', '3600', '7200']

const INTERVAL_PRESETS: Array<{ value: number; label: string }> = [
  { value: 300, label: '5 分钟' },
  { value: 900, label: '15 分钟' },
  { value: 1800, label: '30 分钟' },
  { value: 2700, label: '45 分钟' },
  { value: 3600, label: '1 小时' },
  { value: 5400, label: '1.5 小时' },
  { value: 7200, label: '2 小时' },
  { value: 10800, label: '3 小时' },
  { value: 14400, label: '4 小时' },
  { value: 21600, label: '6 小时' },
  { value: 43200, label: '12 小时' },
  { value: 86400, label: '24 小时' }
]

/** 节奏卡：收紧秒数与每组次数；默认 3 秒 / 10 次，跟浮层里的回退值保持一致 */
const KEGEL_HOLD_DEFAULT = 3
const KEGEL_HOLD_OPTIONS = [3, 5, 8]
const KEGEL_REPS_DEFAULT = 10
const KEGEL_REPS_OPTIONS = [10, 15]

/** 导入的备份可能给出选项之外的数字：一并列出来，否则下拉框会显示空白 */
function withCurrent(fallback: number, options: number[], current?: number): number[] {
  const value = current ?? fallback
  return options.includes(value) ? options : [...options, value].sort((a, b) => a - b)
}

function defaultGoalFor(name: string): number {
  return REMINDER_PRESETS.find((preset) => preset.name === name.trim())?.dailyGoal ?? 1
}

const CREATE_OPTIONS: Array<CreateMenuOption<'blank' | number>> = [
  { value: 'blank', label: '空白提醒', hint: '从默认的 30 分钟间隔开始配置' },
  ...REMINDER_PRESETS.map((preset, index) => ({
    value: index,
    label: preset.name,
    hint: `每 ${preset.intervalMinutes} 分钟，包含预设文案`
  }))
]

interface Props {
  /** 今日各项打卡数 */
  todayByItem?: Record<string, number>
  /** 后端上限；到顶时禁用新增，避免静默截断 */
  limit: number
  reminders: ReminderItem[]
  onChange: (next: ReminderItem[]) => void
  onTest: (id: string) => void
  /** 从别的页（目标页）点进来时要直接展开编辑的条目 id */
  focusId?: string | null
  onFocusHandled?: () => void
}

export default function RemindersSection({
  todayByItem = {},
  limit,
  reminders,
  onChange,
  onTest,
  focusId,
  onFocusHandled
}: Props): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 从目标页跳进来：展开那一条的编辑面板，再把请求清掉
  useEffect(() => {
    if (!focusId) return
    setSelectedId(focusId)
    onFocusHandled?.()
  }, [focusId, onFocusHandled])
  const [draft, setDraft] = useState<{ id: string; signature: string } | null>(null)
  const selected = reminders.find((item) => item.id === selectedId) ?? null
  const arrived = useArrivedIds(reminders.map((item) => item.id))
  /** 摘要条要的两个数：今天已经打卡多少次、下一条什么时候响 */
  const [nextAt, setNextAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let alive = true
    const enabled = reminders.filter((item) => item.enabled)
    const refresh = (): void => {
      setNow(Date.now())
      if (enabled.length === 0) {
        setNextAt(null)
        return
      }
      void Promise.all(enabled.map((item) => window.notifyAPI.nextFireFor(item.id).catch(() => null))).then((times) => {
        if (!alive) return
        const soonest = times
          .filter((time): time is number => typeof time === 'number' && time > Date.now())
          .sort((a, b) => a - b)[0]
        setNextAt(soonest ?? null)
      })
    }
    refresh()
    const timer = setInterval(refresh, 60_000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [reminders])
  const createOptions = CREATE_OPTIONS.map((option) => {
    if (typeof option.value !== 'number') return option
    const preset = REMINDER_PRESETS[option.value]
    return reminders.some((item) => item.name.trim() === preset.name)
      ? { ...option, hint: `${option.hint} · 已有同名提醒` }
      : option
  })

  function update(id: string, patch: Partial<ReminderItem>): void {
    onChange(reminders.map((reminder) => (reminder.id === id ? { ...reminder, ...patch } : reminder)))
  }

  const draftSignature = (item: ReminderItem): string => JSON.stringify({ ...item, id: '' })

  function closeEditor(): void {
    if (selected && draft?.id === selected.id && draft.signature === draftSignature(selected)) {
      onChange(reminders.filter((reminder) => reminder.id !== selected.id))
    }
    setDraft(null)
    setSelectedId(null)
  }

  function deleteSelected(): void {
    if (!selected) return
    onChange(reminders.filter((reminder) => reminder.id !== selected.id))
    setDraft(null)
    setSelectedId(null)
  }

  function add(presetIndex: number | null): void {
    if (reminders.length >= limit) return
    const preset = presetIndex === null ? null : REMINDER_PRESETS[presetIndex]
    const id = newId()
    const item: ReminderItem = {
      id,
      name: preset?.name ?? '新提醒',
      enabled: true,
      intervalSeconds: preset ? preset.intervalMinutes * 60 : 1800,
      texts: preset ? [...preset.texts] : [],
      dailyGoal: preset?.dailyGoal,
      // 提肛预设直接带节奏卡；预设本身不带 kegel 字段，按名字判定
      kegel: isKegelPreset(preset?.name ?? '') || undefined,
      // 跟着做的练习不适合同时播语音，默认关掉，要开可以在编辑器里改
      voiceClip: isKegelPreset(preset?.name ?? '') ? 'off' : undefined
    }
    onChange([...reminders, item])
    setDraft(preset ? null : { id, signature: draftSignature(item) })
    setSelectedId(id)
  }

  useEffect(() => {
    if (selectedId && !reminders.some((item) => item.id === selectedId)) setSelectedId(null)
    if (draft && !reminders.some((item) => item.id === draft.id)) setDraft(null)
  }, [reminders, selectedId, draft])

  return (
    <>
      {reminders.length > 0 && (
        <SummaryStrip
          items={[
            { label: '已启用', value: `${reminders.filter((item) => item.enabled).length}/${reminders.length}`, icon: <Bell /> },
            { label: '今日打卡', value: `${reminders.reduce((sum, item) => sum + (todayByItem[item.id] ?? 0), 0)} 次`, icon: <Target /> },
            { label: '下一个', value: nextAt ? formatDistance(nextAt, now) : '暂无', tone: nextAt ? 'primary' : 'default', icon: <Clock3 /> }
          ]}
        />
      )}
      <PageActions>
        <div data-tour="create" className="flex items-center gap-2.5">
          {reminders.length >= limit && (
            <span className="text-note text-muted-foreground">已达上限 {limit} 条</span>
          )}
          <CreateMenu
            label="新建提醒"
            options={createOptions}
            disabled={reminders.length >= limit}
            title={reminders.length >= limit ? `最多 ${limit} 条提醒` : undefined}
            onSelect={(value) => add(value === 'blank' ? null : value)}
          />
        </div>
      </PageActions>

      {reminders.length > 0 ? (
        <div data-tour="reminders" className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
          {reminders.map((item, index) => (
            <Disclosure key={item.id} open animateOnMount={arrived.has(item.id)}>
              <ReminderRow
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
          <p className="text-sm font-medium">还没有间隔提醒</p>
          <p className="mt-1 text-xs text-muted-foreground">从右上角添加一个空白提醒或使用预设</p>
        </div>
      )}

      {selected && (
        <ReminderEditor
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

function ReminderRow({ item, done, selected, divided, onChange, onEdit, onTest }: {
  item: ReminderItem
  done: number
  selected: boolean
  divided: boolean
  onChange: (patch: Partial<ReminderItem>) => void
  onEdit: () => void
  onTest: () => void
}): React.JSX.Element {
  const [nextAt, setNextAt] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    const refresh = (): void => {
      void window.notifyAPI.nextFireFor(item.id).then((time) => {
        if (alive) setNextAt(time)
      }).catch(() => {
        if (alive) setNextAt(null)
      })
    }
    refresh()
    const timer = setInterval(refresh, 60_000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [item.id, item.intervalSeconds, item.anchorAt, item.enabled])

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
          <span className={cn('truncate text-sm font-medium', !item.enabled && 'text-muted-foreground')}>{item.name || '未命名提醒'}</span>
          {item.priority === 'high' && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-warning/12 px-1.5 py-0.5 text-note text-warning">
              <Flag className="size-3" />重要
            </span>
          )}
          {item.strict && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-destructive/10 px-1.5 py-0.5 text-note text-destructive-strong">
              <Lock className="size-3" />严格
            </span>
          )}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-note text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Clock3 className="size-3" />每 {describeSeconds(item.intervalSeconds)}</span>
          <span className="tabular-nums">{item.enabled ? `下次 ${formatNext(nextAt)}` : '已暂停'}</span>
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
      <div className={cn('flex shrink-0 items-center opacity-60 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100', selected && 'opacity-100')}>
        <Tooltip label="测试这条">
          <Button variant="ghost" size="icon" aria-label={`测试${item.name}`} onClick={onTest}>
            <Play />
          </Button>
        </Tooltip>
        <Tooltip label="编辑提醒">
          <Button variant="ghost" size="icon" aria-label={`编辑${item.name}`} onClick={onEdit}>
            <Pencil />
          </Button>
        </Tooltip>
      </div>
    </article>
  )
}

function ReminderEditor({ item, onChange, onClose, onDelete }: {
  item: ReminderItem
  onChange: (patch: Partial<ReminderItem>) => void
  onClose: () => void
  onDelete: () => void
}): React.JSX.Element {
  const [name, setName] = useState(item.name)
  const [texts, setTexts] = useState(item.texts.join('\n'))
  const [nightTexts, setNightTexts] = useState((item.nightTexts ?? []).join('\n'))
  const [deleteArmed, setDeleteArmed] = useState(false)
  const [intervalError, setIntervalError] = useState('')
  const lastCommitted = useRef({ name: item.name, texts: item.texts.join('\n'), nightTexts: (item.nightTexts ?? []).join('\n') })
  const { d, h, m, s } = decompose(item.intervalSeconds)
  const presetMatch = INTERVAL_PRESETS.find((preset) => preset.value === item.intervalSeconds)
  const selectValue = presetMatch ? String(presetMatch.value) : 'custom'
  /** 精调只在用户明确要自定义时出现；选预设时它整行消失，两个编辑器不再同屏 */
  const [customInterval, setCustomInterval] = useState(selectValue === 'custom')

  function commitDrafts(): void {
    const previous = lastCommitted.current
    if (name === previous.name && texts === previous.texts && nightTexts === previous.nightTexts) return
    lastCommitted.current = { name, texts, nightTexts }
    onChange({
      name: name.trim() || '未命名提醒',
      texts: splitLines(texts),
      nightTexts: splitLines(nightTexts)
    })
  }

  function close(): void {
    commitDrafts()
    onClose()
  }

  function setIntervalParts(part: Partial<{ d: number; h: number; m: number; s: number }>): void {
    const next = { ...decompose(item.intervalSeconds), ...part }
    const total = next.d * 86_400 + next.h * 3600 + next.m * 60 + next.s
    if (total < 5) {
      // 静默 clamp 会写出用户没同意的「每 5 秒」，所以拦住并说明
      setIntervalError('间隔至少 5 秒，太短的提醒会互相盖掉')
      return
    }
    setIntervalError('')
    onChange({ intervalSeconds: total })
  }

  function insertBuiltin(text: string): void {
    const next = texts.trim() ? `${texts.trimEnd()}\n${text}` : text
    setTexts(next)
    lastCommitted.current = { ...lastCommitted.current, texts: next }
    onChange({ texts: splitLines(next) })
  }

  return (
    <EditorSheet
      open
      title={name || '未命名提醒'}
      description="间隔提醒"
      onClose={close}
      deletion={{
        label: '删除提醒',
        confirmText: `确定删除“${item.name}”？删除后这条提醒的打卡记录仍留在统计里。`,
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
            placeholder="提醒名称"
            onChange={(event) => setName(event.target.value)}
            onBlur={commitDrafts}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </Field>
        <EditorRow label="启用提醒">
          <SettingsSwitch checked={item.enabled} onCheckedChange={(value) => onChange({ enabled: value })} />
        </EditorRow>
        <EditorRow label="提醒间隔">
          {/* 12 个预设排成一行太长：常用的四个在上面，其余收进「更多」 */}
          <GridSelect
            label="提醒间隔"
            value={selectValue}
            options={[
              ...INTERVAL_PRESETS.map((preset) => ({ value: String(preset.value), label: preset.label })),
              { value: 'custom', label: presetMatch ? '自定义…' : `自定义 · ${describeSeconds(item.intervalSeconds)}` }
            ]}
            common={INTERVAL_COMMON}
            className="min-w-40"
            onValueChange={(value) => {
              if (value === 'custom') {
                setCustomInterval(true)
                return
              }
              setCustomInterval(false)
              setIntervalError('')
              onChange({ intervalSeconds: Number(value) })
            }}
          />
        </EditorRow>
        <Disclosure open={customInterval}>
          <Field label="时间精调" hint="预设之外的精确间隔" error={intervalError || undefined}>
            <IntervalField text={describeSeconds(item.intervalSeconds)} parts={{ d, h, m, s }} onParts={setIntervalParts} />
          </Field>
        </Disclosure>
      </EditorSection>

      <EditorSection icon={<MessageSquareText />} title="内容" hint="每行一条，触发时随机选取；留空则使用内置文案">
        <div data-setting="普通文案" className="flex flex-col gap-1.5 py-2.5">
          <span className="flex items-center gap-1.5 text-sm">
            普通文案
            <BuiltinTextHelp name={name.trim() || item.name} onInsert={insertBuiltin} />
          </span>
          <Textarea
            aria-label="普通文案"
            rows={4}
            value={texts}
            placeholder="例如：起来活动一下吧"
            onChange={(event) => setTexts(event.target.value)}
            onBlur={commitDrafts}
          />
        </div>
        <Field label="夜间文案" hint="22:00 至 06:00 优先使用，留空则沿用普通文案">
          <Textarea rows={3} value={nightTexts} placeholder="例如：时间不早了，注意休息" onChange={(event) => setNightTexts(event.target.value)} onBlur={commitDrafts} />
        </Field>
      </EditorSection>

      <EditorSection icon={<Target />} title="目标与提醒方式">
        <EditorRow
          label="每日目标"
          hint={item.dailyGoal ? '达到后今天这一项算完成' : '关闭后仍会记录打卡，只是不统计目标'}
        >
          <SettingsSwitch
            checked={Boolean(item.dailyGoal)}
            onCheckedChange={(value) => onChange({ dailyGoal: value ? (item.dailyGoal ?? defaultGoalFor(name)) : undefined })}
          />
        </EditorRow>
        {Boolean(item.dailyGoal) && (
          <EditorRow label="目标次数" hint="每天达到这个次数就算完成">
            <DragStepper value={item.dailyGoal} min={1} max={99} allowEmpty={false} onChange={(value) => onChange({ dailyGoal: value })} />
          </EditorRow>
        )}
        <EditorRow label="重要程度" hint="重要提醒显示更醒目，可联动系统通知">
          <Select value={item.priority ?? 'normal'} onValueChange={(value) => onChange({ priority: value === 'high' ? 'high' : undefined })}>
            <SelectTrigger className="min-w-28"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="normal">普通</SelectItem>
              <SelectItem value="high">重要</SelectItem>
            </SelectContent>
          </Select>
        </EditorRow>
        <EditorRow label="提示音色">
          {/* 和设置页同一套两列网格：12 个选项排成一行太长 */}
          <GridSelect
            label="提示音色"
            value={item.soundPreset ?? 'global'}
            options={[{ value: 'global', label: '跟随全局', group: '通用' }, ...SOUND_PRESETS]}
            grouped
            onValueChange={(value) => onChange({ soundPreset: value === 'global' ? undefined : (value as SoundPreset) })}
          />
        </EditorRow>
        <EditorRow label="语音内容" hint="自动匹配会根据提醒名称和文案选择；可单独关闭这条提醒的语音">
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

      {item.kegel && (
        <EditorSection icon={<Activity />} title="节奏卡" hint="这条提醒不飘弹幕，在右下角跟着收紧/放松">
          <EditorRow label="收紧时长" hint="放松用的是同样秒数">
            <Select
              value={String(item.kegelHoldSec ?? KEGEL_HOLD_DEFAULT)}
              onValueChange={(value) => onChange({ kegelHoldSec: Number(value) })}
            >
              <SelectTrigger className="min-w-28"><SelectValue /></SelectTrigger>
              <SelectContent>
                {withCurrent(KEGEL_HOLD_DEFAULT, KEGEL_HOLD_OPTIONS, item.kegelHoldSec).map((sec) => (
                  <SelectItem key={sec} value={String(sec)}>{sec} 秒</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </EditorRow>
          <EditorRow label="每组次数" hint="做完这一组自动结束">
            <Select
              value={String(item.kegelReps ?? KEGEL_REPS_DEFAULT)}
              onValueChange={(value) => onChange({ kegelReps: Number(value) })}
            >
              <SelectTrigger className="min-w-28"><SelectValue /></SelectTrigger>
              <SelectContent>
                {withCurrent(KEGEL_REPS_DEFAULT, KEGEL_REPS_OPTIONS, item.kegelReps).map((reps) => (
                  <SelectItem key={reps} value={String(reps)}>{reps} 次</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </EditorRow>
          <EditorRow label="文案" hint="低调只改卡片标题，不动提醒内容">
            <Select
              value={item.kegelDiscreet ? 'discreet' : 'plain'}
              onValueChange={(value) => onChange({ kegelDiscreet: value === 'discreet' || undefined })}
            >
              <SelectTrigger className="min-w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="plain">直白（提肛练习）</SelectItem>
                <SelectItem value="discreet">低调（静力练习）</SelectItem>
              </SelectContent>
            </Select>
          </EditorRow>
        </EditorSection>
      )}

      <EditorSection icon={<SlidersHorizontal />} title="高级" hint="少用的排程与送达细节">
        <EditorRow label="严格模式" hint="强提醒：进右下角常驻栈，只能完成或贪睡">
          <SettingsSwitch checked={item.strict ?? false} onCheckedChange={(value) => onChange({ strict: value || undefined })} />
        </EditorRow>
        <EditorRow label="常驻不消失" hint="弹幕飘完一遍会再飘一遍；角落卡片会一直留着，直到点完成或忽略">
          <SettingsSwitch checked={item.persist ?? false} onCheckedChange={(value) => onChange({ persist: value || undefined })} />
        </EditorRow>
        <EditorRow label="系统通知" hint="除弹幕外再发一条系统通知，弹幕被拦截时也能收到">
          <SettingsSwitch
            checked={item.systemNotify ?? false}
            onCheckedChange={(value) => onChange({ systemNotify: value || undefined })}
          />
        </EditorRow>
        <Field label="起始时间" hint="拖动尺子定一个锚点，之后按整周期顺延">
          <div className="flex flex-col gap-2">
            <AnchorTimeField value={item.anchorAt} onChange={(milliseconds) => onChange({ anchorAt: milliseconds })} />
            {item.anchorAt && (
              <Button variant="link" size="sm" className="h-auto self-start p-0" onClick={() => onChange({ anchorAt: undefined })}>
                恢复从当前时间起算
              </Button>
            )}
          </div>
        </Field>
      </EditorSection>

    </EditorSheet>
  )
}



function BuiltinTextHelp({ name, onInsert }: {
  name: string
  onInsert: (text: string) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const { label, texts } = builtinTextsForReminder(name)
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label="查看内置文案"
          title="查看内置文案"
          className="relative flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors after:absolute after:-inset-1 after:content-[''] hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <HelpCircle className="size-3.5" aria-hidden="true" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          align="start"
          sideOffset={6}
          aria-label="内置文案"
          className="z-50 w-72 rounded-lg border border-border bg-popover p-2 shadow-[var(--neu-raised)]"
        >
          <p className="text-xs font-medium">内置文案 · {label}</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">留空时会从这里随机挑一条；点一条插入到普通文案。</p>
          <div className="mt-2 flex max-h-56 flex-col gap-0.5 overflow-y-auto">
            {texts.map((text) => (
              <button
                key={text}
                type="button"
                onClick={() => {
                  onInsert(text)
                  setOpen(false)
                }}
                className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs leading-relaxed transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                <Plus className="mt-0.5 size-3 flex-none text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0">{text}</span>
              </button>
            ))}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

function formatNext(at: number | null): string {
  return at ? formatClock(at) : '待计算'
}

function decompose(seconds: number): { d: number; h: number; m: number; s: number } {
  return {
    d: Math.floor(seconds / 86_400),
    h: Math.floor((seconds % 86_400) / 3600),
    m: Math.floor((seconds % 3600) / 60),
    s: seconds % 60
  }
}

function describeSeconds(seconds: number): string {
  const { d, h, m, s } = decompose(seconds)
  const parts: string[] = []
  if (d) parts.push(`${d} 天`)
  if (h) parts.push(`${h} 小时`)
  if (m) parts.push(`${m} 分钟`)
  if (s) parts.push(`${s} 秒`)
  return parts.join(' ') || `${seconds} 秒`
}
