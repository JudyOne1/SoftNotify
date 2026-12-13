import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** 页头右侧操作位。SectionTitle 负责画这个容器，各页把自己的主操作 Portal 进去。 */
export const PAGE_ACTIONS_ID = 'page-header-actions'

/**
 * 把子节点渲染到当前页标题行的右侧。
 *
 * 用 Portal 而不是把节点往上提到 SettingsApp：这些操作依赖各页自己的 state 和
 * 回调（新建面板开没开、上限提示、导出进度），提上去就得把状态一起提。
 * 挂载后再找目标，是因为 Portal 目标在父组件同一次提交里才写进 DOM。
 */
export default function PageActions({ children }: { children: ReactNode }): React.JSX.Element | null {
  const [target, setTarget] = useState<HTMLElement | null>(null)

  useEffect(() => {
    setTarget(document.getElementById(PAGE_ACTIONS_ID))
  }, [])

  if (!target) return null
  return createPortal(children, target)
}
