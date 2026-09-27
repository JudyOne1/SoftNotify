import type { Profile, ReminderItem, ScheduleItem } from '@shared/types'

export interface ProfileItemRef {
  key: string
  name: string
  enabled: boolean
}

export function toRefs(reminders: ReminderItem[], schedules: ScheduleItem[]): ProfileItemRef[] {
  return [
    ...reminders.map((item) => ({ key: `r:${item.id}`, name: item.name, enabled: item.enabled })),
    ...schedules.map((item) => ({ key: `s:${item.id}`, name: item.name, enabled: item.enabled }))
  ]
}

/** 应用模式就是把「成员之外」的条目全部停用，这里算出这一次到底会改动什么 */
export function profileDelta(refs: ProfileItemRef[], itemIds: string[]) {
  const wanted = new Set(itemIds)
  return {
    enable: refs.filter((item) => wanted.has(item.key) && !item.enabled),
    disable: refs.filter((item) => !wanted.has(item.key) && item.enabled)
  }
}

/** 模式成员里仍然存在的引用；删除提醒/日程后 itemIds 会留下失效 id，计数必须走这里 */
export function validMemberIds(refs: readonly { key: string }[], itemIds: string[]): string[] {
  const keys = new Set(refs.map((item) => item.key))
  return itemIds.filter((id) => keys.has(id))
}

export function memberCount(refs: readonly { key: string }[], itemIds: string[]): number {
  return validMemberIds(refs, itemIds).length
}

export function describeDelta(refs: ProfileItemRef[], profile: Profile): string {
  const { enable, disable } = profileDelta(refs, profile.itemIds)
  if (enable.length === 0 && disable.length === 0) return '当前状态已与模式一致'
  return [enable.length ? `启用 ${enable.length} 项` : '', disable.length ? `停用 ${disable.length} 项` : '']
    .filter(Boolean)
    .join('、')
}
