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

export interface NextReminderBlock {
  /** 当前状态会让下一条提醒不响 */
  blocked: boolean
  /** 状态名，供 title / aria-label 使用 */
  label: string
}

/** 当前状态是否压住了下一条提醒；压住时不要把原定时间说成还会按时响 */
export function nextReminderBlock(kind: StatusKind | undefined): NextReminderBlock {
  switch (kind) {
    case 'paused':
      return { blocked: true, label: '暂停中' }
    case 'quiet':
      return { blocked: true, label: '安静时段' }
    case 'focus':
      return { blocked: true, label: '专注中' }
    case 'break':
      return { blocked: true, label: '休息中' }
    case 'meeting':
      return { blocked: true, label: '会议免打扰' }
    case 'fullscreen':
      return { blocked: true, label: '全屏免打扰' }
    default:
      return { blocked: false, label: '' }
  }
}
