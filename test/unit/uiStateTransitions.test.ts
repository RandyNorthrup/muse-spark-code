// Pure reducer and selector coverage across uncovered branches of src/webview/state/uiState.ts.
import { describe, expect, it } from 'vitest'
import type { AgentEvent, ApprovalChoice } from '../../src/shared/agentEvents'
import type { TeamTreeData } from '../../src/shared/teamView'
import { UI_TEXT } from '../../src/shared/constants'
import type { HostToWebviewMessage } from '../../src/shared/protocol'
import {
  agentsOf,
  backgroundTasksOf,
  canSend,
  conversationEdits,
  editsAfter,
  failedOutcomeText,
  forkCutBefore,
  hasPendingRequest,
  initialUiState,
  isFailedStatus,
  isRunningTask,
  outputPageKey,
  planReplyIdOf,
  referenceLabel,
  reviewHunkKey,
  reviewHunkName,
  toolImageKey,
  uiReducer,
  userShellCommandOf,
  visibleEditorContext,
  waitingApprovals,
  workflowsOf,
  type UiAction,
  type UiState,
} from '../../src/webview/state/uiState'

const signedInState: UiState = {
  ...initialUiState,
  sessionId: 'sess-1',
  auth: {
    status: 'signedIn',
    detail: undefined,
    backend: 'modelApi',
    methods: [],
  },
}

const APPROVAL_CHOICES: ApprovalChoice[] = [
  { choiceId: 'allow', label: 'Allow once', decision: 'allowOnce', scope: 'once' },
  { choiceId: 'deny', label: 'Deny', decision: 'deny', scope: 'once' },
]

function shellApprovalEvent(
  itemId: string,
  approvalId: string,
  command: string,
  rawArgs: string,
): AgentEvent {
  return {
    type: 'approvalRequested',
    itemId,
    approvalId,
    requirementId: { approvalId, sourceIndex: 0 },
    toolName: 'bash',
    subject: { kind: 'shell', command },
    rawArgs,
    availableChoices: APPROVAL_CHOICES,
    isJudgeEscalated: false,
    isProtectedWrite: false,
  }
}

function sendHost(state: UiState, message: HostToWebviewMessage): UiState {
  return uiReducer(state, { type: 'hostMessage', message, at: 1000 })
}

function act(state: UiState, action: UiAction): UiState {
  return uiReducer(state, action)
}

describe('uiState subagents, strays, child replay, and text deltas', () => {
  it('claims stray items into a subagent transcript and replays child transcripts with anchors', () => {
    // 1. A stray item arrives under turnId 'child-1' before its subagent row.
    let state = sendHost(signedInState, {
      type: 'agentEvent',
      event: {
        type: 'itemUpdated',
        item: {
          itemId: 'stray-tool',
          kind: 'toolCall',
          status: 'completed',
          tool: 'edit_file',
          turnId: 'child-1',
          patchRef: { id: 'patch-child', byteLen: 12 },
        },
      },
    })
    expect(state.strayItems['child-1']).toEqual(['stray-tool'])

    // 2. Subagent row arrives naming childSessionId 'child-1' -> claims stray item!
    state = sendHost(state, {
      type: 'agentEvent',
      event: {
        type: 'itemUpdated',
        item: {
          itemId: 'sub-1',
          kind: 'subagent',
          status: 'in_progress',
          childSessionId: 'child-1',
          objective: 'Investigate tests',
          role: 'research',
        },
      },
    })
    expect(state.strayItems['child-1']).toBeUndefined()
    expect(state.childTranscripts['child-1']?.entries.map((e) => e.id)).toEqual(['stray-tool'])
    expect(agentsOf(state)).toHaveLength(1)

    // 3. Subsequent child item + textDelta route into childTranscripts.
    state = sendHost(state, {
      type: 'agentEvent',
      event: {
        type: 'itemUpdated',
        item: {
          itemId: 'child-msg',
          kind: 'agentMessage',
          status: 'in_progress',
          text: 'Hello',
          turnId: 'child-1:turn-1',
        },
      },
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: {
        type: 'textDelta',
        itemId: 'child-msg',
        field: 'text',
        delta: ' world',
      },
    })
    expect(
      state.childTranscripts['child-1']?.entries.find((e) => e.id === 'child-msg'),
    ).toMatchObject({ kind: 'assistant', text: 'Hello world' })

    // 4. childTranscript replay merges historical items with live rows preserving order and anchors.
    state = sendHost(state, {
      type: 'childTranscript',
      sessionId: 'child-1',
      name: 'Research child',
      items: [
        { itemId: 'child-user', kind: 'userMessage', status: 'completed', text: 'Run audit' },
        { itemId: 'stray-tool', kind: 'toolCall', status: 'completed', tool: 'edit_file' },
        {
          itemId: 'child-edit-2',
          kind: 'toolCall',
          status: 'completed',
          tool: 'edit_file',
          patchRef: { id: 'patch-child-2', byteLen: 20 },
        },
      ],
    })
    expect(state.childTranscripts['child-1']?.entries.map((e) => e.id)).toEqual([
      'child-user',
      'stray-tool',
      'child-edit-2',
      'child-msg',
    ])
    expect(conversationEdits(state).map((edit) => edit.outputRef)).toContain('patch-child-2')
  })

  it('applies text, output, and reasoning summary deltas in parent transcript', () => {
    let state = sendHost(signedInState, {
      type: 'agentEvent',
      event: {
        type: 'itemUpdated',
        item: { itemId: 'a1', kind: 'agentMessage', status: 'in_progress', text: 'A' },
      },
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: {
        type: 'itemUpdated',
        item: { itemId: 't1', kind: 'toolCall', status: 'in_progress', tool: 'bash' },
      },
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: {
        type: 'itemUpdated',
        item: { itemId: 'r1', kind: 'reasoning', status: 'in_progress', summary: ['step 0'] },
      },
    })

    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'textDelta', itemId: 'a1', field: 'text', delta: 'B' },
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'textDelta', itemId: 't1', field: 'output', delta: 'ok' },
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'textDelta', itemId: 'r1', field: 'summary.2', delta: 'final' },
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'textDelta', itemId: 'a1', field: 'unknown', delta: 'ignored' },
    })

    expect(state.transcript.find((e) => e.id === 'a1')).toMatchObject({ text: 'AB' })
    expect(state.transcript.find((e) => e.id === 't1')).toMatchObject({ output: 'ok' })
    expect(state.transcript.find((e) => e.id === 'r1')).toMatchObject({
      parts: ['step 0', '', 'final'],
    })
  })
})

describe('uiState approvals, elicitations, turn lifecycle, retries, and queued messages', () => {
  it('handles approvalRequested, caution, updated, decided, reopened, movedOn, dropped, and early/late resolved', () => {
    const reqId = { approvalId: 'app-1', sourceIndex: 0 }
    // 1. Early approvalResolved before item arrives queues in pendingApprovalResolutions.
    let state = sendHost(signedInState, {
      type: 'agentEvent',
      event: {
        type: 'approvalResolved',
        approvalId: 'early-app',
        itemId: 'early-item',
        decision: 'allowOnce',
        resolvedBy: 'user',
      },
    })
    expect(state.pendingApprovalResolutions).toHaveLength(1)

    // 2. approvalRequested creates tool placeholder and announces it.
    const firstApproval = shellApprovalEvent(
      'tool-1',
      'app-1',
      'npm test',
      '{"command":"npm test"}',
    )
    state = sendHost(state, { type: 'agentEvent', event: firstApproval })
    expect(waitingApprovals(state.transcript)).toHaveLength(1)
    expect(hasPendingRequest(state)).toBe(true)

    // 3. approvalCaution sets judgeCaution once and announces.
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'approvalCaution', approvalId: 'app-1', requirementId: reqId },
    })
    expect(waitingApprovals(state.transcript)[0]?.approval.judgeCaution).toBe(true)

    // 4. approvalDecided locks stage; re-announcing same stage keeps decidedSourceIndex.
    state = act(state, { type: 'approvalDecided', approvalId: 'app-1', requirementId: reqId })
    state = sendHost(state, { type: 'agentEvent', event: firstApproval })
    expect(waitingApprovals(state.transcript)[0]?.approval.decidedSourceIndex).toBe(0)

    // 5. approvalReopened clears lock; approvalUpdated advances requirementId; approvalMovedOn marks moved.
    state = sendHost(state, { type: 'approvalReopened', approvalId: 'app-1' })
    expect(waitingApprovals(state.transcript)[0]?.approval.decidedSourceIndex).toBeUndefined()
    state = sendHost(state, {
      type: 'agentEvent',
      event: {
        type: 'approvalUpdated',
        approvalId: 'app-1',
        requirementId: { approvalId: 'app-1', sourceIndex: 1 },
        subject: { kind: 'shell', command: 'git push' },
        availableChoices: APPROVAL_CHOICES,
      },
    })
    state = sendHost(state, { type: 'approvalMovedOn', approvalId: 'app-1' })
    expect(waitingApprovals(state.transcript)[0]?.approval.hasMovedOn).toBe(true)
    expect(sendHost(state, { type: 'approvalMovedOn', approvalId: 'missing' })).toBe(state)

    // 6. approvalResolved clears approval and sets approvalOutcome.
    state = sendHost(state, {
      type: 'agentEvent',
      event: {
        type: 'approvalResolved',
        approvalId: 'app-1',
        itemId: 'tool-1',
        decision: 'deny',
        resolvedBy: 'user',
        reason: 'blocked',
      },
    })
    expect(waitingApprovals(state.transcript)).toEqual([])
    expect(state.transcript.find((e) => e.id === 'tool-1')).toMatchObject({
      approvalOutcome: { decision: 'deny', resolvedBy: 'user', reason: 'blocked' },
    })

    // 7. promptDropped clears lingering approval and question prompts.
    state = sendHost(state, {
      type: 'agentEvent',
      event: shellApprovalEvent('tool-2', 'app-2', 'ls', '{}'),
    })
    state = sendHost(state, { type: 'promptDropped', approvalId: 'app-2' })
    expect(waitingApprovals(state.transcript)).toEqual([])
  })

  it('handles elicitations, userMessageTurnChanged, messageAdmitted, queuedWithdrawn, secretPromptDetected, and turnRetry', () => {
    // 1. Elicitation request -> submitted -> settled.
    let state = sendHost(signedInState, {
      type: 'agentEvent',
      event: {
        type: 'elicitationRequested',
        elicitationId: 'el-1',
        server: 'demo-mcp',
        message: 'Provide region',
        fields: [{ name: 'region', title: 'Region', type: 'string', required: true }],
      },
    })
    expect(hasPendingRequest(state)).toBe(true)
    state = act(state, { type: 'elicitationSubmitted', elicitationId: 'el-1' })
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'elicitationSettled', elicitationId: 'el-1', action: 'accept' },
    })
    expect(hasPendingRequest(state)).toBe(false)

    // 2. Submit message -> userMessageTurnChanged & messageAdmitted before turnAccepted -> turnAccepted -> queuedWithdrawn.
    state = act(state, {
      type: 'submitted',
      localId: 'u-1',
      text: 'queued hello',
      contextLabel: undefined,
      attachments: [
        {
          id: 'img-1',
          name: 'shot.png',
          mediaType: 'image/png',
          sizeBytes: 120,
        },
      ],
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'userMessageTurnChanged', userMessageId: 'msg-1', turnId: 'turn-2' },
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'messageAdmitted', userMessageId: 'msg-1' },
    })
    expect(state.pendingReplayTurns['msg-1']).toBe('turn-2')
    expect(state.admittedMessageIds).toContain('msg-1')

    state = sendHost(state, {
      type: 'turnAccepted',
      localId: 'u-1',
      turnId: 'turn-1',
      userMessageId: 'msg-1',
      disposition: 'queued',
    })
    expect(state.transcript.find((e) => e.id === 'u-1')).toMatchObject({
      status: 'sent',
      turnId: 'turn-2',
    })

    // 3. Submit a second message that stays queued, then userMessageTurnChanged updates its turnId, then queuedWithdrawn returns text with image warning.
    state = act(state, {
      type: 'submitted',
      localId: 'u-2',
      text: 'second queued',
      contextLabel: undefined,
      attachments: [
        {
          id: 'img-2',
          name: 'pic.png',
          mediaType: 'image/png',
          sizeBytes: 80,
        },
      ],
    })
    state = sendHost(state, {
      type: 'turnAccepted',
      localId: 'u-2',
      turnId: 'turn-3',
      userMessageId: 'msg-2',
      disposition: 'queued',
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'userMessageTurnChanged', userMessageId: 'msg-2', turnId: 'turn-4' },
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'messageAdmitted', userMessageId: 'msg-2' },
    })
    expect(state.transcript.find((e) => e.id === 'u-2')).toMatchObject({
      status: 'sent',
      turnId: 'turn-4',
    })
    state = sendHost(state, { type: 'queuedWithdrawn', localId: 'u-2', attachmentsKept: false })
    expect(state.draft).toContain('second queued')
    expect(
      state.transcript.some(
        (e) => e.kind === 'notice' && e.text === UI_TEXT.queuedImagesNotReturned,
      ),
    ).toBe(true)

    // 4. Secret prompt detection restores draft, queues a second secret prompt, and dismiss advances queue.
    state = { ...signedInState, draft: 'token=secret123', draftRevision: 1 }
    state = act(state, {
      type: 'submitted',
      localId: 'sec-1',
      text: 'token=secret123',
      contextLabel: undefined,
      attachments: [],
    })
    state = sendHost(state, {
      type: 'secretPromptDetected',
      localId: 'sec-1',
      redactedText: 'token=[REDACTED]',
    })
    expect(state.secretPrompt?.localId).toBe('sec-1')
    expect(state.draft).toBe('token=secret123')
    state = act(state, { type: 'secretPromptDismissed' })
    expect(state.secretPrompt).toBeUndefined()

    // 5. turnRetry replaces in place and turnWithdrawn clears retry row.
    state = sendHost(state, {
      type: 'agentEvent',
      event: {
        type: 'turnRetry',
        turnId: 't-r',
        attempt: 1,
        maxAttempts: 3,
        retryDelayMs: 2500,
        reason: 'rate_limit',
      },
    })
    state = sendHost(state, {
      type: 'agentEvent',
      event: {
        type: 'turnRetry',
        turnId: 't-r',
        attempt: 2,
        retryDelayMs: 4000,
        reason: 'rate_limit',
      },
    })
    expect(state.transcript.filter((e) => e.id === 'retry:t-r')).toHaveLength(1)
    state = sendHost(state, {
      type: 'agentEvent',
      event: { type: 'turnWithdrawn', turnId: 't-r', reason: 'cancelled' },
    })
    expect(state.transcript.some((e) => e.id === 'retry:t-r')).toBe(false)
  })
})

describe('uiState goals, handoffs, reports, review hunks, teamTree, auth, outputPage, and selectors', () => {
  it('handles goal edits, handoff commands, report drafts/exports, output pages, and review hunks', () => {
    let state = { ...signedInState, draft: '/goal ship it', draftRevision: 5 }
    state = act(state, { type: 'goalSubmitted', requestId: 'g-1' })
    state = sendHost(state, { type: 'goalCommandResult', requestId: 'g-1', accepted: true })
    expect(state.draft).toBe('')

    // Inline goal editing lifecycle.
    state = act(state, { type: 'goalEditStarted', objective: 'Initial' })
    state = act(state, { type: 'goalEditChanged', draft: 'Updated' })
    state = act(state, { type: 'goalEditSubmitted', requestId: 'ge-1', objective: 'Updated' })
    state = sendHost(state, { type: 'goalCommandResult', requestId: 'ge-1', accepted: false })
    expect(state.goalEdit?.pending).toBeUndefined()
    state = act(state, { type: 'goalEditSubmitted', requestId: 'ge-2', objective: 'Updated' })
    state = sendHost(state, { type: 'goalCommandResult', requestId: 'ge-2', accepted: true })
    expect(state.goalEdit).toBeUndefined()
    state = act(state, { type: 'goalEditStarted', objective: 'Temp' })
    state = act(state, { type: 'goalEditCanceled' })
    expect(state.goalEdit).toBeUndefined()

    // Handoff lifecycle.
    state = { ...state, draft: '/handoff next', draftRevision: 9 }
    state = act(state, { type: 'handoffSubmitted', requestId: 'h-1' })
    state = sendHost(state, { type: 'handoffCommandResult', requestId: 'h-1', accepted: true })
    expect(state.draft).toBe('')
    state = sendHost(state, {
      type: 'handoffReady',
      requestId: 'h-2',
      brief: 'Summary brief',
      goal: 'Finish',
      todos: [],
    })
    state = act(state, { type: 'handoffChanged', draft: 'Edited brief' })
    state = act(state, { type: 'handoffConfirming' })
    state = sendHost(state, { type: 'handoffCommandResult', requestId: 'h-2', accepted: false })
    expect(state.handoff?.isConfirming).toBe(false)
    state = act(state, { type: 'handoffDismissed' })
    expect(state.handoff).toBeUndefined()

    // Report draft, export, close, and stale rejection.
    state = act(state, { type: 'reportOpening' })
    expect(state.reportLoading).toBe(true)
    const reportHash = 'a'.repeat(64)
    const draftMsg: Extract<HostToWebviewMessage, { type: 'reportDraft' }> = {
      type: 'reportDraft',
      session: 2,
      revision: 1,
      description: 'Bug report',
      includeFacts: true,
      includeEvents: true,
      items: [],
      title: 'Bug report',
      text: '# Report',
      hash: reportHash,
      canUseVscodeReporter: false,
      recordingUnavailable: false,
      connectHint: false,
    }
    state = sendHost(state, draftMsg)
    expect(state.report?.hash).toBe(reportHash)
    // Older revision is ignored.
    expect(sendHost(state, { ...draftMsg, revision: 0 })).toBe(state)
    state = sendHost(state, {
      type: 'reportExported',
      session: 2,
      hash: reportHash,
      via: 'copy',
      ok: true,
    })
    expect(state.report?.exportStatus?.ok).toBe(true)
    state = act(state, { type: 'reportClosed' })
    expect(state.closedReportSession).toBe(2)
    // Closed session draft cannot reopen dialog.
    expect(sendHost(state, draftMsg)).toBe(state)

    // Output pages chain strictly by offset.
    state = sendHost(state, {
      type: 'outputPage',
      itemId: 't-1',
      outputRef: 'out-1',
      offsetBytes: 0,
      byteLen: 5,
      content: 'hello',
      eof: false,
    })
    state = sendHost(state, {
      type: 'outputPage',
      itemId: 't-1',
      outputRef: 'out-1',
      offsetBytes: 99,
      byteLen: 3,
      content: 'bad',
      eof: false,
    })
    state = sendHost(state, {
      type: 'outputPage',
      itemId: 't-1',
      outputRef: 'out-1',
      offsetBytes: 5,
      byteLen: 6,
      content: ' world',
      eof: true,
    })
    expect(state.outputPages[outputPageKey('t-1', 'out-1')]).toEqual({
      content: 'hello world',
      isEof: true,
      nextOffset: 11,
    })

    // Review pane and hunk state transitions.
    state = act(state, { type: 'reviewPaneRequested', requestId: 'rev-1' })
    state = sendHost(state, {
      type: 'reviewChanges',
      requestId: 'rev-1',
      files: [{ itemId: 'e-1', outputRef: 'patch-1', fileIndex: 0, path: 'src/a.ts', hunks: [] }],
      omittedEdits: 0,
    })
    const hunkKey = reviewHunkKey('e-1', 0, 0)
    expect(reviewHunkName('src/a.ts', 0)).toContain('src/a.ts')
    state = act(state, { type: 'reviewHunkAccepted', key: hunkKey, isAccepted: true })
    expect(state.reviewHunks[hunkKey]).toEqual({ kind: 'accepted' })
    state = act(state, { type: 'reviewHunkReverting', key: hunkKey })
    // Cannot accept while reverting.
    expect(act(state, { type: 'reviewHunkAccepted', key: hunkKey, isAccepted: false })).toBe(state)
    state = sendHost(state, {
      type: 'reviewHunkResult',
      itemId: 'e-1',
      fileIndex: 0,
      hunkIndex: 0,
      isReverted: true,
    })
    expect(state.reviewHunks[hunkKey]).toEqual({ kind: 'reverted' })
    state = sendHost(state, {
      type: 'reviewHunkResult',
      itemId: 'e-1',
      fileIndex: 0,
      hunkIndex: 1,
      isReverted: false,
      reason: 'conflict',
    })
    expect(state.reviewHunks[reviewHunkKey('e-1', 0, 1)]).toEqual({
      kind: 'failed',
      reason: 'conflict',
    })
  })

  it('handles teamTree announcements, authState boundaries, uploadedFilesReport, dictation, and pure selectors', () => {
    const runningTree: TeamTreeData = {
      orchestrator: { model: 'muse-spark-1.3', backend: 'modelApi', slot: 'default' },
      roles: [
        {
          id: 'writer',
          name: 'Writer',
          mode: 'acceptEdits',
          toolGroups: ['write'],
          entries: [
            {
              id: 'entry-1',
              provider: 'meta',
              model: 'muse-spark-1.3',
              payKind: 'key',
              caps: [],
              running: 1,
              state: 'ready',
              warnings: [],
              workers: [
                {
                  taskId: 'w-1',
                  brief: 'Build feature',
                  status: 'running',
                },
              ],
            },
          ],
          queued: [],
          unmerged: [],
          interrupted: [],
        },
      ],
    }
    const doneTree: TeamTreeData = {
      ...runningTree,
      roles: [
        {
          ...runningTree.roles[0]!,
          entries: [
            {
              ...runningTree.roles[0]!.entries[0]!,
              running: 0,
              workers: [{ taskId: 'w-1', brief: 'Build feature', status: 'completed' }],
            },
          ],
        },
      ],
    }
    let state = sendHost(signedInState, { type: 'teamTree', tree: runningTree })
    state = sendHost(state, { type: 'teamTree', tree: doneTree })
    expect(state.announcement?.text).toContain('Build feature')
    state = sendHost(state, { type: 'clearTeamTree' })
    expect(state.teamTree).toBeUndefined()

    // uploadedFilesReport generation and account boundary guard.
    const emptyUploads = {
      provider: 'meta',
      isReadOnly: false,
      poolBytes: 1024,
      usedBytes: 0,
      files: [],
    }
    state = sendHost(state, {
      type: 'uploadedFilesReport',
      generation: 2,
      accountId: 'acct-a',
      report: emptyUploads,
    })
    expect(state.uploadedFilesAccountId).toBe('acct-a')
    // Older generation or mismatched account at equal generation is ignored.
    expect(
      sendHost(state, {
        type: 'uploadedFilesReport',
        generation: 1,
        accountId: 'acct-a',
        report: emptyUploads,
      }),
    ).toBe(state)
    expect(
      sendHost(state, {
        type: 'uploadedFilesReport',
        generation: 2,
        accountId: 'acct-b',
        report: emptyUploads,
      }),
    ).toBe(state)

    // authState transient CLI sign-in keeps Model API schedules, while backend switch clears them.
    state = {
      ...state,
      schedules: [
        {
          id: 's1',
          prompt: 'Daily check',
          cadence: { kind: 'cron', expression: '0 9 * * *' },
          nextFireAtMs: 2000,
          fireCount: 0,
        },
      ],
    }
    const transient = sendHost(state, {
      type: 'authState',
      status: 'signingIn',
      backend: 'modelApi',
      methods: [],
    })
    expect(transient.schedules).toHaveLength(1)
    const switched = sendHost(transient, {
      type: 'authState',
      status: 'signedIn',
      backend: 'museCode',
      methods: [],
    })
    expect(switched.schedules).toEqual([])

    // Dictation listening -> idle announcements.
    state = sendHost(state, { type: 'dictationState', status: 'listening' })
    expect(state.announcement?.text).toBe(UI_TEXT.announceListening)
    state = sendHost(state, { type: 'dictationState', status: 'idle' })
    expect(state.announcement?.text).toBe(UI_TEXT.announceStoppedListening)

    // Pure selector coverage: canSend, visibleEditorContext, planReplyIdOf, forkCutBefore, editsAfter, referenceLabel, tool helpers.
    expect(canSend({ ...signedInState, draft: 'hello' })).toBe(true)
    expect(canSend({ ...signedInState, draft: '!' })).toBe(false)
    expect(canSend({ ...signedInState, draft: '!ls' })).toBe(true)
    expect(canSend({ ...initialUiState, draft: '/legal' })).toBe(true)
    expect(canSend({ ...initialUiState, draft: 'hello' })).toBe(false)
    expect(userShellCommandOf('! echo hi')).toBe('echo hi')

    const withEditor: UiState = {
      ...signedInState,
      settings: {
        preferredLocation: 'panel',
        initialPermissionMode: 'manual',
        autosave: true,
        attachOpenFile: true,
        useCtrlEnterToSend: false,
        hideOnboarding: false,
        focusView: false,
        respectGitIgnore: true,
        confidentialWorkspace: false,
        allowDangerouslySkipPermissions: false,
        archiveInactiveSessions: 14,
        modelApiReplyUsage: false,
        schedules: false,
        museCodeAutoReviewer: false,
        'estimator.optimize': 'cost',
      },
      editorContext: { relativePath: 'src/a.ts', startLine: 1, endLine: 5, isEmpty: false },
    }
    expect(visibleEditorContext(withEditor)?.relativePath).toBe('src/a.ts')
    expect(
      visibleEditorContext(act(withEditor, { type: 'editorContextDismissed' })),
    ).toBeUndefined()

    expect(
      referenceLabel({ intent: 'reply', role: 'assistant', text: '   A very long '.repeat(20) }),
    ).toContain(UI_TEXT.referenceReply)
    expect(referenceLabel({ intent: 'question', role: 'assistant', text: 'Why?' })).toBe(
      `${UI_TEXT.referenceQuestion}: Why?`,
    )
    expect(referenceLabel({ intent: 'comment', role: 'assistant', text: 'Note' })).toBe(
      `${UI_TEXT.referenceComment}: Note`,
    )
    expect(toolImageKey('i1', 'a.png')).toBe('i1\na.png')
    expect(isFailedStatus('failed')).toBe(true)
    expect(isFailedStatus('completed')).toBe(false)
    expect(failedOutcomeText('rejected')).toBe(UI_TEXT.toolRejected)
    expect(failedOutcomeText('cancelled')).toBe(UI_TEXT.toolStopped)
    expect(failedOutcomeText('failed')).toBe(UI_TEXT.toolFailed)

    // planReplyIdOf, forkCutBefore, editsAfter, backgroundTasksOf, workflowsOf.
    const planState: UiState = {
      ...signedInState,
      permissionMode: 'plan',
      transcript: [
        {
          kind: 'user',
          id: 'u1',
          seq: 1,
          text: 'Make a plan',
          status: 'sent',
          turnId: 't1',
          isPlanTurn: true,
          attachments: [],
        },
        {
          kind: 'assistant',
          id: 'a1',
          text: '1. Step one',
          isStreaming: false,
        },
        {
          kind: 'tool',
          id: 'e1',
          completedSeq: 3,
          tool: 'edit_file',
          args: '{}',
          status: 'completed',
          output: '',
          isBackground: true,
          patchRef: { id: 'p1', byteLen: 10 },
        },
        {
          kind: 'user',
          id: 'u2',
          seq: 4,
          text: 'Follow up',
          status: 'sent',
          turnId: 't2',
          isPlanTurn: true,
          attachments: [],
        },
        {
          kind: 'assistant',
          id: 'a2',
          text: 'Updated plan',
          isStreaming: false,
        },
      ],
    }
    expect(planReplyIdOf(planState)).toBe('a2')
    expect(planReplyIdOf({ ...planState, permissionMode: 'manual' })).toBeUndefined()
    expect(forkCutBefore(planState.transcript, 'u1')).toEqual({ type: 'fresh' })
    expect(forkCutBefore(planState.transcript, 'u2')).toEqual({
      type: 'afterTurn',
      lastTurnId: 't1',
    })
    expect(forkCutBefore(planState.transcript, 'a1')).toBeUndefined()
    expect(editsAfter(planState, 'u1')).toEqual([{ itemId: 'e1', outputRef: 'p1' }])
    expect(editsAfter(planState, 'missing')).toEqual([])
    const bgTasks = backgroundTasksOf(planState)
    expect(bgTasks).toHaveLength(1)
    expect(isRunningTask(bgTasks[0]!)).toBe(false)
    expect(workflowsOf(planState)).toEqual([])
  })
})
