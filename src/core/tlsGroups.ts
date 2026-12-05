// Post-quantum hybrid TLS 1.3 key-exchange preference (PLAN.md D264, M129 E).
// Prefers X25519MLKEM768 ahead of classical curves whenever the active OpenSSL
// runtime supports it (e.g., OpenSSL 3.5+ on Node 24), falling back to runtime
// defaults on older Node or BoringSSL runtimes without throwing.
import { createSecureContext } from 'node:tls'
import { TLS_HYBRID_ECDH_CURVES } from '../shared/constants'

const cached: { curves: string | undefined; isReady: boolean } = {
  curves: undefined,
  isReady: false,
}

/** Probe whether the runtime TLS stack accepts `curves` (`X25519MLKEM768` hybrid list). */
export function isTlsCurvesSupported(curves: string): boolean {
  try {
    createSecureContext({ ecdhCurve: curves })
    return true
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_CRYPTO_OPERATION_FAILED')
      return false
    throw error
  }
}

/** Preferred hybrid TLS 1.3 ECDH/KEM groups for sockets this product owns, or undefined for runtime default. */
export function preferredTlsGroups(): string | undefined {
  if (!cached.isReady) {
    cached.curves = isTlsCurvesSupported(TLS_HYBRID_ECDH_CURVES)
      ? TLS_HYBRID_ECDH_CURVES
      : undefined
    cached.isReady = true
  }
  return cached.curves
}
