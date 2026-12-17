import type { Config } from './types'

export interface GoalProgressItem {
  id: string
  name: string
  goal: number
  done: number
  reached: boolean
  source: 'reminder' | 'schedule'
}

export interface GoalSummary {
  items: GoalProgressItem[]
  totalGoal: number
  totalDone: number
  /** 0..1 比例，供环形进度使用 */
  ratio: number
  /** 0..100 整数百分比，与目标页保持同一口径 */
  percent: number
  goalItems: number
  goalsCompleted: number
  allDone: boolean
}

export interface TrayCheckinRow {
  id: string
  name: string
  source: 'reminder' | 'schedule'
  /** 定时日程的触发时间（如 "18:00"），仅定时日程携带 */
  scheduleTime?: string
  /** 每日上限：设了每日目标按目标算；未设目标的定时日程每天仅触发一次，按 1 次算 */
  dailyCap: number
  /** 是否显式设置了每日目标（计入「今日目标」环形进度） */
  hasDailyGoal: boolean
  count: number
  reached: boolean
  /** 0..100 进度条宽度 */
  percent: number
}

/**
 * 统一计算今日目标进度：主窗口「目标页」与菜单栏「今日目标」共用此口径，
 * 确保环形百分比、已完成次数与达标项数完全一致。
 */
export function summarizeGoals(
  config: Pick<Config, 'reminders' | 'schedules'>,
  todayByItem: Record<string, number>
): GoalSummary {
  const items: GoalProgressItem[] = [
    ...config.reminders.flatMap((item) => {
      const goal = item.dailyGoal ?? 0
      if (!item.enabled || goal <= 0) return []
      const done = todayByItem[item.id] ?? 0
      return [{ id: item.id, name: item.name, goal, done, reached: done >= goal, source: 'reminder' as const }]
    }),
    ...config.schedules.flatMap((item) => {
      const goal = item.dailyGoal ?? 0
      if (!item.enabled || goal <= 0) return []
      const done = todayByItem[item.id] ?? 0
      return [{ id: item.id, name: item.name, goal, done, reached: done >= goal, source: 'schedule' as const }]
    })
  ]

  const totalGoal = items.reduce((sum, item) => sum + item.goal, 0)
  const totalDone = items.reduce((sum, item) => sum + Math.min(item.goal, item.done), 0)
  const ratio = totalGoal > 0 ? Math.min(1, totalDone / totalGoal) : 0
  const percent = Math.round(ratio * 100)
  const goalsCompleted = items.filter((item) => item.reached).length

  return {
    items,
    totalGoal,
    totalDone,
    ratio,
    percent,
    goalItems: items.length,
    goalsCompleted,
    allDone: items.length > 0 && goalsCompleted >= items.length
  }
}

/**
 * 构建菜单栏「打卡」列表：
 * - 设了每日目标的提醒/日程：按 dailyGoal 计进度，达标后锁定不可无限点击；
 * - 未设每日目标的定时日程（如每天一次的「下班打卡」）：天然一日一次，按 1 次上限锁定；
 * - 未设每日目标的间隔提醒不混入目标打卡列表（避免无上限误点）。
 * 排序：设了每日目标的未达标项在前，其次未打卡定时日程，已达标/已打卡排在后面。
 */
export function buildTrayCheckinRows(
  config: Pick<Config, 'reminders' | 'schedules'>,
  todayByItem: Record<string, number>
): TrayCheckinRow[] {
  const rows: TrayCheckinRow[] = []

  for (const item of config.reminders) {
    const goal = item.dailyGoal ?? 0
    if (!item.enabled || goal <= 0) continue
    const count = todayByItem[item.id] ?? 0
    rows.push({
      id: item.id,
      name: item.name,
      source: 'reminder',
      dailyCap: goal,
      hasDailyGoal: true,
      count,
      reached: count >= goal,
      percent: Math.min(100, Math.round((count / goal) * 100))
    })
  }

  for (const item of config.schedules) {
    if (!item.enabled) continue
    const goal = item.dailyGoal ?? 0
    const hasDailyGoal = goal > 0
    const dailyCap = hasDailyGoal ? goal : 1
    const count = todayByItem[item.id] ?? 0
    rows.push({
      id: item.id,
      name: item.name,
      source: 'schedule',
      scheduleTime: item.time,
      dailyCap,
      hasDailyGoal,
      count,
      reached: count >= dailyCap,
      percent: Math.min(100, Math.round((count / dailyCap) * 100))
    })
  }

  return rows.sort((a, b) => {
    if (a.hasDailyGoal !== b.hasDailyGoal) return a.hasDailyGoal ? -1 : 1
    if (a.reached !== b.reached) return a.reached ? 1 : -1
    return 0
  })
}
