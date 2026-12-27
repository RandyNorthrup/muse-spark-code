// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { TeamTree, type TeamTreeActions } from '../../src/webview/components/TeamTree'
import { UI_TEXT } from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'
import type { TeamTreeData } from '../../src/shared/teamView'

afterEach(() => {
  cleanup()
})

function firstOf(items: HTMLElement[]): HTMLElement {
  const head = items[0]
  if (head === undefined) throw new Error('expected element')
  return head
}

function buildSampleTree(): TeamTreeData {
  return {
    orchestrator: {
      model: 'muse-ember-1.1',
      backend: 'modelApi',
      slot: 'default',
    },
    spentUsdToday: Usd.from(1.25).toAmount(),
    budgetUsdToday: Usd.from(10).toAmount(),
    roles: [
      {
        id: 'implementer',
        name: 'Implementer',
        summary: 'Writes code on its own branch',
        mode: 'own-branch',
        toolGroups: ['read', 'write', 'shell'],
        entries: [
          {
            id: 'entry-meta-1',
            provider: 'meta',
            model: 'muse-ember-1.1',
            payKind: 'key',
            caps: [
              { label: 'Daily tasks', used: 2, amount: 10, estimated: false },
              { label: 'Tokens', used: 5400, estimated: true },
            ],
            running: 1,
            concurrentMax: 2,
            headroom: 'ample',
            state: 'ready',
            warnings: ['Approaching soft daily token threshold'],
            workers: [
              {
                taskId: 'w-running',
                brief: 'Build parser module',
                branch: 'agents/implementer/w-running',
                status: 'running',
                elapsedMs: 12_500,
                inputTokens: 1200,
                outputTokens: 300,
                costUsd: Usd.from(0.02).toAmount(),
                estimated: true,
              },
              {
                taskId: 'w-finished',
                brief: 'Add unit checks',
                branch: 'agents/implementer/w-finished',
                status: 'done',
                elapsedMs: 45_000,
                inputTokens: 2000,
                outputTokens: 800,
                costUsd: Usd.from(0.05).toAmount(),
              },
            ],
          },
          {
            id: 'entry-backup',
            provider: 'openai',
            payKind: 'subscription',
            caps: [],
            running: 0,
            state: 'limited',
            stateDetail: 'Cooldown 5m',
            warnings: [],
            workers: [],
          },
        ],
        queued: [
          {
            taskId: 'w-queued',
            brief: 'Queued docs cleanup',
            status: 'queued',
          },
        ],
        unmerged: [
          {
            taskId: 'w-unmerged',
            brief: 'Unmerged refactor',
            branch: 'agents/implementer/w-unmerged',
            status: 'done',
          },
        ],
        interrupted: [
          {
            taskId: 'w-interrupted',
            brief: 'Interrupted benchmark',
            status: 'interrupted',
          },
        ],
      },
      {
        id: 'reviewer',
        name: 'Reviewer',
        mode: 'read-only',
        toolGroups: ['read'],
        entries: [],
        queued: [],
        unmerged: [],
        interrupted: [],
      },
    ],
  }
}

describe('TeamTree WAI-ARIA tree, keyboard navigation, and action callbacks', () => {
  it('renders orchestrator, roles, entries, caps, groups, and invokes all action callbacks including MoveToTask', () => {
    const calls: string[] = []
    const actions: TeamTreeActions = {
      onOpenTranscript: (id) => {
        calls.push(`transcript:${id}`)
      },
      onStopTask: (id) => {
        calls.push(`stop:${id}`)
      },
      onMoveTask: (taskId, roleId) => {
        calls.push(`move:${taskId}->${roleId}`)
      },
      onReviewDiff: (id) => {
        calls.push(`diff:${id}`)
      },
      onDecideMerge: (id, decision) => {
        calls.push(`merge:${id}:${decision}`)
      },
      onEditRole: (roleId) => {
        calls.push(`editRole:${roleId}`)
      },
      onResetEntry: (entryId) => {
        calls.push(`reset:${entryId}`)
      },
      onStopAll: () => {
        calls.push('stopAll')
      },
    }

    render(<TeamTree tree={buildSampleTree()} actions={actions} />)

    const tree = screen.getByRole('tree', { name: UI_TEXT.teamTreeLabel })
    expect(tree).toBeTruthy()
    expect(screen.getAllByRole('treeitem').length).toBeGreaterThanOrEqual(10)
    expect(screen.getByText(/Approaching soft daily token threshold/)).toBeTruthy()
    expect(screen.getAllByText(UI_TEXT.teamEstimated).length).toBeGreaterThanOrEqual(2)

    // Root, role, and entry actions.
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.teamStopAll }))
    fireEvent.click(firstOf(screen.getAllByRole('button', { name: UI_TEXT.teamEditRole })))
    fireEvent.click(firstOf(screen.getAllByRole('button', { name: UI_TEXT.teamResetEntry })))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.agentStop }))
    fireEvent.click(firstOf(screen.getAllByRole('button', { name: UI_TEXT.teamOpenTranscript })))
    fireEvent.click(firstOf(screen.getAllByRole('button', { name: UI_TEXT.teamReviewDiff })))
    fireEvent.click(firstOf(screen.getAllByRole('button', { name: UI_TEXT.teamMergeAction })))
    fireEvent.click(firstOf(screen.getAllByRole('button', { name: UI_TEXT.teamDiscardAction })))

    // Queued worker Move to... opens sibling role choices, cancels, then moves.
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.teamMoveTask }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.questionCancel }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.teamMoveTask }))
    fireEvent.click(screen.getByRole('button', { name: /Reviewer/ }))

    expect(calls).toEqual([
      'stopAll',
      'editRole:implementer',
      'reset:entry-meta-1',
      'stop:w-running',
      'transcript:w-running',
      'diff:w-running',
      'merge:w-finished:merge',
      'merge:w-finished:discard',
      'move:w-queued->reviewer',
    ])
  })

  it('supports keyboard navigation, expand/collapse, button roving focus, type-ahead, and read-only rendering', () => {
    const actions: TeamTreeActions = {
      labels: {
        transcript: 'Open log',
        diff: 'Inspect diff',
        editRole: 'Configure role',
        stopAll: 'Halt team',
      },
      onOpenTranscript: () => {
        // Observed.
      },
      onStopTask: () => {
        // Observed.
      },
      onMoveTask: () => {
        // Observed.
      },
      onReviewDiff: () => {
        // Observed.
      },
      onDecideMerge: () => {
        // Observed.
      },
      onEditRole: () => {
        // Observed.
      },
      onResetEntry: () => {
        // Observed.
      },
      onStopAll: () => {
        // Observed.
      },
    }

    const { rerender } = render(<TeamTree tree={buildSampleTree()} actions={actions} />)
    const items = screen.getAllByRole('treeitem')
    const rootItem = items[0]
    if (rootItem === undefined) throw new Error('expected root treeitem')
    rootItem.focus()
    expect(document.activeElement).toBe(rootItem)

    // ArrowDown moves to first role, End jumps to last, Home returns to root.
    fireEvent.keyDown(rootItem, { key: 'ArrowDown' })
    const roleItem = screen.getAllByRole('treeitem')[1]
    if (roleItem === undefined) throw new Error('expected role treeitem')
    expect(document.activeElement).toBe(roleItem)

    fireEvent.keyDown(roleItem, { key: 'End' })
    const lastItem = screen.getAllByRole('treeitem').at(-1)
    if (lastItem === undefined) throw new Error('expected last treeitem')
    expect(document.activeElement).toBe(lastItem)

    fireEvent.keyDown(lastItem, { key: 'Home' })
    expect(document.activeElement).toBe(rootItem)

    // ArrowLeft collapses root; ArrowRight re-expands root, then ArrowRight moves to first child.
    fireEvent.keyDown(rootItem, { key: 'ArrowLeft' })
    expect(screen.getAllByRole('treeitem')).toHaveLength(1)
    fireEvent.keyDown(rootItem, { key: 'ArrowRight' })
    expect(screen.getAllByRole('treeitem').length).toBeGreaterThan(1)
    fireEvent.keyDown(rootItem, { key: 'ArrowRight' })
    const currentItem = screen.getAllByRole('treeitem')[1]
    if (currentItem === undefined) throw new Error('expected focused role item')
    expect(document.activeElement).toBe(currentItem)

    // F2 enters row actions; ArrowRight/ArrowLeft cycle buttons; Escape returns focus to treeitem.
    fireEvent.keyDown(currentItem, { key: 'F2' })
    const activeButton = document.activeElement
    expect(activeButton?.tagName).toBe('BUTTON')
    if (activeButton !== null) {
      fireEvent.keyDown(activeButton, { key: 'ArrowRight' })
      fireEvent.keyDown(activeButton, { key: 'ArrowLeft' })
      fireEvent.keyDown(activeButton, { key: 'Escape' })
    }
    expect(document.activeElement).toBe(currentItem)

    // ArrowUp goes back to root; type-ahead 'r' jumps to Reviewer.
    fireEvent.keyDown(currentItem, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(rootItem)
    fireEvent.keyDown(rootItem, { key: 'r' })
    expect(
      document.activeElement instanceof HTMLElement ? document.activeElement.textContent : '',
    ).toContain('Reviewer')

    // Read-only mode (override slot, no actions) omits all action buttons.
    const readOnlyTree: TeamTreeData = {
      ...buildSampleTree(),
      orchestrator: { model: 'gpt-5.4', backend: 'modelApi', slot: 'override' },
    }
    rerender(<TeamTree tree={readOnlyTree} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })
})
