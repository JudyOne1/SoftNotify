import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** 读取失败时的统一落点：说清失败、给重试。不要把失败渲染成空数据。 */
export function ErrorBlock({
  text = '读取失败',
  onRetry,
  className = 'rounded-lg bg-card px-3 py-2.5 shadow-[var(--neu-inset-sm)]'
}: {
  text?: string
  onRetry: () => void
  className?: string
}): React.JSX.Element {
  return (
    <div className={`flex items-center gap-3 text-[13px] ${className}`}>
      <span className="min-w-0 flex-1 text-muted-foreground">{text}</span>
      <Button variant="secondary" size="sm" className="flex-none" onClick={onRetry}>
        <RefreshCw />
        重试
      </Button>
    </div>
  )
}
