import { Download, GitFork, RefreshCw } from 'lucide-react'
import type { Config, UpdateEvent, UpdateStatus } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tooltip } from '@/components/ui/tooltip'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { SettingsSwitch } from '@/components/settings-switch'
import type { SettingsActions } from './useSettingsActions'

const REPO_URL = 'https://github.com/JudyOne1/SoftNotify'

const UPDATE_TEXT: Record<UpdateStatus, string> = {
  idle: '',
  checking: '正在检查…',
  downloading: '发现新版本，下载中…',
  downloaded: '已下载，退出后自动安装',
  'up-to-date': '已是最新版本',
  available: '发现新版本，可到下载页获取',
  offline: '当前离线 · 提醒不受影响',
  error: 'GitHub 请求没有成功，可能是限流，稍后再试',
  unsupported: '当前环境不支持自动更新'
}

export default function AppSection({
  config,
  actions,
  appVersion,
  update,
  onCheckUpdate,
  onOpenReview
}: {
  config: Config
  actions: SettingsActions
  appVersion: string
  update: UpdateEvent
  onCheckUpdate: () => void
  onOpenReview: (view: 'stats' | 'history') => void
}): React.JSX.Element {
  const checking = update.status === 'checking'
  const updateHint = update.status === 'available' && update.version
    ? `发现 v${update.version} · 点右侧按钮前往下载页`
    : UPDATE_TEXT[update.status] || '开源桌面提醒软件'
  return (
    <>
      <SettingsGroup title="应用">
        <SettingsRow label="开机自启">
          <SettingsSwitch checked={config.autostart} onCheckedChange={(v) => void actions.patch({ autostart: v })} />
        </SettingsRow>
        <SettingsRow label="明暗主题">
          <Select value={config.themeMode} onValueChange={(v) => void actions.patch({ themeMode: v as Config['themeMode'] })}>
            <SelectTrigger className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="system">跟随系统</SelectItem>
              <SelectItem value="light">亮色</SelectItem>
              <SelectItem value="dark">暗色</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="本机数据" hint="统计与提醒历史仅保存在当前设备">
        <SettingsRow label="使用数据" hint="查看统计、导出 JSON 或浏览最近提醒">
          <Button variant="secondary" size="sm" onClick={() => onOpenReview('stats')}>
            查看统计
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpenReview('history')}>
            查看历史
          </Button>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="关于">
        <SettingsRow label={`SoftNotify ${appVersion ? `v${appVersion}` : ''}`} hint={updateHint}>
          <Button variant="secondary" size="sm" disabled={checking} onClick={onCheckUpdate}>
            <RefreshCw className={checking ? 'animate-spin' : undefined} />
            {checking ? '检查中' : '检查更新'}
          </Button>
          <Tooltip label="打开下载页">
            <Button
              variant="ghost"
              size="icon"
              title="打开下载页"
              aria-label="打开下载页"
              onClick={() => void window.notifyAPI.openExternal(`${REPO_URL}/releases/latest`)}
            >
              <Download />
            </Button>
          </Tooltip>
          <Tooltip label="打开 GitHub 仓库">
            <Button
              variant="ghost"
              size="icon"
              title="打开 GitHub 仓库"
              aria-label="打开 GitHub 仓库"
              onClick={() => void window.notifyAPI.openExternal(REPO_URL)}
            >
              <GitFork />
            </Button>
          </Tooltip>
        </SettingsRow>
      </SettingsGroup>
    </>
  )
}
