import { describe, expect, it } from 'vitest'
import {
  askSchedulePaidConsent,
  createSchedulePaidScope,
  isScheduleConsentCurrent,
  PaidUseConsent,
  scheduleConsentFailure,
  type PaidNotKeptNotice,
  type PaidUseAnswer,
  type SchedulePaidIdentity,
} from '../../src/core/paid/paidConsent'
import { PaidAuthority, type PaidGrant } from '../../src/core/paid/paidAuthority'
import { DEFAULT_MODEL_ID, type PaidFeature, UI_TEXT } from '../../src/shared/constants'
import type { PaidUseRequest } from '../../src/shared/paid'
import type { ScheduleV2 } from '../../src/shared/scheduleV2'
import { Usd } from '../../src/shared/usd'
import { collectingLogger } from './helpers/collectingLogger'

class StaleEpochError extends Error {
  public constructor(message: string) {
    super(message)
    this.name = 'StaleEpochError'
  }
}

function makeIdentity(overrides: Partial<SchedulePaidIdentity> = {}): SchedulePaidIdentity {
  return {
    modelId: DEFAULT_MODEL_ID,
    accountId: 'acct-default',
    providerId: 'meta',
    origin: 'https://api.meta.ai',
    priceTier: 'standard-2026',
    payerKind: 'paidKey',
    price: '$0.01 / 1M',
    sharedDailyBudgetUsd: Usd.from(5).toAmount(),
    ...overrides,
  }
}

function makeSchedule(overrides: Partial<ScheduleV2> = {}): ScheduleV2 {
  const identity = makeIdentity()
  return {
    version: 2,
    id: 'sched-1',
    name: 'Nightly audit',
    enabled: true,
    workspaceRoot: '/repo',
    timezone: 'UTC',
    schedule: { kind: 'interval', everyMinutes: 60 },
    action: { kind: 'prompt', prompt: 'Audit open tasks' },
    approvalMode: 'manual',
    paidCapUsd: Usd.from(2).toAmount(),
    grant: {
      paidCapUsd: Usd.from(2).toAmount(),
      trusted: true,
      revision: 1,
    },
    paidConsent: {
      modelId: identity.modelId,
      accountId: identity.accountId,
      priceTier: identity.priceTier,
      payerKind: 'paidKey',
      dailyCapUsd: Usd.from(2).toAmount(),
      sharedDailyBudgetUsd: identity.sharedDailyBudgetUsd,
      grantedAtMs: 1_700_000_000_000,
      scope: 'schedule',
      extras: [],
    },
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  } as ScheduleV2
}

describe('schedule paid consent and PaidUseConsent workflows', () => {
  it('classifies every schedule consent mismatch and enforces askSchedulePaidConsent / createSchedulePaidScope', async () => {
    const identity = makeIdentity()
    const base = makeSchedule()
    expect(isScheduleConsentCurrent(base, identity)).toBe(true)
    expect(
      scheduleConsentFailure(
        makeSchedule({
          action: {
            kind: 'report',
            reportKind: 'summary',
            args: {},
            format: 'text',
            destinations: [],
          },
        }),
        identity,
      ),
    ).toBe('paidUnavailable')
    expect(scheduleConsentFailure(makeSchedule({ paidConsent: undefined }), identity)).toBe(
      'changedConsent',
    )
    expect(scheduleConsentFailure(base, makeIdentity({ payerKind: 'plan' }))).toBe('changedPayer')
    expect(scheduleConsentFailure(base, makeIdentity({ modelId: 'other-model' }))).toBe(
      'changedModel',
    )
    expect(scheduleConsentFailure(base, makeIdentity({ accountId: 'acct-2' }))).toBe('changedKey')
    expect(scheduleConsentFailure(base, makeIdentity({ priceTier: 'v2' }))).toBe('changedTariff')
    expect(
      scheduleConsentFailure(base, makeIdentity({ sharedDailyBudgetUsd: Usd.from(9).toAmount() })),
    ).toBe('changedSharedCap')
    expect(
      scheduleConsentFailure(makeSchedule({ paidCapUsd: Usd.from(1).toAmount() }), identity),
    ).toBe('capReached')
    expect(
      scheduleConsentFailure(
        makeSchedule({ grant: { ...base.grant, paidCapUsd: Usd.from(1).toAmount() } }),
        identity,
      ),
    ).toBe('changedGrant')

    // askSchedulePaidConsent reuses current consent without asking
    let asks = 0
    const reused = await askSchedulePaidConsent({
      schedule: base,
      identity,
      cadence: 'every hour',
      extras: [],
      now: () => 1_700_000_000_500,
      isOn: () => true,
      isCurrent: () => true,
      ask: () => {
        asks += 1
        return Promise.resolve('always')
      },
    })
    expect(reused).toEqual(base.paidConsent)
    expect(asks).toBe(0)

    // Missing consent asks popup and handles deny / once / always (remember true & false)
    const unconsented = makeSchedule({ paidConsent: undefined })
    expect(
      await askSchedulePaidConsent({
        schedule: unconsented,
        identity,
        cadence: 'every hour',
        extras: [],
        now: () => 1_700_000_001_000,
        isOn: () => true,
        isCurrent: () => true,
        ask: () => Promise.resolve('deny'),
      }),
    ).toBeUndefined()

    const onceApproved = await askSchedulePaidConsent({
      schedule: unconsented,
      identity,
      cadence: 'every hour',
      extras: ['imageGeneration'],
      now: () => 1_700_000_002_000,
      isOn: () => true,
      isCurrent: () => true,
      ask: () => Promise.resolve('once'),
    })
    expect(onceApproved?.scope).toBe('once')
    expect(onceApproved?.extras).toEqual(['imageGeneration'])

    expect(
      await askSchedulePaidConsent({
        schedule: unconsented,
        identity,
        cadence: 'every hour',
        extras: [],
        now: () => 1_700_000_003_000,
        isOn: () => true,
        isCurrent: () => true,
        ask: () => Promise.resolve('always'),
        remember: () => Promise.resolve(false),
      }),
    ).toBeUndefined()

    const savedApproved = await askSchedulePaidConsent({
      schedule: unconsented,
      identity,
      cadence: 'every hour',
      extras: [],
      now: () => 1_700_000_004_000,
      isOn: () => true,
      isCurrent: () => true,
      ask: () => Promise.resolve('always'),
      remember: () => Promise.resolve(true),
    })
    expect(savedApproved?.scope).toBe('schedule')

    // createSchedulePaidScope tracks exact vs unknown settled costs and enforces fences
    let isLiveCurrent = true
    const scope = createSchedulePaidScope({
      runId: 'run-1',
      backend: 'modelApi',
      schedule: base,
      identity,
      currentIdentity: () => identity,
      isCurrent: () => isLiveCurrent,
      isOn: () => true,
      estimate: () => Usd.from('0.05').toAmount(),
      reserve: (_sched, costUsd) =>
        Promise.resolve({
          estimateUsd: costUsd,
          check: () => undefined,
          settle: () => Promise.resolve(),
        }),
    })
    expect(scope.allows('scheduledPrompts')).toBe(true)
    expect(scope.allows('imageGeneration')).toBe(false)

    const ac = new AbortController()
    const claim = await scope.reserve(
      { model: DEFAULT_MODEL_ID, input: 'hi' } as never,
      100,
      ac.signal,
    )
    expect(scope.cost().certainty).toBe('unknown')
    await claim.settle(Usd.from('0.03').toAmount())
    expect(scope.cost()).toEqual({
      usd: Usd.from('0.03').toAmount(),
      certainty: 'exact',
      retainedLiabilityUsd: Usd.from(0).toAmount(),
    })

    // Mismatched model throws changedModel; unknown settlement marks certainty unknown
    await expect(
      scope.reserve({ model: 'wrong-model', input: 'hi' } as never, 10, ac.signal),
    ).rejects.toThrow(UI_TEXT.scheduleV2.messages.changedModel)
    const claim2 = await scope.reserve(
      { model: DEFAULT_MODEL_ID, input: 'hi2' } as never,
      100,
      ac.signal,
    )
    await claim2.settle(undefined)
    expect(scope.cost().certainty).toBe('unknown')

    isLiveCurrent = false
    expect(scope.allows('scheduledPrompts')).toBe(false)
  })

  it('handles workspace grants, window-once deduplication, fences, route grants, search quotes, and failure notices', async () => {
    const enabled = new Set<PaidFeature>(['imageGeneration', 'webSearch', 'judge', 'voice'])
    let grants = new Set<PaidFeature>()
    let canRemember = true
    let priceGen = 1
    let nextAnswer: PaidUseAnswer = 'always'
    let failWrite: Error | undefined
    let askCount = 0
    const notices: PaidNotKeptNotice[] = []
    const logs: string[] = []
    const storedQuotes = new Map<string, PaidGrant>()
    let changes = 0

    const consent = new PaidUseConsent({
      isOn: (feature) => enabled.has(feature),
      windowOnceFeatures: new Set<PaidFeature>(['voice', 'webSearch']),
      windowOnceGeneration: () => priceGen,
      canRemember: () => canRemember,
      readGrants: () => grants,
      writeGrants: (next) => {
        if (failWrite !== undefined) return Promise.reject(failWrite)
        grants = new Set(next)
        return Promise.resolve()
      },
      ask: () => {
        askCount += 1
        return Promise.resolve(nextAnswer)
      },
      onNotKept: (notice) => {
        notices.push(notice)
      },
      authority: new PaidAuthority(UI_TEXT, 'en'),
      readQuoteGrant: (quote) => storedQuotes.get(quote.feature),
      writeQuoteGrant: (grant) => {
        if (failWrite !== undefined) return Promise.reject(failWrite)
        storedQuotes.set(grant.quote.feature, grant)
        return Promise.resolve()
      },
      revokeQuoteGrants: () => {
        storedQuotes.clear()
        return Promise.resolve()
      },
      log: collectingLogger(logs),
    })
    const stop = consent.onDidChange(() => {
      changes += 1
    })

    // Disabled feature refuses without asking
    expect(
      await consent.allows({
        feature: 'subagents',
        task: { role: 'reviewer', objective: 'check diff', modelId: DEFAULT_MODEL_ID },
      }),
    ).toBe(false)
    expect(askCount).toBe(0)

    // Always grant remembers in workspace, notifies listeners, and skips second ask unless requiresAsking
    const imageReq: PaidUseRequest = {
      feature: 'imageGeneration',
      kind: 'generate',
      path: 'out/tree.png',
      sources: [],
      prompt: 'draw a tree',
    }
    expect(await consent.allows(imageReq)).toBe(true)
    expect(consent.isRemembered('imageGeneration')).toBe(true)
    expect(consent.remembered()).toContain('imageGeneration')
    expect(changes).toBe(1)
    expect(await consent.allows(imageReq)).toBe(true)
    expect(askCount).toBe(1)

    const isFenceLive = consent.fence('imageGeneration')
    expect(isFenceLive()).toBe(true)

    // requiresAsking asks even when remembered; deny returns false
    nextAnswer = 'deny'
    expect(await consent.allows(imageReq, true)).toBe(false)
    expect(askCount).toBe(2)

    // Window-once deduplicates concurrent prompts and respects revokeWindowOnce
    const voiceBlocker = Promise.withResolvers<PaidUseAnswer>()
    const voiceReq: PaidUseRequest = { feature: 'voice' }
    let voiceAsks = 0
    const customAsk = () => {
      voiceAsks += 1
      return voiceBlocker.promise
    }
    const p1 = consent.allows(voiceReq, false, customAsk)
    const p2 = consent.allows(voiceReq, false, customAsk)
    voiceBlocker.resolve('once')
    expect(await Promise.all([p1, p2])).toEqual([true, true])
    expect(voiceAsks).toBe(1)
    expect(consent.windowOnceToken('voice')).toBeDefined()
    consent.revokeWindowOnce('voice')
    expect(consent.windowOnceToken('voice')).toBeUndefined()

    // askScope reports exact scope and surfaces write failure via onNotKept
    failWrite = Object.assign(new Error('disk full'), { code: 'ENOSPC' })
    nextAnswer = 'always'
    expect(await consent.askScope({ feature: 'voice' })).toBe('once')
    expect(notices.some((n) => n.feature === 'voice')).toBe(true)

    // StaleEpochError defers notice until settleStaleNotKept
    const priorNoticeCount = notices.length
    failWrite = new StaleEpochError('stale')
    expect(await consent.askScope({ feature: 'voice' })).toBe('once')
    expect(notices).toHaveLength(priorNoticeCount)
    consent.settleStaleNotKept(true, 'voice')
    expect(notices).toHaveLength(priorNoticeCount + 1)
    failWrite = undefined

    // Route-bound grants share concurrent question, cache by routeKey, and clear on judge revocation
    nextAnswer = 'once'
    const routeReq: PaidUseRequest = {
      feature: 'judge',
      modelId: DEFAULT_MODEL_ID,
      dailyBudgetUsd: Usd.from(5).toAmount(),
    }
    const startRev = consent.routeRevocation()
    expect(await consent.allowsRoute(routeReq, 'anthropic:sonnet', () => true)).toBe(true)
    expect(consent.isRouteAllowed('anthropic:sonnet')).toBe(true)
    expect(await consent.allowsRoute(routeReq, 'anthropic:sonnet', () => false)).toBe(false)
    consent.revokeWindowOnce('judge')
    expect(consent.routeRevocation()).toBe(startRev + 1)
    expect(consent.isRouteAllowed('anthropic:sonnet')).toBe(false)

    // Hosted webSearch quote flow: always persists quote grant; subsequent call reuses without asking
    nextAnswer = 'always'
    const searchReq: PaidUseRequest = {
      feature: 'webSearch',
      priceUsd: Usd.from('0.01').toAmount(),
    }
    const quote = await consent.allows(searchReq)
    expect(typeof quote).toBe('object')
    expect(storedQuotes.has('webSearch')).toBe(true)

    // Aborted signal fails fast before asking
    const aborted = new AbortController()
    aborted.abort(new Error('stopped'))
    await expect(consent.allows(imageReq, false, undefined, aborted.signal)).rejects.toThrow()

    // forget() revokes everything and invalidates prior fences
    priceGen += 1
    await consent.forget()
    expect(isFenceLive()).toBe(false)
    expect(consent.remembered()).toEqual([])
    expect(storedQuotes.size).toBe(0)
    canRemember = false
    expect(consent.isRemembered('imageGeneration')).toBe(false)
    stop()
  })
})
