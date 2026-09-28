import { useMemo, useRef } from 'react'

/**
 * 返回「这一次渲染新冒出来的 id」。
 *
 * 首次渲染不算新出现 —— 切标签会让整列重新挂载，那时每一行都重放一遍入场
 * 就成了噪音，只有用户真的添加了一条时才该长出来。
 */
export function useArrivedIds(ids: readonly string[]): Set<string> {
  const seen = useRef(new Set<string>())
  const mounted = useRef(false)
  const key = ids.join('\u0000')

  return useMemo(() => {
    const fresh = mounted.current ? ids.filter((id) => !seen.current.has(id)) : []
    ids.forEach((id) => seen.current.add(id))
    mounted.current = true
    return new Set(fresh)
    // key 是 ids 的稳定指纹，用它代替数组身份避免每次渲染都重算
  }, [key])
}
