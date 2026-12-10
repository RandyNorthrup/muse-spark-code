// M132 (D267): pure Tailscale origin, port and launch-URL validation.
// Zero external dependencies so cliArgs.ts, companion/server.ts and the lazy
// Tailscale bundle share one strict boundary.
import { IDE_MCP_TOKEN_BYTES, TAILSCALE_SERVE_HTTPS_PORTS } from '../../shared/constants'

export const TAILSCALE_ORIGIN_ERROR = 'EPANEL_TAILSCALE_ORIGIN'
export const TAILSCALE_FUNNEL_ERROR = 'EPANEL_TAILSCALE_FUNNEL'
export const TAILSCALE_PORT_ERROR = 'EPANEL_TAILSCALE_PORT'
export const TAILSCALE_STOPPED_ERROR = 'EPANEL_TAILSCALE_STOPPED'
export const TAILSCALE_BUSY_ERROR = 'EPANEL_TAILSCALE_BUSY'
export const TAILSCALE_MISSING_ERROR = 'EPANEL_TAILSCALE_MISSING'
export const TAILSCALE_SERVE_ERROR = 'EPANEL_TAILSCALE_SERVE'

export type TailscaleErrorCode =
  | typeof TAILSCALE_ORIGIN_ERROR
  | typeof TAILSCALE_FUNNEL_ERROR
  | typeof TAILSCALE_PORT_ERROR
  | typeof TAILSCALE_STOPPED_ERROR
  | typeof TAILSCALE_BUSY_ERROR
  | typeof TAILSCALE_MISSING_ERROR
  | typeof TAILSCALE_SERVE_ERROR

export type TailscaleHttpsPort = (typeof TAILSCALE_SERVE_HTTPS_PORTS)[number]

/** Structured refusal for Tailscale companion setup and origin validation. */
export class TailscaleCompanionError extends Error {
  public constructor(
    public readonly code: TailscaleErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'TailscaleCompanionError'
  }
}

const DNS_LABEL = /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/
const MAX_DNS_NAME_LENGTH = 253
const MIN_TAILSCALE_LABELS = 4
const TAILSCALE_SECOND_LEVEL_OFFSET = -2
const DEFAULT_HTTPS_PORT = 443
const LAUNCH_CODE_HEX_LENGTH = IDE_MCP_TOKEN_BYTES * 2

/**
Whether `hostname` is a canonical Tailscale MagicDNS name
(`<machine>.<tailnet>.ts.net`, lowercase ASCII, no trailing dot, no IP literal,
no wildcard, no bare `ts.net`).
*/
export function isTailscaleDnsName(hostname: string): boolean {
  if (
    hostname.length === 0 ||
    hostname.length > MAX_DNS_NAME_LENGTH ||
    hostname !== hostname.toLowerCase()
  ) {
    return false
  }
  const labels = hostname.split('.')
  return (
    labels.length >= MIN_TAILSCALE_LABELS &&
    labels.at(TAILSCALE_SECOND_LEVEL_OFFSET) === 'ts' &&
    labels.at(-1) === 'net' &&
    labels.every((label) => DNS_LABEL.test(label))
  )
}

/**
Validates an explicit `https://<machine>.<tailnet>.ts.net[:port]` origin and
returns its canonical origin string (no path, query, fragment or credentials).
*/
export function parseTailscaleOrigin(input: string): string {
  if (input.length === 0 || input !== input.trim()) {
    throw new TailscaleCompanionError(TAILSCALE_ORIGIN_ERROR, TAILSCALE_ORIGIN_ERROR)
  }
  let url: URL
  try {
    url = new URL(input)
  } catch (error: unknown) {
    throw new TailscaleCompanionError(TAILSCALE_ORIGIN_ERROR, TAILSCALE_ORIGIN_ERROR, {
      cause: error,
    })
  }
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== '' ||
    !isTailscaleDnsName(url.hostname)
  ) {
    throw new TailscaleCompanionError(TAILSCALE_ORIGIN_ERROR, TAILSCALE_ORIGIN_ERROR)
  }
  return url.origin
}

/** Validates one of Tailscale Serve's supported HTTPS ports (443, 8443, 10000). */
export function parseTailscaleHttpsPort(input: string): TailscaleHttpsPort {
  if (!/^\d+$/.test(input)) {
    throw new TailscaleCompanionError(TAILSCALE_PORT_ERROR, TAILSCALE_PORT_ERROR)
  }
  const value = Number(input)
  for (const allowed of TAILSCALE_SERVE_HTTPS_PORTS) {
    if (value === allowed) return allowed
  }
  throw new TailscaleCompanionError(TAILSCALE_PORT_ERROR, TAILSCALE_PORT_ERROR)
}

/** Normalizes `tailscale status --json`'s `Self.DNSName` and HTTPS port into an exact origin. */
export function tailscaleOriginFromDnsName(dnsName: string, httpsPort: TailscaleHttpsPort): string {
  const normalized = (dnsName.endsWith('.') ? dnsName.slice(0, -1) : dnsName).toLowerCase()
  if (!isTailscaleDnsName(normalized)) {
    throw new TailscaleCompanionError(TAILSCALE_ORIGIN_ERROR, TAILSCALE_ORIGIN_ERROR)
  }
  const suffix = httpsPort === DEFAULT_HTTPS_PORT ? '' : `:${String(httpsPort)}`
  return parseTailscaleOrigin(`https://${normalized}${suffix}`)
}

/** Canonical host:port key as `tailscale serve status --json` keys `Web` and `AllowFunnel`. */
export function tailscaleHostPort(origin: string): {
  readonly host: string
  readonly port: string
  readonly hostPort: string
} {
  const url = new URL(parseTailscaleOrigin(origin))
  const host = url.hostname.toLowerCase()
  const port = url.port === '' ? String(DEFAULT_HTTPS_PORT) : url.port
  return { host, port, hostPort: `${host}:${port}` }
}

/** Builds a validated one-time Tailscale HTTPS launch URL (`https://<node>.ts.net[:port]/#k=<hex>`). */
export function tailscaleLaunchUrl(origin: string, code: string): string {
  if (code.length !== LAUNCH_CODE_HEX_LENGTH || !/^[a-f\d]+$/.test(code)) {
    throw new TailscaleCompanionError(TAILSCALE_ORIGIN_ERROR, TAILSCALE_ORIGIN_ERROR)
  }
  const canonical = parseTailscaleOrigin(origin)
  return `${canonical}/#k=${code}`
}
