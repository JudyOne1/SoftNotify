import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import {
  Accessibility,
  CalendarClock,
  Clock3,
  Droplets,
  Eye,
  Timer,
  X,
  type LucideIcon
} from 'lucide-react'
import type { Config, DanmakuStyle, ReminderItem } from '@shared/types'
import { themeAccent } from '@shared/theme-accents'
import { playReminderSequence } from '../audio/voice'
import { formatNow } from '@/lib/format'
import { unlockAudio } from '../audio/chime'
import { motionMs } from '@/lib/motion'
import HoverActions from './HoverActions'
import { SnoozeDrawer, SnoozeSplitButton } from './SnoozeControl'
import './overlay.css'

/** 强提醒栈与节奏卡仅在主屏且存在待处理强提醒时渲染，懒加载避免多屏浮层常驻加载 motion/react 与 radix popover */
const NotificationStack = lazy(() =>
  import('@/components/notification-stack').then((mod) => ({ default: mod.NotificationStack }))
)
const KegelCard = lazy(() =>
  import('./KegelCard').then((mod) => ({ default: mod.KegelCard }))
)

interface DanmakuItem {
  id: number
  text: string
  top: number
  duration: number
  fontSize: number
  color: string
  itemId?: string
  /** 预览弹幕（桌面预览 / 测试提醒）：保留悬停与点击体验，但不向后端记打卡/贪睡/忽略 */
  preview?: boolean
  deliveryId?: number
  source?: 'reminder' | 'schedule' | 'todo'
  priority?: 'high'
  strict?: boolean
  escalate?: number
  lane: number
  accent: string
  time: string
  name?: string
  completing?: boolean
  /** 常驻不消失：飘完一遍重新飘 / 卡片一直留着 */
  persist?: boolean
  /** 弹幕重飘的轮次，用作 key 让节点重挂载、动画从头播 */
  round?: number
  /** 合并胶囊：同屏超出上限时，多出来的提醒折叠成一条计数 */
  merged?: number
  /** 触发这条提醒时的今日打卡进度，让「完成了」点下去有落点 */
  progress?: { count: number; goal?: number }
}

/** 默认弹幕：白/灰三档，保留原来的随机层次 */
const DEFAULT_DANMAKU_COLORS = ['#f9fafb', '#e5e7eb', '#d1d5db']
/** 开启「跟随主题」且当前是亮色时，裸文字弹幕换成深色字，否则白字压在浅色壁纸上会消失 */
const LIGHT_DANMAKU_COLORS = ['#111827', '#1f2937', '#374151']

/** 强提醒常驻栈在命中区里的虚拟 id；真实弹幕 id 从 0 递增 */
const STRONG_HIT_ID = -1_000_000
/** 节奏卡的「?」浮层挂在 body 上（不在常驻栈子树里），命中区单独给它一个虚拟 id */
const TIPS_HIT_ID = -1_000_001

interface StrongItem {
  id: string
  previewFor?: string
  name?: string
  text: string
  strict?: boolean
  at: number
}

const DEFAULT_STYLE: DanmakuStyle = {
  opacity: 1,
  fontScale: 1,
  stroke: true,
  capsule: true,
  form: 'danmaku',
  cardCorner: 'bottom-right',
  cardSeconds: 12
}

/** 角落卡片形态同屏最多叠几张，超出的沿用合并胶囊 */
const MAX_CARDS = 4

/** 屏幕纵向车道数：多条弹幕同时出现时避免重叠；窄区域自动减车道 */
const MAX_LANES = 6

let nextId = 0

/** 由配置解析弹幕显示区域（垂直百分比）与车道数 */
function resolveZone(config: Config | null): { start: number; end: number; laneCount: number } {
  const zone = config?.danmakuZone ?? 'full'
  let start = 0
  let end = 100
  if (zone === 'top-half') end = 50
  else if (zone === 'bottom-half') start = 50
  else if (zone === 'custom') {
    start = config?.zoneStart ?? 0
    end = config?.zoneEnd ?? 30
  }
  const height = (end - start) * window.innerHeight / 100
  const scale = config?.danmaku?.fontScale ?? 1
  const row = config?.danmaku?.capsule === false ? 84 * scale : 18 * scale + 22
  const laneCount = Math.max(1, Math.min(MAX_LANES, Math.floor(height / row)))
  return { start, end, laneCount }
}

function iconFor(name: string | undefined, text: string): LucideIcon {
  const value = `${name ?? ''}${text}`
  if (/水|喝|补水|hydr/i.test(value)) return Droplets
  if (/眼|屏幕|休息|护眼/i.test(value)) return Eye
  if (/伸展|拉伸|站立|活动|肩颈/i.test(value)) return Accessibility
  if (/专注|番茄|工作/i.test(value)) return Timer
  if (/日程|会议|安排|计划/i.test(value)) return CalendarClock
  return Clock3
}

/** 打卡进度：设了目标显示 x/y，没设目标也要让人看见次数被记下了 */
function goalText(progress: { count: number; goal?: number }, short = false): string {
  const { count, goal } = progress
  if (goal) return short ? `${count}/${goal}` : `今天 ${count}/${goal}`
  return short ? `已记 ${count} 次` : `今天已记 ${count} 次`
}

function randomItem(
  text: string,
  itemId: string | undefined,
  priority: 'high' | undefined,
  config: Config | null,
  lane: number,
  strict?: boolean,
  escalate?: number,
  name?: string,
  progress?: { count: number; goal?: number },
  source?: 'reminder' | 'schedule' | 'todo'
): DanmakuItem {
  const theme = config?.theme ?? 'default'
  /* 跟随主题时读文档上的实际主题：这里在 onReminder 回调里跑，闭包拿不到最新 state */
  const lightText = config?.danmakuFollowTheme === true && document.documentElement.dataset.theme === 'light'
  /* 自定义就只用用户选的那一支颜色；默认仍是原来的白/灰随机 */
  const colors = theme === 'custom'
    ? [themeAccent('custom', config?.danmakuColor)]
    : lightText ? LIGHT_DANMAKU_COLORS : DEFAULT_DANMAKU_COLORS
  const isCard = (config?.danmaku?.form ?? 'danmaku') === 'card'
  // speedSeconds 为遍历基准秒，实际区间在其 ±25% 内浮动
  const sec = config?.speedSeconds ?? 11
  const min = sec * 0.78
  const max = sec * 1.25
  // 时长按文案长度自适应：长文慢飘，读得完；重要/升级再放慢
  const base = min + Math.random() * (max - min)
  const factor = (0.8 + text.length / 40) * (priority === 'high' ? 1.5 : 1) * (escalate && escalate >= 2 ? 1.3 : 1)
  const duration = isCard
    ? config?.danmaku.cardSeconds ?? 12
    : Math.min(max * 1.8, Math.max(min * 0.8, base * factor))
  // 在显示区域内按车道分布，车道内随机小偏移
  const { start, end, laneCount } = resolveZone(config)
  const laneHeight = (end - start) / laneCount
  const top = start + lane * laneHeight + laneHeight * (0.45 + Math.random() * 0.1)
  return {
    id: nextId++,
    text,
    top,
    duration,
    fontSize: Math.round(
      (28 + Math.floor(Math.random() * 5) * 4) * (priority === 'high' ? 1.35 : 1) * (escalate && escalate >= 2 ? 1.2 : 1)
    ),
    color: colors[Math.floor(Math.random() * colors.length)],
    itemId,
    source,
    progress,
    priority,
    strict,
    escalate,
    lane,
    accent: themeAccent(config?.theme ?? 'default', config?.danmakuColor),
    time: formatNow(),
    name
  }
}

export default function OverlayApp(): React.JSX.Element {
  const [items, setItems] = useState<DanmakuItem[]>([])
  /** 强提醒常驻栈：严格模式与开启追到点的重要提醒，处理完才消失 */
  const [strongItems, setStrongItems] = useState<StrongItem[]>([])
  const strongRef = useRef<HTMLDivElement | null>(null)
  const configRef = useRef<Config | null>(null)
  /** 提醒项配置：按 id 查这条是不是提肛提醒，以及节奏卡的两个参数 */
  const [reminders, setReminders] = useState<ReminderItem[]>([])
  /** onReminder 的监听只挂一次，闭包读不到 state，所以同时留一份 ref 给它用 */
  const remindersRef = useRef<ReminderItem[]>([])
  const [style, setStyle] = useState<DanmakuStyle>(DEFAULT_STYLE)
  const [hoverEnabled, setHoverEnabled] = useState(true)
  const [hoverActionStyle, setHoverActionStyle] = useState<NonNullable<Config['hoverActionStyle']>>('inline')
  const [snoozeMinutes, setSnoozeMinutes] = useState(5)
  const [openCardSnoozeId, setOpenCardSnoozeId] = useState<number | null>(null)
  const [openStrongSnoozeId, setOpenStrongSnoozeId] = useState<string | null>(null)
  /** 浮层自己也要跟随 themeMode：否则强提醒栈和角落卡片按系统主题画，和主窗口对不上 */
  const [themeMode, setThemeMode] = useState<Config['themeMode']>('system')
  /** 胶囊与角落卡片是否跟随主题；关闭时固定深底白字 */
  const [followTheme, setFollowTheme] = useState(false)
  const [hoveredId, setHoveredId] = useState<number | null>(null)
  /** 悬停开始时鼠标在窗口内的位置（Rust 命中轮询带过来的），胶囊条跟在光标正下方 */
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null)
  /** 各弹幕交互区元素引用，用于向主进程上报可点击区域 */
  const wrapperRefs = useRef(new Map<number, HTMLElement>())
  // 事件可能在同一次渲染前连续到达。同步登记和移除，避免处理回执和动画结束重复释放车道。
  const active = useRef(new Map<number, DanmakuItem>())
  const mergedId = useRef<number | null>(null)

  const add = (item: DanmakuItem): void => {
    active.current.set(item.id, item)
    setItems((prev) => [...prev, item])
  }
  const remove = (id: number): void => {
    if (!active.current.delete(id)) return
    if (mergedId.current === id) mergedId.current = null
    setItems((prev) => prev.filter((item) => item.id !== id))
  }

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)')
    const apply = (): void => {
      document.documentElement.dataset.theme = themeMode === 'system'
        ? media.matches ? 'light' : 'dark'
        : themeMode
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [themeMode])

  useEffect(() => {
    /** 首次读取与热更新走同一条路：ref 给事件闭包，state 给渲染 */
    const applyConfig = (c: Config): void => {
      configRef.current = c
      if (c.danmaku) setStyle(c.danmaku)
      setHoverEnabled(c.hoverInteraction !== false)
      setHoverActionStyle(c.hoverActionStyle ?? 'inline')
      setSnoozeMinutes(c.snoozeMinutes ?? 5)
      setThemeMode(c.themeMode)
      setFollowTheme(c.danmakuFollowTheme === true)
      const list = c.reminders ?? []
      remindersRef.current = list
      setReminders(list)
    }
    void window.notifyAPI.getConfig().then(applyConfig)
    const offConfig = window.notifyAPI.onConfigChanged(applyConfig)
    // 应用重启/浮层重建后，后端把还没处理的强提醒送回来；
    // 两个监听都挂好再报 ready，避免重放事件比监听先到而丢失
    let pendingReady = false
    let reminderReady = false
    let readySent = false
    const signalReady = (): void => {
      if (readySent || !pendingReady || !reminderReady) return
      readySent = true
      window.notifyAPI.overlayReady()
    }
    const offPendingStrong = window.notifyAPI.onStrongPending((pending) => {
      setStrongItems((prev) => {
        const replayed = pending.map((item) => ({
          id: item.id,
          name: item.name,
          text: item.text,
          strict: item.strict,
          at: item.at
        }))
        const ids = new Set(replayed.map((item) => item.id))
        return [...replayed, ...prev.filter((item) => !ids.has(item.id))]
      })
    }, () => {
      pendingReady = true
      signalReady()
    })
    const offReminder = window.notifyAPI.onReminder((payload) => {
      // 提肛提醒只出节奏卡：Rust 那边已经把它标成 strong，这里再兜一层，
      // 保证它无论走哪条路都不进弹幕流
      const kegel = payload.itemId
        ? remindersRef.current.some((item) => item.id === payload.itemId && item.kegel === true)
        : false
      // 强提醒不进普通弹幕流：只在一块宿主浮层里挂常驻栈，处理完才移除
      if (payload.strong === true) {
        if (payload.strongHost && payload.itemId) {
          const id = payload.preview ? `preview:${payload.itemId}` : payload.itemId
          setStrongItems((prev) => [
            {
              id,
              previewFor: payload.preview ? payload.itemId : undefined,
              name: payload.name,
              text: payload.preview ? `预览 · ${payload.text}` : payload.text,
              strict: payload.strict,
              at: Date.now()
            },
            ...prev.filter((item) => item.id !== id)
          ])
        }
      } else if (!kegel) {
        // 选最空的车道；全满则随机（车道数随显示区域收窄而减少）
        const laneCount = resolveZone(configRef.current).laneCount
        const loads = new Array<number>(laneCount).fill(0)
        for (const item of active.current.values()) {
          if (item.lane < laneCount) loads[item.lane]++
        }
        const lane = loads.indexOf(Math.min(...loads))
        const isCard = configRef.current?.danmaku.form === 'card'
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const cap = isCard ? MAX_CARDS : still ? laneCount : laneCount * 2
        if (active.current.size >= cap) {
          // 同屏已经挤满：不再堆叠，多出来的提醒并进一条计数胶囊
          if (mergedId.current !== null) {
            const id = mergedId.current
            setItems((prev) => prev.map((item) => (item.id === id
              ? { ...item, merged: (item.merged ?? 0) + 1, text: `另有 ${item.merged! + 1} 条提醒` }
              : item)))
          } else {
            const badge = {
              ...randomItem('另有提醒', undefined, undefined, configRef.current, lane, undefined, undefined, undefined),
              merged: 1,
              text: '另有 1 条提醒'
            }
            mergedId.current = badge.id
            add(badge)
          }
        } else {
          const item = randomItem(
            payload.preview ? `预览 · ${payload.text}` : payload.text,
            payload.preview ? undefined : payload.itemId,
            payload.priority,
            configRef.current,
            lane,
            payload.strict,
            payload.escalate,
            payload.name,
            payload.todayCount === undefined ? undefined : { count: payload.todayCount, goal: payload.dailyGoal },
            payload.source
          )
          add({
            ...item,
            preview: payload.preview === true,
            deliveryId: payload.deliveryId,
            persist: !payload.preview && payload.persist === true
          })
        }
      }
      if (payload.sound || payload.voiceClipId) {
        playReminderSequence({
          sound: payload.sound,
          volume: payload.volume,
          audioUrl: payload.audioUrl,
          itemId: payload.itemId,
          soundPreset: payload.soundPreset,
          voiceClipId: payload.voiceClipId,
          voiceLevel: payload.voiceLevel,
          voiceVolume: payload.voiceVolume,
          voiceGapMs: payload.voiceGapMs,
          voiceOverlap: configRef.current?.voiceOverlap,
          voiceHeadphonesOnly: configRef.current?.voiceHeadphonesOnly,
          voicePack: configRef.current?.voicePack
        })
      }
    }, () => {
      reminderReady = true
      signalReady()
    })
    // 在托盘/主窗/另一块浮层点掉后，常驻栈要同步移除
    const offHandled = window.notifyAPI.onReminderHandled((itemId) => {
      setStrongItems((prev) => prev.filter((item) => item.id !== itemId))
      for (const item of active.current.values()) {
        if (item.itemId === itemId && !item.completing) remove(item.id)
      }
    })
    // 浏览器自动播放策略下 AudioContext 可能处于 suspended；用户任意点击/按键即解锁
    const unlock = (): void => unlockAudio()
    document.addEventListener('pointerdown', unlock, { once: true })
    document.addEventListener('keydown', unlock, { once: true })
    // 必须退订：HMR/重挂载时监听叠加会导致一次提醒出多条弹幕
    return () => {
      offReminder()
      offPendingStrong()
      offConfig()
      offHandled()
      document.removeEventListener('pointerdown', unlock)
      document.removeEventListener('keydown', unlock)
    }
  }, [])

  const hasInteractiveItems = strongItems.length > 0 || (hoverEnabled && items.length > 0)
  /**
   * 持续上报交互区实时位置：弹幕靠 CSS 动画移动，静态矩形会立刻失效。
   * 每 120ms 读取一次实际位置，有变化才发 IPC。
   */
  useEffect(() => {
    if (!hasInteractiveItems) {
      window.notifyAPI.setOverlayUiRects([])
      return
    }
    let last = ''
    const report = (): void => {
      const rects: Array<{ id: number; x: number; y: number; w: number; h: number }> = []
      // 强提醒栈排在最前：它展开时会盖住上面的普通卡片，命中要优先给它
      const strong = strongRef.current
      if (strong) {
        const rect = strong.getBoundingClientRect()
        rects.push({
          id: STRONG_HIT_ID,
          x: Math.round(rect.left) - 6,
          y: Math.round(rect.top) - 6,
          w: Math.round(rect.width) + 12,
          h: Math.round(rect.height) + 12
        })
      }
      // 节奏卡的「?」与「⚙」浮层都是 portal 到 body 的，不在常驻栈子树里，统一上报命中区
      for (const pop of document.querySelectorAll<HTMLElement>('[data-kegel-tips], [data-kegel-popover]')) {
        const r = pop.getBoundingClientRect()
        if (r.width <= 0 || r.height <= 0) continue
        rects.push({
          id: TIPS_HIT_ID,
          x: Math.round(r.left) - 6,
          y: Math.round(r.top) - 6,
          w: Math.round(r.width) + 12,
          h: Math.round(r.height) + 12
        })
      }
      if (hoverEnabled) {
        for (const [id, el] of wrapperRefs.current.entries()) {
          const r = el.getBoundingClientRect()
          // 打卡胶囊覆盖在文字上，范围略放宽便于命中
          rects.push({ id, x: Math.round(r.left) - 6, y: Math.round(r.top) - 6, w: Math.round(r.width) + 12, h: Math.round(r.height + 12) })
          // 悬停动作条、卡片按钮条与展开的延迟面板都可能伸出弹幕本体之外，统一纳入命中区
          for (const extra of el.querySelectorAll<HTMLElement>('.dm-actions, .dm-hover-bar')) {
            const ar = extra.getBoundingClientRect()
            if (ar.width > 0 && ar.height > 0) {
              // 纵向多留 12px 过渡区，覆盖胶囊条与弹幕之间 10px 间距，避免移向按钮时掉 hover
              rects.push({ id, x: Math.round(ar.left) - 6, y: Math.round(ar.top) - 12, w: Math.round(ar.width) + 12, h: Math.round(ar.height) + 24 })
            }
          }
        }
      }
      if (rects.length === 0) {
        if (last !== '[]') {
          last = '[]'
          window.notifyAPI.setOverlayUiRects([])
        }
        return
      }
      const key = JSON.stringify(rects)
      if (key !== last) {
        last = key
        window.notifyAPI.setOverlayUiRects(rects)
      }
    }
    report()
    const timer = setInterval(report, 120)
    return () => clearInterval(timer)
  }, [hoverEnabled, hasInteractiveItems, hoveredId])

  useEffect(() => {
    // 普通弹幕关闭悬停交互时，命中区只剩强提醒栈；这里依然要收它的事件
    return window.notifyAPI.onOverlayHover((info) => {
      setHoveredId(info.id)
      if (info.id !== null && info.id >= 0) setHoverPos({ x: info.x, y: info.y })
    })
  }, [])

  const done = async (item: DanmakuItem): Promise<void> => {
    const current = active.current.get(item.id)
    if ((!item.itemId && !item.preview) || !current || current.completing) return
    active.current.set(item.id, { ...current, completing: true })
    if (item.itemId && !item.preview) {
      try {
        if (item.source === 'todo') await window.notifyAPI.todoDone(item.itemId, true)
        await window.notifyAPI.checkin(item.itemId, item.deliveryId)
      } catch {
        if (!active.current.has(item.id)) return
        active.current.set(item.id, current)
        setItems((prev) => prev.map((row) => row.id === item.id
          ? { ...row, text: `保存失败，点击重试 · ${current.text}`, persist: true }
          : row))
        return
      }
    }
    setItems((prev) => prev.map((row) => row.id === item.id ? { ...row, completing: true } : row))
    window.setTimeout(() => remove(item.id), motionMs('--dur-complete', 280))
  }

  const finishStrong = (item: StrongItem): void => {
    setOpenStrongSnoozeId((current) => (current === item.id ? null : current))
    setStrongItems((prev) => prev.filter((current) => current.id !== item.id))
  }
  const strongDone = (item: StrongItem): void => {
    finishStrong(item)
    if (!item.previewFor) void window.notifyAPI.checkin(item.id)
  }
  const strongSnooze = (item: StrongItem, minutes?: number): void => {
    finishStrong(item)
    if (!item.previewFor) void window.notifyAPI.snoozeReminder(item.id, minutes)
  }
  const strongMuteToday = (item: StrongItem): void => {
    finishStrong(item)
    if (!item.previewFor) void window.notifyAPI.muteItem(item.id)
  }
  const strongPauseAll = (item: StrongItem, minutes: number): void => {
    finishStrong(item)
    if (!item.previewFor) {
      void window.notifyAPI.dismissReminder(item.id)
      void window.notifyAPI.setConfig({ paused: false, pausedUntil: Date.now() + minutes * 60_000 })
    }
  }
  const strongDismiss = (item: StrongItem): void => {
    finishStrong(item)
    if (!item.previewFor) void window.notifyAPI.dismissReminder(item.id)
  }
  const itemSnooze = (item: DanmakuItem, minutes?: number): void => {
    setOpenCardSnoozeId((current) => (current === item.id ? null : current))
    if (item.itemId && !item.preview) void window.notifyAPI.snoozeReminder(item.itemId, minutes)
    remove(item.id)
  }
  const itemMuteToday = (item: DanmakuItem): void => {
    setOpenCardSnoozeId((current) => (current === item.id ? null : current))
    remove(item.id)
    if (item.itemId && !item.preview) void window.notifyAPI.muteItem(item.itemId)
  }
  const itemPauseAll = (item: DanmakuItem, minutes: number): void => {
    setOpenCardSnoozeId((current) => (current === item.id ? null : current))
    remove(item.id)
    if (item.itemId && !item.preview) {
      void window.notifyAPI.dismissReminder(item.itemId)
      void window.notifyAPI.setConfig({ paused: false, pausedUntil: Date.now() + minutes * 60_000 })
    }
  }
  /** 积压多条时的批量出口；严格项同样可以「完成」或「稍后」，只是不提供忽略；
      节奏卡不参与批量（「全部完成」不该替用户练完一组） */
  const strongDoneAll = (list: StrongItem[]): void => {
    const ids = list.map((item) => item.id)
    setStrongItems((prev) => prev.filter((item) => !ids.includes(item.id)))
    for (const item of list) {
      if (!item.previewFor) void window.notifyAPI.checkin(item.id)
    }
  }
  const strongSnoozeAll = (list: StrongItem[]): void => {
    const ids = list.map((item) => item.id)
    setStrongItems((prev) => prev.filter((item) => !ids.includes(item.id)))
    for (const item of list) {
      if (!item.previewFor) void window.notifyAPI.snoozeReminder(item.id, snoozeMinutes)
    }
  }

  const cardForm = style.form === 'card'
  /** 常驻栈里按当前配置分成两档：提肛提醒用节奏卡，其余仍是原来的普通行 */
  const kegelIds = new Set(reminders.filter((item) => item.kegel === true).map((item) => item.id))
  const kegelStrong = strongItems.filter((item) => kegelIds.has(item.previewFor ?? item.id))
  const plainStrong = strongItems.filter((item) => !kegelIds.has(item.previewFor ?? item.id))

  return (
    // 弹幕窗口是非激活窗口（NonactivatingPanel），永远拿不到键盘焦点，
    // 所以这里只提供指针交互；键盘打卡走主窗口与托盘面板。
    <div
      className={`overlay-root${cardForm ? ` dm-form-card corner-${style.cardCorner}` : ''}${followTheme ? ' dm-follow-theme' : ''}`}
      style={{ '--zone-start': `${resolveZone(configRef.current).start}vh` } as React.CSSProperties}
      role="main"
      aria-label="SoftNotify 提醒浮层"
    >
      <h1 className="sr-only">SoftNotify 提醒浮层</h1>
      {items.map((item) => (
        <div
          key={`${item.id}:${item.round ?? 0}`}
          data-dm-ui
          className={`danmaku-wrap${item.completing ? ' is-completing' : ''}${hoverEnabled && (hoveredId === item.id || openCardSnoozeId === item.id) ? ' danmaku-hover' : ''}`}
          ref={(el) => {
            if (el) wrapperRefs.current.set(item.id, el)
            else wrapperRefs.current.delete(item.id)
          }}
          /* 卡片形态的位置由角落容器决定，不能再用飘行的车道 top。
             --dm-hold 也要一并给：减弱动效下 CSS 用 var(--dm-hold, 12s) !important 覆盖
             inline 时长，只写 animationDuration 的话用户设 5 秒实际还是会停 12 秒 */
          style={cardForm
            ? {
                animationDuration: `${item.duration}s`,
                '--dm-hold': `${item.duration}s`,
                // 常驻卡片不走 card-hold（它结尾会淡出），停在原地直到完成/忽略
                ...(item.persist ? { animationName: 'none' } : {})
              } as React.CSSProperties
            : { top: `${item.top}%`, animationDuration: `${item.duration}s`, '--dm-hold': `${item.duration}s` } as React.CSSProperties}
          onAnimationEnd={(event) => {
            // 只认飘行自身结束；子元素（操作条淡入、完成动画）的 animationend 会冒泡上来
            if (event.target !== event.currentTarget) return
            if (!item.persist) {
              remove(item.id)
              return
            }
            // 常驻：弹幕飘完一遍重新飘（换 key 让节点重挂载）；卡片形态已停住，无需处理
            if (!cardForm) {
              setItems((prev) =>
                prev.map((it) => (it.id === item.id ? { ...it, round: (it.round ?? 0) + 1 } : it))
              )
            }
          }}
        >
          {cardForm ? (
            (() => {
              const Icon = iconFor(item.name, item.text)
              return (
                <article
                  className={`danmaku dm-card${(item.itemId || item.preview) && hoverEnabled ? ' danmaku-clickable' : ''}${
                    item.priority === 'high' ? ' dm-card-important' : ''
                  }${item.escalate && item.escalate >= 2 ? ' dm-card-escalated' : ''}`}
                  style={{
                    fontSize: `${(item.priority === 'high' ? 17 : 15) * style.fontScale}px`,
                    opacity: style.opacity,
                    '--dm-accent': item.accent
                  } as React.CSSProperties}
                  onClick={() => done(item)}
                  title={(item.itemId || item.preview) && hoverEnabled ? '点击完成提醒' : undefined}
                >
                  <header className="dm-card-head">
                    <Icon aria-hidden="true" />
                    <span className="dm-card-name">{item.name || '提醒'}</span>
                    {item.progress && <span className="dm-goal">{goalText(item.progress)}</span>}
                    <time dateTime={item.time}>{item.time}</time>
                  </header>
                  <p className="dm-card-body">{item.text}</p>
                </article>
              )
            })()
          ) : style.capsule !== false ? (
            (() => {
              const Icon = iconFor(item.name, item.text)
              return (
                <span
                  className={`danmaku danmaku-capsule${(item.itemId || item.preview) && hoverEnabled ? ' danmaku-clickable' : ''}${
                    item.priority === 'high' ? ' danmaku-important' : ''
                  }${
                    item.escalate && item.escalate >= 2 ? ' danmaku-escalated' : ''
                  }`}
                  style={{
                    fontSize: `${(item.priority === 'high' ? 18 : 15) * style.fontScale}px`,
                    opacity: style.opacity,
                    '--dm-accent': item.accent
                  } as React.CSSProperties}
                  onClick={() => done(item)}
                  title={(item.itemId || item.preview) && hoverEnabled ? '点击完成提醒' : undefined}
                >
                  <Icon aria-hidden="true" />
                  <span className="danmaku-copy">{item.text}</span>
                  {item.progress && <span className="dm-goal">{goalText(item.progress, true)}</span>}
                  <time dateTime={item.time}>{item.time}</time>
                  {hoverEnabled && hoveredId === item.id && (item.itemId || item.preview) && hoverActionStyle === 'inline' && (
                    <HoverActions
                      variant="inline"
                      canDismiss={!item.strict}
                      snoozeMinutes={snoozeMinutes}
                      onDone={() => done(item)}
                      onSnooze={(minutes) => itemSnooze(item, minutes)}
                      onMuteToday={() => itemMuteToday(item)}
                      onPauseAll={(minutes) => itemPauseAll(item, minutes)}
                      onDismiss={() => {
                        remove(item.id)
                        if (item.itemId && !item.preview) void window.notifyAPI.dismissReminder(item.itemId)
                      }}
                    />
                  )}
                </span>
              )
            })()
          ) : (
            <span
              className={`danmaku${(item.itemId || item.preview) && hoverEnabled ? ' danmaku-clickable' : ''}${style.stroke ? '' : ' danmaku-nostroke'}`}
              style={{
                fontSize: `${item.fontSize * style.fontScale}px`,
                color: item.color,
                opacity: style.opacity
              }}
              onClick={() => done(item)}
              title={(item.itemId || item.preview) && hoverEnabled ? '点击完成提醒' : undefined}
            >
              {item.text}
              {hoverEnabled && hoveredId === item.id && (item.itemId || item.preview) && hoverActionStyle === 'inline' && (
                <HoverActions
                  variant="inline"
                  canDismiss={!item.strict}
                  snoozeMinutes={snoozeMinutes}
                  onDone={() => done(item)}
                  onSnooze={(minutes) => itemSnooze(item, minutes)}
                  onMuteToday={() => itemMuteToday(item)}
                  onPauseAll={(minutes) => itemPauseAll(item, minutes)}
                  onDismiss={() => {
                    remove(item.id)
                    if (item.itemId && !item.preview) void window.notifyAPI.dismissReminder(item.itemId)
                  }}
                />
              )}
            </span>
          )}
          {(item.itemId || item.preview) && hoverEnabled && cardForm && (
            <span className={`dm-actions${openCardSnoozeId === item.id ? ' dm-actions-expanded' : ''}`}>
              <span className="dm-actions-row">
                <button type="button" className="dm-btn dm-done" onClick={(event) => { event.stopPropagation(); done(item) }}>
                  ✓ 完成了
                </button>
                <SnoozeSplitButton
                  variant="card"
                  defaultMinutes={snoozeMinutes}
                  open={openCardSnoozeId === item.id}
                  onSnoozeDefault={() => itemSnooze(item, snoozeMinutes)}
                  onToggleOpen={() => setOpenCardSnoozeId((cur) => (cur === item.id ? null : item.id))}
                />
                {!item.strict && (
                  <button type="button" className="dm-btn" onClick={(event) => {
                    event.stopPropagation()
                    setOpenCardSnoozeId((cur) => (cur === item.id ? null : cur))
                    remove(item.id)
                    // 主进程那边有在途的「追到点」计时器，不告诉它就停不下来
                    if (item.itemId && !item.preview) void window.notifyAPI.dismissReminder(item.itemId)
                  }}>
                    忽略
                  </button>
                )}
              </span>
              {openCardSnoozeId === item.id && (
                <SnoozeDrawer
                  compact
                  defaultMinutes={snoozeMinutes}
                  canMuteToday={!item.strict}
                  onSnooze={(minutes) => itemSnooze(item, minutes)}
                  onMuteToday={() => itemMuteToday(item)}
                  onPauseAll={(minutes) => itemPauseAll(item, minutes)}
                />
              )}
            </span>
          )}
          {/* 飘行弹幕悬停操作：两种形式二选一（设置 → 交互 → 悬停操作形式） */}
          {(item.itemId || item.preview) && hoverEnabled && !cardForm && hoveredId === item.id && hoverActionStyle === 'pill' && (() => {
            const rect = wrapperRefs.current.get(item.id)?.getBoundingClientRect()
            if (!rect) return null
            // 跟着光标：水平方向以鼠标为准（贴左右边时夹住别出屏），
            // 垂直方向放在光标正下方；下面不够就翻到光标上方
            const cx = Math.min(Math.max(hoverPos?.x ?? rect.left + rect.width / 2, 100), window.innerWidth - 100)
            const cy = hoverPos?.y ?? rect.bottom
            const below = cy + 56 <= window.innerHeight
            return (
              <span
                className={`dm-hover-bar ${below ? 'is-below' : 'is-above'}`}
                style={{ left: cx - rect.left, top: below ? cy - rect.top + 10 : undefined, bottom: below ? undefined : rect.bottom - cy + 10 }}
              >
                <HoverActions
                  variant="pill"
                  canDismiss={!item.strict}
                  snoozeMinutes={snoozeMinutes}
                  onDone={() => done(item)}
                  onSnooze={(minutes) => itemSnooze(item, minutes)}
                  onMuteToday={() => itemMuteToday(item)}
                  onPauseAll={(minutes) => itemPauseAll(item, minutes)}
                  onDismiss={() => {
                    remove(item.id)
                    // 主进程那边有在途的「追到点」计时器，不告诉它就停不下来
                    if (item.itemId && !item.preview) void window.notifyAPI.dismissReminder(item.itemId)
                  }}
                />
              </span>
            )
          })()}
          {/* 卡片会停留很久，只给「点击=完成」不够：需要一个不打卡就能收掉的动作 */}
          {cardForm && (
            <button
              type="button"
              data-dm-ui
              className="dm-card-close"
              aria-label="关闭这条提醒（不记打卡）"
              title="关闭，不记打卡"
              onClick={(event) => {
                event.stopPropagation()
                remove(item.id)
              }}
            >
              <X aria-hidden="true" />
            </button>
          )}
        </div>
      ))}

      {strongItems.length > 0 && (
        <div ref={strongRef} data-dm-ui className="strong-stack">
          <Suspense fallback={null}>
            {/* 节奏卡放在同一摞的最上面：它自己带节奏，和普通强提醒行共存 */}
            {kegelStrong.length > 0 && (
              <div className="kegel-stack">
                {kegelStrong.map((item) => {
                  const reminder = reminders.find((current) => current.id === (item.previewFor ?? item.id))
                  return (
                    <KegelCard
                      key={item.id}
                      name={reminder?.name || item.name}
                      text={item.text}
                      holdSec={reminder?.kegelHoldSec}
                      reps={reminder?.kegelReps}
                      discreet={reminder?.kegelDiscreet === true}
                      mode={reminder?.kegelMode ?? 'classic'}
                      onUpdatePrefs={reminder
                        ? (patch) => {
                            const nextList = remindersRef.current.map((r) =>
                              r.id === reminder.id
                                ? {
                                    ...r,
                                    ...(patch.kegelMode !== undefined
                                      ? { kegelMode: patch.kegelMode === 'classic' ? undefined : patch.kegelMode }
                                      : {}),
                                    ...(patch.kegelSound !== undefined
                                      ? { kegelSound: patch.kegelSound ? undefined : false }
                                      : {}),
                                    ...(patch.kegelDiscreet !== undefined
                                      ? { kegelDiscreet: patch.kegelDiscreet || undefined }
                                      : {})
                                  }
                                : r
                            )
                            void window.notifyAPI.setConfig({ reminders: nextList })
                          }
                        : undefined}
                      soundEnabled={reminder?.kegelSound !== false}
                      volume={configRef.current?.volume ?? 0.7}
                      snoozeMinutes={snoozeMinutes}
                      onDone={() => strongDone(item)}
                      onSnooze={(minutes) => strongSnooze(item, minutes)}
                      onMuteToday={() => strongMuteToday(item)}
                      onPauseAll={(minutes) => strongPauseAll(item, minutes)}
                      onCollapse={() => strongDismiss(item)}
                    />
                  )
                })}
              </div>
            )}
            {plainStrong.length > 0 && (
              <NotificationStack
                items={plainStrong.map((item) => ({
                  id: item.id,
                  title: (
                    <>
                      {item.name || '强提醒'}
                      {item.strict && <span className="strong-strict-tag">严格</span>}
                    </>
                  ),
                  description: item.text,
                  trailing: formatNow(item.at)
                }))}
                expanded={hoveredId === STRONG_HIT_ID}
                hoverExpand={false}
                inFlow
                compact
                maxVisible={3}
                collapsedLabel="强提醒"
                expandedLabel="收起"
                onItemActivate={(stackItem) => {
                  const item = plainStrong.find((current) => current.id === stackItem.id)
                  if (item) strongDone(item)
                }}
                renderActions={(stackItem) => {
                  const item = plainStrong.find((current) => current.id === stackItem.id)
                  if (!item) return null
                  const open = openStrongSnoozeId === item.id
                  return (
                    <div className="strong-actions-wrap">
                      <span className="strong-actions">
                        <button type="button" className="strong-done" onClick={() => strongDone(item)}>
                          ✓ 完成
                        </button>
                        <SnoozeSplitButton
                          variant="strong"
                          defaultMinutes={snoozeMinutes}
                          open={open}
                          onSnoozeDefault={() => strongSnooze(item, snoozeMinutes)}
                          onToggleOpen={() => setOpenStrongSnoozeId((cur) => (cur === item.id ? null : item.id))}
                        />
                        {!item.strict && (
                          <button type="button" onClick={() => strongDismiss(item)}>
                            忽略
                          </button>
                        )}
                      </span>
                      {open && (
                        <SnoozeDrawer
                          compact
                          defaultMinutes={snoozeMinutes}
                          canMuteToday={!item.strict}
                          onSnooze={(minutes) => strongSnooze(item, minutes)}
                          onMuteToday={() => strongMuteToday(item)}
                          onPauseAll={(minutes) => strongPauseAll(item, minutes)}
                        />
                      )}
                    </div>
                  )
                }}
              />
            )}
          </Suspense>
          {plainStrong.length > 1 && (
            <div className="strong-bulk">
              <span>{plainStrong.length} 条待处理</span>
              <button type="button" onClick={() => strongDoneAll(plainStrong)}>
                全部完成
              </button>
              <button type="button" onClick={() => strongSnoozeAll(plainStrong)}>
                全部稍后提醒
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
