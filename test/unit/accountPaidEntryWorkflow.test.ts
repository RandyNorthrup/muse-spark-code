import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createAccountPaidService,
  paidUseTariff,
  vsCodeAccountPaid,
} from '../../src/host/paid/accountPaidEntry'
import { accountPaidFiles } from '../../src/host/paid/accountPaidFiles'
import { PaidAuthority, type PaidGrant } from '../../src/core/paid/paidAuthority'
import { StaleEpochError } from '../../src/core/paid/accountPaidConsent'
import type { PaidBilling } from '../../src/core/paid/accountPaidRoute'
import {
  ACCOUNT_QUOTE_GRANT_VERSION,
  DEFAULT_MODEL_ID,
  GLOBAL_STATE_KEYS,
  type PaidFeature,
} from '../../src/shared/constants'
import { EN } from '../../src/shared/l10n/en'
import type { PaidQuote, PaidUseRequest } from '../../src/shared/paid'
import { Usd } from '../../src/shared/usd'

const paidTempDirs: string[] = []

afterEach(async () => {
  while (paidTempDirs.length > 0) {
    const dir = paidTempDirs.pop()
    if (dir !== undefined)
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
  }
})

function makeLogger(warnings: string[]) {
  return {
    trace: () => {
      // Sink.
    },
    info: () => {
      // Sink.
    },
    warn: (message: string) => {
      warnings.push(message)
    },
    error: () => {
      // Sink.
    },
  }
}

function sampleQuote(id = 'q-1'): PaidQuote {
  return {
    id,
    feature: 'webSearch',
    provider: 'meta',
    model: DEFAULT_MODEL_ID,
    modelRevision: 1,
    tariffUsd: Usd.from(0.01).toAmount(),
    unit: 'search',
    capturedAt: 1_760_000_000_000,
  }
}

describe('accountPaidEntry and accountPaidFiles real-code workflows', () => {
  it('computes tariffs for every PaidFeature and exercises atomic epoch, grant, and quote persistence on disk', async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), 'muse-acct-paid-files-'))
    paidTempDirs.push(folder)
    const warnings: string[] = []
    const log = makeLogger(warnings)

    const quote = sampleQuote('q-tariff')
    const pricedModel = DEFAULT_MODEL_ID
    const customModel = 'custom-unpriced-model'
    const budget = Usd.from(5).toAmount()
    const tariffRequests: readonly PaidUseRequest[] = [
      { feature: 'webSearch', priceUsd: Usd.from(0.01).toAmount(), quote },
      {
        feature: 'imageGeneration',
        kind: 'generate',
        path: 'out.png',
        sources: [],
        prompt: 'icon',
      },
      { feature: 'voice' },
      {
        feature: 'subagents',
        task: { role: 'worker', objective: 'check', modelId: pricedModel },
      },
      {
        feature: 'teamWorkers',
        dailyBudgetUsd: budget,
        tasks: [
          { role: 'engineering', modelId: pricedModel, taskCeilingTokens: 64_000 },
          {
            role: 'code-review',
            provider: 'openai',
            modelId: customModel,
            priceTier: 'standard',
            taskCeilingTokens: 32_000,
          },
        ],
      },
      {
        feature: 'autoReviewer',
        modelId: pricedModel,
        tool: 'bash',
        action: 'npm test',
        pricing: {
          kind: 'priced',
          card: {
            input: 1e-6,
            output: 2e-6,
            source: 'catalogue',
          },
        },
      },
      { feature: 'autoCompaction', modelId: pricedModel, dailyBudgetUsd: budget },
      { feature: 'judge', modelId: customModel, dailyBudgetUsd: budget },
      { feature: 'legalExplanation', modelId: pricedModel },
      { feature: 'scheduledPrompts', modelId: pricedModel, prompt: 'daily check' },
      {
        feature: 'bestOfN',
        modelId: pricedModel,
        prompt: 'solve',
        attempts: 2,
        requestCeilingPerAttempt: 4,
      },
      { feature: 'hookModels', event: 'preToolUse', kind: 'prompt', modelId: pricedModel },
      { feature: 'tab', modelId: pricedModel, budgetUsd: budget },
    ]
    for (const request of tariffRequests) {
      const tariff = paidUseTariff(request)
      expect(tariff.tariff).toContain(request.feature)
      expect(tariff.price.length).toBeGreaterThan(0)
    }

    const bindingKey = 'binding-alpha'
    let currentGen = 'gen-1'
    const store = accountPaidFiles(
      {
        folder,
        featureGeneration: () => currentGen,
        sleep: () => Promise.resolve(),
        log,
      },
      bindingKey,
    )

    // Missing directory returns undefined epoch/grants/quotes cleanly.
    expect(store.readRevocationEpoch(bindingKey)).toBeUndefined()
    expect(store.readGrants(bindingKey)).toBeUndefined()
    expect(store.readQuoteGrant(quote)).toBeUndefined()
    expect(() => store.readRevocationEpoch('wrong-key')).toThrow(StaleEpochError)

    // Save feature grant under epoch 0 and read it back.
    await store.saveGrantIf(bindingKey, 0, {
      epoch: 0,
      features: new Set<PaidFeature>(['imageGeneration', 'voice']),
      generations: new Map<PaidFeature, string>([
        ['imageGeneration', 'gen-1'],
        ['voice', 'gen-1'],
      ]),
    })
    const loaded = store.readGrants(bindingKey)
    expect(loaded?.epoch).toBe(0)
    expect(loaded?.features.has('imageGeneration')).toBe(true)
    expect(loaded?.features.has('voice')).toBe(true)

    const voiceGrant = (generation: string) => ({
      epoch: 0,
      features: new Set<PaidFeature>(['voice']),
      generations: new Map<PaidFeature, string>([['voice', generation]]),
    })
    // Mismatched epoch or stale generation refuses to write.
    await expect(store.saveGrantIf(bindingKey, 1, voiceGrant('gen-1'))).rejects.toBeInstanceOf(
      StaleEpochError,
    )
    await expect(store.saveGrantIf(bindingKey, 0, voiceGrant('stale-gen'))).rejects.toBeInstanceOf(
      StaleEpochError,
    )

    // Save two quote grants under epoch 0 and verify latestPaidGrant ordering.
    const durableGen = JSON.stringify({
      v: ACCOUNT_QUOTE_GRANT_VERSION,
      epoch: 0,
      hostGeneration: 'qgen-1',
    })
    const grant1: PaidGrant = {
      quote,
      order: 1,
      generation: durableGen,
    }
    const grant2: PaidGrant = {
      quote: sampleQuote('q-tariff-2'),
      order: 2,
      generation: durableGen,
    }
    await store.saveQuoteGrantIf(bindingKey, 0, grant1)
    await store.saveQuoteGrantIf(bindingKey, 0, grant2)
    expect(store.readQuoteGrant(quote)?.order).toBe(2)
    await expect(store.saveQuoteGrantIf(bindingKey, 1, grant1)).rejects.toBeInstanceOf(
      StaleEpochError,
    )

    // Corrupt grant record and unknown feature filename are ignored cleanly with a warning.
    const subdirs = await readdir(folder)
    const bindingDir = path.join(folder, subdirs[0] ?? '')
    await writeFile(path.join(bindingDir, 'grant-0-notAFeature.json'), '{"generation":"gen-1"}')
    await writeFile(path.join(bindingDir, 'grant-0-tab.json'), '{"bad":true}')
    await writeFile(path.join(bindingDir, 'grant-0-judge.json'), '{not-json')
    const afterCorrupt = store.readGrants(bindingKey)
    expect(afterCorrupt?.features.has('tab')).toBe(false)
    expect(warnings.some((w) => w.includes('grant-0-tab.json'))).toBe(true)
    expect(warnings.some((w) => w.includes('grant-0-judge.json'))).toBe(true)

    // Feature generation drift lapses old grants without throwing.
    currentGen = 'gen-2'
    expect(store.readGrants(bindingKey)).toBeUndefined()
    currentGen = 'gen-1'

    // Advance revocation epoch atomically; duplicate advance at old expected throws StaleEpochError.
    await store.advanceEpoch(bindingKey, 0)
    expect(store.readRevocationEpoch(bindingKey)).toBe(1)
    await expect(store.advanceEpoch(bindingKey, 0)).rejects.toBeInstanceOf(StaleEpochError)
    // Writes under superseded epoch 0 now fail; grants/quotes from epoch 0 are no longer current.
    expect(store.readGrants(bindingKey)).toBeUndefined()
    expect(store.readQuoteGrant(quote)).toBeUndefined()
    await expect(store.saveGrantIf(bindingKey, 0, voiceGrant('gen-1'))).rejects.toBeInstanceOf(
      StaleEpochError,
    )

    // Clear epoch < 1 removes old epoch-0 grant and quote files while keeping epoch-1 marker.
    await store.clearGrantsBefore(bindingKey, 1)
    await store.revokeQuoteGrants(bindingKey, 1)
    const remainingFiles = await readdir(bindingDir)
    expect(remainingFiles).toContain('epoch-1')
    expect(remainingFiles.some((f) => f.startsWith('grant-0-'))).toBe(false)
    expect(remainingFiles.some((f) => f.startsWith('quote-0-'))).toBe(false)

    // Replace the binding directory itself with a regular file so readdirSync throws ENOTDIR everywhere.
    await rm(bindingDir, { recursive: true, force: true })
    await writeFile(bindingDir, 'not-a-directory', 'utf8')
    expect(() => store.readRevocationEpoch(bindingKey)).toThrow(/could not be read/)
  })

  it('routes account paid decisions through createAccountPaidService and vsCodeAccountPaid including budget & subagent drift', async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), 'muse-acct-paid-svc-'))
    paidTempDirs.push(folder)
    const warnings: string[] = []
    const log = makeLogger(warnings)
    const authority = new PaidAuthority()

    let quoteOrder = 0
    let quoteGen = 'q-1'
    let windowOnceGen = 0
    let subagentAcceptVersion = 'v1'
    let budgetUsd = Usd.from(5).toAmount()
    let workspaceBudgetValue: unknown = undefined
    let activeBilling: PaidBilling | undefined = {
      provider: 'meta',
      account: 'work-acct',
      credentialRevision: 'cred-1',
      isCurrent: () => true,
    }

    const askedLines: string[] = []
    const service = vsCodeAccountPaid(EN, 'en', {
      base: {
        isOn: () => true,
        canRemember: () => true,
        isJudgeEnabled: () => true,
        acceptJudgePrice: () => Promise.resolve(true),
        authority,
        nextQuoteOrder: () => ++quoteOrder,
        prepareQuoteGeneration: () => Promise.resolve(quoteGen),
        quoteGeneration: () => quoteGen,
        windowOnceGeneration: () => windowOnceGen,
        log,
      },
      billing: () => activeBilling,
      folder,
      dailyBudgetUsd: () => budgetUsd,
      globalState: {
        get: (key) =>
          key === GLOBAL_STATE_KEYS.subagentPriceAcceptance ? subagentAcceptVersion : undefined,
      },
      configuration: {
        inspect: () =>
          workspaceBudgetValue === undefined ? undefined : { workspaceValue: workspaceBudgetValue },
      },
      ask: (_request, _canRemember, _dailyBudgetUsd, accountLine) => {
        askedLines.push(accountLine)
        return Promise.resolve('always')
      },
    })

    const subagentReq: PaidUseRequest = {
      feature: 'subagents',
      task: { role: 'worker', objective: 'analyze', modelId: DEFAULT_MODEL_ID },
    }
    const first = await service.decide(activeBilling, subagentReq, false)
    expect(first).toBe(true)
    expect(askedLines).toHaveLength(1)
    expect(askedLines[0]).toContain('work-acct')

    // Second call under same binding reuses persisted Always without re-asking.
    expect(await service.decide(activeBilling, subagentReq, false)).toBe(true)
    expect(askedLines).toHaveLength(1)

    // User-owned daily budget change keeps approval (no repository budget override).
    budgetUsd = Usd.from(8).toAmount()
    expect(await service.decide(activeBilling, subagentReq, false)).toBe(true)
    expect(askedLines).toHaveLength(1)

    // Subagent price acceptance version drift forces re-asking.
    subagentAcceptVersion = 'v2'
    expect(await service.decide(activeBilling, subagentReq, false)).toBe(true)
    expect(askedLines).toHaveLength(2)

    // Repository-scoped budget change re-quotes via new binding key.
    workspaceBudgetValue = 2
    budgetUsd = Usd.from(2).toAmount()
    expect(await service.decide(activeBilling, subagentReq, false)).toBe(true)
    expect(askedLines).toHaveLength(3)

    // Custom per-call ask callback on createAccountPaidService + revokeAll clears persisted grants.
    const directAsked: string[] = []
    const direct = createAccountPaidService(EN, 'en', {
      base: {
        isOn: () => true,
        canRemember: () => true,
        authority,
        nextQuoteOrder: () => ++quoteOrder,
        quoteGeneration: () => quoteGen,
        log,
      },
      billing: () => activeBilling,
      folder,
      featureGeneration: () => 'direct-1',
      dailyBudgetUsd: () => budgetUsd,
      sleep: () => Promise.resolve(),
      ask: (_req, _canRemember, line) => {
        directAsked.push(`default:${line}`)
        return Promise.resolve('once')
      },
    })
    const voiceReq: PaidUseRequest = { feature: 'voice' }
    const directRes = await direct.decide(activeBilling, voiceReq, false, (_req, _rem, line) => {
      directAsked.push(`override:${line}`)
      return Promise.resolve('once')
    })
    expect(directRes).toBe(true)
    expect(directAsked[0]).toContain('override:')

    // Billing drift (account no longer current) refuses before using stale grant.
    activeBilling = { ...activeBilling, isCurrent: () => false }
    expect(
      await service.decide({ provider: 'meta', account: 'work-acct' }, subagentReq, false),
    ).toBe(false)

    activeBilling = { provider: 'meta', account: 'work-acct', credentialRevision: 'cred-1' }
    windowOnceGen += 1
    quoteGen = 'q-2'
    await service.revokeAll()
    await direct.revokeAll()
  })
})
