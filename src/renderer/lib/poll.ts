/**
 * 轮询只在窗口可见时跑：托盘面板长时间开着、设置页缩在后台时，
 * 一秒一次的状态读取没有意义；回到前台立刻补一次，避免显示过期状态。
 */
export function startVisiblePolling(run: () => void, intervalMs: number): () => void {
  const tick = (): void => {
    if (!document.hidden) run()
  }
  const timer = window.setInterval(tick, intervalMs)
  document.addEventListener('visibilitychange', tick)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', tick)
  }
}
