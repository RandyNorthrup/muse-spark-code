// M132 (D267): real-code verification of Tailscale phone chat control on the
// loopback companion — strict origin/port boundaries, atomic multi-origin
// Host/Origin checks, Funnel and port-collision refusal, real loopback HTTP
// sockets (session exchange, one-time code replay refusal, Tailscale-User-*
// header non-bypass, unbuffered SSE), compact UTF-8 QR output, CLI parsing,
// and the packed `dist/acp.js panel --companion --tailscale-origin` path.
import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { IncomingMessage, request as httpRequest } from 'node:http'
import { Socket } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import * as z from 'zod/mini'
import { withDeadline } from '../../src/core/timeouts'
import { parseCommandLine } from '../../src/runtime/cliArgs'
import { isSameOrigin } from '../../src/runtime/companion/guard'
import { startCompanionServer } from '../../src/runtime/companion/server'
import {
  isFunnelEnabledForOrigin,
  isServePortBusy,
  parseTailscaleServeStatus,
  parseTailscaleStatus,
  probeTailscaleForServe,
} from '../../src/runtime/companion/tailscale'
import {
  formatTailscaleAnnouncement,
  renderCompactQr,
} from '../../src/runtime/companion/tailscaleQr'
import {
  TAILSCALE_MISSING_ERROR,
  TAILSCALE_ORIGIN_ERROR,
  TAILSCALE_PORT_ERROR,
  TailscaleCompanionError,
  isTailscaleDnsName,
  parseTailscaleHttpsPort,
  parseTailscaleOrigin,
  tailscaleHostPort,
  tailscaleLaunchUrl,
  tailscaleOriginFromDnsName,
} from '../../src/runtime/companion/tailscaleOrigin'
import { HTTP_STATUS, PANEL_COMPANION_LIMITS } from '../../src/shared/constants'
import { isolatedRuntimeEnvironment } from './helpers/isolatedRuntimeEnvironment'
import { removeFolder } from './helpers/temporaryFolders'

const TS_ORIGIN = 'https://devbox.tail1a2b.ts.net:8443'
const TS_HOST = 'devbox.tail1a2b.ts.net:8443'
const PLAIN_HTTP_TS_ORIGIN = ['http:', '//devbox.tail1a2b.ts.net'].join('')
const NOOP = () => undefined

function syntheticIncoming(pairs: readonly (readonly [string, string])[]): IncomingMessage {
  const incoming = new IncomingMessage(new Socket())
  const distinct: Record<string, string[]> = {}
  const flat: string[] = []
  for (const [name, value] of pairs) {
    flat.push(name, value)
    const lower = name.toLowerCase()
    distinct[lower] = [...(distinct[lower] ?? []), value]
  }
  incoming.rawHeaders = flat
  incoming.headersDistinct = distinct
  return incoming
}

async function exchangeOnTailscale(port: number, code: string) {
  return await rawHttp({
    port,
    method: 'POST',
    path: '/session',
    headers: {
      Host: TS_HOST,
      Origin: TS_ORIGIN,
      'Sec-Fetch-Site': 'same-origin',
      'X-Muse-Panel': '1',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code }),
  })
}

async function rawHttp(options: {
  readonly port: number
  readonly method: 'GET' | 'POST'
  readonly path: string
  readonly headers: Readonly<Record<string, string>>
  readonly body?: string
}): Promise<{
  readonly status: number
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
  readonly body: string
}> {
  return await new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port: options.port,
        method: options.method,
        path: options.path,
        headers: options.headers,
      },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk: string) => {
          data += chunk
        })
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: data })
        })
      },
    )
    req.on('error', reject)
    if (options.body !== undefined) req.write(options.body)
    req.end()
  })
}

describe('Tailscale origin, port and launch URL validation (M132)', () => {
  it('accepts canonical https://*.ts.net origins and normalizes default 443', () => {
    expect(isTailscaleDnsName('devbox.tail1a2b.ts.net')).toBe(true)
    expect(parseTailscaleOrigin('https://devbox.tail1a2b.ts.net')).toBe(
      'https://devbox.tail1a2b.ts.net',
    )
    expect(parseTailscaleOrigin('https://devbox.tail1a2b.ts.net:443')).toBe(
      'https://devbox.tail1a2b.ts.net',
    )
    expect(parseTailscaleOrigin('https://devbox.tail1a2b.ts.net:8443/')).toBe(TS_ORIGIN)
    expect(tailscaleOriginFromDnsName('DevBox.Tail1A2B.ts.net.', 8443)).toBe(TS_ORIGIN)
    expect(tailscaleOriginFromDnsName('DevBox.Tail1A2B.ts.net.', 443)).toBe(
      'https://devbox.tail1a2b.ts.net',
    )
    expect(tailscaleHostPort('https://devbox.tail1a2b.ts.net')).toEqual({
      host: 'devbox.tail1a2b.ts.net',
      port: '443',
      hostPort: 'devbox.tail1a2b.ts.net:443',
    })
    expect(parseTailscaleHttpsPort('443')).toBe(443)
    expect(parseTailscaleHttpsPort('8443')).toBe(8443)
    expect(parseTailscaleHttpsPort('10000')).toBe(10_000)
    const code = 'a'.repeat(64)
    expect(tailscaleLaunchUrl(TS_ORIGIN, code)).toBe(`${TS_ORIGIN}/#k=${code}`)
  })

  it.each([
    PLAIN_HTTP_TS_ORIGIN,
    'https://100.64.0.1:8443',
    'https://[fd7a:115c:a1e0::1]:8443',
    'https://example.com',
    'https://ts.net',
    'https://tail1a2b.ts.net',
    'https://*.tail1a2b.ts.net',
    'https://devbox.tail1a2b.ts.net/path',
    'https://devbox.tail1a2b.ts.net?k=1',
    'https://devbox.tail1a2b.ts.net#k=1',
    'https://user:pass@devbox.tail1a2b.ts.net',
    ' https://devbox.tail1a2b.ts.net ',
    'not-a-url',
  ])('refuses non-Tailscale or malformed origin %s', (bad) => {
    expect(() => parseTailscaleOrigin(bad)).toThrow(TailscaleCompanionError)
    try {
      parseTailscaleOrigin(bad)
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(TailscaleCompanionError)
      if (error instanceof TailscaleCompanionError) {
        expect(error.code).toBe(TAILSCALE_ORIGIN_ERROR)
      }
    }
  })

  it.each(['80', '8080', '0', '-1', '8443 ', 'abc'])(
    'refuses unsupported Tailscale Serve HTTPS port %s',
    (bad) => {
      try {
        parseTailscaleHttpsPort(bad)
        expect.unreachable('should have refused port')
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(TailscaleCompanionError)
        if (error instanceof TailscaleCompanionError) {
          expect(error.code).toBe(TAILSCALE_PORT_ERROR)
        }
      }
    },
  )
})

describe('Tailscale multi-origin guard and Funnel/busy policy (M132)', () => {
  const loopbackOrigin = 'http://127.0.0.1:41234'
  const allowed = [loopbackOrigin, TS_ORIGIN]

  it('enforces atomic Host + Origin matching across loopback and Tailscale origins', () => {
    expect(
      isSameOrigin(
        syntheticIncoming([
          ['Host', TS_HOST],
          ['Origin', TS_ORIGIN],
          ['Sec-Fetch-Site', 'same-origin'],
        ]),
        allowed,
        true,
      ),
    ).toBe(true)
    expect(
      isSameOrigin(
        syntheticIncoming([
          ['Host', TS_HOST],
          ['Sec-Fetch-Site', 'none'],
        ]),
        allowed,
        false,
      ),
    ).toBe(true)
    // Mixing loopback Host with Tailscale Origin (or vice versa) must refuse.
    expect(
      isSameOrigin(
        syntheticIncoming([
          ['Host', '127.0.0.1:41234'],
          ['Origin', TS_ORIGIN],
          ['Sec-Fetch-Site', 'same-origin'],
        ]),
        allowed,
        true,
      ),
    ).toBe(false)
    expect(
      isSameOrigin(
        syntheticIncoming([
          ['Host', TS_HOST],
          ['Origin', loopbackOrigin],
          ['Sec-Fetch-Site', 'same-origin'],
        ]),
        allowed,
        true,
      ),
    ).toBe(false)
    // Tailscale-User-* identity headers never bypass origin checks.
    expect(
      isSameOrigin(
        syntheticIncoming([
          ['Host', TS_HOST],
          ['Tailscale-User-Login', 'owner@example.com'],
          ['Sec-Fetch-Site', 'cross-site'],
        ]),
        allowed,
        true,
      ),
    ).toBe(false)
  })

  it('detects Funnel exposure and serve port collisions strictly', () => {
    const status = parseTailscaleStatus({
      BackendState: 'Running',
      Self: { DNSName: 'devbox.tail1a2b.ts.net.', Online: true },
    })
    expect(status.BackendState).toBe('Running')
    expect(
      isFunnelEnabledForOrigin(
        parseTailscaleServeStatus({
          AllowFunnel: { 'devbox.tail1a2b.ts.net.:8443': true },
        }),
        TS_ORIGIN,
      ),
    ).toBe(true)
    expect(
      isFunnelEnabledForOrigin(
        parseTailscaleServeStatus({
          AllowFunnel: { 'devbox.tail1a2b.ts.net:443': true, 'devbox.tail1a2b.ts.net:8443': false },
        }),
        TS_ORIGIN,
      ),
    ).toBe(false)
    expect(
      isServePortBusy(
        parseTailscaleServeStatus({
          Web: {
            'devbox.tail1a2b.ts.net:8443': {
              Handlers: { '/': { Proxy: 'http://127.0.0.1:9999' } },
            },
          },
        }),
        TS_ORIGIN,
      ),
    ).toBe(true)
    expect(
      isServePortBusy(
        parseTailscaleServeStatus({
          TCP: { '8443': { TCPForward: '127.0.0.1:9999' } },
        }),
        TS_ORIGIN,
      ),
    ).toBe(true)
    expect(isServePortBusy(parseTailscaleServeStatus({}), TS_ORIGIN)).toBe(false)
  })

  it('ignores a workspace-planted tailscale binary and refuses when CLI is absent', async () => {
    const workspace = realpathSync(mkdtempSync(path.join(tmpdir(), 'ts-probe-')))
    try {
      const planted = path.join(
        workspace,
        process.platform === 'win32' ? 'tailscale.exe' : 'tailscale',
      )
      writeFileSync(planted, 'not-a-real-tailscale')
      await expect(
        probeTailscaleForServe(8443, {
          workspaceRoot: workspace,
          env: { PATH: workspace },
        }),
      ).rejects.toMatchObject({ code: TAILSCALE_MISSING_ERROR })
    } finally {
      await removeFolder(workspace)
    }
  })
})

describe('Tailscale CLI parsing and compact UTF-8 QR rendering (M132)', () => {
  it('parses valid Tailscale flags and refuses invalid combinations', () => {
    const managed = parseCommandLine([
      'panel',
      '--companion',
      '--tailscale',
      '--tailscale-port',
      '443',
    ])
    expect(managed).toEqual({
      command: 'panel',
      options: {
        workspace: '.',
        isVerbose: false,
        transport: 'companion',
        tailscale: { mode: 'serve', httpsPort: 443 },
      },
    })
    const explicit = parseCommandLine(['panel', '--companion', '--tailscale-origin', TS_ORIGIN])
    expect(explicit).toEqual({
      command: 'panel',
      options: {
        workspace: '.',
        isVerbose: false,
        transport: 'companion',
        tailscale: { mode: 'origin', origin: TS_ORIGIN },
      },
    })
    expect(parseCommandLine(['panel', '--stdio', '--tailscale']).command).toBe('invalid')
    expect(parseCommandLine(['panel', '--companion', '--tailscale-port', '8443']).command).toBe(
      'invalid',
    )
    expect(
      parseCommandLine(['panel', '--companion', '--tailscale', '--tailscale-origin', TS_ORIGIN])
        .command,
    ).toBe('invalid')
    expect(
      parseCommandLine(['panel', '--companion', '--tailscale', '--tailscale-port', '8080']).command,
    ).toBe('invalid')
    expect(
      parseCommandLine(['panel', '--companion', '--tailscale-origin', PLAIN_HTTP_TS_ORIGIN])
        .command,
    ).toBe('invalid')
  })

  it('renders a compact half-block QR with quiet zone and handles overflow gracefully', () => {
    const url = tailscaleLaunchUrl(TS_ORIGIN, 'b'.repeat(64))
    const qr = renderCompactQr(url)
    expect(qr).toBeDefined()
    const rows = qr!.split('\n')
    expect(rows.length).toBeGreaterThan(10)
    expect(rows.length).toBeLessThanOrEqual(28)
    const width = rows[0]!.length
    expect(rows.every((line) => line.length === width)).toBe(true)
    // Quiet zone top row is blank spaces.
    expect(rows[0]!.trim()).toBe('')
    expect(qr).toMatch(/[▀▄█]/)
    const announcement = formatTailscaleAnnouncement(url, 'http://127.0.0.1:41234')
    expect(announcement.split('\n', 1)[0]).toBe(url)
    expect(renderCompactQr('x'.repeat(5000))).toBeUndefined()
  })
})

describe('Tailscale loopback companion server on real sockets (M132)', () => {
  it('serves a verified Tailscale HTTPS origin over loopback without auth bypass', async () => {
    const received: string[] = []
    const server = await startCompanionServer({
      allowedOrigins: [TS_ORIGIN],
      limits: PANEL_COMPANION_LIMITS,
      assets: new Map(),
      renderPage: (nonce) => `<!doctype html><script nonce="${nonce}"></script>`,
      handler: {
        inputSchema: z.strictObject({ text: z.string() }),
        outputSchema: z.strictObject({ reply: z.string() }),
        post: (message) => {
          received.push(message.text)
          return Promise.resolve()
        },
        subscribe: (_sessionId, emit) => {
          emit({ reply: 'pong' })
          return NOOP
        },
      },
    })
    try {
      const port = Number(new URL(server.url).port)
      const launch = server.launchUrl(undefined, TS_ORIGIN)
      expect(launch.startsWith(`${TS_ORIGIN}/#k=`)).toBe(true)
      const code = new URL(launch).hash.slice('#k='.length)

      // 1. Initial phone navigation carries viewport-fit=cover and zero CORS.
      const landing = await rawHttp({
        port,
        method: 'GET',
        path: '/',
        headers: { Host: TS_HOST, 'Sec-Fetch-Site': 'none' },
      })
      expect(landing.status).toBe(HTTP_STATUS.ok)
      expect(landing.body).toContain('viewport-fit=cover')
      expect(landing.headers['access-control-allow-origin']).toBeUndefined()

      // 2. Spoofed Tailscale-User-Login never bypasses Bearer auth.
      const unauth = await rawHttp({
        port,
        method: 'POST',
        path: '/post',
        headers: {
          Host: TS_HOST,
          Origin: TS_ORIGIN,
          'Sec-Fetch-Site': 'same-origin',
          'X-Muse-Panel': '1',
          'Content-Type': 'application/json',
          'Tailscale-User-Login': 'owner@example.com',
        },
        body: JSON.stringify({ text: 'bypass' }),
      })
      expect(unauth.status).toBe(HTTP_STATUS.unauthorized)

      // 3. Exchange single-use launch code on Tailscale origin.
      const exchange = await exchangeOnTailscale(port, code)
      expect(exchange.status).toBe(HTTP_STATUS.ok)
      const authHeader = exchange.headers['authorization']
      expect(typeof authHeader).toBe('string')
      const bearer = typeof authHeader === 'string' ? authHeader : ''

      // 4. Replaying the one-time launch code refuses.
      const replay = await exchangeOnTailscale(port, code)
      expect(replay.status).toBe(HTTP_STATUS.forbidden)

      // 5. Cross-origin Host/Origin mix refuses even with valid Bearer.
      const mixed = await rawHttp({
        port,
        method: 'POST',
        path: '/post',
        headers: {
          Host: `127.0.0.1:${String(port)}`,
          Origin: TS_ORIGIN,
          'Sec-Fetch-Site': 'same-origin',
          'X-Muse-Panel': '1',
          Authorization: bearer,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: 'mixed' }),
      })
      expect(mixed.status).toBe(HTTP_STATUS.forbidden)

      // 6. Valid authenticated post on Tailscale origin succeeds.
      const posted = await rawHttp({
        port,
        method: 'POST',
        path: '/post',
        headers: {
          Host: TS_HOST,
          Origin: TS_ORIGIN,
          'Sec-Fetch-Site': 'same-origin',
          'X-Muse-Panel': '1',
          Authorization: bearer,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: 'hello from phone' }),
      })
      expect(posted.status).toBe(HTTP_STATUS.accepted)
      expect(received).toEqual(['hello from phone'])

      // 7. SSE stream disables proxy buffering (`X-Accel-Buffering: no`) and delivers events.
      const sse = await new Promise<{
        readonly status: number
        readonly buffering: string | string[] | undefined
        readonly chunk: string
      }>((resolve, reject) => {
        const req = httpRequest(
          {
            host: '127.0.0.1',
            port,
            method: 'GET',
            path: '/events',
            headers: {
              Host: TS_HOST,
              Origin: TS_ORIGIN,
              'Sec-Fetch-Site': 'same-origin',
              Authorization: bearer,
            },
          },
          (res) => {
            let chunk = ''
            res.setEncoding('utf8')
            res.on('data', (part: string) => {
              chunk += part
              if (!chunk.includes('"pong"')) return
              req.destroy()
              resolve({
                status: res.statusCode ?? 0,
                buffering: res.headers['x-accel-buffering'],
                chunk,
              })
            })
          },
        )
        req.on('error', (error) => {
          if (!req.destroyed) reject(error)
        })
        req.end()
      })
      expect(sse.status).toBe(HTTP_STATUS.ok)
      expect(sse.buffering).toBe('no')
      expect(sse.chunk).toContain('data: {"reply":"pong"}')
    } finally {
      await server.close()
    }
  })

  it('refuses non-Tailscale allowedOrigins before binding a socket', async () => {
    await expect(
      startCompanionServer({
        allowedOrigins: ['https://public.example.com'],
        limits: PANEL_COMPANION_LIMITS,
        assets: new Map(),
        renderPage: () => '',
        handler: {
          inputSchema: z.strictObject({}),
          outputSchema: z.strictObject({}),
          post: () => Promise.resolve(),
          subscribe: () => NOOP,
        },
      }),
    ).rejects.toMatchObject({ code: TAILSCALE_ORIGIN_ERROR })
  })

  it('boots the packed agent with --tailscale-origin, prints QR and exchanges a session', async () => {
    const folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'panel-tailscale-packed-')))
    const workspace = path.join(folder, 'workspace')
    mkdirSync(workspace, { recursive: true })
    const args = [
      path.join(process.cwd(), 'dist', 'acp.js'),
      'panel',
      '--companion',
      '--tailscale-origin',
      TS_ORIGIN,
      '--workspace',
      workspace,
    ]
    const env = {
      ...isolatedRuntimeEnvironment(path.join(folder, 'home'), folder),
      PATH: path.dirname(process.execPath),
    }
    const child: ChildProcessByStdio<null, Readable, Readable> = spawn(process.execPath, args, {
      cwd: workspace,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const stdoutChunks: string[] = []
    const stderrChunks: string[] = []
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      stdoutChunks.push(chunk)
    })
    child.stderr.on('data', (chunk: string) => {
      stderrChunks.push(chunk)
    })
    try {
      await withDeadline(
        (async () => {
          for (;;) {
            if (stdoutChunks.join('').includes('http://127.0.0.1:')) return
            if (child.exitCode !== null) {
              throw new Error(
                `packed tailscale companion exited ${String(child.exitCode)}: ${stderrChunks.join('')}`,
              )
            }
            await new Promise((resolve) => setTimeout(resolve, 20))
          }
        })(),
        30_000,
        'packed tailscale companion never announced its URL and QR',
      )
      const output = stdoutChunks.join('')
      const firstLine = output.split('\n', 1)[0]?.trim() ?? ''
      expect(firstLine.startsWith(`${TS_ORIGIN}/#k=`)).toBe(true)
      expect(output).toMatch(/[▀▄█]/)
      const loopbackMatch = /http:\/\/127\.0\.0\.1:(\d+)/.exec(output)
      expect(loopbackMatch).not.toBeNull()
      const port = Number(loopbackMatch![1])
      const code = new URL(firstLine).hash.slice('#k='.length)
      const exchanged = await exchangeOnTailscale(port, code)
      expect(exchanged.status).toBe(HTTP_STATUS.ok)
      expect(exchanged.headers['authorization']).toMatch(/^Bearer [a-f\d]{64}$/)
      expect(exchanged.body).toContain('viewport-fit=cover')
    } finally {
      child.kill('SIGTERM')
      await new Promise<void>((resolve) => {
        if (child.exitCode !== null) {
          resolve()
          return
        }
        child.once('exit', () => {
          resolve()
        })
      })
      await removeFolder(folder)
    }
  }, 45_000)
})
