import { useEffect, useRef, useState } from 'react'
import type { Config, HeadphoneDevice, HeadphoneStatus } from '@shared/types'
import { AlarmClock, BellRing, Headphones, Mic, Music, Play, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DebouncedSlider } from '@/components/debounced-slider'
import { VolumeSlider } from '@/components/volume-slider'
import SegmentedControl from '@/components/arc/segmented-control/segmented-control'
import { SOUND_PRESETS } from '../audio/chime'
import { isVoicePackAvailable } from '../audio/voice'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { SettingsSwitch } from '@/components/settings-switch'
import type { SettingsActions } from './useSettingsActions'
import { startVisiblePolling } from '@/lib/poll'
import { formatClock } from '@/lib/format'
import { cn } from '@/lib/utils'

const percent = (value: number): string => `${Math.round(value * 100)}%`

type SoundTab = 'sound' | 'voice' | 'notice' | 'health'

const TAB_OPTIONS = [
  { value: 'sound', label: '声音' },
  { value: 'voice', label: '语音' },
  { value: 'notice', label: '通知' },
  { value: 'health', label: '听觉健康' }
] as const

const VOICE_LABELS = new Set(['启用语音提醒', '语音音量', '多条提醒同时到达', '仅在耳机时播放', '语音包'])
const NOTICE_LABELS = new Set([
  '重要提醒系统通知',
  '重要提醒追到点',
  '系统通知权限',
  '试听提示音'
])
const HEALTH_LABELS = new Set([
  '戴耳机提醒',
  '提醒间隔',
  '免打扰时也提醒',
  '当前识别',
  '设备识别'
])

const HEADPHONE_INTERVALS = [30, 45, 60, 90, 120]

export default function SoundSection({
  config,
  actions,
  focusSetting
}: {
  config: Config
  actions: SettingsActions
  /** 从设置搜索跳过来时，自动切到目标设置所在的分段 */
  focusSetting?: string | null
}): React.JSX.Element {
  const [tab, setTab] = useState<SoundTab>('sound')
  const [audioMissing, setAudioMissing] = useState(false)
  const [voiceAvailable, setVoiceAvailable] = useState<boolean | null>(null)
  const knownPack = config.voicePack === 'softnotify-zh-announce'
  useEffect(() => {
    if (!focusSetting) return
    if (VOICE_LABELS.has(focusSetting)) setTab('voice')
    else if (NOTICE_LABELS.has(focusSetting)) setTab('notice')
    else if (HEALTH_LABELS.has(focusSetting)) setTab('health')
    else setTab('sound')
  }, [focusSetting])
  useEffect(() => {
    let alive = true
    setVoiceAvailable(null)
    void isVoicePackAvailable(config.voicePack).then((available) => {
      if (alive) setVoiceAvailable(available)
    })
    return () => {
      alive = false
    }
  }, [config.voicePack])
  useEffect(() => {
    if (config.audioMode !== 'file' || !config.audioFileName) {
      setAudioMissing(false)
      return
    }
    let alive = true
    void window.notifyAPI.audioMissing(config.audioFileName).then(
      (missing) => alive && setAudioMissing(missing),
      () => alive && setAudioMissing(false)
    )
    return () => {
      alive = false
    }
  }, [config.audioMode, config.audioFileName])

  return (
    <>
      <SegmentedControl
        label="声音与通知分类"
        value={tab}
        options={TAB_OPTIONS}
        onValueChange={(next) => setTab(next as SoundTab)}
        className="mb-4"
      />
      {tab === 'sound' && (<>
      <SettingsGroup icon={<Volume2 />} title="提醒声音" hint="关闭后所有提醒保持静音，弹幕仍会正常显示">
        <SettingsRow label="声音提醒">
          <SettingsSwitch checked={config.soundEnabled} onCheckedChange={(v) => void actions.patch({ soundEnabled: v })} />
        </SettingsRow>
        <SettingsRow label="音量" wide>
          <VolumeSlider
            value={config.volume}
            disabled={!config.soundEnabled}
            onCommit={(v) => void actions.patch({ volume: v }).then(() => actions.previewAtVolume(v))}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup icon={<Music />} title="音源" hint="选择内置合成音色，或使用本机音频文件">
        <SettingsRow label="提示音来源">
          <Select value={config.audioMode} onValueChange={(v) => void actions.patch({ audioMode: v as Config['audioMode'] })}>
            <SelectTrigger className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="synth">合成提示音</SelectItem>
              <SelectItem value="file">自定义音频</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
        <SettingsRow label="提示音色" hint={config.audioMode === 'file' ? '自定义音频启用时不生效' : undefined}>
          <Select
            /* 旧配置可能还停在已经下掉的音色上：列表里没有就按默认显示，避免下拉空白 */
            value={SOUND_PRESETS.some((p) => p.value === config.soundPreset) ? config.soundPreset : 'classic'}
            disabled={config.audioMode === 'file'}
            onValueChange={(v) => void actions.patch({ soundPreset: v as Config['soundPreset'] })}
          >
            <SelectTrigger className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SOUND_PRESETS.map((p) => (
                <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="secondary" size="sm" disabled={config.audioMode === 'file'} onClick={actions.previewPresetSound}>
            <Play />
            试听
          </Button>
        </SettingsRow>
        {config.audioMode === 'file' && (
          <SettingsRow
            label="音频文件"
            hint={config.audioFileName || '尚未选择文件'}
            error={audioMissing ? '这个文件已经不在应用目录里了，提示音会退回静音' : undefined}
          >
            <Button variant="secondary" size="sm" onClick={() => void actions.chooseAudioFile()}>
              {config.audioFileName ? '更换' : '选择文件'}
            </Button>
            {config.audioFileName && (
              <Button variant="secondary" size="sm" disabled={audioMissing} onClick={() => void actions.previewAudioFile()}>
                <Play />
                试听
              </Button>
            )}
          </SettingsRow>
        )}
      </SettingsGroup>

      </>)}
      {tab === 'voice' && (
      <SettingsGroup icon={<Mic />} title="语音提醒" hint="提示音播放完成后，再播放预生成的语音片段；语音默认关闭">
        <SettingsRow label="启用语音提醒">
          <SettingsSwitch checked={config.voiceEnabled} onCheckedChange={(v) => void actions.patch({ voiceEnabled: v })} />
        </SettingsRow>
        <SettingsRow label="语音音量">
          <DebouncedSlider
            className="w-[208px]"
            value={config.voiceVolume}
            min={0}
            max={1}
            step={0.05}
            disabled={!config.voiceEnabled}
            format={percent}
            icon={config.voiceVolume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            onCommit={(v) => void actions.patch({ voiceVolume: v }).then(() => actions.previewVoiceAtVolume(v))}
          />
        </SettingsRow>
        <SettingsRow
          label="多条提醒同时到达"
          hint="只播第一条时，其他提醒仍有弹幕和提示音；同一条提醒 10 秒内仍不会重复"
        >
          <Select
            value={config.voiceOverlap}
            disabled={!config.voiceEnabled}
            onValueChange={(v) => void actions.patch({ voiceOverlap: v as Config['voiceOverlap'] })}
          >
            <SelectTrigger className="min-w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="first">只播第一条语音</SelectItem>
              <SelectItem value="all">每条都播语音</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
        <SettingsRow label="仅在耳机时播放" hint="检测到扬声器时只播提示音和弹幕；检测不可用时仍会播放">
          <SettingsSwitch
            checked={config.voiceHeadphonesOnly}
            disabled={!config.voiceEnabled}
            onCheckedChange={(v) => void actions.patch({ voiceHeadphonesOnly: v })}
          />
        </SettingsRow>
        <SettingsRow
          label="语音包"
          hint={!knownPack
            ? `配置里的语音包 ${config.voicePack} 未安装，提醒会只播提示音`
            : voiceAvailable === null
              ? '正在检查语音素材…'
              : voiceAvailable
                ? '温柔播报 · L1 常规 / L2 第二次贪睡'
                : '当前构建没有包含语音素材，语音不会播放；提示音仍正常'}
        >
          <Select value={config.voicePack} disabled={!config.voiceEnabled} onValueChange={(v) => void actions.patch({ voicePack: v })}>
            <SelectTrigger className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="softnotify-zh-announce">温柔播报</SelectItem>
              {/* 配置里存着别的 id 时不能显示成空白，也不能假装选中了内置包 */}
              {!knownPack && <SelectItem value={config.voicePack} textValue={`未安装 · ${config.voicePack}`}>未安装 · {config.voicePack}</SelectItem>}
            </SelectContent>
          </Select>
          <Button
            variant="secondary"
            size="sm"
            disabled={!config.voiceEnabled || actions.testingVoice || voiceAvailable === false}
            onClick={() => void actions.previewVoice()}
          >
            <Play />
            {actions.testingVoice ? '播放中' : '试听 L1'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!config.voiceEnabled || actions.testingVoice || voiceAvailable === false}
            onClick={() => void actions.previewVoiceL2()}
          >
            <Play />
            试听 L2
          </Button>
        </SettingsRow>
      </SettingsGroup>

      )}
      {tab === 'notice' && (<>
      <SettingsGroup icon={<BellRing />} title="系统通知" hint="弹幕之外的第二通道：重要提醒可同时发；弹幕失败时也会兜底">
        <SettingsRow
          label="重要提醒系统通知"
          hint="标为重要的提醒同时发系统通知；单条开关在编辑面板里，满足其一即发送"
        >
          <SettingsSwitch
            checked={config.highPriorityNotify}
            onCheckedChange={(v) => void actions.patch({ highPriorityNotify: v })}
          />
        </SettingsRow>
        <SettingsRow
          label="系统通知权限"
          hint={actions.lastTestedAt
            ? `上次测试：${formatClock(actions.lastTestedAt)} · 没看到通知请检查系统设置`
            : 'macOS 首次会弹授权框；Windows 请确认通知和专注助手没挡住'}
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={actions.testingSystemNotification}
            onClick={() => void actions.testSystemNotification()}
          >
            <BellRing />
            {actions.testingSystemNotification ? '发送中…' : '发测试通知'}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void window.notifyAPI.openNotificationSettings()}>
            打开系统设置
          </Button>
        </SettingsRow>
        <SettingsRow label="试听提示音" hint="按现在的设置响一遍，弹幕也会同时飘出">
          <Button variant="secondary" size="sm" disabled={actions.testingReminder} onClick={() => void actions.testReminder()}>
            <BellRing />
            {actions.testingReminder ? '发送中…' : '试听一次'}
          </Button>
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup icon={<AlarmClock />} title="强提醒" hint="严格模式，或重要提醒开启「追到点」——处理完之前一直留在右下角">
        <SettingsRow
          label="重要提醒追到点"
          hint="进右下角常驻栈，每 2 分钟追一次，最多 3 次；完成、贪睡或忽略才移除"
        >
          <SettingsSwitch
            checked={config.importantRepeat}
            onCheckedChange={(v) => void actions.patch({ importantRepeat: v })}
          />
        </SettingsRow>
      </SettingsGroup>
      </>)}
      {tab === 'health' && (
      <SettingsGroup icon={<Headphones />} title="耳机与听觉健康" hint="默认开启；累计实际耳机播放时间，几分钟的停顿不清零">
        <HearingRows config={config} actions={actions} />
      </SettingsGroup>
      )}
    </>
  )
}

function HearingRows({ config, actions }: { config: Config; actions: SettingsActions }): React.JSX.Element {
  const [status, setStatus] = useState<HeadphoneStatus | null>(null)
  const intervals = HEADPHONE_INTERVALS.includes(config.headphoneIntervalMinutes)
    ? HEADPHONE_INTERVALS
    : [...HEADPHONE_INTERVALS, config.headphoneIntervalMinutes].sort((a, b) => a - b)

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
      <SettingsRow label="戴耳机提醒" hint="累计耳机播放达到间隔后提醒休息；不录音，只读取输出设备和播放状态">
        <SettingsSwitch
          checked={config.headphoneReminder}
          onCheckedChange={(v) => void actions.patch({ headphoneReminder: v })}
        />
      </SettingsRow>
      <SettingsRow label="提醒间隔" hint="达到后提醒一次，随后继续按这个间隔提醒">
        <Select
          value={String(config.headphoneIntervalMinutes)}
          disabled={!config.headphoneReminder}
          onValueChange={(v) => void actions.patch({ headphoneIntervalMinutes: Number(v) })}
        >
          <SelectTrigger className="min-w-28">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {intervals.map((minutes) => (
              <SelectItem key={minutes} value={String(minutes)}>
                {`${minutes} 分钟`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingsRow>
      <SettingsRow label="免打扰时也提醒" hint="安静时段、会议、专注或全屏时仍然提醒；默认关闭">
        <SettingsSwitch
          checked={config.headphoneIgnoreDnd}
          disabled={!config.headphoneReminder}
          onCheckedChange={(v) => void actions.patch({ headphoneIgnoreDnd: v })}
        />
      </SettingsRow>
      {/* 识别结果整块给出来：设备名一行、判断与计数一行。
          原来是一长串「设备 · 耳机 · 播放中 · 已累计 N 分钟」右对齐塞在 16rem 里，
          换行之后每一行都对不齐，读起来像报错。 */}
      <SettingsRow label="当前识别" hint="换输出设备时这里会跟着变" wide>
        <HearingStatusCard status={status} />
      </SettingsRow>

      <SettingsRow
        label="设备识别"
        hint="自动判断只看设备名和连接方式（蓝牙默认当耳机、内置扬声器按插孔判断），认错就在这里改；每台设备单独记，换回来还是自动"
        wide
      >
        <DeviceList
          devices={config.headphoneDevices}
          current={status?.deviceName ?? null}
          onChange={(next) => void actions.patch({ headphoneDevices: next })}
        />
      </SettingsRow>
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
