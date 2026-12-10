// @vitest-environment jsdom
import type { ComponentType } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { UI_TEXT } from '../../src/shared/constants'
import type { ModelsPanelState } from '../../src/shared/modelsPanel'
import { Usd } from '../../src/shared/usd'
import {
  DeferredSurface,
  UnavailableSurface,
  deferred,
} from '../../src/webview/components/DeferredSurface'
import type { HostBridge } from '../../src/webview/hostBridge'
import {
  DataTable,
  type DataColumn,
  type DataRow,
} from '../../src/webview/models/components/DataTable'
import {
  rememberedSectionHeight,
  SectionFrame,
  SectionLoading,
} from '../../src/webview/models/DeferredSections'

afterEach(() => {
  cleanup()
})

function Explode({ shouldThrow }: { readonly shouldThrow: boolean }) {
  if (shouldThrow) throw new Error('render boom')
  return <section>Settled content</section>
}

function makePanelState(): ModelsPanelState {
  return {
    presets: [],
    providers: [],
    models: [],
    totalModels: 0,
    filter: {
      search: '',
    },
    sort: { key: 'name', direction: 'asc' },
    facets: { providers: [], families: [] },
    scans: {},
    suggestions: [],
    sessionBudget: { effectiveUsd: Usd.from(5).toAmount(), nowLine: '$5.00' },
    lastChoices: {},
    drafts: { edits: {} },
    pendingRemovals: [],
  }
}

describe('DataTable, DeferredSurface, and DeferredSections real-code UI workflows', () => {
  it('supports DataTable empty state, sorting headers, pointer selection, and keyboard grid navigation', () => {
    const columns: DataColumn[] = [
      { key: 'name', label: 'Model', sortable: true },
      { key: 'notes', label: 'Notes', sortable: false },
    ]
    const rows: DataRow[] = [
      { id: 'm1', label: 'Spark', cells: ['Spark', 'Fast'] },
      { id: 'm2', label: 'Pro', cells: ['Pro', 'Deep'] },
      { id: 'm3', label: 'Mini', cells: ['Mini', 'Compact'] },
    ]
    const sorted: string[] = []
    const activated: string[] = []

    const emptyView = render(
      <DataTable
        caption="Models"
        columns={columns}
        rows={[]}
        sortKey={undefined}
        sortDirection="asc"
        emptyText="No models yet"
        onSort={(key) => {
          sorted.push(key)
        }}
        onRowActivate={(id) => {
          activated.push(id)
        }}
      />,
    )
    expect(screen.getByText('No models yet')).toBeTruthy()
    emptyView.unmount()

    const { rerender } = render(
      <DataTable
        caption="Models"
        columns={columns}
        rows={rows}
        sortKey="name"
        sortDirection="asc"
        emptyText="No models yet"
        onSort={(key) => {
          sorted.push(key)
        }}
        onRowActivate={(id) => {
          activated.push(id)
        }}
      />,
    )
    const grid = screen.getByRole('grid', { name: 'Models' })
    const sortHeader = screen.getByRole('columnheader', { name: 'Model' })
    expect(sortHeader.getAttribute('aria-sort')).toBe('ascending')
    expect(screen.getByRole('columnheader', { name: 'Notes' }).getAttribute('aria-sort')).toBe(
      'none',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Model' }))
    expect(sorted).toEqual(['name'])

    rerender(
      <DataTable
        caption="Models"
        columns={columns}
        rows={rows}
        sortKey="name"
        sortDirection="desc"
        emptyText="No models yet"
        onSort={(key) => {
          sorted.push(key)
        }}
        onRowActivate={(id) => {
          activated.push(id)
        }}
      />,
    )
    expect(screen.getByRole('columnheader', { name: 'Model' }).getAttribute('aria-sort')).toBe(
      'descending',
    )

    // Keyboard navigation: ArrowDown -> m1, ArrowUp wraps -> m3, Home -> m1, End -> m3, Enter activates, Escape clears
    fireEvent.keyDown(grid, { key: 'ArrowDown' })
    expect(grid.getAttribute('aria-activedescendant')).toBe('models-row-m1')
    fireEvent.keyDown(grid, { key: 'ArrowUp' })
    expect(grid.getAttribute('aria-activedescendant')).toBe('models-row-m3')
    fireEvent.keyDown(grid, { key: 'Home' })
    expect(grid.getAttribute('aria-activedescendant')).toBe('models-row-m1')
    fireEvent.keyDown(grid, { key: 'End' })
    expect(grid.getAttribute('aria-activedescendant')).toBe('models-row-m3')
    fireEvent.keyDown(grid, { key: 'Enter' })
    expect(activated).toEqual(['m3'])
    fireEvent.keyDown(grid, { key: 'Escape' })
    expect(grid.getAttribute('aria-activedescendant')).toBeNull()

    // Key press from a child element is ignored by the grid handler
    fireEvent.keyDown(screen.getByRole('button', { name: 'Model' }), { key: 'ArrowDown' })
    expect(grid.getAttribute('aria-activedescendant')).toBeNull()

    // Clicking a row selects it
    fireEvent.click(screen.getByRole('row', { name: 'Pro' }))
    expect(grid.getAttribute('aria-activedescendant')).toBe('models-row-m2')
  })

  it('exercises UnavailableSurface dismissal/modal modes, DeferredSurface fallbacks, and deferred() error boundary', async () => {
    const trigger = document.createElement('button')
    trigger.textContent = 'Open'
    document.body.append(trigger)
    trigger.focus()

    let closedCount = 0
    // Non-modal inline list item with label, outside pointerdown & Escape dismissal
    const inlineView = render(
      <ul>
        <UnavailableSurface
          isModal={false}
          asListItem
          label="Resources"
          opener={trigger}
          onClose={() => {
            closedCount += 1
          }}
        />
      </ul>,
    )
    expect(screen.getByRole('status').textContent).toContain('Resources:')
    // Focus back to trigger does not dismiss
    fireEvent.focusIn(trigger)
    expect(closedCount).toBe(0)
    // Escape restores focus to trigger and closes
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(closedCount).toBe(1)
    expect(document.activeElement).toBe(trigger)
    // Outside pointerdown dismisses
    fireEvent.pointerDown(document.body)
    expect(closedCount).toBe(2)
    inlineView.unmount()

    // Modal failed surface renders alert and retry button
    const modalView = render(
      <UnavailableSurface
        isModal
        failed
        opener={trigger}
        onClose={() => {
          closedCount += 1
        }}
      />,
    )
    expect(screen.getByRole('alert').textContent).toContain(UI_TEXT.surfaceLoadFailed)
    expect(screen.getByRole('button', { name: UI_TEXT.surfaceLoadRetry })).toBeTruthy()
    modalView.unmount()

    // DeferredSurface with custom fallback and resolved child
    const customView = render(
      <DeferredSurface fallback={<p>Custom waiting</p>}>
        <span>Loaded body</span>
      </DeferredSurface>,
    )
    expect(screen.getByText('Loaded body')).toBeTruthy()
    customView.unmount()

    // deferred() loads component and honours onClose intent cancellation
    const resolver = Promise.withResolvers<{ default: ComponentType<object> }>()
    const LazyWidget = deferred(() => resolver.promise, false)
    let widgetClosed = 0
    const lazyView = render(
      <LazyWidget
        label="Widget"
        onClose={() => {
          widgetClosed += 1
        }}
      />,
    )
    expect(screen.getByRole('status').textContent).toContain('Widget:')
    resolver.resolve({ default: () => <div>Ready widget</div> })
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByText('Ready widget')).toBeTruthy()
    lazyView.unmount()

    // Closing while loading cancels intent so resolved component stays hidden
    const slowResolver = Promise.withResolvers<{ default: ComponentType<object> }>()
    const CancelledWidget = deferred(() => slowResolver.promise, false)
    const cancelledView = render(
      <CancelledWidget
        onClose={() => {
          widgetClosed += 1
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.usageClose }))
    expect(widgetClosed).toBe(1)
    slowResolver.resolve({ default: () => <div>Never shown</div> })
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByText('Never shown')).toBeNull()
    cancelledView.unmount()

    // deferred() SurfaceBoundary catches load failure and shows alert
    const BrokenWidget = deferred<object>(() => Promise.reject(new Error('chunk failed')), false)
    const originalConsoleError = console.error
    console.error = () => undefined
    try {
      const brokenView = render(<BrokenWidget label="Broken" />)
      await act(async () => {
        await Promise.resolve()
      })
      expect(screen.getByRole('alert').textContent).toContain(UI_TEXT.surfaceLoadFailed)
      brokenView.unmount()
    } finally {
      console.error = originalConsoleError
      trigger.remove()
    }
  })

  it('remembers and persists settled SectionFrame heights and resets SectionBoundary across section switches', () => {
    let saved: unknown = { snapshot: { modelsSectionHeights: { providers: 240 } } }
    let shouldThrowRead = false
    let shouldThrowSave = false
    const host: HostBridge = {
      post: () => undefined,
      savedState: () => {
        if (shouldThrowRead) throw new Error('storage blocked')
        return saved
      },
      saveState: (next) => {
        if (shouldThrowSave) throw new Error('quota exceeded')
        saved = next
      },
      messages: window,
    }

    expect(rememberedSectionHeight(host, 'providers')).toBe(240)
    expect(rememberedSectionHeight(host, 'models')).toBeUndefined()
    shouldThrowRead = true
    expect(rememberedSectionHeight(host, 'providers')).toBeUndefined()
    shouldThrowRead = false

    const panelState = makePanelState()
    const loadingProviders = render(
      <SectionLoading section="providers" panelState={panelState} host={host} />,
    )
    const providersEl = loadingProviders.container.firstElementChild
    expect(providersEl instanceof HTMLElement ? providersEl.style.height : '').toBe('240px')
    loadingProviders.unmount()

    const loadingModels = render(
      <SectionLoading section="models" panelState={panelState} host={host} />,
    )
    const modelsEl = loadingModels.container.firstElementChild
    expect(modelsEl instanceof HTMLElement ? modelsEl.style.height : '').not.toBe('')
    loadingModels.unmount()

    // SectionFrame measures non-zero settled <section> height and saves to host; error resets on section switch
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = () => ({
      height: 312,
      width: 400,
      top: 0,
      left: 0,
      right: 400,
      bottom: 312,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    const originalConsoleError = console.error
    console.error = () => undefined
    try {
      const view = render(
        <SectionFrame section="models" panelState={panelState} host={host}>
          <Explode shouldThrow={false} />
        </SectionFrame>,
      )
      expect(rememberedSectionHeight(host, 'models')).toBe(312)

      // Save error is swallowed cleanly without crashing render
      shouldThrowSave = true
      view.rerender(
        <SectionFrame section="judge" panelState={panelState} host={host}>
          <Explode shouldThrow={false} />
        </SectionFrame>,
      )
      expect(screen.getByText('Settled content')).toBeTruthy()
      shouldThrowSave = false

      // Render error caught by SectionBoundary, then cleared when switching section
      view.rerender(
        <SectionFrame section="judge" panelState={panelState} host={host}>
          <Explode shouldThrow />
        </SectionFrame>,
      )
      expect(screen.getByRole('alert')).toBeTruthy()
      view.rerender(
        <SectionFrame section="providers" panelState={panelState} host={host}>
          <Explode shouldThrow={false} />
        </SectionFrame>,
      )
      expect(screen.getByText('Settled content')).toBeTruthy()
      view.unmount()
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalRect
      console.error = originalConsoleError
    }
  })
})
