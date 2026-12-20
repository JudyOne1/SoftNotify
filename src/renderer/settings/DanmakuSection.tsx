import { useEffect, useState } from 'react'
import { Droplets, MessageSquareText, Monitor, MousePointerClick, Palette, StickyNote } from 'lucide-react'
import type { Config } from '@shared/types'
import { themeAccent } from '@shared/theme-accents'
import PageActions from '@/components/page-actions'
import '../overlay/overlay.css'
import { cn } from '@/lib/utils'
import { ErrorBlock } from '@/components/error-block'
import { Disclosure } from '@/components/disclosure'
import { DebouncedSlider } from '@/components/debounced-slider'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import SegmentedControl from '@/components/arc/segmented-control/segmented-control'
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerContent,
  ColorPickerHexInput,
  ColorPickerHue,
  ColorPickerPreset,
  ColorPickerPresets,
  ColorPickerSwatch,
  ColorPickerTrigger,
  useColorPicker
} from '@/components/motion/color-picker'
import { Button } from '@/components/ui/button'
import ZonePicker from './ZonePicker'
import { SettingsGroup, SettingsRow } from './SettingsGroup'
import { SettingsSwitch } from '@/components/settings-switch'
import type { SettingsActions } from './useSettingsActions'

const HOVER_ACTION_OPTIONS = [
  { value: 'inline' as const, label: '原地展开' },
  { value: 'pill' as const, label: '胶囊条' }
]

const SNOOZE_MINUTES_OPTIONS = [
  { value: '5' as const, label: '5 分钟' },
  { value: '15' as const, label: '15 分钟' },
  { value: '30' as const, label: '30 分钟' },
  { value: '60' as const, label: '1 小时' }
]

const THEME_OPTIONS = [
  { value: 'default' as const, label: '默认' },
  { value: 'custom' as const, label: '自定义' }
]

/** 取色器预设：覆盖常见色相，先点一下就能用，想要别的再拖色板 */
const COLOR_PRESETS = [
  { value: '#3478f6', label: '蓝' },
  { value: '#9270e8', label: '紫' },
  { value: '#e66aa4', label: '粉' },
  { value: '#e55656', label: '红' },
  { value: '#ed9141', label: '橙' },
  { value: '#e5b63c', label: '琥珀' },
  { value: '#65a65a', label: '绿' },
  { value: '#169d83', label: '青' }
]

const ZONE_OPTIONS = [
  { value: 'full' as const, label: '全屏' },
  { value: 'top-half' as const, label: '上半屏' },
  { value: 'bottom-half' as const, label: '下半屏' },
  { value: 'custom' as const, label: '自定义' }
]

/** 预设区域对应的垂直百分比区间；自定义取用户拖出来的 zoneStart/zoneEnd */
function zoneBand(config: Config): { start: number; end: number } {
  switch (config.danmakuZone) {
    case 'top-half':
      return { start: 0, end: 50 }
    case 'bottom-half':
      return { start: 50, end: 100 }
    case 'custom':
      return { start: config.zoneStart, end: config.zoneEnd }
    default:
      return { start: 0, end: 100 }
  }
}

const FORM_OPTIONS = [
  { value: 'danmaku' as const, label: '飘行弹幕' },
  { value: 'card' as const, label: '角落卡片' }
]

type DanmakuTab = 'style' | 'screen' | 'interaction'

const TAB_OPTIONS = [
  { value: 'style', label: '样式' },
  { value: 'screen', label: '屏幕' },
  { value: 'interaction', label: '交互' }
] as const

const SCREEN_LABELS = new Set(['输出屏幕', '显示区域'])
const INTERACTION_LABELS = new Set(['悬停操作', '悬停操作形式', '逐级升级', '节日祝福'])

const SPEED_PRESETS = [
  { label: '慢速', sec: 17 },
  { label: '正常', sec: 11 },
  { label: '快速', sec: 7 }
]

const percent = (value: number): string => `${Math.round(value * 100)}%`

/** 取色面板的标题；放在 ColorPicker 里才能拿到拖动中的实时 hex */
function CustomColorHeader({ onDone }: { onDone: () => void }): React.JSX.Element {
  const { hex } = useColorPicker()
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm">自定义颜色</span>
      <div className="flex items-center gap-2">
        <span className="font-mono text-xs uppercase text-muted-foreground">{hex}</span>
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={onDone}>
          完成
        </Button>
      </div>
    </div>
  )
}
const isPresetSpeedValue = (value: number): boolean => SPEED_PRESETS.some((item) => item.sec === value)
/** 分段控件的值是字符串；精调出来的非预设值落不进任何一格 */
const SPEED_OPTIONS = SPEED_PRESETS.map((item) => ({ value: String(item.sec), label: item.label }))

function StylePreview({ config, style }: { config: Config; style: Config['danmaku'] }): React.JSX.Element {
  const card = style.form === 'card'
  const accent = themeAccent(config.theme, config.danmakuColor)
  const text = '起来喝口水吧'
  const fontSize = `${(card || style.capsule ? 15 : 30) * style.fontScale}px`
  const sampleStyle = { '--dm-accent': accent, fontSize, opacity: style.opacity } as React.CSSProperties
  const corner = style.cardCorner
  return (
    <div
      role="img"
      aria-label="当前提醒样式预览"
      className={cn(
        'dm-sample flex h-28 overflow-hidden rounded-md border border-border p-2.5',
        config.danmakuFollowTheme && 'dm-follow-theme',
        card ? (corner.startsWith('bottom') ? 'items-end' : 'items-start') : 'items-center',
        card ? (corner.endsWith('right') ? 'justify-end' : 'justify-start') : 'justify-center'
      )}
    >
      {card ? (
        <article className="danmaku dm-card" style={{ ...sampleStyle, width: 'min(240px, 100%)' }}>
          <header className="dm-card-head"><Droplets />喝水<time>10:30</time></header>
          <p className="dm-card-body">{text}</p>
        </article>
      ) : (
        <div
          key={config.speedSeconds}
          className="dm-sample-motion"
          style={{ animationDuration: `${config.speedSeconds / 8}s` }}
        >
          {style.capsule ? (
            <span className="danmaku danmaku-capsule" style={sampleStyle}>
              <Droplets /><span className="danmaku-copy">{text}</span><time>10:30</time>
            </span>
          ) : (
            <span
              className={cn('danmaku', !style.stroke && 'danmaku-nostroke')}
              style={{ ...sampleStyle, color: config.theme === 'custom' ? accent : undefined }}
            >
              {text}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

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
  actions,
  focusSetting
}: {
  config: Config
  displays: DisplayInfo[] | null
  /** 读显示器列表失败：不能显示成「只有一块屏」或空白 */
  displaysFailed: boolean
  onRetryDisplays: () => void
  actions: SettingsActions
  /** 从设置搜索跳过来时，自动切到目标设置所在的分段 */
  focusSetting?: string | null
}): React.JSX.Element {
  const [tab, setTab] = useState<DanmakuTab>('style')
  const [tuneOpen, setTuneOpen] = useState(false)
  const [colorOpen, setColorOpen] = useState(false)
  const [draft, setDraft] = useState<Partial<Config['danmaku']>>({})
  const d = config.danmaku
  const isPresetSpeed = isPresetSpeedValue(config.speedSeconds)
  const showTune = tuneOpen || !isPresetSpeed
  const isCard = config.danmaku.form === 'card'

  useEffect(() => {
    if (!focusSetting) return
    if (SCREEN_LABELS.has(focusSetting)) setTab('screen')
    else if (INTERACTION_LABELS.has(focusSetting)) setTab('interaction')
    else setTab('style')
  }, [focusSetting])

  useEffect(() => {
    if (config.theme !== 'custom') setColorOpen(false)
  }, [config.theme])

  return (
    <>
      <PageActions>
        <Button size="sm" variant="secondary" disabled={actions.testingReminder} onClick={() => void actions.testReminder()}>
          {actions.testingReminder ? '发送中…' : '桌面预览'}
        </Button>
      </PageActions>
      <SegmentedControl
        label="弹幕设置分类"
        value={tab}
        options={TAB_OPTIONS}
        onValueChange={(next) => setTab(next as DanmakuTab)}
        className="mb-4"
      />
      {tab === 'style' && (
      <>
      <SettingsGroup icon={<MessageSquareText />} title="弹幕样式" hint="以下样式作用于普通提醒，强提醒固定在右下角">
        <div className="pt-3">
          <StylePreview config={config} style={{ ...d, ...draft }} />
        </div>
        <SettingsRow label="呈现形态">
          <SegmentedControl
            label="呈现形态"
            value={config.danmaku.form}
            options={FORM_OPTIONS}
            onValueChange={(next) =>
              void actions.patch({ danmaku: { ...config.danmaku, form: next as Config['danmaku']['form'] } })
            }
          />
        </SettingsRow>
      </SettingsGroup>

      {isCard ? (
        <SettingsGroup icon={<StickyNote />} title="角落卡片">
        <SettingsRow label="停靠角落">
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
        <SettingsRow label="悬浮时长">
          <DebouncedSlider
            className="w-[208px]"
            value={config.danmaku.cardSeconds}
            min={3}
            max={120}
            step={1}
            format={(v) => `${Math.round(v)} 秒`}
            onCommit={(v) => void actions.patch({ danmaku: { ...config.danmaku, cardSeconds: Math.round(v) } })}
          />
        </SettingsRow>
        </SettingsGroup>
      ) : (
        <SettingsGroup icon={<MessageSquareText />} title="飘行弹幕">
    <SettingsRow label="弹幕配色">
      <ColorPicker
        defaultValue={config.danmakuColor}
        onValueCommit={(hex) => void actions.patch({ danmakuColor: hex })}
        alpha={false}
        aria-label="自定义弹幕颜色"
        className="max-w-none"
        open={colorOpen}
        onOpenChange={setColorOpen}
      >
        <div className="flex items-center justify-end gap-2">
          <SegmentedControl
            label="弹幕配色"
            value={config.theme}
            options={THEME_OPTIONS}
            onValueChange={(next) => void actions.patch({ theme: next as Config['theme'] })}
          />
          {config.theme === 'custom' && (
            <ColorPickerTrigger
              className="h-8 w-8 justify-center rounded-md p-0"
              title="选择自定义颜色"
              aria-label="选择自定义颜色"
            >
              <span className="sr-only">选择自定义颜色</span>
            </ColorPickerTrigger>
          )}
        </div>
        {config.theme === 'custom' && (
          <ColorPickerContent align="start" aria-label="选择自定义颜色" className="w-80">
            <CustomColorHeader onDone={() => setColorOpen(false)} />
            <ColorPickerArea label="饱和度与亮度" />
            <ColorPickerHue label="色相" />
            <div className="flex items-start gap-2">
              <ColorPickerHexInput aria-label="十六进制颜色" />
              <ColorPickerSwatch />
            </div>
            <ColorPickerPresets aria-label="预设颜色" className="justify-between px-0.5 pt-1">
              {COLOR_PRESETS.map((preset) => (
                <ColorPickerPreset key={preset.value} value={preset.value} label={preset.label} />
              ))}
            </ColorPickerPresets>
          </ColorPickerContent>
        )}
      </ColorPicker>
    </SettingsRow>
    <SettingsRow
      label="飘过速度"
      hint={`${config.speedSeconds.toFixed(1)} 秒穿过屏幕`}
    >
      <SegmentedControl
        label="飘过速度"
        value={String(config.speedSeconds)}
        options={SPEED_OPTIONS}
        onValueChange={(v) => {
          setTuneOpen(false)
          void actions.patch({ speedSeconds: Number(v) })
        }}
      />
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
          className="w-[208px]"
          value={config.speedSeconds}
          min={3}
          max={30}
          step={0.5}
          format={(v) => `${v.toFixed(1)}s`}
          onCommit={(v) => void actions.patch({ speedSeconds: v })}
        />
      </SettingsRow>
    </Disclosure>
    <SettingsRow label="文字描边" hint="仅裸文字模式生效，浅色壁纸下更清晰">
      <SettingsSwitch checked={d.stroke} onCheckedChange={(v) => void actions.patch({ danmaku: { ...d, stroke: v } })} />
    </SettingsRow>
    <SettingsRow label="半透明胶囊" hint="关闭后只显示纯文字">
      <SettingsSwitch checked={d.capsule} onCheckedChange={(v) => void actions.patch({ danmaku: { ...d, capsule: v } })} />
    </SettingsRow>
        </SettingsGroup>
      )}

      <SettingsGroup icon={<Palette />} title="通用外观">
        <SettingsRow label="不透明度">
          <DebouncedSlider
            className="w-[208px]"
            value={d.opacity}
            onDraft={(value) => setDraft(value === null ? {} : { opacity: value })}
            min={0.3}
            max={1}
            step={0.05}
            format={percent}
            onCommit={(v) => void actions.patch({ danmaku: { ...d, opacity: v } })}
          />
        </SettingsRow>
        <SettingsRow label="字号缩放">
          <DebouncedSlider
            className="w-[208px]"
            value={d.fontScale}
            onDraft={(value) => setDraft(value === null ? {} : { fontScale: value })}
            min={0.8}
            max={1.6}
            step={0.05}
            format={(v) => `×${v.toFixed(2)}`}
            onCommit={(v) => void actions.patch({ danmaku: { ...d, fontScale: v } })}
          />
        </SettingsRow>
        <SettingsRow
          label="弹幕外观跟随主题"
          hint="关闭时固定深底白字，开启后随明暗主题切换"
          help="开启后胶囊、角落卡片和裸文字会随系统明暗主题自动调整；自定义弹幕颜色不会自动反转，亮色主题下建议选深一点的颜色。"
        >
          <SettingsSwitch checked={config.danmakuFollowTheme} onCheckedChange={(v) => void actions.patch({ danmakuFollowTheme: v })} />
        </SettingsRow>
      </SettingsGroup>
      </>
      )}
      {tab === 'screen' && (
      <SettingsGroup icon={<Monitor />} title="区域与屏幕">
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
        {/* 卡片形态的位置由「停靠角落」决定，垂直区域只作用于飘行；
            但入口不隐藏，只在说明里点出来，免得以为功能没了 */}
        <SettingsRow label="显示区域" hint={isCard ? '仅「飘行弹幕」形态生效' : '拖动下方示意屏手柄可自由调整'}>
          <SegmentedControl
            label="显示区域"
            value={config.danmakuZone}
            options={ZONE_OPTIONS}
            onValueChange={(v) => void actions.patch({ danmakuZone: v as Config['danmakuZone'] })}
          />
        </SettingsRow>
        {/* 示意图常驻：选预设时高亮跟着变，直接拖手柄就切到自定义 */}
        <div className="py-4">
          <ZonePicker
            start={zoneBand(config).start}
            end={zoneBand(config).end}
            onChange={(s, e) => void actions.patch({ danmakuZone: 'custom', zoneStart: s, zoneEnd: e })}
          />
        </div>
      </SettingsGroup>

      )}
      {tab === 'interaction' && (
      <SettingsGroup icon={<MousePointerClick />} title="交互与提醒">
        <SettingsRow label="悬停操作" hint="鼠标移入时暂停飘动，显示完成 / 延迟 / 忽略">
          <SettingsSwitch checked={config.hoverInteraction} onCheckedChange={(v) => void actions.patch({ hoverInteraction: v })} />
        </SettingsRow>
        {config.hoverInteraction && (
          <SettingsRow label="悬停操作形式" hint="原地展开嵌在弹幕内，胶囊条浮在光标旁">
            <SegmentedControl
              label="悬停操作形式"
              value={config.hoverActionStyle}
              options={HOVER_ACTION_OPTIONS}
              onValueChange={(next) => void actions.patch({ hoverActionStyle: next as Config['hoverActionStyle'] })}
            />
          </SettingsRow>
        )}
        <SettingsRow label="默认稍后时长" hint="一键点「稍后」时的默认延迟，展开菜单仍可任选其他时长或今日不再提醒">
          <SegmentedControl
            label="默认稍后时长"
            value={String(config.snoozeMinutes ?? 5) as '5' | '15' | '30' | '60'}
            options={SNOOZE_MINUTES_OPTIONS}
            onValueChange={(next) => void actions.patch({ snoozeMinutes: Number(next) })}
          />
        </SettingsRow>
        <SettingsRow label="逐级升级" hint="同一提醒连续贪睡后自动放大变慢">
          <SettingsSwitch checked={config.escalateEnabled} onCheckedChange={(v) => void actions.patch({ escalateEnabled: v })} />
        </SettingsRow>
        <SettingsRow label="节日祝福" hint="当天首次提醒时附加节日问候">
          <SettingsSwitch checked={config.festivalEnabled} onCheckedChange={(v) => void actions.patch({ festivalEnabled: v })} />
        </SettingsRow>
      </SettingsGroup>
      )}
    </>
  )
}
