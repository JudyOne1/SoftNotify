export const REMINDER_TEMPLATES = [
  '该喝水啦，起来接杯水吧',
  '喝口水，顺便活动一下肩颈',
  '补充水分的时间到了',
  '休息一下眼睛，喝口水吧',
  '忙了一阵了，喝口水歇一歇',
  '起来走两步，顺便喝杯水',
  '水是身体的燃料，现在加个油',
  '抬头远眺二十秒，再喝一口水'
]

/** 设置界面「添加提醒」的预设模板；dailyGoal 让新建的提醒一进来就有进度可看 */
export const REMINDER_PRESETS: Array<{ name: string; intervalMinutes: number; texts: string[]; dailyGoal: number }> = [
  {
    name: '喝水',
    intervalMinutes: 60,
    dailyGoal: 6,
    texts: REMINDER_TEMPLATES
  },
  {
    name: '护眼',
    intervalMinutes: 30,
    dailyGoal: 8,
    texts: [
      '看看远处，让眼睛歇二十秒',
      '眨眨眼，转转眼球，放松一下',
      '离开屏幕片刻，眺望窗外吧',
      '20-20-20：看 20 英尺外 20 秒'
    ]
  },
  {
    name: '拉伸',
    intervalMinutes: 90,
    dailyGoal: 4,
    texts: [
      '起来伸个懒腰，活动活动筋骨',
      '转转脖子耸耸肩，别让肩膀僵住',
      '站起来走两步，顺便拉伸一下',
      '久坐伤腰，起来扭一扭吧'
    ]
  },
  {
    name: '提肛练习',
    intervalMinutes: 180,
    dailyGoal: 3,
    texts: ['该做一组了，收紧 3 秒、放松 3 秒，共 10 次', '久坐之后练一组，别憋气', '一组静力练习，约 1 分钟']
  }
]

/**
 * 提肛预设的判定：这个预设要用节奏卡，而 REMINDER_PRESETS 的条目类型是固定四个键，
 * 所以不往预设里塞 kegel 字段，改由新建提醒的地方按名称补 `kegel: true`。
 */
export function isKegelPreset(name: string): boolean {
  return name.trim() === '提肛练习'
}

/** 编辑器里的内置文案帮助：同名预设优先，否则用通用提醒文案 */
export function builtinTextsForReminder(name: string): { label: string; texts: string[] } {
  const preset = REMINDER_PRESETS.find((item) => item.name === name.trim())
  return preset
    ? { label: preset.name, texts: preset.texts }
    : { label: '通用', texts: REMINDER_TEMPLATES }
}

/** 设置界面「添加定时日程」的预设模板 */
export const SCHEDULE_PRESETS: Array<{
  name: string
  time: string
  weekdays: number[]
  texts: string[]
  ignoreQuiet?: boolean
}> = [
  {
    name: '该睡觉啦',
    time: '23:00',
    weekdays: [0, 1, 2, 3, 4, 5, 6],
    texts: ['夜深了，该睡觉啦', '放下手机和电脑，早点休息吧', '晚安，明天见'],
    ignoreQuiet: true
  },
  {
    name: '午休一下',
    time: '12:30',
    weekdays: [1, 2, 3, 4, 5],
    texts: ['午休时间到，闭眼歇一会儿', '吃个午饭，休息一下吧']
  },
  {
    name: '下班打卡',
    time: '18:00',
    weekdays: [1, 2, 3, 4, 5],
    texts: ['到点了，收拾收拾下班吧', '今天辛苦啦，下班愉快']
  }
]

/** 紧凑通用的提醒文案池：不绑定具体提醒类别 */
export const GENERAL_REMINDER_TEXTS = [
  '到点了，停下来看一眼吧',
  '起来活动一下，别一直坐着',
  '忙了一阵了，给自己几分钟喘口气',
  '抬起头，看看远处休息一下吧',
  '时间到了，记得完成手头这件事',
  '该歇一歇了，活动一下肩颈吧'
]

/** 久坐 / 活动类提醒的预制文案 */
export const POSTURE_REMINDER_TEXTS = [
  '坐得有点久了，起来走两步吧',
  '把背挺直，肩膀放松一点',
  '站起来接杯水，顺便活动一下',
  '椅子上坐太久了，拉伸一下腰背吧'
]

/** 休息类提醒的预制文案 */
export const REST_REMINDER_TEXTS = [
  '忙了一阵了，闭上眼睛休息两分钟',
  '停下来做几次深呼吸，放松一下',
  '休息时间到，让大脑放空一会儿',
  '给自己倒杯水，稍微歇一歇吧'
]

/** 夜间 / 晚间提醒的预制文案 */
export const NIGHT_REMINDER_TEXTS = [
  '时间不早了，早点放下手机休息吧',
  '夜深了，记得给自己留点睡眠时间',
  '今天辛苦了，收拾好就早点休息吧',
  '晚安，明天也要好好照顾自己',
  '夜里慢一点，别让自己太累了'
]

export interface TextPresetGroup {
  id: string
  label: string
  texts: string[]
}

/** 间隔提醒的预制文案分组（选择器里会按当前提醒名称把匹配的分组置顶） */
export const REMINDER_TEXT_PRESETS: TextPresetGroup[] = [
  { id: 'general', label: '通用提醒', texts: GENERAL_REMINDER_TEXTS },
  { id: 'posture', label: '久坐 / 活动', texts: POSTURE_REMINDER_TEXTS },
  { id: 'rest', label: '休息', texts: REST_REMINDER_TEXTS },
  ...REMINDER_PRESETS.map((preset) => ({ id: preset.name, label: preset.name, texts: preset.texts }))
]

/** 定时日程的预制文案分组 */
export const SCHEDULE_TEXT_PRESETS: TextPresetGroup[] = [
  { id: 'general', label: '通用提醒', texts: GENERAL_REMINDER_TEXTS },
  ...SCHEDULE_PRESETS.map((preset) => ({ id: preset.name, label: preset.name, texts: preset.texts })),
  { id: 'night', label: '夜间 / 晚安', texts: NIGHT_REMINDER_TEXTS }
]

/** 夜间文案字段用的预制分组 */
export const NIGHT_TEXT_PRESETS: TextPresetGroup[] = [
  { id: 'night', label: '夜间 / 晚安', texts: NIGHT_REMINDER_TEXTS },
  ...SCHEDULE_PRESETS
    .filter((preset) => preset.name === '该睡觉啦' || preset.name === '午休一下')
    .map((preset) => ({ id: preset.name, label: preset.name, texts: preset.texts }))
]

/** 逐级升级文案池：同一提醒连续贪睡后随机替换（与提醒项自身文案合并） */
export const ESCALATION_TEXTS = [
  '说好的喝水呢？',
  '上次说 5 分钟后，已经过去 15 分钟啦',
  '我一直飘着，你一直装看不见是吧',
  '别划走，就差你一个打卡',
  '再拖下去我要长在你屏幕上了'
]

/** 夜间时段（22:00-06:00）触发时优先使用 nightTexts */
export function isNightTime(now: Date = new Date()): boolean {
  const h = now.getHours()
  return h >= 22 || h < 6
}

/** 从一个提醒项取文案：按时段选自定义文案优先，否则用内置通用文案 */
export function pickText(item: { texts: string[]; nightTexts?: string[] } | null, now: Date = new Date()): string {
  if (item) {
    const pool = isNightTime(now) && item.nightTexts && item.nightTexts.length > 0 ? item.nightTexts : item.texts
    if (pool.length > 0) {
      return pool[Math.floor(Math.random() * pool.length)]
    }
  }
  return pickTemplate()
}

export function pickTemplate(): string {
  return REMINDER_TEMPLATES[Math.floor(Math.random() * REMINDER_TEMPLATES.length)]
}
