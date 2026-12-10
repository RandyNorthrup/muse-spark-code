import { describe, expect, it } from 'vitest'
import {
  ideWebFetchTools,
  isIdeWebFetchOffered,
  oneQuestionPerUrl,
  unlessCancelled,
} from '../../src/host/ide/webFetchTool'
import { checkPageUrl } from '../../src/core/web/pageUrl'
import {
  connectionFailureCodes,
  describeNetworkFailure,
  failureCodeNames,
  isConnectionFailure,
  networkFailureCodes,
  networkFailureMessage,
} from '../../src/core/networkFailure'
import type { WebFetchResult } from '../../src/core/web/webFetch'
import { MODEL_TEXT, SANDBOX_NETWORK_DENIED, UI_TEXT } from '../../src/shared/constants'
import { webFetchFailure } from '../../src/core/web/fetchFailure'

function codedError(message: string, code?: string, cause?: unknown): Error {
  const err = new Error(message, cause === undefined ? undefined : { cause })
  if (code !== undefined) Object.assign(err, { code })
  return err
}

function sinkLog(infos: string[]) {
  return {
    trace: () => {
      // Sink.
    },
    info: (m: string) => {
      infos.push(m)
    },
    warn: () => {
      // Sink.
    },
    error: () => {
      // Sink.
    },
  }
}

describe('webFetchTool and networkFailure real-code workflows', () => {
  it('enforces trust/sandbox offers, URL deduplication, cancellation, confirmation, and offset clamping in ideWebFetchTools', async () => {
    expect(isIdeWebFetchOffered(true, 'default')).toBe(true)
    expect(isIdeWebFetchOffered(false, 'default')).toBe(false)
    expect(isIdeWebFetchOffered(true, SANDBOX_NETWORK_DENIED)).toBe(false)

    // oneQuestionPerUrl deduplicates concurrent identical URLs and cleans up after settlement.
    let askCalls = 0
    let pendingAsk = Promise.withResolvers<boolean>()
    const isAllowedOnce = oneQuestionPerUrl<string>(() => {
      askCalls += 1
      pendingAsk = Promise.withResolvers<boolean>()
      return pendingAsk.promise
    })
    const q1 = isAllowedOnce('https://example.com/docs', 'example.com')
    const q2 = isAllowedOnce('https://example.com/docs', 'example.com')
    expect(askCalls).toBe(1)
    pendingAsk.resolve(true)
    expect(await Promise.all([q1, q2])).toEqual([true, true])
    // Subsequent call after settlement asks again.
    const q3 = isAllowedOnce('https://example.com/docs', 'example.com')
    expect(askCalls).toBe(2)
    pendingAsk.resolve(false)
    expect(await q3).toBe(false)

    // unlessCancelled rejects immediately when already aborted or mid-wait when aborted.
    const preAborted = new AbortController()
    preAborted.abort()
    await expect(
      unlessCancelled(() => Promise.resolve('ok'), preAborted.signal, 'pre-cancelled'),
    ).rejects.toThrow('pre-cancelled')

    const midAbort = new AbortController()
    const pending = unlessCancelled(
      () => new Promise<string>(() => undefined),
      midAbort.signal,
      'mid-cancelled',
    )
    midAbort.abort()
    await expect(pending).rejects.toThrow('mid-cancelled')

    // ideWebFetchTools returns empty list when not offered.
    const infos: string[] = []
    let isOffered = false
    let isConfirmed = true
    let shouldDropOfferDuringConfirm = false
    let shouldDropOfferDuringFetch = false
    let fetchOutcome: WebFetchResult = {
      kind: 'moved',
      location: 'https://example.com/a',
      text: 'Page body',
      visibleText: 'Page body',
    }
    let receivedOffset: number | undefined

    const deps = {
      isOffered: () => isOffered,
      checkUrl: checkPageUrl,
      confirm: () => {
        if (shouldDropOfferDuringConfirm) isOffered = false
        return Promise.resolve(isConfirmed)
      },
      fetchPage: (
        _url: string,
        _signal: AbortSignal,
        _isStillOffered?: () => boolean,
        offset?: number,
      ) => {
        receivedOffset = offset
        if (shouldDropOfferDuringFetch) isOffered = false
        return Promise.resolve(fetchOutcome)
      },
      log: sinkLog(infos),
    }

    expect(ideWebFetchTools(deps)).toEqual([])
    isOffered = true
    const [tool] = ideWebFetchTools(deps)
    expect(tool).toBeDefined()
    if (tool === undefined) return

    const ctrl = new AbortController()
    // Invalid args and invalid/private URL fail before confirmation.
    await expect(tool.call({ url: 123 }, ctrl.signal)).rejects.toThrow('invalid arguments')
    await expect(tool.call({ url: 'http://127.0.0.1/secret' }, ctrl.signal)).rejects.toThrow()

    // Declined modal throws webFetchDeclined and logs host.
    isConfirmed = false
    await expect(tool.call({ url: 'https://example.com/a' }, ctrl.signal)).rejects.toThrow(
      MODEL_TEXT.webFetchDeclined,
    )
    expect(infos.some((line) => line.includes('example.com'))).toBe(true)

    // Trust revoked while modal open throws webFetchNotOffered.
    isConfirmed = true
    shouldDropOfferDuringConfirm = true
    await expect(tool.call({ url: 'https://example.com/a' }, ctrl.signal)).rejects.toThrow(
      MODEL_TEXT.webFetchNotOffered,
    )
    shouldDropOfferDuringConfirm = false

    // Trust revoked during fetch throws webFetchNotOffered.
    isOffered = true
    shouldDropOfferDuringFetch = true
    await expect(tool.call({ url: 'https://example.com/a' }, ctrl.signal)).rejects.toThrow(
      MODEL_TEXT.webFetchNotOffered,
    )
    shouldDropOfferDuringFetch = false

    // Fetch failure propagates reason; happy path clamps offset and returns text.
    isOffered = true
    fetchOutcome = { kind: 'failed', failure: webFetchFailure('tooLarge') }
    await expect(tool.call({ url: 'https://example.com/a' }, ctrl.signal)).rejects.toThrow()

    fetchOutcome = {
      kind: 'moved',
      location: 'https://example.com/a',
      text: 'Fetched content',
      visibleText: 'Fetched content',
    }
    expect(await tool.call({ url: 'https://example.com/a', offset: 12.9 }, ctrl.signal)).toBe(
      'Fetched content',
    )
    expect(receivedOffset).toBe(12)

    expect(await tool.call({ url: 'https://example.com/a', offset: -5 }, ctrl.signal)).toBe(
      'Fetched content',
    )
    expect(receivedOffset).toBe(0)
  })

  it('classifies TLS, proxy 407/403, unreachable, and generic network error cause chains with redaction', () => {
    // 1. Certificate failure with nested cause chain and redaction.
    const tlsLeaf = codedError(
      'unable to verify leaf signature sk-ant-secret12345678901234567890',
      'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    )
    const tlsTop = codedError('fetch failed', undefined, tlsLeaf)
    const tlsFailure = describeNetworkFailure(tlsTop)
    expect(tlsFailure.kind).toBe('certificate')
    expect(tlsFailure.detail).toContain('UNABLE_TO_VERIFY_LEAF_SIGNATURE')
    expect(tlsFailure.detail).not.toContain('sk-ant-secret12345678901234567890')
    expect(isConnectionFailure(tlsTop)).toBe(true)
    expect(connectionFailureCodes(tlsTop)).toEqual(['UNABLE_TO_VERIFY_LEAF_SIGNATURE'])
    expect(networkFailureCodes(tlsTop)).toBe('fetch failed: UNABLE_TO_VERIFY_LEAF_SIGNATURE')
    expect(failureCodeNames(tlsTop)).toBe('Error: UNABLE_TO_VERIFY_LEAF_SIGNATURE')
    expect(networkFailureMessage(tlsTop, 'vscode')).toContain(UI_TEXT.networkUntrustedCertificate)
    expect(networkFailureMessage(tlsTop, 'agent')).toContain(UI_TEXT.acpNetworkUntrustedCertificate)

    // 2. Proxy 407 (credentials) vs Proxy 403 (refused).
    const proxy407 = codedError(
      'fetch failed',
      undefined,
      codedError('Proxy response (407) !== 200 when HTTP Tunneling'),
    )
    expect(describeNetworkFailure(proxy407).kind).toBe('proxyCredentials')
    expect(describeNetworkFailure(proxy407).proxyStatus).toBe(407)
    expect(networkFailureMessage(proxy407, 'vscode')).toContain(UI_TEXT.networkProxyCredentials)
    expect(networkFailureMessage(proxy407, 'agent')).toContain(UI_TEXT.acpNetworkProxyCredentials)

    const proxy403 = codedError(
      'fetch failed',
      undefined,
      codedError('Proxy response (403) !== 200 when HTTP Tunneling'),
    )
    expect(describeNetworkFailure(proxy403).kind).toBe('proxyRefused')
    expect(describeNetworkFailure(proxy403).proxyStatus).toBe(403)
    expect(networkFailureMessage(proxy403, 'vscode')).toContain('403')

    // 3. Unreachable socket error.
    const unreachable = codedError(
      'fetch failed',
      undefined,
      codedError('connect ECONNREFUSED 1.2.3.4', 'ECONNREFUSED'),
    )
    expect(describeNetworkFailure(unreachable).kind).toBe('unreachable')
    expect(networkFailureMessage(unreachable, 'vscode')).toContain(UI_TEXT.networkUnreachable)
    expect(networkFailureMessage(unreachable, 'agent')).toContain(UI_TEXT.acpNetworkUnreachable)

    // 4. Non-connection error, non-Error causes, and deep chain bound.
    const plain = new Error('budget exceeded')
    expect(describeNetworkFailure(plain).kind).toBe('other')
    expect(isConnectionFailure(plain)).toBe(false)
    expect(networkFailureMessage(plain)).toBe('budget exceeded')
    expect(failureCodeNames('raw-string')).toBe('string')
    expect(describeNetworkFailure(codedError('outer', undefined, 502)).detail).toBe('outer: 502')
    expect(describeNetworkFailure(codedError('outer', undefined, { x: 1 })).detail).toBe(
      'outer: object',
    )

    let deep: Error = new Error('leaf')
    for (let i = 0; i < 20; i += 1) {
      deep = new Error(`layer-${String(i)}`, { cause: deep })
    }
    expect(failureCodeNames(deep).split(': ').length).toBeLessThanOrEqual(10)
  })
})
