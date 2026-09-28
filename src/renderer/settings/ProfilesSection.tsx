import { useEffect, useRef, useState } from 'react'
import { Check, Layers3, Pencil, Plus, Trash2 } from 'lucide-react'
import type { Profile, ReminderItem, ScheduleItem } from '@shared/types'
import { EditorSection, EditorSheet } from '@/components/editor-sheet'
import { Button } from '@/components/ui/button'
import { DeleteButton } from '@/components/delete-button'
import { Disclosure } from '@/components/disclosure'
import { useArrivedIds } from '@/lib/arrived'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { memberCount, profileDelta, validMemberIds } from '@/lib/profile'

interface ItemRef {
  key: string
  name: string
  enabled: boolean
}

interface Props {
  profiles: Profile[]
  activeProfile: string | null
  reminders: ReminderItem[]
  schedules: ScheduleItem[]
  onApply: (id: string) => void
  onClear: () => void
  onEnableAll: () => void
  onSave: (name: string) => void
  onDelete: (id: string) => void
  onUpdateItems: (id: string, itemIds: string[]) => void
}

export default function ProfilesSection({
  profiles,
  activeProfile,
  reminders,
  schedules,
  onApply,
  onClear,
  onEnableAll,
  onSave,
  onDelete,
  onUpdateItems
}: Props): React.JSX.Element {
  const [name, setName] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [awaitingCreate, setAwaitingCreate] = useState(false)
  const [previewId, setPreviewId] = useState<string | null>(null)
  const arrived = useArrivedIds(profiles.map((profile) => profile.id))
  const knownIds = useRef(new Set(profiles.map((profile) => profile.id)))
  const selected = profiles.find((profile) => profile.id === selectedId) ?? null
  const reminderRefs: ItemRef[] = reminders.map((item) => ({ key: `r:${item.id}`, name: item.name, enabled: item.enabled }))
  const scheduleRefs: ItemRef[] = schedules.map((item) => ({ key: `s:${item.id}`, name: item.name, enabled: item.enabled }))
  const allRefs = [...reminderRefs, ...scheduleRefs]

  function save(): void {
    const nextName = name.trim()
    if (!nextName) return
    setAwaitingCreate(true)
    onSave(nextName)
    setName('')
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
      <div className="mb-3 flex gap-2">
        <Input
          value={name}
          maxLength={20}
          placeholder="模式名，如：工作"
          aria-label="新模式名称"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save()
          }}
        />
        <Button variant="default" size="sm" disabled={!name.trim() || awaitingCreate} onClick={save}>
          <Plus />创建模式
        </Button>
      </div>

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
        <Button variant={activeProfile === null ? 'ghost' : 'secondary'} size="sm" disabled={activeProfile === null} onClick={onClear}>
          {activeProfile === null ? '当前' : '应用'}
        </Button>
        <Button variant="ghost" size="sm" onClick={onEnableAll} title="强制启用全部提醒与日程">全部启用</Button>
      </article>

      {profiles.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
          {profiles.map((profile, index) => {
            const itemCount = memberCount(allRefs, profile.itemIds)
            const active = activeProfile === profile.id
            const delta = profileDelta(allRefs, profile.itemIds)
            const previewing = previewId === profile.id
            return (
              <Disclosure key={profile.id} open animateOnMount={arrived.has(profile.id)}
                className={index > 0 ? 'border-t border-border' : undefined}>
                <article className={cn('flex min-h-[70px] items-center gap-3 px-3.5 py-2.5', previewing && 'bg-accent/40')}>
                  <span className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-md',
                    active ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                  )}>
                    {active ? <Check className="size-4" /> : <Layers3 className="size-4" />}
                  </span>
                  <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" onClick={() => setSelectedId(profile.id)}>
                    <span className="block truncate text-sm font-medium">{profile.name}</span>
                    <span className="mt-1 block text-note text-muted-foreground">
                      {active
                        ? `当前使用 · 包含 ${itemCount} 项`
                        : `共 ${itemCount} 项 · 应用后停用 ${delta.disable.length} 项`}
                    </span>
                  </button>
                  <Button
                    variant={active ? 'ghost' : 'secondary'}
                    size="sm"
                    disabled={active}
                    aria-expanded={previewing}
                    onClick={() => setPreviewId(previewing ? null : profile.id)}
                  >
                    {active ? '当前' : '应用'}
                  </Button>
                  <Button variant="ghost" size="icon" title="编辑模式" aria-label={`编辑${profile.name}`} onClick={() => setSelectedId(profile.id)}>
                    <Pencil />
                  </Button>
                </article>

                {previewing && !active && (
                  <div className="border-t border-border bg-muted/40 px-3.5 py-3">
                    <p className="text-xs text-muted-foreground">
                      模式会记住一组启用状态，应用后不在这个模式里的提醒会被停用。
                    </p>
                    {delta.enable.length + delta.disable.length === 0 ? (
                      <p className="mt-2 text-ui text-success">当前状态已与「{profile.name}」一致，应用不会改动任何提醒</p>
                    ) : (
                      <div className="mt-2 flex flex-col gap-2">
                        {delta.enable.length > 0 && (
                          <DeltaList title="将启用" names={delta.enable.map((item) => item.name)} tone="text-success" />
                        )}
                        {delta.disable.length > 0 && (
                          <DeltaList title="将停用" names={delta.disable.map((item) => item.name)} tone="text-warning" />
                        )}
                      </div>
                    )}
                    <div className="mt-3 flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setPreviewId(null)}>取消</Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          setPreviewId(null)
                          onApply(profile.id)
                        }}
                      >
                        确认应用
                      </Button>
                    </div>
                  </div>
                )}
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

      {selected && (
        <ProfileEditor
          key={selected.id}
          profile={selected}
          active={activeProfile === selected.id}
          reminders={reminderRefs}
          schedules={scheduleRefs}
          onUpdateItems={(itemIds) => onUpdateItems(selected.id, itemIds)}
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

function ProfileEditor({ profile, active, reminders, schedules, onUpdateItems, onClose, onDelete }: {
  profile: Profile
  active: boolean
  reminders: ItemRef[]
  schedules: ItemRef[]
  onUpdateItems: (itemIds: string[]) => void
  onClose: () => void
  onDelete: () => void
}): React.JSX.Element {
  const [deleteArmed, setDeleteArmed] = useState(false)
  const knownKeys = new Set([...reminders, ...schedules].map((item) => item.key))
  const ghostIds = profile.itemIds.filter((id) => !knownKeys.has(id))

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
      description={active
        ? '当前使用的模式'
        : `包含 ${memberCount([...reminders, ...schedules], profile.itemIds)} 项提醒`}
      onClose={onClose}
    >
      {active && (
        <div className="mt-4 rounded-md bg-primary/10 px-3 py-2 text-xs leading-relaxed text-primary">
          当前模式正在使用，成员变化会立即更新提醒的启用状态。
        </div>
      )}

      <EditorSection title="间隔提醒" hint="应用模式时，只启用这里勾选的间隔提醒">
        <ItemList items={reminders} selectedIds={profile.itemIds} onToggle={toggleItem} empty="还没有可选的间隔提醒" />
      </EditorSection>

      <EditorSection title="定时日程" hint="应用模式时，只启用这里勾选的定时日程">
        <ItemList items={schedules} selectedIds={profile.itemIds} onToggle={toggleItem} empty="还没有可选的定时日程" />
      </EditorSection>

      {ghostIds.length > 0 && (
        <EditorSection title="失效引用" hint="这些成员对应的提醒或日程已经被删除">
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

      <EditorSection title="危险操作" tone="danger">
        {deleteArmed ? (
          <div className="flex flex-wrap items-center justify-end gap-2 rounded-md bg-destructive/8 px-3 py-2.5">
            <span className="mr-auto text-xs text-destructive">
              确定删除“{profile.name}”？
              {active && '它正在使用中，删除后所有提醒会回到各自独立的开关状态。'}
            </span>
            <Button variant="ghost" size="sm" onClick={() => setDeleteArmed(false)}>取消</Button>
            <Button variant="destructive" size="sm" onClick={onDelete}>确认删除</Button>
          </div>
        ) : (
          <DeleteButton label="删除模式" onClick={() => setDeleteArmed(true)} className="self-start" />
        )}
      </EditorSection>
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
    <div className="border-y border-border">
      {items.map((item, index) => {
        const included = selectedIds.includes(item.key)
        return (
          <label key={item.key} className={cn('flex min-h-11 cursor-pointer items-center gap-3 py-2', index > 0 && 'border-t border-border')}>
            <Checkbox checked={included} onCheckedChange={() => onToggle(item.key)} />
            <span className={cn('min-w-0 flex-1 truncate text-sm', !included && 'text-muted-foreground')}>{item.name}</span>
            <span className="shrink-0 text-note text-muted-foreground">{item.enabled ? '当前开启' : '当前关闭'}</span>
          </label>
        )
      })}
    </div>
  )
}

function DeltaList({ title, names, tone }: { title: string; names: string[]; tone: string }): React.JSX.Element {
  return (
    <div className="flex items-start gap-2 text-ui">
      <span className={cn('w-14 flex-none text-xs leading-5', tone)}>{title}</span>
      <span className="min-w-0 flex-1 leading-5 text-muted-foreground">{names.join('、')}</span>
    </div>
  )
}
