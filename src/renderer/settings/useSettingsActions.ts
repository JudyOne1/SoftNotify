import { useEffect, useState } from 'react'
import type { Config } from '@shared/types'
import type { ToastKind } from '@/components/toast'
import { playPreset, SOUND_PRESETS } from '../audio/chime'
import { playCustomAudioUrl } from '../audio/player'
import { previewVoiceClip } from '../audio/voice'

interface Params {
  config: Config | null
  setConfig: (next: Config) => void
  show: (text: string, kind?: ToastKind) => void
  /** 标记"本窗口发起的写"，让并发检测不把自家广播当成外部改动 */
  write: <T>(op: () => Promise<T>) => Promise<T>
}

/** 保存失败时把技术性的配置键翻成人话，指明是哪一项没落盘 */
const FIELD_LABELS: Partial<Record<keyof Config, string>> = {
  reminders: '提醒列表',
  schedules: '日程列表',
  todos: '待办列表',
  todoKeepHistory: '保留已勾掉的待办',
  importantRepeat: '重要提醒追到点',
  profiles: '模式',
  activeProfile: '当前模式',
  profileAuto: '模式定时切换',
  soundEnabled: '声音提醒',
  volume: '音量',
  autostart: '开机自启',
  paused: '暂停提醒',
  pausedUntil: '临时暂停',
  quietEnabled: '安静时段',
  quietStart: '安静时段开始',
  quietEnd: '安静时段结束',
  meetingDetect: '会议免打扰',
  fullscreenDetect: '全屏免打扰',
  headphoneReminder: '戴耳机提醒',
  headphoneIntervalMinutes: '耳机提醒间隔',
  headphoneIgnoreDnd: '免打扰时也提醒',
  pomodoroAutoLoop: '专注自动循环',
  missedPolicy: '错过的提醒',
  intervalScheduleMode: '起算方式',
  intervalFixedTime: '固定起算时刻',
  theme: '弹幕配色主题',
  danmakuColor: '自定义弹幕颜色',
  speedSeconds: '弹幕速度',
  danmaku: '弹幕外观',
  festivalEnabled: '节日祝福',
  highPriorityNotify: '重要提醒系统通知',
  hoverInteraction: '悬停交互',
  escalateEnabled: '逐级升级',
  displayMode: '显示屏幕',
  customDisplays: '自定义屏幕',
  danmakuZone: '弹幕区域',
  zoneStart: '区域起点',
  zoneEnd: '区域终点',
  themeMode: '界面主题',
  audioMode: '提示音来源',
  audioFileName: '音频文件',
  soundPreset: '提示音色',
  voiceEnabled: '语音提醒',
  voicePack: '语音包',
  voiceVolume: '语音音量',
  voiceGapMs: '语音间隔'
}

/** 设置窗口的全部异步动作与反馈：保存、测试提醒、试听、选择音频、删除模式。 */
export function useSettingsActions({ config, setConfig, show, write }: Params) {
  const [testingReminder, setTestingReminder] = useState(false)
  const [testingVoice, setTestingVoice] = useState(false)
  const [testingSystemNotification, setTestingSystemNotification] = useState(false)
  const [lastTestedAt, setLastTestedAt] = useState<number | null>(null)
  /** 持久到保存成功或手动关闭：自动消失的 toast 不足以说明「哪一项没存上」 */
  const [saveError, setSaveError] = useState<{ keys: Array<keyof Config>; field: string; retry: () => void } | null>(null)

  useEffect(() => {
    setLastTestedAt(config?.notificationVerifiedAt ?? null)
  }, [config?.notificationVerifiedAt])

  async function patch(p: Partial<Config>, field?: string): Promise<void> {
    const keys = Object.keys(p) as Array<keyof Config>
    const label = field
      ?? (keys.map((key) => FIELD_LABELS[key]).filter(Boolean).join(' / ') || '设置')
    try {
      const next = await write(() => window.notifyAPI.setConfig(p))
      setConfig(next)
      setSaveError((error) => error?.keys.some((key) => keys.includes(key)) ? null : error)
      if (p.autostart !== undefined && next.autostart !== p.autostart) {
        show('系统没有接受自启设置，请在「系统设置 ▸ 通用 ▸ 登录项」里手动开启', 'error')
        return
      }
      // 单控件即时变化已经有控件状态与页脚保存状态；只有批量/结构改动才弹确认
      const structural = keys.some((key) => [
        'reminders', 'schedules', 'todos', 'todoKeepHistory',
        'profiles', 'activeProfile', 'profileAuto'
      ].includes(key))
      if (structural || keys.length > 1) show('已保存')
    } catch {
      // 持久错误条会写明哪一项没保存成功；再弹一条会重复
      setSaveError({ keys, field: label, retry: () => void patch(p, field) })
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

  async function testSystemNotification(): Promise<void> {
    if (testingSystemNotification) return
    setTestingSystemNotification(true)
    show('正在发送测试通知…', 'info')
    try {
      const result = await window.notifyAPI.testSystemNotification()
      setLastTestedAt(result.verifiedAt)
      // 桌面端读不到系统通知是否真的显示；这里只说已发送，不宣称已验证
      show('测试通知已发送 · 请看系统通知中心；没看到请检查通知权限', 'info')
    } catch {
      show('测试通知发送失败，请检查系统通知权限', 'error')
    } finally {
      setTestingSystemNotification(false)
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
    await playCustomAudioUrl(url, volume ?? config?.volume ?? 0.5, { interruptPrevious: true })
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
      await previewVoiceClip(config.voicePack, 'generic', volume, 'L1')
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
      await previewVoiceClip(config.voicePack, 'generic', config.voiceVolume, 'L1')
      show('语音试听完成')
    } catch {
      show('语音素材尚未安装或播放失败', 'error')
    } finally {
      setTestingVoice(false)
    }
  }

  async function previewVoiceL2(): Promise<void> {
    if (!config?.voiceEnabled || testingVoice) return
    setTestingVoice(true)
    show('正在试听 L2 语音', 'info')
    try {
      await previewVoiceClip(config.voicePack, 'generic', config.voiceVolume, 'L2')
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
    saveError,
    clearSaveError: () => setSaveError(null),
    testReminder,
    testingReminder,
    testSystemNotification,
    testingSystemNotification,
    lastTestedAt,
    previewPresetSound,
    previewAudioFile,
    previewVoice,
    previewVoiceL2,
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
