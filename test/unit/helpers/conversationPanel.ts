// The real conversation panel over the product's own Model API host and the
// real file session store, shared by the suites that drive the panel
// (`sessionDelete.test.ts`, `resumeFailureSend.test.ts`); a suite that
// drives the Muse Code backend hands its own live host instead
// (RLF-AUTORETRY). What the editor does around the controller is the test
// operator's part: capturing the posted messages and answering a dialog the
// way the person would. Every collaborator a suite's path never reaches
// fails closed: if it ever does reach one, the test fails loudly instead of
// silently faking it.

import { createHash } from 'node:crypto'
import path from 'node:path'
import { expect } from 'vitest'
import type { AgentHost, BackendKind } from '../../../src/core/agent/agentBackend'
import type { AgentEvent } from '../../../src/shared/agentEvents'
import { BestOfNCoordinator } from '../../../src/core/bestOfN/bestOfNCoordinator'
import { PendingPrompts } from '../../../src/core/sessionBoard'
import type { AuthPort, AuthSnapshot } from '../../../src/host/auth/authService'
import { createCheckpointPort } from '../../../src/host/checkpoints/checkpointHost'
import {
  ConversationController,
  type ConversationDeps,
  type ConversationGitPort,
  type FileAccess,
  type MentionSearch,
  type SessionMemory,
} from '../../../src/host/conversation/conversationController'
import type { BookmarkPort, SequencePort } from '../../../src/host/conversation/featurePorts'
import type { EstimatorRun } from '../../../src/host/estimator/estimatorBundle'
import type { ConversationExports } from '../../../src/host/conversation/exportConversation'
import type { SessionTransferFiles } from '../../../src/host/conversation/sessionImport'
import type { EditReviewActions } from '../../../src/host/editor/editReview'
import type { ReviewTurnFeatures } from '../../../src/host/review/reviewBundle'
import type { ChatSurface } from '../../../src/host/views/chatSurface'
import { parseHostToWebviewMessage, type HostToWebviewMessage } from '../../../src/shared/protocol'
import {
  ModelApiHost,
  type ModelApiHostDeps,
} from '../../../src/core/backends/modelapi/ModelApiHost'
import type { ModelResolver } from '../../../src/core/backends/modelapi/modelPolicy'
import { ModelApiClient } from '../../../src/core/backends/modelapi/client'
import type { ExtensionHookDefinition } from '../../../src/core/backends/modelapi/extensionHooks'
import { resolveShellSandbox } from '../../../src/core/backends/musecode/sandbox'
import { fileContextIo } from '../../../src/host/backend/contextIo'
import { createFileSessionStore } from '../../../src/host/backend/fileSessionStore'
import { createToolIo } from '../../../src/host/backend/toolIo'
import {
  DEFAULT_MODEL_ID,
  MODEL_API_BASE_URL,
  SETTING_DEFAULTS,
} from '../../../src/shared/constants'
import { Usd, type UsdAmount } from '../../../src/shared/usd'
import { initialUiState, uiReducer, type UiState } from '../../../src/webview/state/uiState'

// The spend ledger only serves key-digest accounts (`ACCOUNT_ID` in the
// journal is 64 hex chars), so the test account is the real SHA-256 digest
// of its name — a well-formed nobody, never a credential.
export const TEST_ACCOUNT_ID = createHash('sha256')
  .update('session-delete-test-account')
  .digest('hex')

export interface ModelApiRig {
  readonly host: ModelApiHost
  readonly store: ReturnType<typeof createFileSessionStore>
  readonly warnings: string[]
  /** What the host logged at error: a turn that died before reporting. */
  readonly errors: string[]
}

/**
The few variables a hook's shell needs from a real host, and nothing else
(no credential reaches the rig's hooks). On Windows PowerShell starts
cmd.exe by PATHEXT: without it PowerShell hands the file to the shell's
file association instead, which starts it detached and without the hook's
standard input.
*/
function hookShellEnvironment(): NodeJS.ProcessEnv {
  if (process.platform !== 'win32') return { SHELL: '/bin/sh' }
  const names: ReadonlySet<string> = new Set(['SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT'])
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => names.has(name.toUpperCase())),
  )
}

/**
The product's own host against the real file store in `directory`. The
provider client is the product's own, constructed with no key: no Meta key
is stored, which the host is told as the extension tells it
(`hasMetaCredential`), so the model listing reads no network, and any
request that would need the key fails on its missing key before a byte is
sent. A suite that needs a turn to fail past the missing-key check (a
failure the backend judges retryable, e.g. the credential store failing)
hands its own `apiKey`: the request fails there, and no call is made. A
loaded rig over the same folder (`loadedModelApiRig`) is the next
window's host: it revives what this one saved.
*/
export function modelApiRig(
  directory: string,
  loadExtensionHooks?: () => Promise<readonly ExtensionHookDefinition[]>,
  hasHookShell?: boolean,
  options?: {
    apiKey?: () => Promise<string | undefined>
    /** Configured providers' models (a real providers file), listed with no Meta key. */
    models?: ModelResolver
    /** The session's spend cap (M82); zero (no cap) unless the suite sets one. */
    sessionBudgetUsd?: () => UsdAmount
    /** RLF-PINNED's evaluation override, as the eval driver arms it. */
    constraintPinning?: boolean
  },
): ModelApiRig {
  let ids = 0
  const warnings: string[] = []
  const errors: string[] = []
  const log = {
    trace: () => undefined,
    info: () => undefined,
    warn: (message: string) => {
      warnings.push(message)
    },
    error: (message: string) => {
      errors.push(message)
    },
  }
  const store = createFileSessionStore({
    directory,
    log,
    retentionDays: () => 0,
    now: () => Date.now(),
    sleep: () => Promise.resolve(),
  })
  const client = new ModelApiClient({
    fetch: globalThis.fetch,
    baseUrl: MODEL_API_BASE_URL,
    apiKey: options?.apiKey ?? (() => Promise.resolve(undefined)),
    sleep: () => Promise.resolve(),
    now: () => Date.now(),
    random: () => 0.5,
    log,
  })
  const deps: ModelApiHostDeps = {
    client,
    workspaceRoot: directory,
    platform: process.platform,
    io: createToolIo({
      platform: process.platform,
      listFiles: () => Promise.resolve([]),
      systemRoot:
        hasHookShell === true && process.platform === 'win32'
          ? process.env['SystemRoot']
          : undefined,
      env: () => (hasHookShell === true ? hookShellEnvironment() : {}),
      searchWorkerPath: path.join(directory, 'searchWorker.js'),
      log: () => undefined,
      unsavedFiles: () => [],
    }),
    contextIo: fileContextIo,
    newId: () => `test-session-${String((ids += 1))}`,
    now: () => Date.now(),
    log,
    personalSkillsRoot: undefined,
    personalAgentsRoot: undefined,
    isWorkspaceTrusted: () => true,
    isConfidentialWorkspace: () => false,
    confirmContributorModel: () => Promise.resolve(false),
    describeEnvironment: () => Promise.reject(new Error('the panel rig runs no turn')),
    isPaidFeatureOn: () => false,
    notePaidUse: () => undefined,
    allowsPaidUse: () => Promise.resolve(false),
    isPaidUseRemembered: () => false,
    noteSubagentUsage: () => undefined,
    noteReviewerUsage: () => undefined,
    promptCacheRetention: () => SETTING_DEFAULTS.modelApiPromptCacheRetention,
    sessionBudgetUsd: options?.sessionBudgetUsd ?? (() => Usd.from(0).toAmount()),
    showReplyUsage: () => false,
    memory: undefined,
    getAccountId: () => Promise.resolve(TEST_ACCOUNT_ID),
    hasMetaCredential: () => false,
    store,
    ...(loadExtensionHooks !== undefined && { loadExtensionHooks }),
    ...(options?.models !== undefined && { models: options.models }),
    ...(options?.constraintPinning !== undefined && {
      constraintPinning: () => options.constraintPinning === true,
    }),
  }
  return { host: new ModelApiHost(deps), store, warnings, errors }
}

/**
A window's host as the product's entry builds it (`modelApiEntry.ts`):
constructed, then loaded, so the conversations saved in the folder by an
earlier window are this window's History.
*/
export async function loadedModelApiRig(directory: string): Promise<ModelApiRig> {
  const rig = modelApiRig(directory)
  await rig.host.load()
  return rig
}

/** A saved session really landed: assertions on its file never pass vacuously. */
export async function awaitSaved(rig: ModelApiRig, sessionId: string): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await rig.host.flush()
    if ((await rig.store.load(sessionId)) !== undefined) {
      return
    }
  }
  throw new Error(`session ${sessionId} was never saved; warnings: ${JSON.stringify(rig.warnings)}`)
}

/**
Starts a session, names it and waits for its file: the conversation the
panel suites resume, bookmark and run sequences against.
*/
export async function savedSession(
  rig: ModelApiRig,
  directory: string,
  title: string,
): ReturnType<ModelApiHost['startSession']> {
  const live = await rig.host.startSession({
    workspaceRoot: directory,
    modelId: DEFAULT_MODEL_ID,
    approvalMode: 'promptUnmatched',
  })
  await live.rename(title)
  await awaitSaved(rig, live.sessionId)
  return live
}

export function unused(name: string): (...args: unknown[]) => never {
  return (..._args: unknown[]) => {
    throw new Error(`the panel rig never uses ${name}`)
  }
}

/** History's memory as the editor keeps it, in memory: no archived, damaged or last session. */
export function emptySessionMemory(): SessionMemory {
  return {
    archivedIds: () => [],
    setArchivedIds: () => Promise.resolve(),
    damagedIds: () => [],
    setDamagedIds: () => Promise.resolve(),
    lastSession: () => undefined,
    setLastSession: () => Promise.resolve(),
  }
}

export interface PanelOptions {
  readonly rig: ModelApiRig
  readonly directory: string
  /**
  The suite runs turns (RLF-ACPTURNS): the temp folder counts as known,
  so the running mark publishes (nowhere, with no store). Absent, sends
  refuse at the mark, as before.
  */
  readonly isNamespaceKnown?: boolean
  /** The model the person's picker holds when the panel opens. */
  readonly modelId?: string
  readonly sessions?: SessionMemory
  /** The person's answer to the panel's confirm dialog, when the path asks one. */
  readonly confirmFileAction?: () => Promise<boolean>
  /** This workspace's bookmarks (M88); absent, the controller refuses bookmark messages. */
  readonly bookmarks?: BookmarkPort
  /** The prompt sequence library (M88); absent, the controller refuses sequence messages. */
  readonly sequences?: SequencePort
  /** `/estimate` runs against this engine instead of refusing without one. */
  readonly estimator?: EstimatorRun
  /** The credential-identity generation the estimate reads under, when bound. */
  readonly estimatorGeneration?: () => string
  /**
  The host the panel runs on (RLF-AUTORETRY): a live replay host for the
  Muse Code backend instead of `rig`'s Model API host. A suite that moves
  hosts mid-test (a dead host's replacement) hands a function of its own.
  */
  readonly ensureHost?: () => Promise<AgentHost>
  /** The backend the sign-in gate reports; `modelApi` unless moved. */
  readonly backend?: Exclude<BackendKind, 'external'>
  /** The person's Muse Code resend limit (D228), read live per decision. */
  readonly museCodeMaxRetries?: () => number | undefined
  /** The resend wait's clock (D228); the product's real wait absent. */
  readonly resendSleep?: (ms: number, signal: AbortSignal) => Promise<void>
  /** The resend wait's jitter draw (D228); Math.random absent. */
  readonly resendRandom?: () => number
  /** The catalogue retry's clock (RLF-EMPTYCAT); the product's real wait absent. */
  readonly catalogueRetrySleep?: ConversationDeps['catalogueRetrySleep']
  /** The catalogue retry's jitter draw (RLF-EMPTYCAT); Math.random absent. */
  readonly catalogueRetryRandom?: ConversationDeps['catalogueRetryRandom']
  /** The person's quota-continue opt-in (D252); absent or false shows quota failures at once. */
  readonly museCodeQuotaContinue?: () => boolean
  /** The controller's clock; Date.now absent. A suite pins it to read a recorded instant. */
  readonly now?: () => number
  /** This window's schedule bridge (M115); absent, the controller refuses schedule messages. */
  readonly schedulesBridge?: ConversationDeps['schedulesBridge']
  /** The editor's answer to a host action (M88); absent, the path fails closed. */
  readonly runHostAction?: ConversationDeps['runHostAction']
  /** Told with the live session object when the controller attaches one. */
  readonly onSessionAttached?: ConversationDeps['onSessionAttached']
  /** Captures background attention notices; absent, they are dropped. */
  readonly notifyAttention?: ConversationDeps['notifyAttention']
  /** Optional real ChatSurface to bind instead of the in-memory collector surface. */
  readonly surface?: ChatSurface
  /** Optional auth state message producer for `surfaceReady()` tests. */
  readonly authToMessage?: () => HostToWebviewMessage
  /** Optional git panel-ready callback for `surfaceReady()` tests. */
  readonly postGitState?: (isReady?: boolean) => void
}

export interface PanelRig {
  readonly controller: ConversationController
  readonly posted: HostToWebviewMessage[]
  /** What the controller wrote to the window's log, as the output channel shows it. */
  readonly logged: string[]
  /** Backend errors reported to the sign-in gate (a host that refuses to run). */
  readonly backendErrors: string[]
}

/** The real controller on `rig`'s host, as the editor builds it for one panel. */
export function conversationPanel(options: PanelOptions): PanelRig {
  const posted: HostToWebviewMessage[] = []
  const logged: string[] = []
  const backendErrors: string[] = []
  const record = (message: string) => {
    logged.push(message)
  }
  const baseSurface: ChatSurface = options.surface ?? {
    id: 'conversation-panel-test-surface',
    documentId: 'conversation-panel-test-doc',
    post: () => undefined,
    reveal: () => undefined,
    markUnread: () => undefined,
    setTitle: () => undefined,
    reload: () => undefined,
    takeRestoredSessionId: () => undefined,
    dispose: () => undefined,
  }
  const surface: ChatSurface =
    options.surface === undefined
      ? {
          ...baseSurface,
          post: (message) => {
            posted.push(message)
          },
        }
      : {
          id: baseSurface.id,
          documentId: baseSurface.documentId,
          post: (message) => {
            posted.push(message)
            baseSurface.post(message)
          },
          reveal: () => {
            baseSurface.reveal()
          },
          markUnread: () => {
            baseSurface.markUnread()
          },
          setTitle: (title) => {
            baseSurface.setTitle(title)
          },
          reload: () => {
            baseSurface.reload()
          },
          takeRestoredSessionId: () => baseSurface.takeRestoredSessionId(),
          dispose: () => {
            baseSurface.dispose()
          },
        }
  const backend = options.backend ?? 'modelApi'
  const auth: AuthPort = {
    current: { status: 'signedIn', detail: undefined, backend },
    backend,
    admissionGeneration: 0,
    toMessage: options.authToMessage ?? unused('auth.toMessage'),
    signIn: unused('auth.signIn'),
    installMuseCode: unused('auth.installMuseCode'),
    cancelSignIn: unused('auth.cancelSignIn'),
    signOut: unused('auth.signOut'),
    refresh: unused('auth.refresh'),
    checkAgain: unused('auth.checkAgain'),
    markAuthRequired: unused('auth.markAuthRequired'),
    markBackendError: (detail: string): AuthSnapshot => {
      backendErrors.push(detail)
      return { status: 'signedIn', detail, backend }
    },
  }
  // No path here drives git: every entry fails closed instead of pretending
  // git ran, except the session-changed notification, which the rig has no
  // git panel to observe, and the event feed, which the real port ignores
  // while no generation waits for its reply (conversationGit.ts `onEvent`).
  const git: ConversationGitPort = {
    onEvent: () => undefined,
    sessionChanged: () => undefined,
    postState: options.postGitState ?? unused('git.postState'),
    handleAction: unused('git.handleAction'),
    commit: unused('git.commit'),
    createPullRequest: unused('git.createPullRequest'),
    promptFor: unused('git.promptFor'),
    generationStarting: unused('git.generationStarting'),
    isGenerationCurrent: unused('git.isGenerationCurrent'),
    generationSubmitted: unused('git.generationSubmitted'),
    generationFailed: unused('git.generationFailed'),
    dispose: options.postGitState === undefined ? unused('git.dispose') : () => undefined,
  }
  const mentions: MentionSearch = {
    search: unused('mentions.search'),
    contains: unused('mentions.contains'),
  }
  const files: FileAccess = {
    showOpenDialog: unused('files.showOpenDialog'),
    readFile: unused('files.readFile'),
    canonicalRelativePath: unused('files.canonicalRelativePath'),
    pickMentionFile: unused('files.pickMentionFile'),
    toRelativePath: unused('files.toRelativePath'),
  }
  const editReview: EditReviewActions = {
    openDiff: unused('editReview.openDiff'),
    revert: unused('editReview.revert'),
    describe: unused('editReview.describe'),
    revertHunk: unused('editReview.revertHunk'),
  }
  const review: ReviewTurnFeatures = {
    collect: unused('review.collect'),
    turnText: unused('review.turnText'),
    newMarker: unused('review.newMarker'),
    createHold: unused('review.createHold'),
    playbackText: unused('review.playbackText'),
  }
  const exports: ConversationExports = {
    saveMarkdown: unused('exports.saveMarkdown'),
    saveSessionLog: unused('exports.saveSessionLog'),
    saveJson: unused('exports.saveJson'),
    previewExport: unused('exports.previewExport'),
    localRoots: unused('exports.localRoots'),
  }
  const transferFiles: SessionTransferFiles = {
    pickTransferFile: unused('transferFiles.pickTransferFile'),
    confirmImport: unused('transferFiles.confirmImport'),
  }
  let attachmentIds = 0
  const deps: ConversationDeps = {
    surface,
    auth,
    ensureHost: options.ensureHost ?? (() => Promise.resolve(options.rig.host)),
    workspaceRoot: options.directory,
    modelId: options.modelId ?? DEFAULT_MODEL_ID,
    initialPermissionMode: 'manual',
    hasApprovalUi: false,
    openExternal: unused('openExternal'),
    mentions,
    files,
    isBypassAllowed: () => false,
    isRemoteWindow: false,
    confirmRemoteBypass: unused('confirmRemoteBypass'),
    isConfidentialWorkspace: () => false,
    confirmContributor: unused('confirmContributor'),
    runHostAction: unused('runHostAction'),
    copyText: unused('copyText'),
    insertCode: unused('insertCode'),
    onSandboxUnavailable: () => undefined,
    platform: process.platform,
    // Every opened conversation reads it: the product's own resolution of
    // the setting's default for this folder, as the backend manager makes it.
    shellSandbox: () =>
      resolveShellSandbox({
        mode: SETTING_DEFAULTS.shellSandbox,
        platform: process.platform,
        workspaceRoot: options.directory,
        userProfileDir: process.env['USERPROFILE'],
      }),
    editorContext: () => undefined,
    isAutosaveEnabled: () => true,
    saveAll: unused('saveAll'),
    unsavedFiles: () => [],
    applyCode: unused('applyCode'),
    editReview,
    review,
    openDocument: unused('openDocument'),
    openFile: unused('openFile'),
    readToolImage: unused('readToolImage'),
    ideMcpEndpoint: unused('ideMcpEndpoint'),
    newAttachmentId: () => `test-attachment-${String((attachmentIds += 1))}`,
    sessions: options.sessions ?? emptySessionMemory(),
    ...(options.bookmarks !== undefined && { bookmarks: options.bookmarks }),
    ...(options.sequences !== undefined && { sequences: options.sequences }),
    accountFacts: unused('accountFacts'),
    usageInsights: unused('usageInsights'),
    isRestorable: false,
    dictation: { isAvailable: false, reason: 'the panel rig records nothing' },
    museVoice: () => undefined,
    modelApiSessionBudgetUsd: () => Usd.from(0).toAmount(),
    voiceAccountId: unused('voiceAccountId'),
    ownedVoiceBudgetScope: unused('ownedVoiceBudgetScope'),
    exports,
    transferFiles,
    plans: undefined,
    setPaidFeature: unused('setPaidFeature'),
    isWorkspaceTrusted: () => true,
    isWorktreeHeld: () => false,
    createGit: () => git,
    onForegroundTasksChanged: () => undefined,
    allowsPaidUse: unused('allowsPaidUse'),
    checkpoints: createCheckpointPort({
      store: undefined,
      // The temp folder counts as known only where the suite runs turns;
      // with no store their presence is unpublished, and units stay off.
      // Default false: sends refuse at the running mark, as before.
      isNamespaceKnown: () => options.isNamespaceKnown === true,
      isWorkspaceTrusted: () => true,
      isEnabled: () => true,
      hasGit: () => false,
    }),
    unsavedPaths: () => [],
    confirmFileAction: options.confirmFileAction ?? unused('confirmFileAction'),
    forgetPaidUse: unused('forgetPaidUse'),
    pendingPrompts: new PendingPrompts(),
    bestOfNCoordinator: new BestOfNCoordinator(),
    modelApiAccountId: unused('modelApiAccountId'),
    openBestOfNWorktree: unused('openBestOfNWorktree'),
    noteBestOfNRequest: unused('noteBestOfNRequest'),
    noteBestOfNUsage: unused('noteBestOfNUsage'),
    runGit: unused('runGit'),
    isPaidFeatureOn: () => false,
    notePaidUse: () => undefined,
    buildAttemptHost: unused('buildAttemptHost'),
    realPath: unused('realPath'),
    notifyAttention: options.notifyAttention ?? (() => undefined),
    now: options.now ?? (() => Date.now()),
    log: { trace: record, info: record, warn: record, error: record },
    ...(options.estimator !== undefined && { estimator: options.estimator }),
    ...(options.estimatorGeneration !== undefined && {
      estimatorGeneration: options.estimatorGeneration,
    }),
    ...(options.museCodeMaxRetries !== undefined && {
      museCodeMaxRetries: options.museCodeMaxRetries,
    }),
    ...(options.resendSleep !== undefined && { resendSleep: options.resendSleep }),
    ...(options.resendRandom !== undefined && { resendRandom: options.resendRandom }),
    ...(options.catalogueRetrySleep !== undefined && {
      catalogueRetrySleep: options.catalogueRetrySleep,
    }),
    ...(options.catalogueRetryRandom !== undefined && {
      catalogueRetryRandom: options.catalogueRetryRandom,
    }),
    ...(options.museCodeQuotaContinue !== undefined && {
      museCodeQuotaContinue: options.museCodeQuotaContinue,
    }),
    ...(options.schedulesBridge !== undefined && { schedulesBridge: options.schedulesBridge }),
    ...(options.runHostAction !== undefined && { runHostAction: options.runHostAction }),
    ...(options.onSessionAttached !== undefined && {
      onSessionAttached: options.onSessionAttached,
    }),
  }
  return { controller: new ConversationController(deps), posted, logged, backendErrors }
}

export function panelNotices(
  posted: readonly HostToWebviewMessage[],
): { readonly level: string; readonly text: string }[] {
  return posted
    .filter((message) => message.type === 'notice')
    .map((message) => ({
      level: message.level,
      text: message.text,
    }))
}

/** Every turn end the panel posted, in post order. */
export function turnCompletions(posted: readonly HostToWebviewMessage[]) {
  return posted.flatMap((message) =>
    message.type === 'agentEvent' && message.event.type === 'turnCompleted' ? [message.event] : [],
  )
}

/** Every turn acceptance the panel posted, in post order. */
export function turnAcceptances(posted: readonly HostToWebviewMessage[]) {
  return posted.flatMap((message) => (message.type === 'turnAccepted' ? [message] : []))
}

/**
Waits until the panel has posted `count` collected rows, or fails naming
what arrived: the posted transcript, so a missing row says what the
panel showed instead.
*/
export async function awaitPosts<T>(
  panel: PanelRig,
  collect: (posted: readonly HostToWebviewMessage[]) => readonly T[],
  count: number,
  what: string,
): Promise<readonly T[]> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const found = collect(panel.posted)
    if (found.length >= count) {
      return found
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(
    `only ${String(collect(panel.posted).length)} ${what}, wanted ${String(count)}; posted: ${JSON.stringify(panel.posted).slice(0, 2000)}`,
  )
}

/**
Folds every posted message through the webview reducer; each message
parses, or the suite fails at the unparsable one.
*/
export function shownState(posted: readonly HostToWebviewMessage[]): UiState {
  let state = initialUiState
  for (const raw of posted) {
    const parsed = parseHostToWebviewMessage(raw)
    expect(parsed.ok).toBe(true)
    if (parsed.ok) state = uiReducer(state, { type: 'hostMessage', message: parsed.message, at: 0 })
  }
  return state
}

export type TurnCompleted = Extract<AgentEvent, { type: 'turnCompleted' }>

/** The turn that ended at `index` (0-based) once `count` turns ended. */
export async function endedTurn(
  panel: PanelRig,
  count: number,
  index: number,
): Promise<TurnCompleted> {
  const ended = await awaitPosts(panel, turnCompletions, count, 'turns ended')
  const turn = ended[index]
  if (turn === undefined) throw new Error(`turn ${String(index + 1)} never ended`)
  return turn
}

/**
The transcript the person sees: the optimistic sends first, then every
posted message, each folded through the webview reducer.
*/
export function shownTranscript(
  panel: PanelRig,
  sends: readonly { localId: string; text: string }[],
): UiState['transcript'] {
  let state = initialUiState
  for (const send of sends) {
    state = uiReducer(state, {
      type: 'submitted',
      localId: send.localId,
      text: send.text,
      attachments: [],
      contextLabel: undefined,
    })
  }
  for (const message of panel.posted) {
    state = uiReducer(state, { type: 'hostMessage', message, at: 0 })
  }
  return state.transcript
}
