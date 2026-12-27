import { describe, expect, it } from 'vitest'
import { teamTryConfirmation } from '../../src/core/team/teamTry'
import {
  collectPlaybookReport,
  collectResidualRegister,
} from '../../src/core/orchestration/playbookReports'
import type { ModelSummary } from '../../src/core/agent/agentBackend'
import { DEFAULT_MODEL_ID, UI_TEXT } from '../../src/shared/constants'
import {
  defaultPlaybookSettings,
  playbookOrderReportNote,
  type PlaybookLane,
  type PlaybookModule,
  type PlaybookRecord,
  type PlaybookWhyNote,
} from '../../src/shared/playbook'

function makeModel(overrides: Partial<ModelSummary> & { readonly modelId: string }): ModelSummary {
  return {
    displayLabel: overrides.modelId,
    contextLimit: 128_000,
    isDefault: false,
    isActive: false,
    ...overrides,
  }
}

describe('teamTry and playbookReports real-code workflows', () => {
  it('prices Meta defaults, custom provider rates, and refuses unpriced models in teamTryConfirmation', () => {
    const metaConf = teamTryConfirmation(makeModel({ modelId: DEFAULT_MODEL_ID }))
    expect(metaConf.provider).toBe('meta')
    expect(metaConf.rates?.input).toBeGreaterThan(0)
    expect(metaConf.rates?.cachedInput).toBeDefined()

    const customConf = teamTryConfirmation(
      makeModel({
        modelId: 'anthropic/claude-sonnet',
        inputUsdPerMTokens: 3,
        outputUsdPerMTokens: 15,
      }),
    )
    expect(customConf.provider).toBe('anthropic')
    expect(customConf.rates).toEqual({ input: 3, output: 15 })

    expect(() => teamTryConfirmation(makeModel({ modelId: 'custom/unpriced' }))).toThrow(
      UI_TEXT.teamBudgetUnavailable,
    )
  })

  it('collects milestone residual registers (open, evidence-bound, legacy, unbound) and orders playbook reports', () => {
    const modA: PlaybookModule = {
      id: 'mod-a',
      key: 'src/a.ts',
      files: ['src/a.ts'],
      source: 'lane',
    }
    const modOther: PlaybookModule = {
      id: 'mod-other',
      key: 'src/other.ts',
      files: ['src/other.ts'],
      source: 'lane',
    }
    const lanes: readonly PlaybookLane[] = [
      {
        id: 'lane-a',
        milestoneId: 'M116',
        kind: 'patch',
        module: modA,
        starts: [],
        estimateHours: 2,
        merged: false,
        reviewed: false,
        addsTestsOrGates: true,
        drills: [],
        integrationTrunk: 'main',
        mergedTrunks: [],
      },
    ]

    const records: readonly PlaybookRecord[] = [
      // Unbound legacy acceptance before any matching residual answer.
      {
        kind: 'residual',
        value: {
          milestoneId: 'M116',
          name: 'orphan-res',
          status: 'accepted',
          actor: 'lead',
          reason: 'premature acceptance',
          at: 50,
        },
      },
      // Round publishing two residuals (legacy-res and bound-res) plus one in an unrelated module.
      {
        kind: 'round',
        value: {
          module: modA,
          implementerId: 'imp-1',
          reviewerId: 'rev-1',
          implementerSessionId: 's-1',
          reviewerSessionId: 's-2',
          round: 1,
          phase: 'build',
          findings: [],
          answers: [
            {
              findingId: 'f1',
              status: 'residual',
              name: 'legacy-res',
              whySafe: 'bounded retry',
              followUp: 'M117',
            },
            {
              findingId: 'f2',
              status: 'residual',
              name: 'bound-res',
              whySafe: 'guarded write',
              followUp: 'M118',
            },
            {
              findingId: 'f3',
              status: 'residual',
              name: 'still-open',
              whySafe: 'read-only path',
              followUp: 'M119',
            },
          ],
          at: 100,
        },
      },
      {
        kind: 'round',
        value: {
          module: modOther,
          implementerId: 'imp-1',
          reviewerId: 'rev-1',
          implementerSessionId: 's-1',
          reviewerSessionId: 's-2',
          round: 1,
          phase: 'build',
          findings: [],
          answers: [
            {
              findingId: 'f4',
              status: 'residual',
              name: 'other-milestone',
              whySafe: 'unrelated',
              followUp: 'M120',
            },
          ],
          at: 110,
        },
      },
      // Legacy acceptance without evidence binds to preceding legacy-res; mismatched evidence stays unbound.
      {
        kind: 'residual',
        value: {
          milestoneId: 'M116',
          name: 'legacy-res',
          status: 'accepted',
          actor: 'lead',
          reason: 'accepted in round 1',
          at: 120,
        },
      },
      {
        kind: 'residual',
        value: {
          milestoneId: 'M116',
          name: 'legacy-res',
          status: 'accepted',
          actor: 'owner',
          reason: 'owner confirmed',
          at: 130,
        },
      },
      {
        kind: 'residual',
        value: {
          milestoneId: 'M116',
          name: 'bound-res',
          status: 'accepted',
          actor: 'owner',
          reason: 'stale follow-up mismatch',
          at: 140,
          evidence: { whySafe: 'guarded write', followUp: 'WRONG', moduleId: 'mod-a' },
        },
      },
      {
        kind: 'residual',
        value: {
          milestoneId: 'M116',
          name: 'bound-res',
          status: 'accepted',
          actor: 'owner',
          reason: 'exact evidence match',
          at: 150,
          evidence: { whySafe: 'guarded write', followUp: 'M118', moduleId: 'mod-a' },
        },
      },
      // Republished still-open residual updates timestamp without duplicating open rows.
      {
        kind: 'round',
        value: {
          module: modA,
          implementerId: 'imp-1',
          reviewerId: 'rev-1',
          implementerSessionId: 's-1',
          reviewerSessionId: 's-2',
          round: 2,
          phase: 'fix',
          findings: [],
          answers: [
            {
              findingId: 'f3',
              status: 'residual',
              name: 'still-open',
              whySafe: 'read-only path',
              followUp: 'M119',
            },
          ],
          at: 200,
        },
      },
    ]

    const scoped = collectResidualRegister(records, lanes, 'M116')
    expect(scoped.open).toHaveLength(1)
    expect(scoped.open[0]?.name).toBe('still-open')
    expect(scoped.open[0]?.at).toBe(200)
    expect(scoped.accepted.map((a) => `${a.name}:${a.actor}`)).toEqual([
      'legacy-res:owner',
      'bound-res:owner',
    ])
    expect(scoped.unbound.map((u) => u.name)).toEqual(['orphan-res', 'bound-res'])

    // Unscoped mode (lanes = undefined) inspects all recorded modules including modOther.
    const unscoped = collectResidualRegister(records, undefined, 'M116')
    expect(unscoped.open.map((o) => o.name)).toEqual(['still-open', 'other-milestone'])

    // collectPlaybookReport orders rows, emits the note, and refuses duplicate or missing row ids.
    const settings = defaultPlaybookSettings('team-1')
    const note = playbookOrderReportNote(settings, 300)
    const shownNotes: PlaybookWhyNote[] = []
    const row1 = { id: 'r1', needsUser: false, failing: false }
    const row2 = { id: 'r2', needsUser: true, failing: true }
    const rows = [row1, row2]
    const report = collectPlaybookReport(
      {
        orderReport: (items) => ({ items: items.toReversed(), note }),
        getRecord: () => records.slice(0, 1),
      },
      'milestone',
      rows,
      (n) => {
        shownNotes.push(n)
      },
    )
    expect(report.kind).toBe('milestone')
    expect(report.rows.map((r) => r.id)).toEqual(['r2', 'r1'])
    expect(report.record).toHaveLength(1)
    expect(shownNotes).toEqual([note])

    expect(() =>
      collectPlaybookReport(
        { orderReport: (items) => ({ items, note }), getRecord: () => [] },
        'playbook',
        [row1, row1],
        () => {
          // Sink.
        },
      ),
    ).toThrow(UI_TEXT.playbookUnavailable)

    expect(() =>
      collectPlaybookReport(
        {
          orderReport: () => ({
            items: [{ id: 'unknown-row', needsUser: false, failing: false }],
            note,
          }),
          getRecord: () => [],
        },
        'fleet',
        rows,
        () => {
          // Sink.
        },
      ),
    ).toThrow(UI_TEXT.playbookUnavailable)
  })
})
