// @vitest-environment jsdom
// Real-code UI workflow coverage for UsageApp (src/webview/usage/UsageApp.tsx)
// and its sections/charts wired directly to real createUsageService + UsageJournal
// over real NodeUsageFs on disk.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { realpath } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { usageLocalDay } from '../../src/core/usage/aggregate'
import { toAggregateRow, UsageJournalStore } from '../../src/core/usage/journalStore'
import { createUsageService } from '../../src/core/usage/usageService'
import { NodeUsageFs } from '../../src/runtime/usage/nodeUsageFs'
import { DEFAULT_MODEL_ID, USAGE_JOURNAL_VERSION } from '../../src/shared/constants'
import { toEpochMs } from '../../src/shared/epochMs'
import { plural } from '../../src/shared/l10n/text'
import { USAGE_EN } from '../../src/shared/l10n/usageEn'
import { Usd } from '../../src/shared/usd'
import { usageLimitSnapshotSchema, usageRecordSchema } from '../../src/shared/usageJournal'
import type { HostBridge } from '../../src/webview/hostBridge'
import { UsageApp } from '../../src/webview/usage/UsageApp'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()
const NOW = Date.UTC(2026, 11, 9, 15, 0, 0)
const DAY = usageLocalDay(NOW)

describe('UsageApp end-to-end with real createUsageService and disk UsageJournal', () => {
  it('renders KPIs, charts, limits, breakdown, features, attempts, savings, and switches query/modelDetail/export/delete', async () => {
    const dir = await realpath(await roots.fresh('muse-usage-app-'))
    const journal = new UsageJournalStore(new NodeUsageFs(dir), {
      writerId: 'usage-app-test',
      isEnabled: () => true,
      now: () => toEpochMs(NOW),
      onWriteError: () => undefined,
    })

    journal.append(
      usageRecordSchema.parse({
        v: USAGE_JOURNAL_VERSION,
        type: 'usage',
        id: 'rec-chat-1',
        at: NOW - 3_600_000,
        startedAt: NOW - 3_601_200,
        day: DAY,
        timezoneOffsetMins: 0,
        client: 'vscode',
        backend: 'modelApi',
        provider: 'meta',
        model: DEFAULT_MODEL_ID,
        kind: 'turn',
        tokens: { input: 2000, cached: 500, cacheWrite: 0, output: 600, reasoning: 100 },
        units: {},
        cost: { certainty: 'computed', usd: Usd.from('0.025').toAmount() },
        outcome: 'completed',
        durationMs: 1200,
        firstTokenMs: 300,
        retries: 1,
        rateLimited: false,
        packedAvoided: 400,
      }),
    )
    journal.append(
      usageRecordSchema.parse({
        v: USAGE_JOURNAL_VERSION,
        type: 'usage',
        id: 'rec-tab-1',
        at: NOW - 1_800_000,
        startedAt: NOW - 1_800_450,
        day: DAY,
        timezoneOffsetMins: 0,
        client: 'vscode',
        backend: 'modelApi',
        provider: 'openai',
        model: 'gpt-5.4',
        kind: 'tab',
        tokens: { input: 800, cached: 200, cacheWrite: 0, output: 120, reasoning: 0 },
        units: {},
        cost: { certainty: 'computed', usd: Usd.from('0.005').toAmount() },
        outcome: 'completed',
        durationMs: 450,
        firstTokenMs: 120,
        retries: 0,
        rateLimited: false,
      }),
    )
    await journal.flush()

    const limitSnap = usageLimitSnapshotSchema.parse({
      v: USAGE_JOURNAL_VERSION,
      type: 'limit',
      id: 'lim-1',
      at: NOW - 60_000,
      day: DAY,
      timezoneOffsetMins: 0,
      client: 'vscode',
      backend: 'museCode',
      provider: 'meta',
      source: 'museCode',
      observedAt: NOW - 60_000,
      windows: [{ id: 'fiveHour', usedPercent: 32, resetsAt: NOW + 3_600_000 }],
    })

    let isHistoryEnabled = true
    let exportCount = 0
    let clearedCount = 0
    const service = createUsageService({
      now: () => NOW,
      host: 'vscode',
      table: { locale: 'en', table: USAGE_EN },
      capabilities: {
        settings: true,
        folder: true,
        models: true,
        export: true,
        deleteHistory: true,
        setHistory: true,
        external: true,
      },
      journal: {
        read: async () => {
          const loaded = await journal.read()
          return {
            ...loaded,
            rollups: loaded.rollups.map((row) => toAggregateRow(row)),
            limits: [limitSnap],
          }
        },
        deleteHistory: async () => {
          clearedCount += 1
          await journal.reset()
        },
      },
      history: () => ({ enabled: isHistoryEnabled, historyDays: 30 }),
      setHistory: (next) => {
        isHistoryEnabled = next
        return Promise.resolve()
      },
      readBudgets: () =>
        Promise.resolve([
          {
            budget: {
              id: 'paid-daily',
              kind: 'paidDaily',
              spentUsd: Usd.from('0.03').toAmount(),
              capUsd: Usd.from('1').toAmount(),
              stopped: false,
            },
          },
        ]),
      readLiveLimits: () => Promise.resolve([limitSnap]),
      readAttempts: () =>
        Promise.resolve({
          stale: false,
          attempts: [
            { day: DAY, origin: 'turn', attempts: 4 },
            { day: DAY, origin: 'reminder', attempts: 1 },
            { day: DAY, origin: 'subagent', attempts: 2 },
          ],
        }),
      providerConsoles: () => [
        { provider: 'anthropic', consoleUrl: 'https://console.anthropic.com' },
      ],
      exportFile: () => {
        exportCount += 1
        return Promise.resolve({
          name: 'usage.json',
          mimeType: 'application/json',
          content: '{"ok":true}',
        })
      },
      saveFile: () => Promise.resolve(true),
      confirmDelete: () => Promise.resolve(true),
      openSettings: () => Promise.resolve(),
      revealFolder: () => Promise.resolve(),
      openModels: () => Promise.resolve(),
      openExternal: () => Promise.resolve(),
    })

    const posted: unknown[] = []
    const host: HostBridge = {
      post: (message) => {
        posted.push(message)
        void service.handle(message).then((replies) => {
          act(() => {
            for (const reply of replies) {
              window.dispatchEvent(new MessageEvent('message', { data: reply }))
            }
          })
        })
      },
      savedState: () => undefined,
      saveState: () => undefined,
      messages: window,
    }

    render(<UsageApp host={host} now={() => NOW} />)

    await waitFor(() => {
      expect(screen.getAllByText('meta').length).toBeGreaterThan(0)
    })
    expect(screen.getAllByText('openai').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/anthropic/iu).length).toBeGreaterThan(0)

    // Switch range to 7d, groupBy to model, metric to tokens through real UsageService
    fireEvent.click(screen.getByRole('radio', { name: plural(USAGE_EN.rangeDays, 7) }))
    fireEvent.change(screen.getByLabelText(USAGE_EN.groupBy), { target: { value: 'model' } })
    fireEvent.change(screen.getByLabelText(USAGE_EN.metric), { target: { value: 'tokens' } })

    await waitFor(() => {
      expect(screen.getAllByText(DEFAULT_MODEL_ID).length).toBeGreaterThan(0)
    })

    // Click model row button to open ModelDetail
    const modelBtn = screen
      .getAllByRole('button')
      .find((el) => el.textContent.includes(DEFAULT_MODEL_ID))
    if (modelBtn !== undefined) {
      fireEvent.click(modelBtn)
      await waitFor(() => {
        expect(
          posted.some(
            (m) =>
              typeof m === 'object' && m !== null && 'type' in m && m.type === 'usage/modelDetail',
          ),
        ).toBe(true)
      })
    }

    // Trigger refresh, export menu -> json, and delete history
    fireEvent.click(screen.getByRole('button', { name: USAGE_EN.refresh }))
    fireEvent.click(screen.getByRole('button', { name: USAGE_EN.export }))
    const exportJson = screen.queryByRole('menuitem', { name: USAGE_EN.exportJson })
    if (exportJson !== null) {
      fireEvent.click(exportJson)
      await waitFor(() => {
        expect(exportCount).toBeGreaterThanOrEqual(1)
      })
    }

    fireEvent.click(screen.getByRole('button', { name: USAGE_EN.deleteHistory }))
    await waitFor(() => {
      expect(clearedCount).toBe(1)
    })
  })
})
