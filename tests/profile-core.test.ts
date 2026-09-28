import { describe, expect, it } from 'vitest'
import { effectiveProfile, itemInEffect, profileAllows, reminderKey, scheduleKey } from '../src/shared/profile-core'

const scope = (activeProfile: string | null, itemIds: string[] = ['r:water', 's:sleep']) => ({
  profiles: activeProfile === null ? [] : [{ id: activeProfile, name: '工作', itemIds }],
  activeProfile
})

describe('effectiveProfile', () => {
  it('没有模式时返回 null', () => {
    expect(effectiveProfile(scope(null))).toBeNull()
  })

  it('activeProfile 指向已删除的模式时按「没有模式」处理，否则会静默掉全部提醒', () => {
    expect(effectiveProfile({ profiles: [], activeProfile: 'gone' })).toBeNull()
  })
})

describe('profileAllows', () => {
  it('没有模式时一切都参与', () => {
    expect(profileAllows(scope(null), 'r:anything')).toBe(true)
  })

  it('成员内参与、成员外不参与', () => {
    const s = scope('p1')
    expect(profileAllows(s, reminderKey('water'))).toBe(true)
    expect(profileAllows(s, scheduleKey('sleep'))).toBe(true)
    expect(profileAllows(s, reminderKey('eyes'))).toBe(false)
  })

  it('间隔提醒与定时日程不因 id 相同而串台', () => {
    const s = scope('p1', ['r:a'])
    expect(profileAllows(s, 'r:a')).toBe(true)
    expect(profileAllows(s, 's:a')).toBe(false)
  })
})

describe('itemInEffect', () => {
  it('自己的开关仍然是最终决定权：模式内但关着 = 不响', () => {
    expect(itemInEffect(scope('p1'), 'r:water', false)).toBe(false)
  })

  it('模式不改写任何开关：不在模式内只是不参与，开关本身不动', () => {
    const s = scope('p1', ['r:water'])
    expect(itemInEffect(s, 'r:eyes', true)).toBe(false)
    expect(itemInEffect(s, 'r:water', true)).toBe(true)
  })

  it('解除模式后，所有自己开着的都恢复', () => {
    const s = scope(null)
    expect(itemInEffect(s, 'r:eyes', true)).toBe(true)
  })
})
