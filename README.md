<div align="center">
  <img src="./src-tauri/icons/icon.png" alt="SoftNotify" width="144" />
  <h1>SoftNotify</h1>
  <p><strong>温和地提醒，不打断正在发生的事。</strong></p>
  <p>一款开源、轻量、本地优先的桌面提醒工具，以弹幕和轻提示音把提醒送到你眼前。</p>

  [![License](https://img.shields.io/github/license/JudyOne1/SoftNotify?style=flat-square)](./LICENSE)
  [![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white)](https://v2.tauri.app/)
  [![React](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
  [![GitHub stars](https://img.shields.io/github/stars/JudyOne1/SoftNotify?style=flat-square)](https://github.com/JudyOne1/SoftNotify/stargazers)
</div>

## 下载

前往 [GitHub Releases](https://github.com/JudyOne1/SoftNotify/releases/latest) 获取最新版本。

| 平台 | 安装包 | 状态 |
| --- | --- | --- |
| Windows x64 | NSIS 引导式安装程序 | 已验证 |
| macOS Apple Silicon | DMG | 实验性支持，未签名 |
| macOS Intel | DMG | 实验性支持，未签名 |
| Linux x64 | AppImage、DEB | 实验性支持 |

macOS 与 Linux 版本由 GitHub Actions 在对应原生系统上构建。Windows 专属的会议自动检测、全屏检测、空闲统计与耳机检测在其他平台上会自动降级，不影响基础提醒、日程、弹幕、专注模式与托盘功能。

为降低安全软件的行为误报，SoftNotify 不再发布直接从下载目录运行的 Windows 便携版。开机自启默认关闭，只有用户在设置中明确开启后才会注册系统启动项。

## 为什么是 SoftNotify

传统弹窗会抢焦点，系统通知又很容易被错过。SoftNotify 使用不会抢占输入焦点的桌面弹幕，让喝水、护眼、活动、日程与专注结束提醒自然经过屏幕，同时保留完成、稍后提醒和忽略等必要操作。

所有配置、历史与统计默认只保存在本机。应用常驻系统托盘，需要时打开，平时安静工作。

## 核心能力

| 能力 | 说明 |
| --- | --- |
| 温和弹幕 | 多车道防重叠、可调速度与显示区域，不抢占当前窗口焦点 |
| 四类提醒 | 间隔循环、每日/每周/指定日期日程、待办事项，外加模式整体切换 |
| 快捷响应 | 直接完成、稍后提醒或忽略；半透明胶囊样式可自由开关 |
| 语音播报 | 提醒到达时可念出内容，温柔播报语音包随应用分发，支持设成仅耳机时播放 |
| 待办清单 | 给一件事定时刻并设置提前提醒，完成项滑入已完成区并可撤销删除 |
| 专注模式 | 内置 25 / 45 / 60 分钟专注计时，专注期间自动静默其他提醒 |
| 场景模式 | 将工作、休息、周末等提醒组合保存为模式，按时间规则自动切换 |
| 智能免打扰 | 安静时段、全屏应用检测、Windows 会议状态检测，重要提醒可追到点 |
| 听觉健康 | 累计戴耳机时长达到间隔后提醒休息，只读输出设备，不录音 |
| 多屏控制 | 可选择全部屏幕、主屏或指定屏幕，并自定义弹幕垂直区域 |
| 本地回顾 | 提醒历史、每日打卡、连续达成、活跃热力图与专注统计均保存在本机 |
| 托盘快捷面板 | 查看运行状态、下一个提醒、今日进度，并快速暂停、补打卡或开始专注 |
| 新手引导 | 首启七步欢迎引导，主窗口另有聚光灯式引导，可随时重看 |

## 桌面交互

SoftNotify 将日常操作分成三个层次：

1. **托盘快捷面板**：查看状态、临时暂停、补打卡、开始专注。
2. **主窗口**：通过「大盘 / 统计 / 历史 / 提醒 / 设置」管理计划与长期偏好。
3. **弹幕浮层**：提醒到达时完成、稍后处理或忽略，不承载复杂配置。

这套结构让高频动作保持一步可达，同时避免把所有功能塞进一个冗长菜单。

设置页支持关键词搜索：记不清某项开关在哪，搜「耳机」「深色」「提前」这类词就能跳过去并高亮对应行。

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
| 语音合成 | Qwen3-TTS CustomVoice（离线预生成，随包分发） |

当前版本重点在 Windows 上验证。Tauri 架构同时为 macOS 与 Linux 构建预留了支持，相关平台仍需要进一步冒烟测试。

## 本地开发

准备 Node.js、Rust stable 工具链，以及平台所需的 Tauri 系统依赖。Windows 需要 WebView2。

```bash
git clone https://github.com/JudyOne1/SoftNotify.git
cd SoftNotify
npm install
npm run tauri dev
```

常用检查：

```bash
npm run check:settings-index   # 设置项索引是否与源码一致
npm run typecheck
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

测试用例是跨平台、跨时区跑的。CI 会在 Windows、macOS 与 Ubuntu 三个系统上分别编译 Rust，
其中 Windows 与 macOS 分支的系统调用互相看不见对方的编译错误，只有矩阵能挡住这类回归。

创建安装包：

```bash
npm run tauri build
```

## 数据与隐私

- 配置、提醒历史和统计保存在本机应用数据目录，默认不上传任何内容。
- SoftNotify 不要求账户，也不提供云同步。
- 更新检查只访问本项目的 GitHub Releases。
- 语音播报使用随包分发的预生成音频，本地不做语音合成，也不采集麦克风。
- 耳机检测只读取系统输出设备与播放状态，不录音、不分析音频。
- 配置支持导出与导入，便于换机迁移；Windows 当前沿用 `dev.notify.app` 作为应用标识，以保持已有用户数据兼容。

## 项目状态

SoftNotify 正在持续完善中，当前版本为 `0.8.0`。欢迎通过 [Issues](https://github.com/JudyOne1/SoftNotify/issues) 报告问题、提出交互建议或分享使用场景。

0.8.0 这一版主要收口了体验细节：弹幕外观可跟随明暗主题、欢迎页改版并补到七步引导、主窗口加入聚光灯式引导、内容区加了氛围光与统一的卡片层次，同时修掉了进页面误弹列表、开关误触发等交互问题。

## 参与贡献

你可以从修复问题、改进默认提醒模板、补充跨平台验证或优化无障碍体验开始。提交改动前请确保 TypeScript、Vitest 与 Rust 测试通过。

## License

[MIT](./LICENSE) © SoftNotify contributors
