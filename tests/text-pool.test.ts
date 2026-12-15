import { describe, expect, it } from 'vitest'
import { addTextsToPool, cleanTextPool, replaceTextInPool, removeTextFromPool, TEXT_POOL_MAX_LENGTH } from '../src/shared/text-pool'
import {
  NIGHT_REMINDER_TEXTS,
  NIGHT_TEXT_PRESETS,
  REMINDER_TEXT_PRESETS,
  SCHEDULE_PRESETS,
  SCHEDULE_TEXT_PRESETS
} from '../src/shared/templates'

describe('文案池工具', () => {
  it('去空白、截断 100 字、按顺序去重并限制条数', () => {
    const long = '字'.repeat(120)
    expect(cleanTextPool([' a ', 'b', 'a', '   ', long, 'c'], 4)).toEqual([
      'a', 'b', '字'.repeat(TEXT_POOL_MAX_LENGTH), 'c'
    ])
    expect(cleanTextPool(['a', 'b', 'c'], 2)).toEqual(['a', 'b'])
  })

  it('添加文案跳过重复并尊重上限', () => {
    expect(addTextsToPool(['a'], ['b', 'a', ' c '], 5)).toEqual(['a', 'b', 'c'])
    expect(addTextsToPool(['a', 'b'], ['c', 'd'], 3)).toEqual(['a', 'b', 'c'])
  })

  it('替换与删除保持顺序；改成重复项时去重', () => {
    expect(replaceTextInPool(['a', 'b', 'c'], 1, ' B ', 5)).toEqual(['a', 'B', 'c'])
    expect(replaceTextInPool(['a', 'b', 'c'], 2, 'a', 5)).toEqual(['a', 'b'])
    expect(replaceTextInPool(['a'], 9, 'x', 5)).toEqual(['a'])
    expect(removeTextFromPool(['a', 'b', 'c'], 1)).toEqual(['a', 'c'])
  })
})

describe('预制文案分组', () => {
  it('间隔提醒分组包含通用、久坐、休息与各预设', () => {
    const ids = REMINDER_TEXT_PRESETS.map((group) => group.id)
    expect(ids).toEqual(expect.arrayContaining(['general', 'posture', 'rest', '喝水', '护眼', '拉伸', '提肛练习']))
    for (const group of REMINDER_TEXT_PRESETS) {
      expect(group.label.length).toBeGreaterThan(0)
      expect(group.texts.length).toBeGreaterThan(0)
      expect(new Set(group.texts).size).toBe(group.texts.length)
    }
  })

  it('日程分组包含通用与全部日程预设，并带夜间分组', () => {
    const ids = SCHEDULE_TEXT_PRESETS.map((group) => group.id)
    expect(ids).toEqual(expect.arrayContaining(['general', 'night', ...SCHEDULE_PRESETS.map((preset) => preset.name)]))
  })

  it('夜间分组以夜间文案置顶', () => {
    expect(NIGHT_TEXT_PRESETS[0].texts).toEqual(NIGHT_REMINDER_TEXTS)
    expect(NIGHT_TEXT_PRESETS.some((group) => group.label === '该睡觉啦')).toBe(true)
  })
})
