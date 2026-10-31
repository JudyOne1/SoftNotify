import * as PopoverPrimitive from '@radix-ui/react-popover'
import type { JSX } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface CreateMenuOption<T extends string | number> {
  value: T
  label: string
  hint?: string
}

function CreateMenu<T extends string | number>({
  label,
  options,
  onSelect,
  disabled = false,
  title
}: {
  label: string
  options: Array<CreateMenuOption<T>>
  onSelect: (value: T) => void
  disabled?: boolean
  title?: string
}): JSX.Element {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>
        <Button variant="default" size="sm" disabled={disabled} title={title} data-new-item="">
          <Plus />
          {label}
          <ChevronDown className="opacity-70" />
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={6}
          className="anim-pop-in z-50 w-56 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-[var(--neu-raised)]"
        >
          {options.map((option) => (
            <PopoverPrimitive.Close key={option.value} asChild>
              <button
                type="button"
                className="flex w-full cursor-pointer flex-col rounded-md px-3 py-2 text-left outline-none transition-colors hover:bg-accent focus-visible:bg-accent"
                onClick={() => onSelect(option.value)}
              >
                <span className="text-ui font-medium">{option.label}</span>
                {option.hint && <span className="mt-0.5 text-note leading-relaxed text-muted-foreground">{option.hint}</span>}
              </button>
            </PopoverPrimitive.Close>
          ))}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

export { CreateMenu }
export type { CreateMenuOption }
