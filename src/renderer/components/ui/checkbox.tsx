import * as React from 'react'
import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import { cn } from '@/lib/utils'

function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>): React.JSX.Element {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        'relative flex size-4 flex-none cursor-pointer items-center justify-center rounded-sm border border-border bg-card shadow-[var(--neu-raised-sm)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] data-[state=checked]:bg-primary/25 data-[state=checked]:shadow-[var(--neu-inset-sm)] disabled:cursor-not-allowed disabled:opacity-50 after:absolute after:-inset-1 after:content-[""]',
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="ck-mark">
        <i className="ck-short" />
        <i className="ck-long" />
        <i className="ck-spark" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
