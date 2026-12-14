import { useEffect, useReducer, useState } from 'react'

/** 后台刷新时保留上次结果。切换页面或发出新请求后，忽略旧请求的响应。 */
export function useReviewData<T>(read: () => Promise<T>, refreshKey?: number) {
  const [data, setData] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)
  const [revision, refresh] = useReducer((n: number) => n + 1, 0)

  useEffect(() => {
    let active = true
    setFailed(false)
    void read().then(
      (next) => { if (active) setData(next) },
      () => { if (active) setFailed(true) }
    )
    return () => { active = false }
  }, [read, refreshKey, revision])

  return { data, failed, refresh }
}
