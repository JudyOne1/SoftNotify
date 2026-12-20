import { describe, expect, it } from 'vitest'
import { buildKegelSession, evaluateKegelSession, formatKegelClock } from '@shared/kegel-charts'

describe('kegel medical session schedule', () => {
  it('defaults to 3s squeeze + 3s relax × 10 reps', () => {
    const session = buildKegelSession()
    expect(session.holdSec).toBe(3)
    expect(session.reps).toBe(10)
    expect(session.bars).toHaveLength(10)
    expect(session.durationMs).toBe(session.leadInMs + 10 * 6000)

    // 每条严格间隔 6 秒（3 秒收紧 + 3 秒放松）
    for (let i = 0; i < session.bars.length; i++) {
      const bar = session.bars[i]
      expect(bar.rep).toBe(i + 1)
      expect(bar.holdMs).toBe(3000)
      expect(bar.endMs - bar.startMs).toBe(3000)
      if (i > 0) {
        expect(bar.startMs - session.bars[i - 1].endMs).toBe(3000)
      }
    }
  })

  it('evaluates ready, squeeze, relax, and finished states accurately', () => {
    const session = buildKegelSession(3, 10)

    // 准备倒计时
    const ready = evaluateKegelSession(session, 200)
    expect(ready.inLeadIn).toBe(true)
    expect(ready.phase).toBe('ready')
    expect(ready.isSqueezing).toBe(false)
    expect(ready.completedReps).toBe(0)

    // 第 1 次收紧第 1 秒（剩余 3 秒）
    const squeeze1 = evaluateKegelSession(session, session.leadInMs + 100)
    expect(squeeze1.inLeadIn).toBe(false)
    expect(squeeze1.phase).toBe('squeeze')
    expect(squeeze1.isSqueezing).toBe(true)
    expect(squeeze1.currentRep).toBe(1)
    expect(squeeze1.phaseSecondsLeft).toBe(3)
    expect(squeeze1.completedReps).toBe(0)

    // 第 1 次放松阶段（第 3.2 秒 -> 放松还剩 3 秒，已完成 1 次收紧）
    const relax1 = evaluateKegelSession(session, session.leadInMs + 3200)
    expect(relax1.phase).toBe('relax')
    expect(relax1.isSqueezing).toBe(false)
    expect(relax1.currentRep).toBe(1)
    expect(relax1.phaseSecondsLeft).toBe(3)
    expect(relax1.completedReps).toBe(1)

    // 第 5 次收紧中（5s 参数同样生效）
    const custom = buildKegelSession(5, 15)
    const sq5 = evaluateKegelSession(custom, custom.leadInMs + 4 * 10_000 + 2500)
    expect(sq5.currentRep).toBe(5)
    expect(sq5.phase).toBe('squeeze')
    expect(sq5.phaseSecondsLeft).toBe(3)

    // 结束态
    const done = evaluateKegelSession(session, session.durationMs + 50)
    expect(done.finished).toBe(true)
    expect(done.completedReps).toBe(10)
    expect(done.progressPercent).toBe(100)
    expect(done.remainingMs).toBe(0)
  })

  it('formats countdown clocks cleanly', () => {
    expect(formatKegelClock(60_000)).toBe('01:00')
    expect(formatKegelClock(5_000)).toBe('00:05')
    expect(formatKegelClock(0)).toBe('00:00')
  })
})
