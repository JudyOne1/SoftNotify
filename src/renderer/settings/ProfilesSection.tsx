import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Check, ChevronRight, Clock3, Layers3, Plus, Tag, Trash2, TriangleAlert } from 'lucide-react'
import type { Profile, ProfileAuto, ProfileAutoRule, ReminderItem, ScheduleItem } from '@shared/types'
import { profileInEffect } from '@shared/profile-core'
import { EditorSection, EditorSheet, Field } from '@/components/editor-sheet'
import { PageMenu } from '@/components/page-menu'
import { SettingsRow } from '@/settings/SettingsGroup'
import { Button } from '@/components/ui/button'
import { Disclosure } from '@/components/disclosure'
import { useArrivedIds } from '@/lib/arrived'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SettingsSwitch } from '@/components/settings-switch'
import { TimeField } from '@/components/time-picker'
import { cn } from '@/lib/utils'
import { WEEKDAYS, describeRepeat } from '@/lib/weekday'
import { memberCount, profilePreview, validMemberIds } from '@/lib/profile'

interface ItemRef {
  key: string
  name: string
  enabled: boolean
}

interface Props {
  profiles: Profile[]
  /** 后端上限；到顶时禁用创建，避免 pending 状态永远等不到新模式 */
  limit: number
  activeProfile: string | null
  profileAuto: ProfileAuto
  reminders: ReminderItem[]
  schedules: ScheduleItem[]
  onApply: (id: string) => void
  onClear: () => void
  onEnableAll: () => void
  onSave: (name: string) => Promise<void>
  onRename: (id: string, name: string) => Promise<void>
  onDelete: (id: string) => void
  onUpdateItems: (id: string, itemIds: string[]) => void
  onAutoChange: (next: ProfileAuto) => void
}

export default function ProfilesSection({
  profiles,
  limit,
  activeProfile,
  profileAuto,
  reminders,
  schedules,
  onApply,
  onClear,
  onEnableAll,
  onSave,
  onRename,
  onDelete,
  onUpdateItems,
  onAutoChange
}: Props): React.JSX.Element {
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [awaitingCreate, setAwaitingCreate] = useState(false)
  const [createError, setCreateError] = useState('')
  const [enableAllArmed, setEnableAllArmed] = useState(false)
  /** 「现在生效的是哪个」会随时间自己变，30 秒重新看一次表 */
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const arrived = useArrivedIds(profiles.map((profile) => profile.id))
  const knownIds = useRef(new Set(profiles.map((profile) => profile.id)))
  const selected = profiles.find((profile) => profile.id === selectedId) ?? null
  const reminderRefs: ItemRef[] = reminders.map((item) => ({ key: `r:${item.id}`, name: item.name, enabled: item.enabled }))
  const scheduleRefs: ItemRef[] = schedules.map((item) => ({ key: `s:${item.id}`, name: item.name, enabled: item.enabled }))
  const allRefs = [...reminderRefs, ...scheduleRefs]
  const inEffect = profileInEffect({ profiles, activeProfile, profileAuto }, now)

  function patchAuto(next: Partial<ProfileAuto>): void {
    onAutoChange({ ...profileAuto, ...next })
  }

  function updateRule(id: string, patch: Partial<ProfileAutoRule>): void {
    patchAuto({ rules: profileAuto.rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)) })
  }

  function addRule(): void {
    const free = profiles.find((p) => !profileAuto.rules.some((r) => r.profileId === p.id)) ?? profiles[0]
    if (!free) return
    patchAuto({
      rules: [...profileAuto.rules, { id: `a${Date.now()}`, profileId: free.id, weekdays: [1, 2, 3, 4, 5], start: '08:00', end: '18:00' }]
    })
  }

  function removeRule(id: string): void {
    patchAuto({ rules: profileAuto.rules.filter((rule) => rule.id !== id) })
  }

  function cancelCreate(): void {
    setCreating(false)
    setName('')
    setCreateError('')
  }

  async function save(): Promise<void> {
    const nextName = name.trim()
    if (!nextName) {
      setCreateError('先给模式起个名字')
      return
    }
    if (profiles.length >= limit) {
      setCreateError(`最多保存 ${limit} 个模式`)
      return
    }
    setAwaitingCreate(true)
    setCreateError('')
    try {
      await onSave(nextName)
      setName('')
      // 建完直接进编辑面板：空的模式没有意义，下一步一定是勾选
      setCreating(false)
    } catch {
      // 失败后必须把等待态放掉，否则创建按钮会一直灰着
      setAwaitingCreate(false)
      setCreateError('创建模式失败，请重试')
    }
  }

  useEffect(() => {
    if (awaitingCreate) {
      const added = profiles.find((profile) => !knownIds.current.has(profile.id))
      if (added) {
        setSelectedId(added.id)
        setAwaitingCreate(false)
      }
    }
    knownIds.current = new Set(profiles.map((profile) => profile.id))
  }, [awaitingCreate, profiles])

  useEffect(() => {
    if (selectedId && !profiles.some((profile) => profile.id === selectedId)) setSelectedId(null)
  }, [profiles, selectedId])

  return (
    <>
      <p className="mb-3 text-note leading-relaxed text-muted-foreground">
        模式是一组参与提醒的清单，切换它不会改动任何提醒自己的开关。待办提醒不在清单里，它按你定的时刻走。
      </p>

      <article className="mb-2 flex min-h-[70px] items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 shadow-[var(--neu-raised-sm)]">
        <span className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-md',
          activeProfile === null ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
        )}>
          {activeProfile === null ? <Check className="size-4" /> : <Layers3 className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">自定义组合</span>
          <span className="mt-1 block text-note text-muted-foreground">
            {activeProfile === null ? '当前使用' : '未启用'} · 每条提醒保持自己的开关
          </span>
        </div>
        <Button
          variant={activeProfile === null ? 'ghost' : 'secondary'}
          size="sm"
          disabled={activeProfile === null}
          title={activeProfile === null ? undefined : '解除当前模式，回到每条提醒自己的开关'}
          onClick={onClear}
        >
          {activeProfile === null ? '当前' : '解除模式'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          title="开启全部提醒与日程，并解除当前模式"
          onClick={() => setEnableAllArmed(true)}
        >
          全部启用
        </Button>
      </article>
      {enableAllArmed && (
        <div className="mb-2 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-3">
          <p className="text-note leading-relaxed text-warning">
            会开启所有提醒与日程，并解除当前模式；这次操作影响全部条目。
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setEnableAllArmed(false)}>
              取消
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEnableAllArmed(false)
                onEnableAll()
              }}
            >
              确认全部启用
            </Button>
          </div>
        </div>
      )}

      {profiles.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
          {profiles.map((profile, index) => {
            const itemCount = memberCount(allRefs, profile.itemIds)
            const active = activeProfile === profile.id
            const preview = profilePreview(allRefs, profile.itemIds)
            // 「会停响哪几项」放进悬停说明：原来它是一整块展开的预览，点一次「应用」
            // 会先把列表撑开、再让你去找「确认应用」，两步操作外加一次布局跳动。
            const muteHint = preview.mutes.length > 0
              ? `应用后会停响：${preview.mutes.map((item) => item.name).join('、')}`
              : '应用后所有勾选项都会响'
            return (
              <Disclosure key={profile.id} open animateOnMount={arrived.has(profile.id)}
                className={index > 0 ? 'border-t border-border' : undefined}>
                <article className="group/profile flex min-h-[70px] items-center gap-2 py-2.5 pr-3.5 pl-1.5">
                  {/* 整行就是「编辑这个模式」的入口：图标、名字、说明都在里面，
                      右边只留一个动作按钮（应用 / 当前）。 */}
                  <button
                    type="button"
                    onClick={() => setSelectedId(profile.id)}
                    title={muteHint}
                    aria-label={`编辑${profile.name}：共 ${itemCount} 项`}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]"
                  >
                    <span className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-md',
                      active ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                    )}>
                      {active ? <Check className="size-4" /> : <Layers3 className="size-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{profile.name}</span>
                      <span className="mt-1 block text-note text-muted-foreground">
                        {active
                          ? `当前使用 · 包含 ${itemCount} 项`
                          : `共 ${itemCount} 项 · 应用后 ${preview.mutes.length} 项停响`}
                      </span>
                    </span>
                    <ChevronRight
                      className="size-4 flex-none text-muted-foreground opacity-0 transition-opacity group-hover/profile:opacity-100 group-focus-within/profile:opacity-100"
                      aria-hidden="true"
                    />
                  </button>
                  <Button
                    variant={active ? 'ghost' : 'secondary'}
                    size="sm"
                    disabled={active}
                    title={active ? undefined : muteHint}
                    onClick={() => onApply(profile.id)}
                  >
                    {active ? '当前' : '应用'}
                  </Button>
                </article>
              </Disclosure>
            )
          })}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border px-5 py-10 text-center">
          <p className="text-sm font-medium">还没有模式</p>
          <p className="mt-1 text-xs text-muted-foreground">为常用的提醒组合创建一个模式</p>
        </div>
      )}

      {/* 新建收在列表末尾：平时只占一行「＋ 新建模式」，点开才出现输入框。
          常驻一个空输入框更像一张表单，也把「当前模式」挤到了第二屏。 */}
      <div className="mt-2 flex items-center gap-2">
        {creating ? (
          <>
            <Input
              autoFocus
              value={name}
              maxLength={20}
              placeholder="模式名，如：工作"
              aria-label="新模式名称"
              onChange={(event) => {
                setName(event.target.value)
                if (createError === '先给模式起个名字') setCreateError('')
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void save()
                if (event.key === 'Escape') cancelCreate()
              }}
            />
            <Button
              variant="default"
              size="sm"
              disabled={!name.trim() || awaitingCreate || profiles.length >= limit}
              title={profiles.length >= limit ? `最多 ${limit} 个模式` : !name.trim() ? '先输入模式名称' : undefined}
              className="disabled:opacity-40 disabled:shadow-none"
              onClick={() => void save()}
            >
              创建
            </Button>
            <Button variant="ghost" size="sm" onClick={cancelCreate}>
              取消
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="justify-start"
              disabled={profiles.length >= limit}
              title={profiles.length >= limit ? `最多 ${limit} 个模式` : undefined}
              onClick={() => setCreating(true)}
            >
              <Plus />
              新建模式
            </Button>
            <PageMenu label="模式设置" className="ml-auto">
              <SettingsRow
                label="什么时候自动切换"
                hint="到点自己换模式，开着时手动切换只维持到下一个时间点"
              >
                <SettingsSwitch checked={profileAuto.enabled} onCheckedChange={(v) => patchAuto({ enabled: v })} />
              </SettingsRow>
            </PageMenu>
          </>
        )}
      </div>

      {(createError || profiles.length >= limit) && (
        <p role={createError ? 'alert' : undefined} className="mt-1 text-note leading-relaxed text-destructive">
          {createError || `已达上限 ${limit} 个模式`}
        </p>
      )}

      {/* 开关收进齿轮后，这块要自己说清楚是什么；卡片表面与上面的模式列表同一套。
          关掉时 Disclosure 会 display:none，不会留下空档。 */}
      <Disclosure open={profileAuto.enabled} className="mt-4">
        <p className="mb-2 text-note leading-relaxed text-muted-foreground">
          自动切换按下面的顺序取第一条命中的规则，最多 8 条。
        </p>
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
          {profileAuto.rules.length === 0 ? (
            <p className="px-4 py-2.5 text-note leading-normal text-muted-foreground">
              还没有时间规则。加一条，比如「工作日 08:00–18:00 用工作模式」。
            </p>
          ) : (
            profileAuto.rules.map((rule) => (
              <RuleRow
                key={rule.id}
                rule={rule}
                profiles={profiles}
                onChange={(patch) => updateRule(rule.id, patch)}
                onDelete={() => removeRule(rule.id)}
              />
            ))
          )}
          <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-2.5">
            <Button
              variant="ghost"
              size="sm"
              disabled={profiles.length === 0 || profileAuto.rules.length >= 8}
              onClick={addRule}
            >
              <Plus />
              添加时间规则
            </Button>
            <span className="text-note text-muted-foreground">
              现在：
              {inEffect.profile
                ? `${inEffect.profile.name} · ${inEffect.source === 'auto' ? '定时' : '手动'}`
                : '无模式 · 各自独立'}
            </span>
          </div>
        </div>
      </Disclosure>

      {selected && (
        <ProfileEditor
          key={selected.id}
          profile={selected}
          active={activeProfile === selected.id}
          reminders={reminderRefs}
          schedules={scheduleRefs}
          onUpdateItems={(itemIds) => onUpdateItems(selected.id, itemIds)}
          onRename={(name) => onRename(selected.id, name)}
          onClose={() => setSelectedId(null)}
          onDelete={() => {
            setSelectedId(null)
            onDelete(selected.id)
          }}
        />
      )}
    </>
  )
}

function ProfileEditor({ profile, active, reminders, schedules, onUpdateItems, onRename, onClose, onDelete }: {
  profile: Profile
  active: boolean
  reminders: ItemRef[]
  schedules: ItemRef[]
  onUpdateItems: (itemIds: string[]) => void
  onRename: (name: string) => Promise<void>
  onClose: () => void
  onDelete: () => void
}): React.JSX.Element {
  const [deleteArmed, setDeleteArmed] = useState(false)
  const [name, setName] = useState(profile.name)
  const [renameError, setRenameError] = useState('')
  const knownKeys = new Set([...reminders, ...schedules].map((item) => item.key))
  const ghostIds = profile.itemIds.filter((id) => !knownKeys.has(id))

  function commitName(): void {
    const next = name.trim()
    if (!next) {
      setRenameError('模式名称不能为空')
      setName(profile.name)
      return
    }
    if (next === profile.name) return
    setRenameError('')
    void onRename(next).catch(() => {
      setRenameError('重命名失败，请重试')
      setName(profile.name)
    })
  }

  function close(): void {
    commitName()
    onClose()
  }

  function toggleItem(key: string): void {
    const selected = new Set(profile.itemIds)
    if (selected.has(key)) selected.delete(key)
    else selected.add(key)
    onUpdateItems([...selected])
  }

  return (
    <EditorSheet
      open
      title={profile.name}
      onClose={close}
      description={active
        ? '当前使用的模式'
        : `包含 ${memberCount([...reminders, ...schedules], profile.itemIds)} 项提醒`}
      deletion={{
        label: '删除模式',
        confirmText: (
          <>
            确定删除“{profile.name}”？
            {active && ' 它正在使用中，删除后所有提醒会回到各自独立的开关状态。'}
          </>
        ),
        armed: deleteArmed,
        onArm: setDeleteArmed,
        onConfirm: onDelete
      }}
    >
      {active && (
        <div className="mt-4 rounded-md bg-primary/10 px-3 py-2 text-xs leading-relaxed text-primary">
          当前模式正在使用，这里的勾选变化会立刻决定哪些提醒会响。
        </div>
      )}

      <EditorSection icon={<Tag />} title="名称">
        <Field label="模式名称" hint="最多 20 字" error={renameError || undefined}>
          <Input
            value={name}
            maxLength={20}
            onChange={(event) => {
              setName(event.target.value)
              setRenameError('')
            }}
            onBlur={commitName}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </Field>
      </EditorSection>

      <EditorSection icon={<Clock3 />} title="间隔提醒" hint="勾选 = 这个模式下参与响；不勾的切过来会停响">
        <ItemList items={reminders} selectedIds={profile.itemIds} onToggle={toggleItem} empty="还没有可选的间隔提醒" />
      </EditorSection>

      <EditorSection icon={<CalendarDays />} title="定时日程" hint="勾选 = 这个模式下参与响；不勾的切过来会停响">
        <ItemList items={schedules} selectedIds={profile.itemIds} onToggle={toggleItem} empty="还没有可选的定时日程" />
      </EditorSection>

      {ghostIds.length > 0 && (
        <EditorSection icon={<TriangleAlert />} title="失效引用" hint="这些成员对应的提醒或日程已经被删除">
          <div className="flex flex-wrap items-center gap-2 py-1">
            {ghostIds.map((id) => (
              <span key={id} className="rounded-md border border-border px-2 py-0.5 text-note text-muted-foreground line-through">
                {id}
              </span>
            ))}
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => onUpdateItems(validMemberIds([...reminders, ...schedules], profile.itemIds))}
            >
              <Trash2 />
              清除 {ghostIds.length} 项
            </Button>
          </div>
        </EditorSection>
      )}

    </EditorSheet>
  )
}

function ItemList({ items, selectedIds, onToggle, empty }: {
  items: ItemRef[]
  selectedIds: string[]
  onToggle: (key: string) => void
  empty: string
}): React.JSX.Element {
  if (items.length === 0) return <p className="py-2 text-xs text-muted-foreground">{empty}</p>

  return (
    <div>
      {items.map((item, index) => {
        const included = selectedIds.includes(item.key)
        return (
          <label key={item.key} className={cn('flex min-h-11 cursor-pointer items-center gap-3 py-2', index > 0 && 'border-t border-border')}>
            {/* 名字只取提醒名；「自己开关」是状态不是名字，交给 describedby，
                否则读屏会念成「喝水 自己开关：开，未选中」—— 状态被说了两遍 */}
            <Checkbox
              checked={included}
              aria-label={item.name}
              aria-describedby={`self-switch-${item.key}`}
              onCheckedChange={() => onToggle(item.key)}
            />
            <span className={cn('min-w-0 flex-1 truncate text-sm', !included && 'text-muted-foreground')} title={item.name}>{item.name}</span>
            <span id={`self-switch-${item.key}`} className="shrink-0 text-note text-muted-foreground">{item.enabled ? '自己开关：开' : '自己开关：关'}</span>
          </label>
        )
      })}
    </div>
  )
}

/** 一条定时规则：什么时候 · 用哪个模式 · 从几点到几点 */
function RuleRow({ rule, profiles, onChange, onDelete }: {
  rule: ProfileAutoRule
  profiles: Profile[]
  onChange: (patch: Partial<ProfileAutoRule>) => void
  onDelete: () => void
}): React.JSX.Element {
  const crosses = rule.start > rule.end
  const sameBounds = rule.start === rule.end

  function toggleDay(value: number): void {
    const selected = new Set(rule.weekdays)
    if (selected.has(value)) selected.delete(value)
    else selected.add(value)
    onChange({ weekdays: [...selected] })
  }

  return (
    <article className="border-t border-border px-4 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={rule.profileId} onValueChange={(v) => onChange({ profileId: v })}>
          <SelectTrigger className="h-8 min-w-28 text-ui" aria-label="要切换到的模式">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {profiles.map((profile) => <SelectItem key={profile.id} value={profile.id}>{profile.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <TimeField label="规则开始时间" value={rule.start} onChange={(v) => onChange({ start: v })} />
        <span className="text-note text-muted-foreground">{crosses ? '至次日' : '至'}</span>
        <TimeField label="规则结束时间" value={rule.end} onChange={(v) => onChange({ end: v })} />
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto"
          title="删除这条时间规则"
          aria-label="删除这条时间规则"
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {WEEKDAYS.map((weekday) => {
          const selected = rule.weekdays.includes(weekday.value)
          return (
            <button
              key={weekday.value}
              type="button"
              aria-label={`星期${weekday.label}`}
              aria-pressed={selected}
              onClick={() => toggleDay(weekday.value)}
              className={cn(
                'flex size-8 cursor-pointer items-center justify-center rounded-md text-xs transition-colors',
                selected
                  ? 'bg-primary/15 font-medium text-primary'
                  : 'border border-border text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              {weekday.label}
            </button>
          )
        })}
        <span className="ml-1 text-note text-muted-foreground">{describeRepeat(rule.weekdays)}</span>
      </div>
      {sameBounds && (
        <p role="alert" className="mt-1.5 text-note leading-normal text-destructive">
          开始与结束相同，这条规则任何时候都不会命中
        </p>
      )}
    </article>
  )
}


