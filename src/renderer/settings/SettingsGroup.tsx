import type { JSX } from 'react'
import { SectionCard, SectionRow } from '@/components/section'

function SectionTitle({ title, hint }: { title: string; hint?: string }): JSX.Element {
  return (
    <div className="mb-5">
      <h1 className="text-xl font-semibold">{title}</h1>
      {hint && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** 设置页与编辑面板共用同一套卡片/行原语，这里只是设置页沿用的旧名字 */
const SettingsGroup = SectionCard
const SettingsRow = SectionRow

export { SectionTitle, SettingsGroup, SettingsRow }
