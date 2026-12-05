#!/usr/bin/env node
// Merge LCOV files across sharded Vitest `--coverage` runs (PLAN.md D264, M129 D).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { collectLcovFiles, mergeLcovTexts } from './lib/lcovMerge.mjs'

const args = process.argv.slice(2)
const inputs = []
let minLines
let summaryOut
for (let index = 0; index < args.length; index += 1) {
  const token = args[index]
  if (token === '--min-lines') {
    minLines = Number(args[index + 1])
    index += 1
  } else if (token === '--summary') {
    summaryOut = args[index + 1]
    index += 1
  } else {
    inputs.push(token)
  }
}
const files = collectLcovFiles(inputs)
if (files.length === 0) {
  console.error('No LCOV coverage files found')
  process.exit(1)
}
const merged = mergeLcovTexts(files.map((file) => readFileSync(file, 'utf8')))
const report = {
  shards: files.length,
  ...merged,
  linePctFormatted: `${merged.linePct.toFixed(2)}%`,
  branchPctFormatted: `${merged.branchPct.toFixed(2)}%`,
  silverStatementFloor: 80,
  goldStatementTarget: 90,
  goldBranchTarget: 80,
}
if (summaryOut !== undefined) {
  mkdirSync(path.dirname(summaryOut), { recursive: true })
  writeFileSync(summaryOut, `${JSON.stringify(report, null, 2)}\n`)
}
console.log(
  `coverage (${String(files.length)} LCOV files, ${String(merged.files)} source files): ` +
    `lines ${String(merged.linesHit)}/${String(merged.linesFound)} (${report.linePctFormatted}) | ` +
    `branches ${String(merged.branchesHit)}/${String(merged.branchesFound)} (${report.branchPctFormatted})`,
)
if (minLines !== undefined && Number.isFinite(minLines) && merged.linePct < minLines) {
  console.error(
    `FAIL merged line coverage ${report.linePctFormatted} is below floor ${String(minLines)}%`,
  )
  process.exit(1)
}
