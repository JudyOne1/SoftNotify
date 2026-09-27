import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ToastKind = 'success' | 'info' | 'error'
export interface ToastMessage {
  text: string
  kind: ToastKind
  leaving?: boolean
}

const LEAVE_MS = 180

const DURATION: Record<ToastKind, number> = { success: 1400, info: 1800, error: 3200 }

/** 统一的轻提示状态源：同一时刻只显示最新一条，定时器随新消息与卸载失效。 */
export function useToast(): {
  toast: ToastMessage | null
  show: (text: string, kind?: ToastKind) => void
} {
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const leaveTimer = useRef<number | undefined>(undefined)

  const show = useCallback((text: string, kind: ToastKind = 'success'): void => {
    window.clearTimeout(timer.current)
    window.clearTimeout(leaveTimer.current)
    setToast({ text, kind })
    timer.current = window.setTimeout(() => {
      setToast((current) => (current ? { ...current, leaving: true } : current))
      leaveTimer.current = window.setTimeout(() => setToast(null), LEAVE_MS)
    }, DURATION[kind])
  }, [])

  useEffect(() => () => {
    window.clearTimeout(timer.current)
    window.clearTimeout(leaveTimer.current)
  }, [])

  return { toast, show }
}

export function Toast({
  toast,
  position = 'top-right'
}: {
  toast: ToastMessage | null
  position?: 'top-right' | 'bottom-bar'
}): React.JSX.Element | null {
  if (!toast) return null
  const Icon = toast.kind === 'error' ? AlertTriangle : Check
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'z-50 flex items-center gap-2 rounded-lg border border-border bg-popover text-[13px] shadow-[var(--neu-raised)]',
        toast.leaving ? 'toast-leave anim-toast-out' : 'toast-enter',
        position === 'top-right' && 'fixed top-3.5 right-4 px-3 py-2',
        position === 'bottom-bar' && 'pointer-events-none absolute right-3 bottom-12 left-3 px-3 py-2 text-center text-xs',
        toast.kind === 'error' && 'border-destructive/40'
      )}
    >
      <Icon
        className={cn(
          'size-4 flex-none',
          toast.kind === 'error' ? 'text-destructive' : toast.kind === 'info' ? 'text-muted-foreground' : 'text-success'
        )}
      />
      <span className="min-w-0 flex-1">{toast.text}</span>
    </div>
  )
}
