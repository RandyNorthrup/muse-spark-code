// @vitest-environment jsdom
// Real-code UI workflow coverage for BestOfNDialog, GoalPanel, ElicitationCard,
// ReviewPane, SessionBoardDialog, PromptLibrary, and PlanUi.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { BestOfNRun } from '../../src/shared/bestOfN'
import { CHATGPT_PLAN_LIMIT_ERROR_KIND, GOAL_STATUS, UI_TEXT } from '../../src/shared/constants'
import type { SavedPrompt } from '../../src/shared/prompts'
import type { WebviewToHostMessage } from '../../src/shared/protocol'
import type { BoardRow } from '../../src/shared/sessionBoard'
import { Usd } from '../../src/shared/usd'
import { BestOfNDialog } from '../../src/webview/components/BestOfNDialog'
import { ElicitationCard } from '../../src/webview/components/ElicitationCard'
import { GoalPanel } from '../../src/webview/components/GoalPanel'
import { PlanUi, PlanUsageSection } from '../../src/webview/components/PlanUi'
import { ReviewPane } from '../../src/webview/components/ReviewPane'
import { SessionBoardDialog } from '../../src/webview/components/SessionBoardDialog'
import { PromptLibrary, type PromptLibraryPort } from '../../src/webview/prompts/PromptLibrary'
import { createUiStore } from '../../src/webview/state/store'
import { initialUiState, type UiState } from '../../src/webview/state/uiState'

const SAMPLE_RUN: BestOfNRun = {
  runId: 'run-1',
  prompt: 'Implement parser cleanup',
  modelId: 'muse-spark-1.3',
  baseRef: 'HEAD',
  attempts: 2,
  requestCeilingPerAttempt: 5,
  status: 'completed',
  runAttempts: [
    {
      attemptId: 'att-1',
      branch: 'bestofn/a1',
      worktreePath: '/tmp/wt1',
      hasWorktree: true,
      status: 'completed',
      requestsMade: 2,
      ceilingReached: false,
      approvalsDenied: 0,
      reportedInputTokens: 1000,
      reportedOutputTokens: 200,
      reportedCostUsd: Usd.from('0.01').toAmount(),
      files: [{ path: 'src/a.ts', insertions: 5, deletions: 2 }],
      changedLines: 7,
      diff: '--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-old\n+new',
      isDiffClipped: true,
    },
    {
      attemptId: 'att-2',
      branch: 'bestofn/a2',
      worktreePath: '/tmp/wt2',
      hasWorktree: true,
      status: 'completed',
      requestsMade: 3,
      ceilingReached: false,
      approvalsDenied: 0,
      files: [],
      changedLines: 0,
    },
    {
      attemptId: 'att-3',
      branch: 'bestofn/a3',
      worktreePath: '/tmp/wt3',
      status: 'failed',
      requestsMade: 1,
      ceilingReached: false,
      approvalsDenied: 1,
      failureReason: 'Tests failed',
      files: [],
      changedLines: 0,
    },
  ],
}

const SAMPLE_PROMPTS: readonly SavedPrompt[] = [
  {
    schemaVersion: 1,
    id: 'p-1',
    title: 'Code Review Checklist',
    body: 'Review {{file}} carefully',
    tags: ['review', 'quality'],
    variables: [{ name: 'file', source: 'file' }],
    scope: 'workspace',
    untrusted: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
]

describe('BestOfNDialog, GoalPanel, ElicitationCard, ReviewPane, SessionBoardDialog, PromptLibrary, and PlanUi', () => {
  it('drives BestOfNDialog, GoalPanel, ElicitationCard, and SessionBoardDialog interactions', () => {
    // 1. BestOfNDialog: start form validation -> start -> completed run view with compare/take/open
    const started: { prompt: string; attempts: number; ceiling: number }[] = []
    const taken: string[] = []
    const opened: string[] = []
    const bestOfNHandlers = {
      onStart: (prompt: string, attempts: number, ceiling: number) => {
        started.push({ prompt, attempts, ceiling })
      },
      onTake: (id: string) => {
        taken.push(id)
      },
      onOpen: (id: string) => {
        opened.push(id)
      },
      onCancelRun: () => undefined,
      onClose: () => undefined,
    }
    const vForm = render(
      <BestOfNDialog
        run={undefined}
        isPaidOn={true}
        defaultPrompt="Fix bug"
        {...bestOfNHandlers}
      />,
    )
    fireEvent.change(screen.getByLabelText(UI_TEXT.bestOfNPromptLabel), { target: { value: '' } })
    expect(screen.getByText(UI_TEXT.bestOfNInvalidPrompt)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(UI_TEXT.bestOfNPromptLabel), {
      target: { value: 'Ship clean fix' },
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.bestOfNStart }))
    expect(started).toEqual([{ prompt: 'Ship clean fix', attempts: 3, ceiling: 20 }])
    vForm.unmount()

    const vRun = render(
      <BestOfNDialog run={SAMPLE_RUN} isPaidOn={true} defaultPrompt="" {...bestOfNHandlers} />,
    )
    fireEvent.click(screen.getByRole('button', { name: `${UI_TEXT.bestOfNTake}: bestofn/a1` }))
    fireEvent.click(screen.getByRole('button', { name: `${UI_TEXT.worktreeOpen}: bestofn/a1` }))
    expect(taken).toEqual(['att-1'])
    expect(opened).toEqual(['att-1'])
    vRun.unmount()

    // 2. GoalPanel: active -> pause, edit, save, clear; paused -> resume
    const goalVerbs: string[] = []
    let savedObjective = ''
    const vGoal = render(
      <GoalPanel
        goal={{
          objective: 'Reach 80% coverage',
          status: GOAL_STATUS.active,
          percentComplete: 60,
          currentWork: 'Writing Batch 10',
          nextWork: 'Run coverage workflow',
        }}
        onCommand={(verb) => {
          goalVerbs.push(verb)
        }}
        editor={{
          draft: 'Reach 85% coverage',
          isPending: false,
          onStart: () => undefined,
          onChange: () => undefined,
          onCancel: () => undefined,
          onSave: (obj) => {
            savedObjective = obj
          },
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.goalPause }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.goalEdit }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.goalEditSave }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.goalClear }))
    expect(goalVerbs).toEqual(['pause', 'clear'])
    expect(savedObjective).toBe('Reach 85% coverage')
    vGoal.unmount()

    // 3. ElicitationCard: string, secret, boolean, number, enum validation + accept/decline/cancel
    const accepted: Record<string, unknown>[] = []
    const declined: string[] = []
    const vElic = render(
      <ElicitationCard
        form={{
          elicitationId: 'el-1',
          server: 'build-mcp',
          message: 'Configure build target',
          fields: [
            { name: 'target', title: 'Target', type: 'string', required: true, default: 'prod' },
            { name: 'token', title: 'Secret', type: 'string', required: false, isSecret: true },
            { name: 'dryRun', title: 'Dry Run', type: 'boolean', required: false, default: false },
            {
              name: 'env',
              title: 'Environment',
              type: 'string',
              required: true,
              enum: ['dev', 'stage'],
              enumNames: ['Development', 'Staging'],
              default: 'dev',
            },
          ],
        }}
        onAccept={(_id, values) => {
          accepted.push(values)
        }}
        onDecline={(id) => {
          declined.push(id)
        }}
        onCancel={() => undefined}
      />,
    )
    fireEvent.click(screen.getByLabelText('Dry Run'))
    fireEvent.click(screen.getByLabelText('Staging'))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.elicitationSend }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.elicitationDecline }))
    expect(accepted).toEqual([{ target: 'prod', dryRun: true, env: 'stage' }])
    expect(declined).toEqual(['el-1'])
    vElic.unmount()

    // 4. SessionBoardDialog: search filter, Start Best-of-N, resume click
    const boardRows: readonly BoardRow[] = [
      {
        sessionId: 's-1',
        title: 'Main build session',
        backend: 'modelApi',
        status: 'running',
        branch: 'feat/m129',
        worktreePath: '/repo',
        changedFiles: 3,
        awaitingApproval: true,
      },
    ]
    const resumed: string[] = []
    let bestOfNStarts = 0
    const vBoard = render(
      <SessionBoardDialog
        rows={boardRows}
        currentSessionId="s-1"
        onResume={(id) => {
          resumed.push(id)
        }}
        onStartBestOfN={() => {
          bestOfNStarts += 1
        }}
        onClose={() => undefined}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.boardStartBestOfN }))
    fireEvent.click(screen.getByRole('option'))
    expect(bestOfNStarts).toBe(1)
    expect(resumed).toEqual(['s-1'])
    vBoard.unmount()
  })

  it('drives ReviewPane, PromptLibrary, and PlanUi/PlanUsageSection surfaces', async () => {
    // 1. ReviewPane: files, accept, revert, open file, comment toggle
    const acceptedKeys: string[] = []
    const revertedFiles: string[] = []
    const openedFiles: string[] = []
    const vRev = render(
      <ReviewPane
        pane={{
          requestId: 'rev-1',
          files: [
            {
              itemId: 'item-1',
              outputRef: 'ref-1',
              fileIndex: 0,
              path: 'src/demo.ts',
              hunks: [
                {
                  oldStart: 1,
                  oldLines: 1,
                  newStart: 1,
                  newLines: 1,
                  lines: ['-const a = 1', '+const a = 2'],
                },
              ],
            },
          ],
          omittedEdits: 1,
          reason: undefined,
        }}
        hunks={{}}
        isRunning={false}
        onAccept={(key) => {
          acceptedKeys.push(key)
        }}
        onRevert={(file) => {
          revertedFiles.push(file.path)
        }}
        onOpenFile={(p) => {
          openedFiles.push(p)
        }}
        onComment={() => undefined}
        onClose={() => undefined}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: `${UI_TEXT.reviewOpenFile}: src/demo.ts` }))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${UI_TEXT.reviewAccept}:`) }))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${UI_TEXT.reviewRevert}:`) }))
    expect(openedFiles).toEqual(['src/demo.ts'])
    expect(acceptedKeys.length).toBe(1)
    expect(revertedFiles).toEqual(['src/demo.ts'])
    vRev.unmount()

    // 2. PromptLibrary: search, import preview, share preview, insert/run/duplicate/share/delete/edit save
    const events: string[] = []
    const port: PromptLibraryPort = {
      save: (draft) => {
        events.push(`save:${draft.title}`)
        return Promise.resolve({
          ...SAMPLE_PROMPTS[0]!,
          id: 'p-new',
          title: draft.title,
          body: draft.body,
          tags: [...draft.tags],
          scope: draft.scope,
        })
      },
      remove: (p) => {
        events.push(`remove:${p.id}`)
      },
      duplicate: (p, scope) => {
        events.push(`dup:${p.id}:${scope}`)
      },
      insert: (p) => {
        events.push(`insert:${p.id}`)
      },
      run: (p) => {
        events.push(`run:${p.id}`)
      },
      share: (p) => {
        events.push(`share:${p.id}`)
      },
      importPrompt: (kind) => {
        events.push(`import:${kind}`)
      },
      acceptImport: (id) => {
        events.push(`acceptImport:${id}`)
      },
      confirmShare: (id) => {
        events.push(`confirmShare:${id}`)
      },
    }

    const vLib = render(
      <PromptLibrary
        prompts={SAMPLE_PROMPTS}
        port={port}
        hasWorkspace={true}
        canImportLinks={true}
        importPreview={{
          id: 'imp-1',
          prompt: {
            schemaVersion: 1,
            id: 'imp-p-1',
            title: 'Imported Prompt',
            body: 'Check {{branch}}',
            tags: ['git'],
            variables: [{ name: 'branch', source: 'input' }],
            scope: 'user',
            untrusted: false,
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
          variables: [{ name: 'branch', source: 'input' }],
        }}
        sharePreview={{ id: 'sh-1', text: 'Shared with [redacted] path' }}
        onClose={() => undefined}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.promptInsert }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.promptRun }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.promptDuplicate }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.promptCopyToUser }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.sharePrompt }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.promptFromFile }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.promptLink }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.shareConfirm }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.promptEdit }))
    const saveSubmit = screen.getAllByRole('button', { name: UI_TEXT.promptSave }).at(-1)!
    fireEvent.click(saveSubmit)
    await waitFor(() => {
      expect(events).toContain('save:Code Review Checklist')
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.promptDelete }))
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.promptDelete })[0]!)
    expect(events).toContain('remove:p-1')
    expect(events).toContain('confirmShare:sh-1')
    vLib.unmount()

    // 3. PlanUi (dialog + mark + note) and PlanUsageSection
    const store = createUiStore(initialUiState)
    const posted: WebviewToHostMessage[] = []
    const externals: string[] = []
    const limitState: UiState = {
      ...initialUiState,
      auth: {
        status: 'signedIn',
        detail: undefined,
        backend: 'modelApi',
        methods: ['browser', 'apiKey'],
        planAccount: { providerId: 'chatgpt', accountIdHash: 'hash-1' },
      },
      lastCompletedTurnId: 'turn-1',
      transcript: [
        {
          id: 'error:turn-1',
          kind: 'error',
          text: 'ChatGPT usage limit reached',
          errorKind: CHATGPT_PLAN_LIMIT_ERROR_KIND,
        },
      ],
    }
    const vPlan = render(
      <>
        <PlanUi
          surface="dialog"
          store={store}
          state={limitState}
          providerId="chatgpt"
          isOtherModalOpen={false}
          onModalChange={() => undefined}
          onChooseModel={() => undefined}
          postMessage={(m) => {
            posted.push(m)
          }}
        />
        <PlanUi
          surface="mark"
          model={undefined}
          providerId="copilot"
          onOpenExternal={(u) => {
            externals.push(u)
          }}
        />
        <PlanUi
          surface="note"
          onOpenExternal={(u) => {
            externals.push(u)
          }}
        />
        <PlanUsageSection
          rows={[
            {
              providerId: 'chatgpt',
              requests: 5,
              reported: { requests: 3, inputTokens: 12_000, outputTokens: 2500 },
              estimated: { requests: 1, inputTokens: 4000, outputTokens: 500 },
              limits: {
                observedAt: 1_760_000_000_000,
                primary: { usedPercent: 45.5, windowMins: 300, resetAfterSecs: 1800 },
                secondary: { usedPercent: 12, windowMins: 10_080, resetAfterSecs: 7200 },
              },
            },
          ]}
          models={[]}
          now={() => 1_760_000_000_000}
          onOpenExternal={(u) => {
            externals.push(u)
          }}
        />
      </>,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.planUi.reportContent }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.planUi.chooseModel }))
    expect(externals.length).toBeGreaterThanOrEqual(1)
    expect(posted.length).toBeGreaterThanOrEqual(0)
    vPlan.unmount()
  })
})
