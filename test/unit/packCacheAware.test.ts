// RLF-PACKCACHE (2026-12-05): prefix-cache-aware ObservationPack (arXiv:2611.22238),
// AutoCompact 12h + long-context cache rates, and provider-recommended compaction
// defaults with uncapped user overrides (owner 2026-12-05 rule, D121).
import { describe, expect, it } from 'vitest'
import { AutoCompact, type AutoCompactInput } from '../../src/core/backends/modelapi/autoCompact'
import {
  PROVIDER_COMPACTION_DEFAULTS,
  resolveCompactionDefaults,
} from '../../src/core/backends/modelapi/compactionDefaults'
import {
  ObservationPack,
  type PackCachePolicy,
} from '../../src/core/backends/modelapi/observationPacking'
import { restoredToolText, type InputItem } from '../../src/core/backends/modelapi/schemas'
import {
  AUTO_COMPACTION_MIN_OCCUPANCY,
  AUTO_COMPACTION_NEAR_WINDOW,
  COMPACTION_TAIL_MAX_TOKENS,
  OBS_PACK_THRESHOLD_CHARS,
  OBS_PACK_WHOLE_SENDS,
  OPENAI_CACHE_WRITE_12H_MULTIPLE,
  SHELL_PACKED_MAX_CHARS,
} from '../../src/shared/constants'

function bigOutput(callId: string, chars = OBS_PACK_THRESHOLD_CHARS + 12_000): InputItem {
  const line = `${callId}: measured output line 0123456789abcdef\n`
  const repeated = line.repeat(Math.ceil(chars / line.length)).slice(0, chars)
  return {
    type: 'function_call_output',
    call_id: callId,
    output: restoredToolText(repeated),
  }
}

function userText(text: string): InputItem {
  return { type: 'message', role: 'user', content: [{ type: 'input_text', text }] }
}

function outputText(items: readonly InputItem[], callId: string): string {
  const found = items.find(
    (item): item is InputItem & { type: 'function_call_output' } =>
      item.type === 'function_call_output' && item.call_id === callId,
  )
  if (found === undefined || typeof found.output !== 'string') {
    throw new Error(`missing function_call_output for ${callId}`)
  }
  return found.output
}

function readyCompact(): AutoCompact {
  const compact = new AutoCompact()
  compact.noteTodos([
    { text: 'step 1', status: 'inProgress' },
    { text: 'step 2', status: 'pending' },
  ])
  for (let i = 0; i < 50; i += 1) compact.noteRequest()
  compact.noteTodos([
    { text: 'step 1', status: 'completed' },
    { text: 'step 2', status: 'pending' },
  ])
  return compact
}

describe('cache-aware ObservationPack (RLF-PACKCACHE)', () => {
  it('keeps warm historical outputs whole at 25x (Muse Ember) and 80x (Claude Fable) ratios when break-even fails', () => {
    const emberWarm: PackCachePolicy = {
      prefixCached: true,
      cacheCold: false,
      writeRate: 0.1,
      readRate: 0.004, // 25x write:read
      expectedRemainingRequests: 8,
    }
    const fableWarm: PackCachePolicy = {
      prefixCached: true,
      cacheCold: false,
      writeRate: 8,
      readRate: 0.1, // 80x write:read
      expectedRemainingRequests: 40,
    }
    for (const policy of [emberWarm, fableWarm]) {
      const pack = new ObservationPack()
      const out = bigOutput('c1', 20_000)
      const tail = userText('x'.repeat(80_000))
      const history: InputItem[] = [out, tail]
      for (let i = 0; i < OBS_PACK_WHOLE_SENDS + 3; i += 1) {
        const projected = pack.project(history, policy)
        expect(outputText(projected, 'c1').length).toBe(20_000)
        pack.noteSent(projected, policy)
      }
      expect(pack.packedCallIds()).toEqual([])
      expect(pack.savings()).toBe(0)
      expect(pack.invalidatedTokens()).toBe(0)
    }
  })

  it('defers warm swaps when remaining horizon is unknown, then promotes in one batch at a cold boundary with zero invalidation', () => {
    const warmUnknown: PackCachePolicy = {
      prefixCached: true,
      cacheCold: false,
      writeRate: 4,
      readRate: 0.2,
    }
    const pack = new ObservationPack()
    const history: InputItem[] = [
      bigOutput('c1', 16_000),
      userText('middle'),
      bigOutput('c2', 16_000),
    ]
    for (let i = 0; i < OBS_PACK_WHOLE_SENDS + 1; i += 1) {
      const projected = pack.project(history, warmUnknown)
      expect(outputText(projected, 'c1').length).toBe(16_000)
      expect(outputText(projected, 'c2').length).toBe(16_000)
      pack.noteSent(projected, warmUnknown)
    }
    expect(pack.packedCallIds()).toEqual([])

    const coldProjected = pack.project(history, { ...warmUnknown, cacheCold: true })
    expect(outputText(coldProjected, 'c1').length).toBeLessThan(16_000)
    expect(outputText(coldProjected, 'c2').length).toBeLessThan(16_000)
    expect(pack.packedCallIds()).toEqual(['c1', 'c2'])
    expect(pack.invalidatedTokens()).toBe(0)
  })

  it('packs only a profitable trailing suffix while leaving an expensive deep prefix untouched, recording invalidated suffix tokens', () => {
    const policy: PackCachePolicy = {
      prefixCached: true,
      cacheCold: false,
      writeRate: 1,
      readRate: 0.1, // 10x write:read -> rewrite penalty 0.9 * suffix vs saving 0.1 * saved * rem
      expectedRemainingRequests: 30,
    }
    const pack = new ObservationPack()
    // c1 sits behind 200,000 chars (~50k tokens) of cached prose, so swapping c1 loses money.
    // c2 sits at the end of the sent prefix with ~0 extra suffix, so swapping c2 is strongly profitable.
    const history: InputItem[] = [
      bigOutput('c1', 16_000),
      userText('k'.repeat(200_000)),
      bigOutput('c2', 40_000),
    ]
    for (let i = 0; i < OBS_PACK_WHOLE_SENDS; i += 1) {
      pack.noteSent(pack.project(history, policy), policy)
    }
    const projected = pack.project(history, policy)
    expect(outputText(projected, 'c1').length).toBe(16_000)
    expect(outputText(projected, 'c2').length).toBeLessThan(40_000)
    expect(pack.packedCallIds()).toEqual(['c2'])
    expect(pack.invalidatedTokens()).toBeGreaterThan(0)
  })

  it('still packs ingestion-time outputs (markEarly and > SHELL_PACKED_MAX_CHARS) immediately on send 1 with zero invalidation', () => {
    const warm: PackCachePolicy = {
      prefixCached: true,
      cacheCold: false,
      writeRate: 8,
      readRate: 0.1,
      expectedRemainingRequests: 1,
    }
    const pack = new ObservationPack()
    pack.markEarly('early-1')
    const projected = pack.project(
      [bigOutput('early-1', 16_000), bigOutput('huge-1', SHELL_PACKED_MAX_CHARS + 4096)],
      warm,
    )
    expect(outputText(projected, 'early-1').length).toBeLessThan(16_000)
    expect(outputText(projected, 'huge-1').length).toBeLessThan(SHELL_PACKED_MAX_CHARS)
    expect(pack.invalidatedTokens()).toBe(0)
  })

  it('keeps legacy immediate packing when prefixCached is false', () => {
    const pack = new ObservationPack()
    const history: InputItem[] = [bigOutput('u1', 16_000)]
    for (let i = 0; i < OBS_PACK_WHOLE_SENDS; i += 1) {
      pack.noteSent(pack.project(history, { prefixCached: false }), { prefixCached: false })
    }
    expect(outputText(pack.project(history, { prefixCached: false }), 'u1').length).toBeLessThan(
      16_000,
    )
    expect(pack.invalidatedTokens()).toBe(0)
  })
})

describe('AutoCompact 12h duration and long-context cache rates', () => {
  const base: Omit<AutoCompactInput, 'pricing'> = {
    contextTokens: 250_000,
    windowTokens: 260_000,
    removableTokens: 100_000,
    summaryTokens: 2000,
    summaryInputTokens: 250_000,
    summaryOutputTokens: 2000,
    summaryRequests: 1,
    cachedTokens: 200_000,
  }

  it('prices 12h cacheDuration using explicit cacheWrite12h or the 2.5x OpenAI multiple', () => {
    const explicit = readyCompact().decide({
      ...base,
      cacheDuration: '12h',
      pricing: {
        kind: 'priced',
        card: {
          input: 4,
          cachedInput: 0.2,
          cacheWrite12h: 12,
          output: 20,
          source: 'catalogue',
        },
      },
    })
    expect(explicit?.writeReadRatio).toBeCloseTo(12 / 0.2)

    const fallback = readyCompact().decide({
      ...base,
      cacheDuration: '12h',
      pricing: {
        kind: 'priced',
        card: {
          input: 4,
          cachedInput: 0.2,
          output: 20,
          source: 'catalogue',
        },
      },
    })
    expect(fallback?.writeReadRatio).toBeCloseTo((4 * OPENAI_CACHE_WRITE_12H_MULTIPLE) / 0.2)
  })

  it('uses longContextTier cachedInput and cacheWrite rates when context reaches fromTokens', () => {
    const decision = readyCompact().decide({
      ...base,
      contextTokens: 350_000,
      windowTokens: 360_000,
      removableTokens: 100_000,
      summaryTokens: 2000,
      // post-compaction writtenTokens = 252,000 >= 200,001 -> long-context tier applies
      summaryInputTokens: 350_000,
      pricing: {
        kind: 'priced',
        card: {
          input: 0.1,
          cachedInput: 0.004,
          output: 0.5,
          longContextTier: {
            fromTokens: 200_001,
            input: 0.3,
            cachedInput: 0.012,
            output: 1.5,
          },
          source: 'catalogue',
        },
      },
    })
    // Long-context write/read ratio is 0.3 / 0.012 = 25 (NOT 0.3 / 0.004 = 75).
    expect(decision?.writeReadRatio).toBeCloseTo(25)
    expect(decision?.saving).toBeCloseTo(98_000 * 0.012)
  })
})

describe('provider-recommended compaction defaults (uncapped user overrides)', () => {
  it('cites a valid docUrl and readOn date for every provider entry', () => {
    expect(PROVIDER_COMPACTION_DEFAULTS.length).toBeGreaterThanOrEqual(4)
    for (const row of PROVIDER_COMPACTION_DEFAULTS) {
      expect(row.docUrl).toMatch(/^https:\/\//)
      expect(row.readOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  it('returns documented defaults per provider and scales Meta on smaller windows', () => {
    expect(resolveCompactionDefaults('meta', 1_048_576)).toMatchObject({
      nearWindowTokens: 900_000,
      source: 'provider',
    })
    expect(resolveCompactionDefaults('meta', 26_000).nearWindowTokens).toBe(
      Math.floor(26_000 * (900_000 / 1_048_576)),
    )
    expect(resolveCompactionDefaults('anthropic', 1_000_000)).toMatchObject({
      nearWindowTokens: 150_000,
      minOccupancyTokens: 50_000,
      source: 'provider',
    })
    expect(resolveCompactionDefaults('openai', 400_000)).toMatchObject({
      nearWindowTokens: 342_000, // 400,000 * 0.855
      source: 'provider',
    })
    expect(resolveCompactionDefaults('gemini', 1_048_576)).toMatchObject({
      minOccupancyTokens: Math.floor(1_048_576 * 0.5),
      preserveTailTokens: Math.floor(1_048_576 * 0.3), // not clamped to 20,000
      source: 'provider',
    })
    expect(resolveCompactionDefaults('deepseek', 128_000)).toMatchObject({
      nearWindowTokens: Math.floor(128_000 * AUTO_COMPACTION_NEAR_WINDOW),
      minOccupancyTokens: Math.floor(128_000 * AUTO_COMPACTION_MIN_OCCUPANCY),
      preserveTailTokens: Math.min(COMPACTION_TAIL_MAX_TOKENS, Math.floor(128_000 * 0.08)),
      source: 'fallback',
    })
  })

  it('honors arbitrary positive user overrides with no hardcoded upper cap (0 = provider default)', () => {
    expect(
      resolveCompactionDefaults('anthropic', 1_000_000, { thresholdTokens: 0, tailTokens: 0 }),
    ).toMatchObject({ nearWindowTokens: 150_000, source: 'provider' })
    expect(
      resolveCompactionDefaults('anthropic', 1_000_000, {
        thresholdTokens: 750_000,
        tailTokens: 250_000,
      }),
    ).toMatchObject({
      nearWindowTokens: 750_000,
      preserveTailTokens: 250_000,
      source: 'user',
    })
  })
})
