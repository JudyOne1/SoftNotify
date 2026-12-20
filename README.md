<div align="center">
  <img src="./src-tauri/icons/icon.png" alt="SoftNotify" width="132" height="132" />
  <h1>SoftNotify</h1>
  <p><strong>温和地提醒，不打断正在发生的事。</strong></p>
  <p>本地优先的桌面提醒工具：用不会被错过的弹幕和轻提示音，<br />把喝水、护眼、日程和专注送到你眼前，而不是抢走焦点。</p>

  <p>
    <a href="https://github.com/JudyOne1/SoftNotify/releases/latest"><img src="https://img.shields.io/github/v/release/JudyOne1/SoftNotify?style=flat-square&color=4c8bf5" alt="Release" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/github/license/JudyOne1/SoftNotify?style=flat-square" alt="License" /></a>
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-8a8f98?style=flat-square" alt="Platform" />
    <img src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri" />
    <img src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white" alt="React" />
  </p>
</div>

<p align="center">
  <img src="./assets/screenshots/overview.png" width="46%" alt="大盘：今天的状态与要做的事" />
  <img src="./assets/screenshots/danmaku.png" width="46%" alt="弹幕与显示：外观、屏幕、速度" />
</p>

## 为什么是 SoftNotify

传统弹窗会抢焦点，系统通知又很容易被错过。SoftNotify 使用**不会抢占输入焦点的桌面弹幕**，让喝水、护眼、活动、日程与专注结束提醒自然经过屏幕，同时保留完成、稍后提醒和忽略这些必要操作。

所有配置、历史与统计默认只保存在本机。应用常驻系统托盘，需要时打开，平时安静工作。

- **不抢焦点**：弹幕是独立的置顶透明层，正在打字的窗口不会被切断。
- **不会被错过**：多车道防重叠，可调速度、字号与显示区域，重要提醒更大更慢。
- **不必联网**：没有账户、没有云同步，更新检查只访问本项目的 Releases。
- **不监听你**：会议检测只读设备占用状态，听觉健康只读输出设备，全程不录音。

## 下载

前往 [GitHub Releases](https://github.com/JudyOne1/SoftNotify/releases/latest) 获取最新版本（当前 `0.8.6`）。

| 平台 | 安装包 | 状态 |
| --- | --- | --- |
| Windows x64 | NSIS 引导式安装程序 | 已验证 |
| macOS Apple Silicon | DMG | 实验性支持，未签名 |
| macOS Intel | DMG | 实验性支持，未签名 |
| Linux x64 | AppImage、DEB | 实验性支持 |

应用内「应用与数据 → 关于与更新」也能查版本、看更新记录和检查更新。

macOS 与 Linux 版本由 GitHub Actions 在对应原生系统上构建。会议检测、全屏检测、空闲统计与耳机检测都已覆盖 Windows 与 macOS（macOS 的会议检测读的是麦克风占用状态，系统没有公开的摄像头占用接口）；Linux 上这些系统级检测会自动降级，不影响基础提醒、日程、弹幕、专注模式与托盘功能。

为降低安全软件的行为误报，SoftNotify 不再发布直接从下载目录运行的 Windows 便携版。开机自启默认关闭，只有用户在设置中明确开启后才会注册系统启动项。

## 核心能力

| 能力 | 说明 |
| --- | --- |
| 温和弹幕 | 多车道防重叠、可调速度与显示区域，不抢占当前窗口焦点 |
| 四类提醒 | 间隔循环、每日/每周/指定日期日程、待办事项，外加模式整体切换 |
| 快捷响应 | 直接完成、稍后提醒或忽略；半透明胶囊样式可自由开关 |
| 语音播报 | 提醒到达时可念出内容；内置 4 套温柔播报音色包，新三套每档 3~4 句随机轮换，支持设成仅耳机时播放 |
| Agent 配置 | 通过本机 MCP 读取提醒，添加或调整间隔提醒和定时日程 |
| 提肛节奏卡 | 跟着做的提醒：右下角卡片按「收紧 3 秒 / 放松 3 秒」打拍子，一组 10 次、可暂停，练习要点与出处就在卡片里 |
| 提示音色 | 13 个内置音色，分「清亮 / 柔和」两段；柔和组低音区、慢起音、带低通，不容易惊到人 |
| 待办清单 | 给一件事定时刻并设置提前提醒，完成项滑入已完成区并可撤销删除 |
| 专注模式 | 内置 25 / 45 / 60 分钟专注计时，专注期间自动静默其他提醒 |
| 场景模式 | 将工作、休息、周末等提醒组合保存为模式，按时间规则自动切换 |
| 智能免打扰 | 安静时段、全屏应用检测、会议（麦克风占用）检测，重要提醒可追到点 |
| 听觉健康 | 累计戴耳机时长达到间隔后提醒休息，只读输出设备，不录音；识别不准的设备可逐台手动指定 |
| 多屏控制 | 可选择全部屏幕、主屏或指定屏幕，并自定义弹幕垂直区域 |
| 本地回顾 | 提醒历史、每日打卡、连续达成、活跃热力图与专注统计均保存在本机 |
| 托盘快捷面板 | 查看运行状态、下一个提醒、今日进度，并快速暂停、补打卡或开始专注 |
| 新手引导 | 首次打开可选择场景、提醒频率、弹幕或卡片、安静时段、提示音，随时可重看和试听 |

## 桌面交互

SoftNotify 将日常操作分成三个层次，高频动作保持一步可达，同时不把所有功能塞进一个冗长菜单：

1. **托盘快捷面板**：查看状态、临时暂停、补打卡、开始专注。
2. **主窗口**：通过「大盘 / 统计 / 历史 / 提醒 / 设置」管理计划与长期偏好。
3. **弹幕浮层**：提醒到达时完成、稍后处理或忽略，不承载复杂配置。

设置页支持关键词搜索：记不清某项开关在哪，搜「耳机」「深色」「提前」这类词就能跳过去并高亮对应行。

## 常见问题

<details>
<summary><b>macOS 打开时提示「已损坏」或「无法验证开发者」</b></summary>

安装包目前未签名、未公证，Gatekeeper 会拦截第一次打开。两种办法任选：

```bash
# 方法一：右键点 App → 打开（只需一次）
# 方法二：去掉隔离属性
xattr -dr com.apple.quarantine /Applications/SoftNotify.app
```
</details>

<details>
<summary><b>提醒到点了但没看到弹幕</b></summary>

按顺序检查：是否点了暂停（大盘顶部 / 托盘面板）→ 是否在安静时段、会议、全屏应用或专注中（弹幕与显示里有各层开关）→ 「显示屏幕」是否选到了别的显示器。如果透明弹幕窗口被安全软件拦掉，应用会自动退回系统通知作为兜底。
</details>

<details>
<summary><b>开了开机自启，重启后却没起来</b></summary>

系统可能拒绝了登录项（企业管控、macOS 登录项开关被关掉）。应用会回读系统的真实状态，设置页显示的和实际不一致时会给出提示——去「系统设置 ▸ 通用 ▸ 登录项」里手动允许一次即可。
</details>

<details>
<summary><b>会议检测是怎么工作的？会录音吗？</b></summary>

不会录音，也不申请麦克风权限。Windows 读的是 `CapabilityAccessManager` 里各应用的摄像头/麦克风占用时间，macOS 读的是 CoreAudio 输入设备「是否正在被某个进程使用」，都是只读状态位，15 秒轮询一次。因此用录音软件、语音输入时也会被当成会议——这确实在采音。
</details>

<details>
<summary><b>语音播报没有声音</b></summary>

先确认「通知与声音 ▸ 语音」里已开启语音播报，再检查语音音量和所选语音包；如果勾了「仅在耳机时播放」，插上耳机才会念。待办默认不播语音，需要在编辑面板里单独给它选一句。
</details>

<details>
<summary><b>我的数据存在哪？换电脑怎么迁移</b></summary>

全部在本机应用数据目录，不上传任何内容：

| 平台 | 路径 |
| --- | --- |
| Windows | `%APPDATA%\dev.notify.app` |
| macOS | `~/Library/Application Support/dev.notify.app` |
| Linux | `~/.local/share/dev.notify.app` |

换机时用「设置 ▸ 应用与数据」里的导出/导入配置即可；历史与统计也可以用同一页的导出按钮带走。
</details>

## 通过 Agent 配置提醒

1. 在「应用与数据 → Agent 配置」打开「允许 Agent 配置提醒」，点击「复制配置」。本机授权默认关闭，独立于导入导出的配置文件。
2. 在同一台电脑支持 MCP stdio 的客户端中，将 `mcpServers.softnotify` 合并到现有配置中。如果客户端提供表单，分别填写 `command` 和 `args`，保留两个独立参数。重新加载 MCP 服务。应用移动位置后可重新复制。
3. 试着告诉 Agent「每隔 45 分钟提醒我活动一下，工作日 18:00 提醒我下班」。提醒写入后由桌面端调度，可在间隔提醒或定时日程中继续编辑。安静时段、暂停及模式筛选仍然生效。

`list_reminders` 读取间隔提醒、定时日程及当前的模式和静默设置。接入的 Agent 可以看到提醒文案。`save_reminder` 通过稳定的 `key` 创建或更新 Agent 项目，返回的 ID 为 `agent-<key>`。更新时提供完整的计划参数，可用 `enabled: false` 停用。时间按电脑本地时区计算，星期 0 代表周日，省略星期代表每天。

```json
{"key":"move","name":"活动一下","intervalMinutes":45,"message":"起来走两步吧","dailyGoal":6}
```

```json
{"key":"offwork","name":"下班打卡","time":"18:00","weekdays":[1,2,3,4,5]}
```

## 技术架构

```text
React 19 + TypeScript + Tailwind CSS
                 |
                 | window.notifyAPI
                 v
             Tauri IPC
                 |
                 v
Rust 调度 / 托盘 / 多窗口 / 本地存储 / 系统集成
```

| 模块 | 技术 |
| --- | --- |
| 桌面运行时 | Tauri 2 + Rust |
| 用户界面 | React 19 + TypeScript |
| 样式与组件 | Tailwind CSS 4 + Radix UI + Lucide + Motion |
| 构建工具 | Vite 7 |
| 测试 | Vitest + Rust unit tests |
| 语音合成 | Qwen3-TTS CustomVoice（Serena）与火山 Seed TTS 3.0 预置音色（离线预生成，随包分发） |

调度是一个单线程循环，按「最近一次触发」对齐、按 key + 签名做差量同步；弹幕按显示器一块透明置顶窗口，macOS 上转成 NSPanel 才能浮在别的应用的原生全屏之上。

## 本地开发

准备 Node.js、Rust stable 工具链，以及平台所需的 Tauri 系统依赖。Windows 需要 WebView2。

```bash
git clone https://github.com/JudyOne1/SoftNotify.git
cd SoftNotify
npm install
npm run tauri dev
```

常用检查（提交前跑一遍）：

```bash
npm run check:settings-index   # 设置项索引是否与源码一致
npm run typecheck
npm test                       # Vitest
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

测试用例是跨平台、跨时区跑的。CI 会在 Windows、macOS 与 Ubuntu 三个系统上分别编译 Rust，
其中 Windows 与 macOS 分支的系统调用互相看不见对方的编译错误，只有矩阵能挡住这类回归。

创建安装包：

```bash
npm run tauri build
```

## 发版

1. 五处版本号同步：`package.json`、`package-lock.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`src-tauri/tauri.conf.json`。
2. 在 [CHANGELOG.md](./CHANGELOG.md) 顶部补一节 `## [x.y.z]`。
3. 打标签并推送：

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

标签触发 `Build cross-platform release`：三个系统各出一套安装包，Release 页面的正文会自动取自
CHANGELOG 里对应版本的那一节，不需要另外维护一份发版说明。

## 数据与隐私

- 配置、提醒历史和统计保存在本机应用数据目录，默认不上传任何内容。
- SoftNotify 不要求账户，也不提供云同步。
- 更新检查只访问本项目的 GitHub Releases。
- 语音播报使用随包分发的 AI 合成预生成音频（非真人配音），本地不做语音合成，也不采集麦克风。
- 语音包「女声 A / B / C」由火山 Seed TTS 3.0 预置音色生成，公开分发前需确认其再分发条款；原版为 Qwen3-TTS Serena（Apache-2.0）。详见各包 `NOTICE.txt`。
- 耳机检测只读取系统输出设备与播放状态，会议检测只读取输入设备的占用状态——两者都不录音、不分析音频。
- 配置支持导出与导入，便于换机迁移；Windows 当前沿用 `dev.notify.app` 作为应用标识，以保持已有用户数据兼容。

## 项目状态

当前版本 `0.8.6`。新版支持在任意提醒卡片与弹幕上自定义延迟时长（5/15/30/60 分钟）、单条「今天不再提醒」与快速暂停全部提醒；节奏卡全面升级呼吸圆环视觉表现，新增可选「下落轨道」样式与柔和提示音，并在右上角提供快捷设置与自定义低调标题。
完整改动见 [CHANGELOG.md](./CHANGELOG.md)。

接下来想做的事：

- [ ] Windows 与 macOS 之外的系统级检测（Linux 的会议/全屏）
- [ ] 手动枚举输出设备（目前只能纠正「见过的设备」）
- [ ] 提醒模板市场 / 更丰富的默认模板
- [ ] 无障碍与键盘操作的进一步覆盖

欢迎通过 [Issues](https://github.com/JudyOne1/SoftNotify/issues) 报告问题、提出交互建议或分享使用场景。

## 参与贡献

你可以从修复问题、改进默认提醒模板、补充跨平台验证或优化无障碍体验开始。提交改动前请确保 TypeScript、Vitest 与 Rust 测试通过。

## License

[MIT](./LICENSE) © SoftNotify contributors
