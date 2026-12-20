import { useEffect, useMemo, useState } from 'react'
import { FilterX, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorBlock } from '@/components/error-block'
import { Disclosure } from '@/components/disclosure'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DateRangePicker } from '@/components/date-picker'
import type { DateRange } from '@/components/calendar'
import { formatListTime } from '@/lib/format'
import { useReviewData } from './useReviewData'

type Entry = Awaited<ReturnType<typeof window.notifyAPI.getHistory>>[number]
type ResultFilter = 'all' | 'overlay' | 'system' | 'direct' | 'silent' | 'failed'
const SILENT = new Set(['focus', 'paused', 'meeting', 'quiet', 'fullscreen', 'muted', 'snoozed'])

const EMPTY_RANGE: DateRange = { from: null, to: null }

/** 回顾视图：最近 50 条提醒记录。 */
export default function HistorySection({ onOpenSource }: {
  /** 点记录回到产生它的提醒/日程/待办；来源已删除时由调用方提示 */
  onOpenSource?: (itemId: string) => void
} = {}): React.JSX.Element {
  const { data: items, failed, refresh } = useReviewData(window.notifyAPI.getHistory)
  const [query, setQuery] = useState('')
  const [range, setRange] = useState<DateRange>(EMPTY_RANGE)
  const [resultFilter, setResultFilter] = useState<ResultFilter>('all')

  useEffect(() => {
    const refreshVisible = (): void => {
      if (!document.hidden) refresh()
    }
    const off = window.notifyAPI.onTrayRefresh(refreshVisible)
    document.addEventListener('visibilitychange', refreshVisible)
    return () => {
      off()
      document.removeEventListener('visibilitychange', refreshVisible)
    }
  }, [refresh])

  const filtered = useMemo(() => {
    if (!items) return null
    const start = range.from
      ? new Date(range.from.getFullYear(), range.from.getMonth(), range.from.getDate()).getTime()
      : 0
    /* 结束日按整天算：选到 30 号时，30 号 23:59 的记录也要留下 */
    const end = range.to
      ? new Date(range.to.getFullYear(), range.to.getMonth(), range.to.getDate() + 1).getTime()
      : Number.POSITIVE_INFINITY
    const normalizedQuery = query.trim().toLowerCase()
    return items.filter((item) => {
      if (item.at < start || item.at >= end) return false
      if (
        resultFilter !== 'all'
        && item.result !== resultFilter
        && !(resultFilter === 'silent' && item.result && SILENT.has(item.result))
        && !((resultFilter === 'overlay' || resultFilter === 'system') && item.result === 'overlay+system')
      ) return false
      if (!normalizedQuery) return true
      return `${item.name ?? ''} ${item.text}`.toLowerCase().includes(normalizedQuery)
    })
  }, [items, query, range, resultFilter])

  function resultLabel(result?: Entry['result']): string {
    switch (result) {
      case 'overlay': return '弹幕已显示'
      case 'system': return '已请求系统通知'
      case 'failed': return '发送失败'
      case 'focus': return '专注中 · 静默'
      case 'paused': return '已暂停'
      case 'meeting': return '会议中 · 静默'
      case 'quiet': return '安静时段'
      case 'fullscreen': return '全屏中 · 静默'
      case 'muted': return '今日已静默'
      case 'snoozed': return '延后中 · 静默'
      case 'overlay+system': return '弹幕 + 系统通知'
      case 'direct': return '直接提醒'
      default: return '已记录'
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Disclosure open={failed}>
        <ErrorBlock text={items ? '刷新失败，正在显示上次读取的提醒记录' : '提醒记录读取失败'} onRetry={refresh} />
      </Disclosure>
      {!failed && items === null && (
        <div className="rounded-lg p-4 text-center text-sm text-muted-foreground shadow-[var(--neu-inset-sm)]">加载中…</div>
      )}
      {/* 筛选条自己是一张卡：输入框和两个下拉都是「透明底 + 1px 阴影环」的控件，
          它们靠卡片底面才成立；直接贴在页面背景上会变成三个空框。 */}
      {items !== null && (
        <div className="mb-3 flex flex-col gap-2 rounded-lg bg-card p-3 shadow-[var(--neu-raised-sm)]">
          <label className="relative block">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索提醒内容或名称" aria-label="搜索历史记录" className="h-9 pl-8" />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {/* 与同一行的搜索框、结果下拉同高同面：都是 h-9 的扁平控件，
                这里不要 h-8/带描边的紧凑版，否则筛选条里三种控件三种密度 */}
            <DateRangePicker
              value={range}
              onChange={setRange}
              label="历史时间范围"
              placeholder="全部时间"
              className="h-9 max-w-full text-sm shadow-[var(--neu-raised-sm)]"
            />
            <Select value={resultFilter} onValueChange={(value) => setResultFilter(value as ResultFilter)}>
              <SelectTrigger className="h-9 w-32" aria-label="历史处理结果"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部结果</SelectItem>
                <SelectItem value="overlay">弹幕已显示</SelectItem>
                <SelectItem value="system">系统通知</SelectItem>
                <SelectItem value="silent">已静默</SelectItem>
                <SelectItem value="failed">发送失败</SelectItem>
                <SelectItem value="direct">直接提醒</SelectItem>
              </SelectContent>
            </Select>
            {(query || range.from || range.to || resultFilter !== 'all') && (
              <Button variant="ghost" size="icon" title="清除筛选" aria-label="清除历史筛选" onClick={() => { setQuery(''); setRange(EMPTY_RANGE); setResultFilter('all') }}>
                <FilterX />
              </Button>
            )}
          </div>
        </div>
      )}
      {filtered !== null && filtered.length === 0 && (
        <div className="rounded-lg p-4 text-center text-ui text-muted-foreground shadow-[var(--neu-inset-sm)]">
          {items?.length ? '没有符合条件的记录' : '还没有提醒记录'}
        </div>
      )}
      {filtered !== null &&
        filtered.map((it, i) => {
          const itemId = it.itemId
          const clickable = Boolean(itemId && onOpenSource)
          const body = (
            <>
              <div className="flex items-start justify-between gap-3">
                <span className="line-clamp-2 min-w-0 text-ui leading-relaxed" title={it.text}>{it.text}</span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-micro text-muted-foreground">{resultLabel(it.result)}</span>
              </div>
              <span className="flex items-center justify-between gap-2 text-note text-muted-foreground">
                <span>{it.name ? `${it.name} · ` : ''}{formatListTime(it.at)}</span>
                {clickable && <span className="shrink-0 text-primary">定位来源</span>}
              </span>
            </>
          )
          return clickable ? (
            <button
              key={`${it.at}-${i}`}
              type="button"
              onClick={() => { if (itemId && onOpenSource) onOpenSource(itemId) }}
              title="回到产生这条记录的提醒"
              className="flex w-full cursor-pointer flex-col gap-0.5 rounded-lg border border-border bg-card px-3 py-2 text-left shadow-[var(--neu-raised-sm)] transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              {body}
            </button>
          ) : (
            <div key={`${it.at}-${i}`} className="flex flex-col gap-0.5 rounded-lg border border-border bg-card px-3 py-2 shadow-[var(--neu-raised-sm)]">
              {body}
            </div>
          )
        })}
    </div>
  )
}
