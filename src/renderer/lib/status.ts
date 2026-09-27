import type { TrayPanelSnapshot } from '@shared/types'

type StatusKind = TrayPanelSnapshot['status']['kind']

interface StatusTone {
  /** 状态圆点 / 色块 */
  dot: string
  /** 状态文字 */
  text: string
}

/** 主窗口、托盘面板、侧栏共用的「状态 → 颜色」单一来源 */
export const STATUS_TONE: Record<StatusKind, StatusTone> = {
  running: { dot: 'bg-success', text: 'text-success' },
  paused: { dot: 'bg-destructive', text: 'text-destructive' },
  focus: { dot: 'bg-primary', text: 'text-primary' },
  break: { dot: 'bg-primary', text: 'text-primary' },
  quiet: { dot: 'bg-primary', text: 'text-primary' },
  meeting: { dot: 'bg-warning', text: 'text-warning' },
  fullscreen: { dot: 'bg-warning', text: 'text-warning' },
  empty: { dot: 'bg-muted-foreground', text: 'text-muted-foreground' }
}

export function statusTone(kind: StatusKind | undefined): StatusTone {
  return STATUS_TONE[kind ?? 'empty']
}
