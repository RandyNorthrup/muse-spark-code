import { PAID_USE_REGISTRY } from './paid'

// Documentation inventory. Availability is explicit until installed-host qualification.
interface DevicesFeature {
  readonly id: string
  readonly titleKey: keyof UiText['devices']
  readonly detailKey: keyof UiText['devices']
  readonly availability: 'unshipped'
}
export const FEATURE_CATALOG: readonly DevicesFeature[] = [
  { id: 'devices.setup', titleKey: 'title', detailKey: 'offHelp', availability: 'unshipped' },
  { id: 'devices.pair', titleKey: 'pair', detailKey: 'pairingHelp', availability: 'unshipped' },
  {
    id: 'devices.invitation',
    titleKey: 'copyInvitation',
    detailKey: 'scan',
    availability: 'unshipped',
  },
  {
    id: 'devices.confirmation',
    titleKey: 'copyConfirmation',
    detailKey: 'compare',
    availability: 'unshipped',
  },
  { id: 'devices.offer', titleKey: 'offer', detailKey: 'grantHelp', availability: 'unshipped' },
  {
    id: 'devices.checks',
    titleKey: 'offerChecks',
    detailKey: 'scopeHelp',
    availability: 'unshipped',
  },
  { id: 'devices.caps', titleKey: 'saveOffer', detailKey: 'capHelp', availability: 'unshipped' },
  {
    id: 'devices.discovery',
    titleKey: 'discovery',
    detailKey: 'discoveryDescription',
    availability: 'unshipped',
  },
  {
    id: 'devices.address',
    titleKey: 'manualAddress',
    detailKey: 'blockedHelp',
    availability: 'unshipped',
  },
  {
    id: 'devices.approval',
    titleKey: 'waitingApproval',
    detailKey: 'localApprovalHelp',
    availability: 'unshipped',
  },
  {
    id: 'devices.makerApproval',
    titleKey: 'makerApprovalTitle',
    detailKey: 'makerApprovalClosed',
    availability: 'unshipped',
  },
  { id: 'devices.costs', titleKey: 'payer', detailKey: 'costOwnership', availability: 'unshipped' },
  {
    id: 'devices.status',
    titleKey: 'lastObservation',
    detailKey: 'observationHelp',
    availability: 'unshipped',
  },
  { id: 'devices.pause', titleKey: 'pause', detailKey: 'capacityHelp', availability: 'unshipped' },
  {
    id: 'devices.resume',
    titleKey: 'resume',
    detailKey: 'unresolvedHelp',
    availability: 'unshipped',
  },
  {
    id: 'devices.route',
    titleKey: 'rolesModels',
    detailKey: 'scopeHelp',
    availability: 'unshipped',
  },
  {
    id: 'devices.results',
    titleKey: 'taskBranch',
    detailKey: 'scopeHelp',
    availability: 'unshipped',
  },
  { id: 'devices.unlink', titleKey: 'unlink', detailKey: 'unlinkHelp', availability: 'unshipped' },
  {
    id: 'devices.hosts',
    titleKey: 'offer',
    detailKey: 'unsupportedHost',
    availability: 'unshipped',
  },
]

// HELPREF: reviewed feature relationships. The generator validates every id
// against the manifest and reuses its translated text and the palette's tips.
import {
  ACCOUNT_REQUEST_CERTIFICATION,
  COMMAND_IDS,
  type SETTING_DEFAULTS,
  PROMPT_COMMAND_IDS,
  UI_TEXT,
  SCHEDULE_EDITOR_DELIVERY_CERTIFICATION,
} from './constants'
import { COMPANION_VOICE_RELEASE } from './companionVoice'
import type { UiText } from './l10n/en'

type PlainReferenceText =
  | { readonly fallbackKey: string; readonly fallback: string }
  | { readonly cli: keyof UiText['referenceCliOptions'] }
  | { readonly ui: { [K in keyof UiText]: UiText[K] extends string ? K : never }[keyof UiText] }
  | { readonly tip: keyof UiText['paletteTips'] }
  | { readonly setting: string }
  | { readonly command: string }

export type ReferenceText =
  | PlainReferenceText
  | {
      readonly conditions: readonly {
        /** Technical selector; the description explains each of its states. */
        readonly when: string
        readonly text: PlainReferenceText
      }[]
    }

// Conditional descriptions must opt into a typed field, never a content heuristic.
// The other-CI paragraph explains the launcher's per-system states (M80 R5):
// the condition names the system dimension the launcher branches on.
const UI_CONDITIONS: Readonly<
  Partial<Record<Extract<PlainReferenceText, { ui: unknown }>['ui'], string>>
> = {
  referenceCiOther: 'system',
  referenceScreenRecording: 'nativeRecorder=absent',
  // Review repairs cover dispatch authority, resolved-file policy and window
  // lifetime; the delivery certification switch still owns availability.
  referenceSchedules: 'scheduleDeliveryCertified=false',
  referenceSchedulesCertified: 'scheduleDeliveryCertified=true',
  referenceRuntimeSchedulesCertified: 'scheduleDeliveryCertified=true',
  referenceSchedulePaidConsentCertified: 'scheduleDeliveryCertified=true',
  referenceSchedulePaidConsent: 'scheduleDeliveryCertified=false',
  referenceRuntimeSchedules: 'scheduleDeliveryCertified=false',
  referenceTeamFiles: 'teamIntegration=incomplete&workerNativeHelper=available',
  referenceVaultPanel: 'vaultBroker=absent',
  referenceNativeAgentsConditions: 'run.subagent_delegation_mode',
  resourceCpuMaxPercentDescription: 'resourceCpuThreshold',
  resourceMemoryMaxPercentDescription: 'resourceMemoryThreshold&memoryHeadroom=available',
  resourceMemoryMinFreeGiBDescription: 'memoryHeadroom=available',
  providerOpenRouterServices: 'provider=openrouter',
  privacyNoRetentionDetail: 'provider=openrouter&privacy=zdr',
  referenceOutputCapMinimum: 'outputMinimum=known',
  referenceSandbox: 'platform=win32&shellSandbox',
  referenceBrowser: 'workspaceTrust',
  referenceBestOfNRequirements: 'bestOfNAdmission',
  referenceMuseCodeSubscriptionSummary: 'useMuseCodeSubscription&paidFeatureConsent',
  referenceSecretPrompt: 'secretDetected',
  referenceTabMenu: 'copilotYield',
  referenceTeamConfiguration:
    'teamWorkerBinding=engine|teamConfigurationBinding=captured|teamPreview=paid',
  referenceConversationActions: 'turnState',
  referencePermissionLimits: 'backend&permissionMode&autoReviewer',
  museCodeReviewerNotice: 'permissionMode=auto&museCodeAutoReviewer=true',
  gitCommitItemDetail: 'userRequestedMessage',
  referenceDictation: 'platform&localWindow',
  referenceVoice: 'backend&localWindow&voiceAdmission',
  referenceBundled: 'backend',
  mcpRestartDetail: 'turnState',
}
const NLS_CONDITIONS: Readonly<Partial<Record<string, string>>> = {
  'config.reports.network.enumDescriptions.whenSignedIn': 'reportsNetwork&githubSignIn',
  'config.backend.enumDescriptions.auto': 'backendAvailability',
  'config.resourceRelocate.enumDescriptions.paired': 'resourceRelocation=noRoute',
  'config.resourceRelocate.enumDescriptions.ask': 'resourceRelocation=noRoute',
  'config.resourceRelocate.enumDescriptions.off': 'resourceRelocation=off',
  'config.browserCheckRuntime.enumDescriptions.download': 'browserRuntimeAcquisition',
  'config.tabMultiline.enumDescriptions.auto': 'multilineMode',
  'config.tabTrigger.enumDescriptions.onInvoke': 'tabTrigger',
  'config.judge.engine.enumDescriptions.auto': 'judgeEngine',
}
const SETTING_CONDITIONS: Readonly<
  Partial<
    Record<
      | keyof typeof SETTING_DEFAULTS
      | 'resourceCpuMaxPercent'
      | 'resourceMemoryMaxPercent'
      | 'resourceMemoryMinFreeGiB'
      | 'resourceGpuMaxPercent'
      | 'resourceDiskBusyMaxPercent'
      | 'resourceDiskMinFreeGiB'
      | 'resourceRelocate',
      string
    >
  >
> = {
  'reports.network': 'reportsNetwork&githubSignIn',
  preferredLocation: 'activeConversation',
  archiveInactiveSessions: 'sessionIdle',
  cleanupPeriodDays: 'sessionList',
  sandboxNetwork: 'shellSandbox',
  browserCheckExtraHosts: 'browserNetworkAdmission',
  notifyOnBackgroundTurn: 'turnState&windowFocus',
  // The provider wizard edits this numeric setting, preserving exact USD
  // through a validated decimal-to-number boundary.
  modelApiSessionBudgetUsd: 'sessionBudget',

  modelApiObservationPacking: 'conversationStart',
  modelApiMaxToolOutputBytes: 'conversationStart',
  modelApiMcpDeferTokens: 'conversationStart',
  modelApiMcpAlwaysLoad: 'conversationStart',
  modelApiAutoCompaction: 'conversationStart&modelPricing',
  modelApiAutoCompactThresholdTokens: 'immediate',
  modelApiAutoCompactTailTokens: 'immediate',
  modelApiStrictTools: 'conversationStart&tools.strict',
  modelApiParallelReads: 'conversationStart',
  webSearchMaxPerRequest: 'conversationStart&hosted.webSearch',
  hooksMaxStopContinuations: 'hooks',
  hooksMaxRunningCommands: 'hooks',
  subagentMaxConcurrent: 'sessionBoard&subagents',
  pluginHookTimeoutSeconds: 'hooks',
  pluginChildMaxMemoryMiB: 'hooks',
  pluginAnswerMaxBytes: 'hooks',
  pluginMaxFailures: 'hooks',
  showWhatsNewOnUpdate: 'releaseHighlights',
  schedules: 'scheduleDeliveryCertified=true',
  scheduleDefaultDelivery: 'scheduleDeliveryCertified=true',
  scheduleAgentCreation: 'scheduleDeliveryCertified=true',
  schedulePauseAfterFailures: 'scheduleDeliveryCertified=true',
  modelApiPermissionProfile: 'permissionProfile',
  tabLanguages: 'language',
  tabMultiline: 'multilineMode',
  tabTrigger: 'tabTrigger',
  'shell.passEnvironmentVariables': 'backend=modelApi&shellOrigin=interactive',
  resourceCpuMaxPercent: 'resourceThreshold',
  resourceMemoryMaxPercent: 'resourceThreshold&memoryHeadroom=available',
  resourceMemoryMinFreeGiB: 'memoryHeadroom=available',
  resourceGpuMaxPercent: 'resourceThreshold',
  resourceDiskBusyMaxPercent: 'resourceThreshold',
  resourceDiskMinFreeGiB: 'resourceDiskThreshold',
  resourceRelocate: 'resourceRelocation',
  modelApiVoice: 'voiceAdmission',
  bundledSkills: 'backend&skillInstallation',
  // M109: the fence description names the off state (workers stay fenced),
  // and the screen-lock description the reported-lock state.
  'vault.agentFence': 'shellOrigin=interactive&agentFence',
  'vault.lockOnScreenLock': 'screenLock',
}

/** The generator uses these explicit selectors on every description surface. */
export function referenceDescription(text: ReferenceText): ReferenceText {
  if ('conditions' in text) return text
  const settingConditions: Readonly<Partial<Record<string, string>>> = SETTING_CONDITIONS
  let when: string | undefined
  if ('ui' in text) when = UI_CONDITIONS[text.ui]
  else if ('fallbackKey' in text) when = NLS_CONDITIONS[text.fallbackKey]
  else if ('setting' in text) when = settingConditions[text.setting]
  else if ('cli' in text) {
    switch (text.cli) {
      case 'cpu-max':
      case 'memory-max': {
        when = 'resourceThreshold'
        break
      }
      case 'fail-on-denial': {
        when = 'permission=denied'
        break
      }
      case 'auto-compaction':
      case 'no-auto-compaction': {
        when = 'autoCompactionEvaluation'
        break
      }
      case 'private-ok': {
        when = 'privateNetwork'
        break
      }
      default: {
        when = undefined
      }
    }
  }
  return when === undefined ? text : { conditions: [{ when, text }] }
}

interface Feature {
  readonly id: string
  readonly name: ReferenceText
  readonly summary: ReferenceText
  readonly description: ReferenceText
  readonly commands: readonly string[]
  /** Runtime command discriminators documented by this feature. */
  readonly cliRoutes?: readonly string[] | undefined
  readonly settings: readonly string[]
  readonly docs: string
  readonly editors: readonly ('vscode' | 'acp')[]
  readonly backends: readonly ('museCode' | 'modelApi')[]
  readonly paid: boolean
  readonly surfaces: readonly string[]
  readonly details: readonly ReferenceText[]
  readonly facts: Readonly<Record<string, unknown>>
}

type CommandKey = keyof typeof COMMAND_IDS
interface CommandReference {
  readonly description: ReferenceText
  /** No spending, destructive change, or dependence on a chat/editor selection. */
  readonly canRun: boolean
}

export const COMMAND_REFERENCE: Readonly<Record<CommandKey, CommandReference>> = {
  openUsagePage: { description: { ui: 'paletteUsagePage' }, canRun: true },
  // M107 U–C1/W: Show opens the chat's chip popover; Resume changes the governor, so no Run.
  showResources: { description: { command: COMMAND_IDS.showResources }, canRun: true },
  resumeResources: { description: { command: COMMAND_IDS.resumeResources }, canRun: false },
  legalScan: { description: { ui: 'legalScanItemDetail' }, canRun: false },
  connectChatGpt: { description: { ui: 'startWithOwnModelDetail' }, canRun: false },
  connectCopilot: { description: { ui: 'startWithOwnModelDetail' }, canRun: false },
  connectGrok: { description: { ui: 'startWithOwnModelDetail' }, canRun: false },
  openInSidebar: { description: { ui: 'referenceSidebar' }, canRun: true },
  openInNewTab: { description: { ui: 'referenceNewTab' }, canRun: true },
  focusInput: { description: { ui: 'referenceFocus' }, canRun: false },
  openTasks: { description: { ui: 'referenceTasks' }, canRun: false },
  openDevices: { description: { ui: 'referenceDevices' }, canRun: true },
  openPhoneCompanion: { description: { ui: 'referencePhoneCompanion' }, canRun: true },
  enableHardware: { description: { command: COMMAND_IDS.enableHardware }, canRun: false },
  disableHardware: {
    description: { command: COMMAND_IDS.disableHardware },
    canRun: true,
  },
  addMachine: { description: { command: COMMAND_IDS.addMachine }, canRun: false },
  removeMachine: { description: { command: COMMAND_IDS.removeMachine }, canRun: false },
  stopMachine: { description: { command: COMMAND_IDS.stopMachine }, canRun: true },
  openDeviceLog: { description: { command: COMMAND_IDS.openDeviceLog }, canRun: true },
  insertMentionReference: { description: { tip: 'mentionFile' }, canRun: false },
  toggleFocusView: { description: { tip: 'focusView' }, canRun: false },
  toggleThinking: { description: { ui: 'referenceThinking' }, canRun: false },
  setUpSandbox: { description: { ui: 'referenceSandbox' }, canRun: false },
  setUpLocalJudge: { description: { ui: 'referenceJudgeSetup' }, canRun: false },
  showLogs: { description: { tip: 'log' }, canRun: true },
  diagnostics: { description: { ui: 'referenceDiagnostics' }, canRun: true },
  reportProblem: { description: { ui: 'referenceReport' }, canRun: true },
  showReport: { description: { ui: 'reportSlashDescription' }, canRun: true },
  estimate: { description: { ui: 'referenceEstimate' }, canRun: true },
  newConversation: { description: { tip: 'clear' }, canRun: false },
  signOut: { description: { tip: 'signOut' }, canRun: false },
  openInTerminal: { description: { ui: 'referenceTerminal' }, canRun: false },
  createRulesFile: { description: { ui: 'referenceRules' }, canRun: false },
  openWalkthrough: { description: { ui: 'referenceWalkthrough' }, canRun: true },
  manageSkills: { description: { tip: 'manageSkills' }, canRun: false },
  importSkills: { description: { tip: 'importSkills' }, canRun: false },
  importFromAgents: { description: { ui: 'agentImportDetailEvery' }, canRun: false },
  exportConversation: { description: { tip: 'export' }, canRun: false },
  importSession: { description: { tip: 'importSession' }, canRun: false },
  openShareFile: { description: { tip: 'openShare' }, canRun: false },
  mcpServers: { description: { ui: 'referenceMcp' }, canRun: false },
  hooks: { description: { tip: 'hooks' }, canRun: false },
  runSetupHooks: { description: { ui: 'referenceSetup' }, canRun: false },
  runHook: { description: { tip: 'hookRun' }, canRun: false },
  retryPluginHooks: { description: { ui: 'referenceRetry' }, canRun: false },
  memory: { description: { tip: 'memory' }, canRun: false },
  newWorktree: { description: { tip: 'newWorktree' }, canRun: false },
  removeWorktree: { description: { tip: 'removeWorktree' }, canRun: false },
  moveToBackground: { description: { ui: 'moveToBackgroundTitle' }, canRun: false },
  stopBackgroundTasks: { description: { ui: 'stopAllTasksTitle' }, canRun: false },
  restartMuseCode: { description: { ui: 'mcpRestartDetail' }, canRun: false },
  installBundledSkills: { description: { ui: 'referenceInstallSkills' }, canRun: false },
  removeBundledSkills: { description: { ui: 'referenceRemoveSkills' }, canRun: false },
  downloadBrowserCheckRuntime: { description: { ui: 'referenceBrowserDownload' }, canRun: false },
  showWhatsNew: { description: { tip: 'whatsNew' }, canRun: true },
  tabTurnOn: { description: { ui: 'referenceTabOn' }, canRun: false },
  tabTurnOff: { description: { ui: 'referenceTabOff' }, canRun: false },
  tabSnooze: { description: { ui: 'referenceTabSnooze' }, canRun: false },
  tabMenu: { description: { ui: 'referenceTabMenu' }, canRun: false },
  tabLanguages: { description: { ui: 'referenceTabLanguages' }, canRun: false },
  openPullRequestInConversation: { description: { ui: 'gitCheckoutItemDetail' }, canRun: false },
  startWithOwnModel: { description: { command: COMMAND_IDS.startWithOwnModel }, canRun: false },
  modelsAndAgents: { description: { command: COMMAND_IDS.modelsAndAgents }, canRun: true },
  addModelProvider: { description: { command: COMMAND_IDS.addModelProvider }, canRun: false },
  savePrompt: { description: { ui: 'promptSecretsNote' }, canRun: false },
  useSavedPrompt: { description: { ui: 'promptRun' }, canRun: false },
  promptLibrary: { description: { ui: 'promptLibrary' }, canRun: true },
  copyToMyPrompts: { description: { ui: 'promptScopeUser' }, canRun: false },
  sharePrompt: { description: { ui: 'shareReviewPrivacy' }, canRun: false },
  shareChat: { description: { ui: 'shareReviewPrivacy' }, canRun: false },
  openHelp: { description: { ui: 'referenceIntro' }, canRun: true },
  developerOptions: {
    description: { command: COMMAND_IDS.developerOptions },
    canRun: true,
  },
  attachScreenRecording: { description: { ui: 'referenceScreenRecording' }, canRun: false },
  attachLatestScreenRecording: { description: { ui: 'referenceLatestRecording' }, canRun: false },
  deleteUploadedFiles: { description: { ui: 'referenceUploadedFiles' }, canRun: false },
  nextOpenQuestion: { description: { ui: 'questionNextOpen' }, canRun: false },
  previousOpenQuestion: { description: { ui: 'questionPreviousOpen' }, canRun: false },
  schedulePrompt: {
    description: { tip: 'schedulePrompt' },
    get canRun() {
      return SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady
    },
  },
  showSchedules: {
    description: { tip: 'schedule' },
    get canRun() {
      return SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady
    },
  },
  showScheduleTimeline: {
    description: { tip: 'scheduleTimeline' },
    get canRun() {
      return SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady
    },
  },
  // Import completions reconcile changes on failure too; Lock cancels sent imports.
  // Reset detects impossible public framing/anchor state, needs a terminal, and retires the exact anchor.
  vault: { description: { ui: 'referenceVaultPanel' }, canRun: true },
  lockVault: { description: { ui: 'referenceVaultLock' }, canRun: true },
  vaultUndoRetired: { description: { ui: 'referenceVaultUndoRetired' }, canRun: true },
}

function feature(
  id: string,
  name: ReferenceText,
  summary: ReferenceText,
  commands: readonly CommandKey[],
  settings: readonly string[],
  docs: string,
  backends: Feature['backends'] = ['museCode', 'modelApi'],
  isPaid = false,
  editors: Feature['editors'] = ['vscode'],
): Feature {
  return {
    id,
    name,
    summary,
    description: summary,
    commands: commands.map((key) => COMMAND_IDS[key]),
    settings: settings.map((key) => `museSpark.${key}`),
    docs: `https://github.com/RandyNorthrup/muse-spark-code#${docs}`,
    backends,
    paid: isPaid,
    surfaces: editors.flatMap((editor) => backends.map((backend) => `${editor}:${backend}`)),
    details:
      id === 'judge' || id === 'judge-subscription'
        ? [
            { ui: 'judgeStatusBoth' },
            { ui: 'judgeAutoNoEvidence' },
            { ui: 'paidConfirmJudgeEmbedding' },
          ]
        : [],
    facts: {},
    editors,
  }
}

// CX1R3: retained for coverage validation, omitted from published Help.
// Accounts left the list with CM108ACC: the terminal and ACP serve them.
// Argument previews left it with C-M106-2: the panel and ACP render them on
// a model whose record verifies streamed arguments.
export const REFERENCE_IN_PROGRESS_FEATURES: readonly string[] = [
  'team-workers',
  'vault',
  'estimator',
  'toolchains',
]

export function featureCatalog(): readonly Feature[] {
  return [
    {
      ...feature(
        'resources',
        { ui: 'resourceTitle' },
        { ui: 'referenceResources' },
        ['showResources', 'resumeResources'],
        [
          'resourceGovernor',
          'resourceCpuMaxPercent',
          'resourceMemoryMaxPercent',
          'resourceMemoryMinFreeGiB',
          'resourceGpuMaxPercent',
          'resourceDiskBusyMaxPercent',
          'resourceDiskMinFreeGiB',
          'resourceRelocate',
        ],
        'keeping-your-machine-responsive',
        undefined,
        false,
        ['vscode', 'acp'],
      ),
      details: [{ ui: 'resourceRelocateAskDescription' }, { ui: 'resourceRelocateOffDescription' }],
    } satisfies Feature,
    feature(
      'agent-outcomes',
      { ui: 'agentReceipt' },
      { ui: 'referenceAgentOutcomes' },
      [],
      [],
      'agent-outcomes',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    // MODELSPLIT4: section transitions preserve the visible document; reload
    // restores its measured box. Lazy price/usage rows announce loading.
    feature(
      'providers',
      // M95: configured clients preserve local refusals; ACP auth lists sign-ins only.
      { ui: 'modelsPanelTitle' },
      { ui: 'startWithOwnModelDetail' },
      [
        'startWithOwnModel',
        'modelsAndAgents',
        'addModelProvider',
        'connectChatGpt',
        'connectCopilot',
        'connectGrok',
      ],
      // OpenRouter Connect is composed with the pinned exchange transport;
      // local callbacks need no paste and remote/ACP terminal flows paste an
      // authorization code. Cancellation reaches both exchange and usage transport;
      // both usage surfaces discard missing/changed/failed key observations.
      // Panel usage reads only on open, Save and Refresh, sharing pending reads.
      // Terminal replacement asks first and preserves the previous credential on
      // cancellation; exact usage decimals and discarded-key removal notices are shared.
      // Saved custom limits persist directly from Edit without a new test
      // while the connection is unchanged; pre-write failures retain the draft.
      // Edit and Change key share a full saved snapshot; unchanged routing,
      // limits, consent and the default survive. Save admits one operation
      // per draft, compares edited fields inside the stored mutation and offers
      // Reload on conflicts. Untouched fields and rotated/removed keys survive
      // consent waits; only an entered key replaces a stored credential.
      // Save validates first, then writes provider/key/default/limit/composer in
      // order. Completed writes stay on failure; localized outcomes name saved,
      // failed and skipped steps. Every outcome refreshes without losing earlier
      // information. Budget-only partial drafts retry on a fresh baseline; other
      // partial or stale forms reopen. A key bound to an old origin shows missing.
      // Re-entry compares even origin-refused credential records; only concurrent
      // changes conflict. Confirmed limit retries retain all completed receipts.
      // Simultaneous cross-window saves remain last-writer-wins until LOCKLIB.
      // Earlier steps remain navigable while final Save validates limits.
      // ChatGPT sign-in reuses the account's saved registration (its issued
      // client survives sign-out); "Use a Different ChatGPT Account" (the
      // panel, the ACP sign-in method, `providers add chatgpt --new-account`)
      // registers another account instead.
      ['suggestedProvider', 'modelApiSessionBudgetUsd', 'grokClientId'],
      'backends',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'editor-chat',
      // Native Muse and BYO rows share recorded price confirmation and M102 accounting.
      { ui: 'editorChatTitle' },
      { ui: 'referenceEditorChat' },
      ['modelsAndAgents'],
      ['editorChatModels'],
      'editor-chat',
      ['museCode', 'modelApi'],
      true,
      ['vscode'],
    ),
    feature(
      'reports',
      { ui: 'reportShowCommand' },
      { ui: 'reportSlashDescription' },
      ['showReport'],
      [
        'reports.network',
        'reports.keepHistory',
        'reports.planMaxBytes',
        'reports.agentSources',
        'usageHistory',
        'usageHistoryDays',
      ],
      'report',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'prompt-library',
      { ui: 'promptLibrary' },
      { ui: 'referencePromptMenu' },
      ['savePrompt', 'useSavedPrompt', 'promptLibrary', 'copyToMyPrompts'],
      ['syncPromptsAndBookmarks'],
      'sharing',
      undefined,
      false,
      ['vscode', 'acp'],
    ),
    // M121: exact costs and period changes; unproved historical months are
    // withheld with a translated notice in editor and portable usage views.
    // M102 recovery: trace and journal failures are disclosed independently;
    // trace snapshots retain every file and byte without an app-owned ceiling.
    feature(
      'usage',
      { ui: 'usagePageTitle' },
      { ui: 'paletteUsagePage' },
      ['openUsagePage'],
      ['usageHistory', 'usageHistoryDays'],
      'usage-and-cost',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    // PROVSPEND: what the provider itself reports was spent, next to our
    // estimate. Display and reconciliation only; never feeds a cap.
    feature(
      'provider-spend',
      { ui: 'referenceProvidersUsage' },
      { ui: 'referenceProvidersUsage' },
      [],
      [],
      'usage-and-cost',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'uploads',
      { ui: 'uploadsName' },
      { ui: 'referenceUploadedFiles' },
      ['deleteUploadedFiles'],
      ['mediaUploadExpiryDays'],
      'the-panel',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'team-configuration',
      { ui: 'teamRolesTitle' },
      { ui: 'referenceTeamConfiguration' },
      ['modelsAndAgents'],
      ['teamExternalAgents'],
      'team-configuration',
      ['modelApi', 'museCode'],
    ),
    feature(
      'refusal-fallback',
      { setting: 'refusalFallback' },
      { setting: 'refusalFallback' },
      [],
      ['refusalFallback'],
      'team-configuration',
      ['modelApi', 'museCode'],
    ),
    feature(
      'team-workers',
      { ui: 'paidTeamWorkersName' },
      { ui: 'referenceTeamFiles' },
      [],
      ['modelApiTeamWorkers'],
      'the-panel',
      ['modelApi'],
      true,
    ),
    feature(
      'legal',
      { ui: 'legalScanTitle' },
      { ui: 'legalScanReceiptHelp' },
      ['legalScan'],
      ['legalHeaderPolicy', 'legalRegistryLookups'],
      // Exact slots admit measured benign notice forms, reject restrictions and follow shipped material.
      'legal-scan-m97',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'legal-explanation',
      { ui: 'paidLegalExplanationName' },
      { ui: 'legalExplainConfirm' },
      [],
      ['legalExplanation'],
      'legal-scan-m97',
      ['museCode', 'modelApi'],
      true,
    ),
    feature(
      'compaction',
      { ui: 'compactItem' },
      { ui: 'referenceManualCompaction' },
      [],
      [],
      'observation-packing-model-api',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'tool-result-bound',
      { setting: 'modelApiMaxToolOutputBytes' },
      { setting: 'modelApiMaxToolOutputBytes' },
      [],
      ['modelApiMaxToolOutputBytes'],
      'limits',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'chat-sharing',
      { ui: 'shareChat' },
      { ui: 'shareReviewPrivacy' },
      ['shareChat', 'sharePrompt'],
      [],
      'sharing',
      undefined,
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'best-of-n',
      { ui: 'bestOfNTitle' },
      { ui: 'referenceBestOfN' },
      [],
      ['modelApiBestOfN'],
      'session-board-and-best-of-n',
      ['modelApi'],
      true,
      // The shared comparison and take notice report each attempt's usage;
      // ACP/native best-of-N bindings remain C-M77-3 work, not a catalog claim.
      ['vscode'],
    ),
    feature(
      'auto-subscription',
      { ui: 'permissionModeItem' },
      { ui: 'museCodeReviewerNotice' },
      [],
      ['museCodeAutoReviewer'],
      'permission-modes',
      ['museCode'],
    ),
    feature(
      'native-agents',
      { ui: 'agentsCommand' },
      { ui: 'referenceNativeAgents' },
      [],
      [],
      'the-panel',
      ['museCode'],
    ),
    feature(
      'native-search-cron',
      { ui: 'paidWebSearchName' },
      { ui: 'referenceNativeSearch' },
      [],
      [],
      'paid-features',
      ['museCode'],
    ),
    {
      ...feature(
        'attachments',
        { ui: 'attachmentsLabel' },
        { ui: 'referenceAttachments' },
        ['attachScreenRecording', 'attachLatestScreenRecording', 'deleteUploadedFiles'],
        [
          'mediaMaxUploadMiB',
          'mediaUploadExpiryDays',
          'screenRecordingMaxSeconds',
          'mediaAudioAction',
          'mediaConverterPath',
        ],
        'the-panel',
      ),
      details: [{ setting: 'mediaAudioAction' }],
    },
    feature(
      'strict-tools',
      { setting: 'modelApiStrictTools' },
      { setting: 'modelApiStrictTools' },
      [],
      ['modelApiStrictTools'],
      'agent-loop-guarantees',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'parallel-reads',
      { setting: 'modelApiParallelReads' },
      { setting: 'modelApiParallelReads' },
      [],
      ['modelApiParallelReads'],
      'agent-loop-guarantees',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'retry-limits',
      { setting: 'modelApiMaxRetries' },
      { setting: 'modelApiMaxRetries' },
      [],
      ['modelApiMaxRetries', 'museCodeMaxRetries', 'museCodeQuotaContinue'],
      'agent-loop-guarantees',
      ['museCode', 'modelApi'],
      false,
      ['vscode'],
    ),
    {
      ...feature(
        'auto-compaction',
        { ui: 'autoCompactionName' },
        { setting: 'modelApiAutoCompaction' },
        [],
        [
          'modelApiAutoCompaction',
          'modelApiAutoCompactThresholdTokens',
          'modelApiAutoCompactTailTokens',
        ],
        'agent-loop-guarantees',
        ['modelApi'],
        true,
        ['vscode', 'acp'],
      ),
      details: [
        { setting: 'modelApiAutoCompaction' },
        { setting: 'modelApiAutoCompactThresholdTokens' },
        { setting: 'modelApiAutoCompactTailTokens' },
      ],
    },
    feature(
      'pinned-constraints',
      { ui: 'pinnedConstraintsName' },
      { ui: 'referencePinnedConstraints' },
      [],
      [],
      'agent-loop-guarantees',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'argument-preview',
      { ui: 'toolArgumentPreviewLabel' },
      { ui: 'toolArgumentPreviewDescription' },
      [],
      [],
      'agent-loop-guarantees',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'cut-short-tools',
      { ui: 'incompleteToolCallsNotRun' },
      { ui: 'incompleteToolCallsNotRun' },
      [],
      [],
      'agent-loop-guarantees',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'structured-side-calls',
      { ui: 'structuredOutputRepair' },
      { ui: 'structuredOutputFallback' },
      [],
      [],
      'agent-loop-guarantees',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'headless-teams',
      { ui: 'paidTeamWorkersName' },
      { cli: 'team' },
      [],
      [],
      'headless-runs',
      ['modelApi'],
      true,
      ['acp'],
    ),
    feature(
      'output-schema',
      { cli: 'output-schema' },
      { cli: 'output-schema' },
      [],
      [],
      'headless-runs',
      // JSON progress uses stderr; stopped runs retain redacted incomplete answers.
      // M80/M95: one atomic spend admission; estimates include a margin and each ambiguous attempt retains its reservation.
      ['modelApi'],
      false,
      ['acp'],
    ),
    feature(
      'fast-tier',
      { cli: 'fast' },
      { cli: 'fast' },
      [],
      [],
      'headless-runs',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'service-status',
      { ui: 'modelApiStatusLabel' },
      { ui: 'modelApiStatusOpen' },
      [],
      [],
      'agent-loop-guarantees',
      ['modelApi'],
    ),
    feature(
      'native-feedback',
      { ui: 'feedbackTitle' },
      { ui: 'feedbackPrivacy' },
      [],
      [],
      'agent-loop-guarantees',
      ['museCode'],
    ),
    feature(
      'native-deletion',
      { ui: 'memoryDeleteAction' },
      { ui: 'historyLabel' },
      [],
      [],
      'agent-loop-guarantees',
      ['museCode'],
    ),
    // The effort item serves the VS Code panel and the ACP agent; the
    // selected provider summary's known effort levels apply in both.
    feature(
      'effort',
      { ui: 'effortItem' },
      { tip: 'effort' },
      [],
      [],
      'the-panel',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'custom-agents',
      { ui: 'agentsCommand' },
      { ui: 'referenceCustomAgents' },
      [],
      [],
      'the-panel',
      ['modelApi'],
    ),
    // M87 MENUFAN: shared row/selection bursts follow visible element anchors;
    // inside pointer/selected borders keep neighbouring focus rings clear.
    feature(
      'conversation-actions',
      { ui: 'transcriptLabel' },
      { ui: 'referenceConversationActions' },
      [],
      [],
      'the-panel',
    ),
    feature('code-output', { ui: 'copyCode' }, { ui: 'referenceCodeOutput' }, [], [], 'the-panel'),
    // ACP queued late answers retire only at model start (request admission on Model API).
    feature(
      'questions',
      { ui: 'questionSubmit' },
      { ui: 'referenceQuestionsDeferral' },
      ['nextOpenQuestion', 'previousOpenQuestion'],
      ['questions.deferAfterSeconds'],
      'questions',
      undefined,
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'mcp-elicitation',
      { ui: 'referenceElicitationTitle' },
      { ui: 'referenceElicitation' },
      [],
      [],
      'the-panel',
      ['modelApi'],
    ),
    feature(
      // ACPDOG: negotiated notices, journal accounting metadata and typed workspace refusals.
      'acp',
      { ui: 'helpReferenceTitle' },
      { ui: 'referenceAcp' },
      [],
      [],
      'help-and-reference',
      undefined,
      false,
      ['acp'],
    ),
    // The linked guide owns the per-system contract: Azure's measured bootstrap,
    // 10-minute setup reserve/45-minute job and the reserved alias namespaces.
    feature(
      'ci-other-systems',
      { ui: 'referenceCiOtherTitle' },
      { ui: 'referenceCiOther' },
      [],
      [],
      'other-ci-systems',
      ['modelApi'],
      false,
      ['acp'],
    ),
    feature(
      'web-fetch',
      { ui: 'referenceWebFetchTitle' },
      { ui: 'referenceWebFetchDetail' },
      [],
      [],
      'web-fetch',
    ),
    feature(
      'makers',
      { ui: 'makerTitle' },
      { ui: 'referenceMakers' },
      [
        'enableHardware',
        'disableHardware',
        'addMachine',
        'removeMachine',
        'stopMachine',
        'openDeviceLog',
      ],
      ['serialPythonPath'],
      'makers',
      undefined,
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'code-intelligence',
      { ui: 'referenceCodeIntelTitle' },
      { ui: 'referenceCodeIntelDetail' },
      [],
      [],
      'code-intelligence',
      undefined,
      false,
      ['vscode'],
    ),
    feature('shell', { ui: 'composerShellMode' }, { ui: 'referenceShellDetail' }, [], [], 'tasks'),
    feature(
      'session-board',
      { ui: 'boardTitle' },
      { ui: 'referenceBoardDetail' },
      [],
      [],
      'session-board-and-best-of-n',
      undefined,
      false,
      ['vscode'],
    ),
    feature(
      'edit-review',
      { ui: 'reviewChangesItem' },
      { ui: 'reviewChangesDetail' },
      [],
      [],
      'review',
      undefined,
      false,
      ['vscode'],
    ),
    feature(
      'free-dictation',
      { ui: 'dictationLabel' },
      { ui: 'referenceDictation' },
      [],
      ['linuxDictationModel'],
      'voice-dictation',
      undefined,
      false,
      ['vscode'],
    ),
    ...(COMPANION_VOICE_RELEASE.isReady
      ? [
          feature(
            'companion-dictation',
            { ui: 'companionVoiceTitle' },
            { ui: 'companionVoiceReference' },
            [],
            [],
            'voice-dictation',
            undefined,
            false,
            ['acp'],
          ),
        ]
      : []),
    feature(
      'chat',
      { ui: 'transcriptLabel' },
      { ui: 'referenceNewTab' },
      [
        'openInSidebar',
        'openInNewTab',
        'focusInput',
        'newConversation',
        'insertMentionReference',
        'toggleFocusView',
        'toggleThinking',
      ],
      [
        'preferredLocation',
        'autosave',
        'attachOpenFile',
        'useCtrlEnterToSend',
        'hideOnboarding',
        'focusView',
        'enableNewConversationShortcut',
      ],
      'the-panel',
      undefined,
      false,
      ['vscode'],
    ),
    feature(
      'account',
      { ui: 'groupAccount' },
      { tip: 'accountUsage' },
      ['signOut', 'restartMuseCode', 'openInTerminal'],
      [
        'backend',
        'museBinaryPath',
        'environmentVariables',
        'modelApiReplyUsage',
        'modelApiSessionBudgetUsd',
        'confidentialWorkspace',
      ],
      'get-started',
    ),
    feature(
      'muse-code-subscription',
      { ui: 'referenceMuseCodeSubscriptionName' },
      { ui: 'referenceMuseCodeSubscriptionSummary' },
      [],
      [
        'useMuseCodeSubscription',
        'modelApiWebSearch',
        'modelApiSubagents',
        'modelApiAutoReviewer',
        'modelApiBestOfN',
        'modelApiHookModels',
        'judge.engine',
      ],
      'muse-code-subscription',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    {
      ...feature(
        'accounts',
        { ui: 'referenceAccountsTitle' },
        { ui: 'referenceAccounts' },
        ['developerOptions'],
        // RLF-M108 publishes the several-accounts setting: it is read,
        // enforced and switched from the Accounts page. Swap and parallel
        // stay compatibility-only and the shared daily budget is not an
        // accounts setting in Help.
        ['accountSwap', 'accountParallel', 'accounts.severalOnThisDevice'],
        'several-accounts-per-provider',
        ['modelApi'],
        false,
        // CM108ACC: the terminal and ACP sessions serve accounts; the
        // editor's Accounts page mounts only once C-M108-2 certifies.
        ACCOUNT_REQUEST_CERTIFICATION.isComplete ? ['vscode', 'acp'] : ['acp'],
      ),
      details: (ACCOUNT_REQUEST_CERTIFICATION.isComplete
        ? [{ ui: 'referenceDeveloper' }, { ui: 'referenceAccountRequests' }]
        : [{ ui: 'referenceDeveloper' }]) satisfies readonly ReferenceText[],
    },
    feature(
      'permissions',
      { ui: 'permissionModeItem' },
      { tip: 'permissionMode' },
      ['setUpSandbox'],
      [
        'initialPermissionMode',
        'allowDangerouslySkipPermissions',
        'shellSandbox',
        'sandboxNetwork',
        'shell.passEnvironmentVariables',
      ],
      'permission-modes',
    ),
    feature(
      'history',
      { ui: 'resumeItem' },
      { tip: 'resume' },
      [],
      ['archiveInactiveSessions', 'cleanupPeriodDays'],
      'the-panel',
    ),
    feature(
      'bookmarks',
      { ui: 'bookmarkAdd' },
      { ui: 'referenceBookmarks' },
      [],
      ['syncPromptsAndBookmarks'],
      'bookmarks',
    ),
    feature(
      'prompt-sequences',
      { ui: 'sequenceLibrary' },
      { ui: 'referenceSequences' },
      [],
      [],
      'prompt-sequences',
    ),
    feature(
      'windows-paths',
      { ui: 'referenceWindowsPaths' },
      { ui: 'referenceWindowsPathsDetail' },
      [],
      [],
      'safer-windows-paths',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'context',
      { ui: 'mentionFile' },
      { tip: 'mentionFile' },
      ['createRulesFile'],
      ['respectGitIgnore'],
      'rules-skills-and-memory',
    ),
    feature(
      'skills',
      { ui: 'groupSkills' },
      { ui: 'referenceSkills' },
      ['manageSkills', 'importSkills', 'installBundledSkills', 'removeBundledSkills'],
      ['bundledSkills'],
      'bundled-skills',
    ),
    feature(
      'imports',
      { command: COMMAND_IDS.importFromAgents },
      { ui: 'agentImportDetailEvery' },
      ['importFromAgents'],
      [],
      'rules-skills-and-memory',
    ),
    feature('memory', { ui: 'memoryItem' }, { tip: 'memory' }, ['memory'], [], 'memory'),
    // M110t TA: the model reads the installed toolchains (versions, pack
    // provenance) through one read-only tool; no commands or settings yet.
    feature(
      'toolchains',
      { ui: 'toolchainsFeatureName' },
      { ui: 'referenceToolchains' },
      [],
      [],
      'the-panel',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'mcp',
      { ui: 'mcpItem' },
      { ui: 'referenceMcp' },
      ['mcpServers'],
      ['modelApiMcpDeferTokens', 'modelApiMcpAlwaysLoad'],
      'rules-skills-and-memory',
    ),
    feature(
      'hooks',
      { ui: 'hooksItem' },
      { ui: 'hooksItemDetail' },
      ['hooks', 'runSetupHooks', 'runHook', 'retryPluginHooks'],
      [
        'modelApiHooks',
        'hookHttpAllowedHosts',
        'modelApiShellKeepsDirectory',
        'hooksMaxStopContinuations',
        'hooksMaxRunningCommands',
        'pluginHookTimeoutSeconds',
        'pluginChildMaxMemoryMiB',
        'pluginAnswerMaxBytes',
        'pluginMaxFailures',
      ],
      'hooks',
    ),
    // M123P9: runtime checkout uses the same installed display language;
    // uncertain record writes have a translated failure, with CAS cleanup.
    feature(
      'git',
      { ui: 'groupGit' },
      { tip: 'newWorktree' },
      ['newWorktree', 'removeWorktree', 'openPullRequestInConversation'],
      ['github.useGhLogin'],
      'git-and-pull-requests',
    ),
    feature(
      'tasks',
      { ui: 'backgroundTasksLabel' },
      { ui: 'moveToBackgroundTitle' },
      ['openTasks', 'moveToBackground', 'stopBackgroundTasks'],
      ['notifyOnBackgroundTurn'],
      'tasks',
    ),
    feature(
      'devices',
      { command: COMMAND_IDS.openDevices },
      { ui: 'referenceDevices' },
      ['openDevices'],
      [],
      'paired-devices-integration-in-development',
    ),
    feature(
      'phone-companion',
      { command: COMMAND_IDS.openPhoneCompanion },
      { ui: 'referencePhoneCompanion' },
      ['openPhoneCompanion'],
      [],
      'phone-chat-control-over-tailscale',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'exports',
      { ui: 'exportJsonItem' },
      { tip: 'exportJson' },
      ['exportConversation', 'importSession', 'openShareFile'],
      [],
      'the-panel',
    ),
    feature('review', { ui: 'groupReview' }, { tip: 'review' }, [], [], 'review'),
    feature(
      'playback',
      { ui: 'playbackItem' },
      { ui: 'playbackDetail' },
      [],
      [],
      'playback',
      // D203: no zero-tool turn exists on Muse Code, so playback runs on the
      // Model API backend only and is refused on Muse Code.
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature('plans', { ui: 'plansItem' }, { tip: 'plans' }, [], [], 'plans-as-files'),
    feature('goals', { ui: 'goalItem' }, { tip: 'goal' }, [], [], 'session-goals'),
    feature(
      'handoff',
      { ui: 'handoffItem' },
      { tip: 'handoff' },
      [],
      [],
      'handoff-to-a-new-conversation',
    ),
    feature(
      'verify',
      { command: COMMAND_IDS.diagnostics },
      { setting: 'diagnosticsAfterEdits' },
      [],
      ['diagnosticsAfterEdits', 'checkCommands', 'formatOnEdit'],
      'checking-edits',
      ['modelApi'],
    ),
    feature(
      'repo-map',
      { setting: 'modelApiRepoMap' },
      { setting: 'modelApiRepoMap' },
      [],
      ['modelApiRepoMap', 'modelApiObservationPacking'],
      'code-intelligence',
      ['modelApi'],
    ),
    feature(
      'checkpoints',
      { setting: 'turnCheckpoints' },
      { setting: 'turnCheckpoints' },
      [],
      ['turnCheckpoints'],
      'the-panel',
      ['modelApi'],
    ),
    feature(
      'rules',
      { ui: 'permissionModeItem' },
      { setting: 'modelApiCommandRules' },
      [],
      [
        'modelApiCommandRules',
        'modelApiPermissionProfiles',
        'modelApiPermissionProfile',
        'modelApiRepositoryRules',
        'modelApiSensitiveReads',
        'modelApiMemoryAfterUntrustedAsk',
      ],
      'auto-rules-and-permission-profiles-model-api',
      ['modelApi'],
    ),
    feature(
      'browser',
      { command: COMMAND_IDS.downloadBrowserCheckRuntime },
      { setting: 'browserCheckRuntime' },
      ['downloadBrowserCheckRuntime'],
      ['browserCheckExtraHosts', 'browserCheckRuntime'],
      'browser-check',
      undefined,
      false,
      ['vscode'],
    ),
    feature(
      'voice',
      { ui: 'paidVoiceName' },
      { ui: 'referenceVoice' },
      [],
      ['dictationEngine', 'modelApiVoice', 'modelApiSessionBudgetUsd', 'paidDailyBudgetUsd'],
      'voice-dictation',
      ['museCode', 'modelApi'],
      true,
      ['vscode'],
    ),
    feature(
      'search',
      { ui: 'paidWebSearchName' },
      { tip: 'paid:webSearch' },
      [],
      ['modelApiWebSearch', 'webSearchMaxPerRequest'],
      'paid-features',
      ['modelApi'],
      true,
    ),
    feature(
      'images',
      { ui: 'paidImageGenerationName' },
      { tip: 'paid:imageGeneration' },
      [],
      ['modelApiImageGeneration'],
      'paid-features',
      undefined,
      true,
    ),
    {
      ...feature(
        'schedules',
        { ui: 'loopItem' },
        { tip: 'loop' },
        ['schedulePrompt', 'showSchedules', 'showScheduleTimeline'],
        [
          'modelApiScheduledPrompts',
          'schedules',
          'scheduleDefaultDelivery',
          'scheduleAgentCreation',
          'schedulePauseAfterFailures',
        ],
        'scheduled-prompts-model-api',
        ['modelApi'],
        true,
        ['vscode'],
      ),
      details: [
        {
          ui: SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady
            ? 'referenceSchedulesCertified'
            : 'referenceSchedules',
        },
        {
          ui: SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady
            ? 'referenceSchedulePaidConsentCertified'
            : 'referenceSchedulePaidConsent',
        },
        { ui: 'scheduledMediaSupport' },
      ] as const,
    },
    {
      ...feature(
        'runtime-schedules',
        { ui: 'runtimeSchedulesItem' },
        { ui: 'runtimeSchedulesItemDetail' },
        [],
        [],
        'runtime-scheduled-delivery',
        ['museCode', 'modelApi'],
        false,
        ['acp'],
      ),
      facts: {
        unattended: true,
        durableClaims: true,
        terminal: true,
      },
      details: [
        {
          ui: SCHEDULE_EDITOR_DELIVERY_CERTIFICATION.isReady
            ? 'referenceRuntimeSchedulesCertified'
            : 'referenceRuntimeSchedules',
        },
      ] as const,
    },
    feature(
      'subagents',
      { ui: 'agentsCommand' },
      { tip: 'paid:subagents' },
      [],
      ['modelApiSubagents', 'subagentMaxConcurrent'],
      'session-board-and-best-of-n',
      ['modelApi'],
      true,
      ['vscode'],
    ),
    feature(
      'auto',
      { ui: 'permissionModeItem' },
      { tip: 'paid:autoReviewer' },
      [],
      ['modelApiAutoReviewer'],
      'auto-rules-and-permission-profiles-model-api',
      ['modelApi'],
      true,
      ['vscode'],
    ),
    feature(
      'hook-models',
      { ui: 'hooksItem' },
      { tip: 'paid:hookModels' },
      [],
      ['modelApiHookModels'],
      'hooks',
      ['modelApi'],
      true,
      ['vscode'],
    ),
    feature(
      'cache',
      { setting: 'modelApiPromptCacheRetention' },
      { setting: 'modelApiPromptCacheRetention' },
      [],
      ['modelApiPromptCacheRetention', 'modelApiPromptCacheTtl', 'modelApiPromptCacheBreakpoints'],
      'paid-features',
      ['modelApi'],
      false,
      ['vscode'],
    ),
    feature(
      'budget',
      { setting: 'paidDailyBudgetUsd' },
      { setting: 'paidDailyBudgetUsd' },
      [],
      ['paidDailyBudgetUsd', 'modelApiSessionBudgetUsd'],
      'paid-features',
      ['modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'tab',
      { command: COMMAND_IDS.tabMenu },
      // D73: only Always persists the model/price; Allow once saves nothing,
      // so each new window asks again (RVM94KR4G). Consent is key-bound, and
      // other features' price changes preserve Tab's window grant (RVM94KR3G).
      { ui: 'referenceTab' },
      ['tabTurnOn', 'tabTurnOff', 'tabSnooze', 'tabMenu', 'tabLanguages'],
      [
        'modelApiTab',
        'tabModel',
        'tabDailyBudgetUsd',
        'tabMaxOutputTokens',
        'tabLanguages',
        'tabMultiline',
        'tabTrigger',
        'tabWithCopilot',
      ],
      'tab-completions',
      undefined,
      true,
      ['vscode'],
    ),
    feature(
      'judge',
      { ui: 'paidJudgeName' },
      { tip: 'paid:judge' },
      ['setUpLocalJudge'],
      ['judge.engine', 'judge.separate', 'judge.fastPathOff'],
      'muse-judge',
      ['modelApi'],
      true,
      ['vscode'],
    ),
    feature(
      'judge-subscription',
      { ui: 'paidJudgeName' },
      { ui: 'judgeSubscriptionNotice' },
      [],
      ['judge.engine', 'judge.separate', 'judge.fastPathOff'],
      'muse-judge',
      ['museCode'],
      false,
      ['vscode'],
    ),
    feature(
      'orchestrator-playbook',
      { ui: 'playbookTitle' },
      { ui: 'playbookRecordHelp' },
      [],
      [],
      'orchestrator-playbook-policy-m116',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    feature(
      'estimator',
      { ui: 'estimateTitle' },
      { ui: 'referenceEstimate' },
      ['estimate'],
      ['estimator.optimize', 'estimator.priceLookup', 'reports.network'],
      'estimates',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    // M124 (D106): the local MCP connector, a runtime command for every editor.
    // Its approval page restarts after idle or a failed opener; our UI still decides every write.
    feature(
      'mcp-connector',
      { ui: 'mcpConnectorTitle' },
      { ui: 'referenceMcpCommand' },
      [],
      [],
      'mcp-connector-for-other-agents-m124',
      ['museCode', 'modelApi'],
      false,
      ['acp'],
    ),
    feature(
      'support',
      { ui: 'groupSupport' },
      { tip: 'issue' },
      ['showLogs', 'diagnostics', 'reportProblem', 'openWalkthrough', 'showWhatsNew', 'openHelp'],
      ['showWhatsNewOnUpdate'],
      'help-and-reference',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
    // MSM109 connects the broker-backed panel and commands on the reviewed
    // availability switch; the Windows pipe helper still waits on lane C-M109-1c.
    feature(
      'vault',
      { command: COMMAND_IDS.vault },
      { ui: 'referenceVaultPanel' },
      ['vault', 'lockVault', 'vaultUndoRetired'],
      [
        'vault.enabled',
        'vault.protection',
        'vault.agentFence',
        'vault.lockAfterIdleMinutes',
        'vault.lockOnScreenLock',
      ],
      'the-vault',
      ['museCode', 'modelApi'],
      false,
      ['vscode', 'acp'],
    ),
  ].map((entry) => {
    const isInProgress = REFERENCE_IN_PROGRESS_FEATURES.includes(entry.id)
    const surfaces = isInProgress ? [] : (REFERENCE_SURFACES[entry.id] ?? entry.surfaces)
    return {
      ...entry,
      ...(entry.id === 'providers' && { cliRoutes: ['providersModels'] }),
      ...(entry.id === 'acp' && { cliRoutes: ['helpTopic'] }),
      ...(isInProgress && {
        summary: { ui: 'referenceInProgress' },
        description: { ui: 'referenceInProgress' },
      }),
      surfaces,
      editors: [
        ...new Set(
          surfaces.map((surface): 'acp' | 'vscode' =>
            surface.startsWith('acp:') ? 'acp' : 'vscode',
          ),
        ),
      ],
      backends: [
        ...new Set(
          surfaces.map((surface): 'museCode' | 'modelApi' =>
            surface.endsWith(':modelApi') ? 'modelApi' : 'museCode',
          ),
        ),
      ],
      // RVCM96B2: keep the feature's own paid mark (headless-teams bills
      // the Model API key but has no paid registry entry of its own).
      paid:
        entry.paid || Object.values(PAID_USE_REGISTRY).some((paid) => paid.featureId === entry.id),
      // Feature-level details (schedules, accounts) and REFERENCE_DETAILS
      // combine: neither source may silently erase the other.
      details: isInProgress
        ? []
        : [
            ...entry.details,
            ...(REFERENCE_DETAILS[entry.id] ?? []).map((ui) => ({ ui })),
            ...(entry.id === 'providers'
              ? ([{ cli: 'add' }, { cli: 'remove' }, { cli: 'force' }] as const)
              : []),
          ],
      facts: {},
    }
  })
}

export const REFERENCE_SURFACES: Readonly<Record<string, readonly string[]>> = {
  // M116: the CLI, ACP and the VS Code composer answer /playbook from the
  // journal; the panel's Agent map opens its status, record and settings.
  'orchestrator-playbook': ['vscode:museCode', 'vscode:modelApi', 'acp:museCode', 'acp:modelApi'],
  // Accounts ride the certification switch in the catalog entry above, not a
  // static override here, so the open switch publishes the editor's page.
  'web-fetch': ['vscode:museCode', 'vscode:modelApi', 'acp:modelApi'],
  search: ['vscode:modelApi', 'acp:modelApi'],
  images: ['vscode:museCode', 'vscode:modelApi', 'acp:modelApi'],
  acp: ['acp:museCode', 'acp:modelApi'],
}

const REFERENCE_DETAILS: Readonly<
  Record<string, readonly Extract<ReferenceText, { ui: unknown }>['ui'][]>
> = {
  // Reset also recovers unknown writer ownership through its confirmed path.
  vault: ['referenceVault'],
  resources: ['referenceResourceMemory'],
  providers: [
    'providerOpenRouterServices',
    'pricePerMillion',
    'privacyNoRetentionDetail',
    'referenceOutputCapMinimum',
    'customLimitsMissing',
    'localContextWindowHint',
    'referenceProviderLifecycle',
  ],
  acp: ['referenceBriefHelp'],
  // The estimator also exposes the exclusive whole-plan check in ESTIMATE_OPTIONS;
  // owned facts and authentication fences are documented with the lazy estimator help.
  estimator: ['estimateDiagnosticHelp', 'estimateCliHelp', 'referenceEstimateFacts'],
  'team-configuration': ['referenceTeamPoolKeys'],
  // Includes Muse Code's permission-rule exceptions, shared with localized settings.
  permissions: ['referencePermissionLimits'],
  'native-agents': ['referenceAgentControls', 'referenceNativeAgentsConditions'],
  account: ['signInBrowserDetail', 'signInApiKeyDetail', 'installDetail', 'referenceSecretPrompt'],
  'code-intelligence': ['referenceCodeIntelExtra'],
  chat: ['referenceThinking', 'referenceConversationActions', 'crashDetail'],
  context: ['referenceContext'],
  skills: ['referenceBundled'],
  exports: ['referenceExports'],
  imports: ['agentImportDetailEvery', 'referenceResumeAgents'],
  plans: ['referencePlanModes'],
  // M116: Muse Code starts subagents without asking; the playbook counts
  // their rounds and reviews their work, and cannot stop a start.
  'orchestrator-playbook': ['playbookMuseCodeStarts'],
  browser: ['referenceBrowser'],
  images: ['referencePaidContexts'],
  search: ['referencePaidContexts'],
  git: ['structuredOutputRepair', 'structuredOutputRetry', 'structuredOutputFallback'],
  judge: [
    'structuredOutputRepair',
    'structuredOutputRetry',
    'structuredOutputFallback',
    'judgeAdvisoryMissing',
  ],
  'judge-subscription': ['judgeAdvisoryMissing'],
  'structured-side-calls': [
    'structuredOutputRepair',
    'structuredOutputRetry',
    'structuredOutputFallback',
  ],
  budget: ['referenceBudget'],
  voice: ['referencePaidContexts'],
  schedules: ['referenceAttachments'],
  auto: ['referencePaidContexts'],
  subagents: ['referencePaidContexts'],
  'best-of-n': ['referenceBestOfNRequirements', 'referencePaidContexts'],
  support: ['referenceAcp'],
  cache: ['referenceCache'],
  'custom-agents': ['referencePaidContexts'],
  'conversation-actions': [
    'referenceTurnLimit',
    'referenceWindowsSessions',
    'restoreFilesToHere',
    'rewindAndRestore',
    'copyResponse',
    'replyToOutput',
    'askAboutThis',
    'commentOnThis',
    'promptSave',
    'sharePrompt',
  ],
  questions: ['referenceQuestionsDeferral'],
}

/** Runtime localized inventory for M118; the reference generator uses the English fallback. */
export function sharingFeatures(table: UiText = UI_TEXT) {
  return [
    {
      id: 'sharing-help',
      surface: 'editor/acp',
      syntax: '/help',
      label: table.helpReferenceTitle,
      detail: table.referenceIntro,
    },
    {
      id: PROMPT_COMMAND_IDS.save,
      surface: 'editor',
      syntax: 'museSpark.savePrompt',
      label: table.promptSave,
      detail: table.promptSecretsNote,
    },
    {
      id: PROMPT_COMMAND_IDS.use,
      surface: 'editor',
      syntax: 'museSpark.useSavedPrompt',
      label: table.promptUseSaved,
      detail: `${table.promptVariables}; ${table.promptInsert}`,
    },
    {
      id: PROMPT_COMMAND_IDS.library,
      surface: 'editor',
      syntax: 'museSpark.promptLibrary',
      label: table.promptLibrary,
      detail: `${table.promptScopeUser}; ${table.promptScopeWorkspace}`,
    },
    {
      id: PROMPT_COMMAND_IDS.copyToUser,
      surface: 'editor',
      syntax: 'museSpark.copyToMyPrompts',
      label: table.promptCopyToUser,
      detail: table.promptScopeUser,
    },
    {
      id: PROMPT_COMMAND_IDS.sharePrompt,
      surface: 'editor',
      syntax: 'museSpark.sharePrompt',
      label: table.sharePrompt,
      detail: table.shareReviewPrivacy,
    },
    {
      id: PROMPT_COMMAND_IDS.shareChat,
      surface: 'editor',
      syntax: 'museSpark.shareChat',
      label: table.shareChat,
      detail: `${table.shareConversation}; ${table.shareFull}`,
    },
    {
      // Activation observes machine consent before any sharing command is used.
      id: 'museSpark.syncPromptsAndBookmarks',
      surface: 'setting',
      syntax: 'museSpark.syncPromptsAndBookmarks',
      label: table.promptLibrary,
      detail: table.promptScopeUser,
    },
    {
      id: 'share',
      surface: 'acp',
      syntax: '/share chat [--mode full|conversation] [--format md|html|json]',
      label: table.shareChat,
      detail: table.shareReviewPrivacy,
    },
    {
      id: 'prompt',
      surface: 'acp',
      syntax:
        '/prompt save --title TITLE [--scope user|workspace] -- TEXT; /prompt list; /prompt use ID; /prompt share ID',
      label: table.promptLibrary,
      detail: table.promptRun,
    },
    {
      id: 'share-cli',
      surface: 'cli',
      syntax:
        'share chat SESSION_ID [--mode full|conversation] [--format md|html|json] [--destination copy|file|browser] [--out FILE] [--json] [--confirm PREVIEW_ID --exported-at TIME]',
      label: table.shareChat,
      detail: table.shareConfirm,
    },
    {
      id: 'prompts-save-cli',
      surface: 'cli',
      syntax:
        'prompts save --title TITLE [--scope user|workspace] [--cwd FOLDER] [--json] < prompt.txt',
      label: table.promptLibrary,
      detail: table.promptSave,
    },
    {
      id: 'prompts-list-cli',
      surface: 'cli',
      syntax: 'prompts list [--search TEXT] [--tag TAG] [--cwd FOLDER] [--json]',
      label: table.promptLibrary,
      detail: table.promptScopeUser,
    },
    {
      id: 'prompts-use-cli',
      surface: 'cli',
      syntax:
        'prompts use ID [--scope user|workspace] [--chat active|new] [--cwd FOLDER] [--json] [--var name=value ...] [--confirm]',
      label: table.promptUseSaved,
      detail: table.promptVariables,
    },
    {
      id: 'prompts-share-cli',
      surface: 'cli',
      syntax:
        'prompts share ID [--scope user|workspace] [--format md|html|json] [--destination copy|file|browser] [--out FILE] [--json] [--confirm PREVIEW_ID --exported-at TIME]',
      label: table.sharePrompt,
      detail: table.shareConfirm,
    },
  ]
}

// Terminal and ACP help only: the editor's own commands and settings
// (museSpark.*) cannot be run there, so they stay out of this text.
export function sharingHelp(table: UiText = UI_TEXT): string {
  return sharingFeatures(table)
    .filter((feature) => feature.surface !== 'editor' && feature.surface !== 'setting')
    .map((feature) => `${feature.syntax}\n${feature.label}: ${feature.detail}`)
    .join('\n\n')
}
