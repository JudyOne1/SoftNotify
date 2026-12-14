import { useEffect, useRef, useState } from 'react'
import type { Config, HeadphoneDevice, HeadphoneStatus } from '@shared/types'
import { Headphones, Volume2 } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import type { SettingsActions } from './useSettingsActions'
import { startVisiblePolling } from '@/lib/poll'
import { cn } from '@/lib/utils'

/**
 * 听觉健康独立页：当前识别 + 见过的设备。
 * 它原本是「通知与声音」里的第四个 tab，但这里是状态与识别结果、不是设置项，
 * 所以单独成页放到侧栏「提醒」组；开关和间隔仍留在设置里。
 */
export default function HearingSection({ config, actions }: { config: Config; actions: SettingsActions }): React.JSX.Element {
  const [status, setStatus] = useState<HeadphoneStatus | null>(null)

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
      <SettingsGroup icon={<Headphones />} title="耳机状态" hint="每 3 秒刷新一次；不录音，只读输出设备和播放状态">
        <SettingsRow label="当前识别" hint="换输出设备时这里会跟着变" wide>
          <HearingStatusCard status={status} />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup icon={<Headphones />} title="设备列表" hint="自动判断只看设备名和连接方式（蓝牙默认当耳机、内置扬声器按插孔判断），认错就在这里改">
        <SettingsRow label="设备识别" hint="每台设备单独记，换回来还是自动" wide>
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
