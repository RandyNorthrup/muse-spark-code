// Deterministic USTAR/PAX `.tgz` normalization (PLAN.md M129 D, OpenSSF Best
// Practices build_repeatable / build_reproducible). Sorts entries lexicographically,
// normalizes timestamps to SOURCE_DATE_EPOCH (or 0), zeros uid/gid/uname/gname,
// normalizes modes to 0755/0644, clears gzip header MTIME and sets OS=3 (Unix),
// and verifies round-trip member byte equality before atomic replacement.
// Uses Node built-ins only.
import { Buffer } from 'node:buffer'
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { gunzipSync, gzipSync } from 'node:zlib'

const BLOCK_BYTES = 512
const CHECKSUM_OFFSET = 148
const CHECKSUM_LENGTH = 8
const GZIP_MTIME_OFFSET = 4
const GZIP_OS_OFFSET = 9
const GZIP_OS_UNIX = 3
const DROPPED_PAX_KEYS = new Set(['mtime', 'atime', 'ctime', 'LIBARCHIVE.creationtime'])

/** Parse an optional non-negative integer SOURCE_DATE_EPOCH (seconds since Unix epoch). */
export function parseSourceDateEpoch(raw = process.env['SOURCE_DATE_EPOCH']) {
  if (raw === undefined || raw.trim() === '') return 0
  if (!/^\d+$/.test(raw.trim())) {
    throw new Error(`Invalid SOURCE_DATE_EPOCH: ${raw}`)
  }
  const value = Number(raw.trim())
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Out-of-range SOURCE_DATE_EPOCH: ${raw}`)
  }
  return value
}

function isZeroBlock(buffer, offset) {
  const end = Math.min(offset + BLOCK_BYTES, buffer.length)
  for (let index = offset; index < end; index += 1) {
    if (buffer[index] !== 0) return false
  }
  return true
}

function readString(header, offset, length) {
  const slice = header.subarray(offset, offset + length)
  const nul = slice.indexOf(0)
  return (nul === -1 ? slice : slice.subarray(0, nul)).toString('utf8')
}

function readOctal(header, offset, length) {
  const text = readString(header, offset, length).trim()
  if (text === '') return 0
  const parsed = Number.parseInt(text, 8)
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid tar octal field at offset ${String(offset)}: ${text}`)
  }
  return parsed
}

function writeOctal(header, offset, length, value) {
  const width = length - 1
  const text = value.toString(8).padStart(width, '0')
  if (text.length > width) throw new Error(`Tar octal field overflow: ${String(value)}`)
  header.fill(0, offset, offset + length)
  header.write(text, offset, 'ascii')
}

function stampChecksum(header) {
  header.fill(0x20, CHECKSUM_OFFSET, CHECKSUM_OFFSET + CHECKSUM_LENGTH)
  let sum = 0
  for (let index = 0; index < BLOCK_BYTES; index += 1) sum += header[index] ?? 0
  const octal = sum.toString(8).padStart(6, '0')
  header.write(octal, CHECKSUM_OFFSET, 'ascii')
  header[CHECKSUM_OFFSET + 6] = 0
  header[CHECKSUM_OFFSET + 7] = 0x20
}

function parsePaxRecords(payload) {
  const records = []
  let position = 0
  while (position < payload.length) {
    const space = payload.indexOf(0x20, position)
    if (space === -1) break
    const lengthText = payload.subarray(position, space).toString('ascii')
    const length = /^\d+$/.test(lengthText) ? Number(lengthText) : 0
    if (!Number.isSafeInteger(length) || length <= 0 || position + length > payload.length) break
    const line = payload.subarray(position, position + length).toString('utf8')
    const eq = line.indexOf('=')
    if (eq !== -1) {
      const key = line.slice(line.indexOf(' ') + 1, eq)
      const value = line.slice(eq + 1).replace(/\n$/, '')
      records.push([key, value])
    }
    position += length
  }
  return records
}

function encodePaxRecords(records) {
  const chunks = []
  for (const [key, value] of records) {
    const body = ` ${key}=${value}\n`
    let length = Buffer.byteLength(body, 'utf8') + 1
    while (String(length).length + Buffer.byteLength(body, 'utf8') !== length) {
      length = String(length).length + Buffer.byteLength(body, 'utf8')
    }
    chunks.push(Buffer.from(`${String(length)}${body}`, 'utf8'))
  }
  return Buffer.concat(chunks)
}

function paddedBlock(bytes) {
  const remainder = bytes.length % BLOCK_BYTES
  return remainder === 0 ? bytes : Buffer.concat([bytes, Buffer.alloc(BLOCK_BYTES - remainder)])
}

function parseTarEntries(tar) {
  const entries = []
  let offset = 0
  let pendingPax
  let pendingLongName
  while (offset + BLOCK_BYTES <= tar.length) {
    if (isZeroBlock(tar, offset)) break
    const header = Buffer.from(tar.subarray(offset, offset + BLOCK_BYTES))
    offset += BLOCK_BYTES
    const size = readOctal(header, 124, 12)
    const typeFlag = String.fromCodePoint(header[156] ?? 0)
    const payload = Buffer.from(tar.subarray(offset, offset + size))
    offset += Math.ceil(size / BLOCK_BYTES) * BLOCK_BYTES
    if (typeFlag === 'g') {
      // Drop global PAX header timestamps/metadata rather than carrying build-time state.
      continue
    }
    if (typeFlag === 'x') {
      pendingPax = { header, payload }
      continue
    }
    if (typeFlag === 'L') {
      pendingLongName = { header, payload }
      continue
    }
    const prefix = readString(header, 345, 155)
    const rawName = readString(header, 0, 100)
    let fullPath = prefix === '' ? rawName : `${prefix}/${rawName}`
    if (pendingLongName !== undefined) {
      fullPath = pendingLongName.payload.toString('utf8').replace(/\0+$/, '')
    }
    let filteredPax
    if (pendingPax !== undefined) {
      const kept = parsePaxRecords(pendingPax.payload).filter(([key, value]) => {
        if (key === 'path') fullPath = value
        return !DROPPED_PAX_KEYS.has(key)
      })
      if (kept.length > 0) {
        filteredPax = {
          header: Buffer.from(pendingPax.header),
          payload: encodePaxRecords(kept),
        }
      }
    }
    entries.push({
      path: fullPath,
      typeFlag,
      header,
      payload,
      pax: filteredPax,
      longName: pendingLongName,
    })
    pendingPax = undefined
    pendingLongName = undefined
  }
  return entries
}

function normalizeHeader(header, epochSeconds, mode) {
  writeOctal(header, 100, 8, mode)
  writeOctal(header, 108, 8, 0) // uid
  writeOctal(header, 116, 8, 0) // gid
  writeOctal(header, 136, 12, epochSeconds)
  header.fill(0, 265, 297) // uname
  header.fill(0, 297, 329) // gname
  stampChecksum(header)
}

function normalizedMode(typeFlag, rawMode) {
  if (typeFlag === '5') return 0o755
  if (typeFlag === '2') return 0o777
  return (rawMode & 0o111) === 0 ? 0o644 : 0o755
}

/** Rewrite a `.tgz` buffer into deterministic byte-exact output for a fixed `epochSeconds`. */
export function normalizeTgzBuffer(tgzBytes, epochSeconds = parseSourceDateEpoch()) {
  const tar = gunzipSync(tgzBytes)
  const entries = parseTarEntries(tar).toSorted((left, right) =>
    left.path.localeCompare(right.path, 'en'),
  )
  const chunks = []
  for (const entry of entries) {
    if (entry.pax !== undefined) {
      writeOctal(entry.pax.header, 124, 12, entry.pax.payload.length)
      normalizeHeader(entry.pax.header, epochSeconds, 0o644)
      chunks.push(entry.pax.header, paddedBlock(entry.pax.payload))
    }
    if (entry.longName !== undefined) {
      normalizeHeader(entry.longName.header, epochSeconds, 0o644)
      chunks.push(entry.longName.header, paddedBlock(entry.longName.payload))
    }
    const rawMode = readOctal(entry.header, 100, 8)
    normalizeHeader(entry.header, epochSeconds, normalizedMode(entry.typeFlag, rawMode))
    chunks.push(entry.header, paddedBlock(entry.payload))
  }
  chunks.push(Buffer.alloc(BLOCK_BYTES * 2))
  const normalizedTar = Buffer.concat(chunks)
  const gzipped = Buffer.from(gzipSync(normalizedTar, { level: 9 }))
  gzipped.writeUInt32LE(0, GZIP_MTIME_OFFSET)
  gzipped[GZIP_OS_OFFSET] = GZIP_OS_UNIX
  // Round-trip verification: every member path and payload byte must match exactly.
  const verifyEntries = parseTarEntries(gunzipSync(gzipped))
  if (verifyEntries.length !== entries.length) {
    throw new Error('Normalized tarball member count mismatch')
  }
  for (const [index, before] of entries.entries()) {
    const after = verifyEntries[index]
    if (before.path !== after.path || !before.payload.equals(after.payload)) {
      throw new Error(`Normalized tarball content mismatch: ${before.path}`)
    }
  }
  return gzipped
}

/** Atomically normalize an on-disk `.tgz` archive in place. */
export function normalizeTgzFile(archivePath, epochSeconds = parseSourceDateEpoch()) {
  const original = readFileSync(archivePath)
  const normalized = normalizeTgzBuffer(original, epochSeconds)
  const temporary = `${archivePath}.repro`
  try {
    writeFileSync(temporary, normalized)
    renameSync(temporary, archivePath)
  } finally {
    rmSync(temporary, { force: true })
  }
}
