import { describe, expect, it } from 'vitest'
import {
  exportUsageCallsCsv,
  exportUsageJson,
  exportUsageSummaryCsv,
  usageCsvCell,
} from '../../src/core/usage/usageExport'
import { usageLocalDay } from '../../src/core/usage/journalRecord'
import type { UsageJournalRead } from '../../src/core/usage/journalStore'
import { ResourceRecords } from '../../src/core/usage/resourceRecords'
import {
  RESOURCE_GIB_BYTES,
  RESOURCE_HISTORY_MINUTE_MS,
  USAGE_HISTOGRAM_EDGES_MS,
  USAGE_JOURNAL_VERSION,
} from '../../src/shared/constants'
import type {
  ResourceRecord,
  ResourceStatus,
  ResourceTicket,
  ResourceTreeUsage,
} from '../../src/shared/resources'
import type { UsagePageState } from '../../src/shared/usagePage'
import { Usd } from '../../src/shared/usd'

function sampleJournal(day: string): UsageJournalRead {
  return {
    records: [
      {
        v: USAGE_JOURNAL_VERSION,
        type: 'usage',
        id: 'rec-1',
        at: 1_760_000_000_000,
        startedAt: 1_759_999_998_000,
        day,
        timezoneOffsetMins: 480,
        client: 'vscode',
        backend: 'modelApi',
        provider: 'meta',
        model: '=SUM(A1:A2)',
        served: 'muse-ember-1.0',
        kind: 'turn',
        tokens: {
          input: 1200,
          cached: 200,
          cacheWrite: 100,
          cacheWrite5m: 50,
          cacheWrite1h: 25,
          cacheWrite12h: 25,
          output: 300,
          reasoning: 50,
          estimated: false,
        },
        units: { searches: 1, images: 0, audioSeconds: 0 },
        cost: {
          usd: Usd.from(0.0125).toAmount(),
          certainty: 'reported',
          source: 'meta-published',
          date: day,
          apiEquivalentUsd: Usd.from(0.0125).toAmount(),
        },
        outcome: 'completed',
        durationMs: 2000,
        firstTokenMs: 400,
        retries: 0,
        rateLimited: false,
        retryDelayMs: 0,
        session: 'sess-1',
        packedAvoided: 120,
        definitionTokens: 400,
        rulesTokens: 200,
      },
    ],
    limits: [
      {
        v: USAGE_JOURNAL_VERSION,
        type: 'limit',
        id: 'lim-1',
        at: 1_760_000_000_000,
        observedAt: 1_760_000_000_000,
        day,
        timezoneOffsetMins: 480,
        client: 'vscode',
        backend: 'museCode',
        provider: 'meta',
        source: 'museCode',
        windows: [{ id: 'w-5h', label: '5h', usedPercent: 12 }],
      },
    ],
    rollups: [],
    recordCount: 1,
    newerVersionRecords: 0,
    newerVersionFiles: 0,
    tornLines: 1,
    invalidLines: 0,
    inexactRecords: 0,
  }
}

function samplePageState(day: string): UsagePageState {
  const totals = {
    records: 2,
    tokens: {
      input: 2400,
      cached: 400,
      cacheWrite: 100,
      cacheWrite5m: 50,
      cacheWrite1h: 25,
      cacheWrite12h: 25,
      output: 600,
      reasoning: 100,
      estimated: false,
    },
    units: { searches: 1, images: 1, audioSeconds: 0 },
    costs: [
      {
        certainty: 'reported' as const,
        records: 1,
        usd: Usd.from(0.02).toAmount(),
        apiEquivalentUsd: Usd.from(0.02).toAmount(),
      },
      {
        certainty: 'plan' as const,
        records: 1,
        provider: 'meta',
        apiEquivalentUsd: Usd.from(0.01).toAmount(),
      },
    ],
    durationMs: 4000,
    firstTokenMs: 500,
    p50Ms: 1800,
    p95Ms: 2200,
    retries: 1,
    rateLimited: 0,
    packedAvoided: 200,
    definitionTokens: 800,
    rulesTokens: 300,
  }
  return {
    v: USAGE_JOURNAL_VERSION,
    query: { range: 'today', groupBy: 'model', metric: 'cost' },
    generatedAt: 1_760_000_000_000,
    history: {
      enabled: true,
      host: 'vscode',
      detailDays: 30,
      historyDays: null,
      recordCount: 2,
      newerVersionRecords: 0,
      tornLines: 0,
      inexactRecords: 0,
      since: day,
    },
    totals,
    previousTotals: {
      ...totals,
      records: 0,
      costs: [],
    },
    buckets: [],
    breakdown: [
      {
        id: 'meta:muse-ember-1.0',
        label: '+formula"quote',
        provider: 'meta',
        model: 'muse-ember-1.0',
        totals,
      },
      {
        id: 'meta:no-cost',
        label: 'No cost row',
        provider: 'meta',
        model: 'muse-free',
        totals: { ...totals, costs: [] },
      },
    ],
    features: [{ kind: 'turn', totals }],
    limits: [],
    budgets: [],
    unreportedLimits: [],
    attempts: [],
    savings: { cachedTokens: 400, cacheUsd: Usd.from(0.004).toAmount(), packedAvoided: 200 },
  }
}

function makeResourceStatus(atMs: number, overrides?: Partial<ResourceStatus>): ResourceStatus {
  return {
    level: 'normal',
    settings: {
      enabled: true,
      cpuMaxPercent: 80,
      memoryMaxPercent: 85,
      memoryMinFreeGiB: 4,
      gpuMaxPercent: 90,
      diskBusyMaxPercent: 85,
      diskMinFreeGiB: null,
      relocate: 'paired',
    },
    sample: {
      atMs,
      cpuPercent: 40,
      memoryUsedPercent: 50,
      memoryAvailableBytes: 12 * RESOURCE_GIB_BYTES,
      memoryTotalBytes: 32 * RESOURCE_GIB_BYTES,
      gpuPercent: 20,
      diskBusyPercent: 10,
      pressure: null,
    },
    queued: [],
    overrideUntilMs: null,
    ...overrides,
  }
}

describe('usageExport and ResourceRecords real-code workflows', () => {
  it('sanitizes formula CSV cells and exports calls CSV, summary CSV, and JSON with strict range guards', () => {
    // Formula prefixes (=, +, -, @, tab, CR) get a leading apostrophe and embedded quotes double.
    expect(usageCsvCell('=1+1')).toBe(`"'=1+1"`)
    expect(usageCsvCell('+cmd|x')).toBe(`"'+cmd|x"`)
    expect(usageCsvCell('-2+3')).toBe(`"'-2+3"`)
    expect(usageCsvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`)
    expect(usageCsvCell('plain "text"')).toBe(`"plain ""text"""`)
    expect(usageCsvCell(undefined)).toBe('""')

    const now = Date.UTC(2026, 11, 9, 12, 0, 0)
    const today = usageLocalDay(now)
    const journal = sampleJournal(today)
    const state = samplePageState(today)

    const callsCsv = exportUsageCallsCsv(journal, { from: today, to: today }, now)
    expect(callsCsv).toContain('"\'=SUM(A1:A2)"')
    expect(callsCsv.endsWith('\r\n')).toBe(true)

    // Future date, too-old date, and rollup-covered day all refuse exportUsageCallsCsv.
    expect(() => exportUsageCallsCsv(journal, { from: '2020-01-01', to: today }, now)).toThrow(
      'exportRange',
    )
    expect(() => exportUsageCallsCsv(journal, { from: today, to: '2099-01-01' }, now)).toThrow(
      'exportRange',
    )
    const firstRecord = journal.records[0]
    if (firstRecord === undefined) throw new Error('expected first record')
    expect(() =>
      exportUsageCallsCsv(
        {
          ...journal,
          rollups: [
            {
              day: today,
              client: 'vscode',
              backend: 'modelApi',
              provider: 'meta',
              model: 'muse-ember-1.0',
              kind: 'turn',
              records: 1,
              tokens: firstRecord.tokens,
              units: { searches: 0, images: 0, audioSeconds: 0 },
              cost: { certainty: 'reported', usd: Usd.from(0.01).toAmount() },
              retries: 0,
              rateLimited: 0,
              latencyHistogram: Array.from(
                { length: USAGE_HISTOGRAM_EDGES_MS.length + 1 },
                () => 0,
              ),
              durationSamples: 0,
              firstTokenSamples: 0,
            },
          ],
        },
        { from: today, to: today },
        now,
      ),
    ).toThrow('exportRange')

    // Summary CSV writes multi-certainty rows with totals only on row 0 of each group.
    const summaryCsv = exportUsageSummaryCsv(state)
    const summaryLines = summaryCsv.trim().split('\r\n')
    expect(summaryLines).toHaveLength(4)
    expect(summaryLines[1]).toContain('"\'+formula""quote"')
    expect(summaryLines[2]).toContain('"plan"')

    // JSON export includes range-filtered records, limits, rollups, and optional page state.
    const jsonText = exportUsageJson(journal, { from: today, to: today }, state)
    const parsed = JSON.parse(jsonText) as {
      records: unknown[]
      limits: unknown[]
      state?: unknown
      tornLines: number
    }
    expect(parsed.records).toHaveLength(1)
    expect(parsed.limits).toHaveLength(1)
    expect(parsed.tornLines).toBe(1)
    expect(parsed.state).toBeDefined()
  })

  it('aggregates minute averages, memory buckets, CPU deltas, events, and retryable sink failures in ResourceRecords', async () => {
    const appended: ResourceRecord[] = []
    let shouldFailAppend = false
    const baseTicket: ResourceTicket = {
      id: 'tk-1',
      root: { pid: 1001, startTime: 'start-1001' },
      scope: { type: 'group', pgid: 1001 },
      kind: 'check',
      class: 'background',
      sessionId: 'sess-1',
    }
    const workRows: { ticket: ResourceTicket; usage: ResourceTreeUsage | null }[] = [
      {
        ticket: baseTicket,
        usage: { cpuSeconds: 1.5, residentBytes: 100_000_000 },
      },
    ]

    const collector = new ResourceRecords(
      {
        append: async (record) => {
          await Promise.resolve()
          if (shouldFailAppend) throw new Error('disk full')
          appended.push(record)
        },
      },
      {
        read: () => Promise.resolve(workRows),
      },
    )

    expect(collector.current()).toBeUndefined()
    const baseMinute = RESOURCE_HISTORY_MINUTE_MS * 1000

    // Sample 1: ample memory, normal level.
    await collector.sample(makeResourceStatus(baseMinute + 1000))
    const snap1 = collector.current()
    expect(snap1?.minute?.cpuPercent).toBe(40)
    expect(snap1?.minute?.availableMemory).toBe('ample')
    expect(snap1?.work[0]?.cpuSeconds).toBeCloseTo(1.5, 5)

    // Sample 2 in same minute: averages CPU, escalates level to throttle & memory to low, accumulates CPU delta.
    workRows[0] = {
      ticket: baseTicket,
      usage: { cpuSeconds: 2.25, residentBytes: 150_000_000 },
    }
    await collector.sample(
      makeResourceStatus(baseMinute + 20_000, {
        level: 'throttle',
        sample: {
          atMs: baseMinute + 20_000,
          cpuPercent: 80,
          memoryUsedPercent: 70,
          memoryAvailableBytes: Math.round(4.2 * RESOURCE_GIB_BYTES),
          memoryTotalBytes: 32 * RESOURCE_GIB_BYTES,
          gpuPercent: 40,
          diskBusyPercent: 30,
          pressure: null,
        },
      }),
    )
    const snap2 = collector.current()
    expect(snap2?.minute?.cpuPercent).toBe(60)
    expect(snap2?.minute?.level).toBe('throttle')
    expect(snap2?.minute?.availableMemory).toBe('low')
    expect(snap2?.work[0]?.cpuSeconds).toBeCloseTo(2.25, 5)
    expect(snap2?.work[0]?.peakMemoryBytes).toBe(150_000_000)

    // Out-of-order sample refuses without corrupting state.
    await expect(collector.sample(makeResourceStatus(baseMinute + 10_000))).rejects.toThrow(
      /out of order/,
    )

    // Duplicate tree identity in work source refuses cleanly.
    workRows.push({ ticket: baseTicket, usage: null })
    await expect(collector.sample(makeResourceStatus(baseMinute + 25_000))).rejects.toThrow(
      /duplicate tree/,
    )
    workRows.pop()

    // Failed flush retains pending record and retries cleanly on next flush.
    shouldFailAppend = true
    await expect(collector.flush()).rejects.toThrow('disk full')
    shouldFailAppend = false
    await collector.flush()
    expect(appended).toHaveLength(1)

    // Crossing into next minute closes old minute and opens new one (belowFloor memory bucket + null gpu/disk caps).
    await collector.sample(
      makeResourceStatus(baseMinute + RESOURCE_HISTORY_MINUTE_MS + 1000, {
        level: 'pause',
        settings: {
          enabled: true,
          cpuMaxPercent: 80,
          memoryMaxPercent: 85,
          memoryMinFreeGiB: 4,
          gpuMaxPercent: null,
          diskBusyMaxPercent: null,
          diskMinFreeGiB: null,
          relocate: 'paired',
        },
        sample: {
          atMs: baseMinute + RESOURCE_HISTORY_MINUTE_MS + 1000,
          cpuPercent: 95,
          memoryUsedPercent: 92,
          memoryAvailableBytes: 2 * RESOURCE_GIB_BYTES,
          memoryTotalBytes: 32 * RESOURCE_GIB_BYTES,
          gpuPercent: 50,
          diskBusyPercent: 60,
          pressure: null,
        },
      }),
    )
    expect(collector.current()?.minute?.availableMemory).toBe('belowFloor')
    expect(collector.current()?.minute?.gpuPercent).toBeNull()
    expect(collector.current()?.minute?.diskBusyPercent).toBeNull()

    // Discrete resource event appends immediately.
    await collector.event({
      type: 'paused',
      atMs: baseMinute + RESOURCE_HISTORY_MINUTE_MS + 2000,
      kind: 'check',
    })
    expect(appended.some((rec) => rec.event?.type === 'paused')).toBe(true)

    // Disabled status flushes and closes the open minute.
    await collector.sample(
      makeResourceStatus(baseMinute + RESOURCE_HISTORY_MINUTE_MS + 3000, {
        settings: {
          enabled: false,
          cpuMaxPercent: 80,
          memoryMaxPercent: 85,
          memoryMinFreeGiB: null,
          gpuMaxPercent: null,
          diskBusyMaxPercent: null,
          diskMinFreeGiB: null,
          relocate: 'paired',
        },
      }),
    )
    expect(collector.current()).toBeUndefined()
  })
})
