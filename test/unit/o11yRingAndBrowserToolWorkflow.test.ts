// Real-code workflow coverage for src/core/o11y/ringStore.ts, readiness.ts,
// reportFacts.ts, src/core/browser/browserTool.ts, and browserPolicy.ts (zero mocks).
import { describe, expect, it } from 'vitest'
import { O11Y_COMPOSITOR_PING_MAX_MS } from '../../src/shared/constants'
import {
  isAllowedRequest,
  isLoopbackHost,
  isNetworkUrl,
  placeBrowserUrl,
  widenedHost,
} from '../../src/core/browser/browserPolicy'
import {
  allowedHostsFor,
  browserCheckScope,
  browserRefusal,
  browserReportRow,
  browserReportText,
  browserScopeKey,
  extraHostSet,
  placeBrowserCall,
} from '../../src/core/browser/browserTool'
import type { BrowserFailure } from '../../src/core/browser/browserRun'
import { evaluateDesktopReadiness } from '../../src/core/o11y/readiness'
import { desktopReportFacts } from '../../src/core/o11y/reportFacts'
import {
  dayFileName,
  downsamplePoints,
  isDayFileName,
  parseLogLine,
  parseMetricLine,
  parseSpanLine,
  pruneDayFiles,
  pruneLogLines,
  quantizeMetricPoints,
  retentionMs,
  rollupMinuteBuckets,
  sampleTraces,
  shouldKeepTrace,
} from '../../src/core/o11y/ringStore'

describe('O11y ringStore/readiness/reportFacts and browserTool/browserPolicy workflows', () => {
  it('manages o11y day files, retention pruning, metric quantization/rollups, trace sampling, readiness, and report facts', () => {
    const dayMs = Date.UTC(2026, 9, 31, 12, 30, 0)
    expect(dayFileName('metrics', dayMs)).toBe('metrics-2026-10-31.jsonl')
    expect(isDayFileName('metrics-2026-10-31.jsonl', 'metrics')).toBe(true)
    expect(isDayFileName('metrics-2026-10-31.jsonl', 'logs')).toBe(false)
    expect(isDayFileName('foreign-file.jsonl', 'metrics')).toBe(false)

    expect(retentionMs('metrics')).toBeGreaterThan(0)
    expect(retentionMs('logs')).toBeGreaterThan(0)
    expect(retentionMs('traces')).toBeGreaterThan(0)
    expect(retentionMs('crashes')).toBeGreaterThan(0)

    const pruned = pruneDayFiles(
      ['logs-2020-01-01.jsonl', 'logs-2026-10-31.jsonl', 'keep-stranger.jsonl'],
      'logs',
      dayMs,
    )
    expect(pruned).toEqual(['logs-2020-01-01.jsonl'])

    const keptLogs = pruneLogLines(['line-1\n', 'line-2\n', 'line-3\n'], 15)
    expect(keptLogs).toEqual(['line-2\n', 'line-3\n'])

    const quantized = quantizeMetricPoints(
      [
        { at: 60_000, component: 'shell', name: 'cpu', value: 10, attributes: [] },
        { at: 60_500, component: 'shell', name: 'cpu', value: 25, attributes: [] },
        { at: 75_000, component: 'shell', name: 'cpu', value: 50, attributes: [] },
      ],
      10_000,
    )
    expect(quantized).toHaveLength(2)
    expect(quantized[0]?.value).toBe(25)

    const buckets = rollupMinuteBuckets(quantized)
    expect(buckets).toEqual([
      { component: 'shell', name: 'cpu', minute: 1, count: 2, sum: 75, min: 25, max: 50 },
    ])

    // Error trace is always kept; non-error traces sample deterministically
    expect(shouldKeepTrace('a'.repeat(32), true)).toBe(true)
    const sampled = sampleTraces([
      {
        traceId: '1'.repeat(32),
        spanId: '2'.repeat(16),
        component: 'node',
        name: 'err.op',
        startMs: 10,
        endMs: 20,
        error: true,
        attributes: [],
      },
      {
        traceId: '1'.repeat(32),
        spanId: '3'.repeat(16),
        component: 'node',
        name: 'child.op',
        startMs: 12,
        endMs: 18,
        error: false,
        attributes: [],
      },
    ])
    expect(sampled).toHaveLength(2)

    expect(downsamplePoints([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([1, 4, 7])
    expect(downsamplePoints([1, 2], 0)).toEqual([])

    expect(
      parseMetricLine(
        JSON.stringify({ at: 100, component: 'shell', name: 'm', value: 1, attributes: [] }),
      )?.name,
    ).toBe('m')
    expect(
      parseLogLine(
        JSON.stringify({ at: 100, component: 'shell', severity: 9, message: 'ok', attributes: [] }),
      )?.message,
    ).toBe('ok')
    expect(
      parseSpanLine(
        JSON.stringify({
          traceId: 'a'.repeat(32),
          spanId: 'b'.repeat(16),
          component: 'node',
          name: 'op',
          startMs: 1,
          endMs: 2,
          error: false,
          attributes: [],
        }),
      )?.name,
    ).toBe('op')
    expect(parseMetricLine('{bad')).toBeUndefined()

    // Desktop readiness evaluation & report facts
    const readyAll = evaluateDesktopReadiness([
      { component: 'compositor', ready: true, detail: 'ping-ok', pingMs: 5 },
      { component: 'shell', ready: true, detail: 'mapped' },
      { component: 'app', ready: true, detail: 'windows-ok' },
      { component: 'sysd', ready: true, detail: 'connected' },
    ])
    expect(readyAll.ready).toBe(true)

    const slowComp = evaluateDesktopReadiness([
      {
        component: 'compositor',
        ready: true,
        detail: 'slow',
        pingMs: O11Y_COMPOSITOR_PING_MAX_MS + 1,
      },
    ])
    expect(slowComp.ready).toBe(false)

    expect(
      desktopReportFacts({
        electronVersion: '35.0.0',
        chromeVersion: '135.0.0',
        ready: false,
        unreadyComponents: ['shell'],
        crashTotal: 2,
        crashKinds: ['panic'],
        exportOn: false,
      }),
    ).toEqual({
      desktop: {
        electronVersion: '35.0.0',
        chromeVersion: '135.0.0',
        ready: false,
        unreadyComponents: ['shell'],
        crashTotal: 2,
        crashKinds: ['panic'],
        exportOn: false,
      },
    })
  })

  it('places browser URLs, computes scope keys, formats every BrowserFailure refusal, and renders report text/rows', () => {
    expect(isLoopbackHost('localhost')).toBe(true)
    expect(isLoopbackHost('127.0.0.2')).toBe(true)
    expect(isLoopbackHost('[::1]')).toBe(true)
    expect(isLoopbackHost('example.com')).toBe(false)

    expect(widenedHost('Example.COM')).toBe('example.com')
    expect(widenedHost('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000')
    expect(widenedHost('example.com/path')).toBeUndefined()
    expect(widenedHost('*.example.com')).toBeUndefined()

    const extras = extraHostSet(['api.example.com', 'http://127.0.0.1:5173', 'bad host!'])
    expect(extras.has('api.example.com')).toBe(true)
    expect(extras.has('http://127.0.0.1:5173')).toBe(true)

    expect(isNetworkUrl('https://api.example.com/a')).toBe(true)
    expect(isNetworkUrl('data:text/plain,hi')).toBe(false)
    expect(isAllowedRequest('http://localhost:3000/app', new Set(['http://localhost:3000']))).toBe(
      true,
    )
    expect(isAllowedRequest('http://localhost:3000/app', new Set())).toBe(false)
    expect(isAllowedRequest('https://api.example.com/v1', extras)).toBe(true)
    expect(isAllowedRequest('https://evil.example/x', extras)).toBe(false)

    // URL placement: local (explicit dev origin), unlisted dev origin refused, widened, needsWidening, and refused
    expect(placeBrowserUrl('http://127.0.0.1:5173/', extras).kind).toBe('local')
    expect(placeBrowserUrl('http://localhost:3000/', extras).kind).toBe('refused')
    expect(placeBrowserUrl('https://api.example.com/', extras).kind).toBe('widened')
    const needsWiden = placeBrowserUrl('https://docs.example.org/', extras)
    expect(needsWiden.kind).toBe('needsWidening')
    expect(placeBrowserUrl('file:///etc/passwd', extras).kind).toBe('refused')
    expect(placeBrowserUrl('http://user:pass@localhost:3000/', extras).kind).toBe('refused')

    const callOk = placeBrowserCall(
      { url: 'https://docs.example.org/guide', actions: [{ kind: 'click', selector: '#ok' }] },
      extras,
    )
    expect(callOk.ok).toBe(true)
    if (callOk.ok) {
      expect(allowedHostsFor(callOk.placement, ['api.example.com'])).toContain('docs.example.org')
      const scope = browserCheckScope(callOk.placement, ['api.example.com'])
      expect(scope.widenedHost).toBe('docs.example.org')
      expect(browserScopeKey('https://docs.example.org/guide', scope)).toContain('docs.example.org')
    }
    expect(placeBrowserCall({ url: 123 }, extras).ok).toBe(false)
    expect(placeBrowserCall({ url: 'file:///a' }, extras).ok).toBe(false)

    // Refusals for parameterized + fixed failure discriminants
    const samples: BrowserFailure[] = [
      { kind: 'pageFailed', netError: 'net::ERR_CONNECTION_REFUSED' },
      { kind: 'pageFailed', netError: undefined },
      { kind: 'timedOut' },
      { kind: 'preparationTimedOut' },
      { kind: 'noElement', selector: '#missing' },
      { kind: 'cancelled' },
      { kind: 'runtimeMissing' },
      { kind: 'leaked' },
      { kind: 'restartObserved' },
    ]
    for (const failure of samples) {
      const ref = browserRefusal(failure)
      expect(ref.model.length).toBeGreaterThan(0)
      expect(ref.user.length).toBeGreaterThan(0)
    }

    // Report text & row rendering with console/failed/blocked entries and screenshot
    const report = {
      finalUrl: 'http://localhost:3000/done',
      consoleErrors: { shown: ['TypeError: x'], more: 1 },
      failedRequests: { shown: ['http://localhost:3000/api (HTTP 500)'], more: 0 },
      blockedRequests: { shown: ['https://tracker.example/a.js'], more: 0 },
      screenshot: { png: new Uint8Array([137, 80, 78, 71]), width: 1, height: 1 },
    }
    const text = browserReportText('http://localhost:3000/', report, 'deadbeef01234567')
    expect(text).toContain('deadbeef01234567')
    expect(text).toContain('TypeError: x')
    expect(text).toContain('https://tracker.example/a.js')

    const row = browserReportRow('http://localhost:3000/', report)
    expect(row).toContain('http://localhost:3000/')
    expect(row).toContain('TypeError: x')
  })
})
