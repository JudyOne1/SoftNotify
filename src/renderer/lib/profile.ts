import type { Profile, ReminderItem, ScheduleItem } from '@shared/types'
import { reminderKey, scheduleKey } from '@shared/profile-core'

export interface ProfileItemRef {
  key: string
  name: string
  enabled: boolean
}

export function toRefs(reminders: ReminderItem[], schedules: ScheduleItem[]): ProfileItemRef[] {
  return [
    ...reminders.map((item) => ({ key: reminderKey(item.id), name: item.name, enabled: item.enabled })),
    ...schedules.map((item) => ({ key: scheduleKey(item.id), name: item.name, enabled: item.enabled }))
  ]
}

/** 模式成员里仍然存在的引用；删除提醒/日程后 itemIds 会留下失效 id，计数必须走这里 */
export function validMemberIds(refs: readonly { key: string }[], itemIds: string[]): string[] {
  const keys = new Set(refs.map((item) => item.key))
  return itemIds.filter((id) => keys.has(id))
}

export function memberCount(refs: readonly { key: string }[], itemIds: string[]): number {
  return validMemberIds(refs, itemIds).length
}

/** 切到这个模式之后会怎样：谁继续响、谁因为不在模式里而停响、谁在模式里但自己关着 */
export function profilePreview(refs: ProfileItemRef[], itemIds: string[]) {
  const wanted = new Set(itemIds)
  return {
    keeps: refs.filter((item) => item.enabled && wanted.has(item.key)),
    mutes: refs.filter((item) => item.enabled && !wanted.has(item.key)),
    silent: refs.filter((item) => !item.enabled && wanted.has(item.key))
  }
}

export function describeProfile(refs: ProfileItemRef[], profile: Profile): string {
  const { keeps, silent } = profilePreview(refs, profile.itemIds)
  return silent.length > 0
    ? `现在响 ${keeps.length} 项 · 另有 ${silent.length} 项你自己关着`
    : `现在响 ${keeps.length} 项`
}
