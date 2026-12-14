import { useEffect, useState } from 'react'
import type { TrayPanelSnapshot } from '@shared/types'
import { startVisiblePolling } from '@/lib/poll'

export type PomodoroState = TrayPanelSnapshot['pomodoro'] & { todayFocus: number }

/** 阶段切换由托盘事件校准，仅在计时中使用本地时钟刷新。 */
export function useRemainingMs(snapshot: TrayPanelSnapshot | null, refresh: () => void): number {
  const [remaining, setRemaining] = useState<number | null>(null)
  useEffect(() => {
    const timer = snapshot?.pomodoro
    setRemaining(timer?.remainingMs ?? null)
    if (!timer?.active) return
    const end = Date.now() + timer.remainingMs
    const stop = startVisiblePolling(() => {
      const ms = Math.max(0, end - Date.now())
      setRemaining(ms)
      if (!ms) {
        stop()
        refresh()
      }
    }, 1000)
    return stop
  }, [snapshot, refresh])

  return remaining ?? snapshot?.pomodoro.remainingMs ?? 0
}

export function usePomodoroState(snapshot: TrayPanelSnapshot | null, refresh: () => void, onError: () => void) {
  const remainingMs = useRemainingMs(snapshot, refresh)

  async function run(action: () => Promise<void>): Promise<void> {
    try {
      await action()
    } catch {
      onError()
    }
    refresh()
  }

  const state = snapshot && {
    ...snapshot.pomodoro,
    remainingMs,
    todayFocus: snapshot.today.focusSessions
  }
  return {
    state,
    start: (minutes: number) => run(() => window.notifyAPI.startFocus(minutes)),
    stop: () => run(() => window.notifyAPI.stopPomodoro())
  }
}
