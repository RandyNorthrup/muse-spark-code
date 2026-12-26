// M131 Lane P (PLAN.md D266): release-role playbook loops — candidate order,
// ancestry discipline, generated-file regeneration, merge splitting across
// `merge-share` tasks, fix-round convergence, verify-the-verdict across every
// covered tree, and explicit not-taken records. Pure: no `vscode`, no I/O.

import * as z from 'zod/mini'
import { TEAM_GENERATED_MERGE_PATHS, TEAM_MODEL_TEXT } from '../../../shared/constants'
import { fill } from '../../../shared/l10n/text'
import { isPatchRoundsExceeded } from '../../../shared/playbookBounds'
import type { ReviewFinding } from '../../../shared/reviewFindings'
import type { TeamReportVerdict } from '../../../shared/teamReport'
import { validateReportForShape, type WorkerReport } from '../../team/workers/report'

/** Input for a Code Review re-review brief after a fix round (D266). */
export interface ReReviewBriefInput {
  readonly candidateId: string
  readonly fixRange: string
  readonly priorFindings: readonly ReviewFinding[]
}

/**
Builds the Code Review re-review brief (D266): names every prior finding,
the exact fix commit range, and ends with the single machine-read verdict
line contract (`Verdict: mergeable` or `Verdict: not mergeable`).
*/
export function buildReReviewBrief(input: ReReviewBriefInput): string {
  const header = fill(TEAM_MODEL_TEXT.teamRereviewBrief, {
    candidate: input.candidateId,
    fixRange: input.fixRange,
  })
  if (input.priorFindings.length === 0) return header
  const lines = input.priorFindings.map((finding, index) => {
    const location =
      finding.line === undefined ? finding.file : `${finding.file}:${String(finding.line)}`
    const severity = finding.severity ?? 'P1'
    const detail = finding.detail === undefined ? '' : ` — ${finding.detail}`
    return `${String(index + 1)}. [${severity}] ${location}: ${finding.title}${detail}`
  })
  return `${header}\n\nPrior findings:\n${lines.join('\n')}`
}

const COMMIT_SHA = /^[a-f\d]{7,64}$/iu

/** An integration candidate ordered by its release/PR number (D266). */
export interface ReleaseCandidate {
  readonly id: string
  readonly number: number
  readonly branch: string
  readonly headSha: string
  readonly baseSha: string
  readonly dependsOn?: readonly string[] | undefined
  readonly files: readonly string[]
  readonly conflictsWith?: readonly string[] | undefined
}

/** An excluded branch whose commits must never ride into an integration candidate. */
export interface ExcludedBranch {
  readonly branch: string
  readonly sha: string
}

/** Explicit record for every candidate not taken, with its concrete reason (D266). */
export const notTakenRecordSchema = /* @__PURE__ */ z.strictObject({
  candidateId: z.string().check(z.minLength(1)),
  number: z.int().check(z.gte(1)),
  branch: z.string().check(z.minLength(1)),
  reason: z.string().check(z.minLength(1)),
  excludedAncestry: z.optional(
    z.strictObject({
      branch: z.string().check(z.minLength(1)),
      sha: z.string().check(z.regex(COMMIT_SHA)),
    }),
  ),
  recordedAt: z.int().check(z.gte(0)),
})
export type NotTakenRecord = z.infer<typeof notTakenRecordSchema>

export function recordNotTaken(
  existing: readonly NotTakenRecord[],
  entry: NotTakenRecord,
): readonly NotTakenRecord[] {
  const parsed = notTakenRecordSchema.parse(entry)
  if (existing.some((item) => item.candidateId === parsed.candidateId)) {
    throw new Error(`candidate ${parsed.candidateId} is already recorded as not taken`)
  }
  return [...existing, parsed]
}

/**
Orders candidates in ascending candidate number while respecting `dependsOn`
prerequisites (D266: late candidates join in number order). Candidates with
unmet or cyclic prerequisites return in `held`.
*/
export function orderReleaseCandidates(
  candidates: readonly ReleaseCandidate[],
  alreadyLanded: ReadonlySet<string> = new Set(),
): {
  readonly ordered: readonly ReleaseCandidate[]
  readonly held: readonly ReleaseCandidate[]
} {
  const byId = new Map<string, ReleaseCandidate>()
  for (const candidate of candidates) {
    if (byId.has(candidate.id)) throw new Error(`duplicate release candidate ${candidate.id}`)
    byId.set(candidate.id, candidate)
  }
  const pending = new Set(byId.keys())
  const landed = new Set(alreadyLanded)
  const ordered: ReleaseCandidate[] = []
  while (pending.size > 0) {
    const ready = [...pending]
      .map((id) => byId.get(id))
      .filter(
        (candidate): candidate is ReleaseCandidate =>
          candidate !== undefined && (candidate.dependsOn ?? []).every((dep) => landed.has(dep)),
      )
      .toSorted((left, right) => left.number - right.number || left.id.localeCompare(right.id))
    const next = ready[0]
    if (next === undefined) break
    ordered.push(next)
    landed.add(next.id)
    pending.delete(next.id)
  }
  const held = [...pending]
    .map((id) => byId.get(id))
    .filter((candidate): candidate is ReleaseCandidate => candidate !== undefined)
    .toSorted((left, right) => left.number - right.number || left.id.localeCompare(right.id))
  return { ordered, held }
}

export type AncestryCheckResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly excluded: ExcludedBranch; readonly notTaken: NotTakenRecord }

/**
Refuses any candidate whose ancestry contains an excluded branch commit (D266).
`isAncestor(excludedSha, candidateHead)` is backed by real `git merge-base --is-ancestor`.
*/
export async function checkCandidateAncestry(
  candidate: ReleaseCandidate,
  excludedBranches: readonly ExcludedBranch[],
  isAncestor: (ancestorSha: string, descendantSha: string) => Promise<boolean>,
  recordedAt: number,
): Promise<AncestryCheckResult> {
  for (const excluded of excludedBranches) {
    if (await isAncestor(excluded.sha, candidate.headSha)) {
      return {
        ok: false,
        excluded,
        notTaken: notTakenRecordSchema.parse({
          candidateId: candidate.id,
          number: candidate.number,
          branch: candidate.branch,
          reason: `refused: ancestry includes excluded branch ${excluded.branch}`,
          excludedAncestry: { branch: excluded.branch, sha: excluded.sha },
          recordedAt,
        }),
      }
    }
  }
  return { ok: true }
}

export interface GeneratedMergeRule {
  readonly path: string
  readonly command: string
}

export interface ClassifiedMergeFiles {
  readonly merge: readonly string[]
  readonly regenerate: readonly { readonly file: string; readonly command: string }[]
}

/**
Splits changed files into normal source files to merge (keeping both sides)
and generated files to regenerate via their declared command rather than
hand-merging conflict markers (D266).
*/
export function classifyReleaseMergeFiles(
  files: readonly string[],
  extraGenerated: readonly GeneratedMergeRule[] = [],
): ClassifiedMergeFiles {
  const rules: readonly GeneratedMergeRule[] = [...TEAM_GENERATED_MERGE_PATHS, ...extraGenerated]
  const merge: string[] = []
  const regenerate: { readonly file: string; readonly command: string }[] = []
  for (const file of files) {
    const normalized = file.replaceAll('\\', '/')
    const match = rules.find((rule) =>
      rule.path.endsWith('/') ? normalized.startsWith(rule.path) : normalized === rule.path,
    )
    if (match === undefined) merge.push(file)
    else regenerate.push({ file, command: match.command })
  }
  return { merge, regenerate }
}

/** One independent slice of candidates assigned to a `merge-share` worker (D266). */
export interface MergeShareSlice {
  readonly shareId: string
  readonly candidates: readonly ReleaseCandidate[]
  readonly files: readonly string[]
}

function hasShareOverlap(left: ReleaseCandidate, right: ReleaseCandidate): boolean {
  if (
    left.dependsOn?.includes(right.id) === true ||
    right.dependsOn?.includes(left.id) === true ||
    left.conflictsWith?.includes(right.id) === true ||
    right.conflictsWith?.includes(left.id) === true
  ) {
    return true
  }
  const leftFiles = new Set(left.files)
  return right.files.some((file) => leftFiles.has(file))
}

function collectShareComponent(
  seed: ReleaseCandidate,
  orderedCandidates: readonly ReleaseCandidate[],
  visited: Set<string>,
): ReleaseCandidate[] {
  const component: ReleaseCandidate[] = []
  const queue: ReleaseCandidate[] = [seed]
  visited.add(seed.id)
  while (queue.length > 0) {
    const current = queue.shift()
    if (current === undefined) return component
    component.push(current)
    for (const other of orderedCandidates) {
      if (visited.has(other.id) || !hasShareOverlap(current, other)) continue
      visited.add(other.id)
      queue.push(other)
    }
  }
  return component
}

/**
Splits ordered release candidates into disjoint `merge-share` slices (D266).
Dependent or file-overlapping candidates stay in the same share in ascending
candidate-number order; independent clusters split into separate shares.
*/
export function splitMergeShares(
  orderedCandidates: readonly ReleaseCandidate[],
): readonly MergeShareSlice[] {
  const visited = new Set<string>()
  const groups: ReleaseCandidate[][] = []
  for (const candidate of orderedCandidates) {
    if (visited.has(candidate.id)) continue
    const component = collectShareComponent(candidate, orderedCandidates, visited)
    component.sort((left, right) => left.number - right.number || left.id.localeCompare(right.id))
    groups.push(component)
  }
  groups.sort((left, right) => (left[0]?.number ?? 0) - (right[0]?.number ?? 0))
  return groups.map((group, index) => ({
    shareId: `share-${String(index + 1)}`,
    candidates: group,
    files: [...new Set(group.flatMap((candidate) => candidate.files))].toSorted((a, b) =>
      a.localeCompare(b, 'en'),
    ),
  }))
}

/** Executed check receipt on one covered tree for verify-the-verdict (D266). */
export interface CoveredTreeReceipt {
  readonly treeId: string
  readonly expectedHead: string
  readonly checks: readonly {
    readonly command: string
    readonly head: string
    readonly exitCode: number | null
  }[]
}

export type VerdictVerification =
  | { readonly ok: true; readonly verifiedTrees: readonly string[] }
  | { readonly ok: false; readonly failures: readonly string[] }

/**
Verify-the-verdict (D266): before accepting `Verdict: mergeable`, confirms every
covered tree has at least one executed check, every check ran against that tree's
exact expected head SHA, and every check exited 0.
*/
export function verifyVerdictAgainstTrees(
  coveredTrees: readonly CoveredTreeReceipt[],
): VerdictVerification {
  if (coveredTrees.length === 0) return { ok: false, failures: ['no-covered-trees'] }
  const failures: string[] = []
  const verifiedTrees: string[] = []
  for (const tree of coveredTrees) {
    if (tree.checks.length === 0) {
      failures.push(`${tree.treeId}: no checks executed`)
      continue
    }
    const bad = tree.checks.filter(
      (check) => check.head !== tree.expectedHead || check.exitCode !== 0,
    )
    if (bad.length > 0) {
      for (const check of bad) {
        const why =
          check.head === tree.expectedHead
            ? `exit ${String(check.exitCode)}`
            : `stale head ${check.head} !== ${tree.expectedHead}`
        failures.push(`${tree.treeId}: ${check.command} (${why})`)
      }
      continue
    }
    verifiedTrees.push(tree.treeId)
  }
  return failures.length === 0 ? { ok: true, verifiedTrees } : { ok: false, failures }
}

/** One completed round in a fix-round convergence loop (D266). */
export interface FixRoundRecord {
  readonly round: number
  readonly fixRange: string
  readonly reviewerId: string
  readonly verdict: TeamReportVerdict
  readonly blockingFindings: readonly ReviewFinding[]
}

/** Live state of a candidate's fix-round loop (D266, no cap of ours). */
export interface FixRoundLoopState {
  readonly candidateId: string
  readonly status: 'open' | 'converged' | 'redesignRequired'
  readonly rounds: readonly FixRoundRecord[]
  readonly verifiedTrees: readonly string[]
}

export function startFixRoundLoop(candidateId: string): FixRoundLoopState {
  return { candidateId, status: 'open', rounds: [], verifiedTrees: [] }
}

export interface FixRoundStepInput {
  readonly implementerId: string
  readonly reviewerId: string
  readonly fixRange: string
  readonly reviewReport: WorkerReport
  readonly coveredTrees: readonly CoveredTreeReceipt[]
  /** From the person's `PlaybookSettings.patchRoundsMax` (0 = unlimited; D121, D266). */
  readonly patchRoundsMax: number
}

export type FixRoundStepResult =
  | {
      readonly ok: true
      readonly state: FixRoundLoopState
      readonly nextReReviewBrief?: string | undefined
    }
  | {
      readonly ok: false
      readonly reason: string
      readonly failures?: readonly string[] | undefined
    }

/**
Advances the fix-round loop by one independent review round (D266):
- refuses same-model/same-agent review;
- validates the `verdict` report shape;
- runs verify-the-verdict on every covered tree before accepting `mergeable`;
- on `not mergeable`, builds the next Code Review re-review brief (or requests
  a redesign only when the person's own `patchRoundsMax` is exceeded).
*/
export function advanceFixRound(
  state: FixRoundLoopState,
  input: FixRoundStepInput,
): FixRoundStepResult {
  if (state.status !== 'open') return { ok: false, reason: `loop-already-${state.status}` }
  if (input.implementerId.trim() === input.reviewerId.trim()) {
    return { ok: false, reason: 'reviewer-same-as-implementer' }
  }
  const shapeCheck = validateReportForShape('verdict', input.reviewReport)
  if (!shapeCheck.ok) return { ok: false, reason: shapeCheck.reason }
  const verdict = input.reviewReport.verdict
  if (verdict === undefined) return { ok: false, reason: 'verdict-missing' }
  const blocking = input.reviewReport.blockingFindings ?? []
  const nextRoundNumber = state.rounds.length + 1
  const record: FixRoundRecord = {
    round: nextRoundNumber,
    fixRange: input.fixRange,
    reviewerId: input.reviewerId,
    verdict,
    blockingFindings: blocking,
  }
  const rounds = [...state.rounds, record]
  if (verdict === 'mergeable') {
    const verification = verifyVerdictAgainstTrees(input.coveredTrees)
    if (!verification.ok) {
      return { ok: false, reason: 'verdict-unverified', failures: verification.failures }
    }
    return {
      ok: true,
      state: {
        candidateId: state.candidateId,
        status: 'converged',
        rounds,
        verifiedTrees: verification.verifiedTrees,
      },
    }
  }
  if (isPatchRoundsExceeded(input.patchRoundsMax, nextRoundNumber)) {
    return {
      ok: true,
      state: {
        candidateId: state.candidateId,
        status: 'redesignRequired',
        rounds,
        verifiedTrees: [],
      },
    }
  }
  return {
    ok: true,
    state: {
      candidateId: state.candidateId,
      status: 'open',
      rounds,
      verifiedTrees: [],
    },
    nextReReviewBrief: buildReReviewBrief({
      candidateId: state.candidateId,
      fixRange: input.fixRange,
      priorFindings: blocking,
    }),
  }
}
