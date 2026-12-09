import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { startPhoneCompanionBridge } from '../../src/host/phone/phoneCompanionBridge'
import {
  buildPhoneChatAssets,
  renderPhoneChatHtml,
  renderPhoneQrPanelHtml,
} from '../../src/host/phone/phoneCompanionPage'
import {
  phoneInboundSchema,
  phoneOutboundSchema,
  phoneQrWebviewMessageSchema,
  projectHostMessageForPhone,
} from '../../src/host/phone/phoneProtocol'
import type { ChatSurface, ConversationMessage } from '../../src/host/views/chatSurface'
import { SurfaceRegistry } from '../../src/host/vscode/views/surfaceRegistry'
import {
  TAILSCALE_MISSING_ERROR,
  TAILSCALE_ORIGIN_ERROR,
} from '../../src/runtime/companion/tailscaleOrigin'
import { PANEL_COMPANION_LIMITS } from '../../src/shared/constants'
import { collectingLogger } from './helpers/collectingLogger'

const TEMP_DIRS: string[] = []
const TS_ORIGIN = 'https://devbox.tailnet-abc.ts.net:8443'
const PLAIN_HTTP_ORIGIN = ['http:', '//devbox.tailnet-abc.ts.net:8443'].join('')
const SAMPLE_ASSETS = {
  themeCss: ':root{--ms-surface:Canvas;}',
  chatCss: '.phone-shell{height:100dvh;}',
  chatJs: 'console.info("phone");',
} as const
const NOOP = () => undefined

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix))
  TEMP_DIRS.push(dir)
  return dir
}

interface HttpReply {
  readonly status: number
  readonly headers: http.IncomingHttpHeaders
  readonly body: string
}

function sendLoopbackHttp(
  loopbackUrl: string,
  requestPath: string,
  options: {
    readonly method: 'GET' | 'POST'
    readonly headers: Record<string, string>
    readonly body?: string
  },
): Promise<HttpReply> {
  const parsed = new URL(loopbackUrl)
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: Number(parsed.port),
        path: requestPath,
        method: options.method,
        headers: options.headers,
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk)
        })
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        })
      },
    )
    req.on('error', reject)
    if (options.body !== undefined) req.write(options.body)
    req.end()
  })
}

async function exchangeLaunchUrl(
  loopbackUrl: string,
  launchUrl: string,
): Promise<{
  readonly status: number
  readonly bearer: string | undefined
  readonly body: string
}> {
  const parsed = new URL(launchUrl)
  const code = new URLSearchParams(parsed.hash.slice(1)).get('k') ?? ''
  const reply = await sendLoopbackHttp(loopbackUrl, '/session', {
    method: 'POST',
    headers: {
      Host: parsed.host,
      Origin: parsed.origin,
      'Content-Type': 'application/json',
      'X-Muse-Panel': '1',
    },
    body: JSON.stringify({ code }),
  })
  const auth = reply.headers.authorization
  const bearer = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : undefined
  return { status: reply.status, bearer, body: reply.body }
}

async function postAuthenticatedPhone(
  loopbackUrl: string,
  origin: URL,
  bearer: string | undefined,
  payload: unknown,
): Promise<HttpReply> {
  return await sendLoopbackHttp(loopbackUrl, '/post', {
    method: 'POST',
    headers: {
      Host: origin.host,
      Origin: origin.origin,
      Authorization: `Bearer ${bearer ?? ''}`,
      'Content-Type': 'application/json',
      'X-Muse-Panel': '1',
    },
    body: JSON.stringify(payload),
  })
}

afterEach(() => {
  while (TEMP_DIRS.length > 0) {
    const dir = TEMP_DIRS.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

describe('phone companion protocol boundary (M132 Lane B)', () => {
  it('accepts safe conversation commands and rejects privileged host actions', () => {
    expect(phoneInboundSchema.safeParse({ type: 'ready' }).success).toBe(true)
    expect(
      phoneInboundSchema.safeParse({
        type: 'sendMessage',
        localId: 'phone-1',
        text: 'Check status',
      }).success,
    ).toBe(true)
    expect(phoneInboundSchema.safeParse({ type: 'cancelTurn' }).success).toBe(true)
    expect(phoneInboundSchema.safeParse({ type: 'clearConversation' }).success).toBe(true)
    expect(
      phoneInboundSchema.safeParse({
        type: 'decideApproval',
        approvalId: 'a1',
        choiceId: 'allow',
        requirementId: { approvalId: 'a1', sourceIndex: 0 },
      }).success,
    ).toBe(true)
    expect(
      phoneInboundSchema.safeParse({
        type: 'answerQuestion',
        userInputId: 'q1',
        answers: [{ questionId: 'item-1', freeText: 'yes' }],
      }).success,
    ).toBe(true)

    // Privileged host commands must never cross the phone boundary.
    expect(
      phoneInboundSchema.safeParse({ type: 'openExternal', url: 'https://example.com' }).success,
    ).toBe(false)
    expect(phoneInboundSchema.safeParse({ type: 'signOut' }).success).toBe(false)
    expect(
      phoneInboundSchema.safeParse({ type: 'setPermissionMode', mode: 'bypassPermissions' })
        .success,
    ).toBe(false)
    expect(phoneInboundSchema.safeParse({ type: 'runManualHook', name: 'deploy' }).success).toBe(
      false,
    )
    expect(
      phoneInboundSchema.safeParse({
        type: 'sendMessage',
        localId: 'phone-1',
        text: 'hello',
        secretAccepted: true,
      }).success,
    ).toBe(false)
  })

  it('validates VS Code QR panel actions strictly', () => {
    expect(phoneQrWebviewMessageSchema.safeParse({ type: 'copyLink' }).success).toBe(true)
    expect(phoneQrWebviewMessageSchema.safeParse({ type: 'newLink' }).success).toBe(true)
    expect(phoneQrWebviewMessageSchema.safeParse({ type: 'stop' }).success).toBe(true)
    expect(phoneQrWebviewMessageSchema.safeParse({ type: 'restart' }).success).toBe(true)
    expect(phoneQrWebviewMessageSchema.safeParse({ type: 'eval', code: '1' }).success).toBe(false)
  })

  it('projects host messages onto validated phone outbound frames', () => {
    const history = projectHostMessageForPhone({
      type: 'historyLoaded',
      sessionId: 'sess-1',
      name: 'Bugfix session',
      items: [
        {
          itemId: 'i1',
          kind: 'userMessage',
          status: 'completed',
          text: 'Hello from VS Code',
        },
        {
          itemId: 'i2',
          kind: 'agentMessage',
          status: 'completed',
          text: 'Ready to help.',
        },
      ],
      todos: [],
    })
    expect(phoneOutboundSchema.safeParse(history).success).toBe(true)
    expect(history).toMatchObject({
      type: 'history',
      title: 'Bugfix session',
      items: [
        { itemId: 'i1', kind: 'userMessage', text: 'Hello from VS Code' },
        { itemId: 'i2', kind: 'agentMessage', text: 'Ready to help.' },
      ],
    })

    const approval = projectHostMessageForPhone({
      type: 'agentEvent',
      event: {
        type: 'approvalRequested',
        approvalId: 'appr-1',
        itemId: 'tool-1',
        toolName: 'run_shell',
        rawArgs: '{"command":"npm test"}',
        requirementId: { approvalId: 'appr-1', sourceIndex: 0 },
        subject: { kind: 'shell', command: 'npm test' },
        availableChoices: [
          { choiceId: 'allow-once', label: 'Allow once', decision: 'allow', scope: 'once' },
          { choiceId: 'deny', label: 'Deny', decision: 'deny', scope: 'once' },
        ],
        isJudgeEscalated: false,
        isProtectedWrite: false,
      },
    })
    expect(phoneOutboundSchema.safeParse(approval).success).toBe(true)
    expect(approval).toMatchObject({
      type: 'approval',
      approvalId: 'appr-1',
      toolName: 'run_shell',
      detail: 'npm test',
    })
  })
})

describe('phone companion renderers and mobile CSS (M132 Lane B)', () => {
  it('renders a strict-CSP VS Code QR panel with escaped error text and mount data', () => {
    const url = `${TS_ORIGIN}/#k=abcdef0123456789`
    const html = renderPhoneQrPanelHtml({
      locale: 'en',
      cspSource: 'https://vscode-webview.example',
      nonce: '0123456789abcdef0123456789abcdef',
      styleUri: 'https://vscode-webview.example/phoneQr.css',
      scriptUri: 'https://vscode-webview.example/phoneQr.js',
      state: {
        kind: 'ready',
        connected: false,
        launchUrl: url,
        origin: TS_ORIGIN,
        copied: false,
      },
    })
    expect(html).toContain("default-src 'none'")
    expect(html).toContain("script-src 'nonce-0123456789abcdef0123456789abcdef'")
    expect(html).toContain(`data-qr-value="${url}"`)
    expect(html).toContain('data-action="copyLink"')
    expect(html).toContain('data-action="newLink"')
    expect(html).toContain('data-action="stop"')

    const errorHtml = renderPhoneQrPanelHtml({
      locale: 'en',
      cspSource: 'https://vscode-webview.example',
      nonce: '0123456789abcdef0123456789abcdef',
      styleUri: 'https://vscode-webview.example/phoneQr.css',
      scriptUri: 'https://vscode-webview.example/phoneQr.js',
      state: { kind: 'error', detail: '<script>alert(1)</script>' },
    })
    expect(errorHtml).not.toContain('<script>alert(1)</script>')
    expect(errorHtml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
  })

  it('renders mobile-safe chat HTML and ships 100dvh, safe-area inset and 44px touch targets in CSS', () => {
    const html = renderPhoneChatHtml('abcdef0123456789abcdef0123456789', {
      locale: 'en',
      workspaceName: 'demo-repo',
    })
    expect(html).toContain('viewport-fit=cover')
    expect(html).toContain('href="/theme.css"')
    expect(html).toContain('href="/phone.css"')
    expect(html).toContain('src="/phone.js"')
    expect(html).toContain('demo-repo')

    const assets = buildPhoneChatAssets(SAMPLE_ASSETS)
    expect(assets.get('/theme.css')?.contentType).toBe('text/css; charset=utf-8')
    expect(assets.get('/phone.css')?.contentType).toBe('text/css; charset=utf-8')
    expect(assets.get('/phone.js')?.contentType).toBe('text/javascript; charset=utf-8')

    const phoneCss = readFileSync(
      path.join(process.cwd(), 'src', 'webview', 'phoneChat', 'phoneChat.css'),
      'utf8',
    )
    expect(phoneCss).toContain('height: 100dvh;')
    expect(phoneCss).toContain('env(safe-area-inset-bottom, 0)')
    expect(phoneCss).toContain('font-size: 16px;')
    expect(phoneCss).toContain('min-height: 44px;')
  })
})

describe('phone companion live loopback bridge (M132 Lane B)', () => {
  it('refuses closed when Tailscale CLI is missing or planted in workspace', async () => {
    const workspace = makeTempDir('muse-phone-ws-')
    const planted = path.join(
      workspace,
      process.platform === 'win32' ? 'tailscale.exe' : 'tailscale',
    )
    writeFileSync(planted, 'not-tailscale', 'utf8')
    const registry = new SurfaceRegistry()
    const result = await startPhoneCompanionBridge({
      locale: 'en',
      workspaceName: 'demo-repo',
      workspaceRoot: workspace,
      assets: SAMPLE_ASSETS,
      registry,
      onSurfaceReady: NOOP,
      onConversationMessage: NOOP,
      log: collectingLogger([]),
      tailscaleDeps: {
        workspaceRoot: workspace,
        env: { PATH: workspace },
      },
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.code).toBe(TAILSCALE_MISSING_ERROR)
    }
    expect(registry.size).toBe(0)
  })

  it.each([PLAIN_HTTP_ORIGIN, 'https://public.example.com', 'https://100.64.0.1:8443'])(
    'refuses non-Tailscale explicit origin %s before binding or registering a surface',
    async (badOrigin) => {
      const workspace = makeTempDir('muse-phone-bad-')
      const registry = new SurfaceRegistry()
      const result = await startPhoneCompanionBridge({
        locale: 'en',
        workspaceName: 'demo-repo',
        workspaceRoot: workspace,
        assets: SAMPLE_ASSETS,
        explicitOrigin: badOrigin,
        registry,
        onSurfaceReady: NOOP,
        onConversationMessage: NOOP,
        log: collectingLogger([]),
      })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.code).toBe(TAILSCALE_ORIGIN_ERROR)
      }
      expect(registry.size).toBe(0)
    },
  )

  it('exchanges a one-time Tailscale launch link, streams live SSE chat and enforces boundaries', async () => {
    const workspace = makeTempDir('muse-phone-live-')
    const registry = new SurfaceRegistry()
    let readySurface: ChatSurface | undefined
    let restoredAtReady: string | undefined
    const received: ConversationMessage[] = []
    const connectionStates: boolean[] = []

    const started = await startPhoneCompanionBridge({
      locale: 'en',
      workspaceName: 'demo-repo',
      workspaceRoot: workspace,
      assets: SAMPLE_ASSETS,
      explicitOrigin: TS_ORIGIN,
      registry,
      restoredSessionId: 'sess-active-1',
      onSurfaceReady: (surface) => {
        readySurface = surface
        restoredAtReady = surface.takeRestoredSessionId()
        surface.post({
          type: 'sessionInfo',
          modelId: 'muse-ember-1.1',
          sessionId: 'sess-active-1',
        })
      },
      onConversationMessage: (_surface, message) => {
        received.push(message)
      },
      onConnectionChanged: (connected) => {
        connectionStates.push(connected)
      },
      log: collectingLogger([]),
      limits: { ...PANEL_COMPANION_LIMITS, idleTimeoutMs: 60_000 },
    })

    expect(started.ok).toBe(true)
    if (!started.ok) return
    const { bridge } = started
    try {
      expect(registry.size).toBe(1)
      expect(bridge.origin).toBe(TS_ORIGIN)
      expect(bridge.launchUrl.startsWith(`${TS_ORIGIN}/#k=`)).toBe(true)

      // 1. Exchange one-time code over atomic Tailscale Host + Origin.
      const exchanged = await exchangeLaunchUrl(bridge.loopbackUrl, bridge.launchUrl)
      expect(exchanged.status).toBe(200)
      expect(exchanged.bearer).toMatch(/^[a-f\d]{64}$/)
      expect(exchanged.body).toContain('phone-transcript')

      // 2. Replay of one-time code is refused.
      const replayed = await exchangeLaunchUrl(bridge.loopbackUrl, bridge.launchUrl)
      expect(replayed.status).toBe(403)

      // 3. Spoofed Tailscale-User-Login header without bearer is refused.
      const parsedOrigin = new URL(bridge.origin)
      const spoofed = await sendLoopbackHttp(bridge.loopbackUrl, '/post', {
        method: 'POST',
        headers: {
          Host: parsedOrigin.host,
          Origin: parsedOrigin.origin,
          'Content-Type': 'application/json',
          'X-Muse-Panel': '1',
          'Tailscale-User-Login': 'owner@example.com',
        },
        body: JSON.stringify({ type: 'ready' }),
      })
      expect(spoofed.status).toBe(401)

      // 4. Open live SSE /events stream with Bearer token.
      const loopback = new URL(bridge.loopbackUrl)
      const sseFrames: unknown[] = []
      let sseHeaders: http.IncomingHttpHeaders = {}
      const sseRequest = await new Promise<http.ClientRequest>((resolve, reject) => {
        const req = http.request(
          {
            hostname: loopback.hostname,
            port: Number(loopback.port),
            path: '/events',
            method: 'POST',
            headers: {
              Host: parsedOrigin.host,
              Origin: parsedOrigin.origin,
              Authorization: `Bearer ${exchanged.bearer ?? ''}`,
              'Content-Type': 'application/json',
              'X-Muse-Panel': '1',
            },
          },
          (res) => {
            sseHeaders = res.headers
            let buf = ''
            res.on('data', (chunk: Buffer) => {
              buf += chunk.toString('utf8')
              while (buf.includes('\n\n')) {
                const index = buf.indexOf('\n\n')
                const block = buf.slice(0, index)
                buf = buf.slice(index + 2)
                for (const line of block.split('\n')) {
                  if (line.startsWith('data: ')) {
                    sseFrames.push(JSON.parse(line.slice(6)))
                  }
                }
              }
            })
            resolve(req)
          },
        )
        req.on('error', reject)
        req.write('{}')
        req.end()
      })

      try {
        expect(sseHeaders['x-accel-buffering']).toBe('no')
        expect(connectionStates.at(-1)).toBe(true)

        // 5. Send `ready` from phone -> invokes onSurfaceReady with active VS Code sessionId.
        const readyReply = await postAuthenticatedPhone(
          bridge.loopbackUrl,
          parsedOrigin,
          exchanged.bearer,
          { type: 'ready' },
        )
        expect(readyReply.status).toBe(202)
        expect(restoredAtReady).toBe('sess-active-1')
        expect(readySurface).toBeDefined()

        // 6. Push a live assistant delta on the VS Code ChatSurface -> arrives on phone SSE.
        readySurface?.post({
          type: 'agentEvent',
          event: { type: 'textDelta', itemId: 'm1', field: 'text', delta: 'Streaming live!' },
        })
        await new Promise((resolve) => setTimeout(resolve, 40))
        expect(sseFrames).toContainEqual({ type: 'status', modelId: 'muse-ember-1.1' })
        expect(sseFrames).toContainEqual({
          type: 'delta',
          itemId: 'm1',
          field: 'text',
          delta: 'Streaming live!',
        })

        // 7. Send chat message and approval decision from phone -> reach conversation controller.
        const msgReply = await postAuthenticatedPhone(
          bridge.loopbackUrl,
          parsedOrigin,
          exchanged.bearer,
          { type: 'sendMessage', localId: 'p1', text: 'Run tests' },
        )
        expect(msgReply.status).toBe(202)
        expect(received).toContainEqual({
          type: 'sendMessage',
          localId: 'p1',
          text: 'Run tests',
          attachmentIds: [],
        })

        const approvalReply = await postAuthenticatedPhone(
          bridge.loopbackUrl,
          parsedOrigin,
          exchanged.bearer,
          {
            type: 'decideApproval',
            approvalId: 'appr-1',
            choiceId: 'allow-once',
            requirementId: { approvalId: 'appr-1', sourceIndex: 0 },
          },
        )
        expect(approvalReply.status).toBe(202)
        expect(received).toContainEqual({
          type: 'decideApproval',
          approvalId: 'appr-1',
          choiceId: 'allow-once',
          requirementId: { approvalId: 'appr-1', sourceIndex: 0 },
        })

        // 8. Privileged host command from phone is rejected at the HTTP boundary.
        const badReply = await postAuthenticatedPhone(
          bridge.loopbackUrl,
          parsedOrigin,
          exchanged.bearer,
          { type: 'openExternal', url: 'https://example.com' },
        )
        expect(badReply.status).toBe(400)

        // 9. Minting a new QR link rotates the one-time launch code cleanly.
        const secondUrl = bridge.mintNewUrl()
        expect(secondUrl).not.toBe(bridge.launchUrl)
        expect(secondUrl.startsWith(`${TS_ORIGIN}/#k=`)).toBe(true)
        const secondExchange = await exchangeLaunchUrl(bridge.loopbackUrl, secondUrl)
        expect(secondExchange.status).toBe(200)
        expect(secondExchange.bearer).toMatch(/^[a-f\d]{64}$/)
      } finally {
        sseRequest.destroy()
      }
    } finally {
      await bridge.stop()
    }
    expect(registry.size).toBe(0)
  })
})
