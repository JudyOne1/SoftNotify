/**
 * 模式（Profile）纯逻辑：模式是「哪些条目参与响」的过滤器。
 * 它不改写每条提醒自己的 enabled —— 旧版会批量改写，用户手动改的东西会被下一次切换吃掉。
 */

export interface ProfileLike {
  id: string
  name: string
  itemIds: string[]
}

export interface ProfileAutoRuleLike {
  id: string
  profileId: string
  weekdays: number[]
  start: string
  end: string
}

export interface ProfileAutoLike {
  enabled: boolean
  rules: ProfileAutoRuleLike[]
}

export interface ProfileScope {
  profiles: ProfileLike[]
  activeProfile: string | null | undefined
  profileAuto?: ProfileAutoLike | null
}

export const reminderKey = (id: string): string => `r:${id}`
export const scheduleKey = (id: string): string => `s:${id}`

const pad = (n: number): string => String(n).padStart(2, '0')

/** 空 weekdays = 每天；start > end = 跨零点；start == end 是零长度区间，不命中 */
export function ruleMatches(rule: ProfileAutoRuleLike, date: Date): boolean {
  if (rule.weekdays.length > 0 && !rule.weekdays.includes(date.getDay())) return false
  if (rule.start === rule.end) return false
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  return rule.start < rule.end
    ? clock >= rule.start && clock < rule.end
    : clock >= rule.start || clock < rule.end
}

export interface ProfileInEffect {
  profile: ProfileLike | null
  /** 这个模式是定时表给的，还是用户自己选的 */
  source: 'auto' | 'manual' | null
  /** 命中的那条定时规则，用于把「工作日 08:00–18:00」写清楚 */
  rule: ProfileAutoRuleLike | null
}

/** 此刻生效的模式：定时规则命中就用规则里的，否则回到手动选的那个 */
export function profileInEffect(scope: ProfileScope, date: Date = new Date()): ProfileInEffect {
  const auto = scope.profileAuto
  if (auto?.enabled) {
    const rule = auto.rules.find((item) => ruleMatches(item, date))
    const profile = rule ? scope.profiles.find((item) => item.id === rule.profileId) ?? null : null
    if (profile && rule) return { profile, source: 'auto', rule }
  }
  const manual = scope.activeProfile
    ? scope.profiles.find((profile) => profile.id === scope.activeProfile) ?? null
    : null
  return { profile: manual, source: manual ? 'manual' : null, rule: null }
}

/** id 指向已经不存在的模式时按「没有模式」处理，否则会静默掉全部提醒 */
export function effectiveProfile(scope: ProfileScope, date: Date = new Date()): ProfileLike | null {
  return profileInEffect(scope, date).profile
}

export function profileAllows(scope: ProfileScope, key: string, date: Date = new Date()): boolean {
  const profile = effectiveProfile(scope, date)
  return profile === null || profile.itemIds.includes(key)
}

/** 一条提醒此刻到底会不会响：自己开着，且在当前模式里 */
export function itemInEffect(
  scope: ProfileScope,
  key: string,
  enabled: boolean,
  date: Date = new Date()
): boolean {
  return enabled && profileAllows(scope, key, date)
}
