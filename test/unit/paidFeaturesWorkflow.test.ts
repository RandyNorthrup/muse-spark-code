// Real-code workflow coverage for PaidFeatureGate, PaidUsage, recordPaidUse,
// paidStateOf, webSearchPriceUsd, and isValidTaskUsage in src/core/paid/paidFeatures.ts.
import { describe, expect, it } from 'vitest'
import {
  isValidTaskUsage,
  PaidFeatureGate,
  paidStateOf,
  PaidUsage,
  recordPaidUse,
  webSearchPriceUsd,
} from '../../src/core/paid/paidFeatures'
import type { RecordedCall, UsageRecording } from '../../src/core/usage/recording'
import {
  MODEL_API_IMAGE_MODEL,
  MUSE_VOICE_MODEL,
  UI_TEXT,
  USAGE_JOURNAL_VERSION,
  type PaidFeature,
} from '../../src/shared/constants'
import { freezePaidQuote, searchSettlement } from '../../src/shared/paid'
import { Usd } from '../../src/shared/usd'
import type { UsageRecord } from '../../src/shared/usageJournal'
import { levelLogger, type LoggedMessage } from './helpers/collectingLogger'

const PRICED_MODEL = 'muse-spark-1.3'
const UNPRICED_MODEL = 'custom-unpriced-model'

interface GateHarness {
  readonly settings: Map<PaidFeature, boolean>
  readonly accepted: Set<PaidFeature>
  readonly logs: LoggedMessage[]
  readonly confirmedPrompts: PaidFeature[]
  isFocused: boolean
  isTeamReady: boolean
  available: (feature: PaidFeature) => boolean
  defaultOn: (feature: PaidFeature) => boolean
  confirmAnswer: (feature: PaidFeature) => Promise<boolean>
  readonly gate: PaidFeatureGate
}

function createGateHarness(asksOnFirstUse?: ReadonlySet<PaidFeature>): GateHarness {
  const settings = new Map<PaidFeature, boolean>()
  let accepted = new Set<PaidFeature>()
  const logs: LoggedMessage[] = []
  const confirmedPrompts: PaidFeature[] = []
  const state = {
    isFocused: true,
    isTeamReady: false,
    available: (_feature: PaidFeature) => true,
    defaultOn: (_feature: PaidFeature) => false,
    confirmAnswer: (_feature: PaidFeature) => Promise.resolve(true),
  }
  const gate = new PaidFeatureGate({
    isSettingOn: (feature) => settings.get(feature) ?? false,
    isTeamAvailable: () => state.isTeamReady,
    isAvailable: (feature) => state.available(feature),
    isDefaultOn: (feature) => state.defaultOn(feature),
    setSetting: (feature, isOn) => {
      settings.set(feature, isOn)
      return Promise.resolve()
    },
    readAccepted: () => accepted,
    writeAccepted: (next) => {
      accepted = new Set(next)
      return Promise.resolve()
    },
    confirm: async (feature) => {
      confirmedPrompts.push(feature)
      return await state.confirmAnswer(feature)
    },
    isWindowFocused: () => state.isFocused,
    ...(asksOnFirstUse !== undefined && { asksOnFirstUse }),
    log: levelLogger(logs),
  })
  return {
    settings,
    get accepted() {
      return accepted
    },
    logs,
    confirmedPrompts,
    get isFocused() {
      return state.isFocused
    },
    set isFocused(value: boolean) {
      state.isFocused = value
    },
    get isTeamReady() {
      return state.isTeamReady
    },
    set isTeamReady(value: boolean) {
      state.isTeamReady = value
    },
    get available() {
      return state.available
    },
    set available(fn: (feature: PaidFeature) => boolean) {
      state.available = fn
    },
    get defaultOn() {
      return state.defaultOn
    },
    set defaultOn(fn: (feature: PaidFeature) => boolean) {
      state.defaultOn = fn
    },
    get confirmAnswer() {
      return state.confirmAnswer
    },
    set confirmAnswer(fn: (feature: PaidFeature) => Promise<boolean>) {
      state.confirmAnswer = fn
    },
    gate,
  }
}

function usageRecord(
  id: string,
  overrides: Partial<UsageRecord> & Pick<UsageRecord, 'kind'>,
): UsageRecord {
  return {
    v: USAGE_JOURNAL_VERSION,
    type: 'usage',
    id,
    at: 1_700_000_000_000,
    startedAt: 1_700_000_000_000,
    day: '2026-10-22',
    timezoneOffsetMins: 0,
    client: 'vscode',
    backend: 'modelApi',
    provider: 'meta',
    model: PRICED_MODEL,
    tokens: { input: 100, output: 50 },
    cost: { usd: Usd.from('0.01').toAmount(), certainty: 'computed' },
    outcome: 'completed',
    ...overrides,
  }
}

describe('PaidFeatureGate workflow', () => {
  it('enforces availability, default-on, asks-on-first-use, teamWorkers, judge, and review reconciliation', async () => {
    const h = createGateHarness(new Set<PaidFeature>(['tab']))
    let changeCount = 0
    const stopListening = h.gate.onDidChange(() => {
      changeCount += 1
    })

    // hookModels is available by default once its setting is on.
    h.settings.set('hookModels', true)
    expect(h.gate.isOn('hookModels')).toBe(true)

    // teamWorkers requires both its setting and isTeamAvailable().
    h.settings.set('teamWorkers', true)
    expect(h.gate.isOn('teamWorkers')).toBe(false)
    h.isTeamReady = true
    expect(h.gate.isOn('teamWorkers')).toBe(true)

    // Unfocused review retires stale teamWorkers acceptance, forgets turned-off acceptances,
    // auto-accepts asksOnFirstUse features, and defers turn-on confirmations.
    h.accepted.add('teamWorkers')
    h.accepted.add('imageGeneration')
    h.settings.set('imageGeneration', false)
    h.settings.set('tab', true)
    h.settings.set('webSearch', true)
    h.settings.set('judge', true)
    h.isFocused = false
    await h.gate.review()
    expect(h.accepted.has('teamWorkers')).toBe(false)
    expect(h.accepted.has('imageGeneration')).toBe(false)
    expect(h.gate.isOn('tab')).toBe(true)
    expect(h.confirmedPrompts).toEqual([])
    expect(h.gate.isOn('webSearch')).toBe(false)
    expect(h.gate.isOn('judge')).toBe(false)

    // Focused review asks for webSearch (never judge): accept keeps it on; declining turns setting off.
    h.settings.set('voice', true)
    h.isFocused = true
    h.confirmAnswer = (feature) => Promise.resolve(feature === 'webSearch')
    await h.gate.review()
    expect(h.confirmedPrompts).toEqual(['webSearch', 'voice'])
    expect(h.gate.isOn('webSearch')).toBe(true)
    expect(h.gate.isOn('voice')).toBe(false)
    expect(h.settings.get('voice')).toBe(false)

    // acceptJudgePrice enables judge only while its setting is on.
    expect(await h.gate.acceptJudgePrice()).toBe(true)
    expect(h.gate.isOn('judge')).toBe(true)
    h.settings.set('judge', false)
    expect(await h.gate.acceptJudgePrice()).toBe(false)

    expect(h.gate.features()).toContain('webSearch')
    expect(h.gate.features()).toContain('tab')
    expect(changeCount).toBeGreaterThan(0)
    stopListening()
  })

  it('handles turnOn re-entrancy, declines, unavailable features, asksOnFirstUse, teamWorkers, and turnOff', async () => {
    const h = createGateHarness(new Set<PaidFeature>(['tab']))
    h.available = (feature) => feature !== 'scheduledPrompts'

    // Unavailable feature refuses turnOn.
    expect(await h.gate.turnOn('scheduledPrompts')).toBe(false)

    // asksOnFirstUse turns on without prompting.
    expect(await h.gate.turnOn('tab')).toBe(true)
    expect(h.confirmedPrompts).toEqual([])
    expect(await h.gate.turnOn('tab')).toBe(true)

    // teamWorkers refuses while team is unavailable, succeeds once available without storing acceptance.
    expect(await h.gate.turnOn('teamWorkers')).toBe(false)
    h.isTeamReady = true
    expect(await h.gate.turnOn('teamWorkers')).toBe(true)
    expect(h.accepted.has('teamWorkers')).toBe(false)

    // Concurrent turnOn for the same feature rejects the second caller while modal is open.
    const modal = Promise.withResolvers<boolean>()
    h.confirmAnswer = () => modal.promise
    const firstTurnOn = h.gate.turnOn('imageGeneration')
    expect(await h.gate.turnOn('imageGeneration')).toBe(false)
    modal.resolve(false)
    expect(await firstTurnOn).toBe(false)
    expect(h.gate.isOn('imageGeneration')).toBe(false)

    // Confirmed turnOn accepts and enables; turnOff clears both setting and acceptance.
    h.confirmAnswer = () => Promise.resolve(true)
    expect(await h.gate.turnOn('imageGeneration')).toBe(true)
    expect(h.gate.isOn('imageGeneration')).toBe(true)
    await h.gate.turnOff('imageGeneration')
    expect(h.gate.isOn('imageGeneration')).toBe(false)
    expect(h.settings.get('imageGeneration')).toBe(false)
    expect(h.accepted.has('imageGeneration')).toBe(false)
  })
})

describe('PaidUsage, recordPaidUse, webSearchPriceUsd, and task usage validation', () => {
  it('computes search prices, validates task usage, and records unit-billed paid calls', () => {
    expect(webSearchPriceUsd(PRICED_MODEL)).toBeDefined()
    expect(webSearchPriceUsd(UNPRICED_MODEL)).toBeUndefined()

    expect(isValidTaskUsage({ inputTokens: 10, outputTokens: 5, cachedTokens: 4 })).toBe(true)
    expect(isValidTaskUsage({ inputTokens: 10, outputTokens: 5, cachedTokens: 12 })).toBe(false)
    expect(isValidTaskUsage({ inputTokens: 1.5, outputTokens: 2, cachedTokens: 0 }, true)).toBe(
      false,
    )
    expect(isValidTaskUsage({ inputTokens: 1.5, outputTokens: 2, cachedTokens: 0 }, false)).toBe(
      true,
    )

    const noted: RecordedCall[] = []
    const recording: UsageRecording = {
      note: (_account, call) => {
        noted.push(call)
      },
      limit: () => undefined,
      today: () => Promise.resolve([]),
      flush: () => Promise.resolve(),
    }
    recordPaidUse(recording, 'webSearch', 0)
    recordPaidUse(recording, 'subagents', 2)
    recordPaidUse(recording, 'webSearch', 2)
    recordPaidUse(recording, 'imageGeneration', 1)
    recordPaidUse(recording, 'voice', 7.5)
    expect(noted).toHaveLength(3)
    expect(noted[0]).toMatchObject({ kind: 'search', model: 'web_search', units: { searches: 2 } })
    expect(noted[1]).toMatchObject({
      kind: 'image',
      model: MODEL_API_IMAGE_MODEL,
      units: { images: 1 },
    })
    expect(noted[2]).toMatchObject({
      kind: 'voice',
      model: MUSE_VOICE_MODEL,
      units: { audioSeconds: 7.5 },
    })
  })

  it('restores historical usage once, tallies searches/voice/images, and settles per-feature receipts', () => {
    const logs: LoggedMessage[] = []
    const usage = new PaidUsage(levelLogger(logs))
    let notifications = 0
    const stop = usage.onDidChange(() => {
      notifications += 1
    })

    // Live addition before restore is preserved when restore merges settled history.
    usage.add('imageGeneration', 1)
    usage.add('imageGeneration', 0)
    usage.restore([
      usageRecord('r1', { kind: 'search', units: { searches: 3 } }),
      usageRecord('r2', { kind: 'image', units: { images: 2 } }),
      usageRecord('r3', {
        kind: 'image',
        units: { images: 5 },
        cost: { certainty: 'uncertain' },
      }),
      usageRecord('r4', { kind: 'voice', units: { audioSeconds: 12 } }),
      usageRecord('r5', { kind: 'schedule' }),
      usageRecord('r6', { kind: 'subagent', tokens: { input: 200, output: 100 } }),
      usageRecord('r7', {
        kind: 'reviewer',
        tokens: { input: 50, output: 25 },
        cost: { certainty: 'uncertain' },
      }),
      usageRecord('r8', { kind: 'bestOfN', session: 'bon-a', tokens: { input: 300, output: 50 } }),
      usageRecord('r9', {
        kind: 'bestOfN',
        session: 'bon-b',
        tokens: { input: 100, output: 20 },
        cost: { certainty: 'uncertain' },
      }),
    ])
    // Second restore is a no-op.
    usage.restore([usageRecord('r10', { kind: 'schedule' })])
    expect(usage.current).toMatchObject({
      webSearches: 3,
      images: 3,
      voiceSeconds: 12,
      scheduledRuns: 1,
      subagentRequests: 1,
      subagentTokens: 300,
      autoReviews: 1,
      autoReviewUnknownRequests: 1,
      bestOfNAttempts: 2,
      bestOfNRequests: 2,
      bestOfNUnknownRequests: 1,
    })

    // Web search tariff validation and aggregation (both UsdAmount and SearchSettlement).
    expect(() => {
      usage.add('webSearch', 1)
    }).toThrow('Search use needs a verified tariff')
    const tariffA = Usd.from('0.01').toAmount()
    const tariffB = Usd.from('0.025').toAmount()
    const quote = freezePaidQuote({
      id: 'q-1',
      feature: 'webSearch',
      provider: 'meta',
      model: PRICED_MODEL,
      modelRevision: 1,
      tariffUsd: tariffA,
      unit: 'search',
      capturedAt: 1000,
    })
    usage.add('webSearch', 2, tariffA)
    usage.add('webSearch', 1, searchSettlement(quote, 1, true))
    usage.add('webSearch', 1, tariffB)
    expect(usage.current.webSearchCharges).toEqual([
      { units: 3, priceUsd: tariffA },
      { units: 1, priceUsd: tariffB },
    ])

    // Voice batch rejects non-finite or negative durations and preserves fractional seconds.
    expect(() => {
      usage.addVoiceBatch(-1)
    }).toThrow(UI_TEXT.media.durationUnknown)
    usage.addVoiceBatch(2.5)
    expect(usage.current.voiceSeconds).toBe(14.5)

    // Per-feature receipt settlement and unpriced/invalid error guards.
    const valid = { inputTokens: 1000, outputTokens: 200, cachedTokens: 100 }
    const bad = { inputTokens: -1, outputTokens: 0, cachedTokens: 0 }

    // Unmatched receipts are no-ops.
    usage.addJudgeReceipt(valid, Usd.from('0.005').toAmount())
    usage.addLegalExplanationUsage(PRICED_MODEL, valid)
    usage.addSubagentUsage(PRICED_MODEL, valid)
    usage.addTeamWorkerUsage(PRICED_MODEL, valid)
    usage.addHookModelUsage(PRICED_MODEL, valid)
    usage.addTabUsage(PRICED_MODEL, valid)

    // Matched receipts settle unknown counters and accumulate tokens + exact USD.
    usage.add('judge', 1)
    usage.addJudgeUsage(PRICED_MODEL, valid)
    expect(usage.current.judgeUnknownRequests).toBe(0)
    expect(usage.current.judgeTokens).toBe(1200)

    usage.addReviewerUsage(PRICED_MODEL, valid)
    expect(usage.current.autoReviewUnknownRequests).toBe(0)

    usage.add('legalExplanation', 1)
    usage.addLegalExplanationUsage(PRICED_MODEL, valid)
    expect(usage.current.legalExplanationUnknownRequests).toBe(0)

    usage.add('subagents', 1)
    usage.addSubagentUsage(PRICED_MODEL, valid)
    expect(usage.current.subagentUnknownRequests).toBe(0)

    usage.add('teamWorkers', 1)
    usage.addTeamWorkerUsage(PRICED_MODEL, valid)
    expect(usage.current.teamWorkerUnknownRequests).toBe(0)

    usage.addHookModelRun()
    usage.addHookModelUsage(PRICED_MODEL, valid)
    expect(usage.current.hookModelUnknownRequests).toBe(0)

    usage.addTabRequest()
    usage.addTabUsage(PRICED_MODEL, valid)
    expect(usage.current.tabUnknownRequests).toBe(0)
    expect(usage.current.tabCachedTokens).toBe(100)

    usage.addBestOfNRequest()
    usage.addBestOfNUsage(PRICED_MODEL, valid)
    expect(usage.current.bestOfNUnknownRequests).toBe(1)

    // Unpriced models without explicit costUsd and invalid token counts throw.
    expect(() => {
      usage.addReviewerUsage(UNPRICED_MODEL, valid)
    }).toThrow('unpriced')
    expect(() => {
      usage.addReviewerUsage(PRICED_MODEL, bad)
    }).toThrow('nonnegative')
    expect(() => {
      usage.addSubagentUsage(UNPRICED_MODEL, valid)
    }).toThrow('unpriced')
    expect(() => {
      usage.addSubagentUsage(PRICED_MODEL, bad)
    }).toThrow('finite and nonnegative')
    expect(() => {
      usage.addTeamWorkerUsage(UNPRICED_MODEL, valid)
    }).toThrow('unpriced')
    expect(() => {
      usage.addTeamWorkerUsage(PRICED_MODEL, bad)
    }).toThrow('nonnegative')
    expect(() => {
      usage.addHookModelUsage(UNPRICED_MODEL, valid)
    }).toThrow('unpriced')
    expect(() => {
      usage.addHookModelUsage(PRICED_MODEL, bad)
    }).toThrow('nonnegative')
    expect(() => {
      usage.addTabUsage(UNPRICED_MODEL, valid)
    }).toThrow('unpriced')
    expect(() => {
      usage.addTabUsage(PRICED_MODEL, bad)
    }).toThrow('nonnegative')
    expect(() => {
      usage.addBestOfNUsage(UNPRICED_MODEL, valid)
    }).toThrow('unpriced')
    expect(() => {
      usage.addBestOfNUsage(PRICED_MODEL, bad)
    }).toThrow('nonnegative')

    const gateHarness = createGateHarness()
    gateHarness.settings.set('hookModels', true)
    const state = paidStateOf(gateHarness.gate, usage, true, ['webSearch'])
    expect(state.features).toEqual(['hookModels'])
    expect(state.isKeyStored).toBe(true)
    expect(state.alwaysAllowed).toEqual(['webSearch'])
    expect(notifications).toBeGreaterThan(5)
    stop()
  })
})
