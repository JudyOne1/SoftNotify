import { cn } from '@/lib/utils'

interface Props {
  /** 圆心的容器内坐标（相对弹幕包裹层） */
  x: number
  y: number
  /** 严格模式不给「忽略」 */
  canDismiss: boolean
  onDone: () => void
  onSnooze: () => void
  onDismiss: () => void
}

const SIZE = 132
const C = SIZE / 2
const R_OUT = 62
const R_IN = 34
const R_LABEL = 48

function pt(radius: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180
  return [C + radius * Math.cos(a), C + radius * Math.sin(a)]
}

/** 环形扇区路径：外弧顺时针、内弧逆时针 */
function wedge(from: number, to: number): string {
  const [ox1, oy1] = pt(R_OUT, from)
  const [ox2, oy2] = pt(R_OUT, to)
  const [ix1, iy1] = pt(R_IN, from)
  const [ix2, iy2] = pt(R_IN, to)
  return [
    `M ${ox1.toFixed(2)} ${oy1.toFixed(2)}`,
    `A ${R_OUT} ${R_OUT} 0 0 1 ${ox2.toFixed(2)} ${oy2.toFixed(2)}`,
    `L ${ix2.toFixed(2)} ${iy2.toFixed(2)}`,
    `A ${R_IN} ${R_IN} 0 0 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)}`,
    'Z'
  ].join(' ')
}

/**
 * 悬停操作：在鼠标位置弹出一个环形菜单，按动作数量等分成几块扇区。
 * 三项时是 完成（上）/ 延迟（右下）/ 忽略（左下）；严格模式只有两块。
 * 用环形而不是一排按钮：按钮条会伸出弹幕右侧、还跟弹幕主题对不上；
 * 环形永远在光标处，往哪个方向一划就点哪块，视线不用离开鼠标。
 */
export default function RadialActions({
  x,
  y,
  canDismiss,
  onDone,
  onSnooze,
  onDismiss
}: Props): React.JSX.Element {
  const actions = [
    { key: 'done', label: '完成', tone: 'primary' as const, onSelect: onDone },
    { key: 'snooze', label: '延迟', onSelect: onSnooze },
    ...(canDismiss ? [{ key: 'dismiss', label: '忽略', onSelect: onDismiss }] : [])
  ]
  const step = 360 / actions.length

  return (
    <span className="dm-ring" role="menu" aria-label="提醒操作" style={{ left: x, top: y }}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        {actions.map((action, index) => {
          // 第一块对准正上方，其余顺时针排
          const center = -90 + index * step
          const from = center - step / 2
          const to = center + step / 2
          const [lx, ly] = pt(R_LABEL, center)
          return (
            <g
              key={action.key}
              role="menuitem"
              className={cn('dm-ring-item', action.tone === 'primary' && 'dm-ring-primary')}
              onClick={(event) => {
                event.stopPropagation()
                action.onSelect()
              }}
            >
              <path className="dm-ring-sector" d={wedge(from, to)} />
              <text className="dm-ring-label" x={lx} y={ly} textAnchor="middle" dominantBaseline="central">
                {action.label}
              </text>
            </g>
          )
        })}
      </svg>
    </span>
  )
}
