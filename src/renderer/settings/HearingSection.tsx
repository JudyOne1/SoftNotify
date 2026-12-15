import { useEffect, useMemo, useRef, useState } from 'react'
import type { Config, HeadphoneDevice, HeadphoneStatus, StatsSummary } from '@shared/types'
import { BarChart3, Headphones, Volume2 } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import type { SettingsActions } from './useSettingsActions'
import { startVisiblePolling } from '@/lib/poll'
import { cn } from '@/lib/utils'

/**
 * 听觉健康独立页：近 7 天时长 + 当前识别 + 见过的设备。
 * 它原本是「通知与声音」里的第四个 tab，但这里是状态与识别结果、不是设置项，
 * 所以单独成页放到侧栏「提醒」组；开关和间隔仍留在设置里。
 */
export default function HearingSection({ config, actions }: { config: Config; actions: SettingsActions }): React.JSX.Element {
  const [status, setStatus] = useState<HeadphoneStatus | null>(null)
  const [stats, setStats] = useState<StatsSummary | null>(null)

  useEffect(() => {
    let alive = true
    const load = (): void => {
      void window.notifyAPI.getHeadphoneStatus().then(
        (next) => {
          if (alive) setStatus(next)
        },
        () => {
          if (alive) setStatus(null)
        }
      )
    }
    load()
    const stopPolling = startVisiblePolling(load, 3000)
    return () => {
      alive = false
      stopPolling()
    }
  }, [])

  /* 历史时长按秒累计、后端 10 秒才采一次，跟着状态每 3 秒轮询没意义；
     读失败就留着上一份，图表自己会处理空数据，不弹错。 */
  useEffect(() => {
    let alive = true
    const load = (): void => {
      void window.notifyAPI.getStats().then(
        (next) => {
          if (alive) setStats(next)
        },
        () => undefined
      )
    }
    load()
    const stopPolling = startVisiblePolling(load, 30_000)
    return () => {
      alive = false
      stopPolling()
    }
  }, [])

  /* 看到一台没记录过的设备就补进识别表。设备表由渲染层写：后台线程直接改配置
     会广播 config:changed，设置页会以为「别处改过设置」而弹提示条。 */
  const recorded = useRef(new Set(config.headphoneDevices.map((device) => device.name)))
  useEffect(() => {
    const name = status?.deviceName
    if (!name || recorded.current.has(name)) return
    if (config.headphoneDevices.some((device) => device.name === name)) return
    recorded.current.add(name)
    const next: HeadphoneDevice[] = [
      { name, kind: 'auto' as const, seenAt: Date.now() },
      ...config.headphoneDevices
    ].slice(0, 12)
    void actions.patch({ headphoneDevices: next })
  }, [status?.deviceName, config.headphoneDevices, actions])

  return (
    <>
      <SettingsGroup icon={<BarChart3 />} title="耳机播放时长">
        <SettingsRow label="最近 7 天" wide>
          <HearingChart daily={stats ? (stats.hearingDaily ?? {}) : null} />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup icon={<Headphones />} title="输出设备" hint="仅读取设备和播放状态，不录音">
        <SettingsRow label="当前识别" wide>
          <HearingStatusCard status={status} />
        </SettingsRow>
        <SettingsRow label="设备识别" wide>
          <DeviceList
            devices={config.headphoneDevices}
            current={status?.deviceName ?? null}
            onChange={(next) => void actions.patch({ headphoneDevices: next })}
          />
        </SettingsRow>
      </SettingsGroup>
    </>
  )
}

/** 柱状图的天数：一周一眼看得完，也不会把卡片撑太高 */
const CHART_DAYS = 7

/** 与 stats.rs 的 today_str 同格式，好和后端写下的 key 对上 */
function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** 秒数说成人话；不足 1 分钟给秒数，免得「0 分钟」看着像没听 */
function formatListen(seconds: number): string {
  if (seconds <= 0) return '0 分钟'
  if (seconds < 60) return `${seconds} 秒`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分钟`
}

/**
 * 近 7 天的「戴耳机时长」柱状图：每天一根柱，高度按这 7 天的最大值归一，
 * 今天那根高亮。全为 0 时说一句话，不画一排看不出高低的柱子。
 */
function HearingChart({ daily }: { daily: Record<string, number> | null }): React.JSX.Element {
  const [activeDay, setActiveDay] = useState<string | null>(null)
  const days = useMemo(() => {
    const today = new Date()
    return Array.from({ length: CHART_DAYS }, (_, index) => {
      const date = new Date(today)
      date.setDate(date.getDate() - (CHART_DAYS - 1 - index))
      const key = dayKey(date)
      const isToday = index === CHART_DAYS - 1
      return {
        key,
        seconds: daily?.[key] ?? 0,
        label: isToday ? '今天' : `${date.getMonth() + 1}/${date.getDate()}`
      }
    })
  }, [daily])

  if (!daily) return <p className="text-note text-muted-foreground">读取中…</p>

  const peak = days.reduce((max, day) => Math.max(max, day.seconds), 0)
  if (peak === 0) {
    return (
      <p className="w-full rounded-md border border-dashed border-border px-3 py-2 text-note leading-relaxed text-muted-foreground">
        还没有戴耳机听歌的记录
      </p>
    )
  }

  const active = days.find((day) => day.key === activeDay) ?? days[days.length - 1]
  return (
    <div className="w-full rounded-md bg-muted/50 px-3 py-2.5">
      <output className="mb-2 flex items-baseline gap-2">
        <span className="text-ui text-muted-foreground">{active.label}</span>
        <span className="text-value font-semibold tabular-nums">{formatListen(active.seconds)}</span>
      </output>
      <div className="flex" onMouseLeave={() => setActiveDay(null)}>
        {days.map((day) => (
          <button
            type="button"
            key={day.key}
            aria-label={`${day.label}：${formatListen(day.seconds)}`}
            onMouseEnter={() => setActiveDay(day.key)}
            onClick={() => setActiveDay(day.key)}
            onFocus={() => setActiveDay(day.key)}
            onBlur={() => setActiveDay(null)}
            className={cn(
              'min-w-0 flex-1 cursor-pointer rounded px-0.5 text-xs tabular-nums focus-visible:outline-primary',
              day === active ? 'font-medium text-primary' : 'text-muted-foreground'
            )}
          >
            <span className="mb-1.5 flex h-24 items-end rounded-t bg-primary/5">
              <span
                className={cn('w-full rounded-t', day === active ? 'bg-primary' : 'bg-primary/40')}
                style={{ height: `${day.seconds > 0 ? Math.max(4, (day.seconds / peak) * 100) : 0}%` }}
              />
            </span>
            {day.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** 识别结果卡：设备名 + 判断/播放/累计，是状态而不是一句长话 */
function HearingStatusCard({ status }: { status: HeadphoneStatus | null }): React.JSX.Element {
  if (!status) return <p className="text-note text-muted-foreground">检测中…</p>
  if (!status.supported) {
    return <p className="text-note leading-relaxed text-muted-foreground">{status.lastError ?? '当前平台不支持听觉健康检测'}</p>
  }
  if (status.lastError) return <p className="text-note leading-relaxed text-warning">{status.lastError}</p>
  const name = status.deviceName ?? '未知输出设备'
  const minutes = Math.floor(status.accumulatedSeconds / 60)
  return (
    <div className="w-full rounded-md bg-muted/50 px-3 py-2.5">
      <div className="flex items-center gap-2">
        {status.headphones
          ? <Headphones className="size-4 flex-none text-primary" aria-hidden="true" />
          : <Volume2 className="size-4 flex-none text-muted-foreground" aria-hidden="true" />}
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={name}>{name}</span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <StatusChip>{status.headphones ? '按耳机计' : '按扬声器计'}</StatusChip>
        <StatusChip>{status.playing ? '播放中' : '未播放'}</StatusChip>
        <StatusChip>已累计 {minutes} 分钟</StatusChip>
        {status.pending && <StatusChip tone="warning">到点待提醒</StatusChip>}
        {status.suppressed && <StatusChip>免打扰中</StatusChip>}
      </div>
      {status.overrideKind !== 'auto' && (
        <p className="mt-1.5 text-note leading-relaxed text-muted-foreground">
          自动识别为{status.autoHeadphones ? '耳机' : '扬声器'}，已按你在下面的指定计算
        </p>
      )}
    </div>
  )
}

function StatusChip({ children, tone = 'default' }: { children: React.ReactNode; tone?: 'default' | 'warning' }): React.JSX.Element {
  return (
    <span className={cn(
      'rounded-full px-2 py-0.5 text-micro',
      tone === 'warning' ? 'bg-warning/15 text-warning' : 'bg-background text-muted-foreground shadow-[var(--neu-raised-sm)]'
    )}>
      {children}
    </span>
  )
}

/** 见过的设备 + 每台的判断；当前正在用的那台带「当前」标记 */
function DeviceList({ devices, current, onChange }: {
  devices: HeadphoneDevice[]
  current: string | null
  onChange: (next: HeadphoneDevice[]) => void
}): React.JSX.Element {
  if (devices.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border px-3 py-2 text-note leading-relaxed text-muted-foreground">
        还没记录到输出设备。戴上耳机放一会儿，它就会出现在这里。
      </p>
    )
  }
  return (
    <div className="w-full overflow-hidden rounded-md border border-border">
      {devices.map((device, index) => (
        <div
          key={device.name}
          className={cn('flex items-center gap-2.5 px-3 py-2', index > 0 && 'border-t border-border')}
        >
          {device.kind === 'speakers'
            ? <Volume2 className="size-3.5 flex-none text-muted-foreground" aria-hidden="true" />
            : <Headphones className="size-3.5 flex-none text-muted-foreground" aria-hidden="true" />}
          <span className="min-w-0 flex-1 truncate text-sm" title={device.name}>{device.name}</span>
          {device.name === current && (
            <span className="flex-none rounded-full bg-primary/15 px-2 py-0.5 text-micro text-primary">当前</span>
          )}
          <Select
            value={device.kind}
            onValueChange={(kind) => onChange(devices.map((item) => (
              item.name === device.name ? { ...item, kind: kind as HeadphoneDevice['kind'] } : item
            )))}
          >
            <SelectTrigger className="h-7 w-32 text-xs" aria-label={`「${device.name}」算耳机还是扬声器`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">自动判断</SelectItem>
              <SelectItem value="headphones">按耳机</SelectItem>
              <SelectItem value="speakers">按扬声器</SelectItem>
            </SelectContent>
          </Select>
        </div>
      ))}
    </div>
  )
}
