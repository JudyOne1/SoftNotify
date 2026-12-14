import { useState } from 'react'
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

      <SettingsGroup icon={<BellOff />} title="自动静默" hint="检测到这些使用场景时暂时不打扰你">
        <SettingsRow label="会议进行中" hint="有应用在占用麦克风时自动静默（不录音，只读设备占用状态）">
          <SettingsSwitch checked={config.meetingDetect} onCheckedChange={(v) => void actions.patch({ meetingDetect: v })} />
        </SettingsRow>
        <SettingsRow label="全屏应用" hint="观看视频、演示或游戏时自动静默（macOS 只认全屏时正在播放媒体，或下面白名单里的应用）">
          <SettingsSwitch checked={config.fullscreenDetect} onCheckedChange={(v) => void actions.patch({ fullscreenDetect: v })} />
        </SettingsRow>
        {config.fullscreenDetect && (
          <SettingsRow label="全屏白名单" hint="这些应用全屏时一律静默（游戏等）；浏览器、编辑器全屏不算">
            <WhitelistEditor
              apps={config.fullscreenApps}
              onChange={(next) => void actions.patch({ fullscreenApps: next })}
            />
          </SettingsRow>
        )}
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


/** 全屏白名单：每项一个可删的小胶囊 + 一个回车添加的输入框 */
function WhitelistEditor({
  apps,
  onChange
}: {
  apps: string[]
  onChange: (next: string[]) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const add = (): void => {
    const name = draft.trim()
    if (!name || apps.some((app) => app.toLowerCase() === name.toLowerCase())) return
    onChange([...apps, name])
    setDraft('')
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {apps.map((name) => (
        <span key={name} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs">
          {name}
          <button
            type="button"
            aria-label={`移除 ${name}`}
            onClick={() => onChange(apps.filter((app) => app !== name))}
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            ×
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add()
          }
        }}
        placeholder="加应用名，回车"
        className="h-7 w-32 rounded-md border border-border bg-background px-2 text-xs outline-none transition-shadow focus-visible:ring-1 focus-visible:ring-ring"
      />
    </div>
  )
}
