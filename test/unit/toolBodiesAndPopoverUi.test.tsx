// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PanelProblem } from '../../src/shared/desktop/bridge'
import { EN } from '../../src/shared/l10n/en'
import { BASE_LOCALE, setUiText, UI_TEXT } from '../../src/shared/l10n/text'
import { PopoverMenu } from '../../src/webview/components/PopoverMenu'
import {
  GoalBody,
  ImageBody,
  MemoryBody,
  ScheduleBody,
  ToolImage,
  WebBody,
  WorkflowBody,
} from '../../src/webview/components/ToolBodies'
import { ProblemsView } from '../../src/webview/desktop/panel/ProblemsView'
import type { TranscriptEntry } from '../../src/webview/state/uiState'

type ToolEntry = Extract<TranscriptEntry, { kind: 'tool' }>

function makeToolEntry(overrides: Partial<ToolEntry>): ToolEntry {
  return {
    kind: 'tool',
    id: 'tool-1',
    tool: 'generic',
    status: 'completed',
    args: '{}',
    output: '',
    ...overrides,
  } as ToolEntry
}

const NOOP_CALLS: string[] = []
function recordNoop(tag: string) {
  NOOP_CALLS.push(tag)
}

class JsdomResizeObserver {
  public observe() {
    recordNoop('observe')
  }
  public unobserve() {
    recordNoop('unobserve')
  }
  public disconnect() {
    recordNoop('disconnect')
  }
}

beforeEach(() => {
  setUiText(EN, BASE_LOCALE)
  if (!('ResizeObserver' in globalThis)) {
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: JsdomResizeObserver,
    })
  }
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value: () => {
      recordNoop('scroll')
    },
  })
})

afterEach(() => {
  cleanup()
})

describe('ToolBodies, PopoverMenu, and ProblemsView UI suites', () => {
  it('renders MemoryBody, GoalBody, ScheduleBody, WebBody, ImageBody, WorkflowBody, and ToolImage branches', () => {
    const openedLinks: string[] = []
    let requestedImage = 0
    let openedImage = 0

    const view = render(
      <div>
        <MemoryBody
          entry={makeToolEntry({
            tool: 'edit_memory',
            args: JSON.stringify({
              scope: 'workspace',
              old_str: 'line old',
              new_str: 'line new',
            }),
          })}
        />
        <MemoryBody
          entry={makeToolEntry({
            tool: 'read_memory',
            args: JSON.stringify({ scope: 'user' }),
            output: JSON.stringify({ content: 'Remember this note' }),
          })}
        />
        <GoalBody
          entry={makeToolEntry({
            tool: 'goal_read',
            output: JSON.stringify({
              goal: {
                objective: 'Reach 80% coverage',
                status: 'in_progress',
                percent_complete: 75,
                current_work: 'Write Batch 11',
                next_work: 'Run CI coverage',
                tokens_used: 12_000,
                token_budget: 50_000,
              },
            }),
          })}
        />
        <GoalBody entry={makeToolEntry({ tool: 'goal_read', output: 'raw goal text' })} />
        <ScheduleBody
          entry={makeToolEntry({
            tool: 'cron_list',
            status: 'completed',
            output: JSON.stringify({ jobs: [] }),
          })}
        />
        <ScheduleBody
          entry={makeToolEntry({
            tool: 'cron_list',
            status: 'completed',
            output: JSON.stringify({
              jobs: [
                {
                  id: 'job-1',
                  cron: '0 9 * * *',
                  prompt: 'Morning check',
                  recurring: true,
                  next_fire_at_ms: Date.parse('2026-12-10T09:00:00.000Z'),
                  fire_count: 3,
                },
                {
                  id: 'job-2',
                  cron: '30 14 * * *',
                  prompt: 'One-shot ping',
                  recurring: false,
                },
              ],
            }),
          })}
        />
        <ScheduleBody entry={makeToolEntry({ tool: 'cron_create', output: 'not-json-fallback' })} />
        <WebBody
          entry={makeToolEntry({
            tool: 'web_search',
            output: JSON.stringify({
              results: [
                {
                  url: 'https://example.test/guide',
                  title: 'Muse Guide',
                  snippet: 'Enterprise documentation',
                },
              ],
            }),
          })}
          onOpenLink={(url) => {
            openedLinks.push(url)
          }}
          onRefuseLink={undefined}
        />
        <WebBody
          entry={makeToolEntry({ tool: 'web_search', output: JSON.stringify({ results: [] }) })}
          onOpenLink={(url) => {
            openedLinks.push(url)
          }}
          onRefuseLink={undefined}
        />
        <WebBody
          entry={makeToolEntry({ tool: 'web_search', output: 'plain web fallback' })}
          onOpenLink={(url) => {
            openedLinks.push(url)
          }}
          onRefuseLink={undefined}
        />
        <ImageBody
          entry={makeToolEntry({
            tool: 'edit_image',
            args: JSON.stringify({ prompt: 'Draw architecture', images: ['a.png', 'b.png'] }),
            output: 'Saved diagram.png',
          })}
        />
        <WorkflowBody
          entry={makeToolEntry({
            tool: 'workflow',
            args: JSON.stringify({ script: 'echo run' }),
            output: JSON.stringify({
              status: 'launched',
              scriptPath: '.muse/workflows/check.sh',
            }),
          })}
        />
        <WorkflowBody
          entry={makeToolEntry({
            tool: 'workflow',
            output: JSON.stringify({ error: 'syntax error' }),
          })}
        />
        <ToolImage
          path="shots/ui.png"
          image={undefined}
          onRequest={() => {
            requestedImage += 1
          }}
          onOpen={() => {
            openedImage += 1
          }}
        />
        <ToolImage
          path="shots/missing.png"
          image={{ kind: 'failed', reason: 'not found' }}
          onRequest={() => {
            requestedImage += 1
          }}
          onOpen={() => {
            openedImage += 1
          }}
        />
        <ToolImage
          path="shots/ready.png"
          image={{ kind: 'loaded', dataUri: 'data:image/png;base64,iVBORw0KGgo=' }}
          onRequest={() => {
            requestedImage += 1
          }}
          onOpen={() => {
            openedImage += 1
          }}
        />
      </div>,
    )

    expect(screen.getByText('Remember this note')).toBeTruthy()
    expect(screen.getByText('Reach 80% coverage')).toBeTruthy()
    expect(screen.getByText('raw goal text')).toBeTruthy()
    expect(screen.getByText(UI_TEXT.scheduleNone)).toBeTruthy()
    expect(screen.getByText('Morning check')).toBeTruthy()
    expect(screen.getByText('One-shot ping')).toBeTruthy()
    expect(screen.getByText('not-json-fallback')).toBeTruthy()
    expect(screen.getByText(UI_TEXT.webNoResults)).toBeTruthy()
    expect(screen.getByText('plain web fallback')).toBeTruthy()
    expect(screen.getByText('Draw architecture')).toBeTruthy()
    expect(screen.getByText('a.png, b.png')).toBeTruthy()
    expect(screen.getByText(UI_TEXT.workflowLaunched)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.loadingOutput)).toBeTruthy()
    expect(screen.getByText(`${UI_TEXT.toolImageFailed}: not found`)).toBeTruthy()
    expect(requestedImage).toBe(1)

    fireEvent.click(screen.getByRole('link', { name: 'Muse Guide' }))
    expect(openedLinks).toEqual(['https://example.test/guide'])

    const imgBtn = view.container.querySelector<HTMLButtonElement>('button.tool-image')!
    fireEvent.click(imgBtn)
    expect(openedImage).toBe(1)
  })

  it('drives PopoverMenu keyboard navigation, stepping, pointer anchoring, hover, click, and outside blur', () => {
    const selected: string[] = []
    const steps: number[] = []
    let closed = 0

    render(
      <PopoverMenu
        label="Mode menu"
        title="Permission mode"
        hint={<span>Ctrl+M</span>}
        align="right"
        anchor={{ x: 120, y: 80 }}
        footer={<button type="button">More</button>}
        entries={[
          { id: 'ask', label: 'Ask', detail: 'Prompt each edit', isChecked: false },
          {
            id: 'auto',
            label: 'Auto',
            detail: 'Approve safe edits',
            icon: <span>*</span>,
            isChecked: true,
          },
          { id: 'bypass', label: 'Bypass' },
        ]}
        onSelect={(id) => {
          selected.push(id)
        }}
        onStep={(dir) => {
          steps.push(dir)
          return true
        }}
        onClose={() => {
          closed += 1
        }}
      />,
    )

    const menu = screen.getByRole('menu', { name: 'Mode menu' })
    // Starts at checked index 1 ('auto') -> ArrowDown moves to index 2 ('bypass') -> Enter selects 'bypass'
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    fireEvent.keyDown(menu, { key: 'Enter' })
    expect(selected).toEqual(['bypass'])

    // ArrowUp back to 'auto', Left/Right step
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    fireEvent.keyDown(menu, { key: 'ArrowLeft' })
    fireEvent.keyDown(menu, { key: 'ArrowRight' })
    expect(steps).toEqual([-1, 1])

    // Hover + mousedown + click on first row
    const items = screen.getAllByRole('menuitemradio')
    fireEvent.mouseEnter(items[0]!)
    fireEvent.mouseDown(items[0]!)
    fireEvent.click(items[0]!)
    expect(selected).toEqual(['bypass', 'ask'])

    // Escape closes & outside blur closes
    fireEvent.keyDown(menu, { key: 'Escape' })
    fireEvent.blur(menu, { relatedTarget: document.body })
    expect(closed).toBe(2)
  })

  it('navigates ProblemsView with keyboard shortcuts, click-to-open, and empty state', () => {
    const opened: string[] = []
    const listRef = createRef<HTMLUListElement>()
    const problems: PanelProblem[] = [
      { path: 'src/a.ts', line: 10, column: 2, severity: 'error', message: 'Type mismatch' },
      { path: 'src/a.ts', line: 22, column: 5, severity: 'warning', message: 'Unused var' },
      { path: 'src/b.ts', line: 4, column: 1, severity: 'information', message: 'Prefer const' },
    ]

    const view = render(
      <ProblemsView
        problems={problems}
        listRef={listRef}
        onOpenFile={(file, line) => {
          opened.push(`${file}:${String(line)}`)
        }}
      />,
    )

    const listbox = screen.getByRole('listbox', { name: UI_TEXT.desktop.workbenchProblems })
    fireEvent.keyDown(listbox, { key: 'ArrowDown' })
    fireEvent.keyDown(listbox, { key: 'Enter' })
    fireEvent.keyDown(listbox, { key: 'End' })
    fireEvent.keyDown(listbox, { key: 'Enter' })
    fireEvent.keyDown(listbox, { key: 'Home' })
    fireEvent.keyDown(listbox, { key: 'ArrowUp' })
    fireEvent.keyDown(listbox, { key: 'Enter' })

    const options = screen.getAllByRole('option')
    fireEvent.click(options[2]!)
    expect(opened).toEqual(['src/a.ts:22', 'src/b.ts:4', 'src/a.ts:10', 'src/b.ts:4'])

    // Empty problems renders empty state message
    view.rerender(
      <ProblemsView
        problems={[]}
        listRef={listRef}
        onOpenFile={(file, line) => {
          opened.push(`${file}:${String(line)}`)
        }}
      />,
    )
    expect(screen.getByText(UI_TEXT.desktop.workbenchNoProblems)).toBeTruthy()
  })
})
