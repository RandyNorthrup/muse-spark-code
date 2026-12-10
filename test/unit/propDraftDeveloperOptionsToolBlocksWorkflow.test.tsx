// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { OUTPUT_PREVIEW_CHARS, OUTPUT_PREVIEW_LINES, UI_TEXT } from '../../src/shared/constants'
import type { DeveloperRequest, DeveloperSnapshot } from '../../src/shared/developerOptions'
import { Clipped, DiffTable } from '../../src/webview/components/ToolBlocks'
import {
  DeveloperModeBadge,
  DeveloperOptionsPage,
} from '../../src/webview/developer/DeveloperOptionsPage'
import type { DiffRow } from '../../src/webview/diff'
import { usePropDraft } from '../../src/webview/models/sections/roles/propDraft'

afterEach(() => {
  cleanup()
})

interface SampleDraft {
  name?: string | undefined
  nested?: { alpha: number; beta: number } | undefined
  caps?: { max: number; unit: string }[] | undefined
}

function DraftHarness({
  prop,
  onExpose,
}: {
  readonly prop: SampleDraft | undefined
  readonly onExpose: (
    update: (
      next: (prev: SampleDraft | undefined) => SampleDraft | undefined,
    ) => SampleDraft | undefined,
  ) => void
}) {
  const [draft, update] = usePropDraft(prop)
  onExpose(update)
  return <output data-testid="draft">{JSON.stringify(draft ?? null)}</output>
}

describe('usePropDraft, DeveloperOptionsPage, and ToolBlocks real-code workflows', () => {
  it('reconciles rapid local edits, reordered key echoes, partial external updates, and deletes in usePropDraft', () => {
    let updateRef:
      | ((
          next: (prev: SampleDraft | undefined) => SampleDraft | undefined,
        ) => SampleDraft | undefined)
      | undefined
    const initial: SampleDraft = {
      name: 'implementer',
      nested: { alpha: 1, beta: 2 },
      caps: [
        { max: 10, unit: 'usd' },
        { max: 5, unit: 'turns' },
      ],
    }

    const view = render(
      <DraftHarness
        prop={initial}
        onExpose={(fn) => {
          updateRef = fn
        }}
      />,
    )
    expect(screen.getByTestId('draft').textContent).toBe(JSON.stringify(initial))

    // Two rapid edits in one tick before any host reply must compose onto the latest local draft
    act(() => {
      updateRef?.((prev) => ({
        ...prev,
        nested: { beta: 20, alpha: prev?.nested?.alpha ?? 1 },
      }))
      updateRef?.((prev) => ({
        ...prev,
        name: 'reviewer',
      }))
    })
    expect(JSON.parse(screen.getByTestId('draft').textContent)).toEqual({
      name: 'reviewer',
      nested: { alpha: 1, beta: 20 },
      caps: initial.caps,
    })

    // Cloned unchanged prop leaves local draft untouched
    view.rerender(
      <DraftHarness
        prop={structuredClone(initial)}
        onExpose={(fn) => {
          updateRef = fn
        }}
      />,
    )
    expect(JSON.parse(screen.getByTestId('draft').textContent)).toMatchObject({
      name: 'reviewer',
    })

    // Reordered-key echo of first send retires first send while keeping second send's name
    view.rerender(
      <DraftHarness
        prop={{
          caps: initial.caps,
          nested: { alpha: 1, beta: 20 },
          name: 'implementer',
        }}
        onExpose={(fn) => {
          updateRef = fn
        }}
      />,
    )
    expect(JSON.parse(screen.getByTestId('draft').textContent)).toMatchObject({
      name: 'reviewer',
      nested: { alpha: 1, beta: 20 },
    })

    // External update on equal-length array & nested field + deleted property applies independently
    view.rerender(
      <DraftHarness
        prop={{
          nested: { alpha: 9, beta: 20 },
          caps: [
            { max: 10, unit: 'usd' },
            { max: 99, unit: 'turns' },
          ],
        }}
        onExpose={(fn) => {
          updateRef = fn
        }}
      />,
    )
    expect(JSON.parse(screen.getByTestId('draft').textContent)).toEqual({
      nested: { alpha: 9, beta: 20 },
      caps: [
        { max: 10, unit: 'usd' },
        { max: 99, unit: 'turns' },
      ],
    })

    // Undefined draft accepts next external prop wholesale
    act(() => {
      updateRef?.(() => undefined)
    })
    view.rerender(
      <DraftHarness
        prop={{ name: 'fresh' }}
        onExpose={(fn) => {
          updateRef = fn
        }}
      />,
    )
    expect(JSON.parse(screen.getByTestId('draft').textContent)).toEqual({
      name: 'fresh',
    })
  })

  it('renders DeveloperOptionsPage across loading, malformed, error, locked, and unlocked profile workflows', () => {
    const posted: DeveloperRequest[] = []
    const view = render(
      <DeveloperOptionsPage
        message={undefined}
        post={(req) => {
          posted.push(req)
        }}
      />,
    )
    expect(screen.getByRole('status').textContent).toBe(UI_TEXT.loadingOutput)
    expect(
      screen.getByRole('button', { name: UI_TEXT.developer.reset }).hasAttribute('disabled'),
    ).toBe(true)

    // Invalid schema reply
    view.rerender(
      <DeveloperOptionsPage
        message={{ type: 'developer/state', broken: true }}
        post={(req) => {
          posted.push(req)
        }}
      />,
    )
    expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.developer.invalidRequest)

    // Typed developer error reply
    view.rerender(
      <DeveloperOptionsPage
        message={{ type: 'developer/error', code: 'differentMachine' }}
        post={(req) => {
          posted.push(req)
        }}
      />,
    )
    expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.developer.differentMachine)

    // Locked snapshot hides badge and disables multiple-accounts checkbox
    const locked: DeveloperSnapshot = {
      type: 'developer/state',
      isUnlocked: false,
      isMultipleAccountsOn: false,
      expiresAt: null,
      profiles: [],
    }
    view.rerender(
      <DeveloperOptionsPage
        message={locked}
        post={(req) => {
          posted.push(req)
        }}
      />,
    )
    expect(screen.queryByText(UI_TEXT.developer.badge)).toBeNull()
    expect(screen.getByRole('checkbox').hasAttribute('disabled')).toBe(true)

    // Unlocked snapshot with expiry and profile allows toggle, add, remove, and reset
    const unlocked: DeveloperSnapshot = {
      type: 'developer/state',
      isUnlocked: true,
      isMultipleAccountsOn: true,
      expiresAt: 1_700_003_600_000,
      profiles: [{ id: 'prof-1', provider: 'openai', account: 'work' }],
    }
    view.rerender(
      <DeveloperOptionsPage
        message={unlocked}
        post={(req) => {
          posted.push(req)
        }}
      />,
    )
    expect(screen.getByText(UI_TEXT.developer.badge)).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.change(screen.getByLabelText(UI_TEXT.developer.provider), {
      target: { value: 'anthropic' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.developer.account), {
      target: { value: 'personal' },
    })
    fireEvent.submit(screen.getByRole('button', { name: UI_TEXT.developer.addProfile }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.accounts.remove }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.developer.reset }))

    expect(posted).toEqual([
      { type: 'developer/setMultiple', enabled: false },
      { type: 'developer/addProfile', provider: 'anthropic', account: 'personal' },
      { type: 'developer/removeProfile', id: 'prof-1' },
      { type: 'developer/reset' },
    ])

    // Standalone badge check when locked returns null
    const badge = render(<DeveloperModeBadge snapshot={locked} />)
    expect(badge.container.firstChild).toBeNull()
  })

  it('exercises Clipped preview/char truncation, keyboard open, and DiffTable inline vs editor expansion', () => {
    let opened = 0
    const longLine = 'x'.repeat(OUTPUT_PREVIEW_CHARS + 20)
    const multiLine = Array.from(
      { length: OUTPUT_PREVIEW_LINES + 3 },
      (_, i) => `line-${String(i)}`,
    ).join('\n')

    const view = render(
      <Clipped
        text={longLine}
        className="tool-out"
        onOpen={() => {
          opened += 1
        }}
      />,
    )
    const openable = screen.getByRole('button', { name: /x+…/ })
    fireEvent.click(openable)
    fireEvent.keyDown(openable, { key: 'Enter' })
    fireEvent.keyDown(openable, { key: 'Escape' })
    expect(opened).toBe(2)

    const toggle = screen.getByRole('button', { name: UI_TEXT.showMore })
    fireEvent.click(toggle)
    const collapse = screen.getByRole('button', { name: UI_TEXT.showLess })
    expect(collapse).toBeTruthy()
    fireEvent.click(collapse)

    // Short text without onOpen renders no toggle
    view.rerender(<Clipped text="short" className="tool-out" />)
    expect(screen.queryByRole('button')).toBeNull()

    // Multi-line text clips by previewLines
    view.rerender(<Clipped text={multiLine} className="tool-out" />)
    expect(screen.getByRole('button', { name: UI_TEXT.showMore })).toBeTruthy()

    // DiffTable: inline unfold when onExpand absent, and external onExpand callback when provided
    const rows: DiffRow[] = Array.from({ length: OUTPUT_PREVIEW_LINES + 2 }, (_, i) =>
      i === 0
        ? { kind: 'hunk', oldLine: undefined, newLine: undefined, text: '@@ -1 +1 @@' }
        : { kind: 'add', oldLine: undefined, newLine: i, text: `+row-${String(i)}` },
    )
    const diffView = render(<DiffTable rows={rows} />)
    expect(diffView.container.querySelectorAll('tr').length).toBe(OUTPUT_PREVIEW_LINES)
    expect(diffView.container.textContent).toContain('⋯')
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.clickToExpand }))
    expect(diffView.container.querySelectorAll('tr').length).toBe(rows.length)
    expect(screen.queryByRole('button', { name: UI_TEXT.clickToExpand })).toBeNull()

    let expandedExternally = 0
    diffView.rerender(
      <DiffTable
        rows={rows.slice(0, 2)}
        onExpand={() => {
          expandedExternally += 1
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.clickToExpand }))
    expect(expandedExternally).toBe(1)
  })
})
