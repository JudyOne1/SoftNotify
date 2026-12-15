export interface VoicePackInfo {
  id: string
  /** 界面展示名：用中性描述，不把引擎内部 voice_id 暴露给用户 */
  label: string
  /** v5 新包：每槽位 3~4 条变体随机轮换 */
  variants: boolean
  /** 生成来源，仅用于说明文字与文档溯源 */
  source: string
}

export const VOICE_PACKS: readonly VoicePackInfo[] = [
  {
    id: 'softnotify-zh-announce',
    label: '温柔播报 · 原版',
    variants: false,
    source: 'Qwen3-TTS CustomVoice（Serena）'
  },
  {
    id: 'softnotify-zh-jitangmei',
    label: '温柔播报 · 女声 A',
    variants: true,
    source: '火山 Seed TTS 3.0 预置音色'
  },
  {
    id: 'softnotify-zh-vvxi',
    label: '温柔播报 · 女声 B',
    variants: true,
    source: '火山 Seed TTS 3.0 预置音色'
  },
  {
    id: 'softnotify-zh-tuanzi',
    label: '温柔播报 · 女声 C',
    variants: true,
    source: '火山 Seed TTS 3.0 预置音色'
  }
]

export const DEFAULT_VOICE_PACK = 'softnotify-zh-announce'

export function isKnownVoicePack(id: string): boolean {
  return VOICE_PACKS.some((pack) => pack.id === id)
}

export function voicePackInfo(id: string): VoicePackInfo | undefined {
  return VOICE_PACKS.find((pack) => pack.id === id)
}
