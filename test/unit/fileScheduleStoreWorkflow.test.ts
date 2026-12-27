// Real-code disk workflow coverage for createFileScheduleStore and
// createFileScheduleMigrationSource (src/host/backend/fileScheduleStore.ts).
import { mkdir, readFile, realpath, utimes, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createFileScheduleMigrationSource,
  createFileScheduleStore,
} from '../../src/host/backend/fileScheduleStore'
import { SCHEDULE_CLAIM_RETENTION_MS } from '../../src/shared/constants'
import type { ScheduledPrompt } from '../../src/shared/schedule'
import { warnLogPair } from './helpers/memoryLogs'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function makeJob(overrides: Partial<ScheduledPrompt> = {}): ScheduledPrompt {
  const base = 1_770_000_000_000
  return {
    id: 'sched-alpha',
    sessionId: 'session-1',
    workspaceRoot: '/work/project',
    accountId: 'acct-1',
    prompt: 'Check build health',
    cadence: { kind: 'interval', everyMs: 60_000 },
    createdAtMs: base - 120_000,
    expiresAtMs: base + 3_600_000,
    nextFireAtMs: base,
    fireCount: 0,
    ...overrides,
  }
}

describe('createFileScheduleStore real disk persistence, claims, and retention', () => {
  it('creates, lists, claims once via wx receipt, advances nextFireAtMs, cleans expired/stale receipts, and removes', async () => {
    const dir = await realpath(await roots.fresh('muse-file-sched-'))
    const storeDir = path.join(dir, 'schedules')
    const { log, warned } = warnLogPair()
    let nowMs = 1_770_000_000_000
    const store = createFileScheduleStore({ directory: storeDir, now: () => nowMs, log })

    // Missing directory reads as empty list
    expect(await store.list('session-1')).toEqual([])

    // Invalid job shape and unsafe id are rejected
    await expect(store.create({ ...makeJob(), id: '../escape' })).rejects.toThrow(
      /cannot name a file/u,
    )

    const jobA = makeJob({ id: 'job-a', nextFireAtMs: nowMs })
    const jobB = makeJob({ id: 'job-b', nextFireAtMs: nowMs + 120_000 })
    const otherSession = makeJob({ id: 'job-other', sessionId: 'session-2', nextFireAtMs: nowMs })
    const expiredJob = makeJob({
      id: 'job-expired',
      nextFireAtMs: nowMs - 60_000,
      expiresAtMs: nowMs - 1000,
    })

    await store.create(jobA)
    await store.create(jobB)
    await store.create(otherSession)
    await store.create(expiredJob)
    // Duplicate id collides via wx
    await expect(store.create(jobA)).rejects.toThrow()

    // Seed corrupt JSON and mismatched-id job files -> skipped with warnings
    await writeFile(path.join(storeDir, 'corrupt.json'), '{broken', 'utf8')
    await writeFile(
      path.join(storeDir, 'wrong-id.json'),
      JSON.stringify(makeJob({ id: 'different-id' })),
      'utf8',
    )
    // Seed an old receipt past retention so list() cleans it up
    const staleReceipt = path.join(storeDir, 'job-a.1000.claim')
    await writeFile(staleReceipt, JSON.stringify({ admittedAtMs: 1000 }), 'utf8')
    const oldTime = new Date(nowMs - SCHEDULE_CLAIM_RETENTION_MS - 60_000)
    await utimes(staleReceipt, oldTime, oldTime)

    const listed = await store.list('session-1')
    expect(listed.map((j) => j.id)).toEqual(['job-a', 'job-b'])
    expect(warned.length).toBeGreaterThanOrEqual(2)

    // Future occurrence is refused
    expect(await store.claim(jobB, jobB.nextFireAtMs)).toBe(false)

    // Due occurrence claims once via wx; duplicate claim returns false
    expect(await store.claim(jobA, jobA.nextFireAtMs)).toBe(true)
    expect(await store.claim(jobA, jobA.nextFireAtMs)).toBe(false)

    // Listing after claim recovers advanced nextFireAtMs, fireCount=1, lastFireAtMs
    const afterClaim = await store.list('session-1')
    const updatedA = afterClaim.find((j) => j.id === 'job-a')
    expect(updatedA?.fireCount).toBe(1)
    expect(updatedA?.lastFireAtMs).toBe(jobA.nextFireAtMs)
    expect(updatedA?.nextFireAtMs).toBeGreaterThan(jobA.nextFireAtMs)

    // Corrupted receipt file still counts via stat mtime fallback
    const crashedReceipt = path.join(storeDir, `job-b.${String(jobB.nextFireAtMs)}.claim`)
    await writeFile(crashedReceipt, '{truncated', 'utf8')
    const crashTime = new Date(jobB.nextFireAtMs + 1000)
    await utimes(crashedReceipt, crashTime, crashTime)
    nowMs = jobB.nextFireAtMs + 5000
    const afterCrash = await store.list('session-1')
    const updatedB = afterCrash.find((j) => j.id === 'job-b')
    expect(updatedB?.fireCount).toBe(1)

    // Remove enforces session ownership
    expect(await store.remove('session-2', 'job-a')).toBe(false)
    expect(await store.remove('session-1', 'job-a')).toBe(true)
    expect(await store.remove('session-1', 'job-a')).toBe(false)
  })

  it('freezes v1 schedules with migration seals, snapshots receipts, and verifies fingerprint before removal', async () => {
    const dir = await realpath(await roots.fresh('muse-file-sched-mig-'))
    const storeDir = path.join(dir, 'v1')
    const { log } = warnLogPair()
    const nowMs = 1_770_000_000_000

    // Missing directory freezes as empty
    const migration = createFileScheduleMigrationSource(storeDir)
    expect(await migration.freeze()).toEqual([])

    await mkdir(storeDir, { recursive: true })
    const store = createFileScheduleStore({ directory: storeDir, now: () => nowMs, log })
    const job = makeJob({ id: 'mig-job', nextFireAtMs: nowMs })
    await store.create(job)
    expect(await store.claim(job, job.nextFireAtMs)).toBe(true)

    const frozen = await migration.freeze()
    expect(frozen).toHaveLength(1)
    const entry = frozen[0]
    if (entry === undefined) throw new Error('expected frozen migration entry')
    expect(entry.job.id).toBe('mig-job')
    expect(entry.occurrences).toEqual([job.nextFireAtMs])
    expect(entry.job.fireCount).toBeGreaterThanOrEqual(1)

    // Sealed job is hidden from v1 store list()
    expect(await store.list('session-1')).toEqual([])

    // Tampered fingerprint refuses removeVerified
    await expect(
      migration.removeVerified({ ...entry, fingerprint: '0'.repeat(64) }),
    ).rejects.toThrow('scheduleMigrationSourceChanged')

    // Exact fingerprint removes v1 JSON while keeping seal and receipt
    await migration.removeVerified(entry)
    await expect(readFile(path.join(storeDir, 'mig-job.json'), 'utf8')).rejects.toThrow()
    expect(await readFile(path.join(storeDir, 'mig-job.json.migration'), 'utf8')).toBe('')
  })
})
