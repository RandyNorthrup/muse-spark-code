// M96b headless policy loads only for --team, after exec preflight.
import { presetFromRead } from '../../host/team/providerPreset'
import { createHash, randomUUID } from 'node:crypto'
import { availableParallelism, tmpdir } from 'node:os'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import path from 'node:path'
import type {
  TeamHostSeams,
  TeamHostService,
  TeamStatePort,
  TeamTaskSpec,
  TeamWorkerOutcome,
} from '../../core/team/teamHostService'
import type { EngineTeamPortsDeps } from '../../host/team/teamEnginePorts'
import { teamBoardFile } from '../../core/team/teamBoardFile'
import type { TeamGit } from '../../core/team/teamGit'
import { isTeamGitError } from '../../core/team/teamGit'
import type { UsageRecord } from '../../shared/usageJournal'
import type { TeamToolResult } from '../../core/team/teamSeams'
import { isProtectedPath } from '../../core/protectedPaths'
import { redactSecrets } from '../../core/redact'
import { failureForLog } from '../../core/backends/musecode/logText'
import { teamSnapshotSchema } from '../../shared/team'
import { TEAM_WORKSPACE_KEYS, hasRunnableTeamEntry } from '../../shared/teamConversation'
import {
  EXEC_PROMPT_MAX_BYTES,
  EXEC_TEAM_GIT_OUTPUT_BYTES,
  EXEC_TEAM_LANDING_FOLDER,
  EXEC_TEAM_LANDING_FOLDER_MODE,
  EXEC_TEAM_RUN_PREFIX,
  EXEC_TEAM_BOARD_FILE,
  UI_TEXT,
} from '../../shared/constants'
import { fill, setUiText } from '../../shared/l10n/text'
import type { UiText } from '../../shared/l10n/en'
import type { UsdAmount } from '../../shared/usd'
import { readStoredTeamSnapshot } from '../teamSnapshotFile'
import type { CoreLogger } from '../../core/logging'
import {
  createHoldRef,
  currentOwner,
  holdRefFor,
  isGitTimeout,
  preserveFailedMerge,
  predictedAgentsRef,
  pruneCleanupRef,
  recordCleanupOwner,
  recordCleanupRef,
  recordHoldRef,
  releaseHoldRef,
  removeStaleCleanupRefs,
  scanConflictMarkers,
  sweepStaleTeamRuns,
} from './execTeamRecovery'

export interface ExecTeamDeps {
  readonly dataFolder: string
  readonly cwd: string
  readonly platform: NodeJS.Platform
  readonly provider: string | undefined
  readonly defaultPays: 'key' | 'local'
  readonly budgetUsd: UsdAmount
  /** D261: `--refusal-fallback`; a refused task moves to its role's next candidate. */
  readonly refusalFallback: boolean
  /**
  D262: the providers file. Its presets name the service each record was
  added from, read as the window reads them, so a refused task never moves
  to another account of the same provider.
  */
  readonly providersFile: string
  readonly signal: AbortSignal
  readonly now: () => number
  readonly log: CoreLogger
  readonly readFile: (file: string, maxBytes: number, signal: AbortSignal) => Promise<Uint8Array>
  readonly listModels: () => Promise<readonly string[]>
  readonly startWorker: EngineTeamPortsDeps['startWorker']
  readonly onWritten: (files: readonly string[]) => void
  readonly secretLiterals: () => readonly string[]
  readonly lowerWorkerCap: (capUsd: UsdAmount) => void
  /** M131 real-use M102 journal reader and packed artifact label, when running headless. */
  readonly realUse?:
    | {
        readonly readJournal: () => Promise<readonly UsageRecord[]>
        readonly packedArtifact: string
      }
    | undefined
}

export interface ExecTeam extends TeamHostSeams {
  /** Called after exec has resolved/validated its selected provider and model. */
  readonly prepare: (model: string) => Promise<void>
  readonly close: () => Promise<void>
}

/** Where this repository's team landings are journalled, private to the person. */
async function landingStorage(deps: Pick<ExecTeamDeps, 'cwd' | 'providersFile'>): Promise<string> {
  const key = createHash('sha256')
    .update(await realpath(deps.cwd))
    .digest('hex')
  const folder = path.join(path.dirname(deps.providersFile), EXEC_TEAM_LANDING_FOLDER, key)
  await mkdir(folder, { recursive: true, mode: EXEC_TEAM_LANDING_FOLDER_MODE })
  return folder
}

function unavailable(tool: string): TeamToolResult {
  const reason = fill(UI_TEXT.teamRunnerUnavailable, { tool })
  return { output: `Error: ${reason}`, visibleOutput: reason }
}

/**
RVCM96B2 P2-6: which hold a merge takes, if any. The card's denial wins;
otherwise any protected file (Windows spellings normalized, so a path
POSIX git reports with backslashes still holds) takes the protected
hold. Exported for tests: POSIX workers cannot produce a backslash
spelling (the tool fence refuses protected writes first, on every
platform), so only a unit test reaches the normalization branch here.
*/
export function needsMergeHold(
  denied: 'protected' | 'review' | undefined,
  changedFiles: readonly string[],
): 'protected' | 'review' | undefined {
  if (denied === 'review') return 'review'
  if (denied === 'protected') return 'protected'
  return changedFiles.some((name) => isProtectedPath(name.replaceAll('\\', '/')))
    ? 'protected'
    : undefined
}

/** The translated hold report for a kept branch: where, why, and how to end it. */
export function heldMergeError(kind: 'protected' | 'review', ref: string): Error {
  return new Error(
    fill(kind === 'review' ? UI_TEXT.execTeamMergeHeldReview : UI_TEXT.execTeamMergeHeldProtected, {
      ref,
    }),
  )
}

/**
A refused tool call carries the tool's bounded output, never a raw dump.
Falls back to the technical fallback (a ref or file name) when the tool
said nothing, so no new prose is needed.
*/
function gitFailureDetail(error: unknown, fallback: string): string {
  // Our own bounded-wait timeout carries no tool output: fall back to the
  // technical name instead of leaking the timeout's English text.
  if (isGitTimeout(error)) return fallback
  if (
    typeof error === 'object' &&
    error !== null &&
    'stderr' in error &&
    typeof error.stderr === 'string' &&
    error.stderr.trim() !== ''
  )
    return error.stderr.trim().slice(0, EXEC_TEAM_GIT_OUTPUT_BYTES)
  return error instanceof Error && error.message !== ''
    ? error.message.slice(0, EXEC_TEAM_GIT_OUTPUT_BYTES)
    : fallback
}

export async function createExecTeam(
  deps: ExecTeamDeps,
  table: UiText,
  locale: string,
): Promise<ExecTeam> {
  setUiText(table, locale)
  deps.signal.throwIfAborted()
  // D262: the providers file's presets, read once for the run with the
  // product's own reader. A missing file leaves every record its own provider;
  // one that cannot be read keeps the account rule (providerPreset.ts).
  const { providersFile } = await import('../../host/backend/providersEntry')
  const providersRead = await providersFile.readProvidersFile(deps.providersFile, async (file) =>
    new TextDecoder('utf-8', { fatal: true }).decode(
      await deps.readFile(file, EXEC_PROMPT_MAX_BYTES, deps.signal),
    ),
  )
  const presetOf = (record: string): string | undefined => presetFromRead(providersRead, record)
  const stateData: Record<string, unknown> = {}
  let requiredReviews: ReadonlySet<string> = new Set()
  const stored = await readStoredTeamSnapshot({
    dataFolder: deps.dataFolder,
    cwd: deps.cwd,
    platform: deps.platform,
    signal: deps.signal,
    readFile: deps.readFile,
    budgetUsd: deps.budgetUsd,
    onLoweredBudget: (cap) => {
      deps.lowerWorkerCap(cap)
    },
    onRequireReviews: (roles) => {
      requiredReviews = new Set(roles)
    },
  })
  if (stored !== undefined) {
    stateData[TEAM_WORKSPACE_KEYS.team] = {
      ...stored.snapshot,
      ...(stored.template !== undefined && { template: stored.template }),
    }
  }
  let service: TeamHostService | undefined
  let folder: string | undefined
  let modelId = ''
  let isClosed = false
  const board = teamBoardFile(() => {
    if (folder === undefined) throw new Error(UI_TEXT.execIncomplete)
    return path.join(folder, EXEC_TEAM_BOARD_FILE)
  })
  let landing = Promise.resolve()
  const assertOpen = (): void => {
    deps.signal.throwIfAborted()
    if (isClosed) throw new Error(UI_TEXT.execIncomplete)
  }
  const initializing = new Set<Promise<unknown>>()
  const running = new Set<Promise<unknown>>()
  const answers = new Set<Promise<unknown>>()
  const copies = new Map<
    string,
    { taskId: string; role: TeamTaskSpec['role']; outcome: TeamWorkerOutcome }
  >()
  // RVCM96B2 P2-6: merges the merge card denies are held, never discarded.
  const deniedMerges = new Map<string, 'protected' | 'review'>()
  // Finding 5: a failed merge whose branch could not be held keeps its work
  // in the run folder, so close must not remove the folder.
  let hasKeptWork = false
  let discardCopies: (() => Promise<void>) | undefined
  // The run's git handle for close-time reconciliation (set in prepare).
  let teamGit: TeamGit | undefined
  const state: TeamStatePort = {
    get: (key) => stateData[key],
    update: (key, value) => {
      stateData[key] = value
      return board.write(redactSecrets(JSON.stringify(stateData), deps.secretLiterals()))
    },
  }
  const track = <T>(pending: Promise<T>, set: Set<Promise<unknown>>): Promise<T> => {
    set.add(pending)
    void (async () => {
      try {
        await pending
      } catch {
        // The returning caller owns this failure; the observer only retires its tracking.
      } finally {
        set.delete(pending)
      }
    })()
    return pending
  }
  const close = async (): Promise<void> => {
    if (isClosed) return
    isClosed = true
    await Promise.allSettled(initializing)
    try {
      await service?.dispose({ waitForWorkers: true })
    } finally {
      await Promise.allSettled([...running, ...answers])
      try {
        await board.settled()
      } finally {
        try {
          await discardCopies?.()
        } catch (error: unknown) {
          deps.log.warn(failureForLog(error))
        } finally {
          // RVCM96B2 P2-4: a normal end removes and clears the record.
          // Reconcile first (discards prune as they go; this catches what
          // they missed), then remove the folder with its ledger. Held
          // branches are never touched. A failed reconcile keeps the
          // folder and its ledger for the next run's sweep (RVCM96B2D
          // P2-8): a failed read or delete is recorded and retried, never
          // treated as absent.
          let isReconciled = true
          if (folder !== undefined && teamGit !== undefined) {
            try {
              await removeStaleCleanupRefs({
                git: teamGit,
                folder,
                onError: (error) => {
                  deps.log.warn(failureForLog(error))
                },
              })
            } catch (error: unknown) {
              deps.log.warn(failureForLog(error))
              isReconciled = false
            }
          }
          if (folder !== undefined && isReconciled && !hasKeptWork) {
            try {
              await rm(folder, { recursive: true, force: true })
            } catch (error: unknown) {
              deps.log.warn(failureForLog(error))
            }
          }
        }
      }
    }
  }
  return {
    teamDecisionSource: (model) => service?.teamDecisionSource(model),
    teamRosterData: () => service?.teamRosterData(),
    isTeamInPlaceActive: () => false,
    teamRunner: {
      preview: async (args, context) =>
        (await service?.teamRunner.preview(args, context)) ?? unavailable('delegate'),
      delegate: async (args, context) =>
        (await service?.teamRunner.delegate(args, context)) ?? unavailable('delegate'),
      collect: async (args, context) =>
        (await service?.teamRunner.collect(args, context)) ?? unavailable('collect'),
      cancel: async (args, context) =>
        (await service?.teamRunner.cancel(args, context)) ?? unavailable('cancel'),
      merge: async (args, context) =>
        (await service?.teamRunner.merge(args, context)) ?? unavailable('merge'),
      reschedule: async (args, context) =>
        (await service?.teamRunner.reschedule(args, context)) ?? unavailable('reschedule'),
    },
    prepare: (model) =>
      track(
        (async () => {
          assertOpen()
          modelId = model
          const config = teamSnapshotSchema.safeParse(stateData[TEAM_WORKSPACE_KEYS.team])
          if (config.success)
            for (const role of config.data.roles)
              for (const entry of role.pool) {
                const agent = entry.agent
                if (
                  agent !== undefined &&
                  (agent.kind !== 'engine' || agent.pays === 'subscription')
                )
                  deps.log.warn(
                    fill(UI_TEXT.execTeamWorkerUnsupported, {
                      kind: agent.kind === 'engine' ? agent.pays : agent.kind,
                    }),
                  )
              }
          if (service !== undefined) return
          // D227: an explicit `--team` without a second runnable engine
          // model refuses in words; it never runs on silently as single-model.
          if (
            !hasRunnableTeamEntry(state, {
              orchestratorModelId: modelId,
              isTeamWorkersOn: true,
              canRunKind: (kind) => kind === 'engine',
              canRunAgent: (agent) => agent.kind === 'engine' && agent.pays !== 'subscription',
            })
          )
            throw new Error(UI_TEXT.teamNeedsSecondModel)
          const {
            createTeamHostService,
            teamProgramFreeGit,
            setUiText: install,
          } = await import('../../host/team/teamHostEntry')
          install(table, locale)
          // The governed git runner rides the first-use worker-operations
          // chunk (dist/teamWorkerOps.js), as the editor's team host loads it.
          const { processTeamGit } = await import('../../core/team/workers/workerOpsEntry')
          const runGit = teamProgramFreeGit(processTeamGit(deps.platform))
          teamGit = runGit
          // RVCM96B2 P2-4: a later run sweeps exactly what dead runs left
          // (folders and owned refs their ledgers name); never fail the run.
          try {
            await sweepStaleTeamRuns({ git: runGit })
          } catch (error: unknown) {
            deps.log.warn(failureForLog(error))
          }
          folder = await mkdtemp(path.join(tmpdir(), EXEC_TEAM_RUN_PREFIX))
          try {
            await recordCleanupOwner(folder, currentOwner())
          } catch (error: unknown) {
            // Fail closed: without the owner record a dead run's folder is
            // unsweepable, so remove the empty folder and refuse the run.
            await rm(folder, { recursive: true, force: true })
            throw error
          }
          // The engine ports ride dist/teamEngine.js, the chunk the editor's
          // team host loads on first use, so dist/teamHost.js stays engine-free.
          const { engineTeamPorts } = await import('../../host/team/teamEngineEntry')
          const ports = engineTeamPorts(table, locale, {
            repositoryRoot: () => deps.cwd,
            storageRoot: folder,
            platform: deps.platform,
            isTrusted: () => !isClosed && !deps.signal.aborted,
            listModels: deps.listModels,
            startWorker: deps.startWorker,
            providerService: presetOf,
            now: deps.now,
            log: deps.log,
            // A run's folder goes with the run, so what could be left half landed is journalled
            // beside the person's own data, one folder per repository. No one can be asked
            // here: a record whose lock the person removed is settled by the next run.
            landing: {
              storage: await landingStorage(deps),
              confirmTakeover: () => Promise.resolve(true),
            },
          })
          try {
            await ports.merges.recoverLandings?.(false)
          } catch (error: unknown) {
            deps.log.warn(failureForLog(error))
          }
          discardCopies = async () => {
            // Every copy gets its discard: one failure must not spare the
            // rest (the close-time reconcile removes what this misses).
            await Promise.allSettled(
              Array.from(copies.values(), (task) => ports.merges.discard(task)),
            )
            copies.clear()
          }
          service = createTeamHostService({
            state,
            settings: {
              isTeamOn: () => !isClosed,
              isTeamWorkersOn: () => !isClosed,
              isRefusalFallbackOn: () => deps.refusalFallback,
              // D261: nobody can answer a paid question in a headless run.
              isUnattended: () => true,
              isTrusted: () => !isClosed && !deps.signal.aborted,
              // D121: no ceiling of ours. The machine's own parallelism bounds
              // how many workers start at once; the provider's limits and
              // live throttling bound each entry below it (teamCeilings).
              maxWorkers: () => availableParallelism(),
            },
            orchestrator: {
              modelId: () => modelId,
              backend: () => 'modelApi',
              approvalMode: () => 'promptUnmatched',
              defaultAgent: (model) => ({
                kind: 'engine',
                agentId: 'default',
                model,
                ...(deps.provider !== undefined && { provider: deps.provider }),
                pays: deps.defaultPays,
              }),
            },
            workers: {
              ...ports.workers,
              canRun: (agent) => agent.kind === 'engine' && agent.pays !== 'subscription',
              run: (spec, signal) =>
                track(
                  (async () => {
                    // RVCM96B2 P2-4: record the owned ref BEFORE the worker
                    // starts, so a later run sweeps it when this one dies.
                    // A failed record fails the worker, never an orphan.
                    if (
                      folder !== undefined &&
                      spec.reviewOf === undefined &&
                      spec.continueFrom?.folder === undefined
                    ) {
                      const ref = predictedAgentsRef(spec.role.role, spec.taskId)
                      if (ref !== undefined) {
                        await recordCleanupRef(folder, {
                          repo: deps.cwd,
                          role: spec.role.role,
                          taskId: spec.taskId,
                          ref,
                        })
                      }
                    }
                    const outcome = await ports.workers.run(spec, signal)
                    if (outcome.folder !== undefined)
                      copies.set(spec.taskId, { taskId: spec.taskId, role: spec.role, outcome })
                    return outcome
                  })(),
                  running,
                ),
            },
            merges: {
              ...ports.merges,
              discard: async (task) => {
                await ports.merges.discard(task)
                copies.delete(task.taskId)
                // RVCM96B2 P2-4: the run itself removed the ref; clear the record.
                if (folder !== undefined && task.outcome?.agentsRef !== undefined) {
                  try {
                    await pruneCleanupRef(folder, deps.cwd, task.outcome.agentsRef)
                  } catch (error: unknown) {
                    deps.log.warn(failureForLog(error))
                  }
                }
              },
              merge: async (task, signal) => {
                const previous = landing
                let release: (() => void) | undefined
                // eslint-disable-next-line unicorn/prefer-promise-with-resolvers -- Shared host typechecks target ES2023/Node 20, which lacks withResolvers (PLAN.md section 8); the executor installs this release synchronously.
                landing = new Promise<void>((resolve) => {
                  release = resolve
                })
                try {
                  await previous
                  signal.throwIfAborted()
                  // RVCM96B2 P2-6: a denied merge never destroys the finished
                  // branch: hold its head, record the hold, and tell the
                  // model where it is, why, and how to retry or discard.
                  const outcome = task.outcome
                  const outcomeFolder = outcome.folder
                  const outcomeHead = outcome.head
                  if (outcomeFolder === undefined || outcomeHead === undefined)
                    throw new Error(UI_TEXT.teamTaskUnknown)
                  // Finding 5: every merge failure preserves the finished
                  // branch first (a hold ref, or in place when no hold can
                  // be created), then refuses naming where the work is.
                  const failPreserved = async (detail: string, cause?: unknown): Promise<Error> => {
                    let preservation: Awaited<ReturnType<typeof preserveFailedMerge>>
                    try {
                      preservation = await preserveFailedMerge({
                        git: runGit,
                        repo: deps.cwd,
                        runFolder: folder,
                        copyFolder: outcomeFolder,
                        role: task.role.role,
                        taskId: task.taskId,
                        head: outcomeHead,
                      })
                    } catch (error: unknown) {
                      deps.log.warn(failureForLog(error))
                      preservation = { kind: 'kept' }
                    }
                    const options = cause === undefined ? undefined : { cause }
                    if (preservation.kind === 'held')
                      return new Error(
                        fill(UI_TEXT.execTeamMergeFailedHeld, { ref: preservation.ref, detail }),
                        options,
                      )
                    hasKeptWork = true
                    copies.delete(task.taskId)
                    return new Error(
                      fill(UI_TEXT.execTeamMergeFailedKept, { folder: outcomeFolder, detail }),
                      options,
                    )
                  }
                  const hold = needsMergeHold(
                    deniedMerges.get(task.taskId),
                    outcome.changedFiles ?? [],
                  )
                  if (hold !== undefined) {
                    // Pre-creation tombstone (P2-11): record the hold's name
                    // before the fetch creates it.
                    const ref = holdRefFor(task.role.role, task.taskId)
                    if (folder !== undefined) {
                      try {
                        await recordHoldRef(folder, {
                          repo: deps.cwd,
                          role: task.role.role,
                          taskId: task.taskId,
                          ref,
                        })
                      } catch (error: unknown) {
                        deps.log.warn(failureForLog(error))
                      }
                    }
                    try {
                      await createHoldRef(
                        runGit,
                        deps.cwd,
                        outcomeFolder,
                        task.role.role,
                        task.taskId,
                        outcomeHead,
                      )
                    } catch (error: unknown) {
                      deps.log.warn(failureForLog(error))
                      const preserved = await failPreserved(
                        gitFailureDetail(error, task.taskId),
                        error,
                      )
                      throw preserved
                    }
                    throw heldMergeError(hold, ref)
                  }
                  const outcomeBase = outcome.baseCommit
                  if (outcomeBase === undefined) throw new Error(UI_TEXT.teamTaskUnknown)
                  // RVCM96B2 P2-5: the gate is conflict markers in the merged
                  // result, not whitespace style: hard breaks, trailing
                  // spaces and CRLF pass. Local, credential-free Git; every
                  // refusal carries the bounded tool output, translated.
                  let scan: Awaited<ReturnType<typeof scanConflictMarkers>>
                  try {
                    scan = await scanConflictMarkers(
                      runGit,
                      outcomeFolder,
                      outcomeBase,
                      outcomeHead,
                      outcome.changedFiles ?? [],
                    )
                  } catch (error: unknown) {
                    deps.log.warn(failureForLog(error))
                    const preserved = await failPreserved(
                      gitFailureDetail(error, outcomeHead),
                      error,
                    )
                    throw preserved
                  }
                  if (scan.status === 'markers')
                    throw await failPreserved(
                      fill(UI_TEXT.execTeamMergeMarkers, { detail: scan.detail }),
                    )
                  if (scan.status === 'too-large')
                    throw await failPreserved(`${String(scan.bytes)} bytes`)
                  let merged: Awaited<ReturnType<typeof ports.merges.merge>>
                  try {
                    merged = await ports.merges.merge(task, signal, { allowProtected: false })
                  } catch (error: unknown) {
                    deps.log.warn(failureForLog(error))
                    const preserved = await failPreserved(
                      gitFailureDetail(error, task.taskId),
                      error,
                    )
                    throw preserved
                  }
                  if (merged.status === 'merged') {
                    copies.delete(task.taskId)
                    // RVCM96B2 P2-4: merged away; clear the record.
                    if (folder !== undefined && task.outcome.agentsRef !== undefined) {
                      try {
                        await pruneCleanupRef(folder, deps.cwd, task.outcome.agentsRef)
                      } catch (error: unknown) {
                        deps.log.warn(failureForLog(error))
                      }
                    }
                    // RVCM96B2 P2-6 retention: a later merge of the same
                    // task replaces its hold.
                    try {
                      await releaseHoldRef(runGit, deps.cwd, task.role.role, task.taskId)
                    } catch (error: unknown) {
                      deps.log.warn(failureForLog(error))
                    }
                  }
                  deps.onWritten(merged.written)
                  return merged
                } finally {
                  deniedMerges.delete(task.taskId)
                  release?.()
                }
              },
            },
            paid: {
              allowKeyTasks: (_tasks, _budget, context) =>
                Promise.resolve(!isClosed && !context.signal.aborted && !deps.signal.aborted),
            },
            cards: {
              show: (_session, item) => {
                if (service === undefined || item.status !== 'inProgress') return
                const answer = (async () => {
                  // The shared host registers a waiting card after show returns.
                  await Promise.resolve()
                  if (item.kind === 'teamWaiting') {
                    await service.answerWaiting(item.teamWaiting.waitingId, 'cancel')
                  } else {
                    // RVCM96B2 P2-6: a denied merge is held, never discarded:
                    // stash the denial and drive the merge, whose wrapper
                    // keeps the branch under a hold ref and tells the model.
                    let denied: 'protected' | 'review' | undefined
                    if ((item.teamMerge.protectedPaths?.length ?? 0) > 0) denied = 'protected'
                    else if (
                      requiredReviews.has(item.teamMerge.roleId) &&
                      item.teamMerge.review === 'not-reviewed'
                    )
                      denied = 'review'
                    if (denied !== undefined) deniedMerges.set(item.teamMerge.taskId, denied)
                    await service.decideMerge(item.teamMerge.taskId, 'merge')
                  }
                })()
                void (async () => {
                  try {
                    await track(answer, answers)
                  } catch (error: unknown) {
                    deps.log.warn(failureForLog(error))
                  }
                })()
              },
            },
            ...(deps.realUse !== undefined && {
              realUse: {
                readJournal: deps.realUse.readJournal,
                inspectTarget: async () => {
                  try {
                    const status = new TextDecoder()
                      .decode(await runGit(['status', '--porcelain'], deps.cwd))
                      .trim()
                    return {
                      packedArtifact: deps.realUse?.packedArtifact ?? '',
                      workspaceClean: status === '',
                    }
                  } catch (error: unknown) {
                    if (isTeamGitError(error)) {
                      return {
                        packedArtifact: deps.realUse?.packedArtifact ?? '',
                        workspaceClean: false,
                      }
                    }
                    throw error
                  }
                },
              },
            }),
            newId: () => randomUUID(),
            now: deps.now,
            log: deps.log,
          })
          await service.probeEntries()
          assertOpen()
        })(),
        initializing,
      ),
    close,
  }
}
