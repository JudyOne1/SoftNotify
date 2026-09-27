import { Switch, type SwitchProps } from '@/components/ui/switch'
import { useRowLabelId } from '@/components/row-label'

/** 自动以所在行的标签文本作为可访问名称的开关 */
export function SettingsSwitch(props: SwitchProps): React.JSX.Element {
  const labelId = useRowLabelId()
  return <Switch aria-labelledby={labelId} {...props} />
}
