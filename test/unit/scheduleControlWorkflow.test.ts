import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createScheduler } from '../../src/core/schedules/scheduler'
import { createScheduleStore, type ScheduleRunIntent } from '../../src/core/schedules/store'
import { nextScheduleTime } from '../../src/core/schedules/time/scheduleTime'
import { createAuthorityStore } from '../../src/runtime/schedules/authorityStore'
import { ScheduleBackgroundCoordinator } from '../../src/runtime/schedules/background'
import { createScheduleControl } from '../../src/runtime/schedules/control'
import {
  createNodeScheduleFs,
  createNodeScheduleQueue,
} from '../../src/runtime/schedules/nodeScheduleFs'
import type { ScheduleEvent } from '../../src/shared/scheduleEvents'
import {
  scheduleResponseSchema,
  type scheduleBackgroundConsentSchema,
  type ScheduleBackgroundPort,
  type ScheduleDraft,
  type ScheduleFireRecord,
  type ScheduleHostPort,
  type ScheduleRequest,
  type ScheduleV2,
} from '../../src/shared/scheduleV2'
import { usdInputSchema } from '../../src/shared/usdSchema'
import { fileRoots } from './helpers/tempDirs'

const NOW_MS = Date.parse('2026-12-09T12:00:00.000Z')
const WORKSPACE_KEY = 'ws-ctrl-1'
const roots = fileRoots()

function sampleDraft(overrides: Partial<ScheduleDraft> = {}): ScheduleDraft {
  return {
    name: 'Hourly check',
    action: { kind: 'prompt', prompt: 'Summarize open CI status' },
    trigger: { kind: 'interval', everyMs: 3_600_000, anchorMs: NOW_MS },
    target: { kind: 'newConversation', backend: 'museCode' },
    delivery: 'newConversation',
    whenClosed: 'open',
    catchUp: 'skip',
    mode: 'manual',
    grant: {
      rules: [],
      destinationIds: [],
      paidCapUsd: usdInputSchema.parse('0'),
    },
    paidCapUsd: usdInputSchema.parse('0'),
    parallel: false,
    zone: 'UTC',
    pinned: false,
    ...overrides,
  }
}

function makeFireRecord(
  schedule: ScheduleV2,
  runId: string,
  occurrenceMs: number,
  outcome: 'ran' | 'failed',
  event?: ScheduleEvent,
): ScheduleFireRecord {
  return {
    runId,
    scheduleId: schedule.id,
    workspaceKey: schedule.workspaceKey,
    occurrenceMs,
    observedAtMs: NOW_MS,
    target: schedule.target,
    delivery: schedule.delivery,
    outcome,
    refusedActions: [],
    cost: {
      usd: usdInputSchema.parse('0'),
      certainty: outcome === 'ran' ? 'exact' : 'unknown',
      retainedLiabilityUsd: usdInputSchema.parse('0'),
    },
    ...(event !== undefined && { event }),
  }
}

async function createControlHarness() {
  type BackgroundConsent = ReturnType<typeof scheduleBackgroundConsentSchema.parse>
  const dir = await roots.fresh('sched-ctrl-')
  const fsDir = path.join(dir, 'schedules')
  const fsPort = createNodeScheduleFs(fsDir)
  const store = createScheduleStore(fsPort)
  const queue = createNodeScheduleQueue(path.join(dir, 'queue'))
  const authority = createAuthorityStore(store, fsPort, 'audit.json')

  let savedConsent: BackgroundConsent | undefined
  let isRegistered = false
  const backgroundEntry: ScheduleBackgroundPort = {
    register: () => {
      isRegistered = true
      return Promise.resolve()
    },
    remove: () => {
      isRegistered = false
      return Promise.resolve()
    },
    status: () => Promise.resolve({ registered: isRegistered }),
  }
  const background = new ScheduleBackgroundCoordinator({
    entry: backgroundEntry,
    consent: {
      exclusive: async (work) =>
        await work(savedConsent, (next) => {
          savedConsent = next
          return Promise.resolve()
        }),
    },
    now: () => NOW_MS,
    nextWakeAtMs: async () => {
      const jobs = await store.list(WORKSPACE_KEY)
      const nextTimes = jobs
        .filter((j) => !j.paused && j.nextFireAtMs !== undefined)
        .map((j) => j.nextFireAtMs ?? Infinity)
      return nextTimes.length === 0 ? undefined : Math.min(...nextTimes)
    },
  })

  const hostPort: ScheduleHostPort = {
    now: () => NOW_MS,
    monotonicNow: () => NOW_MS,
    holds: () => true,
    lookupRun: () => Promise.resolve({ status: 'absent' }),
    deliver: (schedule, context, occurrenceMs, event) =>
      Promise.resolve(makeFireRecord(schedule, context.runId, occurrenceMs, 'ran', event)),
  }

  const scheduler = createScheduler({
    store,
    runs: store,
    queue,
    host: hostPort,
    time: {
      plan: (schedule, clock) => {
        if (schedule.trigger.kind === 'event' || schedule.trigger.kind === 'afterEvent') {
          return { missed: false }
        }
        const nextFire = nextScheduleTime(
          {
            trigger: schedule.trigger,
            zone: schedule.zone,
            ...(schedule.end !== undefined && { end: schedule.end }),
            fireCount: schedule.fireCount,
          },
          clock.nowMs,
        )
        return { missed: false, ...(nextFire !== undefined && { nextFireAtMs: nextFire }) }
      },
    },
    deferEvent: () => Promise.resolve(),
    failureSettlement: (intent: ScheduleRunIntent) =>
      Promise.resolve(
        makeFireRecord(intent.schedule, intent.runId, intent.occurrenceMs, 'failed', intent.event),
      ),
  })

  const createdWorkspaces: string[] = []
  const discardedIds: string[] = []
  const polledWorkspaces: string[] = []
  let deferredScans = 0
  let consentDecision: ScheduleV2['paidConsent']

  const control = createScheduleControl({
    store,
    authority,
    scheduler,
    background,
    workspaceKey: WORKSPACE_KEY,
    workspaceRoot: dir,
    now: () => NOW_MS,
    workspaces: () => Promise.resolve([WORKSPACE_KEY]),
    onCreate: (ws) => {
      createdWorkspaces.push(ws)
      return Promise.resolve()
    },
    scanDeferred: () => {
      deferredScans += 1
      return Promise.resolve()
    },
    pollEvents: (ws) => {
      polledWorkspaces.push(ws)
      return Promise.resolve()
    },
    discardEvents: (id) => {
      discardedIds.push(id)
      return Promise.resolve()
    },
    consent: () => Promise.resolve(consentDecision),
  })

  return {
    control,
    createdWorkspaces,
    discardedIds,
    polledWorkspaces,
    getDeferredScans: () => deferredScans,
    setConsent: (next: ScheduleV2['paidConsent']) => {
      consentDecision = next
    },
  }
}

describe('createScheduleControl CRUD, paid gates, timeline collisions, audits, background, and runDue', () => {
  it('handles create/list/update/pause/resume/revoke/remove, paid authorization, timeline collisions, and background lifecycle', async () => {
    const harness = await createControlHarness()
    const call = async (
      input: ScheduleRequest,
      caller?: Parameters<typeof harness.control.request>[1],
    ) => scheduleResponseSchema.parse(await harness.control.request(input, caller))

    const initialList = await call({ method: 'schedules/list', workspaceKey: WORKSPACE_KEY })
    expect(initialList).toEqual({ kind: 'list', schedules: [] })

    const paidRefused = await call({
      method: 'schedules/create',
      workspaceKey: WORKSPACE_KEY,
      draft: sampleDraft({
        paidCapUsd: usdInputSchema.parse('1'),
        grant: { rules: [], destinationIds: [], paidCapUsd: usdInputSchema.parse('1') },
      }),
    })
    expect(paidRefused.kind).toBe('refused')

    const pastOnce = await call({
      method: 'schedules/create',
      workspaceKey: WORKSPACE_KEY,
      draft: sampleDraft({ trigger: { kind: 'once', atMs: NOW_MS - 60_000 } }),
    })
    expect(pastOnce.kind).toBe('refused')

    const modelApiDraft = sampleDraft({
      name: 'Model API schedule',
      target: { kind: 'newConversation', backend: 'modelApi' },
      paidCapUsd: usdInputSchema.parse('1'),
      grant: { rules: [], destinationIds: [], paidCapUsd: usdInputSchema.parse('1') },
    })
    const cliCaller = {
      source: 'cli' as const,
      isInteractive: false,
      scheduledPrompts: true,
      maxBudgetUsd: usdInputSchema.parse('2'),
    }
    const deniedModelApi = await call(
      { method: 'schedules/create', workspaceKey: WORKSPACE_KEY, draft: modelApiDraft },
      cliCaller,
    )
    expect(deniedModelApi.kind).toBe('refused')

    harness.setConsent({
      modelId: 'muse-spark-1.3',
      accountId: 'default',
      priceTier: 'tier-1',
      payerKind: 'paidKey',
      dailyCapUsd: usdInputSchema.parse('1'),
      sharedDailyBudgetUsd: usdInputSchema.parse('5'),
      grantedAtMs: NOW_MS,
      scope: 'schedule',
      extras: [],
    })
    const created1 = await call(
      { method: 'schedules/create', workspaceKey: WORKSPACE_KEY, draft: modelApiDraft },
      cliCaller,
    )
    expect(created1.kind).toBe('accepted')
    const id1 = created1.kind === 'accepted' ? (created1.id ?? '') : ''
    expect(harness.createdWorkspaces).toEqual([WORKSPACE_KEY])

    const created2 = await call({
      method: 'schedules/create',
      workspaceKey: WORKSPACE_KEY,
      draft: sampleDraft({ name: 'Colliding check' }),
    })
    expect(created2.kind).toBe('accepted')
    const id2 = created2.kind === 'accepted' ? (created2.id ?? '') : ''

    const timeline1 = await call({
      method: 'schedules/timeline',
      workspaceKey: WORKSPACE_KEY,
      hours: 24,
    })
    expect(timeline1.kind).toBe('timeline')
    if (timeline1.kind === 'timeline') {
      expect(timeline1.entries.length).toBeGreaterThan(0)
      expect(timeline1.entries[0]?.collisionIds.length).toBe(1)
    }

    const badUpdate = await call({
      method: 'schedules/update',
      workspaceKey: WORKSPACE_KEY,
      id: id2,
      revision: 99,
      draft: sampleDraft({ name: 'Updated check' }),
    })
    expect(badUpdate.kind).toBe('refused')

    const goodUpdate = await call({
      method: 'schedules/update',
      workspaceKey: WORKSPACE_KEY,
      id: id2,
      revision: 0,
      draft: sampleDraft({ name: 'Updated check' }),
    })
    expect(goodUpdate.kind).toBe('accepted')
    expect(harness.discardedIds).toContain(id2)

    const pauseMissing = await call({
      method: 'schedules/pause',
      workspaceKey: WORKSPACE_KEY,
      id: 'missing',
    })
    expect(pauseMissing.kind).toBe('refused')
    const paused = await call({ method: 'schedules/pause', workspaceKey: WORKSPACE_KEY, id: id2 })
    expect(paused.kind).toBe('accepted')
    const timelinePaused = await call({
      method: 'schedules/timeline',
      workspaceKey: WORKSPACE_KEY,
      hours: 24,
    })
    if (timelinePaused.kind === 'timeline') {
      expect(timelinePaused.entries[0]?.collisionIds).toEqual([])
    }
    const resumed = await call({ method: 'schedules/resume', workspaceKey: WORKSPACE_KEY, id: id2 })
    expect(resumed.kind).toBe('accepted')

    const revoked = await call({
      method: 'schedules/revokeGrant',
      workspaceKey: WORKSPACE_KEY,
      id: id2,
    })
    expect(revoked.kind).toBe('accepted')
    const audit = await call({
      method: 'schedules/grantAudit',
      workspaceKey: WORKSPACE_KEY,
      id: id2,
    })
    expect(audit.kind).toBe('grantAudit')
    if (audit.kind === 'grantAudit') {
      expect(audit.entries.length).toBeGreaterThanOrEqual(2)
    }

    const sources = await call({ method: 'schedules/eventSources', workspaceKey: WORKSPACE_KEY })
    expect(sources.kind).toBe('eventSources')
    const historyPreview = await call({
      method: 'schedules/historyPreview',
      workspaceKey: WORKSPACE_KEY,
      trigger: { kind: 'event', source: 'manual', event: 'manual', conditions: [] },
      range: { fromMs: NOW_MS - 3_600_000, toMs: NOW_MS },
    })
    expect(historyPreview.kind).toBe('historyPreview')

    const bgConsent = await call({
      method: 'schedules/background',
      consent: { choice: 'yes', decidedAtMs: NOW_MS },
    })
    expect(bgConsent.kind).toBe('accepted')
    const bgMaintained = await call({ method: 'schedules/backgroundMaintain' })
    expect(bgMaintained).toEqual({ kind: 'backgroundStatus', status: { registered: true } })
    const bgRemoved = await call({ method: 'schedules/backgroundRemove' })
    expect(bgRemoved.kind).toBe('accepted')
    expect(await call({ method: 'schedules/backgroundStatus' })).toEqual({
      kind: 'backgroundStatus',
      status: { registered: false },
    })

    const runNow = await call({
      method: 'schedules/runNow',
      workspaceKey: WORKSPACE_KEY,
      id: id2,
    })
    expect(runNow.kind).toBe('accepted')

    await harness.control.runDue()
    expect(harness.getDeferredScans()).toBe(1)
    expect(harness.polledWorkspaces).toEqual([WORKSPACE_KEY])

    const removed1 = await call({
      method: 'schedules/remove',
      workspaceKey: WORKSPACE_KEY,
      id: id1,
    })
    expect(removed1.kind).toBe('accepted')
    const removedAgain = await call({
      method: 'schedules/remove',
      workspaceKey: WORKSPACE_KEY,
      id: id1,
    })
    expect(removedAgain.kind).toBe('refused')
    await harness.control.close()
  })
})
