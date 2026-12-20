import * as PopoverPrimitive from '@radix-ui/react-popover'
import { CheckCircle2, ChevronDown, HelpCircle, RotateCcw, Settings2, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildKegelSession,
  evaluateKegelSession,
  formatKegelClock,
  type KegelMode
} from '@shared/kegel-charts'
import { createKegelAudioCue, type KegelAudioCueController } from '@/audio/kegel-synth'
import { KegelTrackStage } from './KegelRhythmView'
import { SnoozeDrawer, SnoozeSplitButton } from './SnoozeControl'

/** 收紧/放松默认 3 秒，一组 10 次 */
const DEFAULT_HOLD_SEC = 3
const DEFAULT_REPS = 10

/** 「?」里的注意事项：原文照抄，不要改写成医学建议 */
const TIPS = [
  '收紧 3 秒，放松 3 秒，一组 10 次，每天 3 组',
  '只收骨盆底肌，别收肚子、大腿和臀部',
  '全程正常呼吸，不要憋气',
  '不要用「中断小便」的方式练习',
  '一般坚持 3–6 周才可能有改善，别加量'
]

const REFERENCES = [
  {
    label: 'Mayo Clinic · Kegel exercises（2024-10 更新）',
    url: 'https://www.mayoclinic.org/healthy-lifestyle/womens-health/in-depth/kegel-exercises/art-20045283'
  },
  {
    label: 'NIDDK / NIH · Kegel Exercises（2021-11 审阅）',
    url: 'https://www.niddk.nih.gov/health-information/urologic-diseases/kegel-exercises'
  }
]

interface KegelCardProps {
  /** 提醒自定义名称（用户改名后直接作为卡片左上角标题，避免固定写死） */
  name?: string
  /** 这条提醒这次选中的文案 */
  text: string
  /** 收紧秒数（放松用同样秒数） */
  holdSec?: number
  /** 一组次数 */
  reps?: number
  /** 低调文案：隐藏「提肛」字样，改为「静力练习 / 收紧 / 放松」 */
  discreet?: boolean
  /** 视觉样式：classic = 经典呼吸圆环（默认），track = 下落轨道（可选） */
  mode?: KegelMode
  /** 在卡片右上角设置浮层里修改样式/提示音/低调模式时回调 */
  onUpdatePrefs?: (patch: { kegelMode?: KegelMode; kegelSound?: boolean; kegelDiscreet?: boolean }) => void
  /** 是否默认开启柔和收紧/放松提示音 */
  soundEnabled?: boolean
  /** 音频音量 0..1 */
  volume?: number
  /** 一键点「稍后」时的默认分钟数 */
  snoozeMinutes?: number
  /** 记一次打卡并收起 */
  onDone: () => void
  /** 指定分钟后再提醒一次 */
  onSnooze: (minutes: number) => void
  /** 今天不再提醒这条（明天自动恢复） */
  onMuteToday: () => void
  /** 暂停全部提醒指定分钟并收起当前卡片 */
  onPauseAll: (minutes: number) => void
  /** 收起卡片，不记打卡 */
  onCollapse: () => void
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value as number)))
}

/**
 * 提肛提醒的节奏卡：进右下角那一摞，点「开始」才播放。
 * 收紧 holdSec 秒 → 放松同样秒数 → 循环 reps 次 → 自动结束。
 */
export function KegelCard({
  name,
  text,
  holdSec,
  reps,
  discreet = false,
  mode = 'classic',
  onUpdatePrefs,
  soundEnabled = true,
  volume = 0.7,
  snoozeMinutes = 5,
  onDone,
  onSnooze,
  onMuteToday,
  onPauseAll,
  onCollapse
}: KegelCardProps): React.JSX.Element {
  const hold = clampInt(holdSec, DEFAULT_HOLD_SEC, 1, 60)
  const total = clampInt(reps, DEFAULT_REPS, 1, 99)
  const [activeMode, setActiveMode] = useState<KegelMode>(mode)
  const [activeDiscreet, setActiveDiscreet] = useState(discreet)
  const [muted, setMuted] = useState(!soundEnabled)
  const [running, setRunning] = useState(false)
  const [paused, setPaused] = useState(false)
  const [sessionElapsedMs, setSessionElapsedMs] = useState(0)
  const [finished, setFinished] = useState(false)
  const [snoozeOpen, setSnoozeOpen] = useState(false)
  /** 已经走了多少毫秒：暂停时停在这里，继续时从这里接着算 */
  const elapsedRef = useRef(0)
  const audioRef = useRef<KegelAudioCueController | null>(null)

  const isTrack = activeMode === 'track'
  const session = useMemo(() => buildKegelSession(hold, total), [hold, total])

  useEffect(() => {
    setActiveMode(mode)
  }, [mode])

  useEffect(() => {
    setActiveDiscreet(discreet)
  }, [discreet])

  useEffect(() => {
    setMuted(!soundEnabled)
  }, [soundEnabled])

  useEffect(() => {
    audioRef.current?.setMuted(muted)
  }, [muted])

  useEffect(() => {
    audioRef.current?.setVolume(volume)
  }, [volume])

  // 卸载时确保释放 Web Audio 上下文
  useEffect(() => () => {
    audioRef.current?.dispose()
    audioRef.current = null
  }, [])

  // 呼吸圆环与下落轨道共用同一套医疗节奏排程（收紧 hold 秒 → 放松 hold 秒 × total 次），
  // 切换样式时进度无缝衔接，且两种样式都支持柔和提示音。
  useEffect(() => {
    if (!running) return
    if (paused) {
      audioRef.current?.pause()
      return
    }
    if (!audioRef.current) {
      audioRef.current = createKegelAudioCue(session, volume, muted)
    }
    const startedAt = performance.now() - elapsedRef.current
    let raf = 0
    const tick = (): void => {
      const elapsed = performance.now() - startedAt
      elapsedRef.current = elapsed
      const playback = evaluateKegelSession(session, elapsed, false)
      audioRef.current?.sync(elapsed)
      setSessionElapsedMs(elapsed)
      if (playback.finished) {
        audioRef.current?.playComplete()
        setFinished(true)
        setRunning(false)
        return
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(raf)
  }, [running, paused, session])

  function startSession(): void {
    audioRef.current?.dispose()
    audioRef.current = createKegelAudioCue(session, volume, muted)
    // 呼吸圆环无需等待下落条进入，直接从第 1 次收紧起算；下落轨道保留准备倒数
    const startOffset = isTrack ? 0 : session.leadInMs
    elapsedRef.current = startOffset
    setSessionElapsedMs(startOffset)
    setPaused(false)
    setFinished(false)
    setSnoozeOpen(false)
    setRunning(true)
  }

  function stopAndDispose(): void {
    audioRef.current?.dispose()
    audioRef.current = null
  }

  const customName = name?.trim()
  const title = activeDiscreet
    ? (customName && !customName.includes('提肛') ? customName : '静力练习')
    : (customName || '提肛练习')
  // 若用户已把提醒改成不含「提肛」的自定义名字或开了低调模式，轨道和状态词也同步隐藏「提肛」字样
  const hideKegelWord = activeDiscreet || Boolean(customName && !customName.includes('提肛'))

  const approxMin = Math.max(1, Math.round((hold * 2 * total) / 60))
  const hint = `收紧 ${hold} 秒，放松 ${hold} 秒 · 一组 ${total} 次（约 ${approxMin} 分钟）`
  const playback = evaluateKegelSession(session, sessionElapsedMs, hideKegelWord)

  return (
    <article className={`kegel-card${isTrack && running ? ' kegel-card-rhythm' : ''}`} aria-label={title}>
      <header className="kegel-head">
        <span className="kegel-title">{title}</span>
        {running && (
          <button
            type="button"
            className="kegel-icon-btn"
            aria-label={muted ? '开启节拍提示音' : '静音节拍提示音'}
            title={muted ? '当前静音 · 点击开启柔和提示音' : '点击静音（仅看视觉跟练）'}
            onClick={() => {
              const nextMuted = !muted
              setMuted(nextMuted)
              onUpdatePrefs?.({ kegelSound: !nextMuted })
            }}
          >
            {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
          </button>
        )}
        <KegelSettingsPopover
          mode={activeMode}
          soundEnabled={!muted}
          discreet={activeDiscreet}
          onChangeMode={(next) => {
            setActiveMode(next)
            onUpdatePrefs?.({ kegelMode: next })
          }}
          onChangeSound={(on) => {
            setMuted(!on)
            onUpdatePrefs?.({ kegelSound: on })
          }}
          onChangeDiscreet={(on) => {
            setActiveDiscreet(on)
            onUpdatePrefs?.({ kegelDiscreet: on })
          }}
        />
        <KegelTips />
        <button
          type="button"
          className="kegel-icon-btn"
          aria-label="跳过本次，收起节奏卡"
          title="跳过本次（下次周期仍提醒）"
          onClick={() => {
            stopAndDispose()
            onCollapse()
          }}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </header>

      {running && isTrack ? (
        <>
          <KegelTrackStage
            session={session}
            elapsedMs={sessionElapsedMs}
            discreet={hideKegelWord}
            paused={paused}
          />
          <div className="kegel-actions">
            <button
              type="button"
              className="kegel-btn"
              aria-pressed={paused}
              onClick={() => setPaused((value) => !value)}
            >
              {paused ? '继续' : '暂停'}
            </button>
            <SnoozeSplitButton
              variant="kegel"
              defaultMinutes={snoozeMinutes}
              open={snoozeOpen}
              onSnoozeDefault={() => {
                stopAndDispose()
                onSnooze(snoozeMinutes)
              }}
              onToggleOpen={() => setSnoozeOpen((v) => !v)}
            />
          </div>
          {snoozeOpen && (
            <SnoozeDrawer
              defaultMinutes={snoozeMinutes}
              canMuteToday
              onSnooze={(mins) => {
                stopAndDispose()
                onSnooze(mins)
              }}
              onMuteToday={() => {
                stopAndDispose()
                onMuteToday()
              }}
              onPauseAll={(mins) => {
                stopAndDispose()
                onPauseAll(mins)
              }}
            />
          )}
        </>
      ) : running ? (
        <>
          <div className="kegel-body-v2">
            <KegelDial
              phase={playback.phase}
              ratio={playback.phaseRatio}
              secondsLeft={playback.phaseSecondsLeft}
            />
            <div className="kegel-meta-v2">
              <div className="kegel-meta-head">
                <strong className={`kegel-phase-v2${playback.isSqueezing ? ' is-squeeze' : ' is-relax'}`}>
                  {playback.inLeadIn ? '准备' : playback.isSqueezing ? '收紧' : '放松'}
                </strong>
                <span className="kegel-rep-badge">
                  第 {playback.currentRep || 1} / {total} 次
                </span>
              </div>
              <p className="kegel-meta-tip">{playback.tip}</p>
              <div className="kegel-meta-sub">
                <span>剩余 {formatKegelClock(playback.remainingMs)}</span>
                <span>{playback.progressPercent}%</span>
              </div>
            </div>
          </div>
          <KegelRepPips
            total={total}
            currentRep={playback.currentRep}
            completedReps={playback.completedReps}
            inLeadIn={playback.inLeadIn}
            isSqueezing={playback.isSqueezing}
            phaseRatio={playback.phaseRatio}
            progressPercent={playback.progressPercent}
          />
          <div className="kegel-actions">
            <button
              type="button"
              className="kegel-btn"
              aria-pressed={paused}
              onClick={() => setPaused((value) => !value)}
            >
              {paused ? '继续' : '暂停'}
            </button>
            <SnoozeSplitButton
              variant="kegel"
              defaultMinutes={snoozeMinutes}
              open={snoozeOpen}
              onSnoozeDefault={() => {
                stopAndDispose()
                onSnooze(snoozeMinutes)
              }}
              onToggleOpen={() => setSnoozeOpen((v) => !v)}
            />
          </div>
          {snoozeOpen && (
            <SnoozeDrawer
              defaultMinutes={snoozeMinutes}
              canMuteToday
              onSnooze={(mins) => {
                stopAndDispose()
                onSnooze(mins)
              }}
              onMuteToday={() => {
                stopAndDispose()
                onMuteToday()
              }}
              onPauseAll={(mins) => {
                stopAndDispose()
                onPauseAll(mins)
              }}
            />
          )}
        </>
      ) : finished ? (
        <>
          <div className="kegel-fc">
            <span className="kegel-fc-badge">
              <CheckCircle2 aria-hidden="true" />
              本组已完成
            </span>
            <strong className="kegel-fc-title">完成 {total} / {total} 次</strong>
            <span className="kegel-fc-sub">
              收紧 {hold} 秒 · 放松 {hold} 秒 · 每天建议 3 组
            </span>
          </div>
          <div className="kegel-actions">
            <button
              type="button"
              className="kegel-btn kegel-btn-primary"
              onClick={() => {
                stopAndDispose()
                onDone()
              }}
            >
              完成打卡
            </button>
            <button type="button" className="kegel-btn kegel-btn-compact" onClick={startSession}>
              <RotateCcw aria-hidden="true" />
              再来一组
            </button>
          </div>
        </>
      ) : (
        <>
          {text && <p className="kegel-text">{text}</p>}
          <p className="kegel-desc">{hint}</p>
          <div className="kegel-actions">
            <button
              type="button"
              className="kegel-btn kegel-btn-primary"
              onClick={startSession}
            >
              开始
            </button>
            <SnoozeSplitButton
              variant="kegel"
              defaultMinutes={snoozeMinutes}
              open={snoozeOpen}
              onSnoozeDefault={() => onSnooze(snoozeMinutes)}
              onToggleOpen={() => setSnoozeOpen((v) => !v)}
            />
          </div>
          {snoozeOpen && (
            <SnoozeDrawer
              defaultMinutes={snoozeMinutes}
              canMuteToday
              onSnooze={onSnooze}
              onMuteToday={onMuteToday}
              onPauseAll={onPauseAll}
            />
          )}
        </>
      )}
    </article>
  )
}

/** 柔滑缓动，让呼吸圆环的收缩与舒展更具生物呼吸感 */
function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * Math.max(0, Math.min(1, t))) - 1) / 2
}

/** 升级版呼吸圆环：外圈渐层进度弧 + 内圈柔光呼吸晕 + 居中秒数倒计时 */
function KegelDial({
  phase,
  ratio,
  secondsLeft
}: {
  phase: 'ready' | 'squeeze' | 'relax'
  ratio: number
  secondsLeft: number
}): React.JSX.Element {
  const isSqueeze = phase === 'squeeze'
  const eased = easeInOutSine(ratio)
  // 收紧时由外向内聚力（半径收紧、亮度升高），放松时由内向外舒展（半径回弹、转柔和青绿）
  const intensity = isSqueeze ? eased : 1 - eased
  const r = 46
  const circ = 2 * Math.PI * r
  const arcRatio = isSqueeze ? ratio : 1 - ratio
  const dashOffset = circ * (1 - Math.max(0.02, Math.min(1, arcRatio)))
  const round = (v: number): number => Math.round(v * 100) / 100

  return (
    <div className={`kegel-dial-v2${isSqueeze ? ' is-squeeze' : ' is-relax'}`}>
      <svg className="kegel-dial-svg" viewBox="0 0 112 112" aria-hidden="true">
        <defs>
          <linearGradient id="kegel-arc-squeeze" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#3b82f6" />
          </linearGradient>
          <linearGradient id="kegel-arc-relax" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#14b8a6" />
          </linearGradient>
          <radialGradient id="kegel-core-squeeze" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.42" />
            <stop offset="68%" stopColor="#3b82f6" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="kegel-core-relax" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.34" />
            <stop offset="70%" stopColor="#14b8a6" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#14b8a6" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 外轨道底环 */}
        <circle className="kegel-dial-track" cx="56" cy="56" r={r} />

        {/* 呼吸光晕层 */}
        <circle
          cx="56"
          cy="56"
          r={round(38 - 7 * intensity)}
          fill={isSqueeze ? 'url(#kegel-core-squeeze)' : 'url(#kegel-core-relax)'}
        />
        <circle
          className="kegel-dial-aura"
          cx="56"
          cy="56"
          r={round(33 - 6 * intensity)}
          stroke={isSqueeze ? 'rgba(56, 189, 248, 0.55)' : 'rgba(52, 211, 153, 0.45)'}
        />

        {/* 外圈渐层进度弧（从 12 点顺时针走） */}
        <circle
          className="kegel-dial-arc"
          cx="56"
          cy="56"
          r={r}
          stroke={isSqueeze ? 'url(#kegel-arc-squeeze)' : 'url(#kegel-arc-relax)'}
          strokeDasharray={circ}
          strokeDashoffset={round(dashOffset)}
          transform="rotate(-90 56 56)"
        />
      </svg>
      <div className="kegel-dial-center">
        <span className="kegel-dial-sec">{secondsLeft}</span>
        <span className="kegel-dial-unit">{isSqueeze ? '收紧' : '放松'}</span>
      </div>
    </div>
  )
}

function KegelRepPips({
  total,
  currentRep,
  completedReps,
  inLeadIn,
  isSqueezing,
  phaseRatio,
  progressPercent
}: {
  total: number
  currentRep: number
  completedReps: number
  inLeadIn: boolean
  isSqueezing: boolean
  phaseRatio: number
  progressPercent: number
}): React.JSX.Element {
  if (total > 15) {
    return (
      <div className="kegel-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent}>
        <span className="kegel-bar-fill" style={{ width: `${progressPercent}%` }} />
      </div>
    )
  }
  return (
    <div className="kegel-reps-strip" aria-label={`已完成 ${completedReps} / ${total} 次`}>
      {Array.from({ length: total }, (_, idx) => {
        const rep = idx + 1
        const done = rep <= completedReps && !(rep === currentRep && isSqueezing)
        const current = rep === currentRep && !inLeadIn
        const fill = done
          ? 100
          : current
            ? Math.round((isSqueezing ? phaseRatio * 0.5 : 0.5 + phaseRatio * 0.5) * 100)
            : 0
        return (
          <div key={rep} className={`kegel-rep-pip${current ? ' is-current' : ''}${done ? ' is-done' : ''}`}>
            <span className="kegel-rep-pip-fill" style={{ width: `${fill}%` }} />
          </div>
        )
      })}
    </div>
  )
}

/** 右上角「⚙」设置浮层：切换视觉样式、节拍提示音、低调模式，并可直达提醒设置改名 */
function KegelSettingsPopover({
  mode,
  soundEnabled,
  discreet,
  onChangeMode,
  onChangeSound,
  onChangeDiscreet
}: {
  mode: KegelMode
  soundEnabled: boolean
  discreet: boolean
  onChangeMode: (mode: KegelMode) => void
  onChangeSound: (enabled: boolean) => void
  onChangeDiscreet: (enabled: boolean) => void
}): React.JSX.Element {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>
        <button type="button" className="kegel-icon-btn" aria-label="节奏卡设置" title="切换样式与隐私显示">
          <Settings2 aria-hidden="true" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          data-kegel-popover
          aria-label="节奏卡设置"
          className="anim-pop-in kegel-settings-pop"
        >
          <p className="kegel-pop-title">节奏卡设置</p>
          <div className="kegel-pop-group">
            <span className="kegel-pop-label">视觉样式</span>
            <div className="kegel-pop-seg" role="radiogroup" aria-label="视觉样式">
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'classic'}
                className={mode === 'classic' ? 'is-selected' : undefined}
                onClick={() => onChangeMode('classic')}
              >
                呼吸圆环
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'track'}
                className={mode === 'track' ? 'is-selected' : undefined}
                onClick={() => onChangeMode('track')}
              >
                下落轨道
              </button>
            </div>
          </div>

          <button
            type="button"
            className="kegel-pop-row"
            role="switch"
            aria-checked={soundEnabled}
            onClick={() => onChangeSound(!soundEnabled)}
          >
            <span>柔和提示音</span>
            <span className={`kegel-pop-pill${soundEnabled ? ' is-on' : ''}`}>
              {soundEnabled ? '已开' : '静音'}
            </span>
          </button>

          <button
            type="button"
            className="kegel-pop-row"
            role="switch"
            aria-checked={discreet}
            onClick={() => onChangeDiscreet(!discreet)}
          >
            <span>隐藏「提肛」字样</span>
            <span className={`kegel-pop-pill${discreet ? ' is-on' : ''}`}>
              {discreet ? '已开' : '关闭'}
            </span>
          </button>

          <button
            type="button"
            className="kegel-pop-link"
            onClick={() => void window.notifyAPI.openMain('reminders')}
          >
            自定义标题与时长 →
          </button>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

/** 「?」浮层：练习须知与两条参考文献，链接交给系统浏览器打开 */
function KegelTips(): React.JSX.Element {
  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>
        <button type="button" className="kegel-icon-btn" aria-label="练习须知" title="练习须知">
          <HelpCircle aria-hidden="true" />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        {/* 浮层挂到 body：浮层窗口里点得到它，靠 OverlayApp 把这块矩形一并上报给 Rust */}
        <PopoverPrimitive.Content
          side="top"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          data-kegel-tips
          aria-label="练习须知"
          className="anim-pop-in kegel-tips"
        >
          <p className="kegel-tips-title">练的时候注意</p>
          <ul className="kegel-tips-list">
            {TIPS.map((tip) => <li key={tip}>· {tip}</li>)}
          </ul>
          <p className="kegel-tips-title">参考</p>
          {REFERENCES.map((reference) => (
            <p key={reference.url} className="kegel-tips-ref">
              <a
                href={reference.url}
                onClick={(event) => {
                  event.preventDefault()
                  void window.notifyAPI.openExternal(reference.url)
                }}
              >
                {reference.label}
              </a>
              <button
                type="button"
                className="kegel-tips-url"
                title="用浏览器打开"
                onClick={() => void window.notifyAPI.openExternal(reference.url)}
              >
                {reference.url}
              </button>
            </p>
          ))}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
