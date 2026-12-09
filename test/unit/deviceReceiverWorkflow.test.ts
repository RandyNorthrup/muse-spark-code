// M100 receiver and M108 device account receiver over real durable journals,
// real DeviceActionGrants, and real AccountPool.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AccountConfirmations } from '../../src/core/accounts/confirmations'
import { AccountPool, type AccountPoolRequest } from '../../src/core/accounts/pool'
import { modelPolicyFor } from '../../src/core/backends/modelapi/modelPolicy'
import {
  DeviceActionGrants,
  type DeviceReceiverActionState,
} from '../../src/core/devices/actionGrants'
import {
  AttemptJournal,
  deviceDispatchDigest,
  type AttemptJournalOwner,
  type DeviceOutcome,
} from '../../src/core/devices/attemptJournal'
import { DeviceJournalError } from '../../src/core/devices/attemptJournal'
import { DevicePairingError } from '../../src/core/devices/pairing'
import type { DeviceChannel } from '../../src/host/devices/deviceChannel'
import { assertJournalOwner } from '../../src/host/devices/deviceProduction'
import {
  bindDeviceReceiverActionGrants,
  DeviceAccountAdmissionError,
  DeviceAccountReceiver,
  DeviceActionGrantError,
  DeviceReceiver,
  type DeviceExecutionBoundary,
  type DeviceLocalAttempt,
  type DeviceReceiverExecution,
  type DeviceReceiverPolicy,
} from '../../src/host/devices/deviceReceiver'
import { AccountRequestJournal } from '../../src/runtime/providers/accountRequestJournal'
import { ownerColdCacheUsd } from '../../src/runtime/providers/accountRequestOwner'
import type { Account } from '../../src/shared/accounts'
import { parseUsd } from '../../src/shared/accountUsd'
import { ACCOUNT_REQUEST_STORE, DEVICE_LIMITS, UI_TEXT } from '../../src/shared/constants'
import {
  type DeviceDispatch,
  type DeviceFrame,
  type DeviceGrantRequest,
  type DeviceJournalRecord,
} from '../../src/shared/devices'
import type { PaidUseRequest } from '../../src/shared/paid'
import { canonicalUsd, usdAmountSchema } from '../../src/shared/usdSchema'
import { fileConfirmationStore, scriptedAsker } from './helpers/accountConfirmationStore'
import { accountPoolBase } from './helpers/accountPoolBase'
import { levelLogger, type LoggedMessage } from './helpers/collectingLogger'
import {
  deviceCaps,
  deviceCheck,
  deviceGrant,
  useDeviceStorageRoot,
} from './helpers/deviceFixtures'

const INCARNATION = '1'.repeat(32)
const PAIR_ID = 'a'.repeat(32)
const OWNER_ID = 'b'.repeat(32)
const NOW = Date.parse('2026-10-22T12:00:00.000Z')
const MODEL = 'muse-spark-1.3'

function hexId(value: number): string {
  return value.toString(16).padStart(32, '0')
}

function usageFor(index: number): DeviceOutcome['usage'] {
  return {
    settlementId: hexId(5000 + index),
    payer: 'local',
    certainty: 'known',
    inputTokens: 10,
    outputTokens: 5,
    returnedUsd: canonicalUsd(0),
    retainedLiabilityUsd: canonicalUsd(0),
  }
}

function makeDispatch(index: number): DeviceDispatch {
  const grant = deviceGrant(PAIR_ID)
  const bare = deviceCheck(grant)
  const shaped: DeviceDispatch = {
    ...bare,
    identity: {
      ...bare.identity,
      attemptId: hexId(700 + index),
    },
  }
  return { ...shaped, payloadDigest: deviceDispatchDigest(shaped) }
}

function grantRequestFor(dispatch: DeviceDispatch): DeviceGrantRequest {
  return {
    version: 1,
    pairId: dispatch.identity.pairId,
    ownerId: OWNER_ID,
    roleId: '7'.repeat(32),
    mode: 'manual',
    repositoryId: dispatch.repositoryId,
    lanes: true,
    checks: true,
    quota: deviceCaps,
  }
}

type RetirementResult = Awaited<DeviceLocalAttempt['retirement']>

interface LocalLeaseHandle {
  readonly attempt: DeviceLocalAttempt
  readonly started: () => boolean
  readonly paused: () => boolean
  readonly cancelled: () => boolean
  readonly released: () => boolean
  readonly boundary: () => DeviceExecutionBoundary | undefined
  readonly settle: (result: RetirementResult) => void
  readonly failRetirement: (error: unknown) => void
  readonly whenReleased: Promise<undefined>
  readonly whenPaused: Promise<undefined>
  readonly whenCancelled: Promise<undefined>
}

function createLocalLease(
  index: number,
  hooks: {
    readonly onStart?: (boundary: DeviceExecutionBoundary) => Promise<void>
    readonly onCancel?: () => Promise<void>
    readonly onPause?: () => Promise<void>
  } = {},
): LocalLeaseHandle {
  let didStart = false
  let didPause = false
  let didCancel = false
  let didRelease = false
  let capturedBoundary: DeviceExecutionBoundary | undefined
  const releasedDeferred = Promise.withResolvers<undefined>()
  const pausedDeferred = Promise.withResolvers<undefined>()
  const cancelledDeferred = Promise.withResolvers<undefined>()
  const retirementDeferred = Promise.withResolvers<RetirementResult>()
  const attempt: DeviceLocalAttempt = {
    usage: usageFor(index),
    start: async (boundary) => {
      capturedBoundary = boundary
      didStart = true
      await hooks.onStart?.(boundary)
    },
    pause: async () => {
      didPause = true
      pausedDeferred.resolve(undefined)
      await hooks.onPause?.()
    },
    cancel: async () => {
      didCancel = true
      cancelledDeferred.resolve(undefined)
      await hooks.onCancel?.()
    },
    retirement: retirementDeferred.promise,
    release: () => {
      didRelease = true
      releasedDeferred.resolve(undefined)
      return Promise.resolve()
    },
  }
  return {
    attempt,
    started: () => didStart,
    paused: () => didPause,
    cancelled: () => didCancel,
    released: () => didRelease,
    boundary: () => capturedBoundary,
    settle: retirementDeferred.resolve,
    failRetirement: retirementDeferred.reject,
    whenReleased: releasedDeferred.promise,
    whenPaused: pausedDeferred.promise,
    whenCancelled: cancelledDeferred.promise,
  }
}

function makePolicy(overrides: Partial<DeviceReceiverPolicy> = {}): DeviceReceiverPolicy {
  const grant = deviceGrant(PAIR_ID)
  return {
    currentGrant: () => Promise.resolve(grant),
    assertAllowed: () => Promise.resolve(),
    approve: () => Promise.resolve(true),
    paidGate: { isOn: () => true },
    paidConsent: { allows: () => Promise.resolve(true) },
    assertPaidBinding: () => Promise.resolve(),
    ...overrides,
  }
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 25)
  })
}

describe('M100 DeviceReceiver workflow', () => {
  const { fixture } = useDeviceStorageRoot('m100-receiver-')

  const owner = (): AttemptJournalOwner => ({
    assertOwner: () =>
      assertJournalOwner(fixture.parent, process.platform, () =>
        typeof process.getuid === 'function' ? process.getuid() : undefined,
      ),
  })

  async function openJournal(): Promise<AttemptJournal> {
    return await AttemptJournal.create(
      path.join(fixture.parent, 'attempts'),
      owner(),
      fixture.storage,
    )
  }

  it('rejects a malformed incarnationId on open and reconciles non-terminal records on restart', async () => {
    const journal = await openJournal()
    const retained: DeviceJournalRecord[][] = []
    const execution: DeviceReceiverExecution = {
      retain: (records) => {
        retained.push([...records])
        return Promise.resolve()
      },
      admit: () => Promise.resolve(createLocalLease(0).attempt),
    }
    const logged: LoggedMessage[] = []

    await expect(
      DeviceReceiver.open('bad-id', journal, execution, makePolicy(), levelLogger(logged)),
    ).rejects.toThrow(DeviceJournalError)

    // Pre-seed one admitted record and one cancellation before reopening a new receiver.
    const prior = makeDispatch(1)
    const cancelled = makeDispatch(2)
    await journal.admit(prior, usageFor(1), NOW)
    await journal.recordCancellation(cancelled.identity)

    const receiver = await DeviceReceiver.open(
      INCARNATION,
      journal,
      execution,
      makePolicy(),
      levelLogger(logged),
    )
    expect(receiver.paused).toBe(true)
    expect(retained).toHaveLength(1)
    expect(retained[0]).toHaveLength(1)
    // Cannot resume while prior non-terminal attempt awaits reconciliation.
    expect(() => {
      receiver.resumeQueue()
    }).toThrow(DeviceJournalError)

    const frames = await receiver.reconcile([prior.identity])
    expect(frames).toHaveLength(1)
    expect(frames[0]?.body).toMatchObject({
      kind: 'reconciled',
      outcomes: [{ state: 'uncertain' }],
    })
    receiver.resumeQueue()
    expect(receiver.paused).toBe(false)

    // Cancelled identity from the previous journal is refused on dispatch.
    const cancelledReply = await receiver.dispatch(cancelled)
    expect(cancelledReply.body).toEqual({ kind: 'failure', reason: 'grant' })
  })

  it('dispatches, deduplicates, checks paid/action boundaries, and settles retirement', async () => {
    const journal = await openJournal()
    const leases: LocalLeaseHandle[] = []
    const execution: DeviceReceiverExecution = {
      retain: () => Promise.resolve(),
      admit: () => {
        const handle = createLocalLease(leases.length)
        leases.push(handle)
        return Promise.resolve(handle.attempt)
      },
    }
    let isPaidOn = true
    let isPaidAllowed = true
    let isApproved = true
    const logged: LoggedMessage[] = []
    const receiver = await DeviceReceiver.open(
      INCARNATION,
      journal,
      execution,
      makePolicy({
        approve: () => Promise.resolve(isApproved),
        paidGate: { isOn: () => isPaidOn },
        paidConsent: { allows: () => Promise.resolve(isPaidAllowed) },
      }),
      levelLogger(logged),
    )

    const first = makeDispatch(10)
    // Paused receiver refuses new work with reconcile-required.
    const pausedReply = await receiver.dispatch(first)
    expect(pausedReply.body).toEqual({
      kind: 'failure',
      reason: 'reconcile-required',
    })
    receiver.resumeQueue()

    // Tampered payloadDigest refuses with payload-changed.
    const tampered: DeviceDispatch = { ...first, payloadDigest: '0'.repeat(64) }
    const tamperedReply = await receiver.dispatch(tampered)
    expect(tamperedReply.body).toEqual({
      kind: 'failure',
      reason: 'payload-changed',
    })

    // Local approval refusal returns approval-required without reserving execution.
    isApproved = false
    const unapprovedReply = await receiver.dispatch(first)
    expect(unapprovedReply.body).toEqual({
      kind: 'failure',
      reason: 'approval-required',
    })
    expect(leases).toHaveLength(0)

    // Approved dispatch launches and returns running outcome.
    isApproved = true
    const running = await receiver.dispatch(first)
    expect(running.body).toMatchObject({
      kind: 'outcome',
      outcome: { state: 'running' },
    })
    expect(leases).toHaveLength(1)
    const activeLease = leases[0]!
    expect(activeLease.started()).toBe(true)

    // Exercise paid boundary while active: allow, then deny via consent, then deny via gate.
    const paidUse: PaidUseRequest = {
      feature: 'judge',
      modelId: MODEL,
      dailyBudgetUsd: usdAmountSchema.parse('1'),
    }
    await expect(activeLease.boundary()?.beforePaidUse(paidUse)).resolves.toBeUndefined()
    isPaidAllowed = false
    await expect(activeLease.boundary()?.beforePaidUse(paidUse)).rejects.toThrow(
      'paid-consent-required',
    )
    isPaidAllowed = true
    isPaidOn = false
    await expect(activeLease.boundary()?.beforePaidUse(paidUse)).rejects.toThrow(
      'paid-consent-required',
    )

    // Duplicate dispatch returns reconciled outcome without spawning a second lease.
    const replay = await receiver.dispatch(first)
    expect(replay.body).toMatchObject({
      kind: 'reconciled',
      outcomes: [{ state: 'running' }],
    })
    expect(leases).toHaveLength(1)

    // Settle retirement and verify durable retired state + lease.release().
    activeLease.settle({ usage: activeLease.attempt.usage })
    await activeLease.whenReleased
    expect(activeLease.released()).toBe(true)
    const afterRetire = await receiver.reconcile([first.identity])
    expect(afterRetire[0]?.body).toMatchObject({
      kind: 'reconciled',
      outcomes: [{ state: 'retired' }],
    })
  })

  it('handles refused/capacity retirements, failed starts, cancellations, and disconnects', async () => {
    const journal = await openJournal()
    let mode: 'refused' | 'capacity' | 'start-fail' | 'normal' = 'refused'
    const leases: LocalLeaseHandle[] = []
    const execution: DeviceReceiverExecution = {
      retain: () => Promise.resolve(),
      admit: () => {
        const index = leases.length
        const handle = createLocalLease(index, {
          ...(mode === 'start-fail' && {
            onStart: () => Promise.reject(new DevicePairingError('grant')),
          }),
        })
        leases.push(handle)
        return Promise.resolve(handle.attempt)
      },
    }
    const logged: LoggedMessage[] = []
    const receiver = await DeviceReceiver.open(
      INCARNATION,
      journal,
      execution,
      makePolicy(),
      levelLogger(logged),
    )
    receiver.resumeQueue()

    // 1. Refused retirement journals 'refused' rather than 'retired'.
    const d1 = makeDispatch(20)
    await receiver.dispatch(d1)
    const lease1 = leases.at(-1)!
    lease1.settle({ refused: true, usage: lease1.attempt.usage })
    await lease1.whenReleased
    const refusedReconciled = await receiver.reconcile([d1.identity])
    expect(refusedReconciled[0]?.body).toMatchObject({
      kind: 'reconciled',
      outcomes: [{ state: 'refused' }],
    })

    // 2. Capacity retirement records failure: 'capacity'.
    mode = 'capacity'
    const d2 = makeDispatch(21)
    await receiver.dispatch(d2)
    const lease2 = leases.at(-1)!
    lease2.settle({
      failure: 'capacity',
      wholeMembershipExited: true,
      usage: lease2.attempt.usage,
      message: 'over capacity',
    })
    await lease2.whenReleased
    const capacityReconciled = await receiver.reconcile([d2.identity])
    expect(capacityReconciled[0]?.body).toMatchObject({
      kind: 'reconciled',
      outcomes: [{ state: 'retired', failure: 'capacity' }],
    })

    // 3. Normal disconnect pauses live lease; invalid-frame disconnect cancels live lease.
    mode = 'normal'
    const d3 = makeDispatch(22)
    await receiver.dispatch(d3)
    const lease3 = leases.at(-1)!
    receiver.disconnect('blocked-or-unreachable', PAIR_ID)
    await lease3.whenPaused
    expect(receiver.paused).toBe(true)
    expect(lease3.paused()).toBe(true)
    receiver.disconnect('invalid-frame', PAIR_ID)
    await lease3.whenCancelled
    expect(lease3.cancelled()).toBe(true)
    lease3.settle({ usage: lease3.attempt.usage })
    await lease3.whenReleased
    await receiver.reconcile([d3.identity])
    receiver.resumeQueue()

    // 4. Failed start after reservation reports uncertain and pauses receiver.
    mode = 'start-fail'
    const d4 = makeDispatch(23)
    const failedStart = await receiver.dispatch(d4)
    expect(failedStart.body).toEqual({ kind: 'failure', reason: 'uncertain' })
    expect(receiver.paused).toBe(true)
    expect(receiver.blockedReason).toBe('uncertain')
    const lease4 = leases.at(-1)!
    lease4.settle({ usage: lease4.attempt.usage })
    await lease4.whenReleased
    await flushMicrotasks()
    expect(receiver.blockedReason).toBeUndefined()
    await receiver.reconcile([d4.identity])

    // 5. Cancel rejects wrong incarnationId and identity mismatch.
    await expect(
      receiver.cancel({ ...d4.identity, receiverIncarnationId: '2'.repeat(32) }),
    ).rejects.toThrow(DeviceJournalError)
    await expect(receiver.cancel({ ...d3.identity, taskId: '9'.repeat(32) })).rejects.toThrow(
      DeviceJournalError,
    )
  })

  it('routes channel frames (dispatch, reconcile, acknowledge, cancel, unknown) and enforces action grants', async () => {
    const journal = await openJournal()
    const leases: LocalLeaseHandle[] = []
    const execution: DeviceReceiverExecution = {
      retain: () => Promise.resolve(),
      admit: () => {
        const handle = createLocalLease(leases.length)
        leases.push(handle)
        return Promise.resolve(handle.attempt)
      },
    }

    let isGrantRevoked = false
    const actionGrants = new DeviceActionGrants({
      senderCeiling: (req) => ({ mode: req.mode, quota: req.quota }),
      current: (req): DeviceReceiverActionState => ({
        grant: {
          ...req,
          grantId: '4'.repeat(32),
          grantRevision: 1,
          issuedAt: NOW - 1000,
          expiresAt: NOW + 60_000,
          requiresStepUp: false,
        },
        revoked: isGrantRevoked,
        repository: req,
        role: { roleId: req.roleId, mode: 'manual', quota: deviceCaps, tools: ['check'] },
        trusted: true,
        protectedPaths: [],
        approval: { mode: 'manual', quota: deviceCaps, allowed: true },
        used: {
          workers: 0,
          processes: 0,
          heavyChecks: 0,
          tokens: 0,
          spendUsd: canonicalUsd(0),
          artifactBytes: 0,
        },
        action: { operation: 'check', tool: 'check', paths: [], payload: new Uint8Array() },
      }),
      presence: { confirm: () => Promise.resolve(true) },
      now: () => NOW,
    })

    const policy = bindDeviceReceiverActionGrants(makePolicy(), actionGrants, grantRequestFor)
    const logged: LoggedMessage[] = []
    const receiver = await DeviceReceiver.open(
      INCARNATION,
      journal,
      execution,
      policy,
      levelLogger(logged),
    )
    receiver.resumeQueue()

    const sent: DeviceFrame[] = []
    const channel: DeviceChannel = {
      pairId: PAIR_ID,
      receiverIncarnationId: INCARNATION,
      isReceiver: true,
      send: (frame) => {
        sent.push(frame)
      },
      close: () => undefined,
    }

    const mkFrame = (body: DeviceFrame['body']): DeviceFrame => ({
      version: DEVICE_LIMITS.protocolVersion,
      pairId: PAIR_ID,
      receiverIncarnationId: INCARNATION,
      requestId: hexId(sent.length + 1),
      body,
    })

    // Non-receiver channel is rejected.
    await expect(
      receiver.receive(mkFrame({ kind: 'offers', offers: [] }), { ...channel, isReceiver: false }),
    ).rejects.toThrow(DevicePairingError)

    // Revoked action grant produces DeviceActionGrantError -> 'grant' failure frame.
    isGrantRevoked = true
    const refusedDispatch = makeDispatch(30)
    await expect(policy.assertAllowed(refusedDispatch)).rejects.toThrow(DeviceActionGrantError)
    await receiver.receive(mkFrame({ kind: 'dispatch', dispatch: refusedDispatch }), channel)
    expect(sent.at(-1)?.body).toEqual({ kind: 'failure', reason: 'grant' })

    // Active action grant succeeds over channel dispatch, cancel, retire, acknowledge, reconcile.
    isGrantRevoked = false
    const okDispatch = makeDispatch(31)
    await receiver.receive(mkFrame({ kind: 'dispatch', dispatch: okDispatch }), channel)
    expect(sent.at(-1)?.body).toMatchObject({ kind: 'outcome', outcome: { state: 'running' } })

    const activeLease = leases.at(-1)!
    await receiver.receive(mkFrame({ kind: 'cancel', identity: okDispatch.identity }), channel)
    expect(activeLease.cancelled()).toBe(true)
    activeLease.settle({ usage: activeLease.attempt.usage })
    await activeLease.whenReleased

    await receiver.receive(
      mkFrame({
        kind: 'acknowledge',
        identity: okDispatch.identity,
        payloadDigest: okDispatch.payloadDigest,
        settlementId: activeLease.attempt.usage.settlementId,
      }),
      channel,
    )
    expect(sent.at(-1)?.body).toMatchObject({
      kind: 'reconciled',
      outcomes: [{ state: 'retired' }],
    })
    await journal.compact(Date.now() + DEVICE_LIMITS.terminalRetentionMs + 1000)
    await receiver.receive(
      mkFrame({ kind: 'reconcile', identities: [okDispatch.identity] }),
      channel,
    )
    expect(sent.at(-1)?.body).toMatchObject({
      kind: 'tombstone',
    })

    // Unknown/unsupported frame body gets invalid-frame reply.
    await receiver.receive(mkFrame({ kind: 'offers', offers: [] }), channel)
    expect(sent.at(-1)?.body).toEqual({ kind: 'failure', reason: 'invalid-frame' })

    // Reconciling empty list throws invalid-frame; unknown identity returns uncertain failure.
    await expect(receiver.reconcile([])).rejects.toThrow(DevicePairingError)
    const missing = await receiver.reconcile([makeDispatch(99).identity])
    expect(missing[0]?.body).toEqual({ kind: 'failure', reason: 'uncertain' })
  })
})

describe('M108 DeviceAccountAdmissionError and DeviceAccountReceiver', () => {
  const dirs: string[] = []
  afterEach(async () => {
    for (const dir of dirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('maps recovery, cancel, ownCapsOnly, and default admission errors to translated messages', () => {
    const chatgpt = new DeviceAccountAdmissionError({
      kind: 'recovery',
      recovery: 'chatgptPlan',
      provider: 'openai',
    })
    expect(chatgpt.code).toBe('recovery')
    expect(chatgpt.message).toBe(UI_TEXT.accounts.chatgptRecovery)

    const muse = new DeviceAccountAdmissionError({
      kind: 'recovery',
      recovery: 'museCodePlan',
      provider: 'meta',
    })
    expect(muse.code).toBe('recovery')
    expect(muse.message).toBe(UI_TEXT.accounts.museCodeRecovery)

    const cancelled = new DeviceAccountAdmissionError({ kind: 'stop', reason: 'cancel' })
    expect(cancelled.code).toBe('cancel')
    expect(cancelled.message).toBe(UI_TEXT.accounts.cancel)

    const ownCaps = new DeviceAccountAdmissionError({ kind: 'stop', reason: 'ownCapsOnly' })
    expect(ownCaps.code).toBe('ownCapsOnly')
    expect(ownCaps.message).toBe(UI_TEXT.accounts.ownCapsOnly)

    const fallback = new DeviceAccountAdmissionError()
    expect(fallback.code).toBe('routeUnavailable')
    expect(fallback.message).toBe(UI_TEXT.accounts.routeUnavailable)
  })

  it('offers pinned headroom buckets and executes admitted requests through real AccountPool', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'device-account-receiver-'))
    dirs.push(dir)
    const journal = new AccountRequestJournal(
      path.join(dir, ACCOUNT_REQUEST_STORE.directory),
      () => NOW,
    )
    const asked = { count: 0, answers: [] as unknown[] }
    const confirmations = new AccountConfirmations({
      machineId: 'device-acct-test',
      now: () => NOW,
      ask: scriptedAsker(asked),
      store: fileConfirmationStore(dir),
    })
    const rows: Account[] = [
      { id: 'acct1', label: 'Primary', order: 0, thresholds: {} },
      { id: 'acct2', label: 'Secondary', order: 1, thresholds: {} },
    ]
    const pool = new AccountPool({
      ...accountPoolBase({ provider: 'meta', journal, rows, confirmations, now: () => NOW }),
      settings: () => ({ isSwapOn: true, isParallelOn: true }),
      headroom: (row) => journal.headroom(row, 'meta'),
      canUseModel: (_row, request) => modelPolicyFor(request.modelId).identity.provider === 'meta',
      coldCache: (_previous, _next, request) =>
        ownerColdCacheUsd(request.modelId, request.estimate.inputTokens),
      reserve: (row, estimate, request) =>
        Promise.resolve(journal.reserve('meta', row.id, estimate, request)),
      record: (event) => {
        journal.record(event)
        return Promise.resolve()
      },
      commit: (event, adopt) => {
        journal.commit(event, adopt)
      },
      sharedGroupNotice: () => Promise.reject(new Error(UI_TEXT.accounts.vendorLimit)),
    })

    const requestFor = (): AccountPoolRequest => ({
      owner: 'remote-1',
      budgetOwner: 'remote-1',
      modelId: MODEL,
      kind: 'conversation',
      account: 'acct1',
      estimate: { costUsd: parseUsd('0.05'), inputTokens: 100, outputTokens: 50, requests: 1 },
      isInteractive: true,
      checkSharedCaps: () => undefined,
    })

    const outcomes: string[] = []
    let isAdmitAllowed = true
    const receiver = new DeviceAccountReceiver({
      providers: () => ['meta', 'other'],
      pool: (provider) => (provider === 'meta' ? pool : undefined),
      offerRequest: () => requestFor(),
      isPinnedHere: (_provider, account) => account === 'acct1',
      placementFence: () => Promise.resolve(() => undefined),
      headroom: (_provider, account) => (account === 'acct1' ? 'ample' : 'some'),
      admit: () =>
        Promise.resolve(
          isAdmitAllowed
            ? {
                check: () => undefined,
                finish: (outcome) => {
                  outcomes.push(outcome)
                  return Promise.resolve()
                },
              }
            : undefined,
        ),
      request: () => requestFor(),
    })

    expect(receiver.offer()).toEqual({ meta: 'ample', other: 'none' })

    const value = await receiver.receive({ provider: 'meta', modelId: MODEL }, (admission) => {
      admission.check()
      admission.beforeSend()
      return Promise.resolve({
        value: `sent-via-${admission.account}`,
        actualUsd: parseUsd('0.02'),
      })
    })
    expect(value).toBe('sent-via-acct1')
    expect(outcomes).toEqual(['returned'])

    // Dispatch returning without calling beforeSend refuses and finishes claim as notSent.
    await expect(
      receiver.receive({ provider: 'meta', modelId: MODEL }, () =>
        Promise.resolve({ value: 'never-sent', actualUsd: null }),
      ),
    ).rejects.toThrow(UI_TEXT.accounts.invalidAccount)
    expect(outcomes.at(-1)).toBe('notSent')

    // Unknown provider, model mismatch, and denied claim all refuse with routeUnavailable.
    await expect(
      receiver.receive({ provider: 'unknown', modelId: MODEL }, () =>
        Promise.resolve({ value: '', actualUsd: null }),
      ),
    ).rejects.toThrow(DeviceAccountAdmissionError)
    await expect(
      receiver.receive({ provider: 'meta', modelId: 'other-model' }, () =>
        Promise.resolve({ value: '', actualUsd: null }),
      ),
    ).rejects.toThrow(DeviceAccountAdmissionError)
    isAdmitAllowed = false
    await expect(
      receiver.receive({ provider: 'meta', modelId: MODEL }, () =>
        Promise.resolve({ value: '', actualUsd: null }),
      ),
    ).rejects.toThrow(DeviceAccountAdmissionError)
  })
})
