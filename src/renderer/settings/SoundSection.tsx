import { useEffect, useState } from 'react'
import type { Config } from '@shared/types'
import { BellRing, Play, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DebouncedSlider } from '@/components/debounced-slider'
import { Segmented } from '@/components/ui/segmented'
import { SOUND_PRESETS } from '../audio/chime'
import { isVoicePackAvailable } from '../audio/voice'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { SettingsSwitch } from '@/components/settings-switch'
import type { SettingsActions } from './useSettingsActions'

const percent = (value: number): string => `${Math.round(value * 100)}%`

type SoundTab = 'sound' | 'voice' | 'notice'

const TAB_OPTIONS = [
  { value: 'sound', label: '声音' },
  { value: 'voice', label: '语音' },
  { value: 'notice', label: '通知' }
] as const

const VOICE_LABELS = new Set(['启用语音提醒', '语音音量', '语音包'])
const NOTICE_LABELS = new Set(['重要提醒系统通知', '重要提醒追到点', '系统通知权限', '试听提示音'])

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
  const knownPack = config.voicePack === 'softnotify-zh-calm'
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
      <Segmented
        label="声音与通知分类"
        value={tab}
        options={TAB_OPTIONS}
        onChange={setTab}
        className="mb-4"
      />
      {tab === 'sound' && (<>
      <SettingsGroup title="提醒声音" hint="关闭后所有提醒保持静音，弹幕仍会正常显示">
        <SettingsRow label="声音提醒">
          <SettingsSwitch checked={config.soundEnabled} onCheckedChange={(v) => void actions.patch({ soundEnabled: v })} />
        </SettingsRow>
        <SettingsRow label="音量">
          <DebouncedSlider
            className="w-[208px]"
            value={config.volume}
            min={0}
            max={1}
            step={0.05}
            disabled={!config.soundEnabled}
            format={percent}
            icon={config.volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            onCommit={(v) => void actions.patch({ volume: v }).then(() => actions.previewAtVolume(v))}
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="音源" hint="选择内置合成音色，或使用本机音频文件">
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
            value={config.soundPreset}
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
      <SettingsGroup title="语音提醒" hint="提示音播放完成后，再播放预生成的语音片段；语音默认关闭">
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
          label="语音包"
          hint={!knownPack
            ? `配置里的语音包 ${config.voicePack} 未安装，提醒会只播提示音`
            : voiceAvailable === null
              ? '正在检查语音素材…'
              : voiceAvailable
                ? '首个内置包：轻柔播报·简短'
                : '当前构建没有包含语音素材，语音不会播放；提示音仍正常'}
        >
          <Select value={config.voicePack} disabled={!config.voiceEnabled} onValueChange={(v) => void actions.patch({ voicePack: v })}>
            <SelectTrigger className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="softnotify-zh-calm">轻柔播报·简短</SelectItem>
              {/* 配置里存着别的 id 时不能显示成空白，也不能假装选中了内置包 */}
              {!knownPack && <SelectItem value={config.voicePack}>未安装 · {config.voicePack}</SelectItem>}
            </SelectContent>
          </Select>
          <Button
            variant="secondary"
            size="sm"
            disabled={!config.voiceEnabled || actions.testingVoice || voiceAvailable === false}
            onClick={() => void actions.previewVoice()}
          >
            <Play />
            {actions.testingVoice ? '播放中' : '试听'}
          </Button>
        </SettingsRow>
      </SettingsGroup>

      )}
      {tab === 'notice' && (
      <SettingsGroup title="通知行为">
        <SettingsRow
          label="重要提醒系统通知"
          hint="标为重要的提醒同时发送系统通知；单条提醒的「系统通知」开关在提醒/日程的编辑面板里，两者满足其一即发送"
        >
          <SettingsSwitch
            checked={config.highPriorityNotify}
            onCheckedChange={(v) => void actions.patch({ highPriorityNotify: v })}
          />
        </SettingsRow>
        <SettingsRow
          label="重要提醒追到点"
          hint="没被点掉的重要提醒每 2 分钟再弹一次，最多 3 次；点完成或忽略立刻停。默认关"
        >
          <SettingsSwitch
            checked={config.importantRepeat}
            onCheckedChange={(v) => void actions.patch({ importantRepeat: v })}
          />
        </SettingsRow>
        <SettingsRow
          label="系统通知权限"
          hint="弹幕被拦截时靠它兜底。macOS 第一次发送会弹出授权框；没弹或此前拒绝了，可在系统设置里改"
        >
          <Button variant="secondary" size="sm" onClick={() => void window.notifyAPI.testSystemNotification()}>
            <BellRing />
            发测试通知
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void window.notifyAPI.openNotificationSettings()}>
            打开系统设置
          </Button>
        </SettingsRow>
        <SettingsRow label="试听提示音" hint="触发一条示例提醒，按现在的设置响一遍；弹幕也会同时飘出">
          <Button variant="secondary" size="sm" disabled={actions.testingReminder} onClick={() => void actions.testReminder()}>
            <BellRing />
            {actions.testingReminder ? '发送中…' : '试听一次'}
          </Button>
        </SettingsRow>
      </SettingsGroup>
      )}
    </>
  )
}
