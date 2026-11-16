# SoftNotify voice packs

The renderer plays only pre-generated `.ogg` clips from this directory. A pack contains
`manifest.json`, `NOTICE.txt`, `source-texts.json`, and `clips/<id>__<level>.ogg`.
Missing clips are ignored and the normal notification sound still plays.

## Current pack: softnotify-zh-announce (v4.2)

- Qwen3-TTS-12Hz-1.7B-CustomVoice, built-in speaker Serena (Apache-2.0).
- 20 clips: 13 L1 + 7 L2. Some categories share L1/L2 text and differ only by tone.
- `hearing__L1` is an internal clip for the hearing-health reminder, not one of the 12 per-item categories.
- L1 = gentle; L2 = calm neutral. `voiceLevel` selects `id__L1` / `id__L2`.
- `clips/generic.ogg` is an alias of `generic__L1.ogg` for availability/preview probes; 21 OGG total.
- Audio clips are included in this repository and release builds. Model weights/Python runtime are not included; see `NOTICE.txt`.

The old `softnotify-zh-calm` pack (IndexTTS example reference, rejected) was archived to
`F:\archive\voice-packs\softnotify-zh-calm-2026-11-01`.
