import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { motionMs } from '@/lib/motion'

export type ToastKind = 'success' | 'info' | 'error'
export interface ToastMessage {
  text: string
  kind: ToastKind
  leaving?: boolean
}

/* 等 .anim-toast-out 播完再卸载：读 CSS 的同一个令牌，不抄第二遍 */
const leaveMs = (): number => motionMs('--dur-toast-out', 180)

const DURATION: Record<Exclude<ToastKind, 'error'>, number> = { success: 1400, info: 1800 }

/**
 * 统一的轻提示状态源：成功/信息同一时间只显示最新一条；
 * 错误不会被下一条成功覆盖，也不自动消失，必须由用户关掉。
 */
export function useToast(): {
  toast: ToastMessage | null
  show: (text: string, kind?: ToastKind) => void
  dismiss: () => void
} {
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const current = useRef<ToastMessage | null>(null)
  const queued = useRef<ToastMessage | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const leaveTimer = useRef<number | undefined>(undefined)

  const clearTimers = useCallback((): void => {
    window.clearTimeout(timer.current)
    window.clearTimeout(leaveTimer.current)
  }, [])

  function finishLeave(): void {
    current.current = null
    setToast(null)
    const next = queued.current
    queued.current = null
    if (next) show(next.text, next.kind)
  }

  function show(text: string, kind: ToastKind = 'success'): void {
    const message: ToastMessage = { text, kind }
    // 错误还在屏幕上时，成功/信息先排队，等用户关掉错误再出现
    if (current.current?.kind === 'error' && kind !== 'error') {
      queued.current = message
      return
    }
    clearTimers()
    current.current = message
    setToast(message)
    if (kind === 'error') return
    timer.current = window.setTimeout(() => {
      setToast((value) => (value ? { ...value, leaving: true } : value))
      leaveTimer.current = window.setTimeout(finishLeave, leaveMs())
    }, DURATION[kind])
  }

  function dismiss(): void {
    clearTimers()
    finishLeave()
  }

  useEffect(() => () => clearTimers(), [clearTimers])

  return { toast, show, dismiss }
}

export function Toast({
  toast,
  position = 'top-right',
  onDismiss
}: {
  toast: ToastMessage | null
  position?: 'top-right' | 'bottom-left' | 'tray-bar'
  onDismiss?: () => void
}): React.JSX.Element | null {
  if (!toast) return null
  const isError = toast.kind === 'error'
  const Icon = isError ? AlertTriangle : Check
  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={cn(
        'z-50 flex items-center gap-2 border border-border bg-popover text-ui shadow-[var(--neu-raised)]',
        toast.leaving ? 'anim-toast-out' : 'toast-enter',
        position === 'top-right' && 'toast-fixed fixed top-3.5 right-4 rounded-lg px-3 py-2',
        position === 'bottom-left' && 'fixed bottom-4 left-4 max-w-[calc(100vw-2rem)] rounded-lg px-3 py-2',
        position === 'tray-bar' && 'relative w-full shrink-0 border-x-0 border-b-0 px-3.5 py-2 text-note',
        isError && 'border-destructive/40'
      )}
    >
      <Icon
        className={cn(
          'size-4 flex-none',
          isError ? 'text-destructive' : toast.kind === 'info' ? 'text-muted-foreground' : 'text-success'
        )}
      />
      <span className="min-w-0 flex-1">{toast.text}</span>
      {isError && onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="关闭提示"
          className="flex size-6 flex-none cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}
