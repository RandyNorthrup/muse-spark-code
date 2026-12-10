import { describe, expect, it } from 'vitest'
import {
  enrichFromRegistries,
  enrichInteractiveLegalScan,
  isRegistryTarget,
  type LegalRegistryTarget,
} from '../../src/runtime/legal/legalRegistry'
import {
  LEGAL_REGISTRY_MAX_QUERIES,
  LEGAL_REGISTRY_RESPONSE_MAX_BYTES,
  LEGAL_RESULT_VERSION,
  UI_TEXT,
} from '../../src/shared/constants'
import type { LegalScanHandle } from '../../src/shared/legalScanEntry'

function makeResponse(body: string, status = 200): Response {
  return new Response(body, { status })
}

function requestUrl(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input
  return input instanceof URL ? input.href : input.url
}

function sampleHandle(targets: readonly LegalRegistryTarget[]): LegalScanHandle {
  return {
    result: {
      version: LEGAL_RESULT_VERSION,
      ruleVersion: '1.0.0',
      dataVersion: '1.0.0',
      scope: '',
      distribution: 'source',
      exclusions: [],
      findings: [],
      incompleteChecks: [],
    },
    registryTargets: targets,
  }
}

describe('legalRegistry real-code workflow', () => {
  it('validates registry targets, bounds queries and response sizes, and enriches npm/PyPI licenses over fetch', async () => {
    // Target validation covers scoped npm, unscoped npm, PyPI, bad ecosystem, bad chars, and length caps.
    expect(isRegistryTarget({ ecosystem: 'npm', name: '@types/node', version: '22.0.0' })).toBe(
      true,
    )
    expect(isRegistryTarget({ ecosystem: 'pypi', name: 'requests', version: '2.32.3' })).toBe(true)
    expect(isRegistryTarget({ ecosystem: 'cargo', name: 'serde', version: '1.0.0' })).toBe(false)
    expect(isRegistryTarget({ ecosystem: 'npm', name: '../escape', version: '1.0.0' })).toBe(false)
    expect(isRegistryTarget({ ecosystem: 'pypi', name: 'bad/name', version: '1.0.0' })).toBe(false)
    expect(isRegistryTarget({ ecosystem: 'npm', name: 'pkg', version: '1.0.0;rm' })).toBe(false)
    expect(isRegistryTarget(null)).toBe(false)

    const requestedUrls: string[] = []
    const fakeFetch: typeof fetch = (input) => {
      const url = requestUrl(input)
      requestedUrls.push(url)
      if (url.includes('@types%2Fnode')) {
        return Promise.resolve(makeResponse(JSON.stringify({ license: 'MIT' })))
      }
      if (url.includes('/pypi/requests/')) {
        return Promise.resolve(
          makeResponse(
            JSON.stringify({ info: { license_expression: 'Apache-2.0', license: 'Apache 2' } }),
          ),
        )
      }
      if (url.includes('/pypi/legacy/')) {
        return Promise.resolve(
          makeResponse(
            JSON.stringify({ info: { license_expression: null, license: 'BSD-3-Clause' } }),
          ),
        )
      }
      if (url.includes('/missing/')) {
        return Promise.resolve(makeResponse('Not Found', 404))
      }
      if (url.includes('/server-err/')) {
        return Promise.resolve(makeResponse('Service Unavailable', 503))
      }
      if (url.includes('/huge/')) {
        return Promise.resolve(makeResponse('x'.repeat(LEGAL_REGISTRY_RESPONSE_MAX_BYTES + 128)))
      }
      if (url.includes('/bad-json/')) {
        return Promise.resolve(makeResponse('{not-json'))
      }
      if (url.includes('/network-err/')) {
        return Promise.reject(new Error('ECONNRESET'))
      }
      return Promise.resolve(makeResponse(JSON.stringify({})))
    }

    const targets: LegalRegistryTarget[] = [
      { ecosystem: 'npm', name: '@types/node', version: '22.0.0' },
      // Duplicate deduped cleanly.
      { ecosystem: 'npm', name: '@types/node', version: '22.0.0' },
      { ecosystem: 'pypi', name: 'requests', version: '2.32.3' },
      { ecosystem: 'pypi', name: 'legacy', version: '1.0.0' },
      { ecosystem: 'npm', name: 'missing', version: '1.0.0' },
      { ecosystem: 'npm', name: 'server-err', version: '1.0.0' },
      { ecosystem: 'npm', name: 'huge', version: '1.0.0' },
      { ecosystem: 'npm', name: 'bad-json', version: '1.0.0' },
      { ecosystem: 'npm', name: 'network-err', version: '1.0.0' },
      { ecosystem: 'npm', name: 'no-license', version: '1.0.0' },
    ]

    const report = await enrichFromRegistries({
      targets,
      fetch: fakeFetch,
      hosts: { npm: '127.0.0.1:4873', pypi: 'localhost:8080' },
    })
    expect(report.enabled).toBe(true)
    expect(report.isTruncated).toBe(false)
    expect(report.queried).toHaveLength(9)
    expect(report.queried[0]).toBe('http://127.0.0.1:4873/@types%2Fnode/22.0.0')
    expect(report.licenses.find((l) => l.target.name === '@types/node')?.license).toBe('MIT')
    expect(report.licenses.find((l) => l.target.name === 'requests')?.license).toBe('Apache-2.0')
    expect(report.licenses.find((l) => l.target.name === 'legacy')?.license).toBe('BSD-3-Clause')
    expect(report.licenses.find((l) => l.target.name === 'missing')?.status).toBe('unknown')
    expect(report.licenses.find((l) => l.target.name === 'server-err')?.status).toBe('error')
    expect(report.licenses.find((l) => l.target.name === 'huge')?.status).toBe('refused')
    expect(report.licenses.find((l) => l.target.name === 'bad-json')?.status).toBe('error')
    expect(report.licenses.find((l) => l.target.name === 'network-err')?.status).toBe('error')
    expect(report.licenses.find((l) => l.target.name === 'no-license')?.status).toBe('unknown')

    // Over-limit targets are skipped with reason 'over-limit' and set isTruncated=true.
    const manyTargets: LegalRegistryTarget[] = Array.from(
      { length: LEGAL_REGISTRY_MAX_QUERIES + 2 },
      (_, idx) => ({ ecosystem: 'npm', name: `pkg-${String(idx)}`, version: '1.0.0' }),
    )
    const truncated = await enrichFromRegistries({
      targets: manyTargets,
      fetch: () => Promise.resolve(makeResponse(JSON.stringify({ license: 'ISC' }))),
    })
    expect(truncated.isTruncated).toBe(true)
    expect(truncated.queried).toHaveLength(LEGAL_REGISTRY_MAX_QUERIES)
    expect(truncated.skipped).toHaveLength(2)
    expect(truncated.skipped[0]?.reason).toBe('over-limit')
  })

  it('enforces interactive opt-in, host disclosure notice, and finding assembly in enrichInteractiveLegalScan', async () => {
    const handle = sampleHandle([
      { ecosystem: 'npm', name: 'zod', version: '4.0.0' },
      { ecosystem: 'pypi', name: 'httpx', version: '0.28.0' },
    ])

    // Empty targets return original result without calling fetch or notice.
    let fetchCalls = 0
    const emptyRes = await enrichInteractiveLegalScan(sampleHandle([]), {
      isOn: () => true,
      isNoticed: () => false,
      notice: () => Promise.resolve(true),
      markNoticed: () => Promise.resolve(),
      fetch: () => {
        fetchCalls += 1
        return Promise.resolve(makeResponse('{}'))
      },
    })
    expect(emptyRes.findings).toEqual([])
    expect(fetchCalls).toBe(0)

    // Feature off or notice declined returns offline result with offline check marker and zero fetches.
    const offRes = await enrichInteractiveLegalScan(handle, {
      isOn: () => false,
      isNoticed: () => true,
      notice: () => Promise.resolve(true),
      markNoticed: () => Promise.resolve(),
      fetch: () => {
        fetchCalls += 1
        return Promise.resolve(makeResponse('{}'))
      },
    })
    expect(offRes.incompleteChecks).toContain(UI_TEXT.legalRegistryOfflineUnknown)
    expect(fetchCalls).toBe(0)

    const declinedRes = await enrichInteractiveLegalScan(handle, {
      isOn: () => true,
      isNoticed: () => false,
      notice: () => Promise.resolve(false),
      markNoticed: () => Promise.resolve(),
      fetch: () => {
        fetchCalls += 1
        return Promise.resolve(makeResponse('{}'))
      },
    })
    expect(declinedRes.incompleteChecks).toContain(UI_TEXT.legalRegistryOfflineUnknown)
    expect(fetchCalls).toBe(0)

    // Accepted disclosure marks unseen hosts and appends registry license findings.
    const noticedHosts: string[] = []
    const enriched = await enrichInteractiveLegalScan(handle, {
      isOn: () => true,
      isNoticed: () => false,
      notice: () => Promise.resolve(true),
      markNoticed: (hosts) => {
        noticedHosts.push(...hosts)
        return Promise.resolve()
      },
      fetch: (input) => {
        fetchCalls += 1
        const url = requestUrl(input)
        const body = JSON.stringify(
          url.includes('npmjs.org')
            ? { license: 'MIT' }
            : { info: { license_expression: 'BSD-3-Clause' } },
        )
        return Promise.resolve(makeResponse(body))
      },
    })
    expect(noticedHosts).toHaveLength(2)
    expect(fetchCalls).toBe(2)
    expect(enriched.findings).toHaveLength(2)
    expect(enriched.findings[0]?.licenseExpression).toBe('MIT')
    expect(enriched.findings[1]?.licenseExpression).toBe('BSD-3-Clause')
    expect(enriched.incompleteChecks).toContain(UI_TEXT.legalRegistryMetadataOnly)
  })
})
