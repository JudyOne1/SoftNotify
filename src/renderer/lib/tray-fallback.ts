export interface TrayHistoryEntryLike {
  at: number
  result?: 'overlay' | 'system' | 'overlay+system' | 'direct' | string
}

export interface TodayFallbacks {
  count: number
  latestAt: number
}

/** result 为 system 才代表弹幕没送达、后端改走了系统通知；direct 是直达消息，不是失败 */
export function todayFallbacks(entries: TrayHistoryEntryLike[], now = Date.now()): TodayFallbacks {
  const day = new Date(now)
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime()
  let count = 0
  let latestAt = 0
  for (const entry of entries) {
    if (entry.result !== 'system') continue
    if (entry.at < start || entry.at >= end) continue
    count += 1
    latestAt = Math.max(latestAt, entry.at)
  }
  return { count, latestAt }
}
