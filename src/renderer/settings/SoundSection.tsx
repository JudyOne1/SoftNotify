import { useEffect, useState } from 'react'
import type { Config } from '@shared/types'
import { AlarmClock, BellRing, Headphones, Mic, Music, Play, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DebouncedSlider } from '@/components/debounced-slider'
import { VolumeSlider } from '@/components/volume-slider'
import SegmentedControl from '@/components/arc/segmented-control/segmented-control'
import { playPreset, SOUND_PRESETS } from '../audio/chime'
import { isVoicePackAvailable } from '../audio/voice'
import { isKnownVoicePack, VOICE_PACKS, voicePackInfo } from '../audio/voice-packs'
import { GridSelect } from '@/components/grid-select'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { SettingsSwitch } from '@/components/settings-switch'
import type { SettingsActions } from './useSettingsActions'
import { formatClock } from '@/lib/format'

const percent = (value: number): string => `${Math.round(value * 100)}%`

type SoundTab = 'sound' | 'voice' | 'notice'

const TAB_OPTIONS = [
  { value: 'sound', label: '声音' },
  { value: 'voice', label: '语音' },
  { value: 'notice', label: '通知' }
] as const

const VOICE_LABELS = new Set(['启用语音提醒', '语音音量', '多条提醒同时到达', '仅在耳机时播放', '语音包'])
const NOTICE_LABELS = new Set([
  '重要提醒系统通知',
  '重要提醒追到点',
  '系统通知权限',
  '试听提示音'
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
  const knownPack = isKnownVoicePack(config.voicePack)
  const packInfo = voicePackInfo(config.voicePack)
  useEffect(() => {
    if (!focusSetting) return
    if (VOICE_LABELS.has(focusSetting)) setTab('voice')
    else if (NOTICE_LABELS.has(focusSetting)) setTab('notice')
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
      <SettingsGroup icon={<Volume2 />} title="提醒声音">
        <SettingsRow label="声音提醒">
          <SettingsSwitch checked={config.soundEnabled} onCheckedChange={(v) => void actions.patch({ soundEnabled: v })} />
        </SettingsRow>
        <SettingsRow label="音量">
          <div className="w-[208px]">
            <VolumeSlider
              value={config.volume}
              disabled={!config.soundEnabled}
              onCommit={(v) => void actions.patch({ volume: v }).then(() => actions.previewAtVolume(v))}
            />
          </div>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup icon={<Music />} title="音源">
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
          {/* 11 个音色排成一行太长：改成两列网格，每一格右边自带试听 */}
          <GridSelect
            label="提示音色"
            /* 旧配置可能还停在已经下掉的音色上：列表里没有就按默认显示，避免空白 */
            value={SOUND_PRESETS.some((p) => p.value === config.soundPreset) ? config.soundPreset : 'classic'}
            options={SOUND_PRESETS}
            grouped
            disabled={config.audioMode === 'file'}
            onValueChange={(v) => void actions.patch({ soundPreset: v as Config['soundPreset'] })}
            onPreview={(v) => playPreset(v, config.volume)}
          />
          <Button variant="secondary" size="sm" disabled={config.audioMode === 'file'} onClick={actions.previewPresetSound}>
            <Play />
            试听
          </Button>
        </SettingsRow>
        {config.audioMode === 'file' && (
          <SettingsRow
            label="音频文件"
            hint={config.audioFileName || '尚未选择文件'}
            error={audioMissing ? '文件已不在应用目录里，提示音会退回静音' : undefined}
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
      <SettingsGroup icon={<Headphones />} title="听觉健康">
        <HearingSettingRows config={config} actions={actions} />
      </SettingsGroup>

      </>)}
      {tab === 'voice' && (
      <SettingsGroup icon={<Mic />} title="语音提醒" help="开启后，提示音播放完成会接着播报预生成语音；每条提醒也可单独指定或关闭语音。">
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
          help="只播第一条时，其他提醒仍有弹幕和提示音；同一条提醒 10 秒内不会重复播放。"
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
        <SettingsRow label="仅在耳机时播放" help="检测到扬声器时只播提示音和弹幕；检测不可用时仍会播放。">
          <SettingsSwitch
            checked={config.voiceHeadphonesOnly}
            disabled={!config.voiceEnabled}
            onCheckedChange={(v) => void actions.patch({ voiceHeadphonesOnly: v })}
          />
        </SettingsRow>
        <SettingsRow
          label="语音包"
          help="语音包为 AI 合成语音，非真人配音。L1 用于常规播报，L2 是同一提醒第二次贪睡后的升级播报；女声 A / B / C 由火山 Seed TTS 3.0 预置音色生成，公开发布前需确认再分发许可。"
          hint={!knownPack
            ? `配置里的语音包 ${config.voicePack} 未安装，提醒会只播提示音`
            : voiceAvailable === null
              ? '正在检查语音素材…'
              : voiceAvailable
                ? packInfo?.variants
                  ? 'AI 合成语音 · 每档 3~4 句随机轮换'
                  : 'AI 合成语音 · L1 常规 / L2 第二次贪睡'
                : '当前构建没有包含语音素材，语音不会播放；提示音仍正常'}
        >
          <Select value={config.voicePack} disabled={!config.voiceEnabled} onValueChange={(v) => void actions.patch({ voicePack: v })}>
            <SelectTrigger className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VOICE_PACKS.map((pack) => (
                <SelectItem key={pack.id} value={pack.id}>{pack.label}</SelectItem>
              ))}
              {/* 配置里存着别的 id 时不能显示成空白，也不能假装选中了内置包 */}
              {!knownPack && <SelectItem value={config.voicePack} textValue={`未安装 · ${config.voicePack}`}>未安装 · {config.voicePack}</SelectItem>}
            </SelectContent>
          </Select>
          <Tooltip label="试听 L1（常规播报）">
            <Button
              variant="secondary"
              size="icon"
              aria-label="试听 L1"
              disabled={!config.voiceEnabled || actions.testingVoice || voiceAvailable === false}
              onClick={() => void actions.previewVoice()}
            >
              <Play />
            </Button>
          </Tooltip>
          <Tooltip label="试听 L2（升级播报）">
            <Button
              variant="secondary"
              size="icon"
              aria-label="试听 L2"
              disabled={!config.voiceEnabled || actions.testingVoice || voiceAvailable === false}
              onClick={() => void actions.previewVoiceL2()}
            >
              <Play />
            </Button>
          </Tooltip>
        </SettingsRow>
      </SettingsGroup>

      )}
      {tab === 'notice' && (<>
      <SettingsGroup
        icon={<BellRing />}
        title="系统通知"
        help="弹幕之外的第二通道：重要提醒可同时发送；弹幕发送失败时也会自动尝试系统通知。"
      >
        <SettingsRow
          label="重要提醒系统通知"
          help="标为重要的提醒同时发系统通知；单条提醒也可在编辑面板单独开启，满足其一即发送。"
        >
          <SettingsSwitch
            checked={config.highPriorityNotify}
            onCheckedChange={(v) => void actions.patch({ highPriorityNotify: v })}
          />
        </SettingsRow>
        <SettingsRow
          label="系统通知权限"
          hint={actions.lastTestedAt
            ? `上次测试：${formatClock(actions.lastTestedAt)}`
            : undefined}
          help="macOS 首次会弹授权框；Windows 请在系统设置中确认通知和专注助手没有拦截。"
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
        <SettingsRow label="试听提示音" help="按当前设置发送一条测试提醒，弹幕也会同时出现。">
          <Button variant="secondary" size="sm" disabled={actions.testingReminder} onClick={() => void actions.testReminder()}>
            <BellRing />
            {actions.testingReminder ? '发送中…' : '试听一次'}
          </Button>
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup
        icon={<AlarmClock />}
        title="强提醒"
        help="严格模式的提醒，或开启「追到点」的重要提醒，会一直留在右下角直到完成、贪睡或忽略。"
      >
        <SettingsRow
          label="重要提醒追到点"
          help="进右下角常驻栈，每 2 分钟追一次，最多 3 次；完成、贪睡或忽略才移除。"
        >
          <SettingsSwitch
            checked={config.importantRepeat}
            onCheckedChange={(v) => void actions.patch({ importantRepeat: v })}
          />
        </SettingsRow>
      </SettingsGroup>
      </>)}
    </>
  )
}

/** 听觉健康的设置项：状态与设备表已经搬到独立页，这里只留开关和间隔 */
function HearingSettingRows({ config, actions }: { config: Config; actions: SettingsActions }): React.JSX.Element {
  const intervals = HEADPHONE_INTERVALS.includes(config.headphoneIntervalMinutes)
    ? HEADPHONE_INTERVALS
    : [...HEADPHONE_INTERVALS, config.headphoneIntervalMinutes].sort((a, b) => a - b)

  return (
    <>
      <SettingsRow
        label="戴耳机提醒"
        help="只统计耳机实际在播放的时长；停顿超过 10 分钟算一次休息，累计清零。不录音，只读输出设备和播放状态。"
      >
        <SettingsSwitch
          checked={config.headphoneReminder}
          onCheckedChange={(v) => void actions.patch({ headphoneReminder: v })}
        />
      </SettingsRow>
      <SettingsRow label="提醒间隔" help="达到间隔后提醒一次，随后重新累计。">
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
      <SettingsRow label="免打扰时也提醒" help="安静时段、会议、专注或全屏时仍然提醒。">
        <SettingsSwitch
          checked={config.headphoneIgnoreDnd}
          disabled={!config.headphoneReminder}
          onCheckedChange={(v) => void actions.patch({ headphoneIgnoreDnd: v })}
        />
      </SettingsRow>
    </>
  )
}
