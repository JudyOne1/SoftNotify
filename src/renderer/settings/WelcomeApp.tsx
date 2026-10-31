import { useEffect, useState } from 'react'
import { ArrowRight, Bell, Coffee, Droplet, HardDrive, Moon, Power, Waves, type LucideIcon } from 'lucide-react'
import type { Config, ScheduleItem } from '@shared/types'
import { REMINDER_PRESETS } from '@shared/templates'
import { BouncyAccordion, type AccordionEntry } from '@/components/bouncy-accordion'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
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
        dailyGoal: p.dailyGoal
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
  const [picked, setPicked] = useState('coder')

  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  /** 系统通知只能自己确认，这里记的是「已经发出去了」 */
  const [notifySent, setNotifySent] = useState(false)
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

  async function start(): Promise<void> {
    if (busy) return
    const bundle = BUNDLES.find((b) => b.id === picked) ?? BUNDLES[0]
    setBusy(true)
    setFailed('')
    try {
      await window.notifyAPI.setConfig(bundle.build())
      window.location.hash = '#/settings'
      window.location.reload()
    } catch {
      // 写入失败不能照样跳到设置页：用户会以为预设已经建好
      setFailed('没能写入配置，可能是磁盘或权限问题，可以再试一次')
      setBusy(false)
    }
  }

  function skip(): void {
    window.location.hash = '#/settings'
    window.location.reload()
  }

  const [page, setPage] = useState(0)
  /** 翻页方向决定入场是从右边来还是从左边来 */
  const [dir, setDir] = useState(1)
  /** 折叠列表的状态提到外面：内容区每次翻页都会重挂载，不提起来的话翻回来又变回第一项 */
  const [accOpen, setAccOpen] = useState<string | null>('notify')

  const permissions: AccordionEntry[] = [
    {
      id: 'notify',
      title: '系统通知',
      icon: Bell,
      body: (
        <>
          <p>
            {notifySent
              ? '已经发出去了 · 没看到的话，稍后在设置 · 系统权限里可以再试一次。'
              : '弹幕是主通道，通知是它被安全软件挡住时的兜底。拒了也能用，只是没有这条备份。'}
          </p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            onClick={() => void window.notifyAPI.testSystemNotification().then(() => setNotifySent(true))}
          >
            发一条测试通知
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
      body: '不需要授权，默认关着。企业管控的电脑可能不让加，设置 · 系统权限里能看到系统那边的真实状态。'
    },
    {
      id: 'local',
      title: '数据只在这台电脑上',
      icon: HardDrive,
      body: '统计和历史都只写在本地，不联网上传任何东西。摄像头、麦克风、屏幕内容、辅助功能这些权限我们一概不要。'
    }
  ]

  function go(next: number): void {
    if (next === page || next < 0 || next >= PAGES.length) return
    setDir(next > page ? 1 : -1)
    setPage(next)
  }

  return (
    <div className="h-screen overflow-auto">
      <div className="mx-auto flex min-h-full w-full max-w-[440px] flex-col px-8 py-6 text-foreground">
        <h1 className="mb-2 text-xl font-bold">欢迎使用 SoftNotify</h1>
        <p className="mb-4 text-ui leading-relaxed text-muted-foreground">
          到点提醒你喝水、护眼、活动一下。普通提醒不弹窗、不抢焦点；强提醒只在屏幕右下角排队，也不会把你从当前事情里拽出来。
        </p>

        {/* 内容区吃掉页头和页脚之间的全部空间并从顶部起排，
            所以三页等高、标题和页脚都在同一个位置 */}
        <div key={page} className={cn('flex flex-1 flex-col', dir > 0 ? 'welcome-page-fwd' : 'welcome-page-back')}>
        <h2 className="mb-3 text-ui font-semibold">{PAGES[page]}</h2>
        {page === 0 && (<>
        <div className="welcome-demo-track relative mb-1.5 h-[54px] overflow-hidden rounded-lg border border-dashed border-border bg-muted/40">
          {/* 演示胶囊永远是深底，所以图标取弹幕配色的主色而不是界面色板 */}
          <span className="welcome-demo-capsule">
            <Droplet className="size-[15px]" style={{ color: '#79a7ff' }} aria-hidden />
            起来喝口水吧
          </span>
        </div>
        <p className="mb-5 text-note leading-relaxed text-muted-foreground">
          这就是弹幕：一段轻音效，加一条从屏幕一侧飘到另一侧的字。鼠标停在上面，它会等你。
        </p>

        <dl className="flex flex-col gap-3.5">
          {[
            { t: '什么时候响', d: '按你设的间隔（比如每 60 分钟），或者每天的固定时间（比如 23:00 该睡了）。' },
            { t: '什么时候不响', d: '安静时段（默认 22:00 到次日 08:00）、你手动暂停的时候。全屏应用里也可以选择安静。' },
            { t: '普通提醒会飘走', d: '点一下算打卡，不点也就飘走了；打卡只汇成本机的统计和热力图。' },
            { t: '强提醒会等你', d: '严格模式，或开了「追到点」的重要提醒，会停在右下角常驻栈；完成、贪睡或忽略才消失。' }
          ].map((row) => (
            <div key={row.t}>
              <dt className="text-ui font-semibold">{row.t}</dt>
              <dd className="mt-0.5 text-note leading-relaxed text-muted-foreground">{row.d}</dd>
            </div>
          ))}
        </dl>
        </>)}

        {page === 1 && (<>
        <p className="mb-3 text-note leading-relaxed text-muted-foreground">
          只有第一项需要你点「允许」，其余都是说明。
        </p>
        <BouncyAccordion entries={permissions} value={accOpen} onValueChange={setAccOpen} />
        </>)}

        {page === 2 && (<>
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
                  'flex cursor-pointer items-center gap-3 rounded-lg bg-card p-3 text-left shadow-[var(--neu-raised-sm)] transition-[filter,box-shadow] duration-[150ms] ease-[var(--ease-signature)]',
                  picked === b.id
                    ? 'ring-1 ring-primary'
                    : 'border border-border hover:brightness-110'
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
        </>)}
        </div>

        <div className="mt-6 flex items-center justify-center">
          {PAGES.map((label, index) => (
            <button
              key={label}
              type="button"
              onClick={() => go(index)}
              aria-label={`第 ${index + 1} 页，共 ${PAGES.length} 页：${label}`}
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
          <Button variant="ghost" size="sm" disabled={busy} onClick={skip}>
            跳过，自己配置
          </Button>
          <div className="flex items-center gap-2">
            {page > 0 && (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => go(page - 1)}>
                上一页
              </Button>
            )}
            {page < PAGES.length - 1 ? (
              <Button variant="secondary" size="sm" disabled={busy} onClick={() => go(page + 1)}>
                下一页
                <ArrowRight className="size-4" aria-hidden />
              </Button>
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
      </div>
    </div>
  )
}
