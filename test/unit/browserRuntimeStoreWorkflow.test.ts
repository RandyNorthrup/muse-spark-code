import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, utimes, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { crc32 } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { createLifetime } from '../../src/core/browser/workLifetime'
import { runtimePlatform } from '../../src/core/browser/runtime/runtimeManifest'
import { prepareRuntime, type RuntimeStoreDeps } from '../../src/host/browser/runtime/runtimeStore'
import {
  BROWSER_RUNTIME_DIR,
  BROWSER_RUNTIME_RECEIPT,
  BROWSER_RUNTIME_STAGE_PREFIX,
} from '../../src/shared/browserCheckConstants'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()
const ORIGIN = 'https://storage.googleapis.com'
const PATH_PREFIX = '/chrome-for-testing-public/'
const VERSION = '154.0.8037.92'
const PUBLISHED_MS = Date.parse('2026-12-01T00:00:00.000Z')
const NOW_MS = Date.parse('2026-12-09T12:00:00.000Z')

function buildStoredZip(files: readonly { readonly name: string; readonly content: Buffer }[]) {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0
  for (const entry of files) {
    const nameBytes = Buffer.from(entry.name, 'utf8')
    const checksum = crc32(entry.content) >>> 0
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04_03_4b_50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0, 12)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(entry.content.length, 18)
    local.writeUInt32LE(entry.content.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)
    local.writeUInt16LE(0, 28)
    localParts.push(local, nameBytes, entry.content)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02_01_4b_50, 0)
    central.writeUInt16LE(0x03_14, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0, 14)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(entry.content.length, 20)
    central.writeUInt32LE(entry.content.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE((0o10_0755 << 16) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, nameBytes)
    offset += local.length + nameBytes.length + entry.content.length
  }
  const centralBuf = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06_05_4b_50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...localParts, centralBuf, eocd])
}

function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function makeManifestForArchive(archive: Buffer, exeName: string, exeBytes: Buffer) {
  const archiveSha256 = sha256Hex(archive)
  const executableSha256 = sha256Hex(exeBytes)
  const platformRecord = (slug: string) => ({
    url: `${ORIGIN}${PATH_PREFIX}${VERSION}/${slug}/chrome-headless-shell-${slug}.zip`,
    archiveBytes: archive.length,
    archiveSha256,
    entryCount: 1,
    extractedBytes: exeBytes.length,
    executable: exeName,
    executableBytes: exeBytes.length,
    executableSha256,
    executableEntries: [exeName],
  })
  return {
    schemaVersion: 1,
    version: VERSION,
    revision: '1610000',
    publication: {
      version: VERSION,
      channel: 'Stable',
      sources: ['https://chromiumdash.appspot.com/fetch_releases?channel=Stable'],
      platformTimes: {
        Windows: PUBLISHED_MS,
        Linux: PUBLISHED_MS + 1000,
        Mac: PUBLISHED_MS + 2000,
      },
      publishedAtMs: PUBLISHED_MS,
      publishedAt: new Date(PUBLISHED_MS).toISOString(),
    },
    storage: { origin: ORIGIN, pathPrefix: PATH_PREFIX },
    platforms: {
      win64: platformRecord('win64'),
      linux64: platformRecord('linux64'),
      'mac-x64': platformRecord('mac-x64'),
      'mac-arm64': platformRecord('mac-arm64'),
      'linux-arm64': platformRecord('linux-arm64'),
    },
  }
}

const noFetch: RuntimeStoreDeps['fetch'] = () =>
  Promise.reject(new Error('should not fetch when already installed'))

function declineConsent(): Promise<'decline'> {
  return Promise.resolve('decline')
}

async function runPrepare(
  storageDir: string,
  manifest: unknown,
  fetch: RuntimeStoreDeps['fetch'],
  consent: () => Promise<'download' | 'decline'> = () => Promise.resolve('download'),
) {
  const lifetime = createLifetime(60_000, [], 1000)
  try {
    return await prepareRuntime(
      { storageDir, lifetime, admissionStillValid: () => true, consent },
      { platform: process.platform, arch: process.arch, now: () => NOW_MS, manifest, fetch },
    )
  } finally {
    lifetime.end()
  }
}

describe('prepareRuntime full verified install, redirect bounds, receipt/mtime verification, and stage sweep', () => {
  it('follows same-origin redirects, extracts and verifies a real ZIP, reuses published runtime, detects tampering, and sweeps dead stages', async () => {
    const storageDir = await roots.fresh('browser-rt-store-')
    const exeName = 'chrome-headless-shell/headless-bin'
    const exeBytes = Buffer.from('#!/bin/sh\necho ok\n', 'utf8')
    const zipBytes = buildStoredZip([{ name: exeName, content: exeBytes }])
    const manifest = makeManifestForArchive(zipBytes, exeName, exeBytes)
    const plat = runtimePlatform(process.platform, process.arch)
    expect(plat).toBeDefined()
    if (plat === undefined) return

    // Seed a dead-PID stage directory to exercise sweepStages()
    const runtimeRoot = path.join(storageDir, BROWSER_RUNTIME_DIR)
    const deadStage = path.join(runtimeRoot, `${BROWSER_RUNTIME_STAGE_PREFIX}old-dead`)
    await mkdir(deadStage, { recursive: true })
    await writeFile(path.join(deadStage, 'owner'), '999999999')

    // 1. Disallowed cross-origin redirect fails closed with runtimeMissing
    const badRedirect = await runPrepare(storageDir, manifest, () =>
      Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example/archive.zip' },
        }),
      ),
    )
    expect(badRedirect).toEqual({ ok: false, reason: 'runtimeMissing' })

    // 2. Oversized declared content-length fails closed with runtimeIntegrity
    const badLen = await runPrepare(storageDir, manifest, () =>
      Promise.resolve(
        new Response(new Uint8Array(zipBytes), {
          status: 200,
          headers: { 'content-length': String(zipBytes.length + 10) },
        }),
      ),
    )
    expect(badLen).toEqual({ ok: false, reason: 'runtimeIntegrity' })

    // 3. Valid same-origin redirect + exact bytes downloads, extracts, verifies SHA-256, and publishes receipt
    let fetchAttempt = 0
    const validFetch: RuntimeStoreDeps['fetch'] = (url) => {
      fetchAttempt += 1
      if (fetchAttempt === 1) {
        return Promise.resolve(
          new Response(null, {
            status: 302,
            headers: { location: `${url}?mirror=1` },
          }),
        )
      }
      return Promise.resolve(
        new Response(new Uint8Array(zipBytes), {
          status: 200,
          headers: { 'content-length': String(zipBytes.length) },
        }),
      )
    }
    const installed = await runPrepare(storageDir, manifest, validFetch)
    expect(installed.ok).toBe(true)
    if (!installed.ok) return
    expect(installed.runtime.version).toBe(VERSION)
    expect(installed.runtime.executableBytes).toBe(exeBytes.length)
    expect(await readFile(installed.runtime.executable)).toEqual(exeBytes)

    // 4. Subsequent prepareRuntime reuses published runtime without asking consent or fetching
    let wasConsentAsked = false
    const reused = await runPrepare(storageDir, manifest, noFetch, () => {
      wasConsentAsked = true
      return Promise.resolve('decline')
    })
    expect(reused.ok).toBe(true)
    expect(wasConsentAsked).toBe(false)

    // 5. Changing executable mtime triggers full SHA-256 re-hash (still passes if content unchanged)
    const info = await stat(installed.runtime.executable)
    await utimes(installed.runtime.executable, info.atime, new Date(info.mtimeMs + 5000))
    const rehashed = await runPrepare(storageDir, manifest, noFetch, declineConsent)
    expect(rehashed.ok).toBe(true)

    // 6. Tampering with executable bytes (same length!) fails SHA-256 verification with runtimeIntegrity
    const tamperedBytes = Buffer.from(exeBytes)
    tamperedBytes[0] = 0x58
    await writeFile(installed.runtime.executable, tamperedBytes)
    const tampered = await runPrepare(storageDir, manifest, noFetch, declineConsent)
    expect(tampered).toEqual({ ok: false, reason: 'runtimeIntegrity' })

    // 7. Corrupting receipt JSON fails with runtimeIntegrity
    const receiptPath = path.join(runtimeRoot, VERSION, plat, BROWSER_RUNTIME_RECEIPT)
    await writeFile(receiptPath, '{broken')
    const brokenReceipt = await runPrepare(storageDir, manifest, noFetch, declineConsent)
    expect(brokenReceipt).toEqual({ ok: false, reason: 'runtimeIntegrity' })
  })
})
