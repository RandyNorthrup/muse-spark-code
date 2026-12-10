// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgentAttempt, AgentReceipt } from '../../src/shared/agentEvidence'
import type { ItemSnapshot } from '../../src/shared/agentEvents'
import {
  PROMPT_SCHEMA_VERSION,
  SHARE_VIEW_PAGE_ITEMS,
  UI_TEXT,
  USAGE_DETAIL_DAYS,
  USAGE_JOURNAL_VERSION,
} from '../../src/shared/constants'
import { USAGE_TEXT } from '../../src/shared/l10n/usageTable'
import type { WebviewToHostMessage } from '../../src/shared/protocol'
import type { UsagePageState, UsagePageToServiceMessage } from '../../src/shared/usagePage'
import { Usd } from '../../src/shared/usd'
import {
  AgentReceiptBody,
  AgentReceiptDisclosure,
  AgentReceiptHistory,
} from '../../src/webview/components/AgentReceiptBody'
import { ShareView } from '../../src/webview/components/ShareView'
import { PromptLibraryBridge } from '../../src/webview/prompts/PromptLibraryBridge'
import { ModelDetail } from '../../src/webview/usage/ModelDetail'

afterEach(() => {
  cleanup()
})

function makeEmptyTotals(): UsagePageState['totals'] {
  return {
    records: 2,
    tokens: { input: 1000, cached: 200, cacheWrite: 0, output: 400, reasoning: 0 },
    units: {},
    costs: [{ certainty: 'reported', records: 2, usd: Usd.from(0.05).toAmount() }],
    retries: 0,
    rateLimited: 0,
  }
}

function makeUsageState(
  modelDetail: UsagePageState['modelDetail'],
  isModelsCapable = true,
): UsagePageState {
  const totals = makeEmptyTotals()
  return {
    v: USAGE_JOURNAL_VERSION,
    query: { range: '7d', groupBy: 'model', metric: 'cost' },
    generatedAt: 1_700_000_000_000,
    capabilities: {
      settings: true,
      folder: true,
      models: isModelsCapable,
      export: true,
      deleteHistory: true,
      setHistory: true,
      external: true,
    },
    history: {
      enabled: true,
      host: 'vscode',
      detailDays: USAGE_DETAIL_DAYS,
      historyDays: null,
      recordCount: 2,
      newerVersionRecords: 0,
      tornLines: 0,
      inexactRecords: 0,
    },
    totals,
    previousTotals: totals,
    buckets: [],
    breakdown: [],
    features: [],
    limits: [],
    budgets: [],
    unreportedLimits: [],
    attempts: [],
    savings: {},
    ...(modelDetail !== undefined && { modelDetail }),
  }
}

describe('ShareView, AgentReceiptBody, ModelDetail, and PromptLibraryBridge real-code workflows', () => {
  it('renders ShareView metadata, redaction notice, pagination, and item reset', () => {
    const items: ItemSnapshot[] = Array.from({ length: SHARE_VIEW_PAGE_ITEMS + 3 }, (_, index) => ({
      itemId: `item-${String(index)}`,
      kind: 'agentMessage',
      status: 'completed',
      text: `Message body ${String(index)}`,
    }))
    let closed = 0
    const view = render(
      <ShareView
        title="Exported chat"
        exportedAt="2026-12-09T12:00:00Z"
        sourceBackend="modelApi"
        modelId="meta/muse-spark"
        redacted
        items={items}
        onClose={() => {
          closed += 1
        }}
        onOpenLink={() => undefined}
        onCopy={() => undefined}
        onSectionError={() => undefined}
      />,
    )

    expect(screen.getByText(/meta\/muse-spark/)).toBeTruthy()
    expect(screen.getByText(new RegExp(UI_TEXT.shareMarkedRedacted))).toBeTruthy()
    expect(screen.getByText('Message body 0')).toBeTruthy()
    expect(screen.queryByText(`Message body ${String(SHARE_VIEW_PAGE_ITEMS + 2)}`)).toBeNull()

    // Show more loads the remaining items
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.shareShowMore }))
    expect(screen.getByText(`Message body ${String(SHARE_VIEW_PAGE_ITEMS + 2)}`)).toBeTruthy()

    // Non-redacted + new items array resets shown count cleanly
    view.rerender(
      <ShareView
        title="Second export"
        exportedAt="2026-12-09T12:00:00Z"
        sourceBackend="museCode"
        modelId="muse-spark"
        redacted={false}
        items={items.slice(0, 2)}
        onClose={() => {
          closed += 1
        }}
        onOpenLink={() => undefined}
        onCopy={() => undefined}
        onSectionError={() => undefined}
      />,
    )
    expect(screen.queryByRole('button', { name: UI_TEXT.shareShowMore })).toBeNull()
    expect(closed).toBe(0)
    view.unmount()
  })

  it('renders AgentReceiptBody, AgentReceiptHistory, and lazy AgentReceiptDisclosure', () => {
    const emptyReceipt: AgentReceipt = {
      files: [],
      checks: [],
      stopReason: 'normal',
      finalMessage: '',
      unfinished: [],
      truncated: false,
    }
    const emptyView = render(<AgentReceiptBody receipt={emptyReceipt} />)
    expect(screen.getAllByText(UI_TEXT.agentReceiptUnavailable).length).toBeGreaterThanOrEqual(3)
    emptyView.unmount()

    const fullReceipt: AgentReceipt = {
      files: [{ path: 'src/app.ts', added: 12, removed: 4 }],
      checks: [
        { command: 'npm test', exitCode: 0, durationMs: 1200, outcome: 'passed' },
        { command: 'npm run lint', exitCode: 1, outcome: 'failed' },
        { command: 'slow', outcome: 'timedOut' },
        { command: 'cancel', outcome: 'cancelled' },
        { command: 'skip', outcome: 'notRun' },
        { command: 'custom-cmd', outcome: 'other' },
      ],
      stopReason: 'limit',
      finalMessage: 'All edits applied.',
      unfinished: ['Follow up docs'],
      truncated: true,
    }
    const openedFiles: string[] = []
    const attempts: AgentAttempt[] = [{ number: 1, outcome: 'incomplete', receipt: emptyReceipt }]
    let reads = 0
    const view = render(
      <>
        <AgentReceiptHistory attempts={[]} />
        <AgentReceiptDisclosure
          readReceipt={() => {
            reads += 1
            return fullReceipt
          }}
          attempts={attempts}
          onOpenFile={(filePath) => {
            openedFiles.push(filePath)
          }}
        />
      </>,
    )
    expect(reads).toBe(0)
    const details = view.container.querySelector('details')
    if (details === null) throw new Error('expected details')
    details.open = true
    fireEvent(details, new Event('toggle'))
    expect(reads).toBe(1)
    expect(screen.getByText('All edits applied.')).toBeTruthy()
    expect(screen.getByText('Follow up docs')).toBeTruthy()
    expect(screen.getByRole('note').textContent).toBe(UI_TEXT.agentReceiptTruncated)
    fireEvent.click(screen.getByRole('button', { name: 'src/app.ts' }))
    expect(openedFiles).toEqual(['src/app.ts'])
    view.unmount()
  })

  it('renders ModelDetail across absent, unpriced, priced-with-trend, and action states', () => {
    const posted: UsagePageToServiceMessage[] = []
    let closed = 0
    const { container, rerender } = render(
      <ModelDetail
        state={makeUsageState(undefined)}
        post={(msg) => {
          posted.push(msg)
        }}
        onClose={() => {
          closed += 1
        }}
      />,
    )
    expect(container.firstChild).toBeNull()

    const totals = makeEmptyTotals()
    rerender(
      <ModelDetail
        state={makeUsageState({
          provider: 'meta',
          model: 'muse-spark',
          totals,
          trend: [
            {
              at: 1_700_000_000_000,
              day: '2026-12-09',
              totals,
              groups: [{ id: 'meta/muse-spark', label: 'Muse Spark', totals }],
            },
          ],
          price: {
            inputPerMillion: 0.5,
            cachedPerMillion: 0.1,
            cacheWritePerMillion: 0.6,
            cacheWrite1hPerMillion: 0.7,
            cacheWrite12hPerMillion: 0.8,
            outputPerMillion: 1.5,
            source: 'meta-published',
            date: '2026-12-09',
          },
          pricedLater: true,
        })}
        post={(msg) => {
          posted.push(msg)
        }}
        onClose={() => {
          closed += 1
        }}
      />,
    )
    expect(screen.getByText(/meta \/ muse-spark/)).toBeTruthy()
    expect(screen.getByText(USAGE_TEXT.pricedLater)).toBeTruthy()
    expect(screen.getByText(USAGE_TEXT.priceMetaPublished)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: USAGE_TEXT.setPrice }))
    expect(posted).toEqual([{ type: 'usage/openModels', provider: 'meta', model: 'muse-spark' }])
    fireEvent.click(screen.getByRole('button', { name: USAGE_TEXT.close }))
    expect(closed).toBe(1)

    // Unpriced with empty trend & disabled models capability
    rerender(
      <ModelDetail
        state={makeUsageState(
          {
            provider: 'custom',
            model: 'local',
            totals,
            trend: [],
            pricedLater: false,
          },
          false,
        )}
        post={(msg) => {
          posted.push(msg)
        }}
        onClose={() => {
          closed += 1
        }}
      />,
    )
    expect(screen.getByText(USAGE_TEXT.emptyRange)).toBeTruthy()
    expect(screen.getByRole('button', { name: USAGE_TEXT.setPrice }).hasAttribute('disabled')).toBe(
      true,
    )
  })

  it('drives PromptLibraryBridge RPC list, failure handling, and unmount invalidation', async () => {
    const outgoing: WebviewToHostMessage[] = []
    let closed = 0
    const view = render(
      <PromptLibraryBridge
        post={(message) => {
          outgoing.push(message)
        }}
        onClose={() => {
          closed += 1
        }}
      />,
    )
    const firstCall = outgoing[0]
    expect(firstCall?.type).toBe('sharingAction')
    if (firstCall?.type !== 'sharingAction') throw new Error('expected sharingAction')
    expect(firstCall.action).toBe('list')

    // Respond with a valid prompt list over window message event
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'sharingResult',
            id: firstCall.id,
            value: {
              prompts: [
                {
                  schemaVersion: PROMPT_SCHEMA_VERSION,
                  id: 'p1',
                  title: 'Code Review',
                  tags: ['review'],
                  variables: [],
                  scope: 'workspace',
                  createdAt: '2026-12-09T10:00:00Z',
                  updatedAt: '2026-12-09T10:00:00Z',
                  untrusted: false,
                  body: 'Review this patch',
                },
              ],
              hasWorkspace: true,
              canImportLinks: true,
            },
          },
        }),
      )
      await Promise.resolve()
    })
    expect(screen.getByText('Code Review')).toBeTruthy()
    expect(closed).toBe(0)

    view.unmount()
    expect(
      outgoing.some((msg) => msg.type === 'sharingAction' && msg.action === 'invalidate'),
    ).toBe(true)

    // Unreadable list response sets promptStoreDamaged error
    const brokenOutgoing: WebviewToHostMessage[] = []
    const brokenView = render(
      <PromptLibraryBridge
        post={(message) => {
          brokenOutgoing.push(message)
        }}
        onClose={() => undefined}
      />,
    )
    const listCall = brokenOutgoing[0]
    if (listCall?.type !== 'sharingAction') throw new Error('expected sharingAction')
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'sharingResult', id: listCall.id, error: 'disk unreadable' },
        }),
      )
      await Promise.resolve()
    })
    expect(screen.getByText(UI_TEXT.promptStoreDamaged)).toBeTruthy()
    brokenView.unmount()
  })
})
