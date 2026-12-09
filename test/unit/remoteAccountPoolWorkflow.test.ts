import { describe, expect, it } from 'vitest'
import { accountPolicyFor } from '../../src/core/providers/accountPolicy'
import {
  AccountPlacementError,
  AccountPlacements,
  AccountRouteError,
  RemoteAccountPool,
  sendToDeviceLabel,
  type AccountPlacement,
  type AccountRouteRequest,
  type DeviceAccountClaim,
} from '../../src/core/team/remotePool'
import type { AccountLimitBlock } from '../../src/core/accounts/limitBlock'
import type { Account } from '../../src/shared/accounts'
import { ACCOUNT_REMOTE_LIMIT_DEFAULT_MS, UI_TEXT } from '../../src/shared/constants'

const NOW_MS = Date.parse('2026-12-09T14:00:00.000Z')

function sampleAccounts(): Account[] {
  return [
    { id: 'acct-a', label: 'Primary', order: 0, limitGroup: 'grp-1', thresholds: {} },
    { id: 'acct-b', label: 'Secondary', order: 1, limitGroup: 'grp-2', thresholds: {} },
    { id: 'acct-c', label: 'SameGroup', order: 2, limitGroup: 'grp-1', thresholds: {} },
  ]
}

function makePlacementHarness(options?: {
  readonly onePerDevice?: () => boolean
  readonly isKnown?: (row: AccountPlacement) => boolean
}) {
  let rows: AccountPlacement[] = []
  const placements = new AccountPlacements({
    store: {
      read: () => Promise.resolve(rows),
      write: (next, check) => {
        check()
        rows = [...next]
        return Promise.resolve()
      },
    },
    isKnown: options?.isKnown ?? (() => true),
    ...(options?.onePerDevice !== undefined && { onePerDevicePerProvider: options.onePerDevice }),
  })
  return {
    placements,
    getRows: () => rows,
    setRows: (next: AccountPlacement[]) => {
      rows = next
    },
  }
}

describe('AccountPlacements and RemoteAccountPool routing, limits, stickiness, and claims', () => {
  it('enforces placement uniqueness, snapshot invalidation, unknown placement rejection, and sendToDeviceLabel', async () => {
    expect(sendToDeviceLabel('mac-studio')).toContain('mac-studio')
    let isKnownEnabled = true
    let isOnePerDevice = true
    const harness = makePlacementHarness({
      onePerDevice: () => isOnePerDevice,
      isKnown: () => isKnownEnabled,
    })

    await harness.placements.pin({ provider: 'openai', account: 'acct-a', device: 'dev-1' })
    expect(harness.getRows()).toEqual([{ provider: 'openai', account: 'acct-a', device: 'dev-1' }])

    // Second account on same device/provider collides while onePerDevicePerProvider is true
    await expect(
      harness.placements.pin({ provider: 'openai', account: 'acct-b', device: 'dev-1' }),
    ).rejects.toThrow(AccountPlacementError)

    // Allowing multiple per device permits pinning acct-b onto dev-1
    isOnePerDevice = false
    await harness.placements.pin({ provider: 'openai', account: 'acct-b', device: 'dev-1' })
    const snap = await harness.placements.snapshot()
    expect(snap.rows).toHaveLength(2)

    // Rule toggle invalidates an existing snapshot's check()
    isOnePerDevice = true
    expect(() => {
      snap.check()
    }).toThrow(UI_TEXT.accounts.routeUnavailable)

    // Unknown placement is refused
    isKnownEnabled = false
    await expect(
      harness.placements.pin({ provider: 'openai', account: 'acct-c', device: 'dev-2' }),
    ).rejects.toThrow(UI_TEXT.accounts.routeUnavailable)
  })

  it('selects routes by headroom, preserves conversation stickiness, enforces vendorLimit blocks, and guards beforeSend/claims', async () => {
    const harness = makePlacementHarness()
    await harness.placements.pin({ provider: 'openai', account: 'acct-a', device: 'dev-1' })
    await harness.placements.pin({ provider: 'openai', account: 'acct-b', device: 'dev-2' })
    await harness.placements.pin({ provider: 'openai', account: 'acct-c', device: 'dev-3' })

    let clockMs = NOW_MS
    let accounts = sampleAccounts()
    let offers: { device: string; headroom: Record<string, 'ample' | 'some' | 'none'> }[] = [
      { device: 'dev-1', headroom: { openai: 'some' } },
      { device: 'dev-2', headroom: { openai: 'ample' } },
      { device: 'dev-3', headroom: { openai: 'ample' } },
    ]
    const savedLimits = new Map<string, AccountLimitBlock>()
    const finishes: string[] = []
    let shouldAdmit = true
    let isClaimValid = true

    const pool = new RemoteAccountPool({
      placements: harness.placements,
      accounts: () => accounts,
      policy: (provider) => accountPolicyFor(provider, 'api'),
      now: () => clockMs,
      limitStore: {
        read: (owner) => Promise.resolve(savedLimits.get(owner)),
        write: (owner, block) => {
          savedLimits.set(owner, block)
          return Promise.resolve()
        },
      },
      offers: () => offers,
      canRoute: () => true,
      admit: () => {
        if (!shouldAdmit) return Promise.resolve(undefined)
        const claim: DeviceAccountClaim = {
          check: () => {
            if (!isClaimValid) throw new AccountRouteError('routeUnavailable')
          },
          finish: (outcome) => {
            finishes.push(outcome)
            return Promise.resolve()
          },
        }
        return Promise.resolve(claim)
      },
    })

    const baseRequest: AccountRouteRequest = {
      provider: 'openai',
      modelId: 'gpt-6.2-astra',
      account: 'acct-a',
      owner: 'owner-1',
      kind: 'conversation',
      budgetOwner: 'owner-1',
    }

    // Conversation keeps its current account (acct-a on dev-1) while it still has headroom
    const first = await pool.run(baseRequest, ({ device, request, beforeSend }) => {
      beforeSend()
      return Promise.resolve({ device, modelId: request.modelId })
    })
    expect(first).toEqual({ device: 'dev-1', modelId: 'gpt-6.2-astra' })
    expect(finishes.at(-1)).toBe('returned')

    // Missing explicit destination throws missingDevice
    await expect(
      pool.run({ ...baseRequest, destination: 'dev-missing' }, () => Promise.resolve('nope')),
    ).rejects.toMatchObject({ code: 'missingDevice' })

    // Explicit destination selects that exact device
    const explicit = await pool.run(
      { ...baseRequest, destination: 'dev-2' },
      ({ device, beforeSend }) => {
        beforeSend()
        return Promise.resolve(device)
      },
    )
    expect(explicit).toBe('dev-2')

    // Worker without sticky selects highest headroom (dev-2 or dev-3 over dev-1's 'some')
    const workerReq: AccountRouteRequest = {
      provider: 'openai',
      modelId: 'gpt-6.2-astra',
      account: 'acct-a',
      owner: 'worker-1',
      kind: 'worker',
      budgetOwner: 'owner-1',
    }
    const workerChoice = await pool.run(workerReq, ({ device, beforeSend }) => {
      beforeSend()
      return Promise.resolve(device)
    })
    expect(['dev-2', 'dev-3']).toContain(workerChoice)

    // Concurrent dispatch for same owner throws busyOwner
    const gate = Promise.withResolvers<undefined>()
    const inFlight = pool.run(baseRequest, async ({ beforeSend }) => {
      beforeSend()
      await gate.promise
      return 'done'
    })
    await expect(pool.run(baseRequest, () => Promise.resolve('second'))).rejects.toMatchObject({
      code: 'busyOwner',
    })
    gate.resolve(undefined)
    expect(await inFlight).toBe('done')

    // Dispatch returning without calling beforeSend refuses and settles claim as notSent
    await expect(pool.run(baseRequest, () => Promise.resolve('forgot'))).rejects.toMatchObject({
      code: 'routeUnavailable',
    })
    expect(finishes.at(-1)).toBe('notSent')

    // Dispatch throwing after beforeSend settles claim as uncertain
    await expect(
      pool.run(baseRequest, ({ beforeSend }) => {
        beforeSend()
        return Promise.reject(new Error('transport dropped'))
      }),
    ).rejects.toThrow('transport dropped')
    expect(finishes.at(-1)).toBe('uncertain')

    // vendorLimit trigger blocks grp-1 (acct-a and acct-c) and persists durable block, routing to acct-b (dev-2)
    const afterLimit = await pool.run(
      {
        ...baseRequest,
        account: 'acct-a',
        owner: 'owner-limit',
        trigger: { kind: 'vendorLimit', reason: 'rateLimited', resetAt: null },
      },
      ({ device, beforeSend }) => {
        beforeSend()
        return Promise.resolve(device)
      },
    )
    expect(afterLimit).toBe('dev-2')
    const storedBlock = savedLimits.get(JSON.stringify(['openai', 'conversation', 'owner-limit']))
    expect(storedBlock?.expiresAt).toBe(NOW_MS + ACCOUNT_REMOTE_LIMIT_DEFAULT_MS)

    // Second vendorLimit trigger on a different group marks isOverlapping and extends explicit resetAt
    const extendedIso = new Date(NOW_MS + ACCOUNT_REMOTE_LIMIT_DEFAULT_MS * 2).toISOString()
    await expect(
      pool.run(
        {
          ...baseRequest,
          account: 'acct-b',
          owner: 'owner-limit',
          trigger: { kind: 'vendorLimit', reason: 'quota', resetAt: extendedIso },
        },
        ({ beforeSend }) => {
          beforeSend()
          return Promise.resolve('never')
        },
      ),
    ).rejects.toMatchObject({ code: 'routeUnavailable' })
    const overlapped = savedLimits.get(JSON.stringify(['openai', 'conversation', 'owner-limit']))
    expect(overlapped?.isOverlapping).toBe(true)
    expect(overlapped?.expiresAt).toBe(Date.parse(extendedIso))

    // Once block expires, routing works again
    clockMs = Date.parse(extendedIso) + 1000
    const recovered = await pool.run(
      { ...baseRequest, account: 'acct-a', owner: 'owner-limit' },
      ({ device, beforeSend }) => {
        beforeSend()
        return Promise.resolve(device)
      },
    )
    expect(recovered).toBe('dev-2')

    // Disappearing device offer before beforeSend throws missingDevice
    await expect(
      pool.run(baseRequest, ({ beforeSend }) => {
        offers = []
        beforeSend()
        return Promise.resolve('never')
      }),
    ).rejects.toMatchObject({ code: 'missingDevice' })

    // Restore offers; invalid claim check fails beforeSend
    offers = [
      { device: 'dev-1', headroom: { openai: 'ample' } },
      { device: 'dev-2', headroom: { openai: 'ample' } },
    ]
    isClaimValid = false
    await expect(
      pool.run(baseRequest, ({ beforeSend }) => {
        beforeSend()
        return Promise.resolve('never')
      }),
    ).rejects.toMatchObject({ code: 'routeUnavailable' })
    isClaimValid = true

    // Denied admit() throws routeUnavailable
    shouldAdmit = false
    await expect(pool.run(baseRequest, () => Promise.resolve('nope'))).rejects.toMatchObject({
      code: 'routeUnavailable',
    })
    shouldAdmit = true

    // Unknown account throws invalidAccount
    accounts = []
    await expect(
      pool.run({ ...baseRequest, account: 'unknown-acct', owner: 'fresh-owner' }, () =>
        Promise.resolve('nope'),
      ),
    ).rejects.toThrow(UI_TEXT.accounts.invalidAccount)
  })
})
