import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createScheduleStore } from '../../src/core/schedules/store'
import {
  createScheduleDeliveryBinding,
  scheduleBoardEventFence,
} from '../../src/host/schedules/deliveryBinding'
import { workspaceKey } from '../../src/runtime/dataFolder'
import { createAuthorityStore } from '../../src/runtime/schedules/authorityStore'
import { createNodeScheduleFs } from '../../src/runtime/schedules/nodeScheduleFs'
import { SCHEDULE_MODEL_TEXT, UI_TEXT } from '../../src/shared/constants'
import { noScheduleCost, scheduleV2Schema } from '../../src/shared/scheduleV2'
import { modelApiRig, savedSession } from './helpers/conversationPanel'
import { runContextFixture, scheduleFixture } from './helpers/scheduleFixtures'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function noopUnsubscribe(): void {
  return undefined
}

function noopPublish(): () => void {
  return noopUnsubscribe
}

describe('createScheduleDeliveryBinding real authority, prompt fencing, target lookup, and run lifecycle', () => {
  it('fences event prompts, binds live targets over real ModelApiHost, and enforces active/paid/duplicate/missed/abort guards', async () => {
    expect(scheduleBoardEventFence).toBe(SCHEDULE_MODEL_TEXT.eventUntrusted)

    const dir = await realpath(await roots.fresh('sched-deliv-bind-'))
    const wsKey = workspaceKey(path.resolve(dir))
    const fsPort = createNodeScheduleFs(path.join(dir, 'schedules'))
    const store = createScheduleStore(fsPort)
    const authority = createAuthorityStore(store, fsPort, 'audit.json')

    const rig = modelApiRig(path.join(dir, 'sessions'))
    const liveAgent = await savedSession(rig, dir, 'Live delivery session')

    const controller = new AbortController()
    let isWindowActive = true
    const rows: string[] = []
    let hasLive = true

    const schedule = scheduleFixture({
      id: 'sched-bind-1',
      workspaceKey: wsKey,
      action: { kind: 'prompt', prompt: 'Check repository status' },
      target: { kind: 'conversation', sessionId: liveAgent.sessionId, backend: 'modelApi' },
    })
    await store.create(schedule)

    const binding = createScheduleDeliveryBinding(
      {
        workspaceRoot: dir,
        platform: process.platform,
        dialect: process.platform === 'win32' ? 'powershell' : 'bash',
        io: { realPath: realpath },
        signal: controller.signal,
        isActive: () => isWindowActive,
        host: () => Promise.reject(new Error('unexpected host start in live-target test')),
        options: () => Promise.reject(new Error('unexpected options in live-target test')),
        publish: noopPublish,
        findLive: () =>
          hasLive
            ? {
                agent: liveAgent,
                status: 'idle',
              }
            : undefined,
        row: (_session, text) => {
          rows.push(text)
        },
        deferQuestions: () => Promise.resolve(),
        safety: () => undefined,
      },
      authority,
    )

    // Prompt fencing: plain prompt stays plain; event payload is wrapped with untrusted JSON fence
    expect(binding.prompt(schedule)).toBe('Check repository status')
    const fenced = binding.prompt(schedule, {
      source: 'manual',
      kind: 'manual',
      eventKey: 'evt-1',
      observedAt: 1_700_000_000_000,
      fields: { branch: 'main' },
    })
    expect(fenced).toContain(SCHEDULE_MODEL_TEXT.eventUntrusted)
    expect(fenced).toContain('"trust":"untrusted"')
    expect(fenced).toContain('"branch":"main"')

    // Non-prompt action refuses prompt()
    const reportSchedule = scheduleV2Schema.parse({
      ...schedule,
      id: 'sched-report-1',
      action: {
        kind: 'report',
        reportKind: 'project',
        args: {},
        format: 'markdown',
        destinations: [
          {
            id: 'd1',
            kind: 'save',
            rootId: 'r1',
            directory: dir,
            nameTemplate: 'out.md',
            retention: 2,
          },
        ],
      },
    })
    expect(() => binding.prompt(reportSchedule)).toThrow(UI_TEXT.scheduleV2.runtime.invalidRequest)

    // find() returns a live ScheduleAgentSession lease when live, undefined when absent
    hasLive = false
    expect(await binding.targets.find(schedule)).toBeUndefined()
    hasLive = true
    const lease = await binding.targets.find(schedule)
    expect(lease).toBeDefined()
    if (lease === undefined) return
    expect(lease.session.sessionId).toBe(liveAgent.sessionId)
    expect(lease.session.isOpen()).toBe(true)

    // Dispatch that exits without submitting a turn settles as 'missed' with zero cost
    const ctx1 = runContextFixture(schedule)
    const missed = await binding.runs.run(lease.session, schedule, ctx1, () => Promise.resolve())
    expect(missed).toEqual({
      outcome: 'missed',
      refusedActions: [],
      cost: noScheduleCost(),
    })

    // Duplicate in-flight runId rejects with scheduleAlreadyRun
    const gate = Promise.withResolvers<undefined>()
    const inFlight = binding.runs.run(lease.session, schedule, ctx1, async () => {
      await gate.promise
    })
    await expect(
      binding.runs.run(lease.session, schedule, ctx1, () => Promise.resolve()),
    ).rejects.toThrow(UI_TEXT.scheduleAlreadyRun)
    gate.resolve(undefined)
    const inFlightResult = await inFlight
    expect(inFlightResult.outcome).toBe('missed')

    // Dispatch throwing a non-abort error settles as 'failed' with scheduleCommandFailed
    const ctx2 = { ...ctx1, runId: 'run-fail-1' }
    const failed = await binding.runs.run(lease.session, schedule, ctx2, () =>
      Promise.reject(new Error('dispatch boom')),
    )
    expect(failed.outcome).toBe('failed')
    expect(failed.reason).toBe(UI_TEXT.scheduleCommandFailed)

    // Submitting a Model API turn without paid binding fails closed with schedulePaidOff
    const ctx3 = { ...ctx1, runId: 'run-paid-off' }
    const unpaid = await binding.runs.run(lease.session, schedule, ctx3, async () => {
      await lease.session.send('Check repository status', ctx3)
    })
    expect(unpaid.outcome).toBe('failed')

    // Inactive window fails closed on send
    isWindowActive = false
    const ctx4 = { ...ctx1, runId: 'run-inactive' }
    const inactiveRes = await binding.runs.run(lease.session, schedule, ctx4, async () => {
      await lease.session.send('Check repository status', ctx4)
    })
    expect(inactiveRes.outcome).toBe('failed')
    isWindowActive = true

    // Aborted signal rejects immediately with targetClosed
    controller.abort()
    await expect(
      binding.runs.run(lease.session, schedule, { ...ctx1, runId: 'run-aborted' }, () =>
        Promise.resolve(),
      ),
    ).rejects.toThrow(UI_TEXT.scheduleV2.messages.targetClosed)

    await lease.release()
    await rig.host.close()
  })
})
