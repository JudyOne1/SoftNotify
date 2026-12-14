import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Bell,
  BriefcaseBusiness,
  Coffee,
  Droplet,
  Eye,
  GraduationCap,
  Moon,
  PersonStanding,
  Play,
  Sprout,
  Volume2
} from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { Config, ScheduleItem, SoundPreset } from '@shared/types'
import { REMINDER_PRESETS, SCHEDULE_PRESETS } from '@shared/templates'
import { Button } from '@/components/ui/button'
import { SettingsSwitch } from '@/components/settings-switch'
import SegmentedControl from '@/components/arc/segmented-control/segmented-control'
import { cn } from '@/lib/utils'
import { playPreset, SOUND_PRESETS } from '../audio/chime'
import { isVoicePackAvailable, previewVoiceClip } from '../audio/voice'
import { newId } from './util'
import './welcome.css'

const STEPS = ['提醒偏好', '显示与免打扰', '提醒声音']
const INTERVALS = REMINDER_PRESETS.slice(0, 3)
const SCHEDULES = [SCHEDULE_PRESETS[2], SCHEDULE_PRESETS[0]]
const ICONS = [Droplet, Eye, PersonStanding, BriefcaseBusiness, Moon]
const BUNDLES = [
  { label: '办公久坐', icon: Coffee, selected: [0, 1, 2, 3] },
  { label: '专心学习', icon: GraduationCap, selected: [1, 4] },
  { label: '极简日常', icon: Sprout, selected: [0] }
]
const SELECT_STYLE =
  'rounded-lg border border-border bg-background px-2 py-1.5 text-ui text-foreground focus-visible:outline-primary'

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  )
}

export default function WelcomeApp(): React.JSX.Element {
  const tour = new URLSearchParams(window.location.hash.split('?')[1]).get('tour') === '1'
  const [page, setPage] = useState(0)
  const [dir, setDir] = useState(1)
  const heading = useRef<HTMLHeadingElement>(null)
  const [config, setConfig] = useState<Config | null>(null)
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  const [selected, setSelected] = useState(BUNDLES[0].selected)
  const [minutes, setMinutes] = useState(INTERVALS.map((item) => item.intervalMinutes))
  const [times, setTimes] = useState(SCHEDULES.map((item) => item.time))
  const [testing, setTesting] = useState(false)
  const [pickedVoice, setPickedVoice] = useState(false)
  const [voiceAvailable, setVoiceAvailable] = useState<boolean | null>(null)
  const [voiceTesting, setVoiceTesting] = useState(false)
  const [notifyStatus, setNotifyStatus] = useState('')
  const theme = config?.themeMode ?? 'system'

  function load(): void {
    setFailed('')
    void window.notifyAPI
      .getConfig()
      .then(setConfig)
      .catch(() => setFailed('读取设置失败，请重试'))
  }
  useEffect(load, [])
  useEffect(() => {
    const light = window.matchMedia('(prefers-color-scheme: light)')
    const apply = (): void => {
      document.documentElement.dataset.theme = theme === 'system' ? (light.matches ? 'light' : 'dark') : theme
    }
    apply()
    light.addEventListener('change', apply)
    return () => light.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => {
    let active = true
    void isVoicePackAvailable().then((ok) => {
      if (active) setVoiceAvailable(ok)
    })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
  }, [page])

  function change(patch: Partial<Config>): void {
    setConfig((prev) => prev && { ...prev, ...patch })
    setFailed('')
  }
  function go(next: number): void {
    if (busy || next === page) return
    setDir(next > page ? 1 : -1)
    setPage(next)
    setFailed('')
  }
  async function finish(skip = false): Promise<void> {
    if (busy) return
    if (tour) {
      try {
        await getCurrentWindow().close()
      } catch {
        window.location.hash = '#/settings'
        window.location.reload()
      }
      return
    }
    setBusy(true)
    setFailed('')
    try {
      if (!skip && config) {
        const reminders = INTERVALS.flatMap((item, index) =>
          selected.includes(index)
            ? [
                {
                  id: newId(),
                  name: item.name,
                  enabled: true,
                  intervalSeconds: minutes[index] * 60,
                  texts: item.texts,
                  dailyGoal: item.dailyGoal
                }
              ]
            : []
        )
        const schedules: ScheduleItem[] = SCHEDULES.flatMap((item, index) =>
          selected.includes(index + INTERVALS.length)
            ? [
                {
                  ...item,
                  id: newId(),
                  enabled: true,
                  time: times[index],
                  ignoreQuiet: item.ignoreQuiet ?? false
                }
              ]
            : []
        )
        const {
          themeMode,
          danmaku,
          fullscreenDetect,
          quietEnabled,
          quietStart,
          quietEnd,
          soundEnabled,
          soundPreset,
          volume
        } = config
        await window.notifyAPI.setConfig({
          reminders,
          schedules,
          themeMode,
          danmaku,
          fullscreenDetect,
          quietEnabled,
          quietStart,
          quietEnd,
          soundEnabled,
          soundPreset,
          volume,
          voiceEnabled: pickedVoice
        })
      }
      await window.notifyAPI.finishWelcome()
    } catch {
      setBusy(false)
      setFailed('保存失败，请检查磁盘空间与文件权限后重试')
    }
  }

  if (!config)
    return (
      <main className="grid h-screen place-content-center gap-3 bg-background text-foreground">
        {failed || '正在读取设置…'}
        {failed && <Button onClick={load}>重试</Button>}
      </main>
    )
  const choiceError = !selected.length
    ? '请至少选一项提醒，或跳过设置'
    : times.some((time, i) => !time && selected.includes(i + INTERVALS.length))
      ? '请补全提醒时间'
      : ''
  const quietError =
    config.quietEnabled && (!config.quietStart || !config.quietEnd || config.quietStart === config.quietEnd)
      ? '请设置不同的安静开始和结束时间'
      : ''
  const error = [choiceError, quietError].slice(0, page + 1).find(Boolean)
  const card = config.danmaku.form === 'card'
  const previewText =
    ['喝口水，放松一下吧', '看看远处，让眼睛歇一会儿', '起来伸个懒腰吧', '今天辛苦了，该下班啦', '早点休息，晚安'][
      Math.min(...selected)
    ] ?? '有条提醒，请看一下'
  const cardClass = 'divide-y divide-border rounded-2xl border border-border bg-card px-4 shadow-sm'
  return (
    <main className="welcome mx-auto flex h-screen max-w-[640px] flex-col bg-background px-7 pt-5 pb-4 text-foreground">
      <header className="flex items-center justify-between gap-3 pb-5">
        <div className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="welcome-logo">
            <Bell fill="currentColor" size={17} />
          </span>
          SoftNotify
        </div>
        <nav aria-label="初始设置步骤" className="flex gap-3">
          {STEPS.map((label, index) => (
            <button
              key={label}
              aria-current={page === index ? 'step' : undefined}
              className={cn(
                'cursor-pointer border-b-2 py-1 text-xs transition-colors',
                page === index
                  ? 'border-primary font-semibold text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
              disabled={busy || (!tour && index > page && !!error)}
              onClick={() => go(index)}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>
      <div
        key={page}
        className={cn('min-h-0 flex-1 overflow-y-auto px-0.5', dir > 0 ? 'welcome-page-fwd' : 'welcome-page-back')}
      >
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">
          {['想让我提醒你什么？', '选个舒服的提醒方式', '听听哪种声音更合适'][page]}
        </h1>
        <p className="mt-1.5 mb-4 text-ui text-muted-foreground">
          {tour
            ? '体验模式 · 可以试选和试听，关闭后保留原有设置。'
            : [
                '挑一个日常场景，再按你的习惯调整每一项。',
                '鼠标悬停可暂停弹幕，点击提醒就能打卡。',
                '开始使用后，点托盘图标就能暂停提醒或查看进度。'
              ][page]}
        </p>
        {page < 2 && (
          <div className="welcome-scene welcome-demo-track mb-4" aria-label="提醒效果预览">
            <span className={card ? 'welcome-card' : 'welcome-demo-capsule'}>
              <Bell size={15} className="text-teal-200" />
              {previewText}
            </span>
          </div>
        )}
        {page === 0 && (
          <>
            <div className="mb-3 grid grid-cols-3 gap-2">
              {BUNDLES.map(({ label, icon: Icon, selected: items }, index) => {
                const active = items.length === selected.length && items.every((i) => selected.includes(i))
                return (
                  <button
                    key={label}
                    aria-pressed={active}
                    onClick={() => {
                      setSelected(items)
                      setMinutes(INTERVALS.map((item, i) => (index === 1 && i === 1 ? 45 : item.intervalMinutes)))
                      setTimes(SCHEDULES.map((item) => item.time))
                    }}
                    className={cn(
                      'flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border text-sm font-medium transition-colors',
                      active ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card hover:bg-accent'
                    )}
                  >
                    <Icon size={17} />
                    {label}
                  </button>
                )
              })}
            </div>
            <div className={cardClass}>
              {[...INTERVALS, ...SCHEDULES].map((item, i) => {
                const Icon = ICONS[i]
                const enabled = selected.includes(i)
                const schedule = i - INTERVALS.length
                return (
                  <div key={item.name} className="flex min-h-[50px] items-center gap-3 py-1.5">
                    <Icon size={17} className={enabled ? 'text-primary' : 'text-muted-foreground'} />
                    <span className="flex-1 text-sm font-medium">{item.name}</span>
                    {'intervalMinutes' in item ? (
                      <select
                        className={SELECT_STYLE}
                        aria-label={`${item.name}间隔`}
                        value={minutes[i]}
                        disabled={!enabled}
                        onChange={(e) => setMinutes(minutes.map((n, idx) => (i === idx ? Number(e.target.value) : n)))}
                      >
                        {[15, 20, 30, 45, 60, 90, 120, 180].map((n) => (
                          <option key={n} value={n}>
                            每 {n} 分钟
                          </option>
                        ))}
                      </select>
                    ) : (
                      <>
                        <span className="text-xs text-muted-foreground">
                          {item.ignoreQuiet ? '每天 · 安静时也提醒' : '工作日'}
                        </span>
                        <input
                          type="time"
                          className={SELECT_STYLE}
                          aria-label={`${item.name}时间`}
                          disabled={!enabled}
                          value={times[schedule]}
                          onChange={(e) => setTimes(times.map((t, idx) => (idx === schedule ? e.target.value : t)))}
                        />
                      </>
                    )}
                    <SettingsSwitch
                      aria-label={item.name}
                      checked={enabled}
                      onCheckedChange={(on) => setSelected(on ? [...selected, i] : selected.filter((id) => id !== i))}
                    />
                  </div>
                )
              })}
            </div>
          </>
        )}
        {page === 1 && (
          <div className={cardClass}>
            <Row label="提醒样式">
              <SegmentedControl
                label="提醒样式"
                options={[
                  { value: 'danmaku', label: '飘动弹幕' },
                  { value: 'card', label: '角落卡片' }
                ]}
                value={config.danmaku.form}
                onValueChange={(form) =>
                  change({ danmaku: { ...config.danmaku, form: form === 'card' ? 'card' : 'danmaku' } })
                }
              />
            </Row>
            <Row label="界面主题">
              <SegmentedControl
                label="界面主题"
                options={[
                  { value: 'system', label: '跟随系统' },
                  { value: 'light', label: '亮色' },
                  { value: 'dark', label: '暗色' }
                ]}
                value={theme}
                onValueChange={(v) => change({ themeMode: v as Config['themeMode'] })}
              />
            </Row>
            <Row label="安静时段" hint="可跨午夜">
              <input
                aria-label="安静开始"
                type="time"
                className={SELECT_STYLE}
                value={config.quietStart}
                disabled={!config.quietEnabled}
                onChange={(e) => change({ quietStart: e.target.value })}
              />
              <span className="text-xs">至</span>
              <input
                aria-label="安静结束"
                type="time"
                className={SELECT_STYLE}
                value={config.quietEnd}
                disabled={!config.quietEnabled}
                onChange={(e) => change({ quietEnd: e.target.value })}
              />
              <SettingsSwitch
                aria-label="安静时段"
                checked={config.quietEnabled}
                onCheckedChange={(quietEnabled) => change({ quietEnabled })}
              />
            </Row>
            <Row label="全屏免打扰" hint="全屏演示或游戏时暂缓提醒">
              <SettingsSwitch
                aria-label="全屏免打扰"
                checked={config.fullscreenDetect}
                onCheckedChange={(fullscreenDetect) => change({ fullscreenDetect })}
              />
            </Row>
            <Row label="系统通知" hint={notifyStatus || '重要提醒可同时发送系统通知，首次使用可能需要授权。'}>
              <Button
                size="sm"
                variant="secondary"
                disabled={tour || testing}
                onClick={async () => {
                  setTesting(true)
                  try {
                    await window.notifyAPI.testSystemNotification()
                    setNotifyStatus('已发送，请查看系统通知中心。')
                  } catch {
                    setNotifyStatus('发送失败，请检查系统通知权限。')
                  } finally {
                    setTesting(false)
                  }
                }}
              >
                测试通知
              </Button>
            </Row>
          </div>
        )}
        {page === 2 && (
          <>
            <div className={cardClass}>
              <Row label="播放提示音">
                <SettingsSwitch
                  aria-label="播放提示音"
                  checked={config.soundEnabled}
                  onCheckedChange={(soundEnabled) => change({ soundEnabled })}
                />
              </Row>
              <Row label="提示音">
                <select
                  aria-label="提示音色"
                  className={SELECT_STYLE}
                  value={config.soundPreset}
                  disabled={!config.soundEnabled}
                  onChange={(e) => change({ soundPreset: e.target.value as SoundPreset })}
                >
                  {SOUND_PRESETS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!config.soundEnabled}
                  onClick={() => playPreset(config.soundPreset, config.volume)}
                >
                  <Volume2 />
                  试听
                </Button>
              </Row>
              <Row label="提示音音量">
                <input
                  type="range"
                  className="accent-primary"
                  min="0"
                  max="1"
                  step="0.05"
                  aria-label="提示音音量"
                  disabled={!config.soundEnabled}
                  value={config.volume}
                  onChange={(e) => change({ volume: Number(e.target.value) })}
                />
                <span className="w-10 text-right text-xs tabular-nums">{Math.round(config.volume * 100)}%</span>
              </Row>
            </div>
            <div className={cn(cardClass, 'mt-3')}>
              <div className="flex items-center justify-between gap-3 py-3">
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
          </>
        )}
      </div>
      {(failed || error) && (
        <p role="alert" className="pt-2 text-xs text-destructive">
          {failed || error}
        </p>
      )}
      <footer className="mt-3 flex items-center justify-between border-t border-border pt-4">
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void finish(true)}>
          {tour ? '关闭' : '跳过，自己配置'}
        </Button>
        <div className="flex gap-2">
          {page > 0 && (
            <Button variant="ghost" disabled={busy} onClick={() => go(page - 1)}>
              上一页
            </Button>
          )}
          {page < 2 ? (
            <Button disabled={busy || (!tour && !!error)} onClick={() => go(page + 1)}>
              下一页
              <ArrowRight />
            </Button>
          ) : (
            <Button disabled={busy || (!tour && !!error)} onClick={() => void finish()}>
              {tour ? '知道了' : busy ? '保存中…' : '开始使用'}
              <ArrowRight />
            </Button>
          )}
        </div>
      </footer>
    </main>
  )
}
