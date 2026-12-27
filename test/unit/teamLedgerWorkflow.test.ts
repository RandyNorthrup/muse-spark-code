import { access, appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SpendLedgerError } from '../../src/core/paid/spendLedgerError'
import { teamDayKey, ZERO_TEAM_METER_USAGE } from '../../src/core/team/teamMeter'
import {
  isTeamLedgerActive,
  ledgerMeterRows,
  resetLedgerRow,
  safeParseLine,
  TeamLedger,
  type TeamLedgerRecord,
  type TeamLedgerRow,
} from '../../src/host/team/teamLedger'
import {
  MILLISECONDS_PER_DAY,
  TEAM_LEDGER_FILE_PREFIX,
  TEAM_LEDGER_FILE_SUFFIX,
  TEAM_LEDGER_LINE_MAX_BYTES,
} from '../../src/shared/constants'
import { usdInputSchema } from '../../src/shared/usdSchema'
import { collectingLogger } from './helpers/collectingLogger'
import { fileRoots } from './helpers/tempDirs'

const NOW_MS = Date.parse('2026-12-09T12:00:00.000Z')
const OLD_MS = NOW_MS - 10 * MILLISECONDS_PER_DAY
const TODAY_KEY = teamDayKey(NOW_MS)
const OLD_KEY = teamDayKey(OLD_MS)
const roots = fileRoots()

function sampleTaskRecord(
  overrides: Partial<TeamLedgerRecord> & { readonly taskId: string },
): TeamLedgerRecord {
  return {
    kind: 'task',
    workspaceId: 'ws-alpha',
    roleId: 'coder',
    entryId: 'entry-1',
    agentKey: 'coder-1',
    modelId: 'muse-spark-1.3',
    provider: 'meta',
    billing: 'key',
    settings: [{ name: 'effort', value: 'high' }],
    workspaceMode: 'own-branch',
    branch: 'team/task-1',
    brief: 'Implement payment parser',
    reasonCode: 'started',
    startMs: NOW_MS,
    status: 'running',
    outcome: undefined,
    usage: {
      ...ZERO_TEAM_METER_USAGE,
      inputTokens: 120,
      outputTokens: 80,
      calls: 1,
      costUsd: usdInputSchema.parse('0.04'),
      tasks: 1,
    },
    estimated: false,
    links: {},
    lease: { holder: 'win-1', sinceMs: NOW_MS },
    ...overrides,
  }
}

function ledgerFilePath(dir: string, dayKey: string): string {
  return path.join(dir, 'win-1', `${TEAM_LEDGER_FILE_PREFIX}${dayKey}${TEAM_LEDGER_FILE_SUFFIX}`)
}

describe('TeamLedger real-disk persistence, recovery, resets, and retention rollups', () => {
  it('records, buffers same-status updates, flushes, skips partial crash lines, and captures reset baselines', async () => {
    expect(isTeamLedgerActive('running')).toBe(true)
    expect(isTeamLedgerActive('queued')).toBe(true)
    expect(isTeamLedgerActive('finished')).toBe(false)
    expect(safeParseLine('{bad-json')).toBeUndefined()
    expect(safeParseLine(JSON.stringify({ kind: 'invalid' }))).toBeUndefined()

    const dir = await roots.fresh('team-ledger-')
    const logs: string[] = []
    const ledger = new TeamLedger({
      log: collectingLogger(logs),
      directory: dir,
      workspaceId: 'ws-alpha',
      windowId: 'win-1',
      now: () => NOW_MS,
      flushMs: 25,
      retentionDays: 0,
    })

    // First status change flushes immediately to disk and redacts secrets in brief
    await ledger.record(
      sampleTaskRecord({
        taskId: 't1',
        brief: 'Inspect sk-ant-api03-1234567890abcdef1234567890abcdef token handling',
      }),
    )

    // Same-status usage update stays buffered until flush/dispose
    await ledger.record(
      sampleTaskRecord({
        taskId: 't1',
        usage: {
          ...ZERO_TEAM_METER_USAGE,
          inputTokens: 250,
          outputTokens: 100,
          calls: 2,
          costUsd: usdInputSchema.parse('0.09'),
          tasks: 1,
        },
      }),
    )
    ledger.start()
    ledger.start()
    await ledger.dispose()

    // Inject a crashed writer's partial tail line and verify read skips it cleanly
    const todayFile = ledgerFilePath(dir, TODAY_KEY)
    await appendFile(todayFile, '{"version":1,"truncated":true\n', 'utf8')

    const read1 = await ledger.read()
    expect(read1.skippedLines).toBe(1)
    expect(read1.rows).toHaveLength(2)
    expect(read1.rows[0]?.brief).not.toContain('sk-ant-api03-')
    expect(safeParseLine(JSON.stringify(read1.rows[0]))?.taskId).toBe('t1')

    // Latest snapshot by task reflects the flushed usage update
    const latestMap = TeamLedger.latestByTask(read1.rows)
    expect(latestMap.get('t1')?.usage.inputTokens).toBe(250)

    // Workspace or lease-holder mismatch throws SpendLedgerError
    await expect(
      ledger.record(sampleTaskRecord({ taskId: 't-bad', workspaceId: 'other-ws' })),
    ).rejects.toThrow(SpendLedgerError)
    await expect(
      ledger.record(
        sampleTaskRecord({ taskId: 't-bad2', lease: { holder: 'win-2', sinceMs: NOW_MS } }),
      ),
    ).rejects.toThrow(SpendLedgerError)

    // Oversized line throws explicitly
    await expect(
      ledger.record(
        sampleTaskRecord({
          taskId: 't-huge',
          settings: [{ name: 'blob', value: 'x'.repeat(TEAM_LEDGER_LINE_MAX_BYTES) }],
        }),
      ),
    ).rejects.toThrow('Team ledger row exceeds the line bound')

    // Reset row captures prior cumulative usage as clearedUsage
    await ledger.record(
      resetLedgerRow({
        workspaceId: 'ws-alpha',
        entryId: 'entry-1',
        window: 'day',
        clearedEntryId: 'entry-1',
        startMs: NOW_MS + 1000,
      }),
    )
    const afterReset = await ledger.read()
    const resetRow = afterReset.rows.find((r) => r.kind === 'reset')
    expect(resetRow?.clearedUsage).toHaveLength(1)
    expect(resetRow?.clearedUsage?.[0]?.usage.inputTokens).toBe(250)

    // retentionDays <= 0 is a no-op
    expect(await ledger.prune()).toEqual({ rolled: 0, removed: 0 })
  })

  it('handles own/takeover interruption recovery, retention rollups, and active-task prune protection', async () => {
    const dir = await roots.fresh('team-ledger-prune-')
    const log = collectingLogger([])

    // Owner win-1 records one finished old task and one still-running task
    const owner1 = new TeamLedger({
      log,
      directory: dir,
      workspaceId: 'ws-beta',
      windowId: 'win-1',
      now: () => NOW_MS,
      flushMs: 5000,
      retentionDays: 5,
    })
    await owner1.record(
      sampleTaskRecord({
        taskId: 't-old-done',
        workspaceId: 'ws-beta',
        startMs: OLD_MS,
        dayKey: OLD_KEY,
        status: 'finished',
        outcome: 'done',
      }),
    )
    await owner1.record(
      sampleTaskRecord({
        taskId: 't-live',
        workspaceId: 'ws-beta',
        startMs: NOW_MS,
        dayKey: TODAY_KEY,
        status: 'running',
      }),
    )

    // Prune rolls up old completed day into today's file and deletes the old file
    const pruned = await owner1.prune()
    expect(pruned).toEqual({ rolled: 1, removed: 1 })
    await expect(access(ledgerFilePath(dir, OLD_KEY))).rejects.toThrow()

    const afterPrune = await owner1.read()
    const totalsRow = afterPrune.rows.find((r) => r.kind === 'totals')
    expect(totalsRow?.sourceTaskId).toBe('t-old-done')
    expect(totalsRow?.dayKey).toBe(OLD_KEY)
    const meterRows = ledgerMeterRows(afterPrune.rows)
    expect(meterRows.some((r) => r.kind === 'totals' && r.taskId === 't-old-done')).toBe(true)

    // Old day file containing a still-active task must NOT be deleted during prune
    const olderKey = teamDayKey(OLD_MS - MILLISECONDS_PER_DAY)
    await owner1.record(
      sampleTaskRecord({
        taskId: 't-old-active',
        workspaceId: 'ws-beta',
        startMs: OLD_MS - MILLISECONDS_PER_DAY,
        dayKey: olderKey,
        status: 'running',
      }),
    )
    expect(await owner1.prune()).toEqual({ rolled: 0, removed: 0 })
    await access(ledgerFilePath(dir, olderKey))

    // Foreign owner win-2 cannot mark win-1's task interrupted without matching userTakeover decision
    const owner2 = new TeamLedger({
      log,
      directory: dir,
      workspaceId: 'ws-beta',
      windowId: 'win-2',
      now: () => NOW_MS + 500,
      flushMs: 5000,
      retentionDays: 5,
    })
    const owner2Read = await owner2.read()
    const liveSnap: TeamLedgerRow | undefined = TeamLedger.latestByTask(owner2Read.rows).get(
      't-live',
    )
    expect(liveSnap).toBeDefined()
    if (liveSnap !== undefined) {
      expect(await owner2.markInterrupted(liveSnap, liveSnap.usage, true, undefined)).toBe(false)
      expect(
        await owner2.markInterrupted(liveSnap, liveSnap.usage, true, {
          kind: 'userTakeover',
          ownerId: 'wrong-owner',
        }),
      ).toBe(false)
      expect(
        await owner2.markInterrupted(liveSnap, liveSnap.usage, true, {
          kind: 'userTakeover',
          ownerId: 'win-1',
        }),
      ).toBe(true)
      // Second attempt on now-interrupted snapshot returns false
      expect(
        await owner2.markInterrupted(liveSnap, liveSnap.usage, true, {
          kind: 'userTakeover',
          ownerId: 'win-1',
        }),
      ).toBe(false)
    }

    // Takeover row supersedes source owner even in latestByTask & ledgerMeterRows
    const finalRead = await owner2.read()
    expect(TeamLedger.latestByTask(finalRead.rows).get('t-live')?.status).toBe('interrupted')
    expect(ledgerMeterRows(finalRead.rows).find((r) => r.taskId === 't-live')?.estimated).toBe(true)

    // Missing owned dir during prune returns zero counts cleanly
    const freshDir = path.join(dir, 'empty-root')
    await mkdir(freshDir, { recursive: true })
    const emptyLedger = new TeamLedger({
      log,
      directory: freshDir,
      workspaceId: 'ws-beta',
      windowId: 'win-empty',
      now: () => NOW_MS,
      flushMs: 5000,
      retentionDays: 5,
    })
    expect(await emptyLedger.prune()).toEqual({ rolled: 0, removed: 0 })
  })
})
