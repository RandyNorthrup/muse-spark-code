// M129 E runtime cryptography hardening tests (PLAN.md D264).
// Pure real code: TLS 1.3 hybrid curve detection, node scrypt N=2^17 + legacy
// N=2^15 compatibility, and ChatGPT JWKS minimum 2048-bit RSA enforcement.
import { generateKeyPairSync, scryptSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyChatGptIdToken } from '../../src/core/providers/subscriptions/chatgpt'
import { CHATGPT_ISSUER } from '../../src/core/providers/subscriptions/chatgptRecord'
import { isTlsCurvesSupported, preferredTlsGroups } from '../../src/core/tlsGroups'
import { hashNodePassword, isNodePasswordValid } from '../../src/runtime/node/auth/passwords'
import { MIN_RSA_KEY_BITS, TLS_HYBRID_ECDH_CURVES, VAULT_KDF } from '../../src/shared/constants'

function signedChatGptJwt(modulusLength: number, kid: string, nowSec: number) {
  const pair = generateKeyPairSync('rsa', { modulusLength })
  const jwk = pair.publicKey.export({ format: 'jwk' })
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid })).toString('base64url')
  const claims = Buffer.from(
    JSON.stringify({
      iss: CHATGPT_ISSUER,
      aud: 'client-id',
      sub: 'user-1',
      nonce: 'nonce-1',
      exp: nowSec + 300,
      iat: nowSec,
    }),
  ).toString('base64url')
  const signature = sign(
    'RSA-SHA256',
    Buffer.from(`${header}.${claims}`),
    pair.privateKey,
  ).toString('base64url')
  return {
    token: `${header}.${claims}.${signature}`,
    jwks: { keys: [{ kty: 'RSA', kid, n: jwk.n, e: jwk.e, alg: 'RS256', use: 'sig' }] },
  }
}

describe('M129 E cryptography readiness (TLS 1.3 hybrid, scrypt N=2^17, RSA >= 2048)', () => {
  it('detects unsupported TLS curves cleanly and prefers hybrid TLS 1.3 groups when supported', () => {
    expect(isTlsCurvesSupported('NO_SUCH_CURVE_M129_TEST')).toBe(false)
    const groups = preferredTlsGroups()
    if (isTlsCurvesSupported(TLS_HYBRID_ECDH_CURVES)) {
      expect(groups).toBe(TLS_HYBRID_ECDH_CURVES)
    } else {
      expect(groups).toBeUndefined()
    }
  })

  it('hashes new node passwords with vault scrypt N=2^17 while still verifying legacy N=2^15 hashes', () => {
    const stored = hashNodePassword('correct horse battery staple')
    expect(
      stored.startsWith(
        `scrypt$${String(VAULT_KDF.scrypt.N)}$${String(VAULT_KDF.scrypt.r)}$${String(VAULT_KDF.scrypt.p)}$`,
      ),
    ).toBe(true)
    expect(isNodePasswordValid('correct horse battery staple', stored)).toBe(true)
    expect(isNodePasswordValid('wrong password', stored)).toBe(false)

    const legacySalt = Buffer.from('0123456789abcdef').toString('base64')
    const legacyHash = scryptSync('legacy-pass', legacySalt, 32, {
      N: 32_768,
      r: 8,
      p: 1,
      maxmem: 67_108_864,
    }).toString('base64')
    const legacyStored = `scrypt$32768$8$1$${legacySalt}$${legacyHash}`
    expect(isNodePasswordValid('legacy-pass', legacyStored)).toBe(true)
    expect(isNodePasswordValid('other-pass', legacyStored)).toBe(false)
  })

  it('refuses a 1024-bit RSA ChatGPT ID token and accepts a 2048-bit one', () => {
    expect(MIN_RSA_KEY_BITS).toBe(2048)
    const nowSec = Math.floor(Date.now() / 1000)
    const weak = signedChatGptJwt(1024, 'weak-1', nowSec)
    expect(() =>
      verifyChatGptIdToken({
        token: weak.token,
        jwks: weak.jwks,
        clientId: 'client-id',
        nonce: 'nonce-1',
        now: nowSec * 1000,
      }),
    ).toThrow()

    const strong = signedChatGptJwt(2048, 'strong-1', nowSec)
    expect(
      verifyChatGptIdToken({
        token: strong.token,
        jwks: strong.jwks,
        clientId: 'client-id',
        nonce: 'nonce-1',
        now: nowSec * 1000,
      }),
    ).toBeTypeOf('string')
  })
})
