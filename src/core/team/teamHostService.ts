// The team host service (M96 lane X, C-M96-3, PLAN.md D75): one service per
// window and workspace that every surface binds to. The Model API host takes
// its seams (`TeamHostSeams`); the VS Code chat panel takes its tree and its
// actions; M96b's ACP agent, headless runs and the other editors' panels bind
// to the same interface over their own ports. No `vscode` here: every editor
// supplies the ports below, and nothing in this file runs on its own.
//
// Types only: the implementation (`createTeamHostService`, teamHost.ts) loads
// with the team bundle (dist/team.js), and only for a workspace that stores a
// team. A workspace without one never loads it (acceptance 1 and 47).

import type { UsdAmount } from '../../shared/usd'
import type { TeamWorkerConfirmation } from '../../shared/paid'
import type {
  TeamAgentRef,
  TeamAttempt,
  TeamPoolEntry,
  TeamReport,
  TeamRoleConfig,
  TeamSharedFile,
  TeamSnapshot,
  TeamUsage,
} from '../../shared/team'
import type { TeamCapacityPort } from './scheduler/slots'
import type { TeamSchedulingFactory, TeamSchedulingPort } from './teamScheduling'
import type { TeamTreeData } from '../../shared/teamView'
import type {
  TeamDecisionSource,
  TeamRosterLive,
  TeamStableRole,
  TeamToolContext,
  TeamToolRunner,
} from './teamSeams'
import type { PlaybookWhyNote } from '../../shared/playbook'
import type { UsageRecord } from '../../shared/usageJournal'
import type {
  CoveredTreeReceipt,
  ExcludedBranch,
  MergeShareSlice,
  NotTakenRecord,
  ReleaseCandidate,
} from '../orchestration/playbook/releaseLoops'
import type { BoardSubmission } from './scheduler/board'
import type { TeamPlaybookStart } from './teamPlaybookBoard'

/**
What a conversation engine takes from the service: the Model API host
today (`ModelApiHostDeps`' `team*` fields, PLAN.md M96 lane T), the ACP
engine and headless `exec` in M96b. Each is read when it is needed and
never probes: the decision reads the latest probe results already known.
*/
export interface TeamHostSeams {
  /** The conversation passes its own model: the orchestrator it compares entries with. */
  readonly teamDecisionSource: (orchestratorModelId?: string) => TeamDecisionSource | undefined
  readonly teamRosterData: () =>
    { readonly stable: readonly TeamStableRole[]; readonly live?: TeamRosterLive } | undefined
  readonly teamRunner: TeamToolRunner
  readonly isTeamInPlaceActive: () => boolean
}

/** The "waiting for you" card's four answers (D75's `ask` policy). */
export type TeamWaitingChoice = 'queue' | 'self' | 'raise' | 'cancel'

/** The merge card's two answers. */
export type TeamMergeDecision = 'merge' | 'discard' | 'undo'

/**
The service every surface binds to. The tree is the Agent map's live view
(undefined while the workspace is single-model: today's map, acceptance
47); the actions are the tree's and the cards' buttons, the same from any
editor. A refused action throws an `Error` whose message is the user's
sentence; the surface shows it.
*/
export interface TeamHostService extends TeamHostSeams {
  /** The window scheduler (M96c), when the host supplies its factory. */
  readonly scheduler?: TeamSchedulingPort | undefined
  /**
  Admit one scheduled fire as a task on the window scheduler's board
  (C-M115-8): the same record/persist/submit path `delegate` takes,
  authorized by the schedule's paid consent and cap, never the popup.
  Refuses honestly without a scheduler, a team, the role, consent, a
  quote or cap room; resubmission with the same board key adopts the
  task instead of duplicating it.
  */
  readonly delegateScheduled: (input: ScheduledBoardTaskInput) => Promise<ScheduledBoardTaskOutcome>
  readonly landingPaused: () => boolean
  readonly setLandingPaused: (isPaused: boolean) => Promise<void>
  /** The last landing refusal for a task in review, if its merge was refused. */
  readonly mergeRefusal?: ((taskId: string) => TeamMergeRefusal | undefined) | undefined
  /** The merges port's open landings and their Recover, for the Traffic view. */
  readonly openLandings?: TeamMergePort['openLandings']
  readonly recoverLandings?: TeamMergePort['recoverLandings']
  /** The ordered merge queue (review waits for landing, head first). */
  readonly mergeQueue?: (() => readonly TeamMergeQueueRow[]) | undefined
  /** The recorded merge-queue transitions backing depth and time-to-merge. */
  readonly mergeEvents?: (() => readonly TeamMergeQueueEvent[]) | undefined
  /** Explicit not-taken records for release candidates refused before landing (D266). */
  readonly notTaken?: (() => readonly NotTakenRecord[]) | undefined
  /** Ordered release candidates, disjoint merge-share slices and not-taken records (D266). */
  readonly releasePlan?:
    | (() => {
        readonly ordered: readonly ReleaseCandidate[]
        readonly held: readonly ReleaseCandidate[]
        readonly shares: readonly MergeShareSlice[]
        readonly notTaken: readonly NotTakenRecord[]
      })
    | undefined
  /** The Agent map's tree, or undefined when the workspace runs no team. */
  readonly tree: () => TeamTreeData | undefined
  /** Called after every change the tree shows; returns the unsubscribe. */
  readonly onTreeChange: (listener: (tree: TeamTreeData | undefined) => void) => () => void
  /** Stops one task and its process tree (acceptance 13's `cancel`, from the tree). */
  readonly stopTask: (taskId: string) => Promise<void>
  /**
  Moves a waiting task to another role (M120 lane P's Move to…, from the
  tree). A running task refuses: stop and capture it first. The handoff
  chain links the move with the `user` trigger.
  */
  readonly moveTask: (taskId: string, roleId: string) => Promise<void>
  /** Stops every running and queued task; returns how many stopped. */
  readonly stopAllTasks: () => Promise<number>
  /** Removes landed or discarded tasks' agent branches; returns how many went. */
  readonly cleanupAgentBranches: (taskId?: string) => Promise<number>
  /** Answers a "waiting for you" card. */
  readonly answerWaiting: (waitingId: string, choice: TeamWaitingChoice) => Promise<void>
  /** Answers a merge card, or merges or discards a finished task from the tree. */
  readonly decideMerge: (taskId: string, decision: TeamMergeDecision) => Promise<void>
  /** A finished task's branch against its base, as a unified diff (the tree's Review diff). */
  readonly taskDiff: (taskId: string) => Promise<string>
  /**
  The same change as whole files, where the merge port can read them
  (RLF-ACPTEAM: ACP's `diff` content is whole-file). Absent where the port
  has no such read; a surface then falls back to `taskDiff`.
  */
  readonly taskDiffFiles?: ((taskId: string) => Promise<readonly TeamDiffFile[]>) | undefined
  /**
  Stops one conversation's running and queued tasks, and drops a merge
  that is still waiting plus any copy that conversation still holds.
  Returns how many stopped (an ACP session's cancel, close and shutdown).
  */
  readonly stopSessionTasks?: ((sessionId: string) => Promise<number>) | undefined
  /**
  A finished task's report (RLF-ACPTEAM: a task's ACP tool call carries its
  report as content, which the tree does not). Undefined while the task
  has no outcome yet or is unknown.
  */
  readonly taskReport?: ((taskId: string) => TeamReport | undefined) | undefined
  /**
  The conversation that delegated the task. Undefined when the task is
  unknown. An ACP surface uses it so one session cannot read another's.
  */
  readonly taskSession?: ((taskId: string) => string | undefined) | undefined
  /** Clears one entry's meters; the ledger keeps the record (acceptance 11). */
  readonly resetEntry: (entryId: string) => Promise<void>
  /**
  The declared setup probes: each distinct custom entry is checked once for
  its model observably loaded. Called when a surface that shows the team
  opens, never on a conversation's path (acceptance 47's zero traffic).
  */
  readonly probeEntries: () => Promise<void>
  /** Re-reads the stored team after the Roles section (lane U1) saves it. */
  readonly reload: () => void
  /** Stops every task and releases every port. */
  /** Run-owned storage waits for each worker's final durable handoff before removal. */
  readonly dispose: (options?: { readonly waitForWorkers: boolean }) => Promise<void>
}

// --- Ports: what each editor supplies ---

/** The workspace's state, where the team is stored (D75: not in settings). */
export interface TeamStatePort {
  get(key: string): unknown
  update(key: string, value: unknown): Promise<void>
}

/** The machine-scoped settings that run or bill (D15), read at each use. */
export interface TeamSettingsPort {
  /** `museSpark.team`: off, no team loads anywhere. */
  readonly isTeamOn: () => boolean
  /** `museSpark.modelApiTeamWorkers`: the paid feature `teamWorkers`. */
  readonly isTeamWorkersOn: () => boolean
  /**
  D261, `museSpark.refusalFallback` (or `exec --refusal-fallback`): a refused
  task, or a solo chat's refused turn, moves to its role's next candidate. Absent or false: the refusal
  ends the task, as before. Asked of the conversation that owns the work: an ACP
  session sets its own.
  */
  readonly isRefusalFallbackOn?: (sessionId: string) => boolean
  /** No person can answer a question here (`exec`): a move D48 would ask about stops instead. */
  readonly isUnattended?: () => boolean
  /** `museSpark.teamMaxWorkers`: workers at once in this window. */
  readonly maxWorkers: () => number
  /** The workspace's scheduler settings (M96c): the integration flow, stall policy and shared files. */
  readonly scheduler?:
    | (() => {
        readonly integrationFlow: 'full' | 'reviewAutomatically' | 'manual'
        readonly onStall: 'reassign' | 'ask' | 'stop'
        readonly sharedFiles: readonly TeamSharedFile[]
      })
    | undefined
  /** Restricted Mode: an untrusted workspace starts no worker (acceptance 29). */
  readonly isTrusted: () => boolean
  /**
  `museSpark.hooksMaxStopContinuations` (M127, D121): the person's own Stop
  continuation bound, 0 (unlimited) unless set. Absent reads as unset.
  */
  readonly maxStopContinuations?: (() => number) | undefined
}

/** The orchestrator slot: the composer's picker unless the workspace overrides it. */
export interface TeamOrchestratorPort {
  readonly modelId: () => string
  /** The backend the orchestrator runs on, as the tree names it. */
  readonly backend: () => string
  /**
  What a pool's Default entry runs on: the slot's model on the slot's
  backend, or undefined where this editor runs no worker on it.
  */
  readonly defaultAgent?: ((orchestratorModelId: string) => TeamAgentRef | undefined) | undefined
  /**
  The conversation's wire approval mode now (`denyUnmatched` is Plan), or
  undefined when no open surface holds that conversation. A merge asked
  from the tree uses it as the model's `merge` uses its call context.
  */
  readonly approvalMode?: ((sessionId: string) => string | undefined) | undefined
}

/** Where a task's own copy is, written down before any work so recovery can remove it. */
export interface TeamTaskWorkspace {
  readonly folder: string
  readonly baseCommit: string
  readonly branch?: string | undefined
  readonly agentsRef?: string | undefined
}

/**
The service's hold on one running task, which the worker port calls at its
own boundaries. `admitRequest` runs before every model request and throws
the refusal (trust withdrawn, the paid switch off, a cap met, a stop); the
request is then not sent. `noteUsage` reports the task's usage so far after
each response; `noteWorkspace` records the copy as soon as it exists.
*/
export interface TeamTaskMeter {
  readonly noteSession?: (sessionId: string) => void
  readonly admitRequest: (hasReservation?: boolean) => void
  /** Maximum liability for one transport attempt, durably held before dispatch. */
  readonly reserveRequest: (maximum: TeamUsage) => Promise<number>
  /** Settlement belongs to this exact attempt; a final outcome closes even uncertain liability. */
  readonly settleRequest: (
    requestOrdinal: number,
    usage: TeamUsage,
    isFinal?: boolean,
  ) => Promise<void>
  readonly noteUsage: (usage: TeamUsage) => Promise<void>
  readonly noteWorkspace: (workspace: TeamTaskWorkspace | undefined) => Promise<void>
}

/** One task as the service hands it to the editor's worker port. */
export interface TeamTaskSpec {
  readonly taskId: string
  readonly role: TeamRoleConfig
  readonly entry: TeamPoolEntry & { readonly agent: TeamAgentRef }
  readonly brief: string
  /** Done-parent reports the brief must carry; undefined when independent. */
  readonly parentReports?: readonly { taskId: string; text: string }[] | undefined
  readonly files: readonly string[]
  /** The orchestrator's session, for the worker's own cards (D75). */
  readonly parentSessionId: string
  /** `continue`: the finished task this one reopens, on its own copy and branch. */
  readonly continueFrom?: TeamWorkerOutcome | undefined
  /** A review: the finished branch this read-only task reviews at its head. */
  readonly reviewOf?: TeamWorkerOutcome | undefined
  readonly meter: TeamTaskMeter
}

/** What a finished worker hands back. */
export interface TeamWorkerOutcome {
  readonly isCeilingReached?: boolean | undefined
  /** D261: the provider refused the worker's turn (its `refusal` stop). */
  readonly isRefused?: boolean | undefined
  readonly report: TeamReport
  readonly usage: TeamUsage
  /** `own-branch` only: the task branch, the base it started from and its head. */
  readonly branch?: string | undefined
  readonly baseCommit?: string | undefined
  readonly head?: string | undefined
  /** Files the branch changed against its base; empty when nothing changed. */
  readonly changedFiles?: readonly string[] | undefined
  /** `own-branch` only: the task's own copy and the extension's ref in the user's repository. */
  readonly folder?: string | undefined
  readonly agentsRef?: string | undefined
}

/**
Starts workers (lanes W and I): the working copy, the worker on its agent,
the end-of-task commit. `canRun` answers without any traffic whether this
editor has a worker for the agent's kind at all; an agent it cannot run is
unavailable, never a silent fallback.
*/
export interface TeamWorkerPort {
  readonly rates?: ((agent: TeamAgentRef) => TeamWorkerConfirmation['rates']) | undefined
  readonly canRun: (agent: TeamAgentRef) => boolean
  /** The declared setup probe: the agent's model observably loaded. */
  readonly probe: (agent: TeamAgentRef) => Promise<boolean>
  /** File-only engine loop, or OS containment: absence retains the slot. */
  readonly retirement?: ((taskId: string) => TeamAttempt['retirement']) | undefined
  readonly run: (spec: TeamTaskSpec, signal: AbortSignal) => Promise<TeamWorkerOutcome>
  /** A rate or usage limit marked the agent until its time (acceptance 8); absent marks nothing. */
  readonly isLimited?: ((agent: TeamAgentRef) => boolean) | undefined
  /**
  D261: the service a provider record was added from, so a refused turn
  never moves to another account of the same provider. Absent or unknown:
  the record is its own provider.
  */
  readonly providerService?: ((record: string) => string | undefined) | undefined
}

/**
A card in the orchestrator's transcript (M96 lane U2's cards): the
"waiting for you" card and the merge card, then the same item again with
the user's answer in `teamDecision`. Shown only on the surface whose
conversation is `sessionId`.
*/
export type TeamCardItem =
  | {
      readonly itemId: string
      readonly kind: 'teamSwitch'
      readonly status: 'completed'
      readonly teamSwitch: {
        readonly roleId: string
        readonly fromEntry: string
        readonly toEntry: string
        readonly reason: string
      }
    }
  | {
      readonly itemId: string
      readonly kind: 'teamWaiting'
      readonly status: 'inProgress' | 'completed'
      readonly teamWaiting: {
        readonly waitingId: string
        readonly roleId: string
        readonly brief?: string | undefined
        readonly reasonText?: string | undefined
      }
      readonly teamDecision?: string | undefined
    }
  | {
      readonly itemId: string
      readonly kind: 'teamMerge'
      readonly status: 'inProgress' | 'completed'
      readonly teamMerge: {
        readonly taskId: string
        readonly roleId: string
        readonly brief: string
        readonly branch: string
        readonly changedDuringLanding?: readonly string[] | undefined
        readonly filesChanged?: number | undefined
        readonly affectedFiles?: readonly string[] | undefined
        readonly protectedPaths?: readonly string[] | undefined
        readonly review: 'reviewed' | 'same-model' | 'not-reviewed'
        readonly reviewVerdict?: string | undefined
        readonly reviewerFindings?: readonly string[] | undefined
      }
      readonly teamDecision?: string | undefined
    }

/** Where the cards go: the editor's chat surface for that conversation. */
export interface TeamCardPort {
  readonly show: (sessionId: string, item: TeamCardItem) => void
}

/** One file a merge would touch, as the merge card lists it (the planner's words). */
export interface TeamMergePlanFile {
  readonly path: string
  readonly change: 'added' | 'deleted' | 'modified'
  readonly isBinary: boolean
  readonly isProtected: boolean
  readonly outsideWritePaths: boolean
}

/** What a merge did, in the words the model and the user read. */
export interface TeamMergeOutcome {
  readonly status: 'merged' | 'rework'
  readonly written: readonly string[]
  readonly conflicts: readonly string[]
  readonly refusal?: TeamMergeRefusal | undefined
}
/** A landing refusal keeps its reason: stale, busy, denied and branched travel as
themselves, with the holder or the deferred branch where there is one. A stale
refusal offers the rebuild action and a busy one the recheck action; both run by
landing again. `changed` is a batch something else touched while it landed: `paths`
names what, `landingId` is what Undo Merge puts back. `held` is a file the system
would not let go, with everything already put back. `checks` is a check that failed
on the merged result, with nothing written. */
export interface TeamMergeRefusal {
  readonly kind: 'stale' | 'busy' | 'denied' | 'branched' | 'changed' | 'held' | 'checks'
  readonly holder?: unknown
  readonly branch?: string | undefined
  readonly action?: 'rebuild' | 'recheck' | undefined
  readonly paths?: readonly string[] | undefined
  readonly landingId?: string | undefined
  /** The check that failed. */
  readonly check?: string | undefined
}

/** An open landing a window left behind, as the Traffic view's recovery row shows it. */
export interface TeamOpenLanding {
  readonly id: string
  readonly windowInstanceId: string
  readonly paths: readonly string[]
  /** Git's lock while it stands: the person removes it, and only then can Recover run. */
  readonly lockPath?: string | undefined
}

/** What Undo Merge did: `kept` names the files that changed after the landing. */
export interface TeamLandingUndo {
  readonly status: 'undone' | 'busy' | 'denied'
  readonly kept: readonly string[]
}
/** One recorded merge-queue transition. The queue is the ordered wait between
review and landing; depth and time-to-merge are computed from this log. */
export interface TeamMergeQueueEvent {
  readonly kind: 'enqueued' | 'landed' | 'returned' | 'withdrawn'
  readonly taskId: string
  readonly at: number
  readonly reason?: string | undefined
}
/** One ordered merge-queue row: the task and its 1-based queue position. */
export interface TeamMergeQueueRow {
  readonly taskId: string
  readonly position: number
}

/** Lane I's integration: the three-way merge into the working tree, and discard. */
export interface TeamMergePort {
  readonly merge: (
    task: {
      readonly taskId: string
      readonly role: TeamRoleConfig
      readonly outcome: TeamWorkerOutcome
    },
    signal: AbortSignal,
    /** The user approved the protected paths the merge card listed. */
    options: { readonly allowProtected: boolean },
  ) => Promise<TeamMergeOutcome>
  /**
  What the merge would do, without writing (the merge planner binding):
  the files, which are binary, which need the protected-path approval and
  which fall outside `write-paths`. Throws for unsafe paths, link escapes
  and ref breaches, before any card is shown.
  */
  readonly plan: (task: {
    readonly taskId: string
    readonly role: TeamRoleConfig
    readonly outcome: TeamWorkerOutcome
  }) => Promise<readonly TeamMergePlanFile[]>
  readonly discard: (task: {
    readonly taskId: string
    readonly role: TeamRoleConfig
    readonly outcome: TeamWorkerOutcome | undefined
  }) => Promise<void>
  /** The task branch against its base, as a unified diff (Review diff). */
  readonly diff: (outcome: TeamWorkerOutcome) => Promise<string>
  /**
  The same change as whole files (RLF-ACPTEAM): each changed file's text at
  the base (`null` when the task added it) and at its head (empty when the
  task deleted it), so a surface whose diff shape is whole-file (ACP's
  `diff` content) shows the real change. Binary files carry no text.
  */
  readonly diffFiles?:
    ((outcome: TeamWorkerOutcome) => Promise<readonly TeamDiffFile[]>) | undefined
  /**
  Checks commit ancestry via `git merge-base --is-ancestor` (D266): returns
  true when `ancestorSha` is reachable from `descendantSha`, false otherwise.
  */
  readonly isAncestor?:
    ((ancestorSha: string, descendantSha: string) => Promise<boolean>) | undefined
  /** Puts back a landing that `changed` stopped, by M86's rule. */
  readonly undo?:
    | ((taskId: string, landingId: string, signal: AbortSignal) => Promise<TeamLandingUndo>)
    | undefined
  /** The open landings this repository's windows left, read fresh. */
  readonly openLandings?: (() => Promise<readonly TeamOpenLanding[]>) | undefined
  /**
  Settles them. `isConfirmed` is the person's Recover, which also takes over
  another window's record; without it this window's own recover, and another's
  only as the surface's `confirmTakeover` answers. Returns how many closed.
  */
  readonly recoverLandings?: ((isConfirmed: boolean) => Promise<number>) | undefined
}

/** One changed file as whole texts at the task's base and head. */
export interface TeamDiffFile {
  readonly path: string
  /** The file at the base, or `null` when the task added it. Empty for a binary file. */
  readonly oldText: string | null
  /** The file at the head; empty when the task deleted it or it is binary. */
  readonly newText: string
  readonly isBinary: boolean
}

/**
The team runner's playbook binding (M116, PLAN.md D218): the window's own
playbook starts and releases each task's round on its worker thread, where
the synchronous policy and its git reads run (on Windows inside the
worker's contained job), never on the extension host. The head is the
team's own governed git read of the dispatch base. Absent, the team runs
exactly as before.
*/
export interface TeamPlaybookPort {
  /**
  Start the task's round once every other admission passed, with the board
  facts read for this start. A refusal carries the policy's why-note, and a
  brief the policy cannot record (an unfilled template marker) says so; the
  task then does not start. Anything else thrown is the caller's.
  */
  readonly start: (
    start: TeamPlaybookStart,
  ) => Promise<
    | { readonly started: true }
    | { readonly refused: PlaybookWhyNote }
    | { readonly briefInvalid: true }
  >
  /** Release the task's round when the task ends; it is never completed here. */
  readonly release: (taskId: string) => Promise<void>
  /**
  The dispatch base: the orchestrator's HEAD for an in-place task, else
  the base commit the task's copy branches from, with the branch ref when
  the checkout has one. A refusal says so and the task does not start.
  */
  readonly head: (mode: BoardSubmission['workspaceMode']) => Promise<TeamPlaybookHead>
}

/** The dispatch base, or why it could not be read. */
export type TeamPlaybookHead =
  { readonly ref: string | undefined; readonly commit: string } | { readonly refused: string }

/** Paid use (rule 12): one D48 popup per `delegate` call that starts key tasks. */
export interface TeamPaidPort {
  readonly allowKeyTasks: (
    tasks: readonly TeamWorkerConfirmation[],
    dailyBudgetUsd: UsdAmount | undefined,
    context: TeamToolContext,
  ) => Promise<boolean>
}

/**
One scheduled fire's admission to the board (C-M115-8, M115): a task
under the role's charter, authorized by the schedule's own paid consent
and cap instead of the popup. An omitted roleId targets the team: the
stored team's first role.
*/
export interface ScheduledBoardTaskInput {
  readonly roleId?: string | undefined
  readonly brief: string
  /** The fire's idempotency key on the board; resubmission adopts the task. */
  readonly boardKey: string
  /** The parent session the board and ledger name; stable per schedule. */
  readonly parentSessionId: string
  readonly paidCapUsd: UsdAmount
  /** The schedule's paid consent covers this fire's key spend. */
  readonly paidConsented: boolean
}

/**
The admission's answer. A resubmitted fire adopts its task; when the
adopted task already finished, no task id comes back: the fire ran
before, and the team's ledger keeps the outcome.
*/
export type ScheduledBoardTaskOutcome =
  | { readonly admitted: true; readonly taskId: string | undefined; readonly roleId: string }
  | { readonly admitted: false; readonly reason: string }

/** Pre-run target facts inspected before dispatching a `real-use` task (M131, D266). */
export interface TeamRealUseTarget {
  readonly packedArtifact: string
  readonly workspaceClean: boolean
  readonly tier?: string | undefined
  readonly statedCallCap?: number | undefined
  readonly statedUsdCap?: UsdAmount | undefined
}

/** M102 real-use admission & post-run journal settlement port (M131, D266). */
export interface TeamRealUsePort {
  /** Reads M102 usage journal records (flushing pending writes first). */
  readonly readJournal: () => Promise<readonly UsageRecord[]>
  /** Inspects the packed-product artifact and target workspace cleanliness before dispatch. */
  readonly inspectTarget: (input: {
    readonly taskId: string
    readonly modelId: string
    readonly brief: string
  }) => Promise<TeamRealUseTarget>
  /** Verified billing tiers beyond Model API's built-in priced whitelist. */
  readonly knownTiers?: Readonly<Record<string, string>> | undefined
}

/** Host facts backing D266 release-loop enforcement in the orchestrator. */
export interface TeamReleaseLoopDeps {
  /** Excluded branches whose commits must never ride into a landing candidate. */
  readonly excludedBranches?: (() => readonly ExcludedBranch[]) | undefined
  /** Executed check receipts per covered tree for verify-the-verdict. */
  readonly coveredTrees?:
    | ((task: {
        readonly taskId: string
        readonly head: string
        readonly branch?: string | undefined
        readonly folder?: string | undefined
      }) => Promise<readonly CoveredTreeReceipt[]> | readonly CoveredTreeReceipt[])
    | undefined
  /** The person's patch-round ceiling (`PlaybookSettings.patchRoundsMax`, 0 = unlimited). */
  readonly patchRoundsMax?: (() => number) | undefined
}

/** Everything `createTeamHostService` takes. */
export interface TeamHostServiceDeps {
  readonly onStall?: ((taskId: string) => Promise<'reassign' | 'stop'>) | undefined
  readonly capacity?: TeamCapacityPort | undefined
  readonly createScheduler?: TeamSchedulingFactory | undefined
  readonly workspaceId?: string | undefined
  readonly windowInstanceId?: string | undefined
  readonly hooks?:
    | {
        readonly relativePath: (folder: string) => string | undefined
        readonly fire: (
          sessionId: string,
          event: 'TeamAgentSwitch' | 'SubagentStart' | 'SubagentStop' | 'TeammateIdle',
          fields: Readonly<Record<string, unknown>>,
          matcher: string,
          signal: AbortSignal | undefined,
        ) => Promise<{ readonly refusedReason?: string | undefined; readonly keepWorking: boolean }>
      }
    | undefined
  readonly state: TeamStatePort
  readonly settings: TeamSettingsPort
  readonly orchestrator: TeamOrchestratorPort
  readonly workers: TeamWorkerPort
  readonly merges: TeamMergePort
  readonly paid: TeamPaidPort
  readonly cards: TeamCardPort
  /** The team runner's playbook (D218); absent, dispatches run as before. */
  readonly playbook?: TeamPlaybookPort | undefined
  /** M131 real-use M102 journal & workspace cleanliness port (D266). */
  readonly realUse?: TeamRealUsePort | undefined
  /** M131 release-loop excluded ancestry, covered trees and patch-round bound (D266). */
  readonly release?: TeamReleaseLoopDeps | undefined
  readonly newId: () => string
  readonly now: () => number
  readonly log: {
    readonly info: (message: string) => void
    readonly warn: (message: string) => void
  }
}

/** @unwired M96 stored-team reader; undefined when none is stored or it does not parse. */
export type TeamSnapshotReader = (state: TeamStatePort) => TeamSnapshot | undefined
