import { describe, expect, it } from 'vitest'
import type { Profile, ReminderItem, ScheduleItem } from '../src/shared/types'
import { describeDelta, profileDelta, toRefs } from '../src/renderer/lib/profile'

const reminder = (id: string, name: string, enabled: boolean): ReminderItem => ({
  id,
  name,
  enabled,
  intervalSeconds: 1800,
  texts: []
})

const schedule = (id: string, name: string, enabled: boolean): ScheduleItem => ({
  id,
  name,
  enabled,
  time: '09:00',
  weekdays: [],
  texts: [],
  ignoreQuiet: false
})

const profile = (id: string, itemIds: string[]): Profile => ({ id, name: id, itemIds })

const refs = toRefs(
  [reminder('water', '喝水', true), reminder('eyes', '护眼', false)],
  [schedule('sleep', '该睡觉啦', true), schedule('off', '下班打卡', true)]
)

describe('toRefs', () => {
  it('成员 key 带 r:/s: 前缀，与 Profile.itemIds 的存储格式一致', () => {
    expect(refs.map((item) => item.key)).toEqual(['r:water', 'r:eyes', 's:sleep', 's:off'])
  })

  it('间隔提醒与定时日程不会因 id 相同而互相串台', () => {
    const clash = toRefs([reminder('a', '提醒', true)], [schedule('a', '日程', false)])
    expect(clash.map((item) => item.key)).toEqual(['r:a', 's:a'])
    expect(profileDelta(clash, ['r:a']).disable).toEqual([])
  })
})

describe('profileDelta', () => {
  it('成员里未启用的算作启用，成员之外已启用的算作停用', () => {
    const delta = profileDelta(refs, ['r:water', 'r:eyes', 's:off'])
    expect(delta.enable.map((item) => item.name)).toEqual(['护眼'])
    expect(delta.disable.map((item) => item.name)).toEqual(['该睡觉啦'])
  })

  it('当前状态已与模式一致时两个列表都为空', () => {
    const delta = profileDelta(refs, ['r:water', 's:sleep', 's:off'])
    expect(delta.enable).toEqual([])
    expect(delta.disable).toEqual([])
  })

  it('空模式意味着停用全部已启用项', () => {
    const delta = profileDelta(refs, [])
    expect(delta.enable).toEqual([])
    expect(delta.disable.map((item) => item.name)).toEqual(['喝水', '该睡觉啦', '下班打卡'])
  })

  it('模式里指向已删除条目的引用被忽略', () => {
    const delta = profileDelta(refs, ['r:water', 'r:ghost', 's:gone'])
    expect(delta.disable.map((item) => item.name)).toEqual(['该睡觉啦', '下班打卡'])
  })
})

describe('describeDelta', () => {
  it('同时有启用和停用时两项都报', () => {
    expect(describeDelta(refs, profile('p', ['r:eyes', 's:off']))).toBe('启用 1 项、停用 2 项')
  })

  it('只需停用（成员都已启用）时不报启用', () => {
    // 当前已启用：喝水 / 该睡觉啦 / 下班打卡；模式只留前两项
    expect(describeDelta(refs, profile('p', ['r:water', 's:sleep']))).toBe('停用 1 项')
  })

  it('成员含未启用项时同时报启用与停用', () => {
    expect(describeDelta(refs, profile('p', ['r:water', 'r:eyes', 's:off']))).toBe('启用 1 项、停用 1 项')
  })

  it('无变化时明确说明不会改动任何提醒', () => {
    expect(describeDelta(refs, profile('p', ['r:water', 's:sleep', 's:off']))).toBe('当前状态已与模式一致')
  })
})
