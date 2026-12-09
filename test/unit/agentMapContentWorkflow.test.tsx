// @vitest-environment jsdom
// Real-code React UI workflow coverage for src/webview/components/AgentMapContent.tsx:
// controlsFor across every lifecycle/backend combination, AgentMapContent overview,
// AgentControls messaging + Enter send, AgentDetails + every entryText kind + receipt,
// BackgroundTasks running/recoverable/stop/stopAll, and delegation/workflow notices.
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  SUBAGENT_CLOSED,
  SUBAGENT_RESULT_READY,
  UI_TEXT,
  type SubagentAction,
} from '../../src/shared/constants'
import AgentMapContent, {
  controlsFor,
  type AgentMapProps,
  type SubagentEntry,
  type ToolEntry,
} from '../../src/webview/components/AgentMapContent'
import type { ChildTranscript, TranscriptEntry } from '../../src/webview/state/uiState'

const noop = (): void => undefined

function makeSubagent(overrides: Partial<SubagentEntry> = {}): SubagentEntry {
  return {
    kind: 'subagent',
    id: 'agent-1',
    seq: 1,
    role: 'reviewer',
    objective: 'Audit parser boundaries',
    status: 'inProgress',
    subagentId: 'sub-1',
    childSessionId: 'child-1',
    durationMs: 4200,
    usage: { inputTokens: 1200, outputTokens: 300, cachedTokens: 0, reasoningTokens: 0 },
    ...overrides,
  }
}

function makeTask(overrides: Partial<ToolEntry> = {}): ToolEntry {
  return {
    kind: 'tool',
    id: 'task-1',
    tool: 'exec',
    args: '{"command":"npm test"}',
    status: 'inProgress',
    output: 'running…',
    isBackground: true,
    ...overrides,
  }
}

function baseProps(overrides: Partial<AgentMapProps> = {}): AgentMapProps {
  return {
    backend: 'modelApi',
    title: 'Main session',
    modelId: 'muse-spark-1.3',
    contextUsedTokens: 16_384,
    agents: [],
    backgroundTasks: [],
    delegationMode: undefined,
    isDelegationEnabled: true,
    childTranscripts: {},
    selectedAgentId: undefined,
    onSelectAgent: noop,
    onReadChild: noop,
    onControl: noop,
    onMessage: noop,
    onStopTask: noop,
    onStopAllTasks: noop,
    onOpenMuseSettings: noop,
    onClose: noop,
    workflows: [],
    workflowTriggerMode: undefined,
    ...overrides,
  }
}

describe('AgentMapContent and controlsFor workflows', () => {
  it('computes controlsFor across every subagent status and backend combination', () => {
    expect(controlsFor(makeSubagent({ subagentId: undefined }), 'modelApi')).toEqual([])
    expect(controlsFor(makeSubagent({ status: 'failed' }), 'modelApi')).toEqual([
      'continue',
      'retry',
      'close',
    ])
    expect(
      controlsFor(
        makeSubagent({ status: 'completed', controlStatus: SUBAGENT_CLOSED }),
        'modelApi',
      ),
    ).toEqual(['reopen'])
    expect(
      controlsFor(
        makeSubagent({ status: 'completed', controlStatus: SUBAGENT_CLOSED }),
        'museCode',
      ),
    ).toEqual([])
    expect(
      controlsFor(
        makeSubagent({ status: 'completed', controlStatus: SUBAGENT_RESULT_READY }),
        'modelApi',
      ),
    ).toEqual(['readResult', 'close'])
    expect(
      controlsFor(
        makeSubagent({ status: 'completed', controlStatus: SUBAGENT_RESULT_READY }),
        'museCode',
      ),
    ).toEqual(['close'])
    expect(controlsFor(makeSubagent({ controlStatus: 'queued' }), 'modelApi')).toEqual(['stop'])
    expect(controlsFor(makeSubagent({ controlStatus: 'interrupted' }), 'modelApi')).toEqual([
      'resume',
      'stop',
    ])
    expect(controlsFor(makeSubagent({ status: 'completed' }), 'modelApi')).toEqual(['close'])
    expect(controlsFor(makeSubagent({ status: 'inProgress' }), 'modelApi')).toEqual([
      'interrupt',
      'stop',
    ])
    expect(
      controlsFor(makeSubagent({ status: 'inProgress', controlStatus: 'paused' }), 'modelApi'),
    ).toEqual(['resume', 'stop'])
  })

  it('renders empty map notices, selects agents, sends messages/controls, and renders full child transcripts and receipts', () => {
    const selectedIds: (string | undefined)[] = []
    const readChildren: string[] = []
    const controls: { id: string; action: SubagentAction }[] = []
    const messages: { id: string; body: string; isFollowup: boolean }[] = []
    let openedSettings = 0

    // 1. Empty map with delegation off + workflow trigger mode
    const { rerender } = render(
      <AgentMapContent
        {...baseProps({
          backend: 'museCode',
          delegationMode: 'off',
          isDelegationEnabled: false,
          workflowTriggerMode: 'manual',
          onOpenMuseSettings: () => {
            openedSettings += 1
          },
        })}
      />,
    )
    expect(screen.getByText(UI_TEXT.agentMapEmpty)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.agentDelegationOff)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.agentOpenMuseSettings }))
    expect(openedSettings).toBe(1)

    // 2. Populated overview -> click agent triggers select + readChild
    const runningAgent = makeSubagent({
      id: 'agent-run',
      subagentId: 'sub-run',
      childSessionId: 'child-run',
      paid: 'subagents',
      resultSummary: 'Scanning files',
      resultText: 'Detailed scan output',
    })
    rerender(
      <AgentMapContent
        {...baseProps({
          agents: [runningAgent],
          onSelectAgent: (id) => {
            selectedIds.push(id)
          },
          onReadChild: (sessionId) => {
            readChildren.push(sessionId)
          },
        })}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Audit parser boundaries/ }))
    expect(selectedIds).toEqual(['agent-run'])
    expect(readChildren).toEqual(['child-run'])

    // 3. Selected running agent with loading transcript -> click Interrupt + send message via Enter
    rerender(
      <AgentMapContent
        {...baseProps({
          agents: [runningAgent],
          selectedAgentId: 'agent-run',
          onSelectAgent: (id) => {
            selectedIds.push(id)
          },
          onControl: (id, action) => {
            controls.push({ id, action })
          },
          onMessage: (id, body, isFollowup) => {
            messages.push({ id, body, isFollowup })
          },
        })}
      />,
    )
    expect(screen.getByText(UI_TEXT.agentTranscriptLoading)).toBeTruthy()
    expect(screen.getByText('Scanning files')).toBeTruthy()
    expect(screen.getByText('Detailed scan output')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.agentInterrupt }))
    expect(controls).toEqual([{ id: 'sub-run', action: 'interrupt' }])

    const msgInput = screen.getByLabelText(UI_TEXT.agentSendMessage)
    fireEvent.change(msgInput, { target: { value: 'Check edge cases' } })
    fireEvent.keyDown(msgInput, { key: 'Enter' })
    expect(messages).toEqual([{ id: 'sub-run', body: 'Check edge cases', isFollowup: false }])

    // 4. Selected completed agent with rich child transcript covering every entryText kind + receipt
    const completedAgent = makeSubagent({
      id: 'agent-done',
      subagentId: 'sub-done',
      childSessionId: 'child-done',
      status: 'completed',
      resultSummary: 'Done',
      resultText: 'Done',
    })
    const entries: readonly TranscriptEntry[] = [
      { kind: 'user', id: 'e1', seq: 1, text: 'Run checks', status: 'sent', attachments: [] },
      { kind: 'assistant', id: 'e2', text: 'Checks passed', isStreaming: false },
      { kind: 'error', id: 'e3', text: 'Warning text' },
      { kind: 'notice', id: 'e4', level: 'info', text: 'Notice text' },
      {
        kind: 'tool',
        id: 'e5',
        tool: 'read_file',
        args: 'README.md',
        status: 'completed',
        output: 'ok',
        isBackground: false,
      },
      {
        kind: 'userShell',
        id: 'e6',
        command: 'git status',
        status: 'completed',
        output: 'clean',
      },
      {
        kind: 'reasoning',
        id: 'e7',
        parts: ['Step 1', 'Step 2'],
        isStreaming: false,
        startedAt: 1,
      },
      { kind: 'subagent', id: 'e8', seq: 2, status: 'completed', role: 'helper' },
      {
        kind: 'workflow',
        id: 'e9',
        workflowRunId: 'wf-1',
        scriptId: 'verify',
        status: 'completed',
        children: [],
      },
      { kind: 'teamPlan', id: 'e10', status: 'completed', dryRun: false, items: [] },
      {
        kind: 'teamSwitch',
        id: 'e11',
        status: 'completed',
        roleId: 'reviewer',
        fromEntry: 'entry-a',
        toEntry: 'entry-b',
        reason: 'limit',
      },
      {
        kind: 'teamWaiting',
        id: 'e12',
        status: 'inProgress',
        waitingId: 'w1',
        roleId: 'coder',
      },
      {
        kind: 'teamMerge',
        id: 'e13',
        status: 'completed',
        taskId: 't1',
        roleId: 'coder',
        brief: 'Merged patch',
        branch: 'feat/x',
        review: 'reviewed',
      },
      {
        kind: 'teamReport',
        id: 'e14',
        status: 'completed',
        taskId: 't1',
        roleId: 'coder',
        summary: 'All lanes green',
      },
      { kind: 'item', id: 'e15', itemKind: 'custom', status: 'completed', text: 'Raw item' },
    ]
    const childTranscript: ChildTranscript = { entries }
    rerender(
      <AgentMapContent
        {...baseProps({
          agents: [completedAgent],
          selectedAgentId: 'agent-done',
          childTranscripts: { 'child-done': childTranscript },
          onSelectAgent: (id) => {
            selectedIds.push(id)
          },
        })}
      />,
    )
    expect(screen.getByRole('list', { name: UI_TEXT.agentTranscriptLabel })).toBeTruthy()
    expect(screen.getByText('Checks passed')).toBeTruthy()
    expect(screen.getByText('All lanes green')).toBeTruthy()
    expect(screen.getByRole('region', { name: UI_TEXT.agentReceipt })).toBeTruthy()

    // Back button clears selectedAgentId
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.agentBack }))
    expect(selectedIds.at(-1)).toBeUndefined()
  })

  it('renders BackgroundTasks with running Stop/Stop-all and failed recoverable Continue/Retry actions', () => {
    const stopped: string[] = []
    let stoppedAll = 0
    const recovered: { id: string; action: SubagentAction }[] = []

    const runningTask = makeTask({ id: 'bg-run', status: 'inProgress' })
    const failedTask = makeTask({
      id: 'bg-fail',
      status: 'failed',
      exitCode: 1,
      output: 'test failure',
    })

    render(
      <AgentMapContent
        {...baseProps({
          backgroundTasks: [runningTask, failedTask],
          onStopTask: (id) => {
            stopped.push(id)
          },
          onStopAllTasks: () => {
            stoppedAll += 1
          },
          onControl: (id, action) => {
            recovered.push({ id, action })
          },
        })}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.stopAllTasks }))
    expect(stoppedAll).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${UI_TEXT.stopTask}:`) }))
    expect(stopped).toEqual(['bg-run'])

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.agentContinue }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.agentRetry }))
    expect(recovered).toEqual([
      { id: 'bg-fail', action: 'continue' },
      { id: 'bg-fail', action: 'retry' },
    ])
  })
})
