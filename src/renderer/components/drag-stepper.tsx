import { Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useRowErrorId, useRowLabelId } from '@/components/row-label'

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))

/* 指针捕获是尽力而为，绝不能成为决定半个处理函数是否执行的那一步：
   它对元素并不拥有的 pointerId 会抛错，排在它后面的语句就被静默跳过了。
   先把按下状态装配好，最后才捕获，失败咽掉——手势靠普通冒泡一样走得通。 */
const grab = (event: React.PointerEvent): void => {
  try {
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  } catch {
    /* 捕获没成就没成，手指还在动就行 */
  }
}

/** 按住这么久，步进器就变成滑轨 */
const WAKE = 260

interface DragStepperProps {
  /** undefined = 空态（本应用里是「不限」） */
  value: number | undefined
  min: number
  max: number
  onChange: (value: number | undefined) => void
  emptyLabel?: string
  /** false = 没有空档，减到底就停在 min（专注时长这种纯数值就用它） */
  allowEmpty?: boolean
  /** 不在设置行里时（没有行标签可继承）用它自己的可访问名称 */
  label?: string
}

/**
 * −/＋ 步进器：轻点是一个数，按住横扫就是滑轨。
 * 步进准而慢、滑轨快而粗，几乎每个产品都二选一，让另一个工种变得很难受。
 * 这里同一枚控件两个都给，选哪个由手指停留多久决定。
 */
export function DragStepper({
  value,
  min,
  max,
  onChange,
  emptyLabel = '不限',
  allowEmpty = true,
  label
}: DragStepperProps): React.JSX.Element {
  const labelId = useRowLabelId()
  const errorId = useRowErrorId()
  /* 横扫途中数只活在本地：一次拖拽上百个 pointermove，逐帧回写就是逐帧落盘 +
     逐帧弹一条「已保存」。轻点也记本地，因为写请求是异步的、连续按（键盘长按连发）
     时回包会一个一个带回顾旧的数。 */
  const [draft, setDraft] = useState<number | null>(null)
  const [sweeping, setSweeping] = useState(false)
  /* 哪一头在手指下面——被按的那头要沉下去 */
  const [held, setHeld] = useState<-1 | 0 | 1>(0)
  const pill = useRef<HTMLDivElement | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const from = useRef({ x: 0, n0: 0, dir: 1 as 1 | -1, stepped: false })
  /* pointermove 在 React 里算连续事件，渲染会被推到后面：等到 pointerup 时闭包里的
     state 还可能停在倒数第二步上，照它回写就把整次横扫丢了。
     所以手势期间的真相记在 ref 里，state 只负责把它画出来。 */
    const live = useRef({ n: 0, sweep: false })
  /* 最近一次真正交给 onChange 的数。基准不能用 live——横扫期间 live 就是要写进去的目标本身，
     拿它一比就会把整次拖拽当成"没变化"而不回写。 */
  const written = useRef<number | null>(null)
  /* 空档就是 min 之下的那一格；关掉它，控件就退化成普通的 min..max 步进器 */
  const floor = allowEmpty ? 0 : min
  const num = draft ?? value ?? floor

  useEffect(() => () => window.clearTimeout(timer.current), [])

  /* 停手 250ms 之后才把显示交还给 config：连打期间每条在飞的写都带回顾旧的数，
     立刻采纳就会看见数字往回跳。写失败时也走这条路——显示退回仓库里真有的那个数，
     而不是继续显示一个没存下的数。外部改动（换条目、应用套餐）最多晚 250ms 生效。
     手势进行中绝不交还：pointermove 的间隔并不固定，
     慢速拖动时让它在半途把数收回去，就会看见数字在自己手底下跳回起点。 */
  useEffect(() => {
    if (draft === null || sweeping) return
    const handBack = window.setTimeout(() => {
      written.current = null
      setDraft(null)
    }, 250)
    return () => window.clearTimeout(handBack)
  }, [draft, value, sweeping])

  const setSweep = (next: boolean): void => {
    live.current.sweep = next
    setSweeping(next)
  }

  const commit = (next: number): void => {
    /* 同一个数不要回写：落在上下限上再按一下，不该多一次落盘和一条「已保存」 */
    if (next === written.current) return
    written.current = next
    live.current.n = next
    setDraft(next)
    onChange(next < min ? undefined : next)
  }

  const press = (dir: 1 | -1) => (event: React.PointerEvent): void => {
    event.stopPropagation()
    live.current = { n: num, sweep: false }
    from.current = { x: event.clientX, n0: num, dir, stepped: false }
    setHeld(dir)
    timer.current = window.setTimeout(() => setSweep(true), WAKE)
    /* 那两个加减号是装饰，键盘语义在整枚滑轨身上，所以手指碰过之后
       焦点就该落到这里，而不是留在被 aria-hidden 掉的按钮上 */
    pill.current?.focus({ preventScroll: true })
    grab(event)
  }

  const drag = (event: React.PointerEvent): void => {
    if (!live.current.sweep) return
    const rail = pill.current?.offsetWidth ?? 156
    /* 整条轨道走完 1..max，位移按轨道实宽按比例换算；锚点是按下那一刻的数，
       不是当前数——不然每一帧都在自己刚加的增量上再加一次 */
    const next = clamp(Math.round(from.current.n0 + ((event.clientX - from.current.x) / rail) * (max - min + 1)), floor, max)
    if (next === live.current.n) return
    live.current.n = next
    setDraft(next)
  }

  const lift = (): void => {
    window.clearTimeout(timer.current)
    setHeld(0)
    if (live.current.sweep) {
      const target = live.current.n
      setSweep(false)
      commit(target)
      return
    }
    /* 轻点在抬指时才计数：中途按住超过 WAKE 就改判成横扫 */
    if (!from.current.stepped) {
      from.current.stepped = true
      commit(clamp(live.current.n + from.current.dir, floor, max))
    }
  }

  const onKeyDown = (event: React.KeyboardEvent): void => {
    const move = (delta: number): void => {
      event.preventDefault()
      commit(clamp(num + delta, floor, max))
    }
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowRight':
        move(1)
        break
      case 'ArrowDown':
      case 'ArrowLeft':
        move(-1)
        break
      case 'PageUp':
        move(10)
        break
      case 'PageDown':
        move(-10)
        break
      case 'Home':
        event.preventDefault()
        commit(min)
        break
      case 'End':
        event.preventDefault()
        commit(max)
        break
      case 'Backspace':
      case 'Delete':
        event.preventDefault()
        commit(0)
        break
    }
  }

  return (
    <div
      ref={pill}
      className="step-pill"
      role="spinbutton"
      tabIndex={0}
      title="轻点 ±1；按住横扫就是滑轨，可快速改数"
      aria-labelledby={labelId}
      aria-label={labelId ? undefined : label}
      aria-valuemin={floor}
      aria-valuemax={max}
      aria-valuenow={num}
      aria-valuetext={num < min ? emptyLabel : undefined}
      aria-describedby={errorId}
      data-sweep={sweeping}
      data-press={!sweeping && held ? (held < 0 ? 'l' : 'r') : undefined}
      onKeyDown={onKeyDown}
    >
      <button
        type="button"
        className="step-side"
        tabIndex={-1}
        aria-hidden="true"
        onPointerDown={press(-1)}
        onPointerMove={drag}
        onPointerUp={lift}
        onPointerCancel={lift}
      >
        <Minus className="size-3.5" />
      </button>

      <span className="step-value">{num < min ? emptyLabel : num}</span>

      <button
        type="button"
        className="step-side"
        tabIndex={-1}
        aria-hidden="true"
        onPointerDown={press(1)}
        onPointerMove={drag}
        onPointerUp={lift}
        onPointerCancel={lift}
      >
        <Plus className="size-3.5" />
      </button>

      <i className="step-fill" style={{ transform: `scaleX(${num / max})` }} />
    </div>
  )
}
