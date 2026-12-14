import { describe, expect, it } from 'vitest'
import { nextReminderBlock } from '../src/renderer/lib/status'

describe('nextReminderBlock', () => {
  it('running / empty 不压住下一条提醒', () => {
    expect(nextReminderBlock('running').blocked).toBe(false)
    expect(nextReminderBlock('empty').blocked).toBe(false)
    expect(nextReminderBlock('break').blocked).toBe(false)
    expect(nextReminderBlock('quiet', true).blocked).toBe(false)
    expect(nextReminderBlock(undefined).blocked).toBe(false)
  })

  it('暂停、安静、专注、会议、全屏都压住提醒', () => {
    const kinds = ['paused', 'quiet', 'focus', 'meeting', 'fullscreen'] as const
    for (const kind of kinds) expect(nextReminderBlock(kind).blocked).toBe(true)
  })

  it('给出适合放在副文案里的短标签', () => {
    expect(nextReminderBlock('paused')).toMatchObject({ label: '暂停中' })
    expect(nextReminderBlock('quiet')).toMatchObject({ label: '安静时段' })
    expect(nextReminderBlock('focus')).toMatchObject({ label: '专注中' })
    expect(nextReminderBlock('meeting')).toMatchObject({ label: '会议免打扰' })
    expect(nextReminderBlock('fullscreen')).toMatchObject({ label: '全屏免打扰' })
  })
})
