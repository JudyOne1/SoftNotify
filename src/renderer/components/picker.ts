/** 时间与日期选择器共用的两层表面：凹槽触发条 + 浮层面板。
    两个组件各自写一遍就会漂，所以放在一处。 */
export const pickerTriggerClass =
  'flex h-8 cursor-pointer items-center gap-1 rounded-md px-2.5 text-xs tabular-nums text-foreground shadow-[var(--neu-inset-sm)] transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50'

/* 浮层面板：和新建菜单、下拉同一套入场（anim-pop-in），不然它是全站唯一
   凭空出现的一块面。 */
export const pickerPanelClass = 'anim-pop-in z-50 rounded-lg bg-popover p-3 shadow-[var(--neu-raised)] ring-1 ring-[var(--border)]'
