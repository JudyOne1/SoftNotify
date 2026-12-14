import { useEffect, useState } from 'react'
import { Bot, Database, Download, GitFork, HelpCircle, History, Info, RefreshCw, Settings2, Trash2 } from 'lucide-react'
import type { Config, UpdateEvent, UpdateStatus } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatClock } from '@/lib/format'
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
  onOpenReview,
  onOpenTour
}: {
  config: Config
  actions: SettingsActions
  appVersion: string
  update: UpdateEvent
  onCheckUpdate: () => void
  onOpenReview: (view: 'stats' | 'history') => void
  onOpenTour: () => void
}): React.JSX.Element {
  const checking = update.status === 'checking'
  const updateHint = update.status === 'available' && update.version
    ? `发现 v${update.version} · 点右侧按钮前往下载页`
    : UPDATE_TEXT[update.status] || '开源桌面提醒软件'
  /** 开机自启以系统回读为准：enable() 在被拒或被企业管控时既不报错也不生效 */
  const [realAutostart, setRealAutostart] = useState<boolean | null>(null)
  const [importArmed, setImportArmed] = useState(false)
  const [clearArmed, setClearArmed] = useState<'history' | 'stats' | null>(null)
  useEffect(() => {
    let alive = true
    void window.notifyAPI.autostartStatus().then((value) => {
      if (alive) setRealAutostart(value)
    }).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [config.autostart])
  const drift = realAutostart !== null && realAutostart !== config.autostart
  const lastTestedAt = actions.lastTestedAt
  return (
    <>
      <SettingsGroup icon={<Settings2 />} title="应用与权限" hint="明暗主题、开机自启与通知权限；其余都在应用内完成">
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
        <SettingsRow
          label="开机自启"
          hint={drift
            ? '系统里的实际状态和记录不一致，这里显示的是系统那边的'
            : '登录后自动开始提醒，不需要手动打开'}
        >
          <SettingsSwitch checked={realAutostart ?? config.autostart} onCheckedChange={(v) => void actions.patch({ autostart: v })} />
        </SettingsRow>
        <SettingsRow
          label="系统通知"
          hint={lastTestedAt
            ? `上次测试：${formatClock(lastTestedAt)} · 没看到通知请检查系统设置（桌面端读不到系统开关）`
            : '还没测试过 · 发一条测试通知，确认系统允许；macOS 首次会弹授权框'}
        >
          <Button
            variant="secondary"
            size="sm"
            disabled={actions.testingSystemNotification}
            onClick={() => void actions.testSystemNotification()}
          >
            {actions.testingSystemNotification ? '发送中…' : lastTestedAt ? '再测一次' : '测试一次'}
          </Button>
        </SettingsRow>
        <SettingsRow
          label="弹幕浮层"
          hint="弹幕只是一个盖在屏幕上的窗口：不读屏幕内容、不监听你的按键，系统不会为它弹授权框"
        >
          <span className="text-note text-muted-foreground">无需授权</span>
        </SettingsRow>
      </SettingsGroup>

      <AgentSettings />

      <SettingsGroup icon={<HelpCircle />} title="帮助" hint="随时可以回看，不会改动现有条目">
        <SettingsRow label="托盘面板" hint="左键托盘图标打开状态、暂停、补打卡、专注和最近记录；右键是系统菜单">
          <span className="text-note text-muted-foreground">左键打开</span>
        </SettingsRow>
        <SettingsRow label="新手引导" hint="体验提醒偏好、显示样式和提示音">
          <Button variant="secondary" size="sm" onClick={() => void window.notifyAPI.openWelcomeTour()}>
            重新查看
          </Button>
        </SettingsRow>
        <SettingsRow label="主界面引导" hint="逐个高亮主窗口里的关键位置，约 30 秒">
          <Button variant="secondary" size="sm" onClick={onOpenTour}>
            开始引导
          </Button>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup icon={<Database />} title="本机数据" hint="统计与提醒历史仅保存在当前设备；提醒历史只保留最近 50 条">
        <SettingsRow label="使用数据" hint="查看统计、导出 JSON 或浏览最近提醒">
          <Button variant="secondary" size="sm" onClick={() => onOpenReview('stats')}>
            查看统计
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onOpenReview('history')}>
            查看历史
          </Button>
        </SettingsRow>
        <SettingsRow
          label="配置备份"
          hint={importArmed
            ? '再次确认会覆盖当前提醒、模式与偏好；统计和历史不受影响'
            : '导出或导入提醒、日程、待办、模式与偏好；统计和历史不在此文件里'}
        >
          <Button variant="secondary" size="sm" onClick={() => void actions.exportConfig()}>
            导出配置
          </Button>
          {importArmed ? (
            <>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setImportArmed(false)
                  void actions.importConfig()
                }}
              >
                确认导入
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setImportArmed(false)}>
                取消
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setImportArmed(true)}>
              导入配置
            </Button>
          )}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup icon={<Trash2 />} title="数据清理" hint="只删除本机记录，不影响提醒配置">
        <SettingsRow
          label="提醒历史"
          hint={clearArmed === 'history' ? '确认清空？无法恢复；提醒本身不受影响' : '最近 50 条提醒记录'}
        >
          {clearArmed === 'history' ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setClearArmed(null)}>取消</Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setClearArmed(null)
                  void actions.clearHistory()
                }}
              >
                确认清空
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setClearArmed('history')}>
              清空提醒历史
            </Button>
          )}
        </SettingsRow>
        <SettingsRow
          label="统计数据"
          hint={clearArmed === 'stats' ? '确认清空？无法恢复；提醒配置不受影响' : '打卡、活跃与专注统计'}
        >
          {clearArmed === 'stats' ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setClearArmed(null)}>取消</Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setClearArmed(null)
                  void actions.clearStats()
                }}
              >
                确认清空
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setClearArmed('stats')}>
              清空统计数据
            </Button>
          )}
        </SettingsRow>
      </SettingsGroup>

      <div id="about-section">
        <SettingsGroup icon={<Info />} title="关于与更新" hint="版本、更新记录与源码">
          <SettingsRow label="当前版本">
            <span className="text-ui font-medium tabular-nums">SoftNotify {appVersion ? `v${appVersion}` : '—'}</span>
          </SettingsRow>
          <SettingsRow label="检查更新" hint={updateHint || '手动检查一次是否有新版本'}>
            <Button variant="secondary" size="sm" disabled={checking} onClick={onCheckUpdate}>
              <RefreshCw className={checking ? 'animate-spin' : undefined} />
              {checking ? '检查中' : '检查更新'}
            </Button>
          </SettingsRow>
          <SettingsRow label="更新记录" hint="每个版本改了什么，按版本倒序">
            <Button variant="secondary" size="sm" onClick={() => void window.notifyAPI.openExternal(`${REPO_URL}/releases`)}>
              <History />
              查看更新记录
            </Button>
          </SettingsRow>
          <SettingsRow label="源码与反馈" hint="GitHub 仓库、问题反馈与最新下载页">
            <Button variant="secondary" size="sm" onClick={() => void window.notifyAPI.openExternal(REPO_URL)}>
              <GitFork />
              GitHub
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void window.notifyAPI.openExternal(`${REPO_URL}/releases/latest`)}>
              <Download />
              下载页
            </Button>
          </SettingsRow>
        </SettingsGroup>
      </div>

    </>
  )
}

function AgentSettings(): React.JSX.Element {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof window.notifyAPI.agentSettings>> | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [feedback, setFeedback] = useState('')
  const configText = JSON.stringify(settings?.config, null, 2)

  async function load(enabled?: boolean): Promise<void> {
    setBusy(true)
    setFeedback('')
    try {
      setSettings(await window.notifyAPI.agentSettings(enabled))
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => { void load() }, [])

  return (
    <SettingsGroup icon={<Bot />} title="Agent 配置" hint="通过本机 MCP 连接 Agent。开启后，它可以读取提醒和日程，创建、修改或停用由 Agent 添加的项目。">
      <SettingsRow label="允许 Agent 配置提醒" hint="仅在这台设备生效，关闭后立即停止接收新请求。">
        <SettingsSwitch checked={settings?.enabled ?? false} disabled={!settings || busy} onCheckedChange={(on) => void load(on)} />
      </SettingsRow>
      {failed && (
        <div role="alert" className="flex items-center justify-between py-3 text-ui text-destructive">
          无法读写连接设置
          <Button size="sm" variant="secondary" onClick={() => void load()}>重新读取</Button>
        </div>
      )}
      {settings?.enabled && <>
        <div className="flex items-center justify-between gap-3 py-3">
          <p className="text-ui">复制到客户端的 MCP 服务器设置中，选择 stdio 方式。</p>
          <Button size="sm" variant="secondary" onClick={async () => {
            try {
              await navigator.clipboard.writeText(configText)
              setFeedback('已复制')
            } catch {
              setFeedback('请在下方手动复制')
            }
          }}>复制配置</Button>
        </div>
        <div className="py-3">
          <textarea aria-label="MCP 配置 JSON" readOnly onFocus={(e) => e.target.select()} value={configText}
            className="h-32 w-full resize-y rounded-lg bg-muted p-3 font-mono text-xs" />
          <p role="status" className="text-xs text-muted-foreground">{feedback}</p>
        </div>
      </>}
    </SettingsGroup>
  )
}
