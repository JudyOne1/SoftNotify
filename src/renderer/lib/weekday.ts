/** 星期几的选取与说法：定时日程和「模式定时切换」共用同一套，避免两处措辞各写一遍 */
export const WEEKDAYS = [
  { value: 1, label: '一' },
  { value: 2, label: '二' },
  { value: 3, label: '三' },
  { value: 4, label: '四' },
  { value: 5, label: '五' },
  { value: 6, label: '六' },
  { value: 0, label: '日' }
]

export function describeRepeat(weekdays: number[]): string {
  if (weekdays.length === 0 || weekdays.length === 7) return '每天'
  const workdays = [1, 2, 3, 4, 5]
  if (workdays.every((day) => weekdays.includes(day)) && weekdays.length === workdays.length) return '工作日'
  const ordered = WEEKDAYS.filter((weekday) => weekdays.includes(weekday.value)).map((weekday) => weekday.label)
  return `周${ordered.join('、')}`
}
