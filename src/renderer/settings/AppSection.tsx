import { useEffect, useState } from 'react'
import { Download, GitFork, RefreshCw, Trash2 } from 'lucide-react'
import type { Config, UpdateEvent, UpdateStatus } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatClock } from '@/lib/format'
import { PageMenu } from '@/components/page-menu'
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
  /** 开机自启以系统回读为准：enable() 在被拒或被企业管控时既不报错也不生效 */
  const [realAutostart, setRealAutostart] = useState<boolean | null>(null)
  const [verifiedAt, setVerifiedAt] = useState<number | null>(null)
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
  const lastVerified = verifiedAt ?? config.notificationVerifiedAt
  return (
    <>
      <div className="mb-3 flex justify-end gap-1">
        <PageMenu label="数据清理" icon={Trash2}>
          <div className="flex flex-col gap-2 px-1 pb-1">
            <p className="text-note leading-relaxed text-muted-foreground">只删除本机记录，不影响提醒配置。</p>
            {clearArmed === 'history' ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2">
                <p role="alert" className="text-note leading-relaxed text-destructive">确认清空全部提醒历史？无法恢复。</p>
                <div className="mt-2 flex justify-end gap-2">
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
                </div>
              </div>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setClearArmed('history')}>
                清空提醒历史
              </Button>
            )}
            {clearArmed === 'stats' ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/5 p-2">
                <p role="alert" className="text-note leading-relaxed text-destructive">确认清空全部打卡、活跃与专注统计？无法恢复。</p>
                <div className="mt-2 flex justify-end gap-2">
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
                </div>
              </div>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => setClearArmed('stats')}>
                清空统计数据
              </Button>
            )}
          </div>
        </PageMenu>
        <PageMenu label="关于与更新">
          <div className="flex flex-col gap-2.5 px-1 pb-1">
            <div>
              <p className="text-ui font-medium">SoftNotify {appVersion ? `v${appVersion}` : ''}</p>
              <p className="mt-0.5 text-note leading-relaxed text-muted-foreground">{updateHint}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" disabled={checking} onClick={onCheckUpdate}>
                <RefreshCw className={checking ? 'animate-spin' : undefined} />
                {checking ? '检查中' : '检查更新'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void window.notifyAPI.openExternal(`${REPO_URL}/releases/latest`)}>
                <Download />
                下载页
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void window.notifyAPI.openExternal(REPO_URL)}>
                <GitFork />
                GitHub
              </Button>
            </div>
          </div>
        </PageMenu>
      </div>
      <SettingsGroup title="应用与权限" hint="明暗主题、开机自启与通知权限；其余都在应用内完成">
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
          hint={lastVerified
            ? `上次验证：${formatClock(lastVerified)} · 桌面端读不到系统的通知开关，这一条只是你上次自己确认过的时间`
            : '还没验证过 · macOS 会在第一次发送时弹出授权框，允许后才会真的显示通知'}
        >
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void window.notifyAPI.testSystemNotification().then((result) => setVerifiedAt(result.verifiedAt))}
          >
            {lastVerified ? '再测一次' : '测试一次'}
          </Button>
        </SettingsRow>
        <SettingsRow
          label="弹幕浮层"
          hint="弹幕只是一个盖在屏幕上的窗口：不读屏幕内容、不监听你的按键，系统不会为它弹授权框"
        >
          <span className="text-note text-muted-foreground">无需授权</span>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="键盘快捷键" hint="输入框、编辑面板或按钮聚焦时不触发">
        <SettingsRow label="搜索设置">
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-note text-muted-foreground">Ctrl / ⌘ F</kbd>
        </SettingsRow>
        <SettingsRow label="新建当前页条目" hint="间隔提醒、定时日程、待办或模式页">
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-note text-muted-foreground">N</kbd>
        </SettingsRow>
        <SettingsRow label="暂停 / 恢复提醒">
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 text-note text-muted-foreground">Space</kbd>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="帮助" hint="随时可以回看，不会改动现有条目">
        <SettingsRow label="托盘面板" hint="左键托盘图标打开状态、暂停、补打卡、专注和最近记录；右键是系统菜单">
          <span className="text-note text-muted-foreground">左键打开</span>
        </SettingsRow>
        <SettingsRow label="新手引导" hint="重新看一遍弹幕、权限和托盘的说明">
          <Button variant="secondary" size="sm" onClick={() => void window.notifyAPI.openWelcomeTour()}>
            重新查看
          </Button>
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

    </>
  )
}
