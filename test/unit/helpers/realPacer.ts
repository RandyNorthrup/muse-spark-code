// A ModelApiPacing over real time: real Date.now, waits recorded and really
// slept over real timers. Shared so the duplication gate stays silent.
import { expect } from 'vitest'
import { ModelApiPacing } from '../../../src/core/backends/modelapi/pacing'

export function realRecordingPacer(): {
  readonly pacing: ModelApiPacing
  readonly waits: number[]
  readonly earlyShortfalls: number[]
} {
  const waits: number[] = []
  const earlyShortfalls: number[] = []
  const pacing = new ModelApiPacing({
    now: () => Date.now(),
    wait: (ms: number) => {
      waits.push(ms)
      const startedAt = Date.now()
      return new Promise<void>((done) =>
        setTimeout(() => {
          earlyShortfalls.push(Math.max(0, ms - (Date.now() - startedAt)))
          done()
        }, ms),
      )
    },
  })
  return { pacing, waits, earlyShortfalls }
}

/**
Real timers (libuv uv_now vs Date.now) can wake 1 ms early and sleep the
exact remainder (e.g. [250, 1], CI run 47618661935; [1999, 1], CI run
47961594356): require the first sleep alone to carry the derived wait (no
polling) and every follow-up sleep to stay within the previous timer's
early-wake shortfall.
*/
export function assertSleptPause(
  waits: readonly number[],
  earlyShortfalls: readonly number[],
  minFirstMs: number,
  maxFirstMs: number,
): void {
  expect(waits.length).toBeGreaterThanOrEqual(1)
  expect(waits.every((ms) => ms > 0)).toBe(true)
  expect(waits[0] ?? 0).toBeGreaterThan(minFirstMs)
  expect(waits[0] ?? 0).toBeLessThanOrEqual(maxFirstMs)
  for (let index = 1; index < waits.length; index += 1) {
    expect(waits[index] ?? 0).toBeLessThanOrEqual(earlyShortfalls[index - 1] ?? 0)
  }
}
