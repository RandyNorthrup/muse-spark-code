import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { AcpBackend } from '../../src/acp/agent'
import type { AcpScheduleSession } from '../../src/acp/schedules'
import { createScheduleStore } from '../../src/core/schedules/store'
import { workspaceKey } from '../../src/runtime/dataFolder'
import { createAuthorityStore } from '../../src/runtime/schedules/authorityStore'
import { createRuntimeScheduleDelivery } from '../../src/runtime/schedules/delivery'
import { createNodeScheduleFs } from '../../src/runtime/schedules/nodeScheduleFs'
import { createWorkspaceRegistry } from '../../src/runtime/schedules/registry'
import { UI_TEXT } from '../../src/shared/constants'
import { noScheduleCost, type ScheduleV2 } from '../../src/shared/scheduleV2'
import { usdInputSchema } from '../../src/shared/usdSchema'
import { modelApiRig, savedSession } from './helpers/conversationPanel'
import { runContextFixture, scheduleFixture } from './helpers/scheduleFixtures'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function modelApiAcpBackend(
  host: ReturnType<typeof modelApiRig>['host'],
  isReady: () => boolean,
): AcpBackend {
  return {
    kind: 'modelApi',
    readiness: () =>
      Promise.resolve(isReady() ? { state: 'ready' } : { state: 'signedOut', message: 'offline' }),
    hostFor: () => Promise.resolve(host),
  }
}

describe('createRuntimeScheduleDelivery real ModelApiHost, workspace registry, attach, consent, and target lifecycle', () => {
  it('attaches live sessions, enforces duplicate/unregistered/unready guards, binds targets, and closes cleanly', async () => {
    const dir = await realpath(await roots.fresh('rt-sched-deliv-'))
    const wsKey = workspaceKey(path.resolve(dir))
    const fsPort = createNodeScheduleFs(path.join(dir, 'schedules'))
    const store = createScheduleStore(fsPort)
    const authority = createAuthorityStore(store, fsPort, 'audit.json')
    const registry = createWorkspaceRegistry(fsPort, 'workspaces.json')

    const standardModel = 'muse-spark-1.3'
    const rig = modelApiRig(path.join(dir, 'sessions'), undefined, false, {
      models: {
        defaultModel: () => Promise.resolve(standardModel),
        list: () =>
          Promise.resolve([
            {
              modelId: standardModel,
              displayLabel: standardModel,
              contextLimit: 128_000,
              isDefault: true,
              isActive: false,
            },
          ]),
        resolve: () => Promise.reject(new Error('unexpected model resolve')),
      },
    })
    const liveAgent = await savedSession(rig, dir, 'Runtime schedule session')

    let isBackendReady = true
    const globalRows: string[] = []
    const sessionRows: string[] = []
    let billingCalls = 0

    const runtime = createRuntimeScheduleDelivery(
      {
        backendFor: () => Promise.resolve(modelApiAcpBackend(rig.host, () => isBackendReady)),
        allowsContributorModels: false,
        row: (text) => {
          globalRows.push(text)
        },
        deferQuestions: () => Promise.resolve(),
        billing: (_cwd, modelId) => {
          billingCalls += 1
          return Promise.resolve({
            modelId: () => modelId,
            host: () =>
              Promise.resolve({
                schedulePricing: () =>
                  Promise.resolve({
                    pricing: {
                      kind: 'priced',
                      card: {
                        input: 1e-6,
                        output: 2e-6,
                        cachedInput: 5e-7,
                        fetchedAt: '2026-12-09T00:00:00.000Z',
                        source: 'catalogue',
                      },
                    },
                    accountId: 'acct-1',
                    providerId: 'meta',
                    origin: 'https://api.meta.example',
                  }),
              }),
            generation: () => 1,
            capUsd: () => usdInputSchema.parse('10'),
            isActive: () => true,
            isOn: () => true,
            ask: () => Promise.resolve('always'),
            reserve: (_sched, amount) =>
              Promise.resolve({
                estimateUsd: amount,
                check: () => undefined,
                settle: () => Promise.resolve(),
              }),
            caller: () => ({
              source: 'interactive',
              isInteractive: true,
              scheduledPrompts: true,
            }),
          })
        },
      },
      authority,
      registry,
    )

    const liveSchedule: ScheduleV2 = scheduleFixture({
      id: 'rt-sched-1',
      workspaceKey: wsKey,
      action: { kind: 'prompt', prompt: 'Check nightly status' },
      target: { kind: 'conversation', sessionId: liveAgent.sessionId, backend: 'modelApi' },
      paidCapUsd: usdInputSchema.parse('2'),
      grant: { rules: [], destinationIds: [], paidCapUsd: usdInputSchema.parse('2') },
    })
    await store.create(liveSchedule)

    // Prompt before any binding exists throws targetUnavailable
    expect(() => runtime.delivery.prompt(liveSchedule, undefined)).toThrow(
      UI_TEXT.scheduleV2.messages.targetUnavailable,
    )

    // Unregistered workspace fails closed on find()
    await expect(runtime.delivery.targets.find(liveSchedule)).rejects.toThrow(
      UI_TEXT.scheduleV2.messages.targetUnavailable,
    )

    // Register workspace root
    await registry.add(wsKey, dir)

    // Before attaching, find() returns undefined
    expect(await runtime.delivery.targets.find(liveSchedule)).toBeUndefined()

    // Attach a live ACP session; duplicate attach throws targetUnavailable
    const owner: AcpScheduleSession = {
      agent: liveAgent,
      backend: 'modelApi',
      row: (text) => {
        sessionRows.push(text)
      },
      deferQuestions: () => Promise.resolve(),
    }
    const detach = runtime.attach(dir, owner)
    expect(() => runtime.attach(dir, owner)).toThrow(UI_TEXT.scheduleV2.messages.targetUnavailable)

    // consent() resolves the live session's modelId and runs createScheduleBilling.consent()
    const consent = await runtime.consent(liveSchedule, dir)
    expect(consent).toBeDefined()
    expect(consent?.modelId).toBe(liveAgent.modelId)
    expect(billingCalls).toBe(1)

    // find() returns a live wrapped lease bound to the attached owner
    const liveLease = await runtime.delivery.targets.find(liveSchedule)
    expect(liveLease).toBeDefined()
    if (liveLease !== undefined) {
      expect(liveLease.session.sessionId).toBe(liveAgent.sessionId)
      expect(liveLease.session.isOpen()).toBe(true)
      expect(liveLease.session.isRunning()).toBe(false)

      // prompt() now works via readyBindings
      expect(runtime.delivery.prompt(liveSchedule, undefined)).toBe('Check nightly status')

      // runs.run() settles a no-op dispatch as missed with zero cost
      const ctx = runContextFixture(liveSchedule)
      const outcome = await runtime.delivery.runs.run(liveLease.session, liveSchedule, ctx, () =>
        Promise.resolve(),
      )
      expect(outcome).toEqual({
        outcome: 'missed',
        refusedActions: [],
        cost: noScheduleCost(),
      })

      // Detaching invalidates the wrapped lease's isOpen() immediately
      detach()
      expect(liveLease.session.isOpen()).toBe(false)
      await liveLease.release()
    }

    // fresh() starts a real new ModelApi session when backend is ready and publishes a notice row
    const freshSchedule: ScheduleV2 = scheduleFixture({
      id: 'rt-sched-fresh',
      workspaceKey: wsKey,
      action: { kind: 'prompt', prompt: 'Fresh check' },
      target: { kind: 'newConversation', backend: 'modelApi' },
      delivery: 'newConversation',
    })
    await store.create(freshSchedule)
    const freshLease = await runtime.delivery.targets.fresh(freshSchedule, Date.now())
    expect(freshLease.session.isOpen()).toBe(true)
    expect(globalRows.length).toBeGreaterThan(0)
    await freshLease.release()

    // Unready backend refuses fresh()
    isBackendReady = false
    await expect(runtime.delivery.targets.fresh(freshSchedule, Date.now())).rejects.toThrow(
      UI_TEXT.scheduleV2.messages.targetUnavailable,
    )
    isBackendReady = true

    // close() aborts future attach/consent/lookup
    await runtime.close()
    expect(() => runtime.attach(dir, owner)).toThrow(UI_TEXT.scheduleV2.messages.targetUnavailable)
    expect(await runtime.consent(liveSchedule, dir)).toBeUndefined()

    await rig.host.close()
  })
})
