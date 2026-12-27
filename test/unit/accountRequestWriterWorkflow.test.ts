import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AccountConfirmations } from '../../src/core/accounts/confirmations'
import {
  AccountPool,
  AccountPoolStoppedError,
  type AccountPoolRequest,
} from '../../src/core/accounts/pool'
import { AccountRequestWriter, activeAccountBilling } from '../../src/core/accounts/requestWriter'
import { ModelApiClient } from '../../src/core/backends/modelapi/client'
import { modelPolicyFor } from '../../src/core/backends/modelapi/modelPolicy'
import type { CreateResponseBody } from '../../src/core/backends/modelapi/schemas'
import { AccountStore, type AccountProvider } from '../../src/core/providers/accounts'
import { AccountRequestJournal } from '../../src/runtime/providers/accountRequestJournal'
import { ownerColdCacheUsd } from '../../src/runtime/providers/accountRequestOwner'
import type { Account, AccountEvent } from '../../src/shared/accounts'
import { parseUsd } from '../../src/shared/accountUsd'
import { ACCOUNT_REQUEST_STORE, UI_TEXT } from '../../src/shared/constants'
import { usdInputSchema } from '../../src/shared/usdSchema'
import { fileConfirmationStore, scriptedAsker } from './helpers/accountConfirmationStore'
import { accountPoolBase } from './helpers/accountPoolBase'
import { collectingLogger } from './helpers/collectingLogger'
import { fileRoots } from './helpers/tempDirs'

const MODEL = 'muse-spark-1.3'
const NOW_MS = Date.parse('2026-12-09T12:00:00.000Z')
const roots = fileRoots()

function makeRequest(): AccountPoolRequest {
  return {
    account: 's1',
    kind: 'conversation',
    owner: 'writer-chat-1',
    budgetOwner: 'writer-chat-1',
    modelId: MODEL,
    isInteractive: true,
    estimate: { requests: 1, inputTokens: 120, outputTokens: 60, costUsd: parseUsd('0.05') },
    checkSharedCaps: () => undefined,
  }
}

function createRealClient(apiKey: () => Promise<string | undefined>): ModelApiClient {
  return new ModelApiClient({
    fetch: () => Promise.reject(new Error('unexpected network fetch in unit test')),
    baseUrl: 'https://api.meta.example',
    apiKey,
    now: () => NOW_MS,
    random: () => 0,
    log: collectingLogger([]),
  })
}

async function createWriterHarness(rows: Account[]) {
  const dir = await roots.fresh('acct-writer-')
  const journal = new AccountRequestJournal(
    path.join(dir, ACCOUNT_REQUEST_STORE.directory),
    () => NOW_MS,
  )
  const asked = { count: 0, answers: ['confirm'] as unknown[] }
  const confirmations = new AccountConfirmations({
    machineId: 'writer-machine',
    now: () => NOW_MS,
    ask: scriptedAsker(asked),
    store: fileConfirmationStore(dir),
  })
  const provider: AccountProvider = {
    id: 'meta',
    policyProvider: 'meta',
    product: 'model-api',
    auth: 'apiKey',
    origin: 'https://api.meta.example',
    accounts: rows,
  }
  const secrets = new Map<string, string>(rows.map((r) => [`meta/${r.id}`, `sk-key-${r.id}`]))
  const readCred = (binding: { provider: string; account: string; origin: string }) => {
    const secret = secrets.get(`${binding.provider}/${binding.account}`)
    return Promise.resolve(
      secret === undefined
        ? undefined
        : {
            v: 1 as const,
            auth: 'apiKey' as const,
            secret,
            provider: binding.provider,
            account: binding.account,
            origin: binding.origin,
          },
    )
  }
  const store = new AccountStore(
    {
      read: () => Promise.resolve(provider),
      writeAccounts: () => Promise.resolve(),
    },
    {
      read: readCred,
      readForRemoval: readCred,
      write: () => Promise.resolve(),
      remove: () => Promise.resolve(),
    },
  )
  const events: AccountEvent[] = []
  const pool = new AccountPool({
    ...accountPoolBase({ provider: 'meta', journal, rows, confirmations, now: () => NOW_MS }),
    settings: () => ({ isSwapOn: true, isParallelOn: true }),
    headroom: (row) => journal.headroom(row, 'meta'),
    canUseModel: (_row, req) => modelPolicyFor(req.modelId).identity.provider === 'meta',
    coldCache: (_prev, _next, req) => ownerColdCacheUsd(req.modelId, req.estimate.inputTokens),
    reserve: (row, estimate, req) =>
      Promise.resolve(journal.reserve('meta', row.id, estimate, req)),
    record: (event) => {
      journal.record(event)
      return Promise.resolve()
    },
    commit: (event, adopt) => {
      journal.commit(event, adopt)
      events.push(event)
    },
    sharedGroupNotice: () => Promise.resolve(),
  })

  const receipts: { account: string; cost: string | null }[] = []
  const rateLimits: { account: string; resetAt: string }[] = []
  let capturedApiKey: (() => Promise<string>) | undefined

  const writer = new AccountRequestWriter({
    store,
    pool,
    refresh: () => Promise.resolve(),
    rateLimit: (account, resetAt) => {
      rateLimits.push({ account, resetAt })
    },
    receipt: (req, _usage, cost) => {
      receipts.push({ account: req.account, cost })
    },
    createClient: (_binding, apiKey) => {
      capturedApiKey = apiKey
      const client = createRealClient(apiKey)
      return Promise.resolve(Object.assign(client, { paidClient: client }))
    },
  })

  return {
    writer,
    journal,
    receipts,
    rateLimits,
    events,
    getCapturedApiKey: () => capturedApiKey,
  }
}

describe('AccountRequestWriter real lease, generator, rate-limit, stop-error, and paidClient guards', () => {
  it('manages promise and async-generator leases, activeAccountBilling, apiKey freshness, rate limits, and double-settle guards', async () => {
    const harness = await createWriterHarness([
      { id: 's1', label: 'Primary', order: 0, thresholds: {} },
      { id: 's2', label: 'Backup', order: 1, thresholds: {} },
    ])

    // Promise overload of withLease exposes AsyncLocalStorage billing and settles known cost
    const value = await harness.writer.withLease(
      makeRequest(),
      'https://api.meta.example',
      async (lease, report) => {
        expect(activeAccountBilling()?.account).toBe('s1')
        expect(lease.isCurrent()).toBe(true)
        lease.beforeSend()
        const key = await harness.getCapturedApiKey()?.()
        expect(key).toBe('sk-key-s1')
        report(usdInputSchema.parse('0.03'), { inputTokens: 80, outputTokens: 20 })
        return 'done'
      },
    )
    expect(value).toBe('done')
    expect(activeAccountBilling()).toBeUndefined()
    expect(harness.receipts).toHaveLength(1)
    expect(harness.writer.current('conversation', 'writer-chat-1')).toBe('s1')
    expect(harness.writer.currentWithoutNext('conversation', 'writer-chat-1')).toBe('s1')

    // Stale apiKey after lease settlement refuses
    await expect(harness.getCapturedApiKey()?.()).rejects.toThrow(UI_TEXT.accounts.invalidAccount)

    // AsyncGenerator overload of withLease stays lazy until iterated and settles on early break
    let hasStarted = false
    const stream = harness.writer.withLease(
      makeRequest(),
      'https://api.meta.example',
      async function* (lease, report) {
        hasStarted = true
        expect(activeAccountBilling()?.account).toBe('s1')
        lease.beforeSend()
        report(usdInputSchema.parse('0.01'), { inputTokens: 10, outputTokens: 5 })
        await Promise.resolve()
        yield 'chunk-1'
        yield 'chunk-2'
      },
    )
    expect(hasStarted).toBe(false)
    const chunks: string[] = []
    for await (const chunk of stream) {
      chunks.push(chunk)
      break
    }
    expect(chunks).toEqual(['chunk-1'])
    expect(harness.receipts).toHaveLength(2)

    // Direct acquire + rateLimit settles $0 when cost is null; second settle throws
    const lease = await harness.writer.acquire(makeRequest(), 'https://api.meta.example')
    lease.beforeSend()
    lease.rateLimit('2026-12-09T12:05:00.000Z')
    await lease.settle(null)
    expect(harness.rateLimits).toHaveLength(1)
    expect(harness.receipts).toHaveLength(3)
    expect(harness.receipts[2]?.cost).toBe('0')
    await expect(lease.settle(null)).rejects.toThrow(UI_TEXT.accounts.invalidAccount)

    // withinRequest delegates to pool
    const inside = await harness.writer.withinRequest('conversation', 'writer-chat-1', () =>
      Promise.resolve('scoped'),
    )
    expect(inside).toBe('scoped')
  })

  it('enforces paidClient pre-send consent and pricing guards over real ModelApiClient and formats AccountPoolStoppedError', async () => {
    const harness = await createWriterHarness([
      {
        id: 's1',
        label: 'Primary',
        order: 0,
        thresholds: { spendUsd: { day: usdInputSchema.parse('10.00') } },
      },
    ])

    const realBaseClient = createRealClient(() => Promise.resolve('sk-key-s1'))
    const askedFeatures: string[] = []
    const paidClient = harness.writer.paidClient(
      realBaseClient,
      makeRequest(),
      'https://api.meta.example',
      {
        feature: 'imageGeneration',
        priceUsd: usdInputSchema.parse('0.04'),
        modelId: MODEL,
        payer: 'apiKey',
      } as unknown as Parameters<AccountRequestWriter['paidClient']>[3],
      true,
      (paid) => {
        askedFeatures.push(paid.feature)
        return Promise.resolve(false)
      },
    )

    const ac = new AbortController()
    // Consent denial stops before any network request is dispatched
    await expect(
      paidClient.createImage(
        { model: 'image-1', prompt: 'logo' } as Parameters<ModelApiClient['createImage']>[0],
        ac.signal,
      ),
    ).rejects.toThrow(UI_TEXT.accounts.unavailable)
    expect(askedFeatures).toEqual(['imageGeneration'])

    // Stream consent denial stops before any network request
    const stream = paidClient.streamResponse(
      {
        model: MODEL,
        instructions: 'Be concise',
        tools: [],
        input: [{ type: 'message', role: 'user', content: 'hi' }],
        max_output_tokens: 64,
      } as unknown as CreateResponseBody,
      ac.signal,
      () => undefined,
    )
    await expect(stream.next()).rejects.toThrow(UI_TEXT.accounts.unavailable)

    // Unpriced model refuses immediately before lease acquisition
    expect(() =>
      paidClient.streamResponse(
        {
          model: 'unknown/unpriced-model',
          instructions: 'Be concise',
          tools: [],
          input: [{ type: 'message', role: 'user', content: 'hi' }],
          max_output_tokens: 64,
        } as unknown as CreateResponseBody,
        ac.signal,
        () => undefined,
      ),
    ).toThrow(UI_TEXT.execModelUnpriced)

    // Exhausted threshold formats AccountPoolStoppedError via accountStopText
    const cappedHarness = await createWriterHarness([
      {
        id: 's1',
        label: 'Primary',
        order: 0,
        thresholds: { spendUsd: { day: usdInputSchema.parse('0.01') } },
      },
    ])
    await expect(
      cappedHarness.writer.acquire(makeRequest(), 'https://api.meta.example'),
    ).rejects.toThrow(AccountPoolStoppedError)
  })
})
