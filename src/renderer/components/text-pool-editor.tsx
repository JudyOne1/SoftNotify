import { useEffect, useState } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { Check, ListPlus, Plus, X } from 'lucide-react'
import type { TextPresetGroup } from '@shared/templates'
import { addTextsToPool, removeTextFromPool, replaceTextInPool, TEXT_POOL_MAX_LENGTH } from '@shared/text-pool'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip } from '@/components/ui/tooltip'
import { HelpTip } from '@/components/help-tip'
import { cn } from '@/lib/utils'

interface Props {
  label: string
  value: string[]
  onChange: (next: string[]) => void
  maxItems: number
  /** 预制文案分组；不传或空数组时只保留自定义输入 */
  presets?: TextPresetGroup[]
  /** 当前提醒 / 日程名称：同名预设分组会置顶并默认选中 */
  suggestedPreset?: string
  placeholder?: string
  emptyHint?: string
  hint?: string
  help?: string
}

/** 单条文案：直接可改，失焦或回车提交；空内容会恢复原值（删除走右侧按钮） */
function PoolRow({ index, text, onCommit, onRemove }: {
  index: number
  text: string
  onCommit: (next: string) => void
  onRemove: () => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(text)
  useEffect(() => {
    setDraft(text)
  }, [text])

  const commit = (): void => {
    const next = draft.trim()
    if (!next) {
      setDraft(text)
      return
    }
    if (next === text) return
    onCommit(next)
  }

  return (
    <div className="flex items-center gap-1.5">
      <Input
        value={draft}
        maxLength={TEXT_POOL_MAX_LENGTH}
        aria-label={`第 ${index + 1} 条文案`}
        className="h-8 text-xs"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            event.currentTarget.blur()
          }
        }}
      />
      <Tooltip label="删除这条文案">
        <Button
          variant="ghost"
          size="icon"
          className="size-8 flex-none"
          aria-label={`删除第 ${index + 1} 条文案`}
          onClick={onRemove}
        >
          <X />
        </Button>
      </Tooltip>
    </div>
  )
}

/** 预制文案选择器：分组切换 + 逐条添加 / 整组添加，已添加的条目标记出来 */
function PresetPicker({ presets, value, maxItems, suggested, onAdd }: {
  presets: TextPresetGroup[]
  value: string[]
  maxItems: number
  suggested?: string
  onAdd: (texts: string[]) => void
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const matched = presets.find((group) => group.id === suggested || group.label === suggested)
  const matchedId = matched?.id
  const ordered = matched ? [matched, ...presets.filter((group) => group.id !== matched.id)] : presets
  const [activeId, setActiveId] = useState(() => matchedId ?? presets[0]?.id ?? '')
  useEffect(() => {
    if (open) setActiveId(matchedId ?? presets[0]?.id ?? '')
  }, [open, matchedId, presets])

  const active = ordered.find((group) => group.id === activeId) ?? ordered[0]
  const full = value.length >= maxItems
  const added = new Set(value)
  const remaining = active ? active.texts.filter((text) => !added.has(text)) : []
  const canAddAll = !full && remaining.length > 0

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <Button
          variant="secondary"
          size="sm"
          className="flex-none"
          aria-label="从预制文案中选择"
          title={full ? `最多 ${maxItems} 条` : '从预制文案中选择'}
          disabled={full}
        >
          <ListPlus />
          预制文案
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="bottom"
          align="start"
          sideOffset={6}
          aria-label="预制文案"
          className="z-50 w-80 max-w-[calc(100vw-24px)] rounded-lg border border-border bg-popover p-2 shadow-[var(--neu-raised)]"
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-xs font-medium">预制文案</p>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-1.5 text-note"
              disabled={!canAddAll}
              onClick={() => onAdd(remaining)}
            >
              全部添加
            </Button>
          </div>
          <div className="mt-1 flex flex-wrap gap-1 px-1">
            {ordered.map((group) => (
              <button
                key={group.id}
                type="button"
                onClick={() => setActiveId(group.id)}
                className={cn(
                  'cursor-pointer rounded-full px-2 py-0.5 text-note transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                  group.id === active?.id
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                {group.label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex max-h-56 flex-col gap-0.5 overflow-y-auto">
            {active?.texts.map((text) => {
              const isAdded = added.has(text)
              return (
                <button
                  key={text}
                  type="button"
                  disabled={isAdded || full}
                  title={!isAdded && full ? `最多 ${maxItems} 条` : undefined}
                  onClick={() => onAdd([text])}
                  className={cn(
                    'flex items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs leading-relaxed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                    isAdded ? 'cursor-default text-muted-foreground' : 'cursor-pointer hover:bg-accent disabled:cursor-default disabled:opacity-50'
                  )}
                >
                  {isAdded
                    ? <Check className="mt-0.5 size-3 flex-none text-success" aria-hidden="true" />
                    : <Plus className="mt-0.5 size-3 flex-none text-muted-foreground" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">{text}</span>
                  {isAdded && <span className="flex-none text-micro text-muted-foreground">已添加</span>}
                </button>
              )
            })}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

/**
 * 文案池编辑器：一条文案一个输入框，不再用换行区分。
 * 支持自定义输入（回车 / 添加）和分类预制文案（逐条或整组添加），条数与长度上限与后端清洗一致。
 */
export function TextPoolEditor({
  label,
  value,
  onChange,
  maxItems,
  presets = [],
  suggestedPreset,
  placeholder = '输入自定义文案，回车添加',
  emptyHint,
  hint,
  help
}: Props): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const full = value.length >= maxItems
  const canAddDraft = !full && draft.trim().length > 0 && !value.includes(draft.trim())

  const addCustom = (): void => {
    const text = draft.trim()
    if (!text || full || value.includes(text)) return
    onChange(addTextsToPool(value, [text], maxItems))
    setDraft('')
  }

  const addPreset = (texts: string[]): void => {
    onChange(addTextsToPool(value, texts, maxItems))
  }

  return (
    <div data-setting={label} className="flex flex-col gap-1.5 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm">
          <span>{label}</span>
          {help && <HelpTip label={label} text={help} />}
        </span>
        {value.length > 0 && (
          <span className="text-note tabular-nums text-muted-foreground">{value.length}/{maxItems} 条</span>
        )}
      </div>
      {hint && <p className="-mt-1 text-xs leading-normal text-muted-foreground">{hint}</p>}

      {value.length === 0 ? (
        emptyHint ? (
          <p className="rounded-md border border-dashed border-border px-3 py-2 text-note leading-normal text-muted-foreground">
            {emptyHint}
          </p>
        ) : null
      ) : (
        <div className="flex flex-col gap-1.5">
          {value.map((text, index) => (
            <PoolRow
              key={`${index}:${text}`}
              index={index}
              text={text}
              onCommit={(next) => onChange(replaceTextInPool(value, index, next, maxItems))}
              onRemove={() => onChange(removeTextFromPool(value, index))}
            />
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5">
        <Input
          value={draft}
          maxLength={TEXT_POOL_MAX_LENGTH}
          aria-label={`${label}：自定义输入`}
          placeholder={full ? `最多 ${maxItems} 条` : placeholder}
          disabled={full}
          className="h-8 min-w-0 flex-1 text-xs"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              addCustom()
            }
          }}
        />
        <Button variant="secondary" size="sm" className="flex-none" disabled={!canAddDraft} onClick={addCustom}>
          <Plus />
          添加
        </Button>
        {presets.length > 0 && (
          <PresetPicker
            presets={presets}
            value={value}
            maxItems={maxItems}
            suggested={suggestedPreset}
            onAdd={addPreset}
          />
        )}
      </div>
    </div>
  )
}
