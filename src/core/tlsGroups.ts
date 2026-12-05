// Post-quantum hybrid TLS 1.3 key-exchange preference (PLAN.md D264, M129 E).
// Prefers X25519MLKEM768 ahead of classical curves whenever the active OpenSSL
// runtime supports it (e.g., OpenSSL 3.5+ on Node 24), falling back to runtime
// defaults on older Node or BoringSSL runtimes without throwing.
import { createSecureContext } from 'node:tls'
import { TLS_HYBRID_ECDH_CURVES } from '../shared/constants'

const probeCache = new Map<string, boolean>()

function isUnsupportedCurveError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ERR_CRYPTO_OPERATION_FAILED'
}

/** Probe whether the runtime TLS stack accepts `curves` (`X25519MLKEM768` hybrid list). */
export function isTlsCurvesSupported(curves: string): boolean {
  try {
    createSecureContext({ ecdhCurve: curves })
    return true
  } catch (error: unknown) {
    if (isUnsupportedCurveError(error)) return false
    throw error
  }
}

/** Preferred hybrid TLS 1.3 ECDH/KEM groups for sockets this product owns, or undefined for runtime default. */
export function preferredTlsGroups(): string | undefined {
  let supported = probeCache.get(TLS_HYBRID_ECDH_CURVES)
  if (supported === undefined) {
    supported = isTlsCurvesSupported(TLS_HYBRID_ECDH_CURVES)
    probeCache.set(TLS_HYBRID_ECDH_CURVES, supported)
  }
  return supported ? TLS_HYBRID_ECDH_CURVES : undefined
}
