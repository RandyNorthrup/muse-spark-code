import { describe, expect, it } from 'vitest'
import { SpendLedgerError } from '../../src/core/paid/spendLedgerError'
import {
  checkAndReserve,
  settleTeamReservation,
  sumTeamTotals,
  teamDayKey,
  TeamMeter,
  ZERO_TEAM_METER_USAGE,
  type TeamBudgetClaim,
  type TeamClaimOutcome,
  type TeamClaimRecord,
  type TeamDailyBudgets,
  type TeamMeterRow,
  type TeamReservation,
  type TeamReservationJournal,
} from '../../src/core/team/teamMeter'
import { MILLISECONDS_PER_MINUTE } from '../../src/shared/constants'
import { usdInputSchema } from '../../src/shared/usdSchema'

function createInMemoryJournal(
  options: {
    readonly checkResult?: ReturnType<TeamBudgetClaim['check']>
    readonly throwOnCheck?: Error
  } = {},
) {
  const claims = new Map<string, TeamClaimRecord>()
  let nextId = 1
  let latest = '2026-12-09'
  const refundedIds: string[] = []

  const journal: TeamReservationJournal = {
    claim: (reservation) => {
      const id = `claim-${String(nextId)}`
      nextId += 1
      const full: TeamReservation = { ...reservation, id }
      claims.set(id, { reservation: full })
      return Promise.resolve({
        reservation: full,
        check: () => {
          if (options.throwOnCheck !== undefined) throw options.throwOnCheck
          return options.checkResult ?? { ok: true }
        },
      })
    },
    settle: (id, outcome) => {
      const existing = claims.get(id)
      if (existing !== undefined) claims.set(id, { ...existing, outcome })
      return Promise.resolve()
    },
    refund: (id) => {
      refundedIds.push(id)
      const existing = claims.get(id)
      if (existing !== undefined) {
        const outcome: TeamClaimOutcome = {
          kind: 'refunded',
          tokens: 0,
          inputTokens: 0,
          outputTokens: 0,
          spendUsd: usdInputSchema.parse('0'),
        }
        claims.set(id, { ...existing, outcome })
      }
      return Promise.resolve()
    },
    lookupByClaimId: (id) => Promise.resolve(claims.get(id)),
    latestDay: (candidate) => {
      if (candidate > latest) latest = candidate
      return Promise.resolve(latest)
    },
  }

  return { journal, claims, refundedIds }
}

const DEFAULT_BUDGETS: TeamDailyBudgets = {
  paidDailyBudgetUsd: usdInputSchema.parse('10'),
  teamDailyBudgetUsd: usdInputSchema.parse('5'),
  teamDailyBudgetTokens: 100_000,
  workspaceDailyBudgetUsd: usdInputSchema.parse('5'),
  workspaceDailyBudgetTokens: 100_000,
}

describe('TeamMeter usage calculation, resets, totals, settlement, and checkAndReserve', () => {
  it('sums all measures across day/lifetime/task windows with reset baselines, rollups, and open reservations', () => {
    const startMs = Date.parse('2026-12-09T12:00:00.000Z')
    expect(TeamMeter.isTaskOverdue(startMs, 5, startMs + 5 * MILLISECONDS_PER_MINUTE - 1)).toBe(
      false,
    )
    expect(TeamMeter.isTaskOverdue(startMs, 5, startMs + 5 * MILLISECONDS_PER_MINUTE)).toBe(true)
    expect(teamDayKey(Date.UTC(2026, 11, 9, 12, 0, 0))).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const rows: TeamMeterRow[] = [
      {
        kind: 'task',
        entryId: 'e1',
        agentKey: 'coder',
        roleId: 'coder',
        taskId: 't1',
        dayKey: '2026-12-09',
        startMs: 100,
        usage: {
          ...ZERO_TEAM_METER_USAGE,
          inputTokens: 100,
          outputTokens: 50,
          calls: 1,
          costUsd: usdInputSchema.parse('0.10'),
          tasks: 1,
          hookTokens: 12,
          paidToolTokens: 8,
        },
        estimated: false,
      },
      {
        kind: 'reset',
        entryId: 'e1',
        agentKey: 'coder',
        roleId: 'coder',
        taskId: '',
        dayKey: '2026-12-09',
        startMs: 150,
        usage: ZERO_TEAM_METER_USAGE,
        estimated: false,
        clearedWindow: 'day',
        clearedEntryId: 'e1',
        clearedUsage: [
          {
            entryId: 'e1',
            taskId: 't1',
            dayKey: '2026-12-09',
            usage: {
              ...ZERO_TEAM_METER_USAGE,
              inputTokens: 40,
              outputTokens: 10,
              costUsd: usdInputSchema.parse('0.03'),
              tasks: 0,
            },
          },
        ],
      },
      {
        kind: 'totals',
        entryId: 'e1',
        agentKey: 'coder',
        roleId: 'coder',
        taskId: '',
        dayKey: '2026-12-08',
        startMs: 50,
        usage: {
          ...ZERO_TEAM_METER_USAGE,
          inputTokens: 200,
          outputTokens: 100,
          calls: 2,
          costUsd: usdInputSchema.parse('0.25'),
          tasks: 2,
          hookTokens: 5,
          paidToolTokens: 3,
        },
        estimated: true,
      },
      {
        kind: 'reset',
        entryId: 'e2',
        agentKey: 'reviewer',
        roleId: 'reviewer',
        taskId: '',
        dayKey: '2026-12-09',
        startMs: 200,
        usage: ZERO_TEAM_METER_USAGE,
        estimated: false,
        clearedWindow: 'lifetime',
      },
      {
        kind: 'task',
        entryId: 'e2',
        agentKey: 'reviewer',
        roleId: 'reviewer',
        taskId: 't2',
        dayKey: '2026-12-09',
        startMs: 100,
        usage: { ...ZERO_TEAM_METER_USAGE, inputTokens: 999, outputTokens: 1, tasks: 1 },
        estimated: false,
      },
    ]

    const openReservations: TeamReservation[] = [
      {
        id: 'r1',
        dayKey: '2026-12-09',
        startMs: 300,
        workspaceId: 'ws-1',
        entryId: 'e1',
        agentKey: 'coder',
        taskId: 't1',
        tokens: 30,
        inputTokens: 20,
        outputTokens: 10,
        spendUsd: usdInputSchema.parse('0.02'),
      },
      {
        id: 'r-other-day',
        dayKey: '2026-12-08',
        startMs: 250,
        workspaceId: 'ws-1',
        entryId: 'e1',
        agentKey: 'coder',
        taskId: 't-old',
        tokens: 500,
        inputTokens: 250,
        outputTokens: 250,
        spendUsd: usdInputSchema.parse('1.00'),
      },
    ]

    const meter = new TeamMeter({
      rows: () => rows,
      openReservations: () => openReservations,
    })

    expect(meter.lastResetMs('e1', 'day')).toBe(150)
    expect(meter.lastResetMs('e2', 'lifetime')).toBe(200)

    // Day window subtracts reset baseline (150 - 50 = 100) + open reservation (30) = 130
    const scope = { taskId: 't1', dayKey: '2026-12-09' }
    expect(meter.used('e1', { measure: 'tokens', window: 'day' }, scope)).toEqual({
      value: 130,
      estimated: true,
    })
    expect(meter.used('e1', { measure: 'inputTokens', window: 'day' }, scope)).toEqual({
      value: 80,
      estimated: true,
    })
    expect(meter.used('e1', { measure: 'outputTokens', window: 'day' }, scope)).toEqual({
      value: 50,
      estimated: true,
    })
    expect(meter.used('e1', { measure: 'spendUsd', window: 'day' }, scope)).toEqual({
      value: '0.09',
      estimated: true,
    })
    // Tasks measure ignores reservations (reservations are for requests, not delegations)
    expect(meter.used('e1', { measure: 'tasks', window: 'day' }, scope)).toEqual({
      value: 1,
      estimated: false,
    })

    // Task window sees only task row t1 + reservation r1 (no reset on 'task')
    expect(meter.used('e1', { measure: 'tokens', window: 'task' }, scope)).toEqual({
      value: 180,
      estimated: true,
    })

    // Legacy timestamp-only lifetime reset clears earlier rows (< 200)
    expect(
      meter.used(
        'e2',
        { measure: 'tokens', window: 'lifetime' },
        { taskId: 't2', dayKey: '2026-12-09' },
      ),
    ).toEqual({
      value: 0,
      estimated: false,
    })

    // sumTeamTotals aggregates by day or across all days, skipping reset rows
    expect(sumTeamTotals(rows, { dayKey: '2026-12-08' })).toEqual({
      tokens: 300,
      costUsd: '0.25',
      tasks: 2,
      estimatedTokens: 300,
      hookTokens: 5,
      paidToolTokens: 3,
    })
    expect(sumTeamTotals(rows, { dayKey: undefined })).toEqual({
      tokens: 1450,
      costUsd: '0.35',
      tasks: 4,
      estimatedTokens: 300,
      hookTokens: 17,
      paidToolTokens: 11,
    })
  })

  it('settles claims idempotently for reported, unknown liability, and nonsent refund, and enforces checkAndReserve', async () => {
    const { journal, claims, refundedIds } = createInMemoryJournal()
    const meter = new TeamMeter({ rows: () => [], openReservations: () => [] })

    const baseReq = {
      workspaceId: 'ws-1',
      entryId: 'e1',
      agentKey: 'coder',
      taskId: 't1',
      tokens: 100,
      inputTokens: 60,
      outputTokens: 40,
      spendUsd: usdInputSchema.parse('0.10'),
      startMs: 1000,
      dayKey: '2026-12-09',
      budgets: () => DEFAULT_BUDGETS,
    }

    // Local preflight refusal does not publish a claim
    const localRefusal = await checkAndReserve(meter, journal, {
      ...baseReq,
      caps: [{ measure: 'tokens', window: 'day', amount: 50 }],
    })
    expect(localRefusal).toEqual({
      ok: false,
      measure: 'tokens',
      window: 'day',
      used: 0,
      amount: 50,
    })
    expect(claims.size).toBe(0)

    // Admitted reservation settles cleanly for reported, unknown, and nonsent outcomes
    const admitted1 = await checkAndReserve(meter, journal, {
      ...baseReq,
      caps: [{ measure: 'tokens', window: 'day', amount: 200 }],
    })
    expect(admitted1.ok).toBe(true)
    if (admitted1.ok) {
      expect(admitted1.check().ok).toBe(true)
      const reportedOutcome = {
        kind: 'reported' as const,
        tokens: 80,
        inputTokens: 50,
        outputTokens: 30,
        spendUsd: usdInputSchema.parse('0.08'),
      }
      await settleTeamReservation(journal, admitted1.reservation.id, reportedOutcome)
      // Identical retry succeeds idempotently
      await settleTeamReservation(journal, admitted1.reservation.id, reportedOutcome)
      // Conflicting retry throws SpendLedgerError
      await expect(
        settleTeamReservation(journal, admitted1.reservation.id, { kind: 'nonsent' }),
      ).rejects.toThrow(SpendLedgerError)
    }

    // Unknown outcome retains full reservation as liability
    const admitted2 = await checkAndReserve(meter, journal, { ...baseReq, caps: [] })
    expect(admitted2.ok).toBe(true)
    if (admitted2.ok) {
      await settleTeamReservation(journal, admitted2.reservation.id, { kind: 'unknown' })
      expect(claims.get(admitted2.reservation.id)?.outcome).toEqual({
        kind: 'liability',
        tokens: 100,
        inputTokens: 60,
        outputTokens: 40,
        spendUsd: '0.1',
      })
    }

    // Nonsent outcome refunds claim to zero
    const admitted3 = await checkAndReserve(meter, journal, { ...baseReq, caps: [] })
    expect(admitted3.ok).toBe(true)
    if (admitted3.ok) {
      await settleTeamReservation(journal, admitted3.reservation.id, { kind: 'nonsent' })
      expect(refundedIds).toContain(admitted3.reservation.id)
    }

    // Missing claim throws SpendLedgerError
    await expect(
      settleTeamReservation(journal, 'unknown-claim', { kind: 'nonsent' }),
    ).rejects.toThrow(SpendLedgerError)

    // Durable check refusal refunds the claim before returning refusal
    const refusing = createInMemoryJournal({
      checkResult: {
        ok: false,
        measure: 'spendUsd',
        window: 'day',
        used: 5,
        amount: 5,
        scope: 'team',
      },
    })
    const durableRefusal = await checkAndReserve(meter, refusing.journal, { ...baseReq, caps: [] })
    expect(durableRefusal.ok).toBe(false)
    expect(refusing.refundedIds).toEqual(['claim-1'])

    // Throwing check refunds claim and rethrows
    const throwing = createInMemoryJournal({ throwOnCheck: new Error('journal read failed') })
    await expect(
      checkAndReserve(meter, throwing.journal, { ...baseReq, caps: [] }),
    ).rejects.toThrow('journal read failed')
    expect(throwing.refundedIds).toEqual(['claim-1'])
  })
})
