import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import { emit } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { AppLimits, AudioChoiceResult, Config, HeadphoneStatus, PendingStrong, ReminderPayload, StatsSummary, TrayPanelSnapshot, UpdateEvent } from '@shared/types'

/**
 * 窗口级监听：只收发给本窗口（或全体）的事件。
 * 注意不能用 @tauri-apps/api/event 的 app 级 listen——它连 `emit_to` 发给别的窗口的事件也会收到，
 * 曾导致弹幕双窗重复渲染、多屏定向失效。
 */
function listenEvent<T>(event: string, callback: (payload: T) => void, onReady?: () => void): () => void {
  let unlisten: (() => void) | undefined
  let disposed = false
  getCurrentWindow()
    .listen<T>(event, (e) => callback(e.payload))
    .then((u) => {
      if (disposed) u()
      else {
        unlisten = u
        onReady?.()
      }
    })
  return () => {
    disposed = true
    unlisten?.()
  }
}

export const api = {
  agentSettings: (enabled?: boolean): Promise<{ enabled: boolean; config: object }> => invoke('agent_settings', { enabled }),
  getConfig: (): Promise<Config> => invoke('config_get'),
  setConfig: (patch: Partial<Config>): Promise<Config> => invoke('config_set', { patch }),
  testReminder: (itemId?: string): Promise<{ overlayDelivered: boolean }> => invoke('notify_test', { itemId }),
  /** 桌面端无法读取真实通知权限，只能发一条让用户自己确认；返回这次点击的时间戳 */
  testSystemNotification: (): Promise<{ verifiedAt: number }> => invoke('notify_system_test'),
  /** 系统里开机自启的真实状态，可能和 config.autostart 不一致 */
  autostartStatus: (): Promise<boolean> => invoke('autostart_status'),
  openNotificationSettings: (): Promise<void> => invoke('open_notification_settings'),
  nextFireFor: (itemId: string): Promise<number | null> => invoke('remind_next', { itemId }),
  chooseAudio: (): Promise<AudioChoiceResult> => invoke('audio_choose'),
  audioMissing: (fileName: string): Promise<boolean> => invoke('audio_missing', { fileName }),
  /** 自定义音频的绝对路径，转成当前 WebView 可播放的 asset URL */
  audioUrl: async (fileName: string): Promise<string | null> => {
    const path = await invoke<string | null>('audio_url', { fileName })
    return path ? convertFileSrc(path) : null
  },
  applyProfile: (id: string): Promise<Config> => invoke('profile_apply', { id }),
  clearProfile: (): Promise<Config> => invoke('profile_clear'),
  enableAllReminders: (): Promise<Config> => invoke('profile_enable_all'),
  saveProfile: (name: string): Promise<Config> => invoke('profile_save', { name }),
  updateProfileItems: (id: string, itemIds: string[]): Promise<Config> =>
    invoke('profile_update_items', { id, itemIds }),
  renameProfile: (id: string, name: string): Promise<Config> =>
    invoke('profile_rename', { id, name }),
  getAppVersion: (): Promise<string> => invoke('app_version'),
  getLimits: (): Promise<AppLimits> => invoke('app_limits'),
  openExternal: (url: string): Promise<void> => invoke('open_external', { url }),
  checkUpdate: (): Promise<UpdateEvent> => invoke('update_check'),
  onUpdateStatus: (callback: (event: UpdateEvent) => void): (() => void) =>
    listenEvent<UpdateEvent>('update:status', callback),
  onUiNavigate: (callback: (section: string) => void): (() => void) =>
    listenEvent<string>('ui:navigate', callback),
  getHistory: (): Promise<Array<{ text: string; name?: string; itemId?: string; at: number; result?: 'overlay' | 'system' | 'overlay+system' | 'direct' | 'failed' | 'focus' | 'paused' | 'meeting' | 'quiet' | 'fullscreen' | 'muted' | 'snoozed' }>> => invoke('history_get'),
  getUiEnv: (): Promise<{ nativeMaterial: boolean }> => invoke('ui_env'),
  getHeadphoneStatus: (): Promise<HeadphoneStatus> => invoke('headphone_status'),
  startFocus: (minutes: number): Promise<void> => invoke('pomodoro_start', { minutes }),
  stopPomodoro: (): Promise<void> => invoke('pomodoro_stop'),
  getPomodoroState: (): Promise<{ active: boolean; phase: 'focus' | 'break' | null; remainingMs: number; todayFocus: number }> =>
    invoke('pomodoro_state'),
  getDisplays: (): Promise<Array<{ index: number; primary: boolean; width: number; height: number }>> =>
    invoke('displays_list'),
  setOverlayUiRects: (rects: Array<{ id: number; x: number; y: number; w: number; h: number }>): void => {
    void emit('overlay:set-ui-rects', { rects, label: getCurrentWindow().label })
  },
  overlayReady: (): void => {
    void emit('overlay:ready', getCurrentWindow().label)
  },
  checkin: (itemId: string, deliveryId?: number): Promise<void> => invoke('checkin', { itemId, deliveryId }),
  /** 勾掉 / 取消勾掉一条待办 */
  todoDone: (id: string, done: boolean): Promise<void> => invoke('todo_done', { id, done }),
  /** 弹幕上点「忽略」也要告诉主进程，否则「追到点」停不下来 */
  dismissReminder: (itemId: string): Promise<void> => invoke('nag_dismiss', { itemId }),
  snoozeReminder: (itemId: string, minutes?: number): Promise<void> => invoke('snooze', { itemId, minutes }),
  /** 单条提醒临时静默：不传 untilMs 默认「今天不再提醒」（至次日零点）；传 0 表示立即恢复 */
  muteItem: (itemId: string, untilMs?: number): Promise<Config> => invoke('mute_item', { itemId, untilMs }),
  getStats: (): Promise<StatsSummary> => invoke('stats_get'),
  getTrayPanelState: (): Promise<TrayPanelSnapshot> => invoke('tray_panel_state'),
  toggleManualMeeting: (): Promise<boolean> => invoke('meeting_toggle'),
  quitApp: (): Promise<void> => invoke('app_quit'),
  openMain: (section = 'today'): Promise<void> => invoke('open_main_window', { section }),
  /** 结束/跳过欢迎页：落盘配置、关闭欢迎窗并打开唯一设置窗 */
  finishWelcome: (): Promise<void> => invoke('finish_welcome'),
  /** 从设置里重看只读引导 */
  openWelcomeTour: (): Promise<void> => invoke('open_welcome_tour'),
  onTrayRefresh: (callback: () => void): (() => void) => listenEvent<null>('tray:refresh', callback),
  onTrayOpen: (callback: () => void): (() => void) => listenEvent<null>('tray:open', callback),
  exportStats: (): Promise<{ canceled: boolean; failed?: boolean }> => invoke('stats_export'),
  exportConfig: (): Promise<{ canceled: boolean; failed?: boolean }> => invoke('config_export'),
  importConfig: (): Promise<{ canceled: boolean; ok?: boolean; reason?: string }> => invoke('config_import'),
  clearHistory: (): Promise<{ ok: boolean }> => invoke('history_clear'),
  clearStats: (): Promise<{ ok: boolean }> => invoke('stats_clear'),
  onReminder: (callback: (payload: ReminderPayload) => void, onReady?: () => void): (() => void) =>
    listenEvent<ReminderPayload>(
      'notify:reminder',
      (p) => callback({ ...p, audioUrl: p.audioUrl ? convertFileSrc(p.audioUrl) : undefined }),
      onReady
    ),
  /** 浮层就绪后重放的未处理强提醒（应用重启/窗口重建） */
  onStrongPending: (callback: (items: PendingStrong[]) => void, onReady?: () => void): (() => void) =>
    listenEvent<PendingStrong[]>('notify:strong-pending', callback, onReady),
  onConfigChanged: (callback: (config: Config) => void): (() => void) =>
    listenEvent<Config>('config:changed', callback),
  /** 某条提醒已在任何窗口被完成/贪睡/忽略；常驻强提醒据此同步移除 */
  onReminderHandled: (callback: (itemId: string) => void): (() => void) =>
    listenEvent<string>('notify:handled', callback),
  /** overlay:hover 的载荷：命中的 id + 光标在窗口内的逻辑坐标（给环形菜单定位用） */
  onOverlayHover: (
    callback: (info: { id: number | null; x: number; y: number }) => void
  ): (() => void) =>
    listenEvent<{ id: number | null; x: number; y: number }>('overlay:hover', callback)
}

export type NotifyAPI = typeof api
