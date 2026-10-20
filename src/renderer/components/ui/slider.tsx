import * as React from 'react'
import * as SliderPrimitive from '@radix-ui/react-slider'
import { cn } from '@/lib/utils'

/** 拟物滑块：细轨道 + 凸起手柄；指针靠近时轨道长粗，明示「这里可以拖」 */
function Slider({
  className,
  ariaLabel,
  ariaLabelledBy,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  ariaLabel?: string
  ariaLabelledBy?: string
}): React.JSX.Element {
  return (
    <SliderPrimitive.Root
      className={cn('group relative flex w-full touch-none select-none items-center', className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-transparent shadow-[var(--neu-inset-sm)] transition-[height] duration-[150ms] ease-[var(--ease-signature)] group-hover:h-3">
        <SliderPrimitive.Range className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        className="block size-4 cursor-grab rounded-full border border-[var(--thumb-ring)] bg-[var(--thumb)] shadow-[var(--neu-raised-sm)] transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] active:cursor-grabbing active:scale-95 disabled:pointer-events-none"
      />
    </SliderPrimitive.Root>
  )
}

export { Slider }
