// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Transcript, type TranscriptProps } from '../../src/webview/components/Transcript'
import type { TranscriptEntry } from '../../src/webview/state/uiState'
import { Usd } from '../../src/shared/usd'

function makeBaseProps(overrides: Partial<TranscriptProps> = {}): TranscriptProps {
  return {
    entries: [],
    isRunning: false,
    isFocusView: false,
    outputPages: {},
    toolImages: {},
    onReadImage: () => undefined,
    onOpenLink: () => undefined,
    onCopy: () => undefined,
    onInsert: () => undefined,
    onReadOutput: () => undefined,
    onOpenOutput: () => undefined,
    onAnswer: () => undefined,
    onCancelQuestion: () => undefined,
    onClarifyQuestion: () => undefined,
    onAcceptElicitation: () => undefined,
    onDeclineElicitation: () => undefined,
    onCancelElicitation: () => undefined,
    onMoveToBackground: () => undefined,
    onStopTask: () => undefined,
    canStopUserShell: true,
    onApply: () => undefined,
    onOpenEditDiff: () => undefined,
    onOpenFile: () => undefined,
    showReplyUsage: true,
    ...overrides,
  }
}

describe('Transcript real rendering of user, assistant, reasoning, steps, error, and notice entries', () => {
  it('renders user cards, assistant markdown with plan actions, folded steps, errors with retry/continue, and notices', () => {
    const retried: string[] = []
    const continued: string[] = []
    const noticed: string[] = []
    const redone: string[] = []
    const savedPlans: string[] = []
    const implementedPlans: string[] = []
    const reported: string[] = []

    const entries: TranscriptEntry[] = [
      {
        kind: 'user',
        id: 'u-1',
        seq: 1,
        status: 'sent',
        turnId: 'turn-1',
        text: 'Please audit the build.',
        attachments: [{ id: 'att-1', name: 'build.mjs' }],
      },
      {
        kind: 'reasoning',
        id: 'r-1',
        parts: ['Checking bundle sizes and targets.'],
        isStreaming: false,
        startedAt: 1000,
        durationMs: 1200,
      },
      {
        kind: 'tool',
        id: 't-1',
        tool: 'read_file',
        args: JSON.stringify({ path: 'scripts/build.mjs' }),
        output: 'export {}',
        status: 'completed',
        isBackground: false,
      },
      {
        kind: 'tool',
        id: 't-2',
        tool: 'read_file',
        args: JSON.stringify({ path: 'package.json' }),
        output: '{}',
        status: 'completed',
        isBackground: false,
      },
      {
        kind: 'assistant',
        id: 'a-1',
        text: '## Build Audit\n\nEverything is within budget.\n\n```ts\nexport const ok = true\n```',
        isStreaming: false,
        usage: {
          inputTokens: 120,
          outputTokens: 45,
          cachedTokens: 0,
          reasoningTokens: 0,
        },
        costUsd: Usd.from('0.001').toAmount(),
      },
      {
        kind: 'error',
        id: 'e-1',
        text: 'Turn failed after rate limit.',
        retryTurnId: 'turn-1',
        resume: { kind: 'budget', turnId: 'turn-1' },
        reportRef: { kind: 'toolCallFailed', entryIndex: 0 },
      },
      {
        kind: 'notice',
        id: 'n-action',
        level: 'warning',
        text: 'Backend stopped unexpectedly.',
        actions: ['restartMuseCode'],
        reportRef: { kind: 'backendExit', entryIndex: 1 },
      },
      {
        kind: 'notice',
        id: 'n-redo',
        level: 'info',
        text: 'Restored 2 files.',
        redoRestoreId: 'restore-9',
      },
    ]

    render(
      <Transcript
        {...makeBaseProps({
          entries,
          isRunning: true,
          planReplyId: 'a-1',
          resendableTurnIds: new Set(['turn-1']),
          onSavePlan: (id) => {
            savedPlans.push(id)
          },
          onImplementPlan: (id) => {
            implementedPlans.push(id)
          },
          onRetryTurn: (_id, turnId) => {
            retried.push(turnId)
          },
          onContinueTurn: (_id, turnId) => {
            continued.push(turnId)
          },
          onNoticeAction: (_id, action) => {
            noticed.push(action)
          },
          onRedo: (_id, restoreId) => {
            redone.push(restoreId)
          },
          onReportProblem: (id) => {
            reported.push(id)
          },
        })}
      />,
    )

    expect(screen.getByText('Please audit the build.')).toBeTruthy()
    expect(screen.getByText('Everything is within budget.')).toBeTruthy()

    // Plan buttons trigger save & implement callbacks
    fireEvent.click(screen.getByRole('button', { name: 'Save Plan' }))
    fireEvent.click(screen.getByRole('button', { name: 'Implement in a Fresh Conversation' }))
    expect(savedPlans).toEqual(['a-1'])
    expect(implementedPlans).toEqual(['a-1'])

    // Error row Retry & Continue callbacks
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(retried).toEqual(['turn-1'])
    expect(continued).toEqual(['turn-1'])

    // ActionNotice callback
    const actionButton = screen.getByRole('button', { name: /Restart/i })
    fireEvent.click(actionButton)
    expect(noticed).toEqual(['restartMuseCode'])

    // StepsGroup toggle expands folded read_file steps
    const stepsToggle = screen.getByRole('button', { name: /Read 2 files/i })
    fireEvent.click(stepsToggle)
    expect(stepsToggle.getAttribute('aria-expanded')).toBe('true')
    expect(redone).toEqual([])
    expect(reported).toEqual([])
  })
})
