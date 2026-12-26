import {
  checkScheduleOwnCap,
  paidExtraAdmission,
  passthroughSpendClaim,
} from './core/paid/spendClaim'
import { scheduleWindowWorkspace } from './host/schedules/schedulesBridge'
import type { ScheduleEditorDeliveryPorts } from './host/schedules/deliveryBinding'
import { createScheduleTeamBoards } from './host/schedules/scheduleTeamBoards'
import type { BackendSession } from './host/schedules/backgroundTarget'
import type { StartSessionOptions } from './core/agent/agentBackend'
import type { ScheduleV2 } from './shared/scheduleV2'
import { isChildTurn } from './shared/agentEvents'
import { unlessAborted } from './core/timeouts'
import { formatDate } from './shared/l10n/text'
import { runtimeAccountsLoader } from './runtime/providers/accountsBundle'
import {
  ACCOUNT_REQUEST_CERTIFICATION,
  MUSE_DISABLE_SANDBOX_ARG,
  MUSE_SANDBOX_NETWORK_ARG,
  RUNTIME_ACCOUNTS_BUNDLE_FILE,
} from './shared/constants'
import {
  ACCOUNT_DEFAULT_ID,
  ACCOUNT_PAID_STORE,
  PAID_APPROVAL_ORDER_DIRECTORY,
  LEGAL_EXPLANATION_BUNDLE_FILE,
  REFERENCE_BUNDLE_FILE,
  VAULT_BUNDLE_FILE,
  PROVIDER_SECRET_PREFIX,
  SECRET_KEYS,
  PROVIDERS_CONFIG_DIR_NAME,
  PROVIDERS_FILE_NAME,
  LEGAL_REGISTRY_NOTICE_KEY,
  BYPASS_SETTING,
  CLI_PROCESS_SETTINGS,
  HTTP_POSTURE_SETTINGS,
  HTTP_PROXY_SETTING,
  HTTP_SETTINGS_SECTION,
  POSIX_TERMINAL_SHELL,
  TERMINAL_ENV_KEYS,
  TERMINAL_ENV_SECTION,
  CHAT_PANEL_VIEW_TYPE,
  CHAT_VIEW_ID,
  COMMAND_IDS,
  SCHEDULE_EDITOR_DELIVERY_CERTIFICATION,
  SCHEDULE_BACKGROUND_TITLES_KEPT,
  OPTIONAL_RUNTIME_AVAILABILITY,
  CONTEXT_KEYS,
  DEFAULT_MODEL_ID,
  CONTRIBUTOR_MODEL_SUFFIX,
  EXTENSION_NAME,
  EXTENSION_QUALIFIED_ID,
  DICTATION_HELPER_DIR,
  FIND_FILES_GLOB,
  MODEL_API_BASE_URL,
  MODEL_API_BUNDLE_FILE,
  MODEL_API_SESSIONS_BUNDLE_FILE,
  MODEL_API_STATUS_READ_TIMEOUT_MS,
  REVIEW_BUNDLE_FILE,
  PLAN_MARKDOWN_BUNDLE_FILE,
  TEAM_HTTP_BRIDGE_BUNDLE_FILE,
  AGENT_IMPORT_BUNDLE_FILE,
  CONVERSATION_GIT_BUNDLE_FILE,
  CONVERSATION_BUNDLE_FILE,
  BUNDLED_SKILLS_BUNDLE_FILE,
  ESTIMATE_PRICES_BUNDLE_FILE,
  ESTIMATE_FLEET_BUNDLE_FILE,
  ESTIMATE_HISTORY_BUNDLE_FILE,
  ESTIMATE_PRICE_CATALOG_URLS,
  ESTIMATE_PRICE_MAX_AGE_MS,
  ESTIMATOR_BUNDLE_FILE,
  PLAN_SNAPSHOT_BUNDLE_FILE,
  BUNDLED_SKILLS_SETTING,
  WHATS_NEW_BUNDLE_FILE,
  PHONE_COMPANION_BUNDLE_FILE,
  WHATS_NEW_CLAIMS_DIR,
  WHATS_NEW_CONTENT_FILE,
  OUTPUT_CHANNEL_SCHEME,
  GITHUB_AUTH_PROVIDER,
  GITHUB_AUTH_SCOPES,
  CHECKPOINT_STORE_BUNDLE_FILE,
  CODE_INTEL_BUNDLE_FILE,
  MODELS_PANEL_BUNDLE_FILE,
  MODELS_SUBSCRIPTIONS_BUNDLE_FILE,
  LEGAL_SCAN_BUNDLE_FILE,
  LEGAL_FIX_BUNDLE_FILE,
  EXTENSION_SKILLS_DIR,
  WEB_FETCH_BUNDLE_FILE,
  DICTATION_BUNDLE_FILE,
  VOICE_BUNDLE_FILE,
  VOICE_LINUX_BUNDLE_FILE,
  MUSE_CODE_BUNDLE_FILE,
  MUSE_CODE_REVIEWER_BUNDLE_FILE,
  JUDGE_BUNDLE_FILE,
  JUDGE_P2_BUNDLE_FILE,
  JUDGE_EVIDENCE_DIRNAME,
  AUTH_BUNDLE_FILE,
  PAID_BUNDLE_FILE,
  MUSE_CODE_REVIEWER_DIR,
  EXTENSION_HOOKS_BUNDLE_FILE,
  MODEL_API_SCHEDULES_DIR,
  MODEL_API_UPLOADS_DIR,
  MEDIA_PRIVATE_ROOT_DIR,
  MCP_ERA_VERDICTS_DIR,
  CHECKPOINTS_DIR,
  TURN_CHECKPOINTS_SETTING,
  MODEL_API_SESSIONS_DIR,
  PAID_FEATURE_SETTINGS,
  IS_AUTO_COMPACTION_EVALUATED,
  PAID_DAILY_BUDGET,
  type PaidFeature,
  PERSONAL_SKILLS_GLOB,
  PROJECT_SKILLS_GLOB,
  GLOBAL_STATE_KEYS,
  MACOS_KEYCHAIN_LOOKUP_ARGS,
  MACOS_KEYCHAIN_LOOKUP_TIMEOUT_MS,
  BYTES_PER_MIB,
  MACOS_SECURITY_TOOL,
  MENTION_INDEX_LIMIT,
  MENTION_INDEX_TTL_MS,
  MUSE_CONFIG_STATUS_ARGS,
  MUSE_CONFIG_STATUS_TIMEOUT_MS,
  MUSE_EDIT_SCHEME,
  MUSE_INIT_ARGS,
  MUSE_INIT_TIMEOUT_MS,
  MUSE_INSTALL_COMMANDS,
  MAKER_HOST_BUNDLE_FILE,
  RULES_FILE_BUNDLE_FILE,
  NATIVE_GIT_BUNDLE_FILE,
  OUTPUT_DOCUMENT_SCHEME,
  PRODUCT_NAME,
  type PromptCacheTtl,
  PROMPT_BUNDLE_FILE,
  PROMPT_COMMAND_IDS,
  PROMPT_SYNC_SETTING,
  SANDBOX_NETWORK_DENIED,
  SANDBOX_NETWORK_SETTING,
  PAGE_WORKER_FILE,
  PLAYBOOK_WINDOW_BUNDLE_FILE,
  SEARCH_WORKER_FILE,
  SETTINGS_SECTION,
  SHELL_SANDBOX_SETTING,
  REPORT_ERROR_CODES,
  REPORT_EXIT_CODE,
  REPORT_SURFACE_READY_TIMEOUT_MS,
  UI_TEXT,
  TEAM_SWITCH_SETTING,
  VSCODE_COMMANDS,
  WINDOWS_POWERSHELL_TERMINAL_PATH,
  WORKSPACE_STATE_KEYS,
  TAB_CONTEXT_FILES,
  DEVELOPER_COMMAND_ID,
} from './shared/constants'
import {
  BROWSER_CHECK_BUNDLE_FILE,
  BROWSER_RUNTIME_BUNDLE_FILE,
} from './shared/browserCheckConstants'
import { Usd, sumUsd, type UsdAmount } from './shared/usd'
import { epochNow, toEpochMs } from './shared/epochMs'

import {
  checkTeamAvailability,
  isSameTeamModelId,
  type TeamAvailabilityCandidate,
} from './shared/teamAvailability'
import {
  createUsageRecording,
  currentOwnedLimitSnapshots,
  isUsageWriterBundle,
  type UsageRecording,
} from './core/usage/recording'
import { isCodedError } from './core/workspaceRoot'
import type { PlaybookSource } from './host/playbook/playbookAnswer'
import {
  hasWindowPlaybook,
  playbookPanelChannel,
  playbookWindowLoader,
} from './host/playbook/playbookBundle'
import type { PlaybookWindowBundle } from './host/playbook/playbookEntry'
import type { createPromptHost } from './host/vscode/prompts/promptEntry'

import type { ReportPanel } from './host/vscode/reporting/reportPanel'

// Extension host entry point. Kept to registration and adapter wiring; the
// behaviour lives in src/host (VS Code adapters) and src/core (pure logic).

import { createHash } from 'node:crypto'
import { TeamHostBinding, isTeamSwitchOn } from './host/teamHostBinding'
import type { UsagePanel } from './host/vscode/usage/usagePanel'
import path from 'node:path'
import * as vscode from 'vscode'
import { createHardwareContexts } from './core/maker/hardwareContext'
import * as z from 'zod/mini'
import type { AgentHost, BackendKind } from './core/agent/agentBackend'

import {
  bundledSkillSourcesRoot,
  bundledSkillsPackageRoot,
  firstPartySkillsRoot,
  personalSkillsRoot,
} from './core/context/skills'
import type * as ReportBundle from './host/support/reportEntry'
import type { EditorContext } from './core/editorContext'
import type { MentionSource } from './core/mention'
import {
  type FolderLookup,
  hostSideUri,
  resolveAgainstRoot,
  rootRelativePath,
} from './core/workspaceRoot'
import { SubscriptionCredential } from './host/auth/subscriptionCredential'
import { SubscriptionKeySource } from './core/backends/modelapi/subscriptionKey'
import type { QuestionStore } from './shared/questions'
import type { TeamSettingCapabilities } from './core/team/modelSettings'
import type { KeyUsageSnapshot } from './host/providers/providerPorts'
import {
  museSettingsPath,
  readContributorMode,
  readDelegationMode,
  readWorkflowTriggerMode,
} from './host/backend/museSettings'
import type { CreateRulesFileDeps } from './host/commands/createRulesFile'
import { createDeferredVerifyEditor } from './host/editor/verifyEditorBundle'
import type {
  ConversationController,
  ConversationReports,
  FileAccess,
  PickedFile,
  SessionMemory,
} from './host/conversation/conversationController'
import type { ReportDataSource } from './host/conversation/reportProblemHandler'

import {
  TAB_BUNDLE_FILE,
  TAB_CONSENT_STATE_KEY,
  TAB_LEDGER_DIR,
  TAB_SNOOZE_STATE_KEY,
  type TabFilesExclude,
  createTabActivation,
  deferredRefresh,
} from './host/vscode/tab/tabBundle'
import {
  bundledSkillsLoader,
  createBundledSkillsOffer,
  type BundledSkillsCommandDeps,
} from './host/skills/bundledSkills'
import {
  conversationGitFactory,
  conversationGitLoader,
  gitFeaturesLoader,
  openPullRequestInConversation,
} from './host/git/conversationGitBundle'
import type { ExtensionHookRunner } from './host/extensionHooksEntry'
import {
  configureResources,
  loadResourceWindow,
  onResourceWindow,
} from './core/resources/admission'
import { createReadingHolder } from './core/orchestration/playbook/readingHolder'
import type { TeamPlaybookCiState } from './core/team/teamPlaybookBoard'
import type { TeamPlaybookPort } from './core/team/teamHostService'
import type { ResourceStatus } from './shared/resources'
import {
  createCheckpointPort,
  finishCheckpointTurn,
  prepareCheckpointTurn,
  withCheckpointStorageGuard,
  withCheckpointEdit,
  withCheckpointEditAt,
} from './host/checkpoints/checkpointHost'
import type * as RecorderBundle from './host/support/recorderEntry'
import {
  manifestSettingNames,
  readExtensionReportFacts,
  reportScrubContext,
} from './host/support/reportFacts'
import type { ChatSurface } from './host/views/chatSurface'
import type { WebviewHostContext } from './host/vscode/views/webviewSetup'
import type { WebviewBundleResolution } from './host/views/webviewBundle'
import { withFailureDocument } from './host/views/webviewBundle'
import { tryResolveWebviewBundleDir } from './host/views/webviewBundleRoot'
import {
  modelsPanelLoader,
  providerCredentials,
  recoverProviderRemovals,
} from './host/models/modelsPanelBundle'
import type { ModelsPanelFeatures } from './host/vscode/models/modelsPanelEntry'
import type { createPaidDailyBudget } from './host/vscode/paid/paidDailyBudget'

import type { AccountFacts } from './shared/usage'
import { terminalEnvironment } from './core/backends/musecode/launch'
import { environmentValue, windowsPowerShellEnvironment } from './core/execGuard'
import {
  createHardwareStopRunner,
  createToolIo,
  runResourceCommand as runProcess,
  readPickedFile,
  toolImagePreviewIo,
  terminalPlatform,
  withTerminalOverrides,
} from './host/backend/toolIo'
import { hookEnvironment } from './core/execGuard'
import { processGitLocator, processGitProcess, processGitRunner } from './host/git'
import { NO_WORKSPACE } from './core/executables'
import { createSchedulesBridge, registerScheduleCommands } from './host/schedules/schedulesBridge'
import {
  admitMuseCodeOnce,
  museCodeSignInOf,
  type MuseCodeBindingPorts,
  type MuseCodeSeen,
} from './host/schedules/museCodeBinding'
import { voiceOnceOutcome } from './host/schedules/onceOutcome'
import { notify } from './core/events/notify'
import { agentDataFolder, workspaceKey } from './runtime/dataFolder'
import { namedBundleLoader, requireFile } from './host/lazyBundle'
import { isJudgeEngineOn } from './core/judge/engine'
import { promptBundleLoader } from './host/prompts/promptBundle'
import { phoneCompanionLoader } from './host/phone/phoneCompanionBundle'
import type { PhoneCompanionPanel } from './host/phone/phoneCompanionEntry'
import { BookmarkStore } from './core/prompts/bookmarkStore'
import { SequenceStore } from './core/prompts/sequenceStore'
import { judgeWindowPort } from './host/judge/judgeBundle'
import {
  createJudgeSetupStatusItem,
  openJudgeSetupPanel,
  type JudgeSetupPanel,
  type JudgeSetupSectionPort,
} from './host/vscode/judgeSetup/judgeSetupPanel'
import {
  judgeSetupPanelPaths,
  isJudgeSetupDeferred,
  readJudgeSetupState,
  didRemoveJudgeSetupInstall,
} from './host/judgeSetup/judgeSetupState'
import { createLegalFixApplier, legalFixFileEdits } from './host/legalFixApplier'
import { legalScanResultSchema, type LegalScanRunner } from './shared/legal'
import { isReferenceRequest, referenceLoader } from './host/referenceLoader'
import type { DeveloperOptions } from './core/developer/developerOptions'
import type { DeveloperSnapshot } from './shared/developerOptions'
import { reportingCheckJournal } from './host/reporting/reportCheckBundle'
import { reportPanelLoader } from './host/reporting/reportPanelBundle'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { availableParallelism, homedir, hostname, userInfo } from 'node:os'
import { usagePanelLoader, isUsageBudgetBundle } from './host/usage/usagePanelBundle'
import { confineWorkspacePath, resolveWorkspacePath } from './core/workspacePath'
import { readBackendChoice } from './core/backendSelection'
import { personalAgentsRoot } from './core/context/customAgents'
import { memoryDataRoot } from './core/memory/memoryLocation'
import { isSamePath } from './core/paths'
import { terminalArgument } from './core/shellQuote'
import { isSandboxNetworkApplied } from './core/backends/musecode/sandbox'
import { DIAGNOSTIC_SEVERITIES, type DiagnosticEntry, diagnosticsTool } from './core/diagnostics'
import { MentionIndex } from './core/mentionIndex'
import { keychainItemPresence } from './core/backends/musecode/credentialFile'
import { AccountHosts, connectAccountSession } from './host/auth/accountHost'
import { CliAccount, isCliSignedIn } from './host/auth/cliAccount'
import { runDeviceSignIn } from './host/auth/deviceSignIn'
import {
  createSingleFlightSecretStore,
  isValidModelApiKey,
  watchSecretChanges,
} from './host/auth/credentialStore'
import type { DamagedChoiceNotice } from './runtime/resources/history'
import { ModelApiBackendManager } from './host/backend/modelApiBackendManager'
import {
  createFileScheduleMigrationSource,
  createFileScheduleStore,
} from './host/backend/fileScheduleStore'
import { MuseCodeBackendManager } from './host/backend/museCodeBackendManager'
import { chooseAuthorizedHost } from './host/backend/selectedHost'
import { SandboxSetup } from './host/backend/sandboxSetup'
import { fileContextIo } from './host/backend/contextIo'
import { describeEnvironment } from './host/backend/environment'
import { fileSessionBundleApi, lazyFileSessionStore } from './host/backend/fileSessionStoreBundle'
import { modelApiMcpPoolDeps } from './host/backend/mcpServers'
import { type JobHelper, jobSourceReader } from './host/backend/jobSource'
import { mcpJobExecutable, sealedMcpJobExecutable } from './host/backend/mcpJobExecutable'
import { createCheckpointedMemory } from './host/backend/checkpointedMemory'
import { systemPath } from './host/backend/memoryIo'
import { type ShellJobDeps, shellJobAssembly } from './host/backend/shellJob'
import { pluginContainment } from './host/backend/pluginContainment'
import { EditorContextTracker } from './host/editor/editorContextTracker'
import { vscodeReviewPorts } from './host/vscode/editor/reviewPorts'
import { IdeMcpServer } from './host/ide/ideMcpServer'
import { loadRulesFileBundle } from './host/commands/rulesFileBundle'
import { insertMentionReference } from './host/commands/insertMention'
import { openMuseTerminal, type TerminalLaunchOptions } from './host/commands/openInTerminal'
import { createInputFocusTracker, toggleInputFocus } from './host/commands/focusInput'
import { toggleFocusView } from './host/commands/toggleFocusView'
import { conversationLoader } from './host/conversation/conversationBundle'
import { questionsDeferAfterSeconds } from './host/vscode/questions/questionStore'
import { composeConversationDeps } from './host/compose/conversationDeps'
import { restartConversationBackends } from './host/conversation/conversationBackends'
import { BackgroundNotifier } from './host/conversation/turnNotifications'
import { vscodeBackgroundNoticeDeps } from './host/vscode/conversation/vscodeBackgroundNotices'
import { canonicalPath } from './host/canonicalPath'
import { modelApiClientLoader } from './host/backend/modelApiBundle'
import { ideImageTools } from './host/ide/imageTools'
import { ideWebFetchTools, isIdeWebFetchOffered, oneQuestionPerUrl } from './host/ide/webFetchTool'
import { isWebFetchAllowed } from './host/vscode/web/webFetchConfirm'
import { pageConverter } from './host/web/pageConverter'
import { lazyPageUrlCheck, lazyWebFetcher, webFetchLoader } from './host/web/webFetchBundle'
import { BrowserChecks } from './host/browser/browserChecks'
import { isBrowserCheckAllowed, browserDevOrigins } from './host/vscode/browser/browserCheckConfirm'
import { downloadBrowserRuntime } from './host/vscode/browser/runtimeCommand'
import { runtimeConsent } from './host/vscode/browser/runtimeConsent'
import { ideBrowserCheckTools } from './host/ide/browserCheckTool'
import { type BrowserCheckHost, browserScopeKey } from './core/browser/browserTool'
import { ideCodeIntelTools } from './host/ide/codeIntelTools'
import { codeIntelLoader } from './host/ide/codeIntelBundle'
import { ideLegalScanTools, isIdeLegalScanOffered } from './host/ide/legalScanTool'

import { fill as fillLegalNotice, fill, formatBytes, plural, uiLocale } from './shared/l10n/text'
import { formatUsd } from './shared/l10n/exactUsd'
import { createTabStatusItem } from './host/vscode/tab/tabStatusItem'
import { legalFixLoader, legalScanLoader, legalExplanationLoader } from './host/ide/legalScanBundle'
import { vscodeLanguageServices } from './host/vscode/codeIntel/languageServices'
import { paidFeaturePrice } from './shared/paid'
import { agentImportLoader } from './host/agentImportBundle'
import { createCliFeatures } from './host/vscode/cliFeatures'
import { hasIgnoreFile } from './host/tab/tabIgnoreFile'
import { hasClaimedVersion, createWhatsNew } from './host/whatsNew/whatsNew'
import { createSessionTransferFiles } from './host/vscode/conversation/transferDialogs'
import { createWorktreeFeatures } from './host/vscode/worktreeFeatures'
import { heldWorktreesRoot, holdFor } from './core/worktreeConversations'
import { WindowHold, WorktreeRegistry } from './host/git/worktreeRegistry'
import { lazyReview } from './host/review/reviewBundle'
import {
  lazyEstimator,
  type EstimatorRun,
  type EstimatorSourcePorts,
} from './host/estimator/estimatorBundle'
import type * as EstimateFleetEntry from './host/estimator/estimateFleetEntry'
import { estimateHistoryDirectory } from './host/estimator/historyDirectory'
import type { FileHistoryPorts } from './host/estimator/historyStore'
import { lazyHistoryPorts } from './host/estimator/historyBundle'
import { estimatorNetworkPolicy, lazyPriceCatalog } from './host/estimator/priceCatalogBundle'
import { planSnapshotLoader } from './host/estimator/planSnapshotBundle'
import { createProviderGenerationTracker } from './host/auth/providerGeneration'
import { PendingPrompts } from './core/sessionBoard'
import { BestOfNCoordinator } from './core/bestOfN/bestOfNCoordinator'
import { createMemoryFeatures } from './host/vscode/memoryFeatures'
import { createPlanFiles, createPlanIo } from './host/planFeatures'
import { planMarkdownLoader } from './host/planMarkdownBundle'
import { extensionHooksBundle, type ExtensionHooksModule } from './host/extensionHooksBundle'
import { showPickOne } from './host/vscode/quickPick'
import { warnResourceUnavailable } from './shared/resourceCause'
import { createResourceWindow } from './host/resources/resourceWindow'
import { checkpointStoreLoader } from './host/checkpoints/checkpointStoreBundle'
import { resolveCheckpointNamespace } from './host/checkpoints/checkpointLocation'
import { isProcessAlive } from './host/checkpoints/windowPresence'
import { ReportRecorder } from './host/support/reportRecorder'
import type * as ReportFallbackBundle from './host/support/reportFallbackEntry'
import {
  vscodeReportEditorIo,
  vscodeReportFallbackWindow,
} from './host/vscode/support/reportEditorIo'
import { reportError } from './host/support/reportTimeout'
import { createLogger, errorDetail, type Logger, logRejection } from './host/logger'
import { failureForLog } from './core/backends/musecode/logText'
import {
  liveFetch,
  managedConfiguration,
  readNetworkFacts,
  readProxySettings,
  readVoiceNetworkPosture,
} from './host/networkPosture'
import { showEditorDocument } from './host/vscode/editor/showDocument'
import { openWalkthrough } from './host/vscode/commands/openWalkthrough'
import { OutputDocumentStore } from './host/outputDocuments'
import { loggedPopups } from './host/vscode/popups'
import { pickMentionFile } from './host/vscode/mention/mentionQuickPick'
import { createWorkspaceFileLister, findRootFiles } from './host/mention/workspaceFiles'
import {
  requiresBackendRestart,
  permissionSettingsOf,
  readSettings,
  toSettingsSnapshot,
} from './host/settings'
import { ChatViewProvider, SIDEBAR_SURFACE_ID } from './host/vscode/views/ChatViewProvider'
import { openChatPanel, restoreChatPanel } from './host/vscode/views/chatPanel'
import { TasksPanel } from './host/vscode/views/tasksPanel'
import { deviceExecutionHost, devicesWindow } from './host/vscode/views/devicesPanelTab'
import { makerLoader } from './host/vscode/maker/makerLoader'
import { DEVICES_BUNDLE_FILE, DEVICES_HELPER_DIR, DEVICES_STORAGE_DIR } from './shared/constants'
import { SurfaceRegistry } from './host/vscode/views/surfaceRegistry'
import { loadUiTable, readUiTableFile } from './host/l10n'
import type { InsightsReader } from './runtime/usage/traceLogs'
import type { DictationSetup } from './core/voice/dictation'
import { dictationLoader, type DictationBundle } from './host/voice/dictationBundle'
import { dialogFiltersOption } from './host/media/dialogFilters'
import type { AttachedMedia } from './core/media/attachedMedia'
import { lazyAttachedMedia } from './core/media/attachedMediaPort'
import { mediaBundleLoader } from './host/media/mediaBundle'
import { mediaHostBundleLoader } from './host/vscode/media/mediaHostBundle'
import { RECORDING_COMMAND_IDS, screenRecordLoader } from './host/media/screenRecordBundle'
import type { ScreenRecordingDriver, ScreenRecordingResult } from './core/media/record/driver'
import { registerVaultCommands, vaultBundleLoader } from './host/vscode/vault/vaultPanelBundle'
import { createMigrationShell, type MigrationShell } from './host/vault/migrationShell'
import { museCodeReviewerPort } from './host/review/museCodeReviewerBundle'
import { isActivationPaidSettingOn } from './host/paid/paidActivation'
import { modelsSubscriptionsLoader } from './host/models/modelsSubscriptionsBundle'
import { paidBundleLoader } from './host/paid/paidBundle'
import type { PaidFeatures } from './host/vscode/paid/paidHost'
import type { askPaidUse as askPaidUseFn } from './host/paid/paidEntry'
import type * as ScheduleSurfaces from './host/conversation/scheduleSurfacesEntry'
import { authBundleLoader } from './host/auth/authBundle'
import type { AuthPort, AuthService } from './host/auth/authService'
import { registerEditorChat } from './host/vscode/models/lmProviderBundle'

import { imageUseRequest } from './core/backends/modelapi/imageGeneration'
import { BACKEND_KINDS, type HostAction } from './shared/protocol'

// `context.extension.packageJSON` is typed `any` by VS Code; validate the one
// field we read instead of trusting it.
const packageManifestSchema = z.object({ version: z.string() })
// `workspaceState` values are whatever an earlier version stored.
const archivedIdsSchema = z.array(z.string())
const damagedIdsSchema = z.array(z.string())
const lastSessionSchema = z.object({ sessionId: z.string(), at: z.number() })

// `git ls-files` on a large monorepo can exceed Node's 1 MiB default.
const QUICK_PICK_LIMIT = 50
// A document on disk (not an untitled buffer, an output tab or a diff side).
const FILE_SCHEME = 'file'

function activeSelection(): MentionSource | undefined {
  const editor = vscode.window.activeTextEditor
  if (editor === undefined) {
    return undefined
  }
  return {
    // A file outside the first folder is named by its absolute path (D27).
    relativePath: relativePathInWorkspace(editor.document.uri) ?? editor.document.uri.fsPath,
    startLine: editor.selection.start.line + 1,
    endLine: editor.selection.end.line + 1,
    isEmpty: editor.selection.isEmpty,
  }
}

/** The active workspace file and selection for the open-file chip (M5). */
function editorSnapshot(): EditorContext | undefined {
  const editor = vscode.window.activeTextEditor
  const selection = activeSelection()
  if (editor === undefined || selection === undefined) {
    return undefined
  }
  const relativePath = relativePathInWorkspace(editor.document.uri)
  if (relativePath === undefined) {
    return undefined
  }
  return {
    ...selection,
    relativePath,
    selectedText: selection.isEmpty ? undefined : editor.document.getText(editor.selection),
  }
}

/** Every diagnostic VS Code holds, by root-relative path; the tool reports the root's only (D27). */
function collectDiagnostics(): readonly DiagnosticEntry[] {
  return vscode.languages.getDiagnostics().flatMap(([uri, diagnostics]) =>
    diagnostics.map((diagnostic): DiagnosticEntry => ({
      path: relativePathInWorkspace(uri),
      severity: DIAGNOSTIC_SEVERITIES[diagnostic.severity] ?? 'error',
      line: diagnostic.range.start.line + 1,
      column: diagnostic.range.start.character + 1,
      message: diagnostic.message,
      source: diagnostic.source,
    })),
  )
}

async function isExistingPath(fsPath: string): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(vscode.Uri.file(fsPath))
    return true
  } catch (error) {
    // Only the file system's own failure reads absent: anything else
    // keeps its kind past the check.
    if (!(error instanceof vscode.FileSystemError)) throw error
    return false
  }
}

// VS Code's FileSystemError code for a path that does not exist.
const FILE_NOT_FOUND = 'FileNotFound'
// A UTF-8 BOM stays in the text, so a Revert writes the file back with it (D27).
const TEXT_KEEPING_BOM = new TextDecoder('utf-8', { ignoreBOM: true })

async function readTextFile(fsPath: string): Promise<string | undefined> {
  try {
    return TEXT_KEEPING_BOM.decode(await vscode.workspace.fs.readFile(vscode.Uri.file(fsPath)))
  } catch (error: unknown) {
    // Only a missing file is absent. Anything else (no permission, a
    // folder) is raised, so a rewind says why instead of "no longer
    // matches" (M39).
    if (error instanceof vscode.FileSystemError && error.code === FILE_NOT_FOUND) {
      return undefined
    }
    throw error
  }
}

/** The usage modal's "Auth Method" for the backend in use (M14). */
function signInMethodFor(
  kind: BackendKind,
  hasCliSession: boolean,
  hasKey: boolean,
): AccountFacts['signInMethod'] {
  // An external orchestrator (D250) signs in with its own CLI, never here:
  // no method of ours names its account in the panel.
  if (kind === 'external') return 'none'
  if (kind === 'museCode') {
    return hasCliSession ? 'cli' : 'none'
  }
  return hasKey ? 'apiKey' : 'none'
}

function readTextFileSync(fsPath: string): string | undefined {
  try {
    return readFileSync(fsPath, 'utf8')
  } catch (error: unknown) {
    // Only a missing file is absent: anything else (no permission, a
    // folder) is raised, so a broken config never reads as unset.
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    return undefined
  }
}

/** A file's modification time in epoch ms; undefined when it does not exist. */
function modifiedAt(fsPath: string): number | undefined {
  try {
    return statSync(fsPath).mtimeMs
  } catch (error: unknown) {
    // Only a missing file is timeless: anything else (no permission, a
    // folder) is raised, so a broken credential file never reads as gone.
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    return undefined
  }
}

/**
The pinned Windows PowerShell terminal: its absolute path, and `env` (the
variables added to the terminal's own environment) under the guarded
layer's rule, so Windows PowerShell 5.1 loads its own modules whatever
shell VS Code came from. Undefined when Windows names no system folder.
*/
function windowsTerminalShell(
  env: Record<string, string>,
): { readonly shellPath: string; readonly env: Record<string, string> } | undefined {
  const systemRoot = process.env['SystemRoot']
  return systemRoot === undefined
    ? undefined
    : {
        shellPath: `${systemRoot}${WINDOWS_POWERSHELL_TERMINAL_PATH}`,
        env: windowsPowerShellEnvironment(
          env,
          systemRoot,
          environmentValue(process.env, 'win32', 'ProgramFiles'),
        ),
      }
}

/**
Runs the CLI where the user can see and interact with it. The terminal's
shell is pinned so the call syntax is known (PLAN.md D25): Windows
PowerShell on Windows (the CLI's own shim shell), `/bin/sh` elsewhere (a
default shell of pwsh or nushell would not run `"path" login` as a
command). `env` is added to the terminal's own environment.
*/
function runInTerminal(
  cliPath: string,
  args: readonly string[],
  options: TerminalLaunchOptions,
  env: Record<string, string>,
): void {
  const isWindows = process.platform === 'win32'
  const windowsShell = isWindows ? windowsTerminalShell(env) : undefined
  const shellPath = isWindows ? windowsShell?.shellPath : POSIX_TERMINAL_SHELL
  const terminal = vscode.window.createTerminal({
    name: options.name,
    ...(options.cwd !== undefined && { cwd: options.cwd }),
    ...(shellPath !== undefined && { shellPath }),
    env: windowsShell?.env ?? env,
  })
  terminal.show(true)
  // The path and each argument single-quoted for the pinned shell (M31):
  // nothing in them is expanded, and an MCP server's name, which comes
  // from the user's settings, stays one argument whatever it holds.
  const invocation = [cliPath, ...args]
    .map((part) => terminalArgument(part, process.platform))
    .join(' ')
  terminal.sendText(isWindows ? `& ${invocation}` : invocation)
}

async function promptForApiKey(): Promise<string | undefined> {
  return await vscode.window.showInputBox({
    title: UI_TEXT.apiKeyPrompt,
    placeHolder: UI_TEXT.apiKeyPlaceholder,
    password: true,
    ignoreFocusOut: true,
    validateInput: (value) => (isValidModelApiKey(value) ? undefined : UI_TEXT.apiKeyInvalid),
  })
}

/** The root every workspace-relative path is relative to: the first folder (PLAN.md D27). */
function firstFolderPath(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
}

// VS Code's own attribution of a resource to a folder (PLAN.md D27).
const folderLookup: FolderLookup<vscode.Uri> = {
  folderOf: (uri) => vscode.workspace.getWorkspaceFolder(uri),
  relativePath: (uri) => vscode.workspace.asRelativePath(uri, false),
  parentOf: (uri) => vscode.Uri.joinPath(uri, '..'),
  isSame: (a, b) => a.toString() === b.toString(),
}

/** Relative to the first folder; undefined for a file anywhere else, a second folder included. */
function relativePathInWorkspace(uri: vscode.Uri): string | undefined {
  return rootRelativePath(uri, folderLookup)
}

/** VS Code's file search, the first folder's files only (D27). */
function findWorkspaceFiles(): Promise<readonly string[]> {
  const root = vscode.workspace.workspaceFolders?.[0]
  return findRootFiles({
    search:
      root === undefined
        ? undefined
        : () =>
            vscode.workspace.findFiles(
              new vscode.RelativePattern(root, FIND_FILES_GLOB),
              undefined,
              MENTION_INDEX_LIMIT,
            ),
    relativePath: relativePathInWorkspace,
  })
}

// git by absolute path, with a timeout and no optional locks (PLAN.md D24).
const runGit = processGitRunner()
const automaticBestOfNGit = processGitRunner({ isAutomatic: true })

/**
A tested Windows job helper, compiled once from the shared C# (`jobSource.ts`):
the shell tool's job assembly (M27) or the direct MCP stdio launcher (M50).
Undefined off Windows.
*/
function windowsJobHelper<T>(
  build: (deps: ShellJobDeps) => () => Promise<T | undefined>,
  storageDir: string,
  readJobSource: (helper: JobHelper) => Promise<string>,
  log: Logger,
): (() => Promise<T | undefined>) | undefined {
  const systemRoot = process.env['SystemRoot']
  return systemRoot !== undefined && process.platform === 'win32'
    ? build({
        storageDir,
        systemRoot,
        readJobSource,
        log: (message) => {
          log.warn(message)
        },
      })
    : undefined
}

/** `fsPath` as given and, when it exists, resolved through links (M71's hold reads both). */
function pathSpellings(fsPath: string): readonly string[] {
  try {
    return [fsPath, realpathSync.native(fsPath)]
  } catch (error: unknown) {
    // Not there yet (no pull request checked out anywhere): only a shaped
    // file-system failure reads as the given path alone, so anything else
    // keeps its kind past the spellings.
    if (!isCodedError(error)) throw error
    return [fsPath]
  }
}

/**
Set by `activate`: stops the hosts, their turns and their processes; and
the window's flight recorder (M93), whose marker a normal exit clears.
*/
const lifecycle: {
  shutdown: (() => Promise<void>) | undefined
  reports: ReportRecorder | undefined
} = { shutdown: undefined, reports: undefined }

/**
VS Code awaits this before the extension host exits (PLAN.md D25): running
turns are cancelled and `muse serve` is closed rather than left to the
process teardown, while the log channel is still open to say so. Last, the
flight recorder clears this activation's marker: only a window that never
got here leaves one behind (M93, D72).
*/
export async function deactivate(): Promise<void> {
  // The editor asked for this stop: the crash marker goes first. The
  // editor ends the extension host on its own clock, and a shutdown it
  // cuts short, or one that fails, is no crash to offer at the next start
  // (it was offered at every start on Windows).
  await lifecycle.reports?.markOrderlyStop()
  try {
    await lifecycle.shutdown?.()
  } finally {
    lifecycle.shutdown = undefined
    await lifecycle.reports?.shutdown()
    lifecycle.reports = undefined
  }
}

/** `files.exclude` as Tab reads it: the switches and the `when` conditions (M94). */
function tabFilesExcludeTable(value: unknown): TabFilesExclude {
  const table: Record<string, boolean | { readonly when: string }> = {}
  if (typeof value === 'object' && value !== null) {
    const entries: [string, unknown][] = Object.entries(value)
    for (const [glob, entry] of entries) {
      if (typeof entry === 'boolean') {
        table[glob] = entry
      } else if (
        typeof entry === 'object' &&
        entry !== null &&
        'when' in entry &&
        typeof entry.when === 'string'
      ) {
        // A condition is kept, never dropped (RVM94HU 14).
        table[glob] = { when: entry.when }
      }
    }
  }
  return table
}

/**
A command whose failure is logged, with its stack, and said once (M39). A
rejected command would otherwise reach only VS Code's Extension Host log.
Arguments pass through for the commands that take them (Tab's accept).
*/
function registerLoggedCommand(
  log: Logger,
  id: string,
  run: (...args: unknown[]) => unknown,
): vscode.Disposable {
  return vscode.commands.registerCommand(id, async (...args: unknown[]) => {
    try {
      return await run(...args)
    } catch (error: unknown) {
      // The log names the failure, never its text; the person still hears
      // the reason the command gives.
      log.error(`${id} failed: ${failureForLog(error)}`)
      const reason = error instanceof Error ? error.message : String(error)
      void vscode.window.showErrorMessage(`${UI_TEXT.actionFailed}: ${reason}`)
      return
    }
  })
}

function isUsageInsightsBundle(value: unknown): value is {
  createInsightsReader(deps: { homeDir: string; now: () => number }): InsightsReader
} {
  return (
    typeof value === 'object' &&
    value !== null &&
    'createInsightsReader' in value &&
    typeof value.createInsightsReader === 'function'
  )
}

/** A signal that ends a process, as the recorder's vocabulary names it. */
const EXIT_SIGNAL = /\bSIG[A-Z]{2,6}\b/

/**
How Muse Code's process ended, as one word of the recorder's vocabulary
(M93, D72): the signal named in the exit's description, or `exited`.
The description itself (which can name a path) is never recorded.
*/
function exitCodeWord(description: string): string {
  const signal = EXIT_SIGNAL.exec(description)?.[0]
  return signal !== undefined && REPORT_ERROR_CODES.has(signal) ? signal : REPORT_EXIT_CODE
}

/** What activation made before anything else could fail: the log and the flight recorder. */
interface EarlyActivation {
  readonly usageRecording: UsageRecording
  readonly activationStartedAt: number
  readonly channel: vscode.LogOutputChannel
  readonly log: Logger
  readonly version: string
  readonly reports: ReportRecorder
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // How long activation takes, for the log (M39).
  const activationStartedAt = performance.now()
  const channel = vscode.window.createOutputChannel(PRODUCT_NAME, { log: true })
  const log = createLogger(channel)
  const resourceJobSource = jobSourceReader(context.extensionPath)
  const resourceAssembly = windowsJobHelper(
    shellJobAssembly,
    context.globalStorageUri.fsPath,
    resourceJobSource,
    log,
  )
  const resourceMcpJob = windowsJobHelper(
    sealedMcpJobExecutable,
    context.globalStorageUri.fsPath,
    resourceJobSource,
    log,
  )
  // M107 J/M102: the window's governor records into the machine resource
  // journal under the same usage-history consent as the usage journal.
  const resourceHistory = {
    dataFolder: agentDataFolder({
      platform: process.platform,
      env: process.env,
      homeDir: homedir(),
    }),
    isEnabled: () =>
      vscode.workspace.getConfiguration(SETTINGS_SECTION).get<boolean>('usageHistory', true),
    // A damaged usage-history choice as a notice, once per distinct damage,
    // with what is damaged and what to do (the log keeps the onError line).
    onDamagedChoice: (notice: DamagedChoiceNotice) => {
      void vscode.window.showWarningMessage(notice.text)
    },
  }
  context.subscriptions.push({
    dispose: configureResources({
      // One persisted creation registry in the agent data folder, shared
      // with the ACP agent and the CLI, so a later start reclaims temp
      // trees a closed window left behind (RLF-TEMPLEAK). Without it the
      // governor fell back to a fresh manifest per window and nothing
      // was ever reclaimed.
      registryFile: path.join(
        agentDataFolder({
          platform: process.platform,
          env: process.env,
          homeDir: homedir(),
        }),
        'resource-created',
        'registry.json',
      ),
      history: resourceHistory,
      // The sweep's outcome is said in the log: freed space, and anything
      // unverifiable left in place (never a path or an entry id).
      onCleanup: (result) => {
        if (result.removed > 0) log.info(UI_TEXT.resourceCleanupRemoved)
        if ((result.refused?.length ?? 0) > 0) log.warn(UI_TEXT.resourceCleanupRefused)
      },
      inspect: (key) => vscode.workspace.getConfiguration('museSpark').inspect(key),
      // The cause, when there is one: a usage-history write failure once
      // read as an unavailable sampler every 30 seconds.
      onError: (error?: unknown) => {
        warnResourceUnavailable(
          (message) => {
            log.warn(message)
          },
          UI_TEXT,
          error,
        )
      },
      windowsJob: async () => {
        const assemblyPath = await resourceAssembly?.()
        const helper = await resourceMcpJob?.()
        return assemblyPath === undefined || helper === undefined
          ? undefined
          : { assemblyPath, executablePath: helper.path, verify: helper.verify }
      },
    }),
  })
  const usageRecording = createUsageRecording({
    client: vscode.env.appName,
    now: epochNow,
    newId: () => crypto.randomUUID(),
    isEnabled: () =>
      vscode.workspace.getConfiguration(SETTINGS_SECTION).get<boolean>('usageHistory', true),
    log,
    writer: async (onWriteError) => {
      const bundle = requireFile(path.join(context.extensionPath, 'dist', 'usageService.js'))
      if (!isUsageWriterBundle(bundle)) throw new Error('Usage writer factory unavailable')
      return await bundle.createUsageWriter({
        dataFolder: agentDataFolder({
          platform: process.platform,
          env: process.env,
          homeDir: homedir(),
        }),
        writerId: crypto.randomUUID(),
        now: epochNow,
        isEnabled: () =>
          vscode.workspace.getConfiguration(SETTINGS_SECTION).get<boolean>('usageHistory', true),
        onWriteError,
        onInvalidSettings: () => {
          log.warn(
            'Usage history settings are invalid, so usage history is paused. Delete usage-settings.json in the agent data folder or turn usage history off and on again to record history again.',
          )
        },
      })
    },
  })
  ModelApiBackendManager.usageRecording = usageRecording
  context.subscriptions.push({
    dispose: () => {
      void usageRecording.flush()
    },
  })
  const { version } = packageManifestSchema.parse(context.extension.packageJSON)
  // The flight recorder (M93, PLAN.md D6, D72): this window's journal and
  // activation marker under global storage. Its front answers from here on;
  // the journal itself (dist/recorder.js) loads just after activation, or at
  // the first failure, and keeps every record until then.
  const reports = new ReportRecorder({
    load: async () => {
      const bundle: typeof RecorderBundle = await import('./host/support/recorderEntry')
      return bundle.createWindowJournal({
        globalStorageDir: context.globalStorageUri.fsPath,
        instance: crypto.randomUUID(),
        ext: version,
        host: vscode.version,
        pid: process.pid,
        log,
        isAlive: isProcessAlive,
        extensionRoot: context.extensionPath,
        now: () => Date.now(),
      })
    },
    now: () => Date.now(),
    onUnavailable: (error) => {
      log.error(`The flight recorder bundle could not be loaded: ${errorDetail(error)}`)
    },
  })
  lifecycle.reports = reports
  try {
    await activateWindow(context, {
      activationStartedAt,
      channel,
      log,
      version,
      reports,
      usageRecording,
    })
  } catch (error: unknown) {
    reports.recordError('activationFailed', error)
    throw error
  }
}

async function activateWindow(
  context: vscode.ExtensionContext,
  early: EarlyActivation,
): Promise<void> {
  const { activationStartedAt, channel, log, version, reports, usageRecording } = early
  log.info(
    `Activating ${PRODUCT_NAME} ${version} (VS Code ${vscode.version}, Node ${process.versions.node}, ${process.platform})`,
  )
  // What's New (M99, PLAN.md D79): read before anything below stores state
  // or creates the global storage folder, so an upgrade from a version
  // before this feature (no version stored) is told from a fresh install.
  const hasEarlierUse =
    context.globalState.keys().length > 0 ||
    context.workspaceState.get(WORKSPACE_STATE_KEYS.lastSession) !== undefined ||
    existsSync(context.globalStorageUri.fsPath)
  // A page seen on one machine is not shown again on another (Settings Sync).
  context.globalState.setKeysForSync([GLOBAL_STATE_KEYS.whatsNewLastSeenVersion])
  // M16 stored an account-agnostic usage snapshot. Remove it before any
  // surface opens: a later sign-in may belong to another Meta account.
  try {
    if (context.globalState.get(GLOBAL_STATE_KEYS.lastUsage) !== undefined) {
      await context.globalState.update(GLOBAL_STATE_KEYS.lastUsage, undefined)
    }
  } catch {
    // This obsolete value is never read again. A failed cleanup must not
    // prevent the extension from activating for the current account.
    log.warn('Could not remove the obsolete subscription usage snapshot')
  }
  // The display language's table goes in before anything registers a view
  // or says a word (PLAN.md D33); the webviews get the same table.
  const l10n = await loadUiTable({
    language: vscode.env.language,
    readExtensionFile: (segments) => readUiTableFile(context.extensionUri.fsPath, segments),
    log,
  })

  const registry = new SurfaceRegistry()
  const readyPromptSurfaces = new WeakSet<ChatSurface>()
  let promptHost: ReturnType<typeof createPromptHost> | undefined

  const controllers = new Map<string, ConversationController>()
  const controllerDisposals = new Set<Promise<void>>()
  // Approvals and questions waiting on the user, shared by every surface's
  // controller so the session board marks them window-wide (M77).
  const boardPrompts = new PendingPrompts()
  const bestOfNCoordinator = new BestOfNCoordinator()
  // A chat's tasks tab; it leaves once both the chat and the tab are closed.
  const tasksTabs = new Map<string, TasksPanel>()
  context.subscriptions.push({
    dispose: () => {
      for (const tab of tasksTabs.values()) {
        tab.dispose()
      }
    },
  })
  const inputFocus = createInputFocusTracker()
  // The file the toggle hands the keyboard back to: focusing the editor
  // group keeps a chat tab active when the chat shares the group, so Focus
  // Input with the composer focused reopens the file the person was in.
  let lastTextDocumentUri: vscode.Uri | undefined
  // Ctrl+B belongs to the panel only while the conversation in view runs a
  // command it can move to the background (M46); VS Code's sidebar toggle
  // keeps it otherwise.
  const refreshTaskContext = () => {
    const active = registry.active
    const controller = active === undefined ? undefined : controllers.get(active.id)
    void vscode.commands.executeCommand(
      VSCODE_COMMANDS.setContext,
      CONTEXT_KEYS.canMoveToBackground,
      controller?.hasForegroundShell === true,
    )
  }
  const currentSettings = () =>
    readSettings(vscode.workspace.getConfiguration(SETTINGS_SECTION), log)
  // Lane RETRYLIMITS: the person's retry limit, read live wherever a retry
  // limit is needed; null stays unset. One reader for the three clients
  // below keeps the activation bundle small (modelsActivationBudget).
  const personCap = (): number | undefined => currentSettings().modelApiMaxRetries ?? undefined
  // RLPROVSYNC: the person's cache-lifetime choice, read live per request.
  const promptCacheTtl = (): PromptCacheTtl => currentSettings().modelApiPromptCacheTtl
  const shouldMarkCacheBreakpoints = (): boolean => currentSettings().modelApiPromptCacheBreakpoints
  const updateSetting = (key: string, value: unknown) =>
    vscode.workspace
      .getConfiguration(SETTINGS_SECTION)
      .update(key, value, vscode.ConfigurationTarget.Global)
  // The folder as VS Code spells it: what sessions, the CLI's working
  // directory and memory have always been keyed by. Only the checkpoint store
  // uses the canonical root (below), and it accepts both spellings.
  const workspaceRoot = firstFolderPath()
  // M103: the window's maker assembly loads on the first maker command or
  // `ide` tools request; activation carries only this loader. The hardware
  // guard latch below stays independent of the maker's enable switch.
  const maker = makerLoader({
    context,
    log,
    l10n,
    workspaceRoot,
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', MAKER_HOST_BUNDLE_FILE).fsPath,
  })
  context.subscriptions.push(maker)
  const hardwareContexts = createHardwareContexts()
  const hardware = hardwareContexts(workspaceRoot)
  const hardwareContext = (root = workspaceRoot) => hardwareContexts(root).current()
  const nativeStarts = new AbortController()
  context.subscriptions.push({
    dispose: () => {
      nativeStarts.abort()
    },
  })
  // Conversations in a worktree and someone else's pull requests (M71, PLAN.md
  // D49): a window on a folder under the extension's pull request worktrees is
  // held until the user trusts it in the card, whatever VS Code's trust says.
  const storageRoot = context.globalStorageUri.fsPath
  let loadedQuestionsStore: QuestionStore | undefined
  const questionStore = () => {
    loadedQuestionsStore ??= loadConversation().createHostQuestionStore(storageRoot)
    return loadedQuestionsStore
  }
  const questionsStore: QuestionStore = {
    load: (id) => questionStore().load(id),
    save: (id, questions) => questionStore().save(id, questions),
    remove: (id) => questionStore().remove(id),
  }
  const worktreeRegistry = new WorktreeRegistry(context.globalState, process.platform, existsSync)
  const windowHold = new WindowHold(
    holdFor(
      workspaceRoot === undefined ? [] : pathSpellings(workspaceRoot),
      pathSpellings(heldWorktreesRoot(storageRoot, process.platform)),
      worktreeRegistry.records(),
      process.platform,
    ),
  )
  if (windowHold.isHeld) {
    log.info(
      "This window is held on someone else's pull request: Plan mode, no project configuration",
    )
  }
  /**
  Whether the project's own configuration may load (rules, skills, hooks,
  MCP servers, and the backends' workspace shell): VS Code trusts the
  folder, and the window is not held (M71).
  */
  const isProjectTrusted = () =>
    !nativeStarts.signal.aborted &&
    windowHold.allowsProjectConfiguration(vscode.workspace.isTrusted)
  const { location: checkpointRoot, isNamespaceKnown: isCheckpointNamespaceKnown } =
    await resolveCheckpointNamespace(
      workspaceRoot,
      context.globalStorageUri.fsPath,
      process.platform,
      (error) => {
        log.warn(`Checkpoint workspace identity could not be established (${failureForLog(error)})`)
      },
    )
  // Turn checkpoints (M72, M86; PLAN.md D51, D63): a shadow repository and
  // the windows' write journals under global storage, keyed by the canonical
  // first folder. Current-version windows in this namespace share per-record
  // refs independently of workspace identity. Recording requires trust, git
  // and the setting. Startup admission precedes auth request any workspace-cwd
  // serve, independently of the recording setting. Closing the window ends its
  // git; native uncertainty remains durable. Opening it (or trusting the
  // workspace) recovers gone windows' journals and applies cleanup and retention.
  const checkpointBundle = checkpointStoreLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', CHECKPOINT_STORE_BUNDLE_FILE)
      .fsPath,
    log,
  })
  // This window's instance (M86): one journal and one order of writes, which
  // the turns' recorder (made below, over the window's tool io) and the
  // store's restores and Redos share.
  const writeRecording =
    checkpointRoot === undefined
      ? undefined
      : checkpointBundle().createTurnRecording({
          storageDir: checkpointRoot.storageDir,
          instance: crypto.randomUUID(),
          platform: process.platform,
        })
  const checkpointStore =
    checkpointRoot === undefined || writeRecording === undefined
      ? undefined
      : checkpointBundle().createCheckpointStore(
          {
            workspaceRoot: checkpointRoot.canonicalRoot,
            displayRoot: workspaceRoot,
            storageDir: checkpointRoot.storageDir,
            instance: writeRecording.instance,
            journal: writeRecording.journal,
            lanes: writeRecording.lanes,
            // Every window's checkpoint storage: no tool writes below it (Codex, PR #55).
            storageRoot: path.join(context.globalStorageUri.fsPath, CHECKPOINTS_DIR),
            platform: process.platform,
            git: processGitProcess(),
            env: process.env,
            retentionDays: () => currentSettings().cleanupPeriodDays,
            now: () => Date.now(),
            newId: () => crypto.randomUUID(),
            pid: process.pid,
            isProcessAlive,
            log,
          },
          UI_TEXT,
          uiLocale(),
        )
  if (checkpointStore !== undefined) {
    context.subscriptions.push({
      dispose: () => {
        checkpointStore.dispose()
      },
    })
  }
  if (writeRecording !== undefined) {
    context.subscriptions.push({
      dispose: () => {
        void writeRecording.journal.close().catch(logRejection(log, 'closing the write journal'))
      },
    })
  }
  const checkpoints = createCheckpointPort({
    isNamespaceKnown: () => isCheckpointNamespaceKnown,
    legacyTurns: async (sessionId) =>
      checkpointRoot === undefined || context.storageUri === undefined
        ? []
        : await checkpointBundle().legacyCheckpointTurns(
            {
              storageDir: path.join(context.storageUri.fsPath, CHECKPOINTS_DIR),
              workspaceRoot: checkpointRoot.canonicalRoot,
              platform: process.platform,
              git: processGitProcess(),
              env: process.env,
              signal: new AbortController().signal,
            },
            sessionId,
            UI_TEXT,
            uiLocale(),
          ),
    onAvailabilityChanged: () => {
      for (const controller of controllers.values()) {
        controller.checkpointAvailabilityChanged()
      }
    },
    store: checkpointStore,
    // A held pull request worktree is untrusted for git as Restricted Mode is (M71, D24).
    isWorkspaceTrusted: isProjectTrusted,
    isEnabled: () => currentSettings().turnCheckpoints,
    hasGit: processGitLocator(),
  })
  void checkpoints.maintain().catch(logRejection(log, 'checkpoint cleanup'))
  let insightsReader: InsightsReader | undefined
  const insights: InsightsReader = {
    read: async () => {
      if (insightsReader === undefined) {
        const bundle = requireFile(path.join(context.extensionPath, 'dist', 'usageService.js'))
        if (!isUsageInsightsBundle(bundle)) throw new Error(UI_TEXT.actionFailed)
        insightsReader = bundle.createInsightsReader({ homeDir: homedir(), now: Date.now })
      }
      return await insightsReader.read()
    },
  }

  const modelsPanelBundle = modelsPanelLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', MODELS_PANEL_BUNDLE_FILE).fsPath,
    log,
  })
  const modelsSubscriptionsBundle = modelsSubscriptionsLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', MODELS_SUBSCRIPTIONS_BUNDLE_FILE)
      .fsPath,
    log,
  })
  // This window's one owner of secret reads (the reconciled keystore
  // wrapper): one single-flight, remembered store over VS Code's secret
  // storage, so each entry is read from the OS store once per window
  // until forgotten. A change notice from the editor forgets that entry,
  // so the next use reads the store once more; the migration's raw
  // legacy port below keeps reading SecretStorage directly, and its
  // writes arrive here as change notices like any other.
  const ownedSecrets = createSingleFlightSecretStore(context.secrets)
  context.subscriptions.push(watchSecretChanges(context.secrets, ownedSecrets))
  // The key-store migration's shell (D89.14, lane M): every host
  // credential path below shares this store instead of SecretStorage
  // directly. Reads always pass through, so activation and a vault-less
  // window behave exactly as now; writes mirror into the vault once the
  // Models & Agents binding binds the migration after an unlock.
  const migrationShell: MigrationShell = createMigrationShell(ownedSecrets)
  const secrets = migrationShell.store
  const migrationMinorRelease = (): number => {
    // A damaged manifest ordinal refuses the migration (the engine records
    // it as storage failure and the keys keep working in SecretStorage).
    const minor = Number(version.split('.', 2)[1])
    if (!Number.isSafeInteger(minor) || minor < 0) throw new Error('Invalid installed version')
    return minor
  }
  const providerConfigFile = path.join(
    process.env['XDG_CONFIG_HOME'] ?? path.join(homedir(), '.config'),
    PROVIDERS_CONFIG_DIR_NAME,
    PROVIDERS_FILE_NAME,
  )
  let isSubscriptionConnecting = false
  let subscriptions:
    | ReturnType<ReturnType<typeof modelsSubscriptionsBundle>['createSubscriptionFeatures']>
    | undefined
  const subscriptionFeatures = () =>
    (subscriptions ??= modelsSubscriptionsBundle().createSubscriptionFeatures({
      log,
      secrets,
      globalStorageUri: context.globalStorageUri,
      globalState: context.globalState,
      l10n,
      catalogFile: vscode.Uri.joinPath(context.extensionUri, 'dist', 'providerCatalog.json').fsPath,
      configFile: providerConfigFile,
      personCap,
      promptCacheTtl,
      promptCacheBreakpoints: shouldMarkCacheBreakpoints,
      isRemote: vscode.env.remoteName !== undefined,
      grokClientId: () => currentSettings().grokClientId,
      isConfidential: () => currentSettings().confidentialWorkspace,
      access: context.languageModelAccessInformation,
      disconnected: async () => {
        await restartBackend('a subscription disconnected')
        await auth.refresh()
      },
      connected: async (ref) => {
        isSubscriptionConnecting = true
        try {
          await vscode.workspace
            .getConfiguration(SETTINGS_SECTION)
            .update('backend', 'modelApi', vscode.ConfigurationTarget.Global)
          await restartBackend('a subscription connected')
          await auth.refresh()
          await setComposerModel(ref)
        } finally {
          isSubscriptionConnecting = false
        }
      },
    }))
  const providersSeamBundle = () => subscriptionFeatures().seam
  // C-M95-SUB: the Model API backend on the Muse Code subscription. The
  // source reads only the CLI's auth file (never SecretStorage); the
  // setting is the one opt-in, so the store gate counts the subscription
  // only while the user has it on.
  const subscriptionSource = new SubscriptionKeySource({
    platform: process.platform,
    homeDir: homedir(),
    xdgConfigHome: process.env['XDG_CONFIG_HOME'],
  })
  const credentials = providerCredentials(
    secrets,
    log,
    async () => {
      const features = subscriptionFeatures()
      const entries = await features.seam.store.list()
      // Only a live, non-confidential host grant supplies credential-free readiness.
      return entries.map((entry) =>
        entry.id === 'copilot' && features.hasCopilotAccess()
          ? { ...entry, auth: 'none' as const }
          : entry,
      )
    },
    async () => currentSettings().useMuseCodeSubscription && (await subscriptionSource.isReady()),
  )
  const subscription = new SubscriptionCredential({
    credentials,
    isEnabled: () => currentSettings().useMuseCodeSubscription,
    platform: process.platform,
    homeDir: homedir(),
    xdgConfigHome: process.env['XDG_CONFIG_HOME'],
    source: subscriptionSource,
  })
  let editorAccounts:
    | ReturnType<
        NonNullable<
          ReturnType<
            ReturnType<typeof runtimeAccountsLoader>
          >['createEditorAccountServicesForLocale']
        >
      >
    | undefined
  // D88 b2: the Accounts page's several-accounts switch marks its own
  // confirmed write; a raw Settings flip without the mark is reverted by
  // the configuration watcher below, so turning it on always shows
  // decision 6's vendor-terms confirmation first.
  let hasSeveralConfirmedWrite = false
  // The accounts bundle loads on the first accounts or developer use; the
  // developer owner and its rendering ride it too, so activation carries none.
  const accountsBundle = runtimeAccountsLoader({
    bundlePath: path.join(context.extensionPath, 'dist', RUNTIME_ACCOUNTS_BUNDLE_FILE),
    log,
  })
  const developerParts = () => {
    const {
      openEditorDeveloperOptions,
      developerBadge,
      developerConfirmation,
      developerStatusText,
      handleDeveloperRequest,
    } = accountsBundle()
    if (
      openEditorDeveloperOptions === undefined ||
      developerBadge === undefined ||
      developerConfirmation === undefined ||
      developerStatusText === undefined ||
      handleDeveloperRequest === undefined
    )
      throw new Error(UI_TEXT.accounts.unavailable)
    return {
      openEditorDeveloperOptions,
      developerBadge,
      developerConfirmation,
      developerStatusText,
      handleDeveloperRequest,
    }
  }
  const accountServices = () => {
    if (editorAccounts !== undefined) return editorAccounts
    const create = accountsBundle().createEditorAccountServicesForLocale
    if (create === undefined) throw new Error(UI_TEXT.accounts.unavailable)
    editorAccounts = create(l10n.table, l10n.locale, {
      dataDir: path.join(context.globalStorageUri.fsPath, 'accounts'),
      log,
      secrets: context.secrets,
      session: () => {
        const active = registry.active
        const selected =
          active === undefined ? undefined : controllers.get(active.id)?.boardSession()
        return selected?.backend === 'modelApi' ? selected.sessionId : undefined
      },
      settings: () => ({
        isSwapOn: currentSettings().accountSwap,
        isParallelOn: currentSettings().accountParallel,
        severalOnThisDevice: currentSettings()['accounts.severalOnThisDevice'],
      }),
      promptForApiKey,
      setSeveral: async (enabled) => {
        if (enabled) hasSeveralConfirmedWrite = true
        await vscode.workspace
          .getConfiguration(SETTINGS_SECTION)
          .update('accounts.severalOnThisDevice', enabled, vscode.ConfigurationTarget.Global)
      },
      askPolicy: async (row) => {
        const answer = await vscode.window.showWarningMessage(
          fill(UI_TEXT.accounts.confirmWarning, { provider: row.provider }),
          {
            modal: true,
            detail: [
              UI_TEXT.accounts.legitimate,
              fill(UI_TEXT.accounts.checked, {
                date: formatDate(Date.parse(`${row.checkedAt}T12:00:00`)),
              }),
              ...row.sources.map((source) => `${source.quote}\n${source.url}`),
            ].join('\n\n'),
          },
          UI_TEXT.accounts.confirm,
          UI_TEXT.accounts.ownCapsOnly,
          UI_TEXT.accounts.cancel,
        )
        switch (answer) {
          case UI_TEXT.accounts.confirm: {
            return 'confirm'
          }
          case UI_TEXT.accounts.ownCapsOnly: {
            return 'ownCapsOnly'
          }
          default: {
            return 'cancel'
          }
        }
      },
      notice: (sessionId, text) => {
        for (const controller of controllers.values()) {
          if (controller.boardSession()?.sessionId !== sessionId) continue
          void vscode.window.showInformationMessage(text)
          break
        }
        modelsFeatures?.accountsChanged()
      },
    })
    return editorAccounts
  }
  context.subscriptions.push({ dispose: () => editorAccounts?.dispose() })
  // M108 X (D88 amendment b): the window's developer-options owner. It opens
  // the same machine folder the terminal owner uses, so either host honours
  // the other's unlock. Snapshots push to the status bar badge and every
  // panel; the expiry notice fires on the refresh that expires the grant.
  const developerStatus = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right)
  context.subscriptions.push(developerStatus)
  let wasDeveloperUnlocked = false
  let developerUnlockExpiresAt: number | null = null
  const refreshDeveloperBadge = (snapshot: DeveloperSnapshot) => {
    const badge = developerParts().developerBadge(snapshot)
    if (badge === undefined) {
      developerStatus.hide()
      return
    }
    developerStatus.text = `$(beaker) ${badge}`
    developerStatus.tooltip = developerParts().developerStatusText(snapshot)
    developerStatus.command = DEVELOPER_COMMAND_ID
    developerStatus.show()
  }
  let developerOwner: Promise<DeveloperOptions> | undefined
  const openDeveloperOwner = async (): Promise<DeveloperOptions> => {
    // A refused open clears itself, so the palette command retries it.
    const parts = developerParts()
    const pending = (developerOwner ??= parts.openEditorDeveloperOptions({
      dataDir: agentDataFolder({
        platform: process.platform,
        env: process.env,
        homeDir: homedir(),
      }),
      store: accountServices().commands.accounts,
      metadata: accountServices().commands.metadata,
      confirm: async (question) => {
        const asked = parts.developerConfirmation(question)
        const answer = await vscode.window.showWarningMessage(
          asked.message,
          { modal: true },
          asked.accept,
          asked.cancel,
        )
        return answer === asked.accept
      },
      changed: (snapshot) => {
        const hasExpired =
          wasDeveloperUnlocked &&
          !snapshot.isUnlocked &&
          developerUnlockExpiresAt !== null &&
          developerUnlockExpiresAt <= Date.now()
        wasDeveloperUnlocked = snapshot.isUnlocked
        developerUnlockExpiresAt = snapshot.expiresAt
        refreshDeveloperBadge(snapshot)
        registry.broadcast({
          type: 'developerReply',
          version,
          badge: parts.developerBadge(snapshot) ?? null,
          reply: snapshot,
        })
        if (hasExpired) void vscode.window.showInformationMessage(UI_TEXT.developer.expired)
      },
    }))
    try {
      return await pending
    } catch (error: unknown) {
      if (developerOwner === pending) developerOwner = undefined
      throw error
    }
  }
  // The paid Model API features (M33–M35, PLAN.md D30): on only with the
  // setting on and the price accepted; every panel shows which are on.
  // Whether a Model API key is stored (M44): the Muse Code backend then
  // offers the key's paid images and voice. Read at start and after every
  // sign-in change, never from anywhere but the secret store.
  let isKeyStored = false
  let paidBackend: 'modelApi' | 'museCode' | undefined
  const isDefaultPaidOn = (feature: PaidFeature) =>
    vscode.workspace
      .getConfiguration(SETTINGS_SECTION)
      .inspect<boolean>(PAID_FEATURE_SETTINGS[feature])?.globalValue === undefined
  void vscode.commands.executeCommand(
    VSCODE_COMMANDS.setContext,
    CONTEXT_KEYS.scheduleDeliveryCertified,
    SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady,
  )
  const dailyBudgetDataFolder = agentDataFolder({
    platform: process.platform,
    env: process.env,
    homeDir: homedir(),
  })
  let paidDaily: ReturnType<typeof createPaidDailyBudget> | undefined
  const loadDailyPaid = () => {
    if (paidDaily !== undefined) return paidDaily
    const bundle = requireFile(
      vscode.Uri.joinPath(context.extensionUri, 'dist', 'usagePanel.js').fsPath,
    )
    if (!isUsageBudgetBundle(bundle)) throw new Error(UI_TEXT.actionFailed)
    paidDaily = bundle.createUsageBudget({
      l10n,
      // The one shared pool both families enforce: the data-folder spend
      // files the standalone runtime reads too (a day's files only, so no
      // migration: yesterday's pool is never read again).
      directory: path.join(dailyBudgetDataFolder, PAID_DAILY_BUDGET.directory),
      now: Date.now,
      capUsd: () => currentSettings().paidDailyBudgetUsd,
      isModelApi: () => paidBackend === 'modelApi',
      sleep: (ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms)
        }),
    })
    return paidDaily
  }
  const dailyPaid: ReturnType<typeof createPaidDailyBudget> = {
    capUsd: () => loadDailyPaid().capUsd(),
    reserve: (...args) => loadDailyPaid().reserve(...args),
    reserveExact: (costUsd) => loadDailyPaid().reserveExact(costUsd),
    readToday: () => loadDailyPaid().readToday(),
    judgeLedger: {
      remainingUsd: () => loadDailyPaid().judgeLedger.remainingUsd(),
      reserve: (costUsd) => loadDailyPaid().judgeLedger.reserve(costUsd),
    },
  }
  // The paid gate, consent, usage and authority load with the paid bundle
  // (dist/paid.js) the first time a paid path needs them; activation keeps
  // only the loader and this facade, and no paid operation runs at startup.
  const paidBundle = paidBundleLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', PAID_BUNDLE_FILE).fsPath,
    log,
  })
  let paidInstance: PaidFeatures | undefined
  const loadPaid = (): PaidFeatures =>
    (paidInstance ??= paidBundle().createPaid({
      usageRecording,
      orderDirectory: path.join(context.globalStorageUri.fsPath, PAID_APPROVAL_ORDER_DIRECTORY),
      globalState: context.globalState,
      workspaceState: context.workspaceState,
      isSettingOn: (feature) => isActivationPaidSettingOn(feature, currentSettings()),
      isJudgeOn: () => isJudgeEngineOn(currentSettings()['judge.engine']),
      autoCompactionEvaluated: () => IS_AUTO_COMPACTION_EVALUATED,
      isAvailable: (feature) =>
        feature === 'tab' || paidBackend === 'modelApi' || !isDefaultPaidOn(feature),
      isDefaultOn: isDefaultPaidOn,
      dailyBudgetUsd: (feature) =>
        paidBackend === 'modelApi' || feature === 'legalExplanation'
          ? dailyPaid.capUsd()
          : undefined,
      isKeyStored: () => isKeyStored,
      // "Allow Always in This Workspace" (M58) needs a workspace to keep it,
      // and never in Restricted Mode.
      canRememberPaidUse: () =>
        vscode.workspace.isTrusted && (vscode.workspace.workspaceFolders?.length ?? 0) > 0,
      // Account & usage's Tab row reads the configured budget and the ledger's
      // cross-window day (RVM94HU 23–24); `tab` is read only when it runs.
      tabDay: () => ({
        budgetUsd: currentSettings().tabDailyBudgetUsd,
        todayUsd: tab.todayTotalUsd(),
      }),
      // M108 lane P (D88.7): the stored Model API key is Meta's default account
      // (D88.2), so every use here keeps this workspace's consent; a use billed
      // to another account asks for that account, kept in this workspace's
      // storage. Per-request selection binds this port when it lands (M95/M109).
      accountPaid: {
        billing: () =>
          editorAccounts?.billing() ?? { provider: 'meta', account: ACCOUNT_DEFAULT_ID },
        folder: path.join(
          (context.storageUri ?? context.globalStorageUri).fsPath,
          ACCOUNT_PAID_STORE.folder,
        ),
      },
      log,
      l10n: { table: UI_TEXT, locale: uiLocale() },
    }))
  const paid: PaidFeatures = {
    get gate() {
      return loadPaid().gate
    },
    get consent() {
      return loadPaid().consent
    },
    get usage() {
      return loadPaid().usage
    },
    allowsJudgeUse: (modelId) => loadPaid().allowsJudgeUse(modelId),
    state: () => loadPaid().state(),
    affects: (event) => loadPaid().affects(event),
  }
  // The Auto reviewer on Muse Code (M90, PLAN.md D69): dist/museCodeReviewer.js
  // (D6), required on the first review; one side session and one queue for
  // the window, in an empty folder of the extension's own.
  const museCodeReviewer = museCodeReviewerPort({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', MUSE_CODE_REVIEWER_BUNDLE_FILE)
      .fsPath,
    root: path.join(context.globalStorageUri.fsPath, MUSE_CODE_REVIEWER_DIR),
    isOn: () => currentSettings().museCodeAutoReviewer,
    log,
  })
  const judge = judgeWindowPort({
    // The window passes the cap through exact; display dollars are formatted
    // from the amount at the surface.
    dailyBudgetUsd: () => dailyPaid.capUsd(),
    ledger: dailyPaid.judgeLedger,
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', JUDGE_BUNDLE_FILE).fsPath,
    engine: () => currentSettings()['judge.engine'],
    // Production phase-2 inputs (M98 P2B): plain data only. The window
    // builds the binding inside its lazy bundle; without a configured
    // separate id it keeps phase-1 behaviour.
    separateId: () => currentSettings()['judge.separate'],
    evidenceRoot: path.join(context.globalStorageUri.fsPath, JUDGE_EVIDENCE_DIRNAME),
    judgeP2BundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', JUDGE_P2_BUNDLE_FILE)
      .fsPath,
    // M95's stored record for a SystemOne route's provider (the user's own
    // key, origin-bound); read only when a configured route needs it.
    readStoredCredential: async (providerId) =>
      await context.secrets.get(`${PROVIDER_SECRET_PREFIX}${providerId}`),
    context: (action) => {
      if (!isProjectTrusted()) return
      for (const controller of controllers.values()) {
        const current = controller.judgeContext(action.sessionId, action.turnId)
        // Our judge never reviews an external orchestrator's calls (D250):
        // the person answers its permission requests in the panel.
        if (current !== undefined && current.backend !== 'external')
          return {
            ...current,
            backend: current.backend,
            ownerId: String(auth.admissionGeneration),
            confidential: currentSettings().confidentialWorkspace,
          }
      }
      return
    },
    readSettingsText: () => {
      try {
        return readFileSync(museSettingsPath(museConfig()), 'utf8')
      } catch (error: unknown) {
        // Only a missing settings file reads absent: anything else is
        // raised, so a broken settings file never reads as default.
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
        return
      }
    },
    // The local workspace settings files, which the judge bundle reads within
    // bounds only to name a separate judge set there (machine-scoped paid
    // settings never honour it).
    workspaceSettingsFiles: () =>
      [
        ...(vscode.workspace.workspaceFolders ?? []).map((folder) =>
          vscode.Uri.joinPath(folder.uri, '.vscode', 'settings.json'),
        ),
        ...(vscode.workspace.workspaceFile === undefined ? [] : [vscode.workspace.workspaceFile]),
      ]
        .filter((uri) => uri.scheme === 'file')
        .map((uri) => uri.fsPath),
    startSession: async (options) => {
      const host = await backend.ensureHost()
      return await host.startSession(options)
    },
    modelApi: (action) => modelApi.judgeConnection(action.sessionId, action.turnId),
    paid,
    emit: (action, event) => {
      for (const controller of controllers.values()) {
        if (controller.boardSession()?.sessionId === action.sessionId)
          controller.postJudge({ type: 'agentEvent', event })
      }
    },
    status: (action, status) => {
      for (const controller of controllers.values()) {
        if (controller.boardSession()?.sessionId === action.sessionId)
          controller.postJudge({ type: 'judgeState', state: status })
        const facts = judge.readPanelSnapshot()
        if (facts !== undefined && controller.boardSession()?.sessionId === action.sessionId)
          controller.postJudge({ type: 'judgeUsage', usage: facts })
      }
    },
    notice: (text) => {
      registry.broadcast({ type: 'notice', level: 'info', text })
    },
    log,
  })
  context.subscriptions.push({
    dispose: () => {
      museCodeReviewer.dispose()
      judge.dispose()
    },
  })
  // The remote this extension host runs on, or undefined on the user's own
  // machine. `env.remoteName` alone is not enough: it is also set in the
  // local extension host of a remote window, where a user's
  // `remote.extensionKind` override could run this extension; the
  // extension's kind says which side it is on.
  const remoteHostNames = (() => {
    const kind = vscode.extensions.getExtension(EXTENSION_QUALIFIED_ID)?.extensionKind
    return {
      remoteName: kind === vscode.ExtensionKind.UI ? undefined : vscode.env.remoteName,
      appName: vscode.env.appName,
    }
  })()
  // Voice dictation's setups (M9, M35) live in dist/dictation.js (D6),
  // required at their existing construction points, so activation carries
  // only this loader. A bundle that cannot load leaves both microphones
  // unavailable (the log has the cause), as a helper that cannot be found
  // does.
  const loadDictation = dictationLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', DICTATION_BUNDLE_FILE).fsPath,
    log,
  })
  let dictationServices: DictationBundle | undefined
  try {
    dictationServices = loadDictation()
    dictationServices.installDictationText(UI_TEXT, uiLocale())
  } catch {
    dictationServices = undefined
  }
  const unavailableMicrophone = (): DictationSetup => ({
    isAvailable: false,
    reason: UI_TEXT.dictationNotLoaded,
  })
  // Both engines' drivers are dist/voice.js (D6), required on the first recording.
  // Linux's offline driver is dist/voiceLinux.js (D6, D140), required on the
  // first Linux recording, so the download machinery stays out of voice.js.
  // Muse Voice (M35): the paid engine's recorder, used only while it is
  // on, its price accepted, and the window runs on the Model API key.
  // M56 (PLAN.md D43): before VS Code 1.112 the socket bypasses a
  // configured proxy, so the microphone says so instead of failing after
  // the press. `http.proxy` can change while the window is open, so the
  // setup is rebuilt when it changes (see the configuration listener
  // below); a snapshot from activation would keep offering a microphone
  // that cannot send, or keep refusing after the proxy is gone.
  let museVoiceSetup: DictationSetup = unavailableMicrophone()
  const refreshMuseVoiceNetwork = (): void => {
    if (dictationServices !== undefined) {
      museVoiceSetup = dictationServices.createMuseVoiceSetup(
        {
          platform: process.platform,
          systemRoot: process.env['SystemRoot'],
          helperDir: path.join(context.extensionPath, DICTATION_HELPER_DIR),
          workspaceRoot: workspaceRoot ?? process.cwd(),
          realpath: realpathSync,
        },
        {
          apiKey: () => credentials.getApiKey(),
          reserveDaily: (costUsd) => dailyPaid.reserveExact(costUsd),
          onSeconds: (seconds) => {
            paid.usage.add('voice', seconds)
          },
          log,
          voice: dictationServices.voiceLoader({
            bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', VOICE_BUNDLE_FILE).fsPath,
            log,
          }),
        },
        remoteHostNames,
        readVoiceNetworkPosture(vscode.workspace.getConfiguration(HTTP_SETTINGS_SECTION)),
      )
    }
    for (const controller of controllers.values()) {
      controller.refreshDictation()
    }
  }
  refreshMuseVoiceNetwork()
  const broadcastPaidState = () => {
    registry.broadcast({ type: 'paidState', state: paid.state() })
    for (const controller of controllers.values()) {
      controller.refreshDictation()
    }
  }
  const refreshKeyPresence = async (): Promise<void> => {
    const isStored = (await credentials.getApiKey()) !== undefined
    if (isStored === isKeyStored) {
      return
    }
    isKeyStored = isStored
    broadcastPaidState()
    tab.refreshStatus()
  }
  // Inline completions (Tab) (M94, PLAN.md D73): the secret read waits for
  // the first view, panel, command or Tab request. Activation with no view
  // or panel and Tab off reads no secret, starts no process and requires no
  // lazy bundle; the openers and the view provider below call this, and the
  // shim calls it on the first enable.
  const ensureKeyPresence = deferredRefresh(refreshKeyPresence)
  // Inline completions (Tab) (M94, PLAN.md D73): the shim. With the setting
  // off, no bundle load, no request, no secret read, no process: dist/tab.js
  // loads only for an explicit Tab command or while the setting is on. Only
  // types and the loader come from the Tab side here, so dist/extension.js
  // carries the small status item, but none of the provider, engine (lane C) or
  // the ledger (lane L). Tab is on by default (owner, 2026-10-04): no
  // turn-on price confirmation; the first request asks D48's question with
  // the price and the daily budget, and nothing is sent before the answer.
  const tabRecentEdits = new Map<string, { readonly uri: vscode.Uri; readonly line: number }>()
  const tabIgnoreListeners = new Set<() => void>()
  const tabIgnoreWatcher = vscode.workspace.createFileSystemWatcher(
    '**/{.gitignore,.cursorignore,.continueignore}',
  )
  const tabIgnoreCleared = () => {
    for (const clear of tabIgnoreListeners) {
      clear()
    }
  }
  const tabDisposables = [
    vscode.workspace.onDidChangeTextDocument((event) => {
      const change = event.contentChanges.at(0)
      if (change === undefined || event.document.uri.scheme !== 'file') return
      {
        const key = event.document.uri.toString()
        tabRecentEdits.delete(key)
        tabRecentEdits.set(key, { uri: event.document.uri, line: change.range.start.line })
        if (tabRecentEdits.size > TAB_CONTEXT_FILES) {
          const oldest = tabRecentEdits.keys().next().value
          if (oldest !== undefined) tabRecentEdits.delete(oldest)
        }
      }
    }),
    tabIgnoreWatcher,
    tabIgnoreWatcher.onDidChange(tabIgnoreCleared),
    tabIgnoreWatcher.onDidCreate(tabIgnoreCleared),
    tabIgnoreWatcher.onDidDelete(tabIgnoreCleared),
  ]
  const isTabWorkspaceRoot = (root: string, absolutePath: string): boolean => {
    if (process.platform === 'win32') {
      const file = absolutePath.toLowerCase()
      const folder = root.toLowerCase()
      return file === folder || file.startsWith(`${folder}${path.sep}`)
    }
    return absolutePath === root || absolutePath.startsWith(`${root}${path.sep}`)
  }
  // Lane K: Tab's hook guard and dispatch bridge load with the lazy Tab
  // bundle on first use; activation only hands the runner factory over.
  const tab = createTabActivation({
    hookDispatch: {
      isHooksEnabled: () => currentSettings().modelApiHooks,
      load: () => hookRunnerFor(false),
    },
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', TAB_BUNDLE_FILE).fsPath,
    log,
    isTabSettingOn: () => currentSettings().modelApiTab,
    tabSettings: () => {
      const settings = currentSettings()
      return {
        tabModel: settings.tabModel,
        tabMaxOutputTokens: settings.tabMaxOutputTokens,
        tabLanguages: settings.tabLanguages,
        tabMultiline: settings.tabMultiline,
        tabTrigger: settings.tabTrigger,
        tabWithCopilot: settings.tabWithCopilot,
        tabDailyBudgetUsd: settings.tabDailyBudgetUsd,
      }
    },
    isPaidOn: () => paid.gate.isOn('tab'),
    isKeyStored: () => isKeyStored,
    isTrusted: isProjectTrusted,
    ensureKeyPresence,
    updateSetting: async (key, value) => {
      await updateSetting(key, value)
    },
    registerCommand: (id, run) => registerLoggedCommand(log, id, run),
    // Links resolved before a file is read (RVM94HU 12).
    realPath: async (absolutePath) => await canonicalPath(absolutePath),
    registerProvider: (provider) =>
      vscode.languages.registerInlineCompletionItemProvider({ scheme: 'file' }, provider),
    setTabOnContext: (isOn) => {
      void vscode.commands.executeCommand('setContext', CONTEXT_KEYS.tabOn, isOn)
    },
    foreignSetting: (section, key) => vscode.workspace.getConfiguration(section).get(key),
    isCopilotExtensionPresent: () =>
      vscode.extensions.getExtension('GitHub.copilot')?.isActive === true ||
      vscode.extensions.getExtension('GitHub.copilot-chat')?.isActive === true,
    filesExclude: (uri) =>
      tabFilesExcludeTable(vscode.workspace.getConfiguration('files', uri).get('exclude')),
    workspaceRoots: (absolutePath) =>
      (vscode.workspace.workspaceFolders ?? [])
        .map((folder) => folder.uri.fsPath)
        .filter((root) => isTabWorkspaceRoot(root, absolutePath))
        .toSorted((a, b) => b.length - a.length),
    // Fail closed and total: a file that cannot be proven absent reads
    // present, so a broken check denies (never widens) what Tab reads and
    // never rejects the completion.
    ignoreFileExists: hasIgnoreFile,
    runGit: (args, cwd) =>
      runGit(args, cwd, undefined, undefined, () => {
        if (!isProjectTrusted()) {
          throw new Error(UI_TEXT.tabStatusUntrusted)
        }
      }),
    onIgnoreFilesChanged: (clear) => {
      tabIgnoreListeners.add(clear)
      return {
        dispose: () => {
          tabIgnoreListeners.delete(clear)
        },
      }
    },
    recentEdits: () => {
      const edits: { readonly uri: vscode.Uri; readonly line: number }[] = []
      for (const edit of tabRecentEdits.values()) edits.unshift(edit)
      return edits
    },
    onDidChangeTextDocument: (listener) => vscode.workspace.onDidChangeTextDocument(listener),
    activeLanguageId: () => vscode.window.activeTextEditor?.document.languageId,
    knownLanguages: async () => await vscode.languages.getLanguages(),
    confirmCopilotDisable: async (languageId) => {
      const turnOff = fill(UI_TEXT.tabMenuCopilotOff, { language: languageId })
      return (
        (await vscode.window.showWarningMessage(
          fill(UI_TEXT.tabCopilotConfirmTitle, { language: languageId }),
          { modal: true, detail: fill(UI_TEXT.tabCopilotConfirmDetail, { language: languageId }) },
          turnOff,
        )) === turnOff
      )
    },
    disableCopilotFor: async (languageId) => {
      const config = vscode.workspace.getConfiguration('github.copilot')
      const current = config.get<unknown>('enable')
      const table: Record<string, unknown> = {}
      if (typeof current === 'object' && current !== null) {
        for (const [key, val] of Object.entries(current)) {
          table[key] = val
        }
      }
      table[languageId] = false
      await config.update('enable', table, vscode.ConfigurationTarget.Global)
    },
    // The conversation in view opens Account & usage; with none, the sidebar
    // comes forward and opens it (RVM94HU 21).
    openAccountUsage: async () => {
      const surface = registry.active
      if (surface === undefined) {
        await openSidebar()
      } else {
        surface.reveal()
      }
      registry.active?.post({ type: 'openUsage' })
    },
    runCommand: async (command) => {
      await vscode.commands.executeCommand(command)
    },
    table: () => UI_TEXT,
    locale: () => uiLocale(),
    snoozeStore: {
      readSnoozedUntil: () => {
        const end = context.globalState.get<unknown>(TAB_SNOOZE_STATE_KEY)
        return typeof end === 'number' && Number.isFinite(end) ? end : undefined
      },
      writeSnoozedUntil: async (endMs) => {
        await context.globalState.update(TAB_SNOOZE_STATE_KEY, endMs)
      },
      nowMs: () => Date.now(),
    },
    // The bundle builds its engine (lane C) and its spend gate over this
    // window's ledger file (lane L) from these. The key client is the one
    // M44 loads on its first paid use; it is read only on a Tab request.
    services: {
      // The engine's guard runs last, synchronously, inside the client's send
      // path (RVM94KR2 4).
      stream: (body, signal, budget, admit) =>
        keyClient().streamResponse(body, signal, undefined, budget, admit),
      // M95c part 7: a `provider/model` Tab model resolves through the
      // configured providers; a completion sends no tools, so the agent
      // turn's tool-calling gate is opted out.
      resolveByo: async (ref) => {
        const client = await subscriptionFeatures().createClient(keyClient())
        const models = client.models
        if (models === undefined) throw new Error(fill(UI_TEXT.providerUnknown, { provider: ref }))
        return await models.resolve(ref, { requireTools: false })
      },
      // M94 goal (D121): the provider's maximum output for the model,
      // answered by the key client beside the stream (the policy and
      // record modules load with the backend, never at activation).
      recordMaxOutputTokens: (model: string) => keyClient().recordMaxOutputTokens(model),
      ledgerDirectory: path.join(context.globalStorageUri.fsPath, TAB_LEDGER_DIR),
      windowId: crypto.randomUUID(),
      onSent: () => {
        paid.usage.addTabRequest()
      },
      onUsage: (model, usage) => {
        paid.usage.addTabUsage(model, usage)
      },
    },
    // Account & usage's Tab row follows the ledger's day (RVM94HU 23).
    onTodayTotalChanged: () => {
      broadcastPaidState()
    },
    createStatus: (deps, showMenu) => createTabStatusItem(deps, showMenu),
    notifyBudgetReached: (spent, budget) => {
      void (async () => {
        const table = UI_TEXT
        const answer = await vscode.window.showWarningMessage(
          fill(table.tabBudgetReachedDetail, {
            spent: formatUsd(spent),
            budget: formatUsd(budget),
          }),
          table.openSettings,
        )
        if (answer === table.openSettings) {
          await vscode.commands.executeCommand(
            VSCODE_COMMANDS.openSettings,
            'museSpark.tabDailyBudgetUsd',
          )
        }
      })()
    },
    // D48's question (Q-M94a), keyed by model and price (RVM94KR2): the
    // first request for a key asks with its rates and today's budget; Deny
    // snoozes the window. A kept or window grant counts only for its key.
    // The provider builds it inside the lazy bundle; activation only hands
    // these deps over, so the question costs activation nothing.
    consentDeps: {
      ask: async (model, byo) =>
        await paid.consent.askScope({
          feature: 'tab',
          modelId: model,
          budgetUsd: currentSettings().tabDailyBudgetUsd,
          ...(byo !== undefined && { byo }),
        }),
      isOn: () => paid.gate.isOn('tab'),
      isRemembered: () => paid.consent.isRemembered('tab'),
      windowOnceToken: () => paid.consent.windowOnceToken('tab'),
      revocations: () => paid.consent.revocations('tab'),
      readAlways: () => context.workspaceState.get<unknown>(TAB_CONSENT_STATE_KEY),
      writeAlways: async (record) => {
        await context.workspaceState.update(TAB_CONSENT_STATE_KEY, record)
      },
      log,
    },
  })
  tabDisposables.push(
    new vscode.Disposable(() => {
      tab.dispose()
    }),
  )
  // Tab on at startup (the default): the provider is registered now, and
  // the secret read and dist/tab.js wait for the first request (RVM94HU 7).
  tab.refresh()
  for (const disposable of tabDisposables) {
    context.subscriptions.push(disposable)
  }
  // Voice dictation (M9): the OS recogniser behind the composer's microphone.
  let dictation: DictationSetup = unavailableMicrophone()
  if (dictationServices !== undefined) {
    const services = dictationServices
    dictation = services.createDictationSetup(
      {
        platform: process.platform,
        systemRoot: process.env['SystemRoot'],
        helperDir: path.join(context.extensionPath, DICTATION_HELPER_DIR),
      },
      log,
      services.voiceLoader({
        bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', VOICE_BUNDLE_FILE).fsPath,
        log,
      }),
      services.voiceLinuxLoader({
        bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', VOICE_LINUX_BUNDLE_FILE)
          .fsPath,
        log,
      }),
      {
        storageRoot: context.globalStorageUri.fsPath,
        register: (disposable) => {
          context.subscriptions.push(disposable)
        },
      },
      {
        ...remoteHostNames,
        isLinuxModelEnabled: () => currentSettings().linuxDictationModel,
        registerConfigListener: (listener) => {
          const subscription = vscode.workspace.onDidChangeConfiguration((event) => {
            if (event.affectsConfiguration(`${SETTINGS_SECTION}.linuxDictationModel`)) listener()
          })
          context.subscriptions.push(subscription)
          return subscription
        },
        showError: (message) => {
          void vscode.window.showErrorMessage(message)
        },
        askDownloadConsent: async (sizes, directory, signal) => {
          if (signal.aborted) return false
          const download = { title: UI_TEXT.browserRuntimeDownload }
          const decline = { title: UI_TEXT.browserRuntimeNotNow, isCloseAffordance: true }
          // One card for both downloads (PLAN.md D140): the helper's size is
          // the measured first-download approximation; the pins enforce the
          // exact per-file sizes at download.
          const asked = vscode.window.showInformationMessage(
            fill(UI_TEXT.linuxDictationDownloadTitle, {
              helperSize: `~${formatBytes(sizes.helperDownloadBytes)}`,
              size: formatBytes(sizes.bytes),
            }),
            {
              modal: true,
              detail: fill(UI_TEXT.linuxDictationDownloadDetail, { location: directory }),
            },
            download,
            decline,
          )
          return (
            (await unlessAborted(Promise.resolve(asked), signal)) === download && !signal.aborted
          )
        },
      },
    )
  }
  const stopHardware = createHardwareStopRunner({
    platform: process.platform,
    systemRoot: process.env['SystemRoot'],
    log: (message) => {
      log.trace(message)
    },
  })
  const backend = new MuseCodeBackendManager({
    hardwareContext,
    runHardwareStop: async (stop) => {
      const result = await stopHardware(stop)
      if (result.exitCode !== 0) throw new Error(UI_TEXT.hardwareRefused)
    },
    shellJobAssembly: () => windowsJobAssembly?.() ?? Promise.resolve(undefined),
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', MUSE_CODE_BUNDLE_FILE).fsPath,
    usageRecording,
    beforeWorkspaceHostStart: async () => {
      await checkpoints.markNativeBackend()
    },
    // The watchdog (CLI recovery): a Muse Code that answers nothing is
    // restarted, at once when no turn runs on it, else when the user says
    // with the Restart of the notice its panel shows.
    unresponsive: {
      isTurnRunning: () => {
        for (const controller of controllers.values()) {
          if (controller.isTurnRunningOn('museCode')) {
            return true
          }
        }
        return false
      },
      restart: () => restartBackend('Muse Code stopped answering', false, true),
      sayRestarted: () => {
        for (const controller of controllers.values()) {
          controller.museCodeStoppedAnswering(true)
        }
      },
      offerRestart: () => {
        for (const controller of controllers.values()) {
          controller.museCodeStoppedAnswering(false)
        }
      },
    },
    log,
    extensionVersion: version,
    getConfiguredBinaryPath: () => currentSettings().museBinaryPath,
    getEnvironmentVariables: () => currentSettings().environmentVariables,
    workspaceRoot,
    getShellSandbox: () => currentSettings().shellSandbox,
    getSandboxNetwork: () => currentSettings().sandboxNetwork,
    userProfileDir: process.env['USERPROFILE'],
    isWorkspaceTrusted: isProjectTrusted,
    getProxySettings: () =>
      readProxySettings(vscode.workspace.getConfiguration(HTTP_SETTINGS_SECTION)),
    isFastPathOff: () => currentSettings()['judge.fastPathOff'],
  })
  // The sandbox-off warning (musecode-write-asks): once per window, in the
  // first Muse Code conversation that starts on a host without the sandbox.
  let hasShownSandboxOffNotice = false
  const shouldWarnSandboxOff = (): boolean => {
    const isFirst = !hasShownSandboxOffNotice
    hasShownSandboxOffNotice = true
    return isFirst
  }
  // Muse Code's own settings and trace logs (M14): read, never written; the
  // config root as the CLI sees it, `museSpark.environmentVariables` included.
  const museConfig = () => ({
    platform: process.platform,
    homeDir: homedir(),
    xdgConfigHome: environmentValue(
      backend.childEnvironment(),
      process.platform,
      'XDG_CONFIG_HOME',
    ),
  })
  const delegationMode = () =>
    readDelegationMode({ ...museConfig(), readTextFile: readTextFileSync })
  const workflowTriggerMode = () =>
    readWorkflowTriggerMode({ ...museConfig(), readTextFile: readTextFileSync })
  /**
  Stops both hosts (PLAN.md D25), or Muse Code alone for fault recovery.
  The affected conversations hear it first: a
  running turn is cancelled, and unless they end (sign-out, shutdown) the
  next message resumes the same session on the new host.
  */
  const restartBackend = async (
    reason: string,
    isConversationEnding = false,
    isMuseCodeOnly = false,
  ): Promise<void> => {
    log.info(`Restarting ${isMuseCodeOnly ? 'Muse Code' : 'the backends'}: ${reason}`)
    await restartConversationBackends(
      controllers.values(),
      backend,
      modelApi,
      isConversationEnding,
      isMuseCodeOnly,
    )
  }
  /**
  Muse Code alone, afresh (CLI recovery): a notice's Restart (a fault's,
  the watchdog's) and "Muse Spark: Restart Muse Code". A running turn is
  stopped; the new host starts at once, and each conversation resumes
  with its next message.
  */
  const restartMuseCode = async (reason: string): Promise<void> => {
    await restartBackend(reason, false, true)
    for (const controller of controllers.values()) {
      controller.warmUp()
    }
  }
  /**
  The CLI in a terminal (`muse logout`, `muse mcp login`, Open in
  Terminal), with `museSpark.environmentVariables` as `muse serve` gets
  them, so it reads the same config home (the review of PR #49).
  */
  const runCliInTerminal = async (
    cliPath: string,
    args: readonly string[],
    options: TerminalLaunchOptions,
  ): Promise<void> => {
    await backend.startWorkspaceCommand(() => {
      runInTerminal(
        cliPath,
        args,
        options,
        terminalEnvironment(currentSettings().environmentVariables, process.platform),
      )
    }, nativeStarts.signal)
  }
  // Tool outputs open as read-only documents (M15), the tab named through the
  // URI path as Claude Code names its own ("PowerShell tool output (a1b2c3)");
  // every one stays readable after its tab is reopened.
  // An export's preview (M84) and the import preview (M83) open the same way:
  // read-only, never on disk.
  const outputDocuments = new OutputDocumentStore()
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(OUTPUT_DOCUMENT_SCHEME, {
      provideTextDocumentContent: (uri) => outputDocuments.get(uri.query) ?? '',
    }),
  )
  const openDocument = async (title: string, content: string): Promise<void> => {
    const id = outputDocuments.add(content)
    const uri = vscode.Uri.from({ scheme: OUTPUT_DOCUMENT_SCHEME, path: `/${title}`, query: id })
    const document = await vscode.workspace.openTextDocument(uri)
    await vscode.window.showTextDocument(document, { preview: true })
  }

  // Skills, imports and export (M30): the CLI by absolute path, in the
  // environment `muse serve` gets, from the workspace root.
  const cliFeatures = createCliFeatures({
    editFile: async (fsPath, work) =>
      await withCheckpointEditAt(
        checkpoints,
        log,
        backend.workspaceActionGuard(nativeStarts.signal),
        {
          root: checkpointRoot?.canonicalRoot ?? workspaceRoot,
          displayRoot: workspaceRoot,
          platform: process.platform,
        },
        fsPath,
        work,
      ),
    // Import from other agents (M83): its project writes hold the checkpoint
    // lease and storage guard under the window's guard for this root,
    // and count for the session that was live when the import began.
    agentImport: {
      isActive: () => !nativeStarts.signal.aborted,
      signal: nativeStarts.signal,
      isProjectTrusted,
      isProjectHeld: () => windowHold.isHeld,
      currentRoot: firstFolderPath,
      captureOwner: () => {
        const active = registry.active
        return active === undefined
          ? undefined
          : controllers
              .get(active.id)
              ?.captureExternalEditOwner((session) => modelApi.captureExternalEditOwner(session))
      },
      beginEdit: (file, owner) => modelApi.beginExternalEdit(owner, [file]),
      editProject: async (work) => {
        const check = backend.workspaceActionGuard(nativeStarts.signal, workspaceRoot)
        return await withCheckpointEdit(checkpoints, log, check, async () => await work(check))
      },
      beforeProjectWrite: (absolutePath) => {
        checkpoints.refuseStorageWrite(absolutePath)
      },
      bundle: agentImportLoader({
        bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', AGENT_IMPORT_BUNDLE_FILE)
          .fsPath,
        log,
      }),
    },
    runCli: (args, timeoutMs) => {
      const resolution = backend.resolveLaunch()
      return resolution.ok
        ? backend.startWorkspaceCommand(
            () =>
              runProcess(
                { command: resolution.launch.command, args },
                timeoutMs,
                workspaceRoot,
                backend.childEnvironment(),
                nativeStarts.signal,
                backend.workspaceActionGuard(nativeStarts.signal),
              ),
            nativeStarts.signal,
          )
        : undefined
    },
    // `muse mcp login|logout` (M31): the CLI's own launcher in a terminal,
    // where its browser sign-in and prompts are seen.
    runCliInTerminal: async (args, terminalName) => {
      const resolution = backend.resolveLaunch()
      if (!resolution.ok) {
        return false
      }
      await runCliInTerminal(resolution.launch.cliPath, args, {
        name: terminalName,
        cwd: workspaceRoot,
      })
      return true
    },
    museSettingsPath: () => museSettingsPath(museConfig()),
    workspaceRoot,
    openPreview: openDocument,
    restartBackend: () => restartBackend('asked for after a skills or MCP change'),
    // On the Model API backend the MCP servers view shows them as this
    // window runs them (M50).
    modelApiMcp: () =>
      auth.current.backend === 'modelApi' ? () => modelApi.mcpSnapshot() : undefined,
    modelApiMcpAccept: () =>
      auth.current.backend === 'modelApi' ? (server) => modelApi.acceptMcpTools(server) : undefined,
    modelApiHooks: () =>
      auth.current.backend === 'modelApi' ? currentSettings().modelApiHooks : undefined,
    openLog: () => {
      channel.show(true)
    },
    isProjectTrusted,
    isProjectHeld: () => windowHold.isHeld,
    openDocument,
    log,
  })
  const conversationGit = conversationGitLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', CONVERSATION_GIT_BUNDLE_FILE)
      .fsPath,
    log,
  })
  const worktrees = createWorktreeFeatures({
    isWorkspaceTrusted: isProjectTrusted,
    workspaceRoot,
    runGit: (args, cwd, timeoutMs, beforeRun) => runGit(args, cwd, timeoutMs, undefined, beforeRun),
    mutationGit: (args, cwd, timeoutMs, beforeRun) =>
      backend.startWorktreeMutation(
        cwd,
        (ownedCwd) => runGit(args, ownedCwd, timeoutMs, undefined, beforeRun),
        nativeStarts.signal,
      ),
    registry: worktreeRegistry,
    log,
  })
  const sandbox = new SandboxSetup({
    platform: process.platform,
    systemRoot: process.env['SystemRoot'],
    resolveLaunch: () => backend.resolveLaunch(),
    run: async (invocation, timeoutMs) =>
      await backend.startWorkspaceCommand(
        async () =>
          await runProcess(
            invocation,
            timeoutMs,
            workspaceRoot,
            backend.childEnvironment(),
            nativeStarts.signal,
            backend.workspaceActionGuard(nativeStarts.signal),
          ),
        nativeStarts.signal,
      ),
    showWarning: async (message, ...choices) =>
      await vscode.window.showWarningMessage(message, ...choices),
    showInformation: (message) => {
      void vscode.window.showInformationMessage(message)
    },
    isPromptSuppressed: () =>
      context.globalState.get<boolean>(GLOBAL_STATE_KEYS.sandboxPromptSuppressed) === true,
    suppressPrompt: async () => {
      await context.globalState.update(GLOBAL_STATE_KEYS.sandboxPromptSuppressed, true)
    },
    log,
  })
  // Muse Code's account methods run on a short-lived host of their own (M55,
  // D26): the device sign-in, `account/read` and `account/logout`.
  const connectAccountHost = (signal: AbortSignal) =>
    connectAccountSession(backend, version, log, workspaceRoot, signal)
  // The short-lived account/read and account/logout hosts end with the window.
  const accountHosts = new AccountHosts(connectAccountHost, log)
  const cliAccount = new CliAccount({
    platform: process.platform,
    credentialFilePath: () => backend.credentialFilePath(),
    probe: () => accountHosts.probe(),
    log,
  })
  /** The CLI's own credential without a question to the CLI on macOS: META_API_KEY or its sign-in. */
  const hasCliSession = async () =>
    backend.hasEnvironmentKey() || isCliSignedIn(await cliAccount.signIn(false))
  const scheduleWorkspace: { value?: ReturnType<typeof scheduleWindowWorkspace> } = {}
  const refreshScheduleWorkspace = () => {
    scheduleWorkspace.value?.refresh()
  }
  // AuthService and the credential read load with the auth bundle
  // (dist/auth.js) the first time a credential path needs them; activation
  // keeps only the loader and this facade, and no credential operation runs
  // at startup.
  const authBundle = authBundleLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', AUTH_BUNDLE_FILE).fsPath,
    log,
  })
  let authInstance: AuthService | undefined
  const loadAuth = (): AuthService =>
    (authInstance ??= authBundle().createAuthService({
      l10n: { table: UI_TEXT, locale: uiLocale() },
      // The flight recorder runs from activation (lane REPORTFLOW, PLAN.md
      // M93): sign-in starts and ends, the CLI probe and the backend
      // resolution land before any conversation exists.
      report: (kind, code) => {
        reports.record(kind, code)
      },
      getPlanAccount: async () =>
        subscriptions === undefined &&
        (await context.secrets.get(`${PROVIDER_SECRET_PREFIX}chatgpt`)) === undefined &&
        (await context.secrets.get(`${PROVIDER_SECRET_PREFIX}grok`)) === undefined
          ? undefined
          : await subscriptionFeatures().planAccount(),
      backend: {
        resolveCli: () => {
          // The sign-in gate's check is an explicit re-look: an install is noticed at once.
          backend.invalidateLaunch()
          const resolution = backend.resolveLaunch()
          return resolution.ok
            ? { ok: true, cliPath: resolution.launch.cliPath }
            : {
                ok: false,
                reason: `${resolution.reason} ${fill(UI_TEXT.cliSearched, { paths: resolution.searched.join(', ') })}`,
              }
        },
        cliSignIn: (isUserAction) => cliAccount.signIn(isUserAction),
        abandonCliProbe: () => {
          cliAccount.abandonProbe()
        },
        forgetCliAnswers: () => {
          cliAccount.forgetAnswers()
        },
        credentialFilePath: () => backend.credentialFilePath(),
        credentialFileModifiedAt: () => modifiedAt(backend.credentialFilePath()),
        hasEnvironmentKey: () => backend.hasEnvironmentKey(),
        getBackendMode: () => currentSettings().backend,
        restartBackend: (isConversationEnding) =>
          restartBackend('authentication changed', isConversationEnding),
        logOutCli: async () => (await accountHosts.logOut()) === 'confirmed',
      },
      credentials,
      logoutHold: {
        get: () => context.globalState.get<boolean>(GLOBAL_STATE_KEYS.cliLogoutHold) === true,
        set: (isHeld) => context.globalState.update(GLOBAL_STATE_KEYS.cliLogoutHold, isHeld),
      },
      runInTerminal: async (cliPath, args) => {
        await runCliInTerminal(cliPath, args, {
          name: UI_TEXT.museLoginTerminalName,
          cwd: undefined,
        })
      },
      installCommand:
        process.platform === 'win32' ? MUSE_INSTALL_COMMANDS.win32 : MUSE_INSTALL_COMMANDS.posix,
      runInstallerInTerminal: async () => {
        await backend.startWorkspaceCommand(() => {
          const isWindows = process.platform === 'win32'
          const windowsShell = isWindows ? windowsTerminalShell({}) : undefined
          const shellPath = isWindows ? windowsShell?.shellPath : POSIX_TERMINAL_SHELL
          const terminal = vscode.window.createTerminal({
            name: UI_TEXT.installStartAction,
            ...(shellPath !== undefined && { shellPath }),
            ...(windowsShell !== undefined && { env: windowsShell.env }),
          })
          terminal.show(true)
          terminal.sendText(isWindows ? MUSE_INSTALL_COMMANDS.win32 : MUSE_INSTALL_COMMANDS.posix)
        }, nativeStarts.signal)
      },
      runDeviceSignIn: (signal, onCode) =>
        runDeviceSignIn({
          connect: connectAccountHost,
          credentialFileModifiedAt: () => modifiedAt(backend.credentialFilePath()),
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          now: Date.now,
          signal,
          onCode,
          log,
        }),
      promptForApiKey,
      broadcast: (message) => {
        registry.broadcast(message)
        if (message.type !== 'authState') {
          return
        }
        // authState names a sign-in backend, never an external orchestrator
        // host (D250); the wire kind is wider than sign-in, so narrow here.
        const signInBackend = message.backend === 'external' ? undefined : message.backend
        if (signInBackend !== undefined) {
          const scoped =
            usageRecording.scopeLimits?.({
              accountId: ACCOUNT_DEFAULT_ID,
              generation: estimatorOwnerGeneration(),
              backend: signInBackend,
            }) ?? usageRecording
          MuseCodeBackendManager.usageRecording = scoped
          ModelApiBackendManager.usageRecording = scoped
        }
        paidBackend = signInBackend
        broadcastPaidState()
        // A key pasted or signed out of changes what the Muse Code backend offers (M44).
        refreshScheduleWorkspace()
        void refreshKeyPresence()
        // The backend decides which engine the microphone uses (M35).
        for (const controller of controllers.values()) {
          controller.refreshDictation()
          controller.scheduleWorkspaceChanged()
        }
        if (message.status === 'signedIn') {
          // A panel that opened cold (first open during the auth check, a
          // later sign-in) never warmed: its host starts now, as when the
          // panel opens, and the pill leaves "Starting Muse Code…".
          for (const controller of controllers.values()) {
            controller.warmUpAfterSignIn()
          }
        }
        // The walkthrough's sign-in step completes on this context key.
        void vscode.commands.executeCommand(
          VSCODE_COMMANDS.setContext,
          CONTEXT_KEYS.signedIn,
          message.status === 'signedIn',
        )
      },
      sleep: (ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms)
        }),
      now: () => Date.now(),
      log,
    }))
  const auth: AuthPort & Pick<AuthService, 'stopSignIn'> = {
    get current() {
      return loadAuth().current
    },
    get backend() {
      return loadAuth().backend
    },
    get admissionGeneration() {
      return loadAuth().admissionGeneration
    },
    toMessage: () => loadAuth().toMessage(),
    signIn: (method) => loadAuth().signIn(method),
    installMuseCode: () => loadAuth().installMuseCode(),
    cancelSignIn: () => {
      loadAuth().cancelSignIn()
    },
    signOut: (options) => loadAuth().signOut(options),
    refresh: (isUserAction) => loadAuth().refresh(isUserAction),
    checkAgain: () => loadAuth().checkAgain(),
    markAuthRequired: (reason) => loadAuth().markAuthRequired(reason),
    markBackendError: (detail) => loadAuth().markBackendError(detail),
    stopSignIn: () => loadAuth().stopSignIn(),
  }
  let estimatorProviderGeneration = 0
  const estimatorOwnerGeneration = () =>
    `${String(auth.admissionGeneration)}.${String(estimatorProviderGeneration)}`
  // Where surviving observation producers read their current owner for every
  // observation: a credential change retires the old generation, and live
  // producers publish under the new one without being replaced.
  const estimatorUsageScope = (): { accountId: string; generation: string } => ({
    accountId: ACCOUNT_DEFAULT_ID,
    generation: estimatorOwnerGeneration(),
  })
  MuseCodeBackendManager.usageScope = estimatorUsageScope
  ModelApiBackendManager.usageScope = estimatorUsageScope
  // Edge 3: the generation answers "who pays", not "which bytes". Any
  // secret write reaches this listener, so it compares the identity behind
  // the credential, not the bytes: a refreshed token for the same account
  // is the same owner (no change), while a replaced or removed key or a
  // signed-out or switched account retires the generation. Producers read
  // the live generation per read, so nothing keeps publishing under the
  // replaced credential.
  const providerGeneration = createProviderGenerationTracker({
    secrets: context.secrets,
    onGenerationChanged: () => {
      estimatorProviderGeneration += 1
    },
    log,
  })
  // Baseline the stable keys without bumping; dynamic provider keys bump
  // fail-safe on first sight (their prior identity is unknown).
  void providerGeneration.seed([SECRET_KEYS.modelApiKey, `${PROVIDER_SECRET_PREFIX}chatgpt`])
  context.subscriptions.push(
    context.secrets.onDidChange((event) => {
      void providerGeneration.noteSecretChanged(event.key)
    }),
  )
  // The window closing ends the account hosts, then the browser sign-in
  // (awaited, so its host is closed too), then the backends (the review of
  // PR #49).
  let phoneCompanion: PhoneCompanionPanel | undefined
  lifecycle.shutdown = async () => {
    try {
      nativeStarts.abort()
      accountHosts.close()
      await phoneCompanion?.dispose()
      await promptHost?.dispose()
      await auth.stopSignIn()
      await restartBackend('the window is closing', true)
    } finally {
      await Promise.allSettled(controllerDisposals)
      await usageRecording.flush()
    }
  }

  const editorContext = new EditorContextTracker({
    broadcast: (summary) => {
      registry.broadcast({ type: 'editorContext', context: summary })
    },
  })
  const listWorkspaceFiles = createWorkspaceFileLister({
    workspaceRoot: workspaceRoot ?? '',
    respectGitIgnore: () => currentSettings().respectGitIgnore,
    isWorkspaceTrusted: isProjectTrusted,
    runGit,
    findFiles: findWorkspaceFiles,
    log,
  })
  // Best-of-N's git, admitted at the native entry by the same project trust
  // as the rest: none while someone else's pull request holds the window (M71).
  const runBestOfNGit: typeof automaticBestOfNGit = (args, cwd, timeoutMs, input, beforeRun) =>
    automaticBestOfNGit(
      args,
      cwd,
      timeoutMs,
      input,
      Object.assign(
        () => {
          if (!isProjectTrusted()) {
            throw new Error(
              windowHold.isHeld ? UI_TEXT.worktreeHeldShell : UI_TEXT.bestOfNNeedsTrust,
            )
          }
          beforeRun?.()
        },
        { prepare: beforeRun?.prepare },
      ),
    )
  // The C# of both Windows job helpers, shipped beside the bundle (PLAN.md D6).
  const readJobSource = jobSourceReader(context.extensionPath)
  const windowsJobAssembly = windowsJobHelper(shellJobAssembly, storageRoot, readJobSource, log)
  const windowsMcpJob = windowsJobHelper(mcpJobExecutable, storageRoot, readJobSource, log)
  // Amp and OpenCode plugin children (M91b): on Windows, M50's kill-on-close
  // job launcher, prepared afresh after a failure.
  const pluginJobs = pluginContainment({
    shellJobAssembly: windowsJobAssembly,
    platform: process.platform,
    newJobExecutable: () => windowsJobHelper(mcpJobExecutable, storageRoot, readJobSource, log),
    now: () => Date.now(),
    log: (message) => {
      log.warn(message)
    },
    // The person's own plugin bounds (D121: each 0 is none of ours).
    maxFailures: () => currentSettings().pluginMaxFailures,
    maxMemoryMiB: () => currentSettings().pluginChildMaxMemoryMiB,
  })
  const shellEnvironmentOf = (): NodeJS.ProcessEnv =>
    withTerminalOverrides(
      process.env,
      vscode.workspace
        .getConfiguration(TERMINAL_ENV_SECTION)
        .get<Record<string, string | null>>(TERMINAL_ENV_KEYS[terminalPlatform()]) ?? {},
      process.platform,
      workspaceRoot,
    )
  // The workspace's files and a shell (M7): the Model API backend's tools,
  // and the files the ide server's image tools read and write (M44).
  const toolIo = createToolIo({
    hardwareContext,
    platform: process.platform,
    listFiles: listWorkspaceFiles,
    ...(workspaceRoot !== undefined && { workspaceRoot }),
    systemRoot: process.env['SystemRoot'],
    // The user's terminal environment settings apply to the shell tool as
    // they do to VS Code's terminal (PLAN.md D25).
    env: shellEnvironmentOf,
    passEnvironmentVariables: () => currentSettings()['shell.passEnvironmentVariables'],
    agentFence: () =>
      vscode.workspace.getConfiguration('museSpark').inspect<boolean>('vault.agentFence')
        ?.globalValue ?? true,
    searchWorkerPath: vscode.Uri.joinPath(context.extensionUri, 'dist', SEARCH_WORKER_FILE).fsPath,
    log: (message) => {
      log.warn(message)
    },
    // Each Windows command in a job object of its own, so a Stop ends
    // everything it started (PLAN.md M27).
    shellJobAssembly: windowsJobAssembly,
    // The open editors with unsaved changes to a file (PLAN.md D27).
    unsavedFiles: () =>
      vscode.workspace.textDocuments
        .filter((document) => document.isDirty && document.uri.scheme === FILE_SCHEME)
        .map((document) => document.uri.fsPath),
    hookMaxRunningCommands: () => currentSettings().hooksMaxRunningCommands,
  })
  // The window's tool io: no tool writes the checkpoint storage, and every
  // command is workspace activity. It records nothing: each Model API turn
  // writes through its own io, made over this one (M86, below).
  const checkpointedIo = withCheckpointStorageGuard(toolIo, checkpoints)
  // The verify loop (M68, PLAN.md D49): what the language servers report on
  // edited files, which only an editor showing a file makes them do, and the
  // formatter over the Model API backend's edits.
  const verifyEditor = createDeferredVerifyEditor(
    {
      platform: process.platform,
      log,
      workspaceRoot,
      realPath: canonicalPath,
    },
    vscode.Uri.joinPath(context.extensionUri, 'dist').fsPath,
  )
  context.subscriptions.push(verifyEditor)
  const diagnostics = diagnosticsTool({
    getDiagnostics: collectDiagnostics,
    workspaceRoot,
    platform: process.platform,
    relativeInRoot: (absolutePath) => relativePathInWorkspace(vscode.Uri.file(absolutePath)),
    settleFile: (absolutePath, signal) => verifyEditor.settleFile(absolutePath, signal),
  })
  // Images for Muse Code (M44, PLAN.md D37): made here with the stored key,
  // never by `muse serve`, each one confirmed with its price.
  const requestPacingOwner = {}
  const keyClient = modelApiClientLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', MODEL_API_BUNDLE_FILE).fsPath,
    log,
    client: {
      pacingOwner: requestPacingOwner,
      fetch: liveFetch,
      baseUrl: MODEL_API_BASE_URL,
      apiKey: () => credentials.getApiKey(),
      personCap,
      // Lane PR225W1: no `sleep` here — the transport waits with
      // `abortableSleep`, so a Stop clears the wait's own timer.
      now: () => Date.now(),
      random: () => Math.random(),
      log,
    },
  })
  const editorChat = registerEditorChat({
    globalState: context.globalState,
    extensionPath: context.extensionPath,
    table: l10n,
    log,
    recording: usageRecording,
    allowed: () => !currentSettings().confidentialWorkspace,
    models: async () => {
      const client = await subscriptionFeatures().createClient(keyClient())
      if (client.models === undefined) throw new Error(UI_TEXT.editorChatRefused)
      return client.models
    },
  })
  context.subscriptions.push(editorChat)
  const ideTools = [diagnostics]
  // Web fetch (M69, PLAN.md D49): resolved, checked and pinned here, for the
  // Model API backend's `web_fetch` and Muse Code's `mcp__ide__webFetch`.
  // The fetch is dist/webFetch.js (D6), required on the first use; HTML is
  // converted on a worker of its own bundle, started for each page.
  const webFetchBundle = webFetchLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', WEB_FETCH_BUNDLE_FILE).fsPath,
    log,
  })
  const webFetch = lazyWebFetcher(
    webFetchBundle,
    log,
    pageConverter(vscode.Uri.joinPath(context.extensionUri, 'dist', PAGE_WORKER_FILE).fsPath, log),
  )
  const isWebFetchAllowedOnce = oneQuestionPerUrl(isWebFetchAllowed)
  // The browser check (M81 A1, PLAN.md D49): the Model API backend's
  // `browser_check` and Muse Code's `mcp__ide__browserCheck`, on the pinned
  // headless shell the runtime bundle downloads after the user's consent
  // and verifies, run in the check's own bundle; both bundles load on first
  // use, and every check under way ends with the window. The widened hosts
  // and the runtime setting are the user's machine-scoped settings, read at
  // each use; a change to either, or to trust, is read by checks under way.
  const browserStorage = context.globalStorageUri.fsPath
  const browserChecks = new BrowserChecks({
    checkBundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', BROWSER_CHECK_BUNDLE_FILE)
      .fsPath,
    runtimeBundlePath: vscode.Uri.joinPath(
      context.extensionUri,
      'dist',
      BROWSER_RUNTIME_BUNDLE_FILE,
    ).fsPath,
    storageDir: browserStorage,
    log,
    runtimeMode: () => currentSettings().browserCheckRuntime,
    askConsent: runtimeConsent(browserStorage),
    onAdmissionChange: (listener) => {
      const subscriptions = [
        vscode.workspace.onDidChangeConfiguration(listener),
        vscode.workspace.onDidGrantWorkspaceTrust(listener),
      ]
      return () => {
        for (const subscription of subscriptions) {
          subscription.dispose()
        }
      }
    },
  })
  context.subscriptions.push(browserChecks)
  const devOrigins = browserDevOrigins(
    context.globalState,
    () => currentSettings().browserCheckExtraHosts,
  )
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(`${SETTINGS_SECTION}.browserCheckExtraHosts`)) {
        void devOrigins.change().catch(() => {
          log.warn('Browser check: origin confirmation failed')
        })
      }
    }),
  )
  const browserCheck: BrowserCheckHost = {
    check: browserChecks.check,
    extraHosts: devOrigins.read,
    isOffered: () => browserChecks.isOffered(),
  }
  const isIdeBrowserCheckOffered = (): boolean =>
    browserChecks.isOffered() &&
    isIdeWebFetchOffered(vscode.workspace.isTrusted, currentSettings().sandboxNetwork)
  // The vault commands register with the Models & Agents panel features
  // below, once the broker-backed section factory is bound.
  context.subscriptions.push(
    vscode.commands.registerCommand(COMMAND_IDS.downloadBrowserCheckRuntime, async () => {
      await downloadBrowserRuntime(browserChecks, isIdeBrowserCheckOffered)
    }),
  )
  const isBrowserCheckAllowedOnce = oneQuestionPerUrl(isBrowserCheckAllowed, browserScopeKey)
  // Code intelligence over VS Code's language services (M67, PLAN.md D49):
  // native tools on the Model API backend, `ide` tools for Muse Code. Only
  // with a folder open, since every path is the workspace's.
  const languageServices = vscodeLanguageServices()
  const codeIntel =
    workspaceRoot === undefined
      ? undefined
      : {
          service: languageServices,
          workspaceRoot,
          platform: process.platform,
          io: toolIo,
          now: () => Date.now(),
        }
  // Their answers are dist/codeIntel.js (D6), required on the first call.
  const codeIntelBundle = codeIntelLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', CODE_INTEL_BUNDLE_FILE).fsPath,
    log,
  })
  // The deterministic legal scan (M97, PLAN.md D76): dist/legalScan.js (D6),
  // required on the first scan; the tool list stays at activation.
  const paidLegalExplanation = legalExplanationLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', LEGAL_EXPLANATION_BUNDLE_FILE)
      .fsPath,
    log,
  })
  const legalScanBundle = legalScanLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', LEGAL_SCAN_BUNDLE_FILE).fsPath,
    log,
  })
  const legalFixBundle = legalFixLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', LEGAL_FIX_BUNDLE_FILE).fsPath,
    log,
  })
  const runLegalScan: LegalScanRunner = async (input, signal) => {
    if (!vscode.workspace.isTrusted) throw new Error(UI_TEXT.legalScanUntrusted)
    if (workspaceRoot === undefined) throw new Error(UI_TEXT.noWorkspaceReason)
    const handle = await legalScanBundle().runLegalScan({
      workspaceRoot,
      input: { ...input, headerPolicy: input.headerPolicy ?? currentSettings().legalHeaderPolicy },
      signal,
    })
    const enrich = legalScanBundle().enrichInteractiveLegalScan
    if (enrich === undefined) throw new Error(UI_TEXT.legalScanUnavailable)
    return legalScanResultSchema.parse(
      await enrich(handle, {
        isOn: () => currentSettings().legalRegistryLookups && vscode.workspace.isTrusted,
        isNoticed: (host) =>
          context.workspaceState.get<boolean>(`${LEGAL_REGISTRY_NOTICE_KEY}:${host}`) === true,
        notice: async (hosts) => {
          const accept = UI_TEXT.allowOnce
          const answer = await vscode.window.showInformationMessage(
            fillLegalNotice(UI_TEXT.legalRegistryNotice, { hosts: hosts.join(', ') }),
            { modal: true },
            accept,
          )
          return answer === accept
        },
        markNoticed: async (hosts) => {
          for (const host of hosts)
            await context.workspaceState.update(`${LEGAL_REGISTRY_NOTICE_KEY}:${host}`, true)
        },
        fetch: liveFetch,
        signal,
      }),
    )
  }
  const ideServer = new IdeMcpServer(
    () => [
      diagnostics,
      ...ideCodeIntelTools(codeIntel, codeIntelBundle),
      // Read-only and trust-gated, like the code intelligence tools: listed
      // only in a trusted workspace, refused while it is not.
      ...ideLegalScanTools({
        isOffered: () =>
          workspaceRoot !== undefined && isIdeLegalScanOffered(vscode.workspace.isTrusted),
        runScan: runLegalScan,
        runUnattendedScan: async (input, signal, run) => {
          if (!isIdeLegalScanOffered(vscode.workspace.isTrusted))
            throw new Error(UI_TEXT.legalScanUntrusted)
          if (workspaceRoot === undefined) throw new Error(UI_TEXT.noWorkspaceReason)
          const handle = await legalScanBundle().runLegalScan({
            workspaceRoot,
            input,
            signal,
            canReadFile: (relative) => !signal.aborted && run.canReadFile(relative),
          })
          signal.throwIfAborted()
          if (!vscode.workspace.isTrusted || !run.isActive())
            throw new Error(UI_TEXT.legalScanUntrusted)
          return legalScanResultSchema.parse(handle.result)
        },
        log,
      }),
      // The server is attached in Restricted Mode too, and has no session
      // identity: the tool is listed only in a trusted workspace whose
      // sandbox network setting allows the network, and every call asks.
      ...ideWebFetchTools({
        isOffered: () => isIdeWebFetchOffered(isProjectTrusted(), currentSettings().sandboxNetwork),
        checkUrl: lazyPageUrlCheck(webFetchBundle),
        fetchPage: webFetch,
        confirm: isWebFetchAllowedOnce,
        log,
      }),
      // The same rule for the browser check, text only for Muse Code (M81),
      // and none while its runtime setting is off.
      ...ideBrowserCheckTools({
        isOffered: isIdeBrowserCheckOffered,
        extraHosts: browserCheck.extraHosts,
        confirm: isBrowserCheckAllowedOnce,
        check: browserCheck.check,
        log,
      }),
      ...ideImageTools({
        isOffered: () => isKeyStored && paid.gate.isOn('imageGeneration'),
        keyGeneration: () => auth.admissionGeneration,
        // Muse Code's images are never recorded (M86): the window's io, not a turn's.
        workspace:
          workspaceRoot === undefined
            ? undefined
            : { workspaceRoot, platform: process.platform, io: checkpointedIo },
        client: keyClient,
        confirm: async (plan) => (await paid.consent.allows(imageUseRequest(plan))) === true,
        onBilled: () => {
          paid.usage.add('imageGeneration', 1)
        },
        log,
      }),
      // M103: the maker tools require dist/makerHost.js on the first request;
      // trust and the hardware switch gate them, Stop never is.
      ...maker.ideTools(),
    ],
    log,
  )
  // Started by the first session that asks for it, not at activation (M39);
  // callers asking while it starts share that start.
  let ideServerStart: Promise<void> | undefined
  const startIdeServer = (): Promise<void> => {
    ideServerStart ??= (async () => {
      try {
        await ideServer.start()
      } catch (error: unknown) {
        // The start failure is named, never its text; a later session retries.
        log.warn(
          `IDE tool server could not start; diagnostics stay unavailable: ${failureForLog(error)}`,
        )
      } finally {
        ideServerStart = undefined
      }
    })()
    return ideServerStart
  }

  // A tool row's path opens the file with the changed lines selected and
  // revealed (M16), as Claude Code's file links do.
  const openFile = async (
    filePath: string,
    range: { readonly startLine: number; readonly endLine: number } | undefined,
  ): Promise<void> => {
    const fsPath = resolveAgainstRoot(filePath, workspaceRoot, process.platform)
    const document = await vscode.workspace.openTextDocument(vscode.Uri.file(fsPath))
    const editor = await vscode.window.showTextDocument(document, { preview: true })
    if (range === undefined) {
      return
    }
    const lastLine = document.lineCount - 1
    const start = new vscode.Position(Math.min(Math.max(range.startLine - 1, 0), lastLine), 0)
    const endLine = Math.min(Math.max(range.endLine - 1, 0), lastLine)
    const end = document.lineAt(endLine).range.end
    editor.selection = new vscode.Selection(start, end)
    editor.revealRange(new vscode.Range(start, end), vscode.TextEditorRevealType.InCenter)
  }

  /** A file the extension writes in the user's name, under the lease; never recorded (M86). */
  const writeUserFile = async (check: () => void, fsPath: string, content: string) => {
    await withCheckpointEdit(checkpoints, log, check, async () => {
      await vscode.workspace.fs.writeFile(
        vscode.Uri.file(fsPath),
        new TextEncoder().encode(content),
      )
    })
  }

  // Edit review (M5) and `/review` (M70: git's changes in the workspace folder,
  // with the pickers for a base branch or a commit the request did not name,
  // the review turn's text and the pane's hunks) come from the review's own
  // bundle, loaded the first time one of them is used.
  const review = lazyReview({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', REVIEW_BUNDLE_FILE).fsPath,
    log,
    workspaceRoot,
    runGit,
    pickOne: showPickOne,
    editReview: {
      platform: process.platform,
      workspaceRoot,
      readFile: readTextFile,
      realPath: canonicalPath,
      hasUnsavedChanges: (fsPath) => toolIo.hasUnsavedChanges(fsPath),
      beginEdit: (file) => modelApi.beginExternalEdit(undefined, [file]),
      // A Revert the user pressed is one operation under the restore lease
      // (M72): read, rebuilt, checked and published there, by the guarded
      // conditional writes, so a save or a swap meanwhile refuses it. A
      // change that lands is the user's and never recorded (M86).
      withAdmission: async (work) => {
        const check = backend.workspaceActionGuard(nativeStarts.signal)
        return await withCheckpointEdit(checkpoints, log, check, async () => await work(check))
      },
      ...vscodeReviewPorts(toolIo),
      log,
    },
  })

  // The capacity estimator (M117, PLAN.md D97): its engine loads the first
  // time an estimate runs. The snapshot reads the first folder's PLAN.md
  // with its git and `gh` evidence through the shared core adapter; the
  // board, broker and catalog bindings belong to unmerged milestones (M96,
  // M109, M110) and refuse with their handoff names until those merge; the
  // fleet is this machine, measured. History appends arrive with M115's
  // lane-finished trigger.
  // The plan snapshot's bundle beside the extension's own (M117 C-M117-1,
  // PLAN.md D6): required the first time an estimate needs a snapshot, never
  // at activation.
  const snapshotBundlePath = vscode.Uri.joinPath(
    context.extensionUri,
    'dist',
    PLAN_SNAPSHOT_BUNDLE_FILE,
  ).fsPath
  let estimatorAuthenticationRevision = 0
  context.subscriptions.push(
    vscode.authentication.onDidChangeSessions((event) => {
      if (event.provider.id === GITHUB_AUTH_PROVIDER) estimatorAuthenticationRevision += 1
    }),
  )
  const estimatorBundlePath = vscode.Uri.joinPath(
    context.extensionUri,
    'dist',
    ESTIMATOR_BUNDLE_FILE,
  ).fsPath
  // The estimator's price port (M117 C-M117-4, PLAN.md D6): the reader and
  // cache live in dist/estimatePrices.js, required the first time an
  // estimate looks one up. Only this loader sits in the activation bundle.
  const priceCatalog = lazyPriceCatalog({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', ESTIMATE_PRICES_BUNDLE_FILE)
      .fsPath,
    log,
  })
  // An estimate requested by one conversation is delivered only to that
  // conversation: each surface reads the fleet through its own controller's
  // provider, never the focused pane's, with the live credential generation.
  // The history journal in the agent data folder (M117 C-M117-2): it loads
  // from dist/estimateHistory.js on an estimate's first history read, so
  // neither the journal nor its record rules ride in activation (PLAN.md D6).
  // Each estimator gets its own ports, so each reads through one journal.
  const estimatorHistory = (): FileHistoryPorts =>
    lazyHistoryPorts({
      bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', ESTIMATE_HISTORY_BUNDLE_FILE)
        .fsPath,
      log,
      directory: estimateHistoryDirectory(
        agentDataFolder({
          platform: process.platform,
          env: process.env,
          homeDir: homedir(),
        }),
      ),
    })
  // The fleet binding loads with the estimate, in dist/estimateFleet.js (D6).
  const estimateFleet = namedBundleLoader<typeof EstimateFleetEntry>({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', ESTIMATE_FLEET_BUNDLE_FILE)
      .fsPath,
    log,
    names: [
      'estimatorSourcePorts',
      'extensionFleetSources',
      'fleetIoFromSources',
      'ownedSubscriptionUsage',
    ],
    label: 'estimate fleet',
    unavailable: () => UI_TEXT.estimateUnavailable,
  })
  const estimatorPortsFor = (
    history: FileHistoryPorts,
    readProviderId?: () => string,
  ): EstimatorSourcePorts => {
    const {
      estimatorSourcePorts,
      extensionFleetSources,
      fleetIoFromSources,
      ownedSubscriptionUsage,
    } = estimateFleet()
    let signedInRevision = -1
    const networkPolicy = estimatorNetworkPolicy({
      settings: currentSettings,
      isTrusted: () => vscode.workspace.isTrusted,
      isSignedIn: () => signedInRevision === estimatorAuthenticationRevision,
    })
    const snapshot = planSnapshotLoader({
      bundlePath: snapshotBundlePath,
      log,
      root: firstFolderPath() ?? '',
      networkPolicy: async () => {
        const revision = estimatorAuthenticationRevision
        const session =
          currentSettings()['reports.network'] === 'off'
            ? undefined
            : await vscode.authentication.getSession(
                GITHUB_AUTH_PROVIDER,
                [...GITHUB_AUTH_SCOPES],
                { silent: true },
              )
        signedInRevision = session === undefined ? -1 : revision
        return networkPolicy
      },
    })
    return estimatorSourcePorts(
      () => ({
        // The pinned public catalogs (M117 C-M117-4): no account, under
        // the Reports network policy, dated per catalog refresh.
        enabled: currentSettings()['estimator.priceLookup'],
        networkAllowed: networkPolicy.mode !== 'off',
        maxAgeMs: ESTIMATE_PRICE_MAX_AGE_MS,
        catalogUrls: [...ESTIMATE_PRICE_CATALOG_URLS],
      }),
      snapshot,
      // M117: bind the usage owners already used by Account & usage.
      fleetIoFromSources(
        extensionFleetSources({
          inspect: (key) => vscode.workspace.getConfiguration(SETTINGS_SECTION).inspect(key),
          currentOwner: () => {
            const providerId = readProviderId?.()
            return {
              accountId: ACCOUNT_DEFAULT_ID,
              generation: estimatorOwnerGeneration(),
              ...(providerId !== undefined && { providerId }),
            }
          },
          readOwnedLimits: () =>
            (usageRecording.ownedLimits?.() ?? []).filter(
              (row) => row.snapshot.backend === auth.current.backend,
            ),
          readUsage: async () => {
            if (!backend.isRunning || auth.current.backend !== 'museCode') return
            const scope = {
              accountId: ACCOUNT_DEFAULT_ID,
              generation: estimatorOwnerGeneration(),
            }
            const host = await backend.ensureHost()
            const usage = await host.readUsage()
            return usage === undefined
              ? undefined
              : ownedSubscriptionUsage(usage, usageRecording.ownedLimits?.() ?? [], scope)
          },
        }),
      ),
      history,
      () =>
        priceCatalog.createEstimatePricePort({
          storageRoot: context.globalStorageUri.fsPath,
          workspaceRoot: firstFolderPath() ?? process.cwd(),
          policy: networkPolicy,
        }),
    )
  }
  const estimatorForSurface = (surface: ChatSurface): EstimatorRun =>
    lazyEstimator({
      bundlePath: estimatorBundlePath,
      log,
      ports: () =>
        estimatorPortsFor(
          estimatorHistory(),
          () => controllers.get(surface.id)?.estimateProviderId ?? 'meta',
        ),
    })
  // A window report has no conversation and names no provider: its owner
  // carries the window account and generation, and the binding reads the
  // rows published under the default provider (the binding's own fallback).
  const windowEstimator = lazyEstimator({
    bundlePath: estimatorBundlePath,
    log,
    ports: () => estimatorPortsFor(estimatorHistory()),
  })

  const mentions = new MentionIndex({
    listFiles: listWorkspaceFiles,
    now: () => Date.now(),
    ttlMs: MENTION_INDEX_TTL_MS,
    limit: MENTION_INDEX_LIMIT,
    log,
  })
  // The Model API backend (M7): the pasted key, the workspace's files and a
  // shell, all in this process. Its sessions live for this window.
  // Muse Code's managed personal skill root, watched alongside the workspace's
  // `.agents/skills` so the palette follows the files (PLAN.md D13).
  const skillsHome = personalSkillsRoot(museConfig())
  // The managed personal agent root (M76, PLAN.md D13): the extension's own
  // folder, since the CLI names none.
  const agentsHome = personalAgentsRoot(museConfig())
  // The bundled skills (M89, PLAN.md D68): the package vendored inside this
  // extension, a skill source on the Model API backend while its setting is
  // on, and installed for Muse Code only by the commands or the panel's
  // one-time offer, through the installer's own bundle.
  const bundledPackageRoot = bundledSkillsPackageRoot(context.extensionPath, process.platform)
  const bundledSkillsBundle = bundledSkillsLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', BUNDLED_SKILLS_BUNDLE_FILE)
      .fsPath,
    log,
  })
  const bundledSkillsPaths = () => ({
    log,
    vendorRoot: bundledPackageRoot,
    skillsRoot: personalSkillsRoot(museConfig()),
    sourcesRoot: bundledSkillSourcesRoot(museConfig()),
    // The extension's own skills (M97, PLAN.md D76): installed beside the
    // vendored package through the same mechanism, without touching it.
    extensionSkillsRoot: vscode.Uri.joinPath(context.extensionUri, EXTENSION_SKILLS_DIR).fsPath,
  })
  const bundledSkillsOffer = createBundledSkillsOffer({
    isEnabled: () => currentSettings().bundledSkills,
    state: context.globalState,
    keys: {
      installDeclined: GLOBAL_STATE_KEYS.bundledSkillsInstallDeclined,
      updateDeclined: GLOBAL_STATE_KEYS.bundledSkillsUpdateDeclined,
    },
    status: () => bundledSkillsBundle().bundledSkillsStatus(bundledSkillsPaths()),
  })
  const bundledSkillsCommand = (): BundledSkillsCommandDeps => ({
    paths: bundledSkillsPaths,
    platform: process.platform,
    now: () => Date.now(),
    newId: () => crypto.randomUUID(),
    showInformation: (message) => {
      void vscode.window.showInformationMessage(message)
    },
    showError: loggedPopups(log).showError,
    isMuseCodeRunning: () => backend.isRunning,
    confirmRestart: async () =>
      (await vscode.window.showInformationMessage(
        UI_TEXT.skillsRestartPrompt,
        UI_TEXT.restartNow,
        UI_TEXT.restartLater,
      )) === UI_TEXT.restartNow,
    restart: () => restartMuseCode('the bundled skills changed'),
    log,
  })
  // The two commands load with the installer they run (dist/bundledSkills.js,
  // PLAN.md D6), in this window's language; a missing bundle refuses the run
  // and the next run tries again.
  const installBundledSkills = (): Promise<void> =>
    bundledSkillsBundle().runBundledSkillsInstall(bundledSkillsCommand(), UI_TEXT, uiLocale())
  const removeBundledSkills = (): Promise<void> =>
    bundledSkillsBundle().runBundledSkillsRemove(bundledSkillsCommand(), UI_TEXT, uiLocale())
  // The lazy panels' webview resolution (VSIXWEB A): the activation
  // bundle parses, verifies and renders the failure document, so the lazy
  // bundles only read the tiny shared shape and call this back.
  const resolveWebviewBundle = (): WebviewBundleResolution =>
    withFailureDocument(
      tryResolveWebviewBundleDir({
        extensionPath: context.extensionUri.fsPath,
        globalStoragePath: context.globalStorageUri.fsPath,
      }),
      UI_TEXT.webviewBundleUnavailable,
      uiLocale(),
    )
  // What's New after an update (M99, PLAN.md D79): decided at the end of
  // activation, shown once the window is quiet (no turn running, no edit for
  // a moment), its page from its own bundle. The last edit's time tells quiet.
  let lastEditAt = -Infinity
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.contentChanges.length > 0 && event.document.uri.scheme !== OUTPUT_CHANNEL_SCHEME) {
        lastEditAt = performance.now()
      }
    }),
  )
  const whatsNew = createWhatsNew({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', WHATS_NEW_BUNDLE_FILE).fsPath,
    pages: {
      extensionUri: context.extensionUri,
      resolveWebviewBundle,
      contentPath: vscode.Uri.joinPath(context.extensionUri, 'dist', WHATS_NEW_CONTENT_FILE).fsPath,
      current: version,
      isShownOnUpdate: () => currentSettings().showWhatsNewOnUpdate,
      setShownOnUpdate: (isShown) => updateSetting('showWhatsNewOnUpdate', isShown),
    },
    log,
    state: context.globalState,
    lastSeenKey: GLOBAL_STATE_KEYS.whatsNewLastSeenVersion,
    current: version,
    hasEarlierUse,
    isEnabled: () => currentSettings().showWhatsNewOnUpdate,
    disable: () => updateSetting('showWhatsNewOnUpdate', false),
    claim: (claimed) =>
      hasClaimedVersion(
        path.join(context.globalStorageUri.fsPath, WHATS_NEW_CLAIMS_DIR),
        claimed,
        log,
      ),
    // A loop, not Iterator#some: the extension host's floor is Node 20.
    isBusy: () => {
      for (const controller of controllers.values()) {
        if (BACKEND_KINDS.some((kind) => controller.isTurnRunningOn(kind))) {
          return true
        }
      }
      return false
    },
    msSinceLastEdit: () => performance.now() - lastEditAt,
    notify: (message, ...actions) => vscode.window.showInformationMessage(message, ...actions),
  })
  context.subscriptions.push({
    dispose: () => {
      whatsNew.dispose()
    },
  })
  // Muse Code's memory (M49, PLAN.md D41): one store for the window, which
  // the Model API's memory tools and the Memory view both use, in the data
  // home `muse serve` sees (`museSpark.environmentVariables` included). The
  // model's writes are its turn's, recorded (M86); the view's edits hold the
  // restore lease (M72) and are never recorded.
  const memory = createCheckpointedMemory(toolIo, checkpoints, {
    captureGuard: () => backend.workspaceActionGuard(nativeStarts.signal),
    platform: process.platform,
    dataRoot: () =>
      memoryDataRoot({
        platform: process.platform,
        homeDir: homedir(),
        xdgDataHome: environmentValue(
          backend.childEnvironment(),
          process.platform,
          'XDG_DATA_HOME',
        ),
      }),
    workspaceRoot,
    systemPath,
    warn: (message) => {
      log.warn(`Memory: ${message}`)
    },
  })
  const memoryView = createMemoryFeatures({
    store: memory.viewStore,
    log,
    edit: memory.edit,
  })
  // The model's own writes, recorded per turn for a restore (M86, PLAN.md
  // D63): one io for each turn over the window's, into this window's
  // journal, in the order and under the locks the store's restores share.
  const turnRecorder =
    checkpointRoot === undefined || writeRecording === undefined
      ? undefined
      : writeRecording.recorder({
          io: checkpointedIo,
          memory: memory.turnWrites,
          workspaceRoot: checkpointRoot.canonicalRoot,
          canonicalPath,
          newId: () => crypto.randomUUID(),
          log,
        })
  // Contributor-tier models let Meta train on the traffic: one explicit yes
  // before the model is used, for the user's own choice and for a custom
  // agent's (M76, PLAN.md §9).
  const isContributorModelAllowed = async (modelId: string): Promise<boolean> =>
    (await vscode.window.showWarningMessage(
      `${UI_TEXT.contributorTitle} ${modelId}: ${UI_TEXT.contributorDetail}`,
      { modal: true },
      UI_TEXT.contributorConfirm,
    )) === UI_TEXT.contributorConfirm
  // Plans as files (M79): `.agents/plans/` of the workspace folder, when there is one.
  const plans =
    workspaceRoot === undefined
      ? undefined
      : createPlanFiles({
          workspaceRoot,
          platform: process.platform,
          io: createPlanIo({
            log,
            now: () => Date.now(),
            edit: async (work) => {
              const check = backend.workspaceActionGuard(nativeStarts.signal, workspaceRoot)
              await withCheckpointEdit(checkpoints, log, check, async () => {
                await work(check)
              })
            },
          }),
          beginEdit: (file, ownerRecorder) => modelApi.beginExternalEdit(ownerRecorder, [file]),
          captureOwner: (session) => modelApi.captureExternalEditOwner(session),
          pick: showPickOne,
          confirm: async (message, detail, action) =>
            (await vscode.window.showWarningMessage(message, { modal: true, detail }, action)) ===
            action,
          // The panel's Markdown parser, its own bundle, loaded on the first plan action (D6).
          markdown: planMarkdownLoader({
            bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', PLAN_MARKDOWN_BUNDLE_FILE)
              .fsPath,
            log,
          }),
        })
  const reportChecksFor = (root: string | undefined) =>
    reportingCheckJournal({
      bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', 'reporting.js').fsPath,
      log,
      context: { workspaceRoot: root, storageRoot, l10n },
    })
  // M96 lane X: the window's team host service. A workspace that stores no
  // team never loads dist/team.js. Engine entries run as Model API
  // conversations in the task's own copy; other agent kinds are unavailable.
  const teamComposerModel = () => {
    const surface = registry.active
    return surface === undefined ? undefined : controllers.get(surface.id)?.teamComposerModel()
  }
  const teamModelRates = new Map<string, { input: number; output: number }>()
  // D250: one external orchestrator host per picked agent in this window;
  // its agent process lives and dies with the window.
  const externalHosts = new Map<string, AgentHost>()
  context.subscriptions.push({
    dispose: () => {
      for (const externalHost of externalHosts.values()) void externalHost.close()
      externalHosts.clear()
    },
  })
  // An entry model's current capability record for pre-dispatch and
  // new-conversation validation (P2-5), qualified provider ids included:
  // Meta's known families resolve locally, anything else from today's
  // discovery match. Unknown stays unknown (legacy leniency; the session
  // re-checks live tiers at apply).
  const teamCapabilitiesForModel = async (
    modelId: string,
  ): Promise<TeamSettingCapabilities | undefined> => {
    const { knownEffortTiers } = await import('./shared/effort')
    const { capabilitiesForModelId } = await import('./core/team/teamPanelEntry')
    const metaRecord = () => subscriptionFeatures().teamMetaRecord(modelId)
    if (modelId.includes('/')) {
      const configured = await subscriptionFeatures().teamDiscovery()
      const match = configured.models.find((entry) => entry.model.modelId === modelId)
      return capabilitiesForModelId({
        modelId,
        discoveryMatch: match?.record,
        isKnownMetaFamily: false,
        metaRecord,
      })
    }
    return capabilitiesForModelId({
      modelId,
      discoveryMatch: undefined,
      isKnownMetaFamily: knownEffortTiers(modelId) !== undefined,
      metaRecord,
    })
  }
  // M116 (D218/D219): the team runner's playbook readings. Capacity serves
  // the latest M107 governor reading (unknown until the governor reports);
  // CI serves the latest report-engine observation (unknown until a
  // generation attempts the github read). Unknown never pauses work and
  // never routes to CI.
  const teamCapacity = createReadingHolder<ResourceStatus>()
  const teamCi = createReadingHolder<TeamPlaybookCiState>()
  let isTeamCapacityWired = false
  const teamHost: TeamHostBinding = new TeamHostBinding({
    ports: {
      playbook: {
        start: (start) => teamPlaybook().start(start),
        release: (taskId) => teamPlaybook().release(taskId),
      },
      hooks: {
        relativePath: (folder) =>
          workspaceRoot === undefined
            ? undefined
            : path.relative(workspaceRoot, folder).replaceAll('\\', '/'),
        fire: async (sessionId, event, fields, matcher, signal) => {
          const runner = areHooksArmed() ? await hookRunnerFor(false) : undefined
          return (
            (await runner?.teamEvent(sessionId, event, fields, matcher, signal)) ?? {
              keepWorking: false,
            }
          )
        },
      },
      state: {
        get: (key) => context.workspaceState.get(key),
        update: async (key, value) => {
          await context.workspaceState.update(key, value)
        },
      },
      settings: {
        // D227: the team stays off only while explicitly set `false`; an
        // absent setting counts as on, and the two-model rule keeps teams
        // off until a second model is set up.
        isTeamOn: () =>
          isTeamSwitchOn(
            vscode.workspace.getConfiguration(SETTINGS_SECTION).get<unknown>(TEAM_SWITCH_SETTING),
          ),
        isTeamWorkersOn: () => currentSettings().modelApiTeamWorkers,
        isRefusalFallbackOn: () => currentSettings().refusalFallback,
        // The machine side (D121): the machine's own parallelism,
        // never a ceiling of ours. Engines are further bound by the
        // provider's documented limits and live throttling.
        maxWorkers: () => availableParallelism(),
        isTrusted: () => vscode.workspace.isTrusted,
        maxStopContinuations: () => currentSettings().hooksMaxStopContinuations,
      },
      orchestrator: {
        modelId: () => teamComposerModel()?.modelId ?? DEFAULT_MODEL_ID,
        backend: () => teamComposerModel()?.backend ?? auth.backend ?? currentSettings().backend,
        // Default runs on the conversation's own model; on the Model API it bills the key.
        defaultAgent: (modelId) =>
          (teamComposerModel()?.backend ?? auth.backend) === 'modelApi'
            ? { kind: 'engine', agentId: 'default', model: modelId, pays: 'key' }
            : undefined,
        approvalMode: (sessionId) =>
          Array.from(controllers.values(), (controller) =>
            controller.teamApprovalMode(sessionId),
          ).find((mode) => mode !== undefined),
      },
      engine: {
        repositoryRoot: () => workspaceRoot,
        storageRoot: path.join(context.storageUri?.fsPath ?? storageRoot, 'team'),
        platform: process.platform,
        isTrusted: () => vscode.workspace.isTrusted,
        rates: (agent) => teamModelRates.get(agent.model),
        // D261: a refused turn never moves to another account of its
        // provider, so each record's preset is read where it is kept.
        providersConfigFile: providerConfigFile,
        listModels: async () => {
          const host = await modelApi.ensureHost()
          const models = await host.listModels()
          for (const model of models) {
            if (model.inputUsdPerMTokens !== undefined && model.outputUsdPerMTokens !== undefined)
              teamModelRates.set(model.modelId, {
                input: model.inputUsdPerMTokens,
                output: model.outputUsdPerMTokens,
              })
          }
          return models.map((model) => model.modelId)
        },
        capabilitiesForModel: teamCapabilitiesForModel,
        landing: {
          // A landing writes the file on disk: an editor's unsaved work there stops it first.
          validateTarget: (file) => {
            if (
              vscode.workspace.textDocuments.some(
                (document) =>
                  document.isDirty && isSamePath(document.uri.fsPath, file, process.platform),
              )
            )
              throw new Error(fill(UI_TEXT.teamTrafficNotices.landingUnsaved, { path: file }))
            return Promise.resolve()
          },
        },
        startWorker: async ({
          folder,
          modelId,
          approvalMode,
          admit,
          noteUsage,
          parentSessionId,
          fenceIo,
          settings,
        }) => {
          // D227: the service loads only while teams are available, so a
          // dispatch re-asks configuration, not a latch; the budget check
          // follows. The two-model rule gated the load itself.
          if (!teamHost.canConfigure()) throw new Error(UI_TEXT.teamBudgetUnavailable)
          let budgetScope
          try {
            budgetScope = await modelApi.bestOfNBudgetScope(parentSessionId)
          } catch (error: unknown) {
            throw new Error(UI_TEXT.teamBudgetUnavailable, { cause: error })
          }
          const host = await modelApi.buildTeamWorkerHost(
            folder,
            admit,
            noteUsage,
            budgetScope,
            fenceIo,
            settings?.outputCap,
          )
          try {
            const session = await host.startSession({
              workspaceRoot: folder,
              modelId,
              approvalMode,
            })
            if (settings?.effort !== undefined) await session.setReasoningEffort(settings.effort)
            return {
              session,
              toolNames: host.sessionToolNames(session.sessionId) ?? [],
              close: () => host.close(),
            }
          } catch (error: unknown) {
            await host.close()
            throw error
          }
        },
        now: () => Date.now(),
        log,
      },
      // Muse Code and external-agent workers (RLF-TEAMWORKERS): the lazy
      // team bundle starts the team's own Muse Code host on the first one.
      processWorkers: {
        repositoryRoot: () => workspaceRoot,
        storageRoot: path.join(context.storageUri?.fsPath ?? storageRoot, 'team'),
        journalStorageDirectory: context.storageUri?.fsPath ?? storageRoot,
        platform: process.platform,
        isTrusted: () => vscode.workspace.isTrusted,
        extensionVersion: version,
        resolveMuseServe: () => {
          const resolution = backend.resolveLaunch()
          if (!resolution.ok) return
          const { launch } = resolution
          return {
            command: launch.command,
            prefixArgs: launch.args.slice(0, launch.args.length - launch.serveArgs.length),
            // The editor's sandbox posture, as its own host runs it.
            postureArgs: launch.serveArgs.filter(
              (argument, index, all) =>
                argument === MUSE_DISABLE_SANDBOX_ARG ||
                argument === MUSE_SANDBOX_NETWORK_ARG ||
                all[index - 1] === MUSE_SANDBOX_NETWORK_ARG,
            ),
            env: backend.childEnvironment(),
          }
        },
        isContributorMode: () => backend.contributorModeEnabled(),
        // The person's own checks: a worker's `run_checks` runs them in a check slot.
        checks: () => currentSettings().checkCommands,
        baseEnv: () => process.env,
        pathEntries: () => (process.env['PATH'] ?? '').split(path.delimiter),
        ...(process.platform === 'win32' &&
          process.env['SystemRoot'] !== undefined && {
            windows: {
              storageDir: storageRoot,
              systemRoot: process.env['SystemRoot'],
              readJobSource,
              log: (message: string) => {
                log.warn(message)
              },
            },
          }),
        now: () => Date.now(),
        log,
      },
      cards: {
        show: (sessionId, item) => {
          for (const controller of controllers.values()) controller.showTeamCard(sessionId, item)
        },
      },
      paid: {
        // Not forced to ask: a scoped "Always" for these models answers without a popup.
        allowKeyTasks: async (tasks, dailyBudgetUsd) =>
          await paid.consent.allows(
            { feature: 'teamWorkers', tasks, dailyBudgetUsd: dailyBudgetUsd ?? dailyPaid.capUsd() },
            false,
          ),
      },
      realUse: {
        readJournal: async () => {
          await usageRecording.flush()
          return await usageRecording.today()
        },
        packedArtifact: `muse-spark-code-${version}.vsix`,
      },
      newId: () => crypto.randomUUID(),
      now: () => Date.now(),
      log,
    },
    // VS Code runs all three kinds: engine workers in this window, Muse Code
    // and external agents as processes the team's lazy bundle starts.
    canRunKind: (kind) => ['engine', 'museCode', 'external'].includes(kind),
    loadFactory: async () => {
      const { createTeamHost } = await import('./host/team/teamHostEntry')
      return createTeamHost
    },
    loadTeamMcp: async () => {
      const { createTeamMcpRuntime } = await import('./host/team/teamMcpEntry')
      const mcp = createTeamMcpRuntime(UI_TEXT, uiLocale())
      return { server: new mcp.TeamMcpServer(log), rosterAnswer: mcp.teamRosterAnswer }
    },
    uiText: () => UI_TEXT,
    uiLocale,
    showTree: (tree) => {
      for (const controller of controllers.values()) controller.showTeamTree(tree)
    },
    openRoles: (roleId) => {
      ensureModelsFeatures().openPanel({ section: 'roles', itemId: roleId })
      return Promise.resolve()
    },
    showDiff: async (_taskId, diff) => {
      const document = await vscode.workspace.openTextDocument({ content: diff, language: 'diff' })
      await vscode.window.showTextDocument(document, { preview: true })
    },
  })
  context.subscriptions.push({
    dispose: () => {
      void teamHost.dispose()
    },
  })
  // M88 (PLAN.md D67): this window's bookmarks and prompt sequence library.
  // Both stores read through on every call, so every panel shares them; the
  // session store's retention asks the bookmark store's ids before it deletes.
  const bookmarkStore = new BookmarkStore(
    {
      get: (key) => Promise.resolve(context.globalState.get(key)),
      update: (key, value) => Promise.resolve(context.globalState.update(key, value)),
    },
    vscode.workspace.workspaceFile?.toString() ??
      vscode.workspace.workspaceFolders?.[0]?.uri.toString(),
    () => Date.now(),
  )
  const sequenceStore = new SequenceStore(
    agentDataFolder({ platform: process.platform, env: process.env, homeDir: homedir() }),
    workspaceRoot,
  )
  const modelApiStore =
    context.storageUri === undefined
      ? undefined
      : lazyFileSessionStore({
          bundlePath: vscode.Uri.joinPath(
            context.extensionUri,
            'dist',
            MODEL_API_SESSIONS_BUNDLE_FILE,
          ).fsPath,
          log,
          store: {
            directory: path.join(context.storageUri.fsPath, MODEL_API_SESSIONS_DIR),
            questions: questionsStore,
            log,
            retentionDays: () => currentSettings().cleanupPeriodDays,
            now: () => Date.now(),
            sleep: (ms) =>
              new Promise((resolve) => {
                setTimeout(resolve, ms)
              }),
            // The lazy session store releases provider uploads on deletion/purge.
            // Production media and its account ledger load only on first use.
            uploads: (accountId) => loadSessionUploads(accountId),
            isRetained: (sessionId) => bookmarkStore.has('modelApi', sessionId),
          },
        })
  // M105 lane V seam 1: the window's attached-media registry. The attach
  // port registers each approved video or audio file (metadata, digest, a
  // reopening source); the Model API session's media service resolves the
  // turn's `media` parts through it. It holds no bytes, and it loads with
  // dist/mediaHost.js on the first attach (RVMEDIAV 8).
  let mediaRegistry: AttachedMedia | undefined
  const attachedMedia = lazyAttachedMedia(() => mediaRegistry)
  // The account upload ledger (M105 lane F, D85.2): the session store's
  // ownership binding and the conversation's uploaded-files port share one
  // loader, so both hosts clean the same rows through the same lock.
  const loadSessionUploads = async (accountId: string) => {
    const media = await import('./host/backend/productionMediaEntry.js')
    media.setUiText(UI_TEXT, uiLocale())
    return await media.createSessionUploads({
      uploadLedgerDir: path.join(storageRoot, MODEL_API_UPLOADS_DIR),
      currentAccountId: () => modelApi.accountId(),
      filesClient: () => keyClient(),
      expiryDays: () => currentSettings().mediaUploadExpiryDays,
    })(accountId)
  }
  // Removing the key keeps the retained list across a restart and a
  // reload: the last account's persisted ledger reads read-only.
  const loadLastSessionUploads = async () => {
    const media = await import('./host/backend/productionMediaEntry.js')
    media.setUiText(UI_TEXT, uiLocale())
    return await media.openLastAccountUploads({
      uploadLedgerDir: path.join(storageRoot, MODEL_API_UPLOADS_DIR),
      currentAccountId: () => modelApi.accountId(),
      filesClient: () => keyClient(),
      expiryDays: () => currentSettings().mediaUploadExpiryDays,
    })()
  }
  // A file another app may still use is deleted only after a modal yes.
  const isForeignDeletionConfirmed = async (question: string): Promise<boolean> =>
    (await vscode.window.showWarningMessage(
      question,
      { modal: true },
      UI_TEXT.memoryDeleteAction,
    )) === UI_TEXT.memoryDeleteAction
  // One exact daily reservation for the lanes that bill outside a request
  // (Muse Voice transcription, automatic compaction): the same shared daily
  // ledger, released when the caller is gone before it is used.
  const reserveExactDaily = async (amount: UsdAmount, signal: AbortSignal) => {
    signal.throwIfAborted()
    const claim = await dailyPaid.reserveExact(amount)
    // No limit, no claim: the caller decides what dormancy means.
    if (claim === undefined) return
    try {
      signal.throwIfAborted()
    } catch (error: unknown) {
      await claim.settle(Usd.from(0).toAmount())
      throw error
    }
    return claim
  }
  // The uploaded-files binding ships in the sessions bundle beside the store
  // (ACTBUD017): activation builds the conversation port and runs the delete
  // command through this handle instead of carrying the binding. The bundle
  // loads from disk once, on first use, like the store below.
  const sessionsApi = fileSessionBundleApi({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', MODEL_API_SESSIONS_BUNDLE_FILE)
      .fsPath,
    log,
  })
  const modelApi: ModelApiBackendManager = new ModelApiBackendManager({
    team: teamHost.seams,
    attachedMedia,
    // Machine scope only (lane V seam 3B): a repository never picks the converter.
    mediaConverterPath: () => currentSettings().mediaConverterPath,
    mediaAudioAction: () => currentSettings().mediaAudioAction,
    // Windows: the converter runs in M50's job under a kernel memory cap (VB).
    ...(windowsMcpJob !== undefined && { mediaJobExecutable: windowsMcpJob }),
    // Each conversion's owner-only folder sits in this private root (VB).
    mediaPrivateRoot: path.join(storageRoot, MEDIA_PRIVATE_ROOT_DIR),
    ...(ACCOUNT_REQUEST_CERTIFICATION.isComplete && {
      createAccountRequests: (client) => accountServices().requests(client),
    }),
    onServiceFailure: () => {
      notify(
        Array.from(controllers.values(), (controller) => () => {
          controller.modelApiServiceFailed()
        }),
        undefined,
        log,
        'modelApi.serviceFailure',
      )
    },
    judge,
    createProviderClient: async (meta) =>
      subscriptions === undefined &&
      !existsSync(providerConfigFile) &&
      (await secrets.get(`${PROVIDER_SECRET_PREFIX}chatgpt`)) === undefined
        ? meta
        : await subscriptionFeatures().createClient(meta),
    getProviderAccountId: () => subscriptionFeatures().accountId(),
    // RVCM1062B P1/P2: no standalone registry here. The entry binds the
    // selected record through the session client's own resolver, which is
    // the subscription-aware service (shared plan identity and usage
    // ownership) or bare Meta; a separate service lost plan usage and
    // rejected subscription models.
    log,
    // Each Model API turn's unit (M86): its record before it runs, its own
    // recorded writes while it does, then its writes drained, its unit folded
    // and sealed, and its running mark withdrawn.
    beforeTurnRuns: (sessionId, turnId, top) =>
      prepareCheckpointTurn(checkpoints, turnRecorder, sessionId, turnId, log, top),
    afterTurnRuns: (sessionId, turnId, end) =>
      finishCheckpointTurn(checkpoints, turnRecorder, sessionId, turnId, end),
    // A conversation's new child work starts through the window's playbook (M116).
    playbook: (...work) =>
      hasWindowPlaybook(playbookDataFolder, log) ? playbook().admit(...work) : undefined,
    getApiKey: () => subscription.getApiKey(),
    // Paid extras bill the stored key even while chat bills the plan.
    getPaidApiKey: () => credentials.getApiKey(),
    subscriptionAccountId: subscription.accountId(),
    getBillingRoute: (isPaid) => subscription.route(isPaid),
    workspaceRoot,
    io: checkpointedIo,
    listAttemptFiles: (attemptRoot) =>
      createWorkspaceFileLister({
        workspaceRoot: attemptRoot,
        respectGitIgnore: () => currentSettings().respectGitIgnore,
        isWorkspaceTrusted: isProjectTrusted,
        runGit: runBestOfNGit,
        findFiles: () =>
          findRootFiles({
            search: () =>
              vscode.workspace.findFiles(
                new vscode.RelativePattern(attemptRoot, FIND_FILES_GLOB),
                undefined,
                MENTION_INDEX_LIMIT,
              ),
            relativePath: (uri) => {
              const resolved = resolveWorkspacePath(attemptRoot, uri.fsPath, process.platform)
              return resolved.ok ? resolved.relative : undefined
            },
          }),
        log,
      })(),
    contextIo: fileContextIo,
    // VS Code's proxy-aware fetch, as it stands at each request (M56, D43).
    fetch: liveFetch,
    // PR #225: the conversation client reads it too, not only the stored-key one.
    personCap,
    newId: () => crypto.randomUUID(),
    now: () => Date.now(),
    // Lane PR225W1: no `sleep` here — the transport waits with
    // `abortableSleep`, so a Stop clears the wait's own timer.
    random: () => Math.random(),
    personalSkillsRoot: skillsHome,
    bundledSkills: {
      packageRoot: bundledPackageRoot,
      firstPartyRoot: firstPartySkillsRoot(context.extensionPath, process.platform),
      isEnabled: () => currentSettings().bundledSkills,
    },
    personalAgentsRoot: agentsHome,
    isWorkspaceTrusted: isProjectTrusted,
    isConfidentialWorkspace: () => currentSettings().confidentialWorkspace,
    confirmContributorModel: isContributorModelAllowed,
    hookSettingsPath: museSettingsPath(museConfig()),
    isHooksEnabled: () => currentSettings().modelApiHooks,
    hookHttpAllowedHosts: () => currentSettings().hookHttpAllowedHosts,
    isHookNetworkAllowed: () =>
      isIdeWebFetchOffered(vscode.workspace.isTrusted, currentSettings().sandboxNetwork),
    // Plugin children get the hook environment (M51), their tree (M91b),
    // and the person's own plugin bounds (D121: each 0 is none of ours).
    pluginHooks: {
      env: () =>
        hookEnvironment(
          shellEnvironmentOf(),
          process.platform,
          [],
          workspaceRoot === undefined
            ? { noWorkspace: NO_WORKSPACE, realpath: realpathSync }
            : { workspaceRoot, realpath: realpathSync },
        ),
      containment: pluginJobs.containment,
      bounds: () => ({
        timeoutSeconds: currentSettings().pluginHookTimeoutSeconds,
        maxMemoryMiB: currentSettings().pluginChildMaxMemoryMiB,
        maxAnswerBytes: currentSettings().pluginAnswerMaxBytes,
      }),
    },
    // Sessions survive the window (PLAN.md D14) in the workspace storage
    // directory; no folder open, no storage, no persistence. The store is
    // dist/modelApiSessions.js, required when the host is first built.
    store: modelApiStore,
    scheduleStore:
      context.storageUri === undefined
        ? undefined
        : createFileScheduleStore({
            directory: path.join(context.storageUri.fsPath, MODEL_API_SCHEDULES_DIR),
            now: () => Date.now(),
            log,
          }),
    // Production media ledger and calibration (MONEY017D, D85.2/D85.6).
    uploadLedgerDir: path.join(storageRoot, MODEL_API_UPLOADS_DIR),
    uploadExpiryDays: () => currentSettings().mediaUploadExpiryDays,
    describeEnvironment: () => {
      const check = backend.workspaceActionGuard(nativeStarts.signal, workspaceRoot)
      return describeEnvironment({
        runGit: async (args, cwd) => {
          const owned = () => {
            check()
            if (
              workspaceRoot === undefined ||
              !isProjectTrusted() ||
              !isSamePath(cwd, workspaceRoot, process.platform)
            ) {
              throw new Error(UI_TEXT.checkpointFailed)
            }
          }
          return await withCheckpointEdit(
            checkpoints,
            log,
            owned,
            async () => await runGit(args, cwd, undefined, undefined, owned),
          )
        },
        workspaceRoot,
        // The git facts carry commit subjects: none from someone else's pull request (M71).
        isWorkspaceTrusted: isProjectTrusted,
        log,
        now: Date.now,
      })
    },
    // An attempt's own branch and change counts, read in its worktree (M77).
    describeAttemptEnvironment: (attemptRoot) =>
      describeEnvironment({
        runGit: runBestOfNGit,
        workspaceRoot: attemptRoot,
        isWorkspaceTrusted: isProjectTrusted,
        log,
        now: Date.now,
      }),
    isPaidFeatureOn: (feature) => paid.gate.isOn(feature),
    notePaidUse: (feature, units, searchPriceUsd) => {
      paid.usage.add(feature, units, searchPriceUsd)
    },
    promptCacheRetention: () => currentSettings().modelApiPromptCacheRetention,
    // The session budget cap and the per-reply usage line (M82), read per
    // request and per reply so a changed setting applies at once.
    sessionBudgetUsd: () => currentSettings().modelApiSessionBudgetUsd,
    paidAuthority: paid.consent.authority,
    reservePaidRequest: async (body, feature, estimatedInputTokens, signal, reservationUsd) => {
      if (reservationUsd === undefined) {
        return await dailyPaid.reserve(body, feature, estimatedInputTokens, signal)
      }
      signal?.throwIfAborted()
      // A person-set daily limit's claim; none when no limit is set (D208).
      const claim = await dailyPaid.reserveExact(reservationUsd)
      if (claim === undefined) return
      try {
        signal?.throwIfAborted()
        return {
          ...claim,
          check: () => {
            signal?.throwIfAborted()
            claim.check()
          },
        }
      } catch (error: unknown) {
        await claim.settle(Usd.from(0).toAmount())
        throw error
      }
    },
    // D78's exact reservation for Muse Voice's batch transcription (lane V
    // seam 4): the same shared daily ledger, its Raise/Stop and its owner.
    reservePaidExtra: async (costUsd, signal) => {
      const claim = await reserveExactDaily(costUsd, signal)
      return paidExtraAdmission(claim, costUsd, signal)
    },
    // C-M101-1: the D78 daily claim behind automatic compaction. Exact-USD,
    // like the reservationUsd branch above; without it the host has no
    // production admission and automatic compaction stays dormant.
    paidDailyBudgetUsd: () => dailyPaid.capUsd(),
    reserveAutoCompaction: async (amount, signal) => {
      const claim = await reserveExactDaily(amount, signal)
      // No limit, no claim: automatic compaction stays dormant, never held.
      if (claim === undefined) return
      return {
        ...claim,
        check: () => {
          signal.throwIfAborted()
          claim.check()
        },
      }
    },
    showReplyUsage: () => currentSettings().modelApiReplyUsage,
    // Muse Code's MCP servers, run by this window for the Model API backend
    // (M50, PLAN.md D42): started in a trusted workspace only, stopped with
    // the host.
    createMcpServers: async (root, newPool) =>
      newPool(
        modelApiMcpPoolDeps({
          beforeWorkspaceProcessStart: () => checkpoints.markNativeBackend(),
          workspaceRoot: root,
          settingsPath: () => museSettingsPath(museConfig()),
          isWorkspaceTrusted: isProjectTrusted,
          clientVersion: version,
          platform: process.platform,
          jobExecutablePath: await windowsMcpJob?.(),
          shellJobAssembly: windowsJobAssembly,
          env: () => process.env,
          fetch: globalThis.fetch.bind(globalThis),
          // Each server's era verdict, kept across restarts (D213).
          verdictsDir: path.join(storageRoot, MCP_ERA_VERDICTS_DIR),
          log,
        }),
      ),
    legalScan: workspaceRoot === undefined ? undefined : runLegalScan,
    ideTools,
    webFetch,
    browserCheck,
    codeIntel: languageServices,
    isRepoMapInPrompt: () => currentSettings().modelApiRepoMap,
    isObservationPackingOn: () => currentSettings().modelApiObservationPacking,
    isFastPathOff: () => currentSettings()['judge.fastPathOff'],
    maxToolOutputBytes: () => currentSettings().modelApiMaxToolOutputBytes,
    mcpDeferThresholdTokens: () => currentSettings().modelApiMcpDeferTokens,
    mcpAlwaysLoadServers: () => currentSettings().modelApiMcpAlwaysLoad,
    pacingOwner: requestPacingOwner,
    isAutoCompactionOn: () => currentSettings().modelApiAutoCompaction,
    compactionOverrides: () => {
      const settings = currentSettings()
      return {
        thresholdTokens: settings.modelApiAutoCompactThresholdTokens,
        tailTokens: settings.modelApiAutoCompactTailTokens,
      }
    },
    autoCompactionEvaluated: () => IS_AUTO_COMPACTION_EVALUATED,
    strictTools: () => currentSettings().modelApiStrictTools,
    parallelReads: () => currentSettings().modelApiParallelReads,
    webSearchMaxPerRequest: () => currentSettings().webSearchMaxPerRequest,
    hookMaxStopContinuations: () => currentSettings().hooksMaxStopContinuations,
    hookMaxRunningCommands: () => currentSettings().hooksMaxRunningCommands,
    subagentMaxConcurrent: () => currentSettings().subagentMaxConcurrent,
    isShellKeepsDirectoryOn: () => currentSettings().modelApiShellKeepsDirectory,
    allowsPaidUse: async (request, requiresAsking) =>
      await paid.consent.allows(request, requiresAsking),
    isPaidUseRemembered: (feature) => paid.consent.isRemembered(feature),
    paidUseFence: (feature) => paid.consent.fence(feature),
    noteSubagentUsage: (modelId, usage) => {
      paid.usage.addSubagentUsage(modelId, usage)
    },
    noteReviewerUsage: (modelId, usage) => {
      paid.usage.addReviewerUsage(modelId, usage)
    },
    // M91 prompt/agent hook runs (D70): settled on the hookModels tally line.
    noteHookModelUsage: (modelId, usage) => {
      paid.usage.addHookModelUsage(modelId, usage)
    },
    // The command rules and permission profiles (M78), read at each call.
    permissionSettings: () => permissionSettingsOf(currentSettings()),
    memory: memory.store,
    // The settings are read at each use; a repository cannot set them (D15).
    verify: {
      checkRuns: reportChecksFor(workspaceRoot),
      isDiagnosticsOn: () => currentSettings().diagnosticsAfterEdits,
      checkCommands: () => currentSettings().checkCommands,
      isFormatOnEdit: () => currentSettings().formatOnEdit,
      diagnosticsAfterEdit: (files, signal, canReadFile) =>
        verifyEditor.diagnosticsAfterEdit(files, signal, canReadFile),
      formatAfterEdit: (absolutePath, text) => verifyEditor.formatAfterEdit(absolutePath, text),
    },
    createAttemptVerify: (attemptRoot) => {
      const editor = createDeferredVerifyEditor(
        {
          platform: process.platform,
          log,
          workspaceRoot: attemptRoot,
          realPath: canonicalPath,
        },
        vscode.Uri.joinPath(context.extensionUri, 'dist').fsPath,
      )
      return {
        checkRuns: reportChecksFor(attemptRoot),
        isDiagnosticsOn: () => currentSettings().diagnosticsAfterEdits,
        checkCommands: () => currentSettings().checkCommands,
        isFormatOnEdit: () => currentSettings().formatOnEdit,
        diagnosticsAfterEdit: (files, signal, canReadFile) =>
          editor.diagnosticsAfterEdit(files, signal, canReadFile),
        formatAfterEdit: (absolutePath, text) => editor.formatAfterEdit(absolutePath, text),
        dispose: () => {
          editor.dispose()
        },
      }
    },
    // Its own bundle, loaded when this backend first starts (M57, PLAN.md D6).
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', MODEL_API_BUNDLE_FILE).fsPath,
  })
  // Git and pull requests (M71): VS Code's git extension and GitHub sign-in,
  // made in the conversation Git bundle with the first conversation or the
  // first pull request command (PLAN.md D6), from these primitives.
  // The selected folder as given, not its canonical form: an own pull request's worktree
  // sits beside it and its record names it (the owner capture resolves links itself).
  const gitFeatures = gitFeaturesLoader(conversationGit, {
    workspaceRoot,
    storageRoot,
    hold: windowHold,
    registry: worktreeRegistry,
    workspaceState: context.workspaceState,
    // Muse Spark's own GitHub sign-in keeps its token here (M123, D104 §2b).
    secrets: context.secrets,
    fetch: liveFetch,
    userAgent: `${EXTENSION_NAME}/${version}`,
    runGit,
    // Someone else's pull request: no git checkout; the extension writes its files (M71).
    gitProcess: processGitProcess(),
    env: process.env,
    isCurrent: () => !nativeStarts.signal.aborted,
    // M123's native route (a host without `vscode.git`) stops its git with the window,
    // and ships in its own bundle (PLAN.md D6).
    signal: nativeStarts.signal,
    nativeGitBundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', NATIVE_GIT_BUNDLE_FILE)
      .fsPath,
    // Commit and push run hooks, which can write the workspace: admitted as any such command is (M72).
    admit: (start) => backend.startWorkspaceCommand(start, nativeStarts.signal),
    restartBackends: (reason) => restartBackend(reason),
    holdReleased: () => {
      for (const controller of controllers.values()) {
        controller.worktreeHoldReleased()
      }
    },
    log,
  })
  // The pull request command's refusal when its bundle cannot load.
  const gitPopups = loggedPopups(log)
  const watchedHosts = new WeakSet<AgentHost>()
  let chosenBackend: BackendKind | undefined
  // `Report a Problem` with no conversation open (M93): the dialog opens
  // once the surface it opened is ready to show it.
  let isReportPending = false
  // The pending open's way out (lane REPORTFLOW R2): a surface that never
  // becomes ready falls back to the editor itself instead of waiting
  // forever.
  let reportFallbackTimer: ReturnType<typeof setTimeout> | undefined
  function clearReportFallbackTimer(): void {
    if (reportFallbackTimer === undefined) {
      return
    }
    clearTimeout(reportFallbackTimer)
    reportFallbackTimer = undefined
  }
  /**
  The editor-native fallback (lane REPORTFLOW R2): the sealed draft
  behind Copy, Save and the issue page, needing neither the webview nor
  the report bundle. A fallback that itself fails says so once, in fixed
  words.
  */
  async function runReportFallbackNow(): Promise<void> {
    try {
      const bundle: typeof ReportFallbackBundle = await import('./host/support/reportFallbackEntry')
      if (typeof bundle.createReportFallback !== 'function') {
        throw new TypeError('The report fallback bundle does not export its factory')
      }
      const fallback = bundle.createReportFallback(
        { source: reportSource, io: vscodeReportEditorIo, window: vscodeReportFallbackWindow, log },
        UI_TEXT,
        uiLocale(),
      )
      await fallback.run(undefined, undefined)
    } catch (error: unknown) {
      reportError(log, 'fallback failed', error)
      void vscode.window.showErrorMessage(UI_TEXT.actionFailed)
    }
  }
  function armReportFallbackTimer(): void {
    clearReportFallbackTimer()
    reportFallbackTimer = setTimeout(() => {
      reportFallbackTimer = undefined
      if (!isReportPending) {
        return
      }
      // The surface never became ready: stop waiting for it and offer the
      // report in the editor itself.
      isReportPending = false
      void runReportFallbackNow().catch(logRejection(log, 'the problem report fallback'))
    }, REPORT_SURFACE_READY_TIMEOUT_MS)
  }
  let isHelpPending = false
  let isEstimatePending = false
  let isDeveloperPending = false
  const referenceBundle = referenceLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', REFERENCE_BUNDLE_FILE).fsPath,
    log,
  })
  // The report dialog's facts, journal and scrub context (M93, PLAN.md D72):
  // Local facts plus an optional unauthenticated public status read. The CLI's
  // sign-in comes from its credential file's
  // structure (no `account/read`), the key's presence from the secret store.
  const reportSource: ReportDataSource = {
    readFacts: async () => {
      // Every fact has its own bounded read (M93, lane REPORTFLOW R2): the
      // CLI probe, the installed version, the credential file, the key
      // store (which may prompt), the settings read, the status read and
      // the command list each answer in REPORT_FACT_TIMEOUT_MS or become
      // the word `unknown` for their fact. The backend actually running
      // conversations rides along too. This never throws for a failed
      // source: the report still opens.
      const settings = currentSettings()
      const configuration = vscode.workspace.getConfiguration()
      const gathered = await readExtensionReportFacts({
        extensionVersion: version,
        vscodeVersion: vscode.version,
        nodeVersion: process.versions.node,
        platform: process.platform,
        backend: settings.backend,
        sandbox: settings.shellSandbox,
        ...(chosenBackend !== undefined && { activeBackend: chosenBackend }),
        hasEnvironmentApiKey: backend.hasEnvironmentKey(),
        settingNames: manifestSettingNames(context.extension.packageJSON),
        inspectSetting: (name) => configuration.inspect(name),
        probeLaunch: () => {
          const resolution = backend.resolveLaunch()
          return resolution.ok
            ? { isFound: true, installDir: resolution.launch.installDir }
            : { isFound: false }
        },
        readCliVersion: (installDir) => backend.installedVersion(installDir),
        readContributorMode: () =>
          readContributorMode({ ...museConfig(), readTextFile: readTextFileSync }),
        readCredentialVerdict: () => backend.credentialFileVerdict(),
        readStoredKey: async () => (await credentials.getApiKey()) !== undefined,
        // An optional public status read cannot prevent the local report.
        readServiceStatus: () =>
          settings.backend === 'modelApi'
            ? keyClient().readServiceStatus(AbortSignal.timeout(MODEL_API_STATUS_READ_TIMEOUT_MS))
            : Promise.resolve(undefined),
        readCommands: () => Promise.resolve(vscode.commands.getCommands(true)),
      })
      return gathered.facts
    },
    readJournal: () => reports.readJournal(),
    readScrub: () =>
      reportScrubContext({
        workspaceRoots: (vscode.workspace.workspaceFolders ?? []).map(
          (folder) => folder.uri.fsPath,
        ),
        homeDir: homedir(),
        userName: () => userInfo().username,
        hostName: () => hostname(),
      }),
    nowMs: () => Date.now(),
    // "Report This" waits for its event's write before the snapshot,
    // bounded (lane REPORTFLOW R2, P3-7).
    flushJournal: (timeoutMs) => reports.flushWrites(timeoutMs),
    // The dialog's snapshot bounds this read and hides the reporter button
    // when it throws or hangs (lane REPORTFLOW R2).
    canUseVscodeReporter: async () => {
      const commands = await vscode.commands.getCommands(true)
      return commands.includes(VSCODE_COMMANDS.openIssueReporter)
    },
  }
  const conversationReports: ConversationReports = {
    source: reportSource,
    io: vscodeReportEditorIo,
    window: vscodeReportFallbackWindow,
    recordWebviewError: (error) => {
      reports.recordWebviewError(error)
    },
    record: (kind, code) => reports.record(kind, code),
    recordAudit: (audit) => {
      reports.recordAudit(audit)
    },
  }
  /** The host for the next conversation, by the same selection the sign-in gate uses. */
  const ensureSelectedHost = async () => {
    const host = await chooseAuthorizedHost(
      () => auth.backend,
      // Forced Model API asks the CLI nothing (Codex on 328efb52).
      async () =>
        await readBackendChoice({
          setting: currentSettings().backend,
          hasCli: backend.resolveLaunch().ok,
          hasCliSession,
          // A provider's secret counts as a Model API credential (M95, D74).
          // Could-not-read counts as present (fail closed) and the person is
          // told once: host choice never proceeds as if no key existed. The
          // projection itself loads with the auth bundle (dist/auth.js).
          hasStoredKey: () =>
            authBundle().hasStoredKey({
              owner: credentials,
              store: credentials,
              warn: (message) => {
                log.warn(message)
              },
              showWarning: (message) => {
                void vscode.window.showWarningMessage(message)
              },
              table: UI_TEXT,
              locale: uiLocale(),
            }),
        }),
      async (kind): Promise<AgentHost> =>
        kind === 'modelApi' ? await modelApi.ensureHost() : await backend.ensureHost(),
      () => auth.admissionGeneration,
    )
    if (host.info.kind !== chosenBackend) {
      // Said when it changes, not on every message (M39).
      chosenBackend = host.info.kind
      log.info(`Conversations run on the ${host.info.kind} backend`)
    }
    // One exit listener per host, however many messages ask for it (D25).
    if (host.info.kind === 'museCode' && !watchedHosts.has(host)) {
      watchedHosts.add(host)
      host.onExit((exit) => {
        if (!exit.isExpected) {
          // A fixed word, never the description itself (M93, D72).
          reports.record('backendExit', exitCodeWord(exit.description), { backend: 'museCode' })
        }
        for (const active of controllers.values()) {
          active.hostExited(exit)
        }
      })
    }
    return host
  }

  // Session history memory (M6): archived ids and the last session, per
  // workspace, in the extension's own `workspaceState`.
  const sessions: SessionMemory = {
    scheduledTitle: (kind, id) => {
      const parsed = z
        .record(z.string(), z.string())
        .safeParse(context.workspaceState.get<unknown>(WORKSPACE_STATE_KEYS.scheduledTitles) ?? {})
      return parsed.success ? parsed.data[`${kind}:${id}`] : undefined
    },
    // A value an earlier version (or a hand edit) stored that does not
    // validate reads as "none archived" instead of throwing (PLAN.md D25).
    archivedIds: () => {
      const parsed = archivedIdsSchema.safeParse(
        context.workspaceState.get<unknown>(WORKSPACE_STATE_KEYS.archivedSessions) ?? [],
      )
      return parsed.success ? parsed.data : []
    },
    setArchivedIds: async (ids) => {
      await context.workspaceState.update(WORKSPACE_STATE_KEYS.archivedSessions, [...ids])
    },
    // Sessions whose Muse Code event log failed (CLI recovery); a value
    // that does not validate reads as none, as above.
    damagedIds: () => {
      const parsed = damagedIdsSchema.safeParse(
        context.workspaceState.get<unknown>(WORKSPACE_STATE_KEYS.damagedSessions) ?? [],
      )
      return parsed.success ? parsed.data : []
    },
    setDamagedIds: async (ids) => {
      await context.workspaceState.update(WORKSPACE_STATE_KEYS.damagedSessions, [...ids])
    },
    lastSession: () => {
      const stored = context.workspaceState.get<unknown>(WORKSPACE_STATE_KEYS.lastSession)
      const parsed = lastSessionSchema.safeParse(stored)
      return parsed.success ? parsed.data : undefined
    },
    setLastSession: async (last) => {
      await context.workspaceState.update(WORKSPACE_STATE_KEYS.lastSession, last)
    },
  }

  const files: FileAccess = {
    // E1-picker-filter-binding (M105 W): the picker's media filters reach
    // the native dialog; without them every file looks attachable.
    showOpenDialog: async (filters) => {
      const dialogFilters = dialogFiltersOption(filters)
      const uris = await vscode.window.showOpenDialog({
        canSelectMany: true,
        openLabel: UI_TEXT.attachTitle,
        ...(dialogFilters !== undefined && { filters: dialogFilters }),
      })
      return (uris ?? []).map((uri): PickedFile => ({
        name: path.basename(uri.fsPath),
        fsPath: uri.fsPath,
        relativePath: relativePathInWorkspace(uri),
      }))
    },
    readFile: readPickedFile,
    canonicalRelativePath: async (fsPath) => {
      if (workspaceRoot === undefined) {
        return
      }
      const resolved = await confineWorkspacePath(workspaceRoot, fsPath, process.platform, toolIo)
      return resolved.ok
        ? { canonical: resolved.canonical, checkedAbsolute: resolved.checkedAbsolute }
        : undefined
    },
    pickMentionFile: () =>
      pickMentionFile({
        createQuickPick: () => vscode.window.createQuickPick(),
        mentions,
        limit: QUICK_PICK_LIMIT,
        placeholder: UI_TEXT.mentionFile,
      }),
    // A dropped URI is the UI side's name for the file; in a remote window it
    // is mapped to this (remote) side's as VS Code maps URIs itself (D27).
    toRelativePath: (uri) =>
      relativePathInWorkspace(
        vscode.Uri.from(hostSideUri(vscode.Uri.parse(uri), vscode.env.remoteName)),
      ),
  }

  const runHostAction = async (action: HostAction, query?: string): Promise<void> => {
    switch (action) {
      case 'openSettings': {
        // The failed row's budget button (M88, D67 item 16) deep-links to
        // the budget setting itself; anything else opens our section.
        await vscode.commands.executeCommand(
          VSCODE_COMMANDS.openSettings,
          query ?? SETTINGS_SECTION,
        )
        break
      }
      case 'openKeybindings': {
        await vscode.commands.executeCommand(VSCODE_COMMANDS.openKeybindings, SETTINGS_SECTION)
        break
      }
      case 'openLog': {
        channel.show(true)
        break
      }
      case 'toggleFocusView': {
        await toggleFocusView({
          isFocusViewEnabled: () => currentSettings().focusView,
          setFocusViewEnabled: (isEnabled) => updateSetting('focusView', isEnabled),
        })
        break
      }
      case 'toggleCtrlEnterToSend': {
        await updateSetting('useCtrlEnterToSend', !currentSettings().useCtrlEnterToSend)
        break
      }
      case 'hideOnboarding': {
        await updateSetting('hideOnboarding', true)
        break
      }
      case 'openMuseSettings': {
        const settingsPath = museSettingsPath(museConfig())
        if (await isExistingPath(settingsPath)) {
          await vscode.window.showTextDocument(vscode.Uri.file(settingsPath))
        } else {
          void vscode.window.showInformationMessage(
            fill(UI_TEXT.museSettingsMissing, { path: settingsPath }),
          )
        }
        break
      }
      case 'manageSkills': {
        await cliFeatures.manageSkills()
        break
      }
      case 'importSkills': {
        await cliFeatures.importSkills()
        break
      }
      case 'importFromAgents': {
        await cliFeatures.importFromAgents()
        break
      }
      case 'showMcpServers': {
        await cliFeatures.showMcpServers()
        break
      }
      case 'showHooks': {
        await cliFeatures.showHooks()
        break
      }
      case 'showMemory': {
        await memoryView.showMemory()
        break
      }
      case 'newWorktree': {
        await worktrees.newWorktree()
        break
      }
      case 'removeWorktree': {
        await worktrees.removeWorktree()
        break
      }
      case 'openPullRequestInConversation': {
        await openPullRequestInConversation(gitFeatures, gitPopups.showError)
        break
      }
      case 'openModelApiStatus': {
        await vscode.env.openExternal(vscode.Uri.parse(`${MODEL_API_BASE_URL}/status`))
        break
      }
      case 'restartMuseCode': {
        // A notice's Restart (a D26 fault, or Muse Code not answering): the
        // next message continues the conversation (D25).
        await restartMuseCode('asked for from a notice in the panel')
        break
      }
      // The bundled skills' offer (M89): Install and Update are the same steps.
      case 'installBundledSkills':
      case 'updateBundledSkills': {
        await installBundledSkills()
        break
      }
      case 'declineBundledSkills': {
        await bundledSkillsOffer.decline()
        break
      }
      // M95 (PLAN.md D74, lane U): the first-run screen, the picker's rows
      // and the setup confirmation reach lane K's Models & Agents commands
      // through the registered ids (an explicit error until lane K lands).
      case 'startWithOwnModel': {
        await vscode.commands.executeCommand(COMMAND_IDS.startWithOwnModel)
        break
      }
      case 'addModelProvider': {
        await vscode.commands.executeCommand(COMMAND_IDS.addModelProvider)
        break
      }
      case 'manageModels': {
        await vscode.commands.executeCommand(COMMAND_IDS.modelsAndAgents)
        break
      }
      case 'openUsagePage': {
        await vscode.commands.executeCommand('museSpark.openUsagePage')
        break
      }
      case 'showWhatsNew': {
        whatsNew.show()
        break
      }
      // M104 lane D: the portable presentation pages' openers in VS Code —
      // the walkthrough and the Models & Agents roles. showPlans is the
      // conversation controller's own, as the showPlans message is.
      case 'showWalkthrough': {
        await vscode.commands.executeCommand(COMMAND_IDS.openWalkthrough)
        break
      }
      case 'showRoles': {
        await vscode.commands.executeCommand(COMMAND_IDS.modelsAndAgents)
        break
      }
    }
  }

  // One per window (M82): a notice two surfaces on one session receive is
  // raised once, and only while the window is unfocused. The ports read
  // the live host (setting, focus, VS Code's own notification).
  const backgroundNotifier = new BackgroundNotifier(vscodeBackgroundNoticeDeps(log))

  // Extension hooks on both backends (M91 lane E, PLAN.md D70): FileChanged,
  // ConfigChange, Setup, Manual and DirectoryAdded fire from the window, so
  // the backend in use does not matter. The runner loads lazily from
  // dist/extensionHooks.js the first time one fires; activation never pays
  // for it, and a window that never fires one never loads it.
  const hookBundle = extensionHooksBundle(
    vscode.Uri.joinPath(context.extensionUri, 'dist', EXTENSION_HOOKS_BUNDLE_FILE).fsPath,
    log,
  )
  const hookChannel = vscode.window.createOutputChannel(`${PRODUCT_NAME} Hooks`)
  let hookRunner: ExtensionHookRunner | undefined
  let hookRunnerLoading: Promise<ExtensionHookRunner | undefined> | undefined
  const createHookRunnerFor = async (
    shouldAnnounceFailure: boolean,
  ): Promise<ExtensionHookRunner | undefined> => {
    if (hookRunner !== undefined) {
      return hookRunner
    }
    let loaded: ExtensionHooksModule
    try {
      loaded = await hookBundle.loadBundle()
    } catch {
      // Fixed words only: a bundle-load failure can name a path under the
      // user's profile (M94 lane K).
      log.warn('Extension hooks are unavailable')
      if (shouldAnnounceFailure) {
        void vscode.window.showWarningMessage(UI_TEXT.extensionHooksUnavailable)
      }
      return undefined
    }
    const runner = loaded.createExtensionHookRunner(
      {
        io: fileContextIo,
        runHook: (command, payload, cwd, timeoutMs, signal, extraEnvNames) => {
          const run = toolIo.runHook?.bind(toolIo)
          if (run === undefined) throw new Error(UI_TEXT.hooksNotRunnable)
          return run(command, payload, cwd, timeoutMs, signal, extraEnvNames)
        },
        platform: process.platform,
        workspaceRoot: workspaceRoot ?? '',
        settingsPath: museSettingsPath(museConfig()),
        isWorkspaceTrusted: isProjectTrusted,
        isHooksEnabled: () => currentSettings().modelApiHooks,
        now: () => Date.now(),
        isIndexed: (relativePath) => mentions.contains(relativePath),
        notice: (level, text) => {
          registry.broadcast({ type: 'notice', level, text })
        },
        showOutput: (title, text) => {
          hookChannel.appendLine(`--- ${title} ---`)
          hookChannel.append(text.endsWith('\n') ? text : `${text}\n`)
          hookChannel.show(true)
        },
        warn: (message) => {
          log.warn(message)
        },
      },
      UI_TEXT,
      uiLocale(),
    )
    await runner.reload()
    hookRunner = runner
    return runner
  }
  const hookRunnerFor = async (
    shouldAnnounceFailure: boolean,
  ): Promise<ExtensionHookRunner | undefined> => {
    // One in-flight factory preserves the window-wide debounce and process cap.
    hookRunnerLoading ??= createHookRunnerFor(shouldAnnounceFailure)
    const loading = hookRunnerLoading
    try {
      return await loading
    } finally {
      if (hookRunnerLoading === loading) hookRunnerLoading = undefined
    }
  }
  /** The gates before the bundle even loads: untrusted or opted out, nothing fires. */
  const areHooksArmed = (): boolean =>
    workspaceRoot !== undefined && isProjectTrusted() && currentSettings().modelApiHooks
  /** Run with the window's hook runner; failures stay in the log unless announced. */
  const withHookRunner = async (
    run: (runner: ExtensionHookRunner) => Promise<void>,
    shouldAnnounceFailure: boolean,
  ): Promise<void> => {
    if (!areHooksArmed()) {
      return
    }
    // A loaded runner runs at once, inside the event: a ConfigChange moves
    // Tab's policy epoch before anything is awaited (RVM94KR2 3).
    const runner = hookRunner ?? (await hookRunnerFor(shouldAnnounceFailure))
    if (runner === undefined) {
      return
    }
    await run(runner)
  }
  /** Run one Manual hook by command or description; false when no hook matches. */
  const runManualHookByName = async (name: string): Promise<{ matched: boolean }> => {
    if (!areHooksArmed()) {
      void vscode.window.showInformationMessage(UI_TEXT.hooksNotRunnable)
      return { matched: false }
    }
    let outcome: { matched: boolean } = { matched: false }
    await withHookRunner(async (runner) => {
      outcome = await runner.runManual(name)
      if (!outcome.matched) {
        void vscode.window.showWarningMessage(fill(UI_TEXT.manualHookNoneNamed, { name }))
      } else if ('failedReason' in outcome && typeof outcome.failedReason === 'string') {
        void vscode.window.showWarningMessage(
          fill(UI_TEXT.manualHookFailed, { name, reason: outcome.failedReason }),
        )
      } else {
        void vscode.window.showInformationMessage(fill(UI_TEXT.manualHookDone, { name }))
      }
    }, true)
    return outcome
  }

  const loadConversation = conversationLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', CONVERSATION_BUNDLE_FILE).fsPath,
    log,
  })
  // M113 V: the command loads two separate bundles on its first use only.
  const loadReportingPanel = reportPanelLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', 'reportingPanel.js').fsPath,
    log,
  })
  // M116 (C-M116-6): the window's playbook. Activation holds this loader and
  // the data it needs; dist/playbook.js loads on the first playbook request
  // and runs the policy on a worker thread of its own. `/playbook` in the
  // composer (M126 F9) answers from the same window's journal.
  const playbookBundlePath = vscode.Uri.joinPath(
    context.extensionUri,
    'dist',
    PLAYBOOK_WINDOW_BUNDLE_FILE,
  ).fsPath
  const loadPlaybook = playbookWindowLoader(playbookBundlePath, log)
  const playbookDataFolder = agentDataFolder({
    platform: process.platform,
    env: process.env,
    homeDir: homedir(),
  })
  let playbookWindow: PlaybookWindowBundle | undefined
  const playbook = (): PlaybookWindowBundle => {
    playbookWindow ??= loadPlaybook().createPlaybookWindow(
      {
        bundlePath: playbookBundlePath,
        agentDataFolder: playbookDataFolder,
        workspaceRoot,
        isWorkspaceTrusted: () => vscode.workspace.isTrusted,
        platform: process.platform,
        systemRoot: process.env['SystemRoot'],
        shellJobAssembly: windowsJobAssembly,
        reviewCharter: (targets) => bundledSkillsBundle().playbookReviewerCharter(targets),
        ui: vscode.window,
        log,
      },
      UI_TEXT,
      uiLocale(),
    )
    return playbookWindow
  }
  context.subscriptions.push({
    dispose: () => {
      playbookWindow?.dispose()
    },
  })
  /**
  M116 (D218): the team runner's rounds run on the window's playbook worker.
  The capacity holder starts refreshing on the governor's readings the first
  time a team starts a round; until then admission reads unknown and pauses
  nothing (D219). A redesign the policy offers is journaled and told to the
  orchestrator's conversation; the team has no redesign surface of its own.
  */
  const teamPlaybook = (): Omit<TeamPlaybookPort, 'head'> => {
    if (!isTeamCapacityWired) {
      isTeamCapacityWired = true
      onResourceWindow((resource) => {
        const pull = (): void => {
          void teamCapacity.refresh(() => resource.port.status())
        }
        pull()
        resource.port.subscribe(pull)
      })
    }
    return playbook().team(() => ({
      ci: teamCi.get() ?? { known: false },
      capacity: teamCapacity.get(),
    }))
  }
  const reportingPanels = new Map<string, ReportPanel>()
  const showDeterministicReport = async (
    surface: ChatSurface | undefined,
    argumentsText = '',
  ): Promise<void> => {
    if (surface !== undefined && !registry.has(surface))
      throw new Error(UI_TEXT.reportUi.generationFailed)
    const id = surface?.id ?? 'window'
    let reportingPanel = reportingPanels.get(id)
    if (reportingPanel === undefined) {
      const reportController = surface === undefined ? undefined : controllerFor(surface)
      reportingPanel = loadReportingPanel().createReportingWindow(
        {
          context: {
            extensionUri: context.extensionUri,
            resolveWebviewBundle,
            l10n,
            log,
          },
          generatorVersion: version,
          ...(reportController !== undefined && {
            questions: reportController.reportingQuestions(),
          }),
          // M113 C-M113-2: the session report reads this surface's live
          // conversation (or its stored Model API session by id); usage reads
          // the shared journal. Only identifiers cross into the lazy bundle.
          ...(surface !== undefined && {
            reportSessionHistory: () =>
              registry.has(surface)
                ? (reportController?.reportingSessionHistory() ?? Promise.resolve(null))
                : Promise.resolve(null),
          }),
          // M113 C-M113-4: the estimate report runs M117's engine for the
          // validated request through the lazy estimator bundle, in every
          // window. The bundle loads on the first estimate report only.
          reportEstimateRun: (request, signal) =>
            (surface === undefined ? windowEstimator : estimatorForSurface(surface)).estimate(
              request,
              signal,
            ),
          ...(context.storageUri !== undefined && {
            reportStoredSessionDir: path.join(context.storageUri.fsPath, MODEL_API_SESSIONS_DIR),
          }),
          reportBeforeRead: () => usageRecording.flush(),
          reportReadBudgets: async () => [
            ...(await dailyPaid.readToday()),
            ...(await modelApi.readUsageBudgets()),
          ],
          reportUsageDataFolder: agentDataFolder({
            platform: process.platform,
            env: process.env,
            homeDir: homedir(),
          }),
          // M116 (D218): report generations that attempt the github read
          // feed the team runner's CI holder; idle CI reads absent until
          // its first run lands in a report.
          noteGithubCi: (outcome) => {
            teamCi.set(
              'failed' in outcome ? { known: false } : { known: true, hasCi: outcome.runs > 0 },
            )
          },
          workspaceRoot,
          storageRoot,
          attachMarkdown: (text) => {
            if (surface === undefined || !registry.has(surface))
              throw new Error(UI_TEXT.reportUi.generationFailed)
            controllerFor(surface).attachReportMarkdown(text)
            return Promise.resolve()
          },
          openProblem: async () => {
            await vscode.commands.executeCommand(COMMAND_IDS.reportProblem)
          },
        },
        l10n.table,
        l10n.locale,
      )
      reportingPanels.set(id, reportingPanel)
      context.subscriptions.push(reportingPanel)
    }
    await reportingPanel.open(argumentsText)
  }
  // M105 W: the lazy media bindings. Activation carries only these loaders;
  // dist/media.js (attach port), dist/mediaHost.js (the registry, the open
  // hook and contributor consent; RVMEDIAV 8) and dist/screenRecord.js
  // (recording command) load on first use. Recorder-produced files live under
  // recordingTempRoot, the one directory the media open hook exempts from
  // workspace confinement.
  const loadMedia = mediaBundleLoader(path.join(context.extensionPath, 'dist', 'media.js'), log)
  const loadMediaHost = mediaHostBundleLoader(
    path.join(context.extensionPath, 'dist', 'mediaHost.js'),
    log,
  )
  const recordingTempRoot = path.join(context.globalStorageUri.fsPath, 'muse-screen')
  // PARITYREC: Attach latest reads the running platform's OS recordings
  // locations (Linux Videos, Windows Screen Recordings and Captures, macOS
  // Desktop). The discovery modules live in dist/screenRecord.js, required
  // on the first latest command, so activation never carries the scanner
  // (budget). On Windows the Videos and Captures known folders resolve first
  // (redirect-aware) and each preview copy gets its owner-only directory
  // (icacls, verified). Nothing found keeps discovery's words, which name
  // the folders it searched.
  const loadScreenRecord = screenRecordLoader(
    path.join(context.extensionPath, 'dist', 'screenRecord.js'),
    log,
  )
  // The window's screen recorder: one driver per window, so its busy state
  // holds across commands; the window closing ends a picker and any run.
  const recordingLifetime = new AbortController()
  context.subscriptions.push({
    dispose: () => {
      recordingLifetime.abort()
    },
  })
  let screenRecordingDriver: ScreenRecordingDriver | undefined
  // The first recording start's in-flight driver creation; concurrent first
  // commands share it, and a failure clears it so the next command retries.
  let screenRecordingDriverPromise: Promise<ScreenRecordingDriver | undefined> | undefined
  // The macOS permission the system last refused; the command's refusal takes it once.
  let refusedRecordingPermission: 'screen' | 'microphone' | undefined
  const latestScreenRecording = async (): Promise<ScreenRecordingResult> => {
    const bundle = loadScreenRecord()
    const folders =
      process.platform === 'win32' ? await bundle.resolveWindowsRecordingFolders() : {}
    const latestPort = bundle.createLatestRecordingPort({
      platform: process.platform,
      tempRoot: recordingTempRoot,
      ...folders,
      ...(process.platform === 'win32' && {
        createPrivateDirectory: () => bundle.createWindowsPrivateDirectory(recordingTempRoot),
      }),
    })
    return await bundle.findLatestRecording(latestPort)
  }
  const schedulesLifetime = new AbortController()
  const backgroundSchedules = new Map<
    string,
    {
      readonly agent: BackendSession
      readonly backend: BackendKind
      readonly title: string
      status: 'idle' | 'running'
      turnId?: string
    }
  >()
  const scheduleIdeOptions = new WeakMap<
    StartSessionOptions,
    { agent?: BackendSession | undefined; readonly dispose: () => void }
  >()
  /**
  The deferred conversation schedule surfaces (dist/scheduleSurfaces.js,
  D6): the delivery target readout, the scheduled-question settlement and
  the schedules panel commands. Warmed when the schedule wiring builds so
  the first delivery finds them; every caller past liveSchedule awaits the
  load, while liveSchedule reads the cache synchronously and falls back to
  the unattended path only inside the load window, so a first fire still
  runs. A bundle that cannot load refuses the run that needed it.
  */
  let loadedScheduleSurfaces: typeof ScheduleSurfaces | undefined
  const loadScheduleSurfaces = async (): Promise<typeof ScheduleSurfaces> => {
    if (loadedScheduleSurfaces !== undefined) return loadedScheduleSurfaces
    try {
      loadedScheduleSurfaces = await import('./host/conversation/scheduleSurfacesEntry.js')
      return loadedScheduleSurfaces
    } catch (error: unknown) {
      throw new Error(
        'the scheduleSurfaces.js bundle could not be loaded; schedule surfaces are unavailable',
        { cause: error },
      )
    }
  }
  const liveSchedule = (schedule: ScheduleV2) => {
    const surfaces = loadedScheduleSurfaces
    for (const controller of controllers.values()) {
      if (surfaces === undefined) break
      const live = surfaces.scheduleTargetOf(controller.scheduleSnapshot(), schedule)
      if (live !== undefined) return live
    }
    if (schedule.target.kind !== 'conversation') return
    const background = backgroundSchedules.get(schedule.target.sessionId)
    return background?.backend === schedule.target.backend
      ? {
          agent: background.agent,
          status: background.status,
          ...(background.turnId !== undefined && { activeTurnId: background.turnId }),
        }
      : undefined
  }
  const scheduleModel = (schedule: ScheduleV2) =>
    schedule.paidConsent?.modelId ??
    liveSchedule(schedule)?.agent.modelId ??
    controllers.values().next().value?.scheduleModelId() ??
    DEFAULT_MODEL_ID
  const isScheduleActive = () =>
    SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady &&
    currentSettings().schedules &&
    isProjectTrusted() &&
    !schedulesLifetime.signal.aborted &&
    auth.current.status === 'signedIn'
  // Muse Code timed sends' account binding (M88 lane C, D67 item 15):
  // the credential file's structure as the host reads it now, what each
  // workspace last saw of it, and the transcript the sweep speaks
  // through. Presence only, never a value.
  const museCodeScheduleSeen = (): Record<string, unknown> => {
    const parsed = z
      .record(z.string(), z.unknown())
      .safeParse(
        context.workspaceState.get<unknown>(WORKSPACE_STATE_KEYS.museCodeScheduleBinding) ?? {},
      )
    return parsed.success ? parsed.data : {}
  }
  const museCodeScheduleBinding: MuseCodeBindingPorts = {
    hasEnvironmentKey: () => backend.hasEnvironmentKey(),
    currentSignIn: () => museCodeSignInOf(backend.credentialFileVerdict()),
    seen: {
      load: (key: string) => Promise.resolve(museCodeScheduleSeen()[key]),
      save: async (key: string, seen: MuseCodeSeen): Promise<void> => {
        await context.workspaceState.update(WORKSPACE_STATE_KEYS.museCodeScheduleBinding, {
          ...museCodeScheduleSeen(),
          [key]: seen,
        })
      },
    },
    notice: (text: string) => {
      for (const controller of controllers.values()) controller.scheduleNotice(undefined, text)
    },
  }
  const scheduleHost: ScheduleEditorDeliveryPorts['host'] = async (kind, key) => {
    if (
      workspaceRoot === undefined ||
      key !== workspaceKey(path.resolve(workspaceRoot)) ||
      !isScheduleActive()
    )
      throw new Error(UI_TEXT.scheduleV2.messages.targetUnavailable)
    const host = kind === 'modelApi' ? await modelApi.ensureHost() : await backend.ensureHost()
    if (!isScheduleActive()) throw new Error(UI_TEXT.scheduleV2.messages.targetUnavailable)
    return host
  }
  const scheduleDelivery: ScheduleEditorDeliveryPorts | undefined =
    workspaceRoot === undefined
      ? undefined
      : {
          workspaceRoot,
          platform: process.platform,
          dialect: process.platform === 'win32' ? 'powershell' : 'bash',
          io: toolIo,
          signal: schedulesLifetime.signal,
          isActive: isScheduleActive,
          generation: () => auth.admissionGeneration,
          host: scheduleHost,
          teamBoards: createScheduleTeamBoards({
            workspaceRoot,
            isActive: isScheduleActive,
            admit: (input) => teamHost.admitScheduledBoardTask(input),
          }),
          admit: (schedule) =>
            admitMuseCodeOnce(schedule, { ...museCodeScheduleBinding, nowMs: Date.now() }),
          // An unsent once-send's outcome (M88 lane C): said in every
          // live conversation, and raised while unfocused through the
          // first one. Map reads and posts only, so it never throws.
          settled: (result, schedule) => {
            voiceOnceOutcome(result, schedule, {
              notice: (text) => {
                for (const controller of controllers.values())
                  controller.scheduleNotice(undefined, text)
              },
              attention: (notice) => {
                controllers.values().next().value?.notifyScheduleOutcome(notice)
              },
            })
          },
          findLive: liveSchedule,
          options: async (schedule) => {
            const options: StartSessionOptions = {
              workspaceRoot,
              modelId: scheduleModel(schedule),
              approvalMode: 'promptUnmatched',
            }
            if ('backend' in schedule.target && schedule.target.backend === 'museCode') {
              const owner: { agent?: BackendSession | undefined } = {}
              const caller = await ideServer.bindCaller(() => {
                const run = owner.agent?.getScheduledRun?.()
                return { isReady: run !== undefined, ...(run !== undefined && { run }) }
              })
              const configured = { ...options, mcpServers: { ide: caller.endpoint } }
              scheduleIdeOptions.set(configured, {
                get agent() {
                  return owner.agent
                },
                set agent(agent: BackendSession | undefined) {
                  owner.agent = agent
                },
                dispose: () => {
                  caller.dispose()
                },
              })
              return configured
            }
            return options
          },
          bindSession: (session, options) => {
            const caller = scheduleIdeOptions.get(options)
            if (caller !== undefined) caller.agent = session
            // The start learns its session id only now: record the secret it
            // was loaded with, so a later resume re-presents it (a fresh
            // secret per resume is rejected when the session is already
            // loaded in the same serve life).
            const presented = options.mcpServers?.['ide']
            if (presented !== undefined && 'headers' in presented) {
              ideServer.noteSessionSecret(session.sessionId, presented)
            }
          },
          releaseOptions: (options) => {
            scheduleIdeOptions.get(options)?.dispose()
            scheduleIdeOptions.delete(options)
          },
          publish: async (agent, details) => {
            const parsed = z
              .record(z.string(), z.string())
              .parse(
                context.workspaceState.get<unknown>(WORKSPACE_STATE_KEYS.scheduledTitles) ?? {},
              )
            await context.workspaceState.update(
              WORKSPACE_STATE_KEYS.scheduledTitles,
              Object.fromEntries(
                Object.entries({
                  ...parsed,
                  [`${details.backend}:${agent.sessionId}`]: details.title,
                }).slice(-SCHEDULE_BACKGROUND_TITLES_KEPT),
              ),
            )
            const entry: {
              readonly agent: BackendSession
              readonly backend: BackendKind
              readonly title: string
              status: 'idle' | 'running'
              turnId?: string
            } = { agent, backend: details.backend, title: details.title, status: 'idle' }
            backgroundSchedules.set(agent.sessionId, entry)
            for (const controller of controllers.values())
              controller.scheduleNotice(undefined, details.notice)
            const children = new Set<string>()
            const items = details.history?.items ?? []
            for (const item of items)
              if (item.kind === 'subagent' && item.childSessionId !== undefined)
                children.add(item.childSessionId)
            const stop = agent.onEvent((event) => {
              if (
                'item' in event &&
                event.item.kind === 'subagent' &&
                event.item.childSessionId !== undefined
              )
                children.add(event.item.childSessionId)
              if (
                'turnId' in event &&
                typeof event.turnId === 'string' &&
                isChildTurn(event.turnId, children)
              )
                return
              if (event.type === 'turnStarted') {
                entry.turnId = event.turnId
                entry.status = 'running'
              } else if (event.type === 'turnCompleted' && event.turnId === entry.turnId) {
                delete entry.turnId
                entry.status = 'idle'
              }
            })
            return () => {
              stop()
              if (backgroundSchedules.get(agent.sessionId) === entry)
                backgroundSchedules.delete(agent.sessionId)
            }
          },
          submitted: (agent, run, text, submission) => {
            for (const controller of controllers.values())
              controller.scheduledSubmission(agent, run, text, submission)
          },
          row: (agent, text) => {
            for (const controller of controllers.values()) controller.scheduleNotice(agent, text)
          },
          deferQuestions: async (agent, event, run) => {
            const controller = controllers.values().next().value
            if (controller === undefined) throw new Error(UI_TEXT.questionAnswerFailed)
            let kind = backgroundSchedules.get(agent.sessionId)?.backend
            if (kind === undefined)
              for (const candidate of controllers.values()) {
                const session = candidate.boardSession()
                if (session?.sessionId === agent.sessionId) {
                  kind = session.backend
                  break
                }
              }
            if (kind === undefined) throw new Error(UI_TEXT.questionAnswerFailed)
            const snapshot = controller.scheduleSnapshot()
            await snapshot.attach(agent, kind)
            const surfaces = await loadScheduleSurfaces()
            await surfaces.settleScheduledQuestion(snapshot, agent, event, run)
          },
          safety: (action, requester) => {
            return !isScheduleActive() ||
              !requester.startsWith('schedule:') ||
              (action.class === 'webFetch' &&
                currentSettings().sandboxNetwork === SANDBOX_NETWORK_DENIED)
              ? UI_TEXT.scheduleV2.messages.targetUnavailable
              : undefined
          },
          caller: () => ({
            source: 'interactive',
            isInteractive: true,
            scheduledPrompts: isScheduleActive() && paid.gate.isOn('scheduledPrompts'),
            maxBudgetUsd: dailyPaid.capUsd(),
          }),
          billing: {
            modelId: scheduleModel,
            host: () => modelApi.ensureHost(),
            generation: () => auth.admissionGeneration,
            capUsd: () => dailyPaid.capUsd(),
            isActive: isScheduleActive,
            isOn: (feature) => paid.gate.isOn(feature),
            ask: async ({ request }) => {
              let entry: { readonly askPaidUse: typeof askPaidUseFn }
              try {
                entry = await import('./host/paid/paidEntry.js')
              } catch (error: unknown) {
                throw new Error(
                  'the paid.js bundle could not be loaded; paid consent is unavailable',
                  { cause: error },
                )
              }
              return await entry.askPaidUse(request, vscode.workspace.isTrusted)
            },
            reserve: async (schedule, amount, signal) => {
              signal.throwIfAborted()
              // The shared daily cap first: over it the stop sentence refuses.
              const claim = await dailyPaid.reserveExact(amount)
              // Then the schedule's own caps against the same day pool (the
              // consent gates a shared budget, so the pool exists here).
              await checkScheduleOwnCap(schedule, amount, async () => {
                const rows = await dailyPaid.readToday()
                return sumUsd(...rows.map((row) => row.budget.spentUsd))
              })
              // Paid consent always carries a shared budget; without one set
              // the fire is admitted through a claim that enforces nothing.
              return claim ?? passthroughSpendClaim(amount, signal)
            },
          },
        }
  // M52's v1 jobs migrate into v2 once delivery is certified: before that
  // the v1 list (with its manual Run) stays untouched, and after it each
  // v1 job is verified in v2 before its v1 file is removed.
  const scheduleMigration =
    context.storageUri === undefined || !SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady
      ? undefined
      : {
          source: createFileScheduleMigrationSource(
            path.join(context.storageUri.fsPath, MODEL_API_SCHEDULES_DIR),
          ),
          zone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
        }
  const schedulesBridge = createSchedulesBridge({
    distDir: vscode.Uri.joinPath(context.extensionUri, 'dist').fsPath,
    log,
    isEnabled: () => currentSettings().schedules,
    isDeliveryReady: () => SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady,
    defaultDelivery: () => currentSettings().scheduleDefaultDelivery,
    pauseAfterFailures: () => currentSettings().schedulePauseAfterFailures,
    isWorkspaceTrusted: isProjectTrusted,
    ...(scheduleDelivery !== undefined && { delivery: scheduleDelivery }),
    ...(scheduleMigration !== undefined && { migration: scheduleMigration }),
    museCodeBinding: museCodeScheduleBinding,
  })
  // Warm the deferred schedule surfaces while the wiring builds, so the
  // first delivery finds them; liveSchedule still falls back to the
  // unattended path inside the load window.
  void loadScheduleSurfaces().catch((error: unknown) => {
    log.warn(`schedule surfaces preload failed: ${failureForLog(error)}`)
  })
  scheduleWorkspace.value = scheduleWindowWorkspace(
    schedulesBridge,
    workspaceRoot,
    isScheduleActive,
    log,
  )
  scheduleWorkspace.value.refresh()
  context.subscriptions.push(scheduleWorkspace.value)
  const controllerFor = (surface: ChatSurface): ConversationController => {
    let controller = controllers.get(surface.id)
    if (controller === undefined) {
      const factory = loadConversation()
      const tasksTab = new TasksPanel(
        hostContext,
        () => {
          if (registry.has(surface)) {
            surface.reveal()
          }
        },
        (released) => {
          if (tasksTabs.get(surface.id) === released) {
            tasksTabs.delete(surface.id)
          }
        },
      )
      tasksTabs.set(surface.id, tasksTab)
      // What every editor answers the same way (settings, the paid gate, the
      // model API manager); VS Code supplies its own modals and windows.
      const sharedDeps = composeConversationDeps({
        editor: {
          openExternal: (url) => {
            void vscode.env.openExternal(vscode.Uri.parse(url))
          },
          copyText: async (text) => {
            await vscode.env.clipboard.writeText(text)
          },
          saveAll: async () => {
            await vscode.workspace.saveAll(false)
          },
          confirm: async (title, detail, action) =>
            (await vscode.window.showWarningMessage(title, { modal: true, detail }, action)) ===
            action,
          openFolderInNewWindow: async (absolutePath) => {
            await vscode.commands.executeCommand(
              VSCODE_COMMANDS.openFolder,
              vscode.Uri.file(absolutePath),
              { forceNewWindow: true },
            )
          },
        },
        settings: currentSettings,
        auth,
        workspaceRoot,
        platform: process.platform,
        realPath: canonicalPath,
        paid,
        modelApi,
        isKeyStored: () => isKeyStored,
        museVoiceSetup,
        backgroundSessions: () =>
          [...backgroundSchedules].map(([sessionId, background]) => ({
            sessionId,
            backend: background.backend,
            status: background.status,
            name: background.title,
            workspaceRoot,
          })),
        controllers: () => controllers.values(),
        isProjectTrusted,
        toolImageIo: toolImagePreviewIo(toolIo, async (fsPath) => {
          const stat = await vscode.workspace.fs.stat(vscode.Uri.file(fsPath))
          return stat.size
        }),
      })
      controller = factory.createConversation(
        {
          usageRecording,
          runManualHook: runManualHookByName,
          rewriteMessage: async (text) => {
            const runner = areHooksArmed() ? await hookRunnerFor(false) : undefined
            return await runner?.rewriteMessage(text)
          },
          surface,
          questions: factory.questionsForHost(questionsStore, questionsDeferAfterSeconds),
          showDeterministicReport: (argumentsText) =>
            showDeterministicReport(surface, argumentsText),
          playbookSource: {
            loadBundle: () => playbook().answerBundle(),
            agentDataFolder: playbookDataFolder,
            workspaceRoot,
            table: l10n.table,
            locale: l10n.locale,
            log,
          } satisfies PlaybookSource,
          playbook: (host) =>
            hasWindowPlaybook(playbookDataFolder, log) ? playbook().conversation(host) : undefined,
          playbookPanel: playbookPanelChannel(playbook, log),
          tasksTab,
          auth,
          ensureHost: ensureSelectedHost,
          orchestratorSlot: {
            resolveForNewConversation: async (_pickerModelId, host) => {
              if (!teamHost.canConfigure()) return
              const { readOrchestratorOverride, validateOrchestratorSettings } =
                await import('./core/team/teamPanelEntry')
              const override = readOrchestratorOverride({
                get: (key) => context.workspaceState.get(key),
              })
              if (override === undefined) return
              // The complete saved settings are checked against the resolved
              // model's current capabilities before any session exists: an
              // unsupported value refuses with its reason, never silently
              // changed or left unapplied.
              const unsupported = validateOrchestratorSettings(
                override.settings,
                override.modelId,
                override.backend === 'modelApi'
                  ? await teamCapabilitiesForModel(override.modelId)
                  : undefined,
              )
              if (unsupported !== undefined) throw new Error(unsupported)
              if (override.backend === 'external') {
                // D250: the agent runs as itself over ACP. An output cap
                // has no ACP surface to land on, so it refuses here in
                // the same words as any unserved setting, never dropped.
                if (override.settings?.outputCap !== undefined)
                  throw new Error(
                    fill(UI_TEXT.teamSettingUnsupported, {
                      setting: 'outputCap',
                      value: String(override.settings.outputCap),
                      model: override.modelId,
                    }),
                  )
                const { externalAgentPickNotice, resolveExternalAgent } =
                  await import('./core/team/teamPanelEntry')
                const picked =
                  override.agentId === undefined
                    ? undefined
                    : resolveExternalAgent(
                        { agentId: override.agentId, model: override.modelId },
                        currentSettings().teamExternalAgents,
                      )
                if (picked === undefined) throw new Error(UI_TEXT.teamExternalGone)
                if (
                  host.info.kind !== 'external' &&
                  (await vscode.window.showWarningMessage(
                    // D262: who pays, true per agent, and Anthropic's terms before a custom Claude on a plan.
                    externalAgentPickNotice(picked),
                    { modal: true },
                    UI_TEXT.wizardContinue,
                    UI_TEXT.wizardCancel,
                  )) !== UI_TEXT.wizardContinue
                )
                  return
                const cacheKey = `${picked.agentId}\n${picked.model}`
                let externalHost = externalHosts.get(cacheKey)
                if (externalHost === undefined) {
                  const { createExternalOrchestrator } =
                    await import('./host/team/externalOrchestratorEntry')
                  externalHost = createExternalOrchestrator(l10n.table, l10n.locale, {
                    agent: picked,
                    bridge: {
                      command: process.execPath,
                      args: [
                        vscode.Uri.joinPath(
                          context.extensionUri,
                          'dist',
                          TEAM_HTTP_BRIDGE_BUNDLE_FILE,
                        ).fsPath,
                      ],
                      env: [{ name: 'ELECTRON_RUN_AS_NODE', value: '1' }],
                    },
                    log,
                    platform: process.platform,
                    baseEnv: process.env,
                    storageRoot: context.globalStorageUri.fsPath,
                    newId: () => crypto.randomUUID(),
                    now: () => Date.now(),
                  })
                  externalHosts.set(cacheKey, externalHost)
                }
                return {
                  host: externalHost,
                  modelId: override.modelId,
                  settings: override.settings,
                }
              }
              const kind = override.backend === 'modelApi' ? 'modelApi' : 'museCode'
              if (
                host.info.kind !== kind &&
                (await vscode.window.showWarningMessage(
                  kind === 'modelApi' ? UI_TEXT.modelApiBackendNotice : UI_TEXT.backendMuseCode,
                  { modal: true },
                  UI_TEXT.wizardContinue,
                  UI_TEXT.wizardCancel,
                )) !== UI_TEXT.wizardContinue
              )
                return
              return {
                host:
                  kind === 'modelApi' ? await modelApi.ensureHost() : await backend.ensureHost(),
                modelId: override.modelId,
                settings: override.settings,
              }
            },
          },
          team: teamHost,
          teamMcp: teamHost.teamMcp,
          workspaceRoot,
          ...sharedDeps,
          openSideChat: (sessionId) => {
            openChatPanel(hostContext, registry, {
              sessionId,
              isSideChat: true,
              onDisposed: () => {
                if (registry.has(surface)) {
                  surface.reveal()
                }
              },
            })
          },
          mentions: {
            search: (query, limit) => mentions.search(query, limit),
            contains: (relativePath) => mentions.contains(relativePath),
          },
          files,
          // M105 W (E1-media-host-binding): the lazy attach port. Settings
          // supply limits, the selected model its capabilities; binding
          // registers with the window's attached-media registry (lane V
          // seam 1), made on this first attach with dist/mediaHost.js, where
          // D85.7's contributor question is a modal (RVMEDIAV 8).
          mediaAttachments: () => {
            const host = loadMediaHost()
            mediaRegistry ??= host.createAttachedMedia()
            return Promise.resolve(
              loadMedia().createMediaAttachments(
                host.windowMediaAttachDeps({
                  settings: () => ({
                    mediaMaxUploadMiB: currentSettings().mediaMaxUploadMiB,
                    screenRecordingMaxSeconds: currentSettings().screenRecordingMaxSeconds,
                    mediaAudioAction: currentSettings().mediaAudioAction,
                  }),
                  // The open hook confines to the workspace, except the
                  // recorder's own files under recordingTempRoot.
                  open: {
                    canonicalRelativePath: (fsPath) => files.canonicalRelativePath(fsPath),
                    recordingTempRoot,
                  },
                  attached: mediaRegistry,
                  isVoiceOn: () => paid.gate.isOn('voice'),
                  table: UI_TEXT,
                  locale: uiLocale(),
                }),
                UI_TEXT,
                uiLocale(),
              ),
            )
          },
          // M105 W (E1-recording-host-binding): the recording command's deps.
          // The platform's native recorder binds here (RLF-RECORDING):
          // Windows' helper, macOS' signed app and Linux' desktop portal,
          // each saying in words when this computer cannot record. A
          // platform without one leaves the driver absent, which refuses
          // explicitly; latest-file discovery reads the running platform's
          // OS recordings location. The conversation overrides attach with
          // admission.
          recordingCommandDeps: async () => {
            const l10n = { table: UI_TEXT, locale: uiLocale() }
            // Awaits the drivers bundle on the first recording start; one
            // driver per window, so its busy state holds across commands.
            // Concurrent first commands share the same creation, and a
            // failure clears it so the next command retries.
            if (screenRecordingDriverPromise === undefined) {
              const created = loadScreenRecord().createRecordingDriver({
                platform: process.platform,
                arch: process.arch,
                extensionPath: context.extensionPath,
                storageDir: storageRoot,
                tempRoot: recordingTempRoot,
                environment: process.env,
                remoteName: vscode.env.remoteName,
                l10n,
                lifetime: recordingLifetime.signal,
                personMaxBytes: () => currentSettings().mediaMaxUploadMiB * BYTES_PER_MIB,
                onPermissionDenied: (permission) => {
                  refusedRecordingPermission = permission
                },
              })
              screenRecordingDriverPromise = created
              try {
                screenRecordingDriver = await created
              } catch (error: unknown) {
                screenRecordingDriverPromise = undefined
                throw error
              }
            } else {
              screenRecordingDriver ??= await screenRecordingDriverPromise
            }
            return {
              l10n,
              log,
              isRemote: vscode.env.remoteName !== undefined,
              ...(screenRecordingDriver !== undefined && { driver: screenRecordingDriver }),
              maxSeconds: currentSettings().screenRecordingMaxSeconds,
              latest: latestScreenRecording,
              takeRefusedPermission: () => {
                const refused = refusedRecordingPermission
                refusedRecordingPermission = undefined
                return refused
              },
              attach: () => Promise.resolve(false),
            }
          },
          isHardwareWorkspace: () => hardware.isPositivelyHardware(),
          isHardwareApprovalPresent: () =>
            vscode.window.state.focused && surface.isApprovalPresent?.() === true,
          isRemoteWindow: vscode.env.remoteName !== undefined,
          // One explicit yes per conversation before the model switches; the
          // Model API backend asks the same question for a custom agent's model.
          confirmContributor: isContributorModelAllowed,
          runHostAction,
          // A turn needs the user while the VS Code window is unfocused
          // (M82); the notice's button brings this surface into view, while
          // it is still open.
          notifyAttention: (notice) => {
            backgroundNotifier.notify(notice, () => {
              if (registry.has(surface)) {
                surface.reveal()
              }
            })
          },
          museCodeReviewer,
          judge,
          insertCode: async (text) => {
            const editor = vscode.window.activeTextEditor
            if (editor === undefined) {
              return false
            }
            return await editor.edit((builder) => {
              builder.insert(editor.selection.active, text)
            })
          },
          onSandboxUnavailable: () => {
            void sandbox.offerIfNeeded('failure').catch(logRejection(log, 'sandbox offer'))
          },
          platform: process.platform,
          shellSandbox: () => backend.shellSandboxPosture(),
          shellSandboxReadiness: () => backend.shellSandboxReadiness(),
          shouldWarnSandboxOff,
          editorContext: () => editorContext.active,
          isAutosaveEnabled: () => currentSettings().autosave,
          // Workspace files open with unsaved changes (PLAN.md D27).
          unsavedFiles: () =>
            vscode.workspace.textDocuments
              .filter((document) => document.isDirty && document.uri.scheme === FILE_SCHEME)
              .map((document) => vscode.workspace.asRelativePath(document.uri, false)),
          // Code block "Apply": the block replaces the selection (or lands at
          // the caret); false when no text editor is active.
          applyCode: async (text) => {
            const editor = vscode.window.activeTextEditor
            if (editor === undefined) {
              return false
            }
            const isApplied = await editor.edit((builder) => {
              builder.replace(editor.selection, text)
            })
            if (isApplied) {
              editor.revealRange(editor.selection)
            }
            return isApplied
          },
          editReview: review.editReview,
          review,
          // Each conversation estimates through its own provider owner:
          // a held estimate never adopts the focused pane's provider.
          estimator: estimatorForSurface(surface),
          estimatorGeneration: () => estimatorOwnerGeneration(),
          openDocument,
          openFile,
          // A server that failed to start is started again, and the session
          // that asked waits for it, so it gets the tool too (D25).
          ideMcpEndpoint: async () => {
            if (ideServer.current === undefined) {
              await startIdeServer()
            }
            return ideServer.current
          },
          ideMcpCaller: (resolve, sessionId) => ideServer.bindCaller(resolve, sessionId),
          noteIdeSessionSecret: (sessionId, endpoint) => {
            ideServer.noteSessionSecret(sessionId, endpoint)
          },
          newAttachmentId: () => crypto.randomUUID(),
          sessions,
          // M88 (PLAN.md D67): this window's bookmarks and prompt sequences.
          bookmarks: bookmarkStore,
          sequences: sequenceStore,
          // The usage modal's Account section and insights (M14).
          readServiceStatus: () =>
            keyClient().readServiceStatus(AbortSignal.timeout(MODEL_API_STATUS_READ_TIMEOUT_MS)),
          accountFacts: async (kind) => {
            const resolution = backend.resolveLaunch()
            const isCliSession = await hasCliSession()
            const hasKey = await subscription.hasCredential()
            const signInMethod = signInMethodFor(kind, isCliSession, hasKey)
            const cliVersion = resolution.ok
              ? backend.installedVersion(resolution.launch.installDir)
              : undefined
            return {
              signInMethod,
              ...(cliVersion !== undefined && { cliVersion }),
              ...(kind === 'museCode' && {
                delegationMode: delegationMode(),
                workflowTriggerMode: workflowTriggerMode(),
              }),
            }
          },
          usageInsights: () => insights.read(),
          readProviderKeyUsage: async () => {
            // A Meta-only window keeps the optional provider bundles cold.
            return subscriptions === undefined && !existsSync(providerConfigFile)
              ? []
              : await subscriptionFeatures().readKeyUsage()
          },
          // M105 lane F: the uploaded-files port over the account ledger.
          // The report posts to this surface; foreign deletions ask with a modal.
          // The binding ships in the sessions bundle (ACTBUD017).
          uploadedFiles: sessionsApi().createUploadedFilesBinding({
            uploads: (accountId) => loadSessionUploads(accountId),
            openLastUploads: () => loadLastSessionUploads(),
            getAccountId: () => modelApi.accountId(),
            post: (stamped) => {
              surface.post({
                type: 'uploadedFilesReport',
                report: stamped.report,
                accountId: stamped.accountId,
                generation: stamped.generation,
              })
            },
            confirmForeign: isForeignDeletionConfirmed,
          }).port,
          // Only the sidebar reopens on its last session; a tab is a new
          // conversation by construction (M6).
          isRestorable: surface.id === SIDEBAR_SURFACE_ID,
          dictation,
          // Muse Voice is a Meta service: its account is the stored Meta
          // key's own digest, never the selected conversation provider's,
          // and undefined when no Meta key exists (the press then says why).
          voiceAccountId: async () => {
            const key = await credentials.getApiKey()
            return key === undefined ? undefined : createHash('sha256').update(key).digest('hex')
          },
          exports: cliFeatures.exports,
          transferFiles: createSessionTransferFiles(),
          reports: conversationReports,
          plans,
          // VS Code's trust and the hold apart (M71), so a refusal says which;
          // the controller asks both before any git (Best-of-N, board, review).
          isWorkspaceTrusted: () => vscode.workspace.isTrusted,
          isWorktreeHeld: () => windowHold.isHeld,
          createGit: conversationGitFactory(conversationGit, gitFeatures),
          onForegroundTasksChanged: refreshTaskContext,
          schedulesBridge,
          checkpoints,
          // Text files and notebooks open with unsaved changes, by absolute path (M72).
          unsavedPaths: () =>
            [...vscode.workspace.textDocuments, ...vscode.workspace.notebookDocuments]
              .filter((document) => document.isDirty && document.uri.scheme === FILE_SCHEME)
              .map((document) => document.uri.fsPath),
          bundledSkillsOffer: () => bundledSkillsOffer.next(),
          // The session board's pending prompts, shared by every surface (M77).
          pendingPrompts: boardPrompts,
          // The deterministic legal scan (M97, PLAN.md D76): dist/legalScan.js
          // (D6) on the first scan; the Plan hold stays in the host review bundle.
          legalScan: runLegalScan,
          legalExplanation: async (report, signal) => {
            if (!isKeyStored) throw new Error(UI_TEXT.legalExplainUnavailable)
            return await paidLegalExplanation(
              report,
              {
                gate: paid.gate,
                consent: paid.consent,
                reserve: dailyPaid.reserve,
                keyDigest: () => modelApi.accountId(),
                usage: paid.usage,
                stream: (body, active, guard) =>
                  modelApi.streamLegalExplanation(body, active, guard),
              },
              signal,
            )
          },
          legalMarkdown: (report) => {
            const render = legalScanBundle().renderLegalMarkdown
            if (render === undefined) throw new Error(UI_TEXT.legalScanUnavailable)
            return render(report)
          },
          createLegalFixPreviews: () => {
            const Previews = legalFixBundle().LegalFixPreviews
            if (Previews === undefined) throw new Error(UI_TEXT.legalFixRefusedUnavailable)
            return new Previews()
          },
          legalFixApplier: createLegalFixApplier({
            prepare: async (findings) => {
              if (workspaceRoot === undefined || !vscode.workspace.isTrusted) return []
              const prepare = legalScanBundle().prepareLegalFixes
              if (prepare === undefined) throw new Error(UI_TEXT.legalFixRefusedUnavailable)
              return await prepare(workspaceRoot, findings)
            },
            ...legalFixFileEdits({
              workspaceRoot,
              platform: process.platform,
              io: toolIo,
              withAdmission: async (check, canPublish) => {
                const workspaceCheck = backend.workspaceActionGuard(nativeStarts.signal)
                const assertCanWrite = () => {
                  workspaceCheck()
                  check()
                }
                return await withCheckpointEdit(
                  checkpoints,
                  log,
                  assertCanWrite,
                  async () => await canPublish(assertCanWrite),
                )
              },
            }),
            approveOwnership: async (paths) =>
              (await vscode.window.showWarningMessage(
                fill(UI_TEXT.legalFixOwnership, { paths: paths.join(', ') }),
                { modal: true },
                UI_TEXT.legalFixApply,
              )) === UI_TEXT.legalFixApply,
          }),
          createLegalHold: (holdDeps) => review.createHold(holdDeps),
          bestOfNCoordinator,
          runGit,
          runBestOfNGit,
          realPath: canonicalPath,
          now: () => Date.now(),
          log,
        },
        UI_TEXT,
        uiLocale(),
      )
      controllers.set(surface.id, controller)
      // A surface that shows the team opened: the declared setup probes run
      // here, never on a conversation's path (M96 acceptance 47).
      const opened = controller
      void teamHost.open().then(() => {
        const tree = teamHost.tree()
        if (tree !== undefined) opened.showTeamTree(tree)
      })
    }
    return controller
  }

  // M107 U–C1/W: the window governor's chip, status item, pause notice and
  // commands. Only this adapter is in activation; the governor and its status
  // adapter load with dist/resourceGovernor.js at the first governed spawn.
  const resourceWindow = createResourceWindow({
    vscode,
    onLoad: onResourceWindow,
    load: loadResourceWindow,
    surfaces: registry,
    openConversation: () => startConversation(),
    conversationId: () => {
      const surface = registry.active
      return surface === undefined
        ? undefined
        : (controllers.get(surface.id)?.shareSessionId() ?? surface.id)
    },
    warn: (message) => {
      log.warn(message)
    },
  })
  context.subscriptions.push(
    {
      dispose: () => {
        resourceWindow.dispose()
      },
    },
    registerLoggedCommand(log, COMMAND_IDS.showResources, () => resourceWindow.show()),
    registerLoggedCommand(log, COMMAND_IDS.resumeResources, () => resourceWindow.resume()),
  )

  const hostContext: WebviewHostContext = {
    extensionUri: context.extensionUri,
    globalStoragePath: context.globalStorageUri.fsPath,
    resolveWebviewBundle,
    l10n,
    log,
    getSettings: () =>
      toSettingsSnapshot({
        ...currentSettings(),
        allowDangerouslySkipPermissions:
          currentSettings().allowDangerouslySkipPermissions && !hardware.isPositivelyHardware(),
      }),
    onInputFocusChanged: (surface, isFocused) => {
      if (!inputFocus.onChanged(surface, isFocused)) return
      if (isFocused) {
        registry.setActive(surface)
      }
      void vscode.commands.executeCommand(
        VSCODE_COMMANDS.setContext,
        CONTEXT_KEYS.inputFocused,
        inputFocus.isFocused(),
      )
    },
    onSurfaceReady: (surface, attachmentEpoch) => {
      readyPromptSurfaces.add(surface)
      resourceWindow.surfaceReady(surface)
      promptHost?.ready(surface)
      const controller = controllerFor(surface)
      controller.surfaceReady(attachmentEpoch)
      void scheduleCommands.ready(surface).catch(logRejection(log, 'schedule panel'))
      if (isHelpPending) {
        isHelpPending = false
        surface.post({ type: 'openHelp' })
      }
      // `Open Estimator` opened this surface (M117): the composer takes
      // `/estimate ` once it has a page to focus in.
      if (isEstimatePending) {
        isEstimatePending = false
        surface.post({ type: 'openEstimator' })
      }
      // The palette's Developer options command opened this surface (M108
      // X): the page opens once it has a surface to show in.
      if (isDeveloperPending) {
        isDeveloperPending = false
        surface.post({ type: 'openDeveloper' })
      }
      // `Report a Problem` opened this surface (M93): its dialog now has a page to show in.
      if (isReportPending) {
        isReportPending = false
        clearReportFallbackTimer()
        void controller.openReport().catch(logRejection(log, 'the problem report'))
      }
      surface.post({ type: 'editorContext', context: editorContext.summary })
      surface.post({ type: 'paidState', state: paid.state() })
      // A rebuilt panel resumes the session it held (D15); the sidebar
      // follows the ten-minute rule (M6).
      const restoredSessionId = surface.takeRestoredSessionId()
      const restore = () =>
        restoredSessionId === undefined
          ? controller.restoreRecentSession()
          : controller.restoreSession(restoredSessionId)
      if (auth.current.status === 'checking') {
        void auth.refresh().then(restore).catch(logRejection(log, 'session restore'))
      } else {
        void restore().catch(logRejection(log, 'session restore'))
      }
      // No setup offer where this window will not use the sandbox anyway.
      if (!backend.shellSandboxPosture().isSandboxed) {
        return
      }
      void sandbox.offerIfNeeded('startup').catch(logRejection(log, 'sandbox offer'))
    },
    onConversationMessage: (surface, message) => {
      if (isReferenceRequest(message)) {
        void (async () => {
          const reference = referenceBundle().createReference(l10n.table, l10n.locale)
          await reference.handle(message, {
            readNls: async () => {
              const file =
                l10n.locale === 'en' ? 'package.nls.json' : `package.nls.${l10n.locale}.json`
              const text = await readUiTableFile(context.extensionUri.fsPath, [file])
              const parsed: unknown = JSON.parse(text)
              return parsed
            },
            currentValue: (key) => vscode.workspace.getConfiguration().get(key),
            openSetting: async (key) => {
              await vscode.commands.executeCommand(VSCODE_COMMANDS.openSettings, `@id:${key}`)
            },
            runCommand: async (command) => {
              await vscode.commands.executeCommand(command)
            },
            post: (reply) => {
              surface.post(reply)
            },
          })
        })().catch((error: unknown) => {
          // A failed reference read answers empty, logging only the named
          // failure, never its text.
          log.error(`help reference failed: ${failureForLog(error)}`)
          surface.post({ type: 'referenceValues', model: '', values: {}, nls: {}, error: true })
        })
        return
      }
      // M108 X: the Developer options page's requests run against the
      // window's owner as a local page surface; the page carries no
      // authority, and a refused owner answers unavailable, never a stack.
      if (message.type === 'developerRequest') {
        void (async () => {
          try {
            const owner = await openDeveloperOwner()
            const parts = developerParts()
            const reply = await parts.handleDeveloperRequest(
              owner,
              { id: 'panel', isLocal: true, kind: 'page' },
              message.request,
            )
            surface.post({
              type: 'developerReply',
              version,
              badge: parts.developerBadge(owner.snapshot()) ?? null,
              reply,
            })
          } catch (error: unknown) {
            // A refused owner answers unavailable, logging only the named
            // failure, never its text.
            log.error(`developer request failed: ${failureForLog(error)}`)
            surface.post({
              type: 'developerReply',
              version,
              badge: null,
              reply: { type: 'developer/error', code: 'unavailable' },
            })
          }
        })()
        return
      }
      if (message.type === 'resourcePull') {
        resourceWindow.pull(surface, message.nonce)
        return
      }
      if (message.type === 'resourceOpenAck') {
        resourceWindow.acknowledge(surface, message.seq, message.nonce)
        return
      }
      if (message.type === 'resourceAction') {
        void resourceWindow.action(message.action).catch(logRejection(log, 'resource action'))
        return
      }
      if (message.type === 'sharingAction') {
        void (async () => {
          try {
            await sharing().handle(surface, message)
          } catch (error: unknown) {
            // A failed sharing action logs only the named failure, never its text.
            log.error(`sharing action failed: ${failureForLog(error)}`)
          }
        })()
        return
      }
      void controllerFor(surface).handle(message)
    },
  }

  registry.onRemoved((surface) => {
    promptHost?.close(surface)
    const controller = controllers.get(surface.id)
    if (controller !== undefined) {
      const disposal = controller.disposeAsync()
      controllerDisposals.add(disposal)
      void disposal
        .finally(() => controllerDisposals.delete(disposal))
        .catch(logRejection(log, 'conversation cleanup'))
    }
    controllers.delete(surface.id)
    tasksTabs.get(surface.id)?.release()
  })
  registry.onActiveChanged(refreshTaskContext)
  /** A command for the conversation in view, when there is one. */
  const forActiveConversation =
    (run: (controller: ConversationController) => Promise<void>) => async () => {
      const surface = registry.active
      if (surface !== undefined) {
        await run(controllerFor(surface))
      }
    }

  // The sidebar's view provider, wrapped for Tab's deferred secret read.
  const chatViewProvider = new ChatViewProvider(hostContext, registry)
  const openSidebar = () => {
    // Tab's deferred secret read (M94): the first view, panel or command.
    void ensureKeyPresence()
    return vscode.commands.executeCommand(`${CHAT_VIEW_ID}.focus`)
  }
  /** A conversation where the setting says new ones open, and the surface it opens in. */
  const startConversation = (): {
    readonly surfaceId: string
    readonly opened: Thenable<unknown>
  } => {
    void ensureKeyPresence()
    if (currentSettings().preferredLocation === 'sidebar') {
      return { surfaceId: SIDEBAR_SURFACE_ID, opened: openSidebar() }
    }
    const surfaceId = `panel:${crypto.randomUUID()}`
    openChatPanel(hostContext, registry, { surfaceId })
    return { surfaceId, opened: Promise.resolve() }
  }
  const openConversation = async (): Promise<void> => {
    await startConversation().opened
  }
  const scheduleCommands = registerScheduleCommands({
    register: (id, action) => registerLoggedCommand(log, id, action),
    active: () => registry.active,
    isReady: (surface) => readyPromptSurfaces.has(surface),
    isEnabled: () => OPTIONAL_RUNTIME_AVAILABILITY.schedules && currentSettings().schedules,
    openConversation,
    open: async (surface, view, seed) => {
      surface.reveal()
      await controllerFor(surface).handle({
        type: 'openSchedules',
        view,
        ...(seed !== undefined && { seed }),
      })
    },
  })
  context.subscriptions.push(...scheduleCommands.commands)
  // Sharing loads on first use or when the user changes its machine sync consent.
  const sharing = () =>
    (promptHost ??= promptBundleLoader(
      `${context.extensionUri.fsPath}/dist/${PROMPT_BUNDLE_FILE}`,
      log,
    )().createPromptHost(
      {
        context,
        workspaceRoot,
        credentials,
        settings: currentSettings,
        registry,
        openConversation,
        ready: readyPromptSurfaces,
        controllers,
        webFetch: webFetchBundle,
        log,
      },
      UI_TEXT,
      uiLocale(),
    ))
  const syncPrompts = async () => {
    try {
      await sharing().run('synchronise')
    } catch (error: unknown) {
      // A failed prompt sync logs only the named failure, never its text.
      log.error(`prompt sync failed: ${failureForLog(error)}`)
    }
  }
  if (
    vscode.workspace.getConfiguration(SETTINGS_SECTION).inspect<boolean>(PROMPT_SYNC_SETTING)
      ?.globalValue
  )
    void syncPrompts()
  for (const id of Object.values(PROMPT_COMMAND_IDS))
    context.subscriptions.push(
      registerLoggedCommand(log, id, (input: unknown) => sharing().run(id, input)),
    )
  const resolveCli = () => {
    const resolution = backend.resolveLaunch()
    return resolution.ok
      ? { ok: true as const, cliPath: resolution.launch.cliPath }
      : { ok: false as const, reason: resolution.reason }
  }
  const fileWatcher = vscode.workspace.createFileSystemWatcher(FIND_FILES_GLOB, false, true, false)
  const onSkillFilesChanged = () => {
    void modelApi.refreshSkills().catch(logRejection(log, 'skill refresh'))
  }
  const projectSkillsWatcher = vscode.workspace.createFileSystemWatcher(PROJECT_SKILLS_GLOB)
  const personalSkillsWatcher = vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(vscode.Uri.file(skillsHome), PERSONAL_SKILLS_GLOB),
  )
  // Extension hooks on both backends (M91 lane E): every workspace file for
  // FileChanged, the three project config files for ConfigChange, the user's
  // own spark-hooks.json for a silent snapshot reload (it has no
  // workspace-relative path, so it never fires ConfigChange).
  const hookFileWatcher = vscode.workspace.createFileSystemWatcher('**/*')
  const hookConfigWatcher = vscode.workspace.createFileSystemWatcher(
    '**/{.muse/hooks.json,.muse/spark-hooks.json}',
  )
  const hookUserWatcher = vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(
      vscode.Uri.file(path.dirname(museSettingsPath(museConfig()))),
      'spark-hooks.json',
    ),
  )
  const onHookWorkspaceFile = (uri: vscode.Uri): void => {
    if (!areHooksArmed()) {
      return
    }
    void withHookRunner((runner) => runner.noteWorkspaceFile(uri.fsPath), false).catch(
      logRejection(log, 'FileChanged hook'),
    )
  }
  const onHookConfigFile = (uri: vscode.Uri): void => {
    if (!areHooksArmed()) {
      return
    }
    let reason: 'settings' | 'hooks' | 'spark-hooks' = 'settings'
    if (uri.path.endsWith('.muse/spark-hooks.json')) {
      reason = 'spark-hooks'
    } else if (uri.path.endsWith('.muse/hooks.json')) {
      reason = 'hooks'
    }
    void withHookRunner((runner) => runner.noteConfigFile(uri.fsPath, reason), false).catch(
      logRejection(log, 'ConfigChange hook'),
    )
  }
  const onHookUserFile = (): void => {
    if (!areHooksArmed()) {
      return
    }
    void withHookRunner((runner) => runner.reload(), false).catch(logRejection(log, 'hook reload'))
  }

  // Models & Agents (M95 lane K, PLAN.md D74, D6): the panel bundle and the
  // lane-P/T seam load on the first Models action; activation keeps only
  // these registrations and the loaders. Until lanes P and I merge, the
  // seam load refuses and each command says the panel is unavailable.
  /** Asks the conversation to set the composer's model (its refusal stands). */
  const setComposerModel = async (modelRef: string): Promise<void> => {
    if (registry.active === undefined) {
      await openConversation()
    }
    const surface = registry.active
    const confirm = modelsPanelBundle().setComposerModelConfirmed
    if (surface === undefined || confirm === undefined) {
      throw new Error(UI_TEXT.actionFailed)
    }
    await confirm(surface, modelRef, () =>
      controllerFor(surface).handle({ type: 'setModel', modelId: modelRef }),
    )
  }
  /** `museSpark.suggestedProvider` as written: a preset id at most. */
  const suggestedProviderSetting = (): string => {
    const raw: unknown = vscode.workspace
      .getConfiguration(SETTINGS_SECTION)
      .get('suggestedProvider')
    return typeof raw === 'string' ? raw : ''
  }
  // The credential vault (M109, PLAN.md D89): dist/vault.js builds its
  // broker-backed service itself (C-M109-1) on first use; only the loader
  // (no broker, no client) is built here, and both vault uses share its one
  // memoization, so dist/vault.js loads only once. The window host publishes
  // into the mounted panel section; before the first mount its frames have
  // nowhere to go, and every broker use refuses while the broker is
  // unavailable instead of opening an empty vault.
  const vaultDir = vscode.Uri.joinPath(context.extensionUri, 'dist').fsPath
  // A switched-off vault (README's legacy switch) refuses on every use: the
  // bundle's factories resolve the switch themselves, so its section stays
  // hidden and its commands refuse closed, without mounting, binding or
  // launching.
  const vault = vaultBundleLoader({
    bundlePath: path.join(vaultDir, VAULT_BUNDLE_FILE),
    log,
  })
  let modelsFeatures: ModelsPanelFeatures | undefined
  let modelsFeaturesGeneration: string | undefined
  // D107 (M125 lane W): the Set Up Local Judge wizard: one panel per
  // window, a status entry until setup or deferral, and the Judge
  // section's management port. One install per user, shared with the
  // CLI; the driver's heavy flows load on first open.
  const setupPaths = judgeSetupPanelPaths(context.extensionUri.fsPath)
  let setupPanel: JudgeSetupPanel | undefined
  const setupStatus = createJudgeSetupStatusItem({
    readState: () => readJudgeSetupState(setupPaths),
    isDeferred: () => isJudgeSetupDeferred((key) => context.globalState.get(key)),
  })
  context.subscriptions.push(setupStatus.item)
  const openSetupWizard = (shouldAutoScan: boolean): void => {
    const opened = openJudgeSetupPanel(
      {
        extensionUri: context.extensionUri,
        resolveWebviewBundle,
        l10n,
        log,
        paths: setupPaths,
        onClosed: (isDeferred) => {
          setupPanel = undefined
          if (isDeferred) {
            void context.globalState.update(GLOBAL_STATE_KEYS.judgeSetupDeferred, true)
          }
          setupStatus.refresh()
        },
        openHosted: async () => {
          await vscode.commands.executeCommand(VSCODE_COMMANDS.openSettings, 'museSpark.judge')
        },
      },
      setupPanel,
      shouldAutoScan,
    )
    if (opened !== undefined) setupPanel = opened
  }
  const judgeSetupSection: JudgeSetupSectionPort = {
    read: () => readJudgeSetupState(setupPaths),
    open: () => {
      openSetupWizard(false)
    },
    change: () => {
      openSetupWizard(true)
    },
    remove: async () => {
      const isRemoved = await didRemoveJudgeSetupInstall({
        paths: setupPaths,
        log,
        confirm: async (title, message, yes) =>
          (await vscode.window.showWarningMessage(
            title,
            { modal: true, detail: message },
            yes,
            UI_TEXT.wizardCancel,
          )) === yes,
        info: (message) => {
          void vscode.window.showInformationMessage(message)
        },
      })
      setupStatus.refresh()
      return isRemoved
    },
  }

  const ensureModelsFeatures = (): ModelsPanelFeatures => {
    if (modelsFeatures === undefined || modelsFeaturesGeneration !== estimatorOwnerGeneration()) {
      modelsFeaturesGeneration = estimatorOwnerGeneration()
      const bundle = modelsPanelBundle()
      const seam = providersSeamBundle()
      modelsFeatures = bundle.createModelsPanelFeatures(
        {
          editorChat,
          ...(ACCOUNT_REQUEST_CERTIFICATION.isComplete && {
            accounts: { request: (value: unknown) => accountServices().request(value) },
          }),
          connectChatGpt: (isNewAccount) => subscriptionFeatures().connectChatGpt(isNewAccount),
          connectCopilot: () => subscriptionFeatures().connectCopilot(),
          connectGrok: () => subscriptionFeatures().connectGrok(),
          removeSubscription: (id) => subscriptionFeatures().removeSubscription(id),
          isConfidential: () => currentSettings().confidentialWorkspace,
          secrets: bundle.credentialLeaseSecrets(context.secrets),
          extensionUri: context.extensionUri,
          resolveWebviewBundle,
          // The key-store migration's source material: the raw store for
          // its legacy port (never the shell above — the shell mirrors
          // through the migration and would deadlock it), the shell to
          // bind the controller to, and the installed minor ordinal.
          credentialMigration: {
            shell: migrationShell,
            rawSecrets: context.secrets,
            minorRelease: migrationMinorRelease,
          },
          l10n,
          log,
          globalState: context.globalState,
          team: {
            configuration: {
              offers: async () => {
                const { buildTeamModelOffers, allExternalAgents } =
                  await import('./core/team/teamPanelEntry')
                const { isExternalAgentInstalled } =
                  await import('./host/team/externalOrchestratorEntry')
                const engineHost = await modelApi.ensureHost()
                const models = await engineHost.listModels()
                const configured = await subscriptionFeatures().teamDiscovery()
                const museHost =
                  auth.backend === 'museCode' ? await backend.ensureHost() : undefined
                const museCode = museHost === undefined ? [] : await museHost.listModels()
                // Quota rows stamped for another account are dropped, so a
                // replaced key stops using the old quota (RVCM963J 7,
                // RVCM963JB P2-4: per provider, not one generic account).
                const currentAccount = await modelApi.accountId()
                const engine = [
                  ...models
                    .filter(
                      (model) => model.providerId === undefined || model.providerId === 'meta',
                    )
                    .map((model) => ({
                      model,
                      record: subscriptionFeatures().teamMetaRecord(model.modelId),
                      preset: 'meta',
                    })),
                  ...configured.models,
                ]
                // Only the current owner's observations (M117 C-M117-3), as
                // Account & usage reads them; the stamped-account filter
                // below then applies per provider.
                const limits = currentOwnedLimitSnapshots(
                  usageRecording.ownedLimits?.() ?? [],
                  { accountId: ACCOUNT_DEFAULT_ID, generation: estimatorOwnerGeneration() },
                  { at: Date.now(), newId: () => crypto.randomUUID(), client: vscode.env.appName },
                )
                // The paying identity per provider (P2-4): Meta keeps the
                // generic account; a BYO apiKey record contributes its
                // secret digest; anything else keeps legacy matching.
                const { providerIdentities } = await import('./host/providers/credentialRecords')
                const providers = new Set<string>()
                for (const entry of engine) providers.add(entry.record.identity.provider)
                for (const row of limits) providers.add(row.provider)
                const identities = await providerIdentities(
                  context.secrets,
                  providers,
                  currentAccount,
                )
                const discovered = buildTeamModelOffers({
                  currentAccountOf: (provider) => identities.get(provider),
                  engine,
                  museCode,
                  // D250: the presets and the person's own agents by
                  // command, offered to the slot exactly as to the pools;
                  // an agent whose command is not on this machine is not
                  // offered (its absence is recorded, never hidden).
                  external: allExternalAgents(currentSettings().teamExternalAgents),
                  isExternalInstalled: (agent) =>
                    isExternalAgentInstalled(agent, process.platform, process.env),
                  limits,
                  // The machine side (D121): the machine's own parallelism,
                  // never a ceiling of ours. Engines are further bound by
                  // the provider's documented limits and live throttling.
                  maxWorkers: availableParallelism(),
                  canRunKind: (kind) => kind === 'engine',
                  // Any offered kind can lead here: the engine on the
                  // Model API host, Muse Code on its backend (offered
                  // only while signed in there), an external agent on
                  // its own ACP host (D250).
                  canLeadKind: () => true,
                })
                return discovered.offers
              },
              defaultRef: () => `engine:${teamComposerModel()?.modelId ?? DEFAULT_MODEL_ID}`,
              maxWorkers: () => availableParallelism(),
              confirmOrchestrator: async (ref) => {
                if (ref === undefined) return
                if (ref.startsWith('external:')) {
                  // D250: who pays is confirmed where the pick is made,
                  // with the agent named; its sign-in stays its own.
                  const { externalAgentPickNotice, resolveExternalAgent } =
                    await import('./core/team/teamPanelEntry')
                  const picked = resolveExternalAgent(
                    {
                      agentId: ref.slice('external:'.length),
                      model: ref.slice('external:'.length),
                    },
                    currentSettings().teamExternalAgents,
                  )
                  if (picked === undefined) throw new Error(UI_TEXT.teamEditor.invalid)
                  if (
                    (await vscode.window.showWarningMessage(
                      externalAgentPickNotice(picked),
                      { modal: true },
                      UI_TEXT.wizardContinue,
                      UI_TEXT.wizardCancel,
                    )) !== UI_TEXT.wizardContinue
                  )
                    throw new Error(UI_TEXT.teamTryDenied)
                  return
                }
                // A Muse Code pick is offered only while signed in there:
                // same backend, nothing switches, nothing to confirm.
                if (ref.startsWith('museCode:')) return
                if (!ref.startsWith('engine:')) throw new Error(UI_TEXT.teamEditor.invalid)
                if (
                  (teamComposerModel()?.backend ?? auth.backend) !== 'modelApi' &&
                  (await vscode.window.showWarningMessage(
                    UI_TEXT.modelApiBackendNotice,
                    { modal: true },
                    UI_TEXT.wizardContinue,
                    UI_TEXT.wizardCancel,
                  )) !== UI_TEXT.wizardContinue
                )
                  throw new Error(UI_TEXT.teamTryDenied)
                const modelId = ref.slice('engine:'.length)
                if (
                  modelId.endsWith(CONTRIBUTOR_MODEL_SUFFIX) &&
                  !(await isContributorModelAllowed(modelId))
                )
                  throw new Error(UI_TEXT.teamTryDenied)
              },
            },
            dryRun: {
              cost: () => paidFeaturePrice('teamWorkers'),
              run: async (document, sample, signal) => {
                if (
                  workspaceRoot === undefined ||
                  !teamHost.canConfigure() ||
                  !paid.gate.isOn('teamWorkers')
                )
                  throw new Error(UI_TEXT.teamBudgetUnavailable)
                const modelId =
                  document.orchestrator?.agent?.model ??
                  teamComposerModel()?.modelId ??
                  DEFAULT_MODEL_ID
                if (
                  document.orchestrator?.agent !== undefined &&
                  document.orchestrator.agent.kind !== 'engine'
                )
                  throw new Error(UI_TEXT.teamBudgetUnavailable)
                // D227: Try runs a worker, so the draft needs a second
                // usable model beside the orchestrator's. Default entries
                // resolve to the orchestrator and never count; staffed
                // entries were picked from offers and count as available,
                // and the paid gate above already passed, so key entries
                // count. The comparison is lane R's shared mirror:
                // activation carries no team runtime module.
                const candidates: TeamAvailabilityCandidate[] = []
                for (const role of document.roles)
                  for (const entry of role.pool) {
                    if (entry.agent === undefined) continue
                    candidates.push({
                      modelId: entry.agent.model,
                      billsKey: entry.agent.pays === 'key',
                      isAvailable: true,
                    })
                  }
                const draftAvailability = checkTeamAvailability({
                  isSwitchedOff: false,
                  leadModelId: modelId,
                  candidates,
                  isSameModel: isSameTeamModelId,
                  teamWorkersOn: true,
                })
                if (!draftAvailability.isAvailable) throw new Error(UI_TEXT.teamNeedsSecondModel)
                const previewHost = await modelApi.ensureHost()
                const models = await previewHost.listModels()
                const model = models.find((row) => row.modelId === modelId)
                if (model === undefined) throw new Error(UI_TEXT.teamBudgetUnavailable)
                const { tryTeam, teamTryConfirmation } = await import('./core/team/teamPanelEntry')
                const { payingKeyDigest } = await import('./host/providers/credentialRecords')
                const task = teamTryConfirmation(model)
                return await tryTeam(
                  {
                    isAllowed: () => teamHost.canConfigure() && paid.gate.isOn('teamWorkers'),
                    modelId,
                    workspaceRoot,
                    // The quote bills the account that pays: a
                    // bring-your-own model's provider credential, not the
                    // generic Meta account (P2-A).
                    keyDigest: () =>
                      payingKeyDigest(context.secrets, modelId, () => modelApi.accountId()),
                    consent: () =>
                      paid.consent.allows(
                        {
                          feature: 'teamWorkers',
                          tasks: [task],
                          dailyBudgetUsd: dailyPaid.capUsd(),
                        },
                        true,
                      ),
                    noteDispatched: () => {
                      paid.usage.add('teamWorkers', 1)
                    },
                    noteUsage: (usage) => {
                      paid.usage.addTeamWorkerUsage(modelId, usage)
                    },
                    reserve: async (maximum) => {
                      const claim = await dailyPaid.judgeLedger.reserve(maximum)
                      if (claim === undefined) throw new Error(UI_TEXT.teamBudgetUnavailable)
                      return claim
                    },
                    start: (guard) => modelApi.buildTeamTryHost(workspaceRoot, guard),
                  },
                  document,
                  sample,
                  signal,
                )
              },
            },
            snapshots: {
              remainingDailyBudgetUsd: () => dailyPaid.judgeLedger.remainingUsd(),
              records: async () => {
                const { readTeamRoleRecords } = await import('./core/team/teamPanelEntry')
                return readTeamRoleRecords({ get: (key) => context.workspaceState.get(key) })
              },
            },
            // Setup has no saved-entry prerequisite; the configuration registry gates U1.
            isEnabled: () => teamHost.canConfigure(),
            state: {
              get: (key) => context.workspaceState.get(key),
              update: async (key, value) => {
                await context.workspaceState.update(key, value)
              },
            },
            reload: () => {
              teamHost.reload()
            },
            tree: () => teamHost.tree(),
            onTreeChange: (listener) => teamHost.onTreeChange(listener),
            handle: (message) => teamHost.handle(message),
          },
          judgeSetup: judgeSetupSection,
          suggestedProviderSetting,
          isRemote: vscode.env.remoteName !== undefined,
          setComposerModel,
          // The vault section (C-M109-1 P1): dist/modelsPanel.js builds
          // the broker-backed binding around this panel's publisher on
          // first mount, from the loader and directory below. Without both
          // the section stays hidden; a factory that throws leaves the
          // panel without the section too.
          vault,
          vaultDir,
          onKeyUsage: (
            snapshot: KeyUsageSnapshot & {
              readonly providerId: string
              readonly credentialId: string
              readonly observationId: string
            },
            observedAccount?: string,
          ) => {
            // The identity that fetched this usage travels with it: never
            // re-read "current" after the response, or a rotated key inherits
            // old quota (RVCM963JB P2-4). The owner is bound per observation
            // through the live generation: a balance that arrives after a
            // credential change constrains the new owner instead of reviving
            // the retired one.
            const producer = usageRecording.scopeLimits?.({
              accountId: ACCOUNT_DEFAULT_ID,
              generation: estimatorOwnerGeneration(),
              backend: 'modelApi',
            })
            producer?.limit({
              backend: 'modelApi',
              provider: snapshot.providerId,
              source: 'openRouter',
              credentialId: snapshot.credentialId,
              observationId: snapshot.observationId,
              observedAt: epochNow(),
              windows: [],
              ...(observedAccount !== undefined && { observedAccount }),
              // OpenRouter's `/key` numbers become exact decimals here (M121).
              account: {
                usedUsd: Usd.from(snapshot.usedThisMonth).toAmount(),
                period: 'month',
                ...(snapshot.limit !== undefined && {
                  limitUsd: Usd.from(snapshot.limit).toAmount(),
                }),
                ...(snapshot.remaining !== undefined && {
                  remainingUsd: Usd.from(snapshot.remaining).toAmount(),
                }),
              },
            })
          },
          // PROVSPEND: the same read as the first shared-shape report; the
          // journal entry is identical to the snapshot path above (the
          // report's exact decimals stringify to the same amounts).
          onSpend: (report) => {
            if (report.capability !== 'key-usage') return
            // Bound to the live owner generation, like the snapshot path above.
            const producer = usageRecording.scopeLimits?.({
              accountId: ACCOUNT_DEFAULT_ID,
              generation: estimatorOwnerGeneration(),
              backend: 'modelApi',
            })
            producer?.limit({
              backend: 'modelApi',
              provider: 'openrouter',
              source: 'openRouter',
              observedAt: toEpochMs(Date.parse(report.asOf)),
              windows: [],
              account: {
                usedUsd: Usd.from(report.usedThisMonthUsd).toAmount(),
                period: 'month',
                ...(report.limitUsd !== undefined && {
                  limitUsd: Usd.from(report.limitUsd).toAmount(),
                }),
                ...(report.remainingUsd !== undefined && {
                  remainingUsd: Usd.from(report.remainingUsd).toAmount(),
                }),
              },
            })
          },
          onWizardSaved: async (outcome) => {
            estimatorProviderGeneration += 1
            await auth.refresh()
            const surface = registry.active
            if (surface !== undefined) {
              bundle.publishProviderSetup?.(outcome, surface)
            }
          },
        },
        seam,
      )
    }
    return modelsFeatures
  }

  // The vault window commands: opening reveals the panel's vault section
  // (which mounts the binding above); locking works without the panel. Both
  // share the one memoized bundle loader, so dist/vault.js loads only once.
  context.subscriptions.push(
    registerVaultCommands(
      (id, run) => registerLoggedCommand(log, id, run),
      () =>
        vault().createWindowVaultControls(
          {
            distDir: vaultDir,
            openPanel: () => {
              ensureModelsFeatures().openPanel({ section: 'vault' })
              return Promise.resolve()
            },
            log,
            // D241: the palette undo's one-shot sources — the raw store,
            // the seam's provider ids and the installed minor ordinal.
            migrationSources: {
              secrets: context.secrets,
              listProviderIds: async () => {
                const entries = await providersSeamBundle().store.list()
                return entries.map((entry) => entry.id)
              },
              minorRelease: migrationMinorRelease,
            },
          },
          UI_TEXT,
          uiLocale(),
        ),
    ),
  )

  // Lane E's editor command adapter; lane S supplies the lazy shared service.
  const usageBundle = usagePanelLoader({
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', 'usagePanel.js').fsPath,
    log,
  })
  let usagePanel: Promise<UsagePanel> | undefined
  const openUsagePage = async (): Promise<void> => {
    usagePanel ??= (async () => {
      const panel = await usageBundle().createUsagePanel({
        extensionUri: context.extensionUri,
        resolveWebviewBundle,
        l10n,
        log,
        beforeRead: () => usageRecording.flush(),
        budgetStorageFolder: dailyBudgetDataFolder,
        live: {
          readBudgets: async () => [
            ...(await dailyPaid.readToday()),
            ...(await modelApi.readUsageBudgets()),
          ],
          // Account & usage reads only owned observations: another account's
          // live rows never show as this window's current limit. A provider
          // with no live row from the current owner reads as explicit
          // unknown, never as a resurrected limit.
          readLiveLimits: () =>
            Promise.resolve(
              currentOwnedLimitSnapshots(
                usageRecording.ownedLimits?.() ?? [],
                {
                  accountId: ACCOUNT_DEFAULT_ID,
                  generation: estimatorOwnerGeneration(),
                },
                {
                  at: Date.now(),
                  newId: () => crypto.randomUUID(),
                  client: vscode.env.appName,
                },
              ),
            ),
          providerConsoles: () => [],
          // The stored credential's identity selects the budgets the usage
          // page shows: a rotated or removed key's numbers disappear. The
          // identity reader loads with the lease's bundle, never here.
          currentCredentialId: async (providerId: string) => {
            const { storedCredentialId } = await import('./core/credentialLeaseEntry')
            return await storedCredentialId(context.secrets, providerId)
          },
        },
        openModels: (provider, model) => {
          ensureModelsFeatures().openPanel({
            section: 'models',
            presetId: model === undefined ? provider : `${provider}/${model}`,
          })
          return Promise.resolve()
        },
      })
      context.subscriptions.push(panel)
      return panel
    })()
    try {
      const panel = await usagePanel
      panel.open()
    } catch (error: unknown) {
      usagePanel = undefined
      throw error
    }
  }

  const usageStatus = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right)
  usageStatus.text = `$(graph) ${UI_TEXT.usagePageTitle}`
  usageStatus.tooltip = UI_TEXT.openUsagePage
  usageStatus.command = COMMAND_IDS.openUsagePage
  usageStatus.show()
  context.subscriptions.push(usageStatus)
  // M108 X: the owner opens here so an unlock from an earlier session
  // badges this one; a refused open only hides the badge, and the palette
  // command retries.
  void openDeveloperOwner()
    .then((owner) => {
      const snapshot = owner.snapshot()
      wasDeveloperUnlocked = snapshot.isUnlocked
      developerUnlockExpiresAt = snapshot.expiresAt
      refreshDeveloperBadge(snapshot)
    })
    .catch((error: unknown) => {
      log.error(`developer options unavailable: ${failureForLog(error)}`)
    })

  void recoverProviderRemovals(
    context.globalState.get(GLOBAL_STATE_KEYS.providerPendingRemovals),
    ensureModelsFeatures,
    log,
  )
  // A crashed terminal Connect is found at this start without connecting
  // again (RVCM952D R5): the journal is compared with the primary and
  // reported, inside the one credential lease. The lease's bundle loads for
  // the recovery, never at activation.
  void import('./core/credentialLeaseEntry').then((lease) =>
    lease.recoverOpenRouterConnect(
      context.secrets,
      (message) => {
        void vscode.window.showWarningMessage(message)
      },
      (message) => {
        void vscode.window.showInformationMessage(message)
      },
      log,
    ),
  )

  editorContext.update(editorSnapshot)
  // A setting turned on while VS Code was closed, or in another window, is
  // confirmed here: at activation, and when this window gains focus (D30).
  void paid.gate.review().catch(logRejection(log, 'paid feature review'))
  // M100 phase 2 (lane W): the production Devices tab and its lazy service.
  // Opening the tab loads no bundle; the first Devices host message loads
  // dist/devices.js with the production authorities. The window's
  // subscriptions own both, so deactivation closes the tab and revokes or
  // ends the service with its store and storage helper. The host facts are
  // the editor's own (D80): a remote, web or headless host refuses.
  const devices = devicesWindow({
    hostContext,
    bundlePath: vscode.Uri.joinPath(context.extensionUri, 'dist', DEVICES_BUNDLE_FILE).fsPath,
    log,
    production: {
      storageDirectory: path.join(context.globalStorageUri.fsPath, DEVICES_STORAGE_DIR),
      helperDirectory: path.join(context.globalStorageUri.fsPath, DEVICES_HELPER_DIR),
      systemRoot: process.env['SystemRoot'],
      extensionPath: context.extensionPath,
      secrets: context.secrets,
      host: deviceExecutionHost({
        uiKind: vscode.env.uiKind === vscode.UIKind.Web ? 'web' : 'desktop',
        remoteName: vscode.env.remoteName,
        extensionKind:
          context.extension.extensionKind === vscode.ExtensionKind.UI ? 'ui' : 'workspace',
      }),
    },
  })
  context.subscriptions.push(
    devices,
    { dispose: paid.gate.onDidChange(broadcastPaidState) },
    { dispose: paid.consent.onDidChange(broadcastPaidState) },
    { dispose: paid.usage.onDidChange(broadcastPaidState) },
    vscode.window.onDidChangeWindowState((state) => {
      if (state.focused) {
        void paid.gate.review().catch(logRejection(log, 'paid feature review'))
      }
    }),
    channel,
    fileWatcher,
    projectSkillsWatcher,
    personalSkillsWatcher,
    projectSkillsWatcher.onDidChange(onSkillFilesChanged),
    projectSkillsWatcher.onDidCreate(onSkillFilesChanged),
    projectSkillsWatcher.onDidDelete(onSkillFilesChanged),
    personalSkillsWatcher.onDidChange(onSkillFilesChanged),
    personalSkillsWatcher.onDidCreate(onSkillFilesChanged),
    personalSkillsWatcher.onDidDelete(onSkillFilesChanged),
    // Extension hooks on both backends (M91 lane E): the workspace watcher
    // feeds FileChanged, the config files ConfigChange, folder changes
    // DirectoryAdded. The index refreshes first so the runner's
    // gitignored/excluded check answers for the file as it is now; the
    // runner drops the rest before any process starts.
    hookFileWatcher,
    hookChannel,
    hookFileWatcher.onDidChange(onHookWorkspaceFile),
    hookFileWatcher.onDidCreate(onHookWorkspaceFile),
    hookFileWatcher.onDidDelete(onHookWorkspaceFile),
    hookConfigWatcher,
    hookConfigWatcher.onDidChange(onHookConfigFile),
    hookConfigWatcher.onDidCreate(onHookConfigFile),
    hookConfigWatcher.onDidDelete(onHookConfigFile),
    hookUserWatcher,
    hookUserWatcher.onDidChange(onHookUserFile),
    hookUserWatcher.onDidCreate(onHookUserFile),
    hookUserWatcher.onDidDelete(onHookUserFile),
    vscode.workspace.onDidChangeWorkspaceFolders((event) => {
      for (const folder of event.added) {
        void withHookRunner((runner) => runner.noteDirectoryAdded(folder.uri.fsPath), false).catch(
          logRejection(log, 'DirectoryAdded hook'),
        )
      }
    }),
    editorContext,
    {
      dispose: () => {
        schedulesLifetime.abort()
        void schedulesBridge.close().catch(logRejection(log, 'Schedules close'))
        ideServer.close()
      },
    },
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      editorContext.update(editorSnapshot)
      // A webview becoming active clears the active text editor; only a real
      // text editor moves the toggle's target.
      if (editor !== undefined) {
        lastTextDocumentUri = editor.document.uri
        if (inputFocus.clearForTextEditor()) {
          void vscode.commands.executeCommand(
            VSCODE_COMMANDS.setContext,
            CONTEXT_KEYS.inputFocused,
            false,
          )
        }
      }
      // Tab's language-off and snooze states follow the active editor (M94).
      tab.refreshStatus()
    }),
    vscode.window.onDidChangeWindowState((state) => {
      // A timed snooze is enforced live by the provider; the bar catches up
      // when the window is focused (M94).
      if (state.focused) {
        tab.refreshStatus()
      }
    }),
    vscode.window.onDidChangeTextEditorSelection(() => {
      editorContext.update(editorSnapshot)
    }),
    vscode.workspace.registerTextDocumentContentProvider(MUSE_EDIT_SCHEME, {
      provideTextDocumentContent: (uri) => review.editReview.provide(uri.path),
    }),
    fileWatcher.onDidCreate(() => {
      mentions.invalidate()
    }),
    fileWatcher.onDidDelete(() => {
      mentions.invalidate()
    }),
    vscode.window.registerWebviewViewProvider(
      CHAT_VIEW_ID,
      {
        resolveWebviewView: (view) => {
          // Tab's deferred secret read (M94): a restored sidebar view is a
          // first view with no command or panel open behind it.
          void ensureKeyPresence()
          chatViewProvider.resolveWebviewView(view)
        },
      },
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
    vscode.workspace.onDidChangeConfiguration((event) => {
      // Muse Voice's proxy refusal follows the live `http` settings while
      // the window is open (M56, PLAN.md D43): the proxy itself and the
      // two support flags behind the socket decision.
      if (
        event.affectsConfiguration(`${HTTP_SETTINGS_SECTION}.${HTTP_PROXY_SETTING}`) ||
        event.affectsConfiguration(
          `${HTTP_SETTINGS_SECTION}.${HTTP_POSTURE_SETTINGS.proxySupport}`,
        ) ||
        event.affectsConfiguration(
          `${HTTP_SETTINGS_SECTION}.${HTTP_POSTURE_SETTINGS.webSocketAdditionalSupport}`,
        )
      ) {
        refreshMuseVoiceNetwork()
      }
      if (event.affectsConfiguration(`${SETTINGS_SECTION}.${PROMPT_SYNC_SETTING}`))
        void syncPrompts()
      if (event.affectsConfiguration(SETTINGS_SECTION)) {
        void withHookRunner((runner) => runner.noteSettingsChange(), false).catch(
          logRejection(log, 'ConfigChange hook'),
        )
        registry.broadcast({ type: 'settingsChanged', settings: hostContext.getSettings() })
        refreshScheduleWorkspace()
        for (const controller of controllers.values()) {
          controller.refreshDictation()
          controller.scheduleWorkspaceChanged()
          if (event.affectsConfiguration(`${SETTINGS_SECTION}.confidentialWorkspace`)) {
            controller.confidentialWorkspaceChanged()
          }
        }
      }
      // Checkpoints on or off: every panel's menus follow (M72).
      if (event.affectsConfiguration(TURN_CHECKPOINTS_SETTING)) {
        for (const controller of controllers.values()) {
          controller.checkpointsChanged()
        }
      }
      // A paid feature turned on anywhere asks for its price once (D30).
      if (paid.affects(event)) {
        void paid.gate.review().catch(logRejection(log, 'paid feature review'))
      }
      // Inline completions on or off, and the status bar follows the
      // settings, the editors and the spend (M94).
      if (event.affectsConfiguration(`${SETTINGS_SECTION}.modelApiTab`)) {
        tab.refresh()
      } else if (event.affectsConfiguration(SETTINGS_SECTION)) {
        tab.refreshStatus()
      }
      // Account & usage shows the configured budget (RVM94HU 24).
      if (event.affectsConfiguration(`${SETTINGS_SECTION}.tabDailyBudgetUsd`)) {
        broadcastPaidState()
      }
      // The bundled skills on or off: the Model API catalogue follows (M89).
      if (event.affectsConfiguration(BUNDLED_SKILLS_SETTING)) {
        onSkillFilesChanged()
      }
      // Turning the Bypass setting off ends Bypass everywhere now (D24).
      if (
        event.affectsConfiguration(BYPASS_SETTING) &&
        !currentSettings().allowDangerouslySkipPermissions
      ) {
        for (const controller of controllers.values()) {
          void controller.revokeBypass().catch(logRejection(log, 'Bypass revocation'))
        }
      }
      // D88 b2: several accounts turn on only through the Accounts page's
      // switch, which shows decision 6's confirmation first. A raw Settings
      // flip is reverted with a redirect; the page's own write carries the
      // mark and passes through.
      if (event.affectsConfiguration(`${SETTINGS_SECTION}.accounts.severalOnThisDevice`)) {
        if (hasSeveralConfirmedWrite) {
          hasSeveralConfirmedWrite = false
        } else if (currentSettings()['accounts.severalOnThisDevice']) {
          void vscode.workspace
            .getConfiguration(SETTINGS_SECTION)
            .update('accounts.severalOnThisDevice', false, vscode.ConfigurationTarget.Global)
            .then(
              () => {
                void vscode.window.showInformationMessage(UI_TEXT.accounts.severalSettingsRedirect)
              },
              logRejection(log, 'several-accounts revert'),
            )
        }
      }
      // A host keeps its sandbox posture, its environment and its binary for
      // life, and the backend choice is made per host: drop them so the next
      // message spawns afresh (and resumes the conversation, D25).
      if (requiresBackendRestart((key) => event.affectsConfiguration(key))) {
        if (isSubscriptionConnecting) return
        void restartBackend('the backend setting changed')
          .then(() => auth.refresh())
          .catch(logRejection(log, 'backend restart'))
        return
      }
      const isCliSetting = CLI_PROCESS_SETTINGS.some((key) => event.affectsConfiguration(key))
      if (isCliSetting) {
        backend.invalidateLaunch()
      }
      const isHostSetting =
        isCliSetting ||
        event.affectsConfiguration(SHELL_SANDBOX_SETTING) ||
        event.affectsConfiguration(SANDBOX_NETWORK_SETTING)
      if (!isHostSetting || !backend.isRunning) {
        return
      }
      void restartBackend('a CLI, environment, proxy or sandbox setting changed').catch(
        logRejection(log, 'backend restart'),
      )
      registry.broadcast({ type: 'notice', level: 'info', text: UI_TEXT.sandboxRestartNotice })
    }),
    // Trust is a host-lifetime posture like the sandbox (PLAN.md D13): the
    // hosts restart so the next message loads the rules and skills.
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      // The index was built without git in Restricted Mode (D24).
      mentions.invalidate()
      void restartBackend('the workspace was trusted').catch(logRejection(log, 'backend restart'))
      refreshScheduleWorkspace()
      registry.broadcast({ type: 'notice', level: 'info', text: UI_TEXT.trustGrantedNotice })
      // "Allow Always in This Workspace" counts only in a trusted one (M58).
      broadcastPaidState()
      // Checkpoints run from now on, and what was queued while untrusted is cleaned up (M72).
      void checkpoints.maintain().catch(logRejection(log, 'checkpoint cleanup'))
      for (const controller of controllers.values()) {
        controller.checkpointsChanged()
        controller.scheduleWorkspaceChanged()
      }
      // A trusted workspace activates (M91 lane E): its root reads as a
      // DirectoryAdded, on both backends.
      void withHookRunner((runner) => runner.noteDirectoryAdded(workspaceRoot ?? ''), false).catch(
        logRejection(log, 'DirectoryAdded hook'),
      )
    }),
    // Editor-tab conversations come back after a window reload (D15).
    vscode.window.registerWebviewPanelSerializer(CHAT_PANEL_VIEW_TYPE, {
      deserializeWebviewPanel: (panel, state: unknown) => {
        restoreChatPanel(panel, state, hostContext, registry)
        return Promise.resolve()
      },
    }),
    registerLoggedCommand(log, COMMAND_IDS.openInNewTab, () => {
      return openChatPanel(hostContext, registry)
    }),
    registerLoggedCommand(log, 'museSpark.openUsagePage', openUsagePage),
    registerLoggedCommand(
      log,
      COMMAND_IDS.openTasks,
      forActiveConversation(async (controller) => {
        await controller.handle({ type: 'hostAction', action: 'openTasksTab' })
      }),
    ),
    registerLoggedCommand(log, COMMAND_IDS.openDevices, () => {
      devices.open()
    }),
    // M132 (D267): private Tailscale Serve phone chat control, loaded on first command.
    registerLoggedCommand(log, COMMAND_IDS.openPhoneCompanion, async () => {
      if (phoneCompanion === undefined) {
        const loader = phoneCompanionLoader(
          vscode.Uri.joinPath(context.extensionUri, 'dist', PHONE_COMPANION_BUNDLE_FILE).fsPath,
          log,
        )
        const folder = vscode.workspace.workspaceFolders?.[0]
        phoneCompanion = loader().createPhoneCompanion(
          {
            locale: l10n.locale,
            workspaceRoot: workspaceRoot ?? NO_WORKSPACE,
            workspaceName: folder?.name ?? '',
            resolveWebviewBundle: hostContext.resolveWebviewBundle,
            registry,
            activeSessionId: () => {
              const active = registry.active
              return active === undefined ? undefined : controllerFor(active).shareSessionId()
            },
            onSurfaceReady: (surface) => {
              hostContext.onSurfaceReady(surface)
            },
            onConversationMessage: (surface, message) => {
              hostContext.onConversationMessage(surface, message)
            },
            log,
          },
          l10n.table,
          l10n.locale,
        )
      }
      await phoneCompanion.open()
    }),
    // M103: each maker command loads the assembly on its first run.
    registerLoggedCommand(log, COMMAND_IDS.enableHardware, async () => {
      const made = await maker.assembly()
      await made.commands.enableHardware()
    }),
    registerLoggedCommand(log, COMMAND_IDS.disableHardware, async () => {
      const made = await maker.assembly()
      await made.commands.disableHardware()
    }),
    registerLoggedCommand(log, COMMAND_IDS.addMachine, async () => {
      const made = await maker.assembly()
      await made.commands.openDevices()
    }),
    registerLoggedCommand(log, COMMAND_IDS.removeMachine, async () => {
      const made = await maker.assembly()
      await made.commands.removeMachine()
    }),
    registerLoggedCommand(log, COMMAND_IDS.stopMachine, async () => {
      const made = await maker.assembly()
      await made.commands.stopMachine()
    }),
    registerLoggedCommand(log, COMMAND_IDS.openDeviceLog, async () => {
      const made = await maker.assembly()
      await made.commands.openDeviceLog()
    }),
    ...Object.entries(RECORDING_COMMAND_IDS).map(([kind, id]) =>
      registerLoggedCommand(
        log,
        id,
        forActiveConversation(async (controller) => {
          if (vscode.env.remoteName !== undefined) {
            await vscode.window.showInformationMessage(UI_TEXT.media.recordingRemote)
            return
          }
          // The factory is bound above, so undefined means the conversation
          // went away mid-flight: nothing to attach to, said silently (M105
          // E1 review). A bundle that cannot load says its own failure.
          const deps = await controller.recordingCommandDeps()
          if (deps === undefined) {
            return
          }
          await loadScreenRecord().runScreenRecordingCommand(deps, kind === 'latest')
        }),
      ),
    ),
    // M105 lane F: Delete Uploaded Files lists the ledger's files and
    // deletes the chosen ones through the provider. The dialog's own
    // delete buttons call the controller instead.
    registerLoggedCommand(
      log,
      COMMAND_IDS.deleteUploadedFiles,
      forActiveConversation(async (controller) => {
        const sessions = sessionsApi()
        const binding = sessions.createUploadedFilesBinding({
          uploads: (accountId) => loadSessionUploads(accountId),
          openLastUploads: () => loadLastSessionUploads(),
          getAccountId: () => modelApi.accountId(),
          post: (stamped) => {
            registry.active?.post({
              type: 'uploadedFilesReport',
              report: stamped.report,
              accountId: stamped.accountId,
              generation: stamped.generation,
            })
          },
          confirmForeign: isForeignDeletionConfirmed,
        })
        await sessions.runDeleteUploadedFilesCommand({
          list: binding.list,
          remove: binding.remove,
          confirmForeign: isForeignDeletionConfirmed,
          dialogs: {
            pick: async (files) => {
              const chosen = await vscode.window.showQuickPick(
                files.map((file) => ({
                  label: file.label,
                  description: file.description,
                  fileId: file.fileId,
                })),
                {
                  canPickMany: true,
                  placeHolder: UI_TEXT.media.deleteUploadedFilesPick,
                },
              )
              return chosen === undefined ? undefined : chosen.map((item) => item.fileId)
            },
            inform: (message) => {
              void vscode.window.showInformationMessage(message)
            },
            fail: (message) => {
              void vscode.window.showErrorMessage(message)
            },
          },
        })
        await controller.readUploadedFiles()
      }),
    ),
    registerLoggedCommand(log, COMMAND_IDS.newConversation, async () => {
      const surface = registry.active
      if (surface === undefined) {
        await openConversation()
        return
      }
      surface.reveal()
      await controllerFor(surface).handle({ type: 'clearConversation' })
    }),
    registerLoggedCommand(log, COMMAND_IDS.connectChatGpt, () =>
      subscriptionFeatures().connectChatGpt(),
    ),
    registerLoggedCommand(log, COMMAND_IDS.connectGrok, () => subscriptionFeatures().connectGrok()),
    registerLoggedCommand(log, COMMAND_IDS.connectCopilot, () =>
      subscriptionFeatures().connectCopilot(),
    ),
    registerLoggedCommand(log, COMMAND_IDS.signOut, async () => {
      await auth.signOut()
      void vscode.window.showInformationMessage(UI_TEXT.signedOutNotice)
    }),
    registerLoggedCommand(log, COMMAND_IDS.openInTerminal, async () => {
      await openMuseTerminal({
        resolveCli,
        runInTerminal: runCliInTerminal,
        workspaceRoot,
        showWarning: (message) => {
          void vscode.window.showWarningMessage(message)
        },
      })
    }),
    registerLoggedCommand(log, COMMAND_IDS.createRulesFile, async () => {
      // The command loads on first use (PLAN.md D6); a missing or damaged
      // bundle refuses the run with its cause and the next run tries again.
      const rulesFile = loadRulesFileBundle(
        vscode.Uri.joinPath(context.extensionUri, 'dist', RULES_FILE_BUNDLE_FILE).fsPath,
      )
      const check = backend.workspaceActionGuard(nativeStarts.signal)
      const deps: CreateRulesFileDeps = {
        workspaceRoot,
        // `muse init` reads the project: not while the window is held (M71).
        isWorkspaceTrusted: isProjectTrusted,
        fileExists: isExistingPath,
        writeFile: (fsPath, content) => writeUserFile(check, fsPath, content),
        openFile: async (fsPath) => {
          await showEditorDocument(await vscode.workspace.openTextDocument(vscode.Uri.file(fsPath)))
        },
        runInit: () => {
          check()
          const resolution = backend.resolveLaunch()
          return workspaceRoot !== undefined && resolution.ok
            ? backend.startWorkspaceCommand(() => {
                check()
                return runProcess(
                  { command: resolution.launch.command, args: MUSE_INIT_ARGS },
                  MUSE_INIT_TIMEOUT_MS,
                  workspaceRoot,
                  backend.childEnvironment(),
                  nativeStarts.signal,
                  check,
                )
              }, nativeStarts.signal)
            : undefined
        },
        showInformation: (message) => {
          void vscode.window.showInformationMessage(message)
        },
        showWarning: (message) => {
          void vscode.window.showWarningMessage(message)
        },
        log,
      }
      await rulesFile.createRulesFile(deps, UI_TEXT, uiLocale())
    }),
    registerLoggedCommand(log, COMMAND_IDS.openWalkthrough, async () => {
      const panel = await openWalkthrough()
      if (panel !== undefined) context.subscriptions.push(panel)
      return panel
    }),
    registerLoggedCommand(log, COMMAND_IDS.openInSidebar, openSidebar),
    registerLoggedCommand(log, COMMAND_IDS.showLogs, () => {
      channel.show(true)
    }),
    registerLoggedCommand(log, COMMAND_IDS.showReport, async () => {
      await showDeterministicReport(registry.active)
    }),
    registerLoggedCommand(log, COMMAND_IDS.openHelp, async () => {
      const surface = registry.active
      if (surface === undefined) {
        isHelpPending = true
        await openConversation()
        return
      }
      surface.reveal()
      surface.post({ type: 'openHelp' })
    }),
    // The Developer options page (M108 X, D88 amendment b): the palette
    // entry unlocks with its confirmation, then opens the page in the
    // conversation in view or one opened for it.
    registerLoggedCommand(log, DEVELOPER_COMMAND_ID, async () => {
      const owner = await openDeveloperOwner()
      await owner.unlock('palette')
      const surface = registry.active
      if (surface === undefined) {
        isDeveloperPending = true
        await openConversation()
        return
      }
      surface.reveal()
      surface.post({ type: 'openDeveloper' })
    }),
    // Open the capacity estimator (M117, PLAN.md D97): the composer takes
    // `/estimate ` in the conversation in view or one opened for it.
    registerLoggedCommand(log, COMMAND_IDS.estimate, async () => {
      if (!OPTIONAL_RUNTIME_AVAILABILITY.estimator)
        throw new Error(UI_TEXT.estimateRuntimeUnavailable)
      const surface = registry.active
      if (surface === undefined) {
        isEstimatePending = true
        await openConversation()
        return
      }
      surface.reveal()
      surface.post({ type: 'openEstimator' })
    }),
    // Report a problem (M93, PLAN.md D72): the dialog over the journal and
    // local facts, in the conversation in view or one opened for it.
    registerLoggedCommand(log, COMMAND_IDS.reportProblem, async () => {
      const surface = registry.active
      if (surface === undefined) {
        // No page yet: open one for the dialog, and bound the wait (lane
        // REPORTFLOW R2). A surface that never becomes ready offers the
        // report in the editor itself instead of waiting forever.
        isReportPending = true
        armReportFallbackTimer()
        await openConversation()
        return
      }
      surface.reveal()
      await controllerFor(surface).openReport()
    }),
    // The support report (PLAN.md D14): facts only, credentials as booleans.
    registerLoggedCommand(log, COMMAND_IDS.diagnostics, async () => {
      const settings = currentSettings()
      const resolution = backend.resolveLaunch()
      const posture = backend.shellSandboxPosture()
      // The managed configuration as the CLI reads it (M56, PLAN.md D43): a
      // local read, no model call, in the environment `muse serve` gets.
      const managed = await managedConfiguration(
        resolution.ok
          ? () =>
              runProcess(
                { command: resolution.launch.command, args: MUSE_CONFIG_STATUS_ARGS },
                MUSE_CONFIG_STATUS_TIMEOUT_MS,
                workspaceRoot,
                backend.childEnvironment(),
                nativeStarts.signal,
                backend.workspaceActionGuard(nativeStarts.signal),
              )
          : undefined,
      )
      // Where a macOS sign-in's token lives, looked up by attribute only (no
      // `-g`/`-w`: no secret, no prompt); never the sign-in signal (D26).
      const keychainLookup =
        process.platform === 'darwin'
          ? await runProcess(
              { command: MACOS_SECURITY_TOOL, args: MACOS_KEYCHAIN_LOOKUP_ARGS },
              MACOS_KEYCHAIN_LOOKUP_TIMEOUT_MS,
              undefined,
              undefined,
              nativeStarts.signal,
              backend.workspaceActionGuard(nativeStarts.signal),
            )
          : undefined
      // The report's text loads with the report dialog's bundle
      // (dist/report.js, PLAN.md D6) on the first run, not at activation.
      const report: typeof ReportBundle = await import('./host/support/reportEntry')
      log.info(
        report.renderSupportReport(
          {
            extensionVersion: version,
            vscodeVersion: vscode.version,
            nodeVersion: process.versions.node,
            platform: process.platform,
            arch: process.arch,
            remoteName: vscode.env.remoteName,
            hasWorkspace: workspaceRoot !== undefined,
            isWorkspaceTrusted: vscode.workspace.isTrusted,
            backendSetting: settings.backend,
            shellSandboxSetting: settings.shellSandbox,
            shellSandboxPosture: `${posture.isSandboxed ? 'sandboxed' : 'disabled'} (${posture.reason})`,
            // F91: the health line for the sandbox (posture and this check);
            // a fresh probe when no host has started yet.
            shellSandboxReadiness: report.sandboxReadinessLine(
              await backend.readShellSandboxReadiness(),
            ),
            isShellSandboxed: posture.isSandboxed,
            sandboxNetworkSetting: settings.sandboxNetwork,
            isSandboxNetworkApplied: isSandboxNetworkApplied(settings.sandboxNetwork, posture),
            isBinaryPathConfigured: settings.museBinaryPath !== '',
            environmentVariableCount: settings.environmentVariables.length,
            cli: resolution.ok
              ? {
                  ok: true,
                  installDir: resolution.launch.installDir,
                  version: backend.installedVersion(resolution.launch.installDir),
                }
              : { ok: false, reason: resolution.reason },
            cliCredentialFile: backend.credentialFileVerdict(),
            cliSignIn: await cliAccount.signIn(true),
            keychainItem:
              keychainLookup === undefined
                ? undefined
                : keychainItemPresence(keychainLookup.exitCode),
            delegationMode: delegationMode(),
            workflowTriggerMode: workflowTriggerMode(),
            hasStoredApiKey: (await credentials.getApiKey()) !== undefined,
            hasEnvironmentApiKey: backend.hasEnvironmentKey(),
            dictation: dictation.isAvailable
              ? { isAvailable: true }
              : { isAvailable: false, reason: dictation.reason },
            network: readNetworkFacts(
              vscode.workspace.getConfiguration(HTTP_SETTINGS_SECTION),
              process.env,
              process.platform,
              backend,
              globalThis,
            ),
            managedConfiguration: managed,
            homeDir: homedir(),
          },
          UI_TEXT,
          uiLocale(),
        ),
      )
      channel.show(true)
    }),
    registerLoggedCommand(log, COMMAND_IDS.focusInput, async () => {
      await toggleInputFocus({
        isInputFocused: () => inputFocus.isFocused(),
        activeSurface: () => registry.active,
        focusEditor: async () => {
          // The group focus is a no-op while a chat tab is the group's
          // active tab, so the toggle returns to the file itself while a tab
          // still holds it; a file the person closed is not reopened, and
          // without one the toggle falls back to the group, which is still
          // the sidebar toggle's way back.
          const target = lastTextDocumentUri
          const isStillOpen =
            target !== undefined &&
            vscode.window.tabGroups.all.some((group) =>
              group.tabs.some(
                (tab) =>
                  tab.input instanceof vscode.TabInputText &&
                  tab.input.uri.toString() === target.toString(),
              ),
            )
          if (isStillOpen) {
            try {
              await vscode.window.showTextDocument(target)
              return
            } catch {
              // A document that will not show leaves no stale target behind.
              lastTextDocumentUri = undefined
            }
          }
          await vscode.commands.executeCommand(VSCODE_COMMANDS.focusActiveEditorGroup)
        },
        openSidebar,
      })
    }),
    registerLoggedCommand(log, COMMAND_IDS.insertMentionReference, async () => {
      await insertMentionReference({
        activeSelection,
        activeSurface: () => registry.active,
        openSidebar,
        showInformation: (message) => {
          void vscode.window.showInformationMessage(message)
        },
      })
    }),
    ...(['next', 'previous'] as const).map((direction) =>
      registerLoggedCommand(
        log,
        direction === 'next' ? COMMAND_IDS.nextOpenQuestion : COMMAND_IDS.previousOpenQuestion,
        () => {
          const surface = registry.active
          if (surface === undefined) return
          surface.reveal()
          controllers.get(surface.id)?.jumpToOpenQuestion(direction)
        },
      ),
    ),
    registerLoggedCommand(log, COMMAND_IDS.toggleFocusView, async () => {
      await runHostAction('toggleFocusView')
    }),
    registerLoggedCommand(
      log,
      COMMAND_IDS.toggleThinking,
      forActiveConversation((controller) => controller.toggleThinking()),
    ),
    registerLoggedCommand(
      log,
      COMMAND_IDS.legalScan,
      forActiveConversation((controller) => controller.handle({ type: 'requestLegalScan' })),
    ),
    // Ctrl+B and "Stop Background Tasks" (M46, PLAN.md D39).
    registerLoggedCommand(
      log,
      COMMAND_IDS.moveToBackground,
      forActiveConversation((controller) => controller.moveRunningToBackground()),
    ),
    registerLoggedCommand(
      log,
      COMMAND_IDS.stopBackgroundTasks,
      forActiveConversation((controller) => controller.stopBackgroundTasks()),
    ),
    registerLoggedCommand(log, COMMAND_IDS.setUpSandbox, async () => {
      await sandbox.runCommand()
    }),
    // M125 lane 0 opens the Judge settings; lane W binds this entry to the wizard.
    registerLoggedCommand(log, COMMAND_IDS.setUpLocalJudge, () => {
      openSetupWizard(false)
    }),
    registerLoggedCommand(log, COMMAND_IDS.retryPluginHooks, () => {
      pluginJobs.reset()
      void vscode.window.showInformationMessage(UI_TEXT.pluginHooksRetried)
    }),
    // A fresh `muse serve` without a window reload (CLI recovery): a running
    // turn is stopped, and each conversation resumes with its next message.
    registerLoggedCommand(log, COMMAND_IDS.restartMuseCode, async () => {
      await restartMuseCode('asked for from the command palette')
      // Said in VS Code: the palette may run it with no panel open.
      void vscode.window.showInformationMessage(UI_TEXT.museCodeRestarted)
    }),
    // M89 (PLAN.md D68): the bundled skills into Muse Code's folders, and out.
    registerLoggedCommand(log, COMMAND_IDS.installBundledSkills, installBundledSkills),
    registerLoggedCommand(log, COMMAND_IDS.removeBundledSkills, removeBundledSkills),
    registerLoggedCommand(log, COMMAND_IDS.showWhatsNew, () => {
      whatsNew.show()
    }),
    registerLoggedCommand(log, COMMAND_IDS.manageSkills, () => cliFeatures.manageSkills()),
    registerLoggedCommand(log, COMMAND_IDS.importSkills, () => cliFeatures.importSkills()),
    registerLoggedCommand(log, COMMAND_IDS.importFromAgents, () => cliFeatures.importFromAgents()),
    registerLoggedCommand(log, COMMAND_IDS.mcpServers, () => cliFeatures.showMcpServers()),
    registerLoggedCommand(log, COMMAND_IDS.hooks, () => cliFeatures.showHooks()),
    registerLoggedCommand(log, COMMAND_IDS.memory, () => memoryView.showMemory()),
    registerLoggedCommand(log, COMMAND_IDS.newWorktree, () => worktrees.newWorktree()),
    registerLoggedCommand(log, COMMAND_IDS.removeWorktree, () => worktrees.removeWorktree()),
    registerLoggedCommand(log, COMMAND_IDS.openPullRequestInConversation, () =>
      openPullRequestInConversation(gitFeatures, gitPopups.showError),
    ),
    registerLoggedCommand(log, COMMAND_IDS.exportConversation, async () => {
      const surface = registry.active
      if (surface === undefined) {
        void vscode.window.showInformationMessage(UI_TEXT.exportNothing)
        return
      }
      await controllerFor(surface).handle({ type: 'exportConversation', format: 'markdown' })
    }),
    // Import and share (M84): listed only while a Muse panel is in view.
    registerLoggedCommand(
      log,
      COMMAND_IDS.importSession,
      forActiveConversation((controller) => controller.handle({ type: 'importSession' })),
    ),
    registerLoggedCommand(
      log,
      COMMAND_IDS.openShareFile,
      forActiveConversation((controller) => controller.handle({ type: 'openShareFile' })),
    ),
    // M95 (PLAN.md D74) lane K: the wizard opened at "Pick a Provider" (with
    // the workspace's suggested preset chosen, when it names one), the panel,
    // and the quick-pick fast path. Loading a missing bundle refuses with an
    // explicit error, never an empty success.
    registerLoggedCommand(log, COMMAND_IDS.startWithOwnModel, () => {
      const features = ensureModelsFeatures()
      features.openPanel({
        wizard: true,
        section: 'providers',
        presetId: features.suggestedPreset(),
      })
    }),
    registerLoggedCommand(log, COMMAND_IDS.modelsAndAgents, () => {
      ensureModelsFeatures().openPanel()
    }),
    registerLoggedCommand(log, COMMAND_IDS.addModelProvider, async () => {
      await ensureModelsFeatures().runQuickPick()
    }),
    // Setup and Manual hooks (M91 lane E): the user starts them, on both
    // backends. Observation; the bounded output is shown in the hooks
    // channel, a failure as a warning with the hook's reason.
    registerLoggedCommand(log, COMMAND_IDS.runSetupHooks, async () => {
      if (!areHooksArmed()) {
        void vscode.window.showInformationMessage(UI_TEXT.hooksNotRunnable)
        return
      }
      const runner = await hookRunnerFor(true)
      if (runner === undefined) {
        return
      }
      const result = await runner.runSetup('init')
      if (result.ran === 0) {
        void vscode.window.showInformationMessage(UI_TEXT.setupHooksNone)
      } else if (result.failedReason === undefined) {
        void vscode.window.showInformationMessage(plural(UI_TEXT.setupHooksRan, result.ran))
      } else {
        void vscode.window.showWarningMessage(
          fill(UI_TEXT.setupHooksFailed, { reason: result.failedReason }),
        )
      }
    }),
    registerLoggedCommand(log, COMMAND_IDS.runHook, async () => {
      if (!areHooksArmed()) {
        void vscode.window.showInformationMessage(UI_TEXT.hooksNotRunnable)
        return
      }
      const runner = await hookRunnerFor(true)
      if (runner === undefined) {
        return
      }
      await runner.reload()
      const hooks = runner.listManual()
      if (hooks.length === 0) {
        void vscode.window.showInformationMessage(UI_TEXT.manualHookNone)
        return
      }
      const picked = await vscode.window.showQuickPick(
        hooks.map((hook) => ({
          label: hook.description ?? hook.command,
          description: hook.description === undefined ? hook.source : hook.command,
          detail: hook.source,
          command: hook.command,
        })),
        { placeHolder: UI_TEXT.manualHookPick },
      )
      if (picked === undefined) {
        return
      }
      const name = picked.label
      const result = await runner.runManual(picked.command)
      if (!result.matched) {
        void vscode.window.showInformationMessage(UI_TEXT.manualHookNone)
      } else if (result.failedReason === undefined) {
        void vscode.window.showInformationMessage(fill(UI_TEXT.manualHookDone, { name }))
      } else {
        void vscode.window.showWarningMessage(
          fill(UI_TEXT.manualHookFailed, { name, reason: result.failedReason }),
        )
      }
    }),
  )
  void withHookRunner((runner) => runner.noteDirectoryAdded(workspaceRoot ?? ''), false).catch(
    logRejection(log, 'DirectoryAdded hook'),
  )
  void whatsNew.check().catch(logRejection(log, 'What’s New'))
  log.info(`Activated in ${String(Math.round(performance.now() - activationStartedAt))} ms`)
  // The flight recorder starts once activation is done (M93, D6): it sets
  // this window's marker and prunes. When the last activation of some window
  // ended without its deactivate, it is offered once, now that the command
  // can answer; its marker is already consumed, so a dismissal is remembered.
  setTimeout(() => {
    void reports
      .start()
      .then(async (shouldOffer) => {
        if (!shouldOffer) {
          return
        }
        const choice = await vscode.window.showWarningMessage(
          UI_TEXT.reportCrashOffer,
          UI_TEXT.reportCrashAction,
          UI_TEXT.reportCrashDismiss,
        )
        if (choice === UI_TEXT.reportCrashAction) {
          await vscode.commands.executeCommand(COMMAND_IDS.reportProblem)
        }
      })
      .catch(logRejection(log, 'the crash report offer'))
  }, 0)
}
