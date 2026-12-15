import { AlarmClock, BellOff, Moon } from 'lucide-react'
import type { Config } from '@shared/types'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { TimeField } from '@/components/time-picker'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { SettingsSwitch } from '@/components/settings-switch'
import type { SettingsActions } from './useSettingsActions'

export default function QuietSection({
  config,
  actions
}: {
  config: Config
  actions: SettingsActions
}): React.JSX.Element {
  const sameBounds = config.quietStart === config.quietEnd
  const crossesMidnight = !sameBounds && config.quietStart > config.quietEnd
  return (
    <>
      <SettingsGroup icon={<Moon />} title="安静时段">
        <SettingsRow label="启用安静时段">
          <SettingsSwitch checked={config.quietEnabled} onCheckedChange={(v) => void actions.patch({ quietEnabled: v })} />
        </SettingsRow>
        <SettingsRow
          label="时段范围"
          hint={crossesMidnight ? '跨零点：从当天开始到次日结束' : undefined}
          error={sameBounds ? '开始与结束相同不会静默任何时间' : undefined}
        >
          <TimeField label="安静时段开始" disabled={!config.quietEnabled} value={config.quietStart} onChange={(v) => void actions.patch({ quietStart: v })} />
          <span className="text-muted-foreground">{crossesMidnight ? '至次日' : '至'}</span>
          <TimeField label="安静时段结束" disabled={!config.quietEnabled} value={config.quietEnd} onChange={(v) => void actions.patch({ quietEnd: v })} />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup icon={<BellOff />} title="自动静默" help="检测到这些使用场景时暂时不打扰你；期间到点的提醒会被静默并记入历史。">
        <SettingsRow
          label="会议进行中"
          help="有应用在占用麦克风时自动静默；只读设备占用状态，不录音、不需要麦克风权限。"
        >
          <SettingsSwitch checked={config.meetingDetect} onCheckedChange={(v) => void actions.patch({ meetingDetect: v })} />
        </SettingsRow>
        <SettingsRow
          label="全屏应用"
          help="macOS：全屏且正在播放媒体，或全屏的是游戏时静默；Windows：前台应用全屏时静默。"
        >
          <SettingsSwitch checked={config.fullscreenDetect} onCheckedChange={(v) => void actions.patch({ fullscreenDetect: v })} />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup icon={<AlarmClock />} title="唤醒策略">
        <SettingsRow label="休眠错过的提醒">
          <Select value={config.missedPolicy} onValueChange={(v) => void actions.patch({ missedPolicy: v as Config['missedPolicy'] })}>
            <SelectTrigger className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="fire">唤醒后补发</SelectItem>
              <SelectItem value="skip">直接丢弃</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
      </SettingsGroup>
    </>
  )
}
