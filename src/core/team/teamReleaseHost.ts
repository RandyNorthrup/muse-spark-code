// M131 (D266): host orchestration glue for release-role report-shape validation,
// converging fix-round review loops, excluded-branch ancestry checks, release
// candidate share planning, and M102 real-use admission/settlement.
// Shared through dist/team.js with dist/teamHost.js (D6).

import { TEAM_TASK_MAX_REQUESTS_DEFAULT, type TeamReportShape } from '../../shared/constants'
import type { TeamCap, TeamReport } from '../../shared/team'
import { Usd } from '../../shared/usd'
import { canonicalUsd } from '../../shared/usdSchema'
import {
  advanceFixRound,
  checkCandidateAncestry,
  orderReleaseCandidates,
  recordNotTaken,
  splitMergeShares,
  startFixRoundLoop,
  type FixRoundLoopState,
  type MergeShareSlice,
  type NotTakenRecord,
  type ReleaseCandidate,
} from '../orchestration/playbook/releaseLoops'
import {
  admitRealUseRun,
  resolveKnownModelTier,
  settleRealUseRun,
  type RealUseAdmission,
  type RealUseSettlement,
} from '../orchestration/playbook/realUseLedger'
import type {
  TeamMergePort,
  TeamRealUsePort,
  TeamReleaseLoopDeps,
  TeamWorkerOutcome,
} from './teamHostService'
import { validateReportForShape } from './workers/report'

export {
  classifyReleaseMergeFiles,
  orderReleaseCandidates,
} from '../orchestration/playbook/releaseLoops'

/** Validates a finished worker's report against its role's declared shape (D75, D266). */
export function applyReportShapeGate(
  shape: TeamReportShape,
  outcome: TeamWorkerOutcome,
): { readonly outcome: TeamWorkerOutcome; readonly failure?: string | undefined } {
  const checked = validateReportForShape(shape, outcome.report)
  if (checked.ok) return { outcome }
  return {
    failure: checked.reason,
    outcome: {
      ...outcome,
      report: {
        ...outcome.report,
        status: 'failed',
        summary: `${checked.reason}: ${outcome.report.summary}`,
      },
    },
  }
}

/** Admits a `real-use` task against M102 journal baseline and clean-workspace policy before dispatch. */
export async function admitTaskRealUse(input: {
  readonly realUse: TeamRealUsePort | undefined
  readonly taskId: string
  readonly modelId: string
  readonly brief: string
  readonly caps: readonly TeamCap[]
  readonly now: number
}): Promise<RealUseAdmission> {
  if (input.realUse === undefined) {
    throw new Error('real-use admission refused: usage-journal-unavailable')
  }
  const [baselineJournal, target] = await Promise.all([
    input.realUse.readJournal(),
    input.realUse.inspectTarget({
      taskId: input.taskId,
      modelId: input.modelId,
      brief: input.brief,
    }),
  ])
  const usdCapFromEntry = input.caps.find((cap) => cap.measure === 'spendUsd')
  const callCapFromEntry = input.caps.find((cap) => cap.measure === 'tasks')
  const statedUsdCap = target.statedUsdCap ?? canonicalUsd(usdCapFromEntry?.amount ?? 0)
  const statedCallCap =
    target.statedCallCap ?? callCapFromEntry?.amount ?? TEAM_TASK_MAX_REQUESTS_DEFAULT
  const tier =
    target.tier ?? resolveKnownModelTier(input.modelId, input.realUse.knownTiers) ?? 'unknown'
  const admitted = admitRealUseRun(
    {
      packedArtifact: target.packedArtifact,
      workspaceClean: target.workspaceClean,
      modelId: input.modelId,
      tier,
      statedCallCap,
      statedUsdCap,
      startedAt: input.now,
    },
    baselineJournal,
    input.realUse.knownTiers,
  )
  if (!admitted.ok) throw new Error(`real-use admission refused: ${admitted.reason}`)
  return admitted.admission
}

/** Settles a completed `real-use` task strictly against post-run M102 usage journal records. */
export async function settleTaskRealUse(
  admission: RealUseAdmission,
  realUse: TeamRealUsePort,
  outcome: TeamWorkerOutcome,
): Promise<{
  readonly settlement: RealUseSettlement
  readonly outcome: TeamWorkerOutcome
  readonly failure?: string | undefined
}> {
  const postRunJournal = await realUse.readJournal()
  const settled = settleRealUseRun(admission, postRunJournal, outcome.report.realUse?.actualCalls)
  const hasUsdMismatch =
    outcome.report.realUse !== undefined &&
    Usd.from(outcome.report.realUse.actualUsd).compare(Usd.from(settled.actualUsd)) !== 0
  if (!hasUsdMismatch && settled.ok) return { settlement: settled, outcome }
  const reasons = [
    ...(settled.callCapExceeded ? ['call-cap-exceeded'] : []),
    ...(settled.usdCapExceeded ? ['usd-cap-exceeded'] : []),
    ...(settled.reportMismatch ? ['call-count-mismatch'] : []),
    ...(hasUsdMismatch ? ['usd-spend-mismatch'] : []),
  ]
  const reasonText = `real-use settlement failed (${reasons.join(', ')})`
  return {
    settlement: settled,
    failure: reasonText,
    outcome: {
      ...outcome,
      report: {
        ...outcome.report,
        status: 'failed',
        summary: `${reasonText}: ${outcome.report.summary}`,
      },
    },
  }
}

/** Advances a reviewed task's converging fix-round loop from a verdict-shaped review report. */
export async function settleVerdictReview(input: {
  readonly reviewedTaskId: string
  readonly head: string
  readonly baseCommit?: string | undefined
  readonly branch?: string | undefined
  readonly folder?: string | undefined
  readonly writerModels: readonly string[]
  readonly reviewerModel: string
  readonly isSameModel: (left: string, right: string) => boolean
  readonly report: TeamReport
  readonly existingLoop?: FixRoundLoopState | undefined
  readonly release?: TeamReleaseLoopDeps | undefined
}): Promise<{
  readonly converged: boolean
  readonly reviewVerdict: string
  readonly reviewSummary: string
  readonly reviewFindings?: TeamReport['findings'] | undefined
  readonly fixLoop?: FixRoundLoopState | undefined
  readonly nextReReviewBrief?: string | undefined
  readonly reviewFailure?: string | undefined
}> {
  if (input.report.status !== 'done') {
    return {
      converged: false,
      reviewVerdict: 'not mergeable',
      reviewSummary: input.report.summary,
    }
  }
  const isSameReviewer =
    input.reviewerModel !== '' &&
    input.writerModels.some((model) => input.isSameModel(input.reviewerModel, model))
  const implementerId = isSameReviewer ? input.reviewerModel : (input.writerModels[0] ?? 'author')
  const fixRange =
    input.baseCommit === undefined ? input.head : `${input.baseCommit}..${input.head}`
  const coveredTrees =
    input.release?.coveredTrees === undefined
      ? []
      : await input.release.coveredTrees({
          taskId: input.reviewedTaskId,
          head: input.head,
          branch: input.branch,
          folder: input.folder,
        })
  const loop = input.existingLoop ?? startFixRoundLoop(input.reviewedTaskId)
  const stepped = advanceFixRound(loop, {
    implementerId,
    reviewerId: input.reviewerModel,
    fixRange,
    reviewReport: { ...input.report, status: 'done' },
    coveredTrees,
    patchRoundsMax: input.release?.patchRoundsMax?.() ?? 0,
  })
  if (!stepped.ok) {
    const detail =
      stepped.failures === undefined || stepped.failures.length === 0
        ? stepped.reason
        : `${stepped.reason}: ${stepped.failures.join('; ')}`
    return {
      converged: false,
      reviewVerdict: 'not mergeable',
      reviewSummary: detail,
      reviewFailure: detail,
    }
  }
  let reviewVerdict = 'not mergeable'
  if (stepped.state.status === 'converged') reviewVerdict = 'mergeable'
  else if (stepped.state.status === 'redesignRequired') reviewVerdict = 'redesignRequired'
  return {
    converged: stepped.state.status === 'converged',
    reviewVerdict,
    reviewSummary: input.report.summary,
    reviewFindings: input.report.blockingFindings ?? input.report.findings,
    fixLoop: stepped.state,
    nextReReviewBrief: stepped.nextReReviewBrief,
  }
}

/** Checks a landing candidate against configured excluded branches and records not-taken entries. */
export async function checkTaskAncestry(input: {
  readonly candidate: ReleaseCandidate
  readonly release: TeamReleaseLoopDeps | undefined
  readonly merges: Pick<TeamMergePort, 'isAncestor'>
  readonly existingNotTaken: readonly NotTakenRecord[]
  readonly now: number
}): Promise<{
  readonly refusal?: string | undefined
  readonly notTaken: readonly NotTakenRecord[]
}> {
  const excluded = input.release?.excludedBranches?.() ?? []
  if (excluded.length === 0 || input.candidate.headSha === '') {
    return { notTaken: input.existingNotTaken }
  }
  if (input.merges.isAncestor === undefined) {
    return {
      refusal: 'refused: excluded-branch ancestry check unavailable',
      notTaken: input.existingNotTaken,
    }
  }
  const checked = await checkCandidateAncestry(
    input.candidate,
    excluded,
    input.merges.isAncestor,
    input.now,
  )
  if (checked.ok) return { notTaken: input.existingNotTaken }
  const notTaken = input.existingNotTaken.some(
    (item) => item.candidateId === checked.notTaken.candidateId,
  )
    ? input.existingNotTaken
    : recordNotTaken(input.existingNotTaken, checked.notTaken)
  return { refusal: checked.notTaken.reason, notTaken }
}

/** Orders pending release candidates and splits them into disjoint `merge-share` slices. */
export function buildReleasePlan(
  candidates: readonly ReleaseCandidate[],
  alreadyLanded: ReadonlySet<string>,
  notTaken: readonly NotTakenRecord[],
): {
  readonly ordered: readonly ReleaseCandidate[]
  readonly held: readonly ReleaseCandidate[]
  readonly shares: readonly MergeShareSlice[]
  readonly notTaken: readonly NotTakenRecord[]
} {
  const { ordered, held } = orderReleaseCandidates(candidates, alreadyLanded)
  return {
    ordered,
    held,
    shares: splitMergeShares(ordered),
    notTaken: [...notTaken],
  }
}
