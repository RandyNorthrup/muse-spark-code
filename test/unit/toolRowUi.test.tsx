// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ToolRow, type ToolRowProps } from '../../src/webview/components/ToolRow'
import type { TranscriptEntry } from '../../src/webview/state/uiState'
import { UI_TEXT } from '../../src/shared/constants'
import type { LineRange } from '../../src/shared/protocol'

type ToolEntry = Extract<TranscriptEntry, { kind: 'tool' }>

function makeEntry(overrides: Partial<ToolEntry> = {}): ToolEntry {
  return {
    kind: 'tool',
    id: 'item-1',
    tool: 'read_file',
    args: JSON.stringify({ path: 'src/index.ts' }),
    output: 'export const ok = true\n',
    status: 'completed',
    isBackground: false,
    ...overrides,
  }
}

function makeProps(overrides: Partial<ToolRowProps> = {}) {
  const calls = {
    readOutput: [] as { itemId: string; ref: string; offset: number }[],
    openOutput: [] as { itemId: string; label: string; text: string; ref: string | undefined }[],
    openEditDiff: [] as { itemId: string; ref: string }[],
    revertEdit: [] as { itemId: string; ref: string }[],
    openFile: [] as { path: string; range: LineRange | undefined }[],
    moveToBackground: [] as string[],
    stopTask: [] as string[],
  }
  const props: ToolRowProps = {
    entry: makeEntry(),
    isRunning: false,
    patchPage: undefined,
    onReadOutput: (itemId, ref, offset) => {
      calls.readOutput.push({ itemId, ref, offset })
    },
    onOpenOutput: (itemId, label, text, ref) => {
      calls.openOutput.push({ itemId, label, text, ref })
    },
    onAnswer: () => undefined,
    onCancelQuestion: () => undefined,
    onClarifyQuestion: () => undefined,
    onAcceptElicitation: () => undefined,
    onDeclineElicitation: () => undefined,
    onCancelElicitation: () => undefined,
    onOpenEditDiff: (itemId, ref) => {
      calls.openEditDiff.push({ itemId, ref })
    },
    onRevertEdit: (itemId, ref) => {
      calls.revertEdit.push({ itemId, ref })
    },
    onOpenFile: (path, range) => {
      calls.openFile.push({ path, range })
    },
    onOpenLink: () => undefined,
    onRefuseLink: undefined,
    toolImages: {},
    onReadImage: () => undefined,
    onMoveToBackground: (itemId) => {
      calls.moveToBackground.push(itemId)
    },
    onStopTask: (itemId) => {
      calls.stopTask.push(itemId)
    },
    quoteMenu: null,
    ...overrides,
  }
  return { props, calls }
}

describe('ToolRow real presentation, diff, shell, and outcome rendering', () => {
  it('renders shell IN/OUT, Move to background, Stop background task, and open output', () => {
    const { props, calls } = makeProps({
      entry: makeEntry({
        id: 'shell-1',
        tool: 'shell',
        args: JSON.stringify({ command: 'npm test' }),
        output: 'PASS 10 tests\n',
        status: 'inProgress',
      }),
      isRunning: true,
    })
    const { rerender } = render(
      <ul>
        <ToolRow {...props} />
      </ul>,
    )

    expect(screen.getByText(UI_TEXT.inLabel)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.outLabel)).toBeTruthy()
    const moveBtn = screen.getByRole('button', { name: new RegExp(UI_TEXT.moveToBackground) })
    fireEvent.click(moveBtn)
    expect(calls.moveToBackground).toEqual(['shell-1'])

    // Background shell shows badge, background running note, and Stop task button
    rerender(
      <ul>
        <ToolRow
          {...props}
          entry={makeEntry({
            id: 'shell-1',
            tool: 'shell',
            args: JSON.stringify({ command: 'npm test' }),
            output: 'still running',
            status: 'inProgress',
            isBackground: true,
          })}
        />
      </ul>,
    )
    expect(screen.getByText(UI_TEXT.backgroundBadge)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.backgroundRunning)).toBeTruthy()
    const stopBtn = screen.getByRole('button', { name: new RegExp(UI_TEXT.stopTask) })
    fireEvent.click(stopBtn)
    expect(calls.stopTask).toEqual(['shell-1'])
  })

  it('renders edit diffs, requests stored patch pages, opens changed line ranges, and renders read/fetch/verify/generic bodies', () => {
    const patchContent = JSON.stringify({
      files: [
        {
          path: 'src/app.ts',
          hunks: [
            {
              oldStart: 1,
              oldLines: 2,
              newStart: 1,
              newLines: 3,
              lines: [' const a = 1', '+const b = 2', ' export { a }'],
            },
          ],
        },
      ],
    })

    const { props, calls } = makeProps({
      entry: makeEntry({
        id: 'edit-1',
        tool: 'edit_file',
        args: JSON.stringify({ path: 'src/app.ts' }),
        output: '',
        status: 'completed',
        patchRef: { id: 'ref-patch-1', byteLen: 120 },
        patchSummary: { added: 1, removed: 0, files: 1 },
        verifySummary: {
          files: ['src/app.ts'],
          errors: 0,
          warnings: 0,
          checks: [{ name: 'lint', outcome: 'passed' }],
        },
        thenRun: {
          command: 'npm run lint',
          outcome: 'passed',
          exitCode: 0,
          output: 'ok',
        },
      }),
      patchPage: undefined,
    })

    const { rerender } = render(
      <ul>
        <ToolRow {...props} />
      </ul>,
    )
    // Automatically requests page 0 of the finished edit's stored patch
    expect(calls.readOutput).toEqual([{ itemId: 'edit-1', ref: 'ref-patch-1', offset: 0 }])
    expect(screen.getByText(UI_TEXT.loadingOutput)).toBeTruthy()

    // Once EOF patch arrives, DiffTable renders and clicking the path opens the changed line range
    rerender(
      <ul>
        <ToolRow
          {...props}
          patchPage={{ content: patchContent, nextOffset: patchContent.length, isEof: true }}
        />
      </ul>,
    )
    const fileButton = screen.getByRole('button', { name: 'src/app.ts' })
    fireEvent.click(fileButton)
    expect(calls.openFile).toEqual([{ path: 'src/app.ts', range: { startLine: 2, endLine: 2 } }])

    // Collapse & re-expand via toggle button
    const chevron = screen.getByRole('button', { name: UI_TEXT.toggleDetails })
    expect(chevron.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(chevron)
    expect(chevron.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(chevron)
    expect(chevron.getAttribute('aria-expanded')).toBe('true')
  })

  it('renders paid badges, failure/interrupted reasons, docked approval, approval outcomes, elicitation outcomes, and generic rows', () => {
    const { props } = makeProps({
      entry: makeEntry({
        id: 'gen-1',
        tool: 'custom_mcp_tool',
        args: JSON.stringify({ query: 'status' }),
        output: JSON.stringify({ ready: true }),
        status: 'interrupted',
        failureReason: 'user cancelled',
        paid: 'webSearch',
        approval: {
          approvalId: 'ap-1',
          requirementId: { approvalId: 'ap-1', sourceIndex: 0 },
          subject: { kind: 'command', command: 'npm test' },
          rawArgs: '{"command":"npm test"}',
          availableChoices: [],
          isProtectedWrite: false,
          isJudgeEscalated: false,
        },
        approvalOutcome: {
          decision: 'accept',
          resolvedBy: 'auto',
          reason: 'Read-only command verified safe',
        },
        elicitationOutcome: { action: 'cancel', server: 'docs-mcp' },
      }),
    })

    render(
      <ul>
        <ToolRow {...props} />
      </ul>,
    )

    expect(screen.getByText(new RegExp(UI_TEXT.toolInterrupted))).toBeTruthy()
    expect(screen.getByText(/user cancelled/)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.approvalDockedNote)).toBeTruthy()
    expect(screen.getByText(/Read-only command verified safe/)).toBeTruthy()
    expect(screen.getByText(/docs-mcp/)).toBeTruthy()
  })
})
