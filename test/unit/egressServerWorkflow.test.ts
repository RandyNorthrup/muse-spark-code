import { createConnection } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import type { EgressPolicy } from '../../src/runtime/node/egress/policy'
import {
  startEgressServer,
  type EgressAudit,
  type EgressServer,
} from '../../src/runtime/node/egress/server'
import { EGRESS_CONNECT_HEAD_MAX_BYTES } from '../../src/shared/constants'

const servers: EgressServer[] = []

afterEach(async () => {
  for (const server of servers.splice(0)) await server.close()
})

function sendRawConnect(port: number, payload: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: '127.0.0.1', port })
    const chunks: Buffer[] = []
    socket.on('connect', () => {
      socket.write(payload)
    })
    socket.on('data', (chunk) => {
      chunks.push(chunk)
    })
    socket.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
    socket.on('error', reject)
  })
}

describe('startEgressServer real loopback TCP CONNECT parser and policy enforcement', () => {
  it('enforces HTTP CONNECT framing, source policies, allowlists, metadata/private denials, and unresolved DNS', async () => {
    const audits: EgressAudit[] = []
    let activePolicy: EgressPolicy | undefined = {
      allow: ['127.0.0.1', '169.254.169.254', 'nonexistent.invalid'],
    }
    const server = await startEgressServer({
      addrs: ['127.0.0.1'],
      port: 0,
      policies: () => activePolicy,
      audit: (event) => {
        audits.push(event)
      },
    })
    servers.push(server)

    expect(server.bound).toHaveLength(1)
    const port = server.bound[0]!.port

    // 400 Bad Request: short request line and bad authority (no port / port 0)
    expect(await sendRawConnect(port, 'BADLINE\r\n\r\n')).toContain('400 Bad Request')
    expect(
      await sendRawConnect(port, 'CONNECT example.test HTTP/1.1\r\nHost: example.test\r\n\r\n'),
    ).toContain('400 Bad Request')
    expect(
      await sendRawConnect(port, 'CONNECT example.test:0 HTTP/1.1\r\nHost: example.test\r\n\r\n'),
    ).toContain('400 Bad Request')

    // 405 Method Not Allowed
    expect(
      await sendRawConnect(port, 'GET http://example.test/ HTTP/1.1\r\nHost: example.test\r\n\r\n'),
    ).toContain('405 Method Not Allowed')

    // 431 Request Header Fields Too Large
    const oversized = `CONNECT a.test:443 HTTP/1.1\r\nX-Pad: ${'a'.repeat(EGRESS_CONNECT_HEAD_MAX_BYTES + 16)}\r\n\r\n`
    expect(await sendRawConnect(port, oversized)).toContain('431 Request Header Fields Too Large')

    // unknown-source -> 403 Forbidden
    activePolicy = undefined
    expect(await sendRawConnect(port, 'CONNECT blocked.test:443 HTTP/1.1\r\n\r\n')).toContain(
      '403 Forbidden',
    )
    expect(audits.at(-1)).toMatchObject({ kind: 'connect', verdict: 'unknown-source' })

    // deny-policy -> 403 Forbidden
    activePolicy = { allow: ['127.0.0.1', '169.254.169.254', 'nonexistent.invalid'] }
    expect(await sendRawConnect(port, 'CONNECT not-allowed.test:443 HTTP/1.1\r\n\r\n')).toContain(
      '403 Forbidden',
    )
    expect(audits.at(-1)).toMatchObject({ kind: 'connect', verdict: 'deny-policy' })

    // deny-private (loopback literal resolved locally) -> 403 Forbidden
    expect(await sendRawConnect(port, 'CONNECT 127.0.0.1:443 HTTP/1.1\r\n\r\n')).toContain(
      '403 Forbidden',
    )
    expect(audits.at(-1)).toMatchObject({ kind: 'connect', verdict: 'deny-private' })

    // deny-metadata (cloud metadata literal resolved locally) -> 403 Forbidden
    expect(await sendRawConnect(port, 'CONNECT 169.254.169.254:80 HTTP/1.1\r\n\r\n')).toContain(
      '403 Forbidden',
    )
    expect(audits.at(-1)).toMatchObject({ kind: 'connect', verdict: 'deny-metadata' })

    // unresolved (RFC 2606 .invalid) -> 502 Bad Gateway
    expect(
      await sendRawConnect(port, 'CONNECT nonexistent.invalid:443 HTTP/1.1\r\n\r\n'),
    ).toContain('502 Bad Gateway')
    expect(audits.at(-1)).toMatchObject({ kind: 'connect', verdict: 'unresolved' })
  })
})
