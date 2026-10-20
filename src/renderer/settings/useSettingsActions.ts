import { useState } from 'react'
import type { Config } from '@shared/types'
import type { ToastKind } from '@/components/toast'
import { playPreset, SOUND_PRESETS } from '../audio/chime'
import { previewVoiceClip } from '../audio/voice'

interface Params {
  config: Config | null
  setConfig: (next: Config) => void
  show: (text: string, kind?: ToastKind) => void
  /** 标记"本窗口发起的写"，让并发检测不把自家广播当成外部改动 */
  write: <T>(op: () => Promise<T>) => Promise<T>
}

/** 设置窗口的全部异步动作与反馈：保存、测试提醒、试听、选择音频、删除模式。 */
export function useSettingsActions({ config, setConfig, show, write }: Params) {
  const [testingReminder, setTestingReminder] = useState(false)
  const [testingVoice, setTestingVoice] = useState(false)

  async function patch(p: Partial<Config>): Promise<void> {
    try {
      const next = await write(() => window.notifyAPI.setConfig(p))
      setConfig(next)
      if (p.autostart !== undefined && next.autostart !== p.autostart) {
        show('系统没有接受自启设置，请在「系统设置 ▸ 通用 ▸ 登录项」里手动开启', 'error')
        return
      }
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

  /** 自定义音频必须走 Tauri asset URL；media:// 是 Electron 迁移遗留，WebView 不认 */
  async function playAudioFile(fileName: string, volume?: number): Promise<void> {
    const url = await window.notifyAPI.audioUrl(fileName)
    if (!url) throw new Error('audio file missing')
    const audio = new Audio(url)
    if (volume !== undefined) audio.volume = Math.min(1, Math.max(0, volume))
    await audio.play()
  }

  async function previewAudioFile(): Promise<void> {
    if (!config?.audioFileName) return
    show('正在试听自定义提示音', 'info')
    try {
      await playAudioFile(config.audioFileName)
    } catch {
      show('自定义音频试听失败', 'error')
    }
  }

  /** 拖完音量立刻按新值放一声，否则调音量是盲调；归零时不放，沉默本身就是反馈 */
  async function previewAtVolume(volume: number): Promise<void> {
    if (volume <= 0) return
    try {
      if (config?.audioMode === 'file' && config.audioFileName) {
        await playAudioFile(config.audioFileName, volume)
      } else {
        playPreset(config?.soundPreset ?? 'classic', volume)
      }
    } catch {
      show('提示音试听失败，请检查系统音量', 'error')
    }
  }

  async function previewVoiceAtVolume(volume: number): Promise<void> {
    if (!config?.voiceEnabled || volume <= 0 || testingVoice) return
    setTestingVoice(true)
    try {
      await previewVoiceClip(config.voicePack, 'generic', volume)
    } catch {
      show('语音素材尚未安装或播放失败', 'error')
    } finally {
      setTestingVoice(false)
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

  /** 勾掉/取消勾掉待办：动作本身不返回配置，靠主进程的 config:changed 广播回填 */
  async function todoDone(id: string, done: boolean): Promise<void> {
    try {
      await write(() => window.notifyAPI.todoDone(id, done))
      show(done ? '已完成' : '已恢复待办', 'info')
    } catch {
      show('更新待办失败，请重试', 'error')
    }
  }

  async function exportConfig(): Promise<void> {
    try {
      const res = await window.notifyAPI.exportConfig()
      if (res.failed) show('配置导出失败，请检查目标位置', 'error')
      else if (!res.canceled) show('配置已导出')
    } catch {
      show('配置导出失败，请重试', 'error')
    }
  }

  async function importConfig(): Promise<void> {
    try {
      const res = await write(() => window.notifyAPI.importConfig())
      if (res.canceled) return
      if (res.ok) show('配置已导入')
      else if (res.reason === 'io') show('读取配置文件失败，请重试', 'error')
      else show('配置文件格式不正确，未做任何改动', 'error')
    } catch {
      show('配置导入失败，请重试', 'error')
    }
  }

  async function clearHistory(): Promise<void> {
    try {
      await window.notifyAPI.clearHistory()
      show('提醒历史已清空')
    } catch {
      show('清空提醒历史失败，请重试', 'error')
    }
  }

  async function clearStats(): Promise<void> {
    try {
      await window.notifyAPI.clearStats()
      show('统计数据已清空')
    } catch {
      show('清空统计数据失败，请重试', 'error')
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
    // 模式现在是过滤器，删掉正在用的那个如果不清 activeProfile，全部提醒会静默
    await patch({
      profiles: (config?.profiles ?? []).filter((item) => item.id !== id),
      ...(config?.activeProfile === id ? { activeProfile: null } : {})
    })
  }

  return {
    patch,
    testReminder,
    testingReminder,
    previewPresetSound,
    previewAudioFile,
    previewVoice,
    previewAtVolume,
    previewVoiceAtVolume,
    testingVoice,
    chooseAudioFile,
    deleteProfile,
    todoDone,
    exportConfig,
    importConfig,
    clearHistory,
    clearStats
  }
}

export type SettingsActions = ReturnType<typeof useSettingsActions>
