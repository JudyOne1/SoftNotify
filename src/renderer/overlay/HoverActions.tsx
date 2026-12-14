interface Props {
  /** strict 模式不给「忽略」 */
  canDismiss: boolean
  /** inline：原地展开（塞在弹幕里）；pill：贴边胶囊条 */
  variant: 'inline' | 'pill'
  onDone: () => void
  onSnooze: () => void
  onDismiss: () => void
}

/**
 * 飘行弹幕悬停时的操作按钮组。两种摆法共用这一组按钮：
 * - inline：原地展开，按钮直接排在弹幕文字后面
 * - pill：在弹幕下沿（或上沿）浮出一条胶囊条
 * 颜色全部走主题 token，浅色主题下也跟着变。
 */
export default function HoverActions({
  canDismiss,
  variant,
  onDone,
  onSnooze,
  onDismiss
}: Props): React.JSX.Element {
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
      <button
        type="button"
        className="dm-act"
        title="5 分钟后再提醒一次"
        onClick={(event) => {
          event.stopPropagation()
          onSnooze()
        }}
      >
        5 分钟后
      </button>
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
