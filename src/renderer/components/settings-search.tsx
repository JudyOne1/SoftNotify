import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { LEAF_PAGE, SETTING_INDEX, type SettingEntry } from '@/lib/settings-index'
import { cn } from '@/lib/utils'

interface Props {
  onJump: (entry: SettingEntry) => void
}

/** 结果按目标页分组，页名从每一行挪到组头上，省掉六行重复的副标题 */
type Group = { page: string; rows: Array<{ entry: SettingEntry; id: string }> }

/** 命中范围：标签、别名，再加索引里的英文 leaf id（输 "dan" 也能找到弹幕与显示）。
    leaf 只在两个字母以上才参与——单字母会把每个 id 都命中，等于没有筛。 */
function score(entry: SettingEntry, needle: string): number {
  const label = entry.label.toLowerCase()
  const haystack = `${entry.keywords} ${entry.leaf}`.toLowerCase()
  if (label.startsWith(needle)) return 0
  if (label.includes(needle)) return 1
  if (needle.length >= 2 && haystack.includes(needle)) return 2
  return 3
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent)
const SEARCH_SHORTCUT = IS_MAC ? '⌘F' : 'Ctrl F'

/** 设置项搜索：输入关键词直接跳到对应页面并标出那一行 */
export function SettingsSearch({ onJump }: Props): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const [panelH, setPanelH] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const uid = useId()
  const listId = `${uid}-list`
  const optionId = (index: number): string => `${uid}-opt-${index}`

  const { groups, total } = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return { groups: [] as Group[], total: 0 }
    const hits = SETTING_INDEX.map((entry) => ({ entry, score: score(entry, needle) }))
      .filter((item) => item.score < 3)
      .sort((a, b) => a.score - b.score)
      .slice(0, 8)
    const byPage = new Map<string, Group>()
    hits.forEach(({ entry }) => {
      const page = LEAF_PAGE[entry.leaf] ?? entry.leaf
      const group = byPage.get(page) ?? { page, rows: [] }
      group.rows.push({ entry, id: '' })
      byPage.set(page, group)
    })
    const list = [...byPage.values()]
    let index = 0
    list.forEach((group) => group.rows.forEach((row) => {
      row.id = optionId(index)
      index += 1
    }))
    return { groups: list, total: index }
  }, [query])

  const open = query.trim() !== ''
  /** 光标在"拍平"的结果上计数，方向键不用管分组边界 */
  const flat = groups.flatMap((group) => group.rows)

  useEffect(() => setCursor(0), [query])

  useLayoutEffect(() => {
    const node = innerRef.current
    if (!node) return
    const measure = (): void => setPanelH(node.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  // 搜索是浮层，点页面其他位置就收掉；只靠 Escape 会留下一个挡住导航的面板
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setQuery('')
    }
    window.addEventListener('pointerdown', closeOutside)
    return () => window.removeEventListener('pointerdown', closeOutside)
  }, [open])

  useEffect(() => {
    const focus = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', focus)
    return () => window.removeEventListener('keydown', focus)
  }, [])

  function choose(entry: SettingEntry | undefined): void {
    if (!entry) return
    onJump(entry)
    setQuery('')
    inputRef.current?.blur()
  }

  return (
    <div ref={rootRef} className="relative">
      <label className="relative block">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          value={query}
          placeholder={`搜索设置  ${SEARCH_SHORTCUT}`}
          aria-label="搜索设置项"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && flat[cursor] ? flat[cursor].id : undefined}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setCursor((index) => Math.min(index + 1, flat.length - 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setCursor((index) => Math.max(index - 1, 0))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              choose(flat[cursor]?.entry)
            } else if (event.key === 'Escape') {
              setQuery('')
            }
          }}
          className="h-8 w-full rounded-md bg-transparent pr-2 pl-8 text-ui text-foreground shadow-[var(--neu-inset-sm)] transition-shadow placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        />
      </label>

      <div className="search-pop absolute top-9 left-0 z-30 w-64 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[var(--neu-raised)]" data-state={open ? 'open' : 'closed'} inert={!open} style={{ height: open ? panelH : 0 }}>
        <div ref={innerRef} role="listbox" id={listId} aria-label="匹配的设置项" className="p-1.5">
          {open && total === 0 && (
            <p className="px-2 py-2 text-xs text-muted-foreground">没有匹配的设置</p>
          )}
          {groups.map((group, groupIndex) => (
            <div role="group" key={group.page} aria-labelledby={`${uid}-page-${groupIndex}`}>
              <p id={`${uid}-page-${groupIndex}`} className="truncate px-2 pt-1.5 pb-1 text-micro uppercase tracking-wider text-muted-foreground">
                {group.page}
              </p>
              {group.rows.map((row) => {
                const index = flat.indexOf(row)
                return (
                  <button
                    key={row.entry.label + row.entry.leaf}
                    id={row.id}
                    type="button"
                    role="option"
                    aria-selected={index === cursor}
                    onMouseEnter={() => setCursor(index)}
                    onClick={() => choose(row.entry)}
                    className={cn(
                      'flex w-full cursor-pointer flex-col rounded-md px-2 py-1.5 text-left',
                      index === cursor && 'bg-accent'
                    )}
                  >
                    <span className="truncate text-ui">{row.entry.label}</span>
                    {row.entry.inEditor && (
                      <span className="text-note text-muted-foreground">在条目的编辑面板里</span>
                    )}
                    {row.entry.inMenu && (
                      <span className="text-note text-muted-foreground">在页面的齿轮菜单里</span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      <p role="status" className="sr-only">
        {open ? `${total} 项匹配` : ''}
      </p>
    </div>
  )
}
