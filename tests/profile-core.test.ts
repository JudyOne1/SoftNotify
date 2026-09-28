import { describe, expect, it } from 'vitest'
import type { ProfileAutoRule } from '../src/shared/types'
import { itemInEffect, profileAllows, profileInEffect, reminderKey, ruleMatches, scheduleKey } from '../src/shared/profile-core'

/** 不带时区的 date-time 字面量按本地时间解析，正是规则要比较的那套时钟 */
const at = (ymd: string, hm: string): Date => new Date(`${ymd}T${hm}:00`)

const scope = (activeProfile: string | null, itemIds: string[] = ['r:water', 's:sleep']) => ({
  profiles: activeProfile === null ? [] : [{ id: activeProfile, name: '工作', itemIds }],
  activeProfile
})

const rule = (patch: Partial<ProfileAutoRule> = {}): ProfileAutoRule => ({
  id: 'a1',
  profileId: 'auto',
  weekdays: [1, 2, 3, 4, 5],
  start: '08:00',
  end: '18:00',
  ...patch
})

const autoScope = (rules: ProfileAutoRule[], enabled = true) => ({
  profiles: [
    { id: 'auto', name: '定时模式', itemIds: ['r:water'] },
    { id: 'manual', name: '手动模式', itemIds: ['s:sleep'] }
  ],
  activeProfile: 'manual',
  profileAuto: { enabled, rules }
})

describe('profileInEffect', () => {
  it('没有模式时返回 null', () => {
    expect(profileInEffect(scope(null)).profile).toBeNull()
  })

  it('activeProfile 指向已删除的模式时按「没有模式」处理，否则会静默掉全部提醒', () => {
    expect(profileInEffect({ profiles: [], activeProfile: 'gone' }).profile).toBeNull()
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
    expect(itemInEffect(scope(null), 'r:eyes', true)).toBe(true)
  })
})

describe('ruleMatches', () => {
  it('2026-09-28 是周一：区间内命中，区间外不命中', () => {
    expect(ruleMatches(rule(), at('2026-09-28', '09:00'))).toBe(true)
    expect(ruleMatches(rule(), at('2026-09-28', '07:59'))).toBe(false)
    expect(ruleMatches(rule(), at('2026-09-28', '18:00'))).toBe(false)
  })

  it('不在选中的星期几就不命中', () => {
    expect(ruleMatches(rule(), at('2026-09-27', '09:00'))).toBe(false)
  })

  it('空 weekdays = 每天', () => {
    expect(ruleMatches(rule({ weekdays: [] }), at('2026-09-27', '09:00'))).toBe(true)
  })

  it('跨零点：22:00–06:00 在深夜和凌晨都算命中', () => {
    const night = rule({ start: '22:00', end: '06:00' })
    expect(ruleMatches(night, at('2026-09-28', '23:30'))).toBe(true)
    expect(ruleMatches(night, at('2026-09-28', '03:00'))).toBe(true)
    expect(ruleMatches(night, at('2026-09-28', '12:00'))).toBe(false)
  })

  it('开始与结束相同是零长度区间，永不命中', () => {
    expect(ruleMatches(rule({ start: '09:00', end: '09:00' }), at('2026-09-28', '09:00'))).toBe(false)
  })
})

describe('profileInEffect 与定时规则', () => {
  it('命中规则时用规则里的模式，并标出来源是定时', () => {
    const s = autoScope([rule()])
    const hit = profileInEffect(s, at('2026-09-28', '09:00'))
    expect(hit.profile?.id).toBe('auto')
    expect(hit.source).toBe('auto')
    expect(hit.rule?.start).toBe('08:00')
  })

  it('没命中就回到手动选的那个', () => {
    const miss = profileInEffect(autoScope([rule()]), at('2026-09-28', '19:00'))
    expect(miss.profile?.id).toBe('manual')
    expect(miss.source).toBe('manual')
  })

  it('总开关关掉后，规则完全不参与', () => {
    const off = profileInEffect(autoScope([rule()], false), at('2026-09-28', '09:00'))
    expect(off.profile?.id).toBe('manual')
  })

  it('规则指向已删除的模式时退回手动的，而不是变成「没有模式」把一切静默', () => {
    const dangling = profileInEffect(autoScope([rule({ profileId: 'gone' })]), at('2026-09-28', '09:00'))
    expect(dangling.profile?.id).toBe('manual')
  })

  it('多条规则按顺序取第一条命中的', () => {
    const s = autoScope([rule({ id: 'a2', profileId: 'manual', weekdays: [1], start: '09:00', end: '10:00' }), rule()])
    expect(profileInEffect(s, at('2026-09-28', '09:30')).profile?.id).toBe('manual')
    expect(profileInEffect(s, at('2026-09-28', '11:00')).profile?.id).toBe('auto')
  })
})
