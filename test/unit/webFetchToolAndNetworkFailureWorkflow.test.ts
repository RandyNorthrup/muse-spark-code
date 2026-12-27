import { describe, expect, it } from 'vitest'
import {
  isIdeWebFetchOffered,
  oneQuestionPerUrl,
  unlessCancelled,
} from '../../src/host/ide/webFetchTool'
import {
  connectionFailureCodes,
  describeNetworkFailure,
  failureCodeNames,
  isConnectionFailure,
  networkFailureCodes,
  networkFailureMessage,
} from '../../src/core/networkFailure'
import { SANDBOX_NETWORK_DENIED, UI_TEXT } from '../../src/shared/constants'

function codedError(message: string, code?: string, cause?: unknown): Error {
  const err = new Error(message, cause === undefined ? undefined : { cause })
  if (code !== undefined) Object.assign(err, { code })
  return err
}

describe('webFetchTool and networkFailure real-code workflows', () => {
  it('enforces trust/sandbox offers, URL deduplication, and cancellation guards', async () => {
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
