// The browser check's runtime pin (M81 A1, design spec v4 §4.2): the shipped
// browserRuntime.json validates and agrees with itself, its publication
// record is the immutable ChromiumDash one, the platform comes from the OS
// and processor, and freshness is exact integer milliseconds at both
// boundaries (45 days for checks, 14 days of lag for release and weekly CI).
import { describe, expect, it } from 'vitest'
import {
  isPinCurrent,
  isPinFresh,
  parseRuntimeManifest,
  runtimePlatform,
} from '../../src/core/browser/runtime/runtimeManifest'
import shipped from '../../src/host/browser/runtime/browserRuntime.json'

const DAY = 86_400_000
const PUBLISHED = 1_796_154_166_722

/** A copy of the shipped pin a test may change. */
function copy(): typeof shipped {
  return structuredClone(shipped)
}

describe('the shipped runtime pin (M81 A1)', () => {
  it('validates, pins Chrome for Testing 158.0.8127.107 and keeps its immutable publication record', () => {
    const manifest = parseRuntimeManifest(shipped)
    expect(manifest?.version).toBe('158.0.8127.107')
    expect(manifest?.revision).toBe('1727472')
    // The ChromiumDash Stable records for this exact version (spec §4.2):
    // the earliest desktop one is the pin's date; a republish never moves it.
    expect(manifest?.publication).toEqual({
      version: '158.0.8127.107',
      channel: 'Stable',
      sources: [
        'https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Windows&num=200',
        'https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Linux&num=200',
        'https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Mac&num=200',
      ],
      platformTimes: { Windows: 1_796_154_171_988, Linux: PUBLISHED, Mac: 1_796_154_235_205 },
      publishedAtMs: PUBLISHED,
      publishedAt: '2026-12-01T19:42:46.722Z',
    })
  })

  it('names, for each platform, the archive and executable the release took from the archives themselves', () => {
    const manifest = parseRuntimeManifest(shipped)
    expect(Object.keys(manifest?.platforms ?? {})).toEqual([
      'win64',
      'linux64',
      'mac-x64',
      'mac-arm64',
      'linux-arm64',
    ])
    const records = Object.entries(manifest?.platforms ?? {})
    for (const [platform, record] of records) {
      if (record === undefined) throw new Error('Shipped platform pin missing')
      expect(record.url, platform).toBe(
        `https://storage.googleapis.com/chrome-for-testing-public/158.0.8127.107/${platform}/chrome-headless-shell-${platform}.zip`,
      )
      expect(record.executable.startsWith(`chrome-headless-shell-${platform}/`), platform).toBe(
        true,
      )
      expect(record.executableEntries, platform).toContain(record.executable)
      expect(record.extractedBytes, platform).toBeLessThan(400 * 1024 * 1024)
    }
    expect(manifest?.platforms.linux64.archiveSha256).toBe(
      'a471489f6d63a8bf235009d2a74f4465e9adff3c79eb8620602775a284b999af',
    )
    expect(manifest?.platforms['linux-arm64']?.archiveSha256).toBe(
      'efa5fb5763113b9ef27ca815ec53550e20626c033681a59a7f00bbbde7a59bcd',
    )
  })

  it('refuses a manifest that is not one, or whose records disagree', () => {
    expect(parseRuntimeManifest({})).toBeUndefined()
    const later = copy()
    later.publication.publishedAtMs = 1_796_154_171_988
    expect(parseRuntimeManifest(later)).toBeUndefined()
    const rendering = copy()
    rendering.publication.publishedAt = '2026-12-02T00:00:00.000Z'
    expect(parseRuntimeManifest(rendering)).toBeUndefined()
    const elsewhere = copy()
    elsewhere.platforms.linux64.url =
      'https://example.com/chrome-for-testing-public/158.0.8127.107/x.zip'
    expect(parseRuntimeManifest(elsewhere)).toBeUndefined()
    const otherVersion = copy()
    otherVersion.platforms.win64.url = otherVersion.platforms.win64.url.replace(
      '158.0.8127.107',
      '159.0.1.1',
    )
    expect(parseRuntimeManifest(otherVersion)).toBeUndefined()
    const notExecutable = copy()
    notExecutable.platforms['mac-x64'].executableEntries = [
      'chrome-headless-shell-mac-x64/libEGL.dylib',
    ]
    expect(parseRuntimeManifest(notExecutable)).toBeUndefined()
    const extra = { ...copy(), note: 'x' }
    expect(parseRuntimeManifest(extra)).toBeUndefined()
    const traversal = copy()
    traversal.platforms.linux64.executable = '../chrome-headless-shell'
    expect(parseRuntimeManifest(traversal)).toBeUndefined()
  })

  it('maps this OS and processor to its pinned platform, and any other to none', () => {
    expect(runtimePlatform('win32', 'x64')).toBe('win64')
    expect(runtimePlatform('linux', 'x64')).toBe('linux64')
    expect(runtimePlatform('darwin', 'x64')).toBe('mac-x64')
    expect(runtimePlatform('darwin', 'arm64')).toBe('mac-arm64')
    expect(runtimePlatform('win32', 'arm64')).toBeUndefined()
    expect(runtimePlatform('linux', 'arm64')).toBe('linux-arm64')
    expect(runtimePlatform('win32', 'ia32')).toBeUndefined()
    expect(runtimePlatform('freebsd', 'x64')).toBeUndefined()
  })
})

describe('the pin’s freshness (M81 A1)', () => {
  it('refuses checks from exactly 45 days after the publication, never a millisecond before', () => {
    const expiry = PUBLISHED + 45 * DAY
    expect(new Date(expiry).toISOString()).toBe('2027-01-15T19:42:46.722Z')
    expect(isPinFresh(PUBLISHED, expiry - 1)).toBe(true)
    expect(isPinFresh(PUBLISHED, expiry)).toBe(false)
    expect(isPinFresh(PUBLISHED, expiry + 1)).toBe(false)
    expect(isPinFresh(PUBLISHED, PUBLISHED)).toBe(true)
  })

  it('refuses a future, unknown or malformed date and a clock earlier than the publication', () => {
    expect(isPinFresh(PUBLISHED, PUBLISHED - 1)).toBe(false)
    expect(isPinFresh(NaN, PUBLISHED)).toBe(false)
    expect(isPinFresh(PUBLISHED + 0.5, PUBLISHED + DAY)).toBe(false)
    expect(isPinFresh(PUBLISHED, Infinity)).toBe(false)
  })

  it('fails release and weekly CI only past 14 days of lag: exactly 14 days passes', () => {
    expect(isPinCurrent(PUBLISHED, PUBLISHED + 14 * DAY - 1)).toBe(true)
    expect(isPinCurrent(PUBLISHED, PUBLISHED + 14 * DAY)).toBe(true)
    expect(isPinCurrent(PUBLISHED, PUBLISHED + 14 * DAY + 1)).toBe(false)
    expect(isPinCurrent(PUBLISHED, NaN)).toBe(false)
  })

  it('keeps an old pin’s date when a new extension version ships it again', () => {
    // A republish copies the record unchanged: the date is the version's,
    // never the extension release's, so an old pin still expires on time.
    const republished = parseRuntimeManifest(structuredClone(shipped))
    expect(republished?.publication.publishedAtMs).toBe(PUBLISHED)
    expect(isPinFresh(republished?.publication.publishedAtMs ?? 0, PUBLISHED + 45 * DAY)).toBe(
      false,
    )
  })
})
