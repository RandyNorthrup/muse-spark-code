// Passwords (M110e lane A2, D90.11; raised to vault OWASP scrypt parameters in
// M129 E, D264): scrypt with recorded parameters (N=131072, r=8, p=1, 32-byte
// keys, 16-byte salts), stored as `scrypt$N$r$p$salt$hash`. Existing hashes
// carry their own recorded parameters and still verify. Verification compares
// in constant time and says only that the password is wrong, never how.
import { scryptSync, timingSafeEqual, randomBytes } from 'node:crypto'
import { VAULT_KDF } from '../../../shared/constants'

const SCRYPT_N = VAULT_KDF.scrypt.N
const SCRYPT_R = VAULT_KDF.scrypt.r
const SCRYPT_P = VAULT_KDF.scrypt.p
const SCRYPT_KEY_BYTES = 32
const SCRYPT_SALT_BYTES = VAULT_KDF.saltBytes
// Salsa20/8 block size (128 bytes); 2x headroom matches src/core/vault/kdf.ts.
const SCRYPT_BLOCK_BYTES = 128
const SCRYPT_MAXMEM_BYTES = 2 * SCRYPT_BLOCK_BYTES * SCRYPT_N * SCRYPT_R
const SCRYPT_PARTS = 6

export function hashNodePassword(password: string): string {
  if (password.length === 0) throw new Error('a password is not empty')
  const salt = randomBytes(SCRYPT_SALT_BYTES).toString('base64')
  const hash = scryptSync(password, salt, SCRYPT_KEY_BYTES, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM_BYTES,
  }).toString('base64')
  return `scrypt$${String(SCRYPT_N)}$${String(SCRYPT_R)}$${String(SCRYPT_P)}$${salt}$${hash}`
}

/** True only for the password this hash was made from. */
export function isNodePasswordValid(password: string, stored: string): boolean {
  const parts = stored.split('$', SCRYPT_PARTS)
  if (parts.length !== SCRYPT_PARTS || parts[0] !== 'scrypt') return false
  const [, nText, rText, pText, salt, hashText] = parts
  if (salt === undefined || hashText === undefined) return false
  const options = {
    N: Number(nText),
    r: Number(rText),
    p: Number(pText),
    maxmem: SCRYPT_MAXMEM_BYTES,
  }
  if (
    !Number.isSafeInteger(options.N) ||
    !Number.isSafeInteger(options.r) ||
    !Number.isSafeInteger(options.p)
  )
    return false
  const expected = Buffer.from(hashText, 'base64')
  if (salt === '' || expected.length === 0) return false
  const actual = scryptSync(password, salt, expected.length, options)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}
