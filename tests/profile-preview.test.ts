import { describe, expect, it } from 'vitest'
import type { Profile, ReminderItem, ScheduleItem } from '../src/shared/types'
import { describeProfile, memberCount, profilePreview, toRefs, validMemberIds } from '../src/renderer/lib/profile'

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

// 喝水开着、护眼自己关着、两条日程开着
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
    expect(profilePreview(clash, ['r:a']).mutes).toEqual([])
  })
})

describe('profilePreview', () => {
  it('切模式不改任何开关，只分「继续响 / 会停响 / 本就关着」', () => {
    const preview = profilePreview(refs, ['r:water', 'r:eyes'])
    expect(preview.keeps.map((item) => item.name)).toEqual(['喝水'])
    expect(preview.mutes.map((item) => item.name)).toEqual(['该睡觉啦', '下班打卡'])
    expect(preview.silent.map((item) => item.name)).toEqual(['护眼'])
  })

  it('空模式 = 全部停响，但不写掉任何开关', () => {
    const preview = profilePreview(refs, [])
    expect(preview.keeps).toEqual([])
    expect(preview.mutes.map((item) => item.name)).toEqual(['喝水', '该睡觉啦', '下班打卡'])
  })

  it('成员里指向已删除条目的引用不影响分类', () => {
    const preview = profilePreview(refs, ['r:water', 'r:ghost', 's:gone'])
    expect(preview.keeps.map((item) => item.name)).toEqual(['喝水'])
    expect(preview.silent).toEqual([])
  })
})

describe('describeProfile', () => {
  it('报的是切过去之后会响几项', () => {
    expect(describeProfile(refs, profile('p', ['r:water', 's:sleep']))).toBe('现在响 2 项')
  })

  it('成员里有人自己关着时单独说明，免得被当成模式的问题', () => {
    expect(describeProfile(refs, profile('p', ['r:water', 'r:eyes']))).toBe('现在响 1 项 · 另有 1 项你自己关着')
  })
})

describe('memberCount / validMemberIds', () => {
  it('只数仍然存在的成员', () => {
    expect(memberCount(refs, ['r:water', 'r:ghost'])).toBe(1)
    expect(validMemberIds(refs, ['r:water', 's:gone', 'r:eyes'])).toEqual(['r:water', 'r:eyes'])
  })
})
