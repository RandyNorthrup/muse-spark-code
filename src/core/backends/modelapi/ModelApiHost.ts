import { failureForLog } from '../musecode/logText'
import { isRequestNotSent } from '../../refusal'
import { UserRefusalError } from '../../refusal'
import { isPaidStop } from '../../refusal'
import { isSpendLedgerError } from '../../paid/spendLedgerError'
import {
  billingKeyDigest,
  conversationOwnerSchema,
  payerCredentialSchema,
  resolveAttemptBillingRoute,
  type AttemptFeature,
  type BillingRoute,
  type PayerCredential,
  type ConversationOwner,
} from './billingRoute'
import type { AccountRequestPort, AccountRequestLease } from '../../accounts/requestWriter'
import { parseUsd as accountUsd } from '../../../shared/accountUsd'
import { rateLimitResetAt } from '../../../shared/retryPolicy'
import type { HardwareStop } from '../../maker/guard/hardwareCommands'
import { createHardwareContexts } from '../../maker/hardwareContext'
import { HardwareApproval } from '../../maker/ports'
import { SessionHardwareGuard, type HardwareBinding } from '../../maker/sessionGuard'
import {
  hardwareAction,
  hardwareTargets,
  isHardwareStop,
  hardwareStop,
} from '../../maker/guard/hardwareCommands'
import {
  isHardwareWorkspace,
  isPositivelyHardwareWorkspace,
  hardwareShellNote,
} from '../../maker/guard/shellPolicy'
import { parseShell } from '../../maker/guard/shellParse'
import type { HardwareContext } from '../../maker/guard/httpCommands'
import { StorageRefusalError } from '../../checkpoints/storageRefusal'
import type { GitDraftOutputPort } from '../../git/gitText'
import type * as CodeIntelEntry from './codeIntelEntry'
import type * as ModelApiTools from './modelApiToolsEntry'
import {
  costField,
  foldChildCost,
  newTally,
  pathRefusal,
  settleCost,
  type CostTally,
} from './modelApiAcpEntry'
import { Usd, type UsdAmount, sumUsd, multiplyUsd, isPositiveUsd } from '../../../shared/usd'
import { toEpochMs, type EpochMs } from '../../../shared/epochMs'
import {
  freezePaidQuote,
  isSamePaidQuote,
  type PaidQuote,
  type PaidUseDecision,
  type SearchSettlement,
  modelApiPaidTier,
  type PaidUseRequest,
  scheduledRunPrice,
  type SubagentTaskConfirmation,
  type SubagentUsage,
} from '../../../shared/paid'
import { redactDiagnosticEvent, redactSecrets, scrubRefusalLeak } from '../../redact'
import {
  sideCallBody,
  structuredCompaction,
  type SideCallAttempt,
  type StructuredOutputDeps,
} from './structuredOutput'
import { notify } from '../../events/notify'
import type { ResponseAttemptOutcome } from './transport'
import { isParallelRead, scheduleTools } from './toolScheduler'
import { RepeatGuard } from './repeatGuard'
import { toolRepeatKey } from '../../judge/fast/reflex/loop'
import { recordPaidUse } from '../../paid/paidFeatures'
import type { RecordedCall, UsageRecording, UsageScopeReader } from '../../usage/recording'
import type { UsageBudgetRead } from '../../usage/usageService'
import type { PlanUsageRow, SubscriptionUsage } from '../../../shared/usage'
import { finishedAgentEvidence } from '../../agent/agentEvidence'
import type { AgentEvidence } from '../../../shared/agentEvidence'
import { endedOutcome, agentStopReason } from '../../../shared/agentOutcome'
import { buildAgentReceipt, agentFilesFromPatch } from '../../../shared/agentReceipt'
import { continuationNote, recoveryRefusal } from '../../../shared/agentRecovery'
import type { ModelApiSchedules } from './schedulesEntry'
import {
  RecordingReader,
  RecordingScope,
  recordOperation,
  recordProjection,
  type ContentRead,
} from '../../context/recordingReader'
import { VaultTaintSession, vaultProvenance } from '../../vault/taint'
import type { VaultTaint } from '../../../shared/vault'
// The Model API backend (PLAN.md D1, M7): sessions held in this process,
// each a replayed conversation on `POST /v1/responses` (stateless reasoning
// replay, `store: false`) with the in-process tool harness, the permission
// engine and the approval / question cards of the transcript. Emits the
// same AgentEvents as the Muse Code host, so nothing above it changes.
// Sessions live for the host's lifetime (this VS Code window).

import { Buffer } from 'node:buffer'
import type { ArgumentPreview, ArgumentPreviewCapabilities } from './argumentPreview'
import { declaredPreviewFields } from './previewFields'
import { createHash, randomUUID } from 'node:crypto'
import { prepareShellSidecar, removeShellSidecar } from '../../shellSidecar'
import { homedir, tmpdir } from 'node:os'
import * as z from 'zod/mini'
import type {
  AgentEvent,
  ApprovalSubject,
  ElicitationField,
  ElicitationReply,
  ItemSnapshot,
  QuestionAnswer,
  TodoItem,
} from '../../../shared/agentEvents'
import {
  AGENT_SOURCE_LABELS,
  IS_AUTO_COMPACTION_EVALUATED,
  AUTO_COMPACTION_MEMORY_PATH_PREFIX,
  MODEL_API_PRICES_PER_MILLION,
  TOKENS_PER_MILLION,
  SETTING_DEFAULTS,
  type MEDIA_AUDIO_ACTION_OPTIONS,
  AUTH_REQUIRED_ERROR_KIND,
  CREDENTIAL_STORE_ERROR_KIND,
  CHATGPT_PLAN_LIMIT_ERROR_KIND,
  MODEL_API_BUDGET_ERROR_KIND,
  RATE_LIMITED_ERROR_KIND,
  AUTO_REVIEW_ROW_TOOL,
  AUTO_REVIEWER_RECENT_CALLS,
  BACKGROUND_INITIATOR_USER,
  type CheckCommandSetting,
  CACHE_TTL_MS_12H,
  CACHE_TTL_MS_1H,
  CACHE_TTL_MS_24H,
  CACHE_TTL_MS_5M,
  type CheckSkip,
  CLARIFICATION_MAX_CHARS,
  CODE_INTEL_MODEL_TEXT,
  CONVERSATION_MODEL_TEXT,
  CODE_INTEL_TOOLS,
  COMPACTION_SUMMARY_MAX_TOKENS,
  COMPACTION_SUMMARY_WINDOW_FRACTION,
  isConstraintPinningEvaluated,
  NO_COMPACTABLE_HISTORY,
  OPENAI_CACHE_WRITE_12H_MULTIPLE,
  type CodeIntelTool,
  CONTEXT_PRESSURE_HIGH,
  CONTEXT_PRESSURE_MEDIUM,
  CONTRIBUTOR_MODEL_SUFFIX,
  DEFAULT_EFFORT,
  DEFAULT_MODEL_ID,
  FILE_REFUSAL_MODEL_TEXT,
  GOAL_STATUS,
  type GoalCommandVerb,
  HOOK_MODEL_READ_TOOLS,
  HOOK_NOTIFICATION_DELAY_MS,
  HOOK_ON_FAILURE_MAX_DEPTH,
  NON_BILLABLE_HTTP_REJECTIONS,
  HTTP_TOO_MANY_REQUESTS,
  HTTP_UNAUTHORIZED,
  IDE_MCP_SERVER_NAME,
  MCP_ELICITATION_TIMEOUT_MS,
  MILLISECONDS_PER_SECOND,
  MEMORY_INDEX_FILE,
  type MemoryScope,
  MODEL_API_CLOSE_SETTLE_MS,
  MODEL_API_CONTEXT_BYTES_PER_TOKEN,
  MODEL_API_CONTEXT_WINDOW,
  MODEL_API_TEXT_BUDGET_TOKENS,
  MODEL_API_HOOK_PROVIDER,
  MODEL_API_LEGACY_CONTEXT_MODELS,
  MODEL_API_MAX_OUTPUT_TOKENS,
  ACCOUNT_DEFAULT_ID,
  MODEL_API_BASE_URL,
  MODEL_API_MEDIA_PER_REQUEST,
  isModelApiModelId,
  MODEL_API_MODEL_TEXT,
  MCP_POOL_MODEL_TEXT,
  MODEL_API_OUTPUT_ENCODING,
  MODEL_API_OUTPUT_MEDIA_TYPE,
  MODEL_API_PDF_PAGE_IMAGES,
  isRetryableStreamCode,
  MODEL_API_SERVER_NAME,
  MODEL_API_SUBAGENT_TOOLS,
  MODEL_API_TOOLS,
  MODEL_API_VERSION,
  MODEL_API_WEB_SEARCH_TOOL,
  MODEL_TEXT,
  OUTPUT_REF_PREFIX,
  PACK_MODEL_TEXT,
  PAID_FEATURES,
  PAID_PRICES_USD,
  type PaidFeature,
  PROJECT_SKILLS_DIR_SEGMENTS,
  type PromptCacheRetention,
  QUESTION_OUTCOME_CLARIFIED,
  QUESTION_OUTCOME_DEFERRED,
  REPO_MAP_PROMPT_TRIES,
  MAKER_STOP_DEADLINE_MS,
  WEB_SEARCH_MAX_PER_REQUEST,
  webSearchMaxCallsFor,
  SKILL_FILE_NAME,
  STORED_SESSION_VERSION,
  SUBAGENT_DEPTH,
  SUBAGENT_ID_PREFIX,
  SUBAGENT_RESULT_READY,
  SUBAGENT_RESULT_TEXT_MAX_CHARS,
  SUBAGENT_SUMMARY_MAX_CHARS,
  SUBAGENT_WAIT_DEFAULT_MS,
  stopContinuationLimitFor,
  subagentConcurrencyFor,
  type SubagentAction,
  THEN_RUN_ARGUMENT,
  TOOL_OUTPUT_MAX_CHARS,
  TOOL_RESULT_SPILL_DIR,
  TOOL_ARGUMENT_PREVIEW_INTERVAL_MS,
  TOOL_STATUS_INTERRUPTED,
  THINKING_OFF_EFFORT,
  UI_TEXT,
  USER_SHELL_ITEM_KIND,
  VERIFY_COMMAND_RULE_KEY,
  VERIFY_NOTE_MAX_CHARS,
  VERIFY_TOOLS,
  WEB_FETCH_SUBJECT_KIND,
  CODEC_IMAGE_WITHOUT_VISION,
  TEAM_COLLECT_WAIT_MAX_SECONDS_ENGINE,
  TEAM_TOOL_NAMES,
} from '../../../shared/constants'
import {
  BROWSER_CHECK_SUBJECT_KIND,
  BROWSER_CHECK_WIDEN_SUBJECT_KIND,
} from '../../../shared/browserCheckConstants'
import { fill, formatNumber, numberFormat, plural, uiLocale } from '../../../shared/l10n/text'
import { unknownModelRefText } from '../../unknownModel'
import type { UnattendedRun, ScheduledAgentSession } from '../../schedules/unattended'
import { SessionOwner, type SessionToken } from '../../schedules/sessionOwner'
import {
  type ProvenanceLedger,
  contentHash,
  type ContentSource,
  type ProvenanceEntry,
} from '../../schedules/provenance'
import type { ScheduleApprovalAction } from '../../../shared/scheduleV2'
import { mspApprovalMode, APPROVAL_MODES, type ApprovalMode } from '../../../shared/permissionModes'

import type { LegalScanRunner } from '../../../shared/legal'
import {
  type ScheduleCadence,
  type ScheduledPrompt,
  type ScheduleRunConfirmation,
  type ScheduleStore,
} from '../../../shared/schedule'
import {
  type AgentHost,
  type AgentSession,
  type ApprovalDecision,
  type CompactOutcome,
  type DocumentPart,
  type GoalCommand,
  type GoalCommandOutcome,
  type GoalRefusal,
  GoalRefusedError,
  type HostExit,
  type HostInfo,
  type ImagePart,
  type ListSessionsOptions,
  type LoadedSession,
  type ModelSummary,
  type OutputPage,
  type OutputPageRequest,
  type QueuedMessageRef,
  type SentImage,
  type SessionEventListener,
  type SessionHistoryOutcome,
  type SessionMcpHttpServer,
  type SessionListEvent,
  sessionRecordsPage,
  type SessionPage,
  type SessionRecord,
  type SkillSummary,
  type StartSessionOptions,
  SteerRefusedError,
  PromptSettledError,
  SessionNotFoundError,
  type TurnPart,
  type TurnSubmission,
  type WithdrawOutcome,
} from '../../agent/agentBackend'
import type { QuestionReply } from '../../../shared/questions'
import type { ContextIo } from '../../context/contextFiles'
import {
  type AgentDefinition,
  type AgentRuntime,
  narrowApprovalMode,
  narrowTools,
  resolveAgentEffort,
  resolveAgentModel,
} from '../../context/customAgents'
import {
  type BundledSkillsSource,
  type SkillDefinition,
  type SkillSource,
  skillBodyForModel,
} from '../../context/skills'
import { WorkspaceContext } from '../../context/workspaceContext'
import { wireWordForLog, type CoreLogger } from '../../logging'
import type { ModelRow } from '../../providers/modelFilters'
import { textFileInput } from '../../textAttachment'
import { withDeadline } from '../../timeouts'
import { isProtectedPath } from '../../protectedPaths'
import { isSamePath } from '../../paths'
import { ShellEntryError } from '../../shellResult'
import { confineWorkspacePath, isBelow } from '../../workspacePath'
import { pathModule } from '../../workspaceRoot'
import type { CheckScope, RunSnapshot } from './verifyLedger'
import type * as ModelApiVerify from './modelApiVerifyEntry'
import { WorkspaceEdits, type WorkspaceEditRecorder } from '../../verify/workspaceEdits'
import { fingerprint } from '../../verify/fingerprint'
import type { McpTool } from '../../mcp'
import type { WebFetcher, WebFetchResult } from '../../web/webFetch'
import type { BrowserCheckHost } from '../../browser/browserTool'
import type { CheckAdmission } from '../../browser/browserRun'
import { browserCheckRestricted } from './browserCalls'
import type { WebFetchFailure } from '../../web/fetchFailure'
import type { JudgeAdvisory, JudgeFence } from '../../judge/use'
import type { ModelApiJudgeConnection, ModelApiSideResponse } from '../../judge/same/modelApiSource'
import type { FinishedToolOutput, FinishedTurnTexts } from '../../judge/fast/turnEnd'
import type { FastDecisionPin } from '../../judge/fast/turnRecord'
import type * as ModelApiFast from './modelApiFastEntry'
import type { InspectSessionBinding } from '../../judge/fast/inspectExec'
import type * as ModelApiB1 from './modelApiB1Entry'
import { approvalHost } from '../../web/hostName'
import type { PageUrlCheck } from '../../web/pageUrl'
import {
  IndexLineStoppedError,
  type MemoryStore,
  type MemoryWrites,
  type MemoryIo,
} from '../../memory/memoryStore'
import type { CodeIntelDeps } from '../../codeIntel/codeIntelQuery'
import { CodeIntelRefusal } from '../../codeIntel/codeIntelRefusal'
import { codeIntelToolOf } from '../../codeIntel/definitions'
import type { LanguageServiceHost } from '../../codeIntel/languageService'
import type { RenamePlanResult } from '../../codeIntel/rename'

import type { PermissionSettings } from '../../permissionSettings'
import { ReviewBreaker } from './autoReviewer'
import type {
  runHookModelTurn as RunHookModelTurn,
  reviewPaidCall as ReviewPaidCall,
} from './reviewerEntry'
import type {
  createForeignHookAdapter as CreateForeignHookAdapter,
  PluginHostDeps,
} from './foreignHooksEntry'
import type * as HookRuntime from './hookRuntimeEntry'
import type * as ModelHooksRuntime from './modelApiHooksEntry'
import { isCredentialStoreDown } from '../../../host/auth/credentialStore'
import {
  type ConfirmedModelRequest,
  MissingApiKeyError,
  type ResponseObservation,
  type ProviderClient,
  ModelApiError,
  isModelApiError,
  type RetryBudget,
  type RetryNotice,
  type ResponseAttemptGuard,
} from './client'
import { canRetryWithinBudget } from './transport'
import { refusalOf } from './providerRefusal'
import { isPersonRetryCap } from '../../../shared/retryPolicy'
import { noRetryBudget } from './transport'
import {
  type GoalContext,
  goalInstructions,
  goalProgress,
  isGoalActive,
  toSessionGoal,
  withTokensUsed,
} from './goals'
import type { GoalRecord } from './goalRecord'
import { type EnvironmentFacts, instructionsFor, localPromptDate } from './instructions'
import type {
  ForeignDispatchContext,
  ForeignHookAdapter,
  HookDefinition,
  HookDispatch,
  HookEvent,
  HookReplacement,
} from './hooks'
import { toolMatcherNames } from './hookNames'
import { planDefaultEffort, planFastTier, planOfferedLevels } from './planFacts'
import {
  replayOrigins,
  replayProducer,
  type ReplayProducer,
  effortForPolicy,
  metaResolvedModel,
  minOutputTokensForPolicy,
  modelPolicyFor,
  modelPricedUsage,
  requestImageCount,
  outputLimitFor,
  type ModelResolver,
  type ResolvedModel,
  type ModelClient,
} from './modelPolicy'
import type { HookMcpOutcome, HookModelTurn, HookModelDailyBudget } from './hookHandlers'
import { backgroundNoteId, estimatePackTokens } from './observationPack'
import { resolveCompactionDefaults, type CompactionUserOverrides } from './compactionDefaults'
import {
  boundToolResultText,
  callOutputItem,
  capRefusalReason,
  cutNotice,
  fixedHarnessText,
  canRecoverOverflow,
  limitsForByteGuard,
  parsePromptTooLong,
  toolNoteItem,
  validateToolResultCap,
  withCutNotice,
  type BoundToolResult,
  type ToolResultCut,
  type ToolResultLimits,
} from './toolResultBound'
import { admitResource, inResourceClass } from '../../resources/admission'
import type { ResourceLease } from '../../resources/launch'
import {
  type BudgetBase,
  type BudgetFit,
  type OwnedSessionBudgetScope,
  estimateInput,
  fitRequest,
  requestParts,
  SessionBudgetExceededError,
  ModelCallLimitError,
  type WrapUpFailedKind,
  wrapUpFailedLimit,
} from './sessionBudget'

import { estimateCostUsd, formatUsd } from '../../usage/insights'

import { runLegalScanCall } from './legalScanTool'
import { runToolchainsCall, type ToolchainsReader } from '../../tools/toolchains'
import { toolHookInput, toolHookOutput } from './toolHookPayload'
import {
  afterAgentThoughtFields,
  beforeToolSelectionFields,
  createFileChangedThrottle,
  dispatchElicitationHooks,
  dispatchElicitationResultHooks,
  emptyExtensionDispatch,
  extensionHookPayload,
  fileChangedFields,
  instructionsLoadedFields,
  isToolAllowedBySelection,
  modelSwitchFields,
  messageDisplayFields,
  isFileChangedWatched,
  permissionDeniedFields,
  taskFields,
  teammateIdleFields,
  userPromptExpansionFields,
  type ElicitationHookFire,
  type ExtensionHookContext,
  type ExtensionHookDefinition,
  type ExtensionHookDispatch,
  type ExtensionHookEvent,
  type FileChangedThrottle,
} from './extensionHooks'
import type { ImagePlan } from './imageGeneration'
import type * as ModelApiImage from './modelApiImageEntry'
import type * as ModelApiToolRun from './modelApiToolRunEntry'
import type { McpDeclarations, McpTurnStart } from './mcp/declarations'
import {
  cacheMissTokens,
  changedComponents,
  prefixComponentHashes,
  type PrefixComponentHashes,
  promptCacheKey,
} from './promptCache'
import { meterRequestPrefix } from './requestMeters'

import { readImageInfo } from '../../imageDimensions'
import type { ModelPricing } from '../../providers/priceCard'
import type { ModelCapabilities } from '../../providers/capabilities'
import type { FormatQuirks } from '../../providers/presets'
import {
  isReviewerRole,
  isReviewerTool,
  reviewerInstructionsFor,
  reviewerToolRefusal,
} from './reviewer'
import {
  checkPlaybackMarker,
  ensurePlaybackMarker,
  playbackInstructionsFor,
  playbackToolRefusal,
} from './playback'
import { MediaBudget } from './mediaBudget'
import { classifyContextOverflow } from '../../context/overflow'
import {
  AutoCompact,
  compactionSummaryBudget,
  measureAutoCompactRequest,
  type AutoCompactModel,
  type AutoCompactDecision,
} from './autoCompact'
import {
  extractPinnedConstraints,
  mergePinnedConstraints,
  pinnedConstraintsItem,
  withoutPinnedConstraints,
} from './constraintPins'
import {
  AutoCompactionNotAuthorizedError,
  isAutoCompactionNotAuthorizedError,
} from '../../paid/paidConsent'
import type {
  ContextModel,
  ContextOverflowEvent,
  ContextOverflowKind,
} from '../../providers/overflow'
import type { MediaRequestAccounting } from '../../media/mediaCost'
import type { MediaReplayPort, MediaReplaySession } from '../../media/replayMedia'
import type { AttachedMediaPort, MediaClaim } from '../../media/attachedMedia'
import type { ReservePaidExtra } from '../../voice/voiceBatchSeams'
import type { UploadedMediaRef } from '../../../shared/media'
import { heldBackFunctionNames, mcpFunctionDefinition, mcpFunctionName } from './mcp/functions'
import {
  ALLOW_ELICITATION_SEAM,
  describeElicitationForLog,
  type ElicitationHookSeam,
  elicitationFieldNames,
  type ElicitationOutcome,
} from './mcp/elicitation'
import type {
  McpElicitationHandler,
  McpElicitationRequest,
  McpPoolSnapshot,
  McpToolRef,
  McpToolSource,
} from './mcp/pool'
import { isMemoryTool, type PlacedMemoryCall } from './memoryTools'

import {
  APPROVAL_CHOICE_IDS,
  choicesFor,
  isKnownChoice,
  PermissionEngine,
  type PermissionJudgement,
  type PermissionQuery,
  type ToolClass,
  verdictFor,
} from './permissions'
import { describePolicyProblem, type PermissionPolicy, PolicyCache } from './permissionPolicy'
import type { SessionExport } from '../../export/sessionTransfer'
import {
  headerOf,
  recordOf,
  spillName,
  type SessionStore,
  type StoredPendingChildResult,
  type StoredReplayItem,
  type StoredSession,
  type StoredSessionHeader,
} from './sessionStore'
import {
  type BoundedToolText,
  type Citation,
  citationsOf,
  type CreateResponseBody,
  withStrictTools,
  restoreOptionalToolArguments,
  type FunctionCallItem,
  type FunctionOutputPart,
  type FunctionToolDefinition,
  type IncludeField,
  type InputContentPart,
  type InputItem,
  isFunctionCallItem,
  isMessageItem,
  isReasoningItem,
  isTerminalResponseEvent,
  isWebSearchCallItem,
  messageText,
  type OutputItem,
  type ResponseObject,
  type StreamEvent,
  type ToolDefinition,
  type Usage,
  type WebSearchCallItem,
} from './schemas'
import {
  classifyTool,
  type EditFormatter,
  type FormatTarget,
  parseQuestions,
  type ReadMediaFile,
  readSkillArgs,
  toolSearchArgs,
  webFetchArgs,
  type ShellResult,
  parseShellDirectoryReport,
  shellDirectoryTrailer,
  shellOutcome,
  shellText,
  ShellTimeLimit,
  shellToolFor,
  todoWriteArgs,
  toolDefinitions,
  type ToolIo,
  type ToolOutcome,
  type TopTurn,
  type TouchedFiles,
  type TurnCheckpoint,
  type TurnEnd,
  type TurnWrites,
  type VisibleFile,
} from './tools'
import {
  delegationFamily,
  isSubagentTool,
  sendMessageArgs,
  spawnArgs,
  type SpawnArgs,
  statusArgs,
  type SubagentAdmission,
  type SubagentState,
  targetArgs,
  waitArgs,
} from './subagentTools'
import type { TeamStateChange } from '../../team/roster'
import {
  decideTeamConversationMode,
  teamInPlaceRefusalFor,
  TEAM_BOOTSTRAP_MODEL_TEXT,
  type TeamConversationMode,
} from '../../../shared/teamConversation'

import type { TeamCommandRecord, TeamCommandRegistry, TeamToolName } from '../../team/teamTools'
import type { createTeamRuntime } from '../../team/teamEntry'
import type {
  TeamDecisionSource,
  TeamRosterLive,
  TeamStableRole,
  TeamToolRunner,
} from '../../team/teamSeams'
import type { CheckRun, VerifyHooks } from './modelApiVerifyEntry'
import { parseRunChecks, thenRunOf } from './verifyTools'
import { checkCommandLine, checkTimeoutMs } from '../../verify/checkCommands'
import { isCodeLoading } from '../../verify/codeFiles'
import type { EditedFile, PendingReport } from '../../verify/diagnosticsReport'

/** Paid state and usage are injected by the host, never read from workspace settings. */
export interface ModelApiPaidHooks {
  readonly usageRecording?: UsageRecording | undefined
  /**
  Where header observations read their current owner for every observation:
  a host that survives a credential change publishes under the new
  generation, never the retired one. Undefined publishes nothing.
  */
  readonly usageScope?: UsageScopeReader | undefined
  readonly usageKind?: RecordedCall['kind'] | undefined
  /** Headless records paid attempts through its transport settlement tap. */
  readonly hasExternalPaidRecording?: boolean | undefined
  /** Whether a paid feature is on: its machine setting and accepted price. */
  readonly isPaidFeatureOn: (feature: PaidFeature) => boolean
  /** Counts attempts and extra-feature uses for the window. */
  readonly notePaidUse: (
    feature: PaidFeature,
    units: number,
    searchPriceUsd?: UsdAmount | SearchSettlement,
  ) => void
  /**
  The popup before a paid use (M58, PLAN.md D48): true when it is allowed
  always in this workspace or allowed now. `requiresAsking` asks even then.
  `sessionId` is the conversation the use is for (a child task's parent),
  so a host serving several conversations to one client, as the ACP
  agent's does (D62), asks in the right one.
  */
  readonly allowsPaidUse: (
    request: PaidUseRequest,
    requiresAsking: boolean,
    sessionId: string,
  ) => Promise<PaidUseDecision>
  /** Whether the feature is allowed always in this workspace, asking nothing. */
  readonly isPaidUseRemembered: (feature: PaidFeature) => boolean
  /** Child token cost is a subset of the parent's conversation estimate. */
  readonly noteSubagentUsage: (modelId: string, usage: SubagentUsage) => void
  /** One Auto reviewer call's tokens (M78): billed apart from the conversation. */
  readonly noteReviewerUsage: (modelId: string, usage: SubagentUsage) => void
  /**
  One M91 prompt/agent hook run's tokens (D70): billed apart from the
  conversation, on the hookModels tally line. Optional until the host
  wires it: without it, runs are still counted, but no cost settles.
  */
  readonly noteHookModelUsage?: ((modelId: string, usage: SubagentUsage) => void) | undefined
  readonly hookModelDailyBudget?: HookModelDailyBudget | undefined
}

type CompactionAttemptGuard = ResponseAttemptGuard & {
  /** The final body's calibrated input estimate; rebound for every retry/fallback. */
  readonly prepareRequest?: (body: CreateResponseBody, inputTokens: number) => Promise<void>
}

export interface ModelApiHostDeps extends ModelApiPaidHooks, StructuredOutputDeps {
  /** Host restriction at both declaration and dispatch. */
  readonly toolAllowlist?: readonly string[] | undefined
  readonly hostKind?: 'vscode' | 'acp' | 'cli' | 'exec' | undefined
  /** M105-A: M2 binds the attachment choices to the portable sound router in
  dist/media.js. Absent until that lane is integrated; no eager media load. */
  readonly prepareAudioMessage?: (request: {
    readonly sessionId: string
    readonly turnId: string
    readonly modelId: string
    readonly parts: readonly TurnPart[]
    readonly signal: AbortSignal
    /** The model revision the turn began on; checked before any paid dispatch. */
    readonly assertCurrent: () => void
  }) => Promise<PreparedAudioMessage | undefined>
  /** Trusted context adapters (issues, external agents, devices), never tool trust claims. */
  readonly vaultContextProvenance?: (sessionId: string) => VaultTaint
  /** B's channel consults this host-owned snapshot, not a proposal's taint field. */
  readonly noteVaultTaint?: (sessionId: string, taint: VaultTaint) => void
  /** M98: injected same-model source; all paid dispatch admitted by lane A. */
  readonly judge?: JudgeAdvisory | undefined
  readonly allowsAccountPaidUse?: ModelApiHostDeps['allowsPaidUse']
  readonly accountRequests?: AccountRequestPort
  /**
  D107 §9.3: the B1 confine helper binary for this session. Unset, or a
  path that is not there, keeps today's reviewer: B1 never races without
  its confinement, and the helper ships only with certification (§11).
  */
  readonly b1HelperPath?: string | undefined
  /**
  D107 (M125 lane M): the fast judge's one switch
  (`museSpark.judge.fastPathOff`), read at each decision. On keeps the
  same-model caution judge only: no tail note, no triage mark, no effort
  change and no kept entry. Absent reads as off's opposite: the
  deterministic checks run.
  */
  readonly fastPathOff?: (() => boolean) | undefined
  /**
  D107 (M125 lane U): the evaluation pin lane V's arms set, read at
  each fast decision. True forces the decision to apply, false forces
  it not to, undefined runs the verdict. Production passes none.
  */
  readonly fastDecisionPin?: FastDecisionPin | undefined
  readonly client: ProviderClient
  readonly models?: ModelResolver | undefined
  readonly hasMetaCredential?: (() => boolean) | undefined
  /** The gate's Meta-key probe says the credential store itself is dead. */
  readonly isCredentialStoreDown?: (() => boolean) | undefined
  /** Stable sign-in identity permits provider transitions in both directions. */
  readonly subscriptionAccountId?: ConversationOwner | undefined
  readonly conversationOwner?: ConversationOwner | undefined
  /** Resolve a frozen Meta route; paid extras use the pasted-key lane. */
  readonly getBillingRoute?: ((isPaid?: boolean) => Promise<BillingRoute | undefined>) | undefined
  readonly autoCompaction?: (() => boolean) | undefined
  /** User-configured compaction overrides (0/undefined = provider-recommended default, no cap). */
  readonly compactionOverrides?: (() => CompactionUserOverrides) | undefined
  /** Lane E's bounded evaluation override; production uses the certified latch. */
  readonly autoCompactionEvaluated?: (() => boolean) | undefined
  /** RLF-PINNED's bounded evaluation override; production uses the certified latch. */
  readonly constraintPinning?: (() => boolean) | undefined
  /**
  The context-full stop in the installed language. The editor names the
  manual remedies; ACP names the approval, exec the opt-in flag and the
  run budget. Absent, the shared manual sentence is used.
  */
  readonly contextWindowFullText?: string | undefined
  readonly autoCompactModel?: ((modelId: string) => AutoCompactModel | undefined) | undefined
  /** D78 owns price/budget consent and the ledger; absence fails closed. */
  readonly admitAutoCompaction?:
    | ((request: {
        readonly sessionId: string
        readonly turnId: string
        readonly modelId: string
        readonly model: AutoCompactModel
        readonly decision: AutoCompactDecision
        readonly signal: AbortSignal
      }) => Promise<
        | {
            readonly guard: CompactionAttemptGuard
            /** Once per dispatched attempt, including uncertain/failed attempts. */
            readonly settle: (
              modelId: string,
              usage: Usage | undefined,
              outcome: 'returned' | 'uncertain' | 'refused',
            ) => void | Promise<void>
            /** Refund any admitted nonsend and drain its settlement. */
            readonly close?: () => Promise<void>
          }
        | undefined
      >)
    | undefined
  /** M95 registry seam until its client wiring lands on this base. */
  readonly compactionModel?:
    | ((modelId: string) =>
        | {
            readonly contextTokens: ModelRow['contextTokens']
            readonly capabilities: Pick<ModelCapabilities, 'toolCalling'>
            readonly quirks: {
              readonly keepToolsWithHistory: boolean
              readonly reasoningReplay: FormatQuirks['reasoningReplay']
            }
          }
        | undefined)
    | undefined
  /** D78 seam: absent/declined disables summary forks; the returned guard admits every actual POST. */
  readonly admitSummaryFork?:
    | ((
        sourceSessionId: string,
        modelId: string,
        signal: AbortSignal,
      ) => Promise<ResponseAttemptGuard | undefined>)
    | undefined
  /** Registry row plus preset format; absent preserves the known bare Muse window. */
  readonly contextModel?: ((modelId: string) => ContextModel | undefined) | undefined
  /** Classified engine event for the later C2 recovery; this lane never retries overflow. */
  readonly onContextOverflow?: ((event: ContextOverflowEvent) => void) | undefined
  /** Selected M95 model and preset records; unknown BYO records fail closed. */
  readonly modelFacts?: (modelId: string) =>
    | {
        readonly capabilities: ModelCapabilities
        readonly quirks: Pick<FormatQuirks, 'cachedUsageFields'>
      }
    | undefined
  readonly workspaceRoot: string
  readonly platform: NodeJS.Platform
  readonly io: ToolIo
  /** What the rules, skills and memory loaders read through (PLAN.md D27). */
  readonly contextIo: ContextIo
  readonly newId: () => string
  /** Epoch milliseconds. */
  readonly now: () => number
  readonly log: CoreLogger
  /**
  What a host other than the extension says when the per-call helpers
  (dist/modelApiTools.js) cannot load: its own reinstall sentence, since
  "reinstall the extension and reload the window" names the wrong product
  to someone on the agent's package. Unset in VS Code.
  */
  readonly helpersUnavailable?: (() => string) | undefined
  /** Muse Code's personal skill root (PLAN.md D13); undefined without a home. */
  readonly personalSkillsRoot: string | undefined
  /** The skills that ship with the extension (M89, PLAN.md D68); undefined where none ship. */
  readonly bundledSkills?: BundledSkillsSource | undefined
  /** The managed personal agent root (M76); undefined without a home. */
  readonly personalAgentsRoot: string | undefined
  /** VS Code workspace trust: gates rules, skills, memory and the shell (D13). */
  readonly isWorkspaceTrusted: () => boolean
  /** Host-owned unattended context (headless, workers, candidates and remote lanes). */
  readonly isUnattended?: () => boolean
  readonly hardwareContext?: () => HardwareContext
  /** `museSpark.confidentialWorkspace`: contributor-tier agent models are blocked. */
  readonly isConfidentialWorkspace: () => boolean
  /** One explicit yes before a contributor-tier agent model is used (M76). */
  readonly confirmContributorModel: (modelId: string) => Promise<boolean>
  /** Sessions between windows (D14); undefined without workspace storage. */
  readonly store?: SessionStore | undefined
  /** External trials share this parent's spending without saving their temporary DTO as its history. */
  readonly budgetScope?: OwnedSessionBudgetScope
  /** Extension-owned preflight/actual-attempt hooks, composed with budget and child admission. */
  readonly admitResponseAttempt?: ResponseAttemptGuard | undefined
  /** Remaining caller request allowance; absent uses the default turn cap. */
  readonly remainingModelCalls?: (() => number) | undefined
  /** The git facts for the prompt's environment section (D15), read once per session. */
  readonly describeEnvironment: () => Promise<EnvironmentFacts>
  /** Whether a paid feature is on (M33–M35, PLAN.md D30): its setting, and its price accepted. */
  readonly isPaidFeatureOn: (feature: PaidFeature) => boolean
  /** Counts paid uses for the window's tally: searches made, images returned. */
  readonly notePaidUse: (
    feature: PaidFeature,
    units: number,
    searchPriceUsd?: UsdAmount | SearchSettlement,
  ) => void
  /** `museSpark.modelApiPromptCacheRetention`, read per request (M56, PLAN.md D43). */
  readonly promptCacheRetention: () => PromptCacheRetention
  /** `museSpark.modelApiSessionBudgetUsd`, read per request; 0 is no cap (M82). */
  readonly sessionBudgetUsd: () => UsdAmount
  /** M95's selected record, narrowed structurally until its subsystem is integrated. */
  readonly modelCapabilities?: (modelId: string) =>
    | {
        readonly hosted: {
          readonly webSearch:
            | { readonly state: 'yes'; readonly value: { readonly tool: string } }
            | { readonly state: 'no' | 'unknown' }
          readonly maxToolCalls:
            { readonly state: 'yes'; readonly value: true } | { readonly state: 'no' | 'unknown' }
        }
      }
    | undefined
  /** The configured bound, 0 for none of ours, captured once for the session (D86.1). */
  readonly webSearchMaxPerRequest?: () => number
  /**
  Stop-hook continuations in a row (M127, D121: 0 is no limit of ours):
  `museSpark.hooksMaxStopContinuations`, captured once for the session.
  */
  readonly hookMaxStopContinuations?: () => number
  /**
  Running hook commands at once, 0 for all at once as Muse Code does
  (M127): `museSpark.hooksMaxRunningCommands`, read per dispatch.
  */
  readonly hookMaxRunningCommands?: () => number
  /**
  Concurrent subagents (M127, D121: 0 is no limit of ours, a set whole
  count governs as set — NOLIMITSSET: the removed 1–64 range was ours):
  `museSpark.subagentMaxConcurrent`, captured once for the session.
  */
  readonly subagentMaxConcurrent?: () => number
  /** `museSpark.modelApiReplyUsage`, read per reply (M82). */
  readonly showReplyUsage: () => boolean
  /** M106 L1: selected M95 record projection; absent/unknown leaves today's stream unchanged. */
  readonly argumentPreviewCapabilities?:
    ((modelId: string) => ArgumentPreviewCapabilities | undefined) | undefined
  /**
  Observation packing (M73, PLAN.md D49): `museSpark.modelApiObservationPacking`,
  or the M75 eval's `packing` arm. Read when a session is created or
  resumed: true packs that session's outputs for its life; absent or
  false packs nothing and offers no `recall_output`.
  */
  readonly observationPacking?: (() => boolean) | undefined
  /**
  TOOLCAP: `museSpark.modelApiMaxToolOutputBytes`, or the exec run's
  `--max-tool-output-bytes`. The per-result byte guard a person sets;
  absent keeps no guard of ours. Read on every bound so one run can raise it.
  */
  readonly maxToolOutputBytes?: (() => number | undefined) | undefined
  /**
  4-H4: `museSpark.modelApiMcpDeferTokens` — MCP definition tokens
  above which MCP schemas load through `tool_search` instead of
  riding every request. A display/load preference (D121), never a
  work cap: 0 never defers; absent reads the setting's default. Read
  once per user turn, with the turn's catalogue snapshot.
  */
  readonly mcpDeferThresholdTokens?: (() => number | undefined) | undefined
  /**
  `museSpark.modelApiMcpAlwaysLoad`: the MCP servers whose tools stay
  declared while the rest defer. Read once per user turn, as the threshold is.
  */
  readonly mcpAlwaysLoadServers?: (() => readonly string[] | undefined) | undefined
  /** M106, fixed for the session. Lane W binds modelApiParallelReads in every host. */
  readonly strictTools?: () => boolean
  readonly parallelReads?: () => boolean
  /** Lane W binds the selected M95 record's output.maxTokens; absent keeps the legacy cap. */
  readonly modelOutputMaxTokens?: (modelId: string, resolved: ResolvedModel) => number | undefined
  /** Fixed for the session, with an explicit off arm for byte-identical requests. */
  readonly outputContinuation?: () => boolean
  /** Trusted host proof of an unchanged complete result, never an MCP annotation. */
  readonly repeatResultWitness?: {
    readonly observed: (call: FunctionCallItem, outcome: ToolOutcome) => string | undefined
    readonly current: (call: FunctionCallItem, signal: AbortSignal) => Promise<string | undefined>
  }
  /**
  The shell keeps its directory between calls (M91 lane S, PLAN.md D70):
  `museSpark.modelApiShellKeepsDirectory`, read per shell call. Absent or
  false runs every call at the workspace root, as before.
  */
  readonly shellKeepsDirectory?: (() => boolean) | undefined
  /**
  Where the shell's per-session side files live (M91 lane S): the
  extension's temp dir holds one file per session. Tests pass their own;
  the operating system's temp dir is the default.
  */
  readonly shellSidecarDir?: string | undefined
  /** W installs the portable lazy media implementation; absent preserves existing request bytes. */
  readonly createMediaReplay?: (sessionId: string, session: MediaReplaySession) => MediaReplayPort
  /**
  Where the production replay keeps its upload ledger and local
  calibration observations (MONEY017D, D85.2/D85.6). The bundle builds
  `createMediaReplay` from this; absent keeps the established refusal.
  VS Code supplies its global storage, the runtime its agent data folder.
  */
  readonly uploadLedgerDir?: string | undefined
  /**
  `museSpark.mediaUploadExpiryDays` (the runtime's default), read per
  upload; absent keeps the 7-day default.
  */
  readonly uploadExpiryDays?: (() => number) | undefined
  /**
  The host's attached-media registry (M105 lane V): the attach port writes
  video and audio `media` parts, the production replay resolves them to
  their records and approved sources. Absent: a `media` part refuses.
  */
  readonly attachedMedia?: AttachedMediaPort | undefined
  /**
  D78's shared daily ledger, reserving an exact amount for a paid extra
  billed outside a Responses request: Muse Voice's batch transcription
  (lane V seam 4). VS Code and the runtime bind their own daily ledgers;
  absent, such an extra refuses.
  */
  readonly reservePaidExtra?: ReservePaidExtra | undefined
  /**
  The machine-scoped converter path (`museSpark.mediaConverterPath`, the
  runtime's `--media-converter`), read per use; never a workspace value.
  Empty or absent: documented installs only (lane V seam 3B).
  */
  readonly mediaConverterPath?: (() => string | undefined) | undefined
  readonly mediaAudioAction?: (() => (typeof MEDIA_AUDIO_ACTION_OPTIONS)[number]) | undefined
  /**
  Windows: M50's kill-on-close job launcher, prepared on first use, that
  runs the converter under a kernel memory cap (lanes V and VB). Absent or
  undefined, Windows conversion refuses; never an unbounded launch.
  */
  readonly mediaJobExecutable?: (() => Promise<string | undefined>) | undefined
  /**
  The host's private media root in its own storage (lane VB): opened and
  verified once, each conversion's owner-only folder made inside it.
  Absent, conversion refuses; never a shared temporary folder.
  */
  readonly mediaPrivateRoot?: string | undefined
  /** Extension-owned, workspace-local schedules; absent without workspace storage. */
  readonly scheduleStore?: ScheduleStore | undefined
  /** SHA-256 digest of the current SecretStorage key, never its plaintext. */
  readonly getAccountId: () => Promise<string | undefined>
  /** Owned attempt usage observer; receives a per-response delta, not transcript totals. */
  readonly noteResponseUsage?: ((modelId: string, usage: SubagentUsage) => void) | undefined
  /** A fresh snapshot at each session start (M51); disabled means empty. */
  readonly loadHooks?: () => Promise<readonly HookDefinition[]>
  /** The session's spark-hooks.json snapshot (M91 lane E); same gates, empty when disabled. */
  readonly loadExtensionHooks?: () => Promise<readonly ExtensionHookDefinition[]>
  /** Machine hook opt-in is checked again for every dispatch. */
  readonly isHooksEnabled?: (() => boolean) | undefined
  /**
  M91 http hooks (D70): `museSpark.hookHttpAllowedHosts`, read at every
  dispatch. Absent means empty: no http hook runs. Optional until the host
  wires the setting.
  */
  readonly hookHttpAllowedHosts?: (() => readonly string[]) | undefined
  /** The workspace sandbox's network posture, re-read before each HTTP hook. */
  readonly isHookNetworkAllowed?: (() => boolean) | undefined
  /**
  Amp and OpenCode plugin hooks' host side (M91b): M51's allowlisted
  environment and the tree their children run in. Without it they are
  refused by their fail-closed rule.
  */
  readonly pluginHooks?:
    | (Pick<PluginHostDeps, 'containment' | 'bounds'> & {
        readonly env: () => NodeJS.ProcessEnv
      })
    | undefined
  /** Tests can shorten the six-second Notification delay without waiting. */
  readonly hookNotificationDelayMs?: number | undefined
  /**
  Tests give an imported hook's regular-expression match a deadline a
  loaded rig cannot lapse; production keeps HOOK_MATCHER_TIMEOUT_MS.
  */
  readonly hookMatcherTimeoutMs?: number | undefined
  /** Tests can shorten the elicitation form's wait without waiting. */
  readonly elicitationTimeoutMs?: number | undefined
  /** The MCP servers of Muse Code's settings (M50, PLAN.md D42), closed with the host. */
  readonly mcpServers?: McpToolSource | undefined
  /**
  The Elicitation and ElicitationResult hook runs (M91, PLAN.md D70).
  Lane E owns the dispatch; until it lands, the default proceeds every
  request to the form. Tests inject a fake here.
  */
  readonly elicitationHooks?: ElicitationHookSeam | undefined
  /**
  The extension's own IDE tools (`getDiagnostics`), offered in process as
  `mcp__ide__<tool>`, the names Muse Code sessions see them by (M50).
  */
  readonly ideTools?: readonly McpTool[] | undefined
  /** Runtime hardware revocation changes the catalogue at the next request. Workers never receive it. */
  readonly getIdeTools?: (() => readonly McpTool[]) | undefined
  /**
  Muse Code's memory (M49, PLAN.md D41): the memory tools and the
  session-start snapshot; undefined leaves them out.
  */
  readonly memory: MemoryStore | undefined
  /**
  The verify loop (M68, PLAN.md D49): the settings and the editor's
  diagnostics and formatter; undefined leaves it out.
  */
  readonly verify?: VerifyHooks | undefined
  /** Process/window-owned notices; tests constructing a host directly may leave this out. */
  readonly workspaceEdits?: WorkspaceEdits | undefined
  /** An alias's persisted/displayed workspace identity; runtime tool paths stay canonical. */
  readonly sessionWorkspaceRoot?: string | undefined
  /**
  The window's web fetch (M69, PLAN.md D49): resolved, checked and pinned
  in the activation bundle; undefined leaves `web_fetch` out.
  */
  readonly webFetch?: WebFetcher | undefined
  /**
  The window's browser check (M81, PLAN.md D49): the run in the browser's
  own bundle and the user's widened hosts; undefined leaves
  `browser_check` out.
  */
  readonly browserCheck?: BrowserCheckHost | undefined
  /**
  VS Code's language services (M67, PLAN.md D49): the code intelligence
  tools; undefined leaves them out.
  */
  readonly codeIntel?: LanguageServiceHost | undefined
  /**
  The deterministic legal scanner (M97, PLAN.md D76): lane S's scan
  through lane 0's contract; undefined leaves `legal_scan` out.
  */
  readonly legalScan?: LegalScanRunner | undefined
  /**
  The installed toolchains (M110t TA, PLAN.md D90.27): the node's pack
  store through the reader contract; undefined leaves `toolchains` out.
  */
  readonly toolchains?: ToolchainsReader | undefined
  /** `museSpark.modelApiRepoMap`, read per turn: the repo map in the system prompt (M67). */
  readonly isRepoMapInPrompt?: (() => boolean) | undefined
  /**
  M72: admitted before hooks or edits, including queued and scheduled
  turns. M86: whether the turn is recorded, with its own writes, which
  record what its tools write for a restore until `afterTurnRuns`. A child
  turn passes its top turn (spec 3.2): it inherits that turn's decision,
  and it does not run when its own record cannot be made (a rejection).
  */
  readonly beforeTurnRuns?:
    ((sessionId: string, turnId: string, top?: TopTurn) => Promise<TurnCheckpoint>) | undefined
  /** The turn ended (Stop and cancellation alike): its checkpoint ends after its writes. */
  readonly afterTurnRuns?:
    ((sessionId: string, turnId: string, end: TurnEnd) => Promise<void>) | undefined
  /**
  The window's playbook (M116, PLAN.md D96.16): a new child, and a new task
  for one, start through it. Absent (the CLI, the ACP agent, a host with
  no window playbook): they start exactly as before.
  */
  readonly playbook?: SubagentAdmission | undefined
  /**
  The command rules, permission profiles and repository rules (M78,
  PLAN.md D49), read at each call so a change applies at once; undefined
  means none are set.
  */
  readonly permissionSettings?: (() => PermissionSettings) | undefined
  /**
  M96 lane T: the team seams lanes R/A/K own. All optional: without them
  every conversation is single-model, exactly as today.
  - `teamDecisionSource` reads the workspace team and the latest probe
    results (lanes R/K) once per conversation start;
  - `teamRosterData` reads the roles and the live headroom (lanes R/A);
  - `teamRunner` runs delegate/collect/cancel/merge (lanes A/W/I);
  - `isTeamInPlaceActive` reports a running `in-place` worker task (lane W).
  */
  readonly teamDecisionSource?:
    ((orchestratorModelId?: string) => TeamDecisionSource | undefined) | undefined
  readonly teamRosterData?:
    | (() =>
        { readonly stable: readonly TeamStableRole[]; readonly live?: TeamRosterLive } | undefined)
    | undefined
  readonly teamRunner?: TeamToolRunner | undefined
  /** Explicit headless team opt-in; never authorizes the orchestrator's shell or hooks. */
  readonly isTeamTrusted?: (() => boolean) | undefined
  readonly isTeamInPlaceActive?: (() => boolean) | undefined
  /** Drain only state transitions and config edits; ordinary consumption stays in tool results. */
  readonly takeTeamChanges?:
    | ((sessionId: string) => {
        readonly states: readonly TeamStateChange[]
        readonly edits: readonly string[]
      })
    | undefined
}

const NO_ENVIRONMENT: EnvironmentFacts = { git: undefined }
// The memory scope whose notes are workspace files (`.agents/memory`, M49).
const PROJECT_MEMORY_SCOPE: MemoryScope = 'project'
// The skill source whose skills are workspace files (`.agents/skills`, D13).
const PROJECT_SKILL_SOURCE: SkillSource = 'project'

/** No command rules, no profiles: a host built without the settings (M78). */
const NO_PERMISSION_SETTINGS: PermissionSettings = {
  commandRules: [],
  profiles: {},
  profile: '',
  repositoryRules: undefined,
  // D263: the product defaults, as the settings' own defaults read.
  sensitiveReads: null,
  memoryAfterUntrustedAsk: true,
}

/** A request before its prompt-cache fields are added (M56). */
type UnkeyedBody = Omit<CreateResponseBody, 'prompt_cache_key' | 'prompt_cache_retention'>

interface ContentOrigin {
  readonly source: ContentSource
  readonly scope: RecordingScope | undefined
}

interface ReplayItem {
  readonly producer?: ReplayProducer | undefined
  readonly provenance?: VaultTaint | undefined
  readonly turnId: string
  readonly item: InputItem
  readonly userMessageId?: string
  /** The background task whose terminal context this note carries (M46). */
  readonly backgroundTaskId?: string
}

const compactionPathSchema = z.object({ path: z.string() })
const compactionFilesSchema = z.object({
  read: z.array(z.string()),
  modified: z.array(z.string()),
  keptEntries: z.optional(z.int().check(z.nonnegative())),
})

/** A tool-read file until a completed model request has actually carried its media part. */
interface PendingReadFile {
  /** The model's line in its place if a stop drops it first. */
  readonly notDelivered: string
  readonly lead: InputContentPart
  readonly media: InputContentPart
  readonly slots: number
}

type FunctionImagePart = Extract<FunctionOutputPart, { readonly type: 'input_image' }>

function turnMediaSlots(part: ImagePart | DocumentPart): number {
  return part.type === 'image'
    ? 1
    : Math.min(part.pageCount ?? MODEL_API_PDF_PAGE_IMAGES, MODEL_API_PDF_PAGE_IMAGES)
}

// A message steered into the running turn (M87): the one kind taken back without an event.
const STEERED_DISPOSITION = 'steered'

function isImagePart(part: TurnPart): part is ImagePart {
  return part.type === 'image'
}

/** A withdrawn message's picture, as the composer takes it back (M87, as M53's rewind). */
function sentImageOf(part: ImagePart): SentImage {
  return { mediaType: part.mediaType, base64Data: part.base64Data }
}

interface PendingNote {
  readonly text: BoundedToolText
  readonly backgroundTaskId?: string
}

interface TranscriptItem {
  readonly turnId: string
  readonly item: ItemSnapshot
}

/** One Model API child: a private session with its own replay and transcript. */
interface ChildRecord {
  resourceStop?: AbortController | undefined
  resourceLease?: ResourceLease | undefined
  evidence: AgentEvidence
  readonly id: string
  readonly role: string
  readonly objective: string
  /** The custom agent the spawn named (M76); undefined runs with the session's own prompt. */
  readonly agentId: string | undefined
  readonly itemId: string
  readonly parentTurnId: string
  readonly session: ModelApiSession
  readonly startedAt: number
  state: SubagentState
  result:
    { readonly summary: string; readonly text?: string; readonly errorKind?: string } | undefined
  terminal: string | undefined
  usage: {
    inputTokens: number
    outputTokens: number
    cachedTokens: number
    reasoningTokens: number
  }
  /** The goal active when this child's current turn began, never a later replacement. */
  chargedGoalId: string | undefined
  /** Already displayed cost; the child settles its own resolved provider price. */
  costUsd: UsdAmount
  /** The child's settled cost at the last fold into the parent's answer tally. */
  mark: UsdAmount
  readonly waiters: Set<() => void>
  readonly pendingMessages: string[]
  followupAfterStop: string | undefined
  /** New consent waiting for an interrupted prior turn to finish; never persisted. */
  nextTaskGrant: ChildTaskGrant | undefined
  /** Any state change invalidates a modal opened before it. */
  revision: number
  /**
  The file policy's revision at the spawn's admission (M78, the RV78g
  review): the child's results quote what it read since, so they reach
  the parent's model only while the policy is still that revision.
  Undefined for a child saved before revisions were recorded.
  */
  readonly policyRevision: string | undefined
}

/** One consented child task; only in memory, never in the session snapshot. */
interface ChildTaskGrant {
  readonly paidRequest?: PaidUseRequest
  /** Captured at task admission; never replaced by a later session's authority. */
  readonly scheduleAuthority?: {
    readonly owner: SessionOwner
    readonly token: SessionToken
    readonly run: UnattendedRun
  }
  /** The model the child runs on: a custom agent's own, else the session's. */
  readonly modelId: string
  /** The session's model when the grant was approved; a later switch ends the task. */
  readonly parentModelId: string
  readonly keyDigest: string
  readonly goalId: string | undefined
  /**
  Whether the task may search the web (M58): the parent turn's answer to
  the web search popup, or for a task the user starts, the feature allowed
  always in this workspace. A child never asks for itself.
  */
  readonly isWebSearchAllowed: boolean
  readonly searchQuote?: PaidQuote
}

interface PreparedGitDraft {
  readonly attempt: SideCallAttempt
  readonly signal: AbortSignal
  readonly model: string
  readonly revision: number
  turnId: string | undefined
}

interface QueuedTurn {
  readonly resourceClass?: 'foreground' | 'background'
  readonly draft?: PreparedGitDraft
  readonly scheduleRun?: UnattendedRun

  readonly turnId: string
  readonly parts: readonly TurnPart[]
  readonly displayText: string | undefined
  readonly userMessageId?: string
  /** In memory only: the model and key identity accepted for a scheduled run. */
  readonly confirmedRequest?: ConfirmedModelRequest
  /**
  Woken by a goal command (M45, PLAN.md D38): its prompt is the model's
  cue, replayed but not a message of the user's, so the transcript shows
  no card for it, as Muse Code's goal turns have none (live 2026-09-25).
  */
  readonly isGoalWake: boolean
  readonly isHookContinuation?: boolean
  /** The accepted user goal command this queued wake must still serve. */
  readonly goalCommandRevision?: number
  /** A `/review` (M70): the turn runs as the Reviewer, its prompt and read-only tools. */
  readonly isReview?: boolean
  /** A `/playback` (D203): the turn answers from working memory, with no tools. */
  readonly isPlayback?: boolean
  /** Its attached media, held from acceptance (RVMEDIAV2): the bound never evicts it. */
  readonly media?: MediaClaim | undefined
}

// MSP's words for a goal refusal (captured live 2026-09-25), in the error's text.
const GOAL_REFUSAL_REASONS: Readonly<Record<GoalRefusal, string>> = {
  noGoal: 'missing_goal',
  wrongState: 'invalid_goal_state',
}
// The verbs that wake the agent when they leave the goal active (MSP's wake gate).
const GOAL_WAKING_VERBS: ReadonlySet<GoalCommandVerb> = new Set(['set', 'edit', 'resume'])

interface PreparedAudioMessage {
  readonly parts: readonly TurnPart[]
  readonly modelId: string
  /** Owner, key, capabilities, mode, trust, source and contributor consent. */
  readonly assertCurrent: () => void
}

export interface ActiveTurn {
  modelCalls: number
  modelCallLimit: number
  /**
  The turn's phase: `undefined` is ordinary, set is the wrap-up. The next
  request answers without tools; held input (steered text, scheduled
  steers, goal wakes) is never consumed by it. Written only by
  `enterWrapUpPhase`; every other site reads it. The note is request-only,
  never persisted into conversation replay.
  */
  wrapUpLimit?: number | undefined
  readonly draft?: PreparedGitDraft
  scheduleRun?: UnattendedRun
  /** Immutable evidence of content already sent before this fire took authority. */
  scheduleLedger?: ProvenanceLedger
  scheduleToken?: SessionToken
  schedulePermissions?: PermissionEngine
  /** An unattended fire's background schedule lease (M107), held until the turn ends. */
  resourceLease?: ResourceLease | undefined

  readonly turnId: string
  /** Initial message awaiting its first request, after submit/model hooks and admission. */
  pendingUserMessageId?: string | undefined
  readonly abort: AbortController
  readonly inputParts: TurnPart[]
  /** The attached media this turn carries, released when it ends (RVMEDIAV 7). */
  readonly mediaClaims: (MediaClaim | undefined)[]
  /** In-memory request choice, never the session's persisted model setting. */
  audioMessage?: PreparedAudioMessage
  confirmedRequest?: ConfirmedModelRequest
  /** Steered input, appended before the next model call. */
  readonly steered: {
    readonly parts: readonly TurnPart[]
    readonly userMessageId: string
    readonly scheduleRun?: UnattendedRun
    /** Held since the steer was accepted; in flight once a request takes it. */
    readonly media?: MediaClaim | undefined
  }[]
  /** Named text accepted for this turn, including steers already drained into replay. */
  acceptedTextAttachmentBytes: number
  modelFailure?: unknown
  /** A goal accepted after the current model request began needs another round. */
  goalWakePending: boolean
  /**
  Whether the current request's last transport retry notice was a rate
  limit (HTTP 429 or pacing): names the kind when the wrap-up request
  itself cannot be completed. Reset on every request build, written only
  by the request's own retry notices.
  */
  lastRetryRateLimited?: boolean | undefined
  readonly isGoalWake: boolean
  /** The prompt's answer to the web search popup (M58); false until it is asked. */
  isWebSearchAllowed: boolean
  /** Run as the Reviewer (M70): its prompt, and only the tools that read. */
  readonly isReview: boolean
  /** A playback turn (D203): its prompt, and no tools at all. */
  readonly isPlayback: boolean
  /**
  The playback marker is ensured on the turn's first text (D203): set once
  the streamed or stored reply is known to open with it, so later messages
  of the turn flow untouched.
  */
  playbackMarkerEnsured?: boolean
  /** Whether it is recorded (M86), and what its tools then write through; set once admitted. */
  checkpoint?: TurnCheckpoint | undefined
  /** It started a process, or one of the conversation's ran in the background (M86, spec 8). */
  ranProcesses: boolean
  didRecoverOverflow?: boolean
  /** TOOLCAP: the turn already resent once after trimming tool results. */
  didTrimOverflow?: boolean
  /** D261: the reply that ended the turn stopped with the provider's `refusal`. */
  wasRefused?: boolean
  /** The terminal is selected; checkpoint cleanup cannot cancel this turn. */
  isFinalizing?: boolean
}

interface HookToolResult {
  readonly record: Readonly<Record<string, unknown>>
  readonly stopReason: string | undefined
}

interface PreparedToolCall {
  readonly isInteractiveShell: boolean
  /** The scheduled fire that owned the turn when the call was captured (D89.5). */
  readonly originRun: UnattendedRun | undefined
  readonly call: FunctionCallItem
  readonly effectiveCall: FunctionCallItem
  readonly pre: HookDispatch
  readonly started: ItemSnapshot
  readonly startedAt: number
  readonly selectionReason: string | undefined
  readonly provisionalSeen: Map<string, string>
}

interface ExecutedToolCall {
  readonly isParallelExecution: boolean
  readonly result: CallResult
  readonly slot: AdmissionSlot
  /** What the call read, recorded for a scheduled fire's provenance. */
  readonly reads: RecordingScope | undefined
}

interface StreamedCall {
  readonly calls: readonly FunctionCallItem[]
  readonly goalCommandRevision: number
  readonly postContexts: readonly string[]
  readonly incompleteReason: string | undefined
}

/** A quote changed before fetch; refund nonsent claims and obtain current consent. */
class PaidQuoteChangedError extends UserRefusalError {
  public constructor() {
    super(UI_TEXT.sessionBudgetSearchUnavailable, 'quote_changed')
  }
}

/**
The request in flight (M82, D208): what it was built under, and its
estimate, which a person-set limit is compared with and which is never
counted as spent. Nothing is held or written for it.
*/
interface OpenRequest extends BudgetFit {
  hasMediaAccounting?: boolean
  /** The model the body names: a base only while the session still uses it. */
  readonly modelId: string
  /** Any intervening model change invalidates its base, including a switch back. */
  readonly modelRevision: number
  readonly goalRevision: number
  readonly isWorkspaceTrusted: boolean
  readonly paidFeatures: readonly PaidFeature[]
  /** A person-set limit was in force when it was built, so its output was fitted. */
  readonly hasCap: boolean
  readonly isPriceUnknown: boolean
  /** An earlier HTTP attempt of this call may have run: its cost is unknown. */
  hasAmbiguousAttempt: boolean
  /** Its parts: the next estimate's base once its usage is reported. */
  readonly parts: ReadonlyMap<string, number>
  /** Its response began. */
  hasStarted: boolean
  /** It went out with the key: ending from here on without usage, its cost is unknown. */
  isSent: boolean
  /** An explicit refusal before any response began has no billable usage. */
  isRefused: boolean
}

/** A direct paid response (a review, a hook model) checks its own estimate against the limit. */
export interface DirectResponseBudget {
  readonly scope: OwnedSessionBudgetScope | undefined
  /** Its estimate at list price; `undefined` when its model has no known price. */
  readonly estimateUsd: UsdAmount | undefined
  isSent: boolean
}

/** The requests behind a reply line (M82): their tokens and dollars. */
interface ReplyUsageTally {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cachedTokens: number
  readonly reasoningTokens: number
  readonly costUsd: UsdAmount | undefined
}

interface Pending<T> {
  resolve(value: T): void
  reject(error: Error): void
}

/** How an elicitation form settled (M91 lane M): accept, decline or cancel. */
type ElicitationContent =
  | { readonly kind: 'accepted'; readonly content: Readonly<Record<string, unknown>> }
  | { readonly kind: 'declined' }
  | { readonly kind: 'cancelled' }

/**
A tool's result. A shell call the user moved to the background (M46)
answers the model at once and carries the command's own end.
*/
interface Performed {
  readonly outcome: ToolOutcome
  readonly running?: Promise<ToolOutcome>
  /**
  What the hooks of the shell commands a call ran (then_run, run_checks,
  M68) add: replayed after the call's output, a stop ending the turn.
  */
  readonly hookEffects?: HookEffects
}

/** A captured call owner; only an explicitly moved, still-owned background shell may outlive its turn. */
type CallAdmission = (canRunDetached?: boolean) => boolean

/**
What let a call in under the permission policy (M78), for its live policy
fence: the call as the engine judges it, the engine's judgement once it
was admitted (after any card), with no hook's question folded in, and
whether the workspace was trusted then.
*/
interface Admission {
  readonly query: PermissionQuery
  readonly judgement: PermissionJudgement
  readonly isTrusted: boolean
  /** The file policy's revision then (`filePolicyRevision`), for an outcome that cannot name its files. */
  readonly revision: string
  readonly hardwareBinding?: HardwareBinding
}

/**
Where the dispatcher learns what let a call in (M78): each path that runs
a call fills it at admission, before the call's first I/O, so the
dispatcher's fence judges whatever the call then brings back.
*/
interface AdmissionSlot {
  admission?: Admission
  scheduleDecision?: string
}

/** A memory call's live policy fence: what admitted it, and every name its notes go by. */
interface MemoryFence {
  readonly admission: Admission
  /** The note's names and, for a project note's add, its index's: what its writes must pass. */
  readonly names: readonly string[]
  /** The note's own names: the files its outcome comes from. */
  readonly noteNames: readonly string[]
}

/** What a check covers: the files passed to it, or the whole project (M68). */
function checkScope(check: CheckCommandSetting, files: readonly EditedFile[]): CheckScope {
  return check.changedFiles === true && files.length > 0 ? files : 'project'
}

/** What the user's tool hooks said about the commands a step ran (M68). */
export interface HookEffects {
  readonly contexts: string[]
  readonly messages: string[]
  stopReason: string | undefined
}

function newHookEffects(): HookEffects {
  return { contexts: [], messages: [], stopReason: undefined }
}

/** A check or then_run command, before its hooks and its permission path (M68). */
interface VerifyCommand {
  /** Only configured checks enter the report journal; then_run stays a shell command. */
  readonly checkName?: string
  readonly line: string
  /** What "always allow in this session" is keyed on. */
  readonly ruleCommand: string
  readonly description: string
  /**
  D121: no default deadline of ours — absent runs until it ends or the
  person stops it. A check always names its own cap; `then_run` names none.
  */
  readonly timeoutMs?: number | undefined
  /** A hook demanded a question for the call that carries it. */
  readonly isForced: boolean
  /** then_run's: the file still holds what the edit left. */
  readonly guard?: () => Promise<boolean>
}

type CommandOutcome =
  | {
      readonly kind: 'skipped'
      readonly skip: CheckSkip
      readonly detail?: string
      /** The extension's own detail in the user's language, for the row; the model keeps `detail`. */
      readonly visibleDetail?: string
    }
  | { readonly kind: 'ran'; readonly line: string; readonly result: ShellResult }

/** A permission check and the tool, or the refusal. */
interface CallResult extends Performed {
  readonly isRejected: boolean
}

// A UTF-8 continuation byte is 0b10xxxxxx: it never starts a character.
const UTF8_CONTINUATION_FIRST = 0x80
const UTF8_CONTINUATION_LAST = 0xbf

function isContinuationByte(bytes: Uint8Array, index: number): boolean {
  const byte = bytes[index]
  return byte !== undefined && byte >= UTF8_CONTINUATION_FIRST && byte <= UTF8_CONTINUATION_LAST
}

/** `index` moved back to the first byte of the character it falls in. */
function characterStart(bytes: Uint8Array, index: number): number {
  let start = index
  while (start > 0 && isContinuationByte(bytes, start)) {
    start -= 1
  }
  return start
}

/** The index just past the character that starts at `index`. */
function characterEnd(bytes: Uint8Array, index: number): number {
  let end = index + 1
  while (end < bytes.length && isContinuationByte(bytes, end)) {
    end += 1
  }
  return end
}

interface ApprovalOutcome {
  readonly isApproved: boolean
  readonly feedback: string | undefined
  readonly deniedByHook?: boolean
  /** An image spending question deferred to its lease carries this call's
  forced-ask flag with the approval, never on a shared session field. */
  readonly requiresImageAsking?: boolean
  readonly hardwareBinding?: HardwareBinding
}

/** One wait in a child task's admission (a question, a hook, a popup): its refusal, if any. */
type AdmissionWait = () => Promise<ToolOutcome | undefined>

/** A child task admitted: its grant, and the tools a custom agent keeps (undefined: the session's). */
interface ChildAdmission {
  readonly grant: ChildTaskGrant
  readonly tools: readonly string[] | undefined
}

/** Where a streamed output item stands while its deltas arrive. */
interface OpenItemFields {
  readonly ourId: string
  text: string
  readonly summary: string[]
  /** In the transcript as completed: a later sight of the item only updates it. */
  isCompleted: boolean
  /** The sources the completed reply cited, as the transcript has them (M33). */
  citations: readonly Citation[]
  /** When the item completed (M87, PLAN.md D66): a reply's recorded time, kept with it. */
  recordedAt?: string
}

type OpenItem = OpenItemFields &
  (
    | { readonly kind: 'agentMessage' | 'reasoning' | 'webSearch' }
    | {
        readonly kind: 'argumentPreview'
        readonly call: FunctionCallItem
        readonly preview: ArgumentPreview
        previewAt?: number
      }
  )

/** One model call's whole-stream retries: what every attempt of it shares. */
interface StreamRetry {
  readonly turnId: string
  readonly signal: AbortSignal
  /** The account an attempt was billed to; a failover drops it. */
  readonly payer: { account?: string }
  /** The HTTP and whole-stream retries share one budget (the review of PR #28). */
  readonly budget: RetryBudget
  /** A media recovery is tried once per call. */
  hasRecoveredMedia: boolean
}

/** What a search row shows: the query (or page) as its arguments, the results as its output. */
function searchPresentation(item: WebSearchCallItem): {
  readonly args: string
  readonly output: string
} {
  const { action } = item
  let args: Record<string, string> = {}
  if (action?.type === 'search') {
    const queries = action.queries ?? (action.query === undefined ? [] : [action.query])
    args = { query: queries.join(' · ') }
  } else if (typeof action?.url === 'string') {
    args = { url: action.url, ...(action.pattern !== undefined && { pattern: action.pattern }) }
  }
  // The row's result has Muse Code's own `web_search` shape (captured live
  // 2026-09-25), so both backends' searches render as the same list (M43).
  const found = item.results ?? []
  const results =
    found.length > 0
      ? found.map((result) => ({
          url: result.url,
          ...(typeof result.title === 'string' && result.title !== '' && { title: result.title }),
          ...(typeof result.snippet === 'string' &&
            result.snippet !== '' && { snippet: result.snippet }),
        }))
      : (action?.sources ?? []).map((source) => ({ url: source.url }))
  return { args: JSON.stringify(args), output: JSON.stringify({ results }) }
}

/**
The searches a call is counted as for the tally. Meta prices search
queries and does not say how a call with several queries, or one that
opened a page, is counted (research, 2026-09-25): each query counts, and
any other call counts once, so the estimate errs high rather than low.
*/
function searchUnits(item: WebSearchCallItem): number {
  const queries = item.action?.type === 'search' ? (item.action.queries?.length ?? 1) : 1
  return Math.max(queries, 1)
}

function isSameCitations(a: readonly Citation[], b: readonly Citation[]): boolean {
  return (
    a.length === b.length &&
    a.every(
      (citation, index) => citation.url === b[index]?.url && citation.title === b[index].title,
    )
  )
}

const IN_PROGRESS = 'inProgress'
const COMPLETED = 'completed'
const FAILED = 'failed'
const REJECTED = 'rejected'
const CANCELLED = 'cancelled'
const CHILD_RESULT_STATES: ReadonlySet<SubagentState> = new Set([
  'result_ready',
  'closed',
  'interrupted',
])
const FORWARDED_CHILD_EVENTS: ReadonlySet<AgentEvent['type']> = new Set([
  'turnStarted',
  'itemStarted',
  'itemUpdated',
  'itemCompleted',
  'textDelta',
  'approvalRequested',
  'approvalUpdated',
  'approvalResolved',
  'questionRequested',
  'questionSettled',
  'elicitationRequested',
  'elicitationSettled',
])
const IDLE = 'idle'
const RUNNING = 'running'
const NOOP = 'noop'
const ACCEPTED = 'accepted'
const COMPACTION_TURN_ID = 'compaction'
/** The pinned-constraints replay entry's id (RLF-PINNED): no turn owns it. */
const PINNED_TURN_ID = 'pinned'
// A replayed picture (`contentPartsFor`): `data:<media type>;base64,<data>`.
const DATA_URL = /^data:([^;,]+);base64,(.+)$/s
const MODEL_API_ERROR_KIND = 'modelApi'
const TURN_NOT_RUNNING = 'the turn is not running'

/** Re-read mutable abort state after awaits and between returned calls. */
function isAbortRequested(signal: AbortSignal): boolean {
  return signal.aborted
}
const TURN_RUNNING = 'a turn is running'
// The description a `then_run` command's card and hooks see (M68).
const THEN_RUN_DESCRIPTION = 'then_run: the command an edit runs right after it'
const SUMMARY_FIELD_PREFIX = 'summary.'
const EXPANDED_SLASH_NAME = /^\/([\w:-]+)/
const TEXT_FIELD = 'text'
const OUTPUT_TEXT = 'output_text'
const PRESSURE_LOW = 'low'
const PRESSURE_MEDIUM = 'medium'
const PRESSURE_HIGH = 'high'
const ANSWERED = 'answered'
const DECISION_APPROVED = 'approved'
const DECISION_ABORT = 'abort'
const RESOLVED_BY_USER = 'user'
const NO_UNSUBSCRIBE = (): undefined => undefined
// A verify report whose diagnostics could not be read moves no history (M68).
const NOTHING_TO_COMMIT = (): undefined => undefined
// A child is recorded inside its parent, not in the host's session map.
const NO_CHILD_DISPOSAL = (): undefined => undefined

/**
A replay with a call still waiting for its output cannot be replayed
after a crash — neither the parent's nor, nested in its snapshot, a
child's (the review of PR #35).
*/
function hasUnansweredCall(replay: readonly StoredReplayItem[]): boolean {
  const answered = new Set(
    replay.flatMap((entry) =>
      entry.item.type === 'function_call_output' ? entry.item.call_id : [],
    ),
  )
  return replay.some(
    (entry) => entry.item.type === 'function_call' && !answered.has(entry.item.call_id),
  )
}

/** A save's failure is logged by the save queue; its caller has nothing to add. */
const IGNORE_SAVE_FAILURE = (): void => undefined

/** Billable token counts must be safe integers; cached input cannot exceed input. */
function isCountedUsage(usage: Usage): boolean {
  return (
    [
      usage.input_tokens,
      usage.output_tokens,
      usage.input_tokens_details?.cached_tokens ?? 0,
      usage.input_tokens_details?.cache_write_tokens ?? 0,
      usage.input_tokens_details?.cache_write_tokens_1h ?? 0,
      usage.input_tokens_details?.cache_write_tokens_12h ?? 0,
      usage.output_tokens_details?.reasoning_tokens ?? 0,
      usage.total_tokens ?? 0,
    ].every((count) => Number.isSafeInteger(count) && count >= 0) &&
    (usage.input_tokens_details?.cached_tokens ?? 0) +
      (usage.input_tokens_details?.cache_write_tokens ?? 0) <=
      usage.input_tokens &&
    (usage.input_tokens_details?.cache_write_tokens_1h ?? 0) +
      (usage.input_tokens_details?.cache_write_tokens_12h ?? 0) <=
      (usage.input_tokens_details?.cache_write_tokens ?? 0)
  )
}

function hasUnansweredSessionCall(snapshot: StoredSession): boolean {
  return (
    hasUnansweredCall(snapshot.replay) ||
    (snapshot.children ?? []).some((child) => hasUnansweredCall(child.session.replay))
  )
}

/** A stream that ended with an error event the docs say to retry (the whole request). */
class RetryableStreamError extends Error {
  public constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message)
    this.name = 'RetryableStreamError'
  }
}

// A vendor-limit failure on a leased attempt drops the payer pin, so the
// retry re-admits and the pool fails over to a healthy account: the
// transport already recorded the durable block that fences the dead
// account. Without a lease or pooling the 429 keeps its existing path,
// and the Judge keeps its deliberate pin. A helper, not inline: the retry
// catch enumerates paths per branch, and this decision must not multiply
// them. Reporting true drops the pin and implies the vendor check passed,
// hence the error.
function shouldFailOverAccount(
  error: unknown,
  hasPooling: boolean,
  payer: { account?: string | undefined },
): error is ModelApiError {
  const shouldFailOver =
    hasPooling &&
    payer.account !== undefined &&
    error instanceof ModelApiError &&
    error.status === HTTP_TOO_MANY_REQUESTS
  if (shouldFailOver) delete payer.account
  return shouldFailOver
}

// A failed-over vendor limit names its status: the 429 reached the host
// only after the transport refused or exhausted its own budget.
function retryFailureName(error: RetryableStreamError | ModelApiError): string {
  return error instanceof ModelApiError ? `HTTP ${String(error.status)}` : error.code
}

export class ContextOverflowError extends Error {
  public constructor(
    public readonly kind: ContextOverflowKind,
    public readonly modelId: string,
    public readonly contextTokens: number | undefined,
    message?: string,
    /**
    TOOLCAP: the provider's own numbers from a typed refusal
    (`prompt is too long: N tokens > M maximum`), digits only, so the
    turn's last word can say by how much without leaking provider prose.
    */
    public readonly promptTokens?: number | undefined,
    public readonly promptMaximum?: number | undefined,
  ) {
    super(message ?? UI_TEXT.contextWindowFull)
    this.name = 'ContextOverflowError'
  }
}

/**
The fixed kind a wrap-up request's failure names in the limit sentence, or
undefined when the error keeps its own shape: an ordinary (already named)
limit, the overflow's typed path, a child's refusal, or a non-error. Pure
so the mapping is pinned without staging a whole turn.
*/
/**
In-flight caller-ledger side calls holding a slot reservation, so two
concurrent side calls (reviewer, hook-model, image) from parallel tool
calls cannot both spend the turn's last request. Taken and released
synchronously around the decision; JS runs each take to completion, so
two racers cannot both pass.
*/
export interface SideSlotReservation {
  reserved: number
}

/**
A taken side slot: `give` releases exactly what its own `take` reserved,
so a call that took nothing (the ledger-free case) releases nothing.
*/
export interface SideSlotToken {
  readonly count: number
}

/**
Take-or-refuse `count` caller-ledger side slots: pure, so the race
decision is pinned without staging two side calls. Takes only when more
than `count` calls would remain afterwards, keeping the turn's last
request for the wrap-up builder; a multi-step hook agent reserves its
maximum steps up front. The caller keeps the ledger-free case.
*/
export function takeSideSlotToken(
  reservation: SideSlotReservation,
  left: number,
  count = 1,
): SideSlotToken | undefined {
  if (left - reservation.reserved <= count) return undefined
  reservation.reserved += count
  return { count }
}

/** Release exactly what the token's own take reserved. Pure. */
export function releaseSideSlotToken(reservation: SideSlotReservation, token: SideSlotToken): void {
  reservation.reserved = Math.max(0, reservation.reserved - token.count)
}

export function wrapUpFailedKindFor(error: unknown): WrapUpFailedKind | undefined {
  if (
    error instanceof ModelCallLimitError ||
    error instanceof ContextOverflowError ||
    error instanceof ChildTaskRefusedError ||
    !(error instanceof Error)
  )
    return undefined
  if (error instanceof HookCancelledError) return 'stopped'
  // A 429 that reaches the loop unretried (quota, an over-cap Retry-After,
  // or a status the format's table does not retry — see retryPolicy.ts) is
  // still a rate limit, not a model error.
  if (isModelApiError(error) && error.status === HTTP_TOO_MANY_REQUESTS) return 'rateLimited'
  return error instanceof SessionBudgetExceededError ? 'budget' : 'modelError'
}

/** No Meta fallback for a BYO model with an unknown or invalid window. */
function contextModelFor(deps: ModelApiHostDeps, modelId: string): ContextModel | undefined {
  let row = deps.contextModel?.(modelId)
  if (deps.contextModel === undefined && MODEL_API_LEGACY_CONTEXT_MODELS.includes(modelId)) {
    row = { format: 'responses', contextTokens: MODEL_API_CONTEXT_WINDOW }
  }
  if (row === undefined) return undefined
  const window = row.contextTokens
  return {
    format: row.format,
    contextTokens:
      window !== undefined && Number.isSafeInteger(window) && window > 0 ? window : undefined,
  }
}

class WrapUpRequiredError extends Error {
  public override readonly name = 'WrapUpRequiredError'
}

class AbortedError extends Error {
  public constructor() {
    super('cancelled')
    this.name = 'AbortedError'
  }
}

class HookStoppedError extends Error {
  public constructor(message: string) {
    super(message)
    this.name = 'HookStoppedError'
  }
}

/**
A UserPromptSubmit block ends the turn cancelled with the hook's reason, as
on Muse Code 1.4.2 (M91 capture run 5), so Interrupt fires for it. Other
hook stops still fail the turn.
*/
export class HookCancelledError extends Error {
  public constructor(public readonly reason: string) {
    super(reason)
    this.name = 'HookCancelledError'
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isHardwareBindingRefusal(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === UI_TEXT.hardwareExpired || error.message === UI_TEXT.hardwareUnattended)
  )
}

function isShellEntryFailure(error: unknown): boolean {
  return (
    error instanceof ShellEntryError ||
    (error instanceof Error &&
      (('code' in error && typeof error.code === 'string') ||
        error.message === UI_TEXT.hardwareUnattended))
  )
}

// Incomplete reasons the wire may carry, as the log names them (RVM105B
// P2-1): the provider's free text never reaches the log. The Responses API
// documents `max_output_tokens` and `content_filter`; the bundled codecs map
// their own cut-short stops to the rest. Anything else is `other`, and a
// missing reason stays `no reason`. The raw reason is used only in
// model-visible skip text and exec records; the turn shows its partial text.
// Only the log uses these words.
const INCOMPLETE_REASONS_FOR_LOG: ReadonlySet<string> = new Set([
  'max_output_tokens',
  'content_filter',
  'length',
  'max_tokens',
  'refusal',
  'pause_turn',
  'missing_stop_reason',
  'stream_ended',
  'stream_ended_without_finish_reason',
])

/** A provider incomplete reason as the log names it; never the raw text. */
export function incompleteReasonForLog(reason: string | undefined): string {
  if (reason === undefined) return 'no reason'
  return INCOMPLETE_REASONS_FOR_LOG.has(reason) ? reason : 'other'
}

/**
The model call helpers' failure for the log, beside the chunk named. One
shared line for every helpers catch so the diet pin holds: the sentences
promise log details, and the log names which bundle and the failure kind
from the fixed vocabulary (a loader or constructor message can carry a
path or the call's own fields, so only the kind and the error class name
are safe details).
*/
const ABSENT_BUNDLE_CODES = new Set(['MODULE_NOT_FOUND', 'ERR_MODULE_NOT_FOUND', 'ENOENT'])
const UNREADABLE_BUNDLE_CODES = new Set(['EACCES', 'EPERM', 'EISDIR', 'EBUSY'])

function helpersFailureKind(error: unknown): string {
  const code: unknown =
    typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  if (typeof code === 'string' && ABSENT_BUNDLE_CODES.has(code)) {
    return 'absent'
  }
  if (typeof code === 'string' && UNREADABLE_BUNDLE_CODES.has(code)) {
    return 'unreadable'
  }
  const name = error instanceof Error ? wireWordForLog(error.name) : 'unknown'
  return `threw while evaluating (${name})`
}

function helpersFailure(log: CoreLogger, error: unknown): void {
  log.warn(`modelApiTools.js failed (${helpersFailureKind(error)})`)
}

// A Node bundle keeps its own copy of the language table, so a deferred
// bundle is handed the installed one before it is used: once per table, not
// once per call. An install rewrites every entry of the table and rebuilds
// the language's formatters; done before each model call it cost every turn
// that work again (docs/certification/hotfix-0181-bundle-exports.md).
// The number format is cached per installed table and dropped by every
// install (shared/l10n/text.ts), so a new one means a new table. Keyed by
// the bundle's name: a loaded bundle is one module for the life of the
// process, and the module itself is never handed on (the cross-bundle check
// follows every use of a sibling to a member it exports).
const SHARES_TABLE = 'shared'
const bundleTables = new Map<string, Intl.NumberFormat | typeof SHARES_TABLE>()
const installedTable = (): Intl.NumberFormat => numberFormat('number', {})

function installLanguageOnce(
  bundle: string,
  install: (table: typeof UI_TEXT, locale: string) => void,
): void {
  const received = bundleTables.get(bundle)
  const table = installedTable()
  if (received === SHARES_TABLE || received === table) return
  install(UI_TEXT, uiLocale())
  // Modules that share this table (source modules, not built bundles) drop
  // the format by installing: they read the installed table as it is and
  // never need another install.
  bundleTables.set(bundle, installedTable() === table ? table : SHARES_TABLE)
}

function isAuthFailure(error: unknown): boolean {
  return (
    error instanceof MissingApiKeyError ||
    (isModelApiError(error) && error.status === HTTP_UNAUTHORIZED)
  )
}

/**
Whether a failed Model API turn may be resubmitted (RLF-ACPTURNS): only
durable state the turn itself cannot clear says no — a spent session
budget, an overflowing context, a plan limit, a ledger refusal or a lost
sign-in. Per-attempt conditions (a refused child, a hook stop, a provider
or network failure in flight) say yes: the next attempt re-evaluates
them. A model-call limit completes rather than fails, so it carries no
judgment.
*/
export function modelApiFailureRetryable(error: unknown): boolean | undefined {
  if (error instanceof ModelCallLimitError) {
    return undefined
  }
  if (error instanceof ChildTaskRefusedError) {
    return true
  }
  // Only durable state the turn itself cannot clear says no: a spent
  // session budget, an overflowing context, a plan limit, a ledger
  // refusal or a lost sign-in.
  return !(
    error instanceof ContextOverflowError ||
    (isModelApiError(error) && error.code === CHATGPT_PLAN_LIMIT_ERROR_KIND) ||
    isSpendLedgerError(error) ||
    error instanceof SessionBudgetExceededError ||
    isAuthFailure(error)
  )
}

/**
M88 (PLAN.md D67, item 16): a 429 past the client's retries that the
refusal classifier still calls a rate limit. Quota and balance
refusals classify as `credit` or `usageLimit` first, so they never
read as rate limits here and stay ordinary failures.
*/
export function isRateLimitedRefusal(error: unknown): error is ModelApiError {
  return (
    isModelApiError(error) &&
    error.status === HTTP_TOO_MANY_REQUESTS &&
    refusalOf(error).kind === 'rateLimited'
  )
}

export interface ModelApiLimitFailure {
  readonly errorKind: string
  readonly retryAfterMs?: number | undefined
}

/**
M88 (PLAN.md D67, item 16): the limit a failed turn names, if it names
one. A spent session budget names `budget` (a model-call limit is the
turn's own completion, never this); a rate-limit 429 names
`rateLimited` with the last Retry-After's wait the transport kept,
when the provider named one. Anything else names nothing.
*/
export function modelApiLimitFailureOf(error: unknown): ModelApiLimitFailure | undefined {
  if (error instanceof SessionBudgetExceededError && !(error instanceof ModelCallLimitError)) {
    return { errorKind: MODEL_API_BUDGET_ERROR_KIND }
  }
  if (isRateLimitedRefusal(error)) {
    return {
      errorKind: RATE_LIMITED_ERROR_KIND,
      ...(error.retryAfterMs !== undefined && { retryAfterMs: error.retryAfterMs }),
    }
  }
  return undefined
}

function pressureFor(used: number, window: number): string {
  const fraction = used / window
  if (fraction >= CONTEXT_PRESSURE_HIGH) {
    return PRESSURE_HIGH
  }
  return fraction >= CONTEXT_PRESSURE_MEDIUM ? PRESSURE_MEDIUM : PRESSURE_LOW
}

function toolFailure(reason: string, visibleReason = reason): ToolOutcome {
  return { output: `Error: ${reason}`, visibleOutput: visibleReason, failureReason: visibleReason }
}

/**
A tool that threw (a disk error, a directory for a file, an MCP server's
error or deadline): a checkpoint-storage refusal carries the row's own
words in the display language, while the model keeps its fixed English
reason; anything else reads the same on both sides.
*/
export function thrownToolOutcome(error: unknown): ToolOutcome {
  if (error instanceof StorageRefusalError) {
    return {
      output: `Error: ${error.modelReason}`,
      visibleOutput: error.visibleReason,
      failureReason: error.visibleReason,
    }
  }
  return toolFailure(describe(error))
}

/** A web fetch that did not happen: the model's reason, the row's in the user's language. */
function webFetchRefusal(failure: WebFetchFailure): ToolOutcome {
  return {
    output: `Error: ${failure.reason}`,
    visibleOutput: failure.visibleReason,
    failureReason: failure.visibleReason,
  }
}

/** A web fetch refused in Restricted Mode: the model's reason, the row's in the user's language. */
function webFetchRestricted(): CallResult {
  return {
    outcome: {
      output: `Error: ${MODEL_API_MODEL_TEXT.webFetchRestrictedMode}`,
      visibleOutput: UI_TEXT.webFetchRestrictedMode,
      failureReason: UI_TEXT.webFetchRestrictedMode,
    },
    isRejected: true,
  }
}

/** A browser check refused in Restricted Mode (M81): the model's reason, the row's in the user's language. */
function browserCheckRestrictedCall(): CallResult {
  return { outcome: browserCheckRestricted(), isRejected: true }
}

/** What the model and the row receive for a web fetch (M69). */
function webFetchOutcome(result: WebFetchResult): ToolOutcome {
  return result.kind === 'failed'
    ? webFetchRefusal(result.failure)
    : {
        output: result.text,
        visibleOutput: result.kind === 'moved' ? result.visibleText : result.text,
      }
}

/**
A transcript brought back or copied into a fork: a background command still
running in the original runs only there (or went with its window), so its
row here reads interrupted, never running for ever (M46).
*/
function withoutRunning(entries: readonly TranscriptItem[]): readonly TranscriptItem[] {
  return entries.map((entry) =>
    entry.item.status === IN_PROGRESS
      ? { ...entry, item: { ...entry.item, status: TOOL_STATUS_INTERRUPTED } }
      : entry,
  )
}

/** What the model is told a question card settled with. */
export function questionResultText(reply: Exclude<QuestionReply, { kind: 'deferred' }>): string {
  switch (reply.kind) {
    case 'answered': {
      return `${MODEL_API_MODEL_TEXT.answersPrefix}\n${JSON.stringify(reply.answers)}`
    }
    case 'cancelled': {
      return MODEL_API_MODEL_TEXT.questionCancelledOutput
    }
    case 'clarified': {
      return `${MODEL_API_MODEL_TEXT.clarificationLead}\n${reply.text}`
    }
  }
}

/** A child's result waiting for the parent's next request, with the revision its child ran under. */
interface PendingChildResult {
  readonly childId: string
  readonly text: string
  readonly revision: string | undefined
}

// The child named on a result's second line (`<lead>\n<id>: …`), for a result saved as plain text.
const PENDING_RESULT_CHILD = /^[^\n]*\n([^:\n]+):/

/** A stored pending result; one saved as plain text has no revision, so it is withheld. */
function pendingFromStored(stored: StoredPendingChildResult): PendingChildResult {
  return typeof stored === 'string'
    ? {
        childId: PENDING_RESULT_CHILD.exec(stored)?.[1] ?? SUBAGENT_ID_PREFIX,
        text: stored,
        revision: undefined,
      }
    : { childId: stored.childId, text: stored.text, revision: stored.policyRevision }
}

function storedPending(pending: PendingChildResult): StoredPendingChildResult {
  return {
    childId: pending.childId,
    text: pending.text,
    ...(pending.revision !== undefined && { policyRevision: pending.revision }),
  }
}

/**
What an outcome carrying children's results touched (M78, the RV78g
review): no file it can name, and each child's work since its spawn, which
must still be the file policy's revision.
*/
function childResultsTouched(children: readonly ChildRecord[]): TouchedFiles {
  return { names: [], complete: false, revisions: children.map((child) => child.policyRevision) }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
What an edit-family call did, from its own patch document (M91 lane W):
a file it created, or one it changed. Kiro's file triggers run by it
(PostFileCreate, PostFileSave); undefined for a call with no patch.
*/
function fileOperationOf(outcome: ToolOutcome): ForeignDispatchContext['fileOperation'] {
  const document = outcome.patch?.document
  if (document === undefined) {
    return undefined
  }
  try {
    const parsed: unknown = JSON.parse(document)
    const files = isPlainRecord(parsed) ? parsed['files'] : undefined
    return Array.isArray(files) &&
      files.some((file: unknown) => isPlainRecord(file) && file['created'] === true)
      ? 'create'
      : 'save'
  } catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error
    return 'save'
  }
}

/** A subagent call refused: the model's reason, and the row's when it has one of its own. */
function subagentFailure(reason: string, visibleReason?: string): ToolOutcome {
  const visible = visibleReason ?? UI_TEXT.agentControlFailed
  return { output: `Error: ${reason}`, visibleOutput: visible, failureReason: visible }
}

const CHILD_TASK_REFUSALS = [
  'paidOff',
  'consentDeclined',
  'keyChanged',
  'modelChanged',
  'goalEnded',
  'tariffUnknown',
  'planMode',
  'webSearchOff',
  'contributorBlocked',
] as const
type ChildTaskRefusal = (typeof CHILD_TASK_REFUSALS)[number]

function childTaskMessages(kind: ChildTaskRefusal): {
  readonly model: string
  readonly visible: string
} {
  switch (kind) {
    case 'paidOff': {
      return { model: MODEL_API_MODEL_TEXT.subagentPaidOff, visible: UI_TEXT.subagentPaidOff }
    }
    case 'consentDeclined': {
      return {
        model: MODEL_API_MODEL_TEXT.subagentConsentDeclined,
        visible: UI_TEXT.subagentConsentDeclined,
      }
    }
    case 'keyChanged': {
      return { model: MODEL_API_MODEL_TEXT.subagentKeyChanged, visible: UI_TEXT.subagentKeyChanged }
    }
    case 'modelChanged': {
      return {
        model: MODEL_API_MODEL_TEXT.subagentModelChanged,
        visible: UI_TEXT.subagentModelChanged,
      }
    }
    case 'goalEnded': {
      return { model: MODEL_API_MODEL_TEXT.subagentGoalEnded, visible: UI_TEXT.subagentGoalEnded }
    }
    case 'tariffUnknown': {
      return {
        model: MODEL_API_MODEL_TEXT.subagentTariffUnknown,
        visible: UI_TEXT.subagentTariffUnknown,
      }
    }
    case 'planMode': {
      return { model: MODEL_API_MODEL_TEXT.subagentPlanMode, visible: UI_TEXT.subagentPlanMode }
    }
    case 'webSearchOff': {
      return {
        model: MODEL_API_MODEL_TEXT.subagentWebSearchOff,
        visible: UI_TEXT.subagentWebSearchOff,
      }
    }
    case 'contributorBlocked': {
      return {
        model: MODEL_API_MODEL_TEXT.subagentContributorBlocked,
        visible: UI_TEXT.subagentContributorBlocked,
      }
    }
  }
}

function childTaskFailure(kind: ChildTaskRefusal): ToolOutcome {
  const { model, visible } = childTaskMessages(kind)
  return { output: `Error: ${model}`, visibleOutput: visible, failureReason: visible }
}

/** A refused tool call, with the user's answer when they gave one. */
/** What the Auto reviewer made of an ask (M78): run the call, or show the card with why. */
type ReviewedAsk =
  | { readonly decision: 'allow' }
  | { readonly decision: 'ask'; readonly note: string | undefined; readonly judgeCaution?: boolean }

/** D107 §9.4: a B1 skip's delivered output, held for perform. */
interface B1SkipOutput {
  readonly stdout: string
  readonly stderr: string
  readonly exitCode: number
}

/** Why a card asks beyond the mode, as the card says under the command (M78). */
function cardNote(
  judgement: PermissionJudgement | undefined,
  query: PermissionQuery,
  call: FunctionCallItem,
): string | undefined {
  if (judgement?.settledBy === 'hardwareDetected') return UI_TEXT.approvalHardwareNote
  // D263: the card names the file and that its contents go to the model.
  if (judgement?.settledBy === 'sensitiveRead') {
    return fill(UI_TEXT.approvalSensitiveReadNote, { path: query.command ?? '' })
  }
  // D263: the exact text the memory write would save, as the model wrote it.
  if (judgement?.settledBy === 'untrustedMemory') {
    const args = argumentsOf(call)
    const note = pick(args, 'content') ?? pick(args, 'new_str') ?? ''
    return fill(UI_TEXT.approvalUntrustedMemoryNote, { note })
  }
  if (judgement?.settledBy === 'profile') {
    return UI_TEXT.approvalProfileNote
  }
  if (judgement?.settledBy !== 'askRule') {
    return undefined
  }
  const why = judgement.rule?.justification?.trim() ?? ''
  return why === '' ? UI_TEXT.approvalAskRuleNote : fill(UI_TEXT.approvalAskRuleWhy, { why })
}

/** A shell command a forbid rule refused (M78): the model hears the rule's reason, if it has one. */
function refusedByRule(call: FunctionCallItem, judgement: PermissionJudgement): ToolOutcome {
  const why = judgement.rule?.justification?.trim() ?? ''
  return toolFailure(
    `${call.name} ${MODEL_API_MODEL_TEXT.toolRefusedByRule}${why === '' ? '' : `: ${why}`}`,
  )
}

/** A path the permission settings deny the file tools (M78). */
function deniedPath(display: string): ToolOutcome {
  return toolFailure(`${display} ${MODEL_API_MODEL_TEXT.pathDeniedByPolicy}`)
}

/** A refused PostToolUseFailure correction names its reason for the model (M91). */
function refusedCorrection(reason: string): { ok: false; reason: string } {
  return { ok: false, reason: fill(UI_TEXT.hookCorrectionRefused, { reason }) }
}

/** A call the permission settings stopped allowing at its I/O (M78): the model's reason, the row's in the user's language. */
function policyChangedRefusal(toolName: string): ToolOutcome {
  return {
    output: `Error: ${toolName} ${MODEL_API_MODEL_TEXT.toolRefusedByPolicyChange}`,
    visibleOutput: UI_TEXT.policyChangedRefused,
    failureReason: UI_TEXT.policyChangedRefused,
  }
}

/**
The dispatcher's refusal of an outcome whose call had already written
(M78): nothing it brought back reaches the model, which is told the
change stays; the row keeps the change's patch, so it can be seen and
reverted.
*/
function policyChangedAfterWrite(toolName: string, written: ToolOutcome): ToolOutcome {
  return {
    output: `Error: ${toolName} ${MODEL_API_MODEL_TEXT.toolRefusedByPolicyChange}${MODEL_API_MODEL_TEXT.policyChangeKeptWrite}`,
    visibleOutput: UI_TEXT.policyChangedKeptWrite,
    failureReason: UI_TEXT.policyChangedKeptWrite,
    ...(written.patch !== undefined && { patch: written.patch }),
  }
}

/** Whether an outcome reports a write its call already made (M78): a patch, or a write that did not fail. */
function hasWritten(admission: Admission, outcome: ToolOutcome): boolean {
  const { toolClass } = admission.query
  return (
    outcome.patch !== undefined ||
    (outcome.failureReason === undefined && (toolClass === 'edit' || toolClass === 'paid'))
  )
}

function refusedOutcome(
  call: FunctionCallItem,
  feedback: string | undefined,
  isDeniedByHook = false,
): ToolOutcome {
  const reason = `${call.name} ${isDeniedByHook ? MODEL_API_MODEL_TEXT.toolRejectedByHook : MODEL_API_MODEL_TEXT.toolRejectedByUser}`
  const withFeedback = feedback === undefined ? '' : `\nUser: ${feedback}`
  return {
    output: `Error: ${reason}${withFeedback}`,
    visibleOutput: reason,
    failureReason: reason,
  }
}

export class ChildTaskRefusedError extends Error {
  public readonly visible: string

  public constructor(public readonly kind: ChildTaskRefusal) {
    const messages = childTaskMessages(kind)
    super(messages.model)
    this.name = 'ChildTaskRefusedError'
    this.visible = messages.visible
  }
}

function modelChildFailure(
  errorKind: string | undefined,
  fallback: string | undefined,
): string | undefined {
  const kind = CHILD_TASK_REFUSALS.find((candidate) => errorKind === `subagent_${candidate}`)
  return kind === undefined ? fallback : childTaskMessages(kind).model
}

/** The name a tool allowlist matches: the function name, or the hosted search's own type. */
function toolNameOf(definition: ToolDefinition): string {
  return definition.type === 'function' ? definition.name : definition.type
}

/**
The preview fields of one tool this request offered (RVCM1062C P2). Host
tools carry their curated fields; an offered external (IDE/MCP) tool
declares its own through its schema. A tool carrying neither renders no
text, as before.
*/
function previewFieldsOfOfferedTool(tool: FunctionToolDefinition): readonly string[] | undefined {
  // `in` keeps the host-only metadata read a narrowing the compiler
  // verifies: only a definition object carrying that key takes this
  // branch, and only a string array is honoured from it.
  if ('previewFields' in tool) {
    const fields: unknown = tool.previewFields
    return Array.isArray(fields) &&
      fields.every((field): field is string => typeof field === 'string')
      ? fields
      : undefined
  }
  return declaredPreviewFields(tool)
}

/**
The person-facing child result: the summary, plus where the full text lives
when the shown text is clipped. Read when it runs, never at load.
*/
export function visibleChildResultText(
  result: ChildRecord['result'],
  kept = result?.summary.length ?? 0,
): string | undefined {
  if (result === undefined) {
    return undefined
  }
  const total = result.text?.length ?? result.summary.length
  return total <= kept
    ? result.summary
    : `${result.summary} ${fill(UI_TEXT.subagentResultClipped, { kept, total })}`
}

/** A transcript row's bounded copy of one child's result: listings stay bounded. */
export function listedChildResult(
  result: NonNullable<ChildRecord['result']>,
): NonNullable<ChildRecord['result']> {
  if (result.text === undefined || result.text.length <= SUBAGENT_RESULT_TEXT_MAX_CHARS) {
    return result
  }
  const { text, ...rest } = result
  return {
    ...rest,
    summary: `${rest.summary} ${fill(UI_TEXT.subagentResultClipped, { kept: SUBAGENT_RESULT_TEXT_MAX_CHARS, total: text.length })}`,
    text: text.slice(0, SUBAGENT_RESULT_TEXT_MAX_CHARS),
  }
}

function childStateLabel(state: SubagentState): string {
  switch (state) {
    case 'queued': {
      return UI_TEXT.agentStatuses.queued
    }
    case 'running': {
      return UI_TEXT.agentStatuses.inProgress
    }
    case 'interrupted': {
      return UI_TEXT.agentStatuses.interrupted
    }
    case 'result_ready': {
      return UI_TEXT.agentStatuses.resultReady
    }
    case 'closed': {
      return UI_TEXT.agentStatuses.closed
    }
  }
}

/** A typed `/id arguments`, as the transcript shows it. */
function typedInvocation(selector: string, args: string | undefined): string {
  return `/${selector}${args === undefined ? '' : ` ${args}`}`
}

/**
A skill invocation as the model receives it: the host expands the skill's
body with the arguments, as Muse Code does for a `skill` input part.
*/
function skillInvocationText(skill: SkillDefinition, args: string | undefined): string {
  return `${MODEL_API_MODEL_TEXT.skillInvoked} "${skill.id}". ${MODEL_API_MODEL_TEXT.skillArguments} ${args ?? MODEL_API_MODEL_TEXT.skillNoArguments}\n\n${skillBodyForModel(skill)}`
}

/** An image or a PDF as Meta reads it: inline, as a data URL (M54 for the PDF). */
function mediaPartFor(part: ImagePart | DocumentPart): InputContentPart {
  const dataUrl = `data:${part.mediaType};base64,${part.base64Data}`
  return part.type === 'image'
    ? { type: 'input_image', image_url: dataUrl, detail: 'auto' }
    : { type: 'input_file', filename: part.name, file_data: dataUrl }
}

/** What the user card lists for a message's images and PDFs (no bytes). */
function attachmentsOf(parts: readonly TurnPart[]): NonNullable<ItemSnapshot['attachments']> {
  return parts.flatMap((part): NonNullable<ItemSnapshot['attachments']> => {
    switch (part.type) {
      case 'image': {
        return [
          { type: 'image', mediaType: part.mediaType, width: part.width, height: part.height },
        ]
      }
      case 'file':
      case 'textFile': {
        return [
          {
            type: 'file',
            mediaType: part.mediaType,
            name: part.name,
            sizeBytes: part.sizeBytes,
            ...(part.type === 'file' &&
              part.pageCount !== undefined && { pageCount: part.pageCount }),
          },
        ]
      }
      case 'media': {
        return [
          {
            type: 'file',
            mediaType: part.info.mediaType,
            name: part.name,
            sizeBytes: part.info.sizeBytes,
          },
        ]
      }
      default: {
        return []
      }
    }
  })
}

function contentPartsFor(
  parts: readonly TurnPart[],
  resolveSkill: (selector: string) => SkillDefinition | undefined,
): InputContentPart[] {
  return parts.map((part) => {
    switch (part.type) {
      case 'text': {
        return { type: 'input_text', text: part.text }
      }
      case 'textFile': {
        return { type: 'input_text', text: textFileInput(part) }
      }
      case 'image':
      case 'file': {
        return mediaPartFor(part)
      }
      case 'media': {
        // A stand-in the session's media service always replaces with the
        // upload record's metadata, or refuses (`contentParts`): no bytes.
        return { type: 'input_text', text: part.name }
      }
      case 'skill': {
        // An unknown selector (the catalogue changed under the palette) goes as typed.
        const skill = resolveSkill(part.selector)
        return {
          type: 'input_text',
          text:
            skill === undefined
              ? typedInvocation(part.selector, part.arguments)
              : skillInvocationText(skill, part.arguments),
        }
      }
    }
  })
}

/** Model-facing named text, including its file-name wrapper. */
function textAttachmentBytes(parts: readonly TurnPart[]): number {
  let bytes = 0
  for (const part of parts) {
    if (part.type !== 'textFile') {
      continue
    }
    bytes += Buffer.byteLength(textFileInput(part))
  }
  return bytes
}

/**
Reject an aggregate named-text payload before it can enter replay or an
HTTP request. Counted in tokens, estimated high like admission: what the
provider's window is counted in.
*/
function textAttachmentBudgetError(bytes: number): Error | undefined {
  return Math.ceil(bytes / MODEL_API_CONTEXT_BYTES_PER_TOKEN) > MODEL_API_TEXT_BUDGET_TOKENS
    ? new Error(UI_TEXT.textFilesOverModelApiBudget)
    : undefined
}

function typedText(parts: readonly TurnPart[]): string {
  return parts
    .flatMap((part) => {
      switch (part.type) {
        case 'text': {
          return part.text
        }
        case 'skill': {
          return typedInvocation(part.selector, part.arguments)
        }
        case 'image':
        case 'file':
        case 'textFile':
        case 'media': {
          return []
        }
      }
    })
    .join('\n')
    .trim()
}

/** A tool's argument JSON as an object; an empty one when it is not an object. */
function parsedArguments(argsJson: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(argsJson)
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  } catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error
    return {}
  }
}

function argumentsOf(call: FunctionCallItem): Record<string, unknown> {
  return parsedArguments(call.arguments)
}

function pick(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

/** A shell call's command line, from its arguments (as they came when they name none). */
function commandOf(argsJson: string): string {
  return pick(parsedArguments(argsJson), 'command') ?? argsJson
}

/** A shell call's kept-directory tracking (M91 lane S, PLAN.md D70). */
interface ShellDirectoryTracking {
  /** False runs the user's command untouched at the workspace root, as before. */
  readonly tracked: boolean
  /** The arguments executeTool sees: the user's command plus the trailer when tracked. */
  readonly argsJson: string
  /** The command's start directory: the kept one when tracked. */
  readonly cwd: string | undefined
  /** The session's side file the trailer reports to. */
  readonly sideFile: string
  /** The report nonce this call's trailer writes. */
  readonly sequence: number
}

// The shell's per-session side files under the temp dir (M91 lane S): one
// `<session>.<object>.cwd` file per live session object, holding the last
// call's sequence and final directory. A call whose trailer never ran leaves
// a stale sequence, which reads back as "no report".
const SHELL_SIDECAR_DIR = 'muse-spark-shell'
/** What never names a side file: the rest of a session id is replaced. */
const SIDECAR_UNSAFE = /[^A-Za-z0-9_-]/g

/**
The paid feature a tool call bills (M34): its row is marked paid, and the
paid-use popup asks before it (M58). Undefined for every free tool.
*/
function paidFeatureOf(toolName: string): PaidFeature | undefined {
  return imageKindOf(toolName) === undefined ? undefined : 'imageGeneration'
}

/** Which image call a tool makes (M34, M44); undefined for every other tool. */
function imageKindOf(toolName: string): ImagePlan['kind'] | undefined {
  switch (toolName) {
    case MODEL_API_TOOLS.generateImage: {
      return 'generate'
    }
    case MODEL_API_TOOLS.editImage: {
      return 'edit'
    }
    default: {
      return undefined
    }
  }
}

/**
A tool that is not one of the harness's own (M50): the extension's IDE
tool, run in process, or an MCP server's.
*/
type ExternalTool =
  | { readonly kind: 'ide'; readonly tool: McpTool }
  | { readonly kind: 'mcp'; readonly ref: McpToolRef }

/** The IDE tool's function name: `mcp__ide__<tool>`, as Muse Code sessions call it. */
function ideFunctionName(tool: McpTool): string {
  return mcpFunctionName(IDE_MCP_SERVER_NAME, tool.name, new Set())
}

/** What the MCP servers' state says to the user, each keyed so it is said once per session. */
function mcpNotices(snapshot: McpPoolSnapshot): readonly { key: string; text: string }[] {
  const { fault } = snapshot
  if (fault !== undefined) {
    switch (fault.kind) {
      case 'keys': {
        return [{ key: 'fault:keys', text: UI_TEXT.mcpNoServersKeys }]
      }
      case 'mode': {
        const servers = fault.servers.join(', ')
        return [{ key: `fault:mode:${servers}`, text: fill(UI_TEXT.mcpNoServersMode, { servers }) }]
      }
      case 'unreadable': {
        return [
          {
            key: `fault:unreadable:${fault.reason}`,
            text: fill(UI_TEXT.mcpNoServersUnreadable, { reason: fault.reason }),
          },
        ]
      }
    }
  }
  // A required server's failure fails the turn and says why there.
  return snapshot.servers.flatMap((server) => [
    ...(server.state.status === 'failed' && !server.isRequired
      ? [
          {
            key: `server:${server.name}:${server.state.reason}`,
            text: fill(UI_TEXT.mcpServerUnavailable, {
              name: server.name,
              reason: server.state.reason,
            }),
          },
        ]
      : []),
    // One notice per held-back set (SEC-MCP-PIN): an unchanged relist
    // repeats the same key, so it is said once and never again.
    ...(server.heldBack.length > 0
      ? [
          {
            key: `heldback:${server.name}:${server.heldBack.map((held) => held.tool).join(',')}`,
            text: fill(UI_TEXT.mcpToolsHeldBack, {
              server: server.name,
              tools: server.heldBack.map((held) => held.tool).join(', '),
            }),
          },
        ]
      : []),
  ])
}

/**
What the approval card is about, in the MSP subject vocabulary. A paid
call never gets a card: the paid-use popup asks instead (M58).
*/
function subjectFor(
  call: FunctionCallItem,
  platform: NodeJS.Platform,
  isExternal: boolean,
): ApprovalSubject {
  const args = argumentsOf(call)
  if (call.name === shellToolFor(platform).name) {
    return { kind: 'shell', command: pick(args, 'command') ?? call.arguments }
  }
  // An MCP tool is a tool, whatever its arguments say: never a `fileWrite`,
  // which Edit automatically would answer by itself (D24).
  if (isExternal) {
    return { kind: 'tool', toolName: call.name }
  }
  const path = pick(args, 'path')
  return path === undefined
    ? { kind: 'tool', toolName: call.name }
    : { kind: 'fileWrite', path, toolName: call.name }
}

/** `work`'s value, or an `AbortedError` as soon as the turn is stopped; `work` runs on. */
async function unlessStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    // A read can already be in flight when Stop wins admission. Observe its
    // eventual rejection even though nobody will wait for it.
    void work.catch(NO_UNSUBSCRIBE)
    throw new AbortedError()
  }
  let onAbort: () => void = NO_UNSUBSCRIBE
  const stopped = new Promise<never>((_resolve, reject) => {
    onAbort = () => {
      reject(new AbortedError())
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    return await Promise.race([work, stopped])
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}

/** Resolves with the awaited value, or rejects as soon as the turn is cancelled. */
function waitFor<T>(signal: AbortSignal, register: (pending: Pending<T>) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(new AbortedError())
      return
    }
    const onAbort = () => {
      reject(new AbortedError())
    }
    signal.addEventListener('abort', onAbort, { once: true })
    register({
      resolve: (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      reject: (error) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    })
  })
}

function modelOutputPage(content: string, request: OutputPageRequest): Promise<OutputPage> {
  const bytes = Buffer.from(content, MODEL_API_OUTPUT_ENCODING)
  // Pages start and end on character boundaries, as the CLI serves them (D26):
  // a character split across two pages would decode as U+FFFD in both.
  const start = characterStart(bytes, Math.min(request.offsetBytes, bytes.length))
  let end = characterStart(bytes, Math.min(start + request.lengthBytes, bytes.length))
  if (end <= start && start < bytes.length) {
    end = characterEnd(bytes, start)
  }
  const slice = bytes.subarray(start, end)
  return Promise.resolve({
    content: slice.toString(MODEL_API_OUTPUT_ENCODING),
    encoding: MODEL_API_OUTPUT_ENCODING,
    mediaType: MODEL_API_OUTPUT_MEDIA_TYPE,
    offsetBytes: start,
    byteLen: slice.length,
    eof: end >= bytes.length,
  })
}

/** A saved setting the model does not serve is refused, never adjusted. */
function settingUnsupported(modelId: string, setting: string, value: string): string {
  return fill(UI_TEXT.teamSettingUnsupported, { setting, value, model: modelId })
}

export class ModelApiSession implements ScheduledAgentSession {
  private lastJudgeBody: CreateResponseBody | undefined
  private readonly listeners = new Set<SessionEventListener>()
  private readonly replay: ReplayItem[] = []
  private readonly providerTurns = new Set<string>()
  private readonly sentContent = new Map<string, ProvenanceEntry>()
  private readonly contentOrigins = new Map<string, ContentOrigin>()
  private readonly contentReads = new RecordingReader()
  private instructionScope: RecordingScope | undefined
  private mediaScope: RecordingScope | undefined
  private readonly editContent = new Map<string, string>()
  private readonly withheldChildResults = new WeakSet<UnattendedRun>()
  private readonly vaultTaint = new VaultTaintSession('modelApi')
  private readonly transcript: TranscriptItem[] = []
  /** Display rows only; consumed by runCall, never included in the request body. */
  private readonly argumentPreviewRows = new Map<string, ItemSnapshot>()
  private readonly argumentPreviewTimers = new Map<
    string,
    { timer: ReturnType<typeof setTimeout>; flush: () => void }
  >()
  private readonly turnIds: string[] = []
  /** The real last turn summarized by an accepted compaction, not inferred from replay gaps. */
  private compactedThroughTurnId: string | undefined
  private readonly outputs = new Map<string, string>()
  private readonly hardwareGuard: SessionHardwareGuard
  private readonly sessionPermissions: PermissionEngine
  private readonly owner: SessionOwner
  /** The command rules and permission profile as the settings stand (M78). */
  private readonly policies: PolicyCache
  /** The Auto reviewer's circuit breaker, reset by each message the user sends (M78). */
  private readonly reviewBreaker = new ReviewBreaker()
  /**
  Whether this turn has read the web or an MCP result (D263): set as
  each such call completes, cleared as each turn starts. Until
  SEC-PROVENANCE tracks spans, this turn-level fact is what makes a
  memory write ask in Auto.
  */
  private turnReadUntrusted = false
  /** The host's own last compaction memory flush call (D263): exempt. */
  private flushCallId: string | undefined
  /** The rules, skills and memory of the workspace (PLAN.md D13). */
  private readonly context: WorkspaceContext
  /** The git facts of the prompt's environment section (D15), read on the first turn. */
  private environment: EnvironmentFacts | undefined
  /**
  The repo map of the prompt (M67), made on a turn that has it on and kept
  for the session once it has text, so the prompt's prefix stays the same.
  A try that failed or came out empty is not kept; a few are made, on
  later turns, before the session goes without.
  */
  private repoMapText: string | undefined
  private repoMapPolicy: PermissionPolicy['files'] | undefined
  private repoMapTries = 0
  /**
  The shell's kept directory (M91 lane S, PLAN.md D70): the canonical
  absolute path the last shell call ended in, or undefined at the
  workspace root. Per session: a new session starts at the root, and a
  child task keeps its own. Never a path outside the workspace: one
  reported there resets to the root with a note to the model.
  */
  private keptShellDir: string | undefined
  /** The shell call sequence, nonce for the session's side-file reports. */
  private shellCallSequence = 0
  /** The session's side-file folder, made on the first tracked call. */
  private shellSidecarMade = false
  /** The session's side file, removed when the session is disposed. */
  private shellSidecarFile: string | undefined
  /**
  This session object's side-file token (M91 lane S): two live surfaces on
  one session (PLAN.md D25) must not share a report file, even with the
  same session id and sequence.
  */
  private readonly shellSidecarToken = randomUUID()
  private readonly judgeCardFences = new Map<string, JudgeFence>()
  /**
  D107 §9.3: the session's B1 runner, opened on the first shell ask that
  reaches the hold. Undefined keeps today's path; one instance per
  session, so a failed self-test latches off until a new session.
  */
  private b1RunnerTask: Promise<InspectSessionBinding | undefined> | undefined
  /** The hold's bundle (dist/modelApiB1.js), loaded with the first runner; a failed load is not kept. */
  private b1Load: Promise<typeof ModelApiB1> | undefined
  /**
  D107 §9.4: a B1 skip's delivered output, held for perform keyed by the
  tool call's item. perform takes and deletes on read; a shell call's
  ask-to-perform gap holds no await, so no entry orphans.
  */
  private readonly b1Skips = new Map<string, B1SkipOutput>()
  private readonly pendingApprovals = new Map<string, Pending<ApprovalDecision>>()
  /** Live cards for a second surface joining while a decision is still pending. */
  private readonly pendingApprovalEvents = new Map<
    string,
    Extract<AgentEvent, { type: 'approvalRequested' }>
  >()
  private readonly pendingQuestions = new Map<string, Pending<QuestionReply>>()
  /**
  Elicitation forms waiting on the user (M91 lane M): the fields the
  answer is validated against, and the server that asked, so a refusal
  can name the field without ever holding a value.
  */
  private readonly pendingElicitations = new Map<
    string,
    {
      readonly pending: Pending<ElicitationContent>
      readonly fields: readonly ElicitationField[]
      readonly server: string
    }
  >()
  /**
  Shell calls running in the foreground, by row: what moves each to the
  background (M46, PLAN.md D39).
  */
  private readonly foregroundShells = new Map<string, () => void>()
  /** Commands running in the background, and the user's own `!` commands, by row: their stops. */
  private readonly backgroundShells = new Map<string, AbortController>()
  private readonly userShells = new Map<string, AbortController>()
  /**
  What the model should read before its next request (a background command
  ended, the user ran one) while a turn or a compaction holds the replay.
  */
  private readonly pendingNotes: PendingNote[] = []
  private hookStarted = false
  private hookEnded = false
  private readonly pendingHookContexts: string[] = []
  private readonly pendingHookMessages: string[] = []
  private hookStartStopReason: string | undefined
  private readonly queuedTurns: QueuedTurn[] = []
  private readonly children = new Map<string, ChildRecord>()
  private readonly spawnCommands = new Map<string, string>()
  private readonly pendingChildResults: PendingChildResult[] = []
  /**
  M96 lane T: the conversation's declared delegation family, decided from
  the latest probe results already known at its first request and kept
  with it (PLAN.md D75). A mode change mid-conversation waits for the next
  conversation; a resumed conversation keeps its declared set.
  */
  private teamMode: TeamConversationMode | undefined
  /** M96 lane T: `command_id` claims, kept with the conversation. */
  private teamCommands: TeamCommandRegistry | undefined
  private storedTeamCommands: Readonly<Record<string, TeamCommandRecord>> = {}
  private teamRuntime: ReturnType<typeof createTeamRuntime> | undefined
  private teamRuntimeLoading: Promise<void> | undefined

  /**
  M96 lane T: the roster's stable part as the first request sent it, never
  rewritten; a team edit reaches the model only as structured tool data.
  */
  private teamRosterStable: string | undefined
  /** The contributor-tier models the user said yes to for an agent's run, in this session (M76). */
  private readonly confirmedContributorModels = new Set<string>()
  private modelCallAllowance: (() => number) | undefined
  /** In-flight caller-ledger side calls holding a slot reservation. */
  private sideReservation: SideSlotReservation = { reserved: 0 }
  private childTaskGrant: ChildTaskGrant | undefined
  /**
  A child's top turn (M86, spec 3.2): the parent's turn that spawned it,
  whose recording decision each of the child's turns inherits.
  */
  private topTurn: TopTurn | undefined
  private readonly admitChildAttempt = (
    keyDigest: string | undefined,
    body: CreateResponseBody,
  ): void => {
    const grant = this.childTaskGrant
    const parent = this.parentSession
    if (grant === undefined || parent === undefined || this.isDisposed || parent.isDisposed) {
      throw new ChildTaskRefusedError('consentDeclined')
    }
    const refusal = parent.childGrantRefusal(grant, keyDigest, this.modelId)
    if (refusal !== undefined) {
      throw new ChildTaskRefusedError(refusal)
    }
    if (
      body.tools.some((tool) => tool.type === MODEL_API_WEB_SEARCH_TOOL) &&
      !(grant.isWebSearchAllowed && this.deps.isPaidFeatureOn('webSearch'))
    ) {
      throw new ChildTaskRefusedError('webSearchOff')
    }
    this.notifyUsage(() => {
      this.deps.notePaidUse('subagents', 1)
    })
  }
  private active: ActiveTurn | undefined
  /** The actual sent prefix, including media omissions and sticky packed placeholders. */
  private compactionPrefix:
    | {
        readonly body: CreateResponseBody
        readonly turnIds: readonly string[]
        contextTokens?: number
        cachedTokens?: number
      }
    | undefined
  /** Last ordinary request send timestamp and model, for cold-cache boundary checks. */
  private lastCacheActivity: { readonly modelId: string; readonly atMs: number } | undefined
  /** Per-projected-input cache policy handed to `packing.noteSent` at the send boundary. */
  private readonly projectedPackPolicy = new WeakMap<
    readonly InputItem[],
    ModelApiTools.PackCachePolicy
  >()
  private readonly autoCompact = new AutoCompact()
  private readonly interruptedWork = new WeakSet<AbortController>()
  private modelHooksRuntime: typeof ModelHooksRuntime | undefined
  /** Interrupt survives the turn's abort, but never the session's lifetime. */
  private readonly interruptLifetime = new AbortController()
  /** Each file as the model last read or wrote it, for `write_file`'s check (D27). */
  private readonly seenFiles = new Map<string, string>()
  /**
  The verify loop's session side (dist/modelApiVerify.js, D6): the loop,
  its ledger since the user's last input and each edited file's
  diagnostics at its last check (M68). The chunk loads the first time a
  turn verifies tool edits (runTurn, drainSteered and verifyRound ensure
  it) and when a session starts (so the workspace-edit recorder never
  records into a missing ledger). A bundle that cannot load fails the
  turn or session that needed it, never a silent skip and never a
  default; a load that failed is not kept, so the next one tries again.
  */
  private verifyLoad: Promise<void> | undefined
  private verifyLoaded:
    | {
        readonly ledger: ModelApiVerify.VerifyLedger
        readonly history: ModelApiVerify.DiagnosticsHistory
      }
    | undefined

  private readonly scheduledRenamePaths = new WeakMap<FunctionCallItem, readonly string[]>()
  /** Rename plans made for a call's PreToolUse hooks, which the call then writes (M67). */
  private readonly hookRenamePlans = new WeakMap<FunctionCallItem, Promise<RenamePlanResult>>()
  /** The imported hooks' adapters, loaded on first use (M91 lane W). */
  private foreignAdapter: Promise<ForeignHookAdapter | undefined> | undefined
  private assistLoad: Promise<typeof ModelApiTools> | undefined
  /** What a tool call or goal command runs (dist/modelApiToolRun.js), loaded on its first use. */
  private toolRunLoad: Promise<typeof ModelApiToolRun> | undefined
  /** A SubagentStop hook's documented replacement of this child's reply, by turn (M91). */
  private readonly hookReplies = new Map<string, string>()
  /** FileChanged's per-path quiet window and per-minute cap (M91 lane E). */
  private readonly fileChangedThrottle: FileChangedThrottle = createFileChangedThrottle()
  /**
  A BeforeToolSelection hook's narrowing for one turn (M91 lane E): the
  declared tool list never changes, admission refuses the rest. Keyed by
  turn so a stale narrowing cannot leak into the next turn.
  */
  private toolSelection:
    { readonly turnId: string; readonly allowed: readonly string[] } | undefined
  private readonly observedRules = new Set<string>()
  private hookTokensAdded = 0
  /** Keeps each request within the page and encoded-media budgets (M54, PLAN.md D47). */
  private readonly budget: MediaBudget
  private readonly media: MediaReplayPort | undefined
  private restoredFileRefs: readonly UploadedMediaRef[] = []
  /** Packed tool outputs and the savings ledger (M73): undefined unless packing is on. */
  private packing: ModelApiTools.ObservationPack | undefined
  /**
  Whether this session packs: decided at session start exactly as the
  store's construction was (the `observationPacking` dep on, never a
  subagent). The store itself loads on the first turn (ensurePacking),
  so a session that never packs never loads it.
  */
  private readonly packForSession: boolean
  private packLoad: Promise<void> | undefined
  /**
  TOOLCAP: spill files this session wrote (workspace-relative). A spill
  holds a cut result's full text where the file tools can page it; the
  replay keeps only the bounded head, tail and notice. Names are
  deterministic per call, so retries overwrite instead of accumulating,
  and the directory is git-ignored. ToolIo offers no delete, so spills
  persist as session evidence for restores until the user removes the
  directory; the certification record says so.
  */
  private readonly spills = new Set<string>()
  /** TOOLCAP: recall id to spill file, for paging cut results back. */
  private readonly spillById = new Map<string, string>()
  /** TOOLCAP: call ids already replaced by the cut form; trim skips them. */
  private readonly cutToolOutputs = new Set<string>()
  /** TOOLCAP: whether the byte-guard refusal was already said this session. */
  private capRefusedSaid = false
  private readonly strictTools: boolean
  private readonly parallelReads: boolean
  private readonly outputContinuation: boolean
  private outputFormat: CreateResponseBody['text']
  private readonly outputCaps = new WeakMap<ResolvedModel, number>()
  // Explicit per-model output caps (the Roles editor's `outputCap`), kept by
  // model id across resume and fork; the WeakMap above is only a per-request
  // memo of the resolved record.
  private readonly explicitOutputCaps = new Map<string, number>()
  private readonly repeatGuard = new RepeatGuard()
  /**
  D107 (M125 lane M): the fast judge's session state: the last request's
  text the keep-list ranks against, and the judge itself
  (dist/modelApiFast.js, D6) with its loop episode, tail queue and turn
  boundary, built when the session's first turn or compaction starts. A
  load that failed is not kept, so the next one tries again.
  */
  private fastLastRequest = ''
  private fastLoad: Promise<void> | undefined
  private fastLoaded: ModelApiFast.ModelApiFastJudge | undefined
  /**
  The ledger total a resumed session brought (M73), kept so a save keeps
  it even where this session does not pack; a packing session's store
  carries it on instead.
  */
  private restoredPackedTokens: number | undefined
  private restoredPackedCallIds: readonly string[] | undefined
  /**
  The person's pinned side constraints (RLF-PINNED), verbatim in stated
  order: captured from user turns, saved with the session, and re-sent
  after every accepted compaction's summary. The compaction item that
  shows them, so an unpin updates the card the person is looking at.
  */
  private pinnedConstraints: string[] = []
  private compactionItemId: string | undefined
  private compactionItemPaid = false
  private mediaNoticeSent = false
  /**
  The PDFs and images `read_file` read this round (M54): they follow the
  round's outputs in a user message, where Meta reads them.
  */
  private readonly readFiles: VisibleFile[] = []
  /**
  The videos and audio `read_file` read this round (M105 E2): their
  file-ids follow the round's outputs through M2 replay, where Meta
  reads media only in user messages.
  */
  private readonly readMediaFiles: NonNullable<ToolOutcome['mediaFile']>[] = []
  /** Synthetic tool-read media still waiting for a completed model request. */
  private readonly readFileMessages = new WeakMap<ReplayItem, readonly PendingReadFile[]>()
  /** Function-output images awaiting their first completed model request. */
  private readonly pendingOutputMedia = new Map<ReplayItem, readonly FunctionImagePart[]>()
  /** The MCP notices this session has shown (M50): each is said once. */
  private readonly announcedMcp = new Set<string>()
  /** The compaction in flight (D26): it holds the session like a turn. */
  private compacting: AbortController | undefined
  private effort: string = DEFAULT_EFFORT
  /** The conversation's Fast tier id while the switch is on; off by default. */
  private serviceTier: string | undefined
  private todos: readonly TodoItem[] = []
  private todoTurnId: string | undefined
  private outcomeStopReason: AgentEvidence['stopReason']
  private responseIncomplete = false
  /** The session goal (M45, PLAN.md D38), in Muse Code's own record shape. */
  private goal: GoalRecord | undefined
  /** Accepted user goal commands invalidate goal tools from older requests. */
  private goalCommandRevision = 0
  /** Model calls since the goal last moved: the step probe's count (D38). */
  private goalSteps = 0
  private resourceAdmissionStop = new AbortController()
  private scheduledResource:
    | {
        readonly id: string
        readonly generation: number
        readonly lease: ResourceLease | undefined
        turnId?: string
      }
    | undefined
  private scheduleResourceGeneration = 0
  /** Local date frozen with the session, across resume and fork (M101). */
  private promptDate: string
  private usage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0, reasoningTokens: 0 }
  /**
  Dollars this conversation spent at list price (M82, D208): the running
  total, kept in memory and saved with the session after each call. It
  holds what every call reported (a turn's, a failed one's, a
  compaction's, a child task's, a review's or a hook model's) and the
  hosted fees returned. A call that reported no usage adds nothing; its
  cost is unknown. A child session keeps none of its own: it adds to its
  parent's.
  */
  private budgetSpentUsd = Usd.from(0).toAmount()
  /** Settled usage on this session alone: a child's deltas for its parent's display. */
  private usageCostUsd = Usd.from(0).toAmount()
  /** Some call of the conversation went out and reported no usage: its cost is unknown. */
  /**
  Settled dollars behind the `tokenUsage` totals, owned by the assist
  bundle: every priced request at the model actually billed, children
  included. The host holds one per session and never reads its fields.
  */
  private tally: CostTally = newTally()
  private hasUnknownBudgetCost = false
  private didReportCompactionEvaluation = false
  /** How many calls went out and reported no usage: unknown, never counted as spent. */
  private unknownChargeCalls = 0
  /** The near-limit warning was said for what is left now; said again after a raise. */
  private hasWarnedNearLimit = false
  /**
  The account the conversation's requests go out under: pinned by its
  saved file or its first request; a request under another key is refused.
  */
  private conversationAccountId: string | undefined
  private turnCostUsd = Usd.from(0).toAmount()
  /** The last reported request, which the next estimate starts from (M82). */
  private budgetBase: BudgetBase | undefined
  private modelRevision = 0
  /** The request in flight, until its usage is reported or it ends (M82). */
  private openRequest: OpenRequest | undefined
  private readonly searchMaxPerRequest: number
  /** Stop-hook continuations in a row before the turn ends (M127 setting). */
  private readonly stopContinuationLimit: number
  /** Subagents working at once; later ones queue (M127 setting). */
  private readonly subagentConcurrency: number
  /** What the requests since the last reply line used (M82), for the next line. */
  private unshownUsage: ReplyUsageTally | undefined
  /**
  The model the request in flight was sent to (M82): its usage is priced
  at that model's rates, whatever the session switched to meanwhile.
  */
  private accountLease: AccountRequestLease | undefined
  private sendingModelId: string | undefined
  private workerAttempt:
    | {
        readonly settle: (outcome: ResponseAttemptOutcome) => void | Promise<void>
        isSent: boolean
        isRefused: boolean
        hasStarted: boolean
        usage?: SubagentUsage
      }
    | undefined
  private sendingContextModel: ContextModel | undefined
  private isSendingCompaction = false
  /** The request in flight is the wrap-up: its tokens never measure the turn body. */
  private isSendingWrapUp = false
  private previousCacheUsage: { readonly modelId: string; readonly inputTokens: number } | undefined
  /** 4-H4: the last settled request's prefix digests, for cache-miss attribution (hashes only). */
  private previousPrefixHashes: PrefixComponentHashes | undefined
  /** 4-H4: the in-flight request's prefix digests, taken when its body was keyed. */
  private sendingPrefixHashes: PrefixComponentHashes | undefined
  /** 4-H4: the in-flight request's prefix meters (definition and rules tokens). */
  private sendingMeters:
    { readonly definitionTokens: number; readonly rulesTokens: number } | undefined
  /** 4-H4: the rules text the last built instructions folded in, for the meters. */
  private lastRulesText: string | undefined
  /**
  4-H4: this session's MCP declarations: the per-turn frozen catalogue
  (a mid-turn `tools/list` change reaches requests at the next user
  turn, so the prefix changes once), the defer threshold read with it,
  and the tools `tool_search` discovered, kept for the session.
  */
  private sessionMcpDeclarations: McpDeclarations | undefined
  private approvedSearchQuote: PaidQuote | undefined
  private sendingSearchQuote: PaidQuote | undefined
  private sendingSearchBound: number | undefined
  private chargedSearchCalls = 0
  /** The request's last search settlement: its spend and whether its count is final. */
  private sendingSearchSettlement: SearchSettlement | undefined
  private recordedCall: RecordedCall | undefined
  private wasCallSent = false
  private hasAmbiguousCallAttempt = false
  private hasRecordedCall = false
  private packedBaseline = 0
  private sendingModel: ResolvedModel | undefined
  /**
  The in-flight attempt's frozen credential/pricing snapshot. Cleared at
  completion; journal availability never depends on this sending state.
  */
  private sendingRoute: BillingRoute | undefined
  /** Persist verified plan-only history as an explicit zero, never unknown legacy spend. */
  private hasSubscriptionUsage = false
  private sendingImageCount = 0
  /**
  The preview fields of the tools the request in flight offered, by
  function name (RVCM1062C P2): a streamed call for any other name
  renders a byte count only, never field text.
  */
  private offeredPreviewFields = new Map<string, readonly string[]>()
  private readonly resolvedModels = new Map<string, ResolvedModel>()
  private readonly modelKeyDigests = new Map<string, string>()

  /** Turns and compactions still running, by id: a closing window waits for them to save (M82). */
  private readonly unsettled = new Map<number, Promise<void>>()
  private workCount = 0
  private firstPrompt: string | undefined
  private isDisposed = false
  /** The surfaces holding this session: closing one must not cancel another's turn. */
  private holders = 1
  private scheduleLedgerFactory:
    ((preFire: Iterable<ProvenanceEntry>) => ProvenanceLedger) | undefined
  private scheduleRuntime: Promise<ModelApiSchedules> | undefined
  private readonly scheduledClient: ProviderClient
  public readonly schedules?: {
    create: (cadence: ScheduleCadence, prompt: string) => Promise<ScheduledPrompt>
    list: () => Promise<readonly ScheduledPrompt[]>
    cancel: (id: string) => Promise<boolean>
    run: (
      id: string,
      occurrenceMs: number,
      confirmed: ScheduleRunConfirmation,
    ) => Promise<TurnSubmission>
  }
  public modelId: string
  public name: string | undefined
  public createdAt: string
  public lastActivityAt: string
  public turnCount = 0
  public status: string = IDLE
  public forkedFrom: string | undefined
  /** Built from an imported file, or forked from such a session (M84, PLAN.md D49). */
  public imported = false
  /** A failed dispatched summary fork keeps its durable request liability. */
  public didStartSummaryFork = false

  public constructor(
    public readonly sessionId: string,
    modelId: string,
    approvalMode: ApprovalMode,
    private readonly deps: ModelApiHostDeps,
    private readonly onChanged: () => void,
    private readonly onPersisted: (kind?: 'team') => Promise<void>,
    private readonly onDispose: () => void,
    private readonly isHostClosing: () => boolean,
    private readonly isSubagent = false,
    private readonly parentSession?: ModelApiSession,
    private readonly childSubagentId?: string,
    private readonly hooks: readonly HookDefinition[] = [],
    private readonly hookStartSource: 'startup' | 'resume' | 'fork' = 'startup',
    private readonly isSideChat = false,
    private readonly workspaceEdits = new WorkspaceEdits(),
    private readonly agent?: AgentRuntime,
    /** A child task whose role is `reviewer` (M70): every turn runs as the Reviewer. */
    private readonly isReviewerChild = false,
    /**
    The session's spark-hooks.json snapshot (M91 lane E): same trust gate
    and opt-in as `hooks`, empty with the opt-in off. A child shares its
    parent's snapshot.
    */
    private readonly extensionHooks: readonly ExtensionHookDefinition[] = [],
  ) {
    // The existing disposal owner releases authority for every session,
    // including children restored or forked without a host-map entry.
    this.onDispose = () => {
      deps.client.releaseSearchQuotes?.(sessionId)
      onDispose()
    }
    // Every consumer receives these ports, including lazy context/hook readers.
    // The raw adapters stay only inside the wrappers, never on session deps.
    this.deps = {
      ...deps,
      io: this.scheduledIo(deps.io),
      contextIo: this.contentReads.context({
        ...deps.contextIo,
        ...(deps.contextIo.readSource !== undefined && {
          readSource: this.guardWorkspaceIo(deps.contextIo.readSource.bind(deps.contextIo), 'mcp'),
        }),
        readFile: this.guardWorkspaceIo(deps.contextIo.readFile.bind(deps.contextIo), 'mcp'),
        listDirectory: this.guardWorkspaceIo(
          deps.contextIo.listDirectory.bind(deps.contextIo),
          'mcp',
        ),
      }),
      memory: deps.memory?.withIo((io) => ({
        ...io,
        ...this.guardedMemoryWrites(io),
        readFile: this.guardWorkspaceIo(
          async (path: string, observe?: Parameters<MemoryIo['readFile']>[1]) => {
            const canonical = await io.realPath(path)
            let source: ContentSource | undefined
            const text = await io.readFile(path, (captured) => {
              source = captured
              observe?.(captured)
            })
            if (text !== undefined)
              this.contentReads.capture({
                bytes: text,
                source: source ?? {
                  kind: 'file',
                  contentHash: contentHash(text),
                  file: {
                    path: canonical.replaceAll('\\', '/'),
                    dev: '0',
                    ino: '0',
                    size: Buffer.byteLength(text),
                    mtime: '0',
                  },
                },
              })
            return text
          },
          'mcp',
        ),
        listEntries: this.guardWorkspaceIo(async (path: string) => {
          const entries = await io.listEntries(path)
          const bytes = JSON.stringify(entries)
          this.contentReads.capture({
            bytes,
            source: {
              kind: 'directory',
              paths: await Promise.all(
                entries.map(async (entry) => {
                  const canonical = await io.realPath(path.replaceAll('\\', '/') + '/' + entry.name)
                  return canonical.replaceAll('\\', '/')
                }),
              ),
              contentHash: contentHash(bytes),
            },
          })
          return entries
        }, 'mcp'),
      })),
    }
    this.owner = new SessionOwner(approvalMode)
    this.scheduledClient =
      deps.client.withScheduleAuthority?.(() => this.getScheduledRun()) ?? deps.client
    this.strictTools = this.deps.strictTools?.() ?? true
    this.parallelReads = this.deps.parallelReads?.() ?? true
    this.outputContinuation = this.deps.outputContinuation?.() ?? true
    // The verify ledger registers with the shared workspace edits on its
    // first load (ensureVerify), never here: the chunk is not loaded yet.
    this.modelId = modelId
    this.sessionPermissions = new PermissionEngine(
      approvalMode === 'allowAll' && isPositivelyHardwareWorkspace(deps.hardwareContext?.())
        ? 'promptUnmatched'
        : approvalMode,
    )
    this.hardwareGuard = new SessionHardwareGuard(
      () => ({
        ...deps.hardwareContext?.(),
        workspaceRoot: deps.workspaceRoot,
        isCommandActive: this.active !== undefined || this.userShells.size > 0,
        isUnattended:
          deps.hardwareContext?.().isUnattended === true ||
          this.isSubagent ||
          deps.isUnattended?.() === true ||
          this.active?.confirmedRequest !== undefined ||
          this.active?.isGoalWake === true,
      }),
      (id) => this.pendingApprovalEvents.get(id),
      (id) => {
        const request = this.pendingApprovalEvents.get(id)
        if (request !== undefined)
          this.pendingApprovals.get(id)?.resolve({
            approvalId: id,
            requirementId: request.requirementId,
            choiceId: APPROVAL_CHOICE_IDS.abort,
          })
      },
    )
    if (
      parentSession !== undefined &&
      isPositivelyHardwareWorkspace(parentSession.hardwareGuard.current())
    )
      this.hardwareGuard.observe({ isHardwareWorkspace: true })
    this.searchMaxPerRequest = deps.webSearchMaxPerRequest?.() ?? WEB_SEARCH_MAX_PER_REQUEST
    // The hook and subagent counts as settings (M127), captured once for
    // the session like the search count above. D121: 0 is no limit of ours;
    // a set whole count governs as set (NOLIMITSSET: the removed 8/64 ranges
    // were ours — no provider documents them).
    this.stopContinuationLimit = stopContinuationLimitFor(
      deps.hookMaxStopContinuations?.() ?? SETTING_DEFAULTS.hooksMaxStopContinuations,
    )
    this.subagentConcurrency = subagentConcurrencyFor(
      deps.subagentMaxConcurrent?.() ?? SETTING_DEFAULTS.subagentMaxConcurrent,
    )
    this.sessionPermissions = new PermissionEngine(approvalMode)
    this.policies = new PolicyCache(
      deps.permissionSettings ?? (() => NO_PERMISSION_SETTINGS),
      deps.platform,
    )
    this.budget = new MediaBudget()
    // One production media service per session (M105 W): the session tells
    // it, per request, whether spending is capped, so an unknown rate
    // refuses only under a cap (D85.6).
    this.media = deps.createMediaReplay?.(sessionId, {
      isCapped: () => this.isMediaCapped(),
      isClosed: () => this.isDisposed,
      // The record the selected model resolved to in this session, while
      // that resolution is current: a prepared item is gated and priced
      // through it, never through a vendor table alone (D85.1).
      capabilityRecord: (modelId) => {
        const resolved = this.resolvedModels.get(modelId)
        return resolved?.isCurrent() === true ? resolved.capabilityRecord : undefined
      },
    })
    if (agent !== undefined) {
      this.effort = agent.effort
    }
    // Packing is a full session's own store (its originals); a subagent's
    // calls are its parent's conversation to pack, never its own. The store
    // itself loads on the first turn (ensurePacking).
    this.packForSession = !isSubagent && deps.observationPacking?.() === true
    const { memory } = this.deps
    this.context = new WorkspaceContext({
      io: this.deps.contextIo,
      workspaceRoot: deps.workspaceRoot,
      platform: deps.platform,
      personalSkillsRoot: deps.personalSkillsRoot,
      bundledSkills: deps.bundledSkills,
      personalAgentsRoot: deps.personalAgentsRoot,
      // A child cannot spawn, so it reads no agents (M76).
      hasAgents: !isSubagent,
      isWorkspaceTrusted: deps.isWorkspaceTrusted,
      loadMemory:
        memory === undefined
          ? undefined
          : async () => {
              const recorded = await this.contentReads.run(recordOperation, {
                kind: 'memory',
                store: memory,
              })
              for (const snapshot of recorded.value)
                this.contentOrigins.set(contentHash(JSON.stringify(snapshot)), {
                  source: { kind: 'harness', operation: 'memory-snapshot' },
                  scope: recorded.scope,
                })
              return recorded.value
            },
      recordDerived: (bytes, scope) => {
        this.contentOrigins.set(contentHash(bytes), {
          source: { kind: 'harness', operation: 'workspace-context' },
          scope,
        })
      },
      warn: (message) => {
        deps.log.warn(`Workspace context: ${message}`)
      },
    })
    const startedAt = deps.now()
    this.promptDate = localPromptDate(startedAt)
    this.createdAt = new Date(startedAt).toISOString()
    this.lastActivityAt = this.createdAt
    if (deps.store !== undefined && deps.scheduleStore !== undefined) {
      this.schedules = {
        create: async (cadence, prompt) => {
          const schedules = await this.loadSchedules()
          return await schedules.createSchedule(cadence, prompt)
        },
        list: async () => {
          const schedules = await this.loadSchedules()
          return await schedules.listSchedules()
        },
        cancel: async (id) => {
          const schedules = await this.loadSchedules()
          return await schedules.cancelSchedule(id)
        },
        run: async (id, occurrenceMs, confirmed) =>
          await this.runSchedule(id, occurrenceMs, confirmed),
      }
    }
  }

  private get team(): ReturnType<typeof createTeamRuntime> {
    if (this.teamRuntime === undefined) throw new Error('team runtime was not prepared')
    return this.teamRuntime
  }

  private async prepareTeamRuntime(): Promise<void> {
    this.teamRuntimeLoading ??= (async () => {
      const entry = await import('../../team/teamEntry.js')
      this.teamRuntime = entry.createTeamRuntime(UI_TEXT, uiLocale())
      this.teamCommands = new this.teamRuntime.TeamCommandRegistry(async () => {
        if (this.deps.store !== undefined) await this.onPersisted('team')
      })
      this.teamCommands.restore(this.storedTeamCommands)
    })()
    await this.teamRuntimeLoading
  }

  /**
  A stale-record refusal that names the run the user actually started: a
  scheduled prompt keeps its schedule guidance, compaction names
  compaction, and an ordinary turn names the turn. Resolution-time callers
  with no run in flight fall back to neutral retry guidance.
  */
  private staleRecordError(isCompaction = false): Error {
    if (isCompaction || this.compacting !== undefined)
      return new Error(UI_TEXT.requestStaleCompaction)
    if (this.active?.confirmedRequest !== undefined)
      return new Error(UI_TEXT.scheduleConfirmationExpired)
    return new Error(
      this.active === undefined ? UI_TEXT.requestStaleRetry : UI_TEXT.requestStaleTurn,
    )
  }

  private async resolveModel(ref = this.modelId): Promise<ResolvedModel> {
    // A plan turn resolves from the catalogue's own facts, fetched when no
    // listing warmed the client's cache; without them the policy keeps
    // today's behaviour.
    const planFacts =
      this.deps.client.isPlanModel?.(ref) === true
        ? await this.deps.client.planModelFacts?.(ref)
        : undefined
    let model: ResolvedModel | undefined
    if (
      ref.includes('/') &&
      (this.deps.models !== undefined || this.deps.client.isPlanModel?.(ref) !== true)
    )
      model = await this.deps.models?.resolve(ref)
    else if (this.accountLease === undefined)
      model = metaResolvedModel(ref, this.deps.client, planFacts)
    else
      model = {
        ...metaResolvedModel(ref, this.deps.client, planFacts),
        client: this.accountLease.client,
        isCurrent: this.accountLease.isCurrent,
      }
    if (model?.ref !== ref) {
      // Unknown: the sentence names the id as typed, the entry that was
      // asked, and what the person can do. No request was sent.
      throw new Error(unknownModelRefText(ref))
    }
    if (!model.isCurrent()) {
      // Stale, not unknown: the record changed while resolving, so the
      // stale sentence and its retry remedy are the true ones (as the
      // provider registry itself answers a stale record).
      throw this.staleRecordError()
    }
    if (ref.includes('/')) {
      this.modelKeyDigests.set(ref, await model.client.currentKeyDigest())
      if (!model.isCurrent()) throw this.staleRecordError()
    }
    this.resolvedModels.set(ref, model)
    return model
  }

  private selectedModel(ref = this.modelId): ResolvedModel {
    const found = this.resolvedModels.get(ref)
    if (found !== undefined) return found
    if (ref.includes('/') && this.deps.client.isPlanModel?.(ref) !== true)
      throw new Error(unknownModelRefText(ref))
    return metaResolvedModel(ref, this.deps.client)
  }

  private modelPolicy() {
    return this.resolvedModels.get(this.modelId)?.policy ?? modelPolicyFor(this.modelId)
  }

  private get client(): ProviderClient {
    return this.getScheduledRun() === undefined ? this.deps.client : this.scheduledClient
  }

  private scheduledModelClient(resolved: ResolvedModel): ModelClient {
    if (this.getScheduledRun() === undefined) return resolved.client
    if (resolved.client === this.deps.client) return this.client
    const bound = resolved.client.withScheduleAuthority?.(
      () => this.getScheduledRun(),
      resolved.price,
    )
    if (bound === undefined) throw new Error(UI_TEXT.schedulePaidOff)
    return bound
  }

  private get permissions(): PermissionEngine {
    return this.active?.schedulePermissions ?? this.sessionPermissions
  }

  private emit(event: AgentEvent): void {
    const safe = redactDiagnosticEvent(event)
    notify(this.listeners, safe, this.deps.log, 'modelApi.event', (diagnostic) => {
      notify(this.listeners, diagnostic, this.deps.log, 'backend.diagnostic')
    })
  }

  private notifyUsage(observer: () => void): void {
    notify([observer], undefined, this.deps.log, 'modelApi.usage', (event) => {
      this.reportListenerFailure(event)
    })
  }

  private touch(): void {
    this.lastActivityAt = new Date(this.deps.now()).toISOString()
    notify([this.onChanged], undefined, this.deps.log, 'modelApi.changed', (event) => {
      this.emit(event)
    })
  }

  private hookPayload(
    event: HookEvent,
    turnId: string | undefined,
    fields: Readonly<Record<string, unknown>>,
  ): Readonly<Record<string, unknown>> {
    return {
      hook_event_name: event,
      session_id: this.sessionId,
      ...(turnId !== undefined && { turn_id: turnId }),
      cwd: this.deps.workspaceRoot,
      transcript_path: null,
      model: this.modelId,
      model_provider: replayProducer(
        typeof fields['model'] === 'string' ? fields['model'] : this.modelId,
      ).provider,
      permission_mode: this.permissions.currentMode,
      ...fields,
      ...(this.active?.scheduleRun !== undefined && {
        unattended: true,
        schedule_id: this.active.scheduleRun.context.scheduleId,
        requester_id: `schedule:${this.active.scheduleRun.context.scheduleId}`,
      }),
    }
  }

  private async appendHookContexts(turnId: string, contexts: readonly string[]): Promise<void> {
    for (const context of contexts) {
      // TOOLCAP: hook context enters through the bound like every tool
      // result; a cut hook note keeps its spill, paged the same way.
      const bounded = boundToolResultText(context, this.toolResultLimits())
      let text: BoundedToolText = bounded.text
      if (bounded.cut !== undefined) {
        const key = `hook-${turnId}-${String(this.hookTokensAdded)}`
        text = await this.boundHookNote(key, context, bounded)
      }
      this.hookTokensAdded += estimatePackTokens(text.length)
      this.replay.push({
        turnId,
        item: toolNoteItem(text),
      })
    }
    if (contexts.length > 0) this.emitUsage()
  }

  /**
  TOOLCAP: the session's per-result limits. The byte guard is the
  configured cap, refused with its reason when it cannot be honoured; the
  window share follows the room the replay leaves in the model's window.
  */
  private toolResultLimits(): ToolResultLimits {
    const windowTokens = this.toolResultWindowTokens()
    // The above-window refusal is judged against the model's whole window
    // (what its sentence names), never the room left: judged on the room
    // left, a cap that fits the window would be refused mid-session as the
    // replay grows, with a window size in the sentence that is not the
    // model's.
    const validated = validateToolResultCap(
      this.deps.maxToolOutputBytes?.(),
      this.modelWindowTokens(),
    )
    if ('refused' in validated) {
      // D121: no fallback of ours — a refused cap is treated as unset: the
      // result enters whole unless the model's window share cuts it. The
      // warning names the refusal in plain words.
      if (!this.capRefusedSaid) {
        this.capRefusedSaid = true
        const reason = capRefusalReason(validated.refused)
        this.deps.log.warn(`Tool-output cap refused: ${reason}`)
        this.emit({
          type: 'backendNotice',
          level: 'warning',
          text: fill(UI_TEXT.toolResultCapRefused, {
            source: 'setting',
            value: formatNumber(this.deps.maxToolOutputBytes?.() ?? 0),
            reason,
          }),
        })
      }
      return limitsForByteGuard(Infinity, windowTokens)
    }
    return limitsForByteGuard(validated.bytes, windowTokens)
  }

  /** TOOLCAP: the model's whole window in tokens; unknown when it names none. */
  private modelWindowTokens(): number | undefined {
    const window =
      contextModelFor(this.deps, this.modelId)?.contextTokens ??
      this.sendingContextModel?.contextTokens
    return window !== undefined && Number.isSafeInteger(window) && window > 0 ? window : undefined
  }

  /**
  TOOLCAP: what is left of the model's window in tokens: the window less
  the replay's estimated tokens and room for the reply. Unknown when the
  model names no window; the share is then skipped, never guessed.
  */
  private toolResultWindowTokens(): number | undefined {
    const window = this.modelWindowTokens()
    if (window === undefined) return undefined
    // One straight pass over the replay: JSON per item, never the whole
    // conversation held twice.
    let chars = 0
    for (const entry of this.replay) chars += JSON.stringify(entry.item).length
    return Math.max(0, window - estimatePackTokens(chars) - MODEL_API_MAX_OUTPUT_TOKENS)
  }

  /**
  TOOLCAP: the one function every tool result passes through on its way
  into the conversation. Under every cap the text returns byte-identical;
  a cut result's full text is spilled where the file tools can page it,
  and the model and the person each get the one-line notice naming what
  was cut and the spill. Never silent, never a bare success.
  */
  private async boundToolOutput(
    callId: string,
    text: string,
  ): Promise<
    | {
        readonly requestOutput: BoundedToolText
        readonly visibleOutput: string
        readonly cut: undefined
        readonly spill: undefined
      }
    | {
        readonly requestOutput: BoundedToolText
        readonly visibleOutput: string
        readonly cut: ToolResultCut
        /** Undefined when the spill file could not be written; the notices say so. */
        readonly spill: string | undefined
      }
  > {
    const bounded = boundToolResultText(text, this.toolResultLimits())
    if (bounded.cut === undefined) {
      return {
        requestOutput: bounded.text,
        visibleOutput: text,
        cut: undefined,
        spill: undefined,
      }
    }
    const relative = await this.writeSpill(callId, text)
    this.cutToolOutputs.add(callId)
    return {
      requestOutput: withCutNotice(bounded.text, cutNotice(bounded.cut, relative, callId)),
      visibleOutput: `${bounded.text}\n${this.cutPreview(bounded.cut, relative)}`,
      cut: bounded.cut,
      spill: relative,
    }
  }

  /**
  TOOLCAP: a cut hook note, spilled and noticed like a tool result. The
  spill write is awaited: the notice never names a file not yet kept.
  */
  private async boundHookNote(
    callId: string,
    text: string,
    bounded: BoundToolResult,
  ): Promise<BoundedToolText> {
    if (bounded.cut === undefined) return bounded.text
    const relative = await this.writeSpill(callId, text)
    this.cutToolOutputs.add(callId)
    return withCutNotice(bounded.text, cutNotice(bounded.cut, relative, callId))
  }

  /**
  TOOLCAP: a finished call's outcome through the bound. Text parts ride
  the same cut text the model gets (images ride unchanged); the row keeps
  the person's preview. Outcomes already under every cap pass through
  untouched, so requests without an oversized result stay byte-identical.
  */
  private async boundOutcome(
    callId: string,
    outcome: ToolOutcome,
  ): Promise<{
    readonly outcome: ToolOutcome
    readonly requestOutput: BoundedToolText | readonly FunctionOutputPart[]
  }> {
    const bounded = await this.boundToolOutput(callId, outcome.output)
    if (bounded.cut === undefined) {
      return { outcome, requestOutput: outcome.outputParts ?? bounded.requestOutput }
    }
    // The row keeps its own text (line-numbered reads, per-stream clips)
    // with the plain-words preview appended; the request carries the branded
    // text (or the parts with the branded text), never a bare string.
    const requestText = bounded.requestOutput
    const requestParts =
      outcome.outputParts === undefined
        ? undefined
        : outcome.outputParts.map((part) =>
            part.type === 'input_text' ? { ...part, text: requestText } : part,
          )
    return {
      outcome: {
        ...outcome,
        output: requestText,
        visibleOutput: `${outcome.visibleOutput}\n${this.cutPreview(bounded.cut, bounded.spill)}`,
        ...(requestParts !== undefined && { outputParts: requestParts }),
      },
      requestOutput: requestParts ?? requestText,
    }
  }

  /** TOOLCAP: the person's preview of a cut says the same in plain words. */
  private cutPreview(cut: ToolResultCut, spill: string | undefined): string {
    return spill === undefined
      ? fill(UI_TEXT.toolResultCutPreviewUnkept, {
          total: formatNumber(cut.totalChars),
          omitted: formatNumber(cut.omittedChars),
        })
      : fill(UI_TEXT.toolResultCutPreview, {
          total: formatNumber(cut.totalChars),
          head: formatNumber(cut.headLines),
          tail: formatNumber(cut.tailLines),
          omitted: formatNumber(cut.omittedChars),
          spill,
        })
  }

  /** TOOLCAP: the spill's workspace-relative path (forward slashes, every platform). */
  private spillRelative(callId: string): string {
    return `${TOOL_RESULT_SPILL_DIR}/${spillName(this.sessionId, callId)}`
  }

  /**
  TOOLCAP: keep the cut result's full text where the file tools can page
  it: under the session's spill directory in the workspace root, with a
  `.gitignore` keeping spills out of git. A failed write (a read-only
  workspace) is said out loud (log and person notice) and returns
  undefined: the cut text still goes to the model with a notice that
  names no file, so a spill failure never ends the turn it was cutting
  for.
  */
  private async writeSpill(callId: string, text: string): Promise<string | undefined> {
    const relative = this.spillRelative(callId)
    const p = pathModule(this.deps.platform)
    const absolute = p.resolve(this.deps.workspaceRoot, relative).replaceAll('\\', '/')
    const ignore = p
      .resolve(this.deps.workspaceRoot, TOOL_RESULT_SPILL_DIR, '.gitignore')
      .replaceAll('\\', '/')
    try {
      await this.deps.io.writeFile(ignore, '*.txt\n')
      await this.deps.io.writeFile(absolute, text)
    } catch (error: unknown) {
      this.deps.log.warn(`Tool-result spill failed: ${describe(error)}`)
      this.emit({
        type: 'backendNotice',
        level: 'warning',
        text: fill(UI_TEXT.toolResultSpillFailed, { spill: relative }),
      })
      return undefined
    }
    this.spills.add(relative)
    this.spillById.set(callId, relative)
    return relative
  }

  /**
  TOOLCAP: a sub-agent reply through the bound from a push site that
  cannot await (child-event handlers, restore). Child texts are already
  capped at construction, so a cut is the line edge or a nearly spent
  window; the spill path is deterministic and registered before the write
  it names, which lands before the next send. Failures are said out loud.
  */
  private noteChildCut(childId: string, text: string): BoundedToolText {
    return this.noteSyncCut(`child-${childId}`, childId, text)
  }

  /**
  TOOLCAP: text through the bound from a synchronous push site (fork,
  restore). The deterministic spill path registers before the write it
  names; the write lands before the next send. The bound is idempotent,
  so already-cut text passes through untouched.
  */
  private noteSyncCut(key: string, noticeId: string, text: string): BoundedToolText {
    const bounded = boundToolResultText(text, this.toolResultLimits())
    if (bounded.cut === undefined) return bounded.text
    const relative = this.spillRelative(key)
    this.spillById.set(key, relative)
    this.spillById.set(noticeId, relative)
    // A failed write is said by writeSpill itself (log and person notice).
    void this.writeSpill(key, text)
    this.cutToolOutputs.add(key)
    return withCutNotice(bounded.text, cutNotice(bounded.cut, relative, noticeId))
  }

  /**
  TOOLCAP recovery (a): replace the largest tool results still riding
  whole (a restored session's, or from before a smaller window) with the
  same cut form new results get, spills kept. Covers call outputs and the
  harness's own result notes (sub-agent and background leads); the user's
  own words are never cut. Returns how many were cut.
  */
  private async trimLargestToolOutputs(): Promise<number> {
    let replaced = 0
    for (const [index, entry] of this.replay.entries()) {
      const item = entry.item
      if (item.type === 'function_call_output' && typeof item.output === 'string') {
        if (this.cutToolOutputs.has(item.call_id)) continue
        const bounded = boundToolResultText(item.output, this.toolResultLimits())
        if (bounded.cut === undefined) continue
        const relative = await this.writeSpill(item.call_id, item.output)
        this.replay[index] = {
          ...entry,
          item: {
            ...item,
            output: withCutNotice(bounded.text, cutNotice(bounded.cut, relative, item.call_id)),
          },
        }
        this.cutToolOutputs.add(item.call_id)
        replaced += 1
        continue
      }
      const part =
        item.type === 'message' && item.role === 'user' && item.content.length === 1
          ? item.content[0]
          : undefined
      if (
        part?.type !== 'input_text' ||
        (!part.text.startsWith(MODEL_API_MODEL_TEXT.subagentResult) &&
          !part.text.startsWith(PACK_MODEL_TEXT.backgroundEndedLead))
      ) {
        continue
      }
      const key = `trim-${String(index)}`
      if (this.cutToolOutputs.has(key)) continue
      const bounded = boundToolResultText(part.text, this.toolResultLimits())
      if (bounded.cut === undefined) continue
      const relative = await this.writeSpill(key, part.text)
      this.replay[index] = {
        ...entry,
        item: {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: withCutNotice(bounded.text, cutNotice(bounded.cut, relative, key)),
            },
          ],
        },
      }
      this.cutToolOutputs.add(key)
      replaced += 1
    }
    return replaced
  }

  /** The hooks that run for this session: none in a side chat or with the opt-in off (M51). */
  private enabledHooks(): readonly HookDefinition[] {
    return this.isSideChat || this.deps.isHooksEnabled?.() === false ? [] : this.hooks
  }

  /**
  Lane P's adapters for imported hooks (M91 lane W), from their own bundle
  (dist/foreignHooks.js, D6), loaded the first time this session runs a
  hook while it holds one. One per session: a Cursor stop script's loop
  count lives as long as the conversation. Undefined when the bundle cannot
  load: the imported hooks are then skipped, said in the log.
  */
  private async foreignHookAdapter(): Promise<ForeignHookAdapter | undefined> {
    this.foreignAdapter ??= (async () => {
      try {
        const entry = await import('./foreignHooksEntry.js')
        const exported: unknown = entry.createForeignHookAdapter
        if (typeof exported !== 'function') throw new TypeError('Invalid hook adapter export')
        const create: typeof CreateForeignHookAdapter = entry.createForeignHookAdapter
        const plugins = this.deps.pluginHooks
        return create({
          workspaceRoot: this.deps.workspaceRoot,
          platform: this.deps.platform,
          io: this.deps.io,
          homeDir: homedir(),
          ...(this.deps.hookMatcherTimeoutMs !== undefined && {
            matcherTimeoutMs: this.deps.hookMatcherTimeoutMs,
          }),
          ...(plugins !== undefined && {
            plugins: {
              env: plugins.env(),
              containment: plugins.containment,
              warn: (message: string) => {
                this.deps.log.warn(`Model API hooks: ${message}`)
              },
              // A wait with no deadline of its own says how long it has
              // waited, as Model API requests do.
              notice: (message: string) => {
                this.deps.log.info(`Model API hooks: ${message}`)
              },
              ...(plugins.bounds !== undefined && { bounds: plugins.bounds }),
              // A plugin child is a process the running turn started (M86).
              onProcess: () => {
                this.noteProcessRan()
              },
              now: () => this.deps.now(),
            },
          }),
        })
      } catch {
        this.deps.log.warn('Model API hooks: the imported-hook adapters could not be loaded')
        return
      }
    })()
    return await this.foreignAdapter
  }

  /**
  The hook and MCP-form runtime (dist/hookRuntime.js, M91, D6): lane E's
  dispatcher, lane H's typed handlers and lane M's form checks, loaded the
  first time this session needs one. A bundle that cannot load rejects,
  and each caller fails its own safe way: a hook is skipped and logged, a
  form is refused, never accepted.
  */
  private async hookRuntime(): Promise<typeof HookRuntime> {
    return await import('./hookRuntimeEntry.js')
  }

  /**
  A call's arguments as its PreToolUse hooks see them. A rename also names
  the files it would write (M67), planned only when a hook would run and
  the mode allows the edit at all; the call then writes that same plan
  (`decideAndRunRename`), so a hook never allows one set of files while
  another is written.
  */
  private async codeIntelligence(): Promise<typeof CodeIntelEntry> {
    const entry = await import('./codeIntelEntry.js')
    installLanguageOnce('modelApiCodeIntel', (table, locale) => {
      entry.installLanguage(table, locale)
    })
    return entry
  }

  /**
  The deferred per-call helpers (dist/modelApiTools.js, D6): the hook
  call fields, the display-only argument previews, the fetch URL checks
  and the packing store with its spill paging, loaded on the first use.
  Each caller fails its own safe way: a hook field, preview or packing
  load failure ends the turn with the chunk named, a URL-check failure
  refuses the fetch, never an unchecked fetch and never a default value.
  
  Loaded once for the session: every model call, streamed tool call and
  URL check asks for it. A load that failed is not kept, so the next
  request tries again.
  */
  private async toolAssist(): Promise<typeof ModelApiTools> {
    this.assistLoad ??= import('./modelApiToolsEntry.js')
    let assist: typeof ModelApiTools
    try {
      assist = await this.assistLoad
    } catch (error) {
      this.assistLoad = undefined
      throw error
    }
    installLanguageOnce('modelApiTools', (table, locale) => {
      assist.setUiText(table, locale)
    })
    return assist
  }

  /**
  The packing store (dist/modelApiTools.js, D6): built on the first turn
  of a session that packs (`packForSession`, decided at session start),
  never at session start, so a session that never packs never loads it.
  A resumed session's ledger and sticky ids (kept in `restoredPackedTokens`
  and `restoredPackedCallIds` by the restore) land on the fresh store.
  A load that failed is not kept, so the next turn tries again; a turn
  that needs the store and cannot load it fails with the chunk named,
  never an unpacked turn and never a default ledger.
  */
  private async ensurePacking(): Promise<void> {
    if (!this.packForSession || this.packing !== undefined) {
      return
    }
    this.packLoad ??= (async (): Promise<void> => {
      try {
        const assist = await this.toolAssist()
        const packing = new assist.ObservationPack()
        packing.restoreSavings(this.restoredPackedTokens ?? 0)
        packing.restorePackedCallIds(
          this.restoredPackedCallIds ?? [],
          this.replay.map((entry) => entry.item),
        )
        this.packing = packing
      } catch (error) {
        this.packLoad = undefined
        throw error
      }
    })()
    await this.packLoad
  }

  /**
  The shared verify load: the construction below runs exactly once, so
  a second session turn never registers a second ledger. A load that
  failed is not kept, so the next one tries again.
  */
  private async ensureVerify(): Promise<void> {
    const loading = (this.verifyLoad ??= (async () => {
      const entry = await import('./modelApiVerifyEntry.js')
      const ledger = new entry.VerifyLedger()
      // Late joiners hear in-progress writes; nothing is judged before the
      // first ensure, so nothing missed before it can corrupt a verdict.
      this.workspaceEdits.add(ledger)
      this.verifyLoaded = { ledger, history: new entry.DiagnosticsHistory() }
    })())
    try {
      await loading
    } catch (error) {
      if (this.verifyLoad === loading) this.verifyLoad = undefined
      throw error
    }
  }

  /**
  The loaded verify state. Throws when the chunk never loaded: every
  entry that can reach it ensures first, so this is unreachable except
  on a bug. Never an undefined ledger: a check never runs on a default.
  */
  private verifyState(): NonNullable<ModelApiSession['verifyLoaded']> {
    const loaded = this.verifyLoaded
    if (loaded === undefined) throw new Error('Model API verify bundle is not loaded')
    return loaded
  }

  /**
  The verify loop's functions, loaded with the session side
  (dist/modelApiVerify.js, D6) ensured above. Each caller binds the
  namespace locally so the bundle-split gate can follow every member
  read to the chunk's exports (the toolAssist shape). A bundle that
  cannot load fails the caller that needed it, never a silent skip.
  */
  private async verifyFunctions(): Promise<typeof ModelApiVerify> {
    await this.ensureVerify()
    return await import('./modelApiVerifyEntry.js')
  }

  /**
  The image run-path, loaded with the session side
  (dist/modelApiImage.js, D6) on the first image call: the call checks, the
  purchase and the paid-use naming, and an attached image's resize to the
  model's documented bounds. Each caller binds the namespace locally
  so the bundle-split gate can follow every member read to the chunk's
  exports (the toolAssist shape). A bundle that cannot load fails the caller
  that needed it, never an unchecked image and never a default value.
  */
  private async imageFunctions(): Promise<typeof ModelApiImage> {
    return await import('./modelApiImageEntry.js')
  }

  /**
  What a tool call or goal command runs (dist/modelApiToolRun.js, D6):
  the file and shell tools' execution, the memory tool's placing and
  running, the browser check's placement, scope and report, and the goal
  tools' and commands' rules, loaded on the first of them. The tool list,
  the permission classes and every check before a card stay in this
  bundle. Each caller binds the namespace locally so the bundle-split gate
  can follow every member read to the chunk's exports (the toolAssist
  shape). A load that failed is not kept, so the next call tries again;
  until then the call that needed it fails, never a default outcome.
  */
  private async toolRun(): Promise<typeof ModelApiToolRun> {
    const loading = (this.toolRunLoad ??= import('./modelApiToolRunEntry.js'))
    let run: typeof ModelApiToolRun
    try {
      run = await loading
    } catch (error) {
      if (this.toolRunLoad === loading) this.toolRunLoad = undefined
      throw error
    }
    installLanguageOnce('modelApiToolRun', (table, locale) => {
      run.setUiText(table, locale)
    })
    return run
  }

  /**
  The hook call fields. A bundle that cannot load ends the turn with the
  chunk named: a hook never runs on a default payload.
  */
  private async hookCallFields(): Promise<typeof ModelApiTools> {
    try {
      return await this.toolAssist()
    } catch (error) {
      helpersFailure(this.deps.log, error)
      throw new Error(this.deps.helpersUnavailable?.() ?? UI_TEXT.modelApiToolsUnavailable, {
        cause: error,
      })
    }
  }

  /**
  A streaming call's display-only preview. A bundle that cannot load ends
  the turn with the chunk named: a call is never shown without its preview.
  */
  private async argumentPreviewAssist(
    previewFields: readonly string[] | undefined,
  ): Promise<ArgumentPreview> {
    try {
      const assist = await this.toolAssist()
      return new assist.ArgumentPreview(previewFields)
    } catch (error) {
      helpersFailure(this.deps.log, error)
      throw new Error(this.deps.helpersUnavailable?.() ?? UI_TEXT.modelApiToolsPreviewUnavailable, {
        cause: error,
      })
    }
  }

  /**
  A URL's first checks through the deferred helpers. A bundle that cannot
  load refuses the fetch (fail-closed: an unchecked URL is never fetched).
  */
  private async checkedPageUrl(raw: string): Promise<PageUrlCheck | undefined> {
    try {
      const assist = await this.toolAssist()
      return assist.checkPageUrl(raw)
    } catch (error) {
      helpersFailure(this.deps.log, error)
      return undefined
    }
  }

  private async preToolInput(
    call: FunctionCallItem,
    signal: AbortSignal,
  ): Promise<Readonly<Record<string, unknown>>> {
    const args = argumentsOf(call)
    const deps = this.codeIntelDeps()
    if (
      deps === undefined ||
      signal.aborted ||
      call.name !== CODE_INTEL_TOOLS.renameSymbol ||
      this.enabledHooks().length === 0
    ) {
      return toolHookInput(args)
    }
    const hooks = await import('./modelApiHooksEntry.js')
    if (
      hooks.matchingHooks(this.enabledHooks(), 'PreToolUse', toolMatcherNames(call.name)).length ===
        0 ||
      this.judgementWithHook({ toolName: call.name, toolClass: 'edit' }, false).verdict === 'deny'
    ) {
      return toolHookInput(args)
    }
    const { planRenameCall, renameHookFiles } = await this.codeIntelligence()
    const planning = planRenameCall(call.arguments, deps)
    this.hookRenamePlans.set(call, planning)
    try {
      const planned = await unlessStopped(planning, signal)
      return toolHookInput(planned.ok ? { ...args, files: renameHookFiles(planned.plan) } : args)
    } catch {
      // A Stop, or the provider's own refusal: the call itself then ends with
      // its row and its output (a Stop's included), which a throw from here,
      // before the row exists, would leave without one (D26).
      return toolHookInput(args)
    }
  }

  private async runHooks(
    event: HookEvent,
    turnId: string | undefined,
    fields: Readonly<Record<string, unknown>>,
    matcher: string | readonly string[] | undefined,
    signal: AbortSignal | undefined,
    shouldReplayContext = true,
    shouldShowMessages = true,
    foreignContext?: ForeignDispatchContext,
    shouldSkip = false,
  ): Promise<HookDispatch> {
    const runHook = this.deps.io.runHook?.bind(this.deps.io)
    const hooks = this.enabledHooks()
    if (hooks.length === 0)
      return {
        blockedReason: undefined,
        contexts: [],
        messages: [],
        updatedInput: undefined,
        forceApproval: false,
        stopReason: undefined,
        approvalDecision: undefined,
      }
    const { dispatchHooks } = (this.modelHooksRuntime ??= await import('./modelApiHooksEntry.js'))
    const adapter = hooks.some((hook) => hook.foreign !== undefined)
      ? await this.foreignHookAdapter()
      : undefined
    const runHookHttp = this.deps.io.runHookHttp?.bind(this.deps.io)
    const result = await dispatchHooks(
      shouldSkip ? [] : hooks,
      event,
      this.hookPayload(event, turnId, fields),
      matcher,
      // A hook's command is a process the running turn started (M86).
      runHook === undefined
        ? {}
        : {
            runHook: async (...args: Parameters<typeof runHook>) => {
              if (isPositivelyHardwareWorkspace(this.hardwareGuard.current()))
                throw new Error(UI_TEXT.hardwareUnattended)
              this.noteProcessRan()
              const [command, payload, cwd, timeoutMs, hookSignal, extraEnvNames] = args
              return await runHook(
                command,
                payload,
                cwd,
                timeoutMs,
                hookSignal,
                extraEnvNames,
                () => {
                  if (isPositivelyHardwareWorkspace(this.hardwareGuard.current()))
                    throw new Error(UI_TEXT.hardwareUnattended)
                },
              )
            },
          },
      signal,
      (warning) => {
        this.deps.log.warn(`Model API hooks: ${warning}`)
      },
      // M91 typed handlers (D70, lane H): the http POST over the host's
      // pinned path when wired, the MCP tool call through its own approval
      // path, the allowlist setting, and the trust posture re-checked at
      // every run. Absent runners skip their handlers. The runner itself
      // loads with the hook runtime on the first typed handler.
      {
        runTyped: async (...args) => {
          const runtime = await this.hookRuntime()
          return await runtime.runTypedHandler(...args)
        },
        ...(runHookHttp !== undefined && {
          httpPost: async (url, payload, hookSignal) => {
            this.noteProcessRan()
            return await runHookHttp(url, payload, hookSignal)
          },
        }),
        callMcpTool: async (server, tool, argsJson, hookSignal) => {
          this.noteProcessRan()
          return await this.runHookMcpTool(server, tool, argsJson, hookSignal)
        },
        runModelTurn: async (input, hookSignal) => {
          this.noteProcessRan()
          return await this.runHookModelTurn(
            input.kind,
            input.system,
            input.user,
            event,
            hookSignal,
          )
        },
        httpAllowlist: () => this.deps.hookHttpAllowedHosts?.() ?? [],
        isNetworkAllowed: () =>
          this.deps.isWorkspaceTrusted() && this.deps.isHookNetworkAllowed?.() === true,
        isHookModelsOn: () => this.deps.isPaidFeatureOn('hookModels'),
        allowsHookModelUse: async (request) =>
          this.active?.scheduleRun === undefined &&
          ((this.deps.accountRequests?.paidClient !== undefined && !this.modelId.includes('/')) ||
            (await this.deps.allowsPaidUse(
              {
                feature: 'hookModels',
                event: request.event,
                kind: request.kind,
                modelId: request.modelId,
                ...(this.deps.hookModelDailyBudget !== undefined && {
                  dailyBudgetUsd: this.deps.hookModelDailyBudget.capUsd(),
                }),
              },
              false,
              this.askingSessionId,
            )) === true),
        isTurnCallReserved: () => this.isWrapUpSlotReserved(),
        noteHookModelRun: () => {
          this.notifyUsage(() => {
            this.deps.notePaidUse('hookModels', 1)
          })
        },
        noteHookModelUsage: (modelId, usage) => {
          this.notifyUsage(() => this.deps.noteHookModelUsage?.(modelId, usage))
        },
        modelId: this.modelId,
      },
      adapter,
      foreignContext,
      event === 'Interrupt'
        ? (execution) => {
            this.track(execution, false)
          }
        : undefined,
      // 0 starts them all at once, as Muse Code does (M127 setting).
      { maxRunningCommands: this.deps.hookMaxRunningCommands?.() ?? 0 },
    )
    if (shouldShowMessages) {
      for (const message of result.messages) {
        this.emit({ type: 'backendNotice', level: 'info', text: message })
      }
    }
    if (turnId !== undefined && shouldReplayContext) {
      await this.appendHookContexts(turnId, result.contexts)
    }
    return result
  }

  /**
  Muse Code's Interrupt (1.4.0, captured in docs/certification/m91.md): an
  async-only observation fired when a running turn or compaction is
  cancelled, never on an idle close or after its terminal is selected.
  Session-owned async work survives the turn abort; answers apply nothing.
  */
  private fireInterrupt(): void {
    const work = this.active?.abort ?? this.compacting
    const turnId = this.active?.turnId ?? this.turnIds.at(-1)
    if (
      work === undefined ||
      turnId === undefined ||
      this.active?.isFinalizing === true ||
      this.interruptedWork.has(work)
    ) {
      return
    }
    this.interruptedWork.add(work)
    this.track(
      this.runHooks(
        'Interrupt',
        turnId,
        {},
        undefined,
        this.interruptLifetime.signal,
        false,
        false,
      ),
      false,
    )
  }

  /** The extension hooks that run for this session: none in a side chat or with the opt-in off. */
  private enabledExtensionHooks(): readonly ExtensionHookDefinition[] {
    return this.isSideChat ||
      !this.deps.isWorkspaceTrusted() ||
      this.deps.isHooksEnabled?.() === false
      ? []
      : this.extensionHooks
  }

  private extensionHookContext(turnId: string | undefined): ExtensionHookContext {
    return {
      sessionId: this.sessionId,
      workspaceRoot: this.deps.workspaceRoot,
      modelId: this.modelId,
      // M95b acceptance 10: the envelope names the turn's own provider,
      // like the sibling hookPayload, so a plan turn reports its plan.
      providerId: replayProducer(this.modelId).provider,
      permissionMode: this.permissions.currentMode,
      ...(turnId !== undefined && { turnId }),
    }
  }

  /**
  Fire one extension event (M91 lane E). Hook context goes at the tail of
  the turn's replay only (SoL-Pi rule 2); without a turn there is nowhere
  for it, so it is dropped. Messages are shown as notices either way.
  Undefined when no extension hook is configured, so the hooks-off path
  stays byte-identical (SoL-Pi rule 7). A caller that places the contexts
  itself (AfterAgentThought's tail merge) passes `shouldReplayContexts` false, so
  each context is replayed exactly once.
  */
  private async fireExtensionHooks(
    event: ExtensionHookEvent,
    turnId: string | undefined,
    fields: Readonly<Record<string, unknown>>,
    matcherValue: string | undefined,
    signal: AbortSignal | undefined,
    shouldReplayContexts = true,
    onlySources?: readonly ExtensionHookDefinition['source'][],
  ): Promise<ExtensionHookDispatch | undefined> {
    const enabled = this.enabledExtensionHooks()
    const hooks =
      onlySources === undefined
        ? enabled
        : enabled.filter((hook) => onlySources.includes(hook.source))
    if (hooks.length === 0) {
      return undefined
    }
    let runtime: typeof HookRuntime
    try {
      runtime = await this.hookRuntime()
    } catch {
      this.deps.log.warn(
        `Model API extension hooks: ${event}: the hook runtime could not be loaded; no hook ran`,
      )
      return emptyExtensionDispatch()
    }
    const runHook = this.deps.io.runHook?.bind(this.deps.io)
    const result = await runtime.dispatchExtensionHooks({
      hooks,
      event,
      payload: extensionHookPayload(event, this.extensionHookContext(turnId), {
        ...fields,
        ...(this.active?.scheduleRun !== undefined && {
          unattended: true,
          schedule_id: this.active.scheduleRun.context.scheduleId,
        }),
      }),
      matcherValue,
      // A hook's command is a process the running turn started (M86).
      io:
        runHook === undefined
          ? {}
          : {
              runHook: async (...args: Parameters<typeof runHook>) => {
                this.noteProcessRan()
                return await runHook(...args)
              },
            },
      cwd: this.deps.workspaceRoot,
      signal,
      warn: (warning) => {
        this.deps.log.warn(`Model API extension hooks: ${warning}`)
      },
      isAllowed: () => this.enabledExtensionHooks().length > 0 && !this.isDisposed,
    })
    for (const message of result.messages) {
      this.emit({ type: 'backendNotice', level: 'info', text: message })
    }
    if (turnId !== undefined && shouldReplayContexts) {
      await this.appendHookContexts(turnId, result.contexts)
    }
    return result
  }

  /** A BeforeToolSelection narrowing for this turn, if a hook set one. */
  private toolSelectionFor(turnId: string): readonly string[] | undefined {
    return this.toolSelection?.turnId === turnId ? this.toolSelection.allowed : undefined
  }

  /**
  Narrow the offered tools for this request (M91 lane E): BeforeToolSelection
  sees the declared tools and answers a subset, enforced at call admission.
  The declared list never changes (SoL-Pi rule 1): a filtered declaration
  would lie to the next request's prefix check. A tool-less request has
  nothing to narrow, so hooks stay quiet and cannot clobber the turn.
  */
  private async selectToolsForTurn(
    turnId: string,
    body: CreateResponseBody,
    signal: AbortSignal,
  ): Promise<void> {
    const offered = body.tools.map((tool) => (tool.type === 'function' ? tool.name : tool.type))
    if (offered.length === 0) {
      return
    }
    this.toolSelection = undefined
    const selected = await this.fireExtensionHooks(
      'BeforeToolSelection',
      turnId,
      beforeToolSelectionFields(offered),
      undefined,
      signal,
    )
    const allowed = selected?.allowedTools
    if (allowed === undefined) return
    this.toolSelection = { turnId, allowed: allowed.filter((name) => offered.includes(name)) }
    const blockedHosted = body.tools.find(
      (tool) => tool.type !== 'function' && !allowed.includes(tool.type),
    )
    if (blockedHosted !== undefined)
      throw new HookStoppedError(`${blockedHosted.type}: ${UI_TEXT.hookToolRemoved}`)
    const removed = offered.filter((name) => !this.toolSelection?.allowed.includes(name))
    if (removed.length > 0) {
      await this.appendHookContexts(turnId, [
        `${MODEL_API_MODEL_TEXT.hookToolsUnavailable} ${removed.join(', ')}`,
      ])
    }
  }

  /** Pre-call veto and context use the same boundary for turns and compaction. */
  private async beforeModelCall(
    turnId: string,
    body: CreateResponseBody,
    requestId: string,
    attempt: number,
    step: number,
    signal: AbortSignal,
  ): Promise<void> {
    await this.selectToolsForTurn(turnId, body, signal)
    // A playback answers from working memory only (D203): no PreLLMCall
    // dispatch on its requests — a hook handler can start processes, call
    // HTTP or MCP handlers, and append fetched context. (A tool-less request
    // has nothing to narrow, so the selection above already stays quiet.)
    if (this.isPlaybackTurn()) {
      return
    }
    const fields = await this.hookCallFields()
    const pre = await this.runHooks(
      'PreLLMCall',
      turnId,
      fields.preModelCallFields(body, requestId, attempt, step),
      replayProducer(body.model).provider,
      signal,
      false,
    )
    if (pre.blockedReason !== undefined) {
      throw new HookStoppedError(pre.blockedReason)
    }
    await this.appendHookContexts(turnId, pre.contexts)
  }

  private async collectStartHooks(
    source: 'startup' | 'resume' | 'fork' | 'compact',
    signal: AbortSignal | undefined,
  ): Promise<void> {
    const start = await this.runHooks(
      'SessionStart',
      undefined,
      { source },
      source,
      signal,
      false,
      false,
    )
    this.pendingHookContexts.push(...start.contexts)
    this.pendingHookMessages.push(...start.messages)
    if (source === 'compact') {
      // Manual compaction has no running turn to stop. The next user turn is
      // unrelated and must not inherit a veto from this completed operation.
      if (start.stopReason !== undefined) {
        this.pendingHookMessages.push(start.stopReason)
      }
    } else {
      this.hookStartStopReason = start.stopReason
    }
  }

  /** What the code intelligence tools work with (M67); undefined without language services. */
  private codeIntelDeps(): CodeIntelDeps | undefined {
    const { codeIntel } = this.deps
    const run = this.active?.scheduleRun
    const service =
      codeIntel === undefined || run === undefined
        ? codeIntel
        : {
            ...codeIntel,
            open: async (path: string) => {
              await this.workspaceAccess(path, 'mcp')
              if (this.getScheduledRun() !== run) throw new AbortedError()
              return await codeIntel.open(path)
            },
          }
    return service === undefined
      ? undefined
      : {
          service,
          workspaceRoot: this.deps.workspaceRoot,
          platform: this.deps.platform,
          io: this.scheduledIo(this.deps.io),
          now: this.deps.now,
          canReadFile: (file) =>
            !this.isDisposed &&
            !this.isHostClosing() &&
            !this.policy().files.isDenied([file.relative, file.canonical]) &&
            (run === undefined ||
              (!isProtectedPath(file.relative) && !isProtectedPath(file.canonical))),
        }
  }

  /**
  Whether this request's prompt carries the repo map (M67): the setting
  on, now, in a trusted workspace only, since the map repeats the
  workspace's file paths and names in every request's instructions.
  */
  private isRepoMapOn(): boolean {
    return (
      this.deps.codeIntel !== undefined &&
      this.deps.isWorkspaceTrusted() &&
      this.deps.isRepoMapInPrompt?.() === true
    )
  }

  /** The map this session's prompt carries: a child's is its parent's, never one of its own. */
  private promptRepoMap(): string | undefined {
    if (!this.isRepoMapOn()) {
      return undefined
    }
    if (this.isSubagent) return this.parentSession?.promptRepoMap()
    return this.repoMapPolicy === this.policy().files ? this.repoMapText : undefined
  }

  /**
  The repo map for the prompt (M67) while the setting is on. Never throws:
  a map that cannot be made is logged and the prompt goes without it. Only
  a map with text is kept; a try that failed or came out empty counts, and
  after `REPO_MAP_PROMPT_TRIES` the session stops trying. A Stop ends the
  lookups at once and does not count. A child task never builds one.
  */
  private async loadRepoMap(signal: AbortSignal): Promise<void> {
    const policy = this.policy().files
    if (this.repoMapPolicy !== policy) {
      this.repoMapPolicy = policy
      this.repoMapText = undefined
      this.repoMapTries = 0
    }
    const deps = this.codeIntelDeps()
    if (
      deps === undefined ||
      this.isSubagent ||
      this.repoMapText !== undefined ||
      this.repoMapTries >= REPO_MAP_PROMPT_TRIES ||
      !this.isRepoMapOn()
    ) {
      return
    }
    try {
      const recorded = await this.contentReads.run(recordOperation, {
        kind: 'repoMap',
        session: this,
        deps,
        signal,
      })
      if (!signal.aborted) {
        this.repoMapTries += 1
        this.repoMapText = recorded.value
        if (recorded.value !== undefined)
          this.contentOrigins.set(contentHash(recorded.value), {
            source: { kind: 'harness', operation: 'repo-map' },
            scope: recorded.scope,
          })
      }
    } catch {
      if (!signal.aborted) {
        this.repoMapTries += 1
      }
      // The record names the missing map, never the failure's text.
      this.deps.log.warn('The repo map for the prompt could not be made')
    }
  }

  /** Never throws: a describer that fails leaves the section at "no git". */
  private async loadEnvironment(): Promise<EnvironmentFacts> {
    try {
      const value = await this.deps.describeEnvironment()
      if (value.git !== undefined) {
        const bytes = JSON.stringify({ git: value.git })
        this.contentOrigins.set(contentHash(bytes), {
          source: { kind: 'harness', operation: 'git-facts' },
          scope: value.recording,
        })
      }
      return value
    } catch {
      // The record names the missing section, never the failure's text.
      this.deps.log.warn('The environment could not be described')
      return NO_ENVIRONMENT
    }
  }

  /**
  A request with its prompt-cache key and retention (M56, PLAN.md D43):
  the key is computed from the request's own prefix. Compaction reuses
  the last turn's key when it retains that prefix (M101 C1).
  */
  private keyed(request: UnkeyedBody): CreateResponseBody {
    return {
      ...request,
      prompt_cache_key: promptCacheKey(request),
      prompt_cache_retention: this.deps.promptCacheRetention(),
    }
  }

  /** Only a dispatched conversation/summary request changes the broker's context. */
  private noteVaultRequest(request: Pick<CreateResponseBody, 'input'>): void {
    const context = this.replay
      // Media projection and summaries replace wire parts; retain the logical
      // provenance conservatively when identity cannot identify their source.
      .filter(
        (entry) =>
          this.media !== undefined ||
          this.isSendingCompaction ||
          request.input.some((actual) => {
            if (actual === entry.item) return true
            if (
              actual.type === 'function_call_output' &&
              entry.item.type === 'function_call_output'
            )
              return actual.call_id === entry.item.call_id
            if (actual.type === 'message' && entry.item.type === 'message') {
              const content = entry.item.content
              return actual.content.some((part) => content.includes(part))
            }
            return false
          }),
      )
      .flatMap((entry) => (entry.provenance === undefined ? [] : [entry.provenance]))
    const external = this.deps.vaultContextProvenance?.(this.sessionId)
    const taint = this.vaultTaint.beginRequest(
      [...context, ...(external === undefined ? [] : [external])],
      this.deps.isWorkspaceTrusted(),
    )
    this.deps.noteVaultTaint?.(this.sessionId, taint)
  }

  /**
  Completed children's results into the replay, each only while the file
  policy is still the revision its child was spawned under (M78, the RV78g
  review): a result quotes what its child read, and a deny or trust change
  since withholds it, after a resume too. The model is told it was.
  */
  private drainChildResults(): void {
    const run = this.getScheduledRun()
    if (run !== undefined && this.pendingChildResults.length > 0) {
      // A different conversation's unsent result has no file provenance here.
      // Retain it for the person's next turn instead of leaking it into a fire.
      if (!this.withheldChildResults.has(run)) {
        this.withheldChildResults.add(run)
        run.refuse(
          {
            id: this.deps.newId(),
            class: 'requiresAsking',
            tool: 'subagents',
            paths: [],
            requiresAsking: true,
            protectedPath: false,
          },
          run.modelText.requiresAskingRefused,
        )
      }
      return
    }
    for (const pending of this.pendingChildResults.splice(0)) {
      const text = this.isRevisionCurrent([pending.revision])
        ? pending.text
        : `${MODEL_API_MODEL_TEXT.subagentResult}\n${pending.childId}: ${MODEL_API_MODEL_TEXT.subagentResultWithheld}`
      this.replay.push({
        turnId: this.turnIds.at(-1) ?? this.sessionId,
        provenance: this.vaultTaint.derived(vaultProvenance('agent', pending.childId)),
        item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
      })
    }
  }

  /**
  Whether the model answers as the Reviewer now (M70): a `/review` turn, or
  a child task whose role is `reviewer` and that names no custom agent (a
  named agent's own prompt, tools and mode govern its run, M76).
  */
  private isReviewing(): boolean {
    return (this.isReviewerChild && this.agent === undefined) || this.active?.isReview === true
  }

  /** A playback turn (D203): its prompt, and no tools at all. */
  private isPlaybackTurn(): boolean {
    return this.active?.isPlayback === true
  }

  /**
  The body as a person-set session limit lets it be sent (M82, D208).
  With a limit, its input is counted high (bounded by the complete UTF-8
  request size) and `max_output_tokens` lowered so input plus output at
  list price fits what is left; `SessionBudgetExceededError` when even the
  smallest request does not fit: it is not sent, and the turn stops with
  the reason. With no limit the body goes as built. Either way nothing is
  written and nothing is held: the request's estimate is only compared.
  A subscription-billed call draws on the plan, never on the dollar
  budget, so it skips the fit like a plan model does.
  */
  private budgeted(
    body: CreateResponseBody,
    selected: ResolvedModel,
    route?: BillingRoute,
  ): CreateResponseBody {
    const searchBound = this.webSearchBound()
    if (
      searchBound !== undefined &&
      body.tools.some((tool) => tool.type === MODEL_API_WEB_SEARCH_TOOL)
    ) {
      body = { ...body, max_tool_calls: searchBound }
    }
    this.openRequest = undefined
    if (this.deps.client.isPlanModel?.(body.model) === true || route?.kind === 'museCodePlan')
      return body
    const capUsd = this.currentBudgetCap()
    const hasCap = isPositiveUsd(capUsd)
    const budgetParts = this.media?.budgetParts(body) ?? requestParts(body)
    const parts = estimateInput(budgetParts, undefined)
    const hasMedia = budgetParts.some((part) => typeof part !== 'string')
    const estimatedInputTokens = hasMedia
      ? parts.inputTokens
      : Buffer.byteLength(JSON.stringify(body), 'utf8')
    const searchEstimateUsd = multiplyUsd(
      this.approvedSearchQuote?.tariffUsd ?? Usd.from(0).toAmount(),
      body.max_tool_calls ?? 0,
    )
    const fit: BudgetFit = hasCap
      ? fitRequest({
          capUsd,
          spentUsd: this.budgetSpent(),
          estimatedInputTokens,
          modelId: body.model,
          ...(body.max_tool_calls !== undefined && {
            maxToolCalls: body.max_tool_calls,
            searchPriceUsd: this.approvedSearchQuote?.tariffUsd,
          }),
          maxOutputTokens: body.max_output_tokens,
          minOutputTokens: minOutputTokensForPolicy(selected.policy),
          images: requestImageCount(body),
          ...(body.model.includes('/') && { price: selected.price }),
        })
      : {
          estimatedInputTokens,
          maxOutputTokens: body.max_output_tokens,
          estimateUsd: sumUsd(
            Usd.from(
              selected.price.reserve({
                inputTokens: estimatedInputTokens,
                outputTokens: body.max_output_tokens,
                cachedTokens: 0,
                images: requestImageCount(body),
              }) ?? 0,
            ).toAmount(),
            searchEstimateUsd,
          ),
        }
    this.openRequest = {
      ...fit,
      modelId: body.model,
      modelRevision: this.modelRevision,
      goalRevision: this.goalCommandRevision,
      isWorkspaceTrusted: this.deps.isWorkspaceTrusted(),
      paidFeatures: PAID_FEATURES.filter((feature) => this.deps.isPaidFeatureOn(feature)),
      hasCap,
      isPriceUnknown:
        selected.policy.pricing.kind === 'unpriced' || selected.policy.pricing.kind === 'plan',
      hasAmbiguousAttempt: false,
      parts: parts.parts,
      hasStarted: false,
      isSent: false,
      isRefused: false,
    }
    return hasCap ? { ...body, max_output_tokens: fit.maxOutputTokens } : body
  }

  /**
  The request about to be sent (M82): its model, which prices its usage,
  and its estimate, as the log keeps it.
  */
  private sending(
    body: CreateResponseBody,
    resolved: ResolvedModel,
    route?: BillingRoute,
  ): OpenRequest | undefined {
    this.sendingImageCount = requestImageCount(body)
    this.sendingModel = resolved
    this.sendingModelId = body.model
    this.sendingSearchQuote = this.approvedSearchQuote
    this.sendingSearchBound = body.max_tool_calls
    this.chargedSearchCalls = 0
    this.sendingSearchSettlement = undefined
    this.hasRecordedCall = false
    this.wasCallSent = false
    this.hasAmbiguousCallAttempt = false
    this.packedBaseline = this.packing?.savings() ?? 0
    // Snapshot what this request offered: the streamed preview may only
    // read field text from these tools, never the full catalogues.
    const offered = new Map<string, readonly string[]>()
    for (const tool of body.tools) {
      if (tool.type !== 'function') continue
      const fields = previewFieldsOfOfferedTool(tool)
      if (fields !== undefined) offered.set(tool.name, fields)
    }
    this.offeredPreviewFields = offered
    const parentKind = this.isSideChat ? 'sideChat' : (this.deps.usageKind ?? 'turn')
    const kind = this.isSubagent ? 'subagent' : parentKind
    const provider = this.sendingModel.policy.identity.provider
    if (route !== undefined && (provider !== 'meta' || body.model.includes('/')))
      throw new Error(UI_TEXT.subscriptionKey.billingChanged)
    // C-M95-SUB: a subscription-billed Meta call prices as plan, so the
    // usage and cost surfaces label it "Muse Code plan" with no dollar price.
    const planPricing: typeof this.sendingModel.policy.pricing | undefined =
      route?.kind === 'museCodePlan' ? { kind: 'plan' } : undefined
    // The settle math below prices this attempt the same way: plan means no
    // dollar cost, no journal write and no reply-usd, like a plan model.
    this.sendingRoute = route
    // 4-H4: meter this request's fixed prefix and digest its components
    // (hashes only), for the journal, the per-request log and
    // cache-miss attribution at settle.
    this.sendingMeters = meterRequestPrefix(body.tools, this.lastRulesText)
    this.sendingPrefixHashes = prefixComponentHashes(body)
    this.recordedCall = {
      backend: 'modelApi',
      provider,
      model: body.model,
      session: this.sessionId,
      startedAt: toEpochMs(this.deps.now()),
      kind,
      pricing: planPricing ?? (provider === 'meta' ? undefined : this.sendingModel.policy.pricing),
      outcome: 'failed',
      definitionTokens: this.sendingMeters.definitionTokens,
      rulesTokens: this.sendingMeters.rulesTokens,
    }
    const open = this.openRequest
    if (open?.hasCap === true) {
      this.deps.log.info(
        `Session budget: request estimated at ${String(open.estimatedInputTokens)} input and ${String(open.maxOutputTokens)} output tokens`,
      )
    }
    return open
  }

  /** The conversation that keeps the running total: a child task's or side chat's parent. */
  private budgetOwner(): ModelApiSession {
    return this.parentSession?.budgetOwner() ?? this
  }

  private currentBudgetCap(): UsdAmount {
    return (
      this.deps.budgetScope?.capUsd() ??
      this.parentSession?.currentBudgetCap() ??
      this.deps.sessionBudgetUsd()
    )
  }

  /** What the conversation spent so far; a host running for another session reads that one's. */
  private budgetSpent(): UsdAmount {
    return this.deps.budgetScope?.spentUsd() ?? this.budgetOwner().budgetSpentUsd
  }

  /** Whether media spends under a cap now: the M82 session cap, or a D95.3
  scheduled run, whose hard cap admits every request. */
  private isMediaCapped(): boolean {
    return (
      this.getScheduledRun() !== undefined ||
      Usd.from(this.currentBudgetCap()).compare(Usd.from(0)) > 0
    )
  }

  /** Only Meta-direct requests may receive the subscription credential. */
  private async attemptBillingRoute(
    modelId = this.modelId,
    feature: AttemptFeature = 'ordinary',
  ): Promise<BillingRoute | undefined> {
    const isMetaDirect =
      !modelId.includes('/') && this.selectedModel(modelId).policy.identity.provider === 'meta'
    if (!isMetaDirect) return
    const result = await resolveAttemptBillingRoute({
      feature,
      paidFeature: this.deps.admitResponseAttempt?.paidFeature,
      isMetaDirect,
      resolve: this.deps.getBillingRoute,
    })
    return result.billing
  }

  /**
  The person's limit, compared with a request's estimate immediately
  before it is sent (D208): no read and no write, so a limit set or
  lowered while the request was prepared still stops it.
  */
  private assertEstimateFits(
    modelId: string,
    estimateUsd: UsdAmount | undefined,
    isPriceUnknown: boolean,
  ): void {
    const capUsd = this.currentBudgetCap()
    if (!isPositiveUsd(capUsd)) return
    if (estimateUsd === undefined || isPriceUnknown) {
      throw new SessionBudgetExceededError(fill(UI_TEXT.sessionBudgetUnpriced, { model: modelId }))
    }
    const spentUsd = this.budgetSpent()
    if (Usd.from(spentUsd).add(Usd.from(estimateUsd)).compare(Usd.from(capUsd)) > 0) {
      throw new SessionBudgetExceededError(
        fill(UI_TEXT.sessionBudgetStopped, {
          estimate: formatUsd(estimateUsd),
          cap: formatUsd(capUsd),
          spent: formatUsd(spentUsd),
        }),
      )
    }
  }

  /**
  One finished call, after the call (D208): its cost from the usage the
  provider reported is added to the conversation's running total, which
  the next save writes with the session; `undefined` is a call that went
  out and reported no usage, recorded as cost unknown and adding nothing.
  A host running for another session charges that session.
  */
  private chargeBudget(costUsd: UsdAmount | undefined, estimateUsd?: UsdAmount): void {
    const scope = this.deps.budgetScope
    if (scope !== undefined) {
      scope.charge(costUsd)
      return
    }
    this.budgetOwner().addSpend(costUsd, estimateUsd)
  }

  private addSpend(costUsd: UsdAmount | undefined, estimateUsd: UsdAmount | undefined): void {
    if (costUsd === undefined) {
      this.hasUnknownBudgetCost = true
      this.unknownChargeCalls += 1
    } else if (isPositiveUsd(costUsd)) {
      this.budgetSpentUsd = sumUsd(this.budgetSpentUsd, costUsd)
    }
    this.warnNearLimit(estimateUsd)
    this.touch()
  }

  /**
  Under a limit, once: what is left no longer fits a request like the one
  just made, so the next one may be stopped. Said again after a raise.
  */
  private warnNearLimit(estimateUsd: UsdAmount | undefined): void {
    const capUsd = this.currentBudgetCap()
    if (estimateUsd === undefined || !isPositiveUsd(capUsd)) return
    const leftUsd = Usd.from(capUsd).subtract(Usd.from(this.budgetSpentUsd))
    if (leftUsd.compare(Usd.from(estimateUsd)) >= 0) {
      this.hasWarnedNearLimit = false
      return
    }
    if (this.hasWarnedNearLimit) return
    this.hasWarnedNearLimit = true
    this.emit({
      type: 'backendNotice',
      level: 'warning',
      text: fill(UI_TEXT.sessionBudgetNearLimit, {
        spent: formatUsd(this.budgetSpentUsd),
        cap: formatUsd(capUsd),
      }),
    })
  }

  /**
  A request ended (M82, D208). One that reported usage was charged when it
  did. One that went out and reported none, or that an earlier attempt
  may have run, is recorded as cost unknown with what is known (its model,
  outcome and duration in the usage record); its estimate is never
  counted as spent. One that never went out, or that the provider refused
  before its response began, cost nothing.
  */
  private async endRequest(isWorkerAttemptOnly = false): Promise<void> {
    const worker = this.workerAttempt
    // Consume before persistence: cleanup cannot report the same outcome twice.
    this.workerAttempt = undefined
    if (worker !== undefined) {
      try {
        await worker.settle(
          worker.usage === undefined
            ? { kind: worker.isSent && !worker.isRefused ? 'ambiguous' : 'released' }
            : { kind: 'billed', usage: worker.usage },
        )
      } finally {
        // Ordinary budget cleanup still runs if worker persistence failed.
        if (!isWorkerAttemptOnly) await this.endRequest()
      }
      return
    }
    if (isWorkerAttemptOnly) return
    const open = this.openRequest
    if (!this.hasRecordedCall && this.recordedCall !== undefined) {
      const stoppedOutcome =
        this.active?.abort.signal.aborted === true || this.compacting?.signal.aborted === true
          ? 'cancelled'
          : this.recordedCall.outcome
      const outcome = open?.isRefused === true ? 'refused' : stoppedOutcome
      this.deps.usageRecording?.note(undefined, {
        ...this.recordedCall,
        durationMs: Math.max(0, this.deps.now() - this.recordedCall.startedAt),
        ...(this.packing !== undefined && {
          packedAvoided: Math.max(0, this.packing.savings() - this.packedBaseline),
        }),
        uncertain:
          this.hasAmbiguousCallAttempt ||
          (this.wasCallSent && open?.isRefused !== true && this.recordedCall.outcome !== 'refused'),
        outcome,
      })
    }
    this.recordedCall = undefined
    this.openRequest = undefined
    this.sendingModelId = undefined
    this.sendingContextModel = undefined
    this.isSendingCompaction = false
    this.isSendingWrapUp = false
    this.sendingSearchBound = undefined
    this.sendingSearchQuote = undefined
    this.sendingModel = undefined
    this.sendingRoute = undefined
    if (open === undefined || (!open.hasAmbiguousAttempt && (!open.isSent || open.isRefused)))
      return
    this.warnUnknownCharge()
    this.deps.log.warn(
      'Session budget: a response ended without its usage; its cost is unknown and was not counted',
    )
    this.chargeBudget(undefined)
  }

  /** A call whose cost is unknown is said once, without presenting any amount as billed. */
  private warnUnknownCharge(): void {
    this.emit({
      type: 'backendNotice',
      level: 'warning',
      text: fill(UI_TEXT.sessionBudgetCostUnknown, { spent: formatUsd(this.budgetSpent()) }),
    })
  }

  private noteRequestRefusal(open: OpenRequest | undefined, error: unknown): void {
    if (open !== undefined && isRequestNotSent(error)) {
      open.isSent = false
    }
    // D208: a request the provider refused before generating anything
    // (`NON_BILLABLE_HTTP_REJECTIONS`, a superset of lane PROVERR's definite
    // set) books nothing; a local refusal that never sent counts the same.
    const isRefused =
      isRequestNotSent(error) ||
      (isModelApiError(error) && NON_BILLABLE_HTTP_REJECTIONS.has(error.status))
    if (this.workerAttempt !== undefined)
      this.workerAttempt.isRefused ||= !this.workerAttempt.hasStarted && isRefused
    if (isRefused && this.recordedCall !== undefined && open?.hasStarted !== true) {
      this.recordedCall = { ...this.recordedCall, outcome: 'refused' }
    }
    if (open !== undefined) {
      open.isRefused = !open.hasStarted && isRefused
    }
  }

  /**
  Keeps `work` (a turn, a compaction) until it ends, so a closing window
  can wait for a stopped turn to charge and save what it spent (M82).
  `isFailureCallers`: its caller awaits it and sees a failure.
  */
  private track(work: Promise<unknown>, isFailureCallers: boolean): void {
    this.workCount += 1
    const id = this.workCount
    this.unsettled.set(id, this.completion(work, id, isFailureCallers))
  }

  private async completion(
    work: Promise<unknown>,
    id: number,
    isFailureCallers: boolean,
  ): Promise<void> {
    try {
      await work
    } catch (error: unknown) {
      // A turn reports its own failures, so one that reaches here is a fault.
      // The words can carry a masked-key remnant or an account id (round 2,
      // finding 5): the log file keeps the scrubbed form only.
      if (!isFailureCallers) {
        this.deps.log.error(
          `A Model API turn failed unexpectedly: ${scrubRefusalLeak(describe(error))}`,
        )
      }
    } finally {
      this.unsettled.delete(id)
      this.releaseSettledSearchQuotes()
    }
  }

  private releaseSettledSearchQuotes(): void {
    const retained: string[] = []
    // The latest parent token also serves explicitly consented child follow-ups.
    if (
      (this.active !== undefined || this.children.size > 0) &&
      this.approvedSearchQuote !== undefined
    )
      retained.push(this.approvedSearchQuote.id)
    for (const child of this.children.values()) {
      for (const grant of [child.session.childTaskGrant, child.nextTaskGrant]) {
        if (grant?.searchQuote !== undefined) retained.push(grant.searchQuote.id)
      }
    }
    this.deps.client.releaseSearchQuotes?.(this.sessionId, this.isDisposed ? [] : retained)
  }

  /** What this request may offer: the shell and memory need trust, skills need loading. */
  private toolFlags(): {
    readonly hasShell: boolean
    readonly hasSkills: boolean
    readonly hasMemory: boolean
  } {
    const hasShell = this.deps.isWorkspaceTrusted()
    return {
      hasShell,
      hasSkills: this.context.sections().skills.length > 0,
      // Memory is the workspace context's (D13): offered in a trusted workspace only (D41).
      hasMemory: hasShell && this.deps.memory !== undefined,
    }
  }

  /** The effective child tool names, for a custom agent's allowlist to meet (M76). */
  private offeredToolNames(): readonly string[] {
    const flags = this.toolFlags()
    return this.tools(flags.hasShell, flags.hasSkills, flags.hasMemory, true).map((tool) =>
      toolNameOf(tool),
    )
  }

  /**
  M96 lane T: the conversation's delegation family, decided once at its
  first request from the latest probe results already known, then kept.
  Without a decision source every conversation is single-model, exactly as
  today: nothing team-related loads or changes requests.
  */
  private teamModeForRequest(): TeamConversationMode {
    const decided = this.teamMode
    if (decided !== undefined) {
      return decided
    }
    const source = this.deps.teamDecisionSource?.(this.modelId)
    const mode: TeamConversationMode =
      source === undefined || this.isSubagent
        ? 'single-model'
        : decideTeamConversationMode(source).mode
    this.teamMode = mode
    return mode
  }

  /**
  M96 lane T: the roster's stable part as the first request sends it. It is
  fixed then and never rewritten, so the cached prefix holds.
  */
  private teamRosterForRequest(): string | undefined {
    if (this.teamModeForRequest() !== 'team') {
      return undefined
    }
    if (this.teamRosterStable !== undefined) {
      return this.teamRosterStable
    }
    const data = this.deps.teamRosterData?.()
    this.teamRosterStable = this.team.buildStableRosterSection(data?.stable ?? [])
    return this.teamRosterStable
  }

  /**
  The instructions that shape every turn of the conversation beyond the
  workspace's rules: the goal, the agent's role and the team's roster,
  each recorded as read where it is sent. A playback (D203) reports them
  as an ordinary turn sends them.
  */
  private standingInstructions(
    read: (value: unknown, bytes: string, source: ContentSource) => void,
  ): {
    readonly goalSection: string | undefined
    readonly role: AgentRuntime | undefined
    readonly teamRoster: string | undefined
  } {
    const goalSection = goalInstructions(this.goal)
    if (goalSection !== undefined)
      read(goalSection, goalSection, { kind: 'harness', operation: 'goal-context' })
    const role = this.agentRole()
    if (role !== undefined)
      read(role, JSON.stringify({ id: role.id, prompt: role.prompt }), {
        kind: 'harness',
        operation: 'agent-role',
      })
    return { goalSection, role, teamRoster: this.teamRosterForRequest() }
  }

  /** The agent's own instructions and tools, the Reviewer's, or a playback's (no tools). */
  private promptAndTools(
    today: string,
    resolved: ResolvedModel,
  ): {
    readonly instructions: string
    readonly tools: readonly ToolDefinition[]
  } {
    const inputs: ContentRead[] = [
      {
        bytes: 'instruction-scaffolding',
        source: { kind: 'harness', operation: 'instructions' },
        isFullyShown: false,
      },
    ]
    const value = this.recordedPromptAndTools(inputs, today, resolved)
    const recorded = RecordingScope.build(recordProjection, { inputs, project: () => value })
    this.instructionScope = recorded.scope
    return recorded.value
  }

  private recordedPromptAndTools(
    inputs: ContentRead[],
    today: string,
    resolved: ResolvedModel,
  ): {
    readonly instructions: string
    readonly tools: readonly ToolDefinition[]
  } {
    const read = (
      _value: unknown,
      bytes: string,
      source: ContentSource,
      isFullyShown?: boolean,
    ): void => {
      inputs.push({ bytes, source, ...(isFullyShown !== undefined && { isFullyShown }) })
    }
    const isReview = this.isReviewing()
    const isPlayback = this.isPlaybackTurn()
    // Neither restricted turn invites tool use: no agent catalogue, no
    // memory tools, no skills.
    const isUntooled = isReview || isPlayback
    const context = this.context.sections(
      inputs,
      !isUntooled && this.isAgentCatalogueOffered(),
      !isUntooled && this.toolFlags().hasMemory,
      !isUntooled,
    )
    // 4-H4: the rules section these instructions carry, for the meters.
    this.lastRulesText = context.rules
    const environment = this.environment ?? NO_ENVIRONMENT
    if (environment.git !== undefined)
      read(environment, JSON.stringify({ git: environment.git }), {
        kind: 'harness',
        operation: 'git-facts',
      })
    // A playback answers from working memory, with no tools at all: the
    // goal, the rules, the agent's role and the team's instructions stay
    // (they are what it reports), and every tool call is refused in code
    // where the turn runs.
    if (isPlayback) {
      const standing = this.standingInstructions(read)
      return {
        instructions: playbackInstructionsFor({
          workspaceRoot: this.deps.workspaceRoot,
          platform: this.deps.platform,
          today,
          goalSection: standing.goalSection,
          rules: context.rules,
          teamRoster: standing.teamRoster,
          agent: standing.role,
        }),
        tools: [],
      }
    }
    if (this.isReviewing()) {
      const tools = resolved.policy.tools.calling.state === 'yes' ? this.reviewerTools() : []
      return {
        instructions: reviewerInstructionsFor({
          workspaceRoot: this.deps.workspaceRoot,
          platform: this.deps.platform,
          toolNames: tools.map((tool) => tool.name),
          today,
          environment,
          rules: context.rules,
        }),
        tools: withStrictTools(
          tools,
          this.strictTools &&
            this.deps.modelFacts?.(resolved.ref)?.capabilities.supportsStrictTools === true,
        ),
      }
    }
    const shell = shellToolFor(this.deps.platform)
    const flags = this.toolFlags()
    const { hasShell, hasMemory } = flags
    const { goalSection, role, teamRoster } = this.standingInstructions(read)
    const repoMap = this.promptRepoMap()
    if (repoMap !== undefined) read(repoMap, repoMap, { kind: 'harness', operation: 'repo-map' })
    // M96 lane T: a team conversation declares the team's five tools and none
    // of M48's six; every other conversation declares exactly what it declares
    // today. The declared set is fixed for the conversation.
    const teamMode = this.teamModeForRequest()
    const checks = this.canRunVerifyCommands() ? this.checkCommands() : []
    if (checks.length > 0)
      read(checks, JSON.stringify(checks), { kind: 'harness', operation: 'verify-settings' }, false)
    return {
      instructions: instructionsFor({
        hostKind: this.deps.hostKind,
        identity: replayProducer(this.modelId),
        workspaceRoot: this.deps.workspaceRoot,
        platform: this.deps.platform,
        shellToolName: shell.name,
        shellName: shell.shellName,
        hasShell,
        isShellAllowed: this.canRunShell(),
        hasMemory,
        hasWebFetch: this.isWebFetchOffered(hasShell),
        hasCodeIntel: this.deps.codeIntel !== undefined,
        today,
        environment,
        // The agents catalogue invites a spawn, which asks its paid popup:
        // hidden while paid subagents are off, from a child, which cannot
        // spawn, and once the workspace is no longer trusted (M76 review).
        // A team conversation never invites one: it declares the team tools.
        context: {
          ...context,
          agents: teamMode === 'team' || !this.isAgentCatalogueOffered() ? [] : context.agents,
        },
        ...(teamRoster !== undefined && { teamRoster }),
        verify: {
          isDiagnosticsOn: this.deps.verify?.isDiagnosticsOn() === true,
          checks,
        },
        ...(repoMap !== undefined && { repoMap }),
        // Pinned while the goal is active (M45, PLAN.md D38).
        ...(goalSection !== undefined && { goalSection }),
        // A custom agent's own prompt runs as the child's role (M76).
        ...(role !== undefined && { agent: role }),
      }),
      tools: withStrictTools(
        this.tools(hasShell, flags.hasSkills, hasMemory, this.isSubagent, resolved),
        this.strictTools &&
          this.deps.modelFacts?.(resolved.ref)?.capabilities.supportsStrictTools === true,
      ),
    }
  }

  /** Opaque reasoning never crosses a producing provider/model boundary. */
  private requestReplay(): ReplayItem[] {
    const current = replayProducer(this.modelId)
    const replay: ReplayItem[] = []
    for (const entry of this.replay) {
      if (
        entry.item.type !== 'reasoning' ||
        (entry.producer?.provider === current.provider &&
          entry.producer.model === current.model &&
          (this.accountLease === undefined ||
            (entry.producer.account === this.accountLease.account &&
              entry.producer.origin === this.accountLease.origin)))
      ) {
        replay.push(entry)
        continue
      }
      if (this.accountLease === undefined) continue
      const text = entry.item.summary?.map((part) => part.text).join('\n') ?? ''
      if (text === '') continue
      replay.push({
        ...entry,
        item: { type: 'message', role: 'assistant', content: [{ type: OUTPUT_TEXT, text }] },
      })
    }
    return replay
  }

  /**
  M101-REPLAY-ORIGIN: this request's replay provenance, from the same
  filtered replay the request body carries. Only the configured
  Responses codec reads it; every other client ignores it.
  */
  private requestReplayOrigins(): Readonly<Record<string, string>> | undefined {
    return replayOrigins(this.requestReplay())
  }

  private outputCap(resolved: ResolvedModel): number {
    // Recomputed for every request (RVMINOUT P2): each request resolves its
    // own record, so this memo spans that one request's projections (replay
    // check, context fit, hook view, final body) and never a later turn. A
    // provider-file edit between turns reaches the next request's record.
    const explicit = this.explicitOutputCaps.get(resolved.ref)
    if (explicit !== undefined) return explicit
    const cached = this.outputCaps.get(resolved)
    if (cached !== undefined) return cached
    const requested =
      this.deps.modelOutputMaxTokens?.(resolved.ref, resolved) ??
      (resolved.ref.includes('/') ? resolved.policy.output.maxTokens : undefined) ??
      MODEL_API_MAX_OUTPUT_TOKENS

    if (!Number.isSafeInteger(requested)) throw new RangeError('invalid output.maxTokens')
    // A cap below the provider's minimum refuses here with the minimum's own
    // sentence (MINOUT), zero and negative caps included.
    const cap = outputLimitFor(resolved.policy, requested)
    if (!Number.isSafeInteger(cap) || cap < 1) throw new RangeError('invalid output.maxTokens')
    this.outputCaps.set(resolved, cap)
    return cap
  }

  /**
  A person-set output cap for this model (R2): the explicit setting first,
  then the host seam, each validated as turns validate it. Undefined when
  the person set none, so the summary request's own model budget governs
  instead of the turn's default cap.
  */
  private personOutputCap(resolved: ResolvedModel): number | undefined {
    const explicit = this.explicitOutputCaps.get(resolved.ref)
    if (explicit !== undefined) return explicit
    const requested = this.deps.modelOutputMaxTokens?.(resolved.ref, resolved)
    if (requested === undefined) return undefined
    if (!Number.isSafeInteger(requested)) throw new RangeError('invalid output.maxTokens')
    return outputLimitFor(resolved.policy, requested)
  }

  /** The wrap-up note, with its count noun in the singular when the limit is 1. */
  private wrapUpNote(limit: number): string {
    return fill(MODEL_API_MODEL_TEXT.turnWrapUp, {
      limit,
      calls: limit === 1 ? 'model call' : 'model calls',
    })
  }

  /** D107 (M125 lane M): the fast judge's one switch, read at each decision. */
  private fastOff(): boolean {
    return this.deps.fastPathOff?.() === true
  }

  /**
  The fast judge (dist/modelApiFast.js, D6), built once for the session
  when its first turn or compaction starts: every decision point runs
  inside one of those, after this load, so each reads it loaded. A load
  that failed is not kept, so the next turn tries again; until then the
  turn or compaction that needed it fails, never one without its
  decisions.
  */
  private async ensureFast(): Promise<void> {
    const loading = (this.fastLoad ??= (async () => {
      const entry = await import('./modelApiFastEntry.js')
      this.fastLoaded = new entry.ModelApiFastJudge({
        isOff: () => this.fastOff(),
        pin: (decision) => this.deps.fastDecisionPin?.(decision),
        read: (turnId) => this.fastTurnTexts(turnId),
        emit: (event) => {
          this.emit(event)
        },
        noteRepeating: (tool, run) => {
          this.emit({
            type: 'backendNotice',
            level: 'info',
            text: fill(UI_TEXT.modelApiToolRepeating, { tool, count: formatNumber(run) }),
          })
        },
        markEarly: (callId) => {
          this.packing?.markEarly(callId)
        },
      })
    })())
    try {
      await loading
    } catch (error) {
      if (this.fastLoad === loading) this.fastLoad = undefined
      throw error
    }
  }

  /**
  The loaded fast judge. Throws when the chunk never loaded: every
  decision point runs inside a turn or a compaction, which load it first,
  so this is unreachable except on a bug. Never a skipped decision.
  */
  private fastJudge(): ModelApiFast.ModelApiFastJudge {
    const loaded = this.fastLoaded
    if (loaded === undefined) throw new Error('Model API fast-judge bundle is not loaded')
    return loaded
  }

  /**
  D107 §6.4 and §7.3 (lane M): what a finished turn left for the fast
  verdicts (`FastTurnBoundary`): its reply and its string tool outputs,
  each named by its call. A backed done queues its note; an unbacked one
  is lane U's note under the reply, nothing model-side.
  */
  private fastTurnTexts(turnId: string): FinishedTurnTexts {
    const names = new Map<string, string>()
    const outputs: FinishedToolOutput[] = []
    for (const entry of this.replay) {
      if (entry.turnId !== turnId) continue
      if (entry.item.type === 'function_call') names.set(entry.item.call_id, entry.item.name)
      else if (
        entry.item.type === 'function_call_output' &&
        typeof entry.item.output === 'string'
      ) {
        outputs.push({ tool: names.get(entry.item.call_id) ?? 'tool', output: entry.item.output })
      }
    }
    return {
      reply: this.transcript.findLast(
        (entry) => entry.turnId === turnId && entry.item.kind === 'agentMessage',
      )?.item.text,
      outputs,
    }
  }

  /**
  D107 §6.6 (lane M): this request's effort, the fast judge's verdict
  inside a turn with the switch on; the configured level otherwise.
  */
  private fastEffort(resolved: ResolvedModel): string {
    const turn = this.active
    if (turn === undefined || this.fastOff()) return this.effort
    return this.fastJudge().effort({
      request: typedText(turn.inputParts),
      turnId: turn.turnId,
      replay: this.replay,
      configured: this.effort,
      record: resolved.capabilityRecord,
      policyLevels: resolved.policy.reasoning.effortLevels,
    })
  }

  private body(resolved: ResolvedModel, shouldFormatDraft = true): CreateResponseBody {
    this.active?.audioMessage?.assertCurrent()
    this.drainChildResults()
    // D107 (lane M): first, so a new turn's first request already carries
    // the finished turn's hints at its tail. Before the session's first
    // turn or compaction loads the judge no turn has run, so there is
    // nothing to close.
    this.fastLoaded?.start(this.active?.turnId)
    const original = this.requestReplay().map((entry) => entry.item)
    let activePackPolicy: ModelApiTools.PackCachePolicy | undefined
    const recorded = RecordingScope.build(recordProjection, {
      inputs: original.map((item) => ({
        bytes: JSON.stringify(item),
        source: { kind: 'harness', operation: 'media-input' },
      })),
      project: () => {
        const mediaProjected =
          this.media?.project(
            original,
            this.modelId,
            this.budget,
            this.modelPolicy().identity.provider,
          ) ?? original
        const fitted = this.budget.fit(
          mediaProjected,
          // The resolved model's own record, when its lane carried one:
          // fresh attachments above its image/page caps are refused here
          // instead of rejected remotely. Absent keeps the provider-identity
          // gating (Meta's number never meets a configured provider).
          resolved.capabilityRecord,
          this.media?.pending(mediaProjected),
          resolved.policy.identity.provider,
        )
        // Packing projects per request only: the replay keeps the originals, so
        // a later request (or a restore) packs from the full outputs again.
        // Reviewer tools cannot recall packed output, and a playback reports
        // it: retain the full observations.
        if (this.isReviewing() || this.isPlaybackTurn() || !this.canPack()) return fitted
        activePackPolicy = this.packCachePolicy(resolved)
        return this.packing?.project(fitted, activePackPolicy) ?? fitted
      },
    })
    this.mediaScope = recorded.scope
    const input = [...recorded.value]
    if (this.budget.omitted && !this.mediaNoticeSent) {
      this.emit({ type: 'backendNotice', level: 'warning', text: UI_TEXT.olderMediaOmitted })
      this.mediaNoticeSent = true
    }
    const progress = this.isReviewing() ? undefined : goalProgress(this.goal, this.goalSteps)
    if (progress !== undefined) {
      input.push({
        type: 'message',
        role: 'developer',
        content: [{ type: 'input_text', text: progress }],
      })
    }
    // D107 (lane M): the fast judge's queued tail notes drain here, one
    // developer message each, after everything already sent. Empty with
    // the switch off, every decision abstaining, or no judge loaded yet
    // (nothing queued): the input then keeps today's bytes.
    const drained = this.fastLoaded?.drainTail() ?? []
    for (const note of drained) {
      input.push({
        type: 'message',
        role: note.role,
        content: [{ type: 'input_text', text: note.text }],
      })
    }
    const prompt = this.promptAndTools(
      this.getScheduledRun() === undefined ? this.promptDate : localPromptDate(this.deps.now()),
      resolved,
    )
    const turn = this.active
    // The request builder only reads the phase: `enterWrapUpPhase` (called
    // wherever a request is built) is the one writer.
    const wrapUpLimit = this.compacting === undefined ? turn?.wrapUpLimit : undefined
    // The wrap-up keeps the production side-call shape (compaction, git
    // draft): no tools declared and no choice field, instructions
    // byte-identical, the note a trailing input item. Every wire exit
    // omits both (see `hasDeclaredTools`): the direct Meta body in the
    // client, the Responses codec for configured providers, while the
    // chat, Anthropic, Gemini and Ollama codecs omit what their
    // long-standing shapes omit. Golden 10-turn-limit-wrap-up.
    const finalInput: InputItem[] =
      wrapUpLimit === undefined
        ? input
        : [
            ...input,
            {
              type: 'message',
              role: 'developer',
              content: [{ type: 'input_text', text: this.wrapUpNote(wrapUpLimit) }],
            } satisfies InputItem,
          ]
    if (activePackPolicy !== undefined) {
      this.projectedPackPolicy.set(finalInput, activePackPolicy)
    }
    const body = this.keyed({
      model: resolved.ref,
      input: finalInput,
      ...prompt,
      ...(wrapUpLimit !== undefined && { tools: [] }),
      tool_choice: 'auto',
      reasoning: {
        effort: effortForPolicy(resolved.policy, this.fastEffort(resolved)),
        // The provider's own client sends no summary where the catalogue
        // says the model takes none; every other request is unchanged.
        ...(resolved.policy.reasoning.planFacts?.supportsReasoningSummary !== false && {
          summary: 'auto' as const,
        }),
      },
      // The Fast switch rides as the catalogue's priority tier, on the
      // plan route only; off by default.
      ...(this.serviceTier !== undefined &&
        resolved.policy.identity.provider === 'chatgpt' && { service_tier: this.serviceTier }),
      stream: true,
      store: false,
      include: this.includes(),
      max_output_tokens: this.outputCap(resolved),
      ...(this.outputFormat !== undefined && { text: this.outputFormat }),
    })
    const draft = shouldFormatDraft && wrapUpLimit === undefined ? this.active?.draft : undefined
    if (
      draft !== undefined &&
      (draft.signal.aborted ||
        draft.model !== this.modelId ||
        draft.revision !== this.modelRevision)
    )
      throw new AbortedError()
    return draft === undefined
      ? body
      : this.keyed(sideCallBody(body, draft.attempt, this.deps.forceSideCallTool))
  }

  /** Retain only what a completed request carried; History keeps its file chips separately. */
  private commitFittedReplay(
    requestReplay: readonly ReplayItem[],
    fittedInput: readonly InputItem[],
  ): boolean {
    if (requestReplay.length !== fittedInput.length) {
      this.deps.log.warn('Model API media fit changed replay length; durable replacement skipped')
      return false
    }
    let hasChanged = false
    for (const [index, entry] of requestReplay.entries()) {
      const fitted = fittedInput[index]
      if (
        fitted === undefined ||
        fitted === entry.item ||
        // A placeholder stands in for one request only: the replay keeps
        // the original, so a later request packs from the full output.
        this.packing?.isPlaceholder(fitted) === true
      ) {
        continue
      }
      const currentIndex = this.replay.indexOf(entry)
      if (currentIndex === -1) {
        continue
      }
      const recorded = RecordingScope.build(recordProjection, {
        inputs: [
          {
            bytes: JSON.stringify(entry.item),
            source: { kind: 'harness', operation: 'media-input' },
          },
        ],
        project: (inputs) => inputs,
      })
      const retained = this.media?.retain(entry.item, fitted) ?? fitted
      this.active?.scheduleLedger?.derive(
        JSON.stringify(retained),
        recorded.scope,
        'durable-media-fit',
      )
      this.replay[currentIndex] = { ...entry, item: retained }
      // Any tracked media not sent was replaced by budget text, so it has no
      // bytes left for a later Stop to scrub from this replay entry.
      this.readFileMessages.delete(entry)
      hasChanged = true
    }
    return hasChanged
  }

  /** Whether the `# Agents` catalogue is shown: a spawn must be possible (M76). */
  private isAgentCatalogueOffered(): boolean {
    return (
      !this.isSubagent && this.deps.isWorkspaceTrusted() && this.deps.isPaidFeatureOn('subagents')
    )
  }

  /**
  The role a child agent runs with (M76). A project file's prompt is
  repository content: it reaches the model only while the workspace is
  trusted, a resumed child included; without it the child keeps its
  narrowed tools and mode and runs on the base prompt alone.
  */
  private agentRole(): AgentRuntime | undefined {
    return this.agent?.source === 'project' && !this.deps.isWorkspaceTrusted()
      ? undefined
      : this.agent
  }

  /** The user's check commands as they stand now (M68); none without the verify loop. */
  private checkCommands(): readonly CheckCommandSetting[] {
    return this.deps.verify?.checkCommands() ?? []
  }

  /**
  The shell tool, and `then_run`, which runs any command line the model
  writes, need the shell tool in a narrowed agent's list (M76).
  */
  private canRunShell(): boolean {
    const allowed = this.agent?.toolAllowlist
    const host = this.deps.toolAllowlist
    const shell = shellToolFor(this.deps.platform).name
    return (
      (host === undefined || host.includes(shell)) &&
      (allowed === undefined || allowed.includes(shell))
    )
  }

  /**
  Automatic checks and `run_checks` run only the user's configured check
  commands: a narrowed agent needs `run_checks` or the shell in its list (M76).
  */
  private canRunVerifyCommands(): boolean {
    const allowed = this.agent?.toolAllowlist
    return (
      (this.deps.toolAllowlist === undefined ||
        this.deps.toolAllowlist.includes(VERIFY_TOOLS.runChecks)) &&
      (this.canRunShell() || allowed?.includes(VERIFY_TOOLS.runChecks) === true)
    )
  }

  /** Packing needs the selected model's tool-calling capability for recall. */
  private canPack(): boolean {
    return (
      this.packing !== undefined &&
      (this.deps.modelFacts?.(this.modelId)?.capabilities.toolCalling ??
        modelApiPaidTier(this.modelId) !== undefined)
    )
  }

  /** In-process, IDE, MCP and paid search tools offered to this request. */
  private tools(
    hasShell: boolean,
    hasSkills: boolean,
    hasMemory: boolean,
    isSubagent = this.isSubagent,
    resolved?: ResolvedModel,
  ): readonly ToolDefinition[] {
    // M96 lane T: `delegate` replaces `subagent_spawn` in a team
    // conversation, `collect` replaces wait/status/read-result, and `cancel`
    // replaces cancel. A single-model conversation keeps M48's tools exactly
    // as today. The family is fixed for the conversation.
    if ((resolved?.policy ?? this.modelPolicy()).tools.calling.state !== 'yes') return []
    const teamMode = this.teamModeForRequest()
    const own = toolDefinitions(this.deps.platform, {
      hasVaultShell: this.deps.io.runVaultShell !== undefined,
      hasShell,
      // then_run runs any command: only where the shell tool is (M76).
      hasThenRun: hasShell && this.canRunShell(),
      hasSkills,
      hasImageGeneration:
        this.deps.hasMetaCredential?.() !== false && this.deps.isPaidFeatureOn('imageGeneration'),
      hasSubagents:
        delegationFamily(teamMode) === 'subagents' &&
        !isSubagent &&
        this.deps.isPaidFeatureOn('subagents'),
      subagentCapacity: this.subagentConcurrency,
      ...(delegationFamily(teamMode) === 'team' &&
        !isSubagent && {
          teamTools: this.team.TEAM_TOOL_DEFINITIONS,
        }),
      isSubagent,
      hasMemory,
      hasPackedRecall: this.canPack(),
      checks: this.checkCommands(),
      // Trusted workspaces only, as the shell (M69).
      hasWebFetch: this.isWebFetchOffered(hasShell),
      // The same for the browser check (M81); a side chat's Plan mode refuses it.
      hasBrowserCheck:
        hasShell &&
        this.deps.browserCheck !== undefined &&
        this.deps.browserCheck.isOffered() &&
        !this.isSideChat,
      hasCodeIntel: this.deps.codeIntel !== undefined,
      // A scanner behind the tool, in a trusted workspace: trust lost
      // after the offer refuses the call (M97).
      hasLegalScan: this.deps.legalScan !== undefined && this.deps.isWorkspaceTrusted(),
      hasToolchains: this.deps.toolchains !== undefined,
    })
    // 4-H4: past the person's defer threshold, `tool_search` and the
    // discovered tools; else the whole sorted catalogue of this turn.
    const declarations = this.mcpDeclarations()
    const mcp =
      hasShell && declarations !== undefined
        ? declarations.definitions(this.isToolSearchAllowed())
        : []
    const offered = [...own, ...this.ideDefinitions(), ...mcp]
    const withSearch: readonly ToolDefinition[] = this.isWebSearchOffered()
      ? [...offered, { type: MODEL_API_WEB_SEARCH_TOOL }]
      : offered
    // A custom agent keeps only its allowlist of the offered tools (M76).
    return withSearch.filter(
      (tool) =>
        (this.deps.toolAllowlist === undefined ||
          this.deps.toolAllowlist.includes(toolNameOf(tool))) &&
        (this.agent?.toolAllowlist === undefined ||
          this.agent.toolAllowlist.includes(toolNameOf(tool))),
    )
  }

  /** The extension's own IDE tools, as the model calls them (M50). */
  private liveIdeTools(): readonly McpTool[] {
    const isRuntimeDenied =
      this.isSubagent ||
      this.isSideChat ||
      this.isReviewing() ||
      this.permissions.currentMode === 'denyUnmatched' ||
      this.active?.confirmedRequest !== undefined
    return isRuntimeDenied ? [] : (this.deps.getIdeTools?.() ?? this.deps.ideTools ?? [])
  }
  private ideDefinitions(): readonly FunctionToolDefinition[] {
    return this.liveIdeTools().map(
      (tool) => mcpFunctionDefinition(ideFunctionName(tool), tool).definition,
    )
  }

  /**
  The Reviewer's tools (M70): the workspace readers and VS Code's Problems
  panel. Nothing that writes, runs a command or reaches the network, and
  no web search, whatever is on.
  */
  private reviewerTools(): readonly FunctionToolDefinition[] {
    const own = toolDefinitions(this.deps.platform, {
      hasVaultShell: this.deps.io.runVaultShell !== undefined,
      hasShell: false,
      hasSkills: false,
      isSubagent: true,
    })
    return [...own, ...this.ideDefinitions()].filter((tool) => isReviewerTool(tool.name))
  }

  /**
  Web fetch (M69): in a trusted workspace (`hasShell`) with the window's
  fetch, and not in a side chat, whose Plan mode refuses every fetch.
  */
  private isWebFetchOffered(hasShell: boolean): boolean {
    return hasShell && this.deps.webFetch !== undefined && !this.isSideChat
  }

  /**
  Meta's search, billed per search, rides on the turn's requests only while
  the feature is on and this prompt's popup allowed it (M58). A Reviewer's
  turn is never allowed it (M70, `runTurn`).
  */
  private isWebSearchOffered(): boolean {
    return (
      this.canOfferWebSearch() &&
      this.active?.isWebSearchAllowed === true &&
      this.deps.isPaidFeatureOn('webSearch')
    )
  }

  /** The model's record offers hosted search with a max-calls tool (D121). */
  private webSearchCapable(): boolean {
    const hosted = this.deps.modelCapabilities?.(this.modelId)?.hosted
    const price = this.deps.client.searchPriceUsd?.(this.modelId)
    return (
      price !== undefined &&
      Usd.from(price).compare(Usd.from(0)) >= 0 &&
      hosted?.webSearch.state === 'yes' &&
      hosted.webSearch.value.tool === MODEL_API_WEB_SEARCH_TOOL &&
      hosted.maxToolCalls.state === 'yes'
    )
  }

  /**
  The request's max of ours (D121): 0 sends none and the provider decides
  how many hosted searches run; a set whole count sends as set
  (NOLIMITSSET: the removed 1–20 range was ours).
  */
  private webSearchBound(): number | undefined {
    return this.webSearchCapable() ? webSearchMaxCallsFor(this.searchMaxPerRequest) : undefined
  }

  private canOfferWebSearch(): boolean {
    return (
      (this.webSearchCapable() &&
        (this.searchMaxPerRequest === 0 || this.webSearchBound() !== undefined)) ||
      (this.deps.modelCapabilities === undefined &&
        !this.deps.client.hasPaidDailyBudget &&
        Usd.from(this.currentBudgetCap()).compare(Usd.from(0)) <= 0)
    )
  }

  /**
  The web search popup, once per prompt before its first request (M58,
  PLAN.md D48). Meta runs the searches inside the response, so the popup
  cannot come before each search; Deny sends the prompt without the tool.
  A child task never asks: its grant carries its parent's answer.
  */
  private quoteIsCurrent(quote: PaidQuote): boolean {
    return (
      quote.provider ===
        (this.deps.client.providerId?.(this.modelId) ?? this.modelPolicy().identity.provider) &&
      quote.model === this.modelId &&
      quote.modelRevision === this.modelRevision &&
      quote.tariffUsd === this.deps.client.searchPriceUsd?.(this.modelId)
    )
  }

  private async webSearchConsent(signal: AbortSignal): Promise<boolean> {
    this.approvedSearchQuote = undefined
    // An unattended scheduled fire never opens the popup and never searches.
    if (this.active?.scheduleRun !== undefined) return false
    while (!signal.aborted && this.deps.isPaidFeatureOn('webSearch')) {
      if (
        this.deps.getBillingRoute !== undefined &&
        !this.modelId.includes('/') &&
        (await this.deps.getBillingRoute(true)) === undefined
      ) {
        this.emit({
          type: 'backendNotice',
          level: 'warning',
          text: UI_TEXT.subscriptionKey.paidNeedsKey,
        })
        return false
      }
      const searchBillingRoute = this.modelId.includes('/')
        ? undefined
        : await this.deps.getBillingRoute?.()
      const isSubscriptionSearch = searchBillingRoute?.kind === 'museCodePlan'
      const priceUsd = this.deps.client.searchPriceUsd?.(this.modelId)
      if (priceUsd === undefined || !this.canOfferWebSearch()) {
        this.emit({
          type: 'backendNotice',
          level: 'warning',
          text: UI_TEXT.sessionBudgetSearchUnavailable,
        })
        return false
      }
      const quote = freezePaidQuote({
        id: this.deps.newId(),
        feature: 'webSearch',
        payerKind: 'payAsYouGo',
        ...(isSubscriptionSearch && { modelTokenBilling: scheduledRunPrice(this.modelId) }),
        conversationId: this.sessionId,
        ...(this.webSearchBound() !== undefined && { maxCalls: this.webSearchBound() }),
        provider:
          this.deps.client.providerId?.(this.modelId) ?? this.modelPolicy().identity.provider,
        model: this.modelId,
        modelRevision: this.modelRevision,
        tariffUsd: priceUsd,
        unit: 'search',
        capturedAt: this.deps.now(),
      })
      let decision: PaidUseDecision
      if (this.isSubagent && this.accountLease === undefined) {
        const parentQuote = this.childTaskGrant?.searchQuote
        decision =
          this.childTaskGrant?.isWebSearchAllowed === true &&
          parentQuote?.provider === quote.provider &&
          parentQuote.model === quote.model &&
          Usd.from(quote.tariffUsd).compare(Usd.from(parentQuote.tariffUsd)) <= 0 &&
          this.deps.client.inheritSearchQuote?.(parentQuote, quote)
            ? quote
            : undefined
      } else {
        decision = await unlessStopped(
          this.deps.allowsPaidUse(
            {
              feature: 'webSearch',
              ...(isSubscriptionSearch && { paidModelId: this.modelId }),
              priceUsd,
              quote,
              isCurrent: () =>
                !signal.aborted &&
                !this.isDisposed &&
                !this.isHostClosing() &&
                this.quoteIsCurrent(quote),
            },
            false,
            this.askingSessionId,
          ),
          signal,
        )
      }
      // A stale answer cannot authorize the new model, even if it switched back.
      if (!this.quoteIsCurrent(quote)) continue
      if (typeof decision !== 'object' || !isSamePaidQuote(quote, decision)) return false
      this.approvedSearchQuote = quote
      return true
    }
    return false
  }

  private async refreshSearchConsent(signal: AbortSignal): Promise<void> {
    if (
      this.active?.isWebSearchAllowed === true &&
      (this.approvedSearchQuote === undefined || !this.quoteIsCurrent(this.approvedSearchQuote))
    ) {
      this.active.isWebSearchAllowed = await this.webSearchConsent(signal)
    }
  }

  /** The IDE tool or MCP server tool a function name is, when it is one (M50). */
  private externalTool(name: string): ExternalTool | undefined {
    const tool = this.liveIdeTools().find((candidate) => ideFunctionName(candidate) === name)
    if (tool !== undefined) {
      return { kind: 'ide', tool }
    }
    const ref = this.deps.mcpServers?.find(name)
    return ref === undefined ? undefined : { kind: 'mcp', ref }
  }

  /**
  The MCP servers, started (or already running) before the turn's first
  request (M50): each new problem is said once as a notice, and a required
  server that is not running fails the turn, as Muse Code aborts its run.
  */
  private async prepareMcp(signal: AbortSignal): Promise<void> {
    const servers = this.deps.mcpServers
    if (servers === undefined || this.isReviewing() || this.isPlaybackTurn()) {
      return
    }
    await unlessStopped(servers.start(), signal)
    const start = this.mcpDeclarations()?.beginTurn()
    if (start !== undefined) {
      this.sayMcpTurnStart(start)
    }
    const snapshot = servers.snapshot()
    // A drifted tool loses the session rules its old text earned the
    // moment the drift is seen (SEC-MCP-PIN), before anything can call it.
    for (const functionName of heldBackFunctionNames(snapshot)) {
      this.permissions.forgetForSession(functionName)
    }
    for (const notice of mcpNotices(snapshot)) {
      if (this.announcedMcp.has(notice.key)) {
        continue
      }
      this.announcedMcp.add(notice.key)
      this.emit({ type: 'backendNotice', level: 'warning', text: notice.text })
    }
    const requiredFailure = this.requiredMcpFailure(snapshot)
    if (requiredFailure !== undefined) {
      throw requiredFailure
    }
  }

  /**
  4-H4: say what freezing this turn's MCP catalogue found: a catalogue
  that really changed since the last turn, logged once with counts
  only, and deferral the first turn it applies to a catalogue (the log
  and a notice in the transcript, never silent).
  */
  private sayMcpTurnStart(start: McpTurnStart): void {
    for (const line of start.log) {
      this.deps.log.info(line)
    }
    if (start.notice !== undefined) {
      this.emit({ type: 'backendNotice', level: 'info', text: start.notice })
    }
  }

  /** 4-H4: this session's MCP declarations, built by the pool on first use. */
  private mcpDeclarations(): McpDeclarations | undefined {
    const servers = this.deps.mcpServers
    if (servers === undefined) {
      return undefined
    }
    this.sessionMcpDeclarations ??= servers.declarations(
      () => this.deps.mcpDeferThresholdTokens?.() ?? SETTING_DEFAULTS.modelApiMcpDeferTokens,
      () => this.deps.mcpAlwaysLoadServers?.() ?? SETTING_DEFAULTS.modelApiMcpAlwaysLoad,
    )
    return this.sessionMcpDeclarations
  }

  /** 4-H4: whether the allowlists in force leave `tool_search` reachable. */
  private isToolSearchAllowed(): boolean {
    return (
      (this.deps.toolAllowlist === undefined ||
        this.deps.toolAllowlist.includes(MODEL_API_TOOLS.toolSearch)) &&
      (this.agent?.toolAllowlist === undefined ||
        this.agent.toolAllowlist.includes(MODEL_API_TOOLS.toolSearch))
    )
  }

  private requiredMcpFailure(snapshot: McpPoolSnapshot | undefined): Error | undefined {
    // The Reviewer deliberately offers no external MCP tool (M70), and a playback offers none at all.
    if (this.isReviewing() || this.isPlaybackTurn()) {
      return undefined
    }
    const required = snapshot?.servers.find(
      (server) => server.isRequired && server.state.status === 'failed',
    )
    return required?.state.status === 'failed'
      ? new Error(
          fill(UI_TEXT.mcpRequiredFailed, { name: required.name, reason: required.state.reason }),
        )
      : undefined
  }

  /** Final synchronous check after key retrieval, before each response POST or retry. */
  private responseAttemptGuard(
    body: CreateResponseBody,
    resolved: ResolvedModel,
    directBudget?: DirectResponseBudget,
    isCompaction = false,
    turnId?: string,
    mediaAccounting?: MediaRequestAccounting,
    route?: BillingRoute,
    isPaidRoute = false,
  ): ResponseAttemptGuard {
    const token = this.owner.token()
    const active = this.active
    const compacting = this.compacting
    const isLive = () =>
      this.owner.matches(token) &&
      this.active === active &&
      this.compacting === compacting &&
      active?.abort.signal.aborted !== true &&
      compacting?.signal.aborted !== true &&
      !this.isHostClosing() &&
      !this.isDisposed
    const instructionMaterial = this.instructionMaterial()
    const open = directBudget === undefined ? this.openRequest : undefined
    const lease = directBudget === undefined ? this.accountLease : undefined
    const expectedKeyDigest = this.modelKeyDigests.get(body.model)
    const revision = this.modelRevision
    const guard: ResponseAttemptGuard = (keyDigest) => {
      if (
        isPaidRoute &&
        !isCompaction &&
        directBudget === undefined &&
        !this.isSubagent &&
        this.deps.admitResponseAttempt?.paidFeature === undefined &&
        body.tools.every((tool) => tool.type !== MODEL_API_WEB_SEARCH_TOOL)
      )
        throw new Error(UI_TEXT.subscriptionKey.billingChanged)
      if (route !== undefined && keyDigest !== billingKeyDigest(route.credential))
        throw new Error(UI_TEXT.subscriptionKey.billingChanged)
      const turn = this.active
      if (
        !isCompaction &&
        directBudget === undefined &&
        turn !== undefined &&
        turn.modelCalls >= turn.modelCallLimit
      )
        throw new ModelCallLimitError(turn.modelCalls)
      this.isSendingCompaction = isCompaction
      // The phase is read here, at the send: a wrap-up retry still sends the
      // wrap-up, whatever the loop has done meanwhile.
      this.isSendingWrapUp =
        !isCompaction && directBudget === undefined && turn?.wrapUpLimit !== undefined
      // Compaction must remain reachable even when ordinary turns no longer fit (D49).
      this.sendingContextModel =
        !isCompaction && this.compacting === undefined
          ? this.assertContextFits(body)
          : contextModelFor(this.deps, body.model)
      const requestModelId =
        isCompaction || directBudget !== undefined
          ? this.modelId
          : (this.active?.audioMessage?.modelId ?? this.modelId)
      if (
        revision !== this.modelRevision ||
        body.model !== requestModelId ||
        !resolved.isCurrent() ||
        (lease !== undefined &&
          (!lease.isCurrent() || this.accountLease !== lease || keyDigest !== lease.keyDigest)) ||
        (expectedKeyDigest !== undefined && keyDigest !== expectedKeyDigest)
      ) {
        throw this.staleRecordError(isCompaction)
      }
      if (!this.owner.matches(token)) throw new AbortedError()
      this.active?.audioMessage?.assertCurrent()
      if (this.isHostClosing() || this.isDisposed) {
        this.active?.abort.abort()
        this.compacting?.abort()
        throw new AbortedError()
      }
      const unleasedDigest =
        keyDigest === undefined ? undefined : payerCredentialSchema.parse(keyDigest)
      const budgetDigest =
        lease === undefined
          ? unleasedDigest
          : (this.deps.budgetScope?.accountId ?? this.budgetOwner().conversationAccountId)
      if (this.deps.budgetScope?.isStillAllowed(budgetDigest) === false) {
        this.active?.abort.abort()
        this.compacting?.abort()
        throw new AbortedError()
      }
      if (this.isSubagent) {
        this.admitChildAttempt(budgetDigest, body)
      }
      // The conversation's requests go out under one key: the first pins it.
      // A routed call carries its own identity in the frozen route (the
      // billingChanged fence above), so the pin covers routeless calls only.
      // A leased call's identity is the lease's (checked above), not the pin's.
      const owner = this.budgetOwner()
      if (
        lease === undefined &&
        route === undefined &&
        keyDigest !== undefined &&
        !body.model.includes('/')
      ) {
        if (owner.conversationAccountId === undefined) owner.conversationAccountId = keyDigest
        else if (keyDigest !== owner.conversationAccountId)
          throw new Error(UI_TEXT.notSignedInReason)
      }
      if (
        body.tools.some((tool) => tool.type === MODEL_API_WEB_SEARCH_TOOL) &&
        (!this.isWebSearchOffered() ||
          this.sendingSearchQuote === undefined ||
          !this.quoteIsCurrent(this.sendingSearchQuote))
      ) {
        if (
          this.deps.isPaidFeatureOn('webSearch') &&
          this.sendingSearchQuote !== undefined &&
          !this.quoteIsCurrent(this.sendingSearchQuote)
        )
          throw new PaidQuoteChangedError()
        throw new UserRefusalError(UI_TEXT.sessionBudgetSearchUnavailable, 'search_unbounded')
      }
      // The person's limit against this attempt's estimate, read live and
      // compared synchronously, immediately before the HTTP try (D208).
      if (directBudget !== undefined) {
        if (
          directBudget.scope?.isStillAllowed(
            keyDigest === undefined ? undefined : payerCredentialSchema.parse(keyDigest),
          ) === false
        ) {
          throw new AbortedError()
        }
        this.assertEstimateFits(body.model, directBudget.estimateUsd, false)
      } else if (open !== undefined) {
        // What the body was built under must still hold when it is sent.
        if (
          open.modelRevision !== this.modelRevision ||
          open.goalRevision !== this.goalCommandRevision ||
          open.isWorkspaceTrusted !== this.deps.isWorkspaceTrusted() ||
          PAID_FEATURES.some(
            (feature) => open.paidFeatures.includes(feature) !== this.deps.isPaidFeatureOn(feature),
          )
        ) {
          this.active?.abort.abort()
          this.compacting?.abort()
          throw new AbortedError()
        }
        this.assertEstimateFits(body.model, open.estimateUsd, open.isPriceUnknown)
      }
      const required = this.requiredMcpFailure(this.deps.mcpServers?.snapshot())
      if (required !== undefined) {
        throw required
      }
      this.deps.admitResponseAttempt?.(budgetDigest)
    }
    let paidFeature = this.deps.admitResponseAttempt?.paidFeature
    if (this.isSubagent) paidFeature = 'subagents'
    else if (this.active?.confirmedRequest !== undefined) paidFeature ??= 'scheduledPrompts'
    let paidEstimatedInputTokens: number | undefined
    if (
      (this.client.hasPaidDailyBudget || this.active?.scheduleRun !== undefined) &&
      (paidFeature !== undefined || directBudget !== undefined)
    ) {
      paidEstimatedInputTokens =
        mediaAccounting?.inputTokens ??
        estimateInput(this.media?.budgetParts(body) ?? requestParts(body), undefined).inputTokens
    }
    let didAttemptSend = false
    return Object.assign(guard, {
      beforeRequestStarted: () => lease?.beforeSend(),
      // A retry: the attempt before it went out and reported no usage, so its
      // cost is unknown and adds nothing; the guard checks the retry's own
      // estimate against the limit before it is sent.
      prepare: async () => {
        // Finish the previous retry/rebuild before admitting a fresh maximum.
        await this.endRequest(true)
        if (!isLive()) throw new AbortedError()
        await this.deps.admitResponseAttempt?.prepare?.()
        if (!isLive()) throw new AbortedError()
        if (didAttemptSend && open !== undefined) {
          didAttemptSend = false
          if (open.isSent && !open.isRefused) {
            this.warnUnknownCharge()
            this.chargeBudget(undefined)
          }
          open.isSent = false
          open.isRefused = false
          open.hasAmbiguousAttempt = false
        }
        const reserve = this.deps.admitResponseAttempt?.reserveUsage
        if (reserve === undefined) return
        // M82's same upper bound: one token per serialized UTF-8 byte;
        // media uses its calibrated bound. No cache discount is assumed.
        const inputTokens = estimateInput(
          this.media?.budgetParts(body) ?? requestParts(body),
          undefined,
        ).inputTokens
        const outputTokens = body.max_output_tokens
        const costUsd = resolved.price.reserve({ inputTokens, outputTokens })
        const claim = await reserve({ inputTokens, outputTokens, costUsd })
        if (!isLive()) {
          // Stop can finish cleanup while this admission still awaits persistence.
          if (typeof claim === 'function') await claim({ kind: 'released' })
          throw new AbortedError()
        }
        if (typeof claim === 'function')
          this.workerAttempt = { settle: claim, isSent: false, isRefused: false, hasStarted: false }
      },
      // C-M95-SUB: the attempt's frozen route rides the guard, and the retry
      // re-checks it before a send: a changed credential stops the send.
      billingRoute: route,
      confirmBillingRoute:
        route === undefined
          ? undefined
          : async () => {
              // Compare-only: the fresh credential can stop a send, never replace its snapshot.
              let current: BillingRoute | undefined
              try {
                let feature: AttemptFeature = isCompaction ? 'compaction' : 'ordinary'
                if (isPaidRoute) feature = paidFeature ?? 'webSearch'
                current = await this.attemptBillingRoute(body.model, feature)
              } catch (error: unknown) {
                throw new Error(UI_TEXT.subscriptionKey.billingChanged, { cause: error })
              }
              if (
                current?.kind !== route.kind ||
                current.accountId !== route.accountId ||
                (route.kind === 'payAsYouGo' && current.payerCredential !== route.payerCredential)
              )
                throw new Error(UI_TEXT.subscriptionKey.billingChanged)
            },
      observe: (observation: ResponseObservation) => {
        if (lease !== undefined && observation.rateLimited === true) {
          lease.rateLimit(
            rateLimitResetAt(observation.headers?.['retry-after'] ?? null, this.deps.now()),
          )
        }
        if (directBudget !== undefined || this.recordedCall === undefined) {
          return
        }

        if (
          observation.headers !== undefined &&
          (Object.keys(observation.headers).length > 0 || observation.rateLimited === true)
        ) {
          // The owner is bound per observation through the live scope, so a
          // host that survives a credential change publishes under the new
          // generation, never the retired one.
          const scope = this.deps.usageScope?.()
          const producer =
            scope === undefined
              ? undefined
              : this.deps.usageRecording?.scopeLimits?.({ ...scope, backend: 'modelApi' })
          producer?.limit(
            {
              backend: 'modelApi',
              provider: this.recordedCall.provider,
              source: 'headers',
              observedAt: toEpochMs(this.deps.now()),
              windows: [],
              raw: observation.headers,
              // The account that paid for this response: the scope's budget
              // identity. A team host's recorder wrapper re-stamps a
              // bring-your-own model's rows with the credential the attempt
              // used, so a replaced key stops using its quota.
              observedAccount: this.deps.budgetScope?.accountId,
            },
            observation.rateLimited === true,
          )
        }
        this.recordedCall = {
          ...this.recordedCall,
          ...observation,
          ...(lease !== undefined && { account: lease.account }),
          rateLimited: this.recordedCall.rateLimited === true || observation.rateLimited === true,
        }
      },
      // Refused before any generation: it cost nothing, even when the
      // provider's adapter rethrows the error without its status (D208).
      onRefused: () => {
        if (open !== undefined && !open.hasStarted) open.isRefused = true
      },
      ...(mediaAccounting !== undefined && { mediaAccounting }),
      ...(paidFeature !== undefined && { paidFeature }),
      ...(paidEstimatedInputTokens !== undefined && { paidEstimatedInputTokens }),
      ...(this.sendingSearchQuote !== undefined && { searchQuote: this.sendingSearchQuote }),
      onSearchesReturned: (settlement: SearchSettlement) => {
        this.chargeBoundedSearches(settlement)
      },
      beforeRetry: () => {
        const turn = this.active
        if (isCompaction || directBudget !== undefined || turn === undefined) return
        const left = this.modelCallsLeft(turn)
        // A retry with no call left ends the turn at its limit. On the
        // wrap-up request itself that stop says the summary could not be
        // produced, and why: the last retry notice named a rate limit, or
        // the failure was the model's own.
        if (left <= 0) {
          if (turn.wrapUpLimit !== undefined) {
            throw wrapUpFailedLimit(
              turn.modelCalls,
              turn.lastRetryRateLimited === true ? 'rateLimited' : 'modelError',
            )
          }
          throw new ModelCallLimitError(turn.modelCalls)
        }
        // A retry spending the last slot rebuilds as the wrap-up, once a
        // call went out; the first call always retries ordinary. The phase
        // itself is decided where every request is built (`streamAttempt`);
        // this only observes that a rebuild is required.
        if (left !== 1) {
          return
        }

        this.enterWrapUpPhase(turn)
        if (turn.wrapUpLimit !== undefined) throw new WrapUpRequiredError()
      },
      onRequestStarted: () => {
        didAttemptSend = true
        const currentTurn = this.active
        if (
          !isCompaction &&
          directBudget === undefined &&
          currentTurn !== undefined &&
          currentTurn.turnId === turnId
        )
          currentTurn.modelCalls += 1
        this.noteVaultRequest(body)
        if (!isCompaction && directBudget === undefined) {
          const turnIds = this.replay.map((entry) => entry.turnId)
          // Request-only goal progress belongs to the retained owning turn.
          if (body.input.length === turnIds.length + 1 && this.active !== undefined)
            turnIds.push(this.active.turnId)
          // The wrap-up is never measured as the turn body. A wrap-up body
          // is never the compaction prefix: compaction after a limit stop
          // reuses the last ordinary body, with its sentence nowhere and
          // the full tools. Its token count stays off the prefix (below),
          // and it is not a compaction request either.
          if (currentTurn?.wrapUpLimit === undefined) {
            this.compactionPrefix = {
              body: structuredClone(body),
              turnIds,
            }
            this.autoCompact.noteRequest()
          }
        }
        if (directBudget === undefined) this.wasCallSent = true
        if (open !== undefined) {
          open.isSent = true
        }
        if (directBudget === undefined) {
          // Packing counts the conversation's request only once it is really
          // sent (M73); a direct review's body is not the conversation's.
          this.packing?.noteSent(body.input, this.projectedPackPolicy.get(body.input))
          if (token.turnId !== undefined) this.providerTurns.add(token.turnId)
          for (const item of body.input) this.noteSent(JSON.stringify(item))
          this.noteSent(body.instructions)
          for (const material of instructionMaterial)
            if (material.isFullyShown !== false) this.noteSent(material.bytes, material.source)
        } else {
          directBudget.isSent = true
        }
        this.deps.admitResponseAttempt?.onRequestStarted?.()
        if (this.workerAttempt !== undefined) this.workerAttempt.isSent = true
        const turn = this.active
        if (
          turnId === undefined ||
          turn?.turnId !== turnId ||
          turn.pendingUserMessageId === undefined
        )
          return
        const userMessageId = turn.pendingUserMessageId
        turn.pendingUserMessageId = undefined
        this.emit({ type: 'messageAdmitted', userMessageId })
      },
    })
  }

  private noteSent(bytes: string | Uint8Array, source?: ContentSource): void {
    const hash = contentHash(bytes)
    this.sentContent.set(hash, {
      hash,
      source: this.contentOrigins.get(hash)?.source ??
        source ?? { kind: 'harness', operation: 'provider-delivery' },
      class: 'pre-fire',
    })
  }

  /** A client-generated 429 refusal admitted no work, so the attempt before it cost nothing. */
  private allowRateLimitedRetry(notice: RetryNotice): void {
    const open = this.openRequest
    if (this.workerAttempt !== undefined)
      this.workerAttempt.isRefused = notice.reason.startsWith(
        `HTTP ${String(HTTP_TOO_MANY_REQUESTS)}:`,
      )
    if (this.wasCallSent && !notice.reason.startsWith(`HTTP ${String(HTTP_TOO_MANY_REQUESTS)}:`)) {
      this.hasAmbiguousCallAttempt = true
    }
    if (open !== undefined) {
      if (notice.reason.startsWith(`HTTP ${String(HTTP_TOO_MANY_REQUESTS)}:`)) {
        open.isSent = false
      } else {
        open.hasAmbiguousAttempt = true
      }
    }
  }

  /** The encrypted reasoning always; the search results while search is offered, for the rows. */
  private includes(): readonly IncludeField[] {
    return this.isWebSearchOffered()
      ? ['reasoning.encrypted_content', 'web_search_call.results']
      : ['reasoning.encrypted_content']
  }

  private recordTranscript(turnId: string, item: ItemSnapshot): void {
    this.transcript.push({ turnId, item })
  }

  /**
  Now as a recorded time (M87, PLAN.md D66): RFC 3339, as Muse Code's
  `recordedAt`. The host stamps each user message and reply with it, and
  the session file keeps it, so a reload shows the times again.
  */
  private recordedNow(): string {
    return new Date(this.deps.now()).toISOString()
  }

  /** Replaces a recorded item's snapshot (a reply whose sources arrived with the response). */
  private rerecordTranscript(item: ItemSnapshot): void {
    const index = this.transcript.findLastIndex((entry) => entry.item.itemId === item.itemId)
    const entry = this.transcript[index]
    if (entry !== undefined) {
      this.transcript[index] = { turnId: entry.turnId, item }
    }
  }

  private isConstraintPinningOn(): boolean {
    return this.deps.constraintPinning?.() ?? isConstraintPinningEvaluated()
  }

  /**
  The compaction card as the person sees it (RLF-PINNED): what is pinned
  rides the card verbatim, in `pinnedConstraints` for surfaces that offer
  unpin and in the fallback text for every other surface.
  */
  private compactionItemSnapshot(itemId: string, isPaid: boolean): ItemSnapshot {
    const pins = this.pinnedConstraints
    return {
      itemId,
      kind: 'compaction',
      status: COMPLETED,
      ...(isPaid && { paid: 'autoCompaction' as const }),
      ...(pins.length > 0 && { pinnedConstraints: [...pins], text: UI_TEXT.compactionDone }),
      fallbackText:
        pins.length === 0
          ? UI_TEXT.compactionDone
          : `${UI_TEXT.compactionDone}\n${fill(UI_TEXT.pinnedAcrossCompactionList, {
              items: pins.map((pin) => `- ${pin}`).join('\n'),
            })}`,
    }
  }

  /** Keep a live pinned replay entry byte-for-byte with the session's pins. */
  private refreshPinnedReplayEntry(): void {
    const index = this.replay.findIndex((entry) => entry.turnId === PINNED_TURN_ID)
    if (index === -1) return
    const item = pinnedConstraintsItem(this.pinnedConstraints)
    if (item === undefined) {
      this.replay.splice(index, 1)
      return
    }
    const entry = this.replay[index]
    if (entry !== undefined) this.replay[index] = { ...entry, item }
  }

  /** Re-show the compaction card with the pins as they now stand. */
  private updateCompactionCard(): void {
    if (this.compactionItemId === undefined) return
    const item = this.compactionItemSnapshot(this.compactionItemId, this.compactionItemPaid)
    this.emit({ type: 'itemCompleted', item })
    this.rerecordTranscript(item)
  }

  /** The card an unpin updates: the transcript's last finished compaction. */
  private adoptLastCompactionCard(): void {
    const last = this.transcript.findLast(
      (entry) => entry.item.kind === 'compaction' && entry.item.status === COMPLETED,
    )
    this.compactionItemId = last?.item.itemId
    this.compactionItemPaid = last?.item.paid !== undefined
  }

  private async appendUserMessage(
    turnId: string,
    parts: readonly TurnPart[],
    displayText: string | undefined,
    reservedUserMessageId?: string,
  ): Promise<void> {
    const run = this.getScheduledRun()
    await run?.checkParts(parts)
    const itemId = reservedUserMessageId ?? this.deps.newId()
    // The turn's externally supplied context (an adapter's issue provenance)
    // travels in this message: stamp the replay entry so the taint survives
    // the request that introduced it, even when that request fails before any
    // derived reply retains it (RVM109T 4). The combiner dedupes, so this
    // never double-counts the request taint's own read of the same source.
    const external = this.deps.vaultContextProvenance?.(this.sessionId)
    const entry: ReplayItem = {
      turnId,
      userMessageId: itemId,
      ...(external !== undefined && { provenance: external }),
      item: { type: 'message', role: 'user', content: await this.preparedContentParts(parts) },
    }
    this.replay.push(entry)
    this.recordContent(entry, run, { kind: 'harness', operation: 'admitted-input' })
    const text = [displayText ?? typedText(parts), ...(this.media?.transcriptMetadata(parts) ?? [])]
      .filter((line) => line.length > 0)
      .join('\n')
    this.firstPrompt ??= text
    // D107 (lane M): the keep-list's ranking query is always the latest
    // request's text.
    this.fastLastRequest = text
    const attachments = attachmentsOf(parts)
    this.recordTranscript(turnId, {
      itemId,
      kind: 'userMessage',
      status: COMPLETED,
      turnId,
      text,
      ...(attachments.length > 0 && { attachments }),
      recordedAt: this.recordedNow(),
    })
  }

  /** What a goal operation needs from the session (M45). */
  private goalContext(): GoalContext {
    return {
      sessionId: this.sessionId,
      now: this.deps.now(),
      newId: this.deps.newId,
      contextTokens: contextModelFor(this.deps, this.modelId)?.contextTokens,
    }
  }

  /**
  Replaces the goal. The panel hears of it only when what it shows
  changed, as MSP's change gate emits nothing for an identical adoption;
  true when it did.
  */
  private replaceGoal(goal: GoalRecord | undefined): boolean {
    const before = this.goal === undefined ? null : toSessionGoal(this.goal)
    const after = goal === undefined ? null : toSessionGoal(goal)
    this.goal = goal
    if (JSON.stringify(before) === JSON.stringify(after)) {
      return false
    }
    this.emit({ type: 'goalChanged', goal: after })
    return true
  }

  /** Stop leaves an unfinished goal paused, including when it stops compaction. */
  private pauseGoalAfterStop(): void {
    if (!isGoalActive(this.goal)) {
      return
    }
    this.replaceGoal({
      ...this.goal,
      status: GOAL_STATUS.paused,
      updated_at_ms: this.deps.now(),
    })
    this.touch()
  }

  /**
  A goal tool's call (M45): Muse Code's rules and result shape, with the
  rules the caller loaded (dist/modelApiToolRun.js) before its checks.
  */
  private runGoal(
    call: FunctionCallItem,
    runGoalTool: typeof ModelApiToolRun.runGoalTool,
  ): ToolOutcome {
    const result = runGoalTool(call.name, call.arguments, this.goal, this.goalContext())
    if (result.goal !== this.goal) {
      // The goal moved (created, progressed, closed): the step probe starts over.
      this.goalSteps = 0
      this.replaceGoal(result.goal)
      this.touch()
    }
    return result.outcome
  }

  /** An internal cue for a fresh goal turn, without a user-message card. */
  private queuedGoalWake(): QueuedTurn {
    return {
      turnId: this.deps.newId(),
      parts: [{ type: 'text', text: MODEL_API_MODEL_TEXT.goalWake }],
      displayText: undefined,
      isGoalWake: true,
      goalCommandRevision: this.goalCommandRevision,
    }
  }

  /**
  The cue a goal command gives when it wakes the agent (D38): the running
  turn's id when one runs (its next call sees the goal), else a new turn,
  queued behind a compaction. Only an active goal wakes anything.
  */
  private wakeFor(command: GoalCommand): string | undefined {
    if (!GOAL_WAKING_VERBS.has(command.verb) || !isGoalActive(this.goal)) {
      return undefined
    }
    if (this.active !== undefined) {
      if (this.active.abort.signal.aborted) {
        // Stop already ended that turn's chance to make another request.
        const queued = this.queuedGoalWake()
        this.queuedTurns.push(queued)
        return queued.turnId
      }
      this.active.goalWakePending = true
      return this.active.turnId
    }
    const queued = this.queuedGoalWake()
    if (this.compacting === undefined) {
      this.track(this.runTurn(queued), false)
    } else {
      this.queuedTurns.push(queued)
    }
    return queued.turnId
  }

  /**
  A goal turn's cue (M45): replayed for the model, and not recorded as a
  message of the user's. A session whose first turn it is takes the
  objective as its title.
  */
  private appendGoalWake(turnId: string, parts: readonly TurnPart[]): void {
    this.replay.push({
      turnId,
      item: {
        type: 'message',
        role: 'user',
        content: contentPartsFor(parts, (selector) => this.context.skill(selector)),
      },
    })
    this.firstPrompt ??= this.goal?.objective
  }

  private noteUsage(
    usage: Usage | null | undefined,
    chargedGoalId: string | undefined,
    outcome: RecordedCall['outcome'] = 'completed',
    served?: string,
  ): void {
    if (this.recordedCall !== undefined)
      this.recordedCall = { ...this.recordedCall, outcome, ...(served !== undefined && { served }) }
    if (usage === null || usage === undefined) {
      return
    }
    // An invalid count is no report: the request ends with its cost unknown (D208).
    if (!isCountedUsage(usage)) {
      this.deps.log.warn('Model API usage with invalid token counts was ignored')
      return
    }
    const billable = { ...modelPricedUsage(usage), images: this.sendingImageCount }
    const sentModelId = this.sendingModelId ?? this.modelId
    // The wrap-up carries no tool schemas, so its token count is never the
    // turn body's: compaction after a limit stop measures the last ordinary
    // body instead.
    if (
      !this.isSendingCompaction &&
      !this.isSendingWrapUp &&
      this.compactionPrefix?.body.model === sentModelId
    ) {
      this.compactionPrefix.contextTokens = usage.input_tokens + usage.output_tokens
      this.compactionPrefix.cachedTokens = billable.cachedTokens ?? 0
      this.lastCacheActivity = { modelId: sentModelId, atMs: Date.now() }
    }
    const fields =
      this.deps.modelFacts?.(sentModelId)?.quirks.cachedUsageFields ??
      (modelApiPaidTier(sentModelId) === undefined ? [] : ['input_tokens_details.cached_tokens'])
    const previous = this.previousCacheUsage
    const missed = cacheMissTokens(
      previous?.modelId === sentModelId ? previous.inputTokens : undefined,
      billable.inputTokens,
      billable.cachedTokens ?? 0,
      fields,
    )
    this.previousCacheUsage = { modelId: sentModelId, inputTokens: billable.inputTokens }
    if (missed !== undefined) {
      this.deps.log.warn(fill(UI_TEXT.promptCacheMiss, { tokens: missed }))
      // 4-H4: say which prefix component moved (hashes only, never content).
      const changed =
        this.previousPrefixHashes === undefined || this.sendingPrefixHashes === undefined
          ? []
          : changedComponents(this.previousPrefixHashes, this.sendingPrefixHashes)
      this.deps.log.warn(
        changed.length === 0
          ? 'Prompt cache miss with an unchanged prefix (same model, instructions and tools hashes)'
          : `Prompt cache miss after the prefix changed: ${changed
              .map(
                (component) =>
                  `${component} ${this.previousPrefixHashes?.[component] ?? ''} -> ${this.sendingPrefixHashes?.[component] ?? ''}`,
              )
              .join(', ')}`,
      )
    }
    this.previousPrefixHashes = this.sendingPrefixHashes
    // 4-H4: one meter line per counted request (counts only).
    if (this.sendingMeters !== undefined) {
      this.deps.log.info(
        `Request meters: about ${String(this.sendingMeters.definitionTokens)} tool-definition tokens, about ${String(this.sendingMeters.rulesTokens)} rules tokens, ${String(billable.cachedTokens ?? 0)} cached input tokens`,
      )
    }
    const sentModel = this.sendingModel ?? this.selectedModel(sentModelId)
    // A plan-priced attempt settles no dollar cost: like a plan model, its
    // usage carries tokens but no price, so the journals, the spend
    // accumulators and the reply line stay at zero dollars.
    const cost =
      this.sendingRoute?.kind === 'museCodePlan'
        ? undefined
        : sentModel.price.settle(billable, {
            cost: usage.provider_cost_usd,
          })
    const hasKnownPrice = cost !== undefined
    // The answer's cost is what the usage record computed for this request:
    // settled here at the model it was sent to and carried on the usage event
    // below. The assist bundle owns the tally; the ACP translator reads it.
    // An unpriced model's cost stays unknown: shown and charged as unknown,
    // never guessed (D208).
    settleCost(this.tally, usage, cost, sentModel, this.hasAmbiguousCallAttempt)
    const costUsd = cost ?? Usd.from(0).toAmount()
    const nextUsage = {
      inputTokens: this.usage.inputTokens + billable.inputTokens,
      outputTokens: this.usage.outputTokens + billable.outputTokens,
      cachedTokens: this.usage.cachedTokens + (billable.cachedTokens ?? 0),
      reasoningTokens:
        this.usage.reasoningTokens + (usage.output_tokens_details?.reasoning_tokens ?? 0),
    }
    if (
      [...Object.values(nextUsage), nextUsage.inputTokens + nextUsage.outputTokens].some(
        (value) => !Number.isFinite(value),
      )
    ) {
      this.deps.log.warn('Model API usage whose totals or cost are not finite was ignored')
      return
    }
    // What the goal used counts against its budget (M45); a budget spent
    // stops the goal, and the panel hears of that.
    if (chargedGoalId !== undefined && this.goal?.goal_id === chargedGoalId) {
      const spent = withTokensUsed(
        this.goal,
        usage.input_tokens + usage.output_tokens,
        this.deps.now(),
      )
      this.replaceGoal(spent)
    }
    if (!this.hasRecordedCall && this.recordedCall !== undefined) {
      this.hasRecordedCall = true
      this.deps.usageRecording?.note(usage, {
        ...this.recordedCall,
        outcome,
        durationMs: Math.max(0, this.deps.now() - this.recordedCall.startedAt),
        providerCostUsd:
          usage.provider_cost_usd === undefined
            ? undefined
            : Usd.from(usage.provider_cost_usd).toAmount(),
        uncertain: this.hasAmbiguousCallAttempt,
        ...(this.packing !== undefined && {
          packedAvoided: Math.max(0, this.packing.savings() - this.packedBaseline),
        }),
      })
    }
    this.usage = nextUsage
    // C-M95-SUB: a plan-billed call spends the subscription, not the
    // person's dollar budget, so it never joins the running total (D208);
    // the usage line below still shows its cost.
    if (this.sendingRoute?.kind === 'museCodePlan') this.hasSubscriptionUsage = true
    const open = this.openRequest
    if (hasKnownPrice) {
      this.usageCostUsd = sumUsd(this.usageCostUsd, costUsd)
      this.turnCostUsd = sumUsd(this.turnCostUsd, costUsd)
    }
    // After the call, its reported cost joins the running total (D208).
    if (this.sendingRoute?.kind !== 'museCodePlan') {
      this.chargeBudget(cost, open?.estimateUsd)
      // An earlier HTTP attempt of this call that may have run: its cost is unknown.
      if (open?.hasAmbiguousAttempt === true) this.chargeBudget(undefined)
    }
    this.settleEstimate(usage)
    if (this.isSubagent) {
      this.notifyUsage(() => {
        this.deps.noteSubagentUsage(this.sendingModelId ?? this.modelId, {
          ...billable,
          cachedTokens: billable.cachedTokens ?? 0,
          costUsd: cost,
        })
      })
    } else {
      const shown = this.unshownUsage
      this.unshownUsage = {
        inputTokens: (shown?.inputTokens ?? 0) + billable.inputTokens,
        outputTokens: (shown?.outputTokens ?? 0) + billable.outputTokens,
        cachedTokens: (shown?.cachedTokens ?? 0) + (billable.cachedTokens ?? 0),
        reasoningTokens:
          (shown?.reasoningTokens ?? 0) + (usage.output_tokens_details?.reasoning_tokens ?? 0),
        costUsd:
          hasKnownPrice && (shown === undefined || shown.costUsd !== undefined)
            ? sumUsd(shown?.costUsd ?? Usd.from(0).toAmount(), costUsd)
            : undefined,
      }
      // Saved now, even while a call waits for its output (M82).
      this.touch()
    }
    // An attempt's tally prices the request at the model it was sent to, as the
    // budget does, whatever the session switched to meanwhile (M82).
    const reported = {
      ...((this.workerAttempt !== undefined || sentModelId.includes('/')) && {
        ...billable,
        costUsd: cost,
      }),
      inputTokens: billable.inputTokens,
      outputTokens: billable.outputTokens,
      cachedTokens: billable.cachedTokens ?? 0,
    }
    if (this.workerAttempt !== undefined) this.workerAttempt.usage = reported
    this.notifyUsage(() => this.deps.noteResponseUsage?.(sentModelId, reported))
    this.emitUsage()
    this.noteContext(usage.input_tokens + usage.output_tokens)
  }

  /**
  The request in flight reported its usage (M82): its estimate closes,
  and it becomes the base the next estimate starts from. A request sent
  with no limit leaves no base, so a limit set later estimates the whole
  of its first request. An output that used every token the limit allowed
  may be cut short, and the transcript says so.
  */
  private settleEstimate(usage: Usage): void {
    const open = this.openRequest
    this.openRequest = undefined
    // A model changed mid-request may count differently: no base then.
    this.budgetBase =
      open?.hasCap === true &&
      open.modelId === this.modelId &&
      open.modelRevision === this.modelRevision
        ? { inputTokens: usage.input_tokens, parts: open.parts }
        : undefined
    if (
      open?.hasCap === true &&
      open.maxOutputTokens < MODEL_API_MAX_OUTPUT_TOKENS &&
      usage.output_tokens >= open.maxOutputTokens
    ) {
      this.emit({
        type: 'backendNotice',
        level: 'warning',
        text: fill(UI_TEXT.sessionBudgetOutputLimited, {
          tokens: formatNumber(open.maxOutputTokens),
        }),
      })
    }
  }

  /**
  The session's token totals (M73 carries the packing ledger while it
  runs, so Account & usage shows the row only then).
  */
  private emitUsage(): void {
    this.emit({
      type: 'tokenUsage',
      ...this.usage,
      modelId: this.modelId,
      // One source for cost: the settled dollars behind these totals, each
      // request priced at the model actually billed. Absent while any of it
      // is unpriced, so the answer never shows a partial tally.
      ...costField(this.tally),
      ...(this.packing !== undefined && { packedTokensAvoided: this.packing.savings() }),
      ...(this.hookTokensAdded > 0 && { hookTokensAdded: this.hookTokensAdded }),
    })
  }

  private noteContext(usedTokens: number): void {
    const windowTokens =
      this.sendingModelId === undefined
        ? contextModelFor(this.deps, this.modelId)?.contextTokens
        : this.sendingContextModel?.contextTokens
    if (windowTokens === undefined) return
    this.emit({
      type: 'contextUsage',
      usedTokens,
      windowTokens,
      pressure: pressureFor(usedTokens, windowTokens),
    })
  }

  /** Only the lower byte estimate exceeding the full window permits an early refusal. */
  private assertContextFits(body: CreateResponseBody): ContextModel | undefined {
    const model = contextModelFor(this.deps, body.model)
    const window = model?.contextTokens
    const inputBytes = requestParts(body).reduce(
      (total, part) => total + Buffer.byteLength(part),
      0,
    )
    if (
      window !== undefined &&
      Math.floor(inputBytes / MODEL_API_CONTEXT_BYTES_PER_TOKEN) > window
    ) {
      throw new ContextOverflowError(
        'preflight',
        body.model,
        window,
        this.deps.contextWindowFullText,
      )
    }
    return model
  }

  /** The streamed item's tracking entry, created on first sight. */
  private openItem(
    open: Map<string, OpenItem>,
    wireId: string,
    kind: Exclude<OpenItem['kind'], 'argumentPreview'>,
    turnId: string,
  ): Exclude<OpenItem, { kind: 'argumentPreview' }> {
    const existing = open.get(wireId)
    if (existing !== undefined) {
      if (existing.kind === 'argumentPreview') throw new Error(UI_TEXT.modelApiServiceFailure)
      return existing
    }
    const entry: OpenItem = {
      ourId: this.deps.newId(),
      kind,
      text: '',
      summary: [],
      isCompleted: false,
      citations: [],
    }
    open.set(wireId, entry)
    this.emit({ type: 'itemStarted', item: this.startedSnapshot(entry, turnId) })
    return entry
  }

  private startedSnapshot(
    entry: Exclude<OpenItem, { kind: 'argumentPreview' }>,
    turnId: string,
  ): ItemSnapshot {
    const common = { itemId: entry.ourId, status: IN_PROGRESS, turnId }
    switch (entry.kind) {
      case 'agentMessage': {
        return { ...common, kind: entry.kind, text: '' }
      }
      case 'reasoning': {
        return { ...common, kind: entry.kind, summary: [] }
      }
      case 'webSearch': {
        return {
          ...common,
          kind: 'toolCall',
          tool: MODEL_API_WEB_SEARCH_TOOL,
          args: '{}',
          paid: 'webSearch',
        }
      }
    }
  }

  private showArgumentPreview(
    entry: Extract<OpenItem, { kind: 'argumentPreview' }>,
    turnId: string,
    isForced = false,
  ) {
    const now = this.deps.now()
    const elapsed =
      entry.previewAt === undefined ? TOOL_ARGUMENT_PREVIEW_INTERVAL_MS : now - entry.previewAt
    if (!isForced && elapsed < TOOL_ARGUMENT_PREVIEW_INTERVAL_MS) {
      if (!this.argumentPreviewTimers.has(entry.call.call_id)) {
        const flush = () => {
          this.showArgumentPreview(entry, turnId, true)
        }
        const timer = setTimeout(flush, TOOL_ARGUMENT_PREVIEW_INTERVAL_MS - elapsed)
        timer.unref()
        this.argumentPreviewTimers.set(entry.call.call_id, { timer, flush })
      }
      return
    }
    this.clearArgumentPreviewTimer(entry.call.call_id)
    // The bound covers processing even when the snapshot will be deduplicated.
    entry.previewAt = now
    const item = {
      itemId: entry.ourId,
      turnId,
      kind: 'toolCall' as const,
      tool: redactSecrets(entry.call.name),
      status: IN_PROGRESS,
      args: '' as const,
      argumentPreview: entry.preview.snapshot(),
    }
    const previous = this.argumentPreviewRows.get(entry.call.call_id)?.argumentPreview
    if (
      previous?.text === item.argumentPreview.text &&
      previous.truncated === item.argumentPreview.truncated &&
      previous.bytes === item.argumentPreview.bytes &&
      previous.frozen === item.argumentPreview.frozen
    )
      return
    if (previous === undefined) {
      this.recordTranscript(turnId, item)
    } else {
      this.rerecordTranscript(item)
    }
    this.argumentPreviewRows.set(entry.call.call_id, item)
    this.emit({ type: 'toolArgumentPreview', item })
  }

  private clearArgumentPreviewTimer(callId: string): void {
    const timer = this.argumentPreviewTimers.get(callId)
    if (timer !== undefined) clearTimeout(timer.timer)
    this.argumentPreviewTimers.delete(callId)
  }

  /** A failed/abandoned preview has no executable arguments or successful result. */
  private interruptArgumentPreview(callId: string): void {
    this.argumentPreviewTimers.get(callId)?.flush()
    this.clearArgumentPreviewTimer(callId)
    const preview = this.argumentPreviewRows.get(callId)
    if (preview === undefined) return
    this.argumentPreviewRows.delete(callId)
    const { argumentPreview: _preview, ...row } = preview
    const item = { ...row, status: TOOL_STATUS_INTERRUPTED }
    this.rerecordTranscript(item)
    this.emit({ type: 'itemCompleted', item })
  }

  /** A search's row completed (M33): its query and results, marked paid, and counted. */
  private completeSearch(entry: OpenItem, item: WebSearchCallItem, turnId: string): void {
    const isFailed = item.status === FAILED
    const { args, output } = searchPresentation(item)
    const completed: ItemSnapshot = {
      itemId: entry.ourId,
      kind: 'toolCall',
      status: isFailed ? FAILED : COMPLETED,
      turnId,
      tool: MODEL_API_WEB_SEARCH_TOOL,
      args,
      visibleOutput: output,
      paid: 'webSearch',
      ...(isFailed && { failureReason: UI_TEXT.webSearchFailed }),
    }
    entry.isCompleted = true
    // A hosted search read the web this turn (D263).
    if (!isFailed) {
      this.turnReadUntrusted = true
    }
    this.emit({ type: 'itemCompleted', item: completed })
    this.recordTranscript(turnId, completed)
    // Legacy unbounded requests retain their old tally; bounded requests count returned calls.
    if (isFailed || this.sendingSearchBound !== undefined) {
      return
    }
    const units = searchUnits(item)
    const price = this.sendingSearchQuote?.tariffUsd
    if (price === undefined)
      throw new UserRefusalError(UI_TEXT.sessionBudgetSearchUnavailable, 'search_unbounded')
    this.notifyUsage(() => {
      this.deps.notePaidUse('webSearch', units, price)
    })
    const costUsd = multiplyUsd(price, units)
    this.turnCostUsd = sumUsd(this.turnCostUsd, costUsd)
    this.chargeBudget(costUsd)
  }

  /** Both item events and terminal-only calls count once, as they return (D208). */
  private chargeBoundedSearches(settlement: SearchSettlement): void {
    const count = settlement.returnedCalls
    if (this.sendingSearchBound === undefined || count <= this.chargedSearchCalls) return
    const units = count - this.chargedSearchCalls
    const costUsd = Usd.from(settlement.costUsd)
      .subtract(Usd.from(multiplyUsd(settlement.quote.tariffUsd, this.chargedSearchCalls)))
      .toAmount()
    // Count the returned fees synchronously before any fallible observer or pricing lookup.
    this.chargedSearchCalls = count
    this.sendingSearchSettlement = settlement
    this.turnCostUsd = sumUsd(this.turnCostUsd, costUsd)
    this.chargeBudget(costUsd)
    this.notifyUsage(() => {
      this.deps.notePaidUse('webSearch', units, { ...settlement, returnedCalls: units, costUsd })
    })
  }

  private completedSnapshot(
    entry: Exclude<OpenItem, { kind: 'argumentPreview' }>,
    turnId: string,
  ): ItemSnapshot {
    return entry.kind === 'agentMessage'
      ? {
          itemId: entry.ourId,
          kind: entry.kind,
          status: COMPLETED,
          turnId,
          text: entry.text,
          ...(entry.citations.length > 0 && { citations: [...entry.citations] }),
          ...(entry.recordedAt !== undefined && { recordedAt: entry.recordedAt }),
        }
      : {
          itemId: entry.ourId,
          kind: entry.kind,
          status: COMPLETED,
          turnId,
          summary: [...entry.summary],
        }
  }

  private completeItem(
    entry: Exclude<OpenItem, { kind: 'argumentPreview' }>,
    turnId: string,
  ): void {
    // A reply's time is the moment it completed, as Muse Code records one (M87).
    if (entry.kind === 'agentMessage') {
      // A playback reply opens with the verbatim marker line (D203): the
      // model is asked, and the stream injects it, but a reply that arrived
      // whole (or past a retried stream) is prefixed here instead, so the
      // stored transcript keeps the contract whatever the model emitted. An
      // empty message stays empty; the turn's first text carries the marker.
      const turn = this.active
      if (
        turn?.turnId === turnId &&
        turn.isPlayback &&
        turn.playbackMarkerEnsured !== true &&
        entry.text.trim() !== ''
      ) {
        entry.text = ensurePlaybackMarker(entry.text)
        turn.playbackMarkerEnsured = true
      }
      entry.recordedAt ??= this.recordedNow()
    }
    const item = this.completedSnapshot(entry, turnId)
    entry.isCompleted = true
    this.emit({ type: 'itemCompleted', item })
    this.recordTranscript(turnId, item)
  }

  /**
  The sources of a completed reply as the whole response has them (M33):
  Meta's cookbook says citations are complete only once the stream ends.
  */
  private settleCitations(
    entry: Exclude<OpenItem, { kind: 'argumentPreview' }>,
    citations: readonly Citation[],
    turnId: string,
  ): void {
    if (isSameCitations(entry.citations, citations)) {
      return
    }
    entry.citations = citations
    const item = this.completedSnapshot(entry, turnId)
    this.emit({ type: 'itemUpdated', item })
    this.rerecordTranscript(item)
  }

  /** One streamed event applied to the transcript; the response when terminal. */
  private async applyStreamEvent(
    event: StreamEvent,
    open: Map<string, OpenItem>,
    turnId: string,
    chargedGoalId: string | undefined,
  ): Promise<ResponseObject | undefined> {
    switch (event.type) {
      case 'response.output_item.added': {
        const { item } = event
        const wireId = item.id ?? String(event.output_index ?? open.size)
        if (isMessageItem(item) || isReasoningItem(item)) {
          const kind = isMessageItem(item) ? 'agentMessage' : 'reasoning'
          this.openItem(open, wireId, kind, turnId)
        } else if (isWebSearchCallItem(item)) {
          this.openItem(open, wireId, 'webSearch', turnId)
        } else if (
          isFunctionCallItem(item) &&
          this.deps.argumentPreviewCapabilities?.(this.sendingModelId ?? this.modelId)?.tools
            .streamingArguments.state === 'yes'
        ) {
          const entry: OpenItem = {
            ourId: this.deps.newId(),
            kind: 'argumentPreview',
            call: item,
            // Preview text comes only from the tools this request offered
            // (RVCM1062C P2): host tools name their curated fields and an
            // offered IDE or MCP tool declares its own (RVCM1062B: the
            // captured get_weather call's city/unit render from its
            // declaration). A tool the request never offered — allowlisted
            // out, untrusted away, or never declared — stays textless and
            // shows a byte count only, as the README documents.
            preview: await this.argumentPreviewAssist(this.offeredPreviewFields.get(item.name)),
            text: '',
            summary: [],
            isCompleted: false,
            citations: [],
          }
          entry.preview.append(item.arguments)
          open.set(wireId, entry)
          this.showArgumentPreview(entry, turnId)
        }
        return undefined
      }
      case 'response.function_call_arguments.delta':
      case 'response.function_call_arguments.done': {
        const entry = open.get(event.item_id)
        if (entry?.kind === 'argumentPreview') {
          if (event.type === 'response.function_call_arguments.delta') {
            entry.preview.append(event.delta)
          } else {
            entry.preview.finish(event.arguments)
          }
          this.showArgumentPreview(
            entry,
            turnId,
            event.type === 'response.function_call_arguments.done',
          )
        }
        return undefined
      }
      case 'response.output_text.delta': {
        const entry = this.openItem(open, event.item_id, 'agentMessage', turnId)
        // A playback reply opens with the verbatim marker line (D203): the
        // host prefixes it before the diverging delta when the model does
        // not emit it, so the streamed reply keeps the contract. A marker
        // prefix still in progress flows untouched; later messages of the
        // turn do too, once the flag is set.
        const turn = this.active
        if (
          turn?.turnId === turnId &&
          turn.isPlayback &&
          turn.playbackMarkerEnsured !== true &&
          entry.text === ''
        ) {
          const marker = checkPlaybackMarker(entry.text, event.delta)
          if (marker.inject !== '') {
            entry.text = marker.inject
            this.emit({
              type: 'textDelta',
              itemId: entry.ourId,
              field: TEXT_FIELD,
              delta: marker.inject,
            })
          }
          if (marker.ensured) turn.playbackMarkerEnsured = true
        }
        entry.text += event.delta
        this.emit({ type: 'textDelta', itemId: entry.ourId, field: TEXT_FIELD, delta: event.delta })
        return undefined
      }
      case 'response.reasoning_summary_text.delta': {
        const entry = this.openItem(open, event.item_id, 'reasoning', turnId)
        const index = event.summary_index ?? 0
        while (entry.summary.length <= index) {
          entry.summary.push('')
        }
        entry.summary[index] = `${entry.summary[index] ?? ''}${event.delta}`
        this.emit({
          type: 'textDelta',
          itemId: entry.ourId,
          field: `${SUMMARY_FIELD_PREFIX}${String(index)}`,
          delta: event.delta,
        })
        return undefined
      }
      case 'response.output_item.done': {
        this.finishStreamedItem(event.item, event.output_index, open, turnId)
        return undefined
      }
      case 'response.completed': {
        return event.response
      }
      case 'response.incomplete': {
        this.responseIncomplete = true
        // An output limit is a limit stop, never a money stop.
        if (event.response.incomplete_details?.reason === 'max_output_tokens')
          this.outcomeStopReason = 'limit'
        this.deps.log.warn(
          `Model API response ${wireWordForLog(event.response.id)} incomplete: ${incompleteReasonForLog(event.response.incomplete_details?.reason)}`,
        )
        return event.response
      }
      case 'response.failed': {
        this.noteUsage(event.response.usage, chargedGoalId, 'failed', event.response.model)
        const failure = event.response.error
        throw new ModelApiError(
          failure?.message ?? 'The response failed',
          0,
          undefined,
          failure?.code ?? undefined,
        )
      }
      case 'error': {
        // The instance shut down or was overloaded mid-reply, or the ChatGPT
        // plan could not check usage: the docs say to send the request again.
        if (event.code !== undefined && event.code !== null && isRetryableStreamCode(event.code)) {
          throw new RetryableStreamError(event.message, event.code)
        }
        throw new ModelApiError(event.message, 0, undefined, event.code ?? undefined)
      }
      default: {
        return undefined
      }
    }
  }

  /**
  What a stream cut short left open, settled before the request is sent
  again or the turn fails: a reply or a thought keeps what it showed, a
  search row is marked interrupted (not counted: it did not finish). The
  replay takes nothing from it; the retried response is the one kept.
  */
  private settleCutShort(open: Map<string, OpenItem>, turnId: string): void {
    for (const entry of open.values()) {
      if (entry.isCompleted) {
        continue
      }
      if (entry.kind === 'argumentPreview') {
        this.interruptArgumentPreview(entry.call.call_id)
        entry.isCompleted = true
      } else if (entry.kind === 'webSearch') {
        entry.isCompleted = true
        const item: ItemSnapshot = {
          ...this.startedSnapshot(entry, turnId),
          status: TOOL_STATUS_INTERRUPTED,
        }
        this.emit({ type: 'itemCompleted', item })
        this.recordTranscript(turnId, item)
      } else {
        this.completeItem(entry, turnId)
      }
    }
  }

  /** `response.output_item.done`: the final text or summary of a streamed item. */
  private finishStreamedItem(
    item: OutputItem,
    outputIndex: number | undefined,
    open: Map<string, OpenItem>,
    turnId: string,
  ): void {
    const wireId = item.id ?? String(outputIndex ?? open.size)
    if (isMessageItem(item)) {
      const entry = this.openItem(open, wireId, 'agentMessage', turnId)
      const text = messageText(item)
      entry.text = text === '' ? entry.text : text
      entry.citations = citationsOf(item)
      this.completeItem(entry, turnId)
    } else if (isWebSearchCallItem(item)) {
      const entry = this.openItem(open, wireId, 'webSearch', turnId)
      if (!entry.isCompleted) {
        this.completeSearch(entry, item, turnId)
      }
    } else if (isReasoningItem(item)) {
      const entry = this.openItem(open, wireId, 'reasoning', turnId)
      const summary = (item.summary ?? []).map((part) => part.text)
      if (summary.length > 0) {
        entry.summary.splice(0, entry.summary.length, ...summary)
      }
      this.completeItem(entry, turnId)
    } else if (isFunctionCallItem(item)) {
      const entry = open.get(wireId)
      if (entry?.kind === 'argumentPreview') {
        entry.preview.finish(item.arguments)
        this.showArgumentPreview(entry, turnId, true)
      }
    }
  }

  /**
  Lane PR225W1: when the person's own cap — not a provider maximum —
  stops a whole-stream retry, the turn says so on the orchestrator's
  feed, so an orchestrated run can tell a cap stop from a provider
  refusal and assess whether to pause or move work.
  */
  private notifyRetryCap(
    error: unknown,
    signal: AbortSignal,
    person: number | undefined,
    allowed: number | undefined,
  ): void {
    if (
      person !== undefined &&
      error instanceof RetryableStreamError &&
      !signal.aborted &&
      isPersonRetryCap(person, allowed)
    ) {
      this.emit({
        type: 'backendNotice',
        level: 'warning',
        text: fill(UI_TEXT.modelApiRetryCapReached, { count: person }),
      })
    }
  }

  /**
  One model call: streams the reply into the transcript, returns the calls
  to run. The HTTP retries inside each attempt and the whole-stream
  retries share one budget (the review of PR #28), so a call never sends
  more requests than its retry notices announce.
  */
  private async streamOnce(
    turnId: string,
    signal: AbortSignal,
    step: number,
    confirmedRequest?: ConfirmedModelRequest,
  ): Promise<StreamedCall> {
    const requests = this.deps.accountRequests
    return requests?.withinRequest === undefined
      ? await this.streamRequest(turnId, signal, step, confirmedRequest)
      : await requests.withinRequest(this.accountKind(), this.sessionId, () =>
          this.streamRequest(turnId, signal, step, confirmedRequest),
        )
  }

  private accountKind(): 'worker' | 'conversation' {
    return this.isSubagent ||
      this.deps.usageKind === 'bestOfN' ||
      this.deps.usageKind === 'worker' ||
      this.deps.usageKind === 'schedule'
      ? 'worker'
      : 'conversation'
  }

  private async streamRequest(
    turnId: string,
    signal: AbortSignal,
    step: number,
    confirmedRequest?: ConfirmedModelRequest,
  ): Promise<StreamedCall> {
    const modelRevision = this.modelRevision
    const retry: StreamRetry = {
      turnId,
      signal,
      payer: {},
      budget: { retriesUsed: 0 },
      hasRecoveredMedia: false,
    }
    await this.media?.beginRequest(this.replay.map((entry) => entry.item))
    for (;;) {
      if (this.modelRevision !== modelRevision) throw new AbortedError()
      const open = new Map<string, OpenItem>()
      try {
        return await this.streamAttempt(
          turnId,
          signal,
          open,
          retry.budget,
          step,
          confirmedRequest,
          undefined,
          retry.payer,
        )
      } catch (error: unknown) {
        // Every failed attempt is sent again or stands unchanged.
        if (await this.isStreamRetried(error, open, retry)) continue
        throw error
      }
    }
  }

  /**
  Whether a failed stream attempt is sent again: true once the attempt may
  go (after any wait its retry needs), false when its failure stands and
  the caller rethrows it unchanged.
  */
  private async isStreamRetried(
    error: unknown,
    open: Map<string, OpenItem>,
    retry: StreamRetry,
  ): Promise<boolean> {
    const { turnId, signal, budget, payer } = retry
    if (
      typeof error === 'object' &&
      error !== null &&
      !signal.aborted &&
      budget.retriesUsed <= this.selectedModel().client.maxRetries(this.modelId) &&
      this.deps.accountRequests !== undefined &&
      'code' in error &&
      error.code === 'accountRequestBoundary'
    )
      return true
    // What a failed attempt showed stays in the history, the last one's
    // too (the review of PR #28); a Stop is the turn's own business.
    if (signal.aborted) {
      for (const entry of open.values()) {
        if (entry.kind !== 'argumentPreview') continue
        this.interruptArgumentPreview(entry.call.call_id)
        entry.isCompleted = true
      }
    } else {
      this.settleCutShort(open, turnId)
    }
    if (error instanceof WrapUpRequiredError && !signal.aborted) return true
    if (error instanceof PaidQuoteChangedError && !signal.aborted) {
      await this.refreshSearchConsent(signal)
      return true
    }
    const canFailOverAccount = shouldFailOverAccount(
      error,
      this.deps.accountRequests !== undefined,
      payer,
    )
    // Lane RETRYLIMITS: the selected model's own retry limit (the
    // provider's documented maximum, or the person's setting when set;
    // the industry-standard default (D228) when neither sets one). A
    // failure to resolve the model here (it can be the very failure
    // being handled, before any send) must never mask the original
    // error, so that error stands, and the log names this one's kind
    // (review RVRETRYLIMITS).
    let client: ResolvedModel['client']
    let allowed: number
    try {
      client = this.selectedModel().client
      // Lane PR225W1: an aggregate client answers for the model that
      // handled the request (a subscription route, not Meta).
      allowed = client.maxRetries(this.modelId)
    } catch (error_: unknown) {
      this.deps.log.warn(
        `Model API retry limit could not be read (${failureForLog(error_)}); the attempt's failure stands`,
      )
      return false
    }
    if (
      !retry.hasRecoveredMedia &&
      !signal.aborted &&
      this.media !== undefined &&
      canRetryWithinBudget(budget, budget.retriesUsed) &&
      budget.retriesUsed < allowed &&
      (await this.media.recover(
        error,
        this.replay.map((entry) => entry.item),
        this.modelId,
        signal,
      ))
    ) {
      retry.hasRecoveredMedia = true
      budget.retriesUsed += 1
      return true
    }
    if (
      (!canFailOverAccount && !(error instanceof RetryableStreamError)) ||
      signal.aborted ||
      !canRetryWithinBudget(budget, budget.retriesUsed) ||
      budget.retriesUsed >= allowed
    ) {
      this.notifyRetryCap(error, signal, client.personCap(), allowed)
      return false
    }
    const attempt = budget.retriesUsed
    budget.retriesUsed += 1
    const delayMs = client.retryDelayMs(attempt)
    const failureCode = retryFailureName(error)
    this.emit({
      type: 'turnRetry',
      turnId,
      attempt: attempt + 1,
      maxAttempts: allowed + 1,
      retryDelayMs: delayMs,
      reason: `${failureCode}: ${error.message}`,
    })
    this.deps.log.warn(
      `Model API stream ended with ${failureCode}; sending the request again in ${String(delayMs)} ms`,
    )
    await client.waitBeforeRetry(delayMs, signal)
    // Lane PR225W1: the person's limit is live — a change mid-wait (to
    // 0 during a long wait) refuses the dispatch the check above had
    // accepted, instead of sending one request past the new ceiling.
    return budget.retriesUsed <= client.maxRetries(this.modelId)
  }

  private recordContent(
    entry: ReplayItem,
    run: UnattendedRun | undefined,
    source: ContentSource,
    isOpaque = false,
    scope?: RecordingScope,
    decisionId?: string,
  ): void {
    const bytes = JSON.stringify(entry.item)
    this.contentOrigins.set(contentHash(bytes), { source, scope: isOpaque ? undefined : scope })
    const ledger = run === this.active?.scheduleRun ? this.active?.scheduleLedger : undefined
    if (isOpaque) ledger?.opaque(bytes, source.kind === 'tool' ? source.callId : undefined)
    else ledger?.decided(bytes, source, decisionId ?? entry.turnId)
  }

  private instructionMaterial(): readonly ContentRead[] {
    return this.instructionScope?.inventory() ?? []
  }

  /** Fire-only traversal loads after the synchronous owner has admitted it. */
  private async checkScheduledReplay(run: UnattendedRun, body: CreateResponseBody): Promise<void> {
    const turn = this.active
    const ledger = turn?.scheduleLedger
    if (
      ledger === undefined ||
      turn?.scheduleRun !== run ||
      turn.scheduleToken === undefined ||
      !this.owner.matches(turn.scheduleToken) ||
      !run.isActive()
    )
      throw new AbortedError()
    const entry = await import('./schedulesEntry.js')
    await entry.checkScheduledReplay({
      run,
      body,
      ledger,
      origins: this.contentOrigins,
      material: this.instructionMaterial(),
      instructionScope: this.instructionScope,
      mediaScope: this.mediaScope,
      replay: this.replay,
      turnId: turn.turnId,
      newId: this.deps.newId,
      abortError: () => new AbortedError(),
      isCurrent: () =>
        this.active === turn && this.owner.matches(turn.scheduleToken ?? this.owner.token()),
    })
  }

  /** One model call's stream, applied to the transcript. */
  private async streamAttempt(
    turnId: string,
    signal: AbortSignal,
    open: Map<string, OpenItem>,
    budget: RetryBudget,
    step: number,
    confirmedRequest?: ConfirmedModelRequest,
    accountRequest?: {
      readonly lease: AccountRequestLease
      readonly receipt: (response: ResponseObject) => void
    },
    payer?: { account?: string },
  ): Promise<StreamedCall> {
    // The phase is decided where every request is built: first attempts,
    // HTTP-retry rebuilds, whole-stream retries, media recovery and overflow
    // recovery all enter here, so the last permitted call is always the
    // wrap-up whatever failure preceded it. The retry-kind flag is reset
    // with it, so a stale notice never names a later failure.
    if (this.active !== undefined) {
      this.enterWrapUpPhase(this.active)
      this.active.lastRetryRateLimited = undefined
    }
    if (
      accountRequest === undefined &&
      !this.modelId.includes('/') &&
      this.deps.accountRequests !== undefined &&
      this.deps.client.isPlanModel?.(this.modelId) !== true
    ) {
      const requests = this.deps.accountRequests
      const resolved = await this.resolveModel()
      const body = this.body(resolved)
      const inputTokens = estimateInput(
        this.media?.budgetParts(body) ?? requestParts(body),
        undefined,
      ).inputTokens
      const outputTokens = body.max_output_tokens
      let costUsd = resolved.price.reserve({ inputTokens, outputTokens })
      if (costUsd === undefined) throw new Error(UI_TEXT.execModelUnpriced)
      const hasSearch = body.tools.some((tool) => tool.type === MODEL_API_WEB_SEARCH_TOOL)
      let searchReserved = Usd.from(0).toAmount()
      if (hasSearch) {
        const bound = this.webSearchBound(),
          price = this.deps.client.searchPriceUsd?.(body.model)
        if (bound === undefined || price === undefined)
          throw new Error(UI_TEXT.sessionBudgetSearchUnavailable)
        searchReserved = multiplyUsd(price, bound)
        costUsd = Usd.from(costUsd).add(Usd.from(searchReserved)).toAmount()
      }
      const kind = this.accountKind()
      const token = this.owner.token()
      const modelRevision = this.modelRevision
      // The turn's lease is held only here: acquisition, the attempt and the
      // release in a finally, in one place. No caller receives a bare lease.
      return await requests.withLease(
        {
          retryAccount: payer?.account,
          owner: this.sessionId,
          budgetOwner: this.deps.budgetScope?.sessionId ?? this.budgetOwner().sessionId,
          modelId: body.model,
          kind,
          account: requests.current(kind, this.sessionId) ?? ACCOUNT_DEFAULT_ID,
          estimate: { costUsd: accountUsd(costUsd), inputTokens, outputTokens, requests: 1 },
          isInteractive: true,
          isCurrent: () =>
            !signal.aborted &&
            !this.isDisposed &&
            !this.isHostClosing() &&
            this.owner.matches(token) &&
            this.modelRevision === modelRevision,
          checkSharedCaps: () => {
            this.assertEstimateFits(body.model, costUsd, false)
          },
        },
        resolved.origin,
        async (lease, report) => {
          if (payer !== undefined) payer.account ??= lease.account
          this.accountLease = lease
          // Search authorization belongs to this lease's payer, including a user
          // selection made before the first request. The consent service owns
          // remembered grants; a turn quote never crosses account boundaries.
          this.approvedSearchQuote = undefined
          try {
            return await requests.within(lease, async () => {
              const grant = this.childTaskGrant
              const paidRequest =
                grant?.paidRequest ??
                this.deps.admitResponseAttempt?.paidRequest ??
                confirmedRequest?.paidRequest
              if (
                (kind === 'worker' || paidRequest !== undefined) &&
                lease.account !== ACCOUNT_DEFAULT_ID
              ) {
                if (paidRequest === undefined) throw new Error(UI_TEXT.accounts.unavailable)
                const allows = this.deps.allowsAccountPaidUse ?? this.deps.allowsPaidUse
                if (
                  (await allows(paidRequest, false, this.askingSessionId)) !== true ||
                  !lease.isCurrent()
                )
                  throw new Error(UI_TEXT.accounts.unavailable)
                if (
                  grant !== undefined &&
                  (this.childTaskGrant !== grant ||
                    this.parentSession?.childGrantRefusal(grant, grant.keyDigest, this.modelId) !==
                      undefined)
                )
                  throw new Error(UI_TEXT.accounts.unavailable)
                // The grant owns the unchanged parent budget identity; the lease
                // separately owns the paying credential and its consent.
              }
              const confirmed =
                confirmedRequest === undefined
                  ? undefined
                  : {
                      ...confirmedRequest,
                      keyDigest: lease.keyDigest,
                      isStillAllowed: () => confirmedRequest.isStillAllowed() && lease.isCurrent(),
                    }
              return await this.streamAttempt(turnId, signal, open, budget, step, confirmed, {
                lease,
                receipt: (response) => {
                  if (response.usage == null || !isCountedUsage(response.usage)) return
                  const tokenCost =
                    resolved.price.settle(modelPricedUsage(response.usage), {
                      cost: response.usage.provider_cost_usd,
                    }) ?? null
                  const search = this.sendingSearchSettlement
                  // Reported at once: a failed terminal still settles its
                  // known cost when applyStreamEvent throws for it below.
                  report(
                    tokenCost === null ||
                      (hasSearch && isPositiveUsd(searchReserved) && search?.isTerminal !== true)
                      ? null
                      : sumUsd(tokenCost, search?.costUsd ?? Usd.from(0).toAmount()),
                    {
                      inputTokens: response.usage.input_tokens,
                      outputTokens: response.usage.output_tokens,
                    },
                  )
                },
              })
            })
          } finally {
            this.accountLease = undefined
            this.resolvedModels.delete(resolved.ref)
          }
        },
      )
    }
    const revision = this.modelRevision
    const resolved = await this.resolveModel(this.active?.audioMessage?.modelId ?? this.modelId)
    const pending = this.owner.run(turnId)
    // The sibling drain: a scheduled-prompt steer arriving before the
    // wrap-up is never consumed by it, but keeps its own turn with tools.
    if (
      pending !== undefined &&
      this.active !== undefined &&
      this.active.scheduleRun !== pending &&
      this.active.wrapUpLimit === undefined
    )
      await this.drainSteered(this.active)
    const requestId = this.deps.newId()
    const run = this.active?.scheduleRun
    if (run !== undefined) await this.checkScheduledReplay(run, this.body(resolved))
    const attempt = budget.retriesUsed + 1
    // A request that cannot fit a person-set limit is never sent (M82, D208),
    // nor shown to the hooks; the body sent is estimated afresh below, since
    // what it carries can change while the hooks run.
    const isPaidAttempt =
      this.isSubagent ||
      this.active?.isWebSearchAllowed === true ||
      this.deps.admitResponseAttempt?.paidFeature !== undefined
    const route = await this.attemptBillingRoute(
      this.modelId,
      isPaidAttempt
        ? (this.deps.admitResponseAttempt?.paidFeature ??
            (this.isSubagent ? 'subagents' : 'webSearch'))
        : 'ordinary',
    )
    await this.media?.prepare(
      this.replay.map((entry) => entry.item),
      this.modelId,
      signal,
    )
    this.assertContextFits(this.body(resolved))
    await this.refreshSearchConsent(signal)
    await this.beforeModelCall(
      turnId,
      this.budgeted(this.body(resolved), resolved, route),
      requestId,
      attempt,
      step,
      signal,
    )
    const requiredAfterPreHook = this.requiredMcpFailure(this.deps.mcpServers?.snapshot())
    if (requiredAfterPreHook !== undefined) {
      throw requiredAfterPreHook
    }
    // An HTTP or whole-stream retry gets its own snapshot: the goal may have
    // changed between attempts, but a reply never charges a newly set goal.
    const chargedGoalId = isGoalActive(this.goal) ? this.goal.goal_id : undefined
    const goalCommandRevision = this.goalCommandRevision
    // A retried request is announced in the transcript, as Muse Code's are (D25).
    const onRetry = (notice: RetryNotice) => {
      // Names the kind if the wrap-up request itself cannot be completed: a
      // rate limit (HTTP 429 or pacing) versus any other transport failure.
      const active = this.active?.turnId === turnId ? this.active : undefined
      if (active !== undefined) {
        active.lastRetryRateLimited =
          notice.phase === 'pacing' ||
          notice.reason.startsWith(`HTTP ${String(HTTP_TOO_MANY_REQUESTS)}:`)
      }
      if (notice.phase === 'pacing') {
        this.emit({ type: 'backendNotice', level: 'info', text: notice.reason })
        return
      }
      this.allowRateLimitedRetry(notice)
      this.emit({
        type: 'turnRetry',
        turnId,
        attempt: notice.attempt,
        retryDelayMs: notice.delayMs,
        reason: notice.reason,
      })
    }
    await this.refreshSearchConsent(signal)
    if (
      this.modelRevision !== revision ||
      (this.active?.audioMessage?.modelId ?? this.modelId) !== resolved.ref ||
      !resolved.isCurrent()
    ) {
      throw new AbortedError()
    }
    await this.media?.prepare(
      this.replay.map((entry) => entry.item),
      this.modelId,
      signal,
    )
    if (run !== undefined) await this.checkScheduledReplay(run, this.body(resolved))
    const body = this.budgeted(this.body(resolved), resolved, route)
    this.lastJudgeBody = body
    const inFlight = this.sending(body, resolved, route)
    if (confirmedRequest !== undefined && this.recordedCall !== undefined)
      this.recordedCall = { ...this.recordedCall, kind: 'schedule' }
    const requestReplay = this.requestReplay()
    let final: ResponseObject | undefined
    let calls: readonly FunctionCallItem[]
    let wasFitted: boolean
    try {
      const pricing = this.sendingModel?.policy.pricing
      const mediaAccounting =
        run !== undefined && inFlight !== undefined && pricing?.kind === 'priced'
          ? this.media?.reserveRequest(body, {
              provider: resolved.policy.identity.provider,
              modelId: body.model,
              textInputTokens: estimateInput(
                this.media.budgetParts(body).filter((part) => typeof part === 'string'),
                body.model === this.modelId ? this.budgetBase : undefined,
              ).inputTokens,
              maxOutputTokens: body.max_output_tokens,
              captureId: requestId,
              log: this.deps.log,
              prices: {
                input: Usd.from(pricing.card.input).times(TOKENS_PER_MILLION).toAmount(),
                output: Usd.from(pricing.card.output).times(TOKENS_PER_MILLION).toAmount(),
                cachedInput: Usd.from(pricing.card.cachedInput ?? pricing.card.input)
                  .times(TOKENS_PER_MILLION)
                  .toAmount(),
              },
            })
          : undefined
      if (inFlight !== undefined) inFlight.hasMediaAccounting = mediaAccounting !== undefined
      const admitAttempt = this.responseAttemptGuard(
        body,
        resolved,
        undefined,
        false,
        turnId,
        mediaAccounting,
        route,
        isPaidAttempt,
      )
      const responseStream = this.scheduledModelClient(resolved).streamResponse(
        body,
        signal,
        onRetry,
        budget,
        admitAttempt,
        confirmedRequest,
        this.requestReplayOrigins(),
      )
      for await (const event of responseStream) {
        if (inFlight !== undefined) {
          inFlight.hasStarted = true
        }
        if (this.workerAttempt !== undefined) this.workerAttempt.hasStarted = true
        // A failed terminal response still carries its usage: settle the
        // known cost before applyStreamEvent throws for it.
        if (accountRequest !== undefined && 'response' in event)
          accountRequest.receipt(event.response)
        final = (await this.applyStreamEvent(event, open, turnId, chargedGoalId)) ?? final
      }
      if (final === undefined) {
        throw new ModelApiError(
          'The stream ended without a completed response',
          0,
          undefined,
          undefined,
        )
      }
      accountRequest?.receipt(final)
      const model = this.sendingContextModel
      const usage = final.usage
      const overflow =
        usage !== undefined && usage !== null && isCountedUsage(usage)
          ? classifyContextOverflow({
              format: model?.format,
              contextTokens: model?.contextTokens,
              response: {
                completed: final.status === COMPLETED,
                inputTokens: usage.input_tokens,
                outputTokens: usage.output_tokens,
              },
            })
          : undefined
      if (overflow !== undefined) {
        this.noteUsage(usage, chargedGoalId)
        throw new ContextOverflowError(
          overflow,
          body.model,
          model?.contextTokens,
          this.deps.contextWindowFullText,
        )
      }
      this.markReadFileMediaDelivered(turnId, body.input)
      this.media?.delivered(body.input)
      wasFitted = this.commitFittedReplay(requestReplay, body.input.slice(0, requestReplay.length))
      this.markOutputMediaDelivered(requestReplay, body.input)
      const outputStart = this.replay.length
      calls = this.adoptOutput(turnId, final, open, chargedGoalId)
      for (const entry of this.replay.slice(outputStart)) {
        this.noteSent(JSON.stringify(entry.item), { kind: 'harness', operation: 'provider-output' })
        this.recordContent(entry, run, { kind: 'harness', operation: 'provider-output' })
      }
    } catch (error: unknown) {
      this.noteRequestRefusal(inFlight, error)
      const model = this.sendingContextModel
      if (
        !signal.aborted &&
        error instanceof ModelApiError &&
        classifyContextOverflow({
          format: model?.format,
          contextTokens: model?.contextTokens,
          error,
        }) !== undefined
      ) {
        // TOOLCAP: keep the provider's own numbers (digits only, never its
        // prose) so the turn's last word can say by how much.
        const tooLong = parsePromptTooLong(error.message)
        throw new ContextOverflowError(
          'error',
          body.model,
          model?.contextTokens,
          this.deps.contextWindowFullText,
          tooLong?.tokens,
          tooLong?.maximum,
        )
      }
      throw error
    } finally {
      await this.endRequest()
    }
    if (wasFitted) {
      this.touch()
    }
    // The finished reasoning blocks observe first: they completed before the
    // response did (M91 lane E). Their context joins the tail ahead of the
    // post-call context, oldest operation first. A playback answers from
    // working memory only (D203): no AfterAgentThought fan-out for its
    // reasoning and no PostLLMCall dispatch on its responses — the model's
    // own text still flows to the turn, but no hook handler runs for it.
    const isPlaybackResponse = this.isPlaybackTurn()
    const thoughtContexts = isPlaybackResponse ? [] : await this.noteThoughts(turnId, open, signal)
    const callFields = await this.hookCallFields()
    const post: HookDispatch = isPlaybackResponse
      ? {
          blockedReason: undefined,
          contexts: [],
          messages: [],
          updatedInput: undefined,
          forceApproval: false,
          stopReason: undefined,
          approvalDecision: undefined,
        }
      : await this.runHooks(
          'PostLLMCall',
          turnId,
          callFields.postModelCallFields(body, final, requestId, attempt, step, this.sessionId),
          replayProducer(body.model).provider,
          signal,
          false,
        )
    const requiredAfterPostHook = this.requiredMcpFailure(this.deps.mcpServers?.snapshot())
    if (requiredAfterPostHook !== undefined) {
      this.skipCalls(turnId, calls, MODEL_API_MODEL_TEXT.mcpRequiredUnavailable)
      throw requiredAfterPostHook
    }
    if (post.blockedReason !== undefined) {
      // Muse Code's isolated echo capture ended its run on a PostLLM block.
      // Stop here, pairing calls so a later session can still replay them.
      this.skipCalls(turnId, calls, post.blockedReason)
      throw new HookStoppedError(post.blockedReason)
    }
    // A cut-short tool reply fails after adoptOutput pairs every refused
    // call with an error (D86.5); continuation is for text-only replies.
    if (final.status === 'incomplete' && final.output.some((item) => isFunctionCallItem(item))) {
      throw new ModelApiError(
        UI_TEXT.incompleteToolCallsNotRun,
        0,
        undefined,
        'response_incomplete',
      )
    }
    return {
      calls,
      goalCommandRevision,
      postContexts: [...thoughtContexts, ...post.contexts],
      incompleteReason:
        final.status === 'incomplete'
          ? (final.incomplete_details?.reason ?? 'response.incomplete')
          : undefined,
    }
  }

  /**
  A finished reasoning block (M91 lane E): bounded and scrubbed like every
  hook preview, observation only. Fires once per completed block of a
  successful response; a failed attempt's partial thoughts stay silent. The
  contexts skip the fire-time replay and join the tail with the post-call
  context instead, so each is replayed exactly once.
  */
  private async noteThoughts(
    turnId: string,
    open: ReadonlyMap<string, OpenItem>,
    signal: AbortSignal,
  ): Promise<readonly string[]> {
    const contexts: string[] = []
    for (const entry of open.values()) {
      if (entry.kind !== 'reasoning' || !entry.isCompleted) {
        continue
      }
      const thought = await this.fireExtensionHooks(
        'AfterAgentThought',
        turnId,
        afterAgentThoughtFields(entry.summary.join('\n')),
        undefined,
        signal,
        false,
      )
      if (thought !== undefined) {
        contexts.push(...thought.contexts)
      }
    }
    return contexts
  }

  /**
  The tokens and dollars under a reply (M82), while the setting is on:
  the response's last message carries what every request of this turn
  since the previous line used, tool steps and failed attempts included,
  so the lines of a turn add up to what it cost. A response with no
  message leaves its usage to the next one.
  */
  private noteReplyUsage(
    response: ResponseObject,
    open: Map<string, OpenItem>,
    turnId: string,
  ): void {
    const tally = this.unshownUsage
    if (tally === undefined || !this.deps.showReplyUsage()) {
      return
    }
    let lastMessageWireId: string | undefined
    for (const [index, item] of response.output.entries()) {
      if (isMessageItem(item)) {
        lastMessageWireId = item.id ?? String(index)
      }
    }
    const entry = lastMessageWireId === undefined ? undefined : open.get(lastMessageWireId)
    if (entry === undefined || !entry.isCompleted || entry.kind !== 'agentMessage') {
      return
    }
    this.unshownUsage = undefined
    const { costUsd, ...usage } = tally
    const item: ItemSnapshot = { ...this.completedSnapshot(entry, turnId), usage, costUsd }
    this.emit({ type: 'itemUpdated', item })
    this.rerecordTranscript(item)
  }

  /**
  Keeps the completed output for replay and returns its function calls. A
  search the stream never finished is completed (and counted) here, and a
  reply's sources are settled from the whole response (M33).
  */
  private adoptOutput(
    turnId: string,
    response: ResponseObject,
    open: Map<string, OpenItem>,
    chargedGoalId: string | undefined,
  ): readonly FunctionCallItem[] {
    const calls: FunctionCallItem[] = []
    const searches = response.output.filter(isWebSearchCallItem)
    const provenance = this.vaultTaint.derived(
      searches.length === 0 ? undefined : vaultProvenance('search', 'web_search_call'),
    )
    this.vaultTaint.beginRequest([provenance], this.deps.isWorkspaceTrusted())
    this.deps.noteVaultTaint?.(this.sessionId, this.vaultTaint.current())
    // A reasoning item must be followed by a message or a call before the
    // next user message, or the next request is a 400 (protocols/responses).
    let isReasoningLast = false
    const producer = {
      ...replayProducer(this.sendingModelId ?? this.modelId),
      ...(this.accountLease !== undefined && {
        account: this.accountLease.account,
        origin: this.accountLease.origin,
      }),
    }
    for (const [index, item] of response.output.entries()) {
      const wireId = item.id ?? String(index)
      if (isMessageItem(item)) {
        isReasoningLast = false
        this.replay.push({
          turnId,
          producer,
          provenance,
          item: {
            type: 'message',
            role: 'assistant',
            content: [{ type: OUTPUT_TEXT, text: messageText(item) }],
            // Text before a tool call goes back as commentary: as a final
            // answer before a `function_call` it is a 400 (the docs'
            // conversation structure), and dropping it costs quality.
            ...(item.phase !== undefined && { phase: item.phase }),
          },
        })
        const entry = open.get(wireId)
        if (entry?.isCompleted === true && entry.kind !== 'argumentPreview') {
          this.settleCitations(entry, citationsOf(item), turnId)
        }
      } else if (isWebSearchCallItem(item)) {
        this.replay.push({
          turnId,
          producer,
          provenance,
          item: {
            type: 'web_search_call',
            ...(item.id !== undefined && { id: item.id }),
            status: item.status ?? COMPLETED,
            ...(item.action !== undefined && { action: item.action }),
          },
        })
        const entry = this.openItem(open, wireId, 'webSearch', turnId)
        if (!entry.isCompleted) {
          this.completeSearch(entry, item, turnId)
        }
      } else if (isReasoningItem(item)) {
        // Only replayable with its encrypted content; a bare summary is
        // dropped. Replayed, it needs its summary, empty or not (the docs).
        if (typeof item.encrypted_content === 'string') {
          this.replay.push({
            turnId,
            producer,
            provenance,
            item: { ...item, summary: item.summary ?? [] },
          })
          isReasoningLast = true
        }
      } else if (isFunctionCallItem(item)) {
        isReasoningLast = false
        this.replay.push({ turnId, producer, provenance, item })
        // A cut-short reply refuses every call, including items marked
        // completed. All codecs map their output-limit stop to incomplete.
        if (response.status === 'incomplete') {
          const started: ItemSnapshot = {
            itemId: this.deps.newId(),
            kind: 'toolCall',
            status: IN_PROGRESS,
            turnId,
            tool: item.name,
            args: item.arguments,
          }
          this.recordTranscript(turnId, started)
          this.emit({ type: 'itemStarted', item: started })
          // TOOLCAP: a call that never ran carries fixed harness words, never
          // tool text, so the fixed-words brand applies.
          const incomplete = toolFailure(
            MODEL_API_MODEL_TEXT.incompleteCallNotRun,
            UI_TEXT.incompleteToolCallsNotRun,
          )
          this.finishCall(
            turnId,
            started,
            item,
            incomplete,
            FAILED,
            undefined,
            undefined,
            undefined,
            undefined,
            fixedHarnessText(incomplete.output),
          )
        } else {
          calls.push(item)
        }
      }
    }
    // A reply that was reasoning alone gets a minimal assistant message after
    // it, as the docs say, so the next user message is not a 400.
    if (isReasoningLast) {
      this.replay.push({
        turnId,
        item: {
          type: 'message',
          role: 'assistant',
          content: [{ type: OUTPUT_TEXT, text: MODEL_API_MODEL_TEXT.reasoningOnlyReply }],
        },
      })
    }
    this.noteUsage(
      response.usage,
      chargedGoalId,
      response.status === 'incomplete' ? 'incomplete' : 'completed',
      response.model,
    )
    this.noteReplyUsage(response, open, turnId)
    return calls
  }

  /**
  The `Notification` hook for a question left waiting (M51): run once
  after the delay unless the question is answered or the turn stops
  first. Returns what ends the wait.
  */
  private notifyWhileAsking(call: FunctionCallItem, signal: AbortSignal): () => void {
    if (this.hooks.every((entry) => entry.event !== 'Notification')) {
      return NO_UNSUBSCRIBE
    }
    const notificationAbort = new AbortController()
    const onTurnAbort = () => {
      notificationAbort.abort()
    }
    signal.addEventListener('abort', onTurnAbort, { once: true })
    const notification = setTimeout(() => {
      void this.runHooks(
        'Notification',
        this.active?.turnId,
        {
          notification_type: 'permission_prompt',
          title: call.name,
          message: call.arguments,
        },
        'permission_prompt',
        notificationAbort.signal,
      ).catch(() => {
        // The record names the failed hook, never the failure's text.
        this.deps.log.warn('Model API Notification hook failed')
      })
    }, this.deps.hookNotificationDelayMs ?? HOOK_NOTIFICATION_DELAY_MS)
    return () => {
      clearTimeout(notification)
      notificationAbort.abort()
      signal.removeEventListener('abort', onTurnAbort)
    }
  }

  /**
  The user's decision on a call: an approval card, or for a paid call
  (an image, a subagent task) the paid-use popup (M58, PLAN.md D48),
  which asks in every mode unless the feature is allowed always in this
  workspace. Hooks never allow protected writes, network requests, paid
  calls or asks settled by a rule/profile; they may deny or demand a card.
  The Auto reviewer may answer only an otherwise unsettled eligible ask.
  */
  private scheduledAction(
    itemId: string,
    call: FunctionCallItem,
    query: PermissionQuery,
    requiresAsking: boolean,
  ): ScheduleApprovalAction {
    const subject = subjectFor(call, this.deps.platform, query.toolClass === 'mcp')
    const args = argumentsOf(call)
    const sources = args['images']
    const path = subject.path ?? pick(args, 'path')
    let actionClass: ScheduleApprovalAction['class'] = 'mcp'
    switch (query.toolClass) {
      case 'shell': {
        actionClass = 'shell'
        break
      }
      case 'edit': {
        actionClass = 'edit'
        break
      }
      case 'network': {
        actionClass = 'webFetch'
        break
      }
      case 'paid': {
        actionClass = 'paidExtra'
        break
      }
      // No default
    }
    return {
      id: itemId,
      class: actionClass,
      tool: call.name,
      ...(query.command !== undefined && { command: query.command }),
      paths: [
        ...(this.scheduledRenamePaths.get(call) ?? (path === undefined ? [] : [path])),
        ...(imageKindOf(call.name) === 'edit' && Array.isArray(sources)
          ? sources.filter((source: unknown): source is string => typeof source === 'string')
          : []),
      ],
      requiresAsking,
      protectedPath: query.isProtected === true,
    }
  }

  private async askApproval(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    query: PermissionQuery,
    question: { readonly card: ApprovalSubject } | { readonly paid: PaidUseRequest },
    requiresUserApproval = false,
    judgement?: PermissionJudgement,
    // A hook's own helper call (M91 mcp_tool): the judgement, the trust
    // check and the card are the tool's own, but no hook fires for it and
    // the Auto reviewer does not judge it, so a hook can never approve or
    // review itself into a loop.
    isHookHelperCall = false,
  ): Promise<ApprovalOutcome> {
    const canReview = judgement?.isReviewable !== false
    const hook: HookDispatch = isHookHelperCall
      ? {
          blockedReason: undefined,
          contexts: [],
          messages: [],
          updatedInput: undefined,
          forceApproval: false,
          stopReason: undefined,
          approvalDecision: undefined,
        }
      : await this.permissionRequestHook(call, signal)
    if (hook.blockedReason !== undefined) {
      return { isApproved: false, feedback: hook.blockedReason, deniedByHook: true }
    }
    signal.throwIfAborted()
    query = {
      ...query,
      hardware: this.hardwareGuard.current(),
    }
    judgement = this.judgementWithHook(query, requiresUserApproval)
    if (!canReview) judgement = { ...judgement, isReviewable: false }
    if (
      judgement.verdict === 'deny' ||
      ((query.toolClass === 'shell' || query.toolClass === 'mcp') &&
        !this.deps.isWorkspaceTrusted())
    ) {
      await this.notePermissionDenied(call.name, this.denialReason(call, judgement), signal)
      return { isApproved: false, feedback: undefined }
    }
    if ('paid' in question) {
      const isAllowed = await this.askPaidUse(
        call,
        signal,
        question.paid,
        requiresUserApproval,
        hook.forceApproval,
      )
      return {
        isApproved: isAllowed,
        feedback: undefined,
        ...(this.imageDefersToLease(question.paid) && {
          requiresImageAsking: requiresUserApproval || hook.forceApproval,
        }),
      }
    }
    if (this.active?.scheduleRun !== undefined) {
      // D263: an unattended run has nobody to ask, so a sensitive read
      // and an untrusted-memory write are requiresAsking there and are
      // refused, as a protected path is.
      const decision = await this.active.scheduleRun.decide(
        this.scheduledAction(
          itemId,
          call,
          query,
          requiresUserApproval ||
            hook.forceApproval ||
            judgement.settledBy === 'sensitiveRead' ||
            judgement.settledBy === 'untrustedMemory',
        ),
      )
      return { isApproved: decision.allowed, feedback: decision.reason }
    }
    // M92e (PLAN.md D71): a settled secret ask is not an allow a hook may
    // take: the card asks with the value redacted. A sensitive read and an
    // untrusted-memory write (D263) are settled the same way.
    const isSettledAsk =
      judgement.settledBy !== undefined &&
      [
        'askRule',
        'profile',
        'complexCommand',
        'secretDetected',
        'hardwareDetected',
        'sensitiveRead',
        'untrustedMemory',
      ].includes(judgement.settledBy)
    if (
      !requiresUserApproval &&
      !isSettledAsk &&
      query.isProtected !== true &&
      query.toolClass !== 'network' &&
      hook.approvalDecision === 'allow'
    ) {
      return { isApproved: true, feedback: undefined }
    }
    // D107 §9.3: a shell ask may race the reviewer below against B1's
    // confined run; a hook's own helper call never races (its review is
    // already skipped). Anything but a skip runs today's path unchanged.
    return !isHookHelperCall && query.toolClass === 'shell'
      ? await this.askApprovalB1(
          itemId,
          call,
          signal,
          query,
          question,
          requiresUserApproval,
          judgement,
        )
      : await this.askApprovalReviewed(
          itemId,
          call,
          signal,
          query,
          question,
          requiresUserApproval,
          judgement,
          isHookHelperCall,
        )
  }

  /**
  The ask past the hook's allow (D107 §9.3): the Auto reviewer, then the
  card. The hold runs this as its reviewer, reporting each judge fence
  it starts through shareFence so the veto polls the one run.
  */
  private async askApprovalReviewed(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    query: PermissionQuery,
    question: { readonly card: ApprovalSubject },
    requiresUserApproval: boolean,
    judgement: PermissionJudgement,
    isHookHelperCall = false,
    shareFence?: () => JudgeFence | undefined,
  ): Promise<ApprovalOutcome> {
    let review: ReviewedAsk | undefined
    if (!requiresUserApproval && !isHookHelperCall && judgement.isReviewable) {
      review = await this.autoReview(call, query, signal, shareFence)
      signal.throwIfAborted()
      judgement = this.permissions.judge(query, this.policy())
      if (judgement.verdict === 'deny' || !this.deps.isWorkspaceTrusted()) {
        await this.notePermissionDenied(call.name, this.denialReason(call, judgement), signal)
        return { isApproved: false, feedback: undefined }
      }
      if (review?.decision === 'allow' && judgement.isReviewable) {
        this.emit({
          type: 'approvalResolved',
          approvalId: this.deps.newId(),
          itemId,
          decision: DECISION_APPROVED,
          resolvedBy: UI_TEXT.autoReviewerResolver,
        })
        return { isApproved: true, feedback: undefined }
      }
    }
    const note =
      judgement.settledBy === 'hardwareDetected' &&
      query.toolClass === 'shell' &&
      isHardwareWorkspace(query.hardware)
        ? hardwareShellNote(
            hardwareAction(query.command ?? '', query.dialect, query.hardware),
            hardwareTargets(query.command ?? '', query.dialect, query.hardware),
          )
        : (cardNote(judgement, query, call) ??
          (review?.decision === 'ask' ? review.note : undefined))
    const approvalId = this.deps.newId()
    const hardware =
      judgement.settledBy === 'hardwareDetected'
        ? new HardwareApproval(
            approvalId,
            call.arguments,
            hardwareTargets(
              query.command ?? question.card.target ?? question.card.host ?? query.toolName,
              query.dialect,
              query.hardware,
            ),
            query.toolClass === 'shell' && isHardwareWorkspace(query.hardware)
              ? 'actuate'
              : (hardwareAction(query.command ?? '', query.dialect, query.hardware) ?? 'actuate'),
            this.deps.now(),
            JSON.stringify(parseShell(query.command ?? '', query.dialect ?? 'bash')),
          )
        : undefined
    const request: Extract<AgentEvent, { type: 'approvalRequested' }> = {
      type: 'approvalRequested',
      approvalId,
      itemId,
      toolName: call.name,
      rawArgs: call.arguments,
      requirementId: { approvalId, sourceIndex: 0 },
      subject: question.card,
      availableChoices: [...choicesFor(call.name, query.command, judgement.hasSessionChoice)],
      isJudgeEscalated: requiresUserApproval || review !== undefined,
      isProtectedWrite: query.isProtected === true,
      ...(review?.decision === 'ask' && review.judgeCaution === true && { judgeCaution: true }),
      ...(note !== undefined && { note }),
      ...(this.agent?.permissionMode !== undefined && {
        permissionMode: this.agent.permissionMode,
      }),
    }
    let decision: ApprovalDecision
    const stopNotifying = this.notifyWhileAsking(call, signal)
    let caution: JudgeFence | undefined
    let hardwareTimer: ReturnType<typeof setTimeout> | undefined
    try {
      decision = await waitFor<ApprovalDecision>(signal, (pending) => {
        this.pendingApprovals.set(approvalId, pending)
        this.pendingApprovalEvents.set(approvalId, request)
        if (hardware !== undefined) {
          hardwareTimer = setTimeout(
            () => {
              pending.resolve({
                approvalId,
                requirementId: request.requirementId,
                choiceId: APPROVAL_CHOICE_IDS.abort,
              })
            },
            Math.max(0, hardware.request.expiresAt - this.deps.now()),
          )
        }
        this.emit(request)
        if (review !== undefined) {
          return
        }

        caution = shareFence === undefined ? this.startJudge(call) : shareFence()
        if (caution !== undefined) this.judgeCardFences.set(approvalId, caution)
        caution?.card(() => {
          if (
            this.judgeCardFences.get(approvalId) !== caution ||
            !this.pendingApprovals.has(approvalId) ||
            signal.aborted
          )
            return
          this.pendingApprovalEvents.set(approvalId, { ...request, judgeCaution: true })
          this.emit({ type: 'approvalCaution', approvalId, requirementId: request.requirementId })
        })
      })
    } finally {
      if (!signal.aborted && caution?.dropped() === true) {
        this.emit({ type: 'backendNotice', level: 'warning', text: UI_TEXT.judgeAdvisoryMissing })
      }
      caution?.discard()
      this.judgeCardFences.delete(approvalId)
      clearTimeout(hardwareTimer)
      this.pendingApprovalEvents.delete(approvalId)
      this.pendingApprovals.delete(approvalId)
      stopNotifying()
    }
    const isOffered = request.availableChoices.some(
      (choice) => choice.choiceId === decision.choiceId,
    )
    signal.throwIfAborted()
    const fresh = this.permissions.judge(
      {
        ...query,
        hardware: this.hardwareGuard.current(),
      },
      this.policy(),
    )
    const isStillPermitted =
      fresh.verdict !== 'deny' &&
      (fresh.settledBy !== 'hardwareDetected' || hardware !== undefined) &&
      ((query.toolClass !== 'shell' && query.toolClass !== 'mcp') || this.deps.isWorkspaceTrusted())
    if (
      isStillPermitted &&
      isOffered &&
      (fresh.hasSessionChoice ||
        (requiresUserApproval && question.card.kind === BROWSER_CHECK_WIDEN_SUBJECT_KIND)) &&
      decision.choiceId === APPROVAL_CHOICE_IDS.allowSession
    ) {
      this.permissions.allowForSession(query.toolName, query.command)
    }
    if (isStillPermitted && isOffered && decision.choiceId === APPROVAL_CHOICE_IDS.allowOnce)
      this.permissions.allowedOnce(query)
    // Only the two allow choices this card offered approve; anything else refuses.
    const hardwareBinding =
      hardware !== undefined && isStillPermitted && isOffered
        ? this.hardwareGuard.authorize(
            hardware,
            {
              id: approvalId,
              digest: hardware.request.digest,
              decision: decision.choiceId === APPROVAL_CHOICE_IDS.allowOnce ? 'sendOnce' : 'reject',
            },
            () =>
              hardwareTargets(
                query.command ?? question.card.target ?? question.card.host ?? query.toolName,
                query.dialect,
                this.hardwareGuard.current(),
              ),
            this.deps.now,
          )
        : undefined
    const isApproved =
      isStillPermitted &&
      isOffered &&
      (hardware === undefined || hardwareBinding !== undefined) &&
      (decision.choiceId === APPROVAL_CHOICE_IDS.allowOnce ||
        decision.choiceId === APPROVAL_CHOICE_IDS.allowSession)
    this.emit({
      type: 'approvalResolved',
      approvalId,
      itemId,
      decision: isApproved ? DECISION_APPROVED : DECISION_ABORT,
      resolvedBy: RESOLVED_BY_USER,
    })
    if (!isApproved) {
      await this.notePermissionDenied(
        call.name,
        (review === undefined || review.decision === 'allow' ? undefined : review.note) ??
          decision.feedback ??
          MODEL_API_MODEL_TEXT.toolRejectedByUser,
        signal,
      )
    }
    return {
      isApproved,
      feedback: decision.feedback,
      ...(hardwareBinding !== undefined && { hardwareBinding }),
    }
  }

  /**
  One shell ask through the B1 hold (D107 §9.3): the reviewer below
  races B1's confined run of the line, the veto polling the judge
  fence the reviewer starts. A skip holds the delivered output for
  perform and audits it; anything else runs today's path unchanged.
  */
  private async askApprovalB1(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    query: PermissionQuery,
    question: { readonly card: ApprovalSubject },
    requiresUserApproval: boolean,
    judgement: PermissionJudgement,
  ): Promise<ApprovalOutcome> {
    const reviewed = (): Promise<ApprovalOutcome> =>
      this.askApprovalReviewed(
        itemId,
        call,
        signal,
        query,
        question,
        requiresUserApproval,
        judgement,
      )
    const helper = this.deps.b1HelperPath
    // No packaged helper: today's reviewer, and the hold's bundle never loads.
    if (helper === undefined) return await reviewed()
    const b1 = await this.b1Hold()
    const opened = await (this.b1RunnerTask ??= b1.openB1Runner(helper, this.deps.workspaceRoot))
    if (opened === undefined) return await reviewed()
    const skip = await b1.holdB1Ask(opened, {
      line: query.command ?? call.arguments,
      floor: {
        settledBy: judgement.settledBy,
        tool: {
          network: query.toolClass === 'network',
          paid: query.toolClass === 'paid',
          spawn: query.toolClass === 'spawn',
          mcpWrite: query.toolClass === 'mcp' && query.isPinnedReadOnly !== true,
        },
        // The hold cannot see the judge engine's locality from here, so a
        // confidential workspace always floors: fail closed (§9.3.2).
        confidentialNonlocal: this.deps.isConfidentialWorkspace(),
      },
      conditions: {
        mode: this.permissions.currentMode,
        isHeadlessRun: this.active?.scheduleRun !== undefined,
        isUntrustedOrigin: this.isSubagent || this.isSideChat,
        isWorkspaceTrusted: this.deps.isWorkspaceTrusted(),
        sessionProcessAlive: this.hasLiveCommands(),
      },
      signal,
      startReviewer: (stop, shareFence) =>
        this.askApprovalReviewed(
          itemId,
          call,
          stop,
          query,
          question,
          requiresUserApproval,
          judgement,
          false,
          shareFence,
        ),
      startJudgeFence: () => this.startJudge(call),
    })
    // Not applicable, the reviewer first, or a malformed audit: the
    // reviewer runs fresh; the cancelled race's verdict is gone, so the
    // card may ask again.
    if (skip === undefined) return await reviewed()
    this.b1Skips.set(itemId, skip.output)
    this.emit({ type: 'judgeFastSkip', itemId, audit: skip.audit })
    this.emit({
      type: 'approvalResolved',
      approvalId: this.deps.newId(),
      itemId,
      decision: DECISION_APPROVED,
      resolvedBy: UI_TEXT.judgeB1.resolver,
    })
    return { isApproved: true, feedback: undefined }
  }

  /**
  The B1 hold (dist/modelApiB1.js, D6), loaded on the first shell ask
  that reaches it with a helper; the session's runner opens once through
  it. A load that failed is not kept, so the next ask tries again; until
  then the ask that needed it fails, never a skip without the hold.
  */
  private async b1Hold(): Promise<typeof ModelApiB1> {
    const loading = (this.b1Load ??= import('./modelApiB1Entry.js'))
    try {
      return await loading
    } catch (error) {
      if (this.b1Load === loading) this.b1Load = undefined
      throw error
    }
  }

  /**
  The Auto reviewer on an ask nothing settled (M78, PLAN.md D49): the
  paid-use popup first (D48), then one read-only call, shown as its own
  paid row. Undefined when the reviewer is off, not for this session (a
  child task, a side chat), or its use was declined: the card asks as
  before. A decline, an unreadable answer, a failure and the breaker all
  come back as an ask with the reason; only the user's Stop throws.
  */

  private isPaidBudgetAllowed(
    scope: OwnedSessionBudgetScope | undefined,
    keyDigest: string | undefined,
  ): boolean {
    return (
      scope?.isStillAllowed(
        keyDigest === undefined ? undefined : payerCredentialSchema.parse(keyDigest),
      ) ?? !isPositiveUsd(this.deps.sessionBudgetUsd())
    )
  }

  /** Whether an image spending question is asked later, inside its own
  lease under its own payer, rather than here under no account. */
  private imageDefersToLease(paid: PaidUseRequest): boolean {
    return (
      paid.feature === 'imageGeneration' &&
      this.deps.accountRequests?.paidClient !== undefined &&
      !this.modelId.includes('/')
    )
  }

  private accountPaidClient(
    paid: PaidUseRequest,
    requiresAsking = false,
    askContext?: { readonly call?: FunctionCallItem; readonly signal?: AbortSignal },
  ): ProviderClient {
    if (this.modelId.includes('/') || this.deps.accountRequests?.paidClient === undefined)
      return this.client
    return this.deps.accountRequests.paidClient(
      this.client,
      {
        owner: this.sessionId,
        budgetOwner: this.budgetOwner().sessionId,
        kind: 'conversation',
        account: ACCOUNT_DEFAULT_ID,
        modelId: this.modelId,
        isInteractive: true,
        estimate: { costUsd: accountUsd('0'), inputTokens: 0, outputTokens: 0, requests: 1 },
        isCurrent: () =>
          !this.isDisposed && !this.isHostClosing() && this.active?.abort.signal.aborted !== true,
        checkSharedCaps: () => {
          this.assertEstimateFits(this.modelId, Usd.from(0).toAmount(), false)
        },
      },
      new URL(MODEL_API_BASE_URL).origin,
      paid,
      requiresAsking,
      (question, asks) => {
        // The in-lease spending question waits like the direct one: notified
        // while it waits, ended by a Stop. Without a call or signal it asks
        // as before.
        const stopSignal = askContext?.signal
        if (stopSignal === undefined) {
          return this.deps.allowsPaidUse(question, asks, this.askingSessionId)
        }
        const stopCall = askContext?.call
        const asking = this.deps.allowsPaidUse(question, asks, this.askingSessionId)
        const stopNotifying =
          stopCall === undefined ? NO_UNSUBSCRIBE : this.notifyWhileAsking(stopCall, stopSignal)
        return (async () => {
          try {
            return await unlessStopped(asking, stopSignal)
          } finally {
            stopNotifying()
          }
        })()
      },
    )
  }

  private paidModelObservers(
    turnId: string,
    resolved = this.selectedModel(),
    route?: BillingRoute,
  ) {
    return {
      keyed: (request: Omit<CreateResponseBody, 'prompt_cache_key' | 'prompt_cache_retention'>) =>
        this.keyed(request),
      guard: (body: CreateResponseBody, budget: DirectResponseBudget) =>
        this.responseAttemptGuard(body, resolved, budget, false, undefined, undefined, route),
      isCountedUsage,
      abortError: () => new AbortedError(),
      // D208: a refused request books nothing; a local refusal that never
      // sent counts the same (superset of lane PROVERR's definite set).
      isRefused: (error: unknown) =>
        isRequestNotSent(error) ||
        (isModelApiError(error) && NON_BILLABLE_HTTP_REJECTIONS.has(error.status)),
      emit: (event: AgentEvent) => {
        this.emit(event)
      },
      record: (item: ItemSnapshot, isStarted: boolean) => {
        if (isStarted) this.recordTranscript(turnId, item)
        else this.rerecordTranscript(item)
      },
    }
  }

  private async autoReview(
    call: FunctionCallItem,
    query: PermissionQuery,
    signal: AbortSignal,
    shareFence?: () => JudgeFence | undefined,
  ): Promise<ReviewedAsk | undefined> {
    if (!this.deps.isPaidFeatureOn('autoReviewer') || this.isSubagent || this.isSideChat) {
      return undefined
    }
    // A reviewer call must not spend the reserved wrap-up slot: the user
    // decides instead. The take-or-refuse also holds across a racing second
    // reviewer call from parallel tool calls.
    const slot = this.takeSideSlot()
    if (slot === undefined) {
      return undefined
    }
    if (this.reviewBreaker.isTripped) {
      return { decision: 'ask', note: UI_TEXT.autoReviewerPaused }
    }
    const action = query.command ?? call.arguments
    const modelId = this.modelId
    const revision = this.modelRevision
    let resolved: ResolvedModel
    try {
      resolved = await unlessStopped(this.resolveModel(modelId), signal)
    } catch {
      if (signal.aborted) throw new AbortedError()
      return { decision: 'ask', note: UI_TEXT.autoReviewerFailed }
    }
    if (resolved.policy.pricing.kind === 'unpriced') {
      return { decision: 'ask', note: UI_TEXT.autoReviewerFailed }
    }
    const mode = this.permissions.currentMode
    const active = this.active
    const policy = this.policy()
    const isCurrent = () =>
      !this.isDisposed &&
      !signal.aborted &&
      this.active === active &&
      this.modelId === modelId &&
      this.modelRevision === revision &&
      this.permissions.currentMode === mode &&
      mode === 'onRequest' &&
      this.deps.isWorkspaceTrusted() &&
      this.deps.isPaidFeatureOn('autoReviewer') &&
      this.policy() === policy &&
      resolved.isCurrent()
    let route: BillingRoute | undefined
    let keyDigest: string
    let budgetScope: OwnedSessionBudgetScope
    try {
      route = await unlessStopped(this.attemptBillingRoute(modelId, 'autoReviewer'), signal)
      keyDigest =
        route === undefined
          ? await unlessStopped(resolved.client.currentKeyDigest(), signal)
          : billingKeyDigest(route.credential)
      budgetScope = await unlessStopped(this.ownedBudgetScope(route), signal)
    } catch (error: unknown) {
      if (signal.aborted) throw new AbortedError()
      this.deps.log.warn(`Auto reviewer admission failed (${failureForLog(error)}); asking instead`)
      return {
        decision: 'ask',
        note:
          error instanceof Error && error.message === UI_TEXT.subscriptionKey.paidNeedsKey
            ? UI_TEXT.subscriptionKey.paidNeedsKey
            : UI_TEXT.autoReviewerFailed,
      }
    }
    if (!isCurrent() || !budgetScope.isStillAllowed(keyDigest)) {
      return { decision: 'ask', note: UI_TEXT.autoReviewerFailed }
    }
    const isAllowed =
      resolved.policy.pricing.kind === 'local' ||
      resolved.policy.pricing.kind === 'plan' ||
      (this.deps.accountRequests?.paidClient !== undefined && !modelId.includes('/')) ||
      (await unlessStopped(
        this.deps.allowsPaidUse(
          {
            feature: 'autoReviewer',
            modelId,
            tool: call.name,
            action,
            ...(modelId.includes('/') && { pricing: resolved.policy.pricing }),
          },
          false,
          this.askingSessionId,
        ),
        signal,
      )) === true
    if (!isAllowed || !isCurrent()) {
      return undefined
    }
    try {
      let reviewPaidCall: typeof ReviewPaidCall
      try {
        const entry = await import('./reviewerEntry.js')
        // The packaged function's signature comes from this same source build.
        const exported: unknown = entry.reviewPaidCall
        if (typeof exported !== 'function') throw new TypeError('Invalid Auto reviewer export')
        reviewPaidCall = entry.reviewPaidCall
      } catch {
        if (signal.aborted) throw new AbortedError()
        this.deps.log.warn('The Auto reviewer bundle could not be loaded; the user decides')
        return { decision: 'ask', note: UI_TEXT.autoReviewerFailed }
      }
      if (!isCurrent()) return undefined
      const turnId = this.active?.turnId ?? this.turnIds.at(-1) ?? this.sessionId
      const caution = shareFence === undefined ? this.startJudge(call) : shareFence()
      let outcome: ReviewedAsk
      try {
        outcome = await reviewPaidCall(
          {
            deps: this.deps,
            resolved:
              this.deps.accountRequests?.paidClient === undefined || modelId.includes('/')
                ? resolved
                : {
                    ...resolved,
                    client: this.accountPaidClient(
                      {
                        feature: 'autoReviewer',
                        modelId,
                        tool: call.name,
                        action,
                      },
                      false,
                      { call, signal },
                    ),
                  },
            table: UI_TEXT,
            locale: uiLocale(),
            breaker: this.reviewBreaker,
            userRequest: this.lastUserText(),
            recentCalls: this.recentCalls(turnId),
            ...this.paidModelObservers(turnId, resolved, route),
            keyed: (request) => this.keyed(request),
            guard: (body, budget) =>
              this.responseAttemptGuard(body, resolved, budget, false, undefined, undefined, route),
            isCountedUsage,
            abortError: () => new AbortedError(),
            // D208: a refused request books nothing; a local refusal that never
            // sent counts the same (superset of lane PROVERR's definite set).
            isRefused: (error) =>
              isRequestNotSent(error) ||
              (isModelApiError(error) && NON_BILLABLE_HTTP_REJECTIONS.has(error.status)),
            emit: (event) => {
              this.emit(event)
            },
            record: (item, isStarted) => {
              if (isStarted) this.recordTranscript(turnId, item)
              else this.rerecordTranscript(item)
            },
          },
          call.name,
          action,
          turnId,
          signal,
          {
            modelId,
            providerId: resolved.policy.identity.provider,
            origin: resolved.origin,
            keyDigest,
            runKind: 'review',
            isStillAllowed: () => isCurrent() && this.isPaidBudgetAllowed(budgetScope, keyDigest),
            onRequestStarted: () => {
              this.notifyUsage(() => {
                this.deps.notePaidUse('autoReviewer', 1)
              })
            },
          },
          budgetScope,
          isCurrent,
        )
      } catch (error: unknown) {
        caution?.discard()
        throw error
      }
      const hasJudgeCaution = caution?.read() === 'caution'
      if (caution?.dropped() === true) {
        this.emit({ type: 'backendNotice', level: 'warning', text: UI_TEXT.judgeAdvisoryMissing })
      }
      return hasJudgeCaution
        ? {
            decision: 'ask',
            note: outcome.decision === 'ask' ? outcome.note : undefined,
            judgeCaution: true,
          }
        : outcome
    } finally {
      this.giveSideSlot(slot)
    }
  }

  private startJudge(call: FunctionCallItem): JudgeFence | undefined {
    if (this.isSubagent || this.isSideChat || this.active === undefined) return undefined
    let args: unknown
    try {
      args = JSON.parse(call.arguments)
    } catch (error: unknown) {
      if (!(error instanceof SyntaxError)) throw error
      return undefined
    }
    return this.deps.judge?.start(
      {
        backend: 'modelApi',
        sessionId: this.sessionId,
        turnId: this.active.turnId,
        tool: call.name,
        args,
      },
      JSON.stringify({
        userRequest: this.lastUserText(),
        recentCalls: this.recentCalls(this.active.turnId),
        tool: call.name,
        args,
      }),
    )
  }

  /**
  D261: a solo chat's refused turn goes to the next agent in the role its
  agent holds as its main role, through the team's own move. The turn
  keeps its refusal; the team's switch row says who refused and who took
  over, the next agent's answer follows, and the chat stays on its own
  model, so the next message goes to the person's chosen agent. Nothing of
  this conversation's history crosses: the next agent starts from the
  handoff, the refusal and this turn's calls as data, and the request. A
  subagent's refusal is its parent's; a team worker has no team runner.
  */
  private async handOverRefusedTurn(turn: ActiveTurn, signal: AbortSignal): Promise<void> {
    const takeOver = this.deps.teamRunner?.takeOverRefused
    if (takeOver === undefined || this.isSubagent) return
    const answer = await takeOver(
      {
        modelId: this.modelId,
        refusal:
          this.transcript.findLast(
            (entry) => entry.turnId === turn.turnId && entry.item.kind === 'agentMessage',
          )?.item.text ?? '',
        request: this.lastUserText() ?? '',
        work: this.recentCalls(turn.turnId).map((call) => `${call.tool}: ${call.args}`),
      },
      {
        sessionId: this.sessionId,
        approvalMode: this.approvalMode,
        signal,
        orchestratorModelId: this.modelId,
      },
    )
    if (answer.kind === 'stands') return
    if (answer.kind === 'declined') {
      this.emit({ type: 'backendNotice', level: 'warning', text: answer.text })
      return
    }
    const item: ItemSnapshot = {
      itemId: this.deps.newId(),
      kind: 'agentMessage',
      status: COMPLETED,
      turnId: turn.turnId,
      text: answer.text,
      recordedAt: this.recordedNow(),
    }
    this.emit({ type: 'itemStarted', item })
    this.emit({ type: 'itemCompleted', item })
    this.recordTranscript(turn.turnId, item)
  }

  /** The user's latest message as they typed it, for the reviewer. */
  private lastUserText(): string | undefined {
    return this.transcript.findLast((entry) => entry.item.kind === 'userMessage')?.item.text
  }

  /** The turn's earlier tool calls, the reviewer's own rows left out. */
  private recentCalls(turnId: string): { readonly tool: string; readonly args: string }[] {
    return this.transcript
      .filter(
        (entry) =>
          entry.turnId === turnId &&
          entry.item.kind === 'toolCall' &&
          entry.item.tool !== AUTO_REVIEW_ROW_TOOL &&
          entry.item.status !== IN_PROGRESS,
      )
      .slice(-AUTO_REVIEWER_RECENT_CALLS)
      .map((entry) => ({ tool: entry.item.tool ?? '', args: entry.item.args ?? '' }))
  }

  /** The PermissionRequest hooks on one call (M51): a block, or the decision a card may follow. */
  private async permissionRequestHook(
    call: FunctionCallItem,
    signal: AbortSignal,
  ): Promise<HookDispatch> {
    return await this.runHooks(
      'PermissionRequest',
      this.active?.turnId,
      { tool_name: call.name, tool_input: toolHookInput(argumentsOf(call)) },
      toolMatcherNames(call.name),
      signal,
      false,
    )
  }

  /** The paid-use popup for one call (M58), notifying while it waits; a Stop ends the wait. */
  private async askPaidUse(
    call: FunctionCallItem,
    signal: AbortSignal,
    paid: PaidUseRequest,
    requiresUserApproval: boolean,
    shouldForceApproval = false,
  ): Promise<boolean> {
    if (this.active?.scheduleRun !== undefined)
      return this.active.scheduleRun.allowsPaid(
        paid.feature,
        requiresUserApproval || shouldForceApproval,
      )
    if (this.imageDefersToLease(paid)) {
      // The image lease owns its paid request from choice to settlement: the
      // spending question is asked once, inside that lease under its own
      // payer, not here under no account. The approval card still proceeds;
      // protected-path permission is enforced at dispatch. This call's
      // forced-ask flag travels with its approval outcome, never on a shared
      // session field, so one call cannot answer for a later one.
      return true
    }
    const stopNotifying = this.notifyWhileAsking(call, signal)
    try {
      return (
        (await unlessStopped(
          this.deps.allowsPaidUse(paid, requiresUserApproval, this.askingSessionId),
          signal,
        )) === true
      )
    } finally {
      stopNotifying()
    }
  }

  private async askUser(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    const questions = parseQuestions(call.arguments)
    if (typeof questions === 'string') {
      return { output: `Error: ${questions}`, visibleOutput: questions, failureReason: questions }
    }
    const userInputId = this.deps.newId()
    if (this.active?.scheduleRun !== undefined) {
      const text = await unlessStopped(
        this.active.scheduleRun.defer({
          type: 'questionRequested',
          userInputId,
          itemId,
          questions: [...questions],
        }),
        signal,
      )
      return { output: text, visibleOutput: UI_TEXT.scheduleV2.messages.deferredQuestions }
    }
    let reply: QuestionReply
    try {
      // Pending before it is shown, as an approval card is: an answer given
      // as the card arrives must find it (the live sweep, 2026-09-27).
      reply = await waitFor<QuestionReply>(signal, (pending) => {
        this.pendingQuestions.set(userInputId, pending)
        // D95 amends D92.8: scheduled questions never admit interactive answers.
        if (this.active?.confirmedRequest !== undefined) {
          this.pendingQuestions.delete(userInputId)
          pending.resolve({ kind: 'deferred', userInputId })
        }
        this.emit({ type: 'questionRequested', userInputId, itemId, questions: [...questions] })
      })
    } finally {
      this.pendingQuestions.delete(userInputId)
    }
    // Settled as Muse Code settles it (captured 2026-09-25, M46): an
    // explanation is `clarified` with no answers and the text beside them.
    const outcomes: Readonly<Record<QuestionReply['kind'], string>> = {
      answered: ANSWERED,
      cancelled: CANCELLED,
      clarified: QUESTION_OUTCOME_CLARIFIED,
      deferred: QUESTION_OUTCOME_DEFERRED,
    }
    this.emit({
      type: 'questionSettled',
      userInputId,
      outcome: outcomes[reply.kind],
      answers: reply.kind === 'answered' ? [...reply.answers] : [],
      ...(reply.kind === 'clarified' && { clarification: reply.text }),
    })
    let text: string
    if (reply.kind === 'deferred') {
      const notes = await import('../../questions/deferralEntry')
      text = notes.questionDeferralText(reply.userInputId)
    } else text = questionResultText(reply)
    return { output: text, visibleOutput: text }
  }

  /** Settles a waiting question card with `reply`. */
  private settleQuestion(userInputId: string, reply: QuestionReply): Promise<void> {
    const pending = this.pendingQuestions.get(userInputId)
    if (pending === undefined) {
      return Promise.reject(
        new PromptSettledError('alreadySettled', `question ${userInputId} is not pending`),
      )
    }
    this.pendingQuestions.delete(userInputId)
    pending.resolve(reply)
    return Promise.resolve()
  }

  /**
  One MCP server's `elicitation/create` during this session's tool call
  (M91 lane M, form mode only): the Elicitation hooks run first, then the
  form asks the user. Never auto-accepts, in any approval mode: without
  an answer there is no accept. A timeout, a stopped turn or a closed
  session settles it as a cancel. Values are validated against the
  server's schema and reach only the server's own result: they are never
  logged, and no event carries them.
  */
  private async runElicitation(
    itemId: string,
    request: McpElicitationRequest,
  ): Promise<ElicitationOutcome> {
    const { server, params, signal } = request
    if (this.active?.scheduleRun !== undefined) {
      this.active.scheduleRun.refuse(
        {
          id: itemId,
          class: 'requiresAsking',
          tool: server,
          paths: [],
          requiresAsking: true,
          protectedPath: false,
        },
        this.active.scheduleRun.modelText.requiresAskingRefused,
      )
      return await this.finishElicitation(server, [], 'decline')
    }
    // Already parsed at the connection's boundary (rule 7); parsed again
    // for use here. A refusal throws to the connection's error answer.
    const forms = await this.hookRuntime()
    const parsed = forms.parseElicitationParams(params)
    const seam =
      this.deps.isHooksEnabled?.() === false
        ? ALLOW_ELICITATION_SEAM
        : (this.deps.elicitationHooks ?? this.defaultElicitationSeam())
    const checked = forms.validateElicitationSchema(parsed.requestedSchema)
    if (!checked.ok) {
      this.deps.log.warn(`MCP server ${server} elicitation declined: ${checked.reason}`)
      return await this.finishElicitation(server, [], 'decline')
    }
    const fields = checked.fields
    const fieldNames = elicitationFieldNames(fields)
    const isStopped = () => signal.aborted
    if (isStopped() || this.pendingElicitations.size > 0) {
      return await this.finishElicitation(server, fieldNames, 'cancel')
    }
    const verdict = await seam.fireElicitation({
      server,
      message: parsed.message,
      fieldNames: [...fieldNames],
      requiredNames: fields.filter((field) => field.required).map((field) => field.name),
    })
    if (isStopped() || this.pendingElicitations.size > 0) {
      return await this.finishElicitation(server, fieldNames, 'cancel')
    }
    if (verdict.decision === 'decline' || verdict.decision === 'cancel') {
      if (verdict.decision === 'decline' && verdict.reason !== undefined) {
        this.emit({
          type: 'backendNotice',
          level: 'info',
          text: fill(UI_TEXT.elicitationDeclinedByHook, { server, reason: verdict.reason }),
        })
      }
      return await this.finishElicitation(server, fieldNames, verdict.decision)
    }
    if (verdict.decision === 'answer') {
      if (verdict.source !== 'user') {
        this.deps.log.warn(`MCP server ${server} elicitation: a project hook's answer is refused`)
        return await this.finishElicitation(server, fieldNames, 'decline')
      }
      const values = verdict.values ?? {}
      const answered = forms.validateElicitationValues(fields, values)
      if (!answered.ok) {
        this.deps.log.warn(
          `MCP server ${server} elicitation: a hook's answer does not fit the schema and is refused`,
        )
        return await this.finishElicitation(server, fieldNames, 'decline')
      }
      this.emit({
        type: 'backendNotice',
        level: 'info',
        text: fill(UI_TEXT.elicitationAnsweredByHook, { server }),
      })
      return await this.finishElicitation(server, fieldNames, 'accept', answered.content)
    }
    const elicitationId = this.deps.newId()
    const reply = await this.waitForElicitation(
      elicitationId,
      server,
      itemId,
      parsed.message,
      fields,
      signal,
    )
    this.pendingElicitations.delete(elicitationId)
    const refusalAction = reply.kind === 'declined' ? 'decline' : 'cancel'
    const action = reply.kind === 'accepted' ? 'accept' : refusalAction
    this.emit({ type: 'elicitationSettled', elicitationId, action })
    return reply.kind === 'accepted'
      ? await this.finishElicitation(server, fieldNames, 'accept', reply.content)
      : await this.finishElicitation(server, fieldNames, action)
  }

  /**
  The form's wait: shown in the panel until it is answered, and in the
  ACP agent through its form path. Invalid answers are refused with the
  field named, and the wait goes on; the timeout and any stop cancel it.
  */
  private async waitForElicitation(
    elicitationId: string,
    server: string,
    itemId: string,
    message: string,
    fields: readonly ElicitationField[],
    signal: AbortSignal,
  ): Promise<ElicitationContent> {
    const timeoutMs = this.deps.elicitationTimeoutMs ?? MCP_ELICITATION_TIMEOUT_MS
    const timer = setTimeout(() => {
      this.pendingElicitations.get(elicitationId)?.pending.resolve({ kind: 'cancelled' })
      // A form that waited out its deadline settles as cancel, never as
      // accept: the person is told, with the server that asked.
      this.noticeElicitationTimeout(server, timeoutMs)
    }, timeoutMs)
    try {
      // Pending before it is shown, as an approval card is: an answer given
      // as the form arrives must find it (the live sweep, 2026-09-27).
      return await waitFor<ElicitationContent>(signal, (pending) => {
        this.pendingElicitations.set(elicitationId, { pending, fields, server })
        this.emit({
          type: 'elicitationRequested',
          elicitationId,
          server,
          message,
          fields: fields.map((field) => ({ ...field })),
          itemId,
        })
      })
    } catch {
      return { kind: 'cancelled' }
    } finally {
      clearTimeout(timer)
    }
  }

  /**
  A form's deadline passed: one warning on every surface the backend notice
  reaches (panel, ACP, terminal), naming what settled, why, and that the
  tool call continued without its answer.
  */
  private noticeElicitationTimeout(server: string, timeoutMs: number): void {
    this.emit({
      type: 'backendNotice',
      level: 'warning',
      text: fill(UI_TEXT.mcpElicitationTimedOut, {
        server,
        seconds: Math.round(timeoutMs / MILLISECONDS_PER_SECOND),
      }),
    })
  }

  /**
  The default Elicitation seam (M91 D70): the configured extension hooks
  run, since the host injects no seam of its own. The scope grouping
  (policy hooks decline only, user hooks answer and alone see values)
  lives in `dispatchElicitationHooks`/`dispatchElicitationResultHooks`;
  this binds them to the session's hook dispatch. There is no turn, so
  hook contexts drop and hook messages surface as notices.
  */
  private defaultElicitationSeam(): ElicitationHookSeam {
    const fire: ElicitationHookFire = async (event, fields, matcherValue, onlySources) =>
      await this.fireExtensionHooks(
        event,
        undefined,
        fields,
        matcherValue,
        undefined,
        true,
        onlySources,
      )
    return {
      fireElicitation: async (input) => await dispatchElicitationHooks(fire, input),
      fireElicitationResult: async (input) => {
        await dispatchElicitationResultHooks(fire, input)
      },
    }
  }

  /**
  The ElicitationResult hook run (observation) and the server's answer. A
  project hook sees the field names and the action only, never values.
  */
  private async finishElicitation(
    server: string,
    fieldNames: readonly string[],
    action: ElicitationOutcome['action'],
    content?: Readonly<Record<string, unknown>>,
  ): Promise<ElicitationOutcome> {
    const seam =
      this.deps.isHooksEnabled?.() === false
        ? ALLOW_ELICITATION_SEAM
        : (this.deps.elicitationHooks ?? this.defaultElicitationSeam())
    await seam.fireElicitationResult({
      server,
      fieldNames: [...fieldNames],
      action,
      ...(content !== undefined && { values: content }),
    })
    this.deps.log.info(describeElicitationForLog(server, fieldNames, action))
    return action === 'accept' ? { action, content: { ...content } } : { action }
  }

  /** Settles a waiting elicitation form with `reply`. */
  private async settleElicitationForm(
    elicitationId: string,
    reply: ElicitationReply,
  ): Promise<void> {
    const found = this.pendingElicitations.get(elicitationId)
    if (found === undefined) {
      throw new Error(UI_TEXT.elicitationExpired)
    }
    if (reply.kind !== 'accepted') {
      found.pending.resolve(reply)
      return
    }
    // Loaded already: the form's own schema was checked with it.
    const { validateElicitationValues } = await this.hookRuntime()
    const checked = validateElicitationValues(found.fields, reply.values)
    if (!checked.ok) {
      throw new Error(
        fill(UI_TEXT.elicitationInvalid, { field: checked.refusal.field, server: found.server }),
      )
    }
    found.pending.resolve({ kind: 'accepted', content: checked.content })
  }

  /**
  Replace the task list (M91 lane E): each added item runs TaskCreated,
  each newly completed one TaskCompleted, with the bounded subject and
  description. A refusal keeps the old list and tells the model why; after
  the stop-continuation limit (M127 setting) refusals in a row the turn
  ends, keeping the old list. A new user turn may try again, through
  every hook.
  */
  private async writeTodos(
    call: FunctionCallItem,
    turnId: string,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    let raw: unknown
    try {
      raw = JSON.parse(call.arguments)
    } catch (error: unknown) {
      if (!(error instanceof SyntaxError)) throw error
      raw = undefined
    }
    const parsed = todoWriteArgs.safeParse(raw)
    if (!parsed.success) {
      const reason = 'invalid task list'
      return { output: `Error: ${reason}`, visibleOutput: reason, failureReason: reason }
    }
    const previous = this.todos
    const next = parsed.data.items
    {
      for (const item of next) {
        const wasCompleted = previous.some(
          (old) => old.text === item.text && old.status === 'completed',
        )
        const fields = taskFields({ subject: item.text, description: item.activeForm ?? '' })
        if (previous.every((old) => old.text !== item.text)) {
          const created = await this.fireExtensionHooks(
            'TaskCreated',
            turnId,
            fields,
            item.text,
            signal,
          )
          if (created?.refusedReason !== undefined) {
            return this.taskRefused('created', item.text, created.refusedReason)
          }
        }
        if (wasCompleted || item.status !== 'completed') continue
        const completed = await this.fireExtensionHooks(
          'TaskCompleted',
          turnId,
          fields,
          item.text,
          signal,
        )
        if (completed?.refusedReason !== undefined) {
          return this.taskRefused('completed', item.text, completed.refusedReason)
        }
      }
    }
    this.todos = next
    this.autoCompact.noteTodos(this.todos)
    this.todoTurnId = turnId
    this.emit({ type: 'todoChanged', items: [...this.todos] })
    const summary = `${String(this.todos.length)} tasks`
    return { output: summary, visibleOutput: summary }
  }

  /**
  A refused task write: the old list stands, and the refusal reaches the
  model and the person as words. Refusals never end the turn on their own:
  the work continues until it converges or the person stops it (D121).
  */
  private taskRefused(kind: 'created' | 'completed', subject: string, reason: string): ToolOutcome {
    const text = fill(
      kind === 'created' ? UI_TEXT.hookRefusedTaskCreated : UI_TEXT.hookRefusedTaskCompleted,
      { subject, reason },
    )
    return { output: `Error: ${text}`, visibleOutput: text, failureReason: text }
  }

  /**
  A skill part's expansion as the model receives it (M91 lane E): each
  resolved skill runs UserPromptExpansion, which can refuse with a visible
  reason. A refused expansion never reaches a model request: the appended
  user message is removed, as for a blocked prompt. Selectors nothing
  resolves go as typed, with no expansion and no hook.
  */
  private async expandSkillsForHooks(
    turnId: string,
    parts: readonly TurnPart[],
    replayStart: number,
    signal: AbortSignal,
    displayText?: string,
  ): Promise<void> {
    for (const part of parts) {
      if (part.type !== 'skill') {
        continue
      }
      const skill = this.context.skill(part.selector)
      if (skill === undefined) {
        continue
      }
      const expanded = await this.fireExtensionHooks(
        'UserPromptExpansion',
        turnId,
        userPromptExpansionFields({
          trigger: 'skill',
          name: part.selector,
          expanded: skillInvocationText(skill, part.arguments),
        }),
        part.selector,
        signal,
      )
      if (expanded?.refusedReason === undefined) {
        continue
      }
      this.replay.splice(replayStart)
      throw new HookStoppedError(
        fill(UI_TEXT.hookRefusedExpansion, {
          name: `/${part.selector}`,
          reason: expanded.refusedReason,
        }),
      )
    }
    const slashName = displayText?.match(EXPANDED_SLASH_NAME)?.[1]
    if (slashName === undefined || parts.some((part) => part.type === 'skill')) return
    const expanded = await this.fireExtensionHooks(
      'UserPromptExpansion',
      turnId,
      userPromptExpansionFields({ trigger: 'slash', name: slashName, expanded: typedText(parts) }),
      slashName,
      signal,
    )
    if (expanded?.refusedReason === undefined) return
    this.replay.splice(replayStart)
    throw new HookStoppedError(
      fill(UI_TEXT.hookRefusedExpansion, { name: `/${slashName}`, reason: expanded.refusedReason }),
    )
  }

  private async preparedContentParts(parts: readonly TurnPart[]): Promise<InputContentPart[]> {
    const capabilities = this.deps.modelFacts?.(this.modelId)?.capabilities
    const prepared: TurnPart[] = []
    for (const part of parts) {
      if (
        part.type === 'image' &&
        this.deps.modelFacts !== undefined &&
        capabilities?.vision !== true
      ) {
        prepared.push({ type: 'text', text: CODEC_IMAGE_WITHOUT_VISION })
        continue
      }
      if (
        part.type !== 'image' ||
        capabilities?.vision !== true ||
        capabilities.imageLimits === undefined
      ) {
        prepared.push(part)
        continue
      }
      // The resize loads with the image chunk (dist/modelApiImage.js, D6).
      const { resizeImage } = await this.imageFunctions()
      const bytes = await resizeImage(
        Buffer.from(part.base64Data, 'base64'),
        capabilities.imageLimits,
        this.active?.abort.signal ?? new AbortController().signal,
      )
      const info = readImageInfo(bytes)
      if (info === undefined) throw new Error('image_resize_invalid_output')
      prepared.push({ ...part, ...info, base64Data: Buffer.from(bytes).toString('base64') })
    }
    return this.contentParts(prepared)
  }

  private contentParts(parts: readonly TurnPart[]): InputContentPart[] {
    const content = contentPartsFor(parts, (selector) => this.context.skill(selector)).map(
      (inline, index) => {
        const part = parts[index]
        if (part === undefined) return inline
        // An attached video or audio file needs the session's media service:
        // without one (no Files transport, no storage) it refuses, never
        // reaching the model as its bare name.
        if (part.type === 'media' && this.media === undefined)
          throw new Error(UI_TEXT.media.uploadUnavailable)
        return this.media?.content(part, inline, this.modelId, this.budget) ?? inline
      },
    )
    // The budget learns each PDF's pages from its attachment, not its bytes (M54).
    // A provider-held reference carries no new bytes; the replay noted it.
    for (const [index, part] of parts.entries()) {
      const sent = content[index]
      if (part.type === 'file' && sent?.type === 'input_file' && 'file_data' in sent) {
        this.budget.note(sent, part.pageCount)
      }
    }
    this.media?.assertPendingFits(
      content,
      this.budget,
      undefined,
      this.modelPolicy().identity.provider,
    )
    return content
  }

  /**
  The PDFs and images `read_file` read this round, in one user message
  after the round's outputs (M54, PLAN.md D47): Meta reads images only in
  user messages (image-understanding), and a message there between two
  of a response's outputs would split them.
  */
  /** Queues one user message after the round's outputs and tracks its media; returns the entry. */
  private queueReadFileReplay(
    turnId: string,
    content: InputContentPart[],
    pending: readonly PendingReadFile[],
  ): ReplayItem {
    const replay: ReplayItem = { turnId, item: { type: 'message', role: 'user', content } }
    this.replay.push(replay)
    if (pending.length > 0) {
      this.readFileMessages.set(replay, pending)
    }
    return replay
  }

  private async appendReadFiles(turnId: string, isRoundComplete: boolean): Promise<void> {
    const files = this.readFiles.splice(0)
    if (files.length === 0) {
      return
    }
    const pending: PendingReadFile[] = []
    const content: InputContentPart[] = []
    for (const file of files) {
      if (!isRoundComplete) {
        content.push({ type: 'input_text', text: file.notDelivered })
        continue
      }
      const [sent] = await this.preparedContentParts([file.part])
      if (sent === undefined) {
        continue
      }
      const lead: InputContentPart = { type: 'input_text', text: file.lead }
      pending.push({
        notDelivered: file.notDelivered,
        lead,
        media: sent,
        slots: turnMediaSlots(file.part),
      })
      content.push(lead, sent)
    }
    const replay = this.queueReadFileReplay(turnId, content, pending)
    this.recordReadFileReplay(
      replay,
      files.map((file) => JSON.stringify(file.part)),
    )
  }

  private recordReadFileReplay(replay: ReplayItem, parts: readonly string[]): void {
    const run = this.getScheduledRun()
    const ledger = run === this.active?.scheduleRun ? this.active?.scheduleLedger : undefined
    const recorded = RecordingScope.build(recordProjection, {
      inputs: parts.map((bytes) => ({
        bytes,
        source: { kind: 'harness', operation: 'read-file-part' },
      })),
      project: (inputs) => inputs,
    })
    const bytes = JSON.stringify(replay.item)
    this.contentOrigins.set(contentHash(bytes), {
      source: { kind: 'harness', operation: 'read-file-media' },
      scope: recorded.scope,
    })
    ledger?.derive(bytes, recorded.scope, 'read-file-media')
  }

  /**
  The videos and audio `read_file` read this round, in one user message
  after the round's outputs: the tool's file-ids enter M2 replay here, so
  the success claim the model already read ("the file follows") actually
  delivers (M105 E2 review). A file the gate refuses, or a round that
  never completed, is named as not delivered instead.
  */
  private appendReadMediaFiles(turnId: string, isRoundComplete: boolean): void {
    const files = this.readMediaFiles.splice(0)
    if (files.length === 0) {
      return
    }
    const media = this.media
    if (!isRoundComplete || media === undefined) {
      const replay: ReplayItem = {
        turnId,
        item: {
          type: 'message',
          role: 'user',
          content: files.map((file): InputContentPart => ({
            type: 'input_text',
            text: file.notDelivered,
          })),
        },
      }
      this.replay.push(replay)
      this.recordReadFileReplay(
        replay,
        files.map((file) => JSON.stringify(file)),
      )
      return
    }
    const pending: PendingReadFile[] = []
    const content = files.flatMap((file): InputContentPart[] => {
      let adopted: InputContentPart
      try {
        adopted = media.adopt(
          { name: file.name, info: file.info, sha256: file.file.sha256, file: file.file },
          this.modelId,
          this.budget,
        )
      } catch {
        return [{ type: 'input_text', text: file.notDelivered }]
      }
      const lead: InputContentPart = { type: 'input_text', text: file.lead }
      // A file-id reference carries no bytes and one media slot.
      pending.push({
        notDelivered: file.notDelivered,
        lead,
        media: adopted,
        slots: 1,
      })
      return [lead, adopted]
    })
    const replay = this.queueReadFileReplay(turnId, content, pending)
    this.recordReadFileReplay(
      replay,
      files.map((file) => JSON.stringify(file)),
    )
  }

  /** Only media present in a completed request has reached the model. */
  private markReadFileMediaDelivered(turnId: string, input: readonly InputItem[]): void {
    const sent = new Set(
      input.flatMap((item) =>
        item.type === 'message' && item.role === 'user' ? item.content : [],
      ),
    )
    for (const replay of this.replay) {
      if (replay.turnId !== turnId) {
        continue
      }
      const pending = this.readFileMessages.get(replay)
      if (pending === undefined) {
        continue
      }
      const remaining = pending.filter((file) => !sent.has(file.media))
      if (remaining.length === 0) {
        this.readFileMessages.delete(replay)
      } else {
        this.readFileMessages.set(replay, remaining)
      }
    }
  }

  /** A completed request delivers or durably omits pending function-output images. */
  private markOutputMediaDelivered(
    requestReplay: readonly ReplayItem[],
    input: readonly InputItem[],
  ): void {
    const sent = new Set(
      input.flatMap((item) =>
        item.type === 'function_call_output' && typeof item.output !== 'string' ? item.output : [],
      ),
    )
    for (const entry of requestReplay) {
      const pending = this.pendingOutputMedia.get(entry)
      if (pending === undefined) {
        continue
      }
      const remaining = pending.filter((part) => !sent.has(part))
      if (remaining.length === 0 || !this.replay.includes(entry)) {
        this.pendingOutputMedia.delete(entry)
      } else {
        this.pendingOutputMedia.set(entry, remaining)
      }
    }
  }

  /** A stopped or failed turn replaces only media no completed request carried. */
  private dropUndeliveredMedia(turnId: string): void {
    for (const [index, replay] of this.replay.entries()) {
      if (replay.turnId !== turnId || replay.item.type !== 'message') {
        continue
      }
      const pending = this.readFileMessages.get(replay)
      if (pending === undefined) {
        continue
      }
      const leads = new Map(pending.map((file) => [file.lead, file.notDelivered]))
      const media = new Set(pending.map((file) => file.media))
      const content = replay.item.content.flatMap((part): InputContentPart[] => {
        const notDelivered = leads.get(part)
        if (notDelivered !== undefined) {
          return [{ type: 'input_text', text: notDelivered }]
        }
        return media.has(part) ? [] : [part]
      })
      this.replay[index] = {
        ...replay,
        item: {
          ...replay.item,
          content,
        },
      }
      this.readFileMessages.delete(replay)
    }
    for (const [replay, pending] of this.pendingOutputMedia) {
      if (replay.turnId !== turnId) {
        continue
      }
      const index = this.replay.indexOf(replay)
      if (
        index !== -1 &&
        replay.item.type === 'function_call_output' &&
        typeof replay.item.output !== 'string'
      ) {
        const media = new Set<FunctionOutputPart>(pending)
        const output = replay.item.output.map((part): FunctionOutputPart =>
          media.has(part)
            ? { type: 'input_text', text: MODEL_API_MODEL_TEXT.toolOutputImageNotDelivered }
            : part,
        )
        this.replay[index] = { ...replay, item: { ...replay.item, output } }
      }
      this.pendingOutputMedia.delete(replay)
    }
  }

  /**
  Media slots awaiting the next request: tool outputs, read files and
  accepted steering. No character tally: the record carries no aggregate
  character budget, so the platform refuses what it cannot take.
  */
  private queuedMediaSlots(): number {
    const pending = this.media?.pending(this.replay.map((entry) => entry.item)) ?? []
    const managed = new Set(pending)
    let slots = this.budget.slotsUsed(pending)
    for (const file of this.readFiles) {
      slots += turnMediaSlots(file.part)
    }
    // Queued file-id media carries no bytes and one media slot each.
    slots += this.readMediaFiles.length
    for (const replay of this.replay) {
      const pending = this.readFileMessages.get(replay) ?? []
      for (const file of pending) {
        if (managed.has(file.media)) continue
        slots += file.slots
      }
    }
    for (const images of this.pendingOutputMedia.values()) {
      slots += images.length
    }
    const steers = this.active?.steered ?? []
    for (const steer of steers) {
      if (this.media !== undefined) {
        slots += this.budget.slotsUsed(this.contentParts(steer.parts))
        continue
      }
      for (const part of steer.parts) {
        if (part.type !== 'image' && part.type !== 'file') {
          continue
        }
        slots += turnMediaSlots(part)
      }
    }
    return slots
  }

  private canQueueMedia(slots: number): boolean {
    return this.queuedMediaSlots() + slots <= MODEL_API_MEDIA_PER_REQUEST
  }

  /** Reserve all current-batch visual outputs before their tool row reports success. */
  private canQueueToolMedia(outcome: ToolOutcome): boolean {
    const newImages = outcome.outputParts?.filter((part) => part.type === 'input_image') ?? []
    const slots =
      (outcome.visibleFile === undefined ? 0 : turnMediaSlots(outcome.visibleFile.part)) +
      newImages.length
    return this.canQueueMedia(slots)
  }

  private canQueueSteeredMedia(parts: readonly TurnPart[]): boolean {
    if (this.media !== undefined) {
      // The steered media must fit beside what is already queued for the
      // next request, not only on its own (RVNOLIMITS4: the aggregate
      // character tally went, the provider's slot count stays). The send
      // path's provider identity rides along, so Meta's slot budget never
      // meets a configured provider's media (RVPROVM95).
      this.media.assertPendingFits(
        this.contentParts(parts),
        this.budget,
        this.queuedMediaSlots(),
        this.modelPolicy().identity.provider,
      )
      return true
    }
    let slots = 0
    for (const part of parts) {
      if (part.type !== 'image' && part.type !== 'file') {
        continue
      }
      slots += turnMediaSlots(part)
    }
    return slots === 0 || this.canQueueMedia(slots)
  }

  /**
  `read_skill`: the body of a catalogue skill, by id; never a path. A
  project skill is a workspace file, `.agents/skills/<id>/SKILL.md`, which
  the permission settings bind as they bind `read_file` (M78, the RV78f
  review): a denied one is refused before anything is returned, and its
  names are what the dispatcher's fence judges again. A personal skill
  lives in Muse Code's own folder, and a bundled one (M89) in the
  extension's, not the workspace.
  */
  private async readSkill(
    call: FunctionCallItem,
    turnId: string,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    const parsed = readSkillArgs.safeParse(argumentsOf(call))
    if (!parsed.success) {
      return toolFailure('invalid arguments: id is required')
    }
    const skill = this.context.skill(parsed.data.id)
    if (skill === undefined) {
      return toolFailure(`${MODEL_API_MODEL_TEXT.skillNotFound} ${parsed.data.id}`)
    }
    const run = this.getScheduledRun()
    if (run !== undefined) {
      const source = skill.contentSource
      const decision =
        source === undefined ? { allowed: false } : await run.decideSource(source, call.call_id)
      if (!decision.allowed) return toolFailure(decision.reason ?? run.modelText.protectedRefused)
      if (this.getScheduledRun() !== run) throw new AbortedError()
    }
    const loaded: ToolOutcome = {
      output: `Skill ${skill.id}: ${skill.description}\n\n${skillBodyForModel(skill)}`,
      visibleOutput: `Loaded skill ${skill.id} (${skill.source})`,
    }
    if (skill.source !== PROJECT_SKILL_SOURCE) {
      // Muse Code's own folder or the extension's: no file the workspace's rules name.
      return { ...loaded, touched: { names: [], complete: true } }
    }
    const file = await confineWorkspacePath(
      this.deps.workspaceRoot,
      [...PROJECT_SKILLS_DIR_SEGMENTS, skill.id, SKILL_FILE_NAME].join('/'),
      this.deps.platform,
      this.deps.io,
    )
    if (!file.ok) {
      return toolFailure(file.reason)
    }
    const names = [file.relative, file.canonical]
    if (this.policy().files.isDenied(names)) return deniedPath(file.relative)
    await this.fireExtensionHooks(
      'InstructionsLoaded',
      turnId,
      instructionsLoadedFields(file.relative, 'skill'),
      file.relative,
      signal,
    )
    return { ...loaded, touched: { names, complete: true } }
  }

  /**
  A `tool_search` call (4-H4): finds deferred MCP tools in the turn's
  frozen catalogue and loads them for the session (append-only, so
  the prefix only grows). It runs nothing and asks no server
  anything; a discovered tool then passes the same permission engine
  as any MCP call. Without deferral the tool is not offered, and a
  model that calls it anyway is told so, never run.
  */
  private searchDeferredTools(call: FunctionCallItem): ToolOutcome {
    const parsed = toolSearchArgs.safeParse(argumentsOf(call))
    if (!parsed.success || parsed.data.query.trim() === '') {
      return toolFailure(MODEL_API_MODEL_TEXT.toolSearchBadQuery)
    }
    const answer = this.mcpDeclarations()?.search(parsed.data.query)
    if (answer === undefined || answer.kind === 'notDeferred') {
      return toolFailure(MODEL_API_MODEL_TEXT.toolSearchNotDeferred)
    }
    this.deps.log.info(answer.log)
    return { output: answer.output, visibleOutput: answer.visibleOutput }
  }

  /**
  A `recall_output` call (M73): pages a packed original back. A read of
  the session's own earlier output, so it runs in every mode without a
  card. Without packing the tool is not offered, and a model that calls
  it anyway is told so, never run.
  */
  private async recallPacked(call: FunctionCallItem): Promise<ToolOutcome> {
    if (this.packing !== undefined && this.canPack()) {
      const outcome = this.packing.recall(call.arguments)
      if (outcome.failureReason === undefined) return outcome
      // The store holds only the cut text (or nothing): page the spill's
      // full result instead, framed exactly as a packed page.
      const spill = await this.recallSpill(call.arguments)
      return spill ?? outcome
    }
    return (await this.recallSpill(call.arguments)) ?? toolFailure(`unknown tool ${call.name}`)
  }

  /**
  TOOLCAP: one page of a spilled full result, by the recall id the cut
  notice named. Undefined when the id names no spill (or the arguments
  are not a plausible recall): the packer's own failure then stands.
  */
  private async recallSpill(argsJson: string): Promise<ToolOutcome | undefined> {
    let raw: unknown
    try {
      raw = JSON.parse(argsJson)
    } catch {
      return undefined
    }
    if (typeof raw !== 'object' || raw === null) return undefined
    const { id, offset, search } = raw as Record<string, unknown>
    if (typeof id !== 'string') return undefined
    // Implausible arguments keep the packer's own failure: the spill only
    // answers well-formed recalls it can serve.
    if (
      offset !== undefined &&
      (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0)
    ) {
      return undefined
    }
    if (search !== undefined && typeof search !== 'string') return undefined
    const relative = this.spillById.get(id)
    if (relative === undefined) return undefined
    const p = pathModule(this.deps.platform)
    const absolute = p.resolve(this.deps.workspaceRoot, relative).replaceAll('\\', '/')
    let text: string | undefined
    try {
      text = await this.deps.io.readFile(absolute, absolute)
    } catch {
      text = undefined
    }
    if (text === undefined) return undefined
    const assist = await this.toolAssist()
    return assist.pageRecalledText(text, this.toolOfCall(id), id, offset ?? 0, search)
  }

  /** TOOLCAP: the tool that returned the call id, for a spill page's source line. */
  private toolOfCall(callId: string): string | undefined {
    for (const entry of this.replay) {
      if (entry.item.type === 'function_call' && entry.item.call_id === callId) {
        return entry.item.name
      }
    }
    return undefined
  }

  /**
  An image call checked (M34, M44): the feature on, the arguments, the
  output path and every source. Found before the card, so nothing is asked
  or billed for an image that could not be made, and again after it.
  */
  private async imagePlan(
    call: FunctionCallItem,
  ): Promise<
    | { readonly ok: true; readonly plan: ImagePlan }
    | { readonly ok: false; readonly reason: string }
  > {
    const kind = imageKindOf(call.name)
    if (
      kind === undefined ||
      !this.deps.isPaidFeatureOn('imageGeneration') ||
      this.deps.hasMetaCredential?.() === false
    ) {
      return { ok: false, reason: MODEL_TEXT.imageGenerationOff }
    }
    const image = await this.imageFunctions()
    return await image.prepareImageCall(kind, argumentsOf(call), {
      workspaceRoot: this.deps.workspaceRoot,
      platform: this.deps.platform,
      io: this.scheduledIo(this.deps.io),
    })
  }

  /**
  `generate_image` and `edit_image`, using the approved source bytes and
  destination. The egress fence (M78, the lead's choke-point decision):
  the request carries workspace bytes off the machine (an edit's
  sources), so the live policy judges the call again, with its target and
  every source, inside each attempt's final admission, with no await
  between that and the send. A refusal sends nothing, and the paid
  reservation is released as for any request that was not sent.
  */
  private async makeImage(
    plan: ImagePlan,
    signal: AbortSignal,
    admission: Admission,
    call: FunctionCallItem,
    requiresImageAsking: boolean,
  ): Promise<ToolOutcome> {
    // Images answer over the caller's ledger, like every other side call:
    // the take-or-refuse keeps the turn's last request for the wrap-up even
    // when two image calls race from parallel tool calls.
    const slot = this.takeSideSlot()
    if (slot === undefined)
      return toolFailure(MODEL_API_MODEL_TEXT.wrapUpReserved, UI_TEXT.modelApiWrapUpReserved)
    try {
      const revision = this.modelRevision
      const selected = this.selectedModel()
      const run = this.active?.scheduleRun
      const touched: TouchedFiles = {
        names: [plan.target, ...plan.sources].flatMap((file) => [file.relative, file.canonical]),
        complete: true,
      }
      if (run !== undefined) {
        const safe = await run.decide(
          {
            id: this.deps.newId(),
            class: 'paidExtra',
            tool: 'imageGeneration',
            paths: [plan.target, ...plan.sources].map((file) => file.canonical),
            requiresAsking: false,
            protectedPath: false,
          },
          false,
        )
        if (!safe.allowed) return toolFailure(safe.reason ?? run.modelText.protectedRefused)
      }
      for (const path of [plan.target, ...plan.sources]) {
        const current = await confineWorkspacePath(
          this.deps.workspaceRoot,
          path.absolute,
          this.deps.platform,
          this.deps.io,
        )
        if (!current.ok || current.checkedAbsolute !== path.checkedAbsolute) {
          return toolFailure(FILE_REFUSAL_MODEL_TEXT.pathChangedAfterApproval)
        }
      }
      // A scheduled fire spends through its own consented ledger, never the
      // session limit; otherwise the image's price is checked against a
      // person-set limit before it is sent (D208).
      const price = Usd.from(PAID_PRICES_USD.imageGeneration).toAmount()
      if (run === undefined) this.assertEstimateFits(selected.ref, price, false)
      const scope = this.deps.budgetScope
      const metaKeyDigest = this.modelId.includes('/')
        ? await this.deps.client.currentKeyDigest()
        : (run?.paid?.accountId ??
          scope?.accountId ??
          this.budgetOwner().conversationAccountId ??
          (await this.deps.client.currentKeyDigest()))
      const selectedKeyDigest = this.modelKeyDigests.get(selected.ref)
      const goalRevision = this.goalCommandRevision
      const isTrusted = this.deps.isWorkspaceTrusted()
      const imageState = { isSent: false, billedCount: 0 }
      let startedAt: EpochMs | undefined
      let isRefused = false
      let hasReturned = false
      let egressRefusal: ToolOutcome | undefined
      try {
        const image = await this.imageFunctions()
        const outcome = await image.runImageCall(plan, {
          client: this.accountPaidClient(image.imageUseRequest(plan), requiresImageAsking, {
            call,
            signal,
          }),
          io: this.scheduledIo(this.toolWrites()?.io ?? this.deps.io),
          signal,
          isStillOn: () => this.deps.isPaidFeatureOn('imageGeneration'),
          admitAttempt: Object.assign(
            (keyDigest: string | undefined) => {
              // Image transport retries only an explicit 429. The preceding
              // attempt then admitted no work, including if this retry is refused.
              imageState.isSent = false
              if (
                keyDigest !== metaKeyDigest ||
                !selected.isCurrent() ||
                this.deps.hasMetaCredential?.() === false ||
                signal.aborted ||
                this.isDisposed ||
                revision !== this.modelRevision ||
                goalRevision !== this.goalCommandRevision ||
                isTrusted !== this.deps.isWorkspaceTrusted() ||
                this.active?.scheduleRun !== run ||
                run?.isActive() === false ||
                !this.deps.isPaidFeatureOn('imageGeneration') ||
                scope?.isStillAllowed(
                  selected.ref.includes('/') ? selectedKeyDigest : keyDigest,
                ) === false
              ) {
                throw new AbortedError()
              }
              if (run === undefined) this.assertEstimateFits(selected.ref, price, false)
              // The egress fence, last: the client builds and sends with no await.
              egressRefusal ??= this.policyRefusal(admission, touched.names)
              if (egressRefusal !== undefined) {
                throw new AbortedError()
              }
            },
            {
              onRequestStarted: () => {
                imageState.isSent = true
                startedAt ??= toEpochMs(this.deps.now())
              },
            },
          ),
          onBilled: (count) => {
            imageState.billedCount = count
            this.notifyUsage(() => {
              this.deps.notePaidUse('imageGeneration', count)
            })
          },
        })
        hasReturned = true
        return { ...outcome, touched }
      } catch (error: unknown) {
        // The egress fence's own stop: the attempt guard refused the send.
        if (egressRefusal !== undefined && error instanceof AbortedError) {
          return egressRefusal
        }
        // D208: a refused request books nothing; a local refusal that never
        // sent counts the same (superset of lane PROVERR's definite set).
        isRefused =
          isRequestNotSent(error) ||
          (isModelApiError(error) && NON_BILLABLE_HTTP_REJECTIONS.has(error.status))
        throw error
      } finally {
        // Each returned image at its published price; a sent request with no
        // answer has an unknown cost, never its price assumed (D208).
        const isUnknown =
          imageState.billedCount === 0 && !hasReturned && !isRefused && imageState.isSent
        const charged = Usd.from(price).times(imageState.billedCount).toAmount()
        if (isUnknown && startedAt !== undefined && this.deps.hasExternalPaidRecording !== true) {
          recordPaidUse(this.deps.usageRecording, 'imageGeneration', 1, {
            session: this.sessionId,
            startedAt,
            durationMs: Math.max(0, this.deps.now() - startedAt),
            outcome: signal.aborted ? 'cancelled' : 'failed',
            uncertain: true,
          })
        }
        if (isUnknown) this.warnUnknownCharge()
        else this.turnCostUsd = sumUsd(this.turnCostUsd, charged)
        if (run === undefined && (isUnknown || isPositiveUsd(charged)))
          this.chargeBudget(isUnknown ? undefined : charged, price)
      }
    } finally {
      this.giveSideSlot(slot)
    }
  }

  /** Where an edit-family call writes, confined (links resolved), or why it cannot. */
  private async editTarget(
    call: FunctionCallItem,
  ): Promise<Awaited<ReturnType<typeof confineWorkspacePath>> | undefined> {
    const given = pick(argumentsOf(call), 'path')
    return given === undefined
      ? undefined
      : await confineWorkspacePath(this.deps.workspaceRoot, given, this.deps.platform, this.deps.io)
  }

  /**
  The name a sensitive `read_file` asks under (D263): the file's canonical
  workspace name, or its absolute name under a profile's extra root, as
  the tool itself names it. Undefined when the call is no sensitive read:
  no path, a path confinement refuses (the tool refuses it before any
  card, as an edit's does), a file the policy denies outright (the
  profile already decided: denied, never asked), or no sensitive name.
  Judged on the canonical path only, so a link into the set asks and a
  link out of it does not.
  */
  private async sensitiveReadName(
    argsJson: string,
    policy: PermissionPolicy,
  ): Promise<string | undefined> {
    const given = pick(parsedArguments(argsJson), 'path')
    if (given === undefined) {
      return undefined
    }
    const ask = (
      confined: { readonly canonical: string },
      names: readonly string[],
      display: string,
    ): string | undefined =>
      policy.files.isDenied(names) || !policy.files.isSensitive([confined.canonical])
        ? undefined
        : display
    const inWorkspace = await confineWorkspacePath(
      this.deps.workspaceRoot,
      given,
      this.deps.platform,
      this.deps.io,
    )
    if (inWorkspace.ok) {
      return ask(inWorkspace, [inWorkspace.relative, inWorkspace.canonical], inWorkspace.canonical)
    }
    const p = pathModule(this.deps.platform)
    for (const root of policy.files.extraRoots) {
      const underRoot = await confineWorkspacePath(root, given, this.deps.platform, this.deps.io)
      if (!underRoot.ok) {
        continue
      }
      const absolute = underRoot.absolute.replaceAll(p.sep, '/')
      return ask(underRoot, [absolute, underRoot.canonical], absolute)
    }
    return undefined
  }

  /**
  A tool that named a path may have entered a directory with its own rules
  file (M91 lane E): newly loaded rules run InstructionsLoaded, with the
  workspace-relative path and a reason, never content.
  */
  private async touchPath(
    call: FunctionCallItem,
    turnId: string,
    signal: AbortSignal,
  ): Promise<void> {
    const given = pick(argumentsOf(call), 'path')
    // A memory note's path is under its scope's root, not the workspace (M49).
    if (given === undefined || isMemoryTool(call.name)) {
      return
    }
    const resolved = await confineWorkspacePath(
      this.deps.workspaceRoot,
      given,
      this.deps.platform,
      this.deps.io,
    )
    if (signal.aborted || !resolved.ok) {
      return
    }
    const isChanged = await this.context.touch(resolved.relative)
    if (isAbortRequested(signal)) return
    if (isChanged) {
      await this.noteLoadedRules(turnId, 'touched-path', signal)
    }
  }

  private async noteLoadedRules(
    turnId: string,
    reason: 'rules' | 'touched-path',
    signal: AbortSignal,
  ): Promise<void> {
    for (const file of this.context.rulePaths()) {
      if (this.observedRules.has(file)) continue
      this.observedRules.add(file)
      await this.fireExtensionHooks(
        'InstructionsLoaded',
        turnId,
        instructionsLoadedFields(file, reason),
        file,
        signal,
      )
    }
  }

  /**
  A shell call's kept directory (M91 lane S, PLAN.md D70): where the
  command starts, and what executeTool runs. The user's command is wrapped
  after admission, so the approval card, the session rules and the hook
  payloads see exactly what the model wrote; the trailer only reports
  the final directory to the session's side file. `then_run` and
  `run_checks` never pass through here: they run at the workspace root.
  */
  private async beginShellDirectory(call: FunctionCallItem): Promise<ShellDirectoryTracking> {
    const untracked = (): ShellDirectoryTracking => ({
      tracked: false,
      argsJson: call.arguments,
      cwd: undefined,
      sideFile: '',
      sequence: 0,
    })
    if (this.deps.shellKeepsDirectory?.() !== true) {
      return untracked()
    }
    const parsed = parsedArguments(call.arguments)
    const command = pick(parsed, 'command')
    if (command === undefined) {
      // No command names none: executeTool refuses it, and nothing is tracked.
      return untracked()
    }
    const p = pathModule(this.deps.platform)
    const sideFile = p.join(
      this.deps.shellSidecarDir ?? p.join(tmpdir(), SHELL_SIDECAR_DIR),
      `${this.sessionId.replaceAll(SIDECAR_UNSAFE, '_')}.${this.shellSidecarToken}.cwd`,
    )
    if (!this.shellSidecarMade) {
      try {
        await prepareShellSidecar(p.dirname(sideFile))
      } catch {
        // Nowhere to report to: the command still runs at the root, as before.
        this.deps.log.warn(`The shell's directory tracking is off`)
        return untracked()
      }
      this.shellSidecarMade = true
      this.shellSidecarFile = sideFile
    }
    const sequence = (this.shellCallSequence += 1)
    return {
      tracked: true,
      argsJson: JSON.stringify({
        ...parsed,
        command: `${command}${shellDirectoryTrailer(this.deps.platform, sideFile, sequence)}`,
      }),
      // Use the same native long form as resolveShellDirectory on Windows:
      // a workspace opened through an 8.3 alias must also start/reset there.
      cwd:
        this.keptShellDir ??
        (this.deps.platform === 'win32'
          ? await this.deps.io.realPath(this.deps.workspaceRoot)
          : this.deps.workspaceRoot),
      sideFile,
      sequence,
    }
  }

  /**
  Reads a tracked call's report back and moves the kept directory: the
  tail of a result whose directory is not the root names it
  (`UI_TEXT.shellDirectory`), and a directory outside the workspace
  resets to the root with a note to the model
  (`UI_TEXT.shellDirectoryReset`). A result at the root carries nothing:
  no earlier request bytes change (SoL-Pi rule 1). The CwdChanged hook
  point for lane E is the assignment to `keptShellDir` below: the old and
  new directories are both in hand here.
  */
  private async endShellDirectory(
    tracking: ShellDirectoryTracking,
    outcome: ToolOutcome,
  ): Promise<ToolOutcome> {
    if (!tracking.tracked) {
      return outcome
    }
    let text: string | undefined
    try {
      text = await this.deps.io.readFile(tracking.sideFile)
    } catch {
      // The record names the unread report, never the failure's text.
      this.deps.log.warn(`The shell's directory report could not be read`)
    }
    const reported = parseShellDirectoryReport(text, tracking.sequence)
    if (reported === undefined) {
      // The trailer never ran: keep the previous directory, silently.
      return outcome
    }
    const resolved = await this.resolveShellDirectory(reported)
    this.keptShellDir = resolved.dir
    if (resolved.tail === undefined) {
      return outcome
    }
    return {
      ...outcome,
      output: outcome.output === '' ? resolved.tail : `${outcome.output}\n${resolved.tail}`,
      visibleOutput:
        outcome.visibleOutput === '' ? resolved.tail : `${outcome.visibleOutput}\n${resolved.tail}`,
    }
  }

  /**
  A reported final directory, kept or refused (M91 lane S): the canonical
  forms of the root and the report, links and junctions resolved, decide
  (PLAN.md D24). The root itself keeps nothing; anything not below it
  resets with a note naming the canonical path when known.
  */
  private async resolveShellDirectory(
    reported: string,
  ): Promise<{ readonly dir: string | undefined; readonly tail: string | undefined }> {
    const platform = this.deps.platform
    const p = pathModule(platform)
    if (!p.isAbsolute(reported)) {
      return { dir: undefined, tail: fill(UI_TEXT.shellDirectoryReset, { path: reported }) }
    }
    let realTarget: string
    let realRoot: string
    try {
      ;[realTarget, realRoot] = await Promise.all([
        this.deps.io.realPath(reported),
        this.deps.io.realPath(this.deps.workspaceRoot),
      ])
    } catch {
      // The file system refuses to say: fail closed, back to the root.
      return { dir: undefined, tail: fill(UI_TEXT.shellDirectoryReset, { path: reported }) }
    }
    if (isSamePath(realTarget, realRoot, platform)) {
      return { dir: undefined, tail: undefined }
    }
    const relative = p.relative(realRoot, realTarget)
    if (!isBelow(relative, p)) {
      return { dir: undefined, tail: fill(UI_TEXT.shellDirectoryReset, { path: realTarget }) }
    }
    return {
      dir: realTarget,
      tail: fill(UI_TEXT.shellDirectory, { path: relative.split(p.sep).join('/') }),
    }
  }

  /**
  The shell tool, movable to the background while it runs (M46, PLAN.md
  D39). Until it moves, the turn's Stop ends it and its time limit holds;
  once moved, the call answers the model at once, the command runs on with
  no limit, and only its own stop (its row, Stop all, the session closing)
  ends it. The live policy fence (M78) is asked at the real process entry,
  after every wait of the adapter; its refusal replaces the refused entry's
  result, which would read as a stop the user never made.
  */
  private async runShellCall(
    itemId: string,
    call: FunctionCallItem,
    turnSignal: AbortSignal,
    isAllowed: CallAdmission,
    admission: Admission,
    isInteractiveShell: boolean,
  ): Promise<Performed> {
    this.noteProcessRan()
    const stop = new AbortController()
    const onTurnStop = () => {
      stop.abort()
    }
    if (turnSignal.aborted) {
      stop.abort()
    }
    turnSignal.addEventListener('abort', onTurnStop, { once: true })
    const limit = new ShellTimeLimit()
    let refusal: ToolOutcome | undefined
    const run = async (): Promise<ToolOutcome> => {
      const { executeTool } = await this.toolRun()
      const tracking = await this.beginShellDirectory(call)
      const outcome = await executeTool(call.name, tracking.argsJson, {
        workspaceRoot: this.deps.workspaceRoot,
        platform: this.deps.platform,
        io: this.deps.io,
        shellCwd: tracking.cwd,
        isInteractiveShell,
        signal: stop.signal,
        limit,
        seen: this.seenFiles,
        // TOOLCAP: the runner's whole output rides every outcome; the one
        // bound cuts it with a spill and notices, packing or not.
        provisionalSeen: new Map(),
        assertCanRun: () => {
          if (stop.signal.aborted || !isAllowed(this.backgroundShells.get(itemId) === stop))
            throw new AbortedError()
          refusal ??= this.policyRefusal(admission)
          if (refusal !== undefined) throw new AbortedError()
          try {
            admission.hardwareBinding?.assertCanStart()
          } catch (error: unknown) {
            if (!isHardwareBindingRefusal(error)) throw error
            refusal = toolFailure(MODEL_API_MODEL_TEXT.hardwareRefused, describe(error))
            throw new AbortedError()
          }
        },
      })
      return refusal ?? (await this.endShellDirectory(tracking, outcome))
    }
    const releaseHardwareCommand = this.hardwareGuard.beginCommand()
    const running = (async () => {
      try {
        return await run()
      } finally {
        releaseHardwareCommand()
      }
    })()
    // Not `Promise.withResolvers`: VS Code 1.99 and 1.100 run Node 20 (PLAN.md M62).
    const moved = new Promise<undefined>((resolve) => {
      this.foregroundShells.set(itemId, () => {
        resolve(undefined)
      })
    })
    let finished: ToolOutcome | undefined
    try {
      finished = await Promise.race([running, moved])
    } finally {
      this.foregroundShells.delete(itemId)
      turnSignal.removeEventListener('abort', onTurnStop)
    }
    if (finished !== undefined) {
      return { outcome: finished }
    }
    limit.lift()
    this.backgroundShells.set(itemId, stop)
    this.noteBackgroundStarted()
    return {
      outcome: { output: MODEL_API_MODEL_TEXT.shellMovedToBackground, visibleOutput: '' },
      running,
    }
  }

  /**
  An M91 mcp_tool handler's call (D70, lane H): the tool on its configured
  MCP server, through that tool's own approval path. The policy judgement,
  the trust check and the approval card are the tool's own; the helper
  call fires no hook and skips the Auto reviewer, so a hook can never
  approve or review itself into a loop. A colliding plain name that is not
  this server's tool is missing, never another server's tool.
  */
  private async runHookMcpTool(
    server: string,
    tool: string,
    argsJson: string,
    signal: AbortSignal,
  ): Promise<HookMcpOutcome> {
    const servers = this.deps.mcpServers
    if (servers === undefined) {
      return { kind: 'missing' }
    }
    const candidate = mcpFunctionName(server, tool, new Set())
    const ref = servers.find(candidate)
    if (ref?.server !== server || ref.tool !== tool) {
      return { kind: 'missing' }
    }
    if (!this.deps.isWorkspaceTrusted()) {
      return { kind: 'denied' }
    }
    const call: FunctionCallItem = {
      type: 'function_call',
      call_id: this.deps.newId(),
      name: candidate,
      arguments: argsJson,
    }
    const query: PermissionQuery = {
      toolName: candidate,
      toolClass: 'mcp',
      isReadOnly: ref.isReadOnly,
      isPinnedReadOnly: ref.isPinnedReadOnly,
    }
    const judgement = this.permissions.judge(query, this.policy())
    if (judgement.verdict === 'deny') return { kind: 'denied' }
    const approval =
      judgement.verdict === 'allow'
        ? { isApproved: true }
        : await this.askApproval(
            this.deps.newId(),
            call,
            signal,
            query,
            { card: { kind: 'tool', toolName: candidate } },
            false,
            undefined,
            true,
          )
    if (!approval.isApproved) {
      return { kind: 'denied' }
    }
    signal.throwIfAborted()
    if (
      !this.deps.isWorkspaceTrusted() ||
      this.permissions.judge(query, this.policy()).verdict === 'deny'
    ) {
      return { kind: 'denied' }
    }
    const outcome = await servers.call(candidate, argsJson, signal)
    return {
      kind: 'called',
      text: outcome.output,
      isError: outcome.failureReason !== undefined,
    }
  }

  /**
  An M91 agent handler's read-only tools (D70, lane H): read, grep, list
  and code intelligence. No writes, no shell, no web; rename is not
  offered. Whatever is off (code intelligence without the service) is
  simply absent.
  */
  private hookModelTools(): readonly FunctionToolDefinition[] {
    return toolDefinitions(this.deps.platform, {
      hasVaultShell: this.deps.io.runVaultShell !== undefined,
      hasShell: false,
      hasSkills: false,
      isSubagent: true,
      hasCodeIntel: this.deps.codeIntel !== undefined,
    }).filter((tool) => HOOK_MODEL_READ_TOOLS.has(tool.name))
  }

  /** The single canonical decision boundary for all session workspace ports. */
  private async workspaceAccess(
    path: string,
    actionClass: 'edit' | 'mcp',
  ): Promise<string | undefined> {
    const token = this.owner.token()
    const run = this.getScheduledRun()
    if (run === undefined) return
    const decisionId = this.deps.newId()
    const safe = await run.decide(
      {
        id: decisionId,
        class: actionClass,
        tool: actionClass === 'edit' ? MODEL_API_TOOLS.writeFile : MODEL_API_TOOLS.readFile,
        paths: [path],
        requiresAsking: false,
        protectedPath: false,
      },
      false,
    )
    if (!safe.allowed) throw new Error(safe.reason ?? run.modelText.protectedRefused)
    if (!this.owner.matches(token) || this.getScheduledRun() !== run) throw new AbortedError()
    return decisionId
  }

  private async captureWorkspaceRead<Result extends string | Uint8Array | undefined>(
    operation: (
      observe: (source: Extract<ContentSource, { kind: 'file' }>) => void,
    ) => Promise<Result>,
    path: string,
    expected?: string,
    signal?: AbortSignal,
  ): Promise<Result> {
    // A stopped read decides nothing: the abort check comes before the
    // schedule decision and any canonical path resolution.
    signal?.throwIfAborted()
    await this.workspaceAccess(path, 'mcp')
    let source: ContentSource | undefined
    const bytes = await operation((captured) => {
      source = captured
    })
    if (bytes !== undefined) {
      if (source === undefined) {
        let canonical: string
        try {
          canonical = expected ?? (await this.deps.io.realPath(path))
        } catch {
          // Preserve ordinary I/O behavior without certifying an unknown source.
          this.contentReads.unrecordable()
          return bytes
        }
        source = {
          kind: 'file',
          contentHash: contentHash(bytes),
          file: {
            path: canonical.replaceAll('\\', '/'),
            dev: '0',
            ino: '0',
            size: typeof bytes === 'string' ? Buffer.byteLength(bytes) : bytes.length,
            mtime: '0',
          },
        }
      }
      this.contentReads.capture({ bytes, source })
    }
    return bytes
  }

  private guardWorkspaceIo<Args extends [string, ...unknown[]], Result>(
    operation: (...args: Args) => Promise<Result>,
    actionClass: 'edit' | 'mcp',
  ): (...args: Args) => Promise<Result> {
    return async (...args) => {
      await this.workspaceAccess(args[0], actionClass)
      return await operation(...args)
    }
  }

  private guardedMemoryWrites(io: MemoryWrites): MemoryWrites {
    return {
      writeFile: this.guardWorkspaceIo(
        (...args: Parameters<MemoryWrites['writeFile']>) => io.writeFile(...args),
        'edit',
      ),
      createFile: this.guardWorkspaceIo(
        (...args: Parameters<MemoryWrites['createFile']>) => io.createFile(...args),
        'edit',
      ),
    }
  }

  /** Checkpoint/file adapters share the same boundary as memory and context. */
  private scheduledIo(io: ToolIo): ToolIo {
    const readMedia: NonNullable<ToolIo['readMedia']> = async (
      path,
      maxBytes,
      expected,
      signal,
      observe,
    ) => {
      signal?.throwIfAborted()
      const token = this.owner.token()
      const run = this.getScheduledRun()
      const decisionId = await this.workspaceAccess(path, 'mcp')
      const read = io.readMedia
      if (read === undefined) throw new Error(UI_TEXT.media.uploadUnavailable)
      let source: Extract<ContentSource, { kind: 'file' }> | undefined
      const media = await read(path, maxBytes, expected, signal, (captured) => {
        source = captured
        observe?.(captured)
      })
      signal?.throwIfAborted()
      if (!this.owner.matches(token) || this.getScheduledRun() !== run) throw new AbortedError()
      if (media !== undefined && !('kind' in media)) {
        if (source === undefined) this.contentReads.unrecordable()
        else {
          this.contentReads.capture({
            bytes: JSON.stringify({ sha256: media.sha256, info: media.info }),
            source,
          })
          if (decisionId !== undefined)
            this.active?.scheduleLedger?.decidedSource(source, decisionId)
        }
      }
      return media
    }
    const scheduled: ToolIo = {
      ...io,
      runShell: (...args) => io.runShell(...args),
      realPath: (path) => io.realPath(path),
      readFile: (path, expected, signal, observe) =>
        this.captureWorkspaceRead(
          (note) =>
            io.readFile(path, expected, signal, (source) => {
              note(source)
              observe?.(source)
            }),
          path,
          expected,
          signal,
        ),
      readBytes: (path, maxBytes, expected, signal, observe) =>
        this.captureWorkspaceRead(
          (note) =>
            io.readBytes(path, maxBytes, expected, signal, (source) => {
              note(source)
              observe?.(source)
            }),
          path,
          expected,
          signal,
        ),
      writeFile: this.guardWorkspaceIo(
        (...args: Parameters<ToolIo['writeFile']>) => io.writeFile(...args),
        'edit',
      ),
      writeFileIfUnchanged: this.guardWorkspaceIo(
        (...args: Parameters<ToolIo['writeFileIfUnchanged']>) => io.writeFileIfUnchanged(...args),
        'edit',
      ),
      reserveFile: async (...args) => {
        await this.workspaceAccess(args[0], 'edit')
        const reservation = await io.reserveFile(...args)
        return {
          release: () => reservation.release(),
          fill: async (bytes) => {
            await this.workspaceAccess(args[0], 'edit')
            return await reservation.fill(bytes)
          },
        }
      },
      listFiles: async () => {
        const files = await io.listFiles()
        const allowed: string[] = []
        for (const path of files) {
          try {
            await this.workspaceAccess(path, 'mcp')
            allowed.push(path)
          } catch {
            if (this.getScheduledRun()?.isActive() === false) throw new AbortedError()
          }
        }
        const bytes = JSON.stringify(allowed)
        this.contentReads.capture({
          bytes,
          source: {
            kind: 'directory',
            paths: await Promise.all(
              allowed.map(async (name) => {
                const canonical = await io.realPath(
                  pathModule(this.deps.platform).resolve(this.deps.workspaceRoot, name),
                )
                return canonical.replaceAll('\\', '/')
              }),
            ),
            contentHash: contentHash(bytes),
          },
        })
        return allowed
      },
      searchFiles: async (job) => {
        for (const file of job.files) await this.workspaceAccess(file.absolute, 'mcp')
        return await io.searchFiles(job)
      },
    }
    // M105 read_file media: the same scheduled-run decision as readBytes,
    // present exactly while the raw port is, resolved per use so a port
    // bound after construction stays reachable.
    Object.defineProperty(scheduled, 'readMedia', {
      configurable: true,
      enumerable: true,
      get: () => (io.readMedia === undefined ? undefined : readMedia),
    })
    return scheduled
  }

  private fileToolContext(signal: AbortSignal, provisionalSeen: Map<string, string>) {
    // read_file's media reserve runs through the session replay port: the
    // gate and authorization bind before any upload, and finishCall adopts
    // the returned file-id after the round (M105 E2 review). No port, no
    // prepare: the tool fails closed instead.
    const media = this.media
    return {
      workspaceRoot: this.deps.workspaceRoot,
      platform: this.deps.platform,
      io: this.scheduledIo(this.toolWrites()?.io ?? this.deps.io),
      signal,
      seen: this.seenFiles,
      provisionalSeen,
      files: this.policy().files,
      // Bypass is unchanged (D263); every other mode leaves sensitive
      // files out of search, as read_file asks before one.
      shouldExcludeSensitive: this.permissions.currentMode !== 'allowAll',
      ...(media === undefined &&
        this.getScheduledRun() !== undefined && {
          media: { reason: UI_TEXT.scheduledMediaSupport },
        }),
      ...(media !== undefined && {
        media: {
          prepare: (file: ReadMediaFile, toolSignal?: AbortSignal) =>
            media.upload(
              {
                name: file.source.name,
                info: file.info,
                sha256: file.sha256,
                source: file.source,
              },
              this.modelId,
              toolSignal ?? signal,
            ),
          // An image/PDF read is admitted through the same path as an
          // attachment before the model is told the file follows: priced at
          // the seeded bound, refused with the honest reason when capped and
          // unmeasurable. It stays an inline record, never an upload.
          admitVisual: (visual: ImagePart | DocumentPart) => {
            media.admitInline(mediaPartFor(visual), this.modelId)
          },
        },
      }),
    }
  }

  /** One read-only tool call of a hook's agent turn; any other name is refused. */
  private async executeHookModelTool(
    name: string,
    argsJson: string,
    signal: AbortSignal,
  ): Promise<string> {
    if (!HOOK_MODEL_READ_TOOLS.has(name)) {
      throw new Error(`the hook model call cannot use ${name}`)
    }
    const intelTool = codeIntelToolOf(name)
    if (intelTool !== undefined && intelTool !== 'renameSymbol') {
      if (this.deps.codeIntel === undefined) {
        throw new Error(`the hook model call cannot use ${name}`)
      }
      const outcome = await this.readCode(
        intelTool,
        { type: 'function_call', call_id: this.deps.newId(), name, arguments: argsJson },
        signal,
      )
      return outcome.output
    }
    // No card can be shown inside a hook handler's own turn, so a
    // sensitive file is simply not read there (D263), Bypass aside.
    if (name === MODEL_API_TOOLS.readFile && this.permissions.currentMode !== 'allowAll') {
      const sensitive = await this.sensitiveReadName(argsJson, this.policy())
      if (sensitive !== undefined) {
        return `Error: ${sensitive} ${MODEL_API_MODEL_TEXT.sensitiveReadRefused}`
      }
    }
    const { executeTool } = await this.toolRun()
    // A hook agent's private reads never authorize the conversation's writes.
    const provisionalSeen = new Map<string, string>()
    try {
      const outcome = await executeTool(name, argsJson, {
        ...this.fileToolContext(signal, provisionalSeen),
        assertCanWrite: () => {
          throw new AbortedError()
        },
      })
      signal.throwIfAborted()
      return outcome.output
    } finally {
      provisionalSeen.clear()
    }
  }

  /**
  An M91 prompt/agent handler's own model call (D70, lane H): one attempt,
  no retry, hooks off, on the hookModels tally line apart from the
  conversation. The paid gate and popup already allowed this run; the row
  keeps it loud.
  */
  private async runHookModelTurn(
    kind: 'prompt' | 'agent',
    system: string,
    user: string,
    event: string,
    signal: AbortSignal,
  ): Promise<HookModelTurn> {
    const modelId = this.modelId
    const active = this.active
    const policy = this.policy()
    const isCurrent = () =>
      !this.isDisposed &&
      !signal.aborted &&
      this.active === active &&
      this.modelId === modelId &&
      this.deps.isWorkspaceTrusted() &&
      this.deps.isPaidFeatureOn('hookModels') &&
      this.policy() === policy
    const route = await this.attemptBillingRoute(modelId, 'hookModels')
    const [keyDigest, budgetScope] = await unlessStopped(
      Promise.all([
        route === undefined
          ? this.client.currentKeyDigest()
          : Promise.resolve(billingKeyDigest(route.credential)),
        this.ownedBudgetScope(route),
      ]),
      signal,
    )
    if (!isCurrent() || !budgetScope.isStillAllowed(keyDigest)) {
      throw new Error('the hook model call could not start')
    }
    let runHookModel: typeof RunHookModelTurn
    try {
      const entry = await import('./reviewerEntry.js')
      if (typeof entry.runHookModelTurn !== 'function') {
        throw new TypeError('Invalid hook model export')
      }
      runHookModel = entry.runHookModelTurn
    } catch (error: unknown) {
      if (signal.aborted) throw new AbortedError()
      this.deps.log.warn('The hook model bundle could not be loaded')
      throw new Error('the hook model bundle could not be loaded', { cause: error })
    }
    if (!isCurrent()) throw new AbortedError()
    // Fail closed behind the policy gate above (`isTurnCallReserved`): a
    // skipped call is a failed hook answer, never an empty success the hook
    // parser would read as no objection. Reached only by a caller that
    // bypassed the gate; `runModelHandler` turns the throw into `failed`,
    // so the hook's own on-failure rule still decides. The take-or-refuse
    // also holds across a racing second hook-model call. The reservation
    // is one call like any side work (D121: an agent hook's read-only loop
    // runs until the model stops calling tools), so the caller's last call
    // can only be spent by the wrap-up builder.
    const slot = this.takeSideSlot(1)
    if (slot === undefined) {
      throw new Error('the hook model call would take the reserved final request')
    }
    try {
      // The run is tallied when the gate allowed it; the request observer below
      // counts its attempts for the client's own budget, nothing more.
      const turnId = this.active?.turnId ?? this.turnIds.at(-1) ?? this.sessionId
      return await runHookModel(
        {
          deps: {
            ...this.deps,
            client: this.accountPaidClient({ feature: 'hookModels', event, kind, modelId }, false, {
              signal,
            }),
          },
          tools: kind === 'agent' ? this.hookModelTools() : [],
          table: UI_TEXT,
          locale: uiLocale(),
          executeReadOnlyTool: async (name, argsJson, toolSignal) =>
            await this.executeHookModelTool(name, argsJson, toolSignal),
          ...this.paidModelObservers(turnId, undefined, route),
        },
        { kind, system, user },
        event,
        turnId,
        signal,
        {
          modelId,
          keyDigest,
          runKind: 'hookModel',
          isStillAllowed: () => isCurrent() && this.isPaidBudgetAllowed(budgetScope, keyDigest),
          onRequestStarted: () => {
            // Hook runs are counted by the consenting dispatcher.
          },
        },
        budgetScope,
        isCurrent,
      )
    } finally {
      this.giveSideSlot(slot)
    }
  }

  /** The IDE tool in process, or the MCP server's tool over its connection (M50). */
  private async performExternal(
    itemId: string,
    external: ExternalTool,
    call: FunctionCallItem,
    signal: AbortSignal,
    admission: Admission,
  ): Promise<ToolOutcome> {
    // Existing MCP/IDE call ports cannot carry a binding to their native spawn.
    // Physical adapters must provide that contract before they can actuate.
    if (admission.hardwareBinding !== undefined)
      return toolFailure(MODEL_API_MODEL_TEXT.hardwareRefused, UI_TEXT.hardwareBindingUnavailable)
    if (external.kind === 'ide') {
      // D121: no trimming of ours — the IDE tool's answer rides whole; the
      // host's one bound cuts it with a spill where it enters the turn.
      const text = await external.tool.call(argumentsOf(call), signal)
      return { output: text, visibleOutput: text }
    }
    const servers = this.deps.mcpServers
    if (servers === undefined) {
      return toolFailure(`${call.name} ${MCP_POOL_MODEL_TEXT.mcpToolUnavailable}`)
    }
    this.noteProcessRan()
    // This call's elicitations are answered in this session (M91 lane M),
    // with the form under this tool's row. Never auto-accepted: the route
    // only asks, in every approval mode.
    const route: McpElicitationHandler = (request) => this.runElicitation(itemId, request)
    const outcome = await servers.call(call.name, call.arguments, signal, route)
    return {
      output: outcome.output,
      visibleOutput: outcome.visibleOutput,
      ...(outcome.outputParts !== undefined && { outputParts: outcome.outputParts }),
      ...(outcome.failureReason !== undefined && { failureReason: outcome.failureReason }),
    }
  }

  /** The Agent map's row is the durable parent-side account of a child. */
  private childSnapshot(child: ChildRecord): ItemSnapshot {
    const isDone = child.state === 'result_ready' || child.state === 'closed'
    let status: ItemSnapshot['status'] = IN_PROGRESS
    if (child.state === 'interrupted') {
      status = CANCELLED
    } else if (isDone) {
      status = child.terminal ?? COMPLETED
    }
    return {
      itemId: child.itemId,
      kind: 'subagent',
      turnId: child.parentTurnId,
      status,
      role: child.role,
      objective: child.objective,
      subagentId: child.id,
      childSessionId: child.session.sessionId,
      depth: SUBAGENT_DEPTH,
      controlStatus: child.state === 'result_ready' ? SUBAGENT_RESULT_READY : child.state,
      agentEvidence: child.evidence,
      ...(isDone && { durationMs: this.deps.now() - child.startedAt }),
      usage: child.usage,
      paid: 'subagents',
      ...(child.result !== undefined && { result: listedChildResult(child.result) }),
    }
  }

  private updateChild(child: ChildRecord): void {
    child.revision += 1
    const item = this.childSnapshot(child)
    this.rerecordTranscript(item)
    this.emit({ type: 'itemUpdated', item })
    this.touch()
    for (const wake of child.waiters) {
      wake()
    }
  }

  /** Charge only the goal that owned this child turn, never a replacement. */
  private chargeChildGoal(child: ChildRecord, spentTokens: number): void {
    if (spentTokens <= 0 || child.chargedGoalId === undefined) {
      return
    }
    const goal = this.goal
    if (goal?.goal_id !== child.chargedGoalId) {
      return
    }
    this.replaceGoal(withTokensUsed(goal, spentTokens, this.deps.now()))
  }

  private childEvent(child: ChildRecord, event: AgentEvent, wasIdleChecked = false): void {
    if (
      !wasIdleChecked &&
      event.type === 'turnCompleted' &&
      event.terminal === COMPLETED &&
      this.enabledExtensionHooks().some((hook) => hook.event === 'TeammateIdle')
    ) {
      void this.keepIdleChild(child)
        .then((kept) => {
          if (!kept) this.childEvent(child, event, true)
        })
        .catch(() => {
          this.deps.log.warn('A background TeammateIdle hook failed')
          this.childEvent(child, event, true)
        })
      return
    }
    if (event.type === 'turnStarted') {
      child.evidence = {
        attempt: (child.evidence.attempts?.length ?? 0) + 1,
        attempts: child.evidence.attempts ?? [],
        inFlight: true,
      }
      child.chargedGoalId = isGoalActive(this.goal) ? this.goal.goal_id : undefined
    } else if (event.type === 'tokenUsage') {
      const latest = child.session.usage
      const inputDelta = latest.inputTokens - child.usage.inputTokens
      const outputDelta = latest.outputTokens - child.usage.outputTokens
      const cachedDelta = latest.cachedTokens - child.usage.cachedTokens
      // The child charged its own calls to this conversation's running total
      // as they reported. Here its deltas update the displayed totals only.
      const costUsd = Usd.from(child.session.usageCostUsd)
        .subtract(Usd.from(child.costUsd))
        .toAmount()
      child.costUsd = child.session.usageCostUsd
      // One source for cost: the child's settled dollars join the answer
      // tally at the child's own models, never repriced here. A child with
      // no displayable price hides the tally, as its tokens do.
      child.mark = foldChildCost(this.tally, child.session.tally, child.mark)
      const nextUsage = {
        inputTokens: this.usage.inputTokens + inputDelta,
        outputTokens: this.usage.outputTokens + outputDelta,
        cachedTokens: this.usage.cachedTokens + cachedDelta,
        reasoningTokens:
          this.usage.reasoningTokens + latest.reasoningTokens - child.usage.reasoningTokens,
      }
      if (
        [...Object.values(nextUsage), nextUsage.inputTokens + nextUsage.outputTokens].some(
          (value) => !(Number.isFinite(value) && value >= 0),
        )
      ) {
        this.deps.log.warn('Child usage whose totals or cost are not finite was ignored')
        child.usage = { ...latest }
        return
      }
      this.chargeChildGoal(child, inputDelta + outputDelta)
      if (this.active?.turnId === child.parentTurnId) {
        this.turnCostUsd = sumUsd(this.turnCostUsd, costUsd)
      }
      this.usage = nextUsage
      child.usage = { ...latest }
      this.emitUsage()
      this.updateChild(child)
      return
    }
    if (event.type === 'turnCompleted') {
      child.resourceLease?.complete(true)
      child.resourceLease = undefined
      child.resourceStop = undefined
      child.chargedGoalId = undefined
      child.session.childTaskGrant = undefined
      if (child.nextTaskGrant !== undefined) {
        child.session.childTaskGrant = child.nextTaskGrant
        child.nextTaskGrant = undefined
      }
      this.releaseSettledSearchQuotes()
      child.terminal = event.terminal
      if (child.state !== 'closed' && child.state !== 'interrupted') {
        child.state = 'result_ready'
      }
      const reply = child.session.transcript.findLast(
        (entry) => entry.turnId === event.turnId && entry.item.kind === 'agentMessage',
      )
      const isTaskRefusal = event.errorKind?.startsWith('subagent_') === true
      const replied = child.session.hookReplyFor(event.turnId) ?? reply?.item.text
      const text =
        (isTaskRefusal ? event.reason : (replied ?? event.reason)) ??
        MODEL_API_MODEL_TEXT.subagentNoReply
      const modelText = isTaskRefusal ? (modelChildFailure(event.errorKind, text) ?? text) : text
      child.result = {
        summary: text.slice(0, SUBAGENT_SUMMARY_MAX_CHARS),
        // The full text stays on the result: the push below clips it with a
        // notice, and `subagent_read_result` returns it whole.
        ...(text !== '' && { text }),
        ...(event.errorKind !== undefined && { errorKind: event.errorKind }),
      }
      if (text.length > SUBAGENT_RESULT_TEXT_MAX_CHARS) {
        this.emit({
          type: 'backendNotice',
          level: 'warning',
          text: `${child.id}: ${fill(UI_TEXT.subagentResultClipped, {
            kept: SUBAGENT_RESULT_TEXT_MAX_CHARS,
            total: text.length,
          })}`,
        })
      }
      if (child.state === 'interrupted') {
        child.evidence = { ...child.evidence, inFlight: false, waiting: 'interrupted' }
      } else {
        const items = child.session.transcript
          .filter((entry) => entry.turnId === event.turnId)
          .map((entry) => entry.item)
        const terminalStop = agentStopReason(event.terminal)
        const stopReason =
          child.session.outcomeStopReason ?? (terminalStop === 'unknown' ? 'normal' : terminalStop)
        const evidence = finishedAgentEvidence(
          items,
          child.session.todoTurnId === event.turnId ? child.session.todos : [],
          stopReason,
          child.session.checkCommands(),
        )
        if (child.session.responseIncomplete) evidence.reportedComplete = false
        const receipt = buildAgentReceipt(items, evidence, text)
        child.evidence = {
          ...evidence,
          attempt: child.evidence.attempt ?? 1,
          attempts: [
            ...(child.evidence.attempts ?? []),
            {
              number: child.evidence.attempt ?? 1,
              outcome: endedOutcome({ status: event.terminal, evidence }),
              receipt,
            },
          ],
        }
      }
      // The automatic push of one child's result to the parent model: the
      // full text stays on the result (readable through
      // `subagent_read_result` and the child's transcript); the push
      // carries the bounded slice and says so, with both counts, instead
      // of slicing silently.
      const isPushClipped = modelText.length > SUBAGENT_RESULT_TEXT_MAX_CHARS
      const envelope = JSON.stringify({
        ...child.result,
        summary: modelText.slice(0, SUBAGENT_SUMMARY_MAX_CHARS),
        text: isPushClipped ? modelText.slice(0, SUBAGENT_RESULT_TEXT_MAX_CHARS) : modelText,
      })
      const pushed = `${MODEL_API_MODEL_TEXT.subagentResult}\n${child.id}: ${envelope}`
      this.pendingChildResults.push({
        childId: child.id,
        // TOOLCAP: the reply enters through the bound; a cut keeps its spill.
        text: this.noteChildCut(
          child.id,
          isPushClipped
            ? `${pushed} ${fill(MODEL_API_MODEL_TEXT.subagentResultClipped, { kept: SUBAGENT_RESULT_TEXT_MAX_CHARS, total: modelText.length })}`
            : pushed,
        ),
        revision: child.policyRevision,
      })
      this.emit(event)
      this.updateChild(child)
      if (child.followupAfterStop !== undefined) {
        child.pendingMessages.push(child.followupAfterStop)
        child.followupAfterStop = undefined
        child.state = 'queued'
      }
      this.startQueuedChildren()
      return
    }
    if (!FORWARDED_CHILD_EVENTS.has(event.type)) {
      return
    }

    if (['approvalRequested', 'questionRequested', 'elicitationRequested'].includes(event.type)) {
      child.evidence = {
        ...child.evidence,
        waiting: event.type === 'approvalRequested' ? 'approval' : 'input',
      }
      this.updateChild(child)
    } else if (['approvalResolved', 'questionSettled', 'elicitationSettled'].includes(event.type)) {
      child.evidence = { ...child.evidence, waiting: undefined }
      this.updateChild(child)
    }
    this.emit(event)
  }

  /** A hidden continuation uses the original consent and its remaining request bound. */
  private canContinueChild(child: ChildRecord, grant: ChildTaskGrant): boolean {
    return (
      !this.isDisposed &&
      !this.isHostClosing() &&
      child.state === 'running' &&
      this.children.get(child.id) === child &&
      child.session.childTaskGrant === grant &&
      child.nextTaskGrant === undefined
    )
  }

  /**
  A hook may keep an idle teammate working for as many rounds as the work
  needs: no count of ours stops the keeps (D121). Every keep stays visible
  as its own notice, and the grant, the hook verdict and Stop still end it.
  */
  private async keepIdleChild(child: ChildRecord): Promise<boolean> {
    let siblings = 0
    for (const other of this.children.values()) {
      if (other === child || other.state !== 'running') continue
      siblings += 1
    }
    const grant = child.session.childTaskGrant
    if (siblings === 0 || grant === undefined || !this.canContinueChild(child, grant)) return false
    const verdict = await this.fireExtensionHooks(
      'TeammateIdle',
      undefined,
      teammateIdleFields({ name: child.id, siblingsRunning: siblings }),
      child.id,
      undefined,
    )
    if (verdict?.keepWorking !== true || !this.canContinueChild(child, grant)) return false
    const route = await this.attemptBillingRoute(child.session.modelId, 'subagents')
    const keyDigest =
      route === undefined
        ? await this.client.currentKeyDigest()
        : billingKeyDigest(route.credential)
    if (
      this.childGrantRefusal(grant, keyDigest, child.session.modelId) !== undefined ||
      !this.canContinueChild(child, grant)
    )
      return false
    const reason = verdict.keepReason ?? MODEL_API_MODEL_TEXT.hookTeammateContinue
    await child.session.submitTurn(
      [{ type: 'text', text: reason }],
      undefined,
      false,
      undefined,
      true,
    )
    this.emit({
      type: 'backendNotice',
      level: 'info',
      text: fill(UI_TEXT.hookTeammateKept, { name: child.id, reason }),
    })
    return true
  }

  private installChildGrant(child: ChildRecord, grant: ChildTaskGrant): void {
    if (child.session.activeTurnId === undefined) {
      child.session.childTaskGrant = grant
    } else {
      child.nextTaskGrant = grant
    }
  }

  /**
  The custom agent a spawn names (M76): undefined when it names none, or
  why it cannot run. Restricted Mode offers none. A name resolves only
  when every root of higher precedence than its definition loaded: one
  that did not refuses the name, naming that root, and a broader lower
  definition never stands in for it (RV70x).
  */
  private spawnAgentOf(
    agentId: string | undefined,
  ): { readonly agent: AgentDefinition | undefined } | { readonly refusal: ToolOutcome } {
    if (agentId === undefined) {
      return { agent: undefined }
    }
    // Agent files load only in a trusted workspace; a session that began
    // trusted and lost it offers none either (Restricted Mode, D13).
    if (!this.deps.isWorkspaceTrusted()) {
      return { refusal: subagentFailure(MODEL_API_MODEL_TEXT.agentRestrictedMode) }
    }
    const resolved = this.context.agent(agentId)
    if (resolved.kind === 'found') {
      return { agent: resolved.agent }
    }
    if (resolved.kind === 'unknown') {
      return { refusal: subagentFailure(`unknown agent "${agentId}"`) }
    }
    const { hole } = resolved
    return {
      refusal: subagentFailure(
        fill(MODEL_API_MODEL_TEXT.agentUnloaded, {
          id: agentId,
          source: AGENT_SOURCE_LABELS[hole.source],
        }),
        fill(UI_TEXT.agentUnloaded, { id: agentId, path: hole.path }),
      ),
    }
  }

  /**
  The tools a spawn with this agent keeps: its list met with the tools a
  child is offered (M76), undefined for the session's own set, or an error
  when they meet nothing.
  */
  private agentToolAllowlist(
    agent: AgentDefinition | undefined,
  ): { readonly tools: readonly string[] | undefined } | { readonly error: string } {
    const tools = narrowTools(this.offeredToolNames(), agent?.tools)
    return agent !== undefined && tools?.length === 0
      ? { error: `agent "${agent.id}" names no tools this session offers` }
      : { tools }
  }

  /**
  A spawn under a `command_id` already used (M76 review, RV70x): an exact
  retry (the same role, objective and agent) answers with that child's id
  and state before any new-child admission, since it starts nothing and
  needs none of a new child's capabilities; another task under the id is
  refused. Undefined when the id is new or absent.
  */
  private existingSpawn(args: SpawnArgs): ToolOutcome | undefined {
    const prior =
      args.command_id === undefined ? undefined : this.spawnCommands.get(args.command_id)
    const child = prior === undefined ? undefined : this.childById(prior)
    if (child === undefined) {
      return undefined
    }
    if (
      child.role !== args.role ||
      child.objective !== args.objective ||
      child.agentId !== args.agent
    ) {
      return subagentFailure('command_id was already used for a different spawn')
    }
    return {
      output: JSON.stringify({
        subagent_id: child.id,
        state: child.state,
        child_session_id: child.session.sessionId,
      }),
      visibleOutput: `${child.role}: ${childStateLabel(child.state)}`,
    }
  }

  /**
  A new child's static admission (M76 review, RV70x): what its arguments
  ask for (isolation), the conversation's limit, the agent it names and
  the tools that agent meets, then its task's paid gates. Nothing here
  waits, and a spawn any of it refuses is asked nothing.
  */
  private admitNewSpawn(
    call: FunctionCallItem,
    args: SpawnArgs,
  ):
    | { readonly agent: AgentDefinition | undefined; readonly task: SubagentTaskConfirmation }
    | { readonly refusal: CallResult } {
    if (args.worktree_isolation !== undefined && args.worktree_isolation !== false) {
      return {
        refusal: {
          outcome: subagentFailure('worktree isolation is unavailable on this backend'),
          isRejected: false,
        },
      }
    }
    const named = this.spawnAgentOf(args.agent)
    if ('refusal' in named) {
      return { refusal: { outcome: named.refusal, isRejected: true } }
    }
    // A list that meets none of the offered tools can never run.
    const tools = this.agentToolAllowlist(named.agent)
    if ('error' in tools) {
      return { refusal: { outcome: subagentFailure(tools.error), isRejected: true } }
    }
    const task = this.childTaskFor(call, named.agent)
    if (task === undefined) {
      return {
        refusal: { outcome: subagentFailure('invalid subagent_spawn arguments'), isRejected: true },
      }
    }
    const gate = this.childTaskGate(task.modelId)
    return gate === undefined
      ? { agent: named.agent, task }
      : { refusal: { outcome: childTaskFailure(gate), isRejected: true } }
  }

  /** Every new task buys a fresh grant; a running note does not. */
  private childTaskFor(
    call: FunctionCallItem,
    agent: AgentDefinition | undefined,
  ): SubagentTaskConfirmation | undefined {
    if (call.name === MODEL_API_SUBAGENT_TOOLS.spawn) {
      const parsed = spawnArgs.safeParse(argumentsOf(call))
      return parsed.success
        ? {
            role: parsed.data.role,
            objective: parsed.data.objective,
            modelId: resolveAgentModel(this.modelId, agent?.model),
          }
        : undefined
    }
    if (call.name !== MODEL_API_SUBAGENT_TOOLS.sendMessage) {
      return undefined
    }
    const parsed = sendMessageArgs.safeParse(argumentsOf(call))
    const child = parsed.success ? this.childById(parsed.data.subagent_id) : undefined
    if (
      child === undefined ||
      child.state === 'closed' ||
      child.state === 'queued' ||
      (child.state === 'running' && parsed.success && parsed.data.interrupt !== true)
    ) {
      return undefined
    }
    return {
      role: child.role,
      objective: parsed.success ? parsed.data.message : child.objective,
      // A follow-up continues the child's own run: a custom agent's model, not the session's.
      modelId: child.session.modelId,
    }
  }

  private childGrantRefusal(
    grant: ChildTaskGrant,
    keyDigest: string | undefined,
    childModelId: string,
  ): ChildTaskRefusal | undefined {
    const run = this.unattendedChildAuthority(grant)
    if (run !== undefined) {
      this.refuseChildTask(run)
      return 'consentDeclined'
    }
    if (this.isDisposed) {
      return 'consentDeclined'
    }
    if (this.permissions.currentMode === 'denyUnmatched') {
      return 'planMode'
    }
    if (!this.deps.isPaidFeatureOn('subagents')) {
      return 'paidOff'
    }
    if (modelApiPaidTier(grant.modelId) === undefined) {
      return 'tariffUnknown'
    }
    // A confidential workspace enabled after the grant still blocks a
    // contributor-tier child at validation and at queued start (M76 review).
    if (grant.modelId.endsWith(CONTRIBUTOR_MODEL_SUFFIX) && this.deps.isConfidentialWorkspace()) {
      return 'contributorBlocked'
    }
    if (childModelId !== grant.modelId || this.modelId !== grant.parentModelId) {
      return 'modelChanged'
    }
    if (keyDigest !== grant.keyDigest) {
      return 'keyChanged'
    }
    return grant.goalId !== undefined &&
      (!isGoalActive(this.goal) || this.goal.goal_id !== grant.goalId)
      ? 'goalEnded'
      : undefined
  }

  /** All child admission routes read the originating task, then its live caller. */
  private unattendedChildAuthority(grant?: ChildTaskGrant): UnattendedRun | undefined {
    return (
      grant?.scheduleAuthority?.run ??
      this.getScheduledRun() ??
      (this.isSubagent ? this.parentSession?.getScheduledRun() : undefined)
    )
  }

  private refuseChildTask(run: UnattendedRun): void {
    run.refuse(
      {
        id: this.deps.newId(),
        class: 'paidExtra',
        tool: 'subagents',
        paths: [],
        requiresAsking: false,
        protectedPath: false,
      },
      run.modelText.paidRefused,
    )
  }

  /**
  A child task's paid gates, checked before anything is asked: paid
  subagents on, a goal with budget left, a verified price, and (a model a
  custom agent names passes the checks of the user's own choice, M76) no
  contributor model in a confidential workspace.
  */
  private childTaskGate(modelId: string): ChildTaskRefusal | undefined {
    const run = this.unattendedChildAuthority()
    if (run !== undefined) {
      this.refuseChildTask(run)
      return 'consentDeclined'
    }
    if (!this.deps.isPaidFeatureOn('subagents')) {
      return 'paidOff'
    }
    if (this.goal?.status === GOAL_STATUS.budgetLimited) {
      return 'goalEnded'
    }
    if (modelApiPaidTier(modelId) === undefined) {
      return 'tariffUnknown'
    }
    return modelId.endsWith(CONTRIBUTOR_MODEL_SUFFIX) && this.deps.isConfidentialWorkspace()
      ? 'contributorBlocked'
      : undefined
  }

  /** The grant a child task's consent buys: what its rechecks compare the session against. */
  private async newChildGrant(modelId: string): Promise<ChildTaskGrant> {
    const scheduleRun = this.unattendedChildAuthority()
    const parentModelId = this.modelId
    const goalId = isGoalActive(this.goal) ? this.goal.goal_id : undefined
    const isWebSearchAllowed =
      this.active?.isWebSearchAllowed ?? this.deps.isPaidUseRemembered('webSearch')
    const resolved = await this.resolveModel(modelId)
    const route = await this.attemptBillingRoute(modelId, 'subagents')
    return {
      modelId,
      parentModelId,
      keyDigest:
        route === undefined
          ? await resolved.client.currentKeyDigest()
          : billingKeyDigest(route.credential),
      ...(scheduleRun !== undefined && {
        scheduleAuthority: {
          owner: this.owner,
          token: this.owner.token(),
          run: scheduleRun,
        },
      }),
      goalId,
      isWebSearchAllowed,
      ...(this.approvedSearchQuote !== undefined && { searchQuote: this.approvedSearchQuote }),
    }
  }

  /**
  Everything a wait may have changed (M76 review, RV70x), checked after
  each wait of a child task's admission and once more before it starts:
  the workspace's trust for a custom agent; the grant's gates (Plan, paid
  subagents on, the price, a contributor model in a confidential
  workspace, the model, the key, the goal); and the tools the agent meets.
  Only the key's read waits, first: the checks after it are synchronous,
  so the next question, popup or start sees what they saw.
  */
  private async recheckAdmission(
    grant: ChildTaskGrant,
    agent: AgentDefinition | undefined,
  ): Promise<ChildAdmission | { readonly refusal: ToolOutcome }> {
    let keyDigest: string | undefined
    try {
      const resolved = await this.resolveModel(grant.modelId)
      const route = await this.attemptBillingRoute(grant.modelId, 'subagents')
      keyDigest =
        route === undefined
          ? await resolved.client.currentKeyDigest()
          : billingKeyDigest(route.credential)
    } catch (error: unknown) {
      if (!(error instanceof MissingApiKeyError)) {
        throw error
      }
    }
    if (agent !== undefined && !this.deps.isWorkspaceTrusted()) {
      return { refusal: subagentFailure(MODEL_API_MODEL_TEXT.agentRestrictedMode) }
    }
    const refusal = this.childGrantRefusal(grant, keyDigest, grant.modelId)
    if (refusal !== undefined) {
      return { refusal: childTaskFailure(refusal) }
    }
    const tools = this.agentToolAllowlist(agent)
    return 'error' in tools
      ? { refusal: subagentFailure(tools.error) }
      : { grant, tools: tools.tools }
  }

  /**
  A child task's admission past its static checks, in one order (M76
  review, RV70x): the grant (the key's read), then each wait in turn, with
  recheckAdmission after every one, so no question or popup is shown for
  a task an earlier wait already made invalid. The caller starts the child
  on the last recheck's result with nothing awaited between them.
  */
  private async consentToChildTask(
    task: SubagentTaskConfirmation,
    agent: AgentDefinition | undefined,
    waits: readonly AdmissionWait[],
  ): Promise<ChildAdmission | { readonly refusal: ToolOutcome }> {
    const grant = {
      ...(await this.newChildGrant(task.modelId)),
      paidRequest: { feature: 'subagents' as const, task },
    }
    let checked = await this.recheckAdmission(grant, agent)
    for (const wait of waits) {
      if ('refusal' in checked) {
        return checked
      }
      const refusal = await wait()
      if (refusal !== undefined) {
        return { refusal }
      }
      checked = await this.recheckAdmission(grant, agent)
    }
    return checked
  }

  /**
  The contributor yes a child task's model needs (M76): asked for every
  spawn, and for a follow-up when this session was never given it (a
  child resumed in a new window). No wait for any other model. A Stop
  preempts the modal mid-turn like any wait.
  */
  private contributorWaits(
    modelId: string,
    isSpawn: boolean,
    signal: AbortSignal | undefined,
  ): readonly AdmissionWait[] {
    if (
      !modelId.endsWith(CONTRIBUTOR_MODEL_SUFFIX) ||
      (!isSpawn && this.confirmedContributorModels.has(modelId))
    ) {
      return []
    }
    return [
      async () => {
        const asking = this.deps.confirmContributorModel(modelId)
        const isConfirmed =
          signal === undefined ? await asking : await unlessStopped(asking, signal)
        if (isConfirmed) {
          this.confirmedContributorModels.add(modelId)
        }
        return isConfirmed ? undefined : childTaskFailure('consentDeclined')
      },
    ]
  }

  /**
  What a model's child task asks through (M48, M58, M76): the contributor
  yes when its model needs one, the PermissionRequest hooks (which may
  deny a paid task, never allow it), then the paid-use popup. It asks even
  when subagents are allowed always for a model other than the session's,
  since "always" was given for the model the user saw priced (D48), and
  whenever a hook demands a question.
  */
  private modelChildTaskWaits(
    call: FunctionCallItem,
    signal: AbortSignal,
    task: SubagentTaskConfirmation,
    isSpawn: boolean,
    shouldForceApproval: boolean,
  ): readonly AdmissionWait[] {
    return [
      ...this.contributorWaits(task.modelId, isSpawn, signal),
      async () => {
        const hook = await this.permissionRequestHook(call, signal)
        return hook.blockedReason === undefined
          ? undefined
          : refusedOutcome(call, hook.blockedReason, true)
      },
      async () => {
        const isAllowed = await this.askPaidUse(
          call,
          signal,
          { feature: 'subagents', task },
          shouldForceApproval || task.modelId !== this.modelId,
        )
        return isAllowed ? undefined : childTaskFailure('consentDeclined')
      },
    ]
  }

  /** A user-owned follow-up or reopen gets the paid-use popup (M58), admitted in the same order. */
  private async confirmOwnerChildTask(
    child: ChildRecord,
    objective: string,
  ): Promise<ChildTaskGrant> {
    // A follow-up continues the child's own run: a custom agent's model, not the session's.
    const task: SubagentTaskConfirmation = {
      role: child.role,
      objective,
      modelId: child.session.modelId,
    }
    const gate = this.childTaskGate(task.modelId)
    const admitted =
      gate === undefined
        ? await this.consentToChildTask(task, undefined, [
            ...this.contributorWaits(task.modelId, false, undefined),
            async () => {
              // "Always" was given for the model the user saw priced: a child
              // on another one (an agent file named it) asks again (M76, D48).
              const decision = await this.deps.allowsPaidUse(
                { feature: 'subagents', task },
                task.modelId !== this.modelId,
                this.askingSessionId,
              )
              return decision === true ? undefined : childTaskFailure('consentDeclined')
            },
          ])
        : { refusal: childTaskFailure(gate) }
    if ('refusal' in admitted) {
      throw new Error(admitted.refusal.visibleOutput)
    }
    return admitted.grant
  }

  /** The exact task text sent after queued notes are added to a child turn. */
  private queuedChildTask(child: ChildRecord, additions: readonly string[]): string {
    const parts = child.session.turnCount === 0 ? [child.objective, ...additions] : additions
    return parts.join('\n\n') || MODEL_API_MODEL_TEXT.subagentResume
  }

  /** Starts queued children in spawn order, bounded by the Model API capacity. */
  private async startResourceChild(child: ChildRecord, task: string): Promise<void> {
    const stop = new AbortController()
    child.resourceStop = stop
    try {
      const resource = await admitResource('subagent', stop.signal, 'background')
      const grant = child.session.childTaskGrant
      if (
        grant === undefined ||
        this.isDisposed ||
        child.state !== 'running' ||
        stop.signal.aborted ||
        child.resourceStop !== stop ||
        this.childGrantRefusal(grant, grant.keyDigest, child.session.modelId) !== undefined
      ) {
        resource?.complete(true)
        throw new Error('Subagent admission expired')
      }
      child.resourceLease = resource
      await inResourceClass(
        'background',
        async () =>
          await child.session.sendTurn(
            [{ type: 'text', text: `${MODEL_API_MODEL_TEXT.subagentObjective}\n\n${task}` }],
            task,
          ),
      )
    } catch {
      if (child.resourceStop !== stop) return
      child.resourceLease?.complete(true)
      child.resourceLease = undefined
      child.resourceStop = undefined
      if (child.state === 'interrupted' && child.followupAfterStop !== undefined) {
        child.pendingMessages.push(child.followupAfterStop)
        child.followupAfterStop = undefined
        child.state = 'queued'
        this.startQueuedChildren()
      }
      if (child.state === 'running') {
        child.state = 'closed'
        child.terminal = CANCELLED
        this.updateChild(child)
        this.startQueuedChildren()
      }
    }
  }

  private startQueuedChildren(): void {
    if (this.isDisposed) {
      return
    }
    let active = 0
    for (const entry of this.children.values()) {
      if (entry.state === 'running' || entry.session.activeTurnId !== undefined) {
        active += 1
      }
    }
    for (const child of this.children.values()) {
      if (active >= this.subagentConcurrency) {
        return
      }
      if (child.state !== 'queued' || child.session.activeTurnId !== undefined) {
        continue
      }
      const grant = child.session.childTaskGrant
      const refusal =
        grant === undefined
          ? 'consentDeclined'
          : this.childGrantRefusal(grant, grant.keyDigest, child.session.modelId)
      if (refusal !== undefined) {
        const messages = childTaskMessages(refusal)
        child.state = 'closed'
        child.terminal = FAILED
        child.result = {
          summary: messages.visible,
          text: messages.visible,
          errorKind: `subagent_${refusal}`,
        }
        child.pendingMessages.length = 0
        child.session.childTaskGrant = undefined
        this.pendingChildResults.push({
          childId: child.id,
          // TOOLCAP: the reply enters through the bound; a cut keeps its spill.
          text: this.noteChildCut(
            child.id,
            `${MODEL_API_MODEL_TEXT.subagentResult}\n${child.id}: ${JSON.stringify({ summary: messages.model, text: messages.model, errorKind: `subagent_${refusal}` })}`,
          ),
          revision: child.policyRevision,
        })
        this.updateChild(child)
        continue
      }
      active += 1
      child.state = 'running'
      child.result = undefined
      child.terminal = undefined
      const additions = child.pendingMessages.splice(0)
      const task = this.queuedChildTask(child, additions)
      this.updateChild(child)
      void this.startResourceChild(child, task)
    }
  }

  /**
  subagent_spawn's admission, in one order (M76 review, RV70x):
  1. the mode (Plan refuses every spawn, a retry included), then a
     `command_id` already used: an exact retry answers with its child
     before any new-child admission, another task under it is refused;
  2. a new child's static admission (admitNewSpawn), which waits on
     nothing: isolation, the limit, the agent and its tools, the paid gates;
  3. the waits (the contributor yes, the PermissionRequest hooks, the
     paid-use popup), each followed by recheckAdmission;
  4. the child starts on what the last recheck admitted, the mode judged
     once more and the file policy's revision taken (M78), with nothing
     awaited in between.
  */
  private async decideAndRunSpawn(
    turnId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    shouldForceApproval: boolean,
    slot: AdmissionSlot,
  ): Promise<CallResult> {
    const parsed = spawnArgs.safeParse(argumentsOf(call))
    if (!parsed.success) {
      return { outcome: subagentFailure('invalid subagent_spawn arguments'), isRejected: true }
    }
    const query: PermissionQuery = { toolName: call.name, toolClass: 'spawn' }
    const judgement = this.judgementWithHook(query, shouldForceApproval)
    if (judgement.verdict === 'deny') {
      return await this.refused(call, judgement, signal)
    }
    const existing = this.existingSpawn(parsed.data)
    if (existing !== undefined) {
      return { outcome: existing, isRejected: false }
    }
    const admitted = this.admitNewSpawn(call, parsed.data)
    if ('refusal' in admitted) {
      return admitted.refusal
    }
    const consent = await this.consentToChildTask(
      admitted.task,
      admitted.agent,
      this.modelChildTaskWaits(call, signal, admitted.task, true, shouldForceApproval),
    )
    if ('refusal' in consent) {
      return { outcome: consent.refusal, isRejected: true }
    }
    let child: ChildRecord | undefined
    return await this.throughPlaybook(
      'subagent',
      undefined,
      async (): Promise<CallResult> => {
        // The waits may have changed the mode: judged again, as every call is
        // after its card, and the child runs under the policy revision of now.
        signal.throwIfAborted()
        const current = this.permissions.judge(query, this.policy())
        if (
          current.verdict === 'deny' ||
          (judgement.verdict === 'allow' && current.verdict === 'ask')
        ) {
          return await this.refused(call, current, signal)
        }
        const admission = this.admitted(query, current)
        slot.admission = admission
        const [outcome, started] = this.spawnChild(
          parsed.data,
          turnId,
          consent,
          admitted.agent,
          admission.revision,
        )
        child = started
        return { outcome, isRejected: false }
      },
      () => child,
      (reason, shown) => ({ outcome: subagentFailure(reason, shown), isRejected: true }),
    )
  }

  /**
  New work for a child goes through the window's playbook where the host
  has one (M116, PLAN.md D96.16); without one `start` simply runs. `start`
  runs once the round is admitted, and what it throws is thrown on as it
  is. A refusal is the tool call's own failure, with the playbook's reason
  for the model and for the row, and nothing starts. The round ends with
  the result of the child `started` names; a child stopped for a follow-up
  that has not begun yet has no result.
  */
  private throughPlaybook<T>(
    kind: 'subagent' | 'delegate',
    targetId: string | undefined,
    start: () => Promise<T>,
    started: () => ChildRecord | undefined,
    refused: (reason: string, shown: string) => T,
  ): Promise<T> {
    return (
      this.deps.playbook?.(
        kind,
        this.sessionId,
        targetId,
        start,
        (wake) => {
          const child = started()
          const isOver =
            child === undefined ||
            (child.followupAfterStop === undefined && CHILD_RESULT_STATES.has(child.state))
          // Woken on the child's changes for as long as its work is not over.
          child?.waiters[isOver ? 'delete' : 'add'](wake)
          return isOver
        },
        refused,
      ) ?? start()
    )
  }

  /**
  Starts a child decideAndRunSpawn admitted, on what its last recheck
  found, with nothing awaited since. A custom agent narrows the run to its
  prompt, tools, model, effort and permissions; what it asks beyond the
  session is refused, never widened (M76). Answers the call's outcome and
  the child it started.
  */
  private spawnChild(
    args: SpawnArgs,
    turnId: string,
    admission: ChildAdmission,
    spawnAgent: AgentDefinition | undefined,
    policyRevision: string,
  ): readonly [ToolOutcome, ChildRecord] {
    const { grant } = admission
    const modelId = grant.modelId
    const mode = this.isSideChat
      ? 'denyUnmatched'
      : narrowApprovalMode(this.permissions.currentMode, spawnAgent?.approvalMode)
    const id = `${SUBAGENT_ID_PREFIX}${String(this.children.size + 1)}`
    const child = new ModelApiSession(
      `${this.sessionId}:${id}`,
      modelId,
      mode,
      this.deps,
      () => {
        this.touch()
      },
      // A child snapshot lives in its parent's stored session.
      (kind) => this.onPersisted(kind),
      NO_CHILD_DISPOSAL,
      this.isHostClosing,
      true,
      this,
      id,
      this.hooks,
      'startup',
      this.isSideChat,
      this.workspaceEdits,
      spawnAgent === undefined
        ? undefined
        : {
            id: spawnAgent.id,
            source: spawnAgent.source,
            prompt: spawnAgent.body,
            toolAllowlist: admission.tools,
            effort: resolveAgentEffort(modelId, spawnAgent.effort, 'modelApi'),
            approvalMode: spawnAgent.approvalMode,
            permissionMode: spawnAgent.permissionMode,
          },
      isReviewerRole(args.role),
      // A subagent shares its parent's extension snapshot (M91 lane E).
      this.extensionHooks,
    )
    child.childTaskGrant = grant
    child.topTurn = { checkpoint: this.active?.checkpoint }
    const record: ChildRecord = {
      id,
      role: args.role,
      objective: args.objective,
      agentId: spawnAgent?.id,
      itemId: this.deps.newId(),
      parentTurnId: turnId,
      session: child,
      startedAt: this.deps.now(),
      state: 'queued',
      evidence: { attempt: 1, attempts: [] },
      result: undefined,
      terminal: undefined,
      usage: { inputTokens: 0, outputTokens: 0, cachedTokens: 0, reasoningTokens: 0 },
      chargedGoalId: undefined,
      costUsd: Usd.from(0).toAmount(),
      mark: child.tally.cost,
      waiters: new Set(),
      pendingMessages: [],
      followupAfterStop: undefined,
      nextTaskGrant: undefined,
      revision: 0,
      policyRevision,
    }
    child.onEvent((event) => {
      this.childEvent(record, event)
    })
    this.children.set(id, record)
    if (args.command_id !== undefined) {
      this.spawnCommands.set(args.command_id, id)
    }
    const row = this.childSnapshot(record)
    this.recordTranscript(turnId, row)
    this.emit({ type: 'itemStarted', item: row })
    this.startQueuedChildren()
    return [
      {
        output: JSON.stringify({
          subagent_id: id,
          state: record.state,
          child_session_id: child.sessionId,
        }),
        visibleOutput: `${record.role}: ${childStateLabel(record.state)}`,
      },
      record,
    ]
  }

  private childById(id: string): ChildRecord | undefined {
    return this.children.get(id)
  }

  private async waitForChild(
    child: ChildRecord,
    timeoutMs: number,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    if (signal.aborted) {
      throw new AbortedError()
    }
    if (CHILD_RESULT_STATES.has(child.state)) {
      return {
        output: JSON.stringify({ subagent_id: child.id, state: child.state, result: child.result }),
        visibleOutput: visibleChildResultText(child.result) ?? childStateLabel(child.state),
        touched: childResultsTouched([child]),
      }
    }
    const state = await new Promise<'ready' | 'timeout' | 'aborted'>((resolve) => {
      const finish = (value: 'ready' | 'timeout' | 'aborted') => {
        clearTimeout(timer)
        child.waiters.delete(wake)
        signal.removeEventListener('abort', abort)
        resolve(value)
      }
      const wake = () => {
        if (CHILD_RESULT_STATES.has(child.state)) {
          finish('ready')
        }
      }
      const abort = () => {
        finish('aborted')
      }
      const timer = setTimeout(() => {
        finish('timeout')
      }, timeoutMs)
      child.waiters.add(wake)
      signal.addEventListener('abort', abort, { once: true })
      wake()
    })
    if (state === 'aborted') {
      throw new AbortedError()
    }
    return {
      output: JSON.stringify({
        subagent_id: child.id,
        state: child.state,
        timed_out: state === 'timeout',
        result: child.result,
      }),
      visibleOutput: visibleChildResultText(child.result) ?? childStateLabel(child.state),
      touched: childResultsTouched([child]),
    }
  }

  /** The subagent tools but spawn, which decideAndRunSpawn admits and starts. */
  private async runSubagentTool(
    call: FunctionCallItem,
    signal: AbortSignal,
    grant?: ChildTaskGrant,
  ): Promise<ToolOutcome> {
    if (this.isSubagent) {
      return subagentFailure('a subagent cannot spawn or control other subagents')
    }
    const args = argumentsOf(call)
    if (call.name === MODEL_API_SUBAGENT_TOOLS.status) {
      const parsed = statusArgs.safeParse(args)
      if (!parsed.success) {
        return subagentFailure('invalid subagent_status arguments')
      }
      if (parsed.data.subagent_id !== undefined && !this.children.has(parsed.data.subagent_id)) {
        return subagentFailure('unknown subagent')
      }
      const children: {
        subagent_id: string
        role: string
        objective: string
        state: SubagentState
        result: ChildRecord['result']
      }[] = []
      const listed: ChildRecord[] = []
      for (const child of this.children.values()) {
        if (parsed.data.subagent_id !== undefined && child.id !== parsed.data.subagent_id) {
          continue
        }
        const statusFilter = parsed.data.status_filter
        if (statusFilter && statusFilter !== 'all' && child.state !== statusFilter) {
          continue
        }
        listed.push(child)
        children.push({
          subagent_id: child.id,
          role: child.role,
          objective: child.objective,
          state: child.state,
          result: child.result,
        })
      }
      return {
        output: JSON.stringify({ subagents: children }),
        visibleOutput: plural(UI_TEXT.agentsCount, children.length),
        touched: childResultsTouched(listed),
      }
    }
    if (call.name === MODEL_API_SUBAGENT_TOOLS.wait) {
      const parsed = waitArgs.safeParse(args)
      if (!parsed.success) {
        return subagentFailure('invalid subagent_wait arguments')
      }
      const child = this.childById(parsed.data.subagent_id)
      return child === undefined
        ? subagentFailure('unknown subagent')
        : await this.waitForChild(child, parsed.data.timeout_ms ?? SUBAGENT_WAIT_DEFAULT_MS, signal)
    }
    if (call.name === MODEL_API_SUBAGENT_TOOLS.sendMessage) {
      const run = this.unattendedChildAuthority(grant)
      if (run !== undefined) {
        this.refuseChildTask(run)
        return childTaskFailure('consentDeclined')
      }
      const parsed = sendMessageArgs.safeParse(args)
      if (!parsed.success) {
        return subagentFailure('invalid subagent_send_message arguments')
      }
      const child = this.childById(parsed.data.subagent_id)
      const { interrupt, message } = parsed.data
      /** Whether the message is a new task for the child, in the state it is in now. */
      const isNewTask = () =>
        (interrupt === true && child?.state === 'running') ||
        child?.state === 'interrupted' ||
        child?.state === 'result_ready'
      // The child's state is read where this runs: a playbook's admission may
      // have been waited for.
      const send = async (): Promise<ToolOutcome> => {
        if (child === undefined || child.state === 'closed') {
          return subagentFailure('subagent is unavailable')
        }
        if (isNewTask()) {
          if (grant === undefined) {
            return childTaskFailure('consentDeclined')
          }
          this.installChildGrant(child, grant)
        }
        if (interrupt === true && child.state === 'running') {
          child.followupAfterStop = message
          child.state = 'interrupted'
          child.resourceStop?.abort()
          await child.session.cancel()
        } else if (child.state === 'running') {
          const activeTurnId = child.session.activeTurnId
          if (activeTurnId === undefined) {
            return subagentFailure('subagent turn is settling; retry the message')
          }
          await child.session.steer(activeTurnId, [{ type: 'text', text: message }])
        } else {
          child.pendingMessages.push(message)
          child.state = 'queued'
          this.startQueuedChildren()
        }
        this.updateChild(child)
        return {
          output: JSON.stringify({ subagent_id: child.id, state: child.state }),
          visibleOutput: childStateLabel(child.state),
        }
      }
      // A new task with its consent in hand is a round of its own (M116); a
      // note to a child at work is no new work.
      return grant !== undefined && isNewTask()
        ? await this.throughPlaybook('delegate', child?.id, send, () => child, subagentFailure)
        : await send()
    }
    const parsed = targetArgs.safeParse(args)
    if (!parsed.success) {
      return subagentFailure('invalid subagent target')
    }
    const child = this.childById(parsed.data.subagent_id)
    if (child === undefined) {
      return subagentFailure('unknown subagent')
    }
    if (call.name === MODEL_API_SUBAGENT_TOOLS.readResult) {
      if (child.state !== 'result_ready') {
        return subagentFailure('subagent result is not ready')
      }
      child.state = 'closed'
      this.updateChild(child)
      return {
        output: JSON.stringify({ subagent_id: child.id, result: child.result }),
        visibleOutput: visibleChildResultText(child.result) ?? '',
        touched: childResultsTouched([child]),
      }
    }
    if (call.name === MODEL_API_SUBAGENT_TOOLS.cancel) {
      child.revision += 1
      child.pendingMessages.length = 0
      child.followupAfterStop = undefined
      child.nextTaskGrant = undefined
      child.session.childTaskGrant = undefined
      child.terminal ??= CANCELLED
      child.state = 'closed'
      child.resourceStop?.abort()
      await child.session.cancel()
      this.updateChild(child)
      this.startQueuedChildren()
      return {
        output: JSON.stringify({ subagent_id: child.id, state: child.state }),
        visibleOutput: childStateLabel(child.state),
      }
    }
    return subagentFailure(`unknown tool ${call.name}`)
  }

  /**
  M96 lane T: while an `in-place` worker task runs, the orchestrator's
  tools that can write are refused at call admission ("a worker is writing
  in place"): edits, `rename_symbol`, the shell, `then_run` and `merge`.
  `then_run` rides on the edit tools, so refusing them refuses it.
  */
  private inPlaceRefusalFor(name: string): ToolOutcome | undefined {
    if (this.isSubagent || this.deps.isTeamInPlaceActive?.() !== true) {
      return undefined
    }
    const external = this.externalTool(name)
    return teamInPlaceRefusalFor({
      name,
      capability: classifyTool(name),
      isExternalWriter:
        external?.kind === 'mcp'
          ? !external.ref.isPinnedReadOnly
          : external?.kind === 'ide' && external.tool.annotations?.['readOnlyHint'] !== true,
      isUnknownMcp: external === undefined && name.startsWith('mcp__'),
      detail: UI_TEXT.teamInPlaceOrchestratorRefused,
    })
  }

  /** M96 lane T: the five team tools at call admission. */
  private async runTeamTool(
    name: TeamToolName,
    call: FunctionCallItem,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    if (this.isSubagent || this.teamModeForRequest() !== 'team') {
      const reason = fill(TEAM_BOOTSTRAP_MODEL_TEXT.undeclaredTool, { tool: call.name })
      return { output: reason, visibleOutput: reason, failureReason: reason }
    }
    if (
      (name === 'delegate' || name === 'merge') &&
      !(this.deps.isTeamTrusted?.() ?? this.deps.isWorkspaceTrusted())
    ) {
      return toolFailure(
        this.deps.hostKind === undefined || this.deps.hostKind === 'vscode'
          ? MODEL_API_MODEL_TEXT.shellRestrictedMode
          : MODEL_API_MODEL_TEXT.runtimeNoShell,
      )
    }
    if (
      this.approvalMode === 'denyUnmatched' &&
      (name === 'merge' || (name === 'delegate' && argumentsOf(call)['dry_run'] !== true))
    ) {
      return this.refusedByMode(call).outcome
    }
    const parsed = this.team.parseTeamArgs(name, argumentsOf(call))
    if (!parsed.ok) {
      return {
        output: `Error: ${parsed.reason}`,
        visibleOutput: parsed.reason,
        failureReason: parsed.reason,
      }
    }
    if (name === 'roster') {
      return this.answerRoster()
    }
    const runner = this.deps.teamRunner
    if (name === 'delegate') {
      return await this.runDelegate(parsed.args, runner, signal)
    }
    if (runner === undefined) {
      return this.unavailableTeamTool(name)
    }
    const context = {
      sessionId: this.sessionId,
      approvalMode: this.approvalMode,
      signal,
      orchestratorModelId: this.modelId,
    }
    if (name === 'collect') {
      // Validated above; the wait is clamped to the backend's bound here.
      const reparsed = this.team.collectArgs.safeParse(parsed.args)
      if (!reparsed.success) {
        const reason = TEAM_BOOTSTRAP_MODEL_TEXT.invalidCollectArguments
        return { output: `Error: ${reason}`, visibleOutput: reason, failureReason: reason }
      }
      const { wait_seconds: wait = 0, ...rest } = reparsed.data
      return await runner.collect(
        {
          ...rest,
          wait_seconds: this.team.clampCollectWait(wait, TEAM_COLLECT_WAIT_MAX_SECONDS_ENGINE),
        },
        context,
      )
    }
    return name === 'cancel'
      ? await runner.cancel(parsed.args, context)
      : await runner.merge(parsed.args, context)
  }

  private unavailableTeamTool(name: TeamToolName): ToolOutcome {
    const visible = fill(UI_TEXT.teamRunnerUnavailable, { tool: name })
    return {
      output: this.team.teamRunnerMissing(name),
      visibleOutput: visible,
      failureReason: visible,
    }
  }

  /** M96 lane T: `roster` answers the stable part with the live numbers, direct from the seams. */
  private answerRoster(): ToolOutcome {
    const data = this.deps.teamRosterData?.()
    if (data === undefined) {
      return this.unavailableTeamTool('roster')
    }
    const stable = this.team.buildStableRosterSection(data.stable)
    const live = data.live === undefined ? '' : `\n\n${this.team.buildRosterLive(data.live)}`
    return { output: `${stable}${live}`, visibleOutput: '' }
  }

  /**
  M96 lane T: `delegate` at call admission. A team conversation whose last
  ready distinct entry went away keeps its declared tools, but from the
  next turn `delegate` is refused. `dry_run` answers the plan card without
  starting or spending anything; a retry with the same `command_id` and
  tasks replays the recorded answer. Anything else needs the team runner.
  */
  private async runDelegate(
    args: unknown,
    runner: TeamToolRunner | undefined,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    const parsed = this.team.delegateArgs.safeParse(args)
    if (!parsed.success) {
      const reason = TEAM_BOOTSTRAP_MODEL_TEXT.invalidDelegateArguments
      return { output: `Error: ${reason}`, visibleOutput: reason, failureReason: reason }
    }
    const now = this.deps.teamDecisionSource?.(this.modelId)
    if (now === undefined || decideTeamConversationMode(now).mode !== 'team') {
      return {
        output: this.team.singleModelAgainRefusal(),
        visibleOutput: UI_TEXT.teamSingleModelAgain,
        failureReason: UI_TEXT.teamSingleModelAgain,
      }
    }
    const { tasks, command_id: commandId, dry_run: dryRun } = parsed.data
    if (runner === undefined) {
      return this.unavailableTeamTool('delegate')
    }
    const context = {
      sessionId: this.sessionId,
      approvalMode: this.approvalMode,
      signal,
      orchestratorModelId: this.modelId,
    }
    if (dryRun === true) return await runner.preview(parsed.data, context)
    const commands = this.teamCommands
    if (commands === undefined) throw new Error('team commands were not prepared')
    return await commands.run(commandId, tasks, () => {
      signal.throwIfAborted()
      return runner.delegate(parsed.data, context)
    })
  }

  private async perform(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    goalCommandRevision: number,
    isAllowed: CallAdmission,
    admission: Admission,
    turnId: string,
    isInteractiveShell: boolean,
    provisionalSeen: Map<string, string>,
    childGrant?: ChildTaskGrant,
    approvedTarget?: { readonly absolute: string; readonly checkedAbsolute: string },
    approvedImagePlan?: ImagePlan,
    requiresImageAsking = false,
  ): Promise<Performed> {
    // M96 lane T: while an `in-place` worker task runs, the orchestrator's
    // writing tools are refused at call admission, in every mode.
    const inPlace = this.inPlaceRefusalFor(call.name)
    if (inPlace !== undefined) {
      return { outcome: inPlace }
    }
    // M96 lane T: the five team tools, answered by the roster and the team
    // runner lanes A/W/I supply.
    const teamTool = TEAM_TOOL_NAMES.find((tool) => tool === call.name)
    if (teamTool !== undefined) {
      const outcome = await this.runTeamTool(teamTool, call, signal)
      return { outcome: this.teamEventsOutcome(teamTool, outcome) }
    }
    const external = this.externalTool(call.name)
    if (external !== undefined) {
      return { outcome: await this.performExternal(itemId, external, call, signal, admission) }
    }
    if (isSubagentTool(call.name)) {
      return { outcome: await this.runSubagentTool(call, signal, childGrant) }
    }
    switch (call.name) {
      case MODEL_API_TOOLS.askUser: {
        return { outcome: await this.askUser(itemId, call, signal) }
      }
      case MODEL_API_TOOLS.todoWrite: {
        return { outcome: await this.writeTodos(call, turnId, signal) }
      }
      case MODEL_API_TOOLS.readSkill: {
        return { outcome: await this.readSkill(call, turnId, signal) }
      }
      case MODEL_API_TOOLS.recallOutput: {
        return { outcome: await this.recallPacked(call) }
      }
      case MODEL_API_TOOLS.toolSearch: {
        return { outcome: this.searchDeferredTools(call) }
      }
      case MODEL_API_TOOLS.legalScan: {
        return { outcome: await this.runLegalScan(call, signal) }
      }
      case MODEL_API_TOOLS.toolchains: {
        return { outcome: await this.runToolchains(call, signal) }
      }
      case MODEL_API_TOOLS.generateImage:
      case MODEL_API_TOOLS.editImage: {
        return {
          outcome:
            approvedImagePlan === undefined
              ? toolFailure(MODEL_TEXT.imageGenerationOff)
              : await this.makeImage(
                  approvedImagePlan,
                  signal,
                  admission,
                  call,
                  requiresImageAsking,
                ),
        }
      }
      case MODEL_API_TOOLS.createGoal:
      case MODEL_API_TOOLS.updateGoal:
      case MODEL_API_TOOLS.reportProgress: {
        // The rules load first: the revision check and the goal's write
        // then run with no wait between.
        const { runGoalTool } = await this.toolRun()
        if (goalCommandRevision !== this.goalCommandRevision) {
          return {
            outcome: {
              output: `Error: ${MODEL_API_MODEL_TEXT.goalRequestSuperseded}`,
              visibleOutput: UI_TEXT.goalRequestSuperseded,
              failureReason: UI_TEXT.goalRequestSuperseded,
            },
          }
        }
        return { outcome: this.runGoal(call, runGoalTool) }
      }
      case MODEL_API_TOOLS.getGoal: {
        const { runGoalTool } = await this.toolRun()
        return { outcome: this.runGoal(call, runGoalTool) }
      }
      case shellToolFor(this.deps.platform).name: {
        // D107 §9.4: the hold already ran this line confined and won the
        // race; perform serves its delivered output as today's outcome.
        const skipped = this.b1Skips.get(itemId)
        if (skipped !== undefined) {
          this.b1Skips.delete(itemId)
          this.noteProcessRan()
          return {
            outcome: shellOutcome(
              {
                stdout: skipped.stdout,
                stderr: skipped.stderr,
                exitCode: skipped.exitCode,
                isTimedOut: false,
                isCancelled: false,
              },
              undefined,
              TOOL_OUTPUT_MAX_CHARS,
              true,
            ),
          }
        }
        return await this.runShellCall(
          itemId,
          call,
          signal,
          isAllowed,
          admission,
          isInteractiveShell,
        )
      }
      case VERIFY_TOOLS.runChecks: {
        return await this.runChecksCall(itemId, call, signal, isAllowed)
      }
      default: {
        const intelTool = codeIntelToolOf(call.name)
        if (intelTool !== undefined && intelTool !== 'renameSymbol') {
          return { outcome: await this.readCode(intelTool, call, signal) }
        }
        const { executeTool } = await this.toolRun()
        const assertCanWrite = this.editAdmission(call, isAllowed)
        const formatter = this.formatter(assertCanWrite)
        return {
          outcome: await executeTool(call.name, call.arguments, {
            ...this.fileToolContext(signal, provisionalSeen),
            contextTokens: contextModelFor(this.deps, this.modelId)?.contextTokens,
            assertCanWrite,
            ...(approvedTarget !== undefined && { approvedTarget }),
            ...(formatter !== undefined && { formatter }),
          }),
        }
      }
    }
  }

  /**
  Format on edit (M68), while it is on: the editor's formatter over what an
  edit wrote. Never over a file the editor's tools run as code, and not at
  all once the conversation wrote one since the user's message (the M68
  review). A formatter that fails leaves the edit as written and is
  logged; it never fails the edit.
  */
  private editAdmission(
    call: FunctionCallItem,
    isCurrent: () => boolean,
  ): NonNullable<EditFormatter['assertCanWrite']> {
    return (target) => {
      const inPlace = this.inPlaceRefusalFor(call.name)
      if (inPlace !== undefined) throw new CodeIntelRefusal(inPlace.output, inPlace.visibleOutput)
      if (
        !isCurrent() ||
        this.deps.io.hasUnsavedChanges(target.absolute) ||
        this.deps.io.hasUnsavedChanges(target.checkedAbsolute) ||
        this.judgementWithHook({ toolName: call.name, toolClass: 'edit' }, false).verdict ===
          'deny' ||
        this.policy().files.isDenied([target.relative, target.canonical])
      )
        throw new AbortedError()
    }
  }

  private verificationAdmission(signal: AbortSignal): CallAdmission {
    const active = this.active
    const mode = this.permissions.currentMode
    const wasTrusted = this.deps.isWorkspaceTrusted()
    return (canRunDetached = false) =>
      active?.scheduleRun?.isActive() !== false &&
      (canRunDetached || (!signal.aborted && this.active === active)) &&
      !this.isDisposed &&
      !this.isHostClosing() &&
      this.permissions.currentMode === mode &&
      this.deps.isWorkspaceTrusted() === wasTrusted
  }

  private refusedDiagnostics(files: readonly EditedFile[]): PendingReport {
    return {
      report: { text: MODEL_API_MODEL_TEXT.verifyAccessRefused, unchecked: files.length },
      commit: NOTHING_TO_COMMIT,
    }
  }

  private formatter(
    assertCanWrite: NonNullable<EditFormatter['assertCanWrite']>,
  ): EditFormatter | undefined {
    const verify = this.deps.verify
    if (verify?.isFormatOnEdit() !== true || !this.deps.isWorkspaceTrusted()) return undefined
    const warn = (message: string) => {
      this.deps.log.warn(message)
    }
    return {
      assertCanWrite,
      format: async (target, text) => {
        assertCanWrite(target)
        if (
          this.verifyState().ledger.codeFile !== undefined ||
          isCodeLoading(target.relative) ||
          isCodeLoading(target.canonical)
        ) {
          return
        }
        try {
          return await verify.formatAfterEdit(target.checkedAbsolute, text)
        } catch {
          // The record names the outcome, never the formatter failure's text.
          warn('Format on edit failed; the edit stays as written')
          return
        }
      },
      warn,
    }
  }

  /** Whether the conversation edited, since the user's message, a file that decides what `command` runs. */
  private changesWhatRunsNow(command: string): boolean {
    return this.verifyState().ledger.changesWhatRuns(command)
  }

  /**
  Whether a command may run now, by the shell tool's own permission path
  (M68, PLAN.md D49): never where the mode refuses a shell command, and
  with the shell's approval card wherever a shell command would ask,
  "always allow in this session" keyed on `ruleCommand` under the verify
  loop's own key (`VERIFY_COMMAND_RULE_KEY`), apart from the shell tool's
  rules. A hook that demanded a question (`isForced`) gets one; a
  session rule does not answer once the conversation edited a file that
  may decide what `ruleCommand` runs, judged on the command the rule is
  keyed on, a hook's rewrite included (PR #54, fourth Codex round). A
  hook's denial is told apart from the user's Reject, each with its words
  (the M68 review). Undefined when it may run, else why not.
  */
  private async authorizeCommand(
    itemId: string,
    request: VerifyCommand,
    signal: AbortSignal,
    policy: PermissionPolicy = this.policy(),
  ): Promise<{ readonly skip: CheckSkip; readonly detail?: string } | undefined> {
    const shell = shellToolFor(this.deps.platform)
    // Keyed apart from the shell tool: a check's grant never answers for the
    // model's own shell call of the same command (PR #54, fourth Codex round).
    const query: PermissionQuery = {
      toolName: VERIFY_COMMAND_RULE_KEY,
      toolClass: 'shell',
      command: request.ruleCommand,
      dialect: this.deps.platform === 'win32' ? 'powershell' : 'bash',
      hardware: this.hardwareGuard.current(),
      isUnattended:
        isPositivelyHardwareWorkspace(this.hardwareGuard.current()) ||
        this.isSubagent ||
        this.deps.isUnattended?.() === true ||
        this.active?.confirmedRequest !== undefined ||
        this.active?.isGoalWake === true,
    }
    let judgement = this.permissions.judge(query, policy)
    // Standing policy judges the actual expanded line; check-session grants keep their separate base key.
    const actual = this.permissions.judge({ ...query, command: request.line }, policy)
    if (actual.settledBy !== undefined) judgement = actual
    const permitted =
      this.changesWhatRunsNow(request.ruleCommand) && judgement.settledBy === undefined
        ? verdictFor(this.permissions.currentMode, 'shell')
        : judgement.verdict
    if (isHardwareStop(request.line, query.dialect, query.hardware)) return undefined
    const verdict = permitted === 'allow' && request.isForced ? 'ask' : permitted
    if (verdict === 'deny') {
      return {
        skip: 'refused',
        ...(judgement.settledBy === 'hardwareDetected' && { detail: UI_TEXT.hardwareUnattended }),
      }
    }
    if (verdict === 'allow') {
      return undefined
    }
    // The card and the PermissionRequest hook see it as the shell call it is.
    const call: FunctionCallItem = {
      type: 'function_call',
      call_id: this.deps.newId(),
      name: shell.name,
      arguments: JSON.stringify({ command: request.line, description: request.description }),
    }
    const approval = await this.askApproval(
      itemId,
      call,
      signal,
      judgement.settledBy === 'hardwareDetected' ? { ...query, command: request.line } : query,
      { card: { kind: 'shell', command: request.line } },
      request.isForced || this.changesWhatRunsNow(request.ruleCommand),
      { ...judgement, verdict, isReviewable: false },
    )
    if (approval.isApproved) {
      return undefined
    }
    return {
      skip: approval.deniedByHook === true ? 'hookDenied' : 'rejected',
      ...(approval.feedback !== undefined && { detail: approval.feedback }),
    }
  }

  /**
  A check or then_run command by the shell tool's own path (M68, the M68
  review): Restricted Mode refuses; the user's PreToolUse hooks see it as a
  call of the shell tool and may block it, demand a question or rewrite
  it; the permission path above; then_run's guard; the run; then the
  PostToolUse or PostToolUseFailure hooks. What the hooks add for the
  model, and a hook's stop, go into `effects` for the caller to place
  after the output they follow.
  */
  private async runVerifyCommand(
    itemId: string,
    request: VerifyCommand,
    signal: AbortSignal,
    effects: HookEffects,
    isAllowed: () => boolean,
    correctionsUsed = 0,
  ): Promise<CommandOutcome> {
    // The loop's functions come from the lazy verify chunk (D6).
    const verify = await this.verifyFunctions()
    if (!this.deps.isWorkspaceTrusted()) {
      return { kind: 'skipped', skip: 'restricted' }
    }
    // A narrowed custom agent holds neither the shell nor run_checks: what it
    // was never offered is not run for it (M76), before any hook sees it.
    if (!this.canRunVerifyCommands()) {
      return { kind: 'skipped', skip: 'refused', detail: MODEL_API_MODEL_TEXT.agentToolNotOffered }
    }
    const beforePolicy = this.policy()
    const isCommandAdmitted = this.verificationAdmission(signal)
    const isCurrent = () => isAllowed() && isCommandAdmitted() && this.policy() === beforePolicy
    if (!isCurrent()) return { kind: 'skipped', skip: 'refused' }
    const shell = shellToolFor(this.deps.platform)
    const turnId = this.active?.turnId
    if (
      turnId !== undefined &&
      !isToolAllowedBySelection(shell.name, this.toolSelectionFor(turnId))
    ) {
      return { kind: 'skipped', skip: 'hookDenied', detail: UI_TEXT.hookToolRemoved }
    }
    const toolUseId = this.deps.newId()
    const matcher = toolMatcherNames(shell.name)
    const pre = await this.runHooks(
      'PreToolUse',
      turnId,
      {
        tool_name: shell.name,
        tool_input: toolHookInput({ command: request.line, description: request.description }),
        tool_use_id: toolUseId,
      },
      matcher,
      signal,
      false,
    )
    if (!isCurrent()) return { kind: 'skipped', skip: 'refused' }
    effects.contexts.push(...pre.contexts)
    if (pre.stopReason !== undefined) {
      // An imported guard that ends the turn (Amp's tool.call `error`, M91b).
      effects.stopReason ??= pre.stopReason
    }
    if (pre.blockedReason !== undefined) {
      return { kind: 'skipped', skip: 'hookDenied', detail: pre.blockedReason }
    }
    let { line, ruleCommand } = request
    if (pre.updatedInput !== undefined) {
      const updated = pre.updatedInput['command']
      if (typeof updated !== 'string' || updated.trim() === '') {
        return {
          kind: 'skipped',
          skip: 'hookDenied',
          detail: MODEL_API_MODEL_TEXT.hookInputNoCommand,
          visibleDetail: UI_TEXT.hookInputNoCommand,
        }
      }
      line = updated
      ruleCommand = updated
    }
    const authorized: VerifyCommand = {
      ...request,
      line,
      ruleCommand,
      isForced: request.isForced || pre.forceApproval,
    }
    const policy = beforePolicy
    const journal = this.deps.verify?.checkRuns
    let commit: string | undefined
    const refusal = await verify.authorizeThenGuard({
      isRuleLapsed: () => this.changesWhatRunsNow(ruleCommand),
      authorize: () => this.authorizeCommand(itemId, authorized, signal, policy),
      guard: async () => {
        if (!isCurrent()) return false
        // HEAD capture can wait: confinement must be checked after it settles.
        if (journal !== undefined && request.checkName !== undefined) {
          try {
            commit = await journal.commit(signal)
          } catch {
            this.deps.log.warn('Check-run journal commit unavailable')
          }
        }
        return (
          isCurrent() && (request.guard === undefined || (await request.guard())) && isCurrent()
        )
      },
    })
    signal.throwIfAborted()
    if (refusal !== undefined) {
      return { kind: 'skipped', ...refusal }
    }
    if (!isCurrent()) return { kind: 'skipped', skip: 'refused' }
    const startedAt = this.deps.now()
    const result = await this.runCommand(line, request.timeoutMs, signal, () => {
      if (!isCurrent()) throw new AbortedError()
    })
    if (result.isEntryRefused === true) return { kind: 'skipped', skip: 'refused' }
    if (commit !== undefined && journal !== undefined && request.checkName !== undefined) {
      const completedAt = this.deps.now()
      const outcome = verify.outcomeOf(result)
      try {
        await journal.append({
          check: request.checkName,
          outcome: outcome === 'timedOut' ? 'failed' : outcome,
          durationMs: Math.max(0, completedAt - startedAt),
          commit,
          at: new Date(completedAt).toISOString(),
        })
      } catch {
        this.deps.log.warn('Check-run journal append unavailable')
      }
    }
    if (!isCurrent())
      return {
        kind: 'ran',
        line,
        result: { ...result, stdout: MODEL_API_MODEL_TEXT.verifyAccessRefused, stderr: '' },
      }
    const ran = shellOutcome(result, request.timeoutMs)
    const input = toolHookInput({ command: line, description: request.description })
    const post = await this.runHooks(
      ran.failureReason === undefined ? 'PostToolUse' : 'PostToolUseFailure',
      turnId,
      ran.failureReason === undefined
        ? {
            tool_name: shell.name,
            tool_input: input,
            tool_use_id: toolUseId,
            tool_response: toolHookOutput(ran.output),
          }
        : {
            tool_name: shell.name,
            tool_input: input,
            tool_use_id: toolUseId,
            error: toolHookOutput(ran.failureReason),
            is_interrupt: false,
            duration_ms: this.deps.now() - startedAt,
          },
      matcher,
      signal,
      false,
    )
    if (isCurrent()) effects.contexts.push(...post.contexts)
    if (post.stopReason !== undefined) {
      effects.stopReason ??= post.stopReason
    } else if (post.blockedReason !== undefined) {
      effects.messages.push(post.blockedReason)
    }
    if (
      ran.failureReason !== undefined &&
      post.updatedInput !== undefined &&
      post.stopReason === undefined &&
      isCurrent()
    ) {
      const correction = await this.correctionFor(
        {
          type: 'function_call',
          call_id: toolUseId,
          name: shell.name,
          arguments: JSON.stringify(input),
        },
        post.updatedInput,
        correctionsUsed,
        signal,
      )
      if (correction.ok) {
        const args = argumentsOf(correction.call)
        const command = pick(args, 'command')
        if (command === undefined || command.trim() === '') {
          effects.messages.push(refusedCorrection(UI_TEXT.hookInputNoCommand).reason)
        } else {
          return await this.runVerifyCommand(
            itemId,
            {
              ...request,
              line: command,
              ruleCommand: command,
              description: pick(args, 'description') ?? request.description,
            },
            signal,
            effects,
            isAllowed,
            correctionsUsed + 1,
          )
        }
      } else {
        effects.messages.push(correction.reason)
      }
    }
    return {
      kind: 'ran',
      line,
      result: isCurrent()
        ? result
        : { ...result, stdout: MODEL_API_MODEL_TEXT.verifyAccessRefused, stderr: '' },
    }
  }

  /**
  One check: skipped when the fix loop stopped the checks or the user
  rejected it since their message; its line (paths refused when they
  cannot be passed safely), the files by the canonical names confinement
  gave them; then the command's path above, a Reject remembered, and just
  before it runs each file must still be where confinement found it (the
  Codex review of PR #54). Its output takes `maxChars` of the note's
  budget.
  */
  private async runCheck(
    itemId: string,
    check: CheckCommandSetting,
    files: readonly EditedFile[],
    signal: AbortSignal,
    effects: HookEffects,
    maxChars: number,
    isAllowed: () => boolean,
  ): Promise<CheckRun> {
    // The loop's functions come from the lazy verify chunk (D6).
    const verify = await this.verifyFunctions()
    if (!isAllowed() || !this.verificationAllowed(files))
      return verify.skippedCheck(check, 'refused', MODEL_API_MODEL_TEXT.verifyAccessRefused)
    if (this.verifyState().ledger.isStopped) {
      return verify.skippedCheck(check, 'stopped')
    }
    if (this.verifyState().ledger.isRejected(check.name)) {
      return verify.skippedCheck(check, 'rejected')
    }
    const built = checkCommandLine(
      check,
      files.map((file) => file.relative),
      this.deps.platform,
    )
    if (!built.ok) {
      return verify.skippedCheck(check, 'unsafePath')
    }
    const timeoutMs = checkTimeoutMs(check)
    // The state the check starts on: an edit made while it runs leaves it behind.
    const startedOn = this.verifyState().ledger.snapshot(check.name, checkScope(check, files))
    const outcome = await this.runVerifyCommand(
      itemId,
      {
        line: built.line,
        checkName: check.name,
        ruleCommand: check.command,
        description: check.name,
        timeoutMs,
        isForced: false,
        guard: async () =>
          isAllowed() &&
          this.verificationAllowed(files) &&
          (check.changedFiles !== true ||
            files.length === 0 ||
            (await this.areStillWhereConfined(files, isAllowed))) &&
          isAllowed() &&
          this.verificationAllowed(files),
      },
      signal,
      effects,
      isAllowed,
    )
    if (outcome.kind === 'skipped') {
      if (outcome.skip === 'rejected') {
        this.verifyState().ledger.reject(check.name)
      }
      return verify.skippedCheck(check, outcome.skip, outcome.detail)
    }
    const run = verify.finishedCheck(check, outcome.line, outcome.result, timeoutMs, maxChars)
    if (isAllowed()) this.verifyState().ledger.record(run.summary.outcome, startedOn)
    return run
  }

  /**
  A check or `then_run` command, as the shell tool runs one (M68). A shell
  that cannot start is a failed run the model is told about, as the user's
  own `!` command is (M46), not the end of the turn; one refused before its
  entry (`ShellEntryError`) is a refusal: no hooks, nothing told to the model.
  */
  private async runCommand(
    line: string,
    // D121: absent runs until it ends or the person stops it.
    timeoutMs: number | undefined,
    signal: AbortSignal,
    assertCanRun?: () => void,
  ): Promise<ShellResult> {
    this.noteProcessRan()
    try {
      return await this.deps.io.runShell(
        line,
        this.deps.workspaceRoot,
        timeoutMs,
        signal,
        undefined,
        () => {
          assertCanRun?.()
          const hardware = this.hardwareGuard.current()
          if (
            isPositivelyHardwareWorkspace(hardware) &&
            !isHardwareStop(line, this.deps.platform === 'win32' ? 'powershell' : 'bash', hardware)
          )
            throw new Error(UI_TEXT.hardwareUnattended)
        },
        false,
        'check',
      )
    } catch (error: unknown) {
      if (!isShellEntryFailure(error)) throw error
      return {
        stdout: '',
        stderr: describe(error),
        exitCode: null,
        isTimedOut: false,
        isCancelled: false,
        // Failed before entry: no process existed, so it is a refusal, not a run
        // (no hooks around it, no command failure told to the model).
        ...(error instanceof ShellEntryError && { isEntryRefused: true as const }),
      }
    }
  }

  /**
  The checks in order; a Stop ends the run, and a hook that ended the turn
  (`continue: false`) ends it with what finished (the Codex review of PR
  #54): the checks after it do not run.
  */
  private async runChecks(
    itemId: string,
    checks: readonly CheckCommandSetting[],
    files: readonly EditedFile[],
    signal: AbortSignal,
    effects: HookEffects,
    maxChars: number,
    isAllowed: () => boolean,
  ): Promise<readonly CheckRun[]> {
    // The loop's functions come from the lazy verify chunk (D6).
    const verify = await this.verifyFunctions()
    const runs: CheckRun[] = []
    for (const check of checks) {
      if (isAbortRequested(signal)) {
        throw new AbortedError()
      }
      if (effects.stopReason !== undefined) {
        break
      }
      runs.push(
        isAllowed()
          ? await this.runCheck(itemId, check, files, signal, effects, maxChars, isAllowed)
          : verify.skippedCheck(check, 'refused', MODEL_API_MODEL_TEXT.verifyAccessRefused),
      )
    }
    return runs
  }

  /** The files that still exist: only those reach a check (the M68 review). */
  private verificationAllowed(
    files: readonly EditedFile[],
    signal?: AbortSignal,
    wasTrusted = true,
  ): boolean {
    return (
      signal?.aborted !== true &&
      !this.isDisposed &&
      !this.isHostClosing() &&
      this.deps.isWorkspaceTrusted() === wasTrusted &&
      files.every((file) => !this.policy().files.isDenied([file.relative, file.absolute]))
    )
  }

  private async existingFiles(
    files: readonly EditedFile[],
    isAllowed: () => boolean,
  ): Promise<readonly EditedFile[]> {
    const exists = await Promise.all(
      files.map(async (file) => {
        try {
          if (!isAllowed() || !this.verificationAllowed([file])) return false
          const isExisting = await this.deps.io.pathExists(file.absolute)
          return isExisting && isAllowed() && this.verificationAllowed([file])
        } catch {
          // The record names the unlooked file, never the failure's text.
          this.deps.log.warn(`Verify: ${file.relative} could not be looked up`)
          return false
        }
      }),
    )
    return files.filter((_file, index) => exists[index] === true)
  }

  /**
  Whether each file's canonical name still leads to the real path
  confinement gave it: a link or junction retargeted since, or a folder
  swapped for one, would hand the check another file (the Codex review of
  PR #54). Content may change (an earlier check may fix a file); the check
  then reports on the file as it is.
  */
  private async areStillWhereConfined(
    files: readonly EditedFile[],
    isAllowed: () => boolean,
  ): Promise<boolean> {
    if (!isAllowed()) return false
    const p = pathModule(this.deps.platform)
    try {
      const real = await Promise.all(
        files.map((file) =>
          this.verificationAllowed([file])
            ? this.deps.io.realPath(p.join(this.deps.workspaceRoot, file.relative))
            : Promise.resolve(undefined),
        ),
      )
      return (
        isAllowed() &&
        this.verificationAllowed(files) &&
        files.every((file, index) => real[index] === file.absolute)
      )
    } catch {
      // The record names the unresolved file, never the failure's text.
      this.deps.log.warn('Verify: a checked file could not be resolved again')
      return false
    }
  }

  /**
  `run_checks` (M68): the checks the model names (all of them by default)
  over the files it names (each must exist in the workspace), or those
  edited since the user's message, with the same ledger as the automatic
  step: the fix loop's stop and the user's rejections hold, a Reject is
  remembered, and each run is recorded against the state it ran on, so
  the round judges it and does not run it again while it is current.
  */
  private async runChecksCall(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    isAllowed: () => boolean,
  ): Promise<Performed> {
    // The loop's functions come from the lazy verify chunk (D6).
    const verify = await this.verifyFunctions()
    if (!this.deps.isWorkspaceTrusted())
      return {
        outcome: toolFailure(
          this.deps.hostKind === undefined || this.deps.hostKind === 'vscode'
            ? MODEL_API_MODEL_TEXT.checkSkipRestricted
            : MODEL_API_MODEL_TEXT.runtimeNoShell,
        ),
      }
    const configured = this.checkCommands()
    if (configured.length === 0) {
      return { outcome: toolFailure(MODEL_API_MODEL_TEXT.runChecksNone) }
    }
    const parsed = parseRunChecks(call.arguments)
    if (!parsed.ok) {
      return { outcome: toolFailure(parsed.reason) }
    }
    const names = parsed.args.names ?? configured.map((check) => check.name)
    const unknown = names.find((name) => configured.every((check) => check.name !== name))
    if (unknown !== undefined) {
      return {
        outcome: toolFailure(
          fill(MODEL_API_MODEL_TEXT.runChecksUnknown, {
            name: unknown,
            names: configured.map((check) => check.name).join(', '),
          }),
        ),
      }
    }
    const isEditedScope = parsed.args.paths === undefined
    const files: EditedFile[] = []
    if (isEditedScope) {
      files.push(...(await this.existingFiles(this.verifyState().ledger.editedFiles(), isAllowed)))
    } else {
      const named = parsed.args.paths ?? []
      for (const given of named) {
        if (!isAllowed()) return { outcome: toolFailure(MODEL_API_MODEL_TEXT.verifyAccessRefused) }
        const resolved = await confineWorkspacePath(
          this.deps.workspaceRoot,
          given,
          this.deps.platform,
          this.deps.io,
        )
        if (!isAllowed()) return { outcome: toolFailure(MODEL_API_MODEL_TEXT.verifyAccessRefused) }
        if (!resolved.ok) {
          return { outcome: toolFailure(resolved.reason) }
        }
        const file = { relative: resolved.canonical, absolute: resolved.checkedAbsolute }
        if (!this.verificationAllowed([file]) || this.policy().files.isDenied([resolved.relative]))
          return { outcome: toolFailure(MODEL_API_MODEL_TEXT.verifyAccessRefused) }
        if (!(await this.deps.io.pathExists(resolved.checkedAbsolute))) {
          return {
            outcome: toolFailure(
              fill(MODEL_API_MODEL_TEXT.runChecksMissingPath, { path: resolved.relative }),
            ),
          }
        }
        if (!isAllowed() || !this.verificationAllowed([file]))
          return { outcome: toolFailure(MODEL_API_MODEL_TEXT.verifyAccessRefused) }
        files.push(file)
      }
    }
    const selected = configured.filter((check) => names.includes(check.name))
    const effects = newHookEffects()
    const share = Math.floor(VERIFY_NOTE_MAX_CHARS / Math.max(selected.length, 1))
    const runs = await this.runChecks(itemId, selected, files, signal, effects, share, isAllowed)
    const section = verify.checksSection(runs)
    const checked = files.map((file) => file.relative)
    return {
      outcome: {
        output: `${MODEL_API_MODEL_TEXT.runChecksLead}\n\n${section}`,
        visibleOutput: section,
        verifySummary: { files: checked, checks: runs.map((run) => run.summary) },
        // What the checks ran over; their output may quote any file (M78).
        touched: { names: checked, complete: false },
      },
      hookEffects: effects,
    }
  }

  /**
  The mode's verdict on a call, and the card when it asks: the refusal, or
  undefined when the call may run.
  */
  private async judge(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    query: PermissionQuery,
    subject: ApprovalSubject,
    shouldForceApproval = false,
  ): Promise<CallResult | undefined> {
    const judgement = this.judgementWithHook(query, shouldForceApproval)
    if (judgement.verdict === 'deny') {
      return await this.refused(call, judgement, signal)
    }
    if (judgement.verdict === 'allow') {
      return undefined
    }
    const approval = await this.askApproval(
      itemId,
      call,
      signal,
      query,
      { card: subject },
      shouldForceApproval,
      judgement,
    )
    return approval.isApproved
      ? undefined
      : {
          outcome: refusedOutcome(call, approval.feedback, approval.deniedByHook === true),
          isRejected: true,
        }
  }

  /**
  The permission policy as the settings stand (M78). A problem in them is
  said once for each value of the settings: to the user in full, and in
  the log by its kind only (the settings can hold command lines).
  */
  private policy(): PermissionPolicy {
    const { policy, fresh } = this.policies.current()
    for (const problem of fresh) {
      this.deps.log.warn(`Permission settings: ${problem.kind} (shown in the conversation)`)
      this.emit({ type: 'backendNotice', level: 'warning', text: describePolicyProblem(problem) })
    }
    return policy
  }

  /**
  The live policy fence (M78, the RV78 review and the lead's choke-point
  decision). The dispatcher asks it of every call's outcome before the
  outcome is built for the model (`fencedOutcome`); a side effect asks it
  at the moment it happens: a shell command's process entry, a memory
  note's write, the image request that carries workspace bytes off the
  machine. A decision taken before an await never lets the I/O through:
  the policy as it stands now (its rules, its profile and the mode) and
  the workspace's trust judge the call again. What ran with no question
  must still be allowed. An answered ask must not now be refused, nor
  newly settled by a rule or the profile (a hook's or the Auto reviewer's
  answer cannot answer that). A call let in while the workspace was
  trusted needs it trusted still. No file it touches may now be denied,
  nor read under an extra root the profile no longer has. Undefined while
  all of that holds; otherwise the refusal that replaces whatever the call
  produced.
  */
  private policyRefusal(
    admission: Admission,
    names: readonly string[] = [],
    extraRoot?: string,
  ): ToolOutcome | undefined {
    const policy = this.policy()
    const hardware = this.hardwareGuard.current()
    const now = this.permissions.judge(
      {
        ...admission.query,
        hardware,
        isUnattended: admission.query.isUnattended === true || hardware.isUnattended === true,
      },
      policy,
    )
    const was = admission.judgement
    const isAdmitted =
      now.verdict === 'allow' ||
      (now.verdict === 'ask' &&
        was.verdict === 'ask' &&
        (now.settledBy === undefined || now.settledBy === was.settledBy))
    const isTrustLost = admission.isTrusted && !this.deps.isWorkspaceTrusted()
    // No names (a shell command) is no file: a deny-all profile denies files, not commands.
    const isFileRefused =
      (names.length > 0 && policy.files.isDenied(names)) ||
      (extraRoot !== undefined && !policy.files.extraRoots.includes(extraRoot))
    return isAdmitted && !isTrustLost && !isFileRefused
      ? undefined
      : policyChangedRefusal(admission.query.toolName)
  }

  /** What let a call in, captured at its admission for the fences that judge it again (M78). */
  private admitted(
    query: PermissionQuery,
    judgement: PermissionJudgement,
    hardwareBinding?: HardwareBinding,
  ): Admission {
    return {
      query,
      judgement,
      isTrusted: this.deps.isWorkspaceTrusted(),
      revision: this.filePolicyRevision(),
      ...(hardwareBinding !== undefined && { hardwareBinding }),
    }
  }

  /**
  The file policy's revision (M78, the RV78g review): a digest of the
  profile, its deny-read globs, deny-all and extra roots, and the
  workspace's trust. Any change to any of them is a new revision. A digest
  rather than a counter, so a child's result stored with its revision is
  judged by the same rule after a restart, and no glob or root is stored.
  */
  private filePolicyRevision(): string {
    const { profileName = null, files } = this.policy()
    const facts = [
      profileName,
      files.denyGlobs,
      files.isDenyAll,
      files.extraRoots,
      // A sensitive-set change moves the revision too (D263), so work
      // whose touched files cannot be named fails closed across it.
      files.sensitiveGlobs,
      this.deps.isWorkspaceTrusted(),
    ]
    return createHash('sha256').update(JSON.stringify(facts)).digest('hex')
  }

  /**
  Whether work done under each of `revisions` may still reach the model:
  only while the file policy is that revision now. One nobody recorded
  (a child or result saved before revisions were) may not.
  */
  private isRevisionCurrent(revisions: readonly (string | undefined)[]): boolean {
    const now = this.filePolicyRevision()
    return revisions.every((revision) => revision === now)
  }

  /**
  The dispatcher's live policy fence (M78, the lead's choke-point
  decisions after RV78f and RV78g): every call's outcome, from every tool,
  built-in or external, judged again synchronously, right before the
  outcome is built for the model. `policyRefusal` judges its admission and
  the files it touched. An outcome whose `touched` is not complete (no
  list, or a command's, a server's, a child's text) cannot name what it
  quotes, so it fails closed: refused if the file policy's revision moved
  at all since the call was let in, or since any earlier work it carries
  (`touched.revisions`). A refusal replaces the outcome, so nothing from
  the call reaches the model; a read it recorded as seen is forgotten, and
  a write it had already made is said to stay. A call refused before
  admission did nothing, and a rejection (`isRejected`) brought nothing
  back: the caller passes either as it is, in its own words.
  */
  private fencedOutcome(admission: Admission | undefined, outcome: ToolOutcome): ToolOutcome {
    if (admission === undefined) {
      return outcome
    }
    const { touched } = outcome
    const isOpaqueAndMoved =
      touched?.complete !== true &&
      !this.isRevisionCurrent([admission.revision, ...(touched?.revisions ?? [])])
    const refusal =
      this.policyRefusal(admission, touched?.names, touched?.extraRoot) ??
      (isOpaqueAndMoved ? policyChangedRefusal(admission.query.toolName) : undefined)
    if (refusal === undefined) {
      return outcome
    }
    if (touched?.seen !== undefined) {
      this.seenFiles.delete(touched.seen)
    }
    return hasWritten(admission, outcome)
      ? policyChangedAfterWrite(admission.query.toolName, outcome)
      : refusal
  }

  /**
  The engine's judgement under the policy. A hook may add a card to an
  allow, never override a denial; a question it demands is the user's,
  never the Auto reviewer's.
  */
  private judgementWithHook(
    query: PermissionQuery,
    shouldForceApproval: boolean,
    policy: PermissionPolicy = this.policy(),
  ): PermissionJudgement {
    const judged = this.permissions.judge(query, policy)
    if (
      query.command !== undefined &&
      isHardwareStop(query.command, query.dialect, this.hardwareGuard.current())
    )
      return judged
    if (!shouldForceApproval) {
      return judged
    }
    if (
      judged.verdict === 'allow' &&
      query.toolClass === 'shell' &&
      isPositivelyHardwareWorkspace(query.hardware)
    )
      return {
        verdict: 'ask',
        settledBy: 'hardwareDetected',
        isReviewable: false,
        hasSessionChoice: false,
      }
    return judged.verdict === 'allow'
      ? { verdict: 'ask', isReviewable: false, hasSessionChoice: true }
      : { ...judged, isReviewable: false }
  }

  /** A forbid rule's, the mode's, or the hardware guard's outcome for a refused call (M78). */
  private denialOutcome(call: FunctionCallItem, judgement: PermissionJudgement): ToolOutcome {
    if (judgement.settledBy === 'hardwareDetected')
      return toolFailure(
        MODEL_API_MODEL_TEXT.hardwareRefused,
        this.isSubagent ||
          this.deps.isUnattended?.() === true ||
          this.deps.hardwareContext?.().isUnattended === true ||
          this.active?.confirmedRequest !== undefined ||
          this.active?.isGoalWake === true
          ? UI_TEXT.hardwareUnattended
          : UI_TEXT.hardwareRefused,
      )
    return judgement.settledBy === 'forbidRule'
      ? refusedByRule(call, judgement)
      : this.refusedByMode(call).outcome
  }

  private denialReason(call: FunctionCallItem, judgement: PermissionJudgement): string {
    const outcome = this.denialOutcome(call, judgement)
    return outcome.failureReason ?? outcome.output
  }

  /**
  A refused call: by a forbid rule (M78), or by the mode. Fires
  PermissionDenied as observation (M91 lane E), with the tool and the
  reason, never a retry.
  */
  private async refused(
    call: FunctionCallItem,
    judgement: PermissionJudgement,
    signal: AbortSignal,
  ): Promise<CallResult> {
    const outcome = this.denialOutcome(call, judgement)
    await this.notePermissionDenied(call.name, outcome.failureReason ?? outcome.output, signal)
    return { outcome, isRejected: true }
  }

  /**
  PermissionDenied as observation: the tool when one was refused, the
  reason, no retry. The active turn, when one runs, takes the context at
  its tail.
  */
  private async notePermissionDenied(
    toolName: string | undefined,
    reason: string,
    signal: AbortSignal,
  ): Promise<void> {
    await this.fireExtensionHooks(
      'PermissionDenied',
      this.active?.turnId,
      permissionDeniedFields({
        ...(toolName !== undefined && { toolName }),
        reason,
      }),
      toolName,
      signal,
    )
  }

  private refusedByMode(call: FunctionCallItem): CallResult {
    return {
      outcome: toolFailure(`${call.name} ${MODEL_API_MODEL_TEXT.toolRefusedByMode}`),
      isRejected: true,
    }
  }

  /**
  Whether a placed memory call is a write that asks in Auto (D263): this
  turn read the web or an MCP result, the person's switch is on, and the
  call is not the host's own compaction flush (its text is the session's
  todos, goal and file lists, not the model's words).
  */
  private isUntrustedMemoryWrite(
    call: FunctionCallItem,
    placed: PlacedMemoryCall,
    policy: PermissionPolicy,
  ): boolean {
    return (
      placed.call.tool !== 'read' &&
      this.turnReadUntrusted &&
      call.call_id !== this.flushCallId &&
      policy.memoryAfterUntrustedAsk
    )
  }

  /**
  An add may update its index; check both possible targets without an
  existence shortcut. The refusal, or the fence the call's reads and
  writes must still pass: every name checked here, under this judgement.
  */
  private async memoryRefusal(
    memory: MemoryStore,
    placed: PlacedMemoryCall,
    call: FunctionCallItem,
    signal: AbortSignal,
  ): Promise<{ readonly refusal: CallResult } | { readonly fence: MemoryFence }> {
    const places = [placed.place]
    if (placed.call.tool === 'add' && placed.place.scope === PROJECT_MEMORY_SCOPE) {
      const index = await memory.locate(PROJECT_MEMORY_SCOPE, MEMORY_INDEX_FILE)
      if (!index.ok) return { refusal: { outcome: toolFailure(index.reason), isRejected: true } }
      places.push(index.value)
    }
    const names: string[] = []
    let noteNames: readonly string[] = []
    for (const place of places) {
      if (place.scope !== PROJECT_MEMORY_SCOPE) continue
      const confined = await confineWorkspacePath(
        this.deps.workspaceRoot,
        place.absolute,
        this.deps.platform,
        this.deps.io,
      )
      if (!confined.ok)
        return { refusal: { outcome: toolFailure(confined.reason), isRejected: true } }
      const placeNames = [place.display, confined.relative, confined.canonical]
      if (place === placed.place) noteNames = placeNames
      names.push(...placeNames)
    }
    signal.throwIfAborted()
    if (!this.deps.isWorkspaceTrusted())
      return {
        refusal: {
          outcome: toolFailure(MODEL_API_MODEL_TEXT.memoryRestrictedMode),
          isRejected: true,
        },
      }
    const policy = this.policy()
    const denied = names.find((name) => policy.files.isDenied([name]))
    if (denied !== undefined) return { refusal: { outcome: deniedPath(denied), isRejected: true } }
    const query: PermissionQuery = {
      toolName: call.name,
      toolClass: placed.call.tool === 'read' ? 'read' : 'edit',
      ...(this.isUntrustedMemoryWrite(call, placed, policy) && { isUntrustedMemory: true }),
    }
    const judgement = this.permissions.judge(query, policy)
    return judgement.verdict === 'deny'
      ? { refusal: this.refusedByMode(call) }
      : { fence: { admission: this.admitted(query, judgement), names, noteNames } }
  }

  /**
  A memory call (M49, PLAN.md D41): its note placed before any card (a
  refused path asks nothing); a write judged as an edit, never a
  protected one, its card naming the note.
  */
  private async decideAndRunMemory(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    toolClass: ToolClass,
    shouldForceApproval: boolean,
    isAllowed: () => boolean,
    slot: AdmissionSlot,
  ): Promise<CallResult> {
    const { memory } = this.deps
    if (memory === undefined) {
      return { outcome: toolFailure(`unknown tool ${call.name}`), isRejected: false }
    }
    const { placeMemoryCall } = await this.toolRun()
    if (!this.deps.isWorkspaceTrusted()) {
      return { outcome: toolFailure(MODEL_API_MODEL_TEXT.memoryRestrictedMode), isRejected: true }
    }
    if (!isAllowed()) throw new AbortedError()
    const placed = await placeMemoryCall(memory, call.name, call.arguments)
    if (!isAllowed()) throw new AbortedError()
    if (!placed.ok) {
      return { outcome: toolFailure(placed.reason), isRejected: false }
    }
    const placedCheck = await this.memoryRefusal(memory, placed.value, call, signal)
    if ('refusal' in placedCheck) return placedCheck.refusal
    if (toolClass !== 'read' || shouldForceApproval) {
      const subject: ApprovalSubject =
        toolClass === 'read'
          ? { kind: 'tool', toolName: call.name }
          : { kind: 'fileWrite', path: placed.value.place.display, toolName: call.name }
      const refusal = await this.judge(
        itemId,
        call,
        signal,
        {
          toolName: call.name,
          toolClass,
          isProtected: false,
          ...(this.isUntrustedMemoryWrite(call, placed.value, this.policy()) && {
            isUntrustedMemory: true,
          }),
        },
        subject,
        shouldForceApproval,
      )
      if (refusal !== undefined) {
        return refusal
      }
      // The card was open: a swapped directory would redirect the write, so
      // the note is located again after the approval (review of PR #36).
      const replaced = await placeMemoryCall(memory, call.name, call.arguments)
      if (!isAllowed()) throw new AbortedError()
      if (!replaced.ok) {
        return { outcome: toolFailure(replaced.reason), isRejected: false }
      }
      const freshCheck = await this.memoryRefusal(memory, replaced.value, call, signal)
      if ('refusal' in freshCheck) return freshCheck.refusal
      slot.admission = freshCheck.fence.admission
      return {
        outcome: await this.runFencedMemoryCall(
          memory,
          replaced.value,
          isAllowed,
          freshCheck.fence,
        ),
        isRejected: false,
      }
    }
    slot.admission = placedCheck.fence.admission
    return {
      outcome: await this.runFencedMemoryCall(memory, placed.value, isAllowed, placedCheck.fence),
      isRejected: false,
    }
  }

  /**
  A placed memory call (M78). Its owner (Stop, the turn, the trust) is
  asked at every MemoryIo read and write; a write is also judged by the
  live policy fence there, at the moment it happens, and a refusal
  replaces a write refused before it published. A note already written
  when its new index line was refused stays reported as written, its index
  line logged as not written, as an index with unsaved changes is. A read
  changes nothing: what it read is judged by the dispatcher's fence, which
  every outcome crosses, over the note's names.
  */
  private async runFencedMemoryCall(
    memory: MemoryStore,
    placed: PlacedMemoryCall,
    isAllowed: () => boolean,
    fence: MemoryFence,
  ): Promise<ToolOutcome> {
    const { runMemoryCall } = await this.toolRun()
    const touched: TouchedFiles = { names: fence.noteNames, complete: true }
    const assertOwner = () => {
      if (!isAllowed() || !this.deps.isWorkspaceTrusted()) throw new AbortedError()
    }
    if (placed.call.tool === 'read') {
      // The store asks the owner around its read and throws a Stop on.
      return { ...(await runMemoryCall(memory, placed, assertOwner)), touched }
    }
    // What the write goes through, taken when the call starts (M86).
    const recordedWrites = this.toolWrites()?.memory
    const writes =
      recordedWrites === undefined ? undefined : this.guardedMemoryWrites(recordedWrites)
    let refusal: ToolOutcome | undefined
    const assertCurrent = () => {
      assertOwner()
      refusal ??= this.policyRefusal(fence.admission, fence.names)
      if (refusal !== undefined) throw new AbortedError()
    }
    let outcome: ToolOutcome
    try {
      outcome = await this.runPlacedMemoryWrite(memory, placed, assertCurrent, writes)
    } catch (error: unknown) {
      if (error instanceof IndexLineStoppedError) {
        // The note is published. A Stop ends the call as a stop (the RV78g
        // review); a refusal of its index line alone keeps it reported written.
        if (refusal === undefined) throw error.stopped
        return { output: error.written, visibleOutput: error.written, touched }
      }
      if (refusal === undefined) throw error
      return refusal
    }
    return refusal === undefined || outcome.failureReason === undefined
      ? { ...outcome, touched }
      : refusal
  }

  /** Memory writes can change a check's named input, including a new note's index. */
  private async runPlacedMemoryWrite(
    memory: MemoryStore,
    placed: PlacedMemoryCall,
    assertCurrent: () => void,
    writes: TurnWrites['memory'] | undefined,
  ): Promise<ToolOutcome> {
    const { runMemoryCall } = await this.toolRun()
    assertCurrent()
    const paths = [placed.place.absolute]
    if (placed.call.tool === 'add') {
      const index = await memory.locate(placed.place.scope, MEMORY_INDEX_FILE)
      assertCurrent()
      if (index.ok) {
        paths.push(index.value.absolute)
      }
    }
    const completions: (() => void)[] = []
    try {
      for (const path of paths) {
        assertCurrent()
        const target = await confineWorkspacePath(
          this.deps.workspaceRoot,
          path,
          this.deps.platform,
          this.deps.io,
        )
        assertCurrent()
        if (target.ok) {
          completions.push(
            this.workspaceEdits.beginEdit(
              { relative: target.canonical, absolute: target.checkedAbsolute },
              [target.relative, target.canonical],
            ),
          )
        }
      }
      assertCurrent()
      return await runMemoryCall(memory, placed, assertCurrent, writes)
    } finally {
      for (const complete of completions) {
        complete()
      }
    }
  }

  /**
  A web fetch (M69, PLAN.md D49): refused in Restricted Mode, and for a
  URL the fetch would refuse anyway, before any card; then judged as a
  network tool per host, its card naming the URL as it will be fetched.
  The fetch itself resolves, checks and pins every hop.
  */
  private async decideAndRunWebFetch(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    shouldForceApproval: boolean,
    slot: AdmissionSlot,
  ): Promise<CallResult> {
    const fetchPage = this.deps.webFetch
    if (fetchPage === undefined) {
      return { outcome: toolFailure(`unknown tool ${call.name}`), isRejected: false }
    }
    if (!this.deps.isWorkspaceTrusted()) {
      return webFetchRestricted()
    }
    const parsed = webFetchArgs.safeParse(argumentsOf(call))
    if (!parsed.success) {
      return { outcome: toolFailure('invalid arguments: url is required'), isRejected: false }
    }
    const checked = await this.checkedPageUrl(parsed.data.url)
    if (checked === undefined) {
      return {
        outcome: webFetchRefusal({
          kind: 'unavailable',
          reason: MODEL_TEXT.webFetchUnavailable,
          visibleReason: UI_TEXT.webFetchUnavailable,
        }),
        isRejected: false,
      }
    }
    if (!checked.ok) {
      return { outcome: webFetchRefusal(checked.failure), isRejected: false }
    }
    const url = checked.url.href
    const query: PermissionQuery = {
      toolName: call.name,
      toolClass: 'network',
      command: approvalHost(checked.url),
    }
    const refusal = await this.judge(
      itemId,
      call,
      signal,
      query,
      { kind: WEB_FETCH_SUBJECT_KIND, target: url, toolName: call.name },
      shouldForceApproval,
    )
    if (refusal !== undefined) {
      return refusal
    }
    // The card or a hook was awaited: the turn may have stopped, the
    // workspace lost its trust, or the mode turned to one that refuses.
    const withdrawn = this.networkCallWithdrawn(call, query, signal, webFetchRestricted)
    if (withdrawn !== undefined) {
      return withdrawn
    }
    slot.admission = this.admitted(query, this.permissions.judge(query, this.policy()))
    // A page past the first window is fetched by offset.
    const pageOffset =
      typeof parsed.data.offset === 'number' && Number.isFinite(parsed.data.offset)
        ? Math.max(Math.floor(parsed.data.offset), 0)
        : undefined
    const result = await fetchPage(
      url,
      signal,
      () => this.isWebFetchStillAllowed(query),
      pageOffset,
    )
    // Asked again once the page is in: it reaches the model only while web
    // fetch is still allowed.
    return (
      this.networkCallWithdrawn(call, query, signal, webFetchRestricted) ?? {
        outcome: webFetchOutcome(result),
        isRejected: false,
      }
    )
  }

  /** Whether what allowed a web fetch still holds: trust, and a mode that does not refuse it. */
  private isWebFetchStillAllowed(query: PermissionQuery): boolean {
    return this.deps.isWorkspaceTrusted() && this.permissions.verdict(query) !== 'deny'
  }

  /**
  The refusal for a network call (a web fetch, a browser check) no longer
  allowed after an await; throws when the turn stopped.
  */
  private networkCallWithdrawn(
    call: FunctionCallItem,
    query: PermissionQuery,
    signal: AbortSignal,
    restricted: () => CallResult,
  ): CallResult | undefined {
    if (signal.aborted) {
      throw new AbortedError()
    }
    if (!this.deps.isWorkspaceTrusted()) {
      return restricted()
    }
    return this.permissions.verdict(query) === 'deny' ? this.refusedByMode(call) : undefined
  }

  /**
  A browser check (M81, PLAN.md D49): refused in Restricted Mode, and for
  a call it would refuse anyway, before any card; then judged as a network
  tool per host, its card naming the URL. A host beyond loopback and the
  user's setting is reached only once the user allowed it on a card (this
  call's, or an "always" they chose on one in this session): Bypass alone
  never widens the check, so the card is asked there too. The setting is
  read again after the card, and the page reaches the model only while the
  check is still allowed.
  */
  private async decideAndRunBrowserCheck(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    shouldForceApproval: boolean,
    slot: AdmissionSlot,
  ): Promise<CallResult> {
    const browser = this.deps.browserCheck
    if (browser === undefined) {
      return { outcome: toolFailure(`unknown tool ${call.name}`), isRejected: false }
    }
    const {
      browserCheckOutcome,
      browserCheckRefused,
      browserCheckScope,
      browserScopeKey,
      extraHostSet,
      placeBrowserCall,
    } = await this.toolRun()
    if (!this.deps.isWorkspaceTrusted()) {
      return browserCheckRestrictedCall()
    }
    const placed = placeBrowserCall(argumentsOf(call), extraHostSet(browser.extraHosts()))
    if (!placed.ok) {
      return { outcome: browserCheckRefused(placed), isRejected: false }
    }
    const { placement, actions } = placed
    const query: PermissionQuery = {
      toolName: call.name,
      toolClass: 'network',
      command: placement.approvalHost,
    }
    const isWidening = placement.kind === 'needsWidening'
    const refusal = await this.judge(
      itemId,
      call,
      signal,
      query,
      {
        kind: isWidening ? BROWSER_CHECK_WIDEN_SUBJECT_KIND : BROWSER_CHECK_SUBJECT_KIND,
        target: placement.url,
        toolName: call.name,
      },
      shouldForceApproval || (isWidening && !this.permissions.isAllowedForSession(query)),
    )
    if (refusal !== undefined) {
      return refusal
    }
    const withdrawn = this.networkCallWithdrawn(call, query, signal, browserCheckRestrictedCall)
    if (withdrawn !== undefined) {
      return withdrawn
    }
    slot.admission = this.admitted(query, this.permissions.judge(query, this.policy()))
    // The scope the card covered, frozen now; trust, the mode, the runtime
    // setting and that scope are read again while the check is prepared and
    // runs (M81 A1).
    const scope = browserCheckScope(placement, browser.extraHosts())
    const approvalKey = browserScopeKey(placement.url, scope)
    const admission: CheckAdmission = () => {
      if (
        !this.deps.isWorkspaceTrusted() ||
        !browser.isOffered() ||
        this.permissions.verdict(query) === 'deny'
      ) {
        return 'notOffered'
      }
      const now = browserCheckScope(placement, browser.extraHosts())
      return browserScopeKey(placement.url, now) === approvalKey ? 'ok' : 'scopeChanged'
    }
    // A browser runs, and a page it drives can make a local server change
    // files: a restore says so, as for commands (M86, spec 8).
    this.noteProcessRan()
    const result = await browser.check(
      {
        url: placement.url,
        actions,
        allowedHosts: scope.allowedHosts,
        approvalKey,
        includeScreenshot: true,
        signal,
      },
      admission,
    )
    return (
      this.networkCallWithdrawn(call, query, signal, browserCheckRestrictedCall) ?? {
        outcome: browserCheckOutcome(placement.url, result),
        isRejected: false,
      }
    )
  }

  /**
  A `legal_scan` call (M97, PLAN.md D76): a read in every mode, stopped
  by Stop. The helper enforces the contract; this maps its outcome to the
  row, with a trust refusal in the user's language.
  */
  private async runLegalScan(call: FunctionCallItem, signal: AbortSignal): Promise<ToolOutcome> {
    const outcome = await runLegalScanCall(
      argumentsOf(call),
      this.deps.legalScan,
      this.deps.isWorkspaceTrusted(),
      signal,
      UI_TEXT.legalScanDisclaimer,
    )
    if (outcome.ok) {
      return { output: outcome.json, visibleOutput: outcome.json }
    }
    return outcome.isRestricted
      ? toolFailure(outcome.reason, UI_TEXT.legalScanUntrusted)
      : toolFailure(outcome.reason)
  }

  /**
  A `toolchains` call (M110t TA, PLAN.md D90.27): a read in every mode,
  stopped by Stop. The helper enforces the contract; this maps its
  outcome to the row.
  */
  private async runToolchains(call: FunctionCallItem, signal: AbortSignal): Promise<ToolOutcome> {
    const outcome = await runToolchainsCall(argumentsOf(call), this.deps.toolchains, signal)
    return outcome.ok
      ? { output: outcome.json, visibleOutput: outcome.json }
      : toolFailure(outcome.reason)
  }

  /**
  A read-only code intelligence call (M67): a read in every mode, stopped
  by Stop. Every file the live read guard let it read is what it touched
  (M78), for the dispatcher's fence.
  */
  private async readCode(
    tool: Exclude<CodeIntelTool, 'renameSymbol'>,
    call: FunctionCallItem,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    const deps = this.codeIntelDeps()
    if (deps === undefined) {
      return toolFailure(`unknown tool ${call.name}`)
    }
    const names: string[] = []
    const canReadFile: NonNullable<CodeIntelDeps['canReadFile']> = (file) => {
      const isReadable = deps.canReadFile?.(file) !== false
      if (isReadable) {
        names.push(file.relative, file.canonical)
      }
      return isReadable
    }
    const { runCodeIntelRead } = await this.codeIntelligence()
    const outcome = await unlessStopped(
      runCodeIntelRead(tool, call.arguments, { ...deps, canReadFile }, signal),
      signal,
    )
    // A provider's answer (a hover's text) may quote what no placed file holds.
    return { ...outcome, touched: { names, complete: false } }
  }

  /**
  `rename_symbol` (M67, PLAN.md D49): the edit planned and checked before
  any card (a refused rename asks nothing), judged as an edit whose card
  names its files (protected if any file is, D24), then written file by
  file after every file is checked again.
  */
  private async decideAndRunRename(
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    shouldForceApproval: boolean,
    isAllowed: () => boolean,
    slot: AdmissionSlot,
    provisionalSeen: Map<string, string>,
  ): Promise<CallResult> {
    const assertFirstWrite = this.editAdmission(call, isAllowed)
    const deps = this.codeIntelDeps()
    if (deps === undefined) {
      return { outcome: toolFailure(`unknown tool ${call.name}`), isRejected: false }
    }
    // Plan refuses every edit: the language service is not even asked then.
    if (
      this.judgementWithHook({ toolName: call.name, toolClass: 'edit' }, false).verdict === 'deny'
    ) {
      return this.refusedByMode(call)
    }
    // The plan the PreToolUse hooks were shown, if they were: it is the one
    // written, each file checked again for its content after the card. A
    // hook's new arguments are a new call object, planned afresh.
    const {
      planRenameCall,
      renameRefused,
      isProtectedRename,
      renameCardPath,
      applyRename,
      CodeIntelRefusal,
    } = await this.codeIntelligence()
    const planning = this.hookRenamePlans.get(call) ?? planRenameCall(call.arguments, deps)
    this.hookRenamePlans.delete(call)
    const planned = await unlessStopped(planning, signal)
    if (!planned.ok) {
      return { outcome: renameRefused(planned), isRejected: false }
    }
    const { plan } = planned
    const query: PermissionQuery = {
      toolName: call.name,
      toolClass: 'edit',
      isProtected: isProtectedRename(plan),
    }
    const run = this.active?.scheduleRun
    if (run !== undefined) {
      this.scheduledRenamePaths.set(
        call,
        plan.files.map((file) => file.canonical),
      )
      const safe = await run.decide(
        this.scheduledAction(itemId, call, query, shouldForceApproval),
        false,
      )
      if (!safe.allowed)
        return {
          outcome: refusedOutcome(call, safe.reason ?? run.modelText.approvalRefused),
          isRejected: true,
        }
    }
    const refusal = await this.judge(
      itemId,
      call,
      signal,
      query,
      { kind: 'fileWrite', path: renameCardPath(plan), toolName: call.name },
      shouldForceApproval,
    )
    if (refusal !== undefined) {
      return refusal
    }
    slot.admission = this.admitted(query, this.permissions.judge(query, this.policy()))
    // Every planned name lapses stale grants before the rechecks await I/O.
    // Only successful native writes enter this session's automatic check round.
    const completions: (() => void)[] = []
    // What the rename read or wrote, each past the live guard (M78's dispatcher fence).
    const touched: string[] = []
    let hasWritten = false
    try {
      for (const file of plan.files) {
        completions.push(
          this.workspaceEdits.beginEdit(
            { relative: file.canonical, absolute: file.checkedAbsolute },
            [file.relative, file.canonical],
          ),
        )
      }
      const outcome = await applyRename(plan, {
        workspaceRoot: this.deps.workspaceRoot,
        platform: this.deps.platform,
        io: this.scheduledIo(this.toolWrites()?.io ?? this.deps.io),
        provisionalSeen,
        signal,
        beforeAccess: (file) => {
          const inPlace = this.inPlaceRefusalFor(call.name)
          if (inPlace !== undefined)
            throw new CodeIntelRefusal(inPlace.output, inPlace.visibleOutput)
          if (
            this.isDisposed ||
            this.isHostClosing() ||
            !this.deps.isWorkspaceTrusted() ||
            this.policy().files.isDenied([file.relative, file.canonical])
          ) {
            throw new CodeIntelRefusal(
              CODE_INTEL_MODEL_TEXT.codeIntelPolicyRefused,
              UI_TEXT.codeIntelPolicyRefused,
            )
          }
          if (!hasWritten) assertFirstWrite(file)
          touched.push(file.relative, file.canonical)
        },
        onWritten: (file) => {
          hasWritten = true
          this.noteEdited(file, provisionalSeen)
        },
      })
      return {
        outcome: { ...outcome, touched: { names: touched, complete: true } },
        isRejected: false,
      }
    } finally {
      for (const complete of completions) {
        complete()
      }
    }
  }

  /**
  The permission check and, when it allows, the tool itself. May throw (an
  abort, an I/O error). Every path that runs the call fills `slot` at its
  admission, for the dispatcher's fence (M78).
  */
  private async decideAndRun(
    turnId: string,
    itemId: string,
    call: FunctionCallItem,
    signal: AbortSignal,
    goalCommandRevision: number,
    slot: AdmissionSlot,
    isInteractiveShell: boolean,
    provisionalSeen: Map<string, string>,
    shouldForceApproval = false,
  ): Promise<CallResult> {
    if (this.modelPolicy().tools.calling.state !== 'yes') {
      return {
        outcome: toolFailure(
          MODEL_API_MODEL_TEXT.toolCallingUnavailable,
          UI_TEXT.modelToolCallingUnavailable,
        ),
        isRejected: false,
      }
    }
    // A playback names no tool (D203): every call is refused, offered or
    // not, in every mode, Bypass included, and answered to the model.
    if (this.isPlaybackTurn()) {
      return {
        outcome: toolFailure(playbackToolRefusal(call.name)),
        isRejected: true,
      }
    }
    // The Reviewer only reads (M70): a tool it names that is not one of its
    // own is refused, offered or not, in every mode, Bypass included.
    if (this.isReviewing() && !isReviewerTool(call.name)) {
      return {
        outcome: toolFailure(reviewerToolRefusal(call.name)),
        isRejected: true,
      }
    }
    const inPlace = this.inPlaceRefusalFor(call.name)
    if (inPlace !== undefined) {
      return { outcome: inPlace, isRejected: true }
    }
    const isVerified = this.verificationAdmission(signal)
    const isAllowed: CallAdmission = (detached) =>
      isVerified(detached) && this.inPlaceRefusalFor(call.name) === undefined
    const external = this.externalTool(call.name)
    if (
      external?.kind === 'mcp' &&
      this.mcpDeclarations()?.isUndiscovered(call.name, this.isToolSearchAllowed()) === true
    ) {
      // 4-H4: a deferred tool is callable only after tool_search loads
      // it; naming it is not loading it.
      return {
        outcome: toolFailure(`${call.name} ${MODEL_API_MODEL_TEXT.toolSearchLoadFirst}`),
        isRejected: true,
      }
    }
    if (external !== undefined && this.isSideChat) {
      return {
        outcome: toolFailure(`${call.name} ${MODEL_API_MODEL_TEXT.toolRefusedByMode}`),
        isRejected: true,
      }
    }
    // The IDE tool reads VS Code's Problems panel: a read, in every mode.
    let toolClass: ToolClass | undefined = classifyTool(call.name)
    if (external !== undefined) {
      toolClass = external.kind === 'ide' ? 'read' : 'mcp'
    }
    if (toolClass === undefined) {
      // 4-H4: a tool this turn's frozen catalogue declared whose server
      // has since stopped or relisted is unavailable, not unknown.
      return {
        outcome: toolFailure(
          this.mcpDeclarations()?.wasDeclared(call.name) === true
            ? `${call.name} ${MCP_POOL_MODEL_TEXT.mcpToolUnavailable}`
            : `unknown tool ${call.name}`,
        ),
        isRejected: false,
      }
    }
    if (this.active?.scheduleRun !== undefined) {
      const run = this.active.scheduleRun
      const safe = await run.decide(
        this.scheduledAction(
          itemId,
          call,
          { toolName: call.name, toolClass },
          shouldForceApproval ||
            call.name === MODEL_API_SUBAGENT_TOOLS.readResult ||
            call.name === MODEL_API_SUBAGENT_TOOLS.wait,
        ),
        external !== undefined,
      )
      const feature = paidFeatureOf(call.name)
      if (
        toolClass === 'spawn' ||
        !safe.allowed ||
        (feature !== undefined && !run.allowsPaid(feature, shouldForceApproval))
      ) {
        return {
          outcome: refusedOutcome(
            call,
            safe.reason ??
              run.refuse(
                this.scheduledAction(
                  itemId,
                  call,
                  { toolName: call.name, toolClass },
                  shouldForceApproval,
                ),
                run.modelText.paidRefused,
              ),
          ),
          isRejected: true,
        }
      }
      slot.scheduleDecision = itemId
    }
    // The allowlist binds every dispatcher, including memory's specialized
    // path: definitions alone cannot stop a model calling a tool by name.
    if (
      (this.deps.toolAllowlist !== undefined && !this.deps.toolAllowlist.includes(call.name)) ||
      (this.agent?.toolAllowlist !== undefined && !this.agent.toolAllowlist.includes(call.name))
    ) {
      return {
        outcome: toolFailure(MODEL_API_MODEL_TEXT.agentToolNotOffered, UI_TEXT.agentToolNotOffered),
        isRejected: false,
      }
    }
    if (isMemoryTool(call.name)) {
      return await this.decideAndRunMemory(
        itemId,
        call,
        signal,
        toolClass,
        shouldForceApproval,
        isAllowed,
        slot,
      )
    }
    if (call.name === MODEL_API_TOOLS.browserCheck) {
      return await this.decideAndRunBrowserCheck(itemId, call, signal, shouldForceApproval, slot)
    }
    if (toolClass === 'network') {
      return await this.decideAndRunWebFetch(itemId, call, signal, shouldForceApproval, slot)
    }
    if (call.name === CODE_INTEL_TOOLS.renameSymbol) {
      return await this.decideAndRunRename(
        itemId,
        call,
        signal,
        shouldForceApproval,
        isAllowed,
        slot,
        provisionalSeen,
      )
    }
    if (
      this.isSubagent &&
      (isSubagentTool(call.name) ||
        call.name === MODEL_API_TOOLS.askUser ||
        call.name === MODEL_API_TOOLS.createGoal ||
        call.name === MODEL_API_TOOLS.getGoal ||
        call.name === MODEL_API_TOOLS.updateGoal ||
        call.name === MODEL_API_TOOLS.reportProgress ||
        call.name === MODEL_API_TOOLS.recallOutput)
    ) {
      return { outcome: subagentFailure('tool unavailable to a subagent'), isRejected: true }
    }
    if (call.name === MODEL_API_SUBAGENT_TOOLS.spawn) {
      return await this.decideAndRunSpawn(turnId, call, signal, shouldForceApproval, slot)
    }
    if ((toolClass === 'shell' || toolClass === 'mcp') && !this.deps.isWorkspaceTrusted()) {
      // Restricted Mode (PLAN.md D13): the tool is not offered, and a model
      // that calls it anyway is refused, never prompted.
      let reason: string
      if (this.deps.hostKind === undefined || this.deps.hostKind === 'vscode') {
        reason =
          toolClass === 'mcp'
            ? MODEL_API_MODEL_TEXT.mcpRestrictedMode
            : MODEL_API_MODEL_TEXT.shellRestrictedMode
      } else {
        reason =
          toolClass === 'mcp'
            ? MODEL_API_MODEL_TEXT.runtimeMcpRefused
            : MODEL_API_MODEL_TEXT.runtimeNoShell
      }
      return { outcome: toolFailure(reason), isRejected: true }
    }
    const policy = this.policy()
    let approvedImagePlan: ImagePlan | undefined
    if (toolClass === 'paid') {
      const prepared = await this.imagePlan(call)
      if (!prepared.ok) {
        return { outcome: toolFailure(prepared.reason), isRejected: false }
      }
      // The permission settings bind the image tools too (M78): an edit
      // sends its sources to Meta, and the image is a file written.
      const denied = [prepared.plan.target, ...prepared.plan.sources].find((file) =>
        policy.files.isDenied([file.relative, file.canonical]),
      )
      if (denied !== undefined) {
        return { outcome: deniedPath(denied.relative), isRejected: true }
      }
      approvedImagePlan = prepared.plan
    }
    const target = toolClass === 'edit' ? await this.editTarget(call) : undefined
    if (target?.ok === false) {
      // A path the tool would refuse anyway is refused before any card.
      const refusedPath = pick(argumentsOf(call), 'path')
      return {
        outcome: pathRefusal(target, refusedPath),
        isRejected: target.code === 'outside_workspace',
      }
    }
    if (target?.ok === true && policy.files.isDenied([target.relative, target.canonical])) {
      return { outcome: deniedPath(target.relative), isRejected: true }
    }
    // A sensitive file asks before read_file sends it to the model (D263),
    // judged on its canonical name under the policy as it stands.
    const sensitiveName =
      call.name === MODEL_API_TOOLS.readFile
        ? await this.sensitiveReadName(call.arguments, policy)
        : undefined
    // A follow-up that starts a new task is a paid child task like a spawn.
    const childTask = this.childTaskFor(call, undefined)
    const query: PermissionQuery = {
      toolName: call.name,
      toolClass: childTask === undefined ? toolClass : 'spawn',
      isUnattended:
        this.isSubagent ||
        this.deps.isUnattended?.() === true ||
        this.active?.confirmedRequest !== undefined ||
        this.active?.isGoalWake === true,
      // A shell's session rule is its command line; a sensitive read's is
      // the file (D263), so one grant never answers another file.
      command: toolClass === 'shell' ? pick(argumentsOf(call), 'command') : sensitiveName,
      ...(sensitiveName !== undefined && { isSensitiveRead: true }),
      hardware: this.hardwareGuard.current(),
      // The shell tool runs the platform's shell, whatever the call is named.
      dialect: this.deps.platform === 'win32' ? 'powershell' : 'bash',
      isProtected:
        target?.ok === true
          ? isProtectedPath(target.canonical)
          : approvedImagePlan !== undefined && isProtectedPath(approvedImagePlan.target.canonical),
      isReadOnly: external?.kind === 'mcp' && external.ref.isReadOnly,
      isPinnedReadOnly: external?.kind === 'mcp' && external.ref.isPinnedReadOnly,
    }
    const judgement = this.judgementWithHook(query, shouldForceApproval, policy)
    if (judgement.verdict === 'deny') {
      return await this.refused(call, judgement, signal)
    }
    if (judgement.settledBy === 'allowRule') {
      // Said on the row, as a card's answer would be: the user's rule ran it.
      this.emit({
        type: 'approvalResolved',
        approvalId: this.deps.newId(),
        itemId,
        decision: DECISION_APPROVED,
        resolvedBy: UI_TEXT.commandRuleResolver,
      })
    }
    const { verdict } = judgement
    let childGrant: ChildTaskGrant | undefined
    let requiresImageAsking = false
    let hardwareBinding: HardwareBinding | undefined
    if (childTask !== undefined) {
      // The same order as a spawn's (RV70x): the gates, then each wait
      // followed by a recheck. Only a spawn asks the contributor yes every
      // time; a follow-up rides the spawn's unless this session never had it.
      const gate = this.childTaskGate(childTask.modelId)
      const consent =
        gate === undefined
          ? await this.consentToChildTask(
              childTask,
              undefined,
              this.modelChildTaskWaits(call, signal, childTask, false, shouldForceApproval),
            )
          : { refusal: childTaskFailure(gate) }
      if ('refusal' in consent) {
        return { outcome: consent.refusal, isRejected: true }
      }
      childGrant = consent.grant
    } else if (verdict === 'ask') {
      let paid: PaidUseRequest | undefined
      if (approvedImagePlan !== undefined) {
        const image = await this.imageFunctions()
        paid = image.imageUseRequest(approvedImagePlan)
      }
      const approval = await this.askApproval(
        itemId,
        call,
        signal,
        query,
        paid === undefined
          ? {
              // A sensitive read is a tool, never a `fileWrite`: Edit
              // automatically answers those itself (D263, D24's rule).
              card:
                query.isSensitiveRead === true
                  ? { kind: 'tool', toolName: call.name }
                  : subjectFor(call, this.deps.platform, toolClass === 'mcp'),
            }
          : { paid },
        // A protected write never happens without a question (D24), even
        // when its feature is allowed always.
        shouldForceApproval || (paid !== undefined && query.isProtected === true),
        judgement,
      )
      if (!approval.isApproved) {
        return {
          outcome: refusedOutcome(call, approval.feedback, approval.deniedByHook === true),
          isRejected: true,
        }
      }
      // An image spending question deferred to its lease carries this call's
      // forced-ask flag to dispatch with the approval, never shared.
      requiresImageAsking = approval.requiresImageAsking ?? false
      hardwareBinding = approval.hardwareBinding
    }
    // A child task's grant was rechecked after its last wait (consentToChildTask).
    signal.throwIfAborted()
    const currentPolicy = this.policy()
    const currentJudgement = this.permissions.judge(query, currentPolicy)
    if (
      currentJudgement.verdict === 'deny' ||
      (verdict === 'allow' && currentJudgement.verdict === 'ask')
    ) {
      return await this.refused(call, currentJudgement, signal)
    }
    if ((toolClass === 'shell' || toolClass === 'mcp') && !this.deps.isWorkspaceTrusted()) {
      const modeOutcome = this.refusedByMode(call).outcome
      await this.notePermissionDenied(
        call.name,
        modeOutcome.failureReason ?? modeOutcome.output,
        signal,
      )
      return this.refusedByMode(call)
    }
    const deniedNow =
      target?.ok === true && currentPolicy.files.isDenied([target.relative, target.canonical])
        ? target
        : approvedImagePlan &&
          [approvedImagePlan.target, ...approvedImagePlan.sources].find((file) =>
            currentPolicy.files.isDenied([file.relative, file.canonical]),
          )
    if (deniedNow !== undefined) {
      const denied = deniedPath(deniedNow.relative)
      await this.notePermissionDenied(call.name, denied.failureReason ?? denied.output, signal)
      return { outcome: denied, isRejected: true }
    }
    // What the call's side effects and the dispatcher's fence judge again.
    const admission = this.admitted(query, currentJudgement, hardwareBinding)
    slot.admission = admission
    // Every live session hears the names before perform can write or format.
    // Completion advances their state again, including on a failed write.
    const completeEdit =
      target?.ok === true
        ? this.workspaceEdits.beginEdit(
            { relative: target.canonical, absolute: target.checkedAbsolute },
            [target.relative, target.canonical],
          )
        : undefined
    let performed: Performed
    try {
      performed = await this.perform(
        itemId,
        call,
        signal,
        goalCommandRevision,
        isAllowed,
        admission,
        turnId,
        isInteractiveShell,
        provisionalSeen,
        childGrant,
        target?.ok === true ? target : undefined,
        approvedImagePlan,
        requiresImageAsking,
      )
    } finally {
      completeEdit?.()
    }
    if (target?.ok !== true) {
      return { ...performed, isRejected: false }
    }
    const isEdited =
      performed.outcome.patch !== undefined && performed.outcome.failureReason === undefined
    if (isEdited) {
      this.noteEdited(target, provisionalSeen)
    }
    const thenRunRequest = thenRunOf(call.arguments)
    if (thenRunRequest.kind === 'absent') {
      return { ...performed, isRejected: false }
    }
    // Present but not a command line: reported as not run, never silently
    // dropped (M101).
    if (thenRunRequest.kind === 'invalid') {
      return {
        outcome: {
          ...performed.outcome,
          output: `${performed.outcome.output}\n\n${fill(MODEL_API_MODEL_TEXT.thenRunNotRun, { reason: MODEL_API_MODEL_TEXT.thenRunNotString })}`,
          thenRun: {
            command: THEN_RUN_ARGUMENT,
            outcome: 'notRun',
            detail: UI_TEXT.thenRunNotString,
            output: '',
          },
        },
        isRejected: false,
      }
    }
    if (!isEdited) {
      return {
        outcome: {
          ...performed.outcome,
          output: `${performed.outcome.output}\n${MODEL_API_MODEL_TEXT.thenRunEditFailed}`,
        },
        isRejected: false,
      }
    }
    return {
      ...(await this.thenRun(
        itemId,
        target,
        thenRunRequest.command,
        performed.outcome,
        signal,
        shouldForceApproval,
        isAllowed,
        provisionalSeen,
      )),
      isRejected: false,
    }
  }

  /**
  A file an edit tool wrote (M68): a new state of it in the ledger, checked
  after this round, the runs on its earlier state no longer counting, and
  remembered since the user's input.
  */
  private noteEdited(
    target: {
      readonly relative: string
      readonly absolute: string
      readonly canonical: string
      readonly checkedAbsolute: string
    },
    provisionalSeen: ReadonlyMap<string, string>,
  ): void {
    // By the real path and canonical name confinement found at the edit, with
    // what the edit left: nothing later follows a link retargeted since, and
    // the editor reads the file only while it still holds that (the Codex
    // review of PR #54).
    const fingerprint = provisionalSeen.get(target.absolute)
    const file: EditedFile = {
      relative: target.canonical,
      absolute: target.checkedAbsolute,
      ...(fingerprint !== undefined && { fingerprint }),
    }
    this.verifyState().ledger.noteEdit(file, [target.relative, target.canonical])
  }

  /**
  A then_run that ran a configured check's own command, as the check itself
  would run it, is a run of that check on the state the edit left (M68;
  PR #54's reviews): it counts for the fix loop, and the round does not run
  the check again. Not for a check that takes the changed files (the
  then_run passed none). It ran under the shell's cap, not the check's: a
  pass counts only when the check's cap is no shorter, a time-out only
  when it is no longer (Grok's review); a failure is a failure either way.
  */
  private async noteCheckCommandRun(
    line: string,
    result: ShellResult,
    startedOn: ReadonlyMap<string, RunSnapshot>,
    elapsedMs: number,
  ): Promise<void> {
    // The loop's functions come from the lazy verify chunk (D6).
    const verify = await this.verifyFunctions()
    const outcome = verify.outcomeOf(result)
    for (const check of this.checkCommands()) {
      const cap = checkTimeoutMs(check)
      const snapshot = startedOn.get(check.name)
      // D121: the follow-up runs with no deadline of its own, so a pass
      // counts only when the run finished within the check's own cap; with
      // no deadline nothing can time out. A failure counts either way.
      const isSameRun =
        snapshot !== undefined &&
        check.command === line.trim() &&
        check.changedFiles !== true &&
        (outcome !== 'passed' || elapsedMs <= cap)
      if (isSameRun) {
        this.verifyState().ledger.record(outcome, snapshot)
      }
    }
  }

  /**
  An edit's `then_run` (M68, SoL-Pi's Action Fusion, reimplemented): the
  command by the shell tool's path, hooks included (the M68 review), run
  only if the file still holds what the edit left (formatted, when format
  on edit is on); its result is the call's second one.
  */
  private async thenRun(
    itemId: string,
    target: FormatTarget,
    command: string,
    edit: ToolOutcome,
    signal: AbortSignal,
    isForced: boolean,
    isAllowed: () => boolean,
    provisionalSeen: ReadonlyMap<string, string>,
  ): Promise<Performed> {
    // The loop's functions come from the lazy verify chunk (D6).
    const verify = await this.verifyFunctions()
    const effects = newHookEffects()
    // The state a check of the same command would start on, taken before it runs.
    const startedOn = new Map(
      this.checkCommands().map((check) => [
        check.name,
        this.verifyState().ledger.snapshot(check.name, 'project'),
      ]),
    )
    let ran: CommandOutcome
    // D121: no default deadline of ours — then_run runs until it ends or the
    // person stops it, like the shell tool itself.
    const startedAt = this.deps.now()
    try {
      // then_run is the shell by another name: a narrowed agent without the shell tool has none.
      ran = this.canRunShell()
        ? await this.runVerifyCommand(
            itemId,
            {
              line: command,
              ruleCommand: command,
              description: THEN_RUN_DESCRIPTION,
              isForced,
              guard: () => this.isAsEdited(target, isAllowed, provisionalSeen),
            },
            signal,
            effects,
            isAllowed,
          )
        : {
            kind: 'skipped',
            skip: 'refused',
            detail: MODEL_API_MODEL_TEXT.agentToolNotOffered,
            visibleDetail: UI_TEXT.agentToolNotOffered,
          }
    } catch (error: unknown) {
      // Stopped at its hooks or its card: the edit happened, so the call keeps
      // its result and its diff; the turn ends when the loop sees the stop.
      // isAbortRequested(signal) is signal.aborted.
      const cancelled: Performed = {
        outcome: {
          ...edit,
          output: `${edit.output}\n\n${fill(MODEL_API_MODEL_TEXT.thenRunNotRun, { reason: MODEL_API_MODEL_TEXT.toolCancelledByStop })}`,
          thenRun: { command, outcome: 'cancelled', output: '' },
        },
        hookEffects: effects,
      }
      if (error instanceof AbortedError) {
        return cancelled
      }
      // eslint-disable-next-line unicorn/prefer-combined-guards -- separate guards keep this catch NARROW for check:catches; the combined guard classifies GENERIC (PLAN §8, RLF-UNICORN79).
      if (signal.aborted) {
        return cancelled
      }
      throw error
    }
    if (ran.kind === 'skipped') {
      const reason = verify.skipReason(ran.skip, ran.detail)
      // The row's line is in the user's language (verifyText.ts); a hook's or
      // the user's own words are shown as they are.
      const shown = ran.visibleDetail ?? ran.detail
      return {
        outcome: {
          ...edit,
          output: `${edit.output}\n\n${fill(MODEL_API_MODEL_TEXT.thenRunNotRun, { reason })}`,
          thenRun: {
            command,
            outcome: 'notRun',
            skip: ran.skip,
            ...(shown !== undefined && shown.trim() !== '' && { detail: shown }),
            output: '',
          },
        },
        hookEffects: effects,
      }
    }
    const { line, result } = ran
    if (isAllowed())
      await this.noteCheckCommandRun(
        line,
        result,
        startedOn,
        Math.max(0, this.deps.now() - startedAt),
      )
    // TOOLCAP: whole like every shell result; the one bound cuts it with a
    // spill and notices where the edit's outcome enters.
    const finished = shellOutcome(result, undefined, TOOL_OUTPUT_MAX_CHARS, true)
    return {
      outcome: {
        ...edit,
        output: `${edit.output}\n\n${MODEL_API_MODEL_TEXT.thenRunLead} $ ${line}\n${finished.output}`,
        // The command's output may quote any file: the outcome can no longer name them all.
        touched: { names: edit.touched?.names ?? [], complete: false },
        thenRun: {
          command: line,
          outcome: verify.outcomeOf(result),
          // D121: no trimming of ours — then_run reads whole like every
          // shell result; the host's one bound cuts it with a spill.
          output: shellText(result, TOOL_OUTPUT_MAX_CHARS, true),
          ...(result.exitCode !== null && { exitCode: result.exitCode }),
        },
      },
      hookEffects: effects,
    }
  }

  /** Whether the file still holds what the edit left: `then_run`'s guard (M68). */
  private async isAsEdited(
    target: FormatTarget,
    isAllowed: () => boolean,
    provisionalSeen: ReadonlyMap<string, string>,
  ): Promise<boolean> {
    if (!isAllowed() || this.policy().files.isDenied([target.relative, target.canonical]))
      return false
    let current: string | undefined
    try {
      current = await this.deps.io.readFile(target.checkedAbsolute, target.checkedAbsolute)
    } catch {
      // The record names the unread guard file, never the failure's text.
      this.deps.log.warn(`then_run's guard could not read the file`)
      return false
    }
    return (
      isAllowed() &&
      !this.policy().files.isDenied([target.relative, target.canonical]) &&
      current !== undefined &&
      fingerprint(current) === provisionalSeen.get(target.absolute)
    )
  }

  /** Trusted tool routing facts, independent of whatever its returned text claims. */
  private toolProvenance(name: string): VaultTaint | undefined {
    const external = this.externalTool(name)
    if (
      name === MODEL_API_TOOLS.webFetch ||
      (external?.kind === 'ide' && external.tool.name === 'webFetch')
    )
      return vaultProvenance('web', name)
    if (
      name === MODEL_API_TOOLS.browserCheck ||
      (external?.kind === 'ide' && external.tool.name === 'browserCheck')
    )
      return vaultProvenance('browser', name)
    return external?.kind === 'mcp' ? vaultProvenance('mcp', external.ref.server) : undefined
  }

  /**
  The row and the replay entry of a finished call. Every function call the
  model made gets its output here, whatever happened (PLAN.md D26): a call
  left without one makes the stored conversation invalid for every later
  request, the compaction included.
  */
  private finishCall(
    turnId: string,
    started: ItemSnapshot,
    call: FunctionCallItem,
    outcome: ToolOutcome,
    status: string,
    provisionalSeen: ReadonlyMap<string, string> | undefined,
    run: UnattendedRun | undefined,
    decisionId: string | undefined,
    scope: RecordingScope | undefined,
    // TOOLCAP: the request-bound output for the replay item: the bound's own
    // text for finished calls, fixed harness words for calls that never ran.
    // The type keeps an unbounded string from ever reaching a request.
    requestOutput: BoundedToolText | readonly FunctionOutputPart[],
  ): ReplayItem {
    const { itemId } = started
    const outputRef = outcome.patch === undefined ? undefined : `${OUTPUT_REF_PREFIX}${itemId}`
    if (outputRef !== undefined && outcome.patch !== undefined) {
      this.outputs.set(outputRef, outcome.patch.document)
    }
    const completed: ItemSnapshot = {
      ...started,
      status,
      visibleOutput: outcome.visibleOutput,
      ...(outcome.refusalCode !== undefined && { refusalCode: outcome.refusalCode }),
      ...(outcome.exitCode !== undefined && { exitCode: outcome.exitCode }),
      ...(started.recordedAt !== undefined && {
        durationMs: Math.max(0, this.deps.now() - Date.parse(started.recordedAt)),
      }),
      ...(outcome.patch !== undefined && {
        changedFiles: agentFilesFromPatch(outcome.patch.document),
      }),
      ...(outcome.failureReason !== undefined && { failureReason: outcome.failureReason }),
      ...(outputRef !== undefined &&
        outcome.patch !== undefined && {
          patchRef: { id: outputRef, byteLen: Buffer.byteLength(outcome.patch.document) },
          patchSummary: outcome.patch.summary,
        }),
      ...(outcome.verifySummary !== undefined && { verifySummary: outcome.verifySummary }),
      ...(outcome.thenRun !== undefined && { thenRun: outcome.thenRun }),
    }
    this.rerecordTranscript(completed)
    const taintSource = this.toolProvenance(call.name)
    const replay: ReplayItem = {
      turnId,
      provenance: this.vaultTaint.derived(taintSource),
      item: callOutputItem(call.call_id, requestOutput),
    }
    this.replay.push(replay)
    // No await or observer callback splits publication from its write proof.
    if (provisionalSeen !== undefined)
      for (const [absolute, hash] of provisionalSeen) this.seenFiles.set(absolute, hash)
    this.emit({ type: 'itemCompleted', item: completed })
    const source: ContentSource =
      decisionId === undefined && outcome.failureReason !== undefined
        ? { kind: 'harness', operation: 'tool-refusal' }
        : { kind: 'tool', callId: call.call_id }
    const isOpaque =
      source.kind === 'tool' &&
      (outcome.touched?.complete !== true || outcome.touched.names.length === 0)
    if (decisionId !== undefined) this.active?.scheduleLedger?.decideTool(call.call_id)
    this.recordContent(replay, run, source, isOpaque, scope, decisionId)
    const touchedNames = outcome.touched?.names ?? []
    if (outcome.failureReason === undefined)
      for (const name of touchedNames)
        this.editContent.set(
          pathModule(this.deps.platform)
            .resolve(this.deps.workspaceRoot, name)
            .replaceAll('\\', '/'),
          contentHash(JSON.stringify(replay.item)),
        )
    const outputImages = outcome.outputParts?.filter((part) => part.type === 'input_image') ?? []
    if (outputImages.length > 0) {
      this.pendingOutputMedia.set(replay, outputImages)
    }
    if (outcome.visibleFile !== undefined) this.readFiles.push(outcome.visibleFile)
    if (outcome.mediaFile !== undefined) this.readMediaFiles.push(outcome.mediaFile)
    const readParts = [
      ...(outcome.visibleFile === undefined ? [] : [JSON.stringify(outcome.visibleFile.part)]),
      ...(outcome.mediaFile === undefined ? [] : [JSON.stringify(outcome.mediaFile)]),
    ]
    for (const bytes of readParts) {
      this.contentOrigins.set(contentHash(bytes), { source, scope: isOpaque ? undefined : scope })
      if (decisionId !== undefined && run === this.active?.scheduleRun)
        this.active?.scheduleLedger?.decided(bytes, source, decisionId)
    }
    return replay
  }

  /**
  A PostToolUseFailure hook's corrected call (Muse 1.4.0, M91 lane R): the
  same tool only, as a new call through PreToolUse, policy, path
  confinement and approval, bounded by HOOK_ON_FAILURE_MAX_DEPTH. A refusal
  names its reason for the model; the original failure stands.
  */
  private async correctionFor(
    call: FunctionCallItem,
    updatedInput: Record<string, unknown>,
    correctionsUsed: number,
    signal: AbortSignal,
  ): Promise<{ ok: true; call: FunctionCallItem } | { ok: false; reason: string }> {
    signal.throwIfAborted()
    if (correctionsUsed >= HOOK_ON_FAILURE_MAX_DEPTH) {
      return refusedCorrection(plural(UI_TEXT.hookCorrectionTooDeep, HOOK_ON_FAILURE_MAX_DEPTH))
    }
    const { tool_name: named, ...args } = updatedInput
    // updatedInput replaces the arguments; only a tool_name restating this
    // same tool may ride along. Anything else naming a tool is refused: the
    // correction never switches tools.
    if (named !== undefined && (typeof named !== 'string' || named !== call.name)) {
      return refusedCorrection(UI_TEXT.hookCorrectionOtherTool)
    }
    const corrected: FunctionCallItem = { ...call, arguments: JSON.stringify(args) }
    // The full path re-vets the corrected call, but a path outside the
    // workspace is refused here with its reason instead of running at all. A
    // memory note's path is under its scope's root, not the workspace.
    if (isMemoryTool(call.name)) {
      signal.throwIfAborted()
      return { ok: true, call: corrected }
    }
    const target = await this.editTarget(corrected)
    if (target !== undefined && !target.ok) {
      return refusedCorrection(UI_TEXT.hookCorrectionOutside)
    }
    signal.throwIfAborted()
    return { ok: true, call: corrected }
  }

  /**
  A corrected call supersedes its failed attempt: the row stays in History,
  but its output and trailing hook context leave replay so one call_id
  answers once, before any replacement context the model will read.
  */
  private supersedeReplayOutput(replay: ReplayItem, outcome: ToolOutcome): void {
    const index = this.replay.indexOf(replay)
    if (index !== -1) {
      this.replay.splice(index)
    }
    this.pendingOutputMedia.delete(replay)
    if (outcome.visibleFile !== undefined) {
      const queued = this.readFiles.lastIndexOf(outcome.visibleFile)
      if (queued !== -1) {
        this.readFiles.splice(queued, 1)
      }
    }
    const mediaFile = outcome.mediaFile
    if (mediaFile === undefined) return
    const queuedMedia = this.readMediaFiles.lastIndexOf(mediaFile)
    if (queuedMedia !== -1) {
      this.readMediaFiles.splice(queuedMedia, 1)
    }
  }

  /**
  An imported PostToolUse hook's documented replacement of what the model
  sees (Cursor `updated_mcp_tool_output`, Copilot `modifiedResult`; M91
  lane W, D70 SoL-Pi rule 2). It replaces the call's replay output in
  place, before the next request is built, so packing archives what the
  model saw and `recall_output` returns those bytes. Anything the call had
  queued behind its output (an image, a read file) goes with it. The row
  keeps the real output, and a notice says the model saw the hook's.
  */
  private replaceOutput(replay: ReplayItem, outcome: ToolOutcome, value: HookReplacement['value']) {
    const index = this.replay.indexOf(replay)
    if (index === -1 || replay.item.type !== 'function_call_output') {
      return
    }
    this.supersedeReplayOutput(replay, outcome)
    // TOOLCAP: the hook's replacement is model-visible tool text, so it
    // enters through the bound under the call's own spill (overwriting the
    // original spill, so recall returns the bytes the model saw).
    const replacement = typeof value === 'string' ? value : JSON.stringify(value)
    this.replay.splice(index, 0, {
      ...replay,
      item: {
        ...replay.item,
        output: this.noteSyncCut(replay.item.call_id, replay.item.call_id, replacement),
      },
    })
    this.emit({ type: 'backendNotice', level: 'info', text: UI_TEXT.hookOutputReplaced })
  }

  private registeredStop(call: FunctionCallItem): HardwareStop | undefined {
    const command = pick(argumentsOf(call), 'command')
    return command !== undefined && classifyTool(call.name) === 'shell'
      ? hardwareStop(
          command,
          this.deps.platform === 'win32' ? 'powershell' : 'bash',
          this.hardwareGuard.current(),
        )
      : undefined
  }

  private async executeHardwareStop(stop: HardwareStop): Promise<ToolOutcome> {
    const [attempt] = await Promise.allSettled([
      (async () => {
        if (this.deps.io.runHardwareStop === undefined) throw new Error(UI_TEXT.hardwareRefused)
        return await this.deps.io.runHardwareStop(stop)
      })(),
    ])
    if (attempt.status === 'fulfilled') {
      const outcome = shellOutcome(attempt.value, MAKER_STOP_DEADLINE_MS)
      if (attempt.value.exitCode === 0 && outcome.failureReason === undefined) return outcome
      this.emit({ type: 'backendNotice', level: 'error', text: UI_TEXT.hardwareStopUnconfirmed })
      return { ...outcome, failureReason: UI_TEXT.hardwareStopUnconfirmed }
    }
    this.emit({ type: 'backendNotice', level: 'error', text: UI_TEXT.hardwareStopUnconfirmed })
    return {
      ...toolFailure(describe(attempt.reason)),
      failureReason: UI_TEXT.hardwareStopUnconfirmed,
    }
  }

  /** A serial call, including corrections and then_run, takes the same staged path. */
  private async runCall(
    turnId: string,
    givenCall: FunctionCallItem,
    signal: AbortSignal,
    goalCommandRevision: number,
    correctionsUsed = 0,
  ): Promise<HookToolResult> {
    const prepared = await this.prepareCall(turnId, givenCall, signal)
    const [result] = await Promise.allSettled([
      this.executeCall(turnId, prepared, signal, goalCommandRevision),
    ])
    return await this.settleCall(
      turnId,
      prepared,
      result,
      signal,
      goalCommandRevision,
      correctionsUsed,
    )
  }

  /** PreToolUse runs serially, before any call in a read group starts. */
  private async prepareCall(
    turnId: string,
    givenCall: FunctionCallItem,
    signal: AbortSignal,
  ): Promise<PreparedToolCall> {
    // D89.5: capture the command's origin before any hook, approval or directory
    // wait. Native entry rechecks the captured owner's isAllowed admission;
    // a later turn or an idle session cannot grant this command pass-through.
    const origin = this.active
    const originRun = origin?.scheduleRun
    const isInteractiveShell =
      !this.isSubagent &&
      !this.isSideChat &&
      origin?.turnId === turnId &&
      origin.confirmedRequest === undefined &&
      origin.scheduleRun === undefined
    const flags = this.toolFlags()
    const definition = this.tools(flags.hasShell, flags.hasSkills, flags.hasMemory).find(
      (tool) => tool.type === 'function' && tool.name === givenCall.name,
    )
    const call =
      this.strictTools &&
      this.deps.modelFacts?.(this.modelId)?.capabilities.supportsStrictTools === true &&
      definition?.type === 'function'
        ? { ...givenCall, arguments: restoreOptionalToolArguments(givenCall.arguments, definition) }
        : givenCall
    const preview = this.argumentPreviewRows.get(call.call_id)
    const itemId = preview?.itemId ?? this.deps.newId()
    const startedAt = this.deps.now()
    const provisionalSeen = new Map<string, string>()
    // A BeforeToolSelection hook took this tool away for the turn: the call is
    // refused at admission, before any PreToolUse hook sees it, while the
    // declared tool list stays exactly as the model saw it (M91 lane E).
    const selection = this.toolSelectionFor(turnId)
    const selectionReason =
      selection === undefined || isToolAllowedBySelection(call.name, selection)
        ? undefined
        : `${call.name}: ${UI_TEXT.hookToolRemoved}`
    // A playback names no tool (D203): a call it refuses in code below runs
    // no PreToolUse dispatch — a hook handler must neither observe nor shape
    // a call the turn refuses. The refusal itself still answers the model.
    const isPlaybackRefusal = this.isPlaybackTurn()
    const canonicalStop = this.registeredStop(call)
    const pre: HookDispatch =
      selectionReason === undefined && !isPlaybackRefusal
        ? await this.runHooks(
            'PreToolUse',
            turnId,
            {
              tool_name: call.name,
              tool_input: await this.preToolInput(call, signal),
              tool_use_id: itemId,
            },
            toolMatcherNames(call.name),
            signal,
            false,
            true,
            undefined,
            canonicalStop !== undefined,
          )
        : {
            blockedReason: isPlaybackRefusal ? undefined : selectionReason,
            contexts: [],
            messages: [],
            updatedInput: undefined,
            forceApproval: false,
            stopReason: undefined,
            approvalDecision: undefined,
          }
    const effectiveCall: FunctionCallItem =
      pre.updatedInput === undefined
        ? call
        : { ...call, arguments: JSON.stringify(pre.updatedInput) }
    // The Reviewer's tools are never paid, and it is refused every other (M70).
    // Otherwise the paid marker only: the grant (with the agent's model) is
    // prepared later in runToolCall.
    let paid: PaidFeature | undefined
    if (!this.isReviewing()) {
      paid =
        this.childTaskFor(effectiveCall, undefined) === undefined
          ? paidFeatureOf(call.name)
          : 'subagents'
    }
    const started: ItemSnapshot = {
      itemId,
      kind: 'toolCall',
      status: IN_PROGRESS,
      turnId,
      tool: call.name,
      args: effectiveCall.arguments,
      recordedAt: this.recordedNow(),
      ...(paid !== undefined && { paid }),
    }
    this.clearArgumentPreviewTimer(call.call_id)
    this.argumentPreviewRows.delete(call.call_id)
    if (preview === undefined) {
      this.recordTranscript(turnId, started)
    } else {
      this.rerecordTranscript(started)
    }
    this.emit({ type: 'itemStarted', item: started })
    return {
      call,
      effectiveCall,
      pre,
      started,
      startedAt,
      selectionReason,
      provisionalSeen,
      isInteractiveShell,
      originRun,
    }
  }

  /** A hook's question or refusal is a barrier, even for a read-only name. */
  private canParallelCall(prepared: PreparedToolCall): boolean {
    const { effectiveCall, pre } = prepared
    const external = this.externalTool(effectiveCall.name)
    // A sensitive read may need its card, so it never runs in a read
    // group (D263): judged here on the given spelling, and again at
    // dispatch on the canonical path, which a link can only add asks to.
    const given =
      effectiveCall.name === MODEL_API_TOOLS.readFile
        ? pick(argumentsOf(effectiveCall), 'path')?.replaceAll('\\', '/')
        : undefined
    const isSensitiveGiven =
      given !== undefined &&
      this.permissions.currentMode !== 'allowAll' &&
      this.policy().files.isSensitive([given])
    return (
      !isSensitiveGiven &&
      isParallelRead(effectiveCall.name) &&
      (external === undefined || external.kind === 'ide') &&
      pre.blockedReason === undefined &&
      pre.stopReason === undefined &&
      !pre.forceApproval &&
      this.judgementWithHook({ toolName: effectiveCall.name, toolClass: 'read' }, false).verdict ===
        'allow'
    )
  }

  private canWitnessRead(call: FunctionCallItem): boolean {
    return (
      call.name === MODEL_API_TOOLS.readFile &&
      this.enabledHooks().length === 0 &&
      this.enabledExtensionHooks().length === 0
    )
  }

  /** Text reads have a fresh proof from the exact confined source, without re-running the tool. */
  private async currentRepeatWitness(
    call: FunctionCallItem,
    signal: AbortSignal,
  ): Promise<string | undefined> {
    if (this.deps.repeatResultWitness !== undefined)
      return await this.deps.repeatResultWitness.current(call, signal)
    if (!this.canWitnessRead(call)) return undefined
    const given = pick(argumentsOf(call), 'path')
    if (given === undefined) return undefined
    const io = this.toolWrites()?.io ?? this.deps.io
    const file = await confineWorkspacePath(this.deps.workspaceRoot, given, this.deps.platform, io)
    if (!file.ok || this.policy().files.isDenied([file.relative, file.canonical])) return undefined
    signal.throwIfAborted()
    const raw = await io.readFile(file.checkedAbsolute, file.checkedAbsolute, signal)
    signal.throwIfAborted()
    return raw === undefined || this.policy().files.isDenied([file.relative, file.canonical])
      ? undefined
      : JSON.stringify([[file.relative, file.canonical], fingerprint(raw)])
  }

  private observedRepeatWitness(
    call: FunctionCallItem,
    outcome: ToolOutcome,
    provisionalSeen: ReadonlyMap<string, string>,
  ): string | undefined {
    if (this.deps.repeatResultWitness !== undefined)
      return this.deps.repeatResultWitness.observed(call, outcome)
    const { touched } = outcome
    const seen = touched?.seen === undefined ? undefined : provisionalSeen.get(touched.seen)
    return seen !== undefined && outcome.failureReason === undefined && this.canWitnessRead(call)
      ? JSON.stringify([touched?.names, seen])
      : undefined
  }

  private async executeCall(
    turnId: string,
    prepared: PreparedToolCall,
    signal: AbortSignal,
    goalCommandRevision: number,
    isParallelExecution = false,
  ): Promise<ExecutedToolCall> {
    const { effectiveCall, pre, started } = prepared
    const canonicalStop = this.registeredStop(effectiveCall)
    const itemId = started.itemId
    const slot: AdmissionSlot = {}
    let reads: RecordingScope | undefined
    let result: CallResult
    try {
      if (
        pre.blockedReason === undefined &&
        !pre.forceApproval &&
        pre.stopReason === undefined &&
        this.repeatGuard.needsWitness(effectiveCall)
      ) {
        let witness: string | undefined
        try {
          witness = await this.currentRepeatWitness(effectiveCall, signal)
        } catch {
          signal.throwIfAborted()
          // Without proof the call runs.
        }
        const action = this.repeatGuard.before(effectiveCall, witness)
        if (action !== 'run') {
          // D121: a repeat never stops the turn — say so plainly with the
          // repeat count and run the call; only the person stops it.
          this.emit({
            type: 'backendNotice',
            level: 'info',
            text: fill(UI_TEXT.modelApiToolRepeating, {
              tool: effectiveCall.name,
              count: formatNumber(action.repeat),
            }),
          })
        }
      }
      if (canonicalStop !== undefined) {
        result = { outcome: await this.executeHardwareStop(canonicalStop), isRejected: false }
      } else if (pre.blockedReason === undefined) {
        const recorded = await this.contentReads.run(recordOperation, {
          kind: 'tool',
          session: this,
          args: [
            turnId,
            itemId,
            effectiveCall,
            signal,
            goalCommandRevision,
            slot,
            prepared.isInteractiveShell,
            prepared.provisionalSeen,
            pre.forceApproval,
          ],
        })
        reads = recorded.scope
        result = recorded.value
      } else {
        result = { outcome: toolFailure(pre.blockedReason), isRejected: true }
      }
    } catch (error: unknown) {
      prepared.provisionalSeen.clear()
      if (error instanceof AbortedError) {
        throw new AbortedError()
      }
      // eslint-disable-next-line unicorn/prefer-combined-guards -- separate guards keep this catch NARROW for check:catches; the combined guard classifies GENERIC (PLAN §8, RLF-UNICORN79).
      if (signal.aborted) {
        throw new AbortedError()
      }
      // A tool that threw (a disk error, a directory for a file, an MCP
      // server's error or deadline) is a failed call the model is told
      // about, not the end of the turn.
      this.deps.log.warn(`Model API tool call failed: ${failureForLog(error)}`)
      result = { outcome: thrownToolOutcome(error), isRejected: false }
    }
    if (result.outcome.refusalCode !== undefined) result = { ...result, isRejected: true }
    // D263: a web, browser or MCP result this turn taints its memory
    // writes in Auto. Set on any outcome that was not refused before it
    // ran: a result the policy fence later replaces over-taints once,
    // toward asking, which is the safe direction.
    if (
      !result.isRejected &&
      (effectiveCall.name === MODEL_API_TOOLS.webFetch ||
        effectiveCall.name === MODEL_API_TOOLS.browserCheck ||
        this.externalTool(effectiveCall.name)?.kind === 'mcp')
    ) {
      this.turnReadUntrusted = true
    }
    if (signal.aborted || result.isRejected || result.outcome.failureReason !== undefined)
      prepared.provisionalSeen.clear()
    if (isParallelRead(effectiveCall.name) && this.externalTool(effectiveCall.name)?.kind !== 'mcp')
      signal.throwIfAborted()
    return {
      result,
      slot,
      isParallelExecution,
      reads,
    }
  }

  /** Media admission, replay, packing and PostToolUse settle in call order. */
  private async settleCall(
    turnId: string,
    prepared: PreparedToolCall,
    executed: PromiseSettledResult<ExecutedToolCall>,
    signal: AbortSignal,
    goalCommandRevision: number,
    correctionsUsed = 0,
  ): Promise<HookToolResult> {
    try {
      return await this.settlePreparedCall(
        turnId,
        prepared,
        executed,
        signal,
        goalCommandRevision,
        correctionsUsed,
      )
    } finally {
      prepared.provisionalSeen.clear()
    }
  }

  private async settlePreparedCall(
    turnId: string,
    prepared: PreparedToolCall,
    executed: PromiseSettledResult<ExecutedToolCall>,
    signal: AbortSignal,
    goalCommandRevision: number,
    correctionsUsed: number,
  ): Promise<HookToolResult> {
    const { call, effectiveCall, pre, started, startedAt, selectionReason } = prepared
    const isNativeRead =
      isParallelRead(effectiveCall.name) && this.externalTool(effectiveCall.name)?.kind !== 'mcp'
    if (
      executed.status === 'rejected' ||
      (signal.aborted && (isNativeRead || executed.value.isParallelExecution))
    ) {
      prepared.provisionalSeen.clear()
      // TOOLCAP: a stopped call carries fixed harness words (see the
      // incomplete-call site above for why the brand applies).
      const stopped = toolFailure(MODEL_API_MODEL_TEXT.toolCancelledByStop)
      this.finishCall(
        turnId,
        started,
        effectiveCall,
        stopped,
        CANCELLED,
        undefined,
        undefined,
        undefined,
        undefined,
        fixedHarnessText(stopped.output),
      )
      throw new AbortedError()
    }
    const itemId = started.itemId
    const { result, slot } = executed.value
    let isCommitted = false
    const checkStopped = () => {
      if (isCommitted || !signal.aborted || (!isNativeRead && !executed.value.isParallelExecution))
        return
      prepared.provisionalSeen.clear()
      // TOOLCAP: a stopped call carries fixed harness words (see the
      // incomplete-call site above for why the brand applies).
      const stoppedAfterRun = toolFailure(MODEL_API_MODEL_TEXT.toolCancelledByStop)
      this.finishCall(
        turnId,
        started,
        effectiveCall,
        stoppedAfterRun,
        CANCELLED,
        undefined,
        undefined,
        undefined,
        undefined,
        fixedHarnessText(stoppedAfterRun.output),
      )
      throw new AbortedError()
    }
    // An MCP tool's `path` is its own business, not a workspace file it read.
    if (this.externalTool(effectiveCall.name) === undefined) {
      const touched = this.touchPath(effectiveCall, turnId, signal)
      if (isNativeRead || executed.value.isParallelExecution) {
        try {
          await unlessStopped(touched, signal)
        } catch (error: unknown) {
          checkStopped()
          throw error
        }
      } else await touched
      checkStopped()
    }
    const { admission } = slot
    const { isRejected, running, hookEffects } = result
    // Every outcome crosses this fence before entering replay. A rejection
    // brought nothing back and keeps its own words. Speculative reads
    // publish only after all awaited settlement work passes Stop.
    let outcome = isRejected ? result.outcome : this.fencedOutcome(admission, result.outcome)
    let attemptReplay: ReplayItem | undefined
    const commit = async () => {
      checkStopped()
      if (!isRejected && executed.value.isParallelExecution)
        outcome = this.fencedOutcome(admission, outcome)
      if (running !== undefined) {
        await this.continueInBackground(turnId, started, effectiveCall, outcome, running, admission)
        return
      }
      if (!this.canQueueToolMedia(outcome)) {
        outcome = {
          output: `Error: ${MODEL_API_MODEL_TEXT.toolMediaBudgetExceeded}`,
          visibleOutput: UI_TEXT.documentsOverBudget,
          failureReason: UI_TEXT.documentsOverBudget,
        }
      }
      // TOOLCAP: every finished call's output enters the conversation through
      // the one bound: cut with its spill and notices, or byte-identical.
      const boundedResult = await this.boundOutcome(effectiveCall.call_id, outcome)
      outcome = boundedResult.outcome
      let status = COMPLETED
      if (outcome.failureReason !== undefined) {
        status = isRejected ? REJECTED : FAILED
      }
      attemptReplay = this.finishCall(
        turnId,
        started,
        effectiveCall,
        outcome,
        status,
        outcome.failureReason === undefined && !signal.aborted
          ? prepared.provisionalSeen
          : undefined,
        prepared.originRun,
        slot.scheduleDecision,
        executed.value.reads,
        boundedResult.requestOutput,
      )
      prepared.provisionalSeen.clear()
      isCommitted = true
    }
    if (!executed.value.isParallelExecution) await commit()
    if (selectionReason !== undefined) {
      await this.notePermissionDenied(call.name, selectionReason, signal)
      checkStopped()
    }
    await this.appendHookContexts(turnId, [...pre.contexts, ...(hookEffects?.contexts ?? [])])
    let repeatWitness: string | undefined
    try {
      repeatWitness = this.observedRepeatWitness(
        effectiveCall,
        outcome,
        executed.value.isParallelExecution ? prepared.provisionalSeen : this.seenFiles,
      )
    } catch {
      // A failed proof leaves this call eligible to run again.
    }
    // A playback names no tool (D203): its refused calls settle with no
    // PostToolUse dispatch, as they ran with no PreToolUse one — the refusal
    // outcome itself still reaches the model.
    const post: HookDispatch = this.isPlaybackTurn()
      ? {
          blockedReason: undefined,
          contexts: [],
          messages: [],
          updatedInput: undefined,
          forceApproval: false,
          stopReason: undefined,
          approvalDecision: undefined,
        }
      : await this.runHooks(
          outcome.failureReason === undefined ? 'PostToolUse' : 'PostToolUseFailure',
          turnId,
          outcome.failureReason === undefined
            ? {
                tool_name: effectiveCall.name,
                tool_input: toolHookInput(argumentsOf(effectiveCall)),
                tool_use_id: itemId,
                tool_response: toolHookOutput(outcome.output),
              }
            : {
                tool_name: effectiveCall.name,
                tool_input: toolHookInput(argumentsOf(effectiveCall)),
                tool_use_id: itemId,
                error: toolHookOutput(outcome.failureReason),
                is_interrupt: false,
                duration_ms: this.deps.now() - startedAt,
              },
          toolMatcherNames(effectiveCall.name),
          signal,
          true,
          true,
          { fileOperation: fileOperationOf(outcome) },
        )
    checkStopped()
    if (executed.value.isParallelExecution) await commit()
    if (
      attemptReplay !== undefined &&
      outcome.failureReason === undefined &&
      post.replacement?.target === 'toolResult'
    ) {
      this.replaceOutput(attemptReplay, outcome, post.replacement.value)
    }
    this.repeatGuard.observe(
      effectiveCall,
      post.replacement?.target === 'toolResult'
        ? post.replacement.value
        : (outcome.outputParts ?? outcome.output),
      post.replacement === undefined ? repeatWitness : undefined,
    )
    // D107 (lane M): what the model will read, as the guard above sees
    // it: a hook replacement wins over the outcome's own text.
    let fastOutput = outcome.output
    if (post.replacement?.target === 'toolResult') {
      const value = post.replacement.value
      fastOutput = typeof value === 'string' ? value : JSON.stringify(value)
    }
    this.fastJudge().observeResult(
      effectiveCall,
      fastOutput,
      outcome.exitCode,
      outcome.failureReason !== undefined,
      executed.value.isParallelExecution,
    )
    const blocked = [
      ...(post.stopReason === undefined && post.blockedReason !== undefined
        ? [post.blockedReason]
        : []),
      ...(hookEffects?.messages ?? []),
    ]
    for (const reason of blocked) {
      this.replay.push({
        turnId,
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: reason }],
        },
      })
    }
    // A PostToolUseFailure hook's corrected call (Muse 1.4.0, M91): the same
    // tool only, as a new call through the full path, bounded by
    // HOOK_ON_FAILURE_MAX_DEPTH. A stop still stops: no corrected call runs
    // after it. A backgrounded call is still running, so it is never
    // corrected either.
    if (
      attemptReplay !== undefined &&
      outcome.failureReason !== undefined &&
      post.updatedInput !== undefined &&
      post.stopReason === undefined
    ) {
      const correction = await this.correctionFor(
        effectiveCall,
        post.updatedInput,
        correctionsUsed,
        signal,
      )
      checkStopped()
      if (correction.ok) {
        this.supersedeReplayOutput(attemptReplay, outcome)
        return await this.runCall(
          turnId,
          correction.call,
          signal,
          goalCommandRevision,
          correctionsUsed + 1,
        )
      }
      this.replay.push({
        turnId,
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: correction.reason }],
        },
      })
    }
    return {
      record: {
        tool_name: effectiveCall.name,
        tool_input: toolHookInput(argumentsOf(effectiveCall)),
        tool_use_id: itemId,
        tool_response: toolHookOutput(outcome.output),
      },
      // A PreToolUse stop (Amp's tool.call `error`, M91b) refused the call
      // and ends the turn too.
      stopReason: post.stopReason ?? hookEffects?.stopReason ?? pre.stopReason,
    }
  }

  /**
  A shell call the user moved to the background (M46): the model gets its
  answer now and the turn goes on; the row stays running, marked, and is
  kept in the history as it is, until the command ends.
  */
  private async continueInBackground(
    turnId: string,
    started: ItemSnapshot,
    call: FunctionCallItem,
    outcome: ToolOutcome,
    running: Promise<ToolOutcome>,
    admission: Admission | undefined,
  ): Promise<void> {
    const moved: ItemSnapshot = {
      ...started,
      background: true,
      backgroundInitiator: BACKGROUND_INITIATOR_USER,
    }
    this.emit({ type: 'itemUpdated', item: moved })
    this.rerecordTranscript(moved)
    // TOOLCAP: the interim output enters through the bound like a finished
    // call; the final one follows in endInBackground.
    const bounded = await this.boundOutcome(call.call_id, outcome)
    this.replay.push({
      turnId,
      item: callOutputItem(call.call_id, bounded.requestOutput),
    })
    void running
      .catch((error: unknown) => toolFailure(describe(error)))
      .then((final) => this.endInBackground(moved, call, this.fencedOutcome(admission, final)))
  }

  /** A background command ended (M46): its row completes and the model hears how. */
  private async endInBackground(
    moved: ItemSnapshot,
    call: FunctionCallItem,
    final: ToolOutcome,
  ): Promise<void> {
    const stop = this.backgroundShells.get(moved.itemId)
    this.backgroundShells.delete(moved.itemId)
    let status = COMPLETED
    if (stop?.signal.aborted === true) {
      status = CANCELLED
    } else if (final.failureReason !== undefined) {
      status = FAILED
    }
    const completed: ItemSnapshot = {
      ...moved,
      status,
      visibleOutput: final.visibleOutput,
      ...(final.failureReason !== undefined && { failureReason: final.failureReason }),
    }
    this.emit({ type: 'itemCompleted', item: completed })
    this.rerecordTranscript(completed)
    await this.noteForModel(
      `${PACK_MODEL_TEXT.backgroundEndedLead}\n$ ${commandOf(call.arguments)}\n${final.output}`,
      moved.itemId,
    )
  }

  /** The turn a note or a user shell's row belongs to: the latest, or the conversation's base. */
  private latestTurnId(): string {
    // Before any turn it belongs to the base, as a compaction's summary does:
    // every fork keeps it.
    return this.turnIds.at(-1) ?? COMPACTION_TURN_ID
  }

  /**
  Something the model reads before its next request (M46): straight into
  the replay while nothing holds it, else when the running turn next asks
  or ends (a compaction: when it ends). TOOLCAP: background completions
  are tool results, so the note enters through the bound; a cut note's
  spill registers under the same background id the packer will name.
  */
  private async noteForModel(text: string, backgroundTaskId?: string): Promise<void> {
    const bounded = boundToolResultText(text, this.toolResultLimits())
    let finalText: BoundedToolText = bounded.text
    if (bounded.cut !== undefined) {
      // The spill key names the note; the packer's later placeholder will
      // name the background hash of the final text, so register both.
      const spillKey = backgroundTaskId ?? `note-${this.latestTurnId()}`
      const relative = await this.writeSpill(spillKey, text)
      finalText = withCutNotice(bounded.text, cutNotice(bounded.cut, relative, spillKey))
      if (relative !== undefined) this.spillById.set(backgroundNoteId(finalText), relative)
    }
    const note: PendingNote = {
      text: finalText,
      ...(backgroundTaskId !== undefined && { backgroundTaskId }),
    }
    if (this.active !== undefined || this.compacting !== undefined) {
      this.pendingNotes.push(note)
      return
    }
    this.replay.push({
      turnId: this.latestTurnId(),
      item: toolNoteItem(finalText),
      ...(backgroundTaskId !== undefined && { backgroundTaskId }),
    })
    this.touch()
  }

  /** The notes held while the replay was busy, into it under `turnId`; true when there were any. */
  private settleNotes(turnId: string): boolean {
    const notes = this.pendingNotes.splice(0)
    for (const note of notes) {
      this.replay.push({
        turnId,
        item: toolNoteItem(note.text),
        ...(note.backgroundTaskId !== undefined && { backgroundTaskId: note.backgroundTaskId }),
      })
    }
    return notes.length > 0
  }

  /**
  The final admission of the user's `!` command at its real entry, after
  the checkpoint mark and the native adapter's waits: the CURRENT trust,
  this session and the Host's closing state, and the user's own stop. It
  belongs to no turn, so neither the running turn, its Stop nor the
  permission mode (Plan included) decides it: the user typed it.
  */
  private userShellAdmission(stop: AbortController): () => void {
    return () => {
      if (
        stop.signal.aborted ||
        this.isDisposed ||
        this.isHostClosing() ||
        !this.deps.isWorkspaceTrusted()
      ) {
        throw new AbortedError()
      }
    }
  }

  /** The user's `!` command (M46): run, shown as its row, and told to the model. */
  private async runUserShellCommand(
    started: ItemSnapshot,
    command: string,
    stop: AbortController,
  ): Promise<void> {
    const startedAt = this.deps.now()
    let result: ShellResult
    try {
      // No deadline of its own: the user's command runs until it ends or
      // the row's Stop ends it (owner 2026-10-16), saying so out loud.
      result = await this.deps.io.runShell(
        command,
        this.deps.workspaceRoot,
        undefined,
        stop.signal,
        undefined,
        this.userShellAdmission(stop),
        !this.isSubagent && !this.isSideChat,
      )
    } catch (error: unknown) {
      result = {
        stdout: '',
        stderr: describe(error),
        exitCode: null,
        isTimedOut: false,
        isCancelled: false,
        // Failed before entry: nothing ran, so the row says so and the model
        // is told nothing. A failure after the command ran is still told.
        ...(error instanceof ShellEntryError && { isEntryRefused: true as const }),
      }
    } finally {
      this.userShells.delete(started.itemId)
    }
    // TOOLCAP: whole; the note enters through the bound with spill and notice.
    // No invented deadline names the stop (D121): the runner's own timeout
    // ends it, and the outcome names that limit without a millisecond claim.
    const outcome = shellOutcome(result, undefined, TOOL_OUTPUT_MAX_CHARS, true)
    // A refused entry ran nothing: its row says so, and the model is told
    // nothing about a command that never started.
    const isRefused = result.isEntryRefused === true && !stop.signal.aborted
    const failureReason = isRefused ? UI_TEXT.userShellFailed : outcome.failureReason
    // As Muse Code's rows read (captured 2026-09-25): exit 0 completed, any
    // other failed; one the user stopped reads stopped.
    let status = result.exitCode === 0 ? COMPLETED : FAILED
    if (stop.signal.aborted) {
      status = CANCELLED
    }
    const completed: ItemSnapshot = {
      ...started,
      status,
      visibleOutput: isRefused ? UI_TEXT.userShellFailed : shellText(result),
      durationMs: this.deps.now() - startedAt,
      ...(result.exitCode !== null && { exitCode: result.exitCode }),
      ...(failureReason !== undefined && { failureReason }),
    }
    this.emit({ type: 'itemCompleted', item: completed })
    this.rerecordTranscript(completed)
    if (result.isEntryRefused !== true) {
      await this.noteForModel(
        `${MODEL_API_MODEL_TEXT.userShellLead}\n$ ${command}\n${outcome.output}`,
      )
    }
  }

  /** Calls kept from running still get an output for valid replay. */
  private skipCalls(
    turnId: string,
    calls: readonly FunctionCallItem[],
    reason: string = MODEL_API_MODEL_TEXT.toolCancelledByStop,
  ): void {
    for (const call of calls) {
      // TOOLCAP: the skip reason is harness words (a fixed sentence or a wire
      // enum token), never tool text, so the fixed-words brand applies.
      this.replay.push({
        turnId,
        item: callOutputItem(call.call_id, fixedHarnessText(`Error: ${reason}`)),
      })
    }
  }

  private async drainSteered(turn: ActiveTurn): Promise<void> {
    // A steer resets the verify loop, which lives in the lazy verify chunk.
    await this.ensureVerify()
    if (turn.steered.length > 0) this.repeatGuard.reset()
    // What ended or ran meanwhile first (M46), then what the user added.
    this.settleNotes(turn.turnId)
    while (turn.steered.length > 0) {
      const steer = turn.steered[0]
      if (steer === undefined) break
      const { parts, userMessageId: itemId, scheduleRun } = steer
      const text = [typedText(parts), ...(this.media?.transcriptMetadata(parts) ?? [])]
        .filter((line) => line.length > 0)
        .join('\n')
      const replayStart = this.replay.length
      const attachments = attachmentsOf(parts)
      const row: ItemSnapshot = {
        itemId,
        kind: 'userMessage',
        status: COMPLETED,
        turnId: turn.turnId,
        text,
        ...(attachments.length > 0 && { attachments }),
        recordedAt: this.recordedNow(),
      }
      try {
        turn.abort.signal.throwIfAborted()
        if (scheduleRun === undefined) await turn.scheduleRun?.checkParts(parts)
        else {
          await scheduleRun.checkParts(parts)
          const confirmedRequest = this.scheduledRequest(scheduleRun)
          if (this.owner.run(turn.turnId) !== scheduleRun || turn.abort.signal.aborted)
            throw new AbortedError()
          const token = this.owner.token()
          this.owner.admitted(token, turn.turnId)
          turn.scheduleRun = scheduleRun
          turn.scheduleToken = this.owner.token()
          turn.scheduleLedger = this.newScheduleLedger()
          turn.schedulePermissions = new PermissionEngine(mspApprovalMode(scheduleRun.context.mode))
          turn.confirmedRequest = confirmedRequest
        }
        const entry: ReplayItem = {
          turnId: turn.turnId,
          userMessageId: itemId,
          item: {
            type: 'message',
            role: 'user',
            content: [
              { type: 'input_text', text: MODEL_API_MODEL_TEXT.steeredPrefix },
              ...(await this.preparedContentParts(parts)),
            ],
          },
        }
        this.replay.push(entry)
        // A steered message is a user turn too (RLF-PINNED): its stated
        // constraints pin like a queued turn's.
        this.noteUserConstraints(typedText(parts))
        if (turn.scheduleRun !== undefined)
          this.recordContent(entry, turn.scheduleRun, {
            kind: 'harness',
            operation: 'admitted-steer',
          })
        await this.expandSkillsForHooks(turn.turnId, parts, replayStart, turn.abort.signal)
        turn.abort.signal.throwIfAborted()
        // Admitted user input starts the fix loop afresh (M68); a subagent's
        // steers come from its parent model rather than the user.
        if (turn.steered[0] === steer && !this.isSubagent) this.verifyState().ledger.resetForSteer()
      } catch (error: unknown) {
        this.replay.splice(replayStart)
        // Only a definitive refusal consumes the head; every other failure
        // leaves it and the untouched tail for common finalization promotion.
        if (error instanceof HookStoppedError && turn.steered[0] === steer) {
          const refused = { ...row, status: REJECTED, failureReason: describe(error) }
          this.recordTranscript(turn.turnId, refused)
          turn.steered.shift()
          turn.acceptedTextAttachmentBytes -= textAttachmentBytes(parts)
          // A refused steer never reaches a request: its claim ends here, as a
          // withdrawal's does, or the token stays claimed until the attach
          // bound fills and later attachments are refused.
          steer.media?.release()
          this.emit({ type: 'itemCompleted', item: refused })
        }
        throw error
      }
      // Withdrawal during the hook await owns this message instead.
      if (turn.steered[0] !== steer) {
        this.replay.splice(replayStart)
        continue
      }
      turn.inputParts.push(...parts)
      steer.media?.start()
      turn.mediaClaims.push(steer.media)
      this.recordTranscript(turn.turnId, row)
      turn.steered.shift()
      // It is in the request now (M87): an Edit can no longer take it back.
      if (!this.isSubagent) {
        this.emit({ type: 'messageAdmitted', userMessageId: itemId })
      }
    }
  }

  /** Accepted steering that missed this turn's last request becomes user turns. */
  private promoteSteered(turn: ActiveTurn): void {
    const promoted = turn.steered.map(({ parts, userMessageId, scheduleRun, media }) => {
      // A fire whose paid authority lapsed stays unconfirmed: runTurn refuses
      // it at admission, so finalization never throws here.
      const confirmedRequest =
        scheduleRun === undefined ? undefined : this.scheduleConfirmation(scheduleRun)
      return {
        turnId: this.deps.newId(),
        parts,
        displayText: undefined,
        userMessageId,
        isGoalWake: false,
        media,
        ...(scheduleRun !== undefined && { resourceClass: 'background' as const, scheduleRun }),
        ...(confirmedRequest !== undefined && { confirmedRequest }),
      }
    })
    // Prepare ids without consuming anything; then transfer all ownership before
    // any public callback can throw, withdraw a message, or inspect the queues.
    this.queuedTurns.unshift(...promoted)
    turn.steered.splice(0, promoted.length)
    for (const { userMessageId, turnId } of promoted) {
      this.emit({ type: 'userMessageTurnChanged', userMessageId, turnId })
    }
  }

  /** The queued turn `ref` names, out of the queue and withdrawn; undefined once it started. */
  private takeQueued(ref: QueuedMessageRef): readonly TurnPart[] | undefined {
    const index = this.queuedTurns.findIndex(
      (queued) =>
        queued.turnId === ref.turnId &&
        !queued.isGoalWake &&
        queued.userMessageId === ref.userMessageId,
    )
    const [queued] = index === -1 ? [] : this.queuedTurns.splice(index, 1)
    if (queued === undefined) {
      return undefined
    }
    queued.media?.release()
    this.emit({ type: 'turnWithdrawn', turnId: queued.turnId, reason: UI_TEXT.turnUnqueued })
    return queued.parts
  }

  /**
  The steer `ref` names, out of the running turn's steered input; undefined
  once a request took it. Never a `turnWithdrawn`: that names the running
  turn, which would end it for the panel (lane P's warning).
  */
  private takeSteer(ref: QueuedMessageRef): readonly TurnPart[] | undefined {
    const turn = this.active
    if (turn?.turnId !== ref.turnId) {
      return undefined
    }
    const index = turn.steered.findIndex((steer) => steer.userMessageId === ref.userMessageId)
    const [steer] = index === -1 ? [] : turn.steered.splice(index, 1)
    if (steer === undefined) {
      return undefined
    }
    this.dropSteer(turn, steer)
    return steer.parts
  }

  /** A steer leaves its turn unsent (withdrawn, or its session disposed): what it holds goes. */
  private dropSteer(turn: ActiveTurn, steer: ActiveTurn['steered'][number]): void {
    if (steer.scheduleRun !== undefined) {
      const effect = this.owner.withdraw(steer.scheduleRun)
      if (effect !== undefined) this.owner.modeApplied(effect, true)
    }
    turn.acceptedTextAttachmentBytes -= textAttachmentBytes(steer.parts)
    steer.media?.release()
  }

  /** A busy goal command was not in the request already in flight. */
  private drainGoalWake(turn: ActiveTurn): void {
    // The wrap-up never consumes a goal wake: the one exit re-queues it for
    // its own turn.
    if (!turn.goalWakePending || turn.wrapUpLimit !== undefined) {
      return
    }
    turn.goalWakePending = false
    if (!isGoalActive(this.goal)) {
      return
    }
    this.replay.push({
      turnId: turn.turnId,
      item: {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: MODEL_API_MODEL_TEXT.goalWake }],
      },
    })
  }

  /**
  The verify loop's automatic step (M68, PLAN.md D49), after a round that
  edited files and before the next request: the edited files' diagnostics
  once the language servers settle, then the user's check commands (those
  not already run since the round's last edit), each by the shell tool's
  path, its hooks included. Its row shows what ran, and the model reads it
  all as tool data, within one budget. After CHECK_FIX_MAX_ROUNDS failing
  rounds in a row the checks stop until the user's next message, and the
  model and the user are told. Nothing runs after a Stop (the M68 review).
  A hook's stop is returned.
  */
  private async verifyRound(turn: ActiveTurn): Promise<string | undefined> {
    // The round's checks, ledger and history live in the lazy verify chunk (D6).
    const verify = await this.verifyFunctions()
    if (this.deps.verify === undefined || isAbortRequested(turn.abort.signal)) {
      this.verifyState().ledger.takeRoundEdits()
      return undefined
    }
    if (!this.verifyState().ledger.needsRoundVerification()) return undefined
    const entry = await import('./schedulesEntry.js')
    installLanguageOnce('schedules', (table, locale) => {
      entry.installLanguage(table, locale)
    })
    return await entry.verifyRound(
      {
        getScheduledRun: () => this.getScheduledRun(),
        verificationRefusal: () =>
          RecordingScope.build(recordProjection, {
            inputs: [
              {
                bytes: MODEL_API_MODEL_TEXT.verifyAccessRefused,
                source: { kind: 'harness', operation: 'verification-refusal' },
              },
            ],
            project: (inputs) => String(inputs[0]?.bytes),
          }),
        deps: this.deps,
        ledger: this.verifyState().ledger,
        scheduleLedger: turn.scheduleLedger,
        text: MODEL_API_MODEL_TEXT,
        replay: this.replay,
        contentOrigins: this.contentOrigins,
        diagnosticsHistory: this.verifyState().history,
        checkScope,
        newEffects: newHookEffects,
        verificationAdmission: (signal) => this.verificationAdmission(signal),
        verificationAllowed: (edited, wasTrusted) =>
          this.inPlaceRefusalFor(VERIFY_TOOLS.runChecks) === undefined &&
          this.verificationAllowed(edited, undefined, wasTrusted),
        canRunVerifyCommands: () => this.canRunVerifyCommands(),
        workspaceAccess: async (path) => {
          await this.workspaceAccess(path, 'mcp')
        },
        existingFiles: (files, isAllowed) => this.existingFiles(files, isAllowed),
        runChecks: (...args) => this.runChecks(...args),
        refusedDiagnostics: (files) => this.refusedDiagnostics(files),
        isDenied: (names) => this.policy().files.isDenied(names),
        emit: (event) => {
          this.emit(event)
        },
        recordTranscript: (turnId, item) => {
          this.recordTranscript(turnId, item)
        },
        rerecordTranscript: (item) => {
          this.rerecordTranscript(item)
        },
        appendHookEffects: (turnId, effects) => this.appendHookEffects(turnId, effects),
        abortError: () => new AbortedError(),
        isAbortError: (error) => error instanceof AbortedError,
        unlessStopped,
        skippedCheck: verify.skippedCheck,
        checksSection: verify.checksSection,
      },
      turn,
    )
  }

  /** What the checks' hooks added, after the verify note: their contexts, then their reasons. */
  private async appendHookEffects(turnId: string, effects: HookEffects): Promise<void> {
    await this.appendHookContexts(turnId, [...effects.contexts, ...effects.messages])
  }

  private teamEventsOutcome(name: TeamToolName, outcome: ToolOutcome): ToolOutcome {
    return this.isSubagent || this.isReviewing() || this.teamModeForRequest() !== 'team'
      ? outcome
      : this.team.appendTeamEvents(name, outcome, () => this.deps.takeTeamChanges?.(this.sessionId))
  }

  private callerModelCallsLeft(): number | undefined {
    // A paid child grant is not a turn-call allowance: admitChildAttempt
    // refuses the attempt past the grant with ChildTaskRefusedError, so the
    // grant's tool calls are never reserved for a wrap-up here and the stop
    // stays the child's own typed refusal.
    return this.modelCallAllowance?.() ?? this.deps.remainingModelCalls?.()
  }

  private modelCallsLeft(turn: ActiveTurn): number {
    const own = turn.modelCallLimit - turn.modelCalls
    return Math.min(own, this.callerModelCallsLeft() ?? own)
  }

  /**
  The exact reserved-slot condition: a caller allowance (exec's
  `remainingModelCalls`, a best-of-N attempt ceiling) exists, and the
  turn's remaining — its own limit folded with that allowance — is one
  call. Side work answered over the caller's ledger (recovery compaction,
  reviewer and hook-model calls, images) must not spend that last call:
  it is the turn's own next request, wrap-up or (before any call went
  out) first ordinary call. Reviewer and hook-model calls use the direct
  budget and never touch the turn's own count, so in a turn with no
  caller allowance they cannot take the slot and the gate stays off,
  whatever the turn's own limit says.
  */
  /**
  Calls remaining on the caller ledger for the turn's own next request:
  undefined while compacting or with no caller allowance (interactive
  turns), where side work is ledger-free and nothing is kept.
  */
  private callerTurnLeft(): number | undefined {
    if (this.compacting !== undefined) return undefined
    const callerLeft = this.callerModelCallsLeft()
    if (callerLeft === undefined) return undefined
    const turn = this.active
    return turn === undefined ? callerLeft : this.modelCallsLeft(turn)
  }

  private isWrapUpSlotReserved(): boolean {
    const left = this.callerTurnLeft()
    return left !== undefined && left <= 1
  }

  /**
  Synchronous take-or-refuse for caller-ledger side work (reviewer,
  hook-model, image): the take and the refusal live in the same
  synchronous block, so two concurrent side calls from parallel tool
  calls cannot both pass with two calls left — the first takes the
  reservation and the second sees one left and refuses, keeping the
  turn's last request for the wrap-up. A multi-step hook agent reserves
  its maximum steps up front, so the caller's last call can only be
  spent by the wrap-up builder. Release the returned token with
  `giveSideSlot` in a `finally` around the side call; a ledger-free take
  returns a zero token that releases nothing.
  */
  private takeSideSlot(count = 1): SideSlotToken | undefined {
    const left = this.callerTurnLeft()
    return left === undefined ? { count: 0 } : takeSideSlotToken(this.sideReservation, left, count)
  }

  /** Release exactly what the token's own take reserved. */
  private giveSideSlot(token: SideSlotToken): void {
    releaseSideSlotToken(this.sideReservation, token)
  }

  /**
  Stop hooks for a turn that produced an answer, with a subagent reply
  replacement applied. Callers honour continuations only while the turn
  can still spend a call.
  */
  private async runAnswerStopHooks(
    turn: ActiveTurn,
    signal: AbortSignal,
    isStopHookActive: boolean,
  ): Promise<HookDispatch> {
    const lastAssistantMessage =
      this.transcript.findLast(
        (entry) => entry.item.turnId === turn.turnId && entry.item.kind === 'agentMessage',
      )?.item.text ?? ''
    const stopEvent = this.isSubagent ? 'SubagentStop' : 'Stop'
    const stop = await this.runHooks(
      stopEvent,
      turn.turnId,
      {
        stop_hook_active: isStopHookActive,
        last_assistant_message: lastAssistantMessage,
        ...(this.isSubagent &&
          this.childSubagentId !== undefined && {
            subagent_id: this.childSubagentId,
            child_session_id: this.sessionId,
          }),
      },
      undefined,
      signal,
    )
    const requiredAfterStopHook = this.requiredMcpFailure(this.deps.mcpServers?.snapshot())
    if (requiredAfterStopHook !== undefined) {
      throw requiredAfterStopHook
    }
    // An imported SubagentStop hook's documented replacement of the
    // child's reply (Copilot `modifiedResponse`): what the parent reads.
    if (this.isSubagent && stop.replacement?.target === 'subagentResponse') {
      const { value } = stop.replacement
      this.hookReplies.set(turn.turnId, typeof value === 'string' ? value : JSON.stringify(value))
    }
    return stop
  }

  /**
  The one transition into the wrap-up phase, and the one writer of
  `wrapUpLimit`: every other site reads it. Given the calls already
  counted and every allowance that applies — the turn's own limit (a
  caller's allowance, or unbounded) folded with the live caller allowance
  by `modelCallsLeft` — once a call went out and one remains, the next
  request answers without tools. The
  first call is always ordinary, even when it is also the last one
  allowed. Called wherever a request is built (`streamAttempt`, so first
  attempts, HTTP retries, whole-stream retries, media recovery and
  overflow recovery all pass through it); the loop top and `beforeRetry`
  only observe its consequence. `body()` reads the phase, never writes it.
  */
  private enterWrapUpPhase(turn: ActiveTurn): void {
    if (turn.wrapUpLimit === undefined && turn.modelCalls >= 1 && this.modelCallsLeft(turn) <= 1) {
      turn.wrapUpLimit = turn.modelCalls + Math.max(0, this.modelCallsLeft(turn))
    }
  }

  /**
  The wrap-up phase's one exit. Whatever ended the wrap-up — a plain or
  truncated answer, a Stop hook blocking or answering `continue: false`,
  a hook cancelling the turn — the turn reports the same typed outcome
  (completed, `max_turn_requests`, stop reason `limit`), and input the
  wrap-up never consumed (steered text, scheduled-prompt steers, goal
  wakes) is re-queued for its own turn with tools. A user stop racing the
  request itself still cancels: no wrap-up answer exists then.
  */
  private async finishWrapUp(
    turn: ActiveTurn,
    signal: AbortSignal,
    isStopHookActive: boolean,
    limitError?: ModelCallLimitError,
  ): Promise<never> {
    let stop: HookDispatch | undefined
    try {
      // The turn ended with an answer, so Stop hooks still run.
      stop = await this.runAnswerStopHooks(turn, signal, isStopHookActive)
    } catch (error: unknown) {
      // A hook cancelling the wrap-up ends the turn at its limit: the final
      // answer already streamed, and nothing past the limit can be honoured.
      if (!(error instanceof HookCancelledError)) throw error
    }
    // More work cannot be honoured past the limit, and the notice says so.
    if (stop?.blockedReason !== undefined) {
      this.emit({
        type: 'backendNotice',
        level: 'warning',
        text: UI_TEXT.modelApiWrapUpHookBlocked,
      })
    }
    // Input held out of the wrap-up keeps its own turn with tools.
    this.requeueHeldInput(turn)
    // A call limit is not a money stop: it carries its own stop reason.
    this.outcomeStopReason = 'limit'
    throw limitError ?? new ModelCallLimitError(turn.modelCalls)
  }

  /**
  Input held out of the wrap-up keeps its own turn with tools: steered
  messages belonged to this turn, so they run before separately queued
  messages; a goal cue follows them. Runs on the wrap-up's success exit
  and when the wrap-up request itself fails, so a held goal wake is never
  dropped with the failed summary.
  */
  private requeueHeldInput(turn: ActiveTurn): void {
    // Idempotent: the wrap-up exits and turn finalization both land here,
    // and a held wake must be queued exactly once. A user stop still
    // cancels outright: no fresh goal turn is queued behind it.
    if (turn.goalWakePending && isGoalActive(this.goal) && !isAbortRequested(turn.abort.signal)) {
      turn.goalWakePending = false
      this.queuedTurns.unshift(this.queuedGoalWake())
    }
    this.promoteSteered(turn)
  }

  /**
  A wrap-up request that itself could not be completed ends the turn at
  its limit all the same: the typed limit stop whose sentence says the
  summary could not be produced, and why. Rate limits name themselves; a
  money stop, a hook stopping the request, and any other model failure
  name their own fixed kind. Anything that is not the wrap-up's own
  failure (no wrap-up active, the user stopping the turn, the overflow's
  own typed path, a child's refusal) keeps its shape: undefined.
  */
  private wrapUpRequestFailed(
    turn: ActiveTurn,
    signal: AbortSignal,
    error: unknown,
  ): ModelCallLimitError | undefined {
    if (turn.wrapUpLimit === undefined || isAbortRequested(signal)) return undefined
    // The one exit: whatever ended the wrap-up re-queues every kind of held
    // input first — including a 429/5xx that already carries the typed
    // limit, which used to return before the re-queue and drop a held goal
    // wake. A user stop racing the request still cancels outright above.
    this.requeueHeldInput(turn)
    if (error instanceof ModelCallLimitError) return error
    const kind = wrapUpFailedKindFor(error)
    return kind === undefined ? undefined : wrapUpFailedLimit(turn.modelCalls, kind)
  }

  private async loop(turn: ActiveTurn): Promise<void> {
    this.repeatGuard.reset()
    const { signal } = turn.abort
    if (this.teamModeForRequest() === 'team') await this.prepareTeamRuntime()
    let isStopHookActive = false
    let stopContinuations = 0
    let outputContinuations = 0
    // No round count of ours ends a turn (owner 2026-10-17: the only
    // hard-coded limits are each provider's own, and no provider documents
    // one): it runs until the model answers without a tool call, the person
    // stops it, a hook stops it, the provider refuses the request, or a
    // budget the person set is spent. A repeated unchanged tool call is
    // named out loud and runs again — it never stops the turn.
    for (let round = 0; ; round += 1) {
      if (isAbortRequested(signal)) {
        throw new AbortedError()
      }
      const requiredBeforeRound = this.requiredMcpFailure(this.deps.mcpServers?.snapshot())
      if (requiredBeforeRound !== undefined) {
        throw requiredBeforeRound
      }
      // The phase is observed here, once per round, for the drain gate below:
      // it is decided where every request is built (`streamAttempt`). Steering
      // and goal wakes arriving before the wrap-up are not consumed by it,
      // but keep their own turn with tools; the one exit re-queues them.
      this.enterWrapUpPhase(turn)
      if (turn.wrapUpLimit === undefined) {
        await this.drainSteered(turn)
        this.drainGoalWake(turn)
      }
      const wasBudgetLimited = this.goal?.status === GOAL_STATUS.budgetLimited
      let streamed: StreamedCall
      try {
        streamed = await this.streamOnce(turn.turnId, signal, round, turn.confirmedRequest)
      } catch (error: unknown) {
        const pending = this.owner.run(turn.turnId)
        if (
          pending !== undefined &&
          turn.scheduleRun === undefined &&
          error instanceof AbortedError &&
          !isAbortRequested(signal) &&
          turn.steered.some((steer) => steer.scheduleRun === pending)
        )
          continue
        if (!isAbortRequested(signal)) turn.modelFailure = error
        if (
          error instanceof ContextOverflowError &&
          !isAbortRequested(signal) &&
          (!turn.didTrimOverflow || !turn.didRecoverOverflow)
        ) {
          // TOOLCAP recovery, in order, at most three sends: (a) the largest
          // tool results still riding whole become
          // the cut form with spills, then send again once; (b) compact once
          // through the existing entry when available, then send again;
          // (c) otherwise the turn ends with the true sentence below.
          // Never loops: each step runs once per turn, counted by the flags.
          // The resend steps run only for a proven overflow (counts, or the
          // recorded refusal with its numbers): an unrecorded wire shape
          // ends here with the short sentence, never a resend.
          // Recovery must not spend the reserved wrap-up slot: without room
          // for both, the overflow stands with what it kept — through the
          // one exit, so held input is re-queued either way.
          if (
            !canRecoverOverflow(error.kind, error.promptTokens, error.promptMaximum) ||
            this.isWrapUpSlotReserved()
          ) {
            throw this.wrapUpRequestFailed(turn, signal, error) ?? error
          }
          // Step (a) for every proven kind, count-based included: a
          // restored session's oversized results are cut before any
          // compaction spends a model call. A resend that is still too
          // long falls through to step (b) instead of ending the turn.
          let overflowError: ContextOverflowError = error
          let recovered: StreamedCall | undefined
          if (!turn.didTrimOverflow) {
            turn.didTrimOverflow = true
            if ((await this.trimLargestToolOutputs()) > 0) {
              try {
                recovered = await this.streamOnce(turn.turnId, signal, round, turn.confirmedRequest)
              } catch (trimError: unknown) {
                if (!(trimError instanceof ContextOverflowError) || isAbortRequested(signal)) {
                  throw trimError
                }
                if (
                  !canRecoverOverflow(
                    trimError.kind,
                    trimError.promptTokens,
                    trimError.promptMaximum,
                  )
                ) {
                  throw trimError
                }
                overflowError = trimError
              }
            }
          }
          if (recovered === undefined) {
            if (turn.didRecoverOverflow) throw overflowError
            // The recovery rebuilds through `streamAttempt`, so a last-slot
            // retry is the wrap-up; its own failure converts the same way.
            let resent: Awaited<ReturnType<typeof this.compactAndResend>>
            try {
              resent = await this.compactAndResend(
                turn,
                signal,
                round,
                wasBudgetLimited,
                overflowError,
              )
            } catch (resendError: unknown) {
              throw this.wrapUpRequestFailed(turn, signal, resendError) ?? resendError
            }
            if ('stopped' in resent) return
            recovered = resent.streamed
          }
          streamed = recovered
        } else {
          throw this.wrapUpRequestFailed(turn, signal, error) ?? error
        }
      }
      const { calls, goalCommandRevision, postContexts } = streamed
      if (isAbortRequested(signal)) {
        // A buffered completed response may arrive after Stop. Its calls
        // still need outputs for valid replay, but no work or steering runs.
        this.skipCalls(turn.turnId, calls)
        throw new AbortedError()
      }
      const requiredAfterStream = this.requiredMcpFailure(this.deps.mcpServers?.snapshot())
      if (requiredAfterStream !== undefined) {
        this.skipCalls(turn.turnId, calls, MODEL_API_MODEL_TEXT.mcpRequiredUnavailable)
        throw requiredAfterStream
      }
      if (!wasBudgetLimited && this.goal?.status === GOAL_STATUS.budgetLimited) {
        this.skipCalls(turn.turnId, calls, MODEL_API_MODEL_TEXT.goalBudgetReached)
        await this.appendHookContexts(turn.turnId, postContexts)
        this.promoteSteered(turn)
        return
      }
      if (streamed.incompleteReason !== undefined) {
        // A completed function item in a cut-short response is still unsafe:
        // answer every call, never execute it (M101 item 8).
        this.skipCalls(turn.turnId, calls, `response.incomplete: ${streamed.incompleteReason}`)
        await this.appendHookContexts(turn.turnId, postContexts)
        if (streamed.incompleteReason === 'max_output_tokens' && this.outputContinuation) {
          // D121: no continuation bound of ours — a reply cut at the output
          // limit keeps going for as long as the model is mid-answer, saying
          // so with its part count every round; Stop still ends it at the
          // loop's next check.
          outputContinuations += 1
          this.emit({
            type: 'backendNotice',
            level: 'info',
            text: fill(UI_TEXT.modelApiContinuing, { count: formatNumber(outputContinuations) }),
          })
          // TOOLCAP: the continuation prompt is fixed harness words.
          this.replay.push({
            turnId: turn.turnId,
            item: toolNoteItem(fixedHarnessText(MODEL_API_MODEL_TEXT.continuationPrompt)),
          })
          continue
        }
        if (streamed.incompleteReason === 'max_output_tokens' && turn.wrapUpLimit !== undefined) {
          // A wrap-up cut at the output limit is a limit stop, never
          // "again": the partial answer is kept, through the one exit, with
          // its own sentence.
          await this.finishWrapUp(
            turn,
            signal,
            isStopHookActive,
            new ModelCallLimitError(
              turn.modelCalls,
              plural(UI_TEXT.modelApiWrapUpTruncated, turn.modelCalls),
            ),
          )
        }
        // D261: the turn ends with the refusal's true sentence; the event
        // says so, so a team task can move to its role's next candidate,
        // and a solo chat hands the turn to its agent's main role.
        if (streamed.incompleteReason === 'refusal') {
          turn.wasRefused = true
          await this.handOverRefusedTurn(turn, signal)
        }
        return
      }
      if (turn.wrapUpLimit !== undefined) {
        // A provider ignoring the tools-disabled request cannot execute work.
        // Every ending converges on the one exit: a Stop hook answering
        // `continue: false` stops the turn with the typed limit, never with
        // a bare return that would lose it.
        this.skipCalls(turn.turnId, calls, this.wrapUpNote(turn.wrapUpLimit))
        await this.appendHookContexts(turn.turnId, postContexts)
        await this.finishWrapUp(turn, signal, isStopHookActive)
      }
      // One more model call without progress toward the goal (the step probe, D38).
      if (isGoalActive(this.goal)) {
        this.goalSteps += 1
      }
      if (calls.length === 0) {
        await this.appendHookContexts(turn.turnId, postContexts)
        // A message typed while the final answer streamed gets its own round
        // instead of being accepted and dropped (D26).
        if (turn.steered.length === 0 && !(turn.goalWakePending && isGoalActive(this.goal))) {
          const stop = await this.runAnswerStopHooks(turn, signal, isStopHookActive)
          if (stop.stopReason !== undefined) {
            return
          }
          if (stop.blockedReason !== undefined && stopContinuations < this.stopContinuationLimit) {
            isStopHookActive = true
            stopContinuations += 1
            this.replay.push({
              turnId: turn.turnId,
              item: {
                type: 'message',
                role: 'user',
                content: [{ type: 'input_text', text: stop.blockedReason }],
              },
            })
            continue
          }
          if (stop.blockedReason !== undefined) {
            const limitedEvent = this.isSubagent ? 'SubagentStop' : 'Stop'
            this.deps.log.warn(`Model API ${limitedEvent} hook reached its continuation limit`)
          }
          return
        }
        continue
      }
      const counts = new Map<string, number>()
      for (const call of calls) {
        const key = toolRepeatKey(call)
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
      let isRoundComplete = false
      const batch: Readonly<Record<string, unknown>>[] = []
      let skipReason: string = MODEL_API_MODEL_TEXT.toolCancelledByStop
      try {
        const hooks =
          this.enabledHooks().length === 0 ? undefined : await import('./modelApiHooksEntry.js')
        const scheduled = await scheduleTools({
          calls,
          // A hook can change a later read's source (or an earlier read's
          // source during preparation). Keep the entire batch serial then.
          // Extension hooks reached by touched paths can mutate sources too.
          parallel:
            this.parallelReads &&
            this.enabledExtensionHooks().length === 0 &&
            calls.every((call) =>
              (['PreToolUse', 'PostToolUse', 'PostToolUseFailure'] as const).every(
                (event) =>
                  (hooks?.matchingHooks(this.enabledHooks(), event, toolMatcherNames(call.name))
                    .length ?? 0) === 0,
              ),
            ),
          isRead: (call) =>
            isParallelRead(call.name) &&
            this.externalTool(call.name)?.kind !== 'mcp' &&
            counts.get(toolRepeatKey(call)) === 1,
          prepare: async (call) => {
            if (isAbortRequested(signal)) throw new AbortedError()
            const required = this.requiredMcpFailure(this.deps.mcpServers?.snapshot())
            if (required !== undefined) {
              skipReason = MODEL_API_MODEL_TEXT.mcpRequiredUnavailable
              throw required
            }
            return await this.prepareCall(turn.turnId, call, signal)
          },
          canParallel: (prepared) => this.canParallelCall(prepared),
          run: async (prepared, isParallelExecution) => {
            const execution = this.executeCall(
              turn.turnId,
              prepared,
              signal,
              goalCommandRevision,
              isParallelExecution,
            )
            return isParallelRead(prepared.effectiveCall.name) &&
              this.externalTool(prepared.effectiveCall.name)?.kind !== 'mcp'
              ? await unlessStopped(execution, signal)
              : await execution
          },
          settle: async (prepared, result) => {
            const finished = await this.settleCall(
              turn.turnId,
              prepared,
              result,
              signal,
              goalCommandRevision,
            )
            batch.push(finished.record)
            if (finished.stopReason === undefined) return true
            const required = this.requiredMcpFailure(this.deps.mcpServers?.snapshot())
            if (required !== undefined) throw required
            skipReason = finished.stopReason
            return false
          },
          skip: (call, prepared) => {
            if (prepared === undefined) this.skipCalls(turn.turnId, [call], skipReason)
            else {
              prepared.provisionalSeen.clear()
              // TOOLCAP: the skip reason is harness words, never tool text
              // (see skipCalls for why the brand applies).
              const skipped = toolFailure(skipReason)
              this.finishCall(
                turn.turnId,
                prepared.started,
                prepared.effectiveCall,
                skipped,
                CANCELLED,
                undefined,
                undefined,
                undefined,
                undefined,
                fixedHarnessText(skipped.output),
              )
            }
          },
        })
        isRoundComplete = scheduled.isComplete
        if (!isRoundComplete) {
          this.dropUndeliveredMedia(turn.turnId)
          return
        }
      } finally {
        // A user message between a function call and its output is invalid
        // replay. Post-model context follows the whole tool batch instead.
        await this.appendHookContexts(turn.turnId, postContexts)
        // A stopped or failed round names its read files without replaying
        // bytes that no model request saw (M54).
        await this.appendReadFiles(turn.turnId, isRoundComplete && !isAbortRequested(signal))
        this.appendReadMediaFiles(turn.turnId, isRoundComplete && !isAbortRequested(signal))
      }
      const afterBatch = await this.runHooks(
        'PostToolBatch',
        turn.turnId,
        { tool_calls: batch },
        undefined,
        signal,
      )
      if (afterBatch.stopReason === undefined && afterBatch.blockedReason !== undefined) {
        this.replay.push({
          turnId: turn.turnId,
          item: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: afterBatch.blockedReason }],
          },
        })
      }
      const requiredAfterCalls = this.requiredMcpFailure(this.deps.mcpServers?.snapshot())
      if (requiredAfterCalls !== undefined) {
        throw requiredAfterCalls
      }
      if (afterBatch.stopReason !== undefined) {
        // Hooks can stop a completed tool batch without a cancelled terminal.
        // Those read-file bytes were queued, not delivered to a model request.
        this.dropUndeliveredMedia(turn.turnId)
        return
      }
      const verifyStop = await this.verifyRound(turn)
      if (verifyStop !== undefined) {
        // A check's hook stopped the turn after the round, as PostToolBatch can.
        this.dropUndeliveredMedia(turn.turnId)
        return
      }
      this.autoCompact.noteToolWork()
      // Automatic compaction never spends the reserved wrap-up slot.
      if (this.modelCallsLeft(turn) <= 1) continue
      const compacted = await this.maybeAutoCompact(turn)
      if (this.stopAfterAutoCompaction(turn, compacted, wasBudgetLimited)) return
    }
  }

  /** Child turns share checkpoint ownership with their top parent, even after it finishes. */
  private checkpointSessionId(): string {
    return this.parentSession?.checkpointSessionId() ?? this.sessionId
  }

  /**
  What a tool call writes through, taken when it starts: the running
  turn's own recorded writes (M86), else the window's io, which records
  nothing. A call that outlives its turn keeps the turn's, which refuses it.
  */
  private toolWrites(): TurnWrites | undefined {
    const checkpoint = this.active?.checkpoint
    return checkpoint?.kind === 'recording' ? checkpoint.writes : undefined
  }

  /** Only the inherited decision is persisted, never a previous window's writes. */
  private inheritedRecording(): boolean | undefined {
    const top = this.topTurn
    return (
      top?.recordsFiles ??
      (top?.checkpoint === undefined ? undefined : top.checkpoint.kind !== 'off')
    )
  }

  /** The running turn started a process (M86, spec 8): its restore says what it never undoes. */
  private noteProcessRan(): void {
    if (this.active !== undefined) {
      this.active.ranProcesses = true
    }
  }

  /** Whether a command of the conversation, its children's included, runs in the background now. */
  private hasLiveCommands(): boolean {
    return this.conversationSessions().some(
      (session) => session.backgroundShells.size > 0 || session.userShells.size > 0,
    )
  }

  private conversationSessions(): readonly ModelApiSession[] {
    return this.parentSession === undefined
      ? [this, ...this.descendantSessions()]
      : this.parentSession.conversationSessions()
  }

  private descendantSessions(): readonly ModelApiSession[] {
    const sessions: ModelApiSession[] = []
    for (const { session } of this.children.values()) {
      sessions.push(session, ...session.descendantSessions())
    }
    return sessions
  }

  /** A task can start and finish between another turn's start/end samples. */
  private noteBackgroundStarted(): void {
    for (const session of this.conversationSessions()) {
      session.noteProcessRan()
    }
  }

  private async runTurn(queued: QueuedTurn): Promise<void> {
    // The turn verifies tool edits through the lazy verify chunk.
    await this.ensureVerify()
    // A session that packs builds its packing store through the lazy tools
    // chunk; every packing read below runs after this line.
    await this.ensurePacking()
    // The turn's fast-judge decisions run through the lazy fast chunk.
    await this.ensureFast()
    this.outcomeStopReason = undefined
    this.responseIncomplete = false
    this.mediaNoticeSent = false
    const claim =
      queued.scheduleRun === undefined
        ? this.owner.token()
        : this.owner.claim(this.owner.token(), queued.scheduleRun)
    // A scheduled turn runs only with its confirmed request: one promoted
    // after its fire's paid authority lapsed is refused here (promoteSteered).
    const isUnconfirmed = queued.scheduleRun !== undefined && queued.confirmedRequest === undefined
    if (claim === undefined || isUnconfirmed || !this.owner.start(claim, queued.scheduleRun)) {
      const run = queued.scheduleRun
      let runReason: string = UI_TEXT.schedulePaidOff
      if (!isUnconfirmed && run !== undefined)
        runReason = run.isActive() ? UI_TEXT.scheduleBusy : run.modelText.approvalRefused
      const reason =
        run === undefined
          ? UI_TEXT.scheduleBusy
          : run.refuse(
              {
                id: queued.turnId,
                class: 'requiresAsking',
                tool: 'admission',
                paths: [],
                requiresAsking: true,
                protectedPath: false,
              },
              runReason,
            )
      if (claim !== undefined) {
        const effect = this.owner.admissionFailed(claim)
        if (effect !== undefined) this.owner.modeApplied(effect, true)
      }
      // A refused occurrence's lease must not hold the slot for later runs.
      this.releaseScheduledResource(queued.turnId)
      queued.media?.release()
      this.emit({
        type: 'turnCompleted',
        turnId: queued.turnId,
        terminal: FAILED,
        reason,
        durationMs: 0,
      })
      this.startNextQueued()
      return
    }
    this.owner.startAcknowledged(claim, queued.turnId, true)
    if (queued.scheduleRun !== undefined) this.owner.admitted(claim, queued.turnId)
    queued.media?.start()
    const turn: ActiveTurn = {
      ...(queued.scheduleRun !== undefined && {
        scheduleRun: queued.scheduleRun,
        scheduleToken: this.owner.token(),
        scheduleLedger: this.newScheduleLedger(),
        schedulePermissions: new PermissionEngine(mspApprovalMode(queued.scheduleRun.context.mode)),
      }),
      turnId: queued.turnId,
      ...(queued.userMessageId !== undefined && { pendingUserMessageId: queued.userMessageId }),
      abort: new AbortController(),
      inputParts: [...queued.parts],
      mediaClaims: [queued.media],
      steered: [],
      acceptedTextAttachmentBytes: textAttachmentBytes(queued.parts),
      modelCalls: 0,
      // D121: no round count of ours — the turn runs until the model answers
      // without a tool call, the person stops it, a hook stops it, the
      // provider refuses, or a limit the person set is spent. Only a
      // caller's own allowance still bounds its run.
      modelCallLimit: this.callerModelCallsLeft() ?? Infinity,
      modelFailure: undefined,
      goalWakePending: false,
      isGoalWake: queued.isGoalWake,
      isWebSearchAllowed: false,
      isReview: queued.isReview === true,
      isPlayback: queued.isPlayback === true,
      ...(queued.draft !== undefined && { draft: queued.draft }),
      ranProcesses: this.hasLiveCommands(),
      ...(queued.confirmedRequest !== undefined && {
        confirmedRequest: queued.confirmedRequest,
      }),
    }
    // What a stopped turn left for its round is not checked in this one (M68).
    this.verifyState().ledger.beginTurn()
    // A new turn has read nothing untrusted yet (D263).
    this.turnReadUntrusted = false
    this.active = turn
    if (!queued.isGoalWake) this.autoCompact.newUserTask()
    // The person's own stated constraints pin from the words they typed
    // (RLF-PINNED); wakes, reviews and playbacks state none of theirs.
    if (!queued.isGoalWake && queued.isPlayback !== true && queued.isReview !== true) {
      this.noteUserConstraints(typedText(queued.parts))
    }
    // A message of the user's puts them back in the loop: the Auto reviewer
    // may answer again (M78). A goal's wake is not one.
    if (!queued.isGoalWake) {
      this.reviewBreaker.reset()
    }
    this.status = RUNNING
    this.turnIds.push(turn.turnId)
    this.emit({ type: 'turnStarted', turnId: turn.turnId })
    this.emit({ type: 'sessionStatus', status: RUNNING })
    // The context comes first so a skill invocation can be expanded (D13);
    // it never throws, so the user message always follows. A playback
    // reports only what the session already holds (D203): loading here
    // would read the root rules and scan the skill and agent roots for a
    // first-turn playback, and the fresh rules would enter its answer.
    if (queued.isPlayback !== true) {
      await this.context.load()
    }
    // A playback reports working memory only (D203): no git describe and no
    // repo-map scan on its path; neither result is in its prompt.
    if (queued.isPlayback !== true) {
      this.environment ??= await this.loadEnvironment()
      await this.loadRepoMap(turn.abort.signal)
    }
    // Pending background output and user shell commands precede this turn.
    this.settleNotes(turn.turnId)
    this.touch()
    const startedAt = this.deps.now()
    this.turnCostUsd = Usd.from(0).toAmount()
    // A reply line counts this turn's requests only (M82).
    this.unshownUsage = undefined
    let terminal = COMPLETED
    let reason: string | undefined
    let errorKind: string | undefined
    let retryable: boolean | undefined
    let retryAfterMs: number | undefined
    try {
      // An unattended fire is background schedule work under the M107
      // governor, as a confirmed scheduled prompt is (runSchedule).
      if (turn.scheduleRun !== undefined) {
        turn.resourceLease = await admitResource(
          'schedule',
          AbortSignal.any([turn.abort.signal, this.resourceAdmissionStop.signal]),
          'background',
        )
        turn.abort.signal.throwIfAborted()
      }
      try {
        turn.checkpoint = await this.deps.beforeTurnRuns?.(
          this.checkpointSessionId(),
          turn.turnId,
          this.isSubagent ? (this.topTurn ?? { checkpoint: undefined }) : undefined,
        )
      } catch (error: unknown) {
        // The record names the unadmitted checkpoint; the throw keeps the cause.
        this.deps.log.warn('The turn checkpoint could not be admitted')
        throw new Error(this.isSubagent ? UI_TEXT.childCheckpointFailed : UI_TEXT.sendMarkFailed, {
          cause: error,
        })
      }
      turn.abort.signal.throwIfAborted()
      await this.startHooks()
      // A playback answers from working memory only (D203): hook contexts
      // and messages stay pending for the next ordinary turn instead of
      // entering its turn, so nothing a hook fetched shapes its answer.
      if (queued.isPlayback !== true) {
        for (const message of this.pendingHookMessages.splice(0)) {
          this.emit({ type: 'backendNotice', level: 'info', text: message })
        }
        await this.appendHookContexts(turn.turnId, this.pendingHookContexts.splice(0))
      }
      if (this.hookStartStopReason !== undefined) {
        const stopReason = this.hookStartStopReason
        this.hookStartStopReason = undefined
        throw new HookStoppedError(stopReason)
      }
      if (this.isSubagent && this.turnCount === 0) {
        if (this.childSubagentId === undefined) {
          throw new Error('child session has no subagent id')
        }
        await this.runHooks(
          'SubagentStart',
          turn.turnId,
          { subagent_id: this.childSubagentId, child_session_id: this.sessionId },
          undefined,
          turn.abort.signal,
        )
      }
      this.drainChildResults()
      let parts = queued.parts
      // Never prepare without a consumer: with no media service to carry
      // the prepared video part (and gate it through the selected
      // model's record), transcription would spend on a turn that then
      // refuses the part. The part itself refuses below, unspent.
      if (
        !queued.isGoalWake &&
        queued.isHookContinuation !== true &&
        queued.isReview !== true &&
        queued.isPlayback !== true &&
        queued.confirmedRequest === undefined &&
        !this.isSubagent &&
        this.media !== undefined &&
        this.deps.prepareAudioMessage !== undefined
      ) {
        const revision = this.modelRevision
        const assertCurrent = () => {
          if (revision !== this.modelRevision) throw new AbortedError()
        }
        const prepared = await this.deps.prepareAudioMessage({
          sessionId: this.sessionId,
          turnId: turn.turnId,
          modelId: this.modelId,
          parts,
          signal: turn.abort.signal,
          // A model change during consent or conversion refuses before the
          // transcription spends, not after (RVMEDIAV 4).
          assertCurrent,
        })
        turn.abort.signal.throwIfAborted()
        assertCurrent()
        if (prepared !== undefined) {
          prepared.assertCurrent()
          const acceptedBytes =
            textAttachmentBytes(prepared.parts) +
            turn.steered.reduce((bytes, steer) => bytes + textAttachmentBytes(steer.parts), 0)
          const error = textAttachmentBudgetError(acceptedBytes)
          if (error !== undefined) throw error
          turn.audioMessage = {
            ...prepared,
            assertCurrent: () => {
              assertCurrent()
              prepared.assertCurrent()
            },
          }
          parts = prepared.parts
          turn.acceptedTextAttachmentBytes = acceptedBytes
          if (prepared.modelId !== this.modelId)
            this.emit({
              type: 'backendNotice',
              level: 'info',
              text: fill(UI_TEXT.media.useSoundtrackModel, { model: prepared.modelId }),
            })
        }
      }
      if (queued.isGoalWake) {
        this.appendGoalWake(turn.turnId, parts)
      } else if (queued.isHookContinuation === true) {
        await this.appendHookContexts(turn.turnId, [typedText(parts)])
      } else {
        const replayStart = this.replay.length
        await this.appendUserMessage(turn.turnId, parts, queued.displayText, queued.userMessageId)
        // A playback carries no skill and expands none (D203): its fixed
        // turn text names no invocation, and expansion would run extension
        // hooks for a turn that answers from working memory only.
        if (queued.isPlayback !== true) {
          await this.expandSkillsForHooks(
            turn.turnId,
            parts,
            replayStart,
            turn.abort.signal,
            queued.displayText,
          )
        }
      }
      if (!queued.isGoalWake && queued.isHookContinuation !== true) {
        // A playback runs no turn hooks at all (D203): no
        // InstructionsLoaded fan-out for its rules, and no UserPromptSubmit
        // dispatch — a hook handler can start processes, call HTTP or MCP
        // handlers, and append fetched context, which a memory-only turn
        // must neither cause nor report.
        if (queued.isPlayback !== true) {
          await this.noteLoadedRules(turn.turnId, 'rules', turn.abort.signal)
          const replayBeforeSubmit = this.replay.length
          const submitted = await this.runHooks(
            'UserPromptSubmit',
            turn.turnId,
            { prompt: typedText(parts) },
            undefined,
            turn.abort.signal,
          )
          if (submitted.blockedReason !== undefined) {
            // A rejected prompt stays visible in History, but never reaches a
            // later model request through the replay (M51). On Muse Code the
            // turn ends cancelled with the hook's reason and Interrupt fires
            // (M91 capture run 5), so this turn does the same.
            this.replay.splice(replayBeforeSubmit)
            const userIndex = this.replay.findLastIndex(
              (entry) =>
                entry.turnId === turn.turnId &&
                entry.item.type === 'message' &&
                entry.item.role === 'user',
            )
            if (userIndex !== -1) {
              this.replay.splice(userIndex, 1)
            }
            this.fireInterrupt()
            throw new HookCancelledError(submitted.blockedReason)
          }
        }
        // Admitted: a user's message starts the verify loop afresh (M68). A
        // goal's wake carries on, and a parent model's message to a subagent
        // is not user input.
        if (!this.isSubagent) {
          this.verifyState().ledger.resetForMessage()
        }
      }
      await this.prepareMcp(turn.abort.signal)
      // The Reviewer never searches (M70): nothing to ask about.
      if (this.modelId.includes('/')) await this.resolveModel()
      turn.isWebSearchAllowed =
        !this.isReviewing() &&
        !this.isPlaybackTurn() &&
        (this.deps.accountRequests === undefined || this.modelId.includes('/')
          ? await this.webSearchConsent(turn.abort.signal)
          : this.deps.isPaidFeatureOn('webSearch'))
      if (
        this.deps.autoCompaction?.() === true &&
        !(this.deps.autoCompactionEvaluated?.() ?? IS_AUTO_COMPACTION_EVALUATED) &&
        !this.didReportCompactionEvaluation
      ) {
        this.didReportCompactionEvaluation = true
        this.emit({
          type: 'backendNotice',
          level: 'info',
          text: UI_TEXT.autoCompactionAwaitingEvaluation,
        })
      }
      // RULE 1: the turn's media bracket drains however the turn
      // settles — each round's requests pin, this end unpins.
      try {
        await this.loop(turn)
      } finally {
        await this.media?.endRequest()
      }
    } catch (error: unknown) {
      const pendingRun = turn.scheduleRun === undefined ? this.owner.run(turn.turnId) : undefined
      const released = pendingRun === undefined ? undefined : this.owner.withdraw(pendingRun)
      if (released !== undefined) this.owner.modeApplied(released, true)
      if (error instanceof HookCancelledError) {
        terminal = CANCELLED
        reason = error.reason
        // Fixed words only: the reason carries the hook's stderr, which the
        // redactor would not catch (AGENTS.md rule 8).
        this.deps.log.warn(`Model API turn ${turn.turnId} cancelled by a hook`)
      } else if (turn.abort.signal.aborted) {
        // The person's Stop: the turn ends cancelled, its failure is the stop.
        terminal = CANCELLED
      } else {
        terminal = FAILED
        if (
          (error instanceof SessionBudgetExceededError &&
            !(error instanceof ModelCallLimitError)) ||
          isPaidStop(error) ||
          (error instanceof ChildTaskRefusedError && error.kind === 'goalEnded')
        ) {
          this.outcomeStopReason = 'budget'
        }
        // A step that needs a stored key names the dead store instead of
        // claiming no key is stored; anything else reads as it came.
        if (isCredentialStoreDown(error)) reason = UI_TEXT.acpStoreDown
        else reason = error instanceof ChildTaskRefusedError ? error.visible : describe(error)
        if (this.isSubagent && this.outcomeStopReason === 'budget') terminal = COMPLETED
        if (error instanceof ModelCallLimitError) {
          terminal = COMPLETED
          errorKind = 'max_turn_requests'
          this.outcomeStopReason = 'limit'
          this.emit({ type: 'backendNotice', level: 'warning', text: reason })
        } else if (error instanceof ChildTaskRefusedError) {
          errorKind = `subagent_${error.kind}`
        } else if (
          (error instanceof Error && error.name === 'StoreUnavailableError') ||
          (isModelApiError(error) && error.code === CREDENTIAL_STORE_ERROR_KIND)
        ) {
          reason = UI_TEXT.acpCredentialStoreNoAnswer
          errorKind = CREDENTIAL_STORE_ERROR_KIND
        } else if (error instanceof ContextOverflowError) {
          // TOOLCAP recovery (c): the true last word. With the provider's
          // own numbers, by how much and what the person can do; otherwise
          // the error's message, which every construction site fills with
          // the host's text or the short sentence. The conversation is
          // intact: cuts kept spills, so /compact, a larger window or a new
          // conversation all proceed from usable history.
          reason =
            error.promptTokens === undefined || error.promptMaximum === undefined
              ? error.message
              : fill(UI_TEXT.contextWindowTooLong, {
                  tokens: formatNumber(error.promptTokens),
                  maximum: formatNumber(error.promptMaximum),
                  over: formatNumber(Math.max(0, error.promptTokens - error.promptMaximum)),
                })
          errorKind = 'context_overflow'
          this.deps.onContextOverflow?.({
            sessionId: this.sessionId,
            turnId: turn.turnId,
            modelId: error.modelId,
            kind: error.kind,
            contextTokens: error.contextTokens,
          })
        } else {
          if (isModelApiError(error) && error.code === CHATGPT_PLAN_LIMIT_ERROR_KIND)
            errorKind = CHATGPT_PLAN_LIMIT_ERROR_KIND
          else if (isSpendLedgerError(error)) errorKind = `ledger_${error.kind}`
          else {
            // M88 (D67 item 16): a spent budget or a rate-limit 429 names
            // its limit for the failed row's offer; anything else keeps
            // the existing kind.
            const limit = modelApiLimitFailureOf(error)
            if (limit === undefined) {
              errorKind = isAuthFailure(error) ? AUTH_REQUIRED_ERROR_KIND : MODEL_API_ERROR_KIND
            } else {
              errorKind = limit.errorKind
              retryAfterMs = limit.retryAfterMs
            }
          }
        }
        // Whether resubmitting may work (RLF-ACPTURNS): only durable
        // state says no. A limit completed rather than failed, so the
        // predicate carries no judgment for it.
        retryable = modelApiFailureRetryable(error)
        // Fixed words and a reason code only: the user-facing reason can
        // carry an attachment's file name (RVM105 4), which never reaches a
        // log. The detailed sentence still reaches the user with the turn.
        if (error instanceof ModelCallLimitError) {
          this.deps.log.warn(`Model API turn ${turn.turnId} reached its model-call limit`)
        } else if (error instanceof HookStoppedError) {
          this.deps.log.warn(`Model API turn ${turn.turnId} stopped by a hook`)
        } else {
          this.deps.log.warn(`Model API turn ${turn.turnId} failed: ${errorKind}`)
        }
        // A failed playback runs no StopFailure dispatch either (D203): a
        // hook handler must not run for a turn that answers from working
        // memory only, even to observe its failure.
        if (
          turn.modelFailure !== undefined &&
          !turn.isPlayback &&
          !(error instanceof ChildTaskRefusedError) &&
          !(error instanceof ModelCallLimitError)
        ) {
          const lastAssistantMessage = this.transcript.findLast(
            (entry) => entry.item.turnId === turn.turnId && entry.item.kind === 'agentMessage',
          )?.item.text
          await this.runHooks(
            'StopFailure',
            turn.turnId,
            {
              error: errorKind,
              error_details: reason,
              ...(lastAssistantMessage !== undefined && {
                last_assistant_message: lastAssistantMessage,
              }),
            },
            errorKind,
            turn.abort.signal,
          )
        }
      }
    }
    turn.isFinalizing = true
    if (terminal !== COMPLETED) {
      this.dropUndeliveredMedia(turn.turnId)
    }
    // A note that arrived during the last reply is kept for the next request (M46).
    this.settleNotes(turn.turnId)
    try {
      await this.deps.afterTurnRuns?.(this.checkpointSessionId(), turn.turnId, {
        checkpoint: turn.checkpoint,
        ranProcesses: turn.ranProcesses || this.hasLiveCommands(),
      })
    } catch {
      // The record names the unended checkpoint, never the failure's text.
      this.deps.log.warn('The turn checkpoint could not be ended')
    }
    this.deps.judge?.discardTurn(this.sessionId, turn.turnId)
    for (const callId of this.argumentPreviewRows.keys()) {
      this.interruptArgumentPreview(callId)
    }
    // Every exit preserves input the last request did not admit, including
    // incomplete replies and steering accepted while finalization awaited.
    // Held goal wakes re-queue here too: several loop exits (an incomplete
    // reply, a required-MCP failure, a Stop hook throwing out of the
    // wrap-up exit) never pass the wrap-up's own re-queue, and finalization
    // is the one path every turn ending takes.
    this.requeueHeldInput(turn)
    this.promoteSteered(turn)
    // Its one-use media tokens end with it: a later turn attaches again.
    for (const media of turn.mediaClaims.splice(0)) media?.release()
    this.active = undefined
    const pendingRun = this.owner.run(turn.turnId)
    if (pendingRun !== undefined && turn.scheduleRun === undefined) {
      const effect = this.owner.withdraw(pendingRun)
      if (effect !== undefined) this.owner.modeApplied(effect, true)
    }
    const restoration = this.owner.terminal(turn.turnId)
    if (restoration !== undefined) this.owner.modeApplied(restoration, true)
    this.status = IDLE
    this.turnCount += 1
    // The turn's cost against the cap, said once afterwards (M82).
    const budgetCapUsd = this.currentBudgetCap()
    const turnCostUsd = this.turnCostUsd
    if (
      Usd.from(budgetCapUsd).compare(Usd.from(0)) > 0 &&
      isPositiveUsd(turnCostUsd) &&
      !this.budgetOwner().hasUnknownBudgetCost
    ) {
      this.emit({
        type: 'backendNotice',
        level: 'info',
        text: fill(UI_TEXT.budgetTurnCost, {
          cost: formatUsd(turnCostUsd),
          spent: formatUsd(this.budgetSpent()),
          cap: formatUsd(budgetCapUsd),
        }),
      })
    }
    this.releaseScheduledResource(turn.turnId)
    turn.resourceLease?.complete(true)
    turn.resourceLease = undefined
    this.fastJudge().end(turn.turnId)
    this.emit({
      type: 'turnCompleted',
      turnId: turn.turnId,
      terminal,
      ...(reason !== undefined && { reason }),
      ...(errorKind !== undefined && { errorKind }),
      ...(retryable !== undefined && { retryable }),
      ...(retryAfterMs !== undefined && { retryAfterMs }),
      ...(turn.wasRefused === true && { refused: true }),
      durationMs: this.deps.now() - startedAt,
    })
    this.emit({ type: 'sessionStatus', status: IDLE })
    this.touch()
    this.startNextQueued()
  }

  /** The next queued turn, once nothing (a turn, a compaction) is running. */
  private startNextQueued(): void {
    if (this.active !== undefined || this.compacting !== undefined) {
      return
    }
    for (;;) {
      const next = this.queuedTurns.shift()
      if (next === undefined) {
        return
      }
      if (
        next.isGoalWake &&
        (!isGoalActive(this.goal) || next.goalCommandRevision !== this.goalCommandRevision)
      ) {
        this.emit({
          type: 'turnWithdrawn',
          turnId: next.turnId,
          reason: UI_TEXT.goalWakeWithdrawn,
        })
        continue
      }
      this.track(
        inResourceClass(
          next.resourceClass ?? (this.isSubagent ? 'background' : 'foreground'),
          async () => {
            await this.runTurn(next)
          },
        ),
        false,
      )
      return
    }
  }

  /** The text a stream event contributes to a collected reply; throws on failure. */
  private collectedText(event: StreamEvent, chargedGoalId: string | undefined): string {
    switch (event.type) {
      case 'response.output_text.delta': {
        return event.delta
      }
      case 'response.failed': {
        this.noteUsage(event.response.usage, chargedGoalId, 'failed', event.response.model)
        throw new ModelApiError(
          event.response.error?.message ?? 'The response failed',
          0,
          undefined,
          undefined,
        )
      }
      case 'error': {
        if (event.code != null && isRetryableStreamCode(event.code)) {
          throw new RetryableStreamError(event.message, event.code)
        }
        throw new ModelApiError(event.message, 0, undefined, event.code ?? undefined)
      }
      case 'response.completed': {
        this.noteUsage(event.response.usage, chargedGoalId, 'completed', event.response.model)
        return ''
      }
      case 'response.incomplete': {
        this.noteUsage(event.response.usage, chargedGoalId, 'incomplete', event.response.model)
        this.deps.log.warn(
          `Model API compaction response ${wireWordForLog(event.response.id)} incomplete: ${incompleteReasonForLog(event.response.incomplete_details?.reason)}`,
        )
        throw new ModelApiError('response.incomplete', 0, undefined, 'response_incomplete')
      }
      default: {
        return ''
      }
    }
  }

  /** The summary uses turns' shared HTTP/stream retry budget and re-reserves each attempt. */
  private collectedUsage(event: StreamEvent): Usage | undefined {
    switch (event.type) {
      case 'response.completed':
      case 'response.failed':
      case 'response.incomplete': {
        return event.response.usage != null && isCountedUsage(event.response.usage)
          ? event.response.usage
          : undefined
      }
      default: {
        return undefined
      }
    }
  }

  private async collectText(
    makeBody: (resolved: ResolvedModel) => CreateResponseBody,
    signal: AbortSignal,
    extraAdmission?: CompactionAttemptGuard,
    settleExtra?: (
      modelId: string,
      usage: Usage | undefined,
      outcome: 'returned' | 'uncertain' | 'refused',
    ) => void | Promise<void>,
  ): Promise<{
    readonly body: CreateResponseBody
    readonly text: string
    readonly response: ResponseObject
    readonly contexts: readonly string[]
  }> {
    const budget: RetryBudget = { retriesUsed: 0 }
    const turnId = this.turnIds.at(-1) ?? COMPACTION_TURN_ID
    const wasBudgetLimited = this.goal?.status === GOAL_STATUS.budgetLimited
    for (;;) {
      const requestId = this.deps.newId()
      const attempt = budget.retriesUsed + 1
      // The client the attempt actually goes through: the catch below reads
      // the retry limit and the wait from it, never the aggregate client
      // (lane PR225FIX2: with the setting unset, an Anthropic compaction
      // retried four times on Meta's limit instead of its own two).
      let attemptClient: ResolvedModel['client'] | undefined
      let attemptModel: string | undefined
      try {
        // One record owns the hook projection and final request. A stale
        // same-ref record is refused; a switched selection starts a whole
        // new projection, never a new client underneath an existing body.
        let resolved = await unlessStopped(this.resolveModel(), signal)
        await unlessStopped(
          this.beforeModelCall(turnId, makeBody(resolved), requestId, attempt, 0, signal),
          signal,
        )
        if (resolved.ref !== this.modelId)
          resolved = await unlessStopped(this.resolveModel(), signal)
        if (!resolved.isCurrent()) throw this.staleRecordError(turnId === COMPACTION_TURN_ID)
        attemptClient = resolved.client
        attemptModel = resolved.ref
        const body = makeBody(resolved)
        const revision = this.modelRevision
        const chargedGoalId = isGoalActive(this.goal) ? this.goal.goal_id : undefined
        let text = ''
        let response: ResponseObject | undefined
        const attemptState: { didSend: boolean; wasRefused: boolean; usage: Usage | undefined } = {
          didSend: false,
          wasRefused: false,
          usage: undefined,
        }
        const inFlight = this.sending(body, resolved)
        if (this.recordedCall !== undefined)
          this.recordedCall = { ...this.recordedCall, kind: 'compaction' }
        const admitAttempt = this.responseAttemptGuard(body, resolved, undefined, true)
        let settling: Promise<void> = Promise.resolve()
        const guarded: ResponseAttemptGuard = Object.assign(
          (keyDigest: string | undefined) => {
            if (revision !== this.modelRevision) throw new AbortedError()
            admitAttempt(keyDigest)
            extraAdmission?.(keyDigest)
          },
          {
            prepare: async () => {
              await settling
              await admitAttempt.prepare?.()
              await extraAdmission?.prepareRequest?.(
                body,
                estimateInput(this.media?.budgetParts(body) ?? requestParts(body), undefined)
                  .inputTokens,
              )
              await extraAdmission?.prepare?.()
            },
            // C-M95-SUB: the compaction attempt carries the frozen route.
            billingRoute: admitAttempt.billingRoute,
            confirmBillingRoute: admitAttempt.confirmBillingRoute,
            onRequestStarted: () => {
              attemptState.didSend = true
              admitAttempt.onRequestStarted?.()
              extraAdmission?.onRequestStarted?.()
            },
          },
        )
        const responseStream = this.scheduledModelClient(resolved).streamResponse(
          body,
          signal,
          (notice) => {
            if (notice.phase === 'pacing') {
              this.emit({ type: 'backendNotice', level: 'info', text: notice.reason })
              return
            }
            if (!attemptState.didSend || isAbortRequested(signal)) return
            const usage = attemptState.usage
            // Consume first: failed accounting must not settle this attempt again in cleanup.
            attemptState.didSend = false
            attemptState.usage = undefined
            settling = Promise.resolve(
              settleExtra?.(
                body.model,
                usage,
                notice.reason.startsWith(`HTTP ${String(HTTP_TOO_MANY_REQUESTS)}:`)
                  ? 'refused'
                  : 'uncertain',
              ),
            )
            void settling.catch(NO_UNSUBSCRIBE)
            this.allowRateLimitedRetry(notice)
            this.emit({
              type: 'turnRetry',
              turnId,
              attempt: notice.attempt,
              retryDelayMs: notice.delayMs,
              reason: notice.reason,
            })
          },
          budget,
          guarded,
          undefined,
          this.requestReplayOrigins(),
        )
        try {
          for (
            let next = await unlessStopped(responseStream.next(), signal);
            !next.done;
            next = await unlessStopped(responseStream.next(), signal)
          ) {
            const event = next.value
            if (inFlight !== undefined) inFlight.hasStarted = true
            if (this.workerAttempt !== undefined) this.workerAttempt.hasStarted = true
            if (event.type === 'response.completed') response = event.response
            attemptState.usage = this.collectedUsage(event) ?? attemptState.usage
            text += this.collectedText(event, chargedGoalId)
          }
        } catch (error: unknown) {
          attemptState.wasRefused =
            isRequestNotSent(error) ||
            (isModelApiError(error) &&
              inFlight?.hasStarted !== true &&
              NON_BILLABLE_HTTP_REJECTIONS.has(error.status))
          this.noteRequestRefusal(inFlight, error)
          throw error
        } finally {
          // Closing may wait on the same stalled dependency; observe it without delaying Stop.
          void responseStream.return(undefined).catch(NO_UNSUBSCRIBE)
          try {
            if (attemptState.didSend) {
              const outcome = attemptState.usage === undefined ? 'uncertain' : 'returned'
              attemptState.didSend = false
              await unlessStopped(
                Promise.resolve(
                  settleExtra?.(
                    body.model,
                    attemptState.usage,
                    attemptState.wasRefused ? 'refused' : outcome,
                  ),
                ),
                signal,
              )
            }
            await unlessStopped(settling, signal)
          } finally {
            await unlessStopped(this.endRequest(), signal)
          }
        }
        if (response === undefined) {
          throw new ModelApiError(
            'The stream ended without a completed response',
            0,
            undefined,
            undefined,
          )
        }
        const compactionFields = await this.hookCallFields()
        const post = await unlessStopped(
          this.runHooks(
            'PostLLMCall',
            turnId,
            compactionFields.postModelCallFields(
              body,
              response,
              requestId,
              attempt,
              0,
              this.sessionId,
            ),
            MODEL_API_HOOK_PROVIDER,
            signal,
            false,
          ),
          signal,
        )
        if (post.blockedReason !== undefined) throw new HookStoppedError(post.blockedReason)
        return {
          body,
          text:
            text ||
            response.output
              .filter(isMessageItem)
              .map((item) => messageText(item))
              .join('\n'),
          response,
          contexts: post.contexts,
        }
      } catch (error: unknown) {
        // Lane PR225FIX2: the attempt's own client sets the retry limit
        // (the provider's documented maximum, or the person's setting when
        // set). Before any attempt resolved, no client of ours answers, so
        // the original error passes through untouched.
        const retryClient = attemptClient ?? this.deps.client
        // Lane PR225W1: an aggregate client answers for the model the
        // attempt went through (a subscription route, not Meta).
        const allowed = retryClient.maxRetries(attemptModel)
        if (
          !(error instanceof RetryableStreamError) ||
          signal.aborted ||
          (!wasBudgetLimited && this.goal?.status === GOAL_STATUS.budgetLimited) ||
          !canRetryWithinBudget(budget, budget.retriesUsed) ||
          budget.retriesUsed >= allowed
        ) {
          this.notifyRetryCap(error, signal, retryClient.personCap(), allowed)
          throw error
        }
        const retry = budget.retriesUsed
        budget.retriesUsed += 1
        const delayMs = retryClient.retryDelayMs(retry)
        this.emit({
          type: 'turnRetry',
          turnId,
          attempt: retry + 1,
          maxAttempts: allowed + 1,
          retryDelayMs: delayMs,
          reason: `${error.code}: ${error.message}`,
        })
        await unlessStopped(retryClient.waitBeforeRetry(delayMs, signal), signal)
        // Lane PR225W1: the person's limit is live — a change mid-wait
        // refuses the dispatch the check above had accepted.
        if (budget.retriesUsed > retryClient.maxRetries(attemptModel)) {
          throw error
        }
      }
    }
  }

  /** Cache-aware policy for ObservationPack (RLF-PACKCACHE, arXiv:2611.22238). */
  private packCachePolicy(resolved: ResolvedModel): ModelApiTools.PackCachePolicy {
    const fields =
      this.deps.modelFacts?.(this.modelId)?.quirks.cachedUsageFields ??
      (modelApiPaidTier(this.modelId) === undefined ? [] : ['input_tokens_details.cached_tokens'])
    const pricing = resolved.policy.pricing
    const hasDiscount =
      pricing.kind === 'priced' &&
      pricing.card.cachedInput !== undefined &&
      pricing.card.cachedInput < pricing.card.input
    const isPrefixCached = fields.length > 0 || hasDiscount
    if (!isPrefixCached) return { prefixCached: false }
    const model = this.autoCompactModel()
    let ttlMs = CACHE_TTL_MS_5M
    if (model.cacheDuration === '12h') {
      ttlMs = CACHE_TTL_MS_12H
    } else if (model.cacheDuration === '1h') {
      ttlMs = CACHE_TTL_MS_1H
    } else if (
      resolved.policy.identity.provider === 'meta' &&
      this.deps.promptCacheRetention() === '24h'
    ) {
      ttlMs = CACHE_TTL_MS_24H
    }
    const previous = this.lastCacheActivity
    const isCacheCold = previous?.modelId !== this.modelId || Date.now() - previous.atMs > ttlMs
    let writeRate: number | undefined
    let readRate: number | undefined
    if (pricing.kind === 'priced') {
      const { card } = pricing
      const lastTokens = this.compactionPrefix?.contextTokens ?? 0
      const tier =
        card.longContextTier !== undefined && lastTokens >= card.longContextTier.fromTokens
          ? card.longContextTier
          : undefined
      const inputRate = tier?.input ?? card.input
      readRate = tier?.cachedInput ?? card.cachedInput ?? inputRate
      if (model.cacheDuration === '12h') {
        writeRate =
          tier?.cacheWrite12h ?? card.cacheWrite12h ?? inputRate * OPENAI_CACHE_WRITE_12H_MULTIPLE
      } else if (model.cacheDuration === '1h') {
        writeRate =
          tier?.cacheWrite1h ??
          card.cacheWrite1h ??
          tier?.cacheWrite ??
          card.cacheWrite ??
          inputRate
      } else {
        writeRate = tier?.cacheWrite ?? card.cacheWrite ?? inputRate
      }
    } else if (model.pricing.kind === 'local' && model.localTime !== undefined) {
      writeRate = model.localTime.prefill
      readRate = model.localTime.read
    }
    return {
      prefixCached: true,
      cacheCold: isCacheCold,
      writeRate,
      readRate,
      expectedRemainingRequests: this.autoCompact.expectedRemainingRequests(),
    }
  }

  /** Whole trailing turns only; one older turn must actually be replaced. */
  private compactionTail(windowTokens: number): readonly ReplayItem[] {
    const provider = replayProducer(this.modelId).provider
    const maxTokens = resolveCompactionDefaults(
      provider,
      windowTokens,
      this.deps.compactionOverrides?.(),
    ).preserveTailTokens
    const turns = [
      ...new Set(
        this.replay
          .filter((entry) => entry.turnId !== COMPACTION_TURN_ID && entry.turnId !== PINNED_TURN_ID)
          .map((entry) => entry.turnId),
      ),
    ]
    let tokens = 0
    let start = this.replay.length
    const candidates = this.replay[0]?.turnId === COMPACTION_TURN_ID ? turns : turns.slice(1)
    for (const turnId of candidates.toReversed()) {
      const index = this.replay.findIndex((entry) => entry.turnId === turnId)
      const turn = this.replay.slice(index, start)
      tokens += estimatePackTokens(JSON.stringify(turn.map((entry) => entry.item)).length)
      if (tokens > maxTokens) break
      start = index
    }
    return this.replay.slice(start)
  }

  /** Host metadata remains readable after resume; older summaries may have none. */
  private compactionMetadata(): z.infer<typeof compactionFilesSchema> | undefined {
    const previous = this.replay.find((entry) => entry.turnId === COMPACTION_TURN_ID)
    if (previous === undefined || !isMessageItem(previous.item)) return undefined
    const line = previous.item.content
      .flatMap((part) => ('text' in part && typeof part.text === 'string' ? part.text : []))
      .join('')
      .split(`\n${MODEL_API_MODEL_TEXT.compactionFiles}\n`)
      .at(-1)
      ?.split('\n', 1)[0]
    try {
      const files = compactionFilesSchema.safeParse(JSON.parse(line ?? ''))
      return files.success ? files.data : undefined
    } catch (error: unknown) {
      if (!(error instanceof SyntaxError)) throw error
      return undefined
    }
  }

  /** File paths are host-derived data, never reconstructed from the model's prose. */
  private compactionFiles(): { readonly read: string[]; readonly modified: string[] } {
    const previous = this.compactionMetadata()
    const read = new Set(previous?.read)
    const modified = new Set(previous?.modified)
    const replayTurns = new Set(this.replay.map((entry) => entry.turnId))
    for (const { item, turnId } of this.transcript) {
      if (
        !replayTurns.has(turnId) ||
        item.kind !== 'toolCall' ||
        item.status !== COMPLETED ||
        item.failureReason !== undefined ||
        item.args === undefined ||
        (item.tool !== MODEL_API_TOOLS.readFile &&
          item.tool !== MODEL_API_TOOLS.writeFile &&
          item.tool !== MODEL_API_TOOLS.editFile)
      )
        continue
      try {
        const args = compactionPathSchema.safeParse(JSON.parse(item.args))
        if (args.success) {
          const paths = item.tool === MODEL_API_TOOLS.readFile ? read : modified
          paths.add(args.data.path)
        }
      } catch {
        /* Invalid effective tool arguments do not identify a file. */
      }
    }
    return { read: [...read], modified: [...modified] }
  }

  /** C2 may call this at its settled boundary without the manual PreCompact hook. */
  private autoCompactModel(): AutoCompactModel {
    const supplied = this.deps.autoCompactModel?.(this.modelId)
    if (this.deps.autoCompactModel !== undefined)
      return supplied ?? { pricing: { kind: 'unpriced' } }
    const tier = modelApiPaidTier(this.modelId)
    if (tier === undefined) return { pricing: { kind: 'unpriced' } }
    const card = MODEL_API_PRICES_PER_MILLION[tier]
    return {
      pricing: {
        kind: 'priced',
        card: {
          // M101's economic heuristic uses approximate rates; admissions remain exact USD.
          input: Number(Usd.from(card.input).divide(TOKENS_PER_MILLION).toString()),
          cachedInput: Number(Usd.from(card.cachedInput).divide(TOKENS_PER_MILLION).toString()),
          output: Number(Usd.from(card.output).divide(TOKENS_PER_MILLION).toString()),
          source: 'catalogue',
        },
      },
    }
  }

  /** Both compaction boundaries preserve goal exhaustion and hook stops. */
  /**
  TOOLCAP recovery (b): compact once through the existing public entry
  (automatic compaction stays off here; another lane evaluates it) and
  send again. `{ stopped: true }` ends the turn as before.
  */
  private async compactAndResend(
    turn: ActiveTurn,
    signal: AbortSignal,
    round: number,
    wasBudgetLimited: boolean,
    error: ContextOverflowError,
  ): Promise<{ readonly stopped: true } | { readonly streamed: StreamedCall }> {
    turn.didRecoverOverflow = true
    const compacted = await this.maybeAutoCompact(turn, true)
    if (this.stopAfterAutoCompaction(turn, compacted, wasBudgetLimited)) return { stopped: true }
    if (compacted) {
      this.deps.onContextOverflow?.({
        sessionId: this.sessionId,
        turnId: turn.turnId,
        modelId: error.modelId,
        kind: error.kind,
        contextTokens: error.contextTokens,
      })
      return {
        streamed: await this.streamOnce(turn.turnId, signal, round, turn.confirmedRequest),
      }
    }
    throw error
  }

  private stopAfterAutoCompaction(
    turn: ActiveTurn,
    compacted: boolean | 'stopped',
    wasBudgetLimited: boolean,
  ): boolean {
    if (compacted === 'stopped') {
      this.dropUndeliveredMedia(turn.turnId)
      return true
    }
    if (!wasBudgetLimited && this.goal?.status === GOAL_STATUS.budgetLimited) {
      this.promoteSteered(turn)
      return true
    }
    return false
  }

  /** An automatic flush is host data through the ordinary memory tool policy. */
  private async flushCompactionMemory(turn: ActiveTurn): Promise<string | undefined> {
    if (this.deps.memory === undefined) return
    const call: FunctionCallItem = {
      type: 'function_call',
      call_id: this.deps.newId(),
      name: MODEL_API_TOOLS.addMemory,
      arguments: JSON.stringify({
        scope: PROJECT_MEMORY_SCOPE,
        path: `${AUTO_COMPACTION_MEMORY_PATH_PREFIX}${this.deps.newId()}.md`,
        content: `${MODEL_API_MODEL_TEXT.autoCompactionMemory}\n${JSON.stringify({
          todos: this.todos,
          goal: this.goal,
          files: this.compactionFiles(),
          previousSummary: this.replay.find((entry) => entry.turnId === COMPACTION_TURN_ID)?.item,
        })}`,
      }),
    }
    this.replay.push({ turnId: turn.turnId, item: call })
    // The flush is host data, not a memory the model chose (D263): the
    // untrusted-memory ask never applies to it.
    this.flushCallId = call.call_id
    const result = await unlessStopped(
      this.runCall(turn.turnId, call, turn.abort.signal, this.goalCommandRevision),
      turn.abort.signal,
    )
    return result.stopReason
  }

  /** Inside the active turn only; economics never prevent near-window protection. */
  private async maybeAutoCompact(
    turn: ActiveTurn,
    isOverflow = false,
  ): Promise<boolean | 'stopped'> {
    if (
      !(this.deps.autoCompaction?.() ?? SETTING_DEFAULTS.modelApiAutoCompaction) ||
      !(this.deps.autoCompactionEvaluated?.() ?? IS_AUTO_COMPACTION_EVALUATED) ||
      this.active !== turn ||
      this.isReviewing() ||
      this.isPlaybackTurn() ||
      this.isSubagent ||
      isAbortRequested(turn.abort.signal) ||
      !this.hasCompactableHistory()
    )
      return false
    if (
      this.replay.every(
        ({ item }) =>
          item.type !== 'function_call_output' &&
          (!isMessageItem(item) || item.role !== 'assistant'),
      )
    )
      return false
    const sent = this.compactionPrefix
    // C-M95-4 R5: a registry (`provider/model`) window comes from the
    // turn's fresh resolution (the turn resolved this same ref before the
    // loop); anything else keeps the synchronous seam, whose static Meta
    // window a stored resolution must never shadow.
    const window =
      (this.modelId.includes('/')
        ? this.resolvedModels.get(this.modelId)?.contextTokens
        : undefined) ?? contextModelFor(this.deps, this.modelId)?.contextTokens
    if (
      window === undefined ||
      sent?.body.model !== this.modelId ||
      sent.turnIds.length !== sent.body.input.length
    )
      return false
    const kept = new Set(this.compactionTail(window).map((entry) => entry.turnId))
    // The pinned block stays after the new summary (RLF-PINNED): its tokens
    // are retained context, never part of what a compaction removes.
    kept.add(PINNED_TURN_ID)
    const measured = measureAutoCompactRequest(sent.body, sent.turnIds, kept)
    if (measured === undefined) return false
    const summaryBudget = Math.max(
      1,
      Math.min(
        COMPACTION_SUMMARY_MAX_TOKENS,
        Math.floor(window * COMPACTION_SUMMARY_WINDOW_FRACTION),
      ),
    )
    const previousSummary = this.replay.find((entry) => entry.turnId === COMPACTION_TURN_ID)
    const previousTokens =
      previousSummary === undefined
        ? summaryBudget
        : Math.ceil(
            Buffer.byteLength(JSON.stringify(previousSummary.item)) /
              MODEL_API_CONTEXT_BYTES_PER_TOKEN,
          )
    const summaryTokens = this.autoCompact.summaryTokens ?? previousTokens
    const model = this.autoCompactModel()
    const defaults = resolveCompactionDefaults(
      replayProducer(this.modelId).provider,
      window,
      this.deps.compactionOverrides?.(),
    )
    const warmCached =
      this.lastCacheActivity?.modelId === this.modelId
        ? Math.min(sent.cachedTokens ?? 0, measured.contextTokens)
        : 0
    const decision = this.autoCompact.decide(
      {
        ...model,
        ...measured,
        contextTokens: Math.max(measured.contextTokens, sent.contextTokens ?? 0),
        windowTokens: window,
        nearWindowTokens: defaults.nearWindowTokens,
        minOccupancyTokens: defaults.minOccupancyTokens,
        summaryTokens,
        summaryInputTokens: measured.contextTokens,
        cachedTokens: warmCached,
        summaryOutputTokens: Math.min(summaryBudget, summaryTokens),
        summaryRequests: 2,
      },
      isOverflow,
    )
    if (decision === undefined) return false
    const revision = this.modelRevision
    const goalRevision = this.goalCommandRevision
    const todos = this.todos.map((todo) => ({ ...todo }))
    const ledger = { hasFailed: false }
    let admission: Awaited<ReturnType<NonNullable<ModelApiHostDeps['admitAutoCompaction']>>>
    try {
      admission = await unlessStopped(
        this.deps.admitAutoCompaction?.({
          sessionId: this.askingSessionId,
          turnId: turn.turnId,
          modelId: this.modelId,
          model,
          decision,
          signal: turn.abort.signal,
        }) ?? Promise.resolve(undefined),
        turn.abort.signal,
      )
      const assertCurrent = () => {
        turn.abort.signal.throwIfAborted()
        if (
          this.active !== turn ||
          revision !== this.modelRevision ||
          goalRevision !== this.goalCommandRevision
        )
          throw new AbortedError()
        if (
          !(this.deps.autoCompaction?.() ?? SETTING_DEFAULTS.modelApiAutoCompaction) ||
          !(this.deps.autoCompactionEvaluated?.() ?? IS_AUTO_COMPACTION_EVALUATED)
        )
          throw new AutoCompactionNotAuthorizedError()
      }
      assertCurrent()
      if (admission === undefined) {
        this.autoCompact.failed()
        return false
      }
      const guard: CompactionAttemptGuard = Object.assign(
        (keyDigest: string | undefined) => {
          assertCurrent()
          admission?.guard(keyDigest)
        },
        {
          prepareRequest: async (body: CreateResponseBody, inputTokens: number) => {
            assertCurrent()
            await admission?.guard.prepareRequest?.(body, inputTokens)
            await admission?.guard.prepare?.()
          },
          onRequestStarted: () => admission?.guard.onRequestStarted?.(),
        },
      )
      const memoryStop = await this.flushCompactionMemory(turn)
      assertCurrent()
      if (memoryStop !== undefined) {
        this.autoCompact.failed()
        return 'stopped'
      }
      const settle: NonNullable<typeof admission>['settle'] = async (...args) => {
        try {
          await admission?.settle(...args)
        } catch (error: unknown) {
          ledger.hasFailed = true
          throw error
        }
      }
      // Currency is decided inside the apply step: the summary and the
      // todo/goal continuation land together with no await between them, or
      // the old history stands untouched. No check after the await can
      // discard a success anymore.
      const outcome = await this.runCompaction(turn.abort.signal, guard, false, settle, {
        isCurrent: () => {
          try {
            assertCurrent()
            return true
          } catch {
            return false
          }
        },
        onApplied: () => {
          this.todos = todos
          this.emit({ type: 'todoChanged', items: [...todos] })
          this.replay.push({
            turnId: turn.turnId,
            item: {
              type: 'message',
              role: 'user',
              content: [
                {
                  type: 'input_text',
                  text: `${MODEL_API_MODEL_TEXT.autoCompactionFollowup}\n${JSON.stringify({ todos, goal: this.goal })}`,
                },
              ],
            },
          })
        },
      })
      if (outcome.status !== ACCEPTED) {
        this.autoCompact.failed()
        return false
      }
      this.autoCompact.succeeded(decision, this.autoCompact.summaryTokens ?? summaryTokens)
      return true
    } catch (error: unknown) {
      this.autoCompact.failed()
      if (ledger.hasFailed || isSpendLedgerError(error)) throw error
      if (isAutoCompactionNotAuthorizedError(error)) return false
      if (error instanceof AbortedError && !isAbortRequested(turn.abort.signal)) {
        // The turn moved on (model switch) without stopping: stand down
        // gracefully with the history untouched, like the apply gate does.
        return false
      }
      if (isAbortRequested(turn.abort.signal) || error instanceof AbortedError) throw error
      // A money refusal is terminal at once: the reserve threw before any
      // POST, so no repair ran and nothing was sent. Name the budget and
      // what to do in one fixed sentence, not a generic failure.
      if (
        error instanceof Error &&
        [UI_TEXT.paidDailyStopped, UI_TEXT.paidDailyLedgerUnavailable].includes(error.message)
      ) {
        this.emit({
          type: 'backendNotice',
          level: 'warning',
          text: UI_TEXT.autoCompactionBudgetRefused,
        })
        return false
      }
      this.emit({ type: 'backendNotice', level: 'warning', text: UI_TEXT.autoCompactionFailed })
      return false
    } finally {
      await unlessStopped(admission?.close?.() ?? Promise.resolve(), turn.abort.signal)
    }
  }

  private async runCompaction(
    signal: AbortSignal,
    extraAdmission?: CompactionAttemptGuard,
    isSummaryFork = false,
    settleExtra?: (
      modelId: string,
      usage: Usage | undefined,
      outcome: 'returned' | 'uncertain' | 'refused',
    ) => void | Promise<void>,
    apply?: {
      /**
      Decided synchronously the moment the summary is ready: false
      discards the paid summary and leaves the old history untouched
      (its settled charge stands, already tallied at send).
      */
      readonly isCurrent: () => boolean
      /**
      Runs synchronously with the history replacement, with no await
      between the two, so a summary never lands without its continuation.
      */
      readonly onApplied?: () => void
    },
  ): Promise<CompactOutcome> {
    if (this.teamModeForRequest() === 'team') await this.prepareTeamRuntime()
    if (!this.hasCompactableHistory(isSummaryFork)) {
      return { status: NOOP, reason: NO_COMPACTABLE_HISTORY }
    }
    // What the compaction keeps past its tail is the fast judge's verdict.
    await this.ensureFast()
    await unlessStopped(this.context.load(), signal)
    const wasBudgetLimited = this.goal?.status === GOAL_STATUS.budgetLimited
    let tail: readonly ReplayItem[] = []
    let snapshot = ''
    const makeBody = (
      canUseTools: boolean,
      attempt: SideCallAttempt,
      resolved: ResolvedModel,
    ): CreateResponseBody => {
      // collectText calls again after the hooks. Capture all model decisions
      // together, with no await between this projection and its estimate.
      const modelId = resolved.ref
      const model = this.deps.compactionModel?.(modelId)
      const windowTokens =
        model?.contextTokens ??
        resolved.contextTokens ??
        contextModelFor(this.deps, modelId)?.contextTokens ??
        MODEL_API_CONTEXT_WINDOW
      const canReplayReasoning =
        model === undefined
          ? isModelApiModelId(modelId)
          : model.quirks.reasoningReplay === 'same-model'
      tail = this.compactionTail(windowTokens).filter(
        (entry) => canReplayReasoning || !isReasoningItem(entry.item),
      )
      tail = [...new Set([...tail, ...(this.media?.tail(this.replay) ?? [])])]
      // D107 §6.1 (lane M): the judge keeps relevance-ranked entries past
      // the tail; empty with the switch off or on a miss.
      tail = [
        ...new Set([
          ...tail,
          ...this.fastJudge().keepForCompaction(tail, this.replay, this.fastLastRequest),
        ]),
      ]
      // The pinned block is rebuilt from session state at acceptance
      // (RLF-PINNED); it never rides the tail, so it cannot land twice.
      tail = tail.filter((entry) => entry.turnId !== PINNED_TURN_ID)
      const tailTurns = new Set(tail.map((entry) => entry.turnId)).size
      snapshot = `${MODEL_API_MODEL_TEXT.compactionFiles}\n${JSON.stringify({ ...this.compactionFiles(), keptEntries: tail.filter((entry) => entry.turnId !== COMPACTION_TURN_ID).length })}\n\n${MODEL_API_MODEL_TEXT.compactionTodos}\n${JSON.stringify(this.todos.filter((todo) => todo.status !== 'completed'))}`
      const isUpdate = this.replay[0]?.turnId === COMPACTION_TURN_ID
      const prompt = `${MODEL_API_MODEL_TEXT.compactionPrompt}\n\n${isUpdate ? MODEL_API_MODEL_TEXT.compactionUpdatePrompt : ''}\n${fill(MODEL_API_MODEL_TEXT.compactionTailPrompt, { turns: String(tailTurns) })}\n\n${snapshot}`
      const append: InputItem = {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: prompt }],
      }
      const prefix = this.compactionPrefix
      const shouldKeepTools =
        resolved.policy.tools.calling.state === 'yes' &&
        (model === undefined
          ? isModelApiModelId(modelId)
          : model.quirks.keepToolsWithHistory && model.capabilities.toolCalling)
      const canReuse =
        canUseTools &&
        !isSummaryFork &&
        shouldKeepTools &&
        (prefix === undefined ||
          prefix.body.tools.every((tool) => tool.type !== MODEL_API_WEB_SEARCH_TOOL))
      const { text: _answerFormat, ...current } = this.body(resolved, false)
      // Compaction owns its format, including the unformatted text fallback.
      // The last POST supplies cache metadata only. Stop, fitting and hook
      // rewrites can replace replay entries; its saved input is never replayed.
      const cached = canReuse && prefix?.body.model === modelId ? prefix.body : undefined
      // The pinned block is never sent through the summariser (RLF-PINNED):
      // it leaves the summary request whole and is re-sent verbatim after
      // the accepted summary instead.
      const unpinnedInput = withoutPinnedConstraints(current.input, this.pinnedConstraints)
      const body = this.keyed({
        ...current,
        ...(cached !== undefined && {
          instructions: cached.instructions,
        }),
        input: this.budget.fit(
          [
            ...(this.media?.summaryInput(unpinnedInput) ?? unpinnedInput).filter(
              (item) => canReplayReasoning || !isReasoningItem(item),
            ),
            append,
          ],
          undefined,
          [],
          resolved.policy.identity.provider,
        ),
        tools: canReuse ? current.tools : [],
        include: ['reasoning.encrypted_content'],
      })
      const formatted = this.keyed(sideCallBody(body, attempt, this.deps.forceSideCallTool))
      // R2 (Pi v1.4.0, Pi #9512/#9075): the summary request's output
      // budget is the selected model's own output limit, clamped so the
      // request's own input plus output fit the model's context window.
      // A person-set output cap still binds; the turn's default cap never
      // shrinks a summary below what the model's record allows.
      const summaryInputTokens = estimateInput(
        this.media?.budgetParts(formatted) ?? requestParts(formatted),
        undefined,
      ).inputTokens
      const summaryBudget = compactionSummaryBudget({
        policy: resolved.policy,
        windowTokens,
        summaryInputTokens,
      })
      const personCap = this.personOutputCap(resolved)
      const outputTokens =
        personCap === undefined ? summaryBudget : Math.min(personCap, summaryBudget)
      const fitted = this.budgeted({ ...formatted, max_output_tokens: outputTokens }, resolved)
      return { ...fitted, max_output_tokens: Math.min(fitted.max_output_tokens, outputTokens) }
    }
    const postContexts: string[] = []
    // The accepted attempt's exact request is the summary's provenance.
    let summaryBody: CreateResponseBody | undefined
    const summary = await structuredCompaction({
      formats: this.deps.sideCallFormats?.(this.modelId),
      signal,
      isTerminalError: (error) =>
        error instanceof HookStoppedError ||
        isAutoCompactionNotAuthorizedError(error) ||
        isPaidStop(error) ||
        isSpendLedgerError(error) ||
        // A stale turn (Stop, setting off, model switch) never compacts
        // through repairs: genuine aborts already rethrow on the signal.
        error instanceof AbortedError,
      notice: (text) => {
        this.emit({ type: 'backendNotice', level: 'warning', text })
      },
      request: async (attempt) => {
        let collected = await this.collectText(
          (resolved) => makeBody(true, attempt, resolved),
          signal,
          extraAdmission,
          settleExtra,
        )
        if (
          attempt.mode !== 'forced_tool' &&
          collected.body.tools.length > 0 &&
          collected.response.output.some((item) => isFunctionCallItem(item))
        ) {
          if (!wasBudgetLimited && this.goal?.status === GOAL_STATUS.budgetLimited)
            throw new SessionBudgetExceededError(MODEL_API_MODEL_TEXT.goalBudgetReached)
          collected = await this.collectText(
            (resolved) => makeBody(false, attempt, resolved),
            signal,
            extraAdmission,
            settleExtra,
          )
        }
        postContexts.push(...collected.contexts)
        summaryBody = collected.body
        if (attempt.mode === 'forced_tool') {
          const call = collected.response.output.find(
            (item) => isFunctionCallItem(item) && item.name === attempt.name,
          )
          if (call !== undefined && isFunctionCallItem(call)) return call.arguments
        }
        if (collected.response.output.some((item) => isFunctionCallItem(item)))
          throw new Error(UI_TEXT.compactionToolCall)
        if (collected.text.trim() === '') throw new Error(UI_TEXT.compactionEmpty)
        return collected.text
      },
    })
    if (signal.aborted) throw new AbortedError()
    if (summaryBody === undefined) throw new Error(UI_TEXT.compactionEmpty)
    // The turn's currency is decided first, synchronously: a stale turn
    // (Stop, setting off, model switch during the summary request) keeps
    // its old history, and the paid summary is discarded.
    if (apply !== undefined && !apply.isCurrent())
      return { status: NOOP, reason: UI_TEXT.compactionStopped }
    const recorded = RecordingScope.build(recordProjection, {
      inputs: [
        {
          bytes: summaryBody.instructions,
          source: { kind: 'harness', operation: 'compaction-instructions' },
        },
        ...summaryBody.input.map((item) => ({
          bytes: JSON.stringify(item),
          source: { kind: 'harness' as const, operation: 'compaction-input' },
        })),
      ],
      project: (inputs) => inputs,
    })
    this.compactedThroughTurnId = this.turnIds.at(-1)
    // The pinned block re-sends verbatim right after the summary entry, on
    // this and every later request until unpinned (RLF-PINNED). It is
    // rebuilt from session state here, never from the summary.
    const pinnedItem = pinnedConstraintsItem(this.pinnedConstraints)
    this.replay.splice(
      0,
      this.replay.length,
      {
        turnId: COMPACTION_TURN_ID,
        provenance: this.vaultTaint.derived(),
        item: {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: `${MODEL_API_MODEL_TEXT.compactionPrefix}\n\n${summary}\n\n${snapshot}`,
            },
          ],
        },
      },
      ...(pinnedItem === undefined
        ? []
        : [
            {
              turnId: PINNED_TURN_ID,
              provenance: this.vaultTaint.derived(),
              item: pinnedItem,
            },
          ]),
      ...tail,
    )
    // No await sits between the replacement and this continuation: a new
    // history always carries it, never half-applied.
    apply?.onApplied?.()
    this.compactionPrefix = undefined
    this.lastCacheActivity = undefined
    const summaryEntry = this.replay[0]
    if (summaryEntry !== undefined) {
      const bytes = JSON.stringify(summaryEntry.item)
      this.contentOrigins.set(contentHash(bytes), {
        source: { kind: 'harness', operation: 'compaction' },
        scope: recorded.scope,
      })
      this.active?.scheduleLedger?.derive(bytes, recorded.scope, 'compaction')
    }
    this.autoCompact.noteSummary(
      Math.ceil(
        Buffer.byteLength(JSON.stringify(this.replay[0]?.item)) / MODEL_API_CONTEXT_BYTES_PER_TOKEN,
      ),
    )
    this.packing?.reset()
    await this.appendHookContexts(COMPACTION_TURN_ID, postContexts)
    const item: ItemSnapshot = this.compactionItemSnapshot(
      this.deps.newId(),
      extraAdmission !== undefined && !isSummaryFork,
    )
    this.compactionItemId = item.itemId
    this.compactionItemPaid = item.paid !== undefined
    this.emit({ type: 'itemCompleted', item })
    this.recordTranscript(COMPACTION_TURN_ID, item)
    this.touch()
    // The summary replaced what the compaction request carried, so that
    // request is no base for the next estimate; Meta's count of the new
    // context is, when it comes (M82).
    this.budgetBase = undefined
    if (
      isAbortRequested(signal) ||
      (!wasBudgetLimited && this.goal?.status === GOAL_STATUS.budgetLimited)
    )
      return { status: ACCEPTED, reason: undefined }
    // The new context size is a courtesy: the compaction stands if it cannot be counted.
    const countRevision = this.modelRevision
    try {
      const resolved = await unlessStopped(this.resolveModel(), signal)
      const { stream: _stream, ...countable } = this.body(resolved)
      const startedAt = toEpochMs(this.deps.now())
      let counted: number | undefined
      try {
        counted = await unlessStopped(resolved.client.countInputTokens(countable, signal), signal)
      } finally {
        this.deps.usageRecording?.note(
          counted === undefined ? undefined : { input_tokens: counted },
          {
            backend: 'modelApi',
            provider: resolved.policy.identity.provider,
            model: countable.model,
            kind: 'count',
            startedAt,
            session: this.sessionId,
            outcome: counted === undefined ? 'failed' : 'completed',
            durationMs: Math.max(0, this.deps.now() - startedAt),
            providerCostUsd: Usd.from(0).toAmount(),
          },
        )
      }
      signal.throwIfAborted()
      if (countRevision === this.modelRevision) {
        this.noteContext(counted)
      }
      if (
        !this.isSubagent &&
        Usd.from(this.currentBudgetCap()).compare(Usd.from(0)) > 0 &&
        countRevision === this.modelRevision
      ) {
        this.budgetBase = {
          inputTokens: counted,
          parts: estimateInput(requestParts(countable), undefined).parts,
        }
      }
    } catch (error: unknown) {
      // The summary is committed. Its owning automatic turn checks Stop on return.
      if (error instanceof AbortedError) {
        return { status: ACCEPTED, reason: undefined }
      }
      const status = isModelApiError(error) ? `HTTP ${String(error.status)}` : 'request failed'
      this.deps.log.warn(`The compacted context could not be counted: ${status}`)
    }
    return { status: ACCEPTED, reason: undefined }
  }

  /**
  The index in `turnIds` of the last turn the compaction summary stands
  for, or -1 when the conversation was never compacted: a compaction
  replaces the replay of every turn before it with one summary (M53).
  */
  private compactedThrough(turnIds: readonly string[]): number {
    if (this.replay.every((entry) => entry.turnId !== COMPACTION_TURN_ID)) {
      return -1
    }
    if (this.compactedThroughTurnId !== undefined) {
      const index = turnIds.indexOf(this.compactedThroughTurnId)
      return index === -1 ? turnIds.length - 1 : index
    }
    // Old session files have no boundary field. The last completed
    // compaction row marks where the summary was accepted in transcript
    // order; replay gaps from later rejected prompts do not move it.
    const compactionIndex = this.transcript.findLastIndex(
      (entry) => entry.item.kind === 'compaction' && entry.item.status === COMPLETED,
    )
    if (compactionIndex === -1) {
      // A summary without its event cannot prove an earlier cut is safe.
      return turnIds.length - 1
    }
    for (let index = compactionIndex - 1; index >= 0; index -= 1) {
      const turnIndex = turnIds.indexOf(this.transcript[index]?.turnId ?? '')
      if (turnIndex !== -1) {
        return turnIndex
      }
    }
    return -1
  }

  /** Load before claiming a turn so owner admission and activation stay synchronous. */
  private async prepareScheduleLedger(): Promise<void> {
    const entry = await import('./schedulesEntry.js')
    this.scheduleLedgerFactory = entry.createLedger
  }

  private newScheduleLedger(): ProvenanceLedger {
    if (this.scheduleLedgerFactory === undefined) throw new AbortedError()
    return this.scheduleLedgerFactory(this.sentContent.values())
  }

  private loadSchedules(): Promise<ModelApiSchedules> {
    this.scheduleRuntime ??= this.createSchedules()
    return this.scheduleRuntime
  }

  private async createSchedules(): Promise<ModelApiSchedules> {
    const entry = await import('./schedulesEntry.js')
    installLanguageOnce('schedules', (table, locale) => {
      entry.installLanguage(table, locale)
    })
    return new entry.ModelApiSchedules({
      deps: {
        ...this.deps,
        // A usage listener's failure never interrupts a request that started.
        notePaidUse: (feature, units, searchPriceUsd) => {
          this.notifyUsage(() => {
            this.deps.notePaidUse(feature, units, searchPriceUsd)
          })
        },
      },
      sessionId: this.sessionId,
      modelId: () => this.modelId,
      isDisposed: () => this.isDisposed,
      isSideChat: this.isSideChat,
      emit: (event) => {
        this.emit(event)
      },
      touch: () => {
        this.touch()
      },
      onPersisted: () => this.onPersisted(),
      recordTranscript: (turnId, item) => {
        this.recordTranscript(turnId, item)
      },
      isScheduleBusy: () => this.isScheduleBusy(),
      sendTurn: (parts, displayText, requestFor) =>
        this.sendTurn(parts, displayText, (turnId) => {
          // The admitted occurrence's lease ends with this turn (finishTurn).
          if (this.scheduledResource !== undefined && this.scheduledResource.turnId === undefined)
            this.scheduledResource.turnId = turnId
          return requestFor(turnId)
        }),
    })
  }

  /** A confirmed occurrence's lease ends with the turn it started (runSchedule, M107). */
  private releaseScheduledResource(turnId: string): void {
    if (this.scheduledResource?.turnId !== turnId) return
    this.scheduledResource.lease?.complete(true)
    this.scheduledResource = undefined
  }

  private isScheduleBusy(): boolean {
    return this.active !== undefined || this.compacting !== undefined || this.queuedTurns.length > 0
  }

  /**
  A confirmed occurrence (M107): a background schedule lease is admitted
  before the job is claimed and held until its turn ends; the lazy
  schedules bundle then checks gate and identity again and claims.
  */
  private async runSchedule(
    id: string,
    occurrenceMs: number,
    confirmed: ScheduleRunConfirmation,
  ): Promise<TurnSubmission> {
    if (this.isSideChat) throw new Error(UI_TEXT.sideChatPlanOnly)
    if (confirmed.sessionId !== this.sessionId || confirmed.modelId !== this.modelId)
      throw new Error(UI_TEXT.scheduleConfirmationExpired)
    if (!this.deps.isPaidFeatureOn('scheduledPrompts')) throw new Error(UI_TEXT.schedulePaidOff)
    // One occurrence at a time holds the lease slot until its turn ends.
    const held = this.scheduledResource
    if (held !== undefined || this.isDisposed || this.isScheduleBusy())
      throw new Error(UI_TEXT.scheduleBusy)
    const schedules = await this.loadSchedules()
    const generation = ++this.scheduleResourceGeneration
    const resource = await admitResource(
      'schedule',
      this.resourceAdmissionStop.signal,
      'background',
    )
    try {
      return await inResourceClass('background', async () => {
        if (this.isDisposed || this.scheduledResource !== undefined)
          throw new Error(UI_TEXT.scheduleBusy)
        this.scheduledResource = { id, generation, lease: resource }
        return await schedules.runSchedule(id, occurrenceMs, confirmed)
      })
    } catch (error: unknown) {
      resource?.complete(true)
      if (this.scheduledResource?.id === id && this.scheduledResource.generation === generation) {
        this.scheduledResource = undefined
      }
      throw error
    }
  }

  private submitTurn(
    parts: readonly TurnPart[],
    displayText: string | undefined,
    isReview: boolean,
    requestFor?: (turnId: string) => ConfirmedModelRequest,
    isHookContinuation = false,
    draft?: PreparedGitDraft,
    scheduleRun?: UnattendedRun,
    isPlayback = false,
  ): Promise<TurnSubmission> {
    if (this.isDisposed) {
      return Promise.reject(new Error(UI_TEXT.turnStoppedByRestart))
    }
    const childRun = this.isSubagent
      ? this.unattendedChildAuthority(this.childTaskGrant)
      : undefined
    if (childRun !== undefined) {
      this.refuseChildTask(childRun)
      return Promise.reject(new ChildTaskRefusedError('consentDeclined'))
    }
    const textBudgetError = textAttachmentBudgetError(textAttachmentBytes(parts))
    if (textBudgetError !== undefined) {
      return Promise.reject(textBudgetError)
    }
    const turnId = this.isSubagent ? `${this.sessionId}:${this.deps.newId()}` : this.deps.newId()
    const userMessageId = this.deps.newId()
    const confirmedRequest = requestFor?.(turnId)
    if (draft !== undefined) {
      if (
        draft.signal.aborted ||
        draft.turnId !== undefined ||
        draft.model !== this.modelId ||
        draft.revision !== this.modelRevision
      )
        return Promise.reject(new Error(UI_TEXT.gitDraftFailed))
      draft.turnId = turnId
    }
    const queued: QueuedTurn = {
      resourceClass:
        confirmedRequest !== undefined || scheduleRun !== undefined || this.isSubagent
          ? 'background'
          : 'foreground',
      ...(scheduleRun !== undefined && { scheduleRun }),
      turnId,
      parts,
      displayText,
      userMessageId,
      isGoalWake: false,
      ...(draft !== undefined && { draft }),
      ...(isHookContinuation && { isHookContinuation: true }),
      ...(isReview && { isReview }),
      ...(isPlayback && { isPlayback }),
      ...(confirmedRequest !== undefined && { confirmedRequest }),
      media: this.deps.attachedMedia?.claim(parts),
    }
    // A compaction is a turn too (D26): a message sent during one waits for it.
    if (this.active === undefined && this.compacting === undefined) {
      this.track(this.runTurn(queued), false)
      return Promise.resolve({ turnId, disposition: 'started', userMessageId })
    }
    this.queuedTurns.push(queued)
    return Promise.resolve({ turnId, disposition: 'queued', userMessageId })
  }

  /** A previous summary and its unchanged retained tail need no further model call. */
  private hasCompactableHistory(isSummaryFork = false): boolean {
    // Only a new summary fork overrides the same-session NOOP, never C2's paid guard.
    if (isSummaryFork && this.replay.some((entry) => entry.turnId === COMPACTION_TURN_ID))
      return true
    const entries = this.replay.filter(
      (entry) => entry.turnId !== COMPACTION_TURN_ID && entry.turnId !== PINNED_TURN_ID,
    ).length
    return (
      entries > 0 &&
      (this.transcript.at(-1)?.item.kind !== 'compaction' ||
        entries !== (this.compactionMetadata()?.keptEntries ?? 0))
    )
  }

  private async compactNow(summaryForkSource?: string): Promise<CompactOutcome> {
    this.mediaNoticeSent = false
    // Running like a turn (D26): Stop ends it, and messages sent meanwhile queue.
    const abort = new AbortController()
    this.compacting = abort
    this.status = RUNNING
    this.emit({ type: 'sessionStatus', status: RUNNING })
    try {
      const before = await this.runHooks(
        'PreCompact',
        this.turnIds.at(-1),
        { trigger: 'manual' },
        'manual',
        abort.signal,
      )
      if (before.stopReason !== undefined) {
        return { status: NOOP, reason: before.stopReason }
      }
      const admission =
        summaryForkSource === undefined
          ? undefined
          : await this.deps.admitSummaryFork?.(summaryForkSource, this.modelId, abort.signal)
      if (summaryForkSource !== undefined && admission === undefined)
        throw new Error(UI_TEXT.summaryForkUnavailable)
      const guarded =
        admission === undefined
          ? undefined
          : Object.assign(
              (keyDigest: string | undefined) => {
                admission(keyDigest)
              },
              {
                onRequestStarted: () => {
                  this.didStartSummaryFork = true
                  admission.onRequestStarted?.()
                },
              },
            )
      const outcome = await this.runCompaction(
        abort.signal,
        guarded,
        summaryForkSource !== undefined,
      )
      await this.runHooks(
        'PostCompact',
        this.turnIds.at(-1),
        { trigger: 'manual' },
        'manual',
        abort.signal,
      )
      if (summaryForkSource === undefined && outcome.status === 'accepted') {
        await this.collectStartHooks('compact', abort.signal)
      }
      return outcome
    } catch (error: unknown) {
      if (abort.signal.aborted) {
        return { status: CANCELLED, reason: UI_TEXT.compactionStopped }
      }
      throw error
    } finally {
      this.compacting = undefined
      // Notes that arrived during the summary follow it (M46), and are kept.
      if (this.settleNotes(this.latestTurnId())) {
        this.touch()
      }
      this.status = IDLE
      this.emit({ type: 'sessionStatus', status: IDLE })
      // A rejected compaction still spent tokens. Save after it settles;
      // normal turns wait for every function call's output before saving.
      this.touch()
      this.startNextQueued()
    }
  }

  /** The conversation a paid use is asked in (M58): a child task's is its parent's. */
  private get askingSessionId(): string {
    return this.parentSession?.askingSessionId ?? this.sessionId
  }

  // --- AgentSession ---

  /** A file changed outside the agent (M91 lane E): FileChanged, debounced and capped. */
  private async noteFileChanged(
    relativePath: string,
    reason: 'external-edit' | 'watcher',
  ): Promise<void> {
    const hooks = this.enabledExtensionHooks()
    if (
      hooks.length === 0 ||
      this.isDisposed ||
      !isFileChangedWatched(hooks, relativePath) ||
      isProtectedPath(relativePath) ||
      relativePath.split('/').some((part) => part === '.git' || part === 'node_modules')
    )
      return
    const listedFiles = await this.deps.io.listFiles()
    if (!listedFiles.includes(relativePath)) return
    const verdict = this.fileChangedThrottle.check(relativePath, this.deps.now())
    if (verdict !== 'fire') {
      return
    }
    await this.fireExtensionHooks(
      'FileChanged',
      undefined,
      fileChangedFields(relativePath, reason),
      relativePath,
      undefined,
    )
  }

  private scheduledRequest(run: UnattendedRun): ConfirmedModelRequest {
    const request = this.scheduleConfirmation(run)
    if (request === undefined) throw new Error(UI_TEXT.schedulePaidOff)
    return request
  }

  /** The fire's confirmed request; undefined once its paid authority has lapsed. */
  private scheduleConfirmation(run: UnattendedRun): ConfirmedModelRequest | undefined {
    const paid = run.paid
    if (paid === undefined || !run.allowsPaid('scheduledPrompts')) return undefined
    let hasStarted = false
    return {
      modelId: paid.modelId,
      keyDigest: paid.accountId,
      ...(paid.providerId !== undefined && { providerId: paid.providerId }),
      ...(paid.origin !== undefined && { origin: paid.origin }),
      runKind: 'scheduled',
      isStillAllowed: () =>
        run.isActive() && run.allowsPaid('scheduledPrompts') && this.modelId === paid.modelId,
      onRequestStarted: () => {
        if (hasStarted) {
          return
        }

        hasStarted = true
        this.notifyUsage(() => {
          this.deps.notePaidUse('scheduledPrompts', 1)
        })
      },
    }
  }

  private steerTurn(
    expectedTurnId: string,
    parts: readonly TurnPart[],
    scheduleRun?: UnattendedRun,
    waiter?: SessionToken,
  ): Promise<TurnSubmission> {
    if (this.isDisposed) {
      return Promise.reject(new Error(UI_TEXT.turnStoppedByRestart))
    }
    if (
      this.active?.turnId !== expectedTurnId ||
      this.active.abort.signal.aborted ||
      this.active.isFinalizing === true
    ) {
      return Promise.reject(new SteerRefusedError(TURN_NOT_RUNNING))
    }
    const childRun = this.isSubagent
      ? this.unattendedChildAuthority(this.childTaskGrant)
      : undefined
    if (childRun !== undefined) {
      this.refuseChildTask(childRun)
      return Promise.reject(new ChildTaskRefusedError('consentDeclined'))
    }
    const addedTextBytes = textAttachmentBytes(parts)
    const textBudgetError = textAttachmentBudgetError(
      this.active.acceptedTextAttachmentBytes + addedTextBytes,
    )
    if (textBudgetError !== undefined) {
      return Promise.reject(new SteerRefusedError(textBudgetError.message))
    }
    try {
      if (!this.canQueueSteeredMedia(parts)) {
        return Promise.reject(new SteerRefusedError(UI_TEXT.documentsOverBudget))
      }
    } catch (error) {
      return Promise.reject(
        new SteerRefusedError(error instanceof Error ? error.message : UI_TEXT.documentsOverBudget),
      )
    }
    if (
      scheduleRun !== undefined &&
      (waiter === undefined || this.owner.claim(waiter, scheduleRun, expectedTurnId) === undefined)
    )
      return Promise.reject(new SteerRefusedError(UI_TEXT.scheduleBusy))
    const userMessageId = this.deps.newId()
    this.active.acceptedTextAttachmentBytes += addedTextBytes
    this.active.steered.push({
      parts,
      userMessageId,
      media: this.deps.attachedMedia?.claim(parts),
      ...(scheduleRun !== undefined && { scheduleRun }),
    })
    return Promise.resolve({ turnId: expectedTurnId, disposition: 'steered', userMessageId })
  }

  /** The same-model Judge side request without account admission. */
  private async judgeDirectSend(
    body: CreateResponseBody,
    signal: AbortSignal,
    guard: ResponseAttemptGuard,
  ): Promise<ModelApiSideResponse> {
    const route = guard.billingRoute ?? (await this.attemptBillingRoute(body.model, 'judge'))
    const payer =
      route?.payerCredential ?? payerCredentialSchema.parse(await this.client.currentKeyDigest())
    const admission: ResponseAttemptGuard = Object.assign(
      (actual: string | undefined) => {
        if (actual !== payer) throw new Error('Judge account changed')
        guard(actual)
      },
      {
        ...guard,
        billingRoute: route,
        paidFeature: 'judge' as const,
        reservePaidRequest: guard.reservePaidRequest ?? (() => Promise.resolve(undefined)),
        confirmBillingRoute:
          route === undefined
            ? undefined
            : async () => {
                const current = await this.attemptBillingRoute(body.model, 'judge')
                if (
                  current?.kind !== route.kind ||
                  current.payerCredential !== route.payerCredential
                )
                  throw new Error(UI_TEXT.subscriptionKey.billingChanged)
              },
      },
    )
    let final: ResponseObject | undefined
    // The judge names no retries: one send, then its verdict stands.
    const stream = this.client.streamResponse(body, signal, undefined, noRetryBudget(), admission)
    for await (const event of stream) {
      if (event.type === 'response.completed') final = event.response
    }
    if (final?.status !== 'completed') throw new Error('Judge stream has no completed response')
    return this.judgeSideResponse(final)
  }

  /**
  The same-model Judge side request on the conversation's account: one
  lease owns it from choice to settlement. The lease is chosen and
  reserved in the reservation queue, carries the payer, the payer's 429
  observations, the settlement from whichever terminal event has usage,
  and the send-time prefix key of exactly what is sent. The Judge pays on
  this turn's admitted payer — the live conversation lease first, else the
  admitted choice ignoring a switch queued for the next request — pinned
  so it stops rather than paying on an account nobody chose for it. The
  send is transient: no sticky entry and no persisted selection per send.
  The Judge's own once-per-use admission and consent stay outside the
  conversation lease by design; this lease owns payer identity,
  settlement and release for exactly that admitted use.
  */
  private async judgeLeasedSend(
    requests: AccountRequestPort,
    body: CreateResponseBody,
    signal: AbortSignal,
    guard: ResponseAttemptGuard,
    turnId: string,
  ): Promise<ModelApiSideResponse> {
    // The side request is keyed at send time from exactly what it sends, on
    // the paying lease: the main body's key never crosses to another payer.
    const keyedBody = { ...body, prompt_cache_key: promptCacheKey(body) }
    const price = modelPolicyFor(keyedBody.model).pricing
    if (price.kind !== 'priced') throw new Error(UI_TEXT.execModelUnpriced)
    const inputTokens = estimateInput(requestParts(keyedBody), undefined).inputTokens
    const outputTokens = keyedBody.max_output_tokens
    const reservation = Usd.from(price.card.input)
      .times(inputTokens)
      .add(Usd.from(price.card.output).times(outputTokens))
      .toAmount()
    const payer =
      this.accountLease?.account ??
      requests.currentWithoutNext(this.accountKind(), this.sessionId) ??
      ACCOUNT_DEFAULT_ID
    return await requests.withLease(
      {
        // One lease per paid request: each background batch send owns its
        // payer from choice to settlement, never colliding with the turn.
        owner: `${this.sessionId}:judge:${turnId}:${this.deps.newId()}`,
        budgetOwner: this.budgetOwner().sessionId,
        kind: 'conversation',
        account: payer,
        retryAccount: payer,
        transient: true,
        modelId: keyedBody.model,
        isInteractive: true,
        estimate: {
          costUsd: accountUsd(reservation),
          inputTokens,
          outputTokens,
          requests: 1,
        },
        isCurrent: () => !signal.aborted && !this.isDisposed && !this.isHostClosing(),
        checkSharedCaps: () => {
          this.assertEstimateFits(keyedBody.model, reservation, false)
        },
      },
      new URL(MODEL_API_BASE_URL).origin,
      async (lease, report) => {
        let final: ResponseObject | undefined
        await requests.within(lease, async () => {
          const fence: ResponseAttemptGuard = Object.assign(
            (actual: string | undefined) => {
              if (actual !== lease.keyDigest || !lease.isCurrent())
                throw new Error(UI_TEXT.accounts.invalidAccount)
              // The admission check sees the key this send actually used,
              // never a constant: a payer its own check did not admit refuses.
              guard(actual)
            },
            {
              ...guard,
              beforeRequestStarted: () => {
                lease.beforeSend()
              },
              observe: (observation: ResponseObservation) => {
                if (observation.rateLimited === true) {
                  lease.rateLimit(
                    rateLimitResetAt(observation.headers?.['retry-after'] ?? null, this.deps.now()),
                  )
                }
                guard.observe?.(observation)
              },
            },
          )
          const stream = lease.client.streamResponse(
            keyedBody,
            signal,
            undefined,
            noRetryBudget(),
            fence,
          )
          try {
            for await (const event of stream) {
              if (!isTerminalResponseEvent(event)) continue
              final = event.response
              const counted = event.response.usage
              if (counted == null || !isCountedUsage(counted)) continue
              const priced = modelPricedUsage(counted)
              report(
                counted.provider_cost_usd === undefined
                  ? estimateCostUsd(
                      {
                        inputTokens: priced.inputTokens,
                        outputTokens: priced.outputTokens,
                        cachedTokens: priced.cachedTokens ?? 0,
                      },
                      keyedBody.model,
                    )
                  : Usd.from(counted.provider_cost_usd).toAmount(),
                {
                  inputTokens: counted.input_tokens,
                  outputTokens: counted.output_tokens,
                },
              )
            }
          } finally {
            await stream.return(undefined)
          }
        })
        if (final?.status !== 'completed') throw new Error('Judge stream has no completed response')
        return this.judgeSideResponse(final)
      },
    )
  }

  /** The Judge side answer from its completed terminal response. */
  private judgeSideResponse(final: ResponseObject): ModelApiSideResponse {
    const text = final.output
      .flatMap((item) =>
        item.type === 'message' && 'content' in item
          ? item.content.flatMap((part) =>
              part.type === 'output_text' && 'text' in part ? part.text : [],
            )
          : [],
      )
      .join('')
    const usage = final.usage
    if (usage !== undefined && usage !== null && !isCountedUsage(usage))
      throw new Error('Invalid Judge usage')
    const cached = usage?.input_tokens_details?.cached_tokens
    const reasoning = usage?.output_tokens_details?.reasoning_tokens
    return {
      text,
      inputTokens: usage?.input_tokens,
      outputTokens: usage?.output_tokens,
      ...(usage !== undefined &&
        usage !== null &&
        cached !== undefined &&
        reasoning !== undefined && {
          usage: {
            inputTokens: usage.input_tokens,
            outputTokens: usage.output_tokens,
            cachedTokens: cached,
            reasoningTokens: reasoning,
          },
        }),
    }
  }

  /** Recording adapters use the nominal session, never an arbitrary callback. */
  public async runRecordedTool(
    ...args: Parameters<ModelApiSession['decideAndRun']>
  ): Promise<CallResult> {
    return await this.decideAndRun(...args)
  }

  public async readRecordedRepoMap(
    reader: RecordingScope,
    deps: CodeIntelDeps,
    signal: AbortSignal,
  ): Promise<string | undefined> {
    const { bareName, repoMapSection } = await this.codeIntelligence()
    const root = await deps.io.realPath(deps.workspaceRoot)
    const p = pathModule(deps.platform)
    return await repoMapSection(
      {
        ...deps,
        service: {
          ...deps.service,
          workspaceSymbols: async (name) => {
            const symbols = await deps.service.workspaceSymbols(name)
            for (const symbol of symbols) {
              if (bareName(symbol) !== name || symbol.location.path === undefined) continue
              const canonical = await deps.io.realPath(symbol.location.path)
              if (!isBelow(p.relative(root, canonical), p)) continue
              const captured = reader.sourceFor(canonical)
              if (captured === undefined) reader.unrecordable()
              else reader.read(symbol, JSON.stringify(symbol), captured)
            }
            return symbols
          },
        },
      },
      signal,
    )
  }

  /** A SubagentStop hook's replacement of this child's reply in a turn, if one asked (M91). */
  public hookReplyFor(turnId: string): string | undefined {
    return this.hookReplies.get(turnId)
  }

  /** A proven host-origin write: aliases reread instead of retaining old fingerprints. */
  public noteExternalEdit(file: EditedFile): void {
    if (this.isDisposed) {
      return
    }
    this.seenFiles.clear()
    this.verifyState().ledger.noteEdit(file, [file.relative])
    // FileChanged is observation only and never starts a turn (M91 lane E).
    void this.noteFileChanged(file.relative, 'external-edit').catch(() => {
      // The record names the failed hook, never the failure's text.
      this.deps.log.warn('Model API extension hooks: FileChanged failed')
    })
  }

  /**
  Fire one extension event from this session's snapshot outside any turn
  (M91 lane E): a Best-of-N worktree, an idling teammate, a message about
  to show. Hook context has no turn to join, so only the decision comes
  back; with the opt-in off, in a side chat, or after dispose, the
  dispatch is empty and the operation proceeds as before.
  */
  public async fireExtensionHook(
    event: ExtensionHookEvent,
    fields: Readonly<Record<string, unknown>>,
    matcherValue?: string,
  ): Promise<ExtensionHookDispatch> {
    if (this.isDisposed) {
      return emptyExtensionDispatch()
    }
    return (
      (await this.fireExtensionHooks(
        event,
        undefined,
        event === 'MessageDisplay' && typeof fields['message'] === 'string'
          ? messageDisplayFields(fields['message'])
          : fields,
        matcherValue,
        undefined,
      )) ?? emptyExtensionDispatch()
    )
  }

  /** SessionStart runs when the session opens; context enters its first turn. */
  public async startHooks(): Promise<void> {
    // First-use runtimes a session needs before it can verify tool edits.
    await this.ensureVerify()
    if (this.hookStarted) {
      return
    }
    this.hookStarted = true
    await this.collectStartHooks(this.hookStartSource, undefined)
  }

  /**
  The conversation's limit and running total for paid work outside its
  transcript (a review, a hook model, a best-of-N attempt; D121): checked
  against the same limit and charged to the same total, under the same key.
  */
  public async ownedBudgetScope(route?: BillingRoute): Promise<OwnedSessionBudgetScope> {
    const modelRevision = this.modelRevision
    const paidRoute = route ?? (await this.attemptBillingRoute(this.modelId, 'bestOfN'))
    const resolved = this.modelId.includes('/') ? await this.resolveModel() : this.selectedModel()
    const providerKeyDigest = this.modelId.includes('/')
      ? await resolved.client.currentKeyDigest()
      : undefined
    const goalRevision = this.goalCommandRevision
    const isTrusted = this.deps.isWorkspaceTrusted()
    const owner = this.budgetOwner()
    const source = this.deps.budgetScope
    const accountId =
      source?.accountId ?? owner.conversationAccountId ?? (await this.deps.getAccountId())
    if (accountId === undefined) {
      throw new MissingApiKeyError()
    }
    let expectedKeyDigest: PayerCredential | undefined =
      paidRoute === undefined ? payerCredentialSchema.parse(accountId) : paidRoute.payerCredential
    if (paidRoute === undefined && resolved.ref.includes('/'))
      expectedKeyDigest =
        providerKeyDigest === undefined ? undefined : payerCredentialSchema.parse(providerKeyDigest)
    const scope: OwnedSessionBudgetScope = Object.freeze({
      sessionId: source?.sessionId ?? owner.sessionId,
      accountId,
      capUsd: () => this.currentBudgetCap(),
      spentUsd: () => this.budgetSpent(),
      charge: (costUsd: UsdAmount | undefined) => {
        this.chargeBudget(costUsd)
      },
      isStillAllowed: (keyDigest: string | undefined) =>
        !this.isHostClosing() &&
        !this.isDisposed &&
        !owner.isDisposed &&
        keyDigest === expectedKeyDigest &&
        resolved.isCurrent() &&
        modelRevision === this.modelRevision &&
        goalRevision === this.goalCommandRevision &&
        isTrusted === this.deps.isWorkspaceTrusted() &&
        source?.isStillAllowed(keyDigest) !== false,
    })
    if (!scope.isStillAllowed(expectedKeyDigest)) {
      throw new AbortedError()
    }
    return scope
  }

  /** @internal Host observer failures are diagnostics, with no recursive reporting. */
  public reportListenerFailure(event: AgentEvent): void {
    notify(this.listeners, event, this.deps.log, 'backend.diagnostic')
  }

  public onEvent(listener: SessionEventListener): () => void {
    this.listeners.add(listener)
    for (const request of this.pendingApprovalEvents.values()) {
      notify(
        [listener],
        { ...request, isReplayed: true },
        this.deps.log,
        'modelApi.replay',
        (event) => {
          this.emit(event)
        },
      )
    }
    for (const child of this.children.values()) {
      for (const request of child.session.pendingApprovalEvents.values()) {
        notify(
          [listener],
          { ...request, isReplayed: true },
          this.deps.log,
          'modelApi.replay',
          (event) => {
            this.emit(event)
          },
        )
      }
    }
    return () => {
      this.listeners.delete(listener)
    }
  }

  public get approvalMode(): ApprovalMode {
    return this.permissions.currentMode
  }

  /** The draft uses the accepted user turn; repairs cannot race another turn or model. */
  public get gitDraftOutput(): GitDraftOutputPort {
    let draft: PreparedGitDraft | undefined
    return {
      formats: () => this.deps.sideCallFormats?.(this.modelId),
      prepare: (_kind, attempt, signal) => {
        if (this.active !== undefined || this.compacting !== undefined || this.isDisposed)
          throw new Error(UI_TEXT.gitDraftFailed)
        draft = {
          attempt,
          signal,
          model: this.modelId,
          revision: this.modelRevision,
          turnId: undefined,
        }
      },
      submit: (parts, displayText) =>
        draft === undefined
          ? Promise.reject(new Error(UI_TEXT.gitDraftFailed))
          : this.submitTurn(parts, displayText, false, undefined, false, draft),
      request: async (_kind, attempt, signal) => {
        await unlessStopped(this.settled(), signal)
        const binding = draft
        const check = () => {
          signal.throwIfAborted()
          if (
            binding === undefined ||
            binding.signal.aborted ||
            this.isDisposed ||
            this.active !== undefined ||
            binding.turnId !== this.latestTurnId() ||
            binding.model !== this.modelId ||
            binding.revision !== this.modelRevision
          )
            throw new Error(UI_TEXT.gitDraftFailed)
        }
        check()
        if (this.compacting !== undefined) throw new Error(UI_TEXT.gitDraftFailed)
        const abort = new AbortController()
        this.compacting = abort
        const lifetime = AbortSignal.any([signal, abort.signal])
        const work = (async () => {
          try {
            const result = await this.collectText(
              (resolved) => {
                check()
                const { text: _answerFormat, ...body } = this.body(resolved, false)
                return this.keyed(
                  sideCallBody({ ...body, tools: [] }, attempt, this.deps.forceSideCallTool),
                )
              },
              lifetime,
              check,
            )
            check()
            if (binding?.turnId !== undefined)
              await this.appendHookContexts(binding.turnId, result.contexts)
            if (result.response.output.some((item) => isFunctionCallItem(item)))
              throw new Error(UI_TEXT.gitDraftFailed)
            return result.text
          } finally {
            this.compacting = undefined
            this.touch()
            this.startNextQueued()
          }
        })()
        this.track(work, true)
        return await work
      },
    }
  }

  public async sendScheduledTurn(
    parts: readonly TurnPart[],
    run: UnattendedRun,
    displayText?: string,
  ): Promise<TurnSubmission> {
    await run.checkParts(parts)
    await this.prepareScheduleLedger()
    // Its turn runs as background work, as a queued scheduled turn does (M107).
    return await inResourceClass(
      'background',
      async () =>
        await this.submitTurn(
          run.parts(parts),
          displayText,
          false,
          () => this.scheduledRequest(run),
          false,
          undefined,
          run,
        ),
    )
  }

  public getScheduledRun(turnId?: string): UnattendedRun | undefined {
    return this.owner.run(turnId)
  }

  public async steerScheduledTurn(
    expectedTurnId: string,
    parts: readonly TurnPart[],
    run: UnattendedRun,
  ): Promise<TurnSubmission> {
    const waiter = this.owner.token()
    await run.checkParts(parts)
    await this.prepareScheduleLedger()
    this.scheduledRequest(run)
    if (
      this.active?.turnId !== expectedTurnId ||
      this.active.abort.signal.aborted ||
      this.active.isFinalizing === true
    )
      throw new SteerRefusedError(TURN_NOT_RUNNING)
    if (this.owner.run() !== undefined) return await this.sendScheduledTurn(parts, run)
    if (!this.providerTurns.has(expectedTurnId)) throw new SteerRefusedError(UI_TEXT.scheduleBusy)
    return await this.steerTurn(expectedTurnId, run.parts(parts), run, waiter)
  }

  public sendTurn(
    parts: readonly TurnPart[],
    displayText?: string,
    requestFor?: (turnId: string) => ConfirmedModelRequest,
  ): Promise<TurnSubmission> {
    return this.submitTurn(parts, displayText, false, requestFor)
  }

  /** Task adapters bind their existing allowance without adding a second cap. */
  public setModelCallAllowance(remaining: (() => number) | undefined): void {
    this.modelCallAllowance = remaining
  }

  /**
  A `/review` the user asked for (M70, PLAN.md D49): a turn of this
  conversation, run as the Reviewer with its own prompt and only the tools
  that read. It is part of the user's own turn, so it asks for no payment.
  */
  public review(parts: readonly TurnPart[], displayText: string): Promise<TurnSubmission> {
    return this.submitTurn(parts, displayText, true)
  }

  /**
  A `/playback` the user asked for (D203): a turn of this conversation
  that answers from working memory only, with no tools at all. Every
  tool call is refused in code, answered to the model. It is part of the
  user's own turn, so it asks for no payment. A headless output schema
  is refused here, before dispatch: a schema-compliant JSON reply cannot
  open with the playback's verbatim marker line, so the combination is
  rejected rather than sent half-held under either constraint.
  */
  public playback(parts: readonly TurnPart[], displayText: string): Promise<TurnSubmission> {
    return this.outputFormat === undefined
      ? this.submitTurn(parts, displayText, false, undefined, false, undefined, undefined, true)
      : Promise.reject(new Error(UI_TEXT.playbackOutputSchemaRefused))
  }

  /**
  Input for the running turn. Each refusal takes nothing (a
  `SteerRefusedError`), so the conversation may send it as a new turn.
  */
  public steer(expectedTurnId: string, parts: readonly TurnPart[]): Promise<TurnSubmission> {
    return this.steerTurn(expectedTurnId, parts)
  }

  /**
  Take a message back before a request reads it (M87, PLAN.md D66). A
  queued turn leaves the queue and ends withdrawn, as Muse Code's
  `turn/unqueued` does; a steer leaves the running turn's steered input
  with no event, as the running turn goes on. Both happen synchronously,
  so a message the queue already started or `drainSteered` already put in
  a request is too late. The images come back from the message's parts.
  */
  public withdrawQueued(ref: QueuedMessageRef): Promise<WithdrawOutcome> {
    const parts =
      ref.disposition === STEERED_DISPOSITION ? this.takeSteer(ref) : this.takeQueued(ref)
    return Promise.resolve(
      parts === undefined
        ? { status: 'tooLate' }
        : {
            status: 'withdrawn',
            images: parts.filter(isImagePart).map((part) => sentImageOf(part)),
          },
    )
  }

  /**
  Stop: the running turn or compaction is aborted, and each queued message
  is ended with a reason instead of vanishing (D26).
  */
  public cancel(): Promise<void> {
    this.resourceAdmissionStop.abort()
    this.resourceAdmissionStop = new AbortController()
    this.deps.judge?.discardSession(this.sessionId)
    for (const dropped of this.queuedTurns.splice(0)) {
      dropped.media?.release()
      this.emit({
        type: 'turnWithdrawn',
        turnId: dropped.turnId,
        reason: UI_TEXT.queuedTurnDropped,
      })
    }
    const hasRunning =
      (this.active !== undefined && this.active.isFinalizing !== true) ||
      this.compacting !== undefined
    if (hasRunning) {
      // Pause the goal Stop targeted now. A replacement accepted while an
      // aborted turn unwinds must remain active and get its own wake.
      this.pauseGoalAfterStop()
    }
    const pendingRun =
      this.active?.scheduleRun === undefined ? this.owner.run(this.active?.turnId) : undefined
    const released = pendingRun === undefined ? undefined : this.owner.withdraw(pendingRun)
    if (released !== undefined) this.owner.modeApplied(released, true)
    this.active?.abort.abort()
    if (this.compacting !== undefined) {
      this.compacting.abort()
    }
    // Muse Code's Interrupt fires on a cancelled running turn or compaction,
    // never on an idle close (M91, docs/certification/m91.md). Disposal and
    // host close reach it through here.
    if (hasRunning) {
      this.fireInterrupt()
    }
    return Promise.resolve()
  }

  /**
  Switch the model (M91 lane E): a PreModelSwitch hook can refuse, with a
  visible reason, and then the session stays on its model; a switch runs
  PostModelSwitch as observation. Model ids only, never prompts or keys.
  */
  public async setModel(modelId: string): Promise<void> {
    const oldModel = this.modelId
    const turnId = this.active?.turnId
    const pre = await this.fireExtensionHooks(
      'PreModelSwitch',
      turnId,
      modelSwitchFields({ oldModel, newModel: modelId }),
      undefined,
      undefined,
    )
    if (pre?.refusedReason !== undefined) {
      this.emit({
        type: 'backendNotice',
        level: 'warning',
        text: fill(UI_TEXT.hookRefusedModelSwitch, { model: oldModel, reason: pre.refusedReason }),
      })
      return
    }
    this.deps.judge?.discardSession(this.sessionId)
    if (this.modelId !== modelId) {
      // Economic debt uses the selected tariff's units; paid ledger liability remains owned by D78.
      this.autoCompact.failed()
      this.autoCompact.newUserTask()
      // Fast is the conversation's switch for one model: it never rides to
      // another, so a switch back finds it off, as the panel shows it.
      this.serviceTier = undefined
    }
    this.modelId = modelId
    this.modelRevision += 1
    const revision = this.modelRevision
    try {
      if (modelId.includes('/')) await this.resolveModel(modelId)
    } catch (error: unknown) {
      // A refused switch (F83's unconfirmed tool calling, an unknown ref)
      // leaves the session on the model it had: the caller keeps showing
      // that model, and the next turn must not run on the refused one.
      if (this.modelRevision === revision) this.modelId = oldModel
      throw error
    }
    if (revision !== this.modelRevision) throw new AbortedError()
    this.modelId = modelId
    // Another model may count the same request differently (M82).
    this.budgetBase = undefined
    this.emit({ type: 'modelChanged', modelId })
    this.touch()
    await this.fireExtensionHooks(
      'PostModelSwitch',
      turnId,
      modelSwitchFields({ oldModel, newModel: modelId }),
      undefined,
      undefined,
    )
  }

  public setOutputCap(cap: number): Promise<void> {
    if (!Number.isSafeInteger(cap) || cap < 1)
      return Promise.reject(new RangeError('invalid output.maxTokens'))
    // A cap the model cannot serve is refused, never silently clamped: the
    // policy ceiling would clamp it, so a clamped value refuses instead.
    if (outputLimitFor(this.modelPolicy(), cap) !== cap)
      return Promise.reject(
        new RangeError(settingUnsupported(this.modelId, 'outputCap', String(cap))),
      )
    this.explicitOutputCaps.set(this.modelId, cap)
    return Promise.resolve()
  }

  /** What a resumed conversation holds, so attach keeps it instead of the default. */
  public get currentEffort(): string {
    return this.effort
  }

  public setReasoningEffort(reasoningEffort: string): Promise<void> {
    if (reasoningEffort === '') {
      return Promise.reject(new Error('reasoning effort must not be empty'))
    }
    // An effort the model does not serve is refused, never silently remapped
    // to none at request time. Switching thinking off ('none') and models
    // with unknown tiers still pass.
    const levels = this.modelPolicy().reasoning.effortLevels
    if (
      reasoningEffort !== THINKING_OFF_EFFORT &&
      levels.state === 'yes' &&
      !levels.value.includes(reasoningEffort)
    ) {
      return Promise.reject(new Error(settingUnsupported(this.modelId, 'effort', reasoningEffort)))
    }
    this.effort = reasoningEffort
    this.touch()
    return Promise.resolve()
  }

  /** The conversation's Fast tier (off by default); rides on plan turns only. */
  public setServiceTier(serviceTier: string | undefined): Promise<void> {
    this.serviceTier = serviceTier === '' ? undefined : serviceTier
    this.touch()
    return Promise.resolve()
  }

  public setApprovalMode(mode: string): Promise<void> {
    if (mode === 'allowAll' && isPositivelyHardwareWorkspace(this.hardwareGuard.current()))
      return Promise.reject(new Error(UI_TEXT.hardwareBypassNotice))
    if (this.owner.run() !== undefined) return Promise.reject(new Error(UI_TEXT.scheduleBusy))
    if (mode !== 'denyUnmatched' && this.isSideChat) {
      return Promise.reject(new Error(UI_TEXT.sideChatPlanOnly))
    }
    const approvalMode = APPROVAL_MODES.find((known) => known === mode)
    if (approvalMode === undefined) {
      return Promise.reject(new Error(`unknown approval mode ${mode}`))
    }
    const effect = this.owner.modeEffect(this.owner.token(), approvalMode)
    if (effect === undefined) return Promise.reject(new Error(UI_TEXT.scheduleBusy))
    this.owner.modeApplied(effect, true)
    this.deps.judge?.discardSession(this.sessionId)
    // A custom agent's ceiling survives a session mode switch (M76 review):
    // the child re-narrows instead of running wider than its definition.
    this.permissions.setMode(
      this.agent?.approvalMode === undefined
        ? approvalMode
        : narrowApprovalMode(approvalMode, this.agent.approvalMode),
    )
    for (const child of this.children.values()) {
      void child.session.setApprovalMode(mode)
    }
    this.touch()
    return Promise.resolve()
  }

  /** C2 calls the core while its active turn holds the replay at a settled boundary. */
  public compactContext(
    signal: AbortSignal,
    extraAdmission?: CompactionAttemptGuard,
  ): Promise<CompactOutcome> {
    return this.runCompaction(signal, extraAdmission)
  }

  public async compact(summaryForkSource?: string): Promise<CompactOutcome> {
    if (!this.hasCompactableHistory(summaryForkSource !== undefined)) {
      return { status: NOOP, reason: NO_COMPACTABLE_HISTORY }
    }
    if (this.active !== undefined || this.compacting !== undefined) {
      throw new Error(TURN_RUNNING)
    }
    // What /compact reports: the turns and replay entries it folded away.
    const size = (): { turns: number; entries: number } => ({
      turns: new Set(
        this.replay
          .filter((entry) => entry.turnId !== COMPACTION_TURN_ID && entry.turnId !== PINNED_TURN_ID)
          .map((entry) => entry.turnId),
      ).size,
      entries: this.replay.length,
    })
    const before = size()
    const compacting = this.compactNow(summaryForkSource)
    this.track(compacting, true)
    const outcome = await compacting
    if (outcome.status !== ACCEPTED) return outcome
    const after = size()
    return {
      ...outcome,
      turns: before.turns - after.turns,
      beforeEntries: before.entries,
      afterEntries: after.entries,
    }
  }

  /** Resolves after turns, compactions, Interrupt work and children's work end. */
  public async settled(): Promise<void> {
    while (this.unsettled.size > 0) {
      await Promise.all(this.unsettled.values())
    }
    await Promise.all(
      Array.from(this.children.values(), async (child) => {
        await child.session.settled()
      }),
    )
  }

  public decideApproval(decision: ApprovalDecision): Promise<void> {
    const pending = this.pendingApprovals.get(decision.approvalId)
    if (pending === undefined) {
      for (const child of this.children.values()) {
        if (child.session.pendingApprovals.has(decision.approvalId)) {
          return child.session.decideApproval(decision)
        }
      }
      return Promise.reject(new Error(`approval ${decision.approvalId} is not pending`))
    }
    if (!isKnownChoice(decision.choiceId)) {
      return Promise.reject(new Error(`unknown choice ${decision.choiceId}`))
    }
    this.judgeCardFences.get(decision.approvalId)?.discard()
    this.judgeCardFences.delete(decision.approvalId)
    pending.resolve(decision)
    return Promise.resolve()
  }

  /** A submitted card answers every question; none at all is a Cancel (M16). */
  public answerQuestions(userInputId: string, answers: readonly QuestionAnswer[]): Promise<void> {
    return this.settleQuestion(
      userInputId,
      answers.length === 0 ? { kind: 'cancelled' } : { kind: 'answered', answers: [...answers] },
    )
  }

  /** Resolve only this question with the internal deferral output; approvals never enter here. */
  public deferQuestions(userInputId: string): Promise<void> {
    return this.settleQuestion(userInputId, { kind: 'deferred', userInputId })
  }

  /** Decline the prompt (M16): the tool resolves with no answers and tells the model so. */
  public cancelQuestions(userInputId: string): Promise<void> {
    return this.settleQuestion(userInputId, { kind: 'cancelled' })
  }

  /**
  Settles an elicitation form (M91 lane M): accept with validated values,
  or decline or cancel. An answer outside the requested schema is refused,
  and the form stays open; answering a settled form reports it as gone.
  */
  public settleElicitation(elicitationId: string, reply: ElicitationReply): Promise<void> {
    if (!this.pendingElicitations.has(elicitationId)) {
      for (const child of this.children.values()) {
        if (child.session.pendingElicitations.has(elicitationId)) {
          return child.session.settleElicitation(elicitationId, reply)
        }
      }
    }
    return this.settleElicitationForm(elicitationId, reply)
  }

  /** Explain instead of choosing (M46): the tool returns the text, as Muse Code's clarify does. */
  public clarifyQuestions(userInputId: string, text: string): Promise<void> {
    const trimmed = text.trim()
    return trimmed === '' || trimmed.length > CLARIFICATION_MAX_CHARS
      ? Promise.reject(
          new Error(`an explanation is 1 to ${String(CLARIFICATION_MAX_CHARS)} characters`),
        )
      : this.settleQuestion(userInputId, { kind: 'clarified', text: trimmed })
  }

  /** The running shell call `taskId` goes on in the background (M46). */
  public moveToBackground(taskId: string): Promise<void> {
    const move = this.foregroundShells.get(taskId)
    if (move === undefined) {
      return Promise.reject(new Error(UI_TEXT.taskNotRunning))
    }
    move()
    return Promise.resolve()
  }

  /** Stops a background command, or the user's own `!` command, by its row (M46). */
  public stopTask(taskId: string): Promise<void> {
    const stop = this.backgroundShells.get(taskId) ?? this.userShells.get(taskId)
    if (stop === undefined) {
      return Promise.reject(new Error(UI_TEXT.taskNotRunning))
    }
    stop.abort()
    return Promise.resolve()
  }

  /** Every background command, as Muse Code's `task/stopAll`; the user's own run on (M46). */
  public stopAllTasks(): Promise<void> {
    for (const stop of this.backgroundShells.values()) {
      stop.abort()
    }
    return Promise.resolve()
  }

  /**
  The user's `!` command (M46): refused in Restricted Mode like the shell
  tool (PLAN.md D13); otherwise it runs at once, outside any turn, through
  the shell tool's runner.
  */
  public runUserShell(command: string): Promise<void> {
    if (!this.deps.isWorkspaceTrusted()) {
      return Promise.reject(new Error(UI_TEXT.userShellRestricted))
    }
    const started: ItemSnapshot = {
      itemId: this.deps.newId(),
      kind: USER_SHELL_ITEM_KIND,
      status: IN_PROGRESS,
      commandText: command,
    }
    const stop = new AbortController()
    this.userShells.set(started.itemId, stop)
    this.noteBackgroundStarted()
    this.noteProcessRan()
    this.recordTranscript(this.latestTurnId(), started)
    this.touch()
    this.emit({ type: 'itemStarted', item: started })
    void this.runUserShellCommand(started, command, stop)
    return Promise.resolve()
  }

  /** Owner controls for Model API children (M48, PLAN.md D45). */
  public async controlSubagent(subagentId: string, action: SubagentAction): Promise<void> {
    const child = this.childById(subagentId)
    if (child === undefined) {
      throw new Error(`unknown subagent ${subagentId}`)
    }
    if (action === 'continue' || action === 'retry') {
      const isPlan = () => this.permissions.currentMode === 'denyUnmatched'
      const refusal = recoveryRefusal(
        {
          status: child.terminal ?? IN_PROGRESS,
          controlStatus: child.state,
          evidence: child.evidence,
        },
        action,
        this.deps.now(),
      )
      if (refusal !== undefined) throw new Error(refusal)
      if (isPlan()) throw new Error(UI_TEXT.subagentPlanMode)
      const receipt = child.evidence.attempts?.at(-1)?.receipt
      if (receipt === undefined) throw new Error(UI_TEXT.agentContinueUnavailable)
      const revision = child.revision
      const task = continuationNote(receipt, child.objective, MODEL_API_MODEL_TEXT.subagentResume)
      const grant = await this.confirmOwnerChildTask(child, task)
      if (isPlan()) throw new Error(UI_TEXT.subagentPlanMode)
      if (
        this.isDisposed ||
        child.revision !== revision ||
        child.session.activeTurnId !== undefined
      )
        throw new Error(UI_TEXT.agentContinueUnavailable)
      this.installChildGrant(child, grant)
      child.pendingMessages.push(task)
      child.state = 'queued'
      this.updateChild(child)
      this.startQueuedChildren()
      return
    }
    switch (action) {
      case 'readResult': {
        if (child.state !== 'result_ready') {
          throw new Error('subagent result is not ready')
        }
        child.state = 'closed'

        break
      }
      case 'reopen':
      case 'resume': {
        if (child.state !== 'closed' && child.state !== 'interrupted') {
          throw new Error('subagent cannot resume from this state')
        }
        const stateBeforeConsent = child.state
        const revisionBeforeConsent = child.revision
        const taskBeforeConsent = this.queuedChildTask(child, [
          ...child.pendingMessages,
          MODEL_API_MODEL_TEXT.subagentResume,
        ])
        const grant = await this.confirmOwnerChildTask(child, taskBeforeConsent)
        if (
          this.isDisposed ||
          child.state !== stateBeforeConsent ||
          child.revision !== revisionBeforeConsent ||
          this.queuedChildTask(child, [
            ...child.pendingMessages,
            MODEL_API_MODEL_TEXT.subagentResume,
          ]) !== taskBeforeConsent
        ) {
          throw new Error(UI_TEXT.subagentConsentDeclined)
        }
        this.installChildGrant(child, grant)
        child.pendingMessages.push(MODEL_API_MODEL_TEXT.subagentResume)
        child.state = 'queued'
        this.startQueuedChildren()

        break
      }
      case 'interrupt': {
        if (child.state !== 'running') {
          throw new Error('subagent is not running')
        }
        child.state = 'interrupted'
        child.resourceStop?.abort()
        await child.session.cancel()

        break
      }
      default: {
        child.revision += 1
        if (action === 'stop') {
          child.terminal ??= CANCELLED
        }
        child.pendingMessages.length = 0
        child.followupAfterStop = undefined
        child.nextTaskGrant = undefined
        child.session.childTaskGrant = undefined
        child.state = 'closed'
        child.resourceStop?.abort()
        await child.session.cancel()
        this.startQueuedChildren()
      }
    }
    this.updateChild(child)
  }

  public async messageSubagent(
    subagentId: string,
    body: string,
    isFollowup: boolean,
  ): Promise<void> {
    const child = this.childById(subagentId)
    if (child === undefined || child.state === 'closed') {
      throw new Error(`subagent ${subagentId} is unavailable`)
    }
    if (body.trim() === '') {
      throw new Error('subagent message is empty')
    }
    if (isFollowup && child.state === 'running') {
      throw new Error('subagent is still running')
    }
    if (!isFollowup && child.state === 'running') {
      const turnId = child.session.activeTurnId
      if (turnId === undefined) {
        throw new Error('subagent turn is settling; retry the message')
      }
      await child.session.steer(turnId, [{ type: 'text', text: body }])
    } else {
      if (child.state !== 'queued') {
        const stateBeforeConsent = child.state
        const revisionBeforeConsent = child.revision
        const taskBeforeConsent = this.queuedChildTask(child, [...child.pendingMessages, body])
        const grant = await this.confirmOwnerChildTask(child, taskBeforeConsent)
        if (
          this.isDisposed ||
          child.state !== stateBeforeConsent ||
          child.revision !== revisionBeforeConsent ||
          this.queuedChildTask(child, [...child.pendingMessages, body]) !== taskBeforeConsent
        ) {
          throw new Error(UI_TEXT.subagentConsentDeclined)
        }
        this.installChildGrant(child, grant)
      }
      child.pendingMessages.push(body)
      child.state = 'queued'
      this.startQueuedChildren()
    }
    this.updateChild(child)
  }

  /**
  The user's goal verbs (M45, PLAN.md D38), with MSP's rules and
  refusals: a set, edit or resume that leaves the goal active wakes a
  turn when nothing runs, as `goal/*` does; nothing else starts one.
  */
  public async controlGoal(command: GoalCommand): Promise<GoalCommandOutcome> {
    // The rules load first (dist/modelApiToolRun.js): the checks, the
    // goal's write and the wake then run with no wait between.
    const { applyGoalCommand, goalObjectiveProblem } = await this.toolRun()
    const problem = goalObjectiveProblem(
      command,
      contextModelFor(this.deps, this.modelId)?.contextTokens,
    )
    if (problem !== undefined) {
      throw new Error(
        `goal/${command.verb}: ${problem === 'empty' ? UI_TEXT.goalObjectiveMissing : UI_TEXT.goalObjectiveTooLarge}`,
      )
    }
    const applied = applyGoalCommand(this.goal, command, this.goalContext())
    if (typeof applied === 'string') {
      throw new GoalRefusedError(
        applied,
        `goal/${command.verb} rejected: ${GOAL_REFUSAL_REASONS[applied]}`,
      )
    }
    this.replaceGoal(applied.goal)
    this.goalCommandRevision += 1
    if (command.verb === 'set' || command.verb === 'resume') {
      this.goalSteps = 0
    }
    this.touch()
    return { turnId: this.wakeFor(command) }
  }

  public readOutput(request: OutputPageRequest): Promise<OutputPage> {
    const content = this.outputs.get(request.outputRef)
    return content === undefined
      ? Promise.reject(new Error(`unknown output ${request.outputRef}`))
      : modelOutputPage(content, request)
  }

  public async listSkills(): Promise<readonly SkillSummary[]> {
    await this.context.load()
    return this.context
      .sections()
      .skills.filter((skill) => skill.isUserInvocable)
      .map((skill) => ({
        selector: skill.id,
        displayName: skill.name,
        description: skill.description,
        argumentHint: skill.argumentHint,
      }))
  }

  /** Re-reads the skill roots after their files changed; `skillsChanged` when the catalogue did. */
  public async refreshSkills(): Promise<void> {
    if (await this.context.refreshSkills()) {
      this.emit({ type: 'skillsChanged' })
    }
  }

  public rename(name: string): Promise<string | undefined> {
    this.name = name
    this.emit({ type: 'sessionNamed', name })
    this.touch()
    return Promise.resolve(name)
  }

  /**
  The todo list set from outside a turn (M79): a plan's steps before the
  turn that implements it. Refused while a turn or a compaction holds the
  session, where `todo_write` may be replacing the list.
  */
  /**
  Capture one user turn's stated side constraints (RLF-PINNED):
  deterministic and additive, so the turn's own words stay the record
  until a compaction re-sends them after its summary.
  */
  public noteUserConstraints(text: string): void {
    if (!this.isConstraintPinningOn() || this.isSubagent) return
    const found = extractPinnedConstraints(text)
    if (found.length === 0) return
    const merged = mergePinnedConstraints(this.pinnedConstraints, found)
    if (merged.length === this.pinnedConstraints.length) return
    this.pinnedConstraints = merged
    this.refreshPinnedReplayEntry()
    this.updateCompactionCard()
    this.touch()
  }

  /** What is pinned, verbatim and in stated order (RLF-PINNED). */
  public pinnedConstraintList(): readonly string[] {
    return [...this.pinnedConstraints]
  }

  /**
  Remove one pin (RLF-PINNED): the block the model next reads and the
  compaction card change together. False when the text is not pinned.
  */
  public unpinConstraint(text: string): boolean {
    const kept = this.pinnedConstraints.filter((pin) => pin !== text)
    if (kept.length === this.pinnedConstraints.length) return false
    this.pinnedConstraints = kept
    this.refreshPinnedReplayEntry()
    this.updateCompactionCard()
    this.touch()
    return true
  }

  public setTodos(items: readonly TodoItem[]): void {
    if (this.active !== undefined || this.compacting !== undefined) {
      throw new Error(UI_TEXT.planWaitForTurn)
    }
    this.todos = [...items]
    this.autoCompact.noteTodos(this.todos)
    this.emit({ type: 'todoChanged', items: [...this.todos] })
    this.touch()
  }

  /** The exact user card's pictures, or unavailable without a durable replay link. */
  public sentImages(turnId: string, itemId: string): readonly SentImage[] | undefined {
    const card = this.transcript.find(
      (entry) =>
        entry.turnId === turnId &&
        entry.item.kind === 'userMessage' &&
        entry.item.itemId === itemId,
    )
    if (card === undefined) {
      return undefined
    }
    const entry = this.replay.find(
      (candidate) =>
        candidate.turnId === turnId &&
        candidate.userMessageId === itemId &&
        candidate.item.type === 'message' &&
        candidate.item.role === 'user',
    )
    if (entry?.item.type !== 'message') {
      return undefined
    }
    return entry.item.content.flatMap((part) => {
      if (this.media?.isUploaded(part) === true) return []
      // A provider-held reference has no bytes to put back in the composer.
      const parsed =
        part.type === 'input_image' && 'image_url' in part ? DATA_URL.exec(part.image_url) : null
      const [, mediaType, base64Data] = parsed ?? []
      return mediaType === undefined || base64Data === undefined ? [] : { mediaType, base64Data }
    })
  }

  /** One more surface holds this session (a second panel resumed it, PLAN.md D25). */
  public retain(): void {
    this.holders += 1
  }

  /** Orderly host shutdown; SessionEnd is observation only (M51). */
  public async endHooks(signal: AbortSignal): Promise<void> {
    if (this.hookEnded || !this.hookStarted) {
      return
    }
    this.hookEnded = true
    await this.runHooks('SessionEnd', undefined, { reason: 'shutdown' }, 'shutdown', signal)
  }

  /** Releases a surface's hold; the last one stops the turn and forgets the session. */
  public dispose(): void {
    if (this.isDisposed) {
      return
    }
    this.holders -= 1
    if (this.holders > 0) {
      return
    }
    this.isDisposed = true
    this.resourceAdmissionStop.abort()
    this.scheduledResource?.lease?.complete(true)
    this.scheduledResource = undefined
    if (this.shellSidecarFile !== undefined) {
      // The session's side file goes with it; a tracked call still running
      // reads back "no report" and keeps the previous directory.
      const sideFile = this.shellSidecarFile
      this.shellSidecarFile = undefined
      void removeShellSidecar(sideFile).catch(() => {
        // Best effort: the operating system cleans its own temp dir.
      })
    }
    // D107 §9.3: the session's B1 runner and its scratch go with it. A
    // runner opens only through the hold's loaded bundle, so it is there.
    const b1 = this.b1RunnerTask
    if (b1 !== undefined) {
      this.b1RunnerTask = undefined
      void (async () => {
        const hold = await this.b1Hold()
        await hold.closeInspectSession(await b1)
      })().catch(() => {
        this.deps.log.warn(
          'B1 runner teardown failed; the operating system cleans its own temp dir',
        )
      })
    }
    this.hardwareGuard.dispose()
    // The ledger registers on its first load; a session that never verified
    // has nothing to remove.
    if (this.verifyLoaded !== undefined) this.workspaceEdits.delete(this.verifyLoaded.ledger)
    void this.scheduleRuntime?.then((runtime) => {
      runtime.dispose()
    })
    // Steering still waiting goes with the session, its media released,
    // never promoted into a turn that would upload it (RVMEDIAV3 2).
    const { active } = this
    if (active !== undefined)
      for (const steer of active.steered.splice(0)) this.dropSteer(active, steer)
    void this.cancel()
    // Let this close's Interrupt enter before aborting its owned queue and
    // processes. The handlers are tracked, so host close waits for cleanup.
    queueMicrotask(() => {
      this.interruptLifetime.abort()
    })
    // Nothing is left running unwatched (M46): the background commands and
    // the user's own go with the session.
    for (const stop of [...this.backgroundShells.values(), ...this.userShells.values()]) {
      stop.abort()
    }
    for (const child of this.children.values()) {
      child.resourceStop?.abort()
      child.resourceLease?.complete(true)
      child.session.disposeAll()
    }
    // Plugin children still running for an imported hook end with it (M91b).
    void this.foreignAdapter?.then((adapter) => {
      adapter?.dispose?.()
    })
    this.listeners.clear()
    notify([this.onDispose], undefined, this.deps.log, 'modelApi.disposed', (event) => {
      this.emit(event)
    })
  }

  /** The host is closing: the session goes whoever still holds it. */
  public disposeAll(): void {
    this.holders = 1
    this.dispose()
  }

  // --- host-side views ---

  /** The turn running now, for a surface that loads this session mid-turn (D26). */
  public get activeTurnId(): string | undefined {
    return this.active?.turnId
  }

  /** The conversation's limit and running total once it has sent a request (D208). */
  public usageBudget(): UsageBudgetRead | undefined {
    if (this.isSubagent || this.conversationAccountId === undefined) return
    const capUsd = this.currentBudgetCap()
    return {
      exact: {
        capUsd,
        spentUsd: this.budgetSpentUsd,
        uncertainUsd: Usd.from(0).toAmount(),
        hasUnknownCost: this.hasUnknownBudgetCost,
      },
      budget: {
        id: this.sessionId,
        kind: 'conversation',
        capUsd: Usd.from(capUsd).toAmount(),
        spentUsd: this.budgetSpentUsd,
        // Calls that went out and reported no usage: the provider may
        // still bill them, so the remaining allowance is not fully
        // accounted. Admission still counts reported costs only.
        ...(this.unknownChargeCalls > 0 && { unknownChargeCalls: this.unknownChargeCalls }),
        stopped:
          isPositiveUsd(capUsd) && Usd.from(this.budgetSpentUsd).compare(Usd.from(capUsd)) >= 0,
      },
    }
  }

  public record(): SessionRecord {
    return {
      sessionId: this.sessionId,
      ...(this.isSideChat && { sideChat: true }),
      ...(this.name !== undefined && { name: this.name }),
      ...(this.firstPrompt !== undefined && {
        title: this.firstPrompt,
        firstUserPrompt: this.firstPrompt,
      }),
      createdAt: this.createdAt,
      updatedAt: this.lastActivityAt,
      lastActivityAt: this.lastActivityAt,
      status: this.status,
      turnCount: this.turnCount,
      forkedFrom: this.forkedFrom === undefined ? null : { sessionId: this.forkedFrom },
      workspaceRoot: this.deps.sessionWorkspaceRoot ?? this.deps.workspaceRoot,
      ...(this.imported && { imported: true }),
    }
  }

  public history(): SessionHistoryOutcome {
    return {
      mode: 'inline',
      sideChat: this.isSideChat,
      items: this.transcript.map((entry) => entry.item),
      name: this.name,
      todos: [...this.todos],
      goal: this.goal === undefined ? null : toSessionGoal(this.goal),
    }
  }

  /** Everything a window needs to bring this session back (D14). */
  public snapshot(): StoredSession {
    const replay = this.media?.snapshot(this.replay) ?? [...this.replay]
    const mediaRefs = this.media?.references(this.replay) ?? []
    const mapped = new Set(mediaRefs.map((file) => `${file.provider}:${file.sha256}`))
    this.restoredFileRefs = this.restoredFileRefs.filter(
      (file) => !mapped.has(`${file.provider}:${file.sha256}`),
    )
    const fileRefs = [...this.restoredFileRefs, ...mediaRefs]
    // The running total as the calls reported it; nothing held is ever counted (D208).
    const budgetSpentUsd = this.budgetSpentUsd
    const packedTokensAvoided = this.packing?.savings() ?? this.restoredPackedTokens
    const replayOutputIds = new Set(
      this.replay.flatMap(({ item }) => (item.type === 'function_call_output' ? item.call_id : [])),
    )
    const packedCallIds = (this.packing?.packedCallIds() ?? this.restoredPackedCallIds)?.filter(
      (id) => replayOutputIds.has(id),
    )
    return {
      version: STORED_SESSION_VERSION,
      sessionId: this.sessionId,
      ...(this.isSideChat && { sideChat: true }),
      ...(this.imported && { imported: true }),
      workspaceRoot: this.deps.sessionWorkspaceRoot ?? this.deps.workspaceRoot,
      modelId: this.modelId,
      approvalMode: this.permissions.currentMode,
      effort: this.effort,
      // The session's explicit caps, with their model identity, so a resume
      // or fork keeps them instead of falling back to the default.
      ...(this.explicitOutputCaps.size > 0 && {
        outputCaps: Object.fromEntries(this.explicitOutputCaps),
      }),
      // A custom agent's narrowed run, so a resume or fork keeps it (M76
      // review). Optional fields stay absent, never undefined.
      ...(this.agent !== undefined && {
        agent: {
          id: this.agent.id,
          source: this.agent.source,
          prompt: this.agent.prompt,
          ...(this.agent.toolAllowlist !== undefined && {
            toolAllowlist: [...this.agent.toolAllowlist],
          }),
          effort: this.agent.effort,
          ...(this.agent.approvalMode !== undefined && {
            approvalMode: this.agent.approvalMode,
          }),
          ...(this.agent.permissionMode !== undefined && {
            permissionMode: this.agent.permissionMode,
          }),
        },
      }),
      ...(this.name !== undefined && { name: this.name }),
      createdAt: this.createdAt,
      promptDate: this.promptDate,
      lastActivityAt: this.lastActivityAt,
      turnIds: [...this.turnIds],
      ...(this.compactedThroughTurnId !== undefined && {
        compactedThroughTurnId: this.compactedThroughTurnId,
      }),
      ...(this.forkedFrom !== undefined && { forkedFrom: this.forkedFrom }),
      ...(this.firstPrompt !== undefined && { firstPrompt: this.firstPrompt }),
      todos: [...this.todos],
      ...(this.goal !== undefined && { goal: this.goal }),
      replay,
      ...(fileRefs.length > 0 && { fileRefs }),
      transcript: [...this.transcript],
      outputs: Object.fromEntries(this.outputs),
      usage: { ...this.usage },
      ...((isPositiveUsd(budgetSpentUsd) || this.hasSubscriptionUsage) && { budgetSpentUsd }),
      // New snapshots never count held money (D208): the total is settled
      // spend only, so a resume adopts it whole.
      spendSettledOnly: true,
      ...(this.unknownChargeCalls > 0 && { unknownChargeCalls: this.unknownChargeCalls }),
      ...(packedTokensAvoided !== undefined && { packedTokensAvoided }),
      ...(this.hookTokensAdded > 0 && { hookTokensAdded: this.hookTokensAdded }),
      ...(packedCallIds !== undefined && { packedCallIds }),
      ...(this.pinnedConstraints.length > 0 && {
        pinnedConstraints: [...this.pinnedConstraints],
      }),
      ...(this.spawnCommands.size > 0 && { spawnCommands: Object.fromEntries(this.spawnCommands) }),
      // M96 lane T: the declared delegation family, so a resumed
      // conversation keeps its declared set, with its `command_id` claims.
      // The roster's stable part is kept too, byte for byte: it is never
      // rewritten, so the cached prefix holds across the resume.
      ...(this.teamMode !== undefined && { teamMode: this.teamMode }),
      ...(this.teamRosterStable !== undefined && { teamRoster: this.teamRosterStable }),
      ...(Object.keys(this.teamCommands?.snapshot() ?? this.storedTeamCommands).length > 0 && {
        teamCommands: this.teamCommands?.snapshot() ?? this.storedTeamCommands,
      }),
      ...(this.pendingChildResults.length > 0 && {
        pendingChildResults: this.pendingChildResults.map((pending) => storedPending(pending)),
      }),
      ...(this.children.size > 0 && {
        children: Array.from(this.children.values(), (child) => ({
          id: child.id,
          role: child.role,
          objective: child.objective,
          itemId: child.itemId,
          parentTurnId: child.parentTurnId,
          ...(child.session.inheritedRecording() !== undefined && {
            checkpointRecording: child.session.inheritedRecording(),
          }),
          startedAt: child.startedAt,
          evidence: child.evidence,
          state: child.state,
          ...(child.result !== undefined && { result: listedChildResult(child.result) }),
          ...(child.terminal !== undefined && { terminal: child.terminal }),
          ...(child.policyRevision !== undefined && { policyRevision: child.policyRevision }),
          pendingMessages: [...child.pendingMessages],
          session: child.session.snapshot(),
        })),
      }),
    }
  }

  /**
  Fills a fresh session from its stored form; the session is idle
  afterwards. Every entry without provenance is tagged, not just replays
  without any: one clean tagged entry must not launder an untagged entry
  that actually carries external content (RVM109T 4).
  */
  public adopt(stored: StoredSession): void {
    this.hasSubscriptionUsage =
      stored.accountId === this.deps.subscriptionAccountId && stored.budgetSpentUsd !== undefined
    if (this.media === undefined && stored.replay.some((entry) => (entry.media?.length ?? 0) > 0))
      throw new Error(fill(UI_TEXT.media.attachmentUnknownType, { type: 'media replay' }))
    this.media?.restore(stored.replay)
    const mapped = new Set(
      stored.replay.flatMap((entry) =>
        (entry.media ?? []).flatMap(({ media }) =>
          [...(media.files ?? []), ...(media.file === undefined ? [] : [media.file])].map(
            (file) => `${file.provider}:${file.sha256}`,
          ),
        ),
      ),
    )
    this.restoredFileRefs = (stored.fileRefs ?? []).filter(
      (file) => !mapped.has(`${file.provider}:${file.sha256}`),
    )
    this.replay.push(
      ...stored.replay.map((entry) => ({
        ...entry,
        ...(entry.producer === undefined &&
          !stored.modelId.includes('/') && { producer: replayProducer(stored.modelId) }),
        provenance: entry.provenance ?? vaultProvenance('agent', stored.sessionId),
      })),
    )
    this.transcript.push(...withoutRunning(stored.transcript))
    this.turnIds.push(...stored.turnIds)
    this.compactedThroughTurnId = stored.compactedThroughTurnId
    // A background command its window took with it (M46): the model, told it
    // runs on, hears that it ended and its output was lost.
    for (const { item } of stored.transcript) {
      if (item.status === IN_PROGRESS && item.background === true) {
        // TOOLCAP: the lost-background note is fixed harness words plus the
        // user's own command, never tool output.
        this.replay.push({
          turnId: this.latestTurnId(),
          item: toolNoteItem(
            fixedHarnessText(
              `${MODEL_API_MODEL_TEXT.backgroundLostLead}\n$ ${commandOf(item.args ?? '')}`,
            ),
          ),
          backgroundTaskId: item.itemId,
        })
      }
    }
    for (const [ref, content] of Object.entries(stored.outputs)) {
      this.outputs.set(ref, content)
    }
    this.effort = stored.effort
    const storedCaps = Object.entries(stored.outputCaps ?? {})
    for (const [model, cap] of storedCaps) {
      this.explicitOutputCaps.set(model, cap)
    }
    this.name = stored.name
    this.todos = [...stored.todos]
    this.autoCompact.noteTodos(this.todos)
    this.goal = this.isSideChat ? undefined : stored.goal
    this.firstPrompt = stored.firstPrompt
    this.forkedFrom = stored.forkedFrom
    this.imported = stored.imported === true
    this.createdAt = stored.createdAt
    this.promptDate = stored.promptDate ?? localPromptDate(Date.parse(stored.createdAt))
    this.lastActivityAt = stored.lastActivityAt
    this.turnCount = stored.turnIds.length
    this.usage = { ...stored.usage }
    // A resume continues the running total its last save wrote (D208).
    // A file saved before the legacy migration may hold an open
    // reservation in its total; the store rebuilds settled-only totals
    // from the legacy journal before this runs, so the value lands whole.
    this.budgetSpentUsd = Usd.from(stored.budgetSpentUsd ?? 0).toAmount()
    this.unknownChargeCalls = stored.unknownChargeCalls ?? 0
    // A resume keeps the unknown-cost guard the conversation earned: with an
    // unresolved historical charge the next known-cost turn must not print
    // a plain cost line (see the turn-cost notice below).
    this.hasUnknownBudgetCost = this.unknownChargeCalls > 0
    this.conversationAccountId = stored.accountId
    // The packing ledger is a session total like the token counts: a
    // session saved before it was kept carries none, so it starts at zero.
    this.restoredPackedTokens = stored.packedTokensAvoided
    this.hookTokensAdded = stored.hookTokensAdded ?? 0
    // The packing store does not exist yet (it loads on the first turn);
    // ensurePacking replays these onto the fresh store.
    this.restoredPackedCallIds = stored.packedCallIds
    // The pins resume with the session (RLF-PINNED), like the packing
    // ledger above; the card that shows them is the last compaction's.
    this.pinnedConstraints = [...(stored.pinnedConstraints ?? [])]
    this.adoptLastCompactionCard()
    this.status = IDLE
    this.pendingChildResults.push(
      // TOOLCAP: a restored reply enters through the bound like a new one.
      ...(stored.pendingChildResults ?? []).map((stored) => {
        const pending = pendingFromStored(stored)
        return { ...pending, text: this.noteChildCut(pending.childId, pending.text) }
      }),
    )
    const savedCommands = Object.entries(stored.spawnCommands ?? {})
    for (const [commandId, childId] of savedCommands) {
      this.spawnCommands.set(commandId, childId)
    }
    // M96 lane T: a resumed conversation keeps its declared set.
    this.teamMode = stored.teamMode ?? 'single-model'
    this.teamRosterStable = stored.teamRoster
    if (stored.teamCommands !== undefined) {
      this.storedTeamCommands = stored.teamCommands
    }
    const savedChildren = stored.children ?? []
    for (const saved of savedChildren) {
      const session = new ModelApiSession(
        saved.session.sessionId,
        saved.session.modelId,
        this.isSideChat ? 'denyUnmatched' : saved.session.approvalMode,
        this.deps,
        () => {
          this.touch()
        },
        (kind) => this.onPersisted(kind),
        NO_CHILD_DISPOSAL,
        this.isHostClosing,
        true,
        this,
        saved.id,
        this.hooks,
        'resume',
        this.isSideChat,
        this.workspaceEdits,
        // A custom agent's narrowed run survives the resume (M76 review).
        saved.session.agent,
        isReviewerRole(saved.role),
        this.extensionHooks,
      )
      session.adopt(saved.session)
      session.topTurn = { checkpoint: undefined, recordsFiles: saved.checkpointRecording }
      const record: ChildRecord = {
        id: saved.id,
        role: saved.role,
        objective: saved.objective,
        agentId: saved.session.agent?.id,
        itemId: saved.itemId,
        parentTurnId: saved.parentTurnId,
        session,
        startedAt: saved.startedAt,
        evidence: saved.evidence ?? {},
        state: saved.state === 'running' || saved.state === 'queued' ? 'interrupted' : saved.state,
        result: saved.result,
        terminal: saved.terminal,
        usage: { ...saved.session.usage },
        chargedGoalId: undefined,
        costUsd: session.usageCostUsd,
        mark: session.tally.cost,
        waiters: new Set(),
        pendingMessages: [...saved.pendingMessages],
        followupAfterStop: undefined,
        nextTaskGrant: undefined,
        revision: 0,
        policyRevision: saved.policyRevision,
      }
      session.onEvent((event) => {
        this.childEvent(record, event)
      })
      this.children.set(record.id, record)
      this.rerecordTranscript(this.childSnapshot(record))
    }
  }

  /**
  Copies the completed turns through `lastTurnId` (all of them when
  absent) into `target`. A turn still running is never copied, as MSP's
  fork copies completed turns only (a side chat opens while the main turn
  runs, M53). A cut before the last compaction is refused (PLAN.md D46):
  its summary stands for the turns after the cut too, so the branch would
  carry what it was cut from.
  */
  public copyInto(target: ModelApiSession, lastTurnId: string | undefined): void {
    const completed = this.turnIds.filter((turnId) => turnId !== this.active?.turnId)
    const cut = lastTurnId === undefined ? completed.length - 1 : completed.indexOf(lastTurnId)
    if (cut === -1) {
      const why = lastTurnId === undefined ? 'no completed turn' : 'unknown turn'
      throw new Error(`invalid fork boundary for session ${this.sessionId}: ${why}`)
    }
    const compactedIndex = this.compactedThrough(completed)
    if (cut < compactedIndex) {
      throw new Error(UI_TEXT.rewindBeforeCompaction)
    }
    const kept = new Set(completed.slice(0, cut + 1))
    kept.add(COMPACTION_TURN_ID)
    kept.add(PINNED_TURN_ID)
    const replay = this.replay.filter((entry) => kept.has(entry.turnId))
    const copied = this.media?.snapshot(replay) ?? replay
    // TOOLCAP: a fork is a conversation: whole outputs a restore brought
    // enter through the bound, spills kept on the target. New entries: the
    // source keeps its own replay untouched.
    const boundedCopied = copied.map((entry) => {
      if (entry.item.type === 'function_call_output' && typeof entry.item.output === 'string') {
        const cut = target.noteSyncCut(entry.item.call_id, entry.item.call_id, entry.item.output)
        if (cut !== entry.item.output) {
          return { ...entry, item: callOutputItem(entry.item.call_id, cut) }
        }
      }
      return entry
    })
    target.media?.restore(boundedCopied)
    target.restoredFileRefs = [...this.restoredFileRefs]
    target.replay.push(...boundedCopied)
    const packedIds = this.packing?.packedCallIds() ?? this.restoredPackedCallIds ?? []
    const keptOutputIds = new Set(
      target.replay.flatMap(({ item }) =>
        item.type === 'function_call_output' ? item.call_id : [],
      ),
    )
    target.restoredPackedCallIds = packedIds.filter((id) => keptOutputIds.has(id))
    // A fork (and with it a rewind) keeps the pins its kept turns stated
    // (RLF-PINNED), as it keeps the sticky ids above. After a compaction
    // the summarised turns' words live only in the pinned block, which
    // every fork copies (a cut never precedes the compaction, D46): its
    // pins all stay, since re-reading its text would drop a pin that only
    // a "Constraints:" section made one. In doubt a pin stays; the person
    // can unpin it.
    const keptPins = new Set(
      boundedCopied.flatMap((entry) => {
        if (entry.turnId === PINNED_TURN_ID) return this.pinnedConstraints
        return entry.item.type === 'message' && entry.item.role === 'user'
          ? extractPinnedConstraints(
              entry.item.content
                .flatMap((part) => (part.type === 'input_text' ? part.text : []))
                .join('\n'),
            )
          : []
      }),
    )
    target.pinnedConstraints = this.pinnedConstraints.filter((pin) => keptPins.has(pin))
    target.refreshPinnedReplayEntry()
    // The fork's store does not exist yet (it loads on the first turn);
    // ensurePacking replays these onto the fresh store.
    const retained = this.transcript.filter((entry) => kept.has(entry.turnId))
    target.transcript.push(...withoutRunning(retained))
    // The fork's compaction card shows the fork's pins, not the source's.
    target.adoptLastCompactionCard()
    if (target.compactionItemId !== undefined) {
      target.rerecordTranscript(
        target.compactionItemSnapshot(target.compactionItemId, target.compactionItemPaid),
      )
    }
    target.turnIds.push(...completed.slice(0, cut + 1))
    target.compactedThroughTurnId = completed[compactedIndex]
    const copiedNotes = new Set(target.replay.flatMap((entry) => entry.backgroundTaskId ?? []))
    for (const { item } of retained) {
      if (item.background !== true || copiedNotes.has(item.itemId)) {
        continue
      }
      const recorded = this.replay.findLast((entry) => entry.backgroundTaskId === item.itemId)
      const pending = this.pendingNotes.findLast((note) => note.backgroundTaskId === item.itemId)
      const command = commandOf(item.args ?? '')
      const fallback =
        item.status === IN_PROGRESS
          ? `${MODEL_API_MODEL_TEXT.backgroundLostLead}\n$ ${command}`
          : `${PACK_MODEL_TEXT.backgroundEndedLead}\n$ ${command}\n${item.visibleOutput ?? ''}`
      target.replay.push({
        turnId: target.latestTurnId(),
        // TOOLCAP: the fallback carries a row's output, so it enters
        // through the bound; recorded and pending notes are already bound.
        item:
          recorded?.item ??
          toolNoteItem(
            pending?.text ?? target.noteSyncCut(`copy-${item.itemId}`, item.itemId, fallback),
          ),
        backgroundTaskId: item.itemId,
      })
      copiedNotes.add(item.itemId)
    }
    target.turnCount = target.turnIds.length
    target.firstPrompt = this.firstPrompt
    target.forkedFrom = this.sessionId
    // A fork carries the imported history, so it asks as its source does (M84).
    target.imported = this.imported
    target.effort = this.effort
    // The fork keeps the session's explicit caps, with their model identity.
    for (const [model, cap] of this.explicitOutputCaps) {
      target.explicitOutputCaps.set(model, cap)
    }
    // The goal as it stands goes with the fork (M45): a goal has no history
    // to cut, so a fork from an earlier turn gets today's goal too.
    target.goal = target.isSideChat ? undefined : this.goal
    // The prompt's repo map goes with the fork (M67), so it is not made again.
    target.promptDate = this.promptDate
    target.repoMapText = this.repoMapText
    if (this.repoMapText !== undefined) {
      const origin = this.contentOrigins.get(contentHash(this.repoMapText))
      if (origin !== undefined) target.contentOrigins.set(contentHash(this.repoMapText), origin)
    }
    target.repoMapTries = this.repoMapTries
    for (const child of this.children.values()) {
      if (!kept.has(child.parentTurnId)) {
        continue
      }
      const sessionId = `${target.sessionId}:${child.id}`
      const saved = { ...child.session.snapshot(), sessionId }
      const session = new ModelApiSession(
        sessionId,
        child.session.modelId,
        target.isSideChat ? 'denyUnmatched' : child.session.approvalMode,
        this.deps,
        () => {
          target.touch()
        },
        (kind) => target.onPersisted(kind),
        NO_CHILD_DISPOSAL,
        target.isHostClosing,
        true,
        target,
        child.id,
        target.hooks,
        'fork',
        target.isSideChat,
        target.workspaceEdits,
        // A custom agent's narrowed run survives the fork (M76 review).
        saved.agent,
        isReviewerRole(child.role),
        target.extensionHooks,
      )
      session.adopt(saved)
      session.topTurn = { checkpoint: undefined, recordsFiles: child.session.inheritedRecording() }
      const cloned: ChildRecord = {
        ...child,
        session,
        state: 'closed',
        usage: { ...child.usage },
        chargedGoalId: undefined,
        costUsd: session.usageCostUsd,
        mark: session.tally.cost,
        waiters: new Set(),
        pendingMessages: [],
        followupAfterStop: undefined,
        nextTaskGrant: undefined,
        revision: 0,
      }
      session.onEvent((event) => {
        target.childEvent(cloned, event)
      })
      target.children.set(cloned.id, cloned)
      target.rerecordTranscript(target.childSnapshot(cloned))
    }
    for (const [ref, content] of this.outputs) {
      target.outputs.set(ref, content)
    }
  }

  /** Reads the actual main request; the side stream never enters this session's replay or tally. */
  public judgeConnection(turnId: string): ModelApiJudgeConnection {
    const readMainBody = (): CreateResponseBody => {
      if (this.active?.turnId !== turnId || this.lastJudgeBody?.model !== this.modelId)
        throw new Error('Judge source changed')
      return this.lastJudgeBody
    }
    return {
      resolvePayer: async () => {
        const route = await this.attemptBillingRoute(this.modelId, 'judge')
        return {
          route,
          payerCredential:
            route?.payerCredential ??
            payerCredentialSchema.parse(await this.client.currentKeyDigest()),
        }
      },
      sideCallFormats: this.deps.sideCallFormats,
      forceSideCallTool: this.deps.forceSideCallTool,
      source: {
        readMainBody,
        keyPrefix: promptCacheKey,
        prefixTokens: () => {
          return
        },
      },
      transport: {
        send: async (body, signal, guard) => {
          if (guard === undefined) throw new Error('Judge dispatch requires admission')
          const requests = this.deps.accountRequests
          return requests === undefined || this.modelId.includes('/')
            ? await this.judgeDirectSend(body, signal, guard)
            : await this.judgeLeasedSend(requests, body, signal, guard, turnId)
        },
      },
    }
  }

  public childOutput(
    sessionId: string,
    request: OutputPageRequest,
  ): Promise<OutputPage> | undefined {
    for (const child of this.children.values()) {
      if (child.session.sessionId === sessionId) return child.session.readOutput(request)
    }
    return undefined
  }

  /** Child transcripts are read through the host, not listed as conversations. */
  /** Headless schema configuration precedes the first dispatch and never changes its prefix. */
  public configureOutputSchema(
    model: string,
    mode: 'strict_schema' | 'json_schema',
    schema: Readonly<Record<string, unknown>>,
  ): void {
    if (
      model !== this.modelId ||
      this.active !== undefined ||
      this.replay.length > 0 ||
      this.outputFormat !== undefined
    )
      throw new Error(UI_TEXT.execRequestShape)
    this.outputFormat = {
      format: {
        type: 'json_schema',
        name: 'exec_answer',
        strict: mode === 'strict_schema',
        schema: structuredClone(schema),
      },
    }
  }

  public childHistory(sessionId: string): SessionHistoryOutcome | undefined {
    for (const child of this.children.values()) {
      if (child.session.sessionId === sessionId) {
        return child.session.history()
      }
    }
    return undefined
  }

  /** The effective tool names, for a team worker's charter to meet (M96). */
  public toolNames(): readonly string[] {
    return this.offeredToolNames()
  }

  /** Drops session rules by tool name (SEC-MCP-PIN: a drifted tool's old text). */
  public forgetSessionRules(toolNames: readonly string[]): void {
    for (const toolName of toolNames) {
      this.sessionPermissions.forgetForSession(toolName)
      this.permissions.forgetForSession(toolName)
    }
  }
}

/**
One session's queued saves (M101 BYO 16): the latest snapshot waiting
for its write, whether a write is running, and the callers waiting for
a write that covers their snapshot.
*/
interface SessionSaveState {
  latest:
    | {
        readonly snapshot: StoredSession
        readonly header: StoredSessionHeader
        readonly setHeaderAfterSave: boolean
      }
    | undefined
  running: boolean
  sequence: number
  waiters: ({ readonly sequence: number } & Pending<void>)[]
}

export class ModelApiHost implements AgentHost {
  private isClosing = false
  private isVerifyDisposed = false
  private readonly sessions = new Map<string, ModelApiSession>()
  /** Summary forks are published only after admission, summarization and durable save. */
  private readonly pendingSummaryForks = new Set<string>()

  private readonly workspaceEdits: WorkspaceEdits
  /** Pinned at first use; a host cannot serve a different stored-key account. */
  private accountIdValue: ConversationOwner | undefined
  private readonly sessionOwners = new Map<string, ConversationOwner>()
  /** What the store holds for this workspace, kept current as sessions change. */
  private readonly stored = new Map<string, StoredSessionHeader>()
  private readonly listListeners = new Set<(event: SessionListEvent) => void>()
  /** Drains parallel session writers; failures are logged and strict callers also see them. */
  private saving: Promise<void> = Promise.resolve()
  /**
  Each session's save state (M101 BYO 16): saves for one session run one
  after another, and only the latest snapshot waiting for its write is
  written — rapid persist calls coalesce into one in-flight write plus
  one trailing write, and strict callers wait for the write that covers
  their snapshot.
  */
  private readonly saveStates = new Map<string, SessionSaveState>()
  /**
  Each session's last saved snapshot (M82): while a call waits for its
  output the replay cannot be saved, but what the session spent can,
  written onto this.
  */
  private readonly lastSaved = new Map<string, StoredSession>()
  /**
  Sessions History deleted: their store file, header and queued saves are
  gone, and no later save may bring them back. Their live session is
  stopped with them — unlistable, unsavable, and no longer resumable.
  */
  private readonly deletedSessionIds = new Set<string>()
  public readonly info: HostInfo = {
    kind: 'modelApi',
    serverName: MODEL_API_SERVER_NAME,
    serverVersion: MODEL_API_VERSION,
    grantedCapabilities: [],
    canEditSessions: true,
    // Deletion is the product's own session store, always available.
    canDeleteSessions: true,
  }

  public constructor(private deps: ModelApiHostDeps) {
    if (deps.hardwareContext?.().hardwareOwner === undefined) {
      const owner = createHardwareContexts(deps.hardwareContext)(deps.workspaceRoot)
      this.deps = { ...deps, hardwareContext: () => owner.current() }
    }
    this.workspaceEdits = deps.workspaceEdits ?? new WorkspaceEdits()
    // Elicitations outside any tool call have no session to ask: they are
    // declined, and the pool declares the capability while this stands
    // (M91 lane M). Each call carries its own session's route instead.
    deps.mcpServers?.setElicitationHandler?.(() => Promise.resolve({ action: 'decline' as const }))
  }

  private async requireAccountId(): Promise<ConversationOwner> {
    const observed = await this.deps.getAccountId()
    const current = observed === undefined ? undefined : conversationOwnerSchema.parse(observed)
    if (
      current === undefined ||
      (this.accountIdValue !== undefined && current !== this.accountIdValue)
    ) {
      if (
        current !== undefined &&
        this.deps.subscriptionAccountId !== undefined &&
        (this.accountIdValue === this.deps.subscriptionAccountId ||
          current === this.deps.subscriptionAccountId)
      ) {
        this.accountIdValue = undefined
      } else {
        throw new Error(UI_TEXT.notSignedInReason)
      }
    }
    this.accountIdValue = current
    return current
  }

  /** A closing host takes no new session: one made now would outlive `close`. */
  private refuseWhileClosing(): void {
    if (this.isClosing) {
      throw new AbortedError()
    }
  }

  private ownedSnapshot(snapshot: StoredSession, owner?: ConversationOwner): StoredSession {
    const accountId = owner ?? this.sessionOwners.get(snapshot.sessionId) ?? this.accountIdValue
    if (accountId === undefined) {
      throw new Error(UI_TEXT.notSignedInReason)
    }
    // Ownership is established at the first owned save: a session opens
    // with no identity of its own, so the live session lists under the
    // identity resolved at that moment.
    this.sessionOwners.set(snapshot.sessionId, accountId)
    return {
      ...snapshot,
      accountId,
      ...(snapshot.children !== undefined && {
        children: snapshot.children.map((child) => ({
          ...child,
          session: this.ownedSnapshot(child.session, accountId),
        })),
      }),
    }
  }

  private announce(session: ModelApiSession): void {
    // History's delete wins over a late touch: a turn settling after the
    // removal must not publish the session again (the row would come back
    // with its file gone). Every save already refuses a deleted id; the
    // list event refuses one here.
    if (this.deletedSessionIds.has(session.sessionId)) {
      return
    }
    notify<SessionListEvent>(
      this.listListeners,
      { type: 'changed', record: session.record() },
      this.deps.log,
      'modelApi.list',
      (event) => {
        session.reportListenerFailure(event)
      },
    )
  }

  private assertBudgetHostOpen(): void {
    if (this.isClosing) {
      throw new Error(UI_TEXT.historyUnavailable)
    }
  }

  private queueSave(
    snapshot: StoredSession,
    store: SessionStore,
    shouldSetHeaderAfterSave: boolean,
  ): Promise<void> {
    const sessionId = snapshot.sessionId
    // History's delete wins over every later save: a deleted conversation is
    // never written again, so a persist that arrives after the removal
    // resolves without touching the store.
    if (this.deletedSessionIds.has(sessionId)) {
      return Promise.resolve()
    }
    const header = headerOf(snapshot)
    if (!shouldSetHeaderAfterSave) {
      this.stored.set(sessionId, header)
    }
    this.lastSaved.set(sessionId, snapshot)
    const existing = this.saveStates.get(sessionId)
    const state: SessionSaveState = existing ?? {
      latest: undefined,
      running: false,
      sequence: 0,
      waiters: [],
    }
    if (existing === undefined) {
      this.saveStates.set(sessionId, state)
    }
    // Only the latest snapshot waiting for its write is written: rapid
    // persist calls coalesce, and every caller waits for the write that
    // covers its snapshot (a newer snapshot holds a session's newer state).
    state.sequence += 1
    const sequence = state.sequence
    state.latest = { snapshot, header, setHeaderAfterSave: shouldSetHeaderAfterSave }
    const covered = new Promise<void>((resolve, reject) => {
      state.waiters.push({ sequence, resolve, reject })
    })
    // Observe before starting the writer: another session can fail while
    // the global drain still waits on an earlier session. Strict callers
    // retain the original rejection; the drain always settles successfully.
    const observed = Promise.allSettled([covered])
    if (!state.running) {
      state.running = true
      void this.runSessionSaves(sessionId, store)
    }
    const previous = this.saving
    this.saving = (async () => {
      try {
        await previous
      } catch {
        // A failed save never breaks the drain; the write logged it, and
        // strict callers saw the failure on their own promise.
      }
      await observed
    })()
    return covered
  }

  /** Writes one session's queued snapshots, latest first, until none waits. */
  private async runSessionSaves(sessionId: string, store: SessionStore): Promise<void> {
    const state = this.saveStates.get(sessionId)
    if (state === undefined) {
      return
    }
    for (;;) {
      const pending = state.latest
      if (pending === undefined) {
        state.running = false
        return
      }
      state.latest = undefined
      const coveredThrough = state.sequence
      if (this.deletedSessionIds.has(sessionId)) {
        // History deleted this conversation while its save waited: drop the
        // write (the removal already won or drains ahead of it) and let its
        // waiters go — a deleted conversation needs no save.
        this.settleSaveWaiters(state, coveredThrough, undefined)
        continue
      }
      try {
        await store.save(pending.snapshot)
        // A save that History's delete overtook must not list the session again.
        if (pending.setHeaderAfterSave && !this.deletedSessionIds.has(sessionId)) {
          this.stored.set(sessionId, pending.header)
        }
      } catch (error: unknown) {
        // Fixed words only: a save can fail on an upload-ownership refusal
        // that names the attachment (RVM105 4). The waiter keeps the detail.
        this.deps.log.warn(`Session ${sessionId} was not saved: save_failed`)
        this.settleSaveWaiters(state, coveredThrough, error)
        continue
      }
      this.settleSaveWaiters(state, coveredThrough, undefined)
    }
  }

  /** Resolves (or rejects) the waiters a completed write covered. */
  private settleSaveWaiters(
    state: SessionSaveState,
    coveredThrough: number,
    failure: unknown,
  ): void {
    const covered = state.waiters.filter((waiter) => waiter.sequence <= coveredThrough)
    state.waiters = state.waiters.filter((waiter) => waiter.sequence > coveredThrough)
    for (const waiter of covered) {
      if (failure === undefined) {
        waiter.resolve()
      } else {
        waiter.reject(
          failure instanceof Error
            ? failure
            : new Error(`Session save failed: ${describe(failure)}`),
        )
      }
    }
  }

  /** A fork's settled snapshot retained before the fork is released. */
  private async persistAndRelease(fork: ModelApiSession): Promise<void> {
    try {
      await this.persist(fork, true)
    } finally {
      fork.dispose()
    }
  }

  private persist(session: ModelApiSession, isStrict = false): Promise<void> {
    const { store } = this.deps
    if (store === undefined) {
      return isStrict ? Promise.reject(new Error(UI_TEXT.historyUnavailable)) : Promise.resolve()
    }
    // A deleted conversation stays deleted: its turns save nothing more.
    if (this.deletedSessionIds.has(session.sessionId)) {
      return Promise.resolve()
    }
    // No account identity pinned yet: a keyless session's first
    // provider-backed step resolves it before its persistence lands
    // (persistUnowned). A strict save with no identity to resolve refuses
    // as unsigned in.
    return this.accountIdValue === undefined
      ? this.persistUnowned(session, store, isStrict)
      : this.persistOwned(session, store, isStrict)
  }

  /**
  A touch on a host whose identity the first provider-backed step has not
  pinned yet (a session created keyless, then prompted at once): resolve
  and pin the provider identity first, so that step's persistence lands
  under its owner instead of writing nothing (Codex on PR #213). Still
  silent where no identity exists: pre-provider touches save nothing.
  */
  /**
  The close drain's hold on an identity wait: the drain resolves once the
  wait's save is queued (or the lookup fails), so a close in the account
  lookup window still waits for the write the lookup enables instead of
  returning early and losing it when the process exits (Codex on PR #227).
  */
  private trackIdentityWait(): () => void {
    const previous = this.saving
    // Not `Promise.withResolvers`, which Node 20 (VS Code 1.99's host) lacks.
    let releaseGate: () => void
    // eslint-disable-next-line unicorn/prefer-promise-with-resolvers -- Node 20 (VS Code 1.99's host) lacks Promise.withResolvers (PLAN.md §8); the executor assigns the resolver synchronously, so the returned release always settles the drain.
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve
    })
    this.saving = (async () => {
      try {
        await previous
      } catch {
        // A failed save never breaks the drain (as `queueSave` documents).
      }
      await gate
    })()
    return () => {
      releaseGate()
    }
  }

  private async persistUnowned(
    session: ModelApiSession,
    store: NonNullable<ModelApiHostDeps['store']>,
    isStrict: boolean,
  ): Promise<void> {
    const releaseWait = this.trackIdentityWait()
    try {
      await this.requireAccountId()
    } catch {
      if (isStrict) throw new Error(UI_TEXT.notSignedInReason)
      return
    } finally {
      // No await sits between the lookup's answer and the queueing below
      // (both `persistOwned` paths queue synchronously), so releasing here
      // still holds the drain across the queued write.
      releaseWait()
    }
    await this.persistOwned(session, store, isStrict)
  }

  private persistOwned(
    session: ModelApiSession,
    store: NonNullable<ModelApiHostDeps['store']>,
    isStrict: boolean,
  ): Promise<void> {
    const snapshot = this.ownedSnapshot(session.snapshot())
    // A turn-start user message can be saved, but a function call without
    // its output cannot be replayed after a crash. Goal/settings touches
    // during a pending tool still announce live; the settled touch saves.
    // A child's unsettled turn holds the parent's save the same way: its
    // replay is nested in this snapshot.
    if (hasUnansweredSessionCall(snapshot)) {
      void this.persistSpend(snapshot, store).catch(IGNORE_SAVE_FAILURE)
      return isStrict ? Promise.reject(new Error(UI_TEXT.historyUnavailable)) : Promise.resolve()
    }
    const saved = this.queueSave(snapshot, store, isStrict)
    return isStrict ? saved : this.saving
  }

  /**
  What a session spent while a call waits for its output (M82, D208): the
  last saved snapshot with this one's token totals and running total, so a
  reload or a crash cannot forget a reported cost. Nothing is written for a
  session never saved: there is nothing to reload.
  */
  private persistSpend(snapshot: StoredSession, store: SessionStore): Promise<void> {
    // A deleted conversation stays deleted: spend settling after History's
    // removal writes nothing and never rejects (the success notice already
    // went out, and a rejection after it would lie about the delete).
    if (this.deletedSessionIds.has(snapshot.sessionId)) {
      return Promise.resolve()
    }
    const last = this.lastSaved.get(snapshot.sessionId)
    if (last === undefined) {
      return Promise.resolve()
    }
    // Keep newly sticky ids even while replay must stay at its last safe
    // boundary. An original absent from that boundary cannot be recalled
    // after a crash, so its id must not be persisted here.
    const stickyIds = new Set([...(last.packedCallIds ?? []), ...(snapshot.packedCallIds ?? [])])
    const packedCallIds =
      last.packedCallIds === undefined && snapshot.packedCallIds === undefined
        ? undefined
        : last.replay.flatMap(({ item }) =>
            item.type === 'function_call_output' && stickyIds.has(item.call_id) ? item.call_id : [],
          )
    // No same-values skip: the per-session queue coalesces rapid persists
    // into one trailing write, so the running total after a call reaches
    // the store even when the snapshot matches the queued one (D208).
    // The snapshot's pins replace the saved ones whole (RLF-PINNED): an
    // unpin at this boundary must not resurrect from the last save.
    const { budgetSpentUsd: _unsaved, pinnedConstraints: _savedPins, ...saved } = last
    return this.queueSave(
      {
        ...saved,
        usage: snapshot.usage,
        ...(packedCallIds !== undefined && { packedCallIds }),
        ...(snapshot.pinnedConstraints !== undefined && {
          pinnedConstraints: snapshot.pinnedConstraints,
        }),
        ...(snapshot.budgetSpentUsd !== undefined && { budgetSpentUsd: snapshot.budgetSpentUsd }),
      },
      store,
      false,
    )
  }

  /** Persist retry claims without putting an unanswered call in replay. */
  private persistTeamCommands(session: ModelApiSession): Promise<void> {
    // A team touch after History's delete persists nothing and never rejects.
    if (this.deletedSessionIds.has(session.sessionId)) return Promise.resolve()
    const { store } = this.deps
    if (store === undefined) return Promise.resolve()
    const snapshot = this.ownedSnapshot(session.snapshot())
    const last = this.lastSaved.get(snapshot.sessionId)
    if (last === undefined) return Promise.reject(new Error(UI_TEXT.historyUnavailable))
    return this.queueSave(
      {
        ...last,
        ...(snapshot.teamMode !== undefined && { teamMode: snapshot.teamMode }),
        ...(snapshot.teamRoster !== undefined && { teamRoster: snapshot.teamRoster }),
        ...(snapshot.teamCommands !== undefined && { teamCommands: snapshot.teamCommands }),
      },
      store,
      false,
    )
  }

  /** A schedule create needs proof its owning session was saved before success. */
  private persistStrict(session: ModelApiSession): Promise<void> {
    const { store } = this.deps
    if (store === undefined) {
      return Promise.reject(new Error(UI_TEXT.scheduleStorageMissing))
    }
    const snapshot = this.ownedSnapshot(session.snapshot())
    // A schedule cannot make an unsafe replay durable. The caller removes
    // its new job on this refusal, leaving the last valid session snapshot.
    return hasUnansweredSessionCall(snapshot)
      ? Promise.reject(new Error(UI_TEXT.scheduleBusy))
      : this.queueSave(snapshot, store, false)
  }

  private create(
    modelId: string,
    approvalMode: ApprovalMode,
    sessionId: string = this.deps.newId(),
    hooks: readonly HookDefinition[] = [],
    hookStartSource: 'startup' | 'resume' | 'fork' = 'startup',
    isSideChat = false,
    extensionHooks: readonly ExtensionHookDefinition[] = [],
  ): ModelApiSession {
    const session: ModelApiSession = new ModelApiSession(
      sessionId,
      modelId,
      approvalMode,
      {
        ...this.deps,
        conversationOwner:
          this.deps.budgetScope?.accountId === undefined
            ? this.accountIdValue
            : conversationOwnerSchema.parse(this.deps.budgetScope.accountId),
      },
      () => {
        if (this.pendingSummaryForks.has(sessionId)) return
        void this.persist(session)
        this.announce(session)
      },
      (kind) => (kind === 'team' ? this.persistTeamCommands(session) : this.persistStrict(session)),
      () => {
        this.sessions.delete(sessionId)
        this.lastSaved.delete(sessionId)
      },
      () => this.isClosing,
      false,
      undefined,
      undefined,
      hooks,
      hookStartSource,
      isSideChat,
      this.workspaceEdits,
      undefined,
      false,
      extensionHooks,
    )
    if (this.accountIdValue !== undefined) this.sessionOwners.set(sessionId, this.accountIdValue)
    this.sessions.set(sessionId, session)
    return session
  }

  private async sessionHooks(): Promise<readonly HookDefinition[]> {
    try {
      return (await this.deps.loadHooks?.()) ?? []
    } catch {
      // The record names the unloadable hooks, never the failure's text.
      this.deps.log.warn('Model API hooks could not load')
      return []
    }
  }

  /**
  The session's spark-hooks.json snapshot (M91 lane E): same gates as
  `sessionHooks`, empty with the opt-in off or when loading fails.
  */
  private async sessionExtensionHooks(): Promise<readonly ExtensionHookDefinition[]> {
    try {
      return (await this.deps.loadExtensionHooks?.()) ?? []
    } catch {
      // The record names the unloadable hooks, never the failure's text.
      this.deps.log.warn('Model API extension hooks could not load')
      return []
    }
  }

  /**
  A stored session read whole (D26: the window keeps only headers). The
  saves queued before it run first, so the file holds what this window
  last wrote.
  */
  private async storedSession(sessionId: string): Promise<StoredSession> {
    const accountId = await this.requireAccountId()
    const { store } = this.deps
    if (store !== undefined && this.stored.has(sessionId)) {
      await this.saving
      const stored = await store.load(sessionId)
      await this.requireAccountId()
      if (stored?.accountId === accountId) {
        return stored
      }
    }
    // The ACP agent answers resource-not-found for an id no host holds.
    throw new SessionNotFoundError(sessionId)
  }

  private async storedHistorySource(sessionId: string): Promise<StoredSession> {
    let source: StoredSession
    if (this.stored.has(sessionId)) {
      source = await this.storedSession(sessionId)
    } else {
      const childMarker = `:${SUBAGENT_ID_PREFIX}`
      const separator = sessionId.lastIndexOf(childMarker)
      const parentId = separator === -1 ? sessionId : sessionId.slice(0, separator)
      const stored = await this.storedSession(parentId)
      const child = stored.children?.find((entry) => entry.session.sessionId === sessionId)
      if (child === undefined) {
        // Branded as above: no host holds this child id either.
        throw new SessionNotFoundError(sessionId)
      }
      source = child.session
    }
    return source
  }

  /** The live session, or the stored one brought back into this window. */
  private async revive(sessionId: string, isSideChatRequired = false): Promise<ModelApiSession> {
    // A conversation History deleted stays gone, even for a revive racing
    // the removal: the delete stops and forgets the live session, so there
    // is nothing here to bring back.
    if (this.deletedSessionIds.has(sessionId)) {
      throw new Error(`session ${sessionId} is not held by this window`)
    }
    const live = this.sessions.get(sessionId)
    if (live !== undefined) {
      if (isSideChatRequired && live.record().sideChat !== true) {
        throw new Error(UI_TEXT.sideChatSessionOnly)
      }
      live.retain()
      return live
    }
    const stored = await this.storedSession(sessionId)
    if (isSideChatRequired && stored.sideChat !== true) {
      throw new Error(UI_TEXT.sideChatSessionOnly)
    }
    const hooks = stored.sideChat === true ? [] : await this.sessionHooks()
    const extensionHooks = stored.sideChat === true ? [] : await this.sessionExtensionHooks()
    // Loading the hooks may outlast a sign-out or the host closing: checked
    // again before the session exists and its SessionStart hook runs.
    await this.requireAccountId()
    this.refuseWhileClosing()
    // Another surface may have brought it back while the file was read.
    const revived = this.sessions.get(sessionId)
    if (revived !== undefined) {
      if (isSideChatRequired && revived.record().sideChat !== true) {
        throw new Error(UI_TEXT.sideChatSessionOnly)
      }
      revived.retain()
      return revived
    }
    const session = this.create(
      stored.modelId,
      stored.sideChat === true ? 'denyUnmatched' : stored.approvalMode,
      sessionId,
      hooks,
      'resume',
      stored.sideChat === true,
      extensionHooks,
    )
    // The caller checks the account and the closing again after the
    // SessionStart hook; a hook that fails leaves no session behind.
    try {
      session.adopt(stored)
      await session.startHooks()
    } catch (error: unknown) {
      session.dispose()
      throw error
    }
    return session
  }

  private loaded(session: ModelApiSession): LoadedSession {
    return {
      session,
      record: session.record(),
      history: session.history(),
      activeTurnId: session.activeTurnId,
    }
  }

  /**
  The MCP servers start with a conversation, as Muse Code starts them with
  its session (M50), so they are ready by the first message; that turn
  waits for any still starting.
  */
  private async startMcpServers(): Promise<void> {
    try {
      await this.deps.mcpServers?.start()
    } catch {
      // The record names the unstarted servers, never the failure's text.
      this.deps.log.warn('The MCP servers could not be started')
    }
  }

  /**
  Resume a parsed export as a new session (M84, PLAN.md D49): a fresh id
  (which severs schedules), the caller's asking mode and model, no rules,
  goals, todos, schedules or patches, each imported turn handed to the
  model as untrusted data, and the session marked imported. The save
  stamps the current key's digest, so only this key reopens it.
  */
  public judgeConnection(sessionId: string, turnId: string): ModelApiJudgeConnection | undefined {
    const session = this.sessions.get(sessionId)
    if (session === undefined || this.accountIdValue === undefined) return
    return session.judgeConnection(turnId)
  }

  public async importSession(
    doc: SessionExport,
    options: { readonly approvalMode: ApprovalMode; readonly modelId: string },
  ): Promise<LoadedSession> {
    await this.requireAccountId()
    const entry = await import('./foreignHooksEntry.js')
    const sanitizer: unknown = entry.sanitizeSessionImport
    if (typeof sanitizer !== 'function') throw new TypeError('Invalid session import export')
    const stored = entry.sanitizeSessionImport(
      doc,
      {
        sessionId: this.deps.newId(),
        workspaceRoot: this.deps.workspaceRoot,
        approvalMode: options.approvalMode,
        modelId: options.modelId,
        now: new Date(this.deps.now()).toISOString(),
      },
      { table: UI_TEXT, locale: uiLocale(), modelText: CONVERSATION_MODEL_TEXT },
    )
    const hooks = await this.sessionHooks()
    const extensionHooks = await this.sessionExtensionHooks()
    // Loading the importer or hooks may outlast sign-out or the host closing: both are
    // checked again before the session exists and its SessionStart hook runs
    // (RV84c C1), as every other opening checks them.
    await this.requireAccountId()
    this.refuseWhileClosing()
    const session = this.create(
      stored.modelId,
      stored.approvalMode,
      stored.sessionId,
      hooks,
      'resume',
      false,
      extensionHooks,
    )
    try {
      session.adopt(stored)
      await session.startHooks()
      await this.requireAccountId()
      this.refuseWhileClosing()
    } catch (error: unknown) {
      session.dispose()
      throw error
    }
    void this.persist(session)
    this.announce(session)
    void this.startMcpServers()
    return this.loaded(session)
  }

  /** Reads the store once; this window's sessions then include the stored ones. */
  public async load(): Promise<void> {
    // A dead store attributes no stored turn to anyone: the host builds
    // without history instead of refusing to build. An absent key (store
    // alive) still refuses below, as before.
    if (this.deps.isCredentialStoreDown?.() === true) return
    const accountId = await this.requireAccountId()
    const { store } = this.deps
    if (store === undefined) {
      return
    }
    const sessions = await store.list()
    await this.requireAccountId()
    for (const stored of sessions) {
      if (
        stored.workspaceRoot === (this.deps.sessionWorkspaceRoot ?? this.deps.workspaceRoot) &&
        stored.accountId === accountId
      ) {
        this.stored.set(stored.sessionId, stored)
      }
    }
  }

  /** Resolves once every queued save has run (tests, and the manager before it forgets the host). */
  public flush(): Promise<void> {
    return this.saving
  }

  public onExit(_listener: (exit: HostExit) => void): () => void {
    // No process behind this host: nothing ever exits.
    return NO_UNSUBSCRIBE
  }

  public readPlanUsage(): readonly PlanUsageRow[] {
    return this.deps.client.readPlanUsage?.() ?? []
  }

  /** A session's offered tool names, for a team worker's charter (M96); undefined when unknown. */
  public sessionToolNames(sessionId: string): readonly string[] | undefined {
    return this.sessions.get(sessionId)?.toolNames()
  }

  public async listModels(
    sessionId?: string,
    signal?: AbortSignal,
  ): Promise<readonly ModelSummary[]> {
    // Without a Meta key no Meta model is listed, but the signed-in plans still
    // are, with their catalogue facts (findings F79 and F80: a plan-only
    // computer otherwise saw its plan models only as configured entries, with
    // no effort levels at all). The caller's stop joins the wait (PR #214 review).
    const ids =
      this.deps.hasMetaCredential?.() === false
        ? ((await this.deps.client.listPlanModels?.()) ?? [])
        : await this.deps.client.listModels(signal)
    const providers = (await this.deps.models?.list?.()) ?? []
    const preferred = await this.deps.models?.defaultModel?.()
    const isConfigured =
      preferred !== undefined ||
      (this.deps.models?.defaultModel !== undefined && providers.length > 0)
    const active = sessionId === undefined ? undefined : this.sessions.get(sessionId)?.modelId
    const direct = ids.filter(
      (id) => isModelApiModelId(id) || this.deps.client.isPlanModel?.(id) === true,
    )
    // A plan model carries its catalogue facts (effort levels, default,
    // Fast tier) so every picker offers what the model serves.
    const summaries = await Promise.all(
      direct.map(async (id): Promise<ModelSummary> => {
        const facts =
          this.deps.client.isPlanModel?.(id) === true
            ? await this.deps.client.planModelFacts?.(id)
            : undefined
        const fast = facts === undefined ? undefined : planFastTier(facts)
        const fallback = facts === undefined ? undefined : planDefaultEffort(facts)
        return {
          modelId: id,
          displayLabel: id,
          contextLimit:
            this.deps.client.isPlanModel?.(id) === true
              ? this.deps.client.modelContextLimit?.(id)
              : contextModelFor(this.deps, id)?.contextTokens,
          ...(this.deps.client.isPlanModel?.(id) === true && {
            pricing: 'plan' as const,
            providerId: replayProducer(id).provider,
            trainsOnContent: id.startsWith('copilot/'),
          }),
          ...(facts !== undefined && {
            effortLevels: planOfferedLevels(facts),
            ...(fallback !== undefined && { defaultEffort: fallback }),
          }),
          ...(fast !== undefined && {
            fastTier: { id: fast.id, name: fast.name, description: fast.description },
          }),
          isDefault: id === (isConfigured ? preferred : DEFAULT_MODEL_ID),
          isActive: id === active,
        }
      }),
    )
    // A plan model listed here carries its facts; its configured entry (the
    // same reference) adds nothing and is not listed twice.
    const listed = new Set(summaries.map((summary) => summary.modelId))
    return [
      ...summaries,
      ...providers
        .filter((model) => !listed.has(model.modelId))
        .map((model) => ({
          ...model,
          ...(isConfigured && { isDefault: model.modelId === preferred }),
          isActive: model.modelId === active,
        })),
    ]
  }

  /** The same authoritative price policy the selected provider uses for admission. */
  public async schedulePricing(modelId: string): Promise<{
    readonly pricing: ModelPricing
    readonly accountId: string
    readonly providerId: string
    readonly origin: string
  }> {
    const resolved =
      (await this.deps.models?.resolve(modelId)) ?? metaResolvedModel(modelId, this.deps.client)
    const accountId = await resolved.client.currentKeyDigest()
    if (this.isClosing || !resolved.isCurrent())
      throw new Error(UI_TEXT.scheduleConfirmationExpired)
    if (resolved.client.withScheduleAuthority === undefined)
      throw new Error(UI_TEXT.schedulePaidOff)
    return {
      pricing: resolved.policy.pricing,
      accountId,
      providerId: resolved.policy.identity.provider,
      origin: resolved.origin,
    }
  }

  /** Capture the live owner now; a later replacement with the same id is not this writer. */
  public externalEditRecorder(session: AgentSession): WorkspaceEditRecorder | undefined {
    const owner = this.sessions.get(session.sessionId)
    if (owner === undefined || owner !== session) {
      return undefined
    }
    return (file) => {
      if (this.sessions.get(owner.sessionId) === owner) {
        owner.noteExternalEdit(file)
      }
    }
  }

  public async startSession(options: StartSessionOptions): Promise<AgentSession> {
    this.deps.hardwareContext?.().hardwareOwner?.startSession()
    if (
      options.approvalMode === 'allowAll' &&
      isPositivelyHardwareWorkspace(this.deps.hardwareContext?.())
    )
      throw new Error(UI_TEXT.hardwareBypassNotice)
    if (!(APPROVAL_MODES as readonly string[]).includes(options.approvalMode)) {
      throw new Error(`unknown approval mode ${options.approvalMode}`)
    }
    const hooks = options.sideChat === true ? [] : await this.sessionHooks()
    const extensionHooks = options.sideChat === true ? [] : await this.sessionExtensionHooks()
    // A new session opens with no key and no account identity: identity is
    // resolved at the first step that needs a provider, and spend is
    // attributed to the identity resolved at that moment. Loading the hooks
    // may outlast a sign-out or the host closing.
    this.refuseWhileClosing()
    const session = this.create(
      options.modelId,
      options.sideChat === true ? 'denyUnmatched' : (options.approvalMode as ApprovalMode),
      this.deps.newId(),
      hooks,
      'startup',
      options.sideChat === true,
      extensionHooks,
    )
    try {
      await session.startHooks()
      this.refuseWhileClosing()
    } catch (error: unknown) {
      session.dispose()
      throw error
    }
    this.announce(session)
    void this.startMcpServers()
    return session
  }

  /** The MCP servers' live state, for the MCP servers view (M50). */
  public mcpSnapshot(): McpPoolSnapshot | undefined {
    return this.deps.mcpServers?.snapshot()
  }

  /**
  The person accepted one server's held-back tool text (SEC-MCP-PIN): the
  old text's session rules are dropped first, then the pool re-pins and
  re-offers. False when nothing was held back.
  */
  public async acceptMcpTools(server: string): Promise<boolean> {
    const servers = this.deps.mcpServers
    if (servers?.acceptTools === undefined) {
      return false
    }
    const drop = (names: readonly string[]) => {
      for (const session of this.sessions.values()) {
        session.forgetSessionRules(names)
      }
    }
    drop(heldBackFunctionNames(servers.snapshot()))
    const accepted = await servers.acceptTools(server)
    drop(accepted)
    return accepted.length > 0
  }

  public async listSessions(options: ListSessionsOptions): Promise<SessionPage> {
    const owner = await this.requireAccountId()
    const records = Array.from(this.sessions.values(), (session) =>
      this.sessionOwners.get(session.sessionId) === owner ? session.record() : undefined,
    ).filter((record) => record !== undefined)
    for (const [sessionId, stored] of this.stored) {
      if (stored.accountId === owner && !this.sessions.has(sessionId)) {
        records.push(recordOf(stored))
      }
    }
    const ordered = records
      .filter(
        (record) =>
          record.workspaceRoot === options.workspaceRoot &&
          !this.pendingSummaryForks.has(record.sessionId) &&
          !this.deletedSessionIds.has(record.sessionId),
      )
      .toSorted(
        (a, b) =>
          Date.parse(b.lastActivityAt ?? b.updatedAt) - Date.parse(a.lastActivityAt ?? a.updatedAt),
      )
    return sessionRecordsPage(ordered, options.limit, options.cursor)
  }

  /**
  History's Delete: the conversation leaves the product's own session
  store for good (its questions and uploads go with it, through the
  store), and no queued or later save may list it again. Unknown ids
  resolve: the store's removal is idempotent, and there is nothing to
  name — the row is already gone.
  */
  public async deleteSession(sessionId: string): Promise<void> {
    await this.requireAccountId()
    const { store } = this.deps
    if (store === undefined) {
      throw new Error(UI_TEXT.historyUnavailable)
    }
    // Mark first: every save queued after this line is a no-op (queueSave
    // and the save writer refuse deleted ids), so nothing queued later can
    // run after `remove` and bring the file back.
    this.deletedSessionIds.add(sessionId)
    try {
      // Saves queued before the mark drain first, so the removal below wins
      // over them.
      await this.saving
      await store.remove(sessionId)
    } catch (error: unknown) {
      this.deletedSessionIds.delete(sessionId)
      throw error
    }
    this.stored.delete(sessionId)
    this.lastSaved.delete(sessionId)
    this.saveStates.delete(sessionId)
    this.pendingSummaryForks.delete(sessionId)
    // The conversation is gone: a live turn still holding it stops now, so
    // it cannot keep spending into what History removed. Its settling refund
    // is a no-op above — it writes nothing and never rejects.
    const live = this.sessions.get(sessionId)
    if (live !== undefined) {
      live.disposeAll()
    }
    // List-watchers hear the row is gone (ACP `session/delete` semantics:
    // a deleted session stays out of `session/list`).
    notify<SessionListEvent>(
      this.listListeners,
      { type: 'closed', sessionId, reason: 'deleted' },
      this.deps.log,
      'modelApi.list',
    )
  }

  /** A conversation or one of its private child transcripts (M48). */
  public async readSession(sessionId: string): Promise<SessionHistoryOutcome> {
    await this.requireAccountId()
    const live = this.sessions.get(sessionId)
    if (live !== undefined) {
      return live.history()
    }
    for (const parent of this.sessions.values()) {
      const child = parent.childHistory(sessionId)
      if (child !== undefined) {
        return child
      }
    }
    const source = await this.storedHistorySource(sessionId)
    return {
      mode: 'inline',
      sideChat: source.sideChat === true,
      items: source.transcript.map((entry) => entry.item),
      name: source.name,
      todos: source.todos,
      goal: source.goal === undefined ? null : toSessionGoal(source.goal),
    }
  }

  /** Inspect output in its owning session without attaching or starting a turn. */
  public async readSessionOutput(
    sessionId: string,
    request: OutputPageRequest,
  ): Promise<OutputPage> {
    await this.requireAccountId()
    const live = this.sessions.get(sessionId)
    if (live !== undefined) return await live.readOutput(request)
    for (const parent of this.sessions.values()) {
      const page = parent.childOutput(sessionId, request)
      if (page !== undefined) return await page
    }
    const source = await this.storedHistorySource(sessionId)
    const content = source.outputs[request.outputRef]
    if (content === undefined) throw new Error(`unknown output ${request.outputRef}`)
    return await modelOutputPage(content, request)
  }

  public readUsageBudgets(): Promise<UsageBudgetRead[]> {
    const budgets: UsageBudgetRead[] = []
    for (const session of this.sessions.values()) {
      const budget = session.usageBudget()
      if (budget !== undefined) budgets.push(budget)
    }
    return Promise.resolve(budgets)
  }

  /** Extension-owned callers bind only an already loaded, currently owned parent. */
  public async getOwnedBudgetScope(sessionId: string): Promise<OwnedSessionBudgetScope> {
    this.assertBudgetHostOpen()
    await this.requireAccountId()
    const session = this.sessions.get(sessionId)
    if (session === undefined) {
      throw new Error(UI_TEXT.historyUnavailable)
    }
    const scope = await session.ownedBudgetScope()
    this.assertBudgetHostOpen()
    return Object.freeze({
      ...scope,
      isStillAllowed: (keyDigest: string | undefined) =>
        !this.isClosing && scope.isStillAllowed(keyDigest),
    })
  }

  public async resumeSession(
    sessionId: string,
    _modelId: string,
    _mcpServers?: Readonly<Record<string, SessionMcpHttpServer>>,
    options?: { readonly requireSideChat?: boolean },
  ): Promise<LoadedSession> {
    await this.requireAccountId()
    const session = await this.revive(sessionId, options?.requireSideChat === true)
    try {
      await this.requireAccountId()
      this.refuseWhileClosing()
    } catch (error: unknown) {
      session.dispose()
      throw error
    }
    const loaded = this.loaded(session)
    void this.startMcpServers()
    return loaded
  }

  public async forkSession(
    sessionId: string,
    modelId: string,
    lastTurnId?: string,
    options?: { readonly sideChat?: boolean; readonly withSummary?: boolean },
  ): Promise<LoadedSession> {
    await this.requireAccountId()
    // Copying needs no hold on a live source; a stored one is revived only for the copy.
    const live = this.sessions.get(sessionId)
    const source = live ?? (await this.revive(sessionId))
    const isSideChat = options?.sideChat === true || source.record().sideChat === true
    let hooks: readonly HookDefinition[]
    let extensionHooks: readonly ExtensionHookDefinition[]
    try {
      hooks = isSideChat ? [] : await this.sessionHooks()
      extensionHooks = isSideChat ? [] : await this.sessionExtensionHooks()
      // Loading the hooks may outlast a sign-out or the host closing.
      await this.requireAccountId()
      this.refuseWhileClosing()
    } catch (error: unknown) {
      if (live === undefined) {
        source.dispose()
      }
      throw error
    }
    const forkId = this.deps.newId()
    if (options?.withSummary === true) this.pendingSummaryForks.add(forkId)
    const fork = this.create(
      modelId,
      isSideChat ? 'denyUnmatched' : source.approvalMode,
      forkId,
      hooks,
      'fork',
      isSideChat,
      extensionHooks,
    )
    try {
      source.copyInto(fork, lastTurnId)
      await fork.startHooks()
      if (options?.withSummary === true) {
        fork.setTodos(source.snapshot().todos)
        const outcome = await fork.compact(sessionId)
        if (outcome.status !== ACCEPTED) throw new Error(UI_TEXT.summaryForkUnavailable)
      }
      await this.requireAccountId()
      this.refuseWhileClosing()
      if (isSideChat || (options?.withSummary === true && this.deps.store !== undefined)) {
        await this.persist(fork, true)
      } else {
        void this.persist(fork)
      }
      await this.requireAccountId()
    } catch (error: unknown) {
      // Failed/incomplete responses still have usage. Retain their settled
      // snapshot as well as the journal liability before releasing the fork.
      // A persist failure replaces the first; the fork is released either way.
      if (
        options?.withSummary === true &&
        fork.didStartSummaryFork &&
        this.deps.store !== undefined
      ) {
        await this.persistAndRelease(fork)
      } else {
        fork.dispose()
      }
      if (options?.withSummary === true && !fork.didStartSummaryFork) {
        // Budget preflight may save before the final admission fence. Finish
        // those writes and remove the clone before making it listable again.
        await this.saving
        await this.deps.store?.remove(forkId)
        this.stored.delete(forkId)
        this.lastSaved.delete(forkId)
      }
      throw error
    } finally {
      this.pendingSummaryForks.delete(forkId)
      if (live === undefined) {
        source.dispose()
      }
    }
    this.announce(fork)
    return this.loaded(fork)
  }

  public onSessionListEvent(listener: (event: SessionListEvent) => void): () => void {
    this.listListeners.add(listener)
    return () => {
      this.listListeners.delete(listener)
    }
  }

  /** A key has no subscription window: the dialog shows token totals instead. */
  public readUsage(): Promise<SubscriptionUsage | undefined> {
    return Promise.resolve(undefined)
  }

  public onUsageChanged(_listener: (usage: SubscriptionUsage) => void): () => void {
    return NO_UNSUBSCRIBE
  }

  /**
  A headless team run vouches for its workers (M96b): the runtime sets the
  team-switch trust after construction, before the first session, so the
  always-loaded backend manager never carries it (activation budget). The
  editor never calls this: its workers keep workspace trust.
  */
  public setTeamTrusted(isTrusted: () => boolean): void {
    this.deps = { ...this.deps, isTeamTrusted: isTrusted }
  }

  /** Only the owning live session can receive its pre-dispatch format. */
  public configureOutputSchema(
    sessionId: string,
    model: string,
    mode: 'strict_schema' | 'json_schema',
    schema: Readonly<Record<string, unknown>>,
  ): boolean {
    const session = this.sessions.get(sessionId)
    if (session === undefined) return false
    session.configureOutputSchema(model, mode, schema)
    return true
  }

  public get sessionCount(): number {
    return this.sessions.size
  }

  /** The skill files changed on disk: every session re-reads its catalogue. */
  public async refreshSkills(): Promise<void> {
    await Promise.all(Array.from(this.sessions.values(), (session) => session.refreshSkills()))
  }

  public async close(): Promise<void> {
    this.isClosing = true
    // D121: no deadline of ours on SessionEnd hooks — closing waits until
    // they end, saying so in plain words instead of hanging silently.
    this.deps.log.info('Session-end hooks are still running; closing waits for them.')
    const ending = AbortSignal.any([])
    for (const session of this.sessions.values()) {
      try {
        await session.endHooks(ending)
      } catch (error: unknown) {
        this.deps.log.warn(
          `Model API SessionEnd hook failed: ${wireWordForLog(error instanceof Error ? error.name : 'unknown')}`,
        )
      }
    }
    // A turn the close stops charges what it spent and saves as it ends
    // (M82): wait for the sessions' running work, but never past a deadline.
    const settling = Promise.all(
      Array.from(this.sessions.values(), async (session) => {
        await session.settled()
      }),
    )
    // Disposing removes the entry; a Map iterator tolerates that.
    for (const session of this.sessions.values()) {
      session.disposeAll()
    }
    try {
      await withDeadline(settling, MODEL_API_CLOSE_SETTLE_MS, 'closing')
    } catch {
      // The record names the unclosed sessions, never the deadline's text.
      this.deps.log.warn('Model API sessions still running at close')
    }
    // The MCP servers go with the host (M50): a stdio server's process tree is killed.
    try {
      await Promise.all([this.saving, this.deps.mcpServers?.close()])
    } finally {
      if (!this.isVerifyDisposed) {
        this.isVerifyDisposed = true
        this.deps.verify?.dispose?.()
      }
    }
  }
}
