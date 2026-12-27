// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { UI_TEXT } from '../../src/shared/constants'
import type { TrafficMessage, TrafficSlice } from '../../src/shared/modelsPanel'
import type { ScheduleDraft, ScheduleReportAction } from '../../src/shared/scheduleV2'
import type { Runner } from '../../src/shared/team'
import { Usd } from '../../src/shared/usd'
import { mountThemeBridge, type ThemePort } from '../../src/webview/bridges/theme/themeBridge'
import { TrafficBoard } from '../../src/webview/components/traffic/TrafficBoard'
import { RunnerForm } from '../../src/webview/models/sections/runners/RunnerForm'
import {
  ReportActionEditor,
  type ScheduleDestinationPickerProps,
  type ScheduleReportKindChoice,
} from '../../src/webview/schedules/ReportActionEditor'

afterEach(() => {
  cleanup()
})

function SampleDestinationPicker({ value, onChange }: ScheduleDestinationPickerProps) {
  return (
    <button
      type="button"
      onClick={() => {
        onChange([
          ...value,
          { id: 'dest-1', kind: 'browser', location: 'local', whenInactive: 'wait' },
        ])
      }}
    >
      Add destination ({value.length})
    </button>
  )
}

function makeBaseDraft(action: ScheduleDraft['action']): ScheduleDraft {
  return {
    name: 'Daily summary',
    action,
    trigger: { kind: 'interval', everyMs: 60_000, anchorMs: 0 },
    target: { kind: 'conversation', sessionId: 'sess-1', backend: 'modelApi' },
    delivery: 'interrupt',
    whenClosed: 'skip',
    catchUp: 'skip',
    parallel: false,
    mode: 'manual',
    zone: 'UTC',
    pinned: false,
    paidCapUsd: Usd.from(0.5).toAmount(),
    grant: {
      rules: [],
      paidCapUsd: Usd.from(0.5).toAmount(),
      destinationIds: ['dest-old'],
    },
  }
}

function noop(): void {
  // Intentionally empty callback for bridge error test.
}

function throwDeadPort(): never {
  throw new Error('port dead')
}

function makeTrafficSlice(hasTasks: boolean): TrafficSlice {
  const usage = {
    inputTokens: 100,
    cachedInputTokens: 0,
    outputTokens: 50,
    reasoningTokens: 0,
    modelCalls: 1,
    costUsd: Usd.from(0.01).toAmount(),
    accuracy: 'reported' as const,
  }
  return {
    board: {
      workspaceId: 'ws-1',
      windowInstanceId: 'win-1',
      paused: false,
      tasks: hasTasks
        ? [
            {
              id: 'task-blocked',
              workspaceId: 'ws-1',
              parentSessionId: 'sess-1',
              roleId: 'builder',
              state: 'blocked',
              held: false,
              createdAt: 10,
              priority: 'normal',
              size: 'M',
              overlap: 'serialize',
              blockedReason: 'Waiting on review',
              branch: 'feat/blocked',
              currentAttempt: 1,
              attempts: [
                {
                  number: 1,
                  entryId: 'entry-a',
                  agentProfileId: 'prof-1',
                  modelId: 'meta/muse-spark',
                  kind: 'engine',
                  state: 'uncertain',
                  startedAt: 10,
                  usage,
                },
              ],
              reassignments: 0,
              reviewRounds: 0,
            },
            {
              id: 'task-ready',
              workspaceId: 'ws-1',
              parentSessionId: 'sess-1',
              roleId: 'builder',
              state: 'ready',
              held: false,
              createdAt: 20,
              priority: 'high',
              size: 'S',
              overlap: 'serialize',
              currentAttempt: 0,
              attempts: [],
              reassignments: 0,
              reviewRounds: 0,
            },
          ]
        : [],
    },
    ranks: hasTasks
      ? [
          { taskId: 'task-ready', priority: 2, criticalPath: 1, fit: 0.9, score: 3.5 },
          { taskId: 'task-blocked', priority: 1, criticalPath: 0, fit: 0.5, score: 1.2 },
        ]
      : [],
    entries: [
      { id: 'entry-a', generation: 1, roleId: 'builder', label: 'Primary Builder' },
      { id: 'entry-b', generation: 1, roleId: 'builder', label: 'Backup Builder' },
    ],
    taskActions: hasTasks
      ? [
          {
            taskId: 'task-blocked',
            attempt: 1,
            generation: 2,
            actions: ['continueAnyway', 'raiseLimit', 'priority', 'reassign'],
            reason: 'Worker stalled',
          },
        ]
      : [],
    lanes: [],
    hostBusy: false,
    writeLeases: [],
    resources: [],
    windows: [],
    localWorkers: 0,
    workerCap: 2,
    recovery: [],
    conflicts: [],
    mergeQueue: [],
    mergePaused: false,
    copies: [],
    metrics: [],
    announcements: [],
  }
}

describe('ReportActionEditor, RunnerForm, TrafficBoard, and themeBridge real-code UI workflows', () => {
  it('edits prompt and report schedule actions, arguments, formats, unavailable kinds, and destinations', () => {
    const kinds: ScheduleReportKindChoice[] = [
      {
        id: 'summary',
        label: 'Summary',
        capability: { available: true },
        arguments: [
          { key: 'title', label: 'Title', type: 'string' },
          { key: 'limit', label: 'Limit', type: 'number' },
          { key: 'includeAll', label: 'Include all', type: 'boolean' },
        ],
      },
      {
        id: 'spend',
        label: 'Spend',
        capability: { available: false, reason: 'Spend unavailable' },
        arguments: [],
      },
    ]
    const initialReport: ScheduleReportAction = {
      kind: 'report',
      reportKind: 'summary',
      format: 'markdown',
      args: { title: 'Weekly', limit: 5, includeAll: false },
      destinations: [],
    }

    const updates: ScheduleDraft[] = []
    let current = makeBaseDraft({ kind: 'prompt', prompt: 'Check CI' })
    const onChange = (next: ScheduleDraft) => {
      updates.push(next)
      current = next
    }

    const { rerender } = render(
      <ReportActionEditor
        value={current}
        initialReport={initialReport}
        initialPrompt="Check CI"
        kinds={kinds}
        DestinationPicker={SampleDestinationPicker}
        onChange={onChange}
      />,
    )

    // Edit prompt text
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Check release' } })
    expect(current.action).toEqual({ kind: 'prompt', prompt: 'Check release' })

    // Switch action to report (resets destinationIds and paidCapUsd)
    fireEvent.change(screen.getByLabelText(UI_TEXT.scheduleV2.labels.action), {
      target: { value: 'report' },
    })
    expect(current.action.kind).toBe('report')
    expect(current.grant.destinationIds).toEqual([])
    expect(current.paidCapUsd).toBe(Usd.from(0).toAmount())

    rerender(
      <ReportActionEditor
        value={current}
        initialReport={initialReport}
        initialPrompt="Check CI"
        kinds={kinds}
        DestinationPicker={SampleDestinationPicker}
        onChange={onChange}
      />,
    )

    // Change format, string/number/boolean args, and destinations
    fireEvent.change(screen.getByLabelText(UI_TEXT.scheduleV2.reportAction.format), {
      target: { value: 'json' },
    })
    rerender(
      <ReportActionEditor
        value={current}
        initialReport={initialReport}
        initialPrompt="Check CI"
        kinds={kinds}
        DestinationPicker={SampleDestinationPicker}
        onChange={onChange}
      />,
    )
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Daily' } })
    fireEvent.change(screen.getByLabelText('Limit'), { target: { value: '10' } })
    fireEvent.click(screen.getByLabelText('Include all'))
    fireEvent.click(screen.getByRole('button', { name: /Add destination/ }))
    expect(current.action.kind).toBe('report')
    if (current.action.kind !== 'report') throw new Error('expected report')
    expect(current.action.format).toBe('json')
    expect(current.action.destinations.length).toBe(1)

    // Switch back to prompt
    fireEvent.change(screen.getByLabelText(UI_TEXT.scheduleV2.labels.action), {
      target: { value: 'prompt' },
    })
    expect(current.action).toEqual({ kind: 'prompt', prompt: 'Check CI' })

    // Unavailable / unknown report kind renders fallback option and status reason
    rerender(
      <ReportActionEditor
        value={makeBaseDraft({
          kind: 'report',
          reportKind: 'missing-kind',
          format: 'html',
          args: {},
          destinations: [],
        })}
        initialPrompt="Check CI"
        kinds={kinds}
        DestinationPicker={SampleDestinationPicker}
        onChange={onChange}
      />,
    )
    expect(screen.getByRole('status').textContent).toBe(UI_TEXT.scheduleV2.reportAction.unavailable)
    expect(updates.length).toBeGreaterThan(4)
  })

  it('validates and saves RunnerForm in create and edit modes and supports TrafficBoard actions', () => {
    const saved: Runner[] = []
    let cancelled = 0
    const { rerender } = render(
      <RunnerForm
        onSave={(runner) => {
          saved.push(runner)
        }}
        onCancel={() => {
          cancelled += 1
        }}
      />,
    )

    // Invalid empty submit shows alert
    fireEvent.submit(screen.getByRole('form', { name: UI_TEXT.teamRunners.add }))
    expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.teamTrafficDetails.runnerInvalid)

    // Populate valid fields and submit
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamTrafficDetails.runnerId), {
      target: { value: 'gpu-1' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamRunners.destination), {
      target: { value: 'builder@host.local' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamRunners.workFolder), {
      target: { value: '/srv/work' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamRunners.cacheKey), {
      target: { value: 'linux-x64' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamRunners.setupCommand), {
      target: { value: 'npm ci' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamRunners.port), {
      target: { value: '2222' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamRunners.maxJobs), {
      target: { value: '2' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamRunners.labels), {
      target: { value: 'gpu, fast' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamRunners.environmentNames), {
      target: { value: 'NODE_ENV, CI' },
    })
    fireEvent.submit(screen.getByRole('form', { name: UI_TEXT.teamRunners.add }))
    expect(saved.length).toBe(1)
    expect(saved[0]).toMatchObject({
      id: 'gpu-1',
      destination: 'builder@host.local',
      port: 2222,
      maxJobs: 2,
      labels: ['gpu', 'fast'],
      environmentNames: ['NODE_ENV', 'CI'],
    })

    // Edit mode locks id input as readOnly and supports cancel
    rerender(
      <RunnerForm
        runner={saved[0]}
        onSave={(runner) => {
          saved.push(runner)
        }}
        onCancel={() => {
          cancelled += 1
        }}
      />,
    )
    const idInput = screen.getByLabelText(UI_TEXT.teamTrafficDetails.runnerId)
    expect(idInput.hasAttribute('readonly')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.installCancelAction }))
    expect(cancelled).toBe(1)

    // TrafficBoard empty then populated sorting and task actions
    const posted: TrafficMessage[] = []
    const emptyBoard = render(
      <TrafficBoard
        state={makeTrafficSlice(false)}
        postMessage={(message) => {
          posted.push(message)
        }}
      />,
    )
    expect(screen.getByText(UI_TEXT.teamTraffic.noTasks)).toBeTruthy()
    emptyBoard.unmount()

    render(
      <TrafficBoard
        state={makeTrafficSlice(true)}
        postMessage={(message) => {
          posted.push(message)
        }}
      />,
    )
    const items = screen.getAllByRole('listitem')
    // Ready task is sorted before blocked task
    expect(items[0]?.textContent).toContain('task-ready')
    expect(items[1]?.textContent).toContain('task-blocked')
    expect(screen.getByText('Waiting on review')).toBeTruthy()
    expect(screen.getByText('Worker stalled')).toBeTruthy()
    expect(screen.getByText(UI_TEXT.teamTrafficNotices.uncertainAttempt)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.teamTrafficNotices.userDecision)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.teamTraffic.continueAnyway }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.teamTrafficDetails.raiseLimit }))
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamTraffic.priority), {
      target: { value: 'high' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.teamTraffic.reassign), {
      target: { value: 'entry-b' },
    })
    expect(posted.map((msg) => (msg.type === 'traffic/task' ? msg.action : msg.type))).toEqual([
      'continueAnyway',
      'raiseLimit',
      'priority',
      'reassign',
    ])
    const reassignMsg = posted[3]
    expect(
      reassignMsg?.type === 'traffic/task' ? reassignMsg.expected.destination?.id : undefined,
    ).toBe('entry-b')
  })

  it('mounts themeBridge with scoped style validation, live updates, invalid rejections, and byte-exact restore', () => {
    const root = document.createElement('div')
    root.dataset['msTheme'] = 'light'
    root.classList.add('vscode-light', 'keep-me')
    document.body.append(root)

    let listener: ((snapshot: unknown) => void) | undefined
    const currentSnapshot: unknown = {
      mode: 'dark',
      roles: {
        'colour.surface': '#101214',
        'typography.font-ui': 'Inter, sans-serif',
        'typography.font-size': '13px',
      },
    }
    let unsubscribed = 0
    const unsubscribePort = () => {
      unsubscribed += 1
    }
    const port: ThemePort = {
      current: () => currentSnapshot,
      subscribe(receive) {
        listener = receive
        return unsubscribePort
      },
    }
    let invalidCount = 0
    const dispose = mountThemeBridge(
      root,
      port,
      () => {
        invalidCount += 1
      },
      { nonce: 'nonce-abc' },
    )

    expect(invalidCount).toBe(0)
    expect(root.dataset['msTheme']).toBe('dark')
    expect(root.classList.contains('vscode-dark')).toBe(true)
    expect(root.classList.contains('keep-me')).toBe(true)
    const styleEl = document.head.querySelector('style[data-ms-theme-vars]')
    expect(styleEl?.getAttribute('nonce')).toBe('nonce-abc')
    expect(styleEl?.textContent).toContain('#101214')

    // Rejects invalid shapes, CSS-wide keywords, injection characters, zero px, and unknown roles
    listener?.({ mode: 'dark', roles: { 'colour.surface': 'inherit' } })
    listener?.({ mode: 'dark', roles: { 'colour.surface': 'var(--evil)' } })
    listener?.({ mode: 'dark', roles: { 'typography.font-ui': 'Inter; color:red' } })
    listener?.({ mode: 'dark', roles: { 'typography.font-size': '0px' } })
    listener?.({ mode: 'dark', roles: { 'unknown.role': '#fff' } })
    expect(invalidCount).toBe(5)

    // Valid live update transitions to hc-dark
    listener?.({ mode: 'hc-dark', roles: { 'colour.surface': 'rgb(0, 0, 0)' } })
    expect(root.dataset['msTheme']).toBe('hc-dark')
    expect(root.classList.contains('vscode-high-contrast')).toBe(true)

    // Dispose restores previous dataset and classes, removes owned style, ignores late updates
    dispose()
    expect(unsubscribed).toBe(1)
    expect(root.dataset['msTheme']).toBe('light')
    expect(root.classList.contains('vscode-light')).toBe(true)
    expect(root.classList.contains('keep-me')).toBe(true)
    expect(document.head.querySelector('style[data-ms-theme-vars]')).toBeNull()
    listener?.({ mode: 'dark', roles: {} })
    expect(root.dataset['msTheme']).toBe('light')

    // Startup error in current() cleans up subscription and rethrows
    let brokenUnsub = 0
    const unsubscribeBroken = () => {
      brokenUnsub += 1
    }
    expect(() =>
      mountThemeBridge(
        root,
        {
          current: throwDeadPort,
          subscribe: () => unsubscribeBroken,
        },
        noop,
      ),
    ).toThrow('port dead')
    expect(brokenUnsub).toBe(1)
    root.remove()
  })
})
