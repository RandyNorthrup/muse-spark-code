// Property-based fuzz tests (M129 / OpenSSF Scorecard Fuzzing check) over pure
// security and validation boundaries — real production code only, no stand-ins.
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { isPublicAddress, nat64PrefixesOf } from '../../src/core/publicAddress'
import { redactSecrets, scrubRefusalLeak } from '../../src/core/redact'
import { posixQuoted, powerShellQuoted } from '../../src/core/shellQuote'
import { escapeXml } from '../../src/host/backend/deviceWorkerDarwin'
import { canonicalUsd, compareUsdAmounts, nonnegativeUsdSchema } from '../../src/shared/usdSchema'

const RUNS = 200
const BYTE_MAX = 255
const HEX_RADIX = 16
const HEX_GROUP_WIDTH = 4
const OCTET_SHIFT = 8

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const
const IDENT_CHARS = [
  'a',
  'b',
  'c',
  'd',
  'e',
  'f',
  'g',
  'x',
  'y',
  'z',
  '0',
  '1',
  '2',
  '9',
  '_',
  '-',
] as const

const ipv4Octet = fc.integer({ min: 0, max: BYTE_MAX })
const ipv4Tuple = fc.tuple(ipv4Octet, ipv4Octet, ipv4Octet, ipv4Octet)

function decodePowerShellSingleQuoted(quoted: string): string {
  expect(quoted.startsWith("'")).toBe(true)
  expect(quoted.endsWith("'")).toBe(true)
  return quoted.slice(1, -1).replaceAll(/(['\u{2018}-\u{201B}])\1/gu, '$1')
}

function decodePosixSingleQuoted(quoted: string): string {
  expect(quoted.startsWith("'")).toBe(true)
  expect(quoted.endsWith("'")).toBe(true)
  return quoted
    .slice(1, -1)
    .split(String.raw`'\''`)
    .join("'")
}

function decodeXmlEntities(escaped: string): string {
  return escaped.replaceAll(/&(amp|lt|gt|quot|apos);/g, (entity) => {
    switch (entity) {
      case '&amp;': {
        return '&'
      }
      case '&lt;': {
        return '<'
      }
      case '&gt;': {
        return '>'
      }
      case '&quot;': {
        return '"'
      }
      case '&apos;': {
        return "'"
      }
      default: {
        return entity
      }
    }
  })
}

const nonNegativeDecimal = fc
  .tuple(
    fc.integer({ min: 0, max: 1_000_000 }),
    fc.string({ unit: fc.constantFrom(...DIGITS), minLength: 0, maxLength: 12 }),
  )
  .map(([whole, fraction]) => (fraction === '' ? String(whole) : `${String(whole)}.${fraction}`))

describe('security boundary property-based fuzzing', () => {
  it('round-trips arbitrary Unicode through powerShellQuoted and posixQuoted', () => {
    const trickyString = fc.oneof(
      fc.string({ unit: 'grapheme', maxLength: 80 }),
      fc.string({
        unit: fc.constantFrom(
          "'",
          '\u{2018}',
          '\u{2019}',
          '\u{201A}',
          '\u{201B}',
          '"',
          '`',
          '$',
          '&',
          '\\',
          '\n',
          '\0',
          'a',
          '1',
        ),
        maxLength: 40,
      }),
    )
    fc.assert(
      fc.property(trickyString, (input) => {
        const ps = powerShellQuoted(input)
        // Every PowerShell single-quote character inside the outer quotes must be paired.
        const psWithoutPairs = ps.slice(1, -1).replaceAll(/(['\u{2018}-\u{201B}])\1/gu, '')
        expect(/['\u{2018}-\u{201B}]/u.test(psWithoutPairs)).toBe(false)
        expect(decodePowerShellSingleQuoted(ps)).toBe(input)

        const sh = posixQuoted(input)
        const segments = sh.slice(1, -1).split(String.raw`'\''`)
        for (const segment of segments) {
          expect(segment.includes("'")).toBe(false)
        }
        expect(decodePosixSingleQuoted(sh)).toBe(input)
      }),
      { numRuns: RUNS },
    )
  })

  it('agrees across IPv4, IPv4-mapped IPv6, and 6to4 and rejects non-public ranges', () => {
    fc.assert(
      fc.property(ipv4Tuple, ([a, b, c, d]) => {
        const v4 = `${String(a)}.${String(b)}.${String(c)}.${String(d)}`
        const isPublic = isPublicAddress(v4)
        expect(isPublicAddress(`::ffff:${v4}`)).toBe(isPublic)

        const hi = ((a << OCTET_SHIFT) | b).toString(HEX_RADIX).padStart(HEX_GROUP_WIDTH, '0')
        const lo = ((c << OCTET_SHIFT) | d).toString(HEX_RADIX).padStart(HEX_GROUP_WIDTH, '0')
        expect(isPublicAddress(`2002:${hi}:${lo}::1`)).toBe(isPublic)

        const isAlwaysPrivate =
          a === 0 ||
          a === 10 ||
          a === 127 ||
          (a === 100 && b >= 64 && b <= 127) ||
          (a === 169 && b === 254) ||
          (a === 172 && b >= 16 && b <= 31) ||
          (a === 192 && b === 168) ||
          a >= 224
        if (isAlwaysPrivate) {
          expect(isPublic).toBe(false)
        }
      }),
      { numRuns: RUNS },
    )

    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (raw) => {
        expect(typeof isPublicAddress(raw)).toBe('boolean')
        if (raw.length > 0) {
          expect(isPublicAddress(`2606:4700:4700::1111%${raw}`)).toBe(false)
        }
      }),
      { numRuns: RUNS },
    )

    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 60 }), { maxLength: 8 }), (answers) => {
        const prefixes = nat64PrefixesOf(answers)
        expect(Array.isArray(prefixes)).toBe(true)
      }),
      { numRuns: RUNS },
    )
  })

  it('escapes all XML metacharacters invertibly in escapeXml', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme', maxLength: 80 }), (raw) => {
        const escaped = escapeXml(raw)
        expect(/[<>'"]/.test(escaped)).toBe(false)
        expect(/&(?!amp;|lt;|gt;|quot;|apos;)/.test(escaped)).toBe(false)
        expect(decodeXmlEntities(escaped)).toBe(raw)
      }),
      { numRuns: RUNS },
    )
  })

  it('preserves canonical format and total order laws for USD amounts', () => {
    fc.assert(
      fc.property(
        nonNegativeDecimal,
        nonNegativeDecimal,
        nonNegativeDecimal,
        (rawA, rawB, rawC) => {
          const a = canonicalUsd(rawA)
          const b = canonicalUsd(rawB)
          const c = canonicalUsd(rawC)
          expect(nonnegativeUsdSchema.safeParse(a).success).toBe(true)
          expect(canonicalUsd(a)).toBe(a)
          expect(compareUsdAmounts(a, a)).toBe(0)
          expect(compareUsdAmounts(a, b)).toBe(-compareUsdAmounts(b, a))
          if (compareUsdAmounts(a, b) <= 0 && compareUsdAmounts(b, c) <= 0) {
            expect(compareUsdAmounts(a, c)).toBeLessThanOrEqual(0)
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('redacts refusal account leaks and keeps redactSecrets idempotent', () => {
    const ident = fc.string({
      unit: fc.constantFrom(...IDENT_CHARS),
      minLength: 4,
      maxLength: 20,
    })

    fc.assert(
      fc.property(ident, ident, fc.uuid(), ident, (prefix, suffix, teamId, userId) => {
        const sample = `denied key ${prefix}****${suffix} for team ${teamId} user_id=${userId}`
        const scrubbed = scrubRefusalLeak(sample)
        expect(scrubbed).not.toContain(teamId)
        expect(scrubbed).not.toContain('****')
        expect(scrubbed).not.toContain(`user_id=${userId}`)
        expect(scrubRefusalLeak(scrubbed)).toBe(scrubbed)
      }),
      { numRuns: RUNS },
    )

    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (text) => {
        const once = redactSecrets(text)
        expect(redactSecrets(once)).toBe(once)
      }),
      { numRuns: RUNS },
    )
  })
})
