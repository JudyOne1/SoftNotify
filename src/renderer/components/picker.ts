/** 时间与日期选择器共用的两层表面：凹槽触发条 + 浮层面板。
    两个组件各自写一遍就会漂，所以放在一处。 */
export const pickerTriggerClass =
  'flex h-8 cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs tabular-nums text-foreground shadow-[var(--neu-inset-sm)] transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50'

/* 浮层面板视觉；入场方式由使用方决定：时间轮盘沿用 CSS 的 anim-pop-in，
   日期日历用自己的 motion 弹簧（含退场），所以把动画类拆出来。 */
export const pickerPanelBaseClass =
  'z-50 rounded-lg bg-popover p-3 shadow-[var(--neu-raised)] ring-1 ring-[var(--border)]'

export const pickerPanelClass = `anim-pop-in ${pickerPanelBaseClass}`
