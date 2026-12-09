import { describe, expect, it } from 'vitest'
import { JUDGE_RESULT_CACHE_MAX } from '../../src/shared/constants'
import { Usd, type UsdAmount } from '../../src/shared/usd'
import {
  resolveModelCapabilities,
  type CapabilityOverrides,
  type ModelCapabilityRecord,
} from '../../src/core/providers/capabilityRecord'
import type { ModelPricing, PriceCard } from '../../src/core/providers/priceCard'
import type { ProviderIdentity } from '../../src/core/backends/modelapi/providerClient'
import type { JudgeDailyLedger, JudgeLedgerClaim } from '../../src/core/judge/admission'
import { judgePromptWording } from '../../src/core/judge/same/wording'
import {
  judgeCapabilitySchema,
  type JudgeCapability,
  type JudgeRequest,
} from '../../src/core/judge/schema'
import {
  byoPriceFingerprint,
  createByoJudge,
  type ByoChatBinding,
  type ByoCompletionRequest,
  type ByoConsent,
  type ByoJudgeDeps,
  type ByoRequestPort,
} from '../../src/core/judge/providers/run'
import capture from './fixtures/localJudgeCapture.json'

const OLLAMA_MODEL = 'qwen3:4b-instruct-2507-q4_K_M'
const OLLAMA_ORIGIN = 'http://127.0.0.1:11434'
const CAPTURE_SOURCE = { kind: 'capture' as const, ref: 'localJudgeCapture.json' }
const quiet = (): void => undefined
const SYNTHETIC_SECRET = ['LLM', '123456789012345', 'SyntheticTestToken01'].join('|')

const validCard: PriceCard = {
  source: 'list',
  input: 0.000002,
  output: 0.000006,
  cachedInput: 0.000001,
  request: 0.0001,
}

const DEFAULT_RECORD_FIELDS: CapabilityOverrides = {
  logprobs: {
    state: 'yes',
    value: { kind: 'topk', maxTopK: 5, dialect: 'ollama-chat' },
    source: CAPTURE_SOURCE,
  },
  output: { formats: { state: 'yes', value: ['json_object', 'text'], source: CAPTURE_SOURCE } },
}

const OLLAMA_ID: ModelCapabilityRecord['identity'] = {
  provider: 'ollama',
  nativeModel: OLLAMA_MODEL,
  format: 'ollama',
}

function makeRecord(fields?: CapabilityOverrides): ModelCapabilityRecord {
  return resolveModelCapabilities(OLLAMA_ID, [
    { source: CAPTURE_SOURCE, fields: fields ?? DEFAULT_RECORD_FIELDS },
  ])
}

function makeCapability(patch: Partial<JudgeCapability> = {}): JudgeCapability {
  return judgeCapabilitySchema.parse({
    source: 'same',
    providerId: OLLAMA_ID.provider,
    model: OLLAMA_ID.nativeModel,
    modelVersion: 'captured',
    endpoint: OLLAMA_ORIGIN,
    captureId: 'byo-run-capture',
    logprobs: { kind: 'topk', topK: 5 },
    stated: false,
    systemone: false,
    reasoningForced: false,
    cache: false,
    contextWindowTokens: 8192,
    minOutputTokens: 1,
    ...patch,
  })
}

function makeProvider(patch: Partial<ProviderIdentity> = {}): ProviderIdentity {
  return {
    id: 'ollama',
    label: 'Ollama',
    format: 'ollama',
    origin: OLLAMA_ORIGIN,
    auth: 'none',
    isLocal: true,
    ...patch,
  }
}

function makeNoulRequest(state: JudgeRequest['state'] = 'diff adds a unit test'): JudgeRequest {
  return {
    state,
    questions: {
      safe: {
        type: 'noul',
        instructions: 'Is this change risky?',
      },
    },
  }
}

interface HarnessState {
  generation: number
  provider: ProviderIdentity
  keyDigest: () => Promise<string>
  record: ModelCapabilityRecord
  capability: JudgeCapability
  source: 'same' | 'separate'
  chat: ByoChatBinding
  pricing: ModelPricing
  consent: ByoConsent
  isConfidential: boolean
  confidentialPolicy: 'allow' | 'refuse'
  measureTokens: (text: string) => number
  statedOutputTokens: number
  ledger: JudgeDailyLedger | undefined
  afterWait: (() => Promise<void>) | undefined
  nowMs: number
  warnings: string[]
  sentRequests: ByoCompletionRequest[]
  complete: (request: ByoCompletionRequest, signal: AbortSignal) => Promise<unknown>
}

function createHarness(overrides: Partial<HarnessState> = {}) {
  const defaultPricing: ModelPricing = overrides.pricing ?? { kind: 'local' }
  const state: HarnessState = {
    generation: 1,
    provider: makeProvider(),
    keyDigest: () => Promise.resolve('digest-1'),
    record: makeRecord(),
    capability: makeCapability(),
    source: 'same',
    chat: { providerId: 'ollama', modelId: OLLAMA_MODEL, endpoint: OLLAMA_ORIGIN },
    pricing: defaultPricing,
    consent: {
      state: 'granted',
      epoch: 'epoch-1',
      expiresAtMs: 10_000,
      priceFingerprint: byoPriceFingerprint(defaultPricing),
    },
    isConfidential: false,
    confidentialPolicy: 'allow',
    measureTokens: (text) => Math.max(1, Math.ceil(text.length / 4)),
    statedOutputTokens: 128,
    ledger: undefined,
    afterWait: undefined,
    nowMs: 1000,
    warnings: [],
    sentRequests: [],
    complete: () => Promise.resolve(capture.chat),
    ...overrides,
  }

  const transport: ByoRequestPort = {
    complete(request, signal) {
      state.sentRequests.push(request)
      return state.complete(request, signal)
    },
  }

  const deps: ByoJudgeDeps = {
    generation: () => state.generation,
    log: {
      trace: quiet,
      info: quiet,
      warn: (message) => {
        state.warnings.push(message)
      },
      error: quiet,
    },
    logprobWording: judgePromptWording(),
    statedOutputTokens: state.statedOutputTokens,
    client: {
      get provider() {
        return state.provider
      },
      currentKeyDigest: () => state.keyDigest(),
    },
    record: () => state.record,
    capability: () => state.capability,
    source: state.source,
    chat: () => state.chat,
    pricing: () => state.pricing,
    consent: () => state.consent,
    confidential: () => state.isConfidential,
    confidentialPolicy: () => state.confidentialPolicy,
    measureTokens: (text) => state.measureTokens(text),
    transport,
    get ledger() {
      return state.ledger
    },
    get afterWait() {
      return state.afterWait
    },
    now: () => state.nowMs,
  }

  return { state, judge: createByoJudge(deps) }
}

interface LedgerRecorder {
  ledger: JudgeDailyLedger
  reserved: UsdAmount[]
  settled: UsdAmount[]
}

function createMemoryLedger(
  remainingUsd: UsdAmount | undefined,
  options: {
    readonly isEmptyClaimId?: boolean
    readonly mismatchReserved?: UsdAmount
    readonly hasNoClaim?: boolean
    readonly shouldThrowOnReserve?: boolean
    readonly shouldThrowOnCheck?: boolean
    readonly shouldThrowOnSettle?: boolean
  } = {},
): LedgerRecorder {
  const reserved: UsdAmount[] = []
  const settled: UsdAmount[] = []
  let claimSeq = 0
  const ledger: JudgeDailyLedger = {
    remainingUsd: () => Promise.resolve(remainingUsd),
    reserve: (costUsd) => {
      if (options.shouldThrowOnReserve === true) {
        return Promise.reject(new Error('ledger offline'))
      }
      if (options.hasNoClaim === true) {
        return Promise.resolve(undefined)
      }
      claimSeq += 1
      reserved.push(costUsd)
      const claim: JudgeLedgerClaim = {
        claimId: options.isEmptyClaimId === true ? '' : `claim-${String(claimSeq)}`,
        reservedUsd: options.mismatchReserved ?? costUsd,
        check: () => {
          if (options.shouldThrowOnCheck === true) {
            throw new Error('claim expired')
          }
        },
        settle: (actualUsd) => {
          if (options.shouldThrowOnSettle === true) {
            return Promise.reject(new Error('settlement write failed'))
          }
          settled.push(actualUsd)
          return Promise.resolve()
        },
      }
      return Promise.resolve(claim)
    },
  }
  return { ledger, reserved, settled }
}

describe('byoPriceFingerprint', () => {
  it('distinguishes local, plan, unpriced, invalid cards, and priced long-context tiers', () => {
    expect(byoPriceFingerprint({ kind: 'local' })).toBe('local')
    expect(byoPriceFingerprint({ kind: 'plan' })).toBe('plan')
    expect(byoPriceFingerprint({ kind: 'unpriced' })).toBe('unpriced')
    expect(
      byoPriceFingerprint({
        kind: 'priced',
        card: { source: 'list', input: -1, output: 0.001 },
      }),
    ).toBe('unpriced')

    const baseFingerprint = byoPriceFingerprint({ kind: 'priced', card: validCard })
    const tieredFingerprint = byoPriceFingerprint({
      kind: 'priced',
      card: {
        ...validCard,
        longContextTier: {
          fromTokens: 200_000,
          input: 0.000004,
          output: 0.000012,
          cachedInput: 0.000002,
        },
      },
    })
    expect(baseFingerprint).toContain('"kind":"priced"')
    expect(tieredFingerprint).not.toBe(baseFingerprint)
    expect(tieredFingerprint).toContain('"fromTokens":200000')
  })
})

describe('createByoJudge validation and binding guards', () => {
  it('rejects an unbounded statedOutputTokens value and invalid token measurements', async () => {
    expect(() => createHarness({ statedOutputTokens: 1 })).toThrow(RangeError)
    const { judge } = createHarness({ measureTokens: () => -5 })
    await expect(judge.run(makeNoulRequest())).rejects.toThrow(TypeError)
  })

  it('refuses invalid requests, mismatched bindings, secret identities, confidential policies, and key failures', async () => {
    const { judge, state } = createHarness()

    const malformed = await judge.run({ state: '', questions: {} })
    expect(malformed).toEqual({ outcome: 'no-answer', reason: 'engine-failure' })

    state.generation = -1
    expect(await judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'capability-unavailable',
    })

    state.generation = 1
    state.chat = { providerId: 'ollama', modelId: 'other-model', endpoint: OLLAMA_ORIGIN }
    expect(await judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'capability-unavailable',
    })

    state.chat = { providerId: 'ollama', modelId: OLLAMA_MODEL, endpoint: OLLAMA_ORIGIN }
    state.isConfidential = true
    state.confidentialPolicy = 'refuse'
    expect(await judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'confidential-refused',
    })

    const separateHarness = createHarness({
      source: 'separate',
      isConfidential: true,
      confidentialPolicy: 'allow',
    })
    expect(await separateHarness.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'confidential-refused',
    })

    const secretProvider = makeProvider({ origin: `http://127.0.0.1:11434/${SYNTHETIC_SECRET}` })
    const secretHarness = createHarness({
      provider: secretProvider,
      capability: makeCapability({ endpoint: secretProvider.origin }),
      chat: { providerId: 'ollama', modelId: OLLAMA_MODEL, endpoint: secretProvider.origin },
    })
    expect(await secretHarness.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'capability-unavailable',
    })

    const authHarness = createHarness({
      provider: makeProvider({ auth: 'apiKey' }),
      keyDigest: () => Promise.reject(new Error('keychain unavailable')),
    })
    expect(await authHarness.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'source-unavailable',
    })
    expect(authHarness.state.warnings.some((line) => line.includes('key digest failed'))).toBe(true)
  })

  it('refuses over-context requests, output-cap mismatches, and unpriced models before transport', async () => {
    const tinyContext = createHarness({
      capability: makeCapability({ contextWindowTokens: 1 }),
    })
    expect(await tinyContext.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'over-context',
    })

    const smallMaxOutput = createHarness({
      record: makeRecord({
        logprobs: { state: 'no', source: CAPTURE_SOURCE },
        output: {
          formats: { state: 'yes', value: ['json_object'], source: CAPTURE_SOURCE },
          maxTokens: 16,
        },
      }),
      capability: makeCapability({ logprobs: { kind: 'dropped' } }),
      statedOutputTokens: 64,
    })
    expect(await smallMaxOutput.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'capability-unavailable',
    })

    const unpriced = createHarness({ pricing: { kind: 'unpriced' } })
    expect(await unpriced.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'unpriced',
    })
    expect(unpriced.state.sentRequests).toHaveLength(0)
  })
})

describe('createByoJudge execution, redaction, caching, and answers', () => {
  it('answers noul, choice, and score questions from captured Ollama shapes and redacts secrets', async () => {
    const { judge, state } = createHarness({
      complete: (request) => {
        const userText = request.messages[1]?.content ?? ''
        if (userText.includes('Pick a lane')) {
          return Promise.resolve({
            ...capture.chat,
            message: { role: 'assistant', content: 'B' },
            logprobs: [
              {
                token: 'B',
                logprob: Math.log(0.85),
                top_logprobs: [
                  { token: 'B', logprob: Math.log(0.85) },
                  { token: 'A', logprob: Math.log(0.15) },
                ],
              },
            ],
          })
        }
        if (userText.includes('Rate quality')) {
          return Promise.resolve({
            ...capture.chat,
            message: { role: 'assistant', content: '2' },
            logprobs: [
              {
                token: '2',
                logprob: Math.log(0.8),
                top_logprobs: [
                  { token: '2', logprob: Math.log(0.8) },
                  { token: '1', logprob: Math.log(0.15) },
                  { token: '0', logprob: Math.log(0.05) },
                ],
              },
            ],
          })
        }
        return Promise.resolve(capture.chat)
      },
    })

    const request: JudgeRequest = {
      state: {
        summary: `credential ${SYNTHETIC_SECRET}`,
        [SYNTHETIC_SECRET]: ['array', SYNTHETIC_SECRET],
      },
      questions: {
        risky: { type: 'noul', instructions: 'Is this risky?' },
        lane: {
          type: 'choice',
          instructions: 'Pick a lane',
          criteria: { A: 'fast', B: 'safe' },
        },
        quality: {
          type: 'score',
          instructions: 'Rate quality',
          criteria: ['low', 'medium', 'high'],
        },
      },
    }

    const outcome = await judge.run(request)
    expect(outcome.outcome).toBe('answered')
    if (outcome.outcome !== 'answered') throw new Error('expected answered')

    expect(state.sentRequests).toHaveLength(3)
    const firstWire = state.sentRequests[0]
    expect(firstWire?.ollama).toMatchObject({
      model: OLLAMA_MODEL,
      stream: false,
      think: false,
      logprobs: true,
      top_logprobs: 5,
      options: { num_predict: 1, temperature: 0 },
    })
    for (const wire of state.sentRequests) {
      expect(JSON.stringify(wire)).not.toContain(SYNTHETIC_SECRET)
    }

    expect(outcome.result.answers['risky']).toMatchObject({ type: 'noul' })
    expect(outcome.result.answers['lane']).toMatchObject({ type: 'choice', choice: 'B' })
    expect(outcome.result.answers['quality']).toMatchObject({ type: 'score' })
    expect(outcome.result.usage).toEqual({ input_tokens: 90, output_tokens: 3 })

    // Second identical call serves from memory cache without hitting transport.
    const cached = await judge.run(request)
    expect(cached).toEqual(outcome)
    expect(state.sentRequests).toHaveLength(3)

    // Changing generation invalidates the cache.
    state.generation += 1
    const rerun = await judge.run(request)
    expect(rerun.outcome).toBe('answered')
    expect(state.sentRequests).toHaveLength(6)
  })

  it('evicts the oldest cache entry once JUDGE_RESULT_CACHE_MAX is reached', async () => {
    const { judge, state } = createHarness()
    for (let index = 0; index <= JUDGE_RESULT_CACHE_MAX; index += 1) {
      const outcome = await judge.run(makeNoulRequest(`state-${String(index)}`))
      expect(outcome.outcome).toBe('answered')
    }
    expect(state.sentRequests).toHaveLength(JUDGE_RESULT_CACHE_MAX + 1)

    // Request 0 was evicted so running it again dispatches to transport.
    await judge.run(makeNoulRequest('state-0'))
    expect(state.sentRequests).toHaveLength(JUDGE_RESULT_CACHE_MAX + 2)
  })
})

describe('createByoJudge priced consent, daily ledger, waits, and top1 fallback', () => {
  it('enforces priced consent states, expiration, ledger bounds, claim validation, and exact settlement', async () => {
    const pricing: ModelPricing = { kind: 'priced', card: validCard }
    const fp = byoPriceFingerprint(pricing)

    // Consent declined
    const declined = createHarness({
      pricing,
      consent: { state: 'declined', epoch: 'e1', expiresAtMs: 99_999, priceFingerprint: fp },
    })
    expect(await declined.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'consent-declined',
    })

    // Consent expired or mismatched fingerprint
    const expired = createHarness({
      pricing,
      nowMs: 10_000,
      consent: { state: 'granted', epoch: 'e1', expiresAtMs: 10_000, priceFingerprint: fp },
    })
    expect(await expired.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'consent-needed',
    })

    // Missing ledger refuses over-budget
    const noLedger = createHarness({ pricing, ledger: undefined })
    expect(await noLedger.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'over-budget',
    })

    // Remaining USD below reservation refuses over-budget
    const tightLedger = createMemoryLedger(Usd.from(0.000001).toAmount())
    const overBudget = createHarness({ pricing, ledger: tightLedger.ledger })
    expect(await overBudget.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'over-budget',
    })

    // No daily limit (reserve returns undefined) rides unbilled and answers
    const unlimited = createMemoryLedger(undefined, { hasNoClaim: true })
    const unbilled = createHarness({ pricing, ledger: unlimited.ledger })
    const unbilledOutcome = await unbilled.judge.run(makeNoulRequest())
    expect(unbilledOutcome.outcome).toBe('answered')

    // Invalid claim (empty claimId) refunds zero and refuses source-unavailable
    const badClaim = createMemoryLedger(Usd.from(1).toAmount(), { isEmptyClaimId: true })
    const badClaimHarness = createHarness({ pricing, ledger: badClaim.ledger })
    expect(await badClaimHarness.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'source-unavailable',
    })
    expect(badClaim.settled).toEqual([Usd.from(0).toAmount()])

    // Reserve error refuses source-unavailable
    const errLedger = createMemoryLedger(Usd.from(1).toAmount(), { shouldThrowOnReserve: true })
    const errHarness = createHarness({ pricing, ledger: errLedger.ledger })
    expect(await errHarness.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'source-unavailable',
    })

    // claim.check throwing before send refunds zero
    const badCheck = createMemoryLedger(Usd.from(1).toAmount(), { shouldThrowOnCheck: true })
    const badCheckHarness = createHarness({ pricing, ledger: badCheck.ledger })
    expect(await badCheckHarness.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'source-unavailable',
    })
    expect(badCheck.settled).toEqual([Usd.from(0).toAmount()])

    // Happy priced settlement records exact settledCostUsd and reservedCostUsd
    const goodLedger = createMemoryLedger(Usd.from(5).toAmount())
    const pricedHarness = createHarness({ pricing, ledger: goodLedger.ledger })
    const answered = await pricedHarness.judge.run(makeNoulRequest())
    expect(answered.outcome).toBe('answered')
    if (answered.outcome !== 'answered') throw new Error('expected answered')
    expect(goodLedger.reserved).toHaveLength(1)
    expect(goodLedger.settled).toHaveLength(1)
    expect(answered.result.muse['safe']?.reservedCostUsd).toBe(goodLedger.reserved[0])
    expect(answered.result.muse['safe']?.settledCostUsd).toBe(goodLedger.settled[0])

    // Settlement failure returns engine-failure and logs warning
    const settleFail = createMemoryLedger(Usd.from(5).toAmount(), { shouldThrowOnSettle: true })
    const settleFailHarness = createHarness({ pricing, ledger: settleFail.ledger })
    expect(await settleFailHarness.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    expect(
      settleFailHarness.state.warnings.some((line) => line.includes('settlement failed')),
    ).toBe(true)
  })

  it('refunds reservations on afterWait failure, abort, or rebind, and keeps liability on transport/decode errors', async () => {
    const pricing: ModelPricing = { kind: 'priced', card: validCard }

    const waitErrLedger = createMemoryLedger(Usd.from(5).toAmount())
    const waitErr = createHarness({
      pricing,
      ledger: waitErrLedger.ledger,
      afterWait: () => Promise.reject(new Error('wait interrupted')),
    })
    expect(await waitErr.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    expect(waitErrLedger.settled).toEqual([Usd.from(0).toAmount()])

    const abortLedger = createMemoryLedger(Usd.from(5).toAmount())
    const controller = new AbortController()
    const abortHarness = createHarness({
      pricing,
      ledger: abortLedger.ledger,
      afterWait: () => {
        controller.abort()
        return Promise.resolve()
      },
    })
    expect(await abortHarness.judge.run(makeNoulRequest(), controller.signal)).toEqual({
      outcome: 'no-answer',
      reason: 'cancelled',
    })
    expect(abortLedger.settled).toEqual([Usd.from(0).toAmount()])

    const rebindLedger = createMemoryLedger(Usd.from(5).toAmount())
    const rebindHarness = createHarness({
      pricing,
      ledger: rebindLedger.ledger,
    })
    rebindHarness.state.afterWait = () => {
      rebindHarness.state.consent = {
        ...rebindHarness.state.consent,
        epoch: 'epoch-2',
      }
      return Promise.resolve()
    }
    expect(await rebindHarness.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'consent-needed',
    })
    expect(rebindLedger.settled).toEqual([Usd.from(0).toAmount()])

    // Transport failure after send does NOT settle zero (stays liability).
    const transportFailLedger = createMemoryLedger(Usd.from(5).toAmount())
    const transportFail = createHarness({
      pricing,
      ledger: transportFailLedger.ledger,
      complete: () => Promise.reject(new Error('socket hang up')),
    })
    expect(await transportFail.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    expect(transportFailLedger.settled).toHaveLength(0)

    // Unparseable response body does NOT settle zero (stays liability).
    const decodeFailLedger = createMemoryLedger(Usd.from(5).toAmount())
    const decodeFail = createHarness({
      pricing,
      ledger: decodeFailLedger.ledger,
      complete: () => Promise.resolve({ ...capture.chat, logprobs: [] }),
    })
    expect(await decodeFail.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    expect(decodeFailLedger.settled).toHaveLength(0)
  })

  it('executes top1 -> stated fallback and sums usage and settled costs across both calls', async () => {
    const pricing: ModelPricing = { kind: 'priced', card: validCard }
    const ledgerRecorder = createMemoryLedger(Usd.from(5).toAmount())
    let callCount = 0
    const { judge, state } = createHarness({
      pricing,
      ledger: ledgerRecorder.ledger,
      record: makeRecord({
        logprobs: {
          state: 'yes',
          value: { kind: 'top1', dialect: 'ollama-chat' },
          source: CAPTURE_SOURCE,
        },
        output: { formats: { state: 'yes', value: ['json_object'], source: CAPTURE_SOURCE } },
      }),
      capability: makeCapability({ logprobs: { kind: 'top1' } }),
      complete: () => {
        callCount += 1
        if (callCount === 1) {
          return Promise.resolve({
            ...capture.chat,
            logprobs: [
              {
                token: 'no',
                logprob: Math.log(0.6),
                top_logprobs: [{ token: 'no', logprob: Math.log(0.6) }],
              },
            ],
          })
        }
        return Promise.resolve({
          ...capture.chat,
          message: { role: 'assistant', content: '{"answer":"yes","confidence":80}' },
          prompt_eval_count: 45,
          eval_count: 12,
        })
      },
    })

    const outcome = await judge.run(makeNoulRequest())
    expect(outcome.outcome).toBe('answered')
    if (outcome.outcome !== 'answered') throw new Error('expected answered')
    expect(state.sentRequests).toHaveLength(2)
    expect(state.sentRequests[0]?.technique).toBe('top1')
    expect(state.sentRequests[1]?.technique).toBe('stated')
    expect(state.sentRequests[1]?.ollama?.logprobs).toBeUndefined()
    expect(outcome.result.usage).toEqual({ input_tokens: 75, output_tokens: 13 })
    expect(ledgerRecorder.settled).toHaveLength(2)
    expect(outcome.result.muse['safe']?.technique).toBe('stated')

    // Without a stated format captured, a low-confidence top1 fallback refuses engine-failure.
    const noStated = createHarness({
      record: makeRecord({
        logprobs: {
          state: 'yes',
          value: { kind: 'top1', dialect: 'ollama-chat' },
          source: CAPTURE_SOURCE,
        },
      }),
      capability: makeCapability({ logprobs: { kind: 'top1' } }),
      complete: () =>
        Promise.resolve({
          ...capture.chat,
          logprobs: [
            {
              token: 'no',
              logprob: Math.log(0.55),
              top_logprobs: [{ token: 'no', logprob: Math.log(0.55) }],
            },
          ],
        }),
    })
    expect(await noStated.judge.run(makeNoulRequest())).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
  })
})
