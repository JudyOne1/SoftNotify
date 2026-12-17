import { describe, expect, it } from 'vitest'
import { buildTrayCheckinRows, summarizeGoals } from '@shared/goals-core'
import type { ReminderItem, ScheduleItem } from '@shared/types'

function reminder(partial: Partial<ReminderItem> & { id: string; name: string }): ReminderItem {
  return {
    enabled: true,
    intervalSeconds: 3600,
    texts: ['test'],
    ...partial
  }
}

function schedule(partial: Partial<ScheduleItem> & { id: string; name: string }): ScheduleItem {
  return {
    enabled: true,
    time: '18:00',
    weekdays: [1, 2, 3, 4, 5],
    texts: ['test'],
    ignoreQuiet: false,
    ...partial
  }
}

describe('summarizeGoals', () => {
  it('computes progress identically to GoalsSection (capped totalDone / totalGoal)', () => {
    const config = {
      reminders: [
        reminder({ id: 'water', name: '喝水', dailyGoal: 6 }),
        reminder({ id: 'kegel', name: '提肛练习', dailyGoal: 3 }),
        reminder({ id: 'disabled', name: '护眼', enabled: false, dailyGoal: 8 })
      ],
      schedules: [
        schedule({ id: 'off', name: '下班打卡' }) // 无 dailyGoal，不计入今日目标进度
      ]
    }

    // 仅提肛达标（3/3），喝水 0/6，下班打卡 17 次 -> 总进度应为 3/9 = 33%，而非 1/2 = 50%
    const partial = summarizeGoals(config, { kegel: 3, off: 17 })
    expect(partial.totalGoal).toBe(9)
    expect(partial.totalDone).toBe(3)
    expect(partial.percent).toBe(33)
    expect(partial.goalItems).toBe(2)
    expect(partial.goalsCompleted).toBe(1)
    expect(partial.allDone).toBe(false)

    // 超额打卡不溢出总目标：喝水 7/6、提肛 6/3 -> 封顶 9/9 = 100%
    const overflow = summarizeGoals(config, { water: 7, kegel: 6, off: 17 })
    expect(overflow.totalDone).toBe(9)
    expect(overflow.percent).toBe(100)
    expect(overflow.goalsCompleted).toBe(2)
    expect(overflow.allDone).toBe(true)
  })

  it('handles empty goals cleanly', () => {
    const summary = summarizeGoals({ reminders: [], schedules: [] }, {})
    expect(summary.totalGoal).toBe(0)
    expect(summary.totalDone).toBe(0)
    expect(summary.percent).toBe(0)
    expect(summary.allDone).toBe(false)
  })
})

describe('buildTrayCheckinRows', () => {
  it('caps dailyGoal items at dailyGoal and daily schedules without dailyGoal at 1', () => {
    const config = {
      reminders: [
        reminder({ id: 'water', name: '喝水', dailyGoal: 6 }),
        reminder({ id: 'kegel', name: '提肛练习', dailyGoal: 3 }),
        reminder({ id: 'no-goal', name: '无目标间隔提醒' })
      ],
      schedules: [
        schedule({ id: 'off', name: '下班打卡', time: '18:00' })
      ]
    }

    const before = buildTrayCheckinRows(config, { water: 2, kegel: 3, off: 0 })
    // 无每日目标的间隔提醒不混入打卡列表
    expect(before.map((r) => r.id)).toEqual(['water', 'kegel', 'off'])

    const water = before.find((r) => r.id === 'water')!
    expect(water.hasDailyGoal).toBe(true)
    expect(water.dailyCap).toBe(6)
    expect(water.reached).toBe(false)
    expect(water.percent).toBe(33)

    const kegel = before.find((r) => r.id === 'kegel')!
    expect(kegel.reached).toBe(true)
    expect(kegel.percent).toBe(100)

    const offBefore = before.find((r) => r.id === 'off')!
    expect(offBefore.hasDailyGoal).toBe(false)
    expect(offBefore.dailyCap).toBe(1)
    expect(offBefore.scheduleTime).toBe('18:00')
    expect(offBefore.reached).toBe(false)

    // 下班打卡点 1 次即 reached=true，无法继续无限点击
    const after = buildTrayCheckinRows(config, { water: 2, kegel: 3, off: 1 })
    const offAfter = after.find((r) => r.id === 'off')!
    expect(offAfter.reached).toBe(true)
    expect(offAfter.percent).toBe(100)
  })
})
