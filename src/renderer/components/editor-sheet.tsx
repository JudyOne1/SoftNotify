import * as React from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { Disclosure } from '@/components/disclosure'
import { DeleteButton } from '@/components/delete-button'
import { useId } from 'react'
import { cn } from '@/lib/utils'
import { RowLabelId, RowErrorId } from '@/components/row-label'

interface Deletion {
  label: string
  confirmText: React.ReactNode
  armed: boolean
  onArm: (armed: boolean) => void
  onConfirm: () => void
}

interface EditorSheetProps {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  /** 删除动作放在页脚左下角：它是整个面板唯一的破坏性操作，不该混在滚动的表单里 */
  deletion?: Deletion
  children: React.ReactNode
}

function EditorSheet({ open, title, description, onClose, deletion, children }: EditorSheetProps): React.JSX.Element | null {
  const titleId = React.useId()
  const panelRef = React.useRef<HTMLElement>(null)
  const onCloseRef = React.useRef(onClose)
  onCloseRef.current = onClose
  const [closing, setClosing] = React.useState(false)
  const SHEET_EXIT_MS = 320

  /** 先播完退场动画再真正卸载 */
  const requestClose = React.useCallback(() => {
    setClosing((already) => {
      if (already) return already
      window.setTimeout(() => onCloseRef.current(), SHEET_EXIT_MS)
      return true
    })
  }, [])

  React.useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.style.overflow = 'hidden'
    panelRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        if (event.target instanceof Element && !panelRef.current?.contains(event.target)) return
        event.preventDefault()
        requestClose()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [open])

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-40">
      <div
        className="anim-overlay-in absolute inset-0 bg-black/45 backdrop-blur-[1px]"
        aria-hidden="true"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) requestClose()
        }}
      />
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          'absolute inset-y-0 right-0 flex w-[440px] max-w-full flex-col border-l border-border bg-background shadow-[-16px_0_40px_rgba(0,0,0,0.28)] outline-none max-sm:w-full max-sm:border-l-0',
          closing ? 'anim-sheet-out' : 'anim-sheet-in'
        )}
      >
        <header className="flex min-h-16 shrink-0 items-center gap-3 border-b border-border px-5 py-3">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="truncate text-base font-semibold">{title}</h2>
            {description && <p className="mt-0.5 truncate text-xs text-muted-foreground">{description}</p>}
          </div>
          <Tooltip label="关闭编辑面板">
            <Button variant="ghost" size="icon" aria-label="关闭编辑面板" onClick={requestClose}>
              <X />
            </Button>
          </Tooltip>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-1">
          {children}
        </div>
        <Disclosure open={!!deletion?.armed} className="shrink-0 border-t border-border bg-destructive/8">
          <div className="flex flex-wrap items-center gap-2 px-5 py-2.5">
            <span className="min-w-0 flex-1 text-xs leading-relaxed text-destructive">{deletion?.confirmText}</span>
            <Button variant="ghost" size="sm" onClick={() => deletion?.onArm(false)}>取消</Button>
            <Button variant="destructive" size="sm" onClick={() => deletion?.onConfirm()}>确认删除</Button>
          </div>
        </Disclosure>
        <footer className="flex min-h-14 shrink-0 items-center gap-3 border-t border-border px-5 py-2.5">
          {deletion && <DeleteButton label={deletion.label} onClick={() => deletion.onArm(true)} />}
          <span className="text-xs text-muted-foreground">修改会自动保存</span>
          <Button variant="default" size="sm" className="ml-auto" onClick={requestClose}>完成</Button>
        </footer>
      </section>
    </div>,
    document.body
  )
}

function EditorSection({
  title,
  hint,
  children,
  className
}: {
  title: string
  hint?: string
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <section className={cn('border-t border-border py-5 first:border-t-0', className)}>
      <div className="mb-4">
        <h3 className="text-ui font-semibold">{title}</h3>
        {hint && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  )
}

function EditorRow({
  label,
  hint,
  error,
  children,
  className
}: {
  label: string
  hint?: string
  /** 行内校验错误；会用 role=alert 播报并作为行内控件的 aria-describedby */
  error?: string
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  const labelId = useId()
  const errorId = useId()
  return (
    <div
      data-setting={label}
      className={cn('flex min-h-10 items-center justify-between gap-4', className)}
    >
      <div className="min-w-0">
        <div id={labelId} className="text-sm">{label}</div>
        {hint && <div className="mt-0.5 text-note leading-relaxed text-muted-foreground">{hint}</div>}
        {error && (
          <div id={errorId} role="alert" className="mt-0.5 text-note leading-relaxed text-destructive">
            {error}
          </div>
        )}
      </div>
      <RowLabelId.Provider value={labelId}>
        <RowErrorId.Provider value={error ? errorId : null}>
          <div className="shrink-0">{children}</div>
        </RowErrorId.Provider>
      </RowLabelId.Provider>
    </div>
  )
}

export { EditorRow, EditorSection, EditorSheet }
