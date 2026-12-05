// The Muse Code session's approval-mode effect and reviewer-profile sync,
// deferred (dist/approvalModes.js, loaded on the first mode change, schedule
// admission or restore), with the rare session commands (delete, the
// skill-import receipt): nothing here runs at activation. `MuseSession` keeps
// thin shells that build the ops below and delegate here, so the branch adds
// no bytes to activation beyond main's figure.
// Deep SDK import, never the barrel (see MuseCodeHost.ts): `@muse-code/sdk`
// does not set `sideEffects: false`, so the barrel pulls unused facade/fold
// layers into `dist/approvalModes.js`.
import { MspError } from '@muse-code/sdk/dist/src/connection/connection.js'
import * as z from 'zod/mini'
import { backgroundTaskRowSchema, sessionHookRowSchema } from '../../../shared/sessionLists'
import {
  isPermissionReviewerError,
  ModeKeptError,
  PermissionReviewerError,
  type BackgroundTaskSummary,
  type ComputerUseSettingsInfo,
  type ComputerUseSetup,
  type ForeignSkillImport,
  type SessionHookRow,
  type SessionPluginRow,
  type SkillActivation,
  type SkillSummary,
} from '../../agent/agentBackend'
import type { SessionEffect, SessionOwner, SessionToken } from '../../schedules/sessionOwner'
import type { UnattendedRun } from '../../schedules/unattended'
import { mspPermissionProfile } from '../../../shared/permissionModes'
import { CONTRIBUTOR_MODEL_SUFFIX, UI_TEXT } from '../../../shared/constants'
import { fill } from '../../../shared/l10n/text'
import { failureForLog } from './logText'
import { wireWordForLog } from '../../logging'
import type { CoreLogger } from '../../logging'
import { startStillWaiting, stillWaitingText } from '../../timeouts'
import type { MuseCodeLifecycleEvent } from './mapNotification'
import type { MuseCodeModelSummary } from './MuseCodeHost'
export { submitMuseFeedback } from './feedbackRequest'

/**
What the deferred mode sync needs from its session (built once per session
by its shells, never at activation).
*/
export interface ModeSyncOps {
  readonly owner: SessionOwner
  applyEffect(effect: SessionEffect): Promise<string | undefined>
  sendProfile(profileId: string): Promise<unknown>
  log(level: 'warn' | 'info', message: string): void
}

/** Sessions whose host predates `session/setPermissionProfile`: logged once, then left alone. */
const profilelessOwners = new WeakSet<SessionOwner>()

/** A refusal in the user's words: the message it carries, never its frame. */
function refusalReason(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
Select a native permission profile on the session (Muse Code 1.4.7,
amendment 42624; needs `experimentalApi`). `undefined` leaves the host
default alone. A host without `session/setPermissionProfile` answers
`methodNotFound` and the mode change stands without the profile; any
other refusal surfaces, so a managed profile exclusion fails loudly
instead of silently judging.
*/
export async function setSessionProfile(
  ops: ModeSyncOps,
  profileId: string | undefined,
  mode: string,
): Promise<void> {
  if (profileId === undefined || profilelessOwners.has(ops.owner)) return
  try {
    await ops.sendProfile(profileId)
  } catch (error: unknown) {
    if (error instanceof MspError && error.kind === 'methodNotFound') {
      profilelessOwners.add(ops.owner)
      ops.log(
        'info',
        `Muse Code runs approval mode ${wireWordForLog(mode)} without a permission profile on this host; Manual asks only on Muse Code 1.4.7 and later`,
      )
      return
    }
    throw error
  }
}

/**
The unconfirmed-adoption sentence for a torn mode with no reviewer: only
the asking modes install one (their `mspPermissionProfile` exists). Plan
(`denyUnmatched`) and Bypass (`allowAll`) decide by themselves, so a tear
there must not claim a reviewer failed. `undefined` for a mode with a
reviewer, whose caller keeps the reviewer wording.
*/
function tornUnconfirmedWords(mode: string): string | undefined {
  return mspPermissionProfile(mode) === undefined
    ? fill(UI_TEXT.permissionModeTornUnconfirmed, { mode })
    : undefined
}

/**
The ack arrived but a turn ended while a forward mode command was in
flight, so the adoption tore: the host runs the named mode with a reviewer
that was never confirmed. The caller quarantines with this sentence, which
says the named mode is running and its reviewer was not installed, so the
surface shows the acknowledgement's mode instead of calling it unconfirmed.
A mode with no reviewer (Plan, Bypass) instead says the acknowledged mode
is in effect but the adoption could not be confirmed.
*/
export function tornForwardError(appliedMode: string): PermissionReviewerError {
  return new PermissionReviewerError(
    tornUnconfirmedWords(appliedMode) ??
      fill(UI_TEXT.permissionReviewerNotInstalled, {
        reason: UI_TEXT.permissionReviewerTornReason,
      }),
    appliedMode,
  )
}

/**
The ack arrived but a turn ended while the rollback was in flight, so the
rollback's adoption tore: the host runs the previous mode again, and the
profile never changed, so that mode's reviewer is still installed. The
adoption itself could not be confirmed, so turns stay refused until the
mode is set again; this sentence says exactly that, and the later refusal
repeats it instead of saying the reviewer is missing. A previous mode with
no reviewer (Plan, Bypass) instead says it is restored but the adoption
could not be confirmed.
*/
export function tornRollbackError(previousMode: string, cause: unknown): PermissionReviewerError {
  return new PermissionReviewerError(
    tornUnconfirmedWords(previousMode) ??
      fill(UI_TEXT.permissionReviewerRollbackTorn, { mode: previousMode }),
    previousMode,
    { cause },
  )
}

/**
Select one of the host's approval modes and keep the session's reviewer on
the mode's: the mode changes first, and when the profile step then fails
with anything but `methodNotFound`, the previous mode is put back before
the throw, so "the mode did not change" stays true. Every failure names
the wire mode the host runs: a refused mode command, or a clean rollback,
throws `ModeKeptError` with the running mode (turns stay live), while an
unknown previous mode, a failed rollback, or a torn adoption quarantines
with `PermissionReviewerError`.
*/
/**
Mint the effect and run the mode command for it: a refused effect mints
`scheduleBusy`, a torn adoption quarantines with the running mode's
reviewer error (a forward tear names the applied mode; a rollback's tear is
replaced by its caller, which knows the previous mode is restored), and a
refused command propagates for the caller to name the kept mode.
*/
export async function applyModeChange(
  ops: ModeSyncOps,
  mode: string,
  token: SessionToken,
  run?: UnattendedRun,
): Promise<void> {
  const effect = ops.owner.modeEffect(token, mode, run)
  if (effect === undefined) throw new Error(UI_TEXT.scheduleBusy)
  const torn = await ops.applyEffect(effect)
  if (torn === undefined) return
  const error = tornForwardError(torn)
  ops.owner.quarantineWith(error.message, torn)
  throw error
}

export async function runSetApprovalMode(
  ops: ModeSyncOps,
  token: SessionToken,
  mode: string,
): Promise<void> {
  const previous = ops.owner.currentMode
  try {
    await applyModeChange(ops, mode, token)
  } catch (error: unknown) {
    // A torn forward adoption already quarantined with the running mode
    // named: keep it, so the surface shows the host's mode.
    if (isPermissionReviewerError(error)) throw error
    const kept = ops.owner.currentMode
    if (kept === undefined) {
      ops.owner.quarantineWith(UI_TEXT.permissionReviewerUnknown)
      throw new PermissionReviewerError(UI_TEXT.permissionReviewerUnknown, '', { cause: error })
    }
    throw new ModeKeptError(
      fill(UI_TEXT.permissionModeKept, { reason: refusalReason(error) }),
      kept,
      {
        cause: error,
      },
    )
  }
  try {
    await setSessionProfile(ops, mspPermissionProfile(mode), mode)
  } catch (error: unknown) {
    if (previous === undefined || previous === mode) {
      const failed = new PermissionReviewerError(
        fill(UI_TEXT.permissionReviewerNotInstalled, { reason: refusalReason(error) }),
        mode,
        { cause: error },
      )
      ops.owner.quarantineWith(failed.message, mode)
      throw failed
    }
    try {
      // A foreground turn that ended during the profile call retires the
      // captured token, so the rollback mints a fresh one: rolling back
      // with the captured token would miss and report success-by-throw.
      await applyModeChange(ops, previous, ops.owner.token())
    } catch (rollbackError: unknown) {
      // A torn rollback adoption put the previous mode back with the
      // reviewer that was already installed for it: say the previous mode
      // is restored and its reviewer is still installed, and keep turns
      // refused until the mode is set again. Any other rollback failure
      // leaves the new mode running without its reviewer.
      if (isPermissionReviewerError(rollbackError)) {
        const torn = tornRollbackError(previous, rollbackError)
        ops.owner.quarantineWith(torn.message, previous)
        throw torn
      }
      const failed = new PermissionReviewerError(
        fill(UI_TEXT.permissionReviewerNotInstalled, { reason: refusalReason(error) }),
        mode,
        { cause: rollbackError },
      )
      ops.owner.quarantineWith(failed.message, mode)
      ops.log(
        'warn',
        `Approval mode ${wireWordForLog(mode)} lost its permission profile (${failureForLog(error)}), and the previous mode is not restored (${failureForLog(rollbackError)}); new turns are refused`,
      )
      throw failed
    }
    throw new ModeKeptError(
      fill(UI_TEXT.permissionModeKept, { reason: refusalReason(error) }),
      previous,
      { cause: error },
    )
  }
}

/**
Put a finished schedule's mode back, then the conversation's reviewer with
it, in the same place as the mode change: a Manual conversation resumes
asking the person instead of keeping the admission's judge. The two go
back as one unit: when the reviewer cannot be put back, the session is
quarantined rather than left running the conversation's mode with the
admission's reviewer.
*/
export async function restoreScheduleEffect(
  ops: ModeSyncOps,
  effect: SessionEffect,
): Promise<void> {
  try {
    const torn = await ops.applyEffect(effect)
    if (torn !== undefined) {
      const error = tornForwardError(torn)
      ops.owner.quarantineWith(error.message, torn)
      throw error
    }
  } catch (error: unknown) {
    // A torn adoption already quarantined with the conversation's mode named.
    if (isPermissionReviewerError(error)) throw error
    // A refused restore command changed nothing on the host: it still runs
    // the admission's mode with the admission's reviewer, while the panel
    // still shows the conversation's mode. Quarantine, so no turn runs under
    // the wrong reviewer, with a sentence naming the mode the host runs.
    const running = ops.owner.currentMode
    if (running === undefined) {
      ops.owner.quarantineWith(UI_TEXT.permissionReviewerUnknown)
      throw new PermissionReviewerError(UI_TEXT.permissionReviewerUnknown, '', { cause: error })
    }
    const refused = new PermissionReviewerError(
      fill(UI_TEXT.permissionRestoreRefused, { reason: refusalReason(error), mode: running }),
      running,
      { cause: error },
    )
    ops.owner.quarantineWith(refused.message, running)
    throw refused
  }
  try {
    await setSessionProfile(ops, mspPermissionProfile(effect.mode), effect.mode)
  } catch (error: unknown) {
    ops.owner.quarantine()
    throw error
  }
}

/**
A host's `session/delete`: the admission, then the validated
terminal, raced against the host closing. The listener is in place before
the command goes, so a quick terminal is never missed.
*/
export async function deleteHostSession(input: {
  readonly sessionId: string
  readonly commandId: string
  readonly signal: AbortSignal
  readonly listeners: Set<(event: MuseCodeLifecycleEvent) => void>
  readonly log: CoreLogger
  readonly admit: () => Promise<void>
}): Promise<void> {
  const { sessionId, commandId, signal } = input
  signal.throwIfAborted()
  const deletion: {
    state:
      | { phase: 'pending' }
      | { phase: 'terminalValidated'; event: MuseCodeLifecycleEvent }
      | { phase: 'reported' }
  } = { state: { phase: 'pending' } }
  // Arm before dispatch: the notification can be in the same read as admission.
  let onTerminal: ((event: MuseCodeLifecycleEvent) => void) | undefined
  const terminal = new Promise<MuseCodeLifecycleEvent>((resolve) => {
    onTerminal = (event) => {
      if (
        deletion.state.phase !== 'pending' ||
        event.type !== 'deleteCompleted' ||
        event.sessionId !== sessionId ||
        event.commandId !== commandId ||
        (event.outcome !== 'completed' && event.outcome !== 'failed')
      ) {
        return
      }
      deletion.state = { phase: 'terminalValidated', event }
      resolve(event)
    }
    input.listeners.add(onTerminal)
  })
  let onAbort: (() => void) | undefined
  const stopped = new Promise<never>((_resolve, reject) => {
    onAbort = () => {
      const reason: unknown = signal.reason
      reject(reason instanceof Error ? reason : new Error(UI_TEXT.sessionDeleteHostClosed))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
  const raced = Promise.race([
    (async () => {
      await input.admit()
      return await terminal
    })(),
    stopped,
  ])
  // The deletion is waited on until it is confirmed or the wait is
  // stopped, saying so out loud (owner 2026-10-16); no test names this
  // wait, so it names no deadline at all.
  const stopNoticing = startStillWaiting((elapsedMs) => {
    input.log.info(stillWaitingText({ key: 'sessionDeletion' }, elapsedMs))
  })
  try {
    await raced
    return
  } catch (error: unknown) {
    // Dispatch validated the terminal before shutdown; async admission may still be resuming.
    if (deletion.state.phase === 'terminalValidated') {
      input.log.info(
        `session/delete for session ${sessionId} failed after its terminal was validated (${failureForLog(error)}); the validated terminal stands`,
      )
      return
    }
    throw error
  } finally {
    stopNoticing()
    deletion.state = { phase: 'reported' }
    if (onTerminal !== undefined) input.listeners.delete(onTerminal)
    if (onAbort !== undefined) signal.removeEventListener('abort', onAbort)
  }
}

const skillImportFailureSchema = z.object({
  id: z.nullable(z.string()),
  reason: z.string(),
})

const skillImportQuarantineSchema = z.object({
  id: z.string(),
  reasons: z.array(z.string()),
})

/** Exported for the M127 capture tests. */
export const skillImportResultSchema = z.object({
  source: z.string(),
  dryRun: z.boolean(),
  status: z.string(),
  counts: z.object({
    installed: z.number(),
    quarantined: z.number(),
    skipped: z.number(),
    failed: z.number(),
  }),
  installed: z.array(z.string()),
  skipped: z.array(z.string()),
  quarantined: z.array(skillImportQuarantineSchema),
  failed: z.array(skillImportFailureSchema),
})

/** A recorded `skill/import` receipt as readers get it. */
export function toForeignSkillImport(
  result: z.infer<typeof skillImportResultSchema>,
): ForeignSkillImport {
  return {
    source: result.source,
    dryRun: result.dryRun,
    status: result.status,
    counts: result.counts,
    installed: result.installed,
    skipped: result.skipped,
    quarantined: result.quarantined.map((entry) => ({
      id: entry.id,
      reasons: entry.reasons,
    })),
    failed: result.failed.map((entry) => ({ id: entry.id, reason: entry.reason })),
  }
}

/** A `skill/import` answer, parsed and read (MuseSession.importForeignSkills). */
export function parseSkillImport(result: unknown): ForeignSkillImport {
  return toForeignSkillImport(skillImportResultSchema.parse(result))
}

/** Exported for the M127 capture tests: parses the recorded `skill/list` result. */
export const skillListResultSchema = z.object({
  skills: z.array(
    z.object({
      selector: z.string(),
      displayName: z.string(),
      // The skill's declared human-readable name (1.4.7
      // `metadata.display-name`); absent when the skill declares none.
      title: z.optional(z.string()),
      description: z.string(),
      argumentHint: z.optional(z.string()),
    }),
  ),
})

/**
One recorded `skill/list` row as the summary the palette reads (M127):
the declared `title` rides along only when the skill sets one.
*/
export function toSkillSummary(
  skill: z.infer<typeof skillListResultSchema>['skills'][number],
): SkillSummary {
  return {
    selector: skill.selector,
    displayName: skill.displayName,
    ...(skill.title !== undefined && { title: skill.title }),
    description: skill.description,
    argumentHint: skill.argumentHint,
  }
}

/** Parse and map a `skill/list` answer (MuseSession.listSkills). */
export function parseSkillList(result: unknown): readonly SkillSummary[] {
  return skillListResultSchema.parse(result).skills.map((skill) => toSkillSummary(skill))
}

/** Exported for the M127 capture tests. */
export const backgroundTaskListResultSchema = z.object({
  tasks: z.array(backgroundTaskRowSchema),
})

/** One recorded `task/list` row as the summary readers get. */
export function toBackgroundTaskSummary(
  task: z.infer<typeof backgroundTaskListResultSchema>['tasks'][number],
): BackgroundTaskSummary {
  return {
    taskId: task.taskId,
    kind: task.kind,
    status: task.status,
    ...(task.startedAt !== undefined && { startedAt: task.startedAt }),
    ...(task.tool !== undefined && { tool: task.tool }),
    ...(task.backgroundInitiator !== undefined && {
      backgroundInitiator: task.backgroundInitiator,
    }),
  }
}

/** Parse and map a `task/list` answer (MuseSession.listBackgroundTasks). */
export function parseBackgroundTaskList(result: unknown): readonly BackgroundTaskSummary[] {
  return backgroundTaskListResultSchema
    .parse(result)
    .tasks.map((task) => toBackgroundTaskSummary(task))
}

/** Exported for the M127 capture tests. */
export const hookListResultSchema = z.object({
  hooks: z.array(sessionHookRowSchema),
})

/** One recorded `hook/list` row as readers get it. */
export function toSessionHookRow(
  hook: z.infer<typeof hookListResultSchema>['hooks'][number],
): SessionHookRow {
  return { key: hook.key, event: hook.event, handlerKind: hook.handlerKind, enabled: hook.enabled }
}

/** Parse and map a `hook/list` answer (MuseSession.listSessionHooks). */
export function parseSessionHookList(result: unknown): readonly SessionHookRow[] {
  return hookListResultSchema.parse(result).hooks.map((hook) => toSessionHookRow(hook))
}

/** Exported for the M127 capture tests. */
export const pluginListResultSchema = z.object({
  plugins: z.array(
    z.object({
      id: z.string(),
      version: z.string(),
      enabled: z.boolean(),
      source: z.unknown(),
    }),
  ),
})

/** One recorded `plugin/list` row as readers get it. */
export function toSessionPluginRow(
  plugin: z.infer<typeof pluginListResultSchema>['plugins'][number],
): SessionPluginRow {
  return { id: plugin.id, version: plugin.version, enabled: plugin.enabled, source: plugin.source }
}

/** Parse and map a `plugin/list` answer (MuseSession.listSessionPlugins). */
export function parseSessionPluginList(result: unknown): readonly SessionPluginRow[] {
  return pluginListResultSchema.parse(result).plugins.map((plugin) => toSessionPluginRow(plugin))
}

const computerUseSetupSchema = z.object({
  accessibility: z.string(),
  inputMonitoring: z.string(),
  screenRecording: z.string(),
  setup: z.string(),
  message: z.optional(z.string()),
  refused: z.optional(z.string()),
})

/** One grants-and-phase answer from a `computerUseSetup` result, however asked. */
export function toComputerUseSetup(result: unknown): ComputerUseSetup {
  const parsed = computerUseSetupSchema.parse(result)
  return {
    accessibility: parsed.accessibility,
    inputMonitoring: parsed.inputMonitoring,
    screenRecording: parsed.screenRecording,
    setup: parsed.setup,
    ...(parsed.message !== undefined && { message: parsed.message }),
    ...(parsed.refused !== undefined && { refused: parsed.refused }),
  }
}

/** Exported for the M127 capture tests: parses the `computerUseSettings/read` answer. */
export const computerUseSettingsResultSchema = z.object({
  blockedApps: z.array(
    z.object({
      bundleId: z.string(),
      locked: z.boolean(),
      prefix: z.optional(z.boolean()),
    }),
  ),
  computerControl: z.string(),
  screenshots: z.string(),
  apps: z.optional(
    z.array(
      z.object({
        bundleId: z.string(),
        choice: z.string(),
        lastAskedAt: z.optional(z.string()),
        locked: z.optional(z.boolean()),
        lockedBy: z.optional(z.string()),
        name: z.optional(z.string()),
      }),
    ),
  ),
})

/** Parse and map a `computerUseSettings/read` answer (MuseCodeHost.readComputerUseSettings). */
export function parseComputerUseSettings(result: unknown): ComputerUseSettingsInfo {
  const parsed = computerUseSettingsResultSchema.parse(result)
  return {
    blockedApps: parsed.blockedApps,
    computerControl: parsed.computerControl,
    screenshots: parsed.screenshots,
    ...(parsed.apps !== undefined && { apps: parsed.apps }),
  }
}

/** Exported for the RLF-M47 capture tests: parses the recorded `workflow/resume` ack. */
export const workflowResumeResultSchema = z.object({
  commandId: z.string(),
  status: z.string(),
  turnId: z.string(),
})

/** Parse a `workflow/resume` ack (MuseSession.resumeWorkflowRun). */
export function parseWorkflowResume(result: unknown): {
  readonly status: string
  readonly turnId: string
} {
  const parsed = workflowResumeResultSchema.parse(result)
  return { status: parsed.status, turnId: parsed.turnId }
}

/**
Exported for the M127 capture tests: the shared pause/cancel/child-control
ack (SDK `WorkflowControlResult`) — settlement arrives as the workflow
item's view events, never through the ack.
*/
export const workflowControlResultSchema = z.object({
  commandId: z.string(),
  status: z.string(),
})

/** Parse a workflow control ack (MuseSession.workflowControl). */
export function parseWorkflowControl(result: unknown): string {
  return workflowControlResultSchema.parse(result).status
}

/** Exported for the M127 capture tests: parses the `skill/setActivation` receipt. */
export const skillSetActivationResultSchema = z.object({
  activation: z.string(),
  commandId: z.string(),
  previous: z.string(),
  scope: z.string(),
  selector: z.string(),
  status: z.string(),
})

/** Parse a `skill/setActivation` receipt (MuseSession.setSkillActivation). */
export function parseSkillSetActivation(result: unknown): SkillActivation {
  const parsed = skillSetActivationResultSchema.parse(result)
  return {
    selector: parsed.selector,
    scope: parsed.scope,
    activation: parsed.activation,
    previous: parsed.previous,
    status: parsed.status,
  }
}

/** Exported for the M127 capture tests: parses the recorded `session/leave` ack. */
export const sessionLeaveResultSchema = z.object({
  commandId: z.string(),
  status: z.string(),
})

/** Parse a `{ commandId, status }` admission ack, asserting echoed `commandId` when given. */
export function parseCommandAck(
  result: unknown,
  method?: string,
  expectedCommandId?: string,
): {
  readonly commandId: string
  readonly status: string
} {
  const ack = sessionLeaveResultSchema.parse(result)
  if (expectedCommandId !== undefined && ack.commandId !== expectedCommandId) {
    throw new Error(`${method ?? 'command'} ack did not echo its commandId ${expectedCommandId}`)
  }
  return ack
}

/**
One listed base model's contributor counterpart, by name (M127, verified
2026-10-18 on 1.4.10): `model/list` never serves `-contributor`, while
`session/start` accepts it. Limits and effort support are the base row's own.
*/
export function toContributorSummary(base: MuseCodeModelSummary): MuseCodeModelSummary {
  return {
    modelId: `${base.modelId}${CONTRIBUTOR_MODEL_SUFFIX}`,
    displayLabel: `${base.modelId}${CONTRIBUTOR_MODEL_SUFFIX}`,
    contextLimit: base.contextLimit,
    ...(base.outputLimit !== undefined && { outputLimit: base.outputLimit }),
    isDefault: false,
    isActive: false,
    ...(base.variants !== undefined && { variants: base.variants }),
    ...(base.reasoningEffortVariants !== undefined && {
      reasoningEffortVariants: base.reasoningEffortVariants,
    }),
    ...(base.defaultReasoningEffort !== undefined && {
      defaultReasoningEffort: base.defaultReasoningEffort,
    }),
  }
}

/**
The contributor counterparts of a `model/list` reading: one per listed
base model, skipping rows that already name the tier.
*/
export function contributorModelSummaries(
  models: readonly MuseCodeModelSummary[],
): readonly MuseCodeModelSummary[] {
  const listed = new Set(models.map((model) => model.modelId))
  return models
    .filter(
      (model) =>
        !model.modelId.endsWith(CONTRIBUTOR_MODEL_SUFFIX) &&
        !listed.has(`${model.modelId}${CONTRIBUTOR_MODEL_SUFFIX}`),
    )
    .map((model) => toContributorSummary(model))
}
