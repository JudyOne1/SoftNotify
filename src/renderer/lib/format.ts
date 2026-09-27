const pad = (n: number): string => String(n).padStart(2, '0')

function hm(at: number): string {
  const d = new Date(at)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function dayOffset(at: number, now: Date): number {
  const target = new Date(at)
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const b = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime()
  return Math.round((b - a) / 86_400_000)
}

/** 绝对时间：今天 14:08 / 明天 09:30 / 9月28日 07:00 */
export function formatClock(at: number, now: Date = new Date()): string {
  const offset = dayOffset(at, now)
  if (offset === 0) return `今天 ${hm(at)}`
  if (offset === 1) return `明天 ${hm(at)}`
  const d = new Date(at)
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm(at)}`
}

/** 列表用绝对时间：当天只给时分，跨天再补日期 */
export function formatListTime(at: number, now: Date = new Date()): string {
  return dayOffset(at, now) === 0 ? hm(at) : formatClock(at, now)
}

/** 相对时间：即将触发 / 18 分钟后 / 2 小时 5 分后 / 3 天后 */
export function formatDistance(at: number, now: number = Date.now()): string {
  const minutes = Math.ceil(Math.max(0, at - now) / 60_000)
  if (minutes < 1) return '即将触发'
  if (minutes < 60) return `${minutes} 分钟后`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours < 24) return rest ? `${hours} 小时 ${rest} 分后` : `${hours} 小时后`
  return `${Math.floor(hours / 24)} 天后`
}

/** 倒计时 MM:SS */
export function formatCountdown(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  return `${pad(Math.floor(seconds / 60))}:${pad(seconds % 60)}`
}

/** 恢复时刻：预计 15:40 恢复 */
export function formatResumeAt(at: number): string {
  return `预计 ${hm(at)} 恢复`
}

/** 当前时刻 HH:MM，供弹幕时间戳使用 */
export function formatNow(at: number = Date.now()): string {
  return hm(at)
}
