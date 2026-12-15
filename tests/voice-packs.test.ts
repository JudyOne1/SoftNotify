import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_VOICE_PACK, isKnownVoicePack, VOICE_PACKS } from '../src/renderer/audio/voice-packs'

const voicesDir = join(process.cwd(), 'public', 'voices')
const variantPacks = ['softnotify-zh-jitangmei', 'softnotify-zh-vvxi', 'softnotify-zh-tuanzi']

describe('v5 语音包素材一致性', () => {
  it('默认包保持 Serena 原版，四个包都登记在设置元数据里', () => {
    expect(DEFAULT_VOICE_PACK).toBe('softnotify-zh-announce')
    expect(VOICE_PACKS.map((pack) => pack.id)).toEqual([
      'softnotify-zh-announce',
      ...variantPacks
    ])
    expect(isKnownVoicePack('softnotify-zh-vvxi')).toBe(true)
    expect(isKnownVoicePack('not-installed')).toBe(false)
  })

  it('旧包 v4.2 保留原样（无 variants）', () => {
    const manifest = JSON.parse(readFileSync(join(voicesDir, 'softnotify-zh-announce', 'manifest.json'), 'utf8'))
    expect(manifest.version).toBe('4.2.0')
    expect(manifest.variants).toBeUndefined()
    expect(existsSync(join(voicesDir, 'softnotify-zh-announce', 'clips', 'generic.ogg'))).toBe(true)
  })

  for (const pack of variantPacks) {
    it(`${pack}：20 槽位、70 条变体，manifest 与 OGG 一一对应`, () => {
      const dir = join(voicesDir, pack)
      for (const file of ['manifest.json', 'source-texts.json', 'NOTICE.txt']) {
        expect(existsSync(join(dir, file)), `${pack}/${file}`).toBe(true)
      }
      const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
      expect(manifest.version).toBe('5.0.0')
      expect(manifest.total_clips).toBe(70)
      const slots = Object.entries(manifest.variants) as Array<[string, Array<{ stem: string } | string>]>
      expect(slots).toHaveLength(20)
      let total = 0
      for (const [slot, items] of slots) {
        expect(items.length, `${slot} 至少 3 条变体`).toBeGreaterThanOrEqual(3)
        for (const item of items) {
          const stem = typeof item === 'string' ? item : item.stem
          expect(existsSync(join(dir, 'clips', `${stem}.ogg`)), `${slot} → ${stem}`).toBe(true)
          total += 1
        }
      }
      expect(total).toBe(70)
    })
  }
})
