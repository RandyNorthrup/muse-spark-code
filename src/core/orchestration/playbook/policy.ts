import { randomUUID } from 'node:crypto'
import { redactSecrets } from '../../../shared/redact'
import {
  PLAYBOOK_DRIFT_NAMES_MAX,
  PLAYBOOK_LAUNDER_WINDOW_MS,
  REVIEW_FINDING_TEXT_MAX_CHARS,
} from '../../../shared/constants'
import {
  comparePlaybookReportItems,
  defaultPlaybookSettings,
  playbookDesignDecisionSchema,
  isPatchRoundsExceeded,
  playbookOrderReportNote,
  replayPlaybookSettings,
  playbookRecordSchema,
  playbookRoundSchema,
  playbookSettingsSchema,
  playbookWhyNoteSchema,
  type BlockedContributionCode,
  type PlaybookAction,
  type PlaybookBoard,
  type PlaybookBrief,
  type PlaybookCheck,
  type PlaybookCheckDecision,
  type PlaybookCommand,
  type PlaybookConfigurableRule,
  type PlaybookDecision,
  type PlaybookDesignDecision,
  type PlaybookLane,
  type PlaybookLease,
  type PlaybookPushRange,
  type PlaybookModule,
  type PlaybookOrderDecision,
  type PlaybookPolicy,
  type PlaybookRecord,
  type PlaybookReportItem,
  type PlaybookRequester,
  type PlaybookReviewAgents,
  type PlaybookRound,
  type PlaybookRule,
  type PlaybookSettings,
  type PlaybookWhyNote,
} from '../../../shared/playbook'
import {
  parseReviewBlock,
  type ReviewBlock,
  type ReviewResolution,
} from '../../../shared/reviewFindings'
import { UI_TEXT } from '../../../shared/l10n/text'
import { actionIdentity, commandBlock } from './guard'
import {
  FilePlaybookJournal,
  retainRecords,
  validatedRecords,
  type PlaybookJournal,
} from './journal'
import { renamedFiles } from './renamedFiles'
import {
  hasOverlappingFiles,
  fileIdentities,
  hasRecordedContent,
  PLAYBOOK_BRIEF_NOTE,
  PLAYBOOK_IDENTITY_NOTE,
  PLAYBOOK_USER_NOTE,
  moduleStates,
  normalizedModule,
  predecessorIds,
  type ModuleState,
} from './modules'
import {
  hasReadyContracts,
  mergeBlock,
  missingPrerequisites,
  orderedLanes,
  type PlaybookDrillRequirements,
} from './planning'
import {
  hasCompleteIds,
  areFindingsAnswered,
  redesignBlock,
  resolutionOutcome,
  hasReviewConflict,
  reviewCoverage,
  reviewRounds,
  type OverrideAuthority,
} from './review'

import {
  PlaybookOutcomes,
  hasOutcomeReceipts,
  hookVerificationDigest,
  type PlaybookHookAdmission,
} from './outcomes'
import { renderPlaybookBrief } from '../playbookBrief'
import { collectResidualRegister } from '../playbookReports'

export interface PlaybookPolicyOptions {
  readonly journal: PlaybookJournal
  readonly teamId: string
  readonly laneId: string
  /** Trusted canonical workspace; the model never supplies file fingerprints. */
  readonly workspaceFolder: string
  readonly now: () => number
  /** Bound to trusted harness authority, never to a model's actor field. */
  readonly authorizeOverride: OverrideAuthority
  readonly drillRequirements: PlaybookDrillRequirements
  readonly checkAdmission: PlaybookCheckAdmission
  readonly hookAdmission: PlaybookHookAdmission
}

/** I binds this to M107/the runner's actual resource admission. Policy selects
a target; a missing governor is never replaced by an allow implementation. */
export interface PlaybookCheckAdmission {
  admit(check: PlaybookCheck, target: PlaybookCheckDecision['target']): boolean
}

/** No effect is admitted until its evidence and why-note are published.
Every entrypoint reloads the shared journal; concurrent/stale writers fail
comparison instead of overwriting another team's strikes or refusals. */
export class OrchestratorPlaybook implements PlaybookPolicy {
  private readonly holder = randomUUID()
  private records: PlaybookRecord[] = []
  private expected: readonly unknown[] = []
  private states = new Map<string, ModuleState>()
  private settings: PlaybookSettings

  constructor(private readonly options: PlaybookPolicyOptions) {
    this.settings = defaultPlaybookSettings(options.teamId)
    this.refresh()
  }

  private refresh(): void {
    this.expected = this.options.journal.read()
    this.records = validatedRecords(this.expected)
    this.states = moduleStates(this.records)
    this.settings = replayPlaybookSettings(this.records, this.options.teamId)
  }

  private publish(records: readonly PlaybookRecord[]): void {
    const next = validatedRecords(retainRecords([...this.records, ...records]))
    const states = moduleStates(next)
    this.options.journal.replace(next, this.expected)
    this.expected = next
    this.records = next
    this.states = states
  }

  /** The latest state declared under a module key, if the journal has one. */
  private stateForKey(key: string): ModuleState | undefined {
    let found: ModuleState | undefined
    for (const state of this.states.values()) if (state.module.key === key) found = state
    return found
  }

  private note(
    rule: PlaybookRule,
    code: PlaybookWhyNote['code'],
    fields: Partial<PlaybookWhyNote> = {},
  ): PlaybookWhyNote {
    return playbookWhyNoteSchema.parse({
      ...fields,
      rule,
      code,
      at: this.options.now(),
      needsUser: fields.needsUser ?? false,
    })
  }

  private decide(
    kind: PlaybookDecision['kind'],
    rule: PlaybookRule,
    code: PlaybookWhyNote['code'] = 'checksPassed',
    fields: Partial<PlaybookWhyNote> = {},
  ): PlaybookDecision {
    const note = this.note(rule, code, fields)
    this.publish([{ kind: 'note', value: note }])
    const safe = validatedRecords([{ kind: 'note', value: note }])[0]
    if (safe?.kind !== 'note') throw new Error(UI_TEXT.playbookUnavailable)
    return { kind, note: safe.value }
  }

  private on(rule: PlaybookConfigurableRule): boolean {
    return this.settings.rules[rule].enabled
  }

  private moduleNote(state: ModuleState): Pick<PlaybookWhyNote, 'module' | 'round' | 'classes'> {
    return {
      module: state.module.key,
      round: state.counts.get(undefined),
      classes: [...new Set(state.current?.findings.flatMap((finding) => finding.class ?? []))],
    }
  }

  private strikeRefusal(state: ModuleState): PlaybookDecision | undefined {
    let code: PlaybookWhyNote['code'] | undefined
    if (state.escalated) code = 'redesignEscalated'
    else if (this.on('threeStrikes')) code = redesignBlock(state, this.settings.patchRoundsMax)
    return code
      ? this.decide('refuse', 'threeStrikes', code, {
          ...this.moduleNote(state),
          needsUser: code === 'redesignEscalated' || state.design?.outcome === 'caught',
        })
      : undefined
  }

  /** Synchronous reducer state is shared by every lane through journal CAS.
  Family exclusion is lane-specific; expiry is checked only for the review's
  own member/generation, never for an unrelated expired ancestor. */
  private reservations(state: ModuleState) {
    return [state, ...[...state.linked].map((id) => this.states.get(id))]
      .flatMap((member) => [...(member?.leases.values() ?? [])])
      .filter((lease) => lease.status === 'held')
  }

  private owns(state: ModuleState, token: PlaybookLease | undefined): boolean {
    const current = state.leases.get(state.module.id)
    return (
      token !== undefined &&
      current?.status === 'held' &&
      current.at + PLAYBOOK_LAUNDER_WINDOW_MS > this.options.now() &&
      current.ownerId === this.holder &&
      token.moduleId === current.moduleId &&
      token.laneId === current.laneId &&
      token.ownerId === current.ownerId &&
      token.generation === current.generation
    )
  }

  private leaseRefusal(state: ModuleState): PlaybookDecision {
    return this.decide('refuse', 'threeStrikes', 'prerequisiteMissing', {
      module: state.module.key,
      missing: ['patchReservation'],
      needsUser: true,
    })
  }

  private reserve(state: ModuleState, laneId: string): PlaybookDecision {
    const active = this.reservations(state).filter(
      (lease) => lease.at + PLAYBOOK_LAUNDER_WINDOW_MS > this.options.now(),
    )
    if (
      active.some(
        (lease) =>
          lease.ownerId !== this.holder ||
          lease.laneId !== laneId ||
          lease.moduleId !== state.module.id,
      )
    )
      return this.leaseRefusal(state)
    const current = active[0]
    const lease: PlaybookLease = current
      ? {
          moduleId: current.moduleId,
          laneId: current.laneId,
          ownerId: current.ownerId,
          generation: current.generation,
        }
      : {
          moduleId: state.module.id,
          laneId,
          ownerId: this.holder,
          generation: randomUUID(),
        }
    this.publish([{ kind: 'lease', value: { ...lease, status: 'held', at: this.options.now() } }])
    const decision = this.passed('threeStrikes', { module: state.module.key })
    return decision.kind === 'allow' ? { ...decision, lease } : decision
  }

  private passed(
    rule: PlaybookConfigurableRule,
    fields: Partial<PlaybookWhyNote> = {},
  ): PlaybookDecision {
    const setting = this.settings.rules[rule]
    return setting.enabled
      ? this.decide('allow', rule, 'checksPassed', fields)
      : this.decide('allow', rule, 'ruleDisabled', {
          ...fields,
          actor: setting.actor,
          reason: setting.reason,
        })
  }

  private declare(
    input: PlaybookModule,
    override?: Extract<PlaybookRecord, { kind: 'module' }>['value']['override'],
  ): PlaybookDecision | undefined {
    const module = normalizedModule(input)
    const existing = this.states.get(module.id)
    const isUnchanged =
      existing?.module.key === module.key &&
      JSON.stringify(existing.module.files) === JSON.stringify(module.files)
    const isSameLineage =
      JSON.stringify(existing?.module.lineage) === JSON.stringify(module.lineage)
    const identities = fileIdentities(this.options.workspaceFolder, module)
    const renames = renamedFiles(this.options.workspaceFolder, this.options.hookAdmission)
    const predecessors = predecessorIds(module)
    const namedLineage = new Set(
      predecessors.flatMap((id) => [id, ...(this.states.get(id)?.linked ?? [])]),
    )
    const isInvalidLineage =
      new Set(predecessors).size !== predecessors.length ||
      predecessors.some((id) => !this.states.has(id)) ||
      (module.lineage !== undefined &&
        'renamedFrom' in module.lineage &&
        module.lineage.renamedFrom !== module.id) ||
      (module.lineage !== undefined &&
        !('renamedFrom' in module.lineage) &&
        predecessors.includes(module.id))
    const overlap = [...this.states]
      .map(([, state]) => state)
      .filter(
        (state) =>
          state.module.id !== module.id &&
          (hasOverlappingFiles(module, { ...state.module, files: state.historicalFiles }) ||
            module.key === state.module.key ||
            renames.some(
              (rename) =>
                hasOverlappingFiles(module, { ...module, files: [rename.to] }) &&
                hasOverlappingFiles(
                  { ...state.module, files: state.historicalFiles },
                  { ...module, files: [rename.from] },
                ),
            ) ||
            hasRecordedContent(this.records, state.module.id, identities)),
      )
    const isUnlinked =
      (existing !== undefined && !isUnchanged && predecessors.length === 0) ||
      overlap.some(
        (state) =>
          !namedLineage.has(state.module.id) &&
          !(isUnchanged && existing.linked.has(state.module.id)),
      )
    const familyIds = new Set([module.id, ...(existing?.linked ?? []), ...namedLineage])
    const active = [...familyIds]
      .flatMap((id) => [...(this.states.get(id)?.leases.values() ?? [])])
      .filter(
        (lease) =>
          lease.status === 'held' && lease.at + PLAYBOOK_LAUNDER_WINDOW_MS > this.options.now(),
      )
    if (active.length > 1)
      return this.decide('refuse', 'threeStrikes', 'prerequisiteMissing', {
        module: module.key,
        missing: ['patchReservation'],
        needsUser: true,
      })
    const isAuthorized =
      override !== undefined && this.options.authorizeOverride(override, module.id)
    if (isInvalidLineage || isUnlinked)
      return this.decide('refuse', 'threeStrikes', 'lineageRequired', {
        module: module.key,
        needsUser: true,
      })
    const identityNotes: PlaybookRecord[] = identities
      .filter((identity) =>
        this.records.every(
          (record) =>
            !(
              record.kind === 'note' &&
              record.value.laneId === PLAYBOOK_IDENTITY_NOTE &&
              record.value.workerId === module.id &&
              record.value.module === identity.file &&
              record.value.reason === identity.hash
            ),
        ),
      )
      .map((identity) => ({
        kind: 'note',
        value: this.note('threeStrikes', 'checksPassed', {
          laneId: PLAYBOOK_IDENTITY_NOTE,
          workerId: module.id,
          module: identity.file,
          reason: identity.hash,
        }),
      }))
    if (isUnchanged && isSameLineage) {
      if (identityNotes.length > 0) this.publish(identityNotes)
      return undefined
    }
    const value = playbookRecordSchema.parse({
      kind: 'module',
      value: { module, ...(isAuthorized && { override }), at: this.options.now() },
    })
    this.publish([value, ...identityNotes])
    return undefined
  }

  private state(input: PlaybookModule): ModuleState | PlaybookDecision {
    const refusal = this.declare(input)
    if (refusal) return refusal
    const state = this.states.get(input.id)
    if (!state) throw new Error(UI_TEXT.playbookUnavailable)
    return state
  }

  private reviewAdmission(
    module: PlaybookModule,
    agents: PlaybookReviewAgents,
  ): PlaybookDecision | undefined {
    if (hasReviewConflict(agents))
      return this.decide('refuse', 'onePassReview', 'reviewerConflict', {
        module: module.key,
        needsUser: true,
      })
    const state = this.state(module)
    if ('kind' in state) return state
    if (state.escalated)
      return this.decide('refuse', 'threeStrikes', 'redesignEscalated', {
        module: state.module.key,
        needsUser: true,
      })
    if (!areFindingsAnswered(state, this.options.authorizeOverride, this.on('onePassReview')))
      return this.decide('refuse', 'onePassReview', 'answersPending', { module: module.key })
    return this.on('threeStrikes') &&
      isPatchRoundsExceeded(this.settings.patchRoundsMax, state.strikes) &&
      (!state.design || state.design.outcome === 'impossible')
      ? this.decide('refuse', 'threeStrikes', 'designRequired', { module: module.key })
      : undefined
  }

  /** G17: shared configuration drift is a durable owner item, never silent.
  The digest mismatch still refuses below; this names what changed. */
  private reportConfigDrift(
    work: Extract<PlaybookRecord, { kind: 'work' }>['value'],
    outcomes: PlaybookOutcomes,
  ): void {
    let reason: string | undefined
    try {
      const before = work.config
      const after = outcomes.configSnapshot()
      if (before !== undefined) {
        const details: string[] = []
        if (before.hooksPath !== after.hooksPath)
          details.push(
            `hooksPath: ${before.hooksPath || '(unset)'} -> ${after.hooksPath || '(unset)'}`,
          )
        const gone = before.files.filter((name) => !after.files.includes(name))
        const added = after.files.filter((name) => !before.files.includes(name))
        for (const file of gone.slice(0, PLAYBOOK_DRIFT_NAMES_MAX)) details.push(`removed: ${file}`)
        for (const file of added.slice(0, PLAYBOOK_DRIFT_NAMES_MAX)) details.push(`added: ${file}`)
        const text = details.join('; ') || 'hook file contents changed'
        reason = text.slice(0, REVIEW_FINDING_TEXT_MAX_CHARS).trimEnd() || undefined
      }
    } catch {
      reason = undefined
    }
    this.decide(
      'refuse',
      'neverAround',
      'configDrift',
      reason === undefined
        ? { module: work.moduleId, needsUser: true }
        : { module: work.moduleId, reason, needsUser: true },
    )
  }

  private verificationContext(
    work: Extract<PlaybookRecord, { kind: 'work' }>['value'],
    range?: PlaybookPushRange,
  ) {
    const outcomes = new PlaybookOutcomes(this.options.workspaceFolder, this.options.hookAdmission)
    const base = outcomes.digest()
    if (base !== work.hookDigest) {
      this.reportConfigDrift(work, outcomes)
      throw new Error(UI_TEXT.playbookUnavailable)
    }
    const firstWork = this.records.find((record) => record.kind === 'work')
    return {
      outcomes,
      digest: base,
      pushDigest: hookVerificationDigest(base, range),
      initialBaseline: firstWork?.kind === 'work' ? firstWork.value.baseline : work.baseline,
    }
  }

  private publishVerification(
    value: Extract<PlaybookRecord, { kind: 'verification' }>['value'],
  ): void {
    if (
      this.records.every(
        (record) =>
          !(
            record.kind === 'verification' &&
            record.value.workId === value.workId &&
            record.value.commit === value.commit &&
            record.value.hookDigest === value.hookDigest &&
            record.value.scope === value.scope &&
            record.value.result === value.result
          ),
      )
    )
      this.publish([{ kind: 'verification', value }])
  }

  private outcomeAdmission(workId: string, range?: PlaybookPushRange): PlaybookDecision {
    this.refresh()
    const work = this.records.find((record) => record.kind === 'work' && record.value.id === workId)
    if (work?.kind !== 'work') throw new Error(UI_TEXT.playbookUnavailable)
    const hasFailed = this.records.some(
      (record) =>
        record.kind === 'verification' &&
        record.value.workId === workId &&
        record.value.result === 'fail',
    )
    if (hasFailed)
      return this.decide('refuse', 'neverAround', 'hookVerificationFailed', { needsUser: true })
    try {
      const { outcomes, digest, pushDigest, initialBaseline } = this.verificationContext(
        work.value,
        range,
      )
      const commits = outcomes.commits(work.value, range, initialBaseline)
      const anchor = range ? outcomes.pushAnchor(range) : undefined
      const hasPushReceipt =
        !range ||
        (range.updates.length > 0 &&
          (!anchor || hasOutcomeReceipts([anchor], pushDigest, this.records, 'push')))
      const isAllowed = hasPushReceipt && hasOutcomeReceipts(commits, digest, this.records)
      const code = isAllowed ? 'checksPassed' : 'unverifiedCommit'
      return this.decide(isAllowed ? 'allow' : 'refuse', 'neverAround', code, {
        needsUser: !isAllowed,
      })
    } catch {
      return this.decide('refuse', 'neverAround', 'unverifiedCommit', { needsUser: true })
    }
  }

  /** Renewal retains the generation; cancellation does not validate old reviews. */
  renewPatch(module: PlaybookModule, token: PlaybookLease): PlaybookDecision {
    this.refresh()
    const state = this.state(module)
    if ('kind' in state) return state
    const lease = token
    return this.owns(state, lease) ? this.reserve(state, lease.laneId) : this.leaseRefusal(state)
  }

  releasePatch(module: PlaybookModule, token: PlaybookLease): PlaybookDecision {
    this.refresh()
    const state = this.state(module)
    if ('kind' in state) return state
    const lease = token
    if (!this.owns(state, lease)) return this.leaseRefusal(state)
    this.publish([
      { kind: 'lease', value: { ...lease, status: 'released', at: this.options.now() } },
    ])
    return this.passed('threeStrikes', { module: state.module.key })
  }

  getRecord(): readonly PlaybookRecord[] {
    this.refresh()
    return structuredClone(this.records)
  }
  getSettings(): PlaybookSettings {
    this.refresh()
    return structuredClone(this.settings)
  }

  updateSettings(settings: PlaybookSettings): PlaybookDecision {
    this.refresh()
    const parsed = playbookSettingsSchema.parse(settings)
    if (parsed.teamId !== this.options.teamId) throw new Error(UI_TEXT.playbookUnavailable)
    const setting = parsed.rules.threeStrikes
    if (
      !setting.enabled &&
      JSON.stringify(setting) !== JSON.stringify(this.settings.rules.threeStrikes)
    ) {
      // Actor/time in an agent's settings object convey no authority.
      const decision: Parameters<OverrideAuthority>[0] = {
        actor: 'owner',
        reason: setting.reason,
        at: this.options.now(),
      }
      if (!this.options.authorizeOverride(decision, `playbook.threeStrikes:${parsed.teamId}`))
        return this.decide('refuse', 'threeStrikes', 'prerequisiteMissing', {
          needsUser: true,
          missing: ['userDecision'],
        })
      parsed.rules.threeStrikes = { enabled: false, ...decision }
    }
    if (
      JSON.stringify(parsed.fallbackReviewer ?? null) !==
      JSON.stringify(this.settings.fallbackReviewer ?? null)
    ) {
      // G20: naming or clearing the fallback reviewer is a user decision, like
      // an opt-out. An agent-supplied actor never grants it.
      const evidence: Parameters<OverrideAuthority>[0] = {
        actor: 'owner',
        reason: parsed.fallbackReviewer?.reason ?? 'remove fallback reviewer',
        at: this.options.now(),
      }
      if (!this.options.authorizeOverride(evidence, `playbook.fallbackReviewer:${parsed.teamId}`))
        return this.decide('refuse', 'neverAround', 'prerequisiteMissing', {
          needsUser: true,
          missing: ['userDecision'],
        })
      parsed.fallbackReviewer = parsed.fallbackReviewer
        ? { reviewerId: parsed.fallbackReviewer.reviewerId, ...evidence }
        : undefined
    }
    this.publish([{ kind: 'settings', value: parsed }])
    return this.decide('allow', 'threeStrikes')
  }

  declareModule(
    input: PlaybookModule,
    override?: Extract<PlaybookRecord, { kind: 'module' }>['value']['override'],
  ): PlaybookDecision {
    this.refresh()
    return (
      this.declare(input, override) ??
      this.decide('allow', 'threeStrikes', 'checksPassed', { module: input.key })
    )
  }

  /**
  Journals a host-evidenced, unreviewable child contribution (M116,
  D96.17) as a finding about that child: one why-note per module key its
  readable changes touch, each counting its module's next round, or one
  note under no module when none is readable. Once per child round: an id
  seen before records nothing and returns false. Never refuses: a model
  must not be able to stop the playbook with an awkward file, nor to make
  its own round disappear.
  */
  recordContribution(
    input: {
      readonly id: string
      readonly actor: string
      readonly finding: { readonly code: BlockedContributionCode; readonly text: string }
    },
    moduleKeys: readonly string[],
  ): boolean {
    this.refresh()
    if (
      this.records.some(
        (record) =>
          record.kind === 'note' &&
          record.value.code === 'contributionBlocked' &&
          record.value.workerId === input.id,
      )
    )
      return false
    const notes: Extract<PlaybookRecord, { kind: 'note' }>[] = []
    if (moduleKeys.length === 0) {
      notes.push({
        kind: 'note',
        value: this.note('onePassReview', 'contributionBlocked', {
          workerId: input.id,
          actor: input.actor,
          round:
            this.records.filter(
              (record) =>
                record.kind === 'note' &&
                record.value.code === 'contributionBlocked' &&
                record.value.actor === input.actor,
            ).length + 1,
          missing: [input.finding.code],
          reason: input.finding.text,
          needsUser: true,
        }),
      })
    } else {
      const keys = new Set(moduleKeys)
      for (const module of keys) {
        notes.push({
          kind: 'note',
          value: this.note('onePassReview', 'contributionBlocked', {
            workerId: input.id,
            actor: input.actor,
            module,
            round: (this.stateForKey(module)?.counts.get(undefined) ?? 0) + 1,
            missing: [input.finding.code],
            reason: input.finding.text,
            needsUser: true,
          }),
        })
      }
    }
    this.publish(notes)
    return true
  }

  beforeFixRound(module: PlaybookModule, laneId = this.options.laneId): PlaybookDecision {
    this.refresh()
    const state = this.state(module)
    return 'kind' in state ? state : (this.strikeRefusal(state) ?? this.reserve(state, laneId))
  }

  beforeReview(
    module: PlaybookModule,
    agents: PlaybookReviewAgents,
    token?: PlaybookLease,
  ): PlaybookDecision {
    this.refresh()
    const refusal = this.reviewAdmission(module, agents)
    if (refusal) return refusal
    const state = this.states.get(module.id)
    if (!state) throw new Error(UI_TEXT.playbookUnavailable)
    if (token && !this.owns(state, token)) return this.leaseRefusal(state)
    const current = state.leases.get(module.id)
    if (
      !token &&
      current?.status === 'held' &&
      ![this.options.laneId, agents.implementerSessionId].includes(current.laneId)
    )
      return this.leaseRefusal(state)
    return this.reserve(
      state,
      token?.laneId ??
        (current?.ownerId === this.holder ? current.laneId : agents.implementerSessionId),
    )
  }

  afterReview(
    module: PlaybookModule,
    input: ReviewBlock,
    agents: PlaybookReviewAgents,
    token?: PlaybookLease,
  ): PlaybookDecision {
    this.refresh()
    const refusal = this.reviewAdmission(module, agents)
    if (refusal) return refusal
    const owned = this.states.get(module.id)
    if (!owned) throw new Error(UI_TEXT.playbookUnavailable)
    if (!this.owns(owned, token)) return this.leaseRefusal(owned)
    const review = parseReviewBlock(JSON.stringify(input))
    if (!review) throw new Error(UI_TEXT.playbookUnavailable)
    const coverage = reviewCoverage(review)
    if (this.on('onePassReview') && coverage.length > 0)
      return this.decide('refuse', 'onePassReview', 'coverageIncomplete', {
        module: module.key,
        classes: coverage,
      })
    const state = this.states.get(module.id)
    if (!state) throw new Error(UI_TEXT.playbookUnavailable)
    if (
      this.on('threeStrikes') &&
      state.current?.findings.length &&
      isPatchRoundsExceeded(this.settings.patchRoundsMax, state.strikes) &&
      (!state.design || state.design.outcome === 'impossible')
    )
      return this.decide('refuse', 'threeStrikes', 'designRequired', { module: module.key })
    const redesign = state.design && state.design.outcome !== 'impossible'
    if (
      redesign &&
      !hasCompleteIds(
        state.current?.findings.map((finding) => finding.id) ?? [],
        review.resolution?.map((item) => item.findingId) ?? [],
      )
    )
      return this.decide('refuse', 'threeStrikes', 'redesignOpen', { module: module.key })
    const rounds = reviewRounds(state.module, state, review, agents, this.options.now())
    const records: PlaybookRecord[] = rounds.map((value) => ({
      kind: 'round',
      value: { ...value, lease: token },
    }))
    if (redesign && state.design)
      records.push({
        kind: 'design',
        value: {
          ...state.design,
          outcome: rounds[0]?.findings.some(
            (finding) => !state.current?.findings.some((prior) => prior.id === finding.id),
          )
            ? 'remains'
            : resolutionOutcome(review.resolution ?? []),
        },
      })
    if (!token) return this.leaseRefusal(state)
    records.push({ kind: 'lease', value: { ...token, status: 'released', at: this.options.now() } })
    this.publish(records)
    const next = this.states.get(module.id)
    const code =
      next && this.on('threeStrikes')
        ? redesignBlock(next, this.settings.patchRoundsMax)
        : undefined
    return this.decide(code ? 'refuse' : 'allow', 'threeStrikes', code, {
      module: module.key,
      round: next?.counts.get(undefined),
      classes: [...new Set(rounds[0]?.findings.flatMap((finding) => finding.class ?? []))],
      needsUser: code === 'redesignEscalated' || next?.design?.outcome === 'caught',
    })
  }

  answerFindings(module: PlaybookModule, answers: PlaybookRound['answers']): PlaybookDecision {
    this.refresh()
    const state = this.state(module)
    if ('kind' in state) return state
    const current = state.current
    if (
      !current ||
      !hasCompleteIds(
        current.findings.map((finding) => finding.id),
        answers.map((answer) => answer.findingId),
      )
    )
      return this.decide('refuse', 'onePassReview', 'answersPending', { module: module.key })
    const round = playbookRoundSchema.parse({ ...current, module: state.module, answers })
    if (!areFindingsAnswered({ ...state, current: round }, this.options.authorizeOverride))
      return this.decide('refuse', 'onePassReview', 'answersPending', { module: module.key })
    this.publish([{ kind: 'round', value: round }])
    return this.decide('allow', 'onePassReview', 'checksPassed', { module: module.key })
  }

  recordDesignDecision(input: PlaybookDesignDecision): PlaybookDecision {
    this.refresh()
    const decision = playbookDesignDecisionSchema.parse(input)
    const state = this.state(decision.module)
    if ('kind' in state) return state
    if (state.escalated) {
      const evidence: Parameters<OverrideAuthority>[0] = {
        actor: 'owner',
        reason: decision.structuralChange,
        at: this.options.now(),
      }
      if (!this.options.authorizeOverride(evidence, `redesign:${state.module.id}`))
        return this.decide('refuse', 'threeStrikes', 'redesignEscalated', {
          module: state.module.key,
          needsUser: true,
        })
      this.publish([
        {
          kind: 'note',
          value: this.note('threeStrikes', 'checksPassed', {
            laneId: PLAYBOOK_USER_NOTE,
            module: state.module.id,
            ...evidence,
          }),
        },
      ])
    }
    if (
      decision.outcome !== 'pending' ||
      (!state.current?.findings.length && state.strikes === 0) ||
      this.records.some((record) => record.kind === 'design' && record.value.id === decision.id)
    )
      return this.decide('refuse', 'threeStrikes', 'designRequired', {
        module: decision.module.key,
      })
    this.publish([{ kind: 'design', value: { ...decision, module: state.module } }])
    return this.decide('allow', 'threeStrikes', 'checksPassed', { module: decision.module.key })
  }

  resolveRedesign(
    module: PlaybookModule,
    resolutions: readonly ReviewResolution[],
  ): PlaybookDecision {
    this.refresh()
    const state = this.state(module)
    if ('kind' in state) return state
    // Structural closure is accepted only as part of a complete, independent
    // redesign review. This convenience seam can report its persisted result,
    // never turn model-supplied resolution text into a review by itself.
    if (
      state.current?.phase !== 'redesign' ||
      !state.design ||
      JSON.stringify(state.current.resolution) !== JSON.stringify(resolutions)
    )
      return this.decide('refuse', 'threeStrikes', 'redesignOpen', { module: module.key })
    const openCode = state.design.outcome === 'remains' ? 'redesignEscalated' : 'redesignOpen'
    const code = state.design.outcome === 'impossible' ? 'checksPassed' : openCode
    return this.decide(code === 'checksPassed' ? 'allow' : 'refuse', 'threeStrikes', code, {
      module: module.key,
      needsUser: code === 'redesignEscalated' || state.design.outcome === 'caught',
    })
  }

  /** G24: accept a named open residual with a real user decision. Unknown
  names fail closed: acceptance must name something the register holds. */
  acceptResidual(
    milestoneId: string,
    name: string,
    reason: string,
    lanes: readonly PlaybookLane[],
  ): PlaybookDecision {
    this.refresh()
    if (!milestoneId.trim() || !name.trim() || !reason.trim())
      throw new Error(UI_TEXT.playbookUnavailable)
    const register = collectResidualRegister(this.records, lanes, milestoneId)
    // The acceptance binds to this open instance — its safety rationale,
    // follow-up and module — never to the bare name. A later, different
    // residual under a reused name stays open until freshly accepted.
    const open = register.open.find((entry) => entry.name === name)
    if (open === undefined) throw new Error(UI_TEXT.playbookUnavailable)
    const evidence: Parameters<OverrideAuthority>[0] = {
      actor: 'owner',
      reason,
      at: this.options.now(),
    }
    if (!this.options.authorizeOverride(evidence, `residual:${milestoneId}:${name}`))
      return this.decide('refuse', 'continuousIntegration', 'prerequisiteMissing', {
        laneId: milestoneId,
        needsUser: true,
        missing: ['userDecision'],
      })
    const acceptance = reason.slice(0, REVIEW_FINDING_TEXT_MAX_CHARS).trimEnd()
    if (!acceptance) throw new Error(UI_TEXT.playbookUnavailable)
    this.publish([
      {
        kind: 'residual',
        value: {
          milestoneId,
          name,
          status: 'accepted',
          actor: 'owner',
          reason: acceptance,
          at: evidence.at,
          evidence: { whySafe: open.whySafe, followUp: open.followUp, moduleId: open.moduleId },
        },
      },
    ])
    return this.decide('allow', 'continuousIntegration', 'checksPassed', { laneId: milestoneId })
  }

  /** G24: the per-milestone residual register must be empty or accepted
  before release. Open entries refuse with their names, first for the user. */
  releaseReady(milestoneId: string, lanes: readonly PlaybookLane[]): PlaybookDecision {
    this.refresh()
    const register = collectResidualRegister(this.records, lanes, milestoneId)
    if (register.open.length === 0)
      return this.decide('allow', 'continuousIntegration', 'checksPassed', {
        laneId: milestoneId,
      })
    return this.decide('refuse', 'continuousIntegration', 'residualOpen', {
      laneId: milestoneId,
      // One entry per distinct instance; the user-facing names stay unique.
      missing: [...new Set(register.open.map((entry) => entry.name))],
      needsUser: true,
    })
  }

  beforeDispatch(lane: PlaybookLane, board: PlaybookBoard): PlaybookDecision {
    this.refresh()
    if (this.on('contractsFirst') && lane.kind !== 'contracts' && !hasReadyContracts(lane, board))
      return this.decide('refuse', 'contractsFirst', 'contractsPending', { laneId: lane.id })
    const missing = missingPrerequisites(lane, board)
    if (this.on('contractsFirst') && missing.length > 0)
      return this.decide('refuse', 'contractsFirst', 'prerequisiteMissing', {
        laneId: lane.id,
        missing,
      })
    const state = this.state(lane.module)
    if ('kind' in state) return state
    if (state.escalated)
      return this.decide('refuse', 'threeStrikes', 'redesignEscalated', {
        module: state.module.key,
        needsUser: true,
      })
    if (this.on('threeStrikes')) {
      if (
        lane.kind === 'redesign' &&
        (state.design?.outcome !== 'pending' ||
          state.design.redesignLane !== lane.id ||
          state.design.id !== lane.designDecisionId)
      )
        return this.decide('refuse', 'threeStrikes', 'designRequired', {
          module: lane.module.key,
          laneId: lane.id,
        })
      if (lane.kind !== 'redesign')
        return this.beforeFixRound(lane.module, `${lane.milestoneId}/${lane.id}`)
    }
    return this.reserve(state, `${lane.milestoneId}/${lane.id}`)
  }

  beforeMerge(lane: PlaybookLane): PlaybookDecision {
    this.refresh()
    const block = mergeBlock(
      lane,
      this.options.drillRequirements,
      this.on('breakOnPurpose'),
      this.on('continuousIntegration'),
    )
    if (block)
      return this.decide(
        'refuse',
        block === 'drillMissing' ? 'breakOnPurpose' : 'continuousIntegration',
        block,
        { laneId: lane.id },
      )
    const state = this.state(lane.module)
    if ('kind' in state) return state
    return areFindingsAnswered(state, this.options.authorizeOverride)
      ? (this.strikeRefusal(state) ?? this.passed('continuousIntegration', { laneId: lane.id }))
      : this.decide('refuse', 'onePassReview', 'answersPending', { module: lane.module.key })
  }

  /** G3: render the dispatch brief structurally and record its hash before
  any effect. A malformed brief or an unfilled template fails closed here,
  never on the worker. An unchanged brief reuses its recorded note. */
  recordBrief(module: PlaybookModule, brief: PlaybookBrief): PlaybookDecision {
    this.refresh()
    const state = this.state(module)
    if ('kind' in state) return state
    const rendered = renderPlaybookBrief(brief)
    const reason = `base ${rendered.baseCommit}, sha256 ${rendered.sha256}`
    const recorded = this.records.find(
      (record) =>
        record.kind === 'note' &&
        record.value.code === 'briefRecorded' &&
        record.value.laneId === PLAYBOOK_BRIEF_NOTE &&
        record.value.module === module.key &&
        record.value.reason === reason,
    )
    if (recorded?.kind === 'note') return { kind: 'allow', note: recorded.value }
    return this.decide('allow', 'contractsFirst', 'briefRecorded', {
      laneId: PLAYBOOK_BRIEF_NOTE,
      module: module.key,
      reason,
    })
  }

  /** Trusted adapters call this before work begins and retain the returned id. */
  beginWork(module: PlaybookModule, refs: readonly string[]): string {
    this.refresh()
    const state = this.state(module)
    if ('kind' in state) throw new Error(UI_TEXT.playbookUnavailable)
    const outcomes = new PlaybookOutcomes(this.options.workspaceFolder, this.options.hookAdmission)
    outcomes.reachable(refs)
    const id = randomUUID()
    const baseline = outcomes.snapshot()
    const { hookDigest, config } = outcomes.digestAndConfig()
    this.publish([
      {
        kind: 'work',
        value: {
          id,
          moduleId: module.id,
          refs: [...refs],
          baseline,
          hookDigest,
          config,
          at: this.options.now(),
        },
      },
    ])
    return id
  }

  /** All newly reachable commits are checked, irrespective of command text.
  Raw output is returned to the person, second-scrubbed, never journalled. */
  verifyWork(
    workId: string,
    range?: PlaybookPushRange,
  ): { readonly decision: PlaybookDecision; readonly output: string } {
    this.refresh()
    const work = this.records.find((record) => record.kind === 'work' && record.value.id === workId)
    if (work?.kind !== 'work') throw new Error(UI_TEXT.playbookUnavailable)
    let output = ''
    try {
      const { outcomes, digest, pushDigest, initialBaseline } = this.verificationContext(
        work.value,
        range,
      )
      const commits = outcomes.commits(work.value, range, initialBaseline)
      for (const commit of commits) {
        if (hasOutcomeReceipts([commit], digest, this.records)) continue
        const checked = outcomes.verify(work.value, commit, digest, this.options.now())
        output += checked.output
        this.publishVerification(checked.receipt)
      }
      const anchor = range ? outcomes.pushAnchor(range) : undefined
      if (
        range &&
        anchor &&
        hasOutcomeReceipts(commits, digest, this.records) &&
        !hasOutcomeReceipts([anchor], pushDigest, this.records, 'push')
      ) {
        const checked = outcomes.verify(work.value, anchor, pushDigest, this.options.now(), range)
        output += checked.output
        this.publishVerification(checked.receipt)
      }
      const decision = this.outcomeAdmission(workId, range)
      return { decision, output: redactSecrets(output) }
    } catch (error) {
      output += error instanceof Error ? error.message : UI_TEXT.playbookUnavailable
      const digest = actionIdentity({ effect: 'verification-unavailable', subject: workId })
      if (
        this.records.every(
          (record) => !(record.kind === 'verification' && record.value.hookDigest === digest),
        )
      )
        this.publish([
          {
            kind: 'verification',
            value: {
              workId,
              moduleId: work.value.moduleId,
              commit: workId,
              hookDigest: digest,
              scope: range ? 'push' : 'commit',
              result: 'fail',
              at: this.options.now(),
            },
          },
        ])
      return {
        decision: this.decide('refuse', 'neverAround', 'hookVerificationFailed', {
          needsUser: true,
        }),
        output: redactSecrets(output),
      }
    }
  }

  beforePush(workId: string, range: PlaybookPushRange): PlaybookDecision {
    return this.outcomeAdmission(workId, range)
  }

  finishWork(workId: string): PlaybookDecision {
    return this.outcomeAdmission(workId)
  }

  beforeCommand(command: PlaybookCommand, requester: PlaybookRequester): PlaybookDecision {
    this.refresh()
    const code = commandBlock(command, this.records, this.options.now())
    return this.decide(code ? 'refuse' : 'allow', 'neverAround', code, {
      ...(code && { module: actionIdentity(command) }),
      ...(code && code !== 'permissionLaundering' && { actor: requester.agentId }),
      needsUser: code !== undefined,
    })
  }

  recordRefusal(
    action: PlaybookAction,
    requester: PlaybookRequester,
    source: 'permission' | 'classifier',
  ): void {
    this.refresh()
    this.decide(
      'refuse',
      'neverAround',
      source === 'classifier' ? 'classifierBlocked' : 'permissionLaundering',
      { module: actionIdentity(action), actor: requester.agentId, needsUser: true },
    )
  }

  /** G20: the user's pre-named fallback reviewer for a classifier-blocked
  action. Applies only with a recorded block for that exact action, a
  recorded fallback, and no reviewer conflict with the implementer. The
  blocked action is never retried or rerouted; rule 9 stands. Otherwise the
  suggested agents return unchanged and the user decides each time. */
  applyFallbackReviewer(
    module: PlaybookModule,
    agents: PlaybookReviewAgents,
    action: PlaybookAction,
  ): { readonly agents: PlaybookReviewAgents; readonly note: PlaybookWhyNote | undefined } {
    this.refresh()
    const fallback = this.settings.fallbackReviewer
    if (fallback === undefined) return { agents, note: undefined }
    const hasBlock = this.records.some(
      (record) =>
        record.kind === 'note' &&
        record.value.code === 'classifierBlocked' &&
        record.value.module === actionIdentity(action),
    )
    if (!hasBlock) return { agents, note: undefined }
    const assigned: PlaybookReviewAgents = { ...agents, reviewerId: fallback.reviewerId }
    if (hasReviewConflict(assigned)) return { agents, note: undefined }
    const decision = this.decide('allow', 'neverAround', 'fallbackReviewer', {
      module: module.key,
      actor: fallback.reviewerId,
      reason: fallback.reason,
    })
    return decision.kind === 'allow'
      ? { agents: assigned, note: decision.note }
      : { agents, note: undefined }
  }

  beforeCheck(
    check: PlaybookCheck,
    board: PlaybookBoard,
  ): PlaybookCheckDecision | { readonly kind: 'refuse'; readonly note: PlaybookWhyNote } {
    this.refresh()
    const worker =
      this.on('offload') && check.heavy
        ? board.workers
            .filter((candidate) => candidate.available)
            .toSorted((a, b) => Number(a.id > b.id) - Number(a.id < b.id))[0]
        : undefined
    const localTarget: PlaybookCheckDecision['target'] = worker
      ? { kind: 'worker', id: worker.id }
      : { kind: 'local' }
    const target: PlaybookCheckDecision['target'] =
      this.on('offload') && check.fullGate && board.hasCi ? { kind: 'ci' } : localTarget
    const localCode = target.kind === 'worker' ? 'offloaded' : 'localCheck'
    const code = target.kind === 'ci' ? 'ciGate' : localCode
    if (!this.options.checkAdmission.admit(check, target))
      return {
        kind: 'refuse',
        note: this.decide('refuse', 'offload', 'prerequisiteMissing', {
          laneId: check.id,
          missing: ['resourceGovernor'],
        }).note,
      }
    const decision = this.on('offload')
      ? this.decide('allow', 'offload', code, {
          ...(target.kind === 'worker' && { workerId: target.id }),
        })
      : this.passed('offload')
    return { kind: 'allow', target, note: decision.note }
  }

  order(
    queue: readonly PlaybookLane[],
  ): PlaybookOrderDecision | { readonly kind: 'refuse'; readonly note: PlaybookWhyNote } {
    this.refresh()
    const ordered = orderedLanes(queue)
    if ('missing' in ordered)
      return {
        kind: 'refuse',
        note: this.decide('refuse', 'smallFirst', 'prerequisiteMissing', {
          missing: ordered.missing,
          laneId: queue[0]?.id ?? 'queue',
        }).note,
      }
    const isEnabled = this.on('smallFirst')
    const decision = isEnabled
      ? this.decide('allow', 'smallFirst', 'reordered')
      : this.passed('smallFirst')
    return {
      kind: 'allow',
      queue: structuredClone(isEnabled ? ordered.queue : queue),
      notes: [decision.note],
    }
  }

  orderReport(items: readonly PlaybookReportItem[]): {
    readonly items: readonly PlaybookReportItem[]
    readonly note: PlaybookWhyNote
  } {
    this.refresh()
    const ordered = [...items]
    // D220: the sort is the one shared ordering, never a local copy of it.
    if (this.on('loudFailures')) ordered.sort((a, b) => comparePlaybookReportItems(a, b))
    // D220: ordering is presentation, not an effect: the note is returned
    // for the caller to show, never stored. Storing it would rewrite the
    // shared journal on every report and view, and a CAS conflict there
    // would fail a read; the retention already evicts these notes first.
    return {
      items: structuredClone(ordered),
      note: playbookOrderReportNote(this.settings, this.options.now()),
    }
  }
}

/** The trusted wiring a file-journal policy is bound to. */
export interface FileJournalWiring {
  /** Trusted agent data folder; the journal file lives under it. */
  readonly agentDataFolder: string
  /** Trusted canonical workspace; never a model-supplied path. */
  readonly workspaceFolder: string
  readonly teamId: string
  readonly laneId: string
  readonly now?: () => number
}

/** The policy's ports, bound by the integration that owns the effect. */
export type FileJournalPorts = Pick<
  PlaybookPolicyOptions,
  'authorizeOverride' | 'drillRequirements' | 'checkAdmission' | 'hookAdmission'
>

// One policy over the workspace's file journal: the integrations' shared
// wiring, so the team runner, the surface and the headless run cannot
// drift apart on folders, identity or clock.
export function createFileJournalPolicy(
  wiring: FileJournalWiring,
  ports: FileJournalPorts,
): OrchestratorPlaybook {
  return new OrchestratorPlaybook({
    journal: new FilePlaybookJournal(wiring.agentDataFolder, wiring.workspaceFolder),
    teamId: wiring.teamId,
    laneId: wiring.laneId,
    workspaceFolder: wiring.workspaceFolder,
    now: wiring.now ?? Date.now,
    authorizeOverride: ports.authorizeOverride,
    drillRequirements: ports.drillRequirements,
    checkAdmission: ports.checkAdmission,
    hookAdmission: ports.hookAdmission,
  })
}
