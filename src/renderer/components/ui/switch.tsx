import * as React from 'react'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import { cn } from '@/lib/utils'

export type SwitchProps = React.ComponentProps<typeof SwitchPrimitive.Root>

/** 中性关闭态、品牌色开启态的紧凑开关。 */
function Switch({ className, ...props }: SwitchProps): React.JSX.Element {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer group inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 shadow-[var(--neu-inset-sm)] transition-colors duration-[var(--dur-quick)] ease-[var(--ease-signature)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50',
        'data-[state=unchecked]:bg-[var(--sw-track-off)] data-[state=checked]:bg-[var(--sw-track-on)]'
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block w-5 shrink-0 self-stretch rounded-full shadow-[var(--neu-raised-sm)] transition-[transform,width] duration-[180ms] ease-[var(--ease-signature)] data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0',
          /* 按住时把手横向拉宽、远端不动，给出「我按住了」的反馈；松开才翻转 */
          'group-active:w-7 group-active:data-[state=checked]:translate-x-3',
          'data-[state=unchecked]:bg-[var(--sw-knob-off)] data-[state=checked]:bg-[var(--sw-knob-on)]'
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
