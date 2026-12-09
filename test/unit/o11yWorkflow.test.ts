// Real-code workflow coverage for src/core/o11y/export.ts, src/core/o11y/signals.ts,
// src/core/o11y/crash.ts, and src/core/o11y/electron.ts (zero mocks).
import { describe, expect, it } from 'vitest'
import {
  O11Y_EXPORT_RETRY_MAX_ELAPSED_MS,
  O11Y_RECEIVER_HOST,
  O11Y_RECEIVER_PORT,
} from '../../src/shared/constants'
import {
  buildCrashRecord,
  electronCrashReporterOptions,
  isRawCoreName,
  parseCrashLine,
  serializeCrashRecord,
} from '../../src/core/o11y/crash'
import {
  electronMainOtelOptions,
  electronRendererOtelOptions,
  o11yReceiverBaseUrl,
} from '../../src/core/o11y/electron'
import {
  exportBackoffMs,
  isExportGivenUp,
  isRetryableExportStatus,
  o11yExportEndpoint,
  otlpLogsPayload,
  otlpMetricsPayload,
  otlpTracesPayload,
  retryAfterMs,
  splitExportBatches,
} from '../../src/core/o11y/export'
import { ingestOtlpLogs, ingestOtlpMetrics, ingestOtlpTraces } from '../../src/core/o11y/signals'

describe('Observability OTLP ingest/export round-trips, crash scrubbing, and loopback Electron wiring', () => {
  it('validates endpoints, backoff, Retry-After, OTLP ingest/export round-trips, and byte-bounded batching', () => {
    expect(o11yExportEndpoint(undefined)).toEqual({ ok: false, reason: 'off' })
    expect(o11yExportEndpoint('not a url')).toEqual({ ok: false, reason: 'not-url' })
    expect(o11yExportEndpoint('http://collector.example/v1')).toEqual({
      ok: false,
      reason: 'not-https',
    })
    expect(o11yExportEndpoint('https://collector.example/otlp')).toEqual({
      ok: true,
      url: 'https://collector.example/otlp',
    })

    expect(isRetryableExportStatus(429)).toBe(true)
    expect(isRetryableExportStatus(503)).toBe(true)
    expect(isRetryableExportStatus(400)).toBe(false)
    expect(isExportGivenUp(O11Y_EXPORT_RETRY_MAX_ELAPSED_MS)).toBe(true)
    expect(isExportGivenUp(1000)).toBe(false)

    expect(exportBackoffMs(2, undefined, () => 0.5)).toBeGreaterThan(0)
    expect(exportBackoffMs(0, 2500, () => 0)).toBe(2500)
    expect(exportBackoffMs(0, O11Y_EXPORT_RETRY_MAX_ELAPSED_MS * 2, () => 0)).toBe(
      O11Y_EXPORT_RETRY_MAX_ELAPSED_MS,
    )

    const nowMs = 1_700_000_000_000
    expect(retryAfterMs(undefined, nowMs)).toBeUndefined()
    expect(retryAfterMs('12', nowMs)).toBe(12_000)
    expect(retryAfterMs(new Date(nowMs + 5000).toUTCString(), nowMs)).toBe(5000)
    expect(retryAfterMs('invalid-date', nowMs)).toBeUndefined()

    // Ingest -> export -> re-ingest round-trip for metrics, logs, and traces
    const metricsIn = ingestOtlpMetrics({
      resourceMetrics: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'app-main' } }] },
          scopeMetrics: [
            {
              metrics: [
                {
                  name: 'muse.turn.latency',
                  unit: 'ms',
                  gauge: {
                    dataPoints: [
                      {
                        timeUnixNano: '1700000000000000000',
                        asDouble: 42.5,
                        attributes: [{ key: 'mode', value: { stringValue: 'chat' } }],
                      },
                    ],
                  },
                },
                {
                  name: 'muse.turn.count',
                  sum: {
                    dataPoints: [{ timeUnixNano: '1700000000001000000', asInt: '3' }],
                  },
                },
              ],
            },
          ],
        },
      ],
    })
    expect(metricsIn.ok).toBe(true)
    if (!metricsIn.ok) return
    expect(metricsIn.records).toHaveLength(2)
    const metricsPayload = otlpMetricsPayload(metricsIn.records)
    expect(ingestOtlpMetrics(metricsPayload).ok).toBe(true)
    expect(ingestOtlpMetrics({})).toEqual({ ok: false, reason: 'notOtlp' })

    const traceId = 'a'.repeat(32)
    const spanId = 'b'.repeat(16)
    const parentId = 'c'.repeat(16)

    const logsIn = ingestOtlpLogs({
      resourceLogs: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'shell' } }] },
          scopeLogs: [
            {
              logRecords: [
                {
                  timeUnixNano: '1700000000000000000',
                  severityNumber: 9,
                  body: { stringValue: 'Started shell cleanly' },
                  traceId,
                  spanId,
                  attributes: [{ key: 'ok', value: { boolValue: true } }],
                },
              ],
            },
          ],
        },
      ],
    })
    expect(logsIn.ok).toBe(true)
    if (!logsIn.ok) return
    const logsPayload = otlpLogsPayload(logsIn.records)
    expect(ingestOtlpLogs(logsPayload).ok).toBe(true)
    expect(
      ingestOtlpLogs({
        resourceLogs: [
          {
            resource: {
              attributes: [{ key: 'service.name', value: { stringValue: 'unknown-svc' } }],
            },
            scopeLogs: [],
          },
        ],
      }),
    ).toEqual({ ok: false, reason: 'unknownComponent' })

    const tracesIn = ingestOtlpTraces({
      resourceSpans: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'node' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  traceId,
                  spanId,
                  parentSpanId: parentId,
                  name: 'tool.exec',
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000050000000',
                  status: { code: 'STATUS_CODE_ERROR' },
                  attributes: [{ key: 'retries', value: { intValue: 1 } }],
                },
              ],
            },
          ],
        },
      ],
    })
    expect(tracesIn.ok).toBe(true)
    if (!tracesIn.ok) return
    expect(tracesIn.records[0]?.error).toBe(true)
    const tracesPayload = otlpTracesPayload(tracesIn.records)
    expect(ingestOtlpTraces(tracesPayload).ok).toBe(true)

    // Byte-bounded batch splitting keeps single oversized item as its own batch
    const batches = splitExportBatches(
      ['alpha-item', 'beta-item', 'gamma-item'],
      (items) => ({ items }),
      28,
    )
    expect(batches).toEqual([['alpha-item'], ['beta-item'], ['gamma-item']])
  })

  it('builds and parses scrubbed crash records, refuses raw cores, and enforces loopback-only Electron wiring', () => {
    expect(buildCrashRecord({ component: 'bogus', kind: 'panic', code: 'SIGABRT' }, 100)).toEqual({
      ok: false,
      reason: 'unknownComponent',
    })
    expect(buildCrashRecord({ component: 'shell', kind: 'bogus', code: 'SIGABRT' }, 100)).toEqual({
      ok: false,
      reason: 'unknownKind',
    })
    expect(buildCrashRecord({ component: 'shell', kind: 'panic', code: 'SIGABRT' }, -1)).toEqual({
      ok: false,
      reason: 'invalid',
    })

    const built = buildCrashRecord(
      {
        component: 'app-main',
        kind: 'uncaught',
        code: 'TypeError',
        frames: [
          { path: 'src/host/panel.ts', line: 42, column: 7 },
          { symbol: 'muse_shell::bar::render', line: 10 },
          { symbol: 'bad symbol!@#' }, // dropped by scrub
          { line: 0 }, // dropped: neither path nor symbol
        ],
      },
      1_700_000_000_000,
    )
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.record.frames).toHaveLength(2)

    const line = serializeCrashRecord(built.record)
    expect(parseCrashLine(line)).toEqual(built.record)
    expect(parseCrashLine('{broken json')).toBeUndefined()
    expect(parseCrashLine('{"v":2}')).toBeUndefined()

    // Non-token crash code normalizes to unknown
    const weirdCode = buildCrashRecord(
      { component: 'shell', kind: 'signal', code: 'bad sentence with spaces!' },
      100,
    )
    expect(weirdCode.ok).toBe(true)
    if (weirdCode.ok) expect(weirdCode.record.code).toBe('unknown')

    // Electron crash reporter always forces uploadToServer: false and drops submitURL
    expect(
      electronCrashReporterOptions({
        companyName: 'Muse',
        productName: 'Muse Spark Code (Unofficial)',
        submitURL: 'https://evil.example/upload',
        uploadToServer: true,
      }),
    ).toEqual({
      companyName: 'Muse',
      productName: 'Muse Spark Code (Unofficial)',
      uploadToServer: false,
      rateLimit: true,
      compress: true,
    })

    // Raw core / minidump detection
    expect(isRawCoreName('/tmp/core')).toBe(true)
    expect(isRawCoreName('C:\\crashes\\core.1234')).toBe(true)
    expect(isRawCoreName('app.core')).toBe(true)
    expect(isRawCoreName('crash.dmp')).toBe(true)
    expect(isRawCoreName('crash.jsonl')).toBe(false)

    // Electron OTel options enforce loopback only
    expect(o11yReceiverBaseUrl()).toBe(`http://${O11Y_RECEIVER_HOST}:${String(O11Y_RECEIVER_PORT)}`)
    expect(electronMainOtelOptions().tracesUrl).toBe(`${o11yReceiverBaseUrl()}/v1/traces`)
    expect(electronRendererOtelOptions('http://localhost:4318/').logsUrl).toBe(
      'http://localhost:4318/v1/logs',
    )
    expect(() => electronMainOtelOptions('not-a-url')).toThrow(RangeError)
    expect(() => electronRendererOtelOptions('https://remote.example:4318')).toThrow(RangeError)
  })
})
