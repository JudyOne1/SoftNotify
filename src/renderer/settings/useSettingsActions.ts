import { useState } from 'react'
import type { Config } from '@shared/types'
import type { ToastKind } from '@/components/toast'
import { playPreset, SOUND_PRESETS } from '../audio/chime'
import { previewVoiceClip } from '../audio/voice'

interface Params {
  config: Config | null
  setConfig: (next: Config) => void
  show: (text: string, kind?: ToastKind) => void
}

/** 设置窗口的全部异步动作与反馈：保存、测试提醒、试听、选择音频、删除模式。 */
export function useSettingsActions({ config, setConfig, show }: Params) {
  const [testingReminder, setTestingReminder] = useState(false)
  const [testingVoice, setTestingVoice] = useState(false)

  async function patch(p: Partial<Config>): Promise<void> {
    try {
      setConfig(await window.notifyAPI.setConfig(p))
      show('已保存')
    } catch {
      show('保存失败，请重试', 'error')
    }
  }

  async function testReminder(itemId?: string): Promise<void> {
    if (testingReminder) return
    setTestingReminder(true)
    show('正在发送测试提醒…', 'info')
    try {
      const result = await window.notifyAPI.testReminder(itemId)
      if (result.overlayDelivered) show('测试提醒已发送')
      // 系统通知是否真的显示出来无从校验（权限没给也会静默丢弃），不要宣称已送达
      else show('弹幕被拦截，已尝试发系统通知 · 没看到请在系统设置 ▸ 通知中允许', 'error')
    } catch {
      show('测试提醒发送失败', 'error')
    } finally {
      setTestingReminder(false)
    }
  }

  function previewPresetSound(): void {
    const preset = config?.soundPreset ?? 'classic'
    const label = SOUND_PRESETS.find((item) => item.value === preset)?.label ?? '提示音'
    try {
      playPreset(preset, config?.volume ?? 0.5)
      show(`正在试听：${label}`, 'info')
    } catch {
      show('提示音试听失败，请检查系统音量', 'error')
    }
  }

  async function previewAudioFile(): Promise<void> {
    if (!config?.audioFileName) return
    show('正在试听自定义提示音', 'info')
    try {
      await new Audio(`media://localhost/${config.audioFileName}`).play()
    } catch {
      show('自定义音频试听失败', 'error')
    }
  }

  async function previewVoice(): Promise<void> {
    if (!config?.voiceEnabled || testingVoice) return
    setTestingVoice(true)
    show('正在试听语音提醒', 'info')
    try {
      await previewVoiceClip(config.voicePack, 'generic', config.voiceVolume)
      show('语音试听完成')
    } catch {
      show('语音素材尚未安装或播放失败', 'error')
    } finally {
      setTestingVoice(false)
    }
  }

  async function chooseAudioFile(): Promise<void> {
    const res = await window.notifyAPI.chooseAudio()
    if (!res.canceled && res.fileName) {
      await patch({ audioMode: 'file', audioFileName: res.fileName })
    } else if (res.reason === 'size') {
      show('文件超过 10MB，请换一个小一点的', 'error')
    } else if (res.reason === 'ext') {
      show('仅支持 mp3 / wav / ogg / m4a / flac', 'error')
    } else if (res.reason === 'io') {
      show('没能把音频复制到应用目录 · 请检查磁盘空间或权限', 'error')
    }
  }

  async function deleteProfile(id: string): Promise<void> {
    await patch({ profiles: (config?.profiles ?? []).filter((item) => item.id !== id) })
  }

  return {
    patch,
    testReminder,
    testingReminder,
    previewPresetSound,
    previewAudioFile,
    previewVoice,
    testingVoice,
    chooseAudioFile,
    deleteProfile
  }
}

export type SettingsActions = ReturnType<typeof useSettingsActions>
