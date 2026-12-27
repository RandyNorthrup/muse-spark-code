import { describe, expect, it } from 'vitest'
import {
  createSystemOneJudge,
  type SystemOneJudgeDependencies,
  type SystemOnePost,
  type SystemOneReserveResult,
  type SystemOneSelection,
} from '../../src/core/judge/systemone/source'
import { SYSTEMONE_CAPABILITIES } from '../../src/core/providers/capabilities'
import { usdInputSchema } from '../../src/shared/usdSchema'
import { collectingLogger } from './helpers/collectingLogger'

const FIRST_CAP = SYSTEMONE_CAPABILITIES[0]

function defaultMeasure(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4))
}

function overBudgetReserve(): Promise<SystemOneReserveResult> {
  return Promise.resolve({ reserved: false, reason: 'over-budget' })
}

function validSelection(overrides: Partial<SystemOneSelection> = {}): SystemOneSelection {
  return {
    generation: 1,
    presetId: FIRST_CAP?.presetId ?? 'openrouter-jev',
    model: FIRST_CAP?.requestModel ?? 'typesafe/jev-1.13',
    enabled: true,
    selection: 'explicit',
    confidential: false,
    consent: 'granted',
    revocation: 0,
    ...overrides,
  }
}

function validJudgeInput(model?: string) {
  return {
    ...(model !== undefined && { model }),
    state: {
      summary: 'Check deployment readiness with sk-ant-api03-1234567890abcdef1234567890abcdef',
    },
    questions: {
      q1: {
        type: 'noul' as const,
        instructions: 'Is this change safe to merge?',
      },
    },
  }
}

describe('createSystemOneJudge pre-send policy, routing, budget, redaction, and withdrawal guards', () => {
  it('enforces policy, route, schema, token-limit, reservation, and abort guards before any request leaves', async () => {
    const logs: string[] = []
    let selection: SystemOneSelection | undefined
    let measureFn: (text: string) => number = defaultMeasure
    let reserveFn: (usd: string) => Promise<SystemOneReserveResult> = overBudgetReserve
    let wasPostCalled = false

    const deps: SystemOneJudgeDependencies = {
      log: collectingLogger(logs),
      configuration: () => selection,
      readKey: () => Promise.resolve('sk-test-judge-key'),
      measureTokens: (text) => measureFn(text),
      reserve: (usd) => reserveFn(usd),
      post: () => {
        wasPostCalled = true
        return Promise.resolve({ sent: false, status: 0, body: undefined })
      },
    }
    const runtime = createSystemOneJudge(deps)
    const liveSignal = new AbortController().signal

    // Policy refusals run with zero I/O
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'source-unavailable',
    })

    selection = validSelection({ generation: -1 })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'source-unavailable',
    })

    selection = validSelection({ enabled: false })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'explicit-off',
    })

    selection = validSelection({ confidential: true })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'confidential-refused',
    })

    selection = validSelection({ selection: 'auto' })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'source-untested',
    })

    selection = validSelection({ consent: 'declined' })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'consent-declined',
    })

    selection = validSelection({ consent: 'needed' })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'consent-needed',
    })

    // Route & model capability refusals
    selection = validSelection({ presetId: 'unknown-preset' })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'source-unavailable',
    })

    selection = validSelection({ model: 'unknown-model-id' })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'capability-unavailable',
    })

    selection = validSelection()
    expect(await runtime.judge(validJudgeInput('different-model'), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'capability-unavailable',
    })

    // Invalid schema refuses cleanly
    expect(await runtime.judge({ state: 'not-an-object', questions: {} }, liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })

    // Measurement failures: over-context, zero tokens, throwing meter
    measureFn = () => 10_000_000
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'over-context',
    })
    measureFn = () => 0
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    measureFn = () => {
      throw new Error('tokenizer failed')
    }
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })

    // Already-aborted caller signal cancels before reserve
    measureFn = defaultMeasure
    const aborted = new AbortController()
    aborted.abort()
    expect(await runtime.judge(validJudgeInput(), aborted.signal)).toEqual({
      outcome: 'no-answer',
      reason: 'cancelled',
    })

    // Reservation refusals map over-budget, unpriced, ledger-unavailable, and throwing reserve
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'over-budget',
    })
    reserveFn = () => Promise.resolve({ reserved: false, reason: 'unpriced' })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'unpriced',
    })
    reserveFn = () => Promise.resolve({ reserved: false, reason: 'ledger-unavailable' })
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    reserveFn = () => Promise.reject(new Error('disk offline'))
    expect(await runtime.judge(validJudgeInput(), liveSignal)).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    expect(wasPostCalled).toBe(false)
  })

  it('refunds reserved claims when fences trip, keys fail, or transport withdraws before send', async () => {
    const logs: string[] = []
    let selection: SystemOneSelection = validSelection()
    let refunds = 0
    let shouldCheckThrow = false
    let shouldRefundThrow = false
    let keyResult: Promise<string | undefined> = Promise.resolve('sk-live-key')
    let capturedPost: SystemOnePost | undefined
    let postBehavior: 'unsent' | 'revoke-then-unsent' | 'throw' = 'unsent'

    const runtime = createSystemOneJudge({
      log: collectingLogger(logs),
      configuration: () => selection,
      readKey: () => keyResult,
      measureTokens: (text) => Math.max(1, Math.ceil(text.length / 4)),
      reserve: () =>
        Promise.resolve({
          reserved: true,
          claim: {
            reservedUsd: usdInputSchema.parse('0.50'),
            check: () => {
              if (shouldCheckThrow) throw new Error('cap exhausted')
            },
            settle: () => Promise.resolve(),
            refund: () => {
              if (shouldRefundThrow) return Promise.reject(new Error('refund failed'))
              refunds += 1
              return Promise.resolve()
            },
          },
        }),
      post: (req) => {
        capturedPost = req
        switch (postBehavior) {
          case 'throw': {
            return Promise.reject(new Error('network reset'))
          }
          case 'revoke-then-unsent': {
            expect(req.proceed()).toBe(true)
            selection = validSelection({ revocation: 1 })
            expect(req.proceed()).toBe(false)
            return Promise.resolve({ sent: false, status: 0, body: undefined })
          }
          case 'unsent': {
            return Promise.resolve({ sent: false, status: 0, body: undefined })
          }
        }
      },
    })
    const signal = new AbortController().signal

    // Claim check failure refunds and returns over-budget
    shouldCheckThrow = true
    expect(await runtime.judge(validJudgeInput(), signal)).toEqual({
      outcome: 'no-answer',
      reason: 'over-budget',
    })
    expect(refunds).toBe(1)
    shouldCheckThrow = false

    // Missing key refunds and returns source-unavailable
    keyResult = Promise.resolve('')
    expect(await runtime.judge(validJudgeInput(), signal)).toEqual({
      outcome: 'no-answer',
      reason: 'source-unavailable',
    })
    expect(refunds).toBe(2)

    // Key read error refunds and returns engine-failure
    keyResult = Promise.reject(new Error('key read blocked'))
    expect(await runtime.judge(validJudgeInput(), signal)).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    expect(refunds).toBe(3)

    // Secret is redacted from outbound body; mid-post revocation trips proceed() and refunds
    keyResult = Promise.resolve('sk-live-key')
    postBehavior = 'revoke-then-unsent'
    expect(await runtime.judge(validJudgeInput(), signal)).toEqual({
      outcome: 'no-answer',
      reason: 'consent-needed',
    })
    expect(refunds).toBe(4)
    expect(capturedPost?.body).not.toContain('sk-ant-api03-')

    // Reset selection; plain unsent transport withdraws and refunds as engine-failure
    selection = validSelection()
    postBehavior = 'unsent'
    expect(await runtime.judge(validJudgeInput(), signal)).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    expect(refunds).toBe(5)

    // Throwing post returns engine-failure without refunding (unknown wire state)
    postBehavior = 'throw'
    expect(await runtime.judge(validJudgeInput(), signal)).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    expect(refunds).toBe(5)

    // Refund failure logs warning and returns engine-failure
    postBehavior = 'unsent'
    shouldRefundThrow = true
    expect(await runtime.judge(validJudgeInput(), signal)).toEqual({
      outcome: 'no-answer',
      reason: 'engine-failure',
    })
    expect(logs.some((line) => line.includes('SystemOne refund failed'))).toBe(true)
  })
})
