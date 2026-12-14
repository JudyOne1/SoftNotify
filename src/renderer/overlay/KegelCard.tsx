import * as PopoverPrimitive from '@radix-ui/react-popover'
import { ChevronDown, HelpCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

/** 收紧/放松默认 3 秒，一组 10 次 */
const DEFAULT_HOLD_SEC = 3
const DEFAULT_REPS = 10

/** 「?」里的注意事项：原文照抄，不要改写成医学建议 */
const TIPS = [
  '收紧 3 秒，放松 3 秒，一组 10 次，每天 3 组',
  '只收骨盆底肌，别收肚子、大腿和臀部',
  '全程正常呼吸，不要憋气',
  '不要用「中断小便」的方式练习',
  '一般坚持 3–6 周才可能有改善，别加量'
]

const REFERENCES = [
  {
    label: 'Mayo Clinic · Kegel exercises（2024-10 更新）',
    url: 'https://www.mayoclinic.org/healthy-lifestyle/womens-health/in-depth/kegel-exercises/art-20045283'
  },
  {
    label: 'NIDDK / NIH · Kegel Exercises（2021-11 审阅）',
    url: 'https://www.niddk.nih.gov/health-information/urologic-diseases/kegel-exercises'
  }
]

interface KegelCardProps {
  /** 这条提醒这次选中的文案 */
  text: string
  /** 收紧秒数（放松用同样秒数） */
  holdSec?: number
  /** 一组次数 */
  reps?: number
  /** 低调文案：标题显示「静力练习」 */
  discreet?: boolean
  /** 记一次打卡并收起 */
  onDone: () => void
  /** 5 分钟后再提醒一次 */
  onSnooze: () => void
  /** 收起卡片，不记打卡 */
  onCollapse: () => void
}

/** 一帧的节奏状态：处在收紧还是放松、这一相位走了多少、第几次 */
interface RhythmFrame {
  phase: 'tighten' | 'relax'
  ratio: number
  rep: number
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value as number)))
}

/**
 * 提肛提醒的节奏卡：进右下角那一摞，点「开始」才播放。
 * 收紧 holdSec 秒 → 放松同样秒数 → 循环 reps 次 → 自动结束。
 */
export function KegelCard({
  text,
  holdSec,
  reps,
  discreet = false,
  onDone,
  onSnooze,
  onCollapse
}: KegelCardProps): React.JSX.Element {
  const hold = clampInt(holdSec, DEFAULT_HOLD_SEC, 1, 60)
  const total = clampInt(reps, DEFAULT_REPS, 1, 99)
  const [running, setRunning] = useState(false)
  const [paused, setPaused] = useState(false)
  const [frame, setFrame] = useState<RhythmFrame | null>(null)
  const [finished, setFinished] = useState(false)
  /** 已经走了多少毫秒：暂停时停在这里，继续时从这里接着算 */
  const elapsedRef = useRef(0)

  // 用累计时间推节奏：每帧只读一次 performance.now()，掉帧也不会走拍。
  // 暂停靠「起点往前挪」实现：继续时把 startedAt 推回到已走过的位置，节拍不跳。
  useEffect(() => {
    if (!running || paused) return
    const holdMs = hold * 1000
    const cycleMs = holdMs * 2
    const startedAt = performance.now() - elapsedRef.current
    let raf = 0
    const tick = (): void => {
      const elapsed = performance.now() - startedAt
      elapsedRef.current = elapsed
      if (elapsed >= cycleMs * total) {
        setFrame(null)
        setFinished(true)
        setRunning(false)
        return
      }
      const index = Math.floor(elapsed / cycleMs)
      const inside = elapsed - index * cycleMs
      setFrame(inside < holdMs
        ? { phase: 'tighten', ratio: inside / holdMs, rep: index + 1 }
        : { phase: 'relax', ratio: (inside - holdMs) / holdMs, rep: index + 1 })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    // 卸载（收起卡片 / 别的窗口点掉了）时必须停掉，否则循环会在无主组件上空转
    return () => window.cancelAnimationFrame(raf)
  }, [running, paused, hold, total])

  const title = discreet ? '静力练习' : '提肛练习'
  /** 未开始时的一句说明；默认参数下读起来正好是「10 次 · 约 1 分钟」 */
  const hint = discreet
    ? `该做一组了 · ${total} 次 · 约 ${Math.max(1, Math.round((hold * 2 * total) / 60))} 分钟`
    : `收紧骨盆底肌，保持 ${hold} 秒再放松`
  // 收紧程度 0→1：半径与箭头位移都跟着它走，放松时原路回弹
  const squeeze = frame ? (frame.phase === 'tighten' ? frame.ratio : 1 - frame.ratio) : 0
  const percent = frame
    ? (frame.phase === 'tighten' ? frame.ratio : 1 - frame.ratio) * 100
    : finished ? 100 : 0
  const secondsLeft = frame ? Math.max(1, Math.ceil((1 - frame.ratio) * hold)) : 0

  return (
    <article className="kegel-card" aria-label={title}>
      <header className="kegel-head">
        <span className="kegel-title">{title}</span>
        <KegelTips />
        <button
          type="button"
          className="kegel-icon-btn"
          aria-label="收起节奏卡"
          title="收起，不记打卡"
          onClick={onCollapse}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </header>

      {frame ? (
        <>
          <div className="kegel-body">
            <KegelDial squeeze={squeeze} />
            <div className="kegel-meta">
              <strong className="kegel-phase">{frame.phase === 'tighten' ? '收紧' : '放松'}</strong>
              <span className="kegel-seconds">{secondsLeft} 秒</span>
              <span className="kegel-count">第 {frame.rep} / {total} 次</span>
            </div>
          </div>
          <KegelBar percent={percent} />
          <div className="kegel-actions">
            <button
              type="button"
              className="kegel-btn"
              aria-pressed={paused}
              onClick={() => setPaused((value) => !value)}
            >
              {paused ? '继续' : '暂停'}
            </button>
            <button type="button" className="kegel-btn" onClick={onSnooze}>
              稍后
            </button>
          </div>
        </>
      ) : finished ? (
        <>
          <p className="kegel-done">完成一组</p>
          <KegelBar percent={100} />
          <div className="kegel-actions">
            <button type="button" className="kegel-btn kegel-btn-primary" onClick={onDone}>
              完成
            </button>
          </div>
        </>
      ) : (
        <>
          {text && <p className="kegel-text">{text}</p>}
          <p className="kegel-desc">{hint}</p>
          <div className="kegel-actions">
            <button
              type="button"
              className="kegel-btn kegel-btn-primary"
              onClick={() => {
                elapsedRef.current = 0
                setPaused(false)
                setFinished(false)
                setRunning(true)
              }}
            >
              开始
            </button>
            <button type="button" className="kegel-btn" onClick={onSnooze}>
              稍后
            </button>
          </div>
        </>
      )}
    </article>
  )
}

/** 外圈静止，内圈与核心圆随收紧缩进，中间的箭头向上顶并变亮 */
function KegelDial({ squeeze }: { squeeze: number }): React.JSX.Element {
  const round = (value: number): number => Math.round(value * 100) / 100
  return (
    <svg className="kegel-dial" viewBox="0 0 72 72" aria-hidden="true">
      <circle className="kegel-ring-outer" cx="36" cy="36" r="33" />
      <circle className="kegel-ring-inner" cx="36" cy="36" r={round(29 - 5 * squeeze)} />
      <circle className="kegel-core" cx="36" cy="36" r={round(18 - 3.4 * squeeze)} />
      <path
        className="kegel-arrow"
        d="M36 28.5 L43.5 36 H39.2 V43.5 H32.8 V36 H28.5 Z"
        transform={`translate(0 ${round(-5 * squeeze)})`}
        style={{ opacity: round(0.5 + 0.5 * squeeze) }}
      />
    </svg>
  )
}

/** 呼吸条：收紧时 0→100%，放松时 100→0%，结束时停在 100% */
function KegelBar({ percent }: { percent: number }): React.JSX.Element {
  const width = Math.round(percent * 10) / 10
  return (
    <div className="kegel-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)}>
      <span className="kegel-bar-fill" style={{ width: `${width}%` }} />
    </div>
  )
}

/** 「?」浮层：练习须知与两条参考文献，链接交给系统浏览器打开 */
function KegelTips(): React.JSX.Element {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>
        <button type="button" className="kegel-icon-btn" aria-label="练习须知" title="练习须知">
          <HelpCircle aria-hidden="true" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        {/* 浮层挂到 body：浮层窗口里点得到它，靠 OverlayApp 把这块矩形一并上报给 Rust */}
        <PopoverPrimitive.Content
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          data-kegel-tips
          aria-label="练习须知"
          className="anim-pop-in kegel-tips"
        >
          <p className="kegel-tips-title">练的时候注意</p>
          <ul className="kegel-tips-list">
            {TIPS.map((tip) => <li key={tip}>· {tip}</li>)}
          </ul>
          <p className="kegel-tips-title">参考</p>
          {REFERENCES.map((reference) => (
            <p key={reference.url} className="kegel-tips-ref">
              <a
                href={reference.url}
                onClick={(event) => {
                  event.preventDefault()
                  void window.notifyAPI.openExternal(reference.url)
                }}
              >
                {reference.label}
              </a>
              <button
                type="button"
                className="kegel-tips-url"
                title="用浏览器打开"
                onClick={() => void window.notifyAPI.openExternal(reference.url)}
              >
                {reference.url}
              </button>
            </p>
          ))}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
