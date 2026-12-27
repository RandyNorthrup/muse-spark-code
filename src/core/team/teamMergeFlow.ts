// A task's merge flow: review before merge, the merge card and settlement
// (M96 lane X, C-M96-3 round 4). It loads lazily on the first merge so the
// activation bundle stays out of it: `beginMerge` in teamHost.ts owns the
// synchronous guard and phase claim, then hands the task to `runMergeFlow`
// here with everything it needs. The flow never imports `TEAM_MODEL_TEXT`
// (which is carried whole wherever it is read); the host passes the few
// strings this flow reads. Every effect but the pure reviewer choice goes
// through the passed ports, so the VS Code host, the ACP agent and the
// other editors' panels drive the same code. Must not import `vscode`.

import { UI_TEXT } from '../../shared/constants'
import { fill } from '../../shared/l10n/text'
import type { TeamRoleConfig } from '../../shared/team'
import type { TeamWorkerConfirmation } from '../../shared/paid'
import { isProtectedPath } from '../protectedPaths'
import { isSameTeamModel } from './sameModel'
import { mergeRefusalSentence } from './teamMergeRefusalWords'
import type {
  TeamCardPort,
  TeamMergeDecision,
  TeamMergePlanFile,
  TeamMergePort,
  TeamMergeRefusal,
  TeamPaidPort,
  TeamWorkerOutcome,
} from './teamHostService'
import type { StaffedEntry, TeamTaskRecord } from './teamHost'
import type { DelegateArgs } from './teamTools'
import type { TeamToolContext, TeamToolResult } from './teamSeams'

/** The model strings this flow reads, passed by the host (never imported). */
export interface TeamMergeFlowText {
  readonly brief: (taskId: string, role: string, brief: string) => string
  readonly reason: string
  readonly running: (taskId: string) => string
  readonly started: (taskId: string) => string
  readonly paidDeclined: string
  readonly mergeNotReady: string
  readonly mergeCancelled: string
}

/** Everything `runMergeFlow` needs from the host service. */
export interface TeamMergeFlowApi {
  readonly shouldOnlyReview?: boolean | undefined
  readonly record: (
    role: TeamRoleConfig,
    item: Pick<DelegateArgs['tasks'][number], 'brief' | 'files' | 'reason'>,
    sessionId: string,
    phase: 'starting',
  ) => TeamTaskRecord
  readonly scheduleReview?:
    | ((task: TeamTaskRecord, entry: StaffedEntry, context: TeamToolContext) => Promise<boolean>)
    | undefined
  readonly admit: (task: TeamTaskRecord, entry: StaffedEntry) => { release: () => void }
  readonly launch: (task: TeamTaskRecord) => Promise<void>
  readonly landed?: ((taskId: string, state: 'merged' | 'discarded') => Promise<void>) | undefined
  readonly persist: () => Promise<void>
  readonly changed: () => void
  readonly discard: (task: TeamTaskRecord) => Promise<void>
  readonly exclusive: <T>(task: TeamTaskRecord, work: () => Promise<T>) => Promise<T>
  readonly checkOwner: (task: TeamTaskRecord, context: TeamToolContext) => void
  readonly confirmReview: (entry: StaffedEntry) => TeamWorkerConfirmation
  readonly agentScope: (agent: StaffedEntry['agent']) => string
  readonly forget: (taskId: string) => void
  readonly reviewStaff: () => { role: TeamRoleConfig; entries: readonly StaffedEntry[] } | undefined
  readonly hasReviewRoom: (entry: StaffedEntry) => boolean
  readonly findRunningReview: (of: TeamTaskRecord) => TeamTaskRecord | undefined
  readonly answer: (value: unknown, visible: string) => TeamToolResult
  readonly refusal: (reason: string) => TeamToolResult
  /** Records the merge outcome's refusal (or its absence) for the Traffic view. */
  readonly noteMergeRefusal: (taskId: string, refusal: TeamMergeRefusal | undefined) => void
  /** Wakes the merge queue when this task's landing card opens. */
  readonly noteCardOpen: (taskId: string) => void
  /** D266: refuses any candidate whose git ancestry contains an excluded branch. */
  readonly checkAncestry?: ((task: TeamTaskRecord) => Promise<string | undefined>) | undefined
  /** D266: classifies planned merge files into merge vs generated-file regeneration. */
  readonly classifyFiles?:
    | ((paths: readonly string[]) => {
        readonly merge: readonly string[]
        readonly regenerate: readonly { readonly file: string; readonly command: string }[]
      })
    | undefined
  readonly describeError: (error: unknown) => string
  readonly paid: TeamPaidPort
  readonly cards: TeamCardPort
  readonly merges: TeamMergePort
  readonly text: TeamMergeFlowText
}

/** A reviewer with headroom, preferring a model that did not write the branch. */
const reviewerFor = (
  task: TeamTaskRecord,
  entries: readonly StaffedEntry[],
  hasReviewRoom: (entry: StaffedEntry) => boolean,
): StaffedEntry | undefined => {
  const ready = entries.filter((entry) => hasReviewRoom(entry))
  return (
    ready.find((entry) =>
      task.writerModels.every((model) => !isSameTeamModel(entry.agent.model, model)),
    ) ?? ready[0]
  )
}

/**
Review before merge (acceptance 19): with a reviewer that has headroom,
a branch head nobody reviewed starts a review task first; the merge waits
for it. Answers the refusal the caller passes on, or undefined to merge.
*/
const requireReview = async (
  task: TeamTaskRecord,
  context: TeamToolContext,
  api: TeamMergeFlowApi,
): Promise<string | undefined> => {
  const head = task.outcome?.head
  if (head === undefined || task.reviewedHead === head) return undefined
  if (task.fixLoop?.status === 'redesignRequired') {
    return task.reviewSummary ?? 'redesignRequired'
  }
  const running = api.findRunningReview(task)
  if (running !== undefined) return api.text.running(running.taskId)
  const staff = api.reviewStaff()
  const reviewer =
    staff === undefined ? undefined : reviewerFor(task, staff.entries, api.hasReviewRoom)
  const reviewRole = staff?.role
  if (reviewer === undefined || reviewRole === undefined) return undefined
  const review = api.record(
    reviewRole,
    {
      brief: task.nextReReviewBrief ?? api.text.brief(task.taskId, task.role.role, task.brief),
      files: [...(task.outcome?.changedFiles ?? [])],
      reason: { code: 'different_model', detail: api.text.reason },
    },
    task.sessionId,
    'starting',
  )
  review.reviewOf = task
  let isLaunched = false
  try {
    context.signal.throwIfAborted()
    if (api.scheduleReview !== undefined) {
      isLaunched = await api.scheduleReview(review, reviewer, context)
      return isLaunched ? api.text.started(review.taskId) : api.text.paidDeclined
    }
    const lease = api.admit(review, reviewer)
    const cancelReview = (): void => {
      review.controller.abort()
    }
    context.signal.addEventListener('abort', cancelReview, { once: true })
    review.lease = {
      release: () => {
        context.signal.removeEventListener('abort', cancelReview)
        lease.release()
      },
    }
    await api.persist()
    api.checkOwner(task, context)
    if (
      reviewer.agent.pays === 'key' &&
      !(await api.paid.allowKeyTasks([api.confirmReview(reviewer)], undefined, context))
    )
      return api.text.paidDeclined
    api.checkOwner(task, context)
    review.consented = new Set([api.agentScope(reviewer.agent)])
    await api.launch(review)
    isLaunched = true
    api.checkOwner(task, context)
    return api.text.started(review.taskId)
  } finally {
    if (!isLaunched) {
      review.lease?.release()
      api.forget(review.taskId)
      await api.persist()
      api.changed()
    }
  }
}

const mergeCard = (
  task: TeamTaskRecord,
  outcome: TeamWorkerOutcome,
  planned?: readonly TeamMergePlanFile[],
) => {
  // The planner's words when it ran (it throws for unsafe paths before any
  // card); the outcome's own list only for the failure card a refused plan
  // leaves behind.
  const files = planned?.map((file) => file.path) ?? outcome.changedFiles ?? []
  return {
    itemId: `team-merge-${task.taskId}`,
    kind: 'teamMerge' as const,
    teamMerge: {
      taskId: task.taskId,
      roleId: task.role.role,
      brief: task.brief,
      branch: outcome.branch ?? '',
      filesChanged: files.length,
      affectedFiles: files,
      protectedPaths:
        planned?.filter((file) => file.isProtected).map((file) => file.path) ??
        files.filter((file) => isProtectedPath(file.toLowerCase())),
      review: task.review ?? ('not-reviewed' as const),
      ...(task.reviewVerdict !== undefined && { reviewVerdict: task.reviewVerdict }),
      ...(task.reviewSummary !== undefined && {
        reviewerFindings: task.reviewFindings?.length
          ? task.reviewFindings.map(
              (finding) =>
                `${finding.severity ?? ''} ${finding.file}${finding.line === undefined ? '' : `:${String(finding.line)}`} ${finding.title}${finding.detail === undefined ? '' : `\n${finding.detail}`}`,
            )
          : [task.reviewSummary],
      }),
    },
  }
}

/** A refused landing the card itself must say; `changed` has its own lines and button. */
function mergeRefusalWords(refusal: TeamMergeRefusal): string | undefined {
  return refusal.kind === 'changed' ? undefined : mergeRefusalSentence(refusal)
}

/**
Undo Merge on a landing a changed file stopped: what still holds the landed bytes goes back, and a
file that holds anything else stays and is named. The card stops offering it once it has run.
*/
export async function undoMergeLanding(
  task: TeamTaskRecord,
  refusal: TeamMergeRefusal | undefined,
  deps: { readonly merges: TeamMergePort; readonly cards: TeamCardPort },
  settled: () => void,
): Promise<void> {
  if (
    refusal?.kind !== 'changed' ||
    refusal.landingId === undefined ||
    deps.merges.undo === undefined ||
    task.outcome === undefined
  )
    throw new Error(UI_TEXT.teamTrafficDetails.changedSinceOpened)
  const undone = await deps.merges.undo(
    task.taskId,
    refusal.landingId,
    new AbortController().signal,
  )
  if (undone.status !== 'undone') throw new Error(UI_TEXT.teamTaskBusy)
  settled()
  task.mergePhase = 'idle'
  const words =
    undone.kept.length === 0
      ? UI_TEXT.teamLandingUndone
      : fill(UI_TEXT.teamTrafficNotices.undoKept, { path: undone.kept.join(', ') })
  deps.cards.show(task.sessionId, {
    ...mergeCard(task, task.outcome),
    status: 'completed',
    teamDecision: words,
  })
}

/** Own review admission and exactly one card waiter through final settlement. */
export const runMergeFlow = async (
  task: TeamTaskRecord,
  context: TeamToolContext,
  api: TeamMergeFlowApi,
): Promise<TeamToolResult> => {
  let cancel: (() => void) | undefined
  try {
    api.checkOwner(task, context)
    await api.persist()
    api.checkOwner(task, context)
    const review = await requireReview(task, context, api)
    api.checkOwner(task, context)
    if (review !== undefined) {
      task.mergePhase = 'idle'
      return api.refusal(review)
    }
    if (api.shouldOnlyReview) {
      task.mergePhase = 'idle'
      return api.answer(
        { task_id: task.taskId, state: task.review ?? 'not-reviewed' },
        UI_TEXT.teamTaskStates.review,
      )
    }
    const outcome = task.outcome
    if (outcome === undefined) throw new Error(api.text.mergeNotReady)
    const ancestryRefusal = await api.checkAncestry?.(task)
    api.checkOwner(task, context)
    if (ancestryRefusal !== undefined) {
      task.mergePhase = 'failed'
      task.failure = ancestryRefusal
      await api.persist()
      return api.refusal(ancestryRefusal)
    }
    // The merge planner binding: what the merge would do, planned before
    // the card is shown, so unsafe paths and ref breaches refuse here and
    // the card lists the planner's files and protected paths.
    const planned = await api.merges.plan({ taskId: task.taskId, role: task.role, outcome })
    const classified = api.classifyFiles?.(planned.map((file) => file.path))
    api.checkOwner(task, context)
    const card = mergeCard(task, outcome, planned)
    const decision = new Promise<TeamMergeDecision | 'cancelled'>((resolve) => {
      task.awaiting = resolve
      cancel = () => {
        resolve('cancelled')
      }
      context.signal.addEventListener('abort', cancel, { once: true })
      task.mergePhase = 'awaiting-decision'
      api.cards.show(task.sessionId, { ...card, status: 'inProgress' })
      task.mergeReady?.()
      api.noteCardOpen(task.taskId)
      api.changed()
    })
    const chosen = await decision
    task.awaiting = undefined
    api.checkOwner(task, context)
    if (chosen === 'cancelled') throw new Error(api.text.mergeCancelled)
    task.mergePhase = 'merging'
    await api.persist()
    api.checkOwner(task, context)
    if (chosen === 'discard') {
      await api.discard(task)
      task.mergePhase = 'done'
      api.cards.show(task.sessionId, { ...card, status: 'completed', teamDecision: chosen })
      return api.answer({ task_id: task.taskId, state: 'discarded' }, UI_TEXT.teamWorkerDiscarded)
    }
    const merged = await api.exclusive(task, async () => {
      api.checkOwner(task, context)
      const result = await api.merges.merge(
        { taskId: task.taskId, role: task.role, outcome },
        context.signal,
        { allowProtected: card.teamMerge.protectedPaths.length > 0 },
      )
      if (result.status === 'merged') {
        task.phase = 'merged'
        await api.landed?.(task.taskId, 'merged')
      }
      api.noteMergeRefusal(task.taskId, result.status === 'merged' ? undefined : result.refusal)
      await api.persist()
      return result
    })
    task.mergePhase = merged.status === 'merged' ? 'done' : 'failed'
    const { refusal } = merged
    api.cards.show(task.sessionId, {
      ...card,
      ...(refusal?.kind === 'changed' && {
        teamMerge: { ...card.teamMerge, changedDuringLanding: merged.conflicts },
      }),
      status: 'completed',
      teamDecision: (refusal && mergeRefusalWords(refusal)) ?? chosen,
    })
    return api.answer(
      {
        task_id: task.taskId,
        ...merged,
        ...(classified !== undefined &&
          classified.regenerate.length > 0 && { regenerate: classified.regenerate }),
      },
      merged.status === 'merged' ? UI_TEXT.teamWorkerMerged : UI_TEXT.teamMergeRework,
    )
  } catch (error: unknown) {
    task.mergePhase = 'failed'
    task.failure = api.describeError(error)
    api.noteMergeRefusal(task.taskId, undefined)
    if (task.outcome !== undefined)
      api.cards.show(task.sessionId, {
        ...mergeCard(task, task.outcome),
        status: 'completed',
        teamDecision: task.failure,
      })
    // The refusal carries the described (redacted) cause itself, the same
    // words the card and the task record keep.
    return api.refusal(api.describeError(error))
  } finally {
    if (cancel !== undefined) context.signal.removeEventListener('abort', cancel)
    task.awaiting = undefined
    task.mergeReady?.()
    api.changed()
  }
}
