import { useState } from 'react'
import type { Config } from '@shared/types'
import { cn } from '@/lib/utils'
import { ErrorBlock } from '@/components/error-block'
import { Disclosure } from '@/components/disclosure'
import { DebouncedSlider } from '@/components/debounced-slider'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import ZonePicker from './ZonePicker'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { SettingsSwitch } from '@/components/settings-switch'
import type { SettingsActions } from './useSettingsActions'

const SPEED_PRESETS = [
  { label: '慢速', sec: 17 },
  { label: '正常', sec: 11 },
  { label: '快速', sec: 7 }
]

const percent = (value: number): string => `${Math.round(value * 100)}%`
const isPresetSpeedValue = (value: number): boolean => SPEED_PRESETS.some((item) => item.sec === value)

export interface DisplayInfo {
  index: number
  primary: boolean
  width: number
  height: number
}

export default function DanmakuSection({
  config,
  displays,
  displaysFailed,
  onRetryDisplays,
  actions
}: {
  config: Config
  displays: DisplayInfo[] | null
  /** 读显示器列表失败：不能显示成「只有一块屏」或空白 */
  displaysFailed: boolean
  onRetryDisplays: () => void
  actions: SettingsActions
}): React.JSX.Element {
  const [tuneOpen, setTuneOpen] = useState(false)
  const d = config.danmaku
  const isPresetSpeed = isPresetSpeedValue(config.speedSeconds)
  const showTune = tuneOpen || !isPresetSpeed
  const isCard = config.danmaku.form === 'card'

  return (
    <>
      <SettingsGroup title="外观">
        <SettingsRow label="呈现形态" hint={isCard ? '固定在屏幕角落出现，读完自动消失' : '从屏幕一侧横飘到另一侧'}>
          <Select
            value={config.danmaku.form}
            onValueChange={(v) => void actions.patch({ danmaku: { ...config.danmaku, form: v as 'danmaku' | 'card' } })}
          >
            <SelectTrigger className="min-w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="danmaku">飘行弹幕</SelectItem>
              <SelectItem value="card">角落卡片</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
        {isCard && (
          <>
            <SettingsRow label="停靠角落" hint="卡片出现的位置，同一条提醒会盖在上一张上方">
              <Select
                value={config.danmaku.cardCorner}
                onValueChange={(v) => void actions.patch({ danmaku: { ...config.danmaku, cardCorner: v as 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' } })}
              >
                <SelectTrigger className="min-w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bottom-right">右下角</SelectItem>
                  <SelectItem value="bottom-left">左下角</SelectItem>
                  <SelectItem value="top-right">右上角</SelectItem>
                  <SelectItem value="top-left">左上角</SelectItem>
                </SelectContent>
              </Select>
            </SettingsRow>
            <SettingsRow label="悬浮时长" hint="卡片停留多久后自动淡出">
              <DebouncedSlider
                value={config.danmaku.cardSeconds}
                min={3}
                max={120}
                step={1}
                format={(v) => `${Math.round(v)} 秒`}
                onCommit={(v) => void actions.patch({ danmaku: { ...config.danmaku, cardSeconds: Math.round(v) } })}
              />
            </SettingsRow>
          </>
        )}
        <SettingsRow label="颜色主题">
          <Select value={config.theme} onValueChange={(v) => void actions.patch({ theme: v as Config['theme'] })}>
            <SelectTrigger className="min-w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sky">天空（多彩）</SelectItem>
              <SelectItem value="candy">糖果（粉紫）</SelectItem>
              <SelectItem value="mono">素雅（灰白）</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
        {/* 飘行专属参数，卡片形态下没有意义 */}
        {!isCard && (
        <>
        <SettingsRow
          label="飘过速度"
          hint={`${config.speedSeconds.toFixed(1)} 秒穿过屏幕`}
        >
          {SPEED_PRESETS.map((item) => (
            <button
              key={item.sec}
              type="button"
              onClick={() => {
                setTuneOpen(false)
                void actions.patch({ speedSeconds: item.sec })
              }}
              className={cn(
                'cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors',
                config.speedSeconds === item.sec
                  ? 'bg-primary/15 text-primary'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setTuneOpen((open) => !open)}
            aria-expanded={showTune}
            className={cn(
              'cursor-pointer rounded-md px-2.5 py-1 text-xs transition-colors',
              showTune
                ? 'bg-primary/15 text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            )}
          >
            精调
          </button>
        </SettingsRow>
        <Disclosure open={showTune}>
          <SettingsRow label="速度精调">
            <DebouncedSlider
              className="w-full"
              value={config.speedSeconds}
              min={3}
              max={30}
              step={0.5}
              format={(v) => `${v.toFixed(1)}s`}
              onCommit={(v) => void actions.patch({ speedSeconds: v })}
            />
          </SettingsRow>
        </Disclosure>
        </>
        )}
        <SettingsRow label="不透明度">
          <DebouncedSlider
            className="w-full"
            value={d.opacity}
            min={0.3}
            max={1}
            step={0.05}
            format={percent}
            onCommit={(v) => void actions.patch({ danmaku: { ...d, opacity: v } })}
          />
        </SettingsRow>
        <SettingsRow label="字号缩放">
          <DebouncedSlider
            className="w-full"
            value={d.fontScale}
            min={0.8}
            max={1.6}
            step={0.05}
            format={(v) => `×${v.toFixed(2)}`}
            onCommit={(v) => void actions.patch({ danmaku: { ...d, fontScale: v } })}
          />
        </SettingsRow>
        <SettingsRow label="文字描边" hint="裸文字模式下给字加深色轮廓，浅色壁纸也看得清">
          <SettingsSwitch checked={d.stroke} onCheckedChange={(v) => void actions.patch({ danmaku: { ...d, stroke: v } })} />
        </SettingsRow>
        <SettingsRow label="半透明胶囊" hint="关闭后改为随机彩色裸文字，没有底色衬底">
          <SettingsSwitch checked={d.capsule} onCheckedChange={(v) => void actions.patch({ danmaku: { ...d, capsule: v } })} />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="区域与屏幕" hint="控制弹幕出现在哪些屏幕和垂直区域">
        <SettingsRow label="输出屏幕">
          <Select value={config.displayMode} onValueChange={(v) => void actions.patch({ displayMode: v as Config['displayMode'] })}>
            <SelectTrigger className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部屏幕</SelectItem>
              <SelectItem value="primary">仅主屏</SelectItem>
              <SelectItem value="custom">自定义</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
        {config.displayMode === 'custom' && (
          <div className="flex max-h-40 flex-wrap content-start gap-2 overflow-y-auto py-3">
            {(displays ?? []).map((item) => {
              const on = config.customDisplays.includes(item.index)
              return (
                <button
                  key={item.index}
                  type="button"
                  onClick={() =>
                    void actions.patch({
                      customDisplays: on
                        ? config.customDisplays.filter((i) => i !== item.index)
                        : [...config.customDisplays, item.index]
                    })
                  }
                  className={cn(
                    'cursor-pointer rounded-md px-3 py-1.5 text-xs transition-colors',
                    on
                      ? 'bg-primary/15 text-primary'
                      : 'border border-border text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                  aria-pressed={on}
                >
                  显示器 {item.index + 1}
                  {item.primary ? ' · 主屏' : ''} {item.width}×{item.height}
                </button>
              )
            })}
            <Disclosure open={displaysFailed} className="w-full">
              <ErrorBlock text="没读到显示器列表" onRetry={onRetryDisplays} className="w-full rounded-md px-3 py-1.5" />
            </Disclosure>
            {!displaysFailed && displays && displays.length === 0 && (
              <span className="text-xs text-muted-foreground">未检测到显示器</span>
            )}
            {displays && displays.length > 0 && (
              <span className="w-full text-note text-muted-foreground">
                勾选多块屏幕时，每块屏幕各飘一条弹幕（序号按屏幕从左到右）
              </span>
            )}
          </div>
        )}
        {/* 卡片形态的位置由「停靠角落」决定，垂直区域只作用于飘行 */}
        {!isCard && (
        <>
        <SettingsRow label="显示区域">
          <Select value={config.danmakuZone} onValueChange={(v) => void actions.patch({ danmakuZone: v as Config['danmakuZone'] })}>
            <SelectTrigger className="min-w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="full">全屏</SelectItem>
              <SelectItem value="top-half">上半屏</SelectItem>
              <SelectItem value="top-30">顶部 30%</SelectItem>
              <SelectItem value="custom">自定义</SelectItem>
            </SelectContent>
          </Select>
        </SettingsRow>
        {config.danmakuZone === 'custom' && (
          <div className="py-4">
            <ZonePicker start={config.zoneStart} end={config.zoneEnd} onChange={(s, e) => void actions.patch({ zoneStart: s, zoneEnd: e })} />
          </div>
        )}
        </>
        )}
      </SettingsGroup>

      <SettingsGroup title="交互与提醒">
        <SettingsRow label="悬停操作" hint="鼠标移入时暂停飘动并显示打卡操作">
          <SettingsSwitch checked={config.hoverInteraction} onCheckedChange={(v) => void actions.patch({ hoverInteraction: v })} />
        </SettingsRow>
        <SettingsRow label="逐级升级" hint="同一提醒连续贪睡后自动加强显示">
          <SettingsSwitch checked={config.escalateEnabled} onCheckedChange={(v) => void actions.patch({ escalateEnabled: v })} />
        </SettingsRow>
        <SettingsRow label="节日祝福" hint="当天首次提醒时附加节日问候">
          <SettingsSwitch checked={config.festivalEnabled} onCheckedChange={(v) => void actions.patch({ festivalEnabled: v })} />
        </SettingsRow>
      </SettingsGroup>
    </>
  )
}
