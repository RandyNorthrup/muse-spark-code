import { teamTreeSchema as teamViewTreeSchema } from './teamView'
import {
  AGENT_FILE_MAX_BYTES,
  AGENT_ID_PATTERN,
  MODEL_API_MIN_OUTPUT_TOKENS,
  isModelApiModelId,
  TEAM_BRIEF_MAX_CHARS,
  TEAM_EXHAUSTED_POLICIES,
  TEAM_ROLE_WHEN_TO_USE_MAX_CHARS,
  TEAM_ROLE_IDS,
  TEAM_TOOL_GROUPS,
  TEAM_RUBRIC_REASON_CODES,
  EXEC_CHILD_ENV_DROP,
  GIT_PATH_MAX_DEFAULT,
  HOOK_FORBIDDEN_ENV_NAMES,
  HOOK_MANAGED_ENV_MAX_NAMES,
  HOOK_MANAGED_ENV_NAME_MAX_CHARS,
  RUNNER_CONFIG_MAX,
  RUNNER_LABELS_MAX,
  RUNNER_MAX_JOBS,
  RUNNER_PORT_MAX,
  TEAM_BOARD_MAX,
  TEAM_SCHED_HISTORY_MAX,
  TEAM_SCHED_ID_MAX_CHARS,
  TEAM_SCHED_TEXT_MAX_CHARS,
  TEAM_WRITE_SET_MAX,
  UI_TEXT,
} from './constants'
// From its leaf, never providerRouting.ts: that module's provider-file English
// (UI_TEXT.providerText) must stay out of the browser bundles this file is in.
import { outputTokenMinimumMessage } from './outputTokenMinimum'
import { isCredentialVariable } from './credentialEnvironment'
// The team: agents, roles, pools, tasks and the ledger (M96, PLAN.md D75),
// as the host, the wire protocol and the webview share them. Lane 0 owns
// these shapes; the lanes that fill them (R: configuration, A: pools and
// meters, I: workspaces, T: tools and roster, L: history, U: the panel)
// parse every message across postMessage with them before use (rule 7).
//
// Shared by host and webview: no `vscode`, Node, or DOM imports.
//
// The Roles section's editor messages (`roles/*`, `agents/*`) live in
// `src/shared/modelsPanel.ts` once M95's panel shell lands (lane U1); the
// data they carry is here, so both surfaces read one shape.

import * as z from 'zod/mini'
import { legacyUsdSchema } from './usdSchema'
import { teamHandoffRecordSchema } from './teamHandoff'

// Schema builders below are pure construction (no global writes, no I/O),
// so every `z.` call carries /* @__PURE__ */. A bundle that reads one schema
// still carries the schemas it references, but ones nothing references drop
// out instead of riding along. Nested builders need the IIFE form (as in
// usdSchema.ts): a bare annotation cannot drop arguments that call `z.*`.

// An agent is a model the user can run, by who runs the tools (D75): the
// extension (`engine`, on the Model API or an M95 provider), a hidden
// session in the window's `muse serve` (`museCode`, on the subscription),
// or an agent CLI over ACP (`external`, paid however that CLI is paid).
export const teamAgentKinds = ['engine', 'museCode', 'external'] as const
export const teamAgentKindSchema = /* @__PURE__ */ z.enum(teamAgentKinds)
export type TeamAgentKind = z.infer<typeof teamAgentKindSchema>

// Who pays sets the meters (D75): a key bills dollars (a paid use, rule
// 12), a subscription spends a plan's limits, a local model is free.
export const teamAgentPays = ['key', 'subscription', 'local'] as const
export const teamAgentPaysSchema = /* @__PURE__ */ z.enum(teamAgentPays)
export type TeamAgentPays = z.infer<typeof teamAgentPaysSchema>

/** One agent a pool entry runs on: its kind, the user's agent, and its model. */
export const teamAgentRefSchema = /* @__PURE__ */ z.object({
  kind: teamAgentKindSchema,
  agentId: z.string().check(z.minLength(1)),
  model: z.string().check(z.minLength(1)),
  provider: z.optional(z.string()),
  pays: teamAgentPaysSchema,
})
export type TeamAgentRef = z.infer<typeof teamAgentRefSchema>

function teamOutputMinimum(agent: TeamAgentRef | undefined, selectedModel = agent?.model): number {
  if (agent !== undefined && agent.kind !== 'engine') return 1
  const model = selectedModel?.startsWith('meta/')
    ? selectedModel.slice('meta/'.length)
    : selectedModel
  return (agent?.provider === undefined || agent.provider === 'meta') && isModelApiModelId(model)
    ? MODEL_API_MIN_OUTPUT_TOKENS
    : 1
}

// A cap's measures (D75): `tokens` is input plus output; `spendUsd` only on
// priced entries.
export const teamCapMeasures = [
  'tokens',
  'inputTokens',
  'outputTokens',
  'spendUsd',
  'tasks',
] as const
export const teamCapMeasureSchema = /* @__PURE__ */ z.enum(teamCapMeasures)
export type TeamCapMeasure = z.infer<typeof teamCapMeasureSchema>

// A cap's windows (D75): one task, the local day, or the workspace's
// lifetime until reset.
export const teamCapWindows = ['task', 'day', 'lifetime'] as const
export const teamCapWindowSchema = /* @__PURE__ */ z.enum(teamCapWindows)
export type TeamCapWindow = z.infer<typeof teamCapWindowSchema>

/** One cap of a pool entry: a measure, an amount, and a window. */
export const teamCapSchema = /* @__PURE__ */ z.object({
  measure: teamCapMeasureSchema,
  window: teamCapWindowSchema,
  amount: z.number().check(z.nonnegative()),
})
export type TeamCap = z.infer<typeof teamCapSchema>

/** The settings an entry carries that its model supports (D75). */
export const teamModelSettingsSchema = /* @__PURE__ */ z.object({
  effort: z.optional(z.string()),
  thinking: z.optional(z.boolean()),
  thinkingBudget: z.optional(z.int().check(z.gte(1))),
  tier: z.optional(z.string()),
  outputCap: z.optional(z.int().check(z.gte(1))),
  temperature: z.optional(z.number()),
  topP: z.optional(z.number()),
  verbosity: z.optional(z.string()),
  parallelToolCalls: z.optional(z.boolean()),
  windowCap: z.optional(z.int().check(z.gte(1))),
})
export type TeamModelSettings = z.infer<typeof teamModelSettingsSchema>

/**
One pool entry: an agent with its own limits. An entry without an agent
is Default: whatever the orchestrator slot resolves to when the task
starts. Default alone never turns the team on (acceptance 47).
*/
export const teamPoolEntrySchema = /* @__PURE__ */ z
  .object({
    id: z.string().check(z.minLength(1)),
    agent: z.optional(teamAgentRefSchema),
    concurrent: z.int().check(z.gte(1)),
    caps: z.array(teamCapSchema),
    settings: z.optional(teamModelSettingsSchema),
  })
  .check((payload) => {
    const minimum = teamOutputMinimum(payload.value.agent)
    if (
      payload.value.settings?.outputCap !== undefined &&
      payload.value.settings.outputCap < minimum
    )
      payload.issues.push({
        code: 'custom',
        input: payload.value,
        path: ['settings', 'outputCap'],
        message: outputTokenMinimumMessage(minimum),
      })
  })
export type TeamPoolEntry = z.infer<typeof teamPoolEntrySchema>

// A role's workspace mode (D75, D266), held by the harness, never by a prompt.
export const teamWorkspaceModes = ['read-only', 'own-branch', 'review-fix', 'in-place'] as const
export const teamWorkspaceModeSchema = /* @__PURE__ */ z.enum(teamWorkspaceModes)
export type TeamWorkspaceMode = z.infer<typeof teamWorkspaceModeSchema>

// A role's report shape (D75, D266): `summary` by default, `review` for code
// review, `qa` for test runs, plus D266's five release report shapes.
export const teamReportShapes = [
  'summary',
  'review',
  'qa',
  'verdict',
  'share',
  'fix',
  'real-use',
  'triage',
] as const
export const teamReportShapeSchema = /* @__PURE__ */ z.enum(teamReportShapes)
export type TeamReportShape = z.infer<typeof teamReportShapeSchema>

/** One role of the workspace's team: its pool, policy and role keys. */
export const teamRoleConfigSchema = /* @__PURE__ */ z.object({
  role: z.string().check(z.minLength(1), z.regex(AGENT_ID_PATTERN)),
  purpose: z.optional(z.string().check(z.maxLength(TEAM_ROLE_WHEN_TO_USE_MAX_CHARS))),
  done: z.optional(z.string().check(z.maxLength(TEAM_ROLE_WHEN_TO_USE_MAX_CHARS))),
  guidance: z.optional(z.string().check(z.maxLength(AGENT_FILE_MAX_BYTES))),
  workspace: z.optional(teamWorkspaceModeSchema),
  tools: z.optional(z.array(z.enum(TEAM_TOOL_GROUPS))),
  writePaths: z.optional(z.array(z.string())),
  skills: z.optional(z.array(z.string())),
  report: z.optional(teamReportShapeSchema),
  delegates: z.optional(z.array(z.string())),
  permissionMode: z.optional(z.string()),
  exhausted: z.optional(z.enum(TEAM_EXHAUSTED_POLICIES)),
  continueOnNext: z.optional(z.boolean()),
  tasksPerTurn: z.optional(z.int().check(z.gte(1))),
  minutesPerTask: z.optional(z.int().check(z.gte(1))),
  pool: z.array(teamPoolEntrySchema),
})
export type TeamRoleConfig = z.infer<typeof teamRoleConfigSchema>

// The intensity control, from Minimal to Max (D75).
export const teamIntensityLevels = ['minimal', 'light', 'balanced', 'heavy', 'max'] as const
export const teamIntensitySchema = /* @__PURE__ */ z.enum(teamIntensityLevels)
export type TeamIntensity = z.infer<typeof teamIntensitySchema>

/** The rubric's reason codes (D75): one per delegated task and kept item. */
export const teamRubricReasonSchema = /* @__PURE__ */ z.enum(TEAM_RUBRIC_REASON_CODES)
export type TeamRubricReason = z.infer<typeof teamRubricReasonSchema>

// The worker report lives beside the worker that writes it (M96b):
// teamReport.ts holds the single canonical definitions.
export type { TeamReport, TeamReportStatus } from './teamReport'

// A task's live state (D75, lane K): active while it can still move, idle
// once finished but still open to `continue`, the rest terminal.
export const teamTaskStates = [
  'queued',
  'ready',
  'running',
  'waitingApproval',
  'waitingForYou',
  'blocked',
  'throttled',
  'idle',
  'finished',
  'failed',
  'stopped',
  'exhausted',
  'interrupted',
] as const
export const teamTaskStateSchema = /* @__PURE__ */ z.enum(teamTaskStates)
export type TeamTaskState = z.infer<typeof teamTaskStateSchema>

// What the ledger records a task's end as (D75). Only the orchestrator's
// `merge` writes to the user's tree from a worker's branch.
export const teamLedgerOutcomes = [
  'done',
  'merged',
  'discarded',
  'failed',
  'stopped',
  'capped',
  'cancelled',
  'interrupted',
] as const
export const teamLedgerOutcomeSchema = /* @__PURE__ */ z.enum(teamLedgerOutcomes)
export type TeamLedgerOutcome = z.infer<typeof teamLedgerOutcomeSchema>

/** One delegation: a role, the entry chosen, a brief, and its worker. */
export const teamTaskSchema = /* @__PURE__ */ z.object({
  id: z.string().check(z.minLength(1)),
  role: z.string().check(z.minLength(1)),
  entryId: z.string().check(z.minLength(1)),
  brief: z.string().check(z.minLength(1)),
  reason: teamRubricReasonSchema,
  state: teamTaskStateSchema,
  branch: z.optional(z.string()),
})
export type TeamTask = z.infer<typeof teamTaskSchema>

// Why the runner moved a role to another entry (D75): a spent cap, no free
// slot, a rate or usage limit, an unavailable entry, a return after a
// reset or a new day, or (D261) the earlier agent refused the task.
export const teamSwitchReasons = [
  'cap',
  'concurrency',
  'rateLimited',
  'usageLimit',
  'unavailable',
  'reset',
  'refused',
] as const
export const teamSwitchReasonSchema = /* @__PURE__ */ z.enum(teamSwitchReasons)
export type TeamSwitchReason = z.infer<typeof teamSwitchReasonSchema>

/** `TeamAgentSwitch` (D75): one switch, with the cap it moved on. */
export const teamAgentSwitchSchema = /* @__PURE__ */ z.object({
  roleId: z.string().check(z.minLength(1)),
  fromEntryId: z.string().check(z.minLength(1)),
  toEntryId: z.string().check(z.minLength(1)),
  fromAgent: z.optional(teamAgentRefSchema),
  toAgent: z.optional(teamAgentRefSchema),
  reason: teamSwitchReasonSchema,
  measure: z.optional(teamCapMeasureSchema),
  window: z.optional(teamCapWindowSchema),
  amount: z.optional(z.number()),
  used: z.optional(z.number()),
  taskId: z.optional(z.string()),
  parentSessionId: z.optional(z.string()),
})
export type TeamAgentSwitch = z.infer<typeof teamAgentSwitchSchema>

/** Tokens by kind, each marked reported or estimated where it shows. */
export const teamUsageSchema = /* @__PURE__ */ z.object({
  input: z.int().check(z.nonnegative()),
  cachedInput: z.int().check(z.nonnegative()),
  output: z.int().check(z.nonnegative()),
  reasoning: z.int().check(z.nonnegative()),
  modelCalls: z.int().check(z.nonnegative()),
  // Older rows held a number; it reads as the same exact decimal (M121).
  costUsd: z.optional(legacyUsdSchema),
  estimated: z.boolean(),
})
export type TeamUsage = z.infer<typeof teamUsageSchema>

/**
One ledger row per delegation (D75): who and how, the bounded brief
through `redactSecrets` (no other prompt text or code), when, the
outcome, what it cost, and its links. Resets and per-window totals are
rows of their own, so a spent `lifetime` cap never refills when old task
rows age out.
*/
export const teamLedgerTaskRowSchema = /* @__PURE__ */ z.object({
  kind: z.literal('task'),
  taskId: z.string().check(z.minLength(1)),
  role: z.string().check(z.minLength(1)),
  entryId: z.string().check(z.minLength(1)),
  agent: z.optional(teamAgentRefSchema),
  model: z.string().check(z.minLength(1)),
  provider: z.optional(z.string()),
  settings: z.optional(teamModelSettingsSchema),
  workspaceMode: teamWorkspaceModeSchema,
  branch: z.optional(z.string()),
  brief: z.string().check(z.maxLength(TEAM_BRIEF_MAX_CHARS)),
  reasonCode: teamRubricReasonSchema,
  startMs: z.number(),
  endMs: z.optional(z.number()),
  outcome: z.optional(teamLedgerOutcomeSchema),
  usage: teamUsageSchema,
  hookTokens: z.optional(z.int().check(z.nonnegative())),
  paidToolTokens: z.optional(z.int().check(z.nonnegative())),
  transcriptRef: z.optional(z.string()),
  diffRef: z.optional(z.string()),
  findingsRef: z.optional(z.string()),
})
export type TeamLedgerTaskRow = z.infer<typeof teamLedgerTaskRowSchema>

/** An entry's meter totals per window: kept until Reset, never pruned. */
export const teamLedgerTotalsRowSchema = /* @__PURE__ */ z.object({
  kind: z.literal('totals'),
  entryId: z.string().check(z.minLength(1)),
  window: teamCapWindowSchema,
  usage: teamUsageSchema,
  updatedMs: z.number(),
})
export type TeamLedgerTotalsRow = z.infer<typeof teamLedgerTotalsRowSchema>

/** A reset, kept with its time and what it cleared. */
export const teamLedgerResetRowSchema = /* @__PURE__ */ z.object({
  kind: z.literal('reset'),
  window: teamCapWindowSchema,
  entryId: z.optional(z.string()),
  clearedAtMs: z.number(),
})
export type TeamLedgerResetRow = z.infer<typeof teamLedgerResetRowSchema>

/** A worker as the tree shows it: brief, branch, status, time and cost. */
export const teamTreeWorkerSchema = /* @__PURE__ */ z.object({
  taskId: z.string().check(z.minLength(1)),
  role: z.string().check(z.minLength(1)),
  entryId: z.string().check(z.minLength(1)),
  brief: z.string(),
  state: teamTaskStateSchema,
  branch: z.optional(z.string()),
  elapsedMs: z.optional(z.number().check(z.nonnegative())),
  usage: z.optional(teamUsageSchema),
})
export type TeamTreeWorker = z.infer<typeof teamTreeWorkerSchema>

/** One pool entry as the tree shows it, with its running workers. */
export const teamTreeEntrySchema = /* @__PURE__ */ z.object({
  entryId: z.string().check(z.minLength(1)),
  agent: z.optional(teamAgentRefSchema),
  running: z.int().check(z.nonnegative()),
  concurrent: z.int().check(z.gte(1)),
  state: z.string().check(z.minLength(1)),
  workers: z.array(teamTreeWorkerSchema),
})
export type TeamTreeEntry = z.infer<typeof teamTreeEntrySchema>

/** One role as the tree shows it, with its pool in order. */
export const teamTreeRoleSchema = /* @__PURE__ */ z.object({
  role: z.string().check(z.minLength(1)),
  mode: z.optional(teamWorkspaceModeSchema),
  tools: z.array(z.string()),
  entries: z.array(teamTreeEntrySchema),
})
export type TeamTreeRole = z.infer<typeof teamTreeRoleSchema>

/**
The Agent map's tree (D75): the orchestrator at the root, then roles
with their pools and workers. Queued, unmerged and interrupted tasks
have nodes of their own. In single-model mode the panel shows today's
map instead: no role node, no pool, no Traffic tab.
*/
export const teamTreeSchema = /* @__PURE__ */ z.object({
  orchestrator: z.object({
    model: z.string().check(z.minLength(1)),
    backend: z.string().check(z.minLength(1)),
    isDefault: z.boolean(),
  }),
  roles: z.array(teamTreeRoleSchema),
  queued: z.array(teamTreeWorkerSchema),
  unmerged: z.array(teamTreeWorkerSchema),
  interrupted: z.array(teamTreeWorkerSchema),
})
export type TeamTree = z.infer<typeof teamTreeSchema>

/** The whole workspace team as the Roles section edits it. */
export const teamSnapshotSchema = /* @__PURE__ */ z
  .object({
    roles: z.array(teamRoleConfigSchema),
    intensity: teamIntensitySchema,
    orchestratorModel: z.optional(z.string().check(z.minLength(1))),
    orchestrator: z.optional(
      z.strictObject({
        agent: z.optional(teamAgentRefSchema),
        settings: z.optional(teamModelSettingsSchema),
      }),
    ),
  })
  .check(
    (payload) => {
      const { orchestrator } = payload.value
      const minimum = teamOutputMinimum(
        orchestrator?.agent,
        payload.value.orchestratorModel ?? orchestrator?.agent?.model,
      )
      if (
        orchestrator?.settings?.outputCap !== undefined &&
        orchestrator.settings.outputCap < minimum
      )
        payload.issues.push({
          code: 'custom',
          input: payload.value,
          path: ['orchestrator', 'settings', 'outputCap'],
          message: outputTokenMinimumMessage(minimum),
        })
    },
    (payload) => {
      const { orchestrator, orchestratorModel, roles } = payload.value
      const minimum = teamOutputMinimum(
        orchestrator?.agent,
        orchestratorModel ?? orchestrator?.agent?.model,
      )
      for (const [roleIndex, role] of roles.entries())
        for (const [entryIndex, entry] of role.pool.entries())
          if (
            entry.agent === undefined &&
            entry.settings?.outputCap !== undefined &&
            entry.settings.outputCap < minimum
          )
            payload.issues.push({
              code: 'custom',
              input: payload.value,
              path: ['roles', roleIndex, 'pool', entryIndex, 'settings', 'outputCap'],
              message: outputTokenMinimumMessage(minimum),
            })
    },
    z.refine(
      (snapshot) =>
        snapshot.orchestratorModel === undefined ||
        snapshot.orchestrator?.agent === undefined ||
        snapshot.orchestratorModel === snapshot.orchestrator.agent.model,
    ),
  )
export type TeamSnapshot = z.infer<typeof teamSnapshotSchema>

// The panel's messages (M96, lane 0 seam for lane U1's `roles/*` and
// `agents/*` region of `src/shared/modelsPanel.ts`): the host pushes state,
// the panel saves drafts back.
export const teamRolesUpdateSchema = /* @__PURE__ */ z.object({
  type: z.literal('teamRolesUpdate'),
  snapshot: teamSnapshotSchema,
})
export type TeamRolesUpdate = z.infer<typeof teamRolesUpdateSchema>

export const teamRolesSaveSchema = /* @__PURE__ */ z.object({
  type: z.literal('teamRolesSave'),
  requestId: z.string().check(z.minLength(1)),
  snapshot: teamSnapshotSchema,
})
export type TeamRolesSave = z.infer<typeof teamRolesSaveSchema>

export const teamAgentsUpdateSchema = /* @__PURE__ */ z.object({
  type: z.literal('teamAgentsUpdate'),
  tree: teamTreeSchema,
})
export type TeamAgentsUpdate = z.infer<typeof teamAgentsUpdateSchema>

// What the chat panel's tree sends back (lane U2): one action on a task or
// entry, drawn from the task, never from worker text. The `type` literal
// rides along so the schema drops straight into the postMessage union.
export const teamTreeActions = [
  'openTranscript',
  'stop',
  'reviewDiff',
  'merge',
  'discard',
  'resume',
  'resetEntry',
  'resetRecord',
  'takeBack',
  'moveToBridge',
] as const
export const teamTreeActionSchema = /* @__PURE__ */ z.object({
  type: z.literal('teamTreeAction'),
  action: z.enum(teamTreeActions),
  taskId: z.optional(z.string()),
  entryId: z.optional(z.string()),
  role: z.optional(z.string()),
})
export type TeamTreeAction = z.infer<typeof teamTreeActionSchema>

// The tree pushed to the chat panel (lane U2): the ledger's live view.
export const teamTreeUpdateSchema = /* @__PURE__ */ z.object({
  type: z.literal('teamTree'),
  tree: teamViewTreeSchema,
})
export type TeamTreeUpdate = z.infer<typeof teamTreeUpdateSchema>

// The built-in role ids, for lanes that switch on them.
export const teamBuiltInRoleSchema = /* @__PURE__ */ z.enum(TEAM_ROLE_IDS)
export type TeamBuiltInRole = z.infer<typeof teamBuiltInRoleSchema>

// The tool groups a role checklist may offer (the type lives beside the
// table as `TeamToolGroup` in constants.ts).
export const teamToolGroupSchema = /* @__PURE__ */ z.enum(TEAM_TOOL_GROUPS)

// M96c scheduler contracts, owned by the extension (PLAN.md D75). These are
// not native MSP/ACP frames. M96's agents/pools/ledger schemas have their own
// region; scheduler fields compose with them at admission. No host imports.

// --- Team scheduler region (lane 0c). ---
const id = /* @__PURE__ */ z
  .string()
  .check(
    z.trim(),
    z.minLength(1),
    z.maxLength(TEAM_SCHED_ID_MAX_CHARS),
    z.regex(/^[A-Za-z0-9][A-Za-z0-9_.:/-]*$/),
  )
const text = /* @__PURE__ */ z
  .string()
  .check(z.minLength(1), z.maxLength(TEAM_SCHED_TEXT_MAX_CHARS))
const path = /* @__PURE__ */ z.string().check(
  z.minLength(1),
  z.maxLength(GIT_PATH_MAX_DEFAULT),
  z.refine((value) => !value.includes('\0')),
)
const count = /* @__PURE__ */ z.int().check(z.nonnegative())
const amount = /* @__PURE__ */ z.number().check(z.nonnegative())
const attemptNumber = /* @__PURE__ */ z.int().check(z.gte(1))
const paths = /* @__PURE__ */ z.array(path).check(z.maxLength(TEAM_WRITE_SET_MAX))

export const teamBoardTaskStateSchema = /* @__PURE__ */ z.enum([
  'queued',
  'ready',
  'running',
  'blocked',
  'review',
  'merge',
  'merged',
  'done',
  'discarded',
  'failed',
  'cancelled',
  'redesign',
])
export type TeamBoardTaskState = z.infer<typeof teamBoardTaskStateSchema>
export const teamPrioritySchema = /* @__PURE__ */ z.enum(['urgent', 'high', 'normal', 'low'])
export const teamSizeSchema = /* @__PURE__ */ z.enum(['S', 'M', 'L', 'XL'])
export const teamStallReasonSchema = /* @__PURE__ */ z.enum([
  'noProgress',
  'outOfSteps',
  'rateLimited',
  'usageLimited',
  'providerDown',
  'crashed',
])
export const teamIntegrationFlowSchema = /* @__PURE__ */ z.enum([
  'full',
  'reviewAutomatically',
  'manual',
])
export const teamOnStallSchema = /* @__PURE__ */ z.enum(['reassign', 'ask', 'stop'])
export const teamSharedFileSchema = /* @__PURE__ */ z.strictObject({
  pattern: path,
  kind: z.enum(['text', 'json-table', 'changelog']),
  // Named regions (folding markers or anchors) that lease and predict
  // independently; whole-file work still overlaps every region (M96d).
  regions: z.optional(
    z
      .array(z.string().check(z.minLength(1), z.maxLength(TEAM_SCHED_ID_MAX_CHARS)))
      .check(z.maxLength(TEAM_BOARD_MAX)),
  ),
})
export type TeamSharedFile = z.infer<typeof teamSharedFileSchema>

// Missing `on` is resolved from the dependency's workspace mode by the board,
// never guessed as `merged` for every task by the boundary parser. `stacked`
// starts the dependent from its dependency's finished head (M96d).
export const teamDependencySchema = /* @__PURE__ */ z.strictObject({
  task: id,
  on: z.optional(z.enum(['merged', 'done', 'stacked'])),
})
export const teamSchedulerFieldsSchema = /* @__PURE__ */ z.strictObject({
  key: z.optional(id),
  depends_on: z.optional(z.array(teamDependencySchema).check(z.maxLength(TEAM_BOARD_MAX))),
  priority: z._default(teamPrioritySchema, 'normal'),
  size: z._default(teamSizeSchema, 'M'),
  writes: z.optional(paths),
  overlap: z._default(z.enum(['serialize', 'allow']), 'serialize'),
  // Roles besides the task's own whose free lanes may steal it, under the
  // stolen policy both roles admit (M96d cross-role stealing).
  alt_roles: z.optional(z.array(id).check(z.maxLength(TEAM_BOARD_MAX))),
})
export type TeamSchedulerFields = z.infer<typeof teamSchedulerFieldsSchema>

export const teamAttemptRefSchema = /* @__PURE__ */ z.strictObject({
  taskId: id,
  attempt: attemptNumber,
})
export const teamWriteSetLeaseSchema = /* @__PURE__ */ z.strictObject({
  workspaceId: id,
  holder: teamAttemptRefSchema,
  paths,
  exclusiveWriter: z.boolean(),
  inheritedFrom: z.optional(teamAttemptRefSchema),
})
export type TeamWriteSetLease = z.infer<typeof teamWriteSetLeaseSchema>

// Separate proof from the user's decision; child/group exit is no proof that
// every descendant ended. No cross-window endpoint or hint is evidence here.
export const teamRetirementSchema = /* @__PURE__ */ z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('proved'), method: z.enum(['windowsJob', 'linuxCgroup']) }),
  z.strictObject({ kind: z.literal('userDecision') }),
])
export const teamAttemptUsageSchema = /* @__PURE__ */ z.strictObject({
  inputTokens: count,
  cachedInputTokens: count,
  outputTokens: count,
  reasoningTokens: count,
  modelCalls: count,
  costUsd: legacyUsdSchema,
  accuracy: z.enum(['reported', 'estimated']),
})
export const teamAttemptSchema = /* @__PURE__ */ z
  .strictObject({
    number: attemptNumber,
    entryId: id,
    agentProfileId: id,
    modelId: id,
    kind: z.enum(['engine', 'museCode', 'external']),
    state: z.enum(['running', 'retiring', 'retired', 'uncertain', 'interrupted']),
    startedAt: count,
    endedAt: z.optional(count),
    retirement: z.optional(teamRetirementSchema),
    stallReason: z.optional(teamStallReasonSchema),
    usage: teamAttemptUsageSchema,
  })
  .check(
    z.refine(
      (value) =>
        (value.state !== 'retired' ||
          (value.retirement !== undefined && value.endedAt !== undefined)) &&
        (value.retirement === undefined || value.state === 'retired') &&
        (value.endedAt === undefined || value.endedAt >= value.startedAt),
    ),
  )
export type TeamAttempt = z.infer<typeof teamAttemptSchema>

export const teamBoardTaskSchema = /* @__PURE__ */ z
  .strictObject({
    ...teamSchedulerFieldsSchema.shape,
    id,
    workspaceId: id,
    parentSessionId: id,
    roleId: id,
    state: teamBoardTaskStateSchema,
    held: z.boolean(),
    createdAt: count,
    readyAt: z.optional(count),
    unmetSinceMs: z.optional(count),
    /** Board-owned loan; authorization pins the assignment, candidate and worker identity. */
    loan: z.optional(
      z.strictObject({
        candidateId: id,
        mainRole: id,
        authorization: text,
        attempt: count.check(z.positive()),
      }),
    ),
    recallAskedAtMs: z.optional(count),
    handoff: z.optional(teamHandoffRecordSchema),
    blockedReason: z.optional(text),
    branch: z.optional(path),
    currentAttempt: count,
    attempts: z.array(teamAttemptSchema).check(z.maxLength(TEAM_SCHED_HISTORY_MAX)),
    // Reassignments and review rounds are counted, never capped: the work
    // continues until it converges or the person stops it (D121).
    reassignments: count,
    reviewRounds: count,
    // The stacked dependency heads this task started from; a changed head
    // refreshes the dependent at its next attempt boundary (M96d).
    stackBases: z.optional(
      z
        .array(
          z.strictObject({
            task: id,
            base: z.string().check(z.minLength(1), z.maxLength(TEAM_SCHED_ID_MAX_CHARS)),
          }),
        )
        .check(z.maxLength(TEAM_BOARD_MAX)),
    ),
    // The integration head this task's branch was last based on; a moved
    // head refreshes the waiting branch at its next attempt boundary,
    // with review carry-over on exact deltas (M96d). Unrecorded tasks
    // keep M96c's behaviour: no refresh is ever due.
    integrationBase: z.optional(
      z.string().check(z.minLength(1), z.maxLength(TEAM_SCHED_ID_MAX_CHARS)),
    ),
  })
  .check(
    z.refine(
      (task) =>
        (task.state !== 'blocked' || task.blockedReason !== undefined) &&
        (task.handoff === undefined ||
          (task.handoff.taskId === task.id && task.handoff.roleId === task.roleId)) &&
        task.attempts.every((attempt, index) => attempt.number === index + 1) &&
        task.currentAttempt === task.attempts.length,
    ),
  )
export type TeamBoardTask = z.infer<typeof teamBoardTaskSchema>

/** The window that owns the board: its birth and process lease (M96c). */
export const teamBoardOwnerSchema = /* @__PURE__ */ z.strictObject({
  windowInstanceId: id,
  windowStartedAt: count,
  pid: z.optional(count),
  processStart: z.optional(text),
  released: z._default(z.boolean(), false),
})
export type TeamBoardOwner = z.infer<typeof teamBoardOwnerSchema>

const terminalStates: ReadonlySet<string> = new Set([
  'merged',
  'done',
  'discarded',
  'failed',
  'cancelled',
  'redesign',
])
// Bound open tasks separately from retained terminal rows.
export const teamBoardSchema = /* @__PURE__ */ z
  .strictObject({
    workspaceId: id,
    windowInstanceId: id,
    owner: z.optional(teamBoardOwnerSchema),
    paused: z.boolean(),
    tasks: z.array(teamBoardTaskSchema).check(z.maxLength(TEAM_SCHED_HISTORY_MAX)),
    borrowCooldowns: z.optional(
      z
        .array(z.object({ candidateId: id, endedAtMs: count }))
        .check(z.maxLength(TEAM_SCHED_HISTORY_MAX)),
    ),
  })
  .check(
    z.refine(
      (board) =>
        new Set(board.tasks.map((task) => task.id)).size === board.tasks.length &&
        board.tasks.every((task) => task.workspaceId === board.workspaceId) &&
        board.tasks.filter((task) => !terminalStates.has(task.state)).length <= TEAM_BOARD_MAX,
    ),
  )
export type TeamBoard = z.infer<typeof teamBoardSchema>

// The scheduler checks attempt identity before mutation. Even a stale usage
// event is charged to its original attempt. Events contain data, not prompts.
const eventBase = { workspaceId: id, taskId: id, attempt: attemptNumber, at: count }
export const teamSchedulerEventSchema = /* @__PURE__ */ z.discriminatedUnion('kind', [
  z.strictObject({ ...eventBase, kind: z.enum(['ready', 'started', 'diverging', 'landed']) }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('reassigned'),
    fromEntryId: id,
    toEntryId: id,
    reason: teamStallReasonSchema,
  }),
  z.strictObject({ ...eventBase, kind: z.enum(['blocked', 'candidateReturned']), reason: text }),
  z.strictObject({
    ...eventBase,
    kind: z.literal('predictedConflict'),
    otherTaskId: id,
    otherAttempt: z.optional(attemptNumber),
    paths,
  }),
  z.strictObject({ ...eventBase, kind: z.literal('usage'), usage: teamAttemptUsageSchema }),
])
export type TeamSchedulerEvent = z.infer<typeof teamSchedulerEventSchema>

export const teamRescheduleSchema = /* @__PURE__ */ z.strictObject({
  task_ids: z.array(id).check(z.minLength(1), z.maxLength(TEAM_BOARD_MAX)),
  priority: z.optional(teamPrioritySchema),
  hold: z.optional(z.boolean()),
  depends_on: z.optional(z.array(teamDependencySchema).check(z.maxLength(TEAM_BOARD_MAX))),
})
export const teamMergeOptionsSchema = /* @__PURE__ */ z.strictObject({
  task_id: id,
  on_conflict: z._default(z.enum(['rework', 'markers']), 'rework'),
})

export const teamTrafficMetricsSchema = /* @__PURE__ */ z
  .strictObject({
    period: z.enum(['today', 'week', 'allTime']),
    roleId: z.optional(id),
    entryId: z.optional(id),
    agentProfileId: z.optional(id),
    busySlotMs: amount,
    availableSlotMs: amount,
    queueDepth: z
      .array(z.strictObject({ at: count, ready: count, blocked: count }))
      .check(z.maxLength(TEAM_SCHED_HISTORY_MAX)),
    waitMedianMs: z.nullable(amount),
    waitP90Ms: z.nullable(amount),
    writingTasks: count,
    predictedConflicts: count,
    landings: count,
    mergeConflicts: count,
    reworkRounds: count,
    reassignments: count,
    candidatesReturned: count,
    mergedChanges: count,
    reportedCostUsd: legacyUsdSchema,
    estimatedCostUsd: legacyUsdSchema,
    reportedTokens: count,
    estimatedTokens: count,
    timeToMergeMedianMs: z.nullable(amount),
  })
  .check(z.refine((metrics) => metrics.busySlotMs <= metrics.availableSlotMs))
export type TeamTrafficMetrics = z.infer<typeof teamTrafficMetricsSchema>

const forbiddenEnvironmentNames: ReadonlySet<string> = new Set([
  ...HOOK_FORBIDDEN_ENV_NAMES,
  ...EXEC_CHILD_ENV_DROP,
])
const environmentName = /* @__PURE__ */ z.string().check(
  z.maxLength(HOOK_MANAGED_ENV_NAME_MAX_CHARS),
  z.regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
  z.refine(
    (name) => !isCredentialVariable(name) && !forbiddenEnvironmentNames.has(name.toUpperCase()),
    { error: () => UI_TEXT.teamRunners.environmentNotice },
  ),
)
export const runnerSchema = /* @__PURE__ */ z.strictObject({
  id,
  // SSH alias or user@host, never an option, whitespace or a shell fragment.
  destination: z
    .string()
    .check(
      z.maxLength(TEAM_SCHED_ID_MAX_CHARS),
      z.regex(/^(?:[A-Za-z0-9_][A-Za-z0-9_.-]*@)?[A-Za-z0-9_][A-Za-z0-9_.-]*$/),
    ),
  port: z.optional(z.int().check(z.gte(1), z.lte(RUNNER_PORT_MAX))),
  os: z.enum(['linux', 'darwin', 'win32']),
  workFolder: path,
  maxJobs: z.int().check(z.gte(1), z.lte(RUNNER_MAX_JOBS)),
  labels: z.array(id).check(z.maxLength(RUNNER_LABELS_MAX)),
  commandClasses: z
    .array(z.enum(['tests', 'builds', 'typeChecks', 'declared']))
    .check(z.minLength(1), z.maxLength(RUNNER_LABELS_MAX)),
  setupCommand: text,
  cacheKey: id,
  environmentNames: z._default(
    z.array(environmentName).check(z.maxLength(HOOK_MANAGED_ENV_MAX_NAMES)),
    [],
  ),
})
export type Runner = z.infer<typeof runnerSchema>
export const runnersSchema = /* @__PURE__ */ z.array(runnerSchema).check(
  z.maxLength(RUNNER_CONFIG_MAX),
  z.refine((runners) => new Set(runners.map((runner) => runner.id)).size === runners.length),
)
// --- End Team scheduler region. ---

/* M96 Roles configuration schemas live here directly: `teamConfig.ts` was
   folded back in when main's self-contained `team.ts` won the merge. */
