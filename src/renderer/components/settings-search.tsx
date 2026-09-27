import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { LEAF_PAGE, SETTING_INDEX, type SettingEntry } from '@/lib/settings-index'
import { cn } from '@/lib/utils'

interface Props {
  onJump: (entry: SettingEntry) => void
}

/** 设置项搜索：输入关键词直接跳到对应页面并标出那一行 */
export function SettingsSearch({ onJump }: Props): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const results = useMemo((): SettingEntry[] => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return SETTING_INDEX
      .map((entry) => ({
        entry,
        score: entry.label.toLowerCase().startsWith(q) ? 0
          : entry.label.toLowerCase().includes(q) ? 1 : 2
      }))
      .filter((item) => item.entry.label.toLowerCase().includes(q) || item.entry.keywords.toLowerCase().includes(q))
      .sort((a, b) => a.score - b.score)
      .slice(0, 8)
      .map((item) => item.entry)
  }, [query])

  useEffect(() => setCursor(0), [query])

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
    <div className="relative">
      <label className="relative block">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          placeholder="搜索设置  ⌘F"
          aria-label="搜索设置项"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setCursor((index) => Math.min(index + 1, results.length - 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setCursor((index) => Math.max(index - 1, 0))
            } else if (event.key === 'Enter') {
              event.preventDefault()
              choose(results[cursor])
            } else if (event.key === 'Escape') {
              setQuery('')
            }
          }}
          className="h-8 w-full rounded-md bg-transparent pr-2 pl-8 text-[13px] text-foreground shadow-[var(--neu-inset-sm)] transition-shadow placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        />
      </label>

      {query.trim() !== '' && (
        <div className="absolute top-9 left-0 z-30 w-64 rounded-lg border border-border bg-popover p-1.5 shadow-[var(--neu-raised)]">
          {results.length === 0 ? (
            <p className="px-2 py-2 text-xs text-muted-foreground">没有匹配的设置</p>
          ) : (
            results.map((entry, index) => (
              <button
                key={`${entry.leaf}-${entry.label}`}
                type="button"
                onMouseEnter={() => setCursor(index)}
                onClick={() => choose(entry)}
                className={cn(
                  'flex w-full cursor-pointer flex-col rounded-md px-2 py-1.5 text-left',
                  index === cursor && 'bg-accent'
                )}
              >
                <span className="truncate text-[13px]">{entry.label}</span>
                <span className="text-[11px] text-muted-foreground">
                  {LEAF_PAGE[entry.leaf] ?? entry.leaf}
                  {entry.inEditor && ' · 在条目的编辑面板里'}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
