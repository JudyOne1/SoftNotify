import { createContext, useContext } from 'react'

/** 设置行 / 编辑行的标签文本 id，供行内控件继承为可访问名称 */
export const RowLabelId = createContext<string | null>(null)

export function useRowLabelId(): string | undefined {
  return useContext(RowLabelId) ?? undefined
}
