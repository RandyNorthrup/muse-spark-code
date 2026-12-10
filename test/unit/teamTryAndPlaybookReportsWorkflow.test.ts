import { describe, expect, it } from 'vitest'
import { teamTryConfirmation, tryTeam, type TeamTryDeps } from '../../src/core/team/teamTry'
import {
  collectPlaybookReport,
  collectResidualRegister,
} from '../../src/core/orchestration/playbookReports'
import type { AgentHost, ModelSummary } from '../../src/core/agent/agentBackend'
import type { AgentEvent } from '../../src/shared/agentEvents'
import type { ResponseAttemptGuard } from '../../src/core/backends/modelapi/client'
import type { TeamEditorDocument } from '../../src/shared/teamPanel'
import { DEFAULT_MODEL_ID, TEAM_TRY_MAX_INPUT_TOKENS, UI_TEXT } from '../../src/shared/constants'
import {
  defaultPlaybookSettings,
  playbookOrderReportNote,
  type PlaybookLane,
  type PlaybookModule,
  type PlaybookRecord,
  type PlaybookWhyNote,
} from '../../src/shared/playbook'
import { Usd } from '../../src/shared/usd'
import { modelApiRig } from './helpers/conversationPanel'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function sampleTeamDoc(): TeamEditorDocument {
  return {
    roles: [],
    intensity: 'balanced',
    template: 'solo',
  }
}

function makeTryHost(
  directory: string,
  onSend: (guard: ResponseAttemptGuard, emit: (event: AgentEvent) => void) => Promise<void>,
): {
  readonly start: (guard: ResponseAttemptGuard) => Promise<AgentHost>
  readonly getClosed: () => number
} {
  let closed = 0
  return {
    getClosed: () => closed,
    start: (guard) => {
      const rig = modelApiRig(directory)
      const baseHost = rig.host
      const origStart = baseHost.startSession.bind(baseHost)
      const origClose = baseHost.close.bind(baseHost)
      const wrapped: AgentHost = Object.assign(baseHost, {
        startSession: async (options: Parameters<AgentHost['startSession']>[0]) => {
          const baseSession = await origStart(options)
          const listeners: ((event: AgentEvent) => void)[] = []
          const emit = (event: AgentEvent) => {
            for (const listener of listeners) listener(event)
          }
          return Object.assign(baseSession, {
            sendTurn: async () => {
              await onSend(guard, emit)
              return { turnId: 't-1', disposition: 'started' }
            },
            cancel: () => Promise.resolve(),
            onEvent: (listener: (event: AgentEvent) => void) => {
              listeners.push(listener)
              return () => {
                const index = listeners.indexOf(listener)
                if (index !== -1) listeners.splice(index, 1)
              }
            },
          })
        },
        close: async () => {
          closed += 1
          await origClose()
        },
      })
      return Promise.resolve(wrapped)
    },
  }
}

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
  it('enforces key-digest pinning, usage reservation/settlement, capped-turn scrubbing, and confirmation rates in tryTeam', async () => {
    // 1. teamTryConfirmation prices Meta defaults, custom provider rates, and refuses unpriced models.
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

    // 2. Happy tryTeam run with billed + ambiguous + released settlements and idempotent settle.
    const workspaceDir = await roots.fresh('team-try-')
    const settledLog: { actual: string; isUncertain: boolean | undefined }[] = []
    const usageCount: number[] = []
    let dispatches = 0
    const fakeHost = makeTryHost(workspaceDir, async (guard, emit) => {
      guard('digest-1')
      guard.onRequestStarted?.()
      const settle1 = await guard.reserveUsage?.({
        costUsd: Usd.from(0.02).toAmount(),
        inputTokens: 1000,
        outputTokens: 200,
      })
      await settle1?.({
        kind: 'billed',
        usage: {
          inputTokens: 800,
          outputTokens: 200,
          cachedTokens: 0,
          costUsd: Usd.from(0.015).toAmount(),
        },
      })
      // Second settle call is ignored (idempotent).
      await settle1?.({ kind: 'released' })

      const settle2 = await guard.reserveUsage?.({
        costUsd: Usd.from(0.01).toAmount(),
        inputTokens: 500,
        outputTokens: 100,
      })
      await settle2?.({ kind: 'ambiguous' })

      emit({
        type: 'itemCompleted',
        item: {
          kind: 'agentMessage',
          itemId: 'm1',
          status: 'completed',
          text: 'Plan: run unit tests first.',
        },
      })
      emit({ type: 'turnCompleted', turnId: 't-1', terminal: 'completed' })
    })

    const baseDeps = (overrides?: Partial<TeamTryDeps>): TeamTryDeps => ({
      isAllowed: () => true,
      modelId: DEFAULT_MODEL_ID,
      workspaceRoot: workspaceDir,
      keyDigest: () => Promise.resolve('digest-1'),
      consent: () => Promise.resolve(true),
      noteDispatched: () => {
        dispatches += 1
      },
      noteUsage: (u) => {
        usageCount.push(u.inputTokens)
      },
      reserve: () =>
        Promise.resolve({
          check: () => {
            // Active claim valid.
          },
          settle: (actual, isUncertain) => {
            settledLog.push({ actual, isUncertain })
            return Promise.resolve()
          },
        }),
      start: fakeHost.start,
      ...overrides,
    })

    const output = await tryTeam(
      baseDeps(),
      sampleTeamDoc(),
      'feature-tests',
      new AbortController().signal,
    )
    expect(output).toContain('Plan: run unit tests first.')
    expect(dispatches).toBe(1)
    expect(usageCount).toEqual([800])
    expect(settledLog).toEqual([
      { actual: Usd.from(0.015).toAmount(), isUncertain: false },
      { actual: Usd.from(0.01).toAmount(), isUncertain: true },
    ])
    expect(fakeHost.getClosed()).toBe(1)

    // 3. Guard refusals: disallowed, consent denied, key rotation during consent/start, and input token cap.
    await expect(
      tryTeam(
        baseDeps({ isAllowed: () => false }),
        sampleTeamDoc(),
        'feature-tests',
        new AbortController().signal,
      ),
    ).rejects.toThrow(UI_TEXT.teamBudgetUnavailable)

    await expect(
      tryTeam(
        baseDeps({ consent: () => Promise.resolve(false) }),
        sampleTeamDoc(),
        'feature-tests',
        new AbortController().signal,
      ),
    ).rejects.toThrow(UI_TEXT.teamTryDenied)

    let digestRead = 0
    await expect(
      tryTeam(
        baseDeps({
          keyDigest: () => {
            digestRead += 1
            return Promise.resolve(digestRead >= 4 ? 'digest-rotated' : 'digest-1')
          },
        }),
        sampleTeamDoc(),
        'feature-tests',
        new AbortController().signal,
      ),
    ).rejects.toThrow(UI_TEXT.teamTryDenied)
    expect(fakeHost.getClosed()).toBe(2)

    // Input token ceiling refusal and capped turn scrub.
    const capHost = makeTryHost(workspaceDir, async (guard, emit) => {
      await expect(
        guard.reserveUsage?.({
          costUsd: Usd.from(0.01).toAmount(),
          inputTokens: TEAM_TRY_MAX_INPUT_TOKENS + 1,
          outputTokens: 100,
        }),
      ).rejects.toThrow(UI_TEXT.teamBudgetUnavailable)
      expect(() => {
        guard('wrong-attempt-digest')
      }).toThrow(UI_TEXT.teamTryDenied)
      emit({
        type: 'itemCompleted',
        item: {
          kind: 'agentMessage',
          itemId: 'm2',
          status: 'completed',
          text: 'Truncated partial plan',
        },
      })
      emit({
        type: 'turnCompleted',
        turnId: 't-2',
        terminal: 'completed',
        errorKind: 'max_turn_requests',
        reason: 'capped',
      })
    })
    const cappedOut = await tryTeam(
      baseDeps({ start: capHost.start }),
      sampleTeamDoc(),
      'review-branch',
      new AbortController().signal,
    )
    expect(cappedOut).toContain('capped')
    expect(cappedOut).not.toContain('Truncated partial plan')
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
