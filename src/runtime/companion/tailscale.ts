// M132 (D267): guarded Tailscale CLI probing, Funnel refusal, foreground
// `tailscale serve` lifecycle and compact UTF-8 QR rendering. Loaded only by
// dist/runtimePanelTailscale.js when `--tailscale` or `--tailscale-origin` is set.
import { existsSync, realpathSync } from 'node:fs'
import qrcode from 'qrcode-generator'
import * as z from 'zod/mini'
import { resolveExecutable, workspaceChildEnvironment } from '../../core/execGuard'
import { execFileGuarded, spawnGuarded } from '../../core/guardedChildProcess'
import {
  TAILSCALE_CLI_MAX_BYTES,
  TAILSCALE_CLI_TIMEOUT_MS,
  TAILSCALE_SERVE_READY_MS,
  TAILSCALE_SERVE_STOP_MS,
} from '../../shared/constants'
import { fill, UI_TEXT } from '../../shared/l10n/text'
import {
  TAILSCALE_BUSY_ERROR,
  TAILSCALE_FUNNEL_ERROR,
  TAILSCALE_MISSING_ERROR,
  TAILSCALE_ORIGIN_ERROR,
  TAILSCALE_SERVE_ERROR,
  TAILSCALE_STOPPED_ERROR,
  TailscaleCompanionError,
  type TailscaleHttpsPort,
  parseTailscaleOrigin,
  tailscaleHostPort,
  tailscaleOriginFromDnsName,
} from './tailscaleOrigin'

const tailscaleStatusSchema = z.object({
  BackendState: z.string(),
  Self: z.optional(
    z.object({
      DNSName: z.optional(z.string()),
      Online: z.optional(z.boolean()),
    }),
  ),
})

const tailscaleServeStatusSchema = z.object({
  AllowFunnel: z.optional(z.record(z.string(), z.boolean())),
  Web: z.optional(
    z.record(
      z.string(),
      z.object({
        Handlers: z.optional(
          z.record(
            z.string(),
            z.object({
              Proxy: z.optional(z.string()),
            }),
          ),
        ),
      }),
    ),
  ),
  TCP: z.optional(
    z.record(
      z.string(),
      z.object({
        HTTPS: z.optional(z.boolean()),
        TCPForward: z.optional(z.string()),
        TerminateTLS: z.optional(z.string()),
      }),
    ),
  ),
})

export type TailscaleStatus = z.infer<typeof tailscaleStatusSchema>
export type TailscaleServeStatus = z.infer<typeof tailscaleServeStatusSchema>

/** Parses `tailscale status --json` strictly at the process boundary. */
export function parseTailscaleStatus(raw: unknown): TailscaleStatus {
  const parsed = tailscaleStatusSchema.safeParse(raw)
  if (!parsed.success) {
    throw new TailscaleCompanionError(TAILSCALE_STOPPED_ERROR, UI_TEXT.hostService.tailscaleStopped)
  }
  return parsed.data
}

/** Parses `tailscale serve status --json` strictly at the process boundary. */
export function parseTailscaleServeStatus(raw: unknown): TailscaleServeStatus {
  const parsed = tailscaleServeStatusSchema.safeParse(raw)
  if (!parsed.success) {
    throw new TailscaleCompanionError(TAILSCALE_SERVE_ERROR, UI_TEXT.hostService.tailscaleServeBad)
  }
  return parsed.data
}

function normalizeServeKey(rawKey: string): string {
  const lower = rawKey.trim().toLowerCase()
  const colon = lower.lastIndexOf(':')
  if (colon <= 0) {
    return lower.endsWith('.') ? lower.slice(0, -1) : lower
  }
  const hostPart = lower.slice(0, colon)
  const portPart = lower.slice(colon)
  const trimmedHost = hostPart.endsWith('.') ? hostPart.slice(0, -1) : hostPart
  return `${trimmedHost}${portPart}`
}

/** Whether Tailscale Funnel (public internet) is enabled for `origin`. */
export function isFunnelEnabledForOrigin(status: TailscaleServeStatus, origin: string): boolean {
  const { host, port, hostPort } = tailscaleHostPort(origin)
  const funnel = status.AllowFunnel
  if (funnel === undefined) return false
  const targets = new Set([hostPort, host, `:${port}`])
  for (const [key, enabled] of Object.entries(funnel)) {
    if (!enabled) continue
    if (targets.has(normalizeServeKey(key))) {
      return true
    }
  }
  return false
}

/** Whether `tailscale serve` already exposes another service on `origin`'s port. */
export function isServePortBusy(
  status: TailscaleServeStatus,
  origin: string,
  localTargetUrl?: string,
): boolean {
  const { port, hostPort } = tailscaleHostPort(origin)
  const tcp = status.TCP?.[port]
  if (tcp !== undefined && (tcp.TCPForward !== undefined || tcp.TerminateTLS !== undefined)) {
    return true
  }
  const web = status.Web
  if (web === undefined) return false
  for (const [key, entry] of Object.entries(web)) {
    if (normalizeServeKey(key) !== hostPort) continue
    const handlers = entry.Handlers
    if (handlers === undefined) continue
    for (const handler of Object.values(handlers)) {
      if (localTargetUrl === undefined || handler.Proxy !== localTargetUrl) {
        return true
      }
    }
  }
  return false
}

export interface TailscaleCliDeps {
  readonly workspaceRoot: string
  readonly platform?: NodeJS.Platform
  readonly env?: NodeJS.ProcessEnv
  readonly binaryName?: string
  readonly readyTimeoutMs?: number
}

function resolveTailscale(deps: TailscaleCliDeps) {
  const platform = deps.platform ?? process.platform
  const rawEnv = deps.env ?? process.env
  const pathVariable =
    platform === 'win32'
      ? (Object.entries(rawEnv).find(([name]) => name.toLowerCase() === 'path')?.[1] ?? undefined)
      : rawEnv['PATH']
  const scope = { workspaceRoot: deps.workspaceRoot, realpath: realpathSync }
  const binary = resolveExecutable(deps.binaryName ?? 'tailscale', {
    platform,
    pathVariable,
    fileExists: existsSync,
    scope,
  })
  const env = workspaceChildEnvironment(platform, rawEnv, scope)
  return { binary, env }
}

async function execTailscaleJson(
  binary: string,
  args: readonly string[],
  env: ReturnType<typeof workspaceChildEnvironment>,
  isEmptyObjectAllowed: boolean,
): Promise<unknown> {
  const stdout = await new Promise<string>((resolve, reject) => {
    execFileGuarded(
      binary,
      args,
      {
        env,
        timeout: TAILSCALE_CLI_TIMEOUT_MS,
        maxBuffer: TAILSCALE_CLI_MAX_BYTES,
        windowsHide: true,
        encoding: 'utf8',
      },
      (error, output) => {
        if (error !== null) {
          reject(error instanceof Error ? error : new Error(TAILSCALE_SERVE_ERROR))
          return
        }
        resolve(output)
      },
    )
  })
  const trimmed = stdout.trim()
  if (trimmed === '' && isEmptyObjectAllowed) return {}
  const parsed: unknown = JSON.parse(trimmed)
  return parsed
}

async function readVerifiedServeStatus(
  binary: string,
  env: ReturnType<typeof workspaceChildEnvironment>,
  origin: string,
): Promise<TailscaleServeStatus> {
  let rawServe: unknown
  try {
    rawServe = await execTailscaleJson(binary, ['serve', 'status', '--json'], env, true)
  } catch (error: unknown) {
    // NARROW: refusing closed when `tailscale serve status` cannot be verified prevents Funnel exposure.
    throw new TailscaleCompanionError(
      TAILSCALE_SERVE_ERROR,
      UI_TEXT.hostService.tailscaleServeBad,
      { cause: error },
    )
  }
  const serveStatus = parseTailscaleServeStatus(rawServe)
  if (isFunnelEnabledForOrigin(serveStatus, origin)) {
    throw new TailscaleCompanionError(TAILSCALE_FUNNEL_ERROR, UI_TEXT.hostService.tailscaleFunnel)
  }
  return serveStatus
}

/**
Probes `tailscale status --json` and `tailscale serve status --json` for `--tailscale`
managed mode, refusing if Tailscale is absent/stopped, MagicDNS is absent, Funnel is
enabled, or the chosen HTTPS port is already mapped to another handler.
*/
export async function probeTailscaleForServe(
  httpsPort: TailscaleHttpsPort,
  deps: TailscaleCliDeps,
): Promise<{ readonly binary: string; readonly origin: string }> {
  const { binary, env } = resolveTailscale(deps)
  if (binary === undefined) {
    throw new TailscaleCompanionError(TAILSCALE_MISSING_ERROR, UI_TEXT.hostService.tailscaleMissing)
  }
  let rawStatus: unknown
  try {
    rawStatus = await execTailscaleJson(binary, ['status', '--json'], env, false)
  } catch (error: unknown) {
    // NARROW: any CLI failure or invalid JSON refuses closed as Tailscale unavailable.
    throw new TailscaleCompanionError(
      TAILSCALE_STOPPED_ERROR,
      UI_TEXT.hostService.tailscaleStopped,
      { cause: error },
    )
  }
  const status = parseTailscaleStatus(rawStatus)
  if (status.BackendState !== 'Running') {
    throw new TailscaleCompanionError(TAILSCALE_STOPPED_ERROR, UI_TEXT.hostService.tailscaleStopped)
  }
  const dnsName = status.Self?.DNSName
  if (dnsName === undefined || dnsName.trim() === '') {
    throw new TailscaleCompanionError(TAILSCALE_ORIGIN_ERROR, UI_TEXT.hostService.tailscaleNoDns)
  }
  const origin = tailscaleOriginFromDnsName(dnsName, httpsPort)
  const serveStatus = await readVerifiedServeStatus(binary, env, origin)
  if (isServePortBusy(serveStatus, origin)) {
    throw new TailscaleCompanionError(
      TAILSCALE_BUSY_ERROR,
      fill(UI_TEXT.hostService.tailscalePortBusy, { port: String(httpsPort) }),
    )
  }
  return { binary, origin }
}

/**
Validates an explicit `--tailscale-origin` and, when the `tailscale` CLI is installed
on PATH, refuses closed if `tailscale serve status --json` shows Funnel enabled for
that origin.
*/
export async function verifyExplicitTailscaleOrigin(
  input: string,
  deps: TailscaleCliDeps,
): Promise<string> {
  const origin = parseTailscaleOrigin(input)
  const { binary, env } = resolveTailscale(deps)
  if (binary === undefined) return origin
  await readVerifiedServeStatus(binary, env, origin)
  return origin
}

export interface RunningTailscaleServe {
  stop(): Promise<void>
}

/**
Starts foreground `tailscale serve --https=<port> http://127.0.0.1:<localPort>` so the
serve mapping tears down automatically when the companion exits.
*/
export async function startTailscaleServe(options: {
  readonly binary: string
  readonly httpsPort: TailscaleHttpsPort
  readonly localOrigin: string
  readonly deps: TailscaleCliDeps
  readonly onUnexpectedExit: () => void
}): Promise<RunningTailscaleServe> {
  const { env } = resolveTailscale(options.deps)
  const child = spawnGuarded(
    options.binary,
    ['serve', `--https=${String(options.httpsPort)}`, options.localOrigin],
    {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )
  let isStopping = false
  let exitPromise: Promise<void> | undefined
  const exited = new Promise<{
    readonly code: number | null
    readonly signal: NodeJS.Signals | null
  }>((resolve) => {
    child.once('exit', (code, signal) => {
      resolve({ code, signal })
    })
    child.once('error', () => {
      resolve({ code: -1, signal: null })
    })
  })

  const readyMs = options.deps.readyTimeoutMs ?? TAILSCALE_SERVE_READY_MS
  await new Promise<void>((resolve, reject) => {
    let isSettled = false
    const finish = (error?: Error) => {
      if (isSettled) return
      isSettled = true
      clearTimeout(timer)
      child.stdout?.off('data', onData)
      child.stderr?.off('data', onData)
      child.off('exit', onEarlyExit)
      child.off('error', onEarlyError)
      if (error === undefined) resolve()
      else reject(error)
    }
    const onData = (chunk: Buffer) => {
      const text = chunk.toString('utf8')
      if (text.includes('https://') || text.includes('Available within your tailnet')) {
        finish()
      }
    }
    const onEarlyExit = () => {
      finish(
        new TailscaleCompanionError(TAILSCALE_SERVE_ERROR, UI_TEXT.hostService.tailscaleServeExit),
      )
    }
    const onEarlyError = (cause: Error) => {
      finish(
        new TailscaleCompanionError(TAILSCALE_SERVE_ERROR, UI_TEXT.hostService.tailscaleServeExit, {
          cause,
        }),
      )
    }
    const timer = setTimeout(() => {
      finish()
    }, readyMs)
    child.stdout?.on('data', onData)
    child.stderr?.on('data', onData)
    child.once('exit', onEarlyExit)
    child.once('error', onEarlyError)
  })

  // Drain stdio after startup so the child never blocks on a full pipe buffer.
  child.stdout?.resume()
  child.stderr?.resume()
  void exited.then(() => {
    if (!isStopping) options.onUnexpectedExit()
  })

  return {
    stop(): Promise<void> {
      if (exitPromise !== undefined) return exitPromise
      isStopping = true
      exitPromise = (async () => {
        if (child.exitCode !== null || child.signalCode !== null) return
        child.kill('SIGTERM')
        const forced = setTimeout(() => {
          if (child.exitCode === null && child.signalCode === null) {
            child.kill('SIGKILL')
          }
        }, TAILSCALE_SERVE_STOP_MS)
        try {
          await exited
        } finally {
          clearTimeout(forced)
        }
      })()
      return exitPromise
    },
  }
}

const QR_QUIET_MODULES = 2

function isQrOverflow(cause: unknown): boolean {
  let message: string | undefined
  if (typeof cause === 'string') {
    message = cause
  } else if (cause instanceof Error) {
    message = cause.message
  }
  return message?.includes('code length overflow') ?? false
}

/**
Renders `payload` as a compact UTF-8 half-block QR code (`▀`, `▄`, `█`, ` `) with a
2-module quiet zone so a 256-bit Tailscale launch URL fits comfortably in a terminal
without wrapping. Returns undefined only if the payload exceeds QR capacity.
*/
export function renderCompactQr(payload: string): string | undefined {
  let code: ReturnType<typeof qrcode>
  try {
    code = qrcode(0, 'M')
    code.addData(payload)
    code.make()
  } catch (error: unknown) {
    // NARROW: qrcode-generator throws a string on capacity overflow; any other error propagates.
    if (isQrOverflow(error)) return undefined
    throw error
  }
  const size = code.getModuleCount()
  const isDarkModule = (row: number, column: number): boolean =>
    row >= 0 && row < size && column >= 0 && column < size && code.isDark(row, column)
  const lines: string[] = []
  const start = -QR_QUIET_MODULES
  const end = size + QR_QUIET_MODULES
  for (let row = start; row < end; row += 2) {
    let line = ''
    for (let column = start; column < end; column += 1) {
      const isTopDark = isDarkModule(row, column)
      const isBottomDark = row + 1 < end && isDarkModule(row + 1, column)
      if (isTopDark && isBottomDark) line += '█'
      else if (isTopDark) line += '▀'
      else if (isBottomDark) line += '▄'
      else line += ' '
    }
    lines.push(line)
  }
  return lines.join('\n')
}

/** Terminal announcement for a Tailscale phone companion launch URL and its QR code. */
export function formatTailscaleAnnouncement(launchUrl: string, loopbackOrigin: string): string {
  const qr = renderCompactQr(launchUrl)
  const lines = [launchUrl]
  if (qr !== undefined) {
    lines.push('', UI_TEXT.hostService.tailscaleScanPrompt, '', qr)
  }
  lines.push('', fill(UI_TEXT.hostService.tailscaleLoopbackNote, { url: loopbackOrigin }))
  return `${lines.join('\n')}\n`
}
