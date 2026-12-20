import { BellOff, ChevronDown, CirclePause, Clock3 } from 'lucide-react'

export const SNOOZE_PRESETS = [5, 15, 30, 60] as const
export const PAUSE_ALL_PRESETS = [30, 60] as const

export function formatSnoozeLabel(minutes: number): string {
  return minutes === 60 ? '1 小时后' : `${minutes} 分钟后`
}

export function formatSnoozeChip(minutes: number): string {
  return minutes === 60 ? '1 小时' : `${minutes} 分钟`
}

export function formatSnoozeShort(minutes: number): string {
  return minutes === 60 ? '1小时' : `${minutes}分`
}

interface SplitProps {
  defaultMinutes: number
  open: boolean
  variant: 'kegel' | 'strong' | 'card'
  onSnoozeDefault: () => void
  onToggleOpen: () => void
}

/**
 * 拆分式「稍后」按钮：左半边按默认时长一键延后，右半边 ▾ 展开多档时长与今日不再提醒。
 */
export function SnoozeSplitButton({
  defaultMinutes,
  open,
  variant,
  onSnoozeDefault,
  onToggleOpen
}: SplitProps): React.JSX.Element {
  return (
    <span
      className={`snooze-split snooze-split-${variant}${open ? ' is-open' : ''}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className="snooze-split-main"
        title={`${formatSnoozeLabel(defaultMinutes)}再提醒一次`}
        onClick={(event) => {
          event.stopPropagation()
          onSnoozeDefault()
        }}
      >
        {formatSnoozeLabel(defaultMinutes)}
      </button>
      <button
        type="button"
        className="snooze-split-toggle"
        aria-expanded={open}
        aria-label="选择延迟时长或不再提醒"
        title="选择其他时长或不再提醒"
        onClick={(event) => {
          event.stopPropagation()
          onToggleOpen()
        }}
      >
        <ChevronDown aria-hidden="true" />
      </button>
    </span>
  )
}

interface DrawerProps {
  defaultMinutes: number
  /** 严格模式不提供「今天不再提醒」，只保留延后时长与暂停全部 */
  canMuteToday: boolean
  /** 紧凑模式（用于角落卡片或强提醒栈行内） */
  compact?: boolean
  onSnooze: (minutes: number) => void
  onMuteToday: () => void
  onPauseAll: (minutes: number) => void
}

/**
 * 原地展开的延迟与免打扰面板：留在卡片文档流内，天然位于浮层命中区中，不会出现弹出菜单被裁切或点不中的问题。
 */
export function SnoozeDrawer({
  defaultMinutes,
  canMuteToday,
  compact = false,
  onSnooze,
  onMuteToday,
  onPauseAll
}: DrawerProps): React.JSX.Element {
  return (
    <div
      className={`snooze-drawer${compact ? ' is-compact' : ''}`}
      role="group"
      aria-label="延迟与免打扰选项"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="snooze-drawer-row">
        <span className="snooze-drawer-label">
          <Clock3 aria-hidden="true" />
          延后再提醒
        </span>
        <div className="snooze-chips">
          {SNOOZE_PRESETS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              className={`snooze-chip${minutes === defaultMinutes ? ' is-default' : ''}`}
              onClick={() => onSnooze(minutes)}
            >
              {compact ? formatSnoozeShort(minutes) : formatSnoozeChip(minutes)}
            </button>
          ))}
        </div>
      </div>

      <div className="snooze-drawer-foot">
        {canMuteToday && (
          <button
            type="button"
            className="snooze-mute-btn"
            title="今天不再弹出这条提醒，明天自动恢复"
            onClick={onMuteToday}
          >
            <BellOff aria-hidden="true" />
            今天不再提醒
          </button>
        )}
        <span className="snooze-pause-group">
          <CirclePause aria-hidden="true" />
          <span className="snooze-pause-label">暂停全部</span>
          {PAUSE_ALL_PRESETS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              className="snooze-pause-chip"
              title={`暂停所有提醒 ${formatSnoozeChip(minutes)}`}
              onClick={() => onPauseAll(minutes)}
            >
              {formatSnoozeShort(minutes)}
            </button>
          ))}
        </span>
      </div>
    </div>
  )
}
