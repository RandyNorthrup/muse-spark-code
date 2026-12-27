import { describe, expect, it } from 'vitest'
import {
  AccountPaidUseConsent,
  StaleEpochError,
  accountBindingKey,
  paidAccountQuestion,
  quoteGrantEpoch,
  type AccountBindingGrants,
  type AccountPaidUseConsentDeps,
  type PaidAccountBinding,
} from '../../src/core/paid/accountPaidConsent'
import type { PaidGrant } from '../../src/core/paid/paidAuthority'
import {
  buildFlightRecord,
  buildMarkerText,
  buildWebviewFlightRecord,
  isStaleMarker,
  isTempName,
  journalNameFor,
  markerNameFor,
  parseJournalName,
  parseJournalText,
  parseMarkerName,
  parseMarkerText,
  pruneFlightEntries,
  serializeFlightRecord,
  tempOwnerPid,
} from '../../src/core/support/flightRecorder'
import {
  ACCOUNT_QUOTE_GRANT_VERSION,
  REPORT_JOURNAL_MAX_AGE_MS,
  REPORT_UNKNOWN_ERROR_CODE,
  type PaidFeature,
} from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'
import type { PaidQuote, PaidUseRequest } from '../../src/shared/paid'
import type { Logger } from '../../src/host/logger'

const noop = () => {
  // Test sink.
}

function silentLogger(): Logger {
  return { trace: noop, info: noop, warn: noop, error: noop }
}

function createAccountConsentHarness(overrides?: Partial<AccountPaidUseConsentDeps>) {
  const binding: PaidAccountBinding = {
    provider: 'openai',
    account: 'team-billing-1',
    price: '$0.04 per image',
    tariff: 'image:0.04',
    dailyBudgetUsd: Usd.from(5).toAmount(),
    credentialRevision: 'rev-1',
  }
  const key = accountBindingKey(binding)
  const epochs = new Map<string, number>()
  const grants = new Map<string, AccountBindingGrants>()
  const quoteGrants = new Map<string, PaidGrant>()
  let isBindingCurrent = true
  let hostQuoteGen = 'qgen-1'
  let featureGen = 'fgen-1'
  let askCount = 0
  let nextAnswer: 'once' | 'always' | 'deny' = 'once'
  let shouldRaceOnce = false

  const deps: AccountPaidUseConsentDeps = {
    isOn: () => true,
    canRemember: () => true,
    log: silentLogger(),
    readGrants: (bindingKey) => grants.get(bindingKey),
    readRevocationEpoch: (bindingKey) => epochs.get(bindingKey),
    advanceEpoch: async (bindingKey, expected) => {
      await Promise.resolve()
      const current = epochs.get(bindingKey) ?? 0
      if (shouldRaceOnce) {
        shouldRaceOnce = false
        epochs.set(bindingKey, current + 1)
        throw new StaleEpochError(bindingKey)
      }
      if (current !== expected) throw new StaleEpochError(bindingKey)
      epochs.set(bindingKey, expected + 1)
    },
    saveGrantIf: async (bindingKey, epoch, record) => {
      await Promise.resolve()
      if ((epochs.get(bindingKey) ?? 0) !== epoch) throw new StaleEpochError(bindingKey)
      grants.set(bindingKey, record)
    },
    clearGrantsBefore: async (bindingKey, before) => {
      await Promise.resolve()
      const kept = grants.get(bindingKey)
      if (kept !== undefined && kept.epoch < before) grants.delete(bindingKey)
    },
    ask: async () => {
      await Promise.resolve()
      askCount += 1
      return nextAnswer
    },
    isCurrent: () => isBindingCurrent,
    readQuoteGrant: (quote) => quoteGrants.get(quote.id),
    saveQuoteGrantIf: async (bindingKey, epoch, grant) => {
      await Promise.resolve()
      if ((epochs.get(bindingKey) ?? 0) !== epoch) throw new StaleEpochError(bindingKey)
      quoteGrants.set(grant.quote.id, grant)
    },
    quoteGeneration: () => hostQuoteGen,
    featureGeneration: () => featureGen,
    revokeQuoteGrants: async (_bindingKey, before) => {
      await Promise.resolve()
      for (const [k, grant] of quoteGrants) {
        const epoch = quoteGrantEpoch(grant.generation)
        if (epoch === undefined || epoch < before) quoteGrants.delete(k)
      }
    },
    ...overrides,
  }

  return {
    binding,
    key,
    epochs,
    grants,
    quoteGrants,
    consent: new AccountPaidUseConsent(deps, binding),
    getAskCount: () => askCount,
    setAnswer: (answer: 'once' | 'always' | 'deny') => {
      nextAnswer = answer
    },
    setCurrent: (isCurrent: boolean) => {
      isBindingCurrent = isCurrent
    },
    setHostQuoteGen: (value: string) => {
      hostQuoteGen = value
    },
    setFeatureGen: (value: string) => {
      featureGen = value
    },
    armRaceOnce: () => {
      shouldRaceOnce = true
    },
  }
}

describe('AccountPaidUseConsent and flightRecorder real-code workflows', () => {
  it('validates account bindings, formats questions, scopes keys, and fences durable revocation epochs', async () => {
    const sampleQuote: PaidQuote = {
      id: 'quote-search-1',
      feature: 'webSearch',
      provider: 'meta',
      model: 'muse-ember-1.1',
      modelRevision: 1,
      tariffUsd: Usd.from(0.01).toAmount(),
      unit: 'search',
      capturedAt: 1_760_000_000_000,
    }
    const imageRequest: PaidUseRequest = {
      feature: 'imageGeneration',
      kind: 'generate',
      path: 'out/img.png',
      sources: [],
      prompt: 'diagram',
    }
    const searchRequest: PaidUseRequest = {
      feature: 'webSearch',
      priceUsd: Usd.from(0.01).toAmount(),
      quote: sampleQuote,
    }

    // Invalid bindings reject immediately in constructor.
    const validHarness = createAccountConsentHarness()
    expect(paidAccountQuestion(validHarness.binding)).toContain('openai')
    expect(paidAccountQuestion(validHarness.binding)).toContain('team-billing-1')
    expect(accountBindingKey({ ...validHarness.binding, repositoryBudget: true })).toContain('5')
    expect(
      quoteGrantEpoch(
        JSON.stringify({ v: ACCOUNT_QUOTE_GRANT_VERSION, epoch: 4, hostGeneration: 'g1' }),
      ),
    ).toBe(4)
    expect(quoteGrantEpoch('[1,"legacy"]')).toBeUndefined()
    expect(quoteGrantEpoch('{not-json')).toBeUndefined()

    expect(
      () =>
        new AccountPaidUseConsent(
          {
            isOn: () => true,
            canRemember: () => true,
            log: silentLogger(),
            readGrants: () => undefined,
            readRevocationEpoch: () => undefined,
            advanceEpoch: () => Promise.resolve(),
            saveGrantIf: () => Promise.resolve(),
            clearGrantsBefore: () => Promise.resolve(),
            ask: () => Promise.resolve('deny'),
            isCurrent: () => true,
            readQuoteGrant: () => undefined,
            saveQuoteGrantIf: () => Promise.resolve(),
            quoteGeneration: () => 'g0',
            revokeQuoteGrants: () => Promise.resolve(),
          },
          { ...validHarness.binding, price: ' '.repeat(3) },
        ),
    ).toThrow()

    // Deny refuses both imageGeneration (false) and webSearch (undefined).
    validHarness.setAnswer('deny')
    expect(await validHarness.consent.decision(imageRequest)).toBe(false)
    expect(await validHarness.consent.decision(searchRequest)).toBeUndefined()
    expect(validHarness.getAskCount()).toBe(2)

    // Allow once approves imageGeneration and caches for this window generation.
    validHarness.setAnswer('once')
    expect(await validHarness.consent.allows(imageRequest)).toBe(true)
    expect(await validHarness.consent.allows(imageRequest)).toBe(true)
    expect(validHarness.getAskCount()).toBe(3)

    // Feature generation move invalidates window-once cache and asks again.
    validHarness.setFeatureGen('fgen-2')
    validHarness.setAnswer('always')
    expect(await validHarness.consent.allows(imageRequest)).toBe(true)
    expect(validHarness.grants.get(validHarness.key)?.features.has('imageGeneration')).toBe(true)
    expect(validHarness.getAskCount()).toBe(4)

    // Web search with Always stores a versioned durable quote grant.
    const searchDecision = await validHarness.consent.decision(searchRequest)
    expect(searchDecision).toEqual(sampleQuote)
    expect(validHarness.quoteGrants.has(sampleQuote.id)).toBe(true)

    // Revoke retries CAS on StaleEpochError, advances epoch past race, and clears older grants.
    validHarness.armRaceOnce()
    await validHarness.consent.revoke()
    expect(validHarness.epochs.get(validHarness.key)).toBe(2)
    expect(validHarness.grants.size).toBe(0)
    expect(validHarness.quoteGrants.size).toBe(0)

    // After revocation, asking again prompts freshly; invalid binding refuses without asking.
    validHarness.setAnswer('once')
    expect(await validHarness.consent.allows(imageRequest)).toBe(true)
    validHarness.setCurrent(false)
    expect(await validHarness.consent.decision(imageRequest)).toBe(false)
    expect(await validHarness.consent.decision(searchRequest)).toBeUndefined()

    // prepareQuoteGeneration mismatch refuses search without prompting.
    const mismatchHarness = createAccountConsentHarness({
      prepareQuoteGeneration: () => Promise.resolve('stale-gen'),
    })
    expect(await mismatchHarness.consent.decision(searchRequest)).toBeUndefined()
    expect(mismatchHarness.getAskCount()).toBe(0)
  })

  it('builds, scrubs, parses, prunes, and validates flight recorder journals and crash markers', () => {
    const now = 1_760_000_000_000
    const built = buildFlightRecord(
      {
        kind: 'toolCallFailed',
        code: 'ECONNRESET',
        ext: '0.19.3',
        host: '1.145.2',
        backend: 'modelApi',
        count: 2,
        frames: [
          { path: 'dist/extension.js', line: 42, column: 7 },
          { path: '/etc/passwd', line: 1, column: 0 },
          { path: 'dist/extension.js', line: 0, column: 1 },
        ],
        audit: {
          class: 'B1',
          program: 'cat',
          executable: '/usr/bin/cat',
          confinement: 'landlock',
          confinementVersion: 3,
          deadlineMs: 250,
          excluded: 0,
          engine: 'system1',
        },
      },
      now,
    )
    expect(built.ok).toBe(true)
    if (!built.ok) throw new Error('expected valid flight record')
    expect(built.record.frames).toEqual([{ path: 'dist/extension.js', line: 42, column: 7 }])
    expect(built.record.audit?.engine).toBe('system1')

    // Unknown codes scrub to REPORT_UNKNOWN_ERROR_CODE; invalid inputs refuse with fixed reasons.
    const unknownCode = buildFlightRecord(
      {
        kind: 'toolCallFailed',
        code: 'secret sk-12345678901234567890123456',
        ext: '0.19.3',
        host: '1.145.2',
      },
      now,
    )
    expect(unknownCode.ok).toBe(true)
    if (unknownCode.ok) expect(unknownCode.record.code).toBe(REPORT_UNKNOWN_ERROR_CODE)

    expect(
      buildFlightRecord(
        { kind: 'toolCallFailed', code: 'ECONNRESET', ext: 'bad ext', host: '1.145.2' },
        now,
      ),
    ).toEqual({ ok: false, reason: 'badVersion' })
    expect(
      buildFlightRecord(
        { kind: 'toolCallFailed', code: 'ECONNRESET', ext: '0.19.3', host: '1.145.2', count: -1 },
        now,
      ),
    ).toEqual({ ok: false, reason: 'badCount' })
    expect(
      buildFlightRecord(
        { kind: 'toolCallFailed', code: 'ECONNRESET', ext: '0.19.3', host: '1.145.2' },
        -5,
      ),
    ).toEqual({ ok: false, reason: 'invalid' })

    // Webview flight record validates transport shape and re-verifies frames.
    const webviewRec = buildWebviewFlightRecord(
      {
        kind: 'windowError',
        source: 'window',
        code: 'TypeError',
        frames: [{ path: 'dist/webview/main.js', line: 10, column: 4 }],
      },
      { ext: '0.19.3', host: '1.145.2' },
      now + 10,
    )
    expect(webviewRec.ok).toBe(true)
    expect(
      buildWebviewFlightRecord({ bad: true }, { ext: '0.19.3', host: '1.145.2' }, now),
    ).toEqual({ ok: false, reason: 'invalid' })

    // Parse journal text with valid lines, malformed JSON, tampered record, and torn tail.
    const line1 = serializeFlightRecord(built.record)
    const tampered = `${JSON.stringify({ ...built.record, code: 'TAMPERED_SECRET' })}\n`
    const parsed = parseJournalText(`${line1}not-json\n${tampered}{"v":1,"torn":true`)
    expect(parsed.entries).toEqual([built.record])
    expect(parsed.skipped).toBe(2)
    expect(parsed.torn).toBe(true)

    // Prune drops entries older than retention age and trims oldest entries past maxBytes.
    const oldRec = buildFlightRecord(
      { kind: 'activationFailed', code: 'ETIMEDOUT', ext: '0.19.3', host: '1.145.2' },
      now - REPORT_JOURNAL_MAX_AGE_MS - 1,
    )
    const boundaryRec = buildFlightRecord(
      { kind: 'activationFailed', code: 'ETIMEDOUT', ext: '0.19.3', host: '1.145.2' },
      now - REPORT_JOURNAL_MAX_AGE_MS,
    )
    const freshRec = buildFlightRecord(
      { kind: 'activationFailed', code: 'ECONNRESET', ext: '0.19.3', host: '1.145.2' },
      now,
    )
    if (!oldRec.ok || !boundaryRec.ok || !freshRec.ok) throw new Error('expected valid entries')
    const keptByAge = pruneFlightEntries([oldRec.record, boundaryRec.record, freshRec.record], now)
    expect(keptByAge).toEqual([boundaryRec.record, freshRec.record])
    const oneLineBytes = Buffer.byteLength(serializeFlightRecord(freshRec.record), 'utf8')
    const keptByBytes = pruneFlightEntries([boundaryRec.record, freshRec.record], now, oneLineBytes)
    expect(keptByBytes).toEqual([freshRec.record])

    // File name and crash marker helpers.
    expect(journalNameFor('win_01')).toBe('journal-win_01.jsonl')
    expect(journalNameFor('../bad')).toBeUndefined()
    expect(parseJournalName('journal-win_01.jsonl')).toBe('win_01')
    expect(markerNameFor('win_01')).toBe('marker-win_01.json')
    expect(parseMarkerName('marker-win_01.json')).toBe('win_01')
    expect(tempOwnerPid('journal-win_01.jsonl.tmp-4321-abc')).toBe(4321)
    expect(isTempName('journal-win_01.jsonl.tmp-4321-abc')).toBe(true)
    expect(isTempName('journal-win_01.jsonl')).toBe(false)

    const markerText = buildMarkerText('win_01', 9999, now)
    expect(markerText).toBeDefined()
    expect(buildMarkerText('../bad', 1, now)).toBeUndefined()
    const marker = parseMarkerText('marker-win_01.json', markerText ?? '')
    expect(marker).toEqual({ v: 1, instance: 'win_01', pid: 9999, at: now })
    if (marker === undefined) throw new Error('expected parsed marker')
    expect(parseMarkerText('marker-other.json', markerText ?? '')).toBeUndefined()
    expect(parseMarkerText('marker-win_01.json', '{broken')).toBeUndefined()
    expect(isStaleMarker(marker, 'win_02', () => false)).toBe(true)
    expect(isStaleMarker(marker, 'win_01', () => false)).toBe(false)
    expect(isStaleMarker(marker, 'win_02', () => true)).toBe(false)

    // Ensure feature type remains aligned with PaidFeature.
    const checkedFeature: PaidFeature = 'imageGeneration'
    expect(checkedFeature).toBe('imageGeneration')
  })
})
