import { appendFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  RESOURCE_JOURNAL_ROOT,
  ResourceJournal,
  ResourceJournalError,
} from '../../src/core/usage/resourceJournal'
import { NodeUsageFs } from '../../src/runtime/usage/nodeUsageFs'
import { MILLISECONDS_PER_DAY } from '../../src/shared/constants'
import type { ResourceRecord } from '../../src/shared/resources'
import { fileRoots, findOnlyJsonlFile } from './helpers/tempDirs'

const roots = fileRoots()

function minuteRecord(atMs: number, cpuPercent = 42): ResourceRecord {
  return {
    type: 'resource',
    atMs,
    minute: {
      cpuPercent,
      memoryUsedPercent: 55,
      availableMemory: 'ample',
      gpuPercent: null,
      diskBusyPercent: null,
      level: 'normal',
      thresholds: { cpuMaxPercent: 80, memoryMaxPercent: 85, memoryMinFreeGiB: 2 },
    },
    event: null,
    work: [{ kind: 'toolShell', cpuSeconds: 4, peakMemoryBytes: 64_000_000 }],
  }
}

describe('ResourceJournal real disk persistence, live minutes, rollups, and delete fences', () => {
  it('appends records, writes live minutes, tolerates torn tails & newer versions, rolls up completed days, and enforces deleteWith', async () => {
    const dir = await roots.fresh('muse-res-journal-wf-')
    const fs = new NodeUsageFs(dir)
    const day1 = Date.UTC(2026, 9, 1, 10, 0, 0)
    const day2 = day1 + 2 * MILLISECONDS_PER_DAY
    let now = day1
    let isEnabled = true
    let resetAtMs = -1

    // Invalid writerId throws immediately
    expect(
      () =>
        new ResourceJournal(fs, {
          writerId: '../escape',
          now: () => now,
          isEnabled: () => true,
        }),
    ).toThrow('invalidResourceWriter')

    const journal = new ResourceJournal(fs, {
      writerId: 'collector-1',
      now: () => now,
      isEnabled: () => isEnabled,
      resetAtMs: () => resetAtMs,
      historyDays: () => 30,
    })

    // Disabled journal ignores appends & live writes
    isEnabled = false
    await journal.append(minuteRecord(day1))
    await journal.writeLive(minuteRecord(day1 + 60_000))
    expect(await journal.count()).toBe(0)

    // Enabled journal persists minute + event records and publishes live minute
    isEnabled = true
    await journal.append(minuteRecord(day1, 30))
    await journal.append({
      type: 'resource',
      atMs: day1 + 30_000,
      minute: null,
      event: {
        type: 'levelChanged',
        atMs: day1 + 30_000,
        from: 'normal',
        to: 'throttle',
        reason: 'cpu',
      },
      work: [],
    })
    await journal.writeLive(minuteRecord(day1 + 60_000, 60))

    // Append a newer-version line (skipped) plus an incomplete torn tail (ignored)
    const jsonlFile = findOnlyJsonlFile(dir)
    appendFileSync(jsonlFile, `${JSON.stringify({ v: 99, future: true })}\n`, 'utf8')
    appendFileSync(jsonlFile, '{"v":1,"torn":', 'utf8')

    const firstRead = await journal.read()
    expect(firstRead.records).toHaveLength(3)
    expect(firstRead.sources).toEqual(['collector-1', 'collector-1', 'collector-1'])
    expect(await journal.count()).toBe(4)

    // Advance clock 2 days so day1 is completed and eligible for rollup via retain()
    now = day2
    await journal.retain()
    const afterRollup = await journal.read()
    expect(afterRollup.days).toHaveLength(1)
    expect(afterRollup.days[0]?.day).toBe('2026-10-01')
    expect(afterRollup.days[0]?.minutes).toBe(1)
    expect(afterRollup.days[0]?.events).toBe(1)

    // Non-finite reset boundary fails closed with resourceHistoryCorrupt
    const savedReset = resetAtMs
    resetAtMs = Infinity
    await expect(journal.read()).rejects.toBeInstanceOf(ResourceJournalError)
    resetAtMs = savedReset

    // deleteWith sets reset boundary and removes the journal folder under the write lock
    await journal.deleteWith(() => {
      resetAtMs = now
      rmSync(path.join(dir, RESOURCE_JOURNAL_ROOT), { recursive: true, force: true })
      return Promise.resolve()
    })
    expect(await journal.count()).toBe(0)
    const afterDelete = await journal.read()
    expect(afterDelete.records).toEqual([])
    expect(afterDelete.days).toEqual([])

    // Appending a record stamped at or before resetAtMs is dropped silently
    await journal.append(minuteRecord(now))
    expect(await journal.count()).toBe(0)
  })
})
