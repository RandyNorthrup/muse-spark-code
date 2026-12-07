// Pure LCOV merger for sharded Vitest `--coverage` runs (PLAN.md D264, M129 D).
// Uses Node built-ins only.
import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'

function parseCount(raw) {
  if (!/^\d+$/.test(raw)) return
  const parsed = Number(raw)
  return Number.isSafeInteger(parsed) ? parsed : undefined
}

/** Collect every `lcov.info` / `*.lcov` file under the named files or directories. */
export function collectLcovFiles(inputs) {
  const files = []
  const visit = (target) => {
    const stat = statSync(target)
    if (stat.isFile()) {
      files.push(target)
      return
    }
    if (!stat.isDirectory()) return
    const entries = readdirSync(target).toSorted((left, right) => left.localeCompare(right, 'en'))
    for (const entry of entries) {
      const child = path.join(target, entry)
      const childStat = statSync(child)
      if (childStat.isDirectory()) visit(child)
      else if (entry === 'lcov.info' || entry.endsWith('.lcov')) files.push(child)
    }
  }
  for (const input of inputs) visit(input)
  return files
}

function normalizeSourceFile(rawPath) {
  const slashed = rawPath.replaceAll('\\', '/')
  // Strip runner checkout prefixes (Linux/macOS/Windows) so cross-OS shards merge onto one key.
  const srcIndex = slashed.indexOf('/src/')
  return srcIndex !== -1 && (slashed.startsWith('/') || /^[A-Za-z]:\//.test(slashed))
    ? slashed.slice(srcIndex + 1)
    : slashed
}

/** Merge LCOV texts by normalized source file path, taking the max hit count per line/branch. */
export function mergeLcovTexts(texts) {
  const records = new Map()
  const ensure = (sourceFile) => {
    let record = records.get(sourceFile)
    if (record === undefined) {
      record = { lines: new Map(), branches: new Map() }
      records.set(sourceFile, record)
    }
    return record
  }
  for (const text of texts) {
    let current
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (line.startsWith('SF:')) {
        current = ensure(normalizeSourceFile(line.slice(3)))
      } else if (line === 'end_of_record') {
        current = undefined
      } else if (current !== undefined && line.startsWith('DA:')) {
        const [lineNo, hitsText] = line.slice(3).split(',', 2)
        const hits = hitsText === undefined ? undefined : parseCount(hitsText)
        if (lineNo !== undefined && hits !== undefined) {
          current.lines.set(lineNo, Math.max(current.lines.get(lineNo) ?? 0, hits))
        }
      } else if (current !== undefined && line.startsWith('BRDA:')) {
        const parts = line.slice(5).split(',', 4)
        if (parts.length === 4) {
          const key = `${parts[0]},${parts[1]},${parts[2]}`
          const hits = parts[3] === '-' ? 0 : parseCount(parts[3])
          if (hits !== undefined) {
            current.branches.set(key, Math.max(current.branches.get(key) ?? 0, hits))
          }
        }
      }
    }
  }
  let linesFound = 0
  let linesHit = 0
  let branchesFound = 0
  let branchesHit = 0
  for (const record of records.values()) {
    linesFound += record.lines.size
    for (const hits of record.lines.values()) if (hits > 0) linesHit += 1
    branchesFound += record.branches.size
    for (const hits of record.branches.values()) if (hits > 0) branchesHit += 1
  }
  const linePct = linesFound === 0 ? 0 : (linesHit / linesFound) * 100
  const branchPct = branchesFound === 0 ? 0 : (branchesHit / branchesFound) * 100
  return {
    files: records.size,
    linesFound,
    linesHit,
    linePct,
    branchesFound,
    branchesHit,
    branchPct,
  }
}
