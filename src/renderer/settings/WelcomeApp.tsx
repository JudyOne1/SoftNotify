import { useEffect, useRef, useState } from 'react'
import { AlarmClock, ArrowRight, Bell, Coffee, Droplet, HardDrive, Moon, Pin, Play, Power, Waves, type LucideIcon } from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { Config, ScheduleItem } from '@shared/types'
import { isKegelPreset, REMINDER_PRESETS } from '@shared/templates'
import { BouncyAccordion, type AccordionEntry } from '@/components/bouncy-accordion'
import { Button } from '@/components/ui/button'
import { SettingsSwitch } from '@/components/settings-switch'
import { cn } from '@/lib/utils'
import { isVoicePackAvailable, previewVoiceClip } from '../audio/voice'
import { newId } from './util'

/** 首次安装的预设套餐：挑一个直接开跑 */
const BUNDLES: Array<{
  id: string
  title: string
  desc: string
  icon: LucideIcon
  /** 图标块的渐变：这里要的是彩色瓷片，语义色令牌里没有对应物，所以就近取主题色板 */
  gradient: string
  build: () => Pick<Config, 'reminders' | 'schedules'>
}> = [
  {
    id: 'coder',
    title: '久坐党',
    desc: '喝水 60 分 · 护眼 30 分 · 拉伸 90 分 · 下班提醒 18:00',
    icon: Coffee,
    gradient: 'linear-gradient(135deg, #2563eb, #0e7490)',
    build: () => ({
      reminders: REMINDER_PRESETS.map((p) => ({
        id: newId(),
        name: p.name,
        enabled: true,
        intervalSeconds: p.intervalMinutes * 60,
        texts: [...p.texts],
        dailyGoal: p.dailyGoal,
        /* 提肛预设要一起带上节奏卡标记，否则新建出来只会飘弹幕 */
        ...(isKegelPreset(p.name) ? { kegel: true } : {})
      })),
      schedules: [
        {
          id: newId(),
          name: '下班打卡',
          enabled: true,
          time: '18:00',
          weekdays: [1, 2, 3, 4, 5],
          texts: ['到点了，收拾收拾下班吧', '今天辛苦啦，下班愉快'],
          ignoreQuiet: false
        }
      ]
    })
  },
  {
    id: 'student',
    title: '学生党',
    desc: '护眼 45 分 · 该睡觉 23:00（忽略安静时段）',
    icon: Moon,
    gradient: 'linear-gradient(135deg, #4f46e5, #6d28d9)',
    build: () => ({
      reminders: [REMINDER_PRESETS[1]].map((p) => ({
        id: newId(),
        name: p.name,
        enabled: true,
        intervalSeconds: 2700,
        texts: [...p.texts],
        dailyGoal: p.dailyGoal
      })),
      schedules: [
        {
          id: newId(),
          name: '该睡觉啦',
          enabled: true,
          time: '23:00',
          weekdays: [0, 1, 2, 3, 4, 5, 6],
          texts: ['夜深了，该睡觉啦', '放下手机和电脑，早点休息吧', '晚安，明天见'],
          ignoreQuiet: true
        }
      ]
    })
  },
  {
    id: 'minimal',
    title: '极简',
    desc: '只保留每小时喝一次水',
    icon: Droplet,
    gradient: 'linear-gradient(135deg, #0d9488, #047857)',
    build: () => ({
      reminders: [
        {
          id: newId(),
          name: '喝水',
          enabled: true,
          intervalSeconds: 3600,
          texts: [],
          dailyGoal: REMINDER_PRESETS[0].dailyGoal
        }
      ],
      schedules: [] as ScheduleItem[]
    })
  }
]

/** 三页各自回答一个问题，页点上也直接写出来，不用读完才知道下一页是什么 */
const PAGES = ['它怎么提醒你', '用到系统的哪些地方', '挑一个开始'] as const

export default function WelcomeApp(): React.JSX.Element {
  /** 设置里的「重新查看」以只读方式打开：不选预设、不覆盖现有条目 */
  const tour = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('tour') === '1'
  const pages = tour ? [...PAGES.slice(0, 2), '托盘里也能操作'] : PAGES
  const [picked, setPicked] = useState('coder')
  /** 语音是可选注意力层：默认关，欢迎页让用户自己决定要不要开 */
  const [pickedVoice, setPickedVoice] = useState(false)
  const [voiceAvailable, setVoiceAvailable] = useState<boolean | null>(null)
  const [voiceTesting, setVoiceTesting] = useState(false)

  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  /** 系统通知只能自己确认，这里记的是「已经发出去了」 */
  const [notifySent, setNotifySent] = useState(false)
  const [notifyTesting, setNotifyTesting] = useState(false)
  /** 欢迎窗口以前不写主题，暗色系统的用户第一眼看到的是亮色 */
  const [themeMode, setThemeMode] = useState<Config['themeMode']>('system')

  useEffect(() => {
    void window.notifyAPI.getConfig().then((c) => setThemeMode(c.themeMode)).catch(() => undefined)
  }, [])

  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: light)')
    const apply = (): void => {
      document.documentElement.dataset.theme = themeMode === 'system' ? (mql.matches ? 'light' : 'dark') : themeMode
    }
    apply()
    mql.addEventListener('change', apply)
    return () => mql.removeEventListener('change', apply)
  }, [themeMode])

  useEffect(() => {
    if (tour) return
    let alive = true
    void isVoicePackAvailable().then((ok) => {
      if (alive) setVoiceAvailable(ok)
    })
    return () => {
      alive = false
    }
  }, [tour])

  async function start(): Promise<void> {
    if (busy) return
    const bundle = BUNDLES.find((b) => b.id === picked) ?? BUNDLES[0]
    setBusy(true)
    setFailed('')
    try {
      await window.notifyAPI.setConfig({ ...bundle.build(), voiceEnabled: pickedVoice })
      finish()
    } catch {
      // 写入失败不能照样跳到设置页：用户会以为预设已经建好
      setFailed('没能写入配置，可能是磁盘或权限问题，可以再试一次')
      setBusy(false)
    }
  }

  /** 结束/跳过都走后端收口：落盘 + 关闭欢迎窗 + 打开唯一设置窗 */
  function finish(): void {
    void window.notifyAPI.finishWelcome().catch(() => {
      window.location.hash = '#/settings'
      window.location.reload()
    })
  }

  function skip(): void {
    finish()
  }

  async function closeTour(): Promise<void> {
    try {
      await getCurrentWindow().close()
    } catch {
      window.location.hash = '#/settings'
      window.location.reload()
    }
  }

  const [page, setPage] = useState(0)
  const headingRef = useRef<HTMLHeadingElement | null>(null)
  /** 翻页方向决定入场是从右边来还是从左边来 */
  const [dir, setDir] = useState(1)
  /** 折叠列表的状态提到外面：内容区每次翻页都会重挂载，不提起来的话翻回来又变回第一项 */
  const [accOpen, setAccOpen] = useState<string | null>('notify')

  /** 翻页后把焦点移到新页标题：键盘/读屏用户才能知道正文换了 */
  useEffect(() => {
    if (page === 0) return
    headingRef.current?.focus({ preventScroll: true })
  }, [page])

  const permissions: AccordionEntry[] = [
    {
      id: 'notify',
      title: '系统通知',
      icon: Bell,
      body: (
        <>
          <p>
            {notifySent
              ? '测试通知已发送 · 请看系统通知中心。没看到的话，检查系统通知权限；也可以到「设置 → 通知与声音 → 通知」再试一次。'
              : '弹幕和语音是两条通道，默认策略不同。系统通知负责兜底：重要提醒可以同时发，弹幕被挡住时也能收到。macOS 首次会弹授权框；Windows 请确认通知和专注助手没有挡住。'}
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            disabled={notifyTesting}
            onClick={() => {
              if (notifyTesting) return
              setNotifyTesting(true)
              void window.notifyAPI.testSystemNotification().then(() => setNotifySent(true)).finally(() => setNotifyTesting(false))
            }}
          >
            {notifyTesting ? '发送中…' : notifySent ? '再发一条测试通知' : '发一条测试通知'}
          </Button>
        </>
      )
    },
    {
      id: 'overlay',
      title: '弹幕浮层',
      icon: Waves,
      body: '不需要授权。它是一个盖在最上层的窗口，包括全屏应用——这是提醒一定看得到的关键。'
    },
    {
      id: 'autostart',
      title: '开机自启',
      icon: Power,
      body: '不需要授权，默认关着。企业管控的电脑可能不让加，设置 → 应用与数据里能看到系统那边的真实状态。'
    },
    {
      id: 'local',
      title: '数据只在这台电脑上',
      icon: HardDrive,
      body: '统计和历史都只写在本地，不联网上传任何东西。摄像头、麦克风、屏幕内容、辅助功能这些权限我们一概不要。'
    }
  ]

  function go(next: number): void {
    if (next === page || next < 0 || next >= pages.length) return
    setDir(next > page ? 1 : -1)
    setPage(next)
  }

  return (
    <div className="content-ambient h-screen overflow-hidden">
      <main className="mx-auto flex h-full min-h-0 w-full max-w-[440px] flex-col px-8 py-6 text-foreground">
        <div className="mb-2 flex items-center gap-2.5">
          <span aria-hidden="true" className="flex size-7 flex-none items-center justify-center rounded-md bg-primary/15 text-primary">
            <AlarmClock className="size-4" />
          </span>
          <h1 className="text-xl font-bold">{tour ? 'SoftNotify 使用引导' : '欢迎使用 SoftNotify'}</h1>
        </div>
        <p className="mb-2 text-ui leading-relaxed text-muted-foreground">
          {tour
            ? '再看一遍它怎么提醒你、用到系统哪些地方。这个窗口是只读的，不会改动现有设置。'
            : '到点提醒你喝水、护眼、活动一下。普通提醒不弹窗、不抢焦点；强提醒只在屏幕右下角排队，也不会把你从当前事情里拽出来。'}
        </p>

        {/* 内容区吃掉页头和页脚之间的全部空间并从顶部起排，
            所以三页等高、标题和页脚都在同一个位置 */}
        <div key={page} className={cn('min-h-0 flex-1 overflow-y-auto', dir > 0 ? 'welcome-page-fwd' : 'welcome-page-back')}>
        <h2 ref={headingRef} tabIndex={-1} className="mb-2 text-ui font-semibold outline-none">{pages[page]}</h2>
        {page === 0 && (<>
        <div className="welcome-demo-track relative mb-1 h-[46px] overflow-hidden rounded-lg border border-dashed border-border bg-muted/40">
          {/* 演示胶囊永远是深底，所以图标取弹幕配色的主色而不是界面色板 */}
          <span className="welcome-demo-capsule">
            <Droplet className="size-[15px]" style={{ color: '#79a7ff' }} aria-hidden />
            起来喝口水吧
          </span>
        </div>
        <p className="mb-2 text-note leading-relaxed text-muted-foreground">
          这就是弹幕：一段轻音效，加一条从屏幕一侧飘到另一侧的字。鼠标停在上面，它会等你。也可以让它说出来（可选，最后一页决定）。
        </p>

        {/* 四条说明收进一张卡：和主窗口同一套「卡片 + 图标锚点 + 分隔线」，不再是一屏散文字 */}
        <div className="overflow-hidden rounded-lg border border-border bg-card shadow-[var(--neu-raised-sm)]">
          <dl className="divide-y divide-border px-3.5">
            {[
              { t: '什么时候响', d: '按你设的间隔（比如每 60 分钟），或者每天的固定时间（比如 23:00 该睡了）。', icon: AlarmClock },
              { t: '什么时候不响', d: '安静时段（默认 22:00 到次日 08:00）、你手动暂停的时候。全屏应用里也可以选择安静。', icon: Moon },
              { t: '普通提醒会飘走', d: '点一下算打卡，不点也就飘走了；打卡只汇成本机的统计和热力图。', icon: Waves },
              { t: '强提醒会等你', d: '严格模式，或开了「追到点」的重要提醒，会停在右下角常驻栈；完成、贪睡或忽略才消失。', icon: Pin }
            ].map((row) => {
              const Icon = row.icon
              return (
                <div key={row.t} className="py-1">
                  <dt className="flex items-center gap-1.5 text-ui font-semibold">
                    <span aria-hidden="true" className="flex size-5 flex-none items-center justify-center rounded-md bg-primary/12 text-primary">
                      <Icon className="size-3" />
                    </span>
                    {row.t}
                  </dt>
                  <dd className="mt-0.5 pl-6 text-note leading-relaxed text-muted-foreground">{row.d}</dd>
                </div>
              )
            })}
          </dl>
        </div>
        </>)}

        {page === 1 && (<>
        <p className="mb-3 text-note leading-relaxed text-muted-foreground">
          系统通知可能需要你允许，其余都是说明。
        </p>
        <BouncyAccordion entries={permissions} value={accOpen} onValueChange={setAccOpen} />
        </>)}

        {page === 2 && tour && (<>
        <p className="mb-3 text-note leading-relaxed text-muted-foreground">
          平时不用打开主窗口，托盘就能完成大部分操作：
        </p>
        <div className="rounded-lg border border-border bg-card/60 p-4">
          <p className="text-ui font-semibold">左键托盘图标打开面板</p>
          <ul className="mt-2 flex flex-col gap-1.5 text-note leading-relaxed text-muted-foreground">
            <li>暂停 / 恢复提醒，或临时暂停一段时间</li>
            <li>补打卡、开始专注，查看今日进度</li>
            <li>最近提醒记录与模式切换</li>
          </ul>
          <p className="mt-2 text-note leading-relaxed text-muted-foreground">右键托盘图标是系统菜单，可以快速暂停或退出。</p>
        </div>
        </>)}

        {page === 2 && !tour && (<>
        <p className="mb-3 text-note leading-relaxed text-muted-foreground">
          选完只是建几条提醒，名字、间隔、目标之后都能改。
        </p>
        <div className="flex flex-col gap-2.5">
          {BUNDLES.map((b) => {
            const Icon = b.icon
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={picked === b.id}
                onClick={() => setPicked(b.id)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-card p-3 text-left shadow-[var(--neu-raised-sm)] transition-[filter,box-shadow] duration-[150ms] ease-[var(--ease-signature)]',
                  picked === b.id ? 'ring-1 ring-primary' : 'hover:brightness-110'
                )}
              >
                <span
                  aria-hidden
                  className="flex size-9 flex-none items-center justify-center rounded-md text-white shadow-[var(--neu-raised-sm)]"
                  style={{ backgroundImage: b.gradient }}
                >
                  <Icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{b.title}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{b.desc}</span>
                </span>
              </button>
            )
          })}
        </div>
        <div className="mt-4 rounded-lg border border-border bg-card/60 p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-ui font-semibold">同时开启语音提醒</p>
              <p className="mt-0.5 text-note leading-snug text-muted-foreground">
                {voiceAvailable === null
                  ? '正在检查语音素材…'
                  : voiceAvailable
                    ? '提示音之后，轻声把提醒说出来；随时可在设置里关闭'
                    : '当前构建没有语音素材，暂不可开启'}
              </p>
            </div>
            <div className="flex flex-none items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={voiceTesting || voiceAvailable !== true}
                onClick={() => {
                  if (voiceTesting) return
                  setVoiceTesting(true)
                  void previewVoiceClip(undefined, 'generic', 0.8, 'L1')
                    .catch(() => undefined)
                    .finally(() => setVoiceTesting(false))
                }}
              >
                <Play />
                {voiceTesting ? '播放中' : '试听语音'}
              </Button>
              <SettingsSwitch
                aria-label="同时开启语音提醒"
                checked={pickedVoice}
                disabled={voiceAvailable !== true}
                onCheckedChange={setPickedVoice}
              />
            </div>
          </div>
        </div>
        <div className="mt-4 rounded-lg border border-border bg-card/60 p-3">
          <p className="text-ui font-semibold">托盘里也能操作</p>
          <p className="mt-1 text-note leading-relaxed text-muted-foreground">
            开始后不用打开主窗口：左键托盘图标可以暂停、补打卡、开始专注，或看最近记录。
          </p>
        </div>
        </>)}
        </div>

        <div className="mt-6 flex items-center justify-center">
          {pages.map((label, index) => (
            <button
              key={label}
              type="button"
              onClick={() => go(index)}
              aria-label={`第 ${index + 1} 页，共 ${pages.length} 页：${label}`}
              aria-current={index === page ? 'true' : undefined}
              className="group flex size-6 cursor-pointer items-center justify-center"
            >
              {/* 胶囊本身只有 6px 高，直接当按钮就是 20×6 的命中区，外面套一层 24×24 的盒子 */}
              <span
                className={cn(
                  'h-1.5 rounded-full transition-all duration-[var(--dur-standard)] ease-[var(--ease-signature)]',
                  index === page ? 'w-5 bg-primary' : 'w-1.5 bg-border group-hover:bg-muted-foreground/60'
                )}
              />
            </button>
          ))}
        </div>

        {/* h-9：最后一页的主按钮比 sm 按钮高 4px，不给它钉住高度的话页脚会跟着跳 */}
        <div className="mt-2 flex h-9 items-center justify-between gap-3 pt-2">
          {tour ? (
            <Button variant="ghost" size="sm" onClick={() => void closeTour()}>
              关闭
            </Button>
          ) : (
            <Button variant="ghost" size="sm" disabled={busy} onClick={skip}>
              跳过，自己配置
            </Button>
          )}
          <div className="flex items-center gap-2">
            {page > 0 && (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => go(page - 1)}>
                上一页
              </Button>
            )}
            {page < pages.length - 1 ? (
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => go(page + 1)}>
                下一页
                <ArrowRight className="size-4" aria-hidden />
              </Button>
            ) : tour ? (
              <Button onClick={() => void closeTour()}>知道了</Button>
            ) : (
              <Button disabled={busy} onClick={() => void start()} className="group hover:ring-2 hover:ring-primary/45">
                <span className="transition-transform duration-[280ms] ease-[var(--ease-signature)] group-hover:translate-x-0.5">
                  {busy ? '创建中…' : '开始使用'}
                </span>
                {!busy && <ArrowRight className="transition-transform duration-[280ms] ease-[var(--ease-signature)] group-hover:translate-x-1" />}
              </Button>
            )}
          </div>
        </div>
        {failed && (
          <p role="alert" className="mt-2 text-note leading-relaxed text-destructive">
            {failed}
          </p>
        )}
      </main>
    </div>
  )
}
