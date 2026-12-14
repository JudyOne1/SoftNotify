/** 读 :root 上的时长令牌（毫秒）。
    这几处 JS 定时器唯一的职责是"等 CSS 那段动画播完再收尾"，把毫秒数抄第二遍
    就等于埋一个漂移点：改了 CSS 忘了改 JS，要么内容被提前卸载，要么白等一段空档。
    现在两边共用同一个令牌，改一处就够了。 */
export function motionMs(token: string, fallback: number): number {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0
  const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim()
  if (raw.endsWith('ms')) return parseFloat(raw) || fallback
  if (raw.endsWith('s')) return Math.round(parseFloat(raw) * 1000) || fallback
  return fallback
}
