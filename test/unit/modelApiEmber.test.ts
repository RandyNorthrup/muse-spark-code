// Muse Ember 1.0 on the Meta Model API backend (dev.meta.ai/docs/muse-ember,
// dev.meta.ai/docs/pricing-rate-limits, dev.meta.ai/docs/reasoning, read
// 2026-12-05): Standard mode only, 1M context, 524,288 max output, two-tier
// pricing ($0.10/$0.004/$0.50 up to 200K input tokens including cached;
// $0.30/$0.012/$1.50 over 200K input tokens billed in full), strict tools off
// until captured live.
import { describe, expect, it } from 'vitest'
import { metaModelFacts } from '../../src/core/backends/modelapi/modelCapabilities'
import { modelPolicyFor, outputLimitFor } from '../../src/core/backends/modelapi/modelPolicy'
import { resolveAutoCompactModel } from '../../src/core/backends/modelapi/autoCompactionAdmission'
import { fitRequest } from '../../src/core/backends/modelapi/sessionBudget'
import { judgePriceOf, worstCaseJudgeCostUsd } from '../../src/core/judge/admission'
import { quoteKeyTasksUsd } from '../../src/core/team/teamPaid'
import { estimateCostUsd } from '../../src/core/usage/insights'
import { createUsageRecord } from '../../src/core/usage/journalRecord'
import { createRunLedger } from '../../src/runtime/exec/runLedger'
import {
  isModelApiModelId,
  MODEL_API_EMBER_MAX_OUTPUT_TOKENS,
  MODEL_API_MIN_OUTPUT_TOKENS,
} from '../../src/shared/constants'
import { effortLevelsFor } from '../../src/shared/effort'
import { toEpochMs } from '../../src/shared/epochMs'
import { modelApiPaidTier } from '../../src/shared/paidBoundary'
import { metaTierPrice, tokenRatePrice } from '../../src/shared/tokenRatePrice'
import { Usd } from '../../src/shared/usd'

describe('muse-ember-1.0 on the Model API backend', () => {
  it('recognizes bare muse-ember-* as Meta first-party without contributor tier', () => {
    expect(isModelApiModelId('muse-ember-1.0')).toBe(true)
    expect(isModelApiModelId('acme/muse-ember-1.0')).toBe(false)
    expect(modelApiPaidTier('muse-ember-1.0')).toBe('ember')
    expect(modelApiPaidTier('muse-ember-1.0-contributor')).toBeUndefined()
  })

  it('prices base (<=200K) and long-context (>200K) tariffs on policy and compaction cards', () => {
    const expectedCard = {
      input: 0.0000001,
      cachedInput: 0.000000004,
      output: 0.0000005,
      longContextTier: {
        fromTokens: 200_001,
        input: 0.0000003,
        cachedInput: 0.000000012,
        output: 0.0000015,
      },
      source: 'catalogue' as const,
    }
    expect(modelPolicyFor('muse-ember-1.0').pricing).toEqual({ kind: 'priced', card: expectedCard })
    expect(resolveAutoCompactModel('muse-ember-1.0')?.pricing).toEqual({
      kind: 'priced',
      card: expectedCard,
    })
  })

  it('switches total-request tariff at 200,001 input tokens (cached included)', () => {
    // Exactly 200,000 input tokens (100K fresh + 100K cached) + 100K output:
    // 0.1 * 0.1 + 0.1 * 0.004 + 0.1 * 0.5 = 0.01 + 0.0004 + 0.05 = $0.0604
    expect(
      estimateCostUsd(
        { inputTokens: 200_000, cachedTokens: 100_000, outputTokens: 100_000 },
        'muse-ember-1.0',
      ),
    ).toBe('0.0604')
    // 200,001 input tokens (100,001 fresh + 100,000 cached) + 100,000 output:
    // billed in full at 3x tier ($0.30 / $0.012 / $1.50 per 1M)
    expect(
      estimateCostUsd(
        { inputTokens: 200_001, cachedTokens: 100_000, outputTokens: 100_000 },
        'muse-ember-1.0',
      ),
    ).toBe('0.1812003')
  })

  it('applies base and long-context rates across session budget, judge, team ceiling, and exec ledger', () => {
    const lowFit = fitRequest({
      modelId: 'muse-ember-1.0',
      estimatedInputTokens: 200_000,
      maxOutputTokens: 100_000,
      capUsd: Usd.from('1').toAmount(),
      spentUsd: Usd.from('0').toAmount(),
    })
    expect(lowFit.estimateUsd).toBe('0.07')

    const highFit = fitRequest({
      modelId: 'muse-ember-1.0',
      estimatedInputTokens: 200_001,
      maxOutputTokens: 100_000,
      capUsd: Usd.from('1').toAmount(),
      spentUsd: Usd.from('0').toAmount(),
    })
    expect(highFit.estimateUsd).toBe('0.2100003')

    // Omitting inputTokens from judgePriceOf yields the conservative long-context ceiling.
    expect(judgePriceOf('muse-ember-1.0')).toEqual({
      input: '0.3',
      cachedInput: '0.012',
      output: '1.5',
    })
    expect(
      worstCaseJudgeCostUsd({
        modelId: 'muse-ember-1.0',
        estimatedInputTokens: 200_000,
        maxOutputTokens: 100_000,
      }),
    ).toBe('0.07')
    expect(
      worstCaseJudgeCostUsd({
        modelId: 'muse-ember-1.0',
        estimatedInputTokens: 200_001,
        maxOutputTokens: 100_000,
      }),
    ).toBe('0.2100003')

    // Team task ceiling quotes $0.50/1M up to 200K tokens and $1.50/1M once >200K is reachable.
    expect(
      quoteKeyTasksUsd([{ role: 'worker', modelId: 'muse-ember-1.0', taskCeilingTokens: 200_000 }]),
    ).toBe('0.1')
    expect(
      quoteKeyTasksUsd([{ role: 'worker', modelId: 'muse-ember-1.0', taskCeilingTokens: 300_000 }]),
    ).toBe('0.45')

    // Exec run ledger reserves worst-case full window at the >200K tier
    // (ceil((948,576 * 0.30 + 100,000 * 1.50) / 1M) = $0.434573) and settles
    // exact <=200K ($0.0604) vs >200K ($0.181201) charges.
    const ledger = createRunLedger({
      capUsd: Usd.from('10').toAmount(),
      maxRequests: 5,
      outputCap: () => MODEL_API_EMBER_MAX_OUTPUT_TOKENS,
    })
    const price = metaTierPrice('ember')
    const lowTicket = ledger.admitResponse({
      model: 'muse-ember-1.0',
      maxOutputTokens: 100_000,
      price,
    })
    if ('refused' in lowTicket) throw new Error(`unexpected refusal: ${lowTicket.refused}`)
    expect(lowTicket.reserveUsd).toBe('0.434573')
    const lowSettled = ledger.settleResponse(lowTicket, {
      kind: 'eof',
      terminal: 'response.completed',
      incompleteReason: null,
      usage: {
        input_tokens: 200_000,
        input_tokens_details: { cached_tokens: 100_000 },
        output_tokens: 100_000,
      },
      parseInvalid: false,
    })
    expect(lowSettled).toEqual({ outcome: 'priced', chargedUsd: '0.0604' })

    const highTicket = ledger.admitResponse({
      model: 'muse-ember-1.0',
      maxOutputTokens: 100_000,
      price,
    })
    if ('refused' in highTicket) throw new Error(`unexpected refusal: ${highTicket.refused}`)
    expect(highTicket.reserveUsd).toBe('0.434573')
    const highSettled = ledger.settleResponse(highTicket, {
      kind: 'eof',
      terminal: 'response.completed',
      incompleteReason: null,
      usage: {
        input_tokens: 200_001,
        input_tokens_details: { cached_tokens: 100_000 },
        output_tokens: 100_000,
      },
      parseInvalid: false,
    })
    expect(highSettled).toEqual({ outcome: 'priced', chargedUsd: '0.181201' })

    // Token rate string names both base and >200K rates loudly (rule 12).
    const quoted = tokenRatePrice('ember')
    expect(quoted).toContain('200,001')
    expect(quoted).toContain('$0.300')
    expect(quoted).toContain('$1.500')
  })

  it('uses Ember output max (524,288), minimal..max efforts, and leaves strict tools off', () => {
    const policy = modelPolicyFor('muse-ember-1.0')
    expect(policy.output.maxTokens).toBe(MODEL_API_EMBER_MAX_OUTPUT_TOKENS)
    expect(policy.output.minTokens).toBe(MODEL_API_MIN_OUTPUT_TOKENS)
    expect(outputLimitFor(policy, 600_000)).toBe(524_288)
    expect(effortLevelsFor('muse-ember-1.0', undefined, 'modelApi')).toEqual([
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
    ])
    expect(metaModelFacts('muse-ember-1.0')?.capabilities).toEqual({
      toolCalling: true,
      vision: true,
      reasoning: true,
      parallelToolCalls: true,
    })
    const record = createUsageRecord(
      {
        input_tokens: 200_001,
        output_tokens: 100_000,
        input_tokens_details: { cached_tokens: 100_000 },
      },
      {
        id: 'u-ember',
        kind: 'vscodeChat',
        client: 'vscode',
        backend: 'modelApi',
        provider: 'meta',
        model: 'muse-ember-1.0',
        at: toEpochMs(1_796_493_600_000),
        startedAt: toEpochMs(1_796_493_599_000),
        outcome: 'completed',
      },
    )
    expect(record.cost).toMatchObject({ certainty: 'computed', usd: '0.1812003' })
  })
})

describe('muse-ember-1.1 on the Model API backend', () => {
  it('recognizes muse-ember-1.1 as flat Standard-only tier with no contributor variant', () => {
    expect(isModelApiModelId('muse-ember-1.1')).toBe(true)
    expect(modelApiPaidTier('muse-ember-1.1')).toBe('ember11')
    expect(modelApiPaidTier('muse-ember-1.1-contributor')).toBeUndefined()
    expect(metaTierPrice('ember11')).not.toHaveProperty('longContextTier')
    const flatCard = {
      input: 0.00000007,
      cachedInput: 0.000000002,
      output: 0.00000035,
      source: 'catalogue' as const,
    }
    expect(modelPolicyFor('muse-ember-1.1').pricing).toEqual({ kind: 'priced', card: flatCard })
    expect(resolveAutoCompactModel('muse-ember-1.1')?.pricing).toEqual({
      kind: 'priced',
      card: flatCard,
    })
  })

  it('keeps flat $0.07/$0.002/$0.35 pricing past 200K input tokens with 524,288 output max', () => {
    expect(
      estimateCostUsd(
        { inputTokens: 200_000, cachedTokens: 100_000, outputTokens: 100_000 },
        'muse-ember-1.1',
      ),
    ).toBe('0.0422')
    expect(
      estimateCostUsd(
        { inputTokens: 200_001, cachedTokens: 100_000, outputTokens: 100_000 },
        'muse-ember-1.1',
      ),
    ).toBe('0.04220007')
    expect(
      estimateCostUsd(
        { inputTokens: 500_000, cachedTokens: 100_000, outputTokens: 100_000 },
        'muse-ember-1.1',
      ),
    ).toBe('0.0632')
    expect(tokenRatePrice('ember11')).toBe(
      '$0.070/1M input, $0.0020/1M cached input, $0.350/1M output tokens',
    )
    const policy = modelPolicyFor('muse-ember-1.1')
    expect(policy.output.maxTokens).toBe(MODEL_API_EMBER_MAX_OUTPUT_TOKENS)
    expect(outputLimitFor(policy, 600_000)).toBe(524_288)
    expect(effortLevelsFor('muse-ember-1.1', undefined, 'modelApi')).toEqual([
      'minimal',
      'low',
      'medium',
      'high',
      'xhigh',
      'max',
    ])
    expect(metaModelFacts('muse-ember-1.1')?.capabilities).toEqual({
      toolCalling: true,
      vision: true,
      reasoning: true,
      parallelToolCalls: true,
    })
    expect(judgePriceOf('muse-ember-1.1')).toEqual({
      input: '0.07',
      cachedInput: '0.002',
      output: '0.35',
    })
    expect(
      fitRequest({
        modelId: 'muse-ember-1.1',
        estimatedInputTokens: 200_000,
        maxOutputTokens: 100_000,
        capUsd: Usd.from('1').toAmount(),
        spentUsd: Usd.from('0').toAmount(),
      }).estimateUsd,
    ).toBe('0.049')
    expect(
      fitRequest({
        modelId: 'muse-ember-1.1',
        estimatedInputTokens: 500_000,
        maxOutputTokens: 100_000,
        capUsd: Usd.from('1').toAmount(),
        spentUsd: Usd.from('0').toAmount(),
      }).estimateUsd,
    ).toBe('0.07')
    expect(
      quoteKeyTasksUsd([{ role: 'worker', modelId: 'muse-ember-1.1', taskCeilingTokens: 200_000 }]),
    ).toBe('0.07')
    expect(
      quoteKeyTasksUsd([{ role: 'worker', modelId: 'muse-ember-1.1', taskCeilingTokens: 400_000 }]),
    ).toBe('0.14')
    const ledger = createRunLedger({
      capUsd: Usd.from('10').toAmount(),
      maxRequests: 5,
      outputCap: () => MODEL_API_EMBER_MAX_OUTPUT_TOKENS,
    })
    const ticket = ledger.admitResponse({
      model: 'muse-ember-1.1',
      maxOutputTokens: 100_000,
      price: metaTierPrice('ember11'),
    })
    if ('refused' in ticket) throw new Error(`unexpected refusal: ${ticket.refused}`)
    expect(ticket.reserveUsd).toBe('0.101401')
    const settled = ledger.settleResponse(ticket, {
      kind: 'eof',
      terminal: 'response.completed',
      incompleteReason: null,
      usage: {
        input_tokens: 500_000,
        input_tokens_details: { cached_tokens: 100_000 },
        output_tokens: 100_000,
      },
      parseInvalid: false,
    })
    expect(settled).toEqual({ outcome: 'priced', chargedUsd: '0.0632' })
  })
})
