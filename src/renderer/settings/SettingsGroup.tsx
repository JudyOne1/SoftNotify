import type { JSX } from 'react'
import { SectionCard, SectionRow } from '@/components/section'
import { PAGE_ACTIONS_ID } from '@/components/page-actions'

function SectionTitle({ title, hint }: { title: string; hint?: string }): JSX.Element {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold">{title}</h1>
        {hint && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
      </div>
      {/* 各页的主操作挂在这里（PageActions）；没人挂时 :empty 收掉，不留空隙 */}
      <div id={PAGE_ACTIONS_ID} className="flex flex-none items-center gap-2 empty:hidden" />
    </div>
  )
}

/** 设置页与编辑面板共用同一套卡片/行原语，这里只是设置页沿用的旧名字 */
const SettingsGroup = SectionCard
const SettingsRow = SectionRow

export { SectionTitle, SettingsGroup, SettingsRow }
