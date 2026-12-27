// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { FilterBar } from '../../src/webview/models/components/FilterBar'
import {
  PaletteList,
  PaletteSearchInput,
  PaletteSessionRow,
  usePaletteDismiss,
  usePaletteNavigation,
} from '../../src/webview/components/paletteDialog'
import { UI_TEXT } from '../../src/shared/constants'
import type { ModelFilter } from '../../src/shared/modelsPanel'

afterEach(() => {
  cleanup()
})

function TestPaletteHarness({
  items,
  onAccept,
  onClose,
  onResume,
  onActionClick,
}: {
  readonly items: readonly { readonly id: string; readonly title: string }[]
  readonly onAccept: (index: number) => void
  readonly onClose: () => void
  readonly onResume: (id: string) => void
  readonly onActionClick: () => void
}) {
  const search = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const { activeIndex, setActiveIndex, handleKeyDown } = usePaletteNavigation(
    items.length,
    onAccept,
    onClose,
  )
  const { onDialogBlur, onDialogKeyDown } = usePaletteDismiss(search, onClose)
  const listboxId = items.length > 0 ? 'palette-listbox' : undefined
  const activeRowId = items[activeIndex]?.id
  return (
    <div data-testid="palette-shell" onBlur={onDialogBlur} onKeyDown={onDialogKeyDown}>
      <PaletteSearchInput
        search={search}
        listboxId={listboxId}
        activeRowId={activeRowId}
        query={query}
        onQuery={setQuery}
        onKeyDown={handleKeyDown}
      />
      {listboxId === undefined ? null : (
        <PaletteList listboxId={listboxId} label="Sessions">
          {items.map((item, idx) => (
            <PaletteSessionRow
              key={item.id}
              rowId={item.id}
              title={item.title}
              isActive={idx === activeIndex}
              isCurrent={idx === 0}
              meta={`row-${String(idx)}`}
              extraDetails={<span>extra-{item.id}</span>}
              action={
                <button type="button" onClick={onActionClick}>
                  Pin {item.id}
                </button>
              }
              onHover={() => {
                setActiveIndex(idx)
              }}
              onResume={() => {
                onResume(item.id)
              }}
            />
          ))}
        </PaletteList>
      )}
    </div>
  )
}

describe('FilterBar and paletteDialog real-code React workflows', () => {
  it('updates every FilterBar facet (search, 4 chips, 5 number ranges, provider/family selects) and clears cleanly', () => {
    const updates: ModelFilter[] = []
    let clears = 0
    const labels = UI_TEXT.modelFilterLabels

    const makeBar = (filter: ModelFilter) => (
      <FilterBar
        filter={filter}
        searchPlaceholder="Filter models"
        providers={['meta', 'openrouter']}
        families={['muse', 'claude']}
        onChange={(next) => {
          updates.push(next)
        }}
        onClear={() => {
          clears += 1
        }}
      />
    )
    const { rerender } = render(makeBar({}))

    // Search input sets search text, and clearing a populated search resets it to undefined.
    const searchInput = screen.getByPlaceholderText('Filter models')
    fireEvent.change(searchInput, { target: { value: 'spark' } })
    rerender(makeBar({ search: 'spark' }))
    fireEvent.change(screen.getByPlaceholderText('Filter models'), { target: { value: '' } })

    // Toggle all 4 TriChips on, then re-render with all pressed and toggle one off.
    for (const label of [labels.toolCalling, labels.vision, labels.reasoning, labels.freeOrLocal]) {
      fireEvent.click(screen.getByRole('button', { name: label }))
    }

    // All 5 numeric inputs accept values and convert empty/NaN to undefined.
    const numberLabels = [
      labels.contextMin,
      labels.contextMax,
      labels.maxInput,
      labels.maxOutput,
      labels.maxCached,
    ]
    for (const label of numberLabels) {
      const input = screen.getByLabelText(label)
      fireEvent.change(input, { target: { value: '42' } })
      fireEvent.change(input, { target: { value: '' } })
    }

    // Provider and family dropdowns select and reset to empty -> undefined.
    fireEvent.change(screen.getByLabelText(labels.provider), { target: { value: 'openrouter' } })
    fireEvent.change(screen.getByLabelText(labels.provider), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText(labels.family), { target: { value: 'muse' } })
    fireEvent.change(screen.getByLabelText(labels.family), { target: { value: '' } })

    fireEvent.click(screen.getByRole('button', { name: labels.clear }))
    expect(clears).toBe(1)

    // Verify pressed chip toggles back to undefined.
    rerender(
      <FilterBar
        filter={{ toolCalling: true, search: 'x' }}
        searchPlaceholder="Filter models"
        providers={['meta']}
        families={['muse']}
        onChange={(next) => {
          updates.push(next)
        }}
        onClear={() => {
          clears += 1
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: labels.toolCalling }))

    expect(updates[0]).toEqual({ search: 'spark' })
    expect(updates[1]).toEqual({ search: undefined })
    expect(updates.some((f) => f.toolCalling === true)).toBe(true)
    expect(updates.some((f) => f.vision === true)).toBe(true)
    expect(updates.some((f) => f.reasoning === true)).toBe(true)
    expect(updates.some((f) => f.freeOrLocal === true)).toBe(true)
    expect(updates.some((f) => f.contextMin === 42)).toBe(true)
    expect(updates.some((f) => f.contextMax === 42)).toBe(true)
    expect(updates.some((f) => f.maxInputPerMillion === 42)).toBe(true)
    expect(updates.some((f) => f.maxOutputPerMillion === 42)).toBe(true)
    expect(updates.some((f) => f.maxCachedPerMillion === 42)).toBe(true)
    expect(updates.some((f) => f.providerId === 'openrouter')).toBe(true)
    expect(updates.some((f) => f.family === 'muse')).toBe(true)
    expect(updates.at(-1)).toEqual({ toolCalling: undefined, search: 'x' })
  })

  it('handles palette keyboard navigation, wrap-around, blur/Escape dismiss, hover, and nested action buttons', () => {
    const accepted: number[] = []
    const resumed: string[] = []
    let closes = 0
    let actionClicks = 0

    const items = [
      { id: 's-1', title: 'First Session' },
      { id: 's-2', title: 'Second Session' },
    ]
    const { rerender } = render(
      <TestPaletteHarness
        items={items}
        onAccept={(index) => {
          accepted.push(index)
        }}
        onClose={() => {
          closes += 1
        }}
        onResume={(id) => {
          resumed.push(id)
        }}
        onActionClick={() => {
          actionClicks += 1
        }}
      />,
    )

    const combo = screen.getByRole('combobox')
    expect(combo.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(UI_TEXT.historyCurrent)).toBeTruthy()

    // ArrowDown -> index 1, ArrowUp -> index 0, ArrowUp wrap -> index 1, Enter -> accept 1, Escape -> close.
    fireEvent.keyDown(combo, { key: 'ArrowDown' })
    fireEvent.keyDown(combo, { key: 'Enter' })
    fireEvent.keyDown(combo, { key: 'ArrowUp' })
    fireEvent.keyDown(combo, { key: 'ArrowUp' })
    fireEvent.keyDown(combo, { key: 'Enter' })
    fireEvent.keyDown(combo, { key: 'a' }) // default ignored branch
    fireEvent.keyDown(combo, { key: 'Escape' })
    fireEvent.change(combo, { target: { value: 'Second' } })
    expect(accepted).toEqual([1, 1])
    expect(closes).toBe(1)

    // Hover sets active index; mousedown prevents focus loss; clicking nested button does NOT trigger resume.
    const row2 = screen.getByRole('option', { name: /Second Session/ })
    fireEvent.mouseEnter(row2)
    fireEvent.mouseDown(row2)
    fireEvent.click(screen.getByRole('button', { name: 'Pin s-2' }))
    expect(actionClicks).toBe(1)
    expect(resumed).toEqual([])

    // Clicking the row itself resumes it.
    fireEvent.click(row2)
    expect(resumed).toEqual(['s-2'])

    // Escape on a non-search element inside dialog closes via onDialogKeyDown; blur outside closes.
    fireEvent.keyDown(row2, { key: 'Escape' })
    expect(closes).toBe(2)

    const shell = screen.getByTestId('palette-shell')
    fireEvent.blur(shell, { relatedTarget: combo })
    expect(closes).toBe(2)
    fireEvent.blur(shell, { relatedTarget: null })
    expect(closes).toBe(3)

    // Shrinking item count to 0 collapses aria-expanded cleanly.
    rerender(
      <TestPaletteHarness
        items={[]}
        onAccept={() => {
          // Sink.
        }}
        onClose={() => {
          closes += 1
        }}
        onResume={() => {
          // Sink.
        }}
        onActionClick={() => {
          // Sink.
        }}
      />,
    )
    expect(screen.getByRole('combobox').getAttribute('aria-expanded')).toBe('false')
  })
})
