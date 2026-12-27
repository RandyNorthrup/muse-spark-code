// @vitest-environment jsdom
// Real jsdom React interaction coverage of src/webview/desktop/panel/BottomPanel.tsx
// (BottomPanel, FooterPanelStrip, ExitConfirmDialog) along with ProblemsView and OutputView.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { UI_TEXT } from '../../src/shared/constants'
import {
  BottomPanel,
  ExitConfirmDialog,
  FooterPanelStrip,
  type BottomPanelActions,
  type BottomPanelState,
  type BottomPanelTab,
} from '../../src/webview/desktop/panel/BottomPanel'

afterEach(() => {
  cleanup()
})

const PERSON_TAB: BottomPanelTab = {
  id: 'term-1',
  title: 'zsh',
  slot: 'dock',
  source: 'person',
  exitCode: undefined,
}

const AGENT_TAB: BottomPanelTab = {
  id: 'term-2',
  title: 'agent',
  slot: 'dock',
  source: 'agent',
  agent: { label: 'QA', runId: 'run-1', command: 'npm test' },
  exitCode: 0,
}

const WINDOW_TAB: BottomPanelTab = {
  id: 'term-3',
  title: 'floating-sh',
  slot: 'window',
  source: 'person',
  exitCode: undefined,
}

const FOOTER_TAB: BottomPanelTab = {
  id: 'term-4',
  title: 'foot-sh',
  slot: 'footer',
  source: 'person',
  exitCode: 1,
}

function makeState(overrides: Partial<BottomPanelState> = {}): BottomPanelState {
  return {
    tabs: [PERSON_TAB, AGENT_TAB, WINDOW_TAB, FOOTER_TAB],
    activeTerminalId: 'term-1',
    activePaneId: 'term-1',
    splits: null,
    placement: 'docked',
    panelView: 'terminal',
    terminalHeightPx: 260,
    panelPinned: true,
    floatingOnTop: false,
    floatingBounds: { x: 40, y: 40, widthPx: 500, heightPx: 300 },
    problems: [
      {
        path: 'src/a.ts',
        severity: 'error',
        line: 12,
        column: 3,
        message: 'Type mismatch',
        source: 'ts',
      },
      {
        path: 'src/b.ts',
        severity: 'warning',
        line: 4,
        column: 1,
        message: 'Unused variable',
      },
    ],
    output: {
      channels: [
        { channel: 'Extension', text: 'Started ok\n', truncatedChars: 0 },
        { channel: 'Build', text: 'Done\n', truncatedChars: 0 },
      ],
    },
    terminalCreateError: null,
    dialogOpen: false,
    ...overrides,
  }
}

function makeActions(): { readonly actions: BottomPanelActions; readonly calls: string[] } {
  const calls: string[] = []
  const record = (entry: string): void => {
    calls.push(entry)
  }
  return {
    calls,
    actions: {
      selectTab: (id) => {
        record(`selectTab:${id}`)
      },
      activateTab: (id) => {
        record(`activateTab:${id}`)
      },
      returnTab: (id) => {
        record(`returnTab:${id}`)
      },
      requestClose: (id) => {
        record(`requestClose:${id}`)
      },
      newTerminal: (slot) => {
        record(`newTerminal:${slot}`)
      },
      splitPane: (id) => {
        record(`splitPane:${id}`)
      },
      openSearch: (id = 'none') => {
        record(`openSearch:${id}`)
      },
      selectView: (view) => {
        record(`selectView:${view}`)
      },
      expandView: (view) => {
        record(`expandView:${view}`)
      },
      movePanel: (move) => {
        record(`movePanel:${move}`)
      },
      togglePin: () => {
        record('togglePin')
      },
      toggleOnTop: () => {
        record('toggleOnTop')
      },
      moveTab: (id, slot) => {
        record(`moveTab:${id}->${slot}`)
      },
      splitsChanged: (_splits, persist) => {
        record(`splitsChanged:${String(persist)}`)
      },
      floatingBoundsChanged: (bounds, persist) => {
        record(
          `floatingBounds:${String(bounds.widthPx)}x${String(bounds.heightPx)}:${String(persist)}`,
        )
      },
      openFile: (filePath, line) => {
        record(`openFile:${filePath}:${String(line)}`)
      },
      clearOutput: (channel = 'all') => {
        record(`clearOutput:${channel}`)
      },
      dismissCreateError: () => {
        record('dismissCreateError')
      },
    },
  }
}

function panelElement(
  location: 'dock' | 'window',
  state: BottomPanelState,
  actions: BottomPanelActions,
) {
  return (
    <BottomPanel
      location={location}
      state={state}
      actions={actions}
      problemsListRef={createRef<HTMLUListElement | null>()}
      outputWrapRef={createRef<HTMLDivElement | null>()}
      registerPane={() => undefined}
      isWorkbenchChord={() => false}
    />
  )
}

describe('BottomPanel dock, floating window, splits, Problems, and Output views', () => {
  it('renders dock chrome, view tabs, error notice, tab keyboard navigation, splits sash, and drag-drop', () => {
    const { actions, calls } = makeActions()
    const { rerender } = render(
      panelElement(
        'dock',
        makeState({
          panelPinned: false,
          terminalCreateError: 'PTY failed',
          splits: {
            kind: 'split',
            direction: 'right',
            sizes: [0.5, 0.5],
            children: [
              { kind: 'leaf', terminalId: 'term-1' },
              { kind: 'leaf', terminalId: 'term-2' },
            ],
          },
        }),
        actions,
      ),
    )

    // Create error alert banner + dismiss button.
    expect(screen.getByRole('alert').textContent).toContain('PTY failed')
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.bannerDismiss }))
    expect(calls).toContain('dismissCreateError')

    // Split sash keyboard resize (ArrowRight / ArrowLeft / Home / End).
    const sash = screen.getByRole('separator', { name: UI_TEXT.desktop.panelSash })
    fireEvent.keyDown(sash, { key: 'ArrowRight' })
    fireEvent.keyDown(sash, { key: 'ArrowLeft' })
    fireEvent.keyDown(sash, { key: 'Home' })
    fireEvent.keyDown(sash, { key: 'End' })
    expect(calls.filter((entry) => entry === 'splitsChanged:true')).toHaveLength(4)

    // View tabs switching & keyboard navigation.
    const problemsTab = screen.getByRole('tab', {
      name: new RegExp(UI_TEXT.desktop.workbenchProblems),
    })
    fireEvent.click(problemsTab)
    expect(calls).toContain('selectView:problems')

    // Tab strip keyboard navigation on terminal tabs + Ctrl+ArrowDown slot move.
    const termTab = screen.getByRole('tab', { name: 'zsh' })
    termTab.focus()
    fireEvent.keyDown(termTab, { key: 'ArrowRight' })
    fireEvent.keyDown(termTab, { key: 'ArrowLeft' })
    fireEvent.keyDown(termTab, { key: 'Home' })
    fireEvent.keyDown(termTab, { key: 'End' })
    fireEvent.keyDown(termTab, { key: 'ArrowDown', ctrlKey: true })
    expect(calls).toContain('moveTab:term-1->footer')

    // Drag-and-drop a terminal tab onto the dock zone.
    const panel = termTab.closest('.muse-panel')!
    const dragData = {
      types: ['text/muse-terminal-tab'],
      getData: (mime: string) => (mime === 'text/muse-terminal-tab' ? 'term-3' : ''),
      dropEffect: '',
    }
    fireEvent.dragEnter(panel, { dataTransfer: dragData })
    fireEvent.dragOver(panel, { dataTransfer: dragData })
    fireEvent.drop(panel, { dataTransfer: dragData })
    expect(calls).toContain('moveTab:term-3->dock')

    // Unpinned blur outside collapses panel.
    fireEvent.blur(panel, { relatedTarget: document.body })
    expect(calls).toContain('movePanel:collapse')

    // Switch to Problems view and Output view.
    rerender(panelElement('dock', makeState({ panelView: 'problems' }), actions))
    expect(screen.getByText('Type mismatch')).toBeDefined()

    rerender(panelElement('dock', makeState({ panelView: 'output' }), actions))
    expect(screen.getByRole('region', { name: UI_TEXT.desktop.workbenchOutput })).toBeDefined()
  })

  it('renders floating window dialog with keyboard resize, toolbar buttons, and empty-terminal action', () => {
    const { actions, calls } = makeActions()
    render(
      panelElement(
        'window',
        makeState({
          placement: 'floating',
          floatingOnTop: true,
          tabs: [],
          activeTerminalId: undefined,
        }),
        actions,
      ),
    )

    expect(screen.getByRole('dialog', { name: UI_TEXT.desktop.panelFloating })).toBeDefined()
    const resizeHandle = screen.getByRole('separator', { name: UI_TEXT.desktop.panelResizeHandle })
    fireEvent.keyDown(resizeHandle, { key: 'ArrowUp' })
    fireEvent.keyDown(resizeHandle, { key: 'ArrowDown' })
    fireEvent.keyDown(resizeHandle, { key: 'ArrowRight' })
    fireEvent.keyDown(resizeHandle, { key: 'ArrowLeft' })
    fireEvent.keyDown(resizeHandle, { key: 'Home' })
    fireEvent.keyDown(resizeHandle, { key: 'End' })
    expect(calls.filter((entry) => entry.startsWith('floatingBounds:'))).toHaveLength(6)

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.desktop.workbenchCollapseTerminal }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.desktop.panelHide }))
    expect(calls).toContain('movePanel:collapse')
    expect(calls).toContain('movePanel:hide')
  })
})

describe('FooterPanelStrip and ExitConfirmDialog', () => {
  it('renders collapsed footer view buttons and docked footer-slot tabs', () => {
    const { actions, calls } = makeActions()
    const { rerender } = render(
      <FooterPanelStrip state={makeState({ placement: 'footer' })} actions={actions} />,
    )
    fireEvent.click(
      screen.getByRole('tab', { name: new RegExp(UI_TEXT.desktop.workbenchTerminal) }),
    )
    fireEvent.click(
      screen.getByRole('tab', { name: new RegExp(UI_TEXT.desktop.workbenchProblems) }),
    )
    fireEvent.click(screen.getByRole('tab', { name: new RegExp(UI_TEXT.desktop.workbenchOutput) }))
    expect(calls).toEqual(['expandView:terminal', 'expandView:problems', 'expandView:output'])

    rerender(<FooterPanelStrip state={makeState({ placement: 'docked' })} actions={actions} />)
    const footTab = screen.getByRole('tab', { name: /foot-sh/u })
    fireEvent.click(footTab)
    expect(calls).toContain('returnTab:term-4')

    // No footer-slot tabs renders null when docked.
    const { container } = render(
      <FooterPanelStrip
        state={makeState({ placement: 'docked', tabs: [PERSON_TAB] })}
        actions={actions}
      />,
    )
    expect(container.textContent).toBe('')
  })

  it('traps focus with Tab/Shift+Tab, cancels on Escape/Cancel, and confirms close in ExitConfirmDialog', () => {
    let confirmed = 0
    let cancelled = 0
    const { rerender } = render(
      <ExitConfirmDialog
        pending={null}
        onConfirm={() => {
          confirmed += 1
        }}
        onCancel={() => {
          cancelled += 1
        }}
      />,
    )
    expect(screen.queryByRole('alertdialog')).toBeNull()

    rerender(
      <ExitConfirmDialog
        pending={{ id: 'term-1', title: 'zsh' }}
        onConfirm={() => {
          confirmed += 1
        }}
        onCancel={() => {
          cancelled += 1
        }}
      />,
    )
    const dialog = screen.getByRole('alertdialog')
    const cancelBtn = screen.getByRole('button', { name: UI_TEXT.desktop.panelCancel })
    const confirmBtn = screen.getByRole('button', { name: UI_TEXT.desktop.panelCloseConfirm })

    confirmBtn.focus()
    fireEvent.keyDown(dialog, { key: 'Tab' })
    expect(document.activeElement).toBe(cancelBtn)

    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(confirmBtn)

    fireEvent.keyDown(dialog, { key: 'Escape' })
    fireEvent.click(cancelBtn)
    fireEvent.click(confirmBtn)
    expect(cancelled).toBe(2)
    expect(confirmed).toBe(1)
  })
})
