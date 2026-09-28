import { useState } from 'react'
import { ArrowRight, Coffee, Droplet, Moon, type LucideIcon } from 'lucide-react'
import type { Config, ScheduleItem } from '@shared/types'
import { REMINDER_PRESETS } from '@shared/templates'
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

export default function WelcomeApp(): React.JSX.Element {
  const [picked, setPicked] = useState('coder')

  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')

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

  return (
    <div className="flex h-screen items-center justify-center overflow-auto bg-background text-foreground">
      <div className="w-full max-w-[440px] px-8 py-10">
        <h1 className="mb-3 text-xl font-bold">欢迎使用 SoftNotify</h1>
        <p className="mb-5 text-ui leading-relaxed text-muted-foreground">
          到点后一段轻音效 + 弹幕从屏幕飘过，提醒你喝水、护眼、活动一下——不打断你的焦点。
          先挑一个预设开始，之后随时可以改。
        </p>
        <div className="mb-3 flex flex-col gap-2.5">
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
        <div className="flex gap-3 pt-2">
          <Button disabled={busy} onClick={() => void start()} className="group hover:ring-2 hover:ring-primary/45">
            <span className="transition-transform duration-[280ms] ease-[var(--ease-signature)] group-hover:translate-x-0.5">
              {busy ? '创建中…' : '开始使用'}
            </span>
            {!busy && <ArrowRight className="transition-transform duration-[280ms] ease-[var(--ease-signature)] group-hover:translate-x-1" />}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={skip}>
            跳过，自己配置
          </Button>
        </div>
        {failed && (
          <p role="alert" className="mt-2 text-note leading-relaxed text-destructive">
            {failed}
          </p>
        )}
        <p className="mt-4 text-note leading-relaxed text-muted-foreground">
          第一次发提醒时 macOS 会询问是否允许通知——允许它即可。弹幕是主提醒方式，
          系统通知是它在被安全软件拦截时的兜底；不想授权也能用，只是那种情况下没有备份通道。
        </p>
      </div>
    </div>
  )
}
