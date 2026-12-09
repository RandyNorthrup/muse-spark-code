import { Socket } from 'node:net'
import { describe, expect, it } from 'vitest'
import { startProbeFixture } from '../../src/core/browser/canaries'
import { startCheckProxy, type ProxyObservation } from '../../src/core/browser/checkProxy'

const HTTP = 'http:'

function sendRaw(port: number, payload: string): Promise<string> {
  return new Promise((resolve) => {
    const socket = new Socket()
    let data = ''
    const finish = (value: string): void => {
      socket.destroy()
      resolve(value)
    }
    socket.setTimeout(5000, () => {
      finish(`timeout:${data}`)
    })
    socket.once('error', (error) => {
      finish(`error:${error.message}`)
    })
    socket.connect(port, '127.0.0.1', () => {
      socket.write(payload)
    })
    socket.on('data', (chunk) => {
      data += chunk.toString('utf8')
    })
    socket.once('end', () => {
      finish(data)
    })
  })
}

describe('startCheckProxy probe forwarding, challenge/auth stripping, and confinement refusals', () => {
  it('forwards allowProbe traffic to real ProbeFixture, strips auth/challenge headers, enforces Host/URL/CONNECT/private/machine guards', async () => {
    const fixture = await startProbeFixture(process.platform, () => undefined)
    const nonce = 'nonce-b15-probe'
    const phase = await fixture.open(nonce)

    const proxy = await startCheckProxy(
      {
        url: `${HTTP}//127.0.0.1:${String(phase.port)}/`,
        explicitHosts: ['widened.example', 'v6.example', `127.0.0.1:${String(phase.port)}`],
        approvalKey: 'b15-proxy-workflow',
      },
      (host) => {
        if (host === 'widened.example') return Promise.resolve('10.0.0.5')
        if (host === 'v6.example') return Promise.resolve('2001:db8::1')
        return Promise.resolve('127.0.0.1')
      },
      () => Promise.resolve({ isKnown: false, detail: 'unknown-nat64' }),
      () => Promise.resolve([`${HTTP}//127.0.0.1:7125/`]),
    )
    const seen: ProxyObservation[] = []
    const stopObserve = proxy.observe((record) => {
      seen.push(record)
    })
    const proxyPort = Number(new URL(proxy.endpoint).port)
    const revokeProbe = proxy.allowProbe?.(phase)

    try {
      // 1. Forward allowProbe HTML page through real ProbeFixture while stripping Authorization & Connection-nominated headers
      const pageRes = await sendRaw(
        proxyPort,
        `GET ${HTTP}//127.0.0.1:${String(phase.port)}/${nonce}/p HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${String(phase.port)}\r\n` +
          `Authorization: Basic dXNlcjpwYXNz\r\n` +
          `Proxy-Authorization: Basic dXNlcjpwYXNz\r\n` +
          `Connection: X-Custom-Hop\r\n` +
          `X-Custom-Hop: drop-me\r\n\r\n`,
      )
      expect(pageRes.startsWith('HTTP/1.1 200')).toBe(true)
      expect(pageRes).toContain('<!doctype html>')
      expect(fixture.authorizations).toBe(0)

      // 2. Forward allowProbe challenge path: proxy strips WWW-Authenticate and records challengeStripped: true
      const authRes = await sendRaw(
        proxyPort,
        `GET ${HTTP}//127.0.0.1:${String(phase.port)}/${nonce}/a HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${String(phase.port)}\r\n\r\n`,
      )
      expect(authRes.startsWith('HTTP/1.1 401')).toBe(true)
      expect(authRes.toLowerCase()).not.toContain('www-authenticate')
      expect(seen.some((entry) => entry.forwarded && entry.challengeStripped)).toBe(true)

      // 3. Revoking probe causes non-dev private target to fail if outside explicitHosts; Host mismatch refuses 403
      revokeProbe?.()
      const hostMismatch = await sendRaw(
        proxyPort,
        `GET ${HTTP}//127.0.0.1:${String(phase.port)}/${nonce}/p HTTP/1.1\r\n` +
          `Host: other.example\r\n\r\n`,
      )
      expect(hostMismatch.startsWith('HTTP/1.1 403')).toBe(true)

      // 4. URL credentials and fragments are refused 403
      const withCreds = await sendRaw(
        proxyPort,
        `GET ${HTTP}//user:pass@127.0.0.1:${String(phase.port)}/ HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${String(phase.port)}\r\n\r\n`,
      )
      expect(withCreds.startsWith('HTTP/1.1 403')).toBe(true)

      const withFragment = await sendRaw(
        proxyPort,
        `GET ${HTTP}//127.0.0.1:${String(phase.port)}/#frag HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${String(phase.port)}\r\n\r\n`,
      )
      expect(withFragment.startsWith('HTTP/1.1 403')).toBe(true)

      // 5. Widened host resolving to private IPv4 (10.0.0.5) is denied 403
      const privateDenied = await sendRaw(
        proxyPort,
        `GET ${HTTP}//widened.example/ HTTP/1.1\r\nHost: widened.example\r\n\r\n`,
      )
      expect(privateDenied.startsWith('HTTP/1.1 403')).toBe(true)

      // 6. Widened host resolving to IPv6 when NAT64 discovery is unknown is denied 403
      const v6Denied = await sendRaw(
        proxyPort,
        `GET ${HTTP}//v6.example/ HTTP/1.1\r\nHost: v6.example\r\n\r\n`,
      )
      expect(v6Denied.startsWith('HTTP/1.1 403')).toBe(true)

      // 7. CONNECT to widened private IPv4 is denied 403
      const connectPrivate = await sendRaw(
        proxyPort,
        'CONNECT widened.example:443 HTTP/1.1\r\nHost: widened.example:443\r\n\r\n',
      )
      expect(connectPrivate.startsWith('HTTP/1.1 403')).toBe(true)

      // 8. Non-canonical CONNECT (with credentials or path) is denied 403
      const connectBad = await sendRaw(
        proxyPort,
        'CONNECT user@widened.example:443 HTTP/1.1\r\n\r\n',
      )
      expect(connectBad.startsWith('HTTP/1.1 403')).toBe(true)

      // 9. Explicit dev origin matching a registered machine host (127.0.0.1) is denied 403 after probe revocation
      const registeredMachineDenied = await sendRaw(
        proxyPort,
        `GET ${HTTP}//127.0.0.1:${String(phase.port)}/other HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${String(phase.port)}\r\n\r\n`,
      )
      expect(registeredMachineDenied.startsWith('HTTP/1.1 403')).toBe(true)
    } finally {
      stopObserve()
      await proxy.close()
      await fixture.close()
    }
  })
})
