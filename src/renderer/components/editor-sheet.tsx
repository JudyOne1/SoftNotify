import * as React from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { Disclosure } from '@/components/disclosure'
import { DeleteButton } from '@/components/delete-button'
import { SectionCard, SectionField, SectionRow } from '@/components/section'
import { motionMs } from '@/lib/motion'
import { cn } from '@/lib/utils'

export const EditorSaveError = React.createContext<{ field: string; retry: () => void } | null>(null)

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
  const saveError = React.useContext(EditorSaveError)
  const titleId = React.useId()
  const panelRef = React.useRef<HTMLElement>(null)
  const onCloseRef = React.useRef(onClose)
  onCloseRef.current = onClose
  const [closing, setClosing] = React.useState(false)
  const requestClose = React.useCallback(() => setClosing(true), [])

  React.useEffect(() => {
    if (!open) setClosing(false)
    if (!open || !closing) return
    const timer = window.setTimeout(() => onCloseRef.current(), motionMs('--dur-sheet-out', 160))
    return () => window.clearTimeout(timer)
  }, [open, closing])

  React.useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    document.body.style.overflow = 'hidden'
    document.documentElement.dataset.editorOpen = 'true'
    window.dispatchEvent(new Event('editor-sheet:change'))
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
      delete document.documentElement.dataset.editorOpen
      window.dispatchEvent(new Event('editor-sheet:change'))
      previousFocus?.focus()
    }
  }, [open])

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-40">
      <div
        className="anim-overlay-in absolute inset-0 bg-black/45"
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
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3">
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
          {saveError ? (
            <div role="alert" className="flex items-center gap-2 text-xs text-destructive">
              {saveError.field}保存失败
              <Button variant="secondary" size="sm" onClick={saveError.retry}>重试</Button>
            </div>
          ) : (
            <span className="text-xs text-muted-foreground">修改会自动保存</span>
          )}
          <Button variant="default" size="sm" className="ml-auto" onClick={requestClose}>完成</Button>
        </footer>
      </section>
    </div>,
    document.body
  )
}

/** 编辑面板里的分组：与设置页同一张卡片，只是标题字号沿用 h3 保持层级 */
function EditorSection({
  title,
  hint,
  help,
  icon,
  children,
  className
}: {
  title: string
  hint?: string
  help?: string
  icon?: React.ReactNode
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <SectionCard title={title} hint={hint} help={help} icon={icon} className={className}>
      {children}
    </SectionCard>
  )
}

function EditorRow({
  label,
  hint,
  help,
  error,
  children,
  className
}: {
  label: string
  hint?: string
  help?: string
  /** 行内校验错误；会用 role=alert 播报并作为行内控件的 aria-describedby */
  error?: string
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <SectionRow label={label} hint={hint} help={help} error={error} className={className}>
      {children}
    </SectionRow>
  )
}

/** 输入类字段：标签在上、控件占满整行，行内节奏与 EditorRow 相同 */
function Field({
  label,
  hint,
  help,
  error,
  children
}: {
  label: string
  hint?: string
  help?: string
  /** 行内校验错误：role=alert 播报，并作为控件的 aria-describedby */
  error?: string
  children: React.ReactNode
}): React.JSX.Element {
  return <SectionField label={label} hint={hint} help={help} error={error}>{children}</SectionField>
}

export { EditorRow, EditorSection, EditorSheet, Field }
