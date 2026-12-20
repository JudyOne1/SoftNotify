#!/usr/bin/env node
/**
 * 从各设置分区源码抽取 SettingsRow / EditorRow 的 label，生成 src/renderer/lib/settings-index.ts。
 * 新增设置行后跑 `npm run gen:settings-index`（也已挂进 build/typecheck 之前的 prebuild 钩子）。
 * keywords 是手写的搜索别名：源码里出现但别名表没有的行会打印警告，避免新行静默变成搜不到。
 * 注意：下面的 LABEL_RE 只认 label 是第一个属性的写法（全站既有行都这样写），
 * 把 className 排在 label 前面会让这一行静默地从索引里消失。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'src/renderer/lib/settings-index.ts')

/** 文件 → 目标 leaf；inEditor 表示该行的编辑面板入口在列表页 */
const SOURCES = [
  ['src/renderer/settings/SoundSection.tsx', 'sound', false],
  ['src/renderer/settings/HearingSection.tsx', 'hearing', false],
  ['src/renderer/settings/QuietSection.tsx', 'quiet', false],
  ['src/renderer/settings/DanmakuSection.tsx', 'danmaku', false],
  ['src/renderer/settings/AppSection.tsx', 'app', false],
  ['src/renderer/settings/RemindersSection.tsx', 'reminders', true],
  ['src/renderer/settings/SchedulesSection.tsx', 'schedules', true],
  ['src/renderer/settings/TodosSection.tsx', 'todos', true],
  ['src/renderer/settings/ProfilesSection.tsx', 'profiles', true]
]

/** 页面级条目（侧栏本身），以及各行搜索别名 */
const PAGES = [
  ['今天', 'overview', '大盘 概览 状态 下个提醒'],
  ['统计', 'stats', '打卡 活跃 年'],
  ['历史', 'history', '记录 日志'],
  ['间隔提醒', 'reminders', '周期 每几分钟'],
  ['定时日程', 'schedules', '每天 几点 重复'],
  ['待办提醒', 'todos', '待办 事项 提前 多久 优先级'],
  ['模式', 'profiles', '场景 组合 切换'],
  ['通知与声音', 'sound', '声音 提示音 语音'],
  ['听觉健康', 'hearing', '耳机 听力 时长 设备 识别 最近 7 天 当前识别'],
  ['免打扰', 'quiet', '安静时段 会议 全屏'],
  ['弹幕与显示', 'danmaku', '弹幕 胶囊 速度 屏幕'],
  ['应用与数据', 'app', '自启 主题 更新 导出']
]

const KEYWORDS = {
  'app:主界面引导': '新手 教程 教学 聚光灯 高亮 带我认识 怎么用',
  'danmaku:弹幕外观跟随主题': '深色 浅色 亮色 暗色 主题 白字 黑字 胶囊 角落卡片',
  'sound:重要提醒追到点': '重复提醒 追 不停 直到点击 重要',
  'todos:已完成保留 30 天': '历史 记录 保留期 清理 勾掉 已完成',
  'todos:提前提醒': '提前多久 几分钟 到点',
  'todos:优先级': 'P0 P1 P2 重要',
  'todos:已完成': '勾掉 完成 做完',
  'todos:已提醒': '响过 重复提醒',
  'todos:语音内容': '语音 播报 TTS 待办',
  'profiles:什么时候自动切换': '定时 自动 按时 时间规则 工作日',
  'sound:音量': '声音大小 响度',
  'sound:语音音量': '播报音量',
  'sound:声音提醒': '静音 关闭声音',
  'sound:提示音来源': '自定义音频 提示音',
  'sound:提示音色': '音色 音效',
  'sound:音频文件': '自定义 换声音',
  'sound:启用语音提醒': '语音 TTS 播报',
  'sound:多条提醒同时到达': '同时 一起 重叠 只播第一条 每条都播',
  'sound:仅在耳机时播放': '耳机 扬声器 外放 语音',
  'sound:语音包': 'TTS',
  'sound:重要提醒系统通知': '系统通知 弹窗',
  'sound:系统通知权限': '权限 授权 允许通知 系统设置 专注助手',
  'sound:试听提示音': '测试 试发 提示音 响一下',
  'sound:戴耳机提醒': '耳机 听觉健康 听歌 时长 休息',
  'sound:提醒间隔': '耳机 提醒间隔 多久',
  'sound:免打扰时也提醒': '免打扰 会议 全屏 安静时段',
  'quiet:启用安静时段': '夜间 免打扰 安静时段',
  'quiet:时段范围': '夜间 免打扰 跨零点',
  'quiet:会议进行中': '会议 摄像头 麦克风',
  'quiet:全屏应用': '全屏 游戏 视频',
  'quiet:休眠错过的提醒': '休眠 错过 补发',
  'danmaku:弹幕配色': '颜色主题 弹幕颜色 壁纸 默认 白色 自定义 取色 调色 色板',
  'danmaku:飘过速度': '速度 快慢',
  'danmaku:呈现形态': '卡片 角落 飘 样式 不飘',
  'danmaku:停靠角落': '位置 左下 右下 左上 右上',
  'danmaku:悬浮时长': '停留 多久 时间 秒',
  'danmaku:速度精调': '秒数 快慢',
  'danmaku:文字描边': '边框 描边 清晰',
  'danmaku:不透明度': '透明',
  'danmaku:字号缩放': '字号 大小',
  'danmaku:半透明胶囊': '胶囊 气泡 样式',
  'danmaku:输出屏幕': '多屏 显示器 副屏',
  'danmaku:显示区域': '区域 上半屏 位置',
  'danmaku:悬停操作形式': '按钮位置 操作条 胶囊条 原地展开',
  'danmaku:默认稍后时长': '稍后 延迟 贪睡 snooze 不再提醒 静默 分钟 小时',
  'app:提醒历史': '清空历史 记录',
  'app:统计数据': '重置统计 清空打卡',
  'app:当前版本': '关于 版本号',
  'app:检查更新': '升级 下载 新版本',
  'app:更新记录': '版本日志 更新日志',
  'app:源码与反馈': 'GitHub 反馈问题 仓库',
  'reminders:常驻不消失': '一直显示 反复出现',
  'danmaku:悬停操作': '悬停 鼠标',
  'danmaku:逐级升级': '升级 贪睡',
  'danmaku:节日祝福': '节日 春节',
  'app:开机自启': '启动 登录',
  'app:系统通知': '通知 权限 授权 上次测试',
  'app:弹幕浮层': '权限 辅助功能 屏幕',
  'app:明暗主题': '外观 主题 深色 浅色 夜间模式',
  'app:托盘面板': '托盘 右键 左键 菜单 面板',
  'app:新手引导': '引导 教程 欢迎 帮助 重看',
  'app:允许 Agent 配置提醒': 'MCP 客户端配置 stdio AI 智能体 复制配置 接口 协议',
  'app:使用数据': '统计 历史 导出',
  'app:配置备份': '导出 导入 备份 恢复 迁移',
  'reminders:起算方式': '每天 打开软件 固定时刻 重置 起算',
  'reminders:起算时刻': '时间 几点 起算 锚点',
  'reminders:启用提醒': '开关 停用',
  'reminders:语音内容': '语音 播报 TTS',
  'reminders:提醒间隔': '间隔 多久',
  'reminders:每日目标': '目标 打卡次数',
  'reminders:目标次数': '次数 打卡目标',
  'reminders:重要程度': '重要 标记',
  'reminders:提示音色': '音色 音效',
  'reminders:严格模式': '不可忽略 强制',
  'reminders:系统通知': '系统通知 弹窗 权限',
  'reminders:卡片标题': '节奏卡 提肛 改名 标题 静力练习 核心呼吸 坐姿放松 隐私',
  'reminders:视觉样式': '节奏卡 提肛 凯格尔 下落轨道 呼吸 圆环 样式',
  'reminders:节拍提示音': '节奏卡 提肛 提示音 音效 静音 呼吸',
  'reminders:收紧时长': '节奏卡 提肛 凯格尔 收紧 放松 秒',
  'reminders:每组次数': '节奏卡 提肛 凯格尔 一组 次数',
  'reminders:隐藏「提肛」字样': '节奏卡 提肛 凯格尔 低调 静力练习 隐私 尴尬',
  'schedules:启用日程': '开关 停用',
  'schedules:触发日期': '某一天 单次 日期',
  'schedules:语音内容': '语音 播报 TTS',
  'schedules:触发时间': '时间 几点',
  'schedules:单次日程': '一次性 倒计时',
  'schedules:每日目标': '目标 打卡次数',
  'schedules:目标次数': '次数 打卡目标',
  'schedules:重要程度': '重要 标记',
  'schedules:提示音色': '音色 音效',
  'schedules:忽略安静时段': '免打扰 睡前',
  'schedules:系统通知': '系统通知 弹窗 权限',
  'profiles:成员': '包含哪些提醒',
  'profiles:模式名称': '重命名'
}

const LABEL_RE = /<(SettingsRow|EditorRow)\s+label="([^"{]+)"/g
/** 收在页面齿轮菜单里的设置行：与「条目编辑面板」是两种藏法，搜索提示得分开说 */
const MENU = new Set(['todos:已完成保留 30 天', 'profiles:什么时候自动切换'])
/** 列表页本体的设置行（文件里既有列表又有编辑面板，默认都算 inEditor） */
const PAGE_ROWS = new Set(['reminders:起算方式', 'reminders:起算时刻'])
const rows = []
const missing = []

for (const [file, leaf, inEditor] of SOURCES) {
  const src = readFileSync(join(root, file), 'utf8')
  const seen = new Set()
  for (const m of src.matchAll(LABEL_RE)) {
    const label = m[2].trim()
    const key = `${leaf}:${label}`
    if (seen.has(label)) continue
    seen.add(label)
    const keywords = KEYWORDS[key]
    if (keywords === undefined) missing.push(`${file} → ${key}`)
    const inMenu = MENU.has(key)
    const onPage = PAGE_ROWS.has(key)
    rows.push({ label, leaf, inEditor: inEditor && !inMenu && !onPage, inMenu, keywords: keywords ?? '' })
  }
}

const q = (s) => `'${s.replace(/'/g, "\\'")}'`
const entry = ({ label, leaf, page, inEditor, inMenu, keywords }) =>
  `  { label: ${q(label)}, leaf: ${q(leaf)}${page ? ', page: true' : ''}${inEditor ? ', inEditor: true' : ''}${inMenu ? ', inMenu: true' : ''}, keywords: ${q(keywords)} },`

const leafToPage = {}
for (const [label, leaf] of PAGES) leafToPage[leaf] = label

const body = [
  '/**',
  ' * 设置项索引，供搜索跳转到具体行。',
  ' * 由 scripts/gen-settings-index.mjs 从各分区源码的 label 抽取生成，请勿手改；',
  ' * 搜索别名在脚本里的 KEYWORDS 表维护。',
  ' */',
  'export interface SettingEntry {',
  '  label: string',
  '  /** 目标二级目的地 */',
  '  leaf: string',
  '  /** 页面级入口，只切页，不对应具体设置行 */',
  '  page?: boolean',
  '  /** 该设置位于某条提醒/日程的编辑面板内，只能导航到列表 */',
  '  inEditor?: boolean',
  '  /** 该设置收在页面右上角的齿轮菜单里，只能导航到页面 */',
  '  inMenu?: boolean',
  '  keywords: string',
  '}',
  '',
  'export const SETTING_INDEX: SettingEntry[] = [',
  ...PAGES.map(([label, leaf, keywords]) => entry({ label, leaf, page: true, inEditor: false, keywords })),
  ...rows.map(entry),
  ']',
  '',
  '/** leaf → 所属页面标题，搜索结果里标出「在哪个页面」 */',
  'export const LEAF_PAGE: Record<string, string> = {',
  Object.entries(leafToPage)
    .map(([leaf, label]) => `  ${leaf}: ${q(label)}`)
    .join(',\n'),
  '}',
  ''
].join('\n')

if (process.argv.includes('--check')) {
  const current = readFileSync(out, 'utf8')
  if (current === body) {
    console.log('✓ 设置项索引与源码一致')
  } else {
    console.error('✗ 设置项索引已过期（新增/改过设置行？），请跑 npm run gen:settings-index')
    process.exit(1)
  }
} else {
  writeFileSync(out, body)
  console.log(`settings-index: ${PAGES.length} 个页面 + ${rows.length} 个设置行 → src/renderer/lib/settings-index.ts`)
  if (missing.length) {
    console.warn('\n⚠ 以下设置行没有搜索别名（请在 scripts/gen-settings-index.mjs 的 KEYWORDS 里补）：')
    for (const m of missing) console.warn('  - ' + m)
  }
}
