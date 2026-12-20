import { useState } from 'react'
import { ChevronDown, ChevronLeft } from 'lucide-react'
import { SNOOZE_PRESETS, formatSnoozeLabel, formatSnoozeShort } from './SnoozeControl'

interface Props {
  /** strict 模式不给「忽略」与「今天不再提醒」 */
  canDismiss: boolean
  /** inline：原地展开（塞在弹幕里）；pill：贴边胶囊条 */
  variant: 'inline' | 'pill'
  /** 默认稍后时长（分钟） */
  snoozeMinutes: number
  onDone: () => void
  onSnooze: (minutes: number) => void
  onMuteToday: () => void
  onPauseAll: (minutes: number) => void
  onDismiss: () => void
}

/**
 * 飘行弹幕悬停时的操作按钮组。两种摆法共用这一组按钮：
 * - inline：原地展开，按钮直接排在弹幕文字后面
 * - pill：在弹幕下沿（或上沿）浮出一条胶囊条
 * 点拆分箭头 ▾ 后原地切换成多档时长与今日免扰，避免把弹幕条撑出屏幕。
 */
export default function HoverActions({
  canDismiss,
  variant,
  snoozeMinutes,
  onDone,
  onSnooze,
  onMuteToday,
  onPauseAll,
  onDismiss
}: Props): React.JSX.Element {
  const [picking, setPicking] = useState(false)

  if (picking) {
    return (
      <span
        className={`dm-hover-actions dm-hover-actions-${variant}`}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="dm-act dm-act-icon"
          aria-label="返回"
          title="返回"
          onClick={() => setPicking(false)}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        {SNOOZE_PRESETS.map((minutes) => (
          <button
            key={minutes}
            type="button"
            className={`dm-act${minutes === snoozeMinutes ? ' dm-act-active' : ''}`}
            title={`${formatSnoozeLabel(minutes)}再提醒`}
            onClick={() => onSnooze(minutes)}
          >
            {formatSnoozeShort(minutes)}
          </button>
        ))}
        {canDismiss && (
          <button
            type="button"
            className="dm-act dm-act-mute"
            title="今天不再提醒这条，明天自动恢复"
            onClick={onMuteToday}
          >
            今日免扰
          </button>
        )}
        <button
          type="button"
          className="dm-act"
          title="暂停全部提醒 30 分钟"
          onClick={() => onPauseAll(30)}
        >
          全停30分
        </button>
      </span>
    )
  }

  return (
    <span className={`dm-hover-actions dm-hover-actions-${variant}`}>
      <button
        type="button"
        className="dm-act dm-act-done"
        onClick={(event) => {
          event.stopPropagation()
          onDone()
        }}
      >
        ✓ 完成
      </button>
      <span className="dm-act-split" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          className="dm-act dm-act-split-main"
          title={`${formatSnoozeLabel(snoozeMinutes)}再提醒一次`}
          onClick={(event) => {
            event.stopPropagation()
            onSnooze(snoozeMinutes)
          }}
        >
          {formatSnoozeLabel(snoozeMinutes)}
        </button>
        <button
          type="button"
          className="dm-act dm-act-split-toggle"
          aria-label="选择延迟时长或今日不再提醒"
          title="更多延迟时长 / 今日不再提醒"
          onClick={(event) => {
            event.stopPropagation()
            setPicking(true)
          }}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </span>
      {canDismiss && (
        <button
          type="button"
          className="dm-act dm-act-dismiss"
          onClick={(event) => {
            event.stopPropagation()
            onDismiss()
          }}
        >
          ✕ 忽略
        </button>
      )}
    </span>
  )
}
