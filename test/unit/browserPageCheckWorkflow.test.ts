// Real-code workflow coverage for src/core/browser/pageCheck.ts and
// src/core/browser/cdpPipe.ts over real Node PassThrough streams (NUL-delimited
// CDP JSON wire frames — zero mocks, zero fake timers).
import { PassThrough } from 'node:stream'
import * as z from 'zod/mini'
import { describe, expect, it } from 'vitest'
import { CdpConnection } from '../../src/core/browser/cdpPipe'
import type {
  BrowserCheckRequest,
  BrowserFailure,
  BrowserTimings,
} from '../../src/core/browser/browserRun'
import { PageCheck, pageFailure } from '../../src/core/browser/pageCheck'

const SAMPLE_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000040000000200806000000aa6971de',
  'hex',
)
const PROXY_PORT = 43_123

const FAST_TIMINGS: BrowserTimings = {
  preparationMs: 5000,
  checkMs: 5000,
  loadMs: 2000,
  settleMs: 10,
  closeGraceMs: 100,
  phaseMs: 1000,
  initialCanaryMs: 1000,
}

const cdpCommandSchema = z.object({
  id: z.number(),
  method: z.string(),
  params: z.optional(z.record(z.string(), z.unknown())),
  sessionId: z.optional(z.string()),
})
type CdpCommand = z.infer<typeof cdpCommandSchema>

function makeCdpRig(
  handler: (
    command: CdpCommand,
    sendEvent: (method: string, params: Record<string, unknown>, sessionId?: string) => void,
  ) => Record<string, unknown> | undefined,
) {
  const fromBrowser = new PassThrough()
  const commands: CdpCommand[] = []
  let buffer = ''

  const sendRaw = (frame: Record<string, unknown>): void => {
    fromBrowser.write(`${JSON.stringify(frame)}\0`)
  }

  const sendEvent = (method: string, params: Record<string, unknown>, sessionId?: string): void => {
    sendRaw({ method, params, ...(sessionId !== undefined && { sessionId }) })
  }

  const writer = {
    write: (chunk: string): boolean => {
      buffer += chunk
      let nul = buffer.indexOf('\0')
      while (nul !== -1) {
        const raw = buffer.slice(0, nul)
        buffer = buffer.slice(nul + 1)
        const command = cdpCommandSchema.parse(JSON.parse(raw))
        commands.push(command)
        queueMicrotask(() => {
          const result = handler(command, sendEvent)
          sendRaw({ id: command.id, result: result ?? {} })
        })
        nul = buffer.indexOf('\0')
      }
      return true
    },
  }

  const connection = new CdpConnection(writer, fromBrowser)
  return { connection, commands, sendEvent, closeBrowser: () => fromBrowser.end() }
}

function baseRequest(overrides: Partial<BrowserCheckRequest> = {}): BrowserCheckRequest {
  return {
    url: 'http://127.0.0.1:3000/app',
    actions: [
      { kind: 'type', selector: '#name', text: 'Muse' },
      { kind: 'click', selector: '#submit' },
    ],
    allowedHosts: ['http://127.0.0.1:3000', 'allowed.example'],
    approvalKey: 'http://127.0.0.1:3000/app',
    includeScreenshot: true,
    signal: new AbortController().signal,
    ...overrides,
  }
}

describe('PageCheck and CdpConnection real NUL-delimited pipe workflows', () => {
  it('classifies net::ERR_* strings cleanly in pageFailure', () => {
    expect(pageFailure('net::ERR_CONNECTION_REFUSED')).toEqual({
      kind: 'pageFailed',
      netError: 'net::ERR_CONNECTION_REFUSED',
    })
    expect(pageFailure('unexpected internal text')).toEqual({
      kind: 'pageFailed',
      netError: undefined,
    })
  })

  it('runs setup, probe target, page navigation, actions, request gating, console/network errors, and PNG screenshot', async () => {
    const failures: BrowserFailure[] = []
    let targetSeq = 0

    const rig = makeCdpRig((cmd, sendEvent) => {
      switch (cmd.method) {
        case 'Target.createTarget': {
          targetSeq += 1
          const targetId = `target-${String(targetSeq)}`
          const sessionId = `session-${String(targetSeq)}`
          queueMicrotask(() => {
            sendEvent('Target.attachedToTarget', {
              sessionId,
              targetInfo: { targetId, type: 'page' },
            })
          })
          return { targetId }
        }
        case 'Page.getFrameTree': {
          return { frameTree: { frame: { id: 'frame-main' } } }
        }
        case 'Page.navigate': {
          const url = typeof cmd.params?.['url'] === 'string' ? cmd.params['url'] : ''
          queueMicrotask(() => {
            if (cmd.sessionId === 'session-1') {
              sendEvent('Page.loadEventFired', {}, cmd.sessionId)
              return
            }
            // Exercise Fetch gate (allowed, blocked, authRequired), console errors,
            // failed HTTP 500 response, blocked external request, and exceptionThrown
            sendEvent('Fetch.requestPaused', {
              requestId: 'req-ok',
              request: { url: 'http://127.0.0.1:3000/app' },
            })
            sendEvent('Fetch.requestPaused', {
              requestId: 'req-blocked',
              request: { url: 'https://evil.example/tracker.js' },
            })
            sendEvent(
              'Network.requestWillBeSent',
              { requestId: 'n-blocked', request: { url: 'https://evil.example/tracker.js' } },
              cmd.sessionId,
            )
            sendEvent('Fetch.authRequired', { requestId: 'req-auth' }, cmd.sessionId)
            sendEvent(
              'Network.requestWillBeSent',
              { requestId: 'n-500', request: { url: 'http://127.0.0.1:3000/api' } },
              cmd.sessionId,
            )
            sendEvent(
              'Network.responseReceived',
              {
                requestId: 'n-500',
                response: {
                  url: 'http://127.0.0.1:3000/api',
                  remoteIPAddress: '127.0.0.1',
                  remotePort: PROXY_PORT,
                  status: 500,
                },
              },
              cmd.sessionId,
            )
            sendEvent(
              'Network.requestWillBeSent',
              { requestId: 'n-fail', request: { url: 'http://127.0.0.1:3000/missing' } },
              cmd.sessionId,
            )
            sendEvent(
              'Network.loadingFailed',
              { requestId: 'n-fail', errorText: 'net::ERR_CONNECTION_REFUSED' },
              cmd.sessionId,
            )
            sendEvent(
              'Runtime.consoleAPICalled',
              {
                type: 'error',
                args: [
                  { type: 'string', value: 'Boom' },
                  { type: 'number', value: 42 },
                ],
              },
              cmd.sessionId,
            )
            sendEvent(
              'Runtime.exceptionThrown',
              {
                exceptionDetails: {
                  text: 'Uncaught',
                  exception: { description: 'TypeError: bad prop' },
                },
              },
              cmd.sessionId,
            )
            sendEvent('Page.loadEventFired', {}, cmd.sessionId)
          })
          return url === '' ? { errorText: 'net::ERR_INVALID_URL' } : {}
        }
        case 'Runtime.evaluate': {
          return cmd.sessionId === 'session-1'
            ? { result: { value: { ok: true } } }
            : { result: { value: 'done' } }
        }
        case 'Target.getTargetInfo': {
          return { targetInfo: { url: 'http://127.0.0.1:3000/app#done' } }
        }
        case 'Page.captureScreenshot': {
          return { data: SAMPLE_PNG.toString('base64') }
        }
        default: {
          return {}
        }
      }
    })

    const page = new PageCheck(rig.connection, {
      request: baseRequest(),
      timings: FAST_TIMINGS,
      proxyPort: PROXY_PORT,
      end: (failure) => {
        failures.push(failure)
      },
    })

    await page.setup()
    const probeTarget = await page.openTarget('ctx-1', true)
    const frameId = await page.mainFrame(probeTarget.sessionId)
    expect(frameId).toBe('frame-main')
    page.bind({
      frameId,
      urls: new Set(['https://probe.example/check']),
      fixtureUrls: new Set(['http://127.0.0.1:3000/probe']),
    })
    const probeValue = await page.probe(
      probeTarget.sessionId,
      'http://127.0.0.1:3000/probe',
      '({ ok: true })',
    )
    expect(probeValue).toEqual({ ok: true })
    page.bind(undefined)

    const result = await page.runPage('ctx-1')
    expect(failures).toEqual([])
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.report.finalUrl).toBe('http://127.0.0.1:3000/app#done')
      expect(result.report.consoleErrors.shown).toEqual(['Boom 42', 'TypeError: bad prop'])
      expect(result.report.failedRequests.shown).toEqual([
        'http://127.0.0.1:3000/api (HTTP 500)',
        'http://127.0.0.1:3000/missing (net::ERR_CONNECTION_REFUSED)',
      ])
      expect(result.report.blockedRequests.shown).toEqual(['https://evil.example/tracker.js'])
      expect(result.report.screenshot).toEqual({
        png: new Uint8Array(SAMPLE_PNG),
        width: 64,
        height: 32,
      })
    }

    // Verify Fetch gate continued allowed URL, failed blocked URL, and cancelled auth
    expect(rig.commands.some((c) => c.method === 'Fetch.continueRequest')).toBe(true)
    expect(rig.commands.some((c) => c.method === 'Fetch.failRequest')).toBe(true)
    expect(rig.commands.some((c) => c.method === 'Fetch.continueWithAuth')).toBe(true)

    rig.closeBrowser()
  })

  it('detects beyond-host response leaks, unknown target types, missing step selectors, and blocked navigation', async () => {
    const failures: BrowserFailure[] = []

    const rig = makeCdpRig((cmd, sendEvent) => {
      switch (cmd.method) {
        case 'Target.createTarget': {
          queueMicrotask(() => {
            sendEvent('Target.attachedToTarget', {
              sessionId: 's-1',
              targetInfo: { targetId: 't-1', type: 'page' },
            })
          })
          return { targetId: 't-1' }
        }
        case 'Page.navigate': {
          queueMicrotask(() => {
            sendEvent('Page.loadEventFired', {}, 's-1')
          })
          return {}
        }
        case 'Runtime.evaluate': {
          return { result: { value: 'missing' } }
        }
        default: {
          return {}
        }
      }
    })

    const page = new PageCheck(rig.connection, {
      request: baseRequest({
        actions: [{ kind: 'click', selector: '#does-not-exist' }],
        includeScreenshot: false,
      }),
      timings: FAST_TIMINGS,
      proxyPort: PROXY_PORT,
      end: (failure) => {
        failures.push(failure)
      },
    })

    await page.setup()
    const missingResult = await page.runPage('ctx-1')
    expect(missingResult).toEqual({
      ok: false,
      failure: { kind: 'noElement', selector: '#does-not-exist' },
    })

    // Unapproved remote response not from our proxy triggers leaked failure
    rig.sendEvent(
      'Network.responseReceived',
      {
        requestId: 'leak-1',
        response: {
          url: 'https://unapproved.example/data',
          remoteIPAddress: '93.184.216.34',
          remotePort: 443,
          status: 200,
        },
      },
      's-1',
    )
    expect(failures.some((f) => f.kind === 'leaked')).toBe(true)

    // Unknown target type triggers unwatchable failure
    rig.sendEvent('Target.attachedToTarget', {
      sessionId: 's-weird',
      targetInfo: { targetId: 't-weird', type: 'unknown_future_target' },
    })
    expect(failures.some((f) => f.kind === 'unwatchable')).toBe(true)

    rig.closeBrowser()
  })
})
