import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { CreateImageBody, CreateResponseBody } from '../../src/core/backends/modelapi/schemas'
import type { ModelPricing } from '../../src/core/providers/priceCard'
import { createScheduleStore } from '../../src/core/schedules/store'
import type { BackendSession } from '../../src/host/schedules/backgroundTarget'
import {
  createScheduleBilling,
  type ScheduleBillingPorts,
} from '../../src/host/schedules/paidBinding'
import type { ScheduleCallerContext } from '../../src/runtime/schedules/args'
import { createAuthorityStore } from '../../src/runtime/schedules/authorityStore'
import { createNodeScheduleFs } from '../../src/runtime/schedules/nodeScheduleFs'
import { UI_TEXT } from '../../src/shared/constants'
import {
  scheduleV2Schema,
  type ScheduleRunContext,
  type ScheduleV2,
} from '../../src/shared/scheduleV2'
import { usdInputSchema, type UsdAmount } from '../../src/shared/usdSchema'
import { fileRoots } from './helpers/tempDirs'

const NOW_MS = Date.parse('2026-12-09T12:00:00.000Z')
const MODEL_ID = 'muse-spark-1.3'
const WORKSPACE_KEY = 'ws-paid-1'
const roots = fileRoots()

const VALID_PRICING: ModelPricing = {
  kind: 'priced',
  card: {
    input: 1e-6,
    output: 2e-6,
    cachedInput: 5e-7,
    cacheWrite: 1e-6,
    image: 0.04,
    fetchedAt: '2026-12-09T00:00:00.000Z',
    source: 'catalogue',
  },
}

function makeSchedule(overrides: Partial<ScheduleV2> = {}): ScheduleV2 {
  return scheduleV2Schema.parse({
    version: 2,
    id: 'sched-paid-1',
    revision: 0,
    workspaceKey: WORKSPACE_KEY,
    name: 'Paid digest',
    action: { kind: 'prompt', prompt: 'Summarize sprint progress' },
    trigger: { kind: 'interval', everyMs: 1_800_000, anchorMs: NOW_MS },
    target: { kind: 'newConversation', backend: 'modelApi' },
    delivery: 'newConversation',
    whenClosed: 'open',
    catchUp: 'skip',
    mode: 'manual',
    grant: { rules: [], destinationIds: [], paidCapUsd: usdInputSchema.parse('2') },
    paidCapUsd: usdInputSchema.parse('2'),
    parallel: false,
    zone: 'UTC',
    pinned: false,
    creator: { kind: 'user' },
    depth: 0,
    allowAgentReschedule: false,
    paused: false,
    createdAtMs: NOW_MS,
    updatedAtMs: NOW_MS,
    fireCount: 0,
    consecutiveFailures: 0,
    ...overrides,
  })
}

function makeRunContext(schedule: ScheduleV2, runId: string): ScheduleRunContext {
  return {
    unattended: true,
    runId,
    scheduleId: schedule.id,
    mode: schedule.mode,
    grant: schedule.grant,
    creator: schedule.creator,
    depth: schedule.depth,
    allowAgentReschedule: schedule.allowAgentReschedule,
  }
}

function createBillingHarness(
  overrides: Partial<ScheduleBillingPorts> = {},
  isReporterOmitted = false,
) {
  let generation = 1
  let capUsd: UsdAmount = usdInputSchema.parse('10')
  let pricing: ModelPricing = VALID_PRICING
  let isActive = true
  let isFeatureOn = true
  let caller: ScheduleCallerContext | undefined
  let askAnswer: 'once' | 'always' | 'deny' = 'always'
  const reportedQuestions: { title: string; detail: string }[] = []
  const settlements: (UsdAmount | undefined)[] = []

  const defaultReporter = (question: { readonly title: string; readonly detail: string }) => {
    reportedQuestions.push(question)
    return Promise.resolve()
  }

  const ports: ScheduleBillingPorts = {
    modelId: () => MODEL_ID,
    host: () =>
      Promise.resolve({
        schedulePricing: () =>
          Promise.resolve({
            pricing,
            accountId: 'acct-1',
            providerId: 'meta',
            origin: 'https://api.meta.example',
          }),
      }),
    generation: () => generation,
    capUsd: () => capUsd,
    isActive: () => isActive,
    isOn: () => isFeatureOn,
    ...(!isReporterOmitted && { reportConsent: defaultReporter }),
    ask: () => Promise.resolve(askAnswer),
    reserve: (_sched, amount) =>
      Promise.resolve({
        estimateUsd: amount,
        check: () => undefined,
        settle: (actual) => {
          settlements.push(actual)
          return Promise.resolve()
        },
      }),
    ...overrides,
    caller: () =>
      overrides.caller?.() ??
      caller ?? {
        source: 'interactive',
        isInteractive: true,
        scheduledPrompts: true,
      },
  }

  return {
    billing: createScheduleBilling(ports),
    reportedQuestions,
    settlements,
    setGeneration: (next: number) => {
      generation = next
    },
    setCapUsd: (next: UsdAmount) => {
      capUsd = next
    },
    setPricing: (next: ModelPricing) => {
      pricing = next
    },
    setActive: (isNext: boolean) => {
      isActive = isNext
    },
    setFeatureOn: (isNext: boolean) => {
      isFeatureOn = isNext
    },
    setCaller: (next: ScheduleCallerContext | undefined) => {
      caller = next
    },
    setAskAnswer: (next: 'once' | 'always' | 'deny') => {
      askAnswer = next
    },
  }
}

describe('createScheduleBilling consent cadences, CLI consent, once-claim CAS, and runtime paid fences', () => {
  it('formats all eight trigger cadences for consent, enforces CLI consent reporting, and rejects unpriced or shifted quotes', async () => {
    const triggers: ScheduleV2['trigger'][] = [
      { kind: 'once', atMs: NOW_MS + 3_600_000 },
      { kind: 'interval', everyMs: 600_000, anchorMs: NOW_MS },
      { kind: 'daily', everyDays: 2, times: [{ hour: 9, minute: 30 }], anchorDate: '2026-12-09' },
      { kind: 'weekdays', times: [{ hour: 8, minute: 0 }] },
      { kind: 'weekly', days: [{ weekday: 1, times: [{ hour: 10, minute: 15 }] }] },
      { kind: 'cron', expression: '0 9 * * 1-5' },
      {
        kind: 'event',
        source: 'manual',
        event: 'manual',
        conditions: [
          { field: 'status', equals: 3 },
          { field: 'label', equals: 'ci' },
        ],
      },
      {
        kind: 'afterEvent',
        event: { kind: 'event', source: 'manual', event: 'manual', conditions: [] },
        time: { kind: 'interval', everyMs: 300_000, anchorMs: NOW_MS },
      },
    ]

    const askedDetails: string[] = []
    const harness = createBillingHarness({
      ask: (q) => {
        askedDetails.push(q.detail)
        return Promise.resolve('always')
      },
    })

    for (const trigger of triggers) {
      const approved = await harness.billing.consent(makeSchedule({ trigger }))
      expect(approved?.scope).toBe('schedule')
      expect(approved?.modelId).toBe(MODEL_ID)
    }
    expect(askedDetails).toHaveLength(triggers.length)

    // CLI caller prints quote via reportConsent when authorized; denies if reportConsent missing
    harness.setCaller({
      source: 'cli',
      isInteractive: false,
      scheduledPrompts: true,
      maxBudgetUsd: usdInputSchema.parse('5'),
    })
    const cliApproved = await harness.billing.consent(makeSchedule())
    expect(cliApproved?.scope).toBe('schedule')
    expect(harness.reportedQuestions).toHaveLength(1)

    const noReporter = createBillingHarness(
      {
        caller: () => ({
          source: 'cli',
          isInteractive: false,
          scheduledPrompts: true,
          maxBudgetUsd: usdInputSchema.parse('5'),
        }),
      },
      true,
    )
    expect(await noReporter.billing.consent(makeSchedule())).toBeUndefined()

    // Unpriced model refuses with bestOfNTariffUnknown
    harness.setPricing({ kind: 'unpriced' })
    await expect(harness.billing.consent(makeSchedule())).rejects.toThrow(
      UI_TEXT.bestOfNTariffUnknown,
    )

    // Key generation shifting during host.schedulePricing throws changedKey
    let gen = 1
    const shifting = createScheduleBilling({
      modelId: () => MODEL_ID,
      host: () =>
        Promise.resolve({
          schedulePricing: () => {
            gen = 2
            return Promise.resolve({
              pricing: VALID_PRICING,
              accountId: 'acct-1',
              providerId: 'meta',
              origin: 'https://api.meta.example',
            })
          },
        }),
      generation: () => gen,
      capUsd: () => usdInputSchema.parse('10'),
      isActive: () => true,
      isOn: () => true,
      ask: () => Promise.resolve('always'),
      reserve: (_s, amount) =>
        Promise.resolve({
          estimateUsd: amount,
          check: () => undefined,
          settle: () => Promise.resolve(),
        }),
    })
    await expect(shifting.consent(makeSchedule())).rejects.toThrow(
      UI_TEXT.scheduleV2.messages.changedKey,
    )
  })

  it('binds once-claim CAS on real ScheduleStore, reserves and settles paid requests, and enforces live authority fences', async () => {
    const dir = await roots.fresh('sched-paid-')
    const fsPort = createNodeScheduleFs(path.join(dir, 'schedules'))
    const store = createScheduleStore(fsPort)
    const authority = createAuthorityStore(store, fsPort, 'audit.json')
    const harness = createBillingHarness()
    const session = { modelId: MODEL_ID } as BackendSession

    // 1. Once-scoped consent claims runId atomically and rejects a second runId
    harness.setAskAnswer('once')
    const baseOnce = makeSchedule({ id: 'sched-once' })
    const onceConsent = await harness.billing.consent(baseOnce)
    expect(onceConsent?.scope).toBe('once')
    const onceSchedule = scheduleV2Schema.parse({ ...baseOnce, paidConsent: onceConsent })
    await store.create(onceSchedule)

    const oncePaid = await harness.billing.paid(
      onceSchedule,
      session,
      makeRunContext(onceSchedule, 'run-once-1'),
      authority,
    )
    expect(oncePaid.consent?.runId).toBe('run-once-1')
    expect(oncePaid.policy.allows('scheduledPrompts')).toBe(true)

    const claimedRecord = await authority.read(WORKSPACE_KEY, 'sched-once')
    expect(claimedRecord).toBeDefined()
    if (claimedRecord !== undefined) {
      await expect(
        harness.billing.paid(
          claimedRecord,
          session,
          makeRunContext(claimedRecord, 'run-once-2'),
          authority,
        ),
      ).rejects.toThrow(UI_TEXT.scheduleV2.messages.lostOnceClaim)
    }

    // 2. Schedule-scoped consent reserves, checks dispatch, settles exact cost, and refuses image bodies
    harness.setAskAnswer('always')
    const baseSched = makeSchedule({ id: 'sched-repeat' })
    const repeatConsent = await harness.billing.consent(baseSched)
    const repeatSchedule = scheduleV2Schema.parse({ ...baseSched, paidConsent: repeatConsent })
    await store.create(repeatSchedule)

    const bound = await harness.billing.paid(
      repeatSchedule,
      session,
      makeRunContext(repeatSchedule, 'run-repeat-1'),
      authority,
    )
    const dispatchCheck = await bound.policy.checkDispatch()
    dispatchCheck()

    const ac = new AbortController()
    const body = {
      model: MODEL_ID,
      instructions: 'Summarize',
      tools: [],
      input: [
        { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Sprint notes' }] },
      ],
      max_output_tokens: 100,
    } as unknown as CreateResponseBody
    const claim = await bound.policy.reserve(body, undefined, ac.signal)
    claim.check()
    await claim.settle(usdInputSchema.parse('0.05'))
    expect(await bound.cost()).toEqual({
      usd: '0.05',
      certainty: 'exact',
      retainedLiabilityUsd: '0',
    })

    await expect(
      bound.policy.reserve(
        { model: 'image-1', prompt: 'chart' } as CreateImageBody,
        undefined,
        ac.signal,
      ),
    ).rejects.toThrow(UI_TEXT.scheduleV2.messages.paidUnavailable)

    // 3. Live authority fences catch paused schedule, cap changes, and post-reserve invalidation
    await store.update(scheduleV2Schema.parse({ ...repeatSchedule, paused: true }))
    await expect(
      harness.billing.paid(
        repeatSchedule,
        session,
        makeRunContext(repeatSchedule, 'run-paused'),
        authority,
      ),
    ).rejects.toThrow(UI_TEXT.scheduleV2.messages.pausedPaid)

    const unpaused = await authority.read(WORKSPACE_KEY, 'sched-repeat')
    expect(unpaused).toBeDefined()
    if (unpaused === undefined) return

    await store.update(scheduleV2Schema.parse({ ...unpaused, paused: false }))
    const activeRecord = await authority.read(WORKSPACE_KEY, 'sched-repeat')
    expect(activeRecord).toBeDefined()
    if (activeRecord === undefined) return

    harness.setCapUsd(usdInputSchema.parse('25'))
    await expect(
      harness.billing.paid(
        activeRecord,
        session,
        makeRunContext(activeRecord, 'run-cap-changed'),
        authority,
      ),
    ).rejects.toThrow(UI_TEXT.scheduleV2.messages.changedSharedCap)

    // Post-reserve pause triggers automatic $0 refund in paidBinding.reserve
    harness.setCapUsd(usdInputSchema.parse('10'))
    const refunded: (UsdAmount | undefined)[] = []
    const raceBilling = createBillingHarness({
      reserve: async (rec, amount) => {
        await store.update(scheduleV2Schema.parse({ ...rec, paused: true }))
        return {
          estimateUsd: amount,
          check: () => undefined,
          settle: (actual) => {
            refunded.push(actual)
            return Promise.resolve()
          },
        }
      },
    })
    const raceBound = await raceBilling.billing.paid(
      activeRecord,
      session,
      makeRunContext(activeRecord, 'run-race'),
      authority,
    )
    await expect(raceBound.policy.reserve(body, undefined, ac.signal)).rejects.toThrow(
      UI_TEXT.scheduleV2.messages.pausedPaid,
    )
    expect(refunded).toEqual(['0'])
  })
})
