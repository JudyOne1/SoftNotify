import { useCallback, useEffect, useState } from 'react'
import { startVisiblePolling } from '@/lib/poll'

export interface PomodoroState {
  active: boolean
  phase: 'focus' | 'break' | null
  remainingMs: number
  todayFocus: number
}

export function usePomodoroState(): {
  state: PomodoroState | null
  /** 最近一次读状态失败：倒计时会停在最后一次的读数上，界面必须说清楚 */
  unreachable: boolean
  refresh: () => void
  start: (minutes: number) => Promise<void>
  stop: () => Promise<void>
} {
  const [state, setState] = useState<PomodoroState | null>(null)
  const [unreachable, setUnreachable] = useState(false)

  const refresh = useCallback((): void => {
    /* 没有 catch 的话，一次 invoke 失败就把画面永久留在最后那个读数上——
       看起来就像"点了不倒数"，而且没有任何地方说它已经不新鲜了 */
    window.notifyAPI.getPomodoroState()
      .then((next) => {
        setState(next)
        setUnreachable(false)
      })
      .catch(() => setUnreachable(true))
  }, [])

  useEffect(() => {
    let alive = true
    const load = (): void => {
      window.notifyAPI.getPomodoroState()
        .then((next) => {
          if (!alive) return
          setState(next)
          setUnreachable(false)
        })
        .catch(() => {
          if (alive) setUnreachable(true)
        })
    }
    load()
    const stopPolling = startVisiblePolling(load, 1000)
    return () => {
      alive = false
      stopPolling()
    }
  }, [])

  const start = useCallback(async (minutes: number): Promise<void> => {
    try {
      await window.notifyAPI.startFocus(minutes)
    } catch {
      setUnreachable(true)
    }
    refresh()
  }, [refresh])

  const stop = useCallback(async (): Promise<void> => {
    try {
      await window.notifyAPI.stopPomodoro()
    } catch {
      setUnreachable(true)
    }
    refresh()
  }, [refresh])

  return { state, unreachable, refresh, start, stop }
}
