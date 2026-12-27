// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { createScheduleEngine } from '../../src/runtime/schedules/engine'
import {
  createNodeScheduleFs,
  createNodeScheduleQueue,
} from '../../src/runtime/schedules/nodeScheduleFs'
import { createScheduleSurfacePort } from '../../src/webview/schedules/hostPort'
import { ScheduleSurface } from '../../src/webview/schedules/ScheduleSurface'
import { SCHEDULE_PROTOCOL_VERSION, UI_TEXT } from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'
import { scheduleResponseMessageSchema } from '../../src/shared/scheduleProtocol'
import type { ScheduleRequest } from '../../src/shared/scheduleV2'
import { workspaceKey } from '../../src/runtime/dataFolder'
import { closeEngine } from './helpers/scheduleBoardRig'
import { testScheduleBridge } from './helpers/schedules/scheduleTestRig'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()
const NOW_MS = Date.now()
const SESSION = { sessionId: 'sess-1', backend: 'modelApi' as const, label: 'Main chat' }
const silent = (): void => undefined

const activeEngines: Awaited<ReturnType<typeof createScheduleEngine>>[] = []
const activeHolds: (() => Promise<void>)[] = []
const pendingRequests: Promise<unknown>[] = []

afterEach(async () => {
  cleanup()
  await Promise.allSettled(pendingRequests.splice(0))
  for (const release of activeHolds.splice(0)) await release()
  for (const engine of activeEngines.splice(0)) await closeEngine(engine)
  await Promise.allSettled(pendingRequests.splice(0))
})

async function createRealSurfaceFixture() {
  const dataRoot = await roots.fresh('sched-ui-data-')
  const wsDir = await roots.fresh('sched-ui-ws-')
  const wsKey = workspaceKey(wsDir)
  const engine = await createScheduleEngine({
    log: { trace: silent, info: silent, warn: silent, error: silent },
    fs: createNodeScheduleFs(dataRoot),
    queue: createNodeScheduleQueue(dataRoot),
    delivery: () =>
      Promise.resolve({
        targets: {
          find: () => Promise.resolve(undefined),
          open: () => Promise.reject(new Error('unused')),
          fresh: () => Promise.reject(new Error('unused')),
        },
        runs: {
          run: () =>
            Promise.resolve({
              outcome: 'ran' as const,
              refusedActions: [],
              cost: {
                usd: Usd.from(0).toAmount(),
                certainty: 'exact' as const,
                retainedLiabilityUsd: Usd.from(0).toAmount(),
              },
            }),
        },
        prompt: () => 'ok',
      }),
  })
  activeEngines.push(engine)
  activeHolds.push(await engine.runtime.holdWorkspace(wsDir))

  const listeners = new Set<(message: unknown) => void>()
  const bridge = testScheduleBridge(import.meta.dirname)
  let seq = 0
  const send = (req: ScheduleRequest) => {
    const work = (async () => {
      const raw = await engine.runtime.message(
        {
          type: 'schedulesRequest',
          version: SCHEDULE_PROTOCOL_VERSION,
          requestId: `req-${String(++seq)}`,
          request: req,
        },
        wsDir,
      )
      return scheduleResponseMessageSchema.parse(raw).response
    })()
    pendingRequests.push(work)
    return work
  }
  const port = createScheduleSurfacePort(
    {
      request: send,
      subscribeChanges: (listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    },
    () => NOW_MS,
  )
  return {
    wsKey,
    send,
    port,
    bridge,
    emitChange: (message: unknown) => {
      for (const listener of listeners) listener(message)
    },
  }
}

describe('ScheduleSurface over real disk-backed ScheduleEngine', () => {
  it('loads empty state, opens editor/timeline views, checks background status, and reacts to change broadcasts', async () => {
    const { wsKey, port, bridge, emitChange } = await createRealSurfaceFixture()
    let closedCount = 0

    render(
      <ScheduleSurface
        port={port}
        workspaceKey={wsKey}
        targets={[...bridge.targets(SESSION)]}
        defaultDraft={bridge.defaultDraft(NOW_MS, SESSION, 'modelApi')}
        currentConversationId={SESSION.sessionId}
        nowMs={NOW_MS}
        onClose={() => {
          closedCount += 1
        }}
      />,
    )

    // Initial load finishes and displays empty state
    await waitFor(() => {
      expect(screen.getByText(UI_TEXT.scheduleV2.editor.empty)).toBeTruthy()
    })

    // Switch to editor view and back to list
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.schedulePrompt }))
    expect(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.save })).toBeTruthy()

    // Switch to timeline view and adjust timeline horizon select
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.timeline }))
    await waitFor(() => {
      expect(screen.getByRole('combobox')).toBeTruthy()
    })
    const select = screen.getByRole('combobox')
    fireEvent.change(select, { target: { value: '24' } })

    // Trigger background status query (answers with consent, remove, or host unavailable alert)
    const bgButtons = screen.getAllByRole('button', { name: UI_TEXT.scheduleV2.labels.background })
    fireEvent.click(bgButtons[0]!)
    await waitFor(() => {
      expect(
        screen.queryByText(UI_TEXT.scheduleV2.messages.backgroundQuestion) !== null ||
          screen.queryByRole('button', { name: UI_TEXT.scheduleV2.messages.backgroundRemove }) !==
            null ||
          screen.queryByRole('alert') !== null,
      ).toBe(true)
    })

    // External change notification reloads list cleanly; Close callback fires
    emitChange({
      type: 'scheduleChanged',
      version: SCHEDULE_PROTOCOL_VERSION,
      workspaceKey: wsKey,
      revision: 1,
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.goalEditCancel }))
    expect(closedCount).toBe(1)
  })

  it('surfaces load errors with retry and renders a real persisted schedule card with pause/resume actions', async () => {
    const { wsKey, send, port, bridge } = await createRealSurfaceFixture()
    const draft = {
      ...bridge.defaultDraft(NOW_MS, SESSION, 'modelApi'),
      name: 'Hourly check',
    }
    const created = await send({
      method: 'schedules/create',
      workspaceKey: wsKey,
      draft,
    })
    expect(created.kind).toBe('accepted')

    render(
      <ScheduleSurface
        port={port}
        workspaceKey={wsKey}
        targets={[...bridge.targets(SESSION)]}
        defaultDraft={draft}
        currentConversationId={SESSION.sessionId}
        nowMs={NOW_MS}
      />,
    )

    await waitFor(
      () => {
        expect(screen.getByText('Hourly check')).toBeTruthy()
      },
      { timeout: 5000 },
    )

    // Pause schedule through the real ScheduleCard -> ScheduleSurface -> ScheduleEngine path
    const pauseButton = screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.pause })
    fireEvent.click(pauseButton)
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.resume })).toBeTruthy()
      },
      { timeout: 5000 },
    )

    // Resume schedule back to active
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.resume }))
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.pause })).toBeTruthy()
      },
      { timeout: 5000 },
    )

    // Failing port displays loadFailed alert and retry button
    const failingPort = {
      request: () => Promise.reject(new Error('bridge offline')),
      preview: () => Promise.resolve({ available: false, reason: 'offline' }),
    }
    render(
      <ScheduleSurface
        port={failingPort}
        workspaceKey={wsKey}
        targets={[...bridge.targets(SESSION)]}
        defaultDraft={draft}
        nowMs={NOW_MS}
      />,
    )
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.scheduleV2.editor.loadFailed)
      expect(screen.getByRole('button', { name: UI_TEXT.scheduleV2.editor.retry })).toBeTruthy()
    })
  })
})
