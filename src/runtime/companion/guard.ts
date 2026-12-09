import type { IncomingMessage, ServerResponse } from 'node:http'
import { Buffer } from 'node:buffer'
import { timingSafeEqual } from 'node:crypto'

/** Reject duplicates even where Node would otherwise discard or join them. */
export function singleHeader(request: IncomingMessage, name: string): string | undefined {
  const values = request.headersDistinct[name]
  return values?.length === 1 ? values[0] : undefined
}

export function isSameSecret(supplied: string, expected: string): boolean {
  const left = Buffer.from(supplied)
  const right = Buffer.from(expected)
  return left.length === right.length && timingSafeEqual(left, right)
}

/** Initial navigation may omit Origin/metadata; privileged routes may not omit Origin.
When multiple origins are permitted (loopback plus an opted-in Tailscale HTTPS
origin, M132 D267), Host and Origin must match the same single origin atomically. */
export function isSameOrigin(
  request: IncomingMessage,
  origins: string | readonly string[],
  isPrivileged: boolean,
): boolean {
  const host = singleHeader(request, 'host')
  if (host === undefined) return false
  const supplied = singleHeader(request, 'origin')
  if (supplied === undefined && request.headersDistinct['origin'] !== undefined) return false
  if (isPrivileged && supplied === undefined) return false
  const site = singleHeader(request, 'sec-fetch-site')
  const isSiteAllowed =
    request.headersDistinct['sec-fetch-site'] === undefined ||
    site === 'same-origin' ||
    (!isPrivileged && site === 'none')
  if (!isSiteAllowed) return false
  const allowed = typeof origins === 'string' ? [origins] : origins
  for (const origin of allowed) {
    if (host !== new URL(origin).host) continue
    if (supplied === undefined || supplied === origin) return true
  }
  return false
}

export function sessionBearer(request: IncomingMessage): string | undefined {
  const authorization = singleHeader(request, 'authorization')
  return authorization === undefined ? undefined : /^Bearer ([a-f\d]+)$/.exec(authorization)?.[1]
}

/** Applied before dispatch, including refusals and static assets. Never enable CORS. */
export function secureHeaders(response: ServerResponse, nonce: string): void {
  response.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'none'",
      `script-src 'nonce-${nonce}'`,
      `style-src 'self' 'nonce-${nonce}'`,
      "img-src 'self' data: blob:",
      // blob: names only page-owned font objects fetched with Authorization by
      // the launch bootstrap (see installSheet in page.ts); never a remote URL.
      "font-src 'self' blob:",
      "connect-src 'self'",
      "media-src 'self' blob:",
      "frame-ancestors 'none'",
      "form-action 'none'",
      "base-uri 'none'",
    ].join('; '),
  )
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  response.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  response.setHeader('Permissions-Policy', 'microphone=(self), camera=()')
}

/**
Fatal UTF-8 decoding and a byte cap precede every injected zod parser. An
over-cap body is named apart (EPANEL_TOO_LARGE) so the MHP routes answer
the contract's own bound; every other malformed body is EPANEL_BODY.
*/
export async function readJson(request: IncomingMessage, maxBytes: number): Promise<unknown> {
  if (singleHeader(request, 'content-type') !== 'application/json')
    throw new Error('EPANEL_CONTENT_TYPE')
  const length = singleHeader(request, 'content-length')
  if (length !== undefined && !/^\d+$/.test(length)) throw new Error('EPANEL_BODY')
  if (length !== undefined && Number(length) > maxBytes) throw new Error('EPANEL_TOO_LARGE')
  let size = 0
  const chunks: Buffer[] = []
  const stream = request.iterator({ destroyOnReturn: false })
  for await (const chunk of stream) {
    if (!Buffer.isBuffer(chunk)) throw new TypeError('EPANEL_BODY')
    size += chunk.length
    if (size > maxBytes) throw new Error('EPANEL_TOO_LARGE')
    chunks.push(chunk)
  }
  const parsed: unknown = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)),
  )
  return parsed
}
