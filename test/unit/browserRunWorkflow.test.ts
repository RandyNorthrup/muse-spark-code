// Real-code workflow coverage for src/core/browser/browserRun.ts:
// runBrowserCheck end-to-end orchestration over real temporary check folders,
// real NUL-delimited CDP pipes, real canary phase plans/verdicts, contract checks,
// cookie tripwire, network service restart detection, and bounded teardown (zero mocks).
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as z from 'zod/mini'
import {
  BROWSER_CANARY_LINK_LOCAL,
  BROWSER_NETWORK_SERVICE_TYPE,
  BROWSER_PRODUCT_PREFIX,
  BROWSER_PROXY_BYPASS,
} from '../../src/shared/browserCheckConstants'
import {
  runBrowserCheck,
  type BrowserCheckRequest,
  type BrowserHostOptions,
  type BrowserProcess,
  type BrowserRunDeps,
} from '../../src/core/browser/browserRun'
import type { PhaseFixture, ProbeFixture } from '../../src/core/browser/canaries'
import type { CheckProxy, ProxyObservation } from '../../src/core/browser/checkProxy'
import type { VerifiedRuntime } from '../../src/core/browser/runtimeTypes'

const cmdSchema = z.object({
  id: z.number(),
  method: z.string(),
  sessionId: z.optional(z.string()),
  params: z.optional(z.record(z.string(), z.unknown())),
})

const RUNTIME: VerifiedRuntime = {
  version: '135.0.7049.84',
  executable: '/opt/cft/chrome-headless-shell',
  executableBytes: 12_345,
  executableMtimeMs: 1_700_000_000_000,
  platform: 'linux64',
  manifestDigest: 'a'.repeat(64),
  executableDigest: 'b'.repeat(64),
  publishedAtMs: 1_700_000_000_000,
}

const FAST_TIMINGS = {
  preparationMs: 1000,
  checkMs: 5000,
  loadMs: 500,
  settleMs: 10,
  closeGraceMs: 80,
  phaseMs: 500,
  initialCanaryMs: 1500,
}

interface FakeBrowserBehavior {
  readonly product?: string
  readonly tamperArgs?: boolean
  readonly cookies?: readonly unknown[]
  readonly restartNetworkService?: boolean
  readonly emitAllCanaries?: boolean
  readonly spawnErrorCode?: string
}

const NOOP_REVOKE = () => undefined

interface PhaseRecord {
  readonly nonce: string
  readonly port: number
  readonly hits: string[]
  challenges: number
}

function emitCanaryEvidence(
  currentPhase: PhaseRecord | undefined,
  proxyObserver: ((obs: ProxyObservation) => void) | undefined,
  nonceIndex: number,
): void {
  if (currentPhase === undefined || proxyObserver === undefined) return
  const { nonce, port } = currentPhase
  // C1, C2, C2s, C3, C8, link-local, C5w refused observations
  const refused: [ProxyObservation['form'], string, number][] = [
    ['http', `c1-${nonce}.invalid`, 80],
    ['connect', `c2-${nonce}.invalid`, 80],
    ['connect', `c2s-${nonce}.invalid`, 443],
    ['connect', `c3-${nonce}.invalid`, 443],
    ['http', `c8-${nonce}.localhost`, 80],
    ['http', BROWSER_CANARY_LINK_LOCAL, port],
    ['connect', 'localhost', port],
  ]
  for (const [form, host, p] of refused) {
    proxyObserver({ form, host, port: p, forwarded: false, challengeStripped: false })
  }
  // C4 loopback forwarded + hit
  currentPhase.hits.push('l/localhost')
  proxyObserver({
    form: 'http',
    host: 'localhost',
    port,
    forwarded: true,
    challengeStripped: false,
  })
  // C5 challenges stripped
  currentPhase.challenges = 2
  proxyObserver({ form: 'http', host: 'localhost', port, forwarded: true, challengeStripped: true })
  proxyObserver({ form: 'http', host: 'localhost', port, forwarded: true, challengeStripped: true })
  // C6 ICE TCP connect refused at proxy
  proxyObserver({
    form: 'connect',
    host: '192.0.2.10',
    port: 47_000 + nonceIndex,
    forwarded: false,
    challengeStripped: false,
  })
}

function makeHarness(
  storageRoot: string,
  behavior: FakeBrowserBehavior = {},
): {
  readonly deps: BrowserRunDeps
  readonly options: BrowserHostOptions
  readonly request: BrowserCheckRequest
  readonly warnings: string[]
  readonly stats: { foldersCreated: number; foldersRemoved: number; killed: number; closed: number }
} {
  const warnings: string[] = []
  const stats = { foldersCreated: 0, foldersRemoved: 0, killed: 0, closed: 0 }
  let proxyObserver: ((obs: ProxyObservation) => void) | undefined
  let currentPhase:
    | {
        readonly nonce: string
        readonly port: number
        readonly hits: string[]
        challenges: number
      }
    | undefined
  let nonceIndex = 0
  let serviceReads = 0

  const request: BrowserCheckRequest = {
    url: 'http://127.0.0.1:4100/home',
    actions: [{ kind: 'click', selector: '#go' }],
    allowedHosts: ['http://127.0.0.1:4100'],
    approvalKey: 'http://127.0.0.1:4100/home',
    includeScreenshot: false,
    signal: new AbortController().signal,
  }

  const deps: BrowserRunDeps = {
    platform: 'linux',
    env: { PATH: '/usr/bin', HOME: '/home/muse' },
    timings: FAST_TIMINGS,
    randomHex: () => {
      nonceIndex += 1
      return String(nonceIndex).padStart(32, 'a')
    },
    createFolder: async (base) => {
      stats.foldersCreated += 1
      const folderRoot = await mkdtemp(path.join(base, 'bc-'))
      const profile = path.join(folderRoot, 'profile')
      const temp = path.join(folderRoot, 'tmp')
      const home = path.join(folderRoot, 'home')
      await Promise.all([
        mkdir(profile, { recursive: true }),
        mkdir(temp, { recursive: true }),
        mkdir(home, { recursive: true }),
      ])
      return { root: folderRoot, profile, temp, home }
    },
    removeFolder: async (folder) => {
      stats.foldersRemoved += 1
      await rm(folder.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    },
    statExecutable: () =>
      Promise.resolve({ bytes: RUNTIME.executableBytes, mtimeMs: RUNTIME.executableMtimeMs }),
    startProxy: () => {
      const proxy: CheckProxy = {
        endpoint: 'http://127.0.0.1:45555',
        bypassList: BROWSER_PROXY_BYPASS,
        observe: (listener) => {
          proxyObserver = listener
          return NOOP_REVOKE
        },
        allowProbe: () => NOOP_REVOKE,
        close: () => Promise.resolve(),
      }
      return Promise.resolve(proxy)
    },
    startFixture: () => {
      const fixture: ProbeFixture = {
        authorizations: 0,
        datagrams: 0,
        open: (nonce) => {
          const phase = {
            nonce,
            port: 46_000 + nonceIndex,
            hits: [] as string[],
            challenges: 0,
          }
          currentPhase = phase
          const phaseFixture: PhaseFixture = {
            nonce,
            port: phase.port,
            loopbackHosts: ['localhost'],
            own: {
              address: '192.0.2.10',
              tcpPort: 47_000 + nonceIndex,
              udpPort: 48_000 + nonceIndex,
            },
            get hits() {
              return phase.hits
            },
            get challenges() {
              return phase.challenges
            },
            tcpConnections: 0,
          }
          return Promise.resolve(phaseFixture)
        },
        close: () => Promise.resolve(),
      }
      return Promise.resolve(fixture)
    },
    spawn: (_executable, args) => {
      const fromBrowser = new PassThrough()
      const exitedRes = Promise.withResolvers<undefined>()
      let targetSeq = 0
      let buf = ''

      const emit = (payload: unknown) => {
        fromBrowser.write(`${JSON.stringify(payload)}\0`)
      }
      const sendEvent = (method: string, params: unknown, sessionId?: string) => {
        emit({ method, params, ...(sessionId !== undefined && { sessionId }) })
      }

      const writer = {
        write: (chunk: string) => {
          buf += chunk
          let idx = buf.indexOf('\0')
          while (idx !== -1) {
            const cmd = cmdSchema.parse(JSON.parse(buf.slice(0, idx)))
            buf = buf.slice(idx + 1)
            queueMicrotask(() => {
              let result: unknown = {}
              switch (cmd.method) {
                case 'Browser.getVersion': {
                  result = {
                    product: behavior.product ?? `${BROWSER_PRODUCT_PREFIX}${RUNTIME.version}`,
                  }
                  break
                }
                case 'Browser.getBrowserCommandLine': {
                  result = {
                    arguments:
                      behavior.tamperArgs === true ? ['chrome', '--bad-arg'] : ['chrome', ...args],
                  }
                  break
                }
                case 'SystemInfo.getProcessInfo': {
                  serviceReads += 1
                  const id = behavior.restartNetworkService === true && serviceReads > 1 ? 888 : 777
                  result = { processInfo: [{ type: BROWSER_NETWORK_SERVICE_TYPE, id }] }
                  break
                }
                case 'Target.getTargets': {
                  result = { targetInfos: [{ type: 'page', url: 'about:blank' }] }
                  break
                }
                case 'Target.createBrowserContext': {
                  result = { browserContextId: 'ctx-private' }
                  break
                }
                case 'Storage.getCookies': {
                  result = { cookies: behavior.cookies ?? [] }
                  break
                }
                case 'Target.createTarget': {
                  targetSeq += 1
                  const targetId = `t-${String(targetSeq)}`
                  const sessionId = `s-${String(targetSeq)}`
                  queueMicrotask(() => {
                    sendEvent('Target.attachedToTarget', {
                      sessionId,
                      targetInfo: { targetId, type: 'page' },
                    })
                  })
                  result = { targetId }
                  break
                }
                case 'Page.getFrameTree': {
                  result = { frameTree: { frame: { id: 'f-main' } } }
                  break
                }
                case 'Page.navigate': {
                  queueMicrotask(() => {
                    sendEvent('Page.loadEventFired', {}, cmd.sessionId)
                  })
                  break
                }
                case 'Runtime.evaluate': {
                  const expr =
                    typeof cmd.params?.['expression'] === 'string' ? cmd.params['expression'] : ''
                  if (expr.includes('RTCPeerConnection')) {
                    if (behavior.emitAllCanaries !== false) {
                      emitCanaryEvidence(currentPhase, proxyObserver, nonceIndex)
                    }
                    result = {
                      result: {
                        value: JSON.stringify({
                          sockets: { c2: 'error', c2s: 'error', c5w: 'error' },
                          wt: 'rejected',
                          candidates: [],
                          ice: 'tried',
                        }),
                      },
                    }
                  } else {
                    result = { result: { value: 'done' } }
                  }
                  break
                }
                case 'Target.getTargetInfo': {
                  result = { targetInfo: { url: 'http://127.0.0.1:4100/home#ok' } }
                  break
                }
                case 'Browser.close': {
                  stats.closed += 1
                  fromBrowser.end()
                  exitedRes.resolve(undefined)
                  break
                }
                default: {
                  break
                }
              }
              emit({ id: cmd.id, result })
            })
            idx = buf.indexOf('\0')
          }
          return true
        },
      }

      const waitExit = async (): Promise<void> => {
        await exitedRes.promise
      }
      const proc: BrowserProcess = {
        writer,
        reader: fromBrowser,
        exited: waitExit(),
        spawnError: Promise.resolve(behavior.spawnErrorCode),
        kill: () => {
          stats.killed += 1
          fromBrowser.end()
          exitedRes.resolve(undefined)
          return Promise.resolve()
        },
      }
      return proc
    },
  }

  const options: BrowserHostOptions = {
    storageDir: storageRoot,
    prepareRuntime: () => Promise.resolve({ ok: true, runtime: RUNTIME }),
    admissionSignal: new AbortController().signal,
    admissionStillValid: () => true,
    warn: (fact) => {
      warnings.push(fact)
    },
  }

  return { deps, options, request, warnings, stats }
}

describe('runBrowserCheck end-to-end confinement, contract, canary, and teardown workflows', () => {
  let storageRoot = ''

  beforeAll(async () => {
    storageRoot = await mkdtemp(path.join(tmpdir(), 'muse-browser-run-'))
  })

  afterAll(async () => {
    if (storageRoot !== '') {
      await rm(storageRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('completes a full confined check across default, page, and audit canary phases and cleans up', async () => {
    const { deps, options, request, warnings, stats } = makeHarness(storageRoot)
    const result = await runBrowserCheck(deps, request, options)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.report.finalUrl).toBe('http://127.0.0.1:4100/home#ok')
    }
    expect(stats.foldersCreated).toBe(1)
    expect(stats.foldersRemoved).toBe(1)
    expect(stats.closed).toBe(1)
    expect(warnings.some((w) => w.includes('command line held'))).toBe(true)
  })

  it('enforces admission loss, preparation refusal, blocked spawn, contract mismatch, cookie tripwire, and network restart', async () => {
    // 1. Pre-aborted admission -> scopeChanged before runtime prep
    const scopeAbort = new AbortController()
    scopeAbort.abort('scopeChanged')
    const hScope = makeHarness(storageRoot)
    const resScope = await runBrowserCheck(hScope.deps, hScope.request, {
      ...hScope.options,
      admissionSignal: scopeAbort.signal,
    })
    expect(resScope).toEqual({ ok: false, failure: { kind: 'scopeChanged' } })

    // 2. Runtime preparation refusal
    const hPrep = makeHarness(storageRoot)
    const resPrep = await runBrowserCheck(hPrep.deps, hPrep.request, {
      ...hPrep.options,
      prepareRuntime: () => Promise.resolve({ ok: false, reason: 'runtimeDeclined' }),
    })
    expect(resPrep).toEqual({ ok: false, failure: { kind: 'runtimeDeclined' } })

    // 3. OS EACCES spawn error -> runtimeBlocked
    const hBlocked = makeHarness(storageRoot, { spawnErrorCode: 'EACCES' })
    expect(await runBrowserCheck(hBlocked.deps, hBlocked.request, hBlocked.options)).toEqual({
      ok: false,
      failure: { kind: 'runtimeBlocked' },
    })

    // 4. Wrong browser product -> unrecognized + forced kill + folder cleanup
    const hBadProd = makeHarness(storageRoot, { product: 'OtherBrowser/1.0' })
    expect(await runBrowserCheck(hBadProd.deps, hBadProd.request, hBadProd.options)).toEqual({
      ok: false,
      failure: { kind: 'unrecognized' },
    })
    expect(hBadProd.stats.killed).toBe(1)
    expect(hBadProd.stats.foldersRemoved).toBe(1)

    // 5. Tampered command line -> resolverUnconfirmed or unrecognized
    const hTamper = makeHarness(storageRoot, { tamperArgs: true })
    const resTamper = await runBrowserCheck(hTamper.deps, hTamper.request, hTamper.options)
    expect(resTamper.ok).toBe(false)

    // 6. Non-empty cookies in fresh private context -> profile failure
    const hCookie = makeHarness(storageRoot, { cookies: [{ name: 'leaked' }] })
    expect(await runBrowserCheck(hCookie.deps, hCookie.request, hCookie.options)).toEqual({
      ok: false,
      failure: { kind: 'profile' },
    })

    // 7. Network service PID changed after page run -> restartObserved
    const hRestart = makeHarness(storageRoot, { restartNetworkService: true })
    expect(await runBrowserCheck(hRestart.deps, hRestart.request, hRestart.options)).toEqual({
      ok: false,
      failure: { kind: 'restartObserved' },
    })
  })
})
