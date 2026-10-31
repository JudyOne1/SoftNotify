/**
 * 设置项索引，供搜索跳转到具体行。
 * 由 scripts/gen-settings-index.mjs 从各分区源码的 label 抽取生成，请勿手改；
 * 搜索别名在脚本里的 KEYWORDS 表维护。
 */
export interface SettingEntry {
  label: string
  /** 目标二级目的地 */
  leaf: string
  /** 该设置位于某条提醒/日程的编辑面板内，只能导航到列表 */
  inEditor?: boolean
  /** 该设置收在页面右上角的齿轮菜单里，只能导航到页面 */
  inMenu?: boolean
  keywords: string
}

export const SETTING_INDEX: SettingEntry[] = [
  { label: '今天', leaf: 'overview', keywords: '概览 状态 下个提醒' },
  { label: '统计', leaf: 'stats', keywords: '打卡 活跃 年' },
  { label: '历史', leaf: 'history', keywords: '记录 日志' },
  { label: '间隔提醒', leaf: 'reminders', keywords: '周期 每几分钟' },
  { label: '定时日程', leaf: 'schedules', keywords: '每天 几点 重复' },
  { label: '待办提醒', leaf: 'todos', keywords: '待办 事项 提前 多久 优先级' },
  { label: '模式', leaf: 'profiles', keywords: '场景 组合 切换' },
  { label: '通知与声音', leaf: 'sound', keywords: '声音 提示音 语音' },
  { label: '免打扰', leaf: 'quiet', keywords: '安静时段 会议 全屏' },
  { label: '弹幕与显示', leaf: 'danmaku', keywords: '弹幕 胶囊 速度 屏幕' },
  { label: '应用与数据', leaf: 'app', keywords: '自启 主题 更新 导出' },
  { label: '声音提醒', leaf: 'sound', keywords: '静音 关闭声音' },
  { label: '音量', leaf: 'sound', keywords: '声音大小 响度' },
  { label: '提示音来源', leaf: 'sound', keywords: '自定义音频 提示音' },
  { label: '提示音色', leaf: 'sound', keywords: '音色 音效' },
  { label: '音频文件', leaf: 'sound', keywords: '自定义 换声音' },
  { label: '启用语音提醒', leaf: 'sound', keywords: '语音 TTS 播报' },
  { label: '语音音量', leaf: 'sound', keywords: '播报音量' },
  { label: '语音包', leaf: 'sound', keywords: 'TTS' },
  { label: '重要提醒系统通知', leaf: 'sound', keywords: '系统通知 弹窗' },
  { label: '系统通知权限', leaf: 'sound', keywords: '权限 授权 允许通知 系统设置' },
  { label: '试听提示音', leaf: 'sound', keywords: '测试 试发 提示音 响一下' },
  { label: '重要提醒追到点', leaf: 'sound', keywords: '重复提醒 追 不停 直到点击 重要' },
  { label: '戴耳机提醒', leaf: 'sound', keywords: '耳机 听觉健康 听歌 时长 休息' },
  { label: '提醒间隔', leaf: 'sound', keywords: '耳机 提醒间隔 多久' },
  { label: '免打扰时也提醒', leaf: 'sound', keywords: '免打扰 会议 全屏 安静时段' },
  { label: '当前识别', leaf: 'sound', keywords: '耳机 扬声器 输出设备 检测' },
  { label: '启用安静时段', leaf: 'quiet', keywords: '夜间 免打扰 安静时段' },
  { label: '时段范围', leaf: 'quiet', keywords: '夜间 免打扰 跨零点' },
  { label: '会议进行中', leaf: 'quiet', keywords: '会议 摄像头 麦克风' },
  { label: '全屏应用', leaf: 'quiet', keywords: '全屏 游戏 视频' },
  { label: '休眠错过的提醒', leaf: 'quiet', keywords: '休眠 错过 补发' },
  { label: '呈现形态', leaf: 'danmaku', keywords: '卡片 角落 飘 样式 不飘' },
  { label: '停靠角落', leaf: 'danmaku', keywords: '位置 左下 右下 左上 右上' },
  { label: '悬浮时长', leaf: 'danmaku', keywords: '停留 多久 时间 秒' },
  { label: '弹幕配色', leaf: 'danmaku', keywords: '颜色主题 弹幕颜色 壁纸 默认 白色 自定义 取色 调色 色板' },
  { label: '飘过速度', leaf: 'danmaku', keywords: '速度 快慢' },
  { label: '速度精调', leaf: 'danmaku', keywords: '秒数 快慢' },
  { label: '不透明度', leaf: 'danmaku', keywords: '透明' },
  { label: '字号缩放', leaf: 'danmaku', keywords: '字号 大小' },
  { label: '文字描边', leaf: 'danmaku', keywords: '边框 描边 清晰' },
  { label: '半透明胶囊', leaf: 'danmaku', keywords: '胶囊 气泡 样式' },
  { label: '输出屏幕', leaf: 'danmaku', keywords: '多屏 显示器 副屏' },
  { label: '显示区域', leaf: 'danmaku', keywords: '区域 上半屏 位置' },
  { label: '悬停操作', leaf: 'danmaku', keywords: '悬停 鼠标' },
  { label: '逐级升级', leaf: 'danmaku', keywords: '升级 贪睡' },
  { label: '节日祝福', leaf: 'danmaku', keywords: '节日 春节' },
  { label: '明暗主题', leaf: 'app', keywords: '外观 主题 深色 浅色 夜间模式' },
  { label: '开机自启', leaf: 'app', keywords: '启动 登录' },
  { label: '系统通知', leaf: 'app', keywords: '通知 权限 授权 上次验证' },
  { label: '弹幕浮层', leaf: 'app', keywords: '权限 辅助功能 屏幕' },
  { label: '搜索设置', leaf: 'app', keywords: '快捷键 Ctrl F 查找' },
  { label: '新建当前页条目', leaf: 'app', keywords: '快捷键 N 添加 新建' },
  { label: '暂停 / 恢复提醒', leaf: 'app', keywords: '快捷键 Space 空格 暂停 恢复' },
  { label: '托盘面板', leaf: 'app', keywords: '托盘 右键 左键 菜单 面板' },
  { label: '新手引导', leaf: 'app', keywords: '引导 教程 欢迎 帮助 重看' },
  { label: '使用数据', leaf: 'app', keywords: '统计 历史 导出' },
  { label: '配置备份', leaf: 'app', keywords: '导出 导入 备份 恢复 迁移' },
  { label: '启用提醒', leaf: 'reminders', inEditor: true, keywords: '开关 停用' },
  { label: '提醒间隔', leaf: 'reminders', inEditor: true, keywords: '间隔 多久' },
  { label: '每日目标', leaf: 'reminders', inEditor: true, keywords: '目标 打卡次数' },
  { label: '重要程度', leaf: 'reminders', inEditor: true, keywords: '重要 标记' },
  { label: '提示音色', leaf: 'reminders', inEditor: true, keywords: '音色 音效' },
  { label: '语音内容', leaf: 'reminders', inEditor: true, keywords: '语音 播报 TTS' },
  { label: '严格模式', leaf: 'reminders', inEditor: true, keywords: '不可忽略 强制' },
  { label: '系统通知', leaf: 'reminders', inEditor: true, keywords: '系统通知 弹窗 权限' },
  { label: '启用日程', leaf: 'schedules', inEditor: true, keywords: '开关 停用' },
  { label: '触发时间', leaf: 'schedules', inEditor: true, keywords: '时间 几点' },
  { label: '单次日程', leaf: 'schedules', inEditor: true, keywords: '一次性 倒计时' },
  { label: '触发日期', leaf: 'schedules', inEditor: true, keywords: '某一天 单次 日期' },
  { label: '每日目标', leaf: 'schedules', inEditor: true, keywords: '目标 打卡次数' },
  { label: '重要程度', leaf: 'schedules', inEditor: true, keywords: '重要 标记' },
  { label: '提示音色', leaf: 'schedules', inEditor: true, keywords: '音色 音效' },
  { label: '语音内容', leaf: 'schedules', inEditor: true, keywords: '语音 播报 TTS' },
  { label: '忽略安静时段', leaf: 'schedules', inEditor: true, keywords: '免打扰 睡前' },
  { label: '系统通知', leaf: 'schedules', inEditor: true, keywords: '系统通知 弹窗 权限' },
  { label: '已完成保留 30 天', leaf: 'todos', inMenu: true, keywords: '历史 记录 保留期 清理 勾掉 已完成' },
  { label: '提前提醒', leaf: 'todos', inEditor: true, keywords: '提前多久 几分钟 到点' },
  { label: '优先级', leaf: 'todos', inEditor: true, keywords: 'P0 P1 P2 重要' },
  { label: '已完成', leaf: 'todos', inEditor: true, keywords: '勾掉 完成 做完' },
  { label: '已提醒', leaf: 'todos', inEditor: true, keywords: '响过 重复提醒' },
  { label: '什么时候自动切换', leaf: 'profiles', inMenu: true, keywords: '定时 自动 按时 时间规则 工作日' },
]

/** leaf → 所属页面标题，搜索结果里标出「在哪个页面」 */
export const LEAF_PAGE: Record<string, string> = {
  overview: '今天',
  stats: '统计',
  history: '历史',
  reminders: '间隔提醒',
  schedules: '定时日程',
  todos: '待办提醒',
  profiles: '模式',
  sound: '通知与声音',
  quiet: '免打扰',
  danmaku: '弹幕与显示',
  app: '应用与数据'
}
