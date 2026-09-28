/**
 * 模式（Profile）纯逻辑：模式是「哪些条目参与响」的过滤器。
 * 它不改写每条提醒自己的 enabled —— 旧版会批量改写，用户手动改的东西会被下一次切换吃掉。
 */

export interface ProfileLike {
  id: string
  name: string
  itemIds: string[]
}

export interface ProfileScope {
  profiles: ProfileLike[]
  activeProfile: string | null | undefined
}

export const reminderKey = (id: string): string => `r:${id}`
export const scheduleKey = (id: string): string => `s:${id}`

/** 当前生效的模式；id 指向已经不存在的模式时按「没有模式」处理，否则会静默掉全部提醒 */
export function effectiveProfile(scope: ProfileScope): ProfileLike | null {
  if (!scope.activeProfile) return null
  return scope.profiles.find((profile) => profile.id === scope.activeProfile) ?? null
}

export function profileAllows(scope: ProfileScope, key: string): boolean {
  const profile = effectiveProfile(scope)
  return profile === null || profile.itemIds.includes(key)
}

/** 一条提醒此刻到底会不会响：自己开着，且在当前模式里 */
export function itemInEffect(scope: ProfileScope, key: string, enabled: boolean): boolean {
  return enabled && profileAllows(scope, key)
}
