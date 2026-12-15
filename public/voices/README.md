# SoftNotify voice packs

The renderer plays only pre-generated `.ogg` clips from this directory. A pack contains
`manifest.json`, `NOTICE.txt`, `source-texts.json`, and `clips/`. Missing clips are ignored
and the normal notification sound still plays.

## Packs

| Pack id | UI label | Engine / voice | Clips |
| --- | --- | --- | --- |
| `softnotify-zh-announce` | 温柔播报 · 原版（默认） | Qwen3-TTS-12Hz-1.7B-CustomVoice / Serena（Apache-2.0） | 21 OGG（20 槽位 + `generic.ogg` alias） |
| `softnotify-zh-jitangmei` | 温柔播报 · 女声 A | Volcengine Seed TTS 3.0 / jitangmei | 70 OGG / 20 槽位 |
| `softnotify-zh-vvxi` | 温柔播报 · 女声 B | Volcengine Seed TTS 3.0 / vv_xi | 70 OGG / 20 槽位 |
| `softnotify-zh-tuanzi` | 温柔播报 · 女声 C | Volcengine Seed TTS 3.0 / tuanzi（团子 3.0） | 70 OGG / 20 槽位 |

- 每个包内只有一个音色（不混用）。
- L1 = 常规播报；L2 = 同一提醒第二次贪睡后的升级播报。只有 `water / eye / stretch / posture / rest / todo / generic` 有 L2；其余类别（`sleep / nap / offwork / focus-complete / break-end / hearing`）只有 L1，前端请求 L2 时会回退到同 id 的 L1 变体。
- `hearing__L1` 是听觉健康提醒的内部 clip，不占每条提醒的 12 类下拉。

## Formats

- **旧包（v4.2）**：`clips/<id>__<level>.ogg`（单文件/槽位），manifest 里是 `clips: { slot: text }`，没有 `variants`。
- **新包（v5.0.0）**：`clips/<slot>__v<n>.ogg`（每槽位 3~4 条变体），manifest 里是 `variants: { slot: [{ stem, text, ... }] }`。渲染层按槽位随机抽一条并避开上一次；某条播放失败会依次尝试同槽位其余变体，再回退到 L1 兜底。

## Licensing / AI disclosure

- `softnotify-zh-announce`（Serena / Qwen3-TTS）为 Apache-2.0。
- 三套新包为火山引擎 Seed TTS 3.0 预置音色经 API 生成的 **AI 合成语音**，非真人配音、未使用真人参考录音或声音克隆。公开随 MIT 包分发前需确认火山服务条款对生成音频再分发的许可；细节见各包 `NOTICE.txt` 与 `source-texts.json`。
- 音频素材随仓库与发布包分发；模型权重与推理脚本不包含在内。

The old `softnotify-zh-calm` pack (IndexTTS example reference, rejected) was archived to
`F:\archive\voice-packs\softnotify-zh-calm-2026-11-01`.
