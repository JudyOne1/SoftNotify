import type { VoiceClipChoice } from '@shared/types'

export type VoiceClipSelectValue = VoiceClipChoice | 'auto'

export const VOICE_CLIP_OPTIONS: Array<{ value: VoiceClipSelectValue; label: string }> = [
  { value: 'auto', label: '自动匹配' },
  { value: 'generic', label: '通用提醒' },
  { value: 'water', label: '喝水' },
  { value: 'eye', label: '护眼' },
  { value: 'stretch', label: '起来活动' },
  { value: 'posture', label: '调整坐姿' },
  { value: 'rest', label: '休息' },
  { value: 'off', label: '不播放语音' }
]
