import {
  payerCredentialSchema,
  type PayerCredential,
  type ConversationOwner,
  type BillingRoute,
} from '../../core/backends/modelapi/billingRoute'
import { failureForLog } from '../../core/backends/musecode/logText'
import { ACCOUNT_REQUEST_CERTIFICATION } from '../../shared/constants'
import type { HardwareStop } from '../../core/maker/guard/hardwareCommands'
import { createHardwareContexts } from '../../core/maker/hardwareContext'
import type { HardwareContext } from '../../core/maker/guard/httpCommands'
import { Usd, type UsdAmount } from '../../shared/usd'
import type { CreateResponseBody, StreamEvent } from '../../core/backends/modelapi/schemas'
import type { UsageRecording, UsageScopeReader } from '../../core/usage/recording'
import type { UsageBudgetRead } from '../../core/usage/usageService'
// Owns the Model API host for this extension host (M7): one in-process
// `ModelApiHost` over the real `fetch`, the stored key and the workspace's
// files, with the MCP servers of Muse Code's settings (M50), which it starts
// with the first conversation. Disposing it forgets the window's sessions
// and stops those servers.
//
// The host itself lives in a bundle of its own, dist/modelApi.js (M57,
// PLAN.md D6), required here the first time it is built, so activation does
// not load it. A missing or unreadable bundle fails that build like any
// other failure: the caller hears a sentence, the log gets the cause, and the
// next call tries again.

import type { ModelResolver } from '../../core/backends/modelapi/modelPolicy'
import { createHash } from 'node:crypto'
import type { EnvironmentFacts } from '../../core/backends/modelapi/instructions'
import type { NetworkAdvice } from '../../core/networkFailure'
import type { McpPoolSnapshot, McpToolSource } from '../../core/backends/modelapi/mcp/pool'
import type {
  ModelApiHost,
  ModelApiHostDeps,
  ModelApiPaidHooks,
} from '../../core/backends/modelapi/ModelApiHost'
import type { ResponseAttemptGuard, ModelApiClientDeps } from '../../core/backends/modelapi/client'
import type { OwnedSessionBudgetScope } from '../../core/backends/modelapi/sessionBudget'
import type { SessionStore } from '../../core/backends/modelapi/sessionStore'
import type { LegalScanRunner } from '../../shared/legal'
import type { ScheduleStore } from '../../shared/schedule'
import type { ToolIo } from '../../core/backends/modelapi/tools'
import type { VerifyHooks } from '../../core/backends/modelapi/verifyLoop'
import type { ContextIo } from '../../core/context/contextFiles'
import type { BundledSkillsSource } from '../../core/context/skills'
import type { LanguageServiceHost } from '../../core/codeIntel/languageService'
import type { McpTool } from '../../core/mcp'
import type { MemoryStore } from '../../core/memory/memoryStore'
import type { PermissionSettings } from '../../core/permissionSettings'
import type { WebFetcher } from '../../core/web/webFetch'
import type { BrowserCheckHost } from '../../core/browser/browserTool'
import type { SubagentUsage } from '../../shared/paid'
import type { TeamHostSeams } from '../../core/team/teamHostService'
import { BestOfNError } from '../../core/bestOfN/bestOfNError'
import { restampTeamQuota, teamQuotaStash } from '../../core/usage/quotaStamp'
import { WorkspaceEdits, type WorkspaceEditRecorder } from '../../core/verify/workspaceEdits'
import type { AgentSession } from '../../core/agent/agentBackend'
import type { EditedFile } from '../../core/verify/diagnosticsReport'
import { unstartedShell } from '../../core/shellResult'
import {
  MODEL_API_BASE_URL,
  MODEL_API_MAX_OUTPUT_TOKENS,
  TEAM_TRY_MAX_OUTPUT_TOKENS,
  MODEL_TEXT,
  type PromptCacheRetention,
  type PaidFeature,
  UI_TEXT,
} from '../../shared/constants'
import { uiLocale } from '../../shared/l10n/text'
import { forgetFile, requireFile } from '../lazyBundle'
import { describeStoreError } from './storeErrors'
import type { Logger } from '../logger'
import type { SpendClaim } from '../../core/paid/spendClaim'
import {
  isModelApiBundle,
  type McpPoolFactory,
  type ModelApiBundle,
  type ModelApiBundleDeps,
} from './modelApiBundle'

export interface ModelApiBackendManagerDeps extends ModelApiPaidHooks {
  /** M96 lane X: the window's team host seams; the window's host only, never an attempt's. */
  readonly team?: TeamHostSeams | undefined
  readonly hardwareContext?: (workspaceRoot: string | undefined) => HardwareContext
  readonly runHardwareStop?: (stop: HardwareStop) => Promise<void>
  readonly paidAuthority?: ModelApiClientDeps['paidAuthority']
  readonly reservePaidRequest?: ModelApiClientDeps['reservePaidRequest']
  readonly judge?: ModelApiHostDeps['judge']
  /** RLF-M109H: the run's vault taint sink; only the headless exec path supplies it. */
  readonly noteVaultTaint?: ModelApiHostDeps['noteVaultTaint']
  readonly createAccountRequests?: ModelApiBundleDeps['createAccountRequests']
  readonly createProviderClient?: ModelApiBundleDeps['createProviderClient']
  readonly getProviderAccountId?: () => Promise<string | undefined>
  /**
  The provider a run actually uses (an exec provider run). The ready
  line names it; without it the line names the Meta backend.
  */
  readonly readyProvider?: { readonly id: string; readonly origin: string } | undefined
  readonly log: Logger
  readonly getApiKey: () => Promise<string | undefined>
  /**
  C-M95-SUB: the stored pay-as-you-go key for paid extras. While the
  subscription pays for chat, billed images authenticate as this key.
  */
  readonly getPaidApiKey?: (() => Promise<string | undefined>) | undefined
  readonly getAccountId?: (() => Promise<string | undefined>) | undefined
  readonly createProviders?: (() => Promise<ModelResolver>) | undefined
  readonly hasMetaCredential?: (() => boolean) | undefined
  /** The gate's Meta-key probe says the credential store itself is dead. */
  readonly isCredentialStoreDown?: (() => boolean) | undefined
  /** The immutable Meta credential/pricing decision for each request. */
  readonly subscriptionAccountId?: ConversationOwner | undefined
  readonly getBillingRoute?: ((isPaid?: boolean) => Promise<BillingRoute | undefined>) | undefined
  readonly workspaceRoot: string | undefined
  readonly io: ToolIo
  /** Existing file-listing adapter rooted in each actual attempt worktree. */
  readonly listAttemptFiles: (
    workspaceRoot: string,
    signal?: AbortSignal,
  ) => Promise<readonly string[]>
  /** The rules, skills and memory loaders' file access (PLAN.md D27). */
  readonly contextIo: ContextIo
  readonly fetch: typeof fetch
  readonly streamIdleMs?: number
  readonly newId: () => string
  readonly now: () => number
  /** Absent, the transport waits with `abortableSleep` (see `TransportDeps.sleep`). */
  readonly sleep?: ((ms: number) => Promise<void>) | undefined
  readonly random: () => number
  /** Muse Code's personal skill root (PLAN.md D13). */
  readonly personalSkillsRoot: string | undefined
  /** The skills that ship with the extension and their setting (M89, PLAN.md D68). */
  readonly bundledSkills?: BundledSkillsSource | undefined
  /** The managed personal agent root (M76). */
  readonly personalAgentsRoot: string | undefined
  readonly hostKind?: ModelApiHostDeps['hostKind']
  readonly isWorkspaceTrusted: () => boolean
  readonly isUnattended?: ModelApiHostDeps['isUnattended']
  /** `museSpark.confidentialWorkspace`: contributor-tier agent models are blocked. */
  readonly isConfidentialWorkspace: () => boolean
  /** One explicit yes before a contributor-tier agent model is used (M76). */
  readonly confirmContributorModel: (modelId: string) => Promise<boolean>
  /**
  Sessions between windows (PLAN.md D14); undefined without workspace
  storage. A function is called when the host is built, so a store in a
  lazy bundle (dist/modelApiSessions.js) loads with the backend.
  */
  readonly store: SessionStore | (() => SessionStore) | undefined
  readonly scheduleStore?: ScheduleStore | undefined
  /** Account upload ledger and calibration observations (MONEY017D, D85.2/D85.6). */
  readonly uploadLedgerDir?: string | undefined
  /** `museSpark.mediaUploadExpiryDays`, read per upload (M105 lane F). */
  readonly uploadExpiryDays?: ModelApiHostDeps['uploadExpiryDays']
  /** The window's attached-media registry (M105 lane V): the attach port writes it. */
  readonly attachedMedia?: ModelApiHostDeps['attachedMedia']
  /** D78's exact daily reservation for a paid extra outside a request (lane V seam 4). */
  readonly reservePaidExtra?: ModelApiHostDeps['reservePaidExtra']
  /** The machine-scoped converter path, read per use (lane V seam 3B). */
  readonly mediaConverterPath?: ModelApiHostDeps['mediaConverterPath']
  readonly mediaAudioAction?: ModelApiHostDeps['mediaAudioAction']
  /** Windows: the converter's job launcher (lanes V and VB). */
  readonly mediaJobExecutable?: ModelApiHostDeps['mediaJobExecutable']
  /** The host's private media root (lane VB). */
  readonly mediaPrivateRoot?: ModelApiHostDeps['mediaPrivateRoot']
  /** The git facts for the prompt's environment section (D15). */
  readonly describeEnvironment: () => Promise<EnvironmentFacts>
  /** The same facts for a best-of-N worktree (M77): an attempt's own branch. */
  readonly describeAttemptEnvironment: (workspaceRoot: string) => Promise<EnvironmentFacts>
  /** `museSpark.modelApiPromptCacheRetention`, read per request (M56, PLAN.md D43). */
  readonly promptCacheRetention: () => PromptCacheRetention
  /** `museSpark.modelApiSessionBudgetUsd`, read per request; 0 is no cap (M82). */
  readonly sessionBudgetUsd: () => UsdAmount
  readonly remainingModelCalls?: (() => number) | undefined
  /** `museSpark.modelApiReplyUsage`, read per reply (M82). */
  readonly showReplyUsage: () => boolean
  readonly strictTools?: ModelApiHostDeps['strictTools']
  readonly parallelReads?: ModelApiHostDeps['parallelReads']
  readonly webSearchMaxPerRequest?: ModelApiHostDeps['webSearchMaxPerRequest']
  readonly hookMaxStopContinuations?: ModelApiHostDeps['hookMaxStopContinuations']
  readonly hookMaxRunningCommands?: ModelApiHostDeps['hookMaxRunningCommands']
  readonly subagentMaxConcurrent?: ModelApiHostDeps['subagentMaxConcurrent']
  readonly modelFacts?: ModelApiHostDeps['modelFacts']
  readonly modelCapabilities?: ModelApiHostDeps['modelCapabilities']
  readonly argumentPreviewCapabilities?: ModelApiHostDeps['argumentPreviewCapabilities']
  readonly modelOutputMaxTokens?: ModelApiHostDeps['modelOutputMaxTokens']
  readonly sideCallFormats?: ModelApiHostDeps['sideCallFormats']
  readonly forceSideCallTool?: ModelApiHostDeps['forceSideCallTool']
  readonly repeatResultWitness?: ModelApiHostDeps['repeatResultWitness']
  readonly outputContinuation?: ModelApiHostDeps['outputContinuation']
  readonly pacingOwner?: object | undefined
  readonly pacing?: ModelApiClientDeps['pacing']
  readonly isRetryableFailure?: ModelApiClientDeps['isRetryableFailure']
  readonly pacingProvider?: ModelApiClientDeps['pacingProvider']
  readonly onServiceFailure?: ModelApiClientDeps['onServiceFailure']
  readonly providerId?: ModelApiClientDeps['providerId']
  readonly webSearchPriceUsd?: ModelApiClientDeps['webSearchPriceUsd']
  readonly searchTokenCostUsd?: ModelApiClientDeps['searchTokenCostUsd']
  /** `museSpark.modelApiMaxRetries`, read per retry decision (lane RETRYLIMITS). */
  readonly personCap?: ModelApiClientDeps['personCap']

  readonly hookSettingsPath?: string
  readonly isHooksEnabled?: () => boolean
  /** M91 http hooks (D70): `museSpark.hookHttpAllowedHosts`, read at every dispatch. */
  readonly hookHttpAllowedHosts?: (() => readonly string[]) | undefined
  readonly isHookNetworkAllowed?: (() => boolean) | undefined
  /** Amp and OpenCode plugin hooks' host side (M91b). */
  readonly pluginHooks?: ModelApiHostDeps['pluginHooks']
  /**
  The MCP servers for a host in this workspace (M50), one set per host,
  made with the bundle's pool (M57).
  */
  readonly createMcpServers?:
    | ((workspaceRoot: string, newPool: McpPoolFactory) => McpToolSource | Promise<McpToolSource>)
    | undefined
  /** The extension's own IDE tools, offered in process (M50). */
  readonly legalScan?: LegalScanRunner | undefined
  readonly ideTools?: readonly McpTool[] | undefined
  readonly getIdeTools?: (() => readonly McpTool[]) | undefined
  /** The window's web fetch, run in this bundle for the backend's `web_fetch` (M69). */
  readonly webFetch?: WebFetcher | undefined
  /** The window's browser check, run in its own bundle for `browser_check` (M81). */
  readonly browserCheck?: BrowserCheckHost | undefined
  /** VS Code's language services, for the code intelligence tools (M67). */
  readonly codeIntel?: LanguageServiceHost | undefined
  /** `museSpark.modelApiRepoMap`, read per turn (M67). */
  readonly isRepoMapInPrompt?: (() => boolean) | undefined
  /** `museSpark.modelApiAutoCompaction`, read at each in-turn decision (M101 C2). */
  readonly isAutoCompactionOn?: (() => boolean) | undefined
  /** User compaction threshold/tail overrides (0 = provider-recommended default, no cap). */
  readonly compactionOverrides?:
    (() => { readonly thresholdTokens?: number; readonly tailTokens?: number }) | undefined
  readonly autoCompactionEvaluated?: (() => boolean) | undefined
  readonly paidUseFence?: (feature: PaidFeature, sessionId: string) => () => boolean
  /** `museSpark.modelApiObservationPacking`, read when a conversation starts or resumes (M73). */
  readonly isObservationPackingOn?: (() => boolean) | undefined
  /** `museSpark.judge.fastPathOff`, read at each fast-judge decision (M125 lane M, D107). */
  readonly isFastPathOff?: (() => boolean) | undefined
  /** `museSpark.modelApiMaxToolOutputBytes`, read on every bound (TOOLCAP). */
  readonly maxToolOutputBytes?: (() => number | undefined) | undefined
  /** `museSpark.modelApiMcpDeferTokens`, read once per user turn (4-H4). */
  readonly mcpDeferThresholdTokens?: (() => number | undefined) | undefined
  /** `museSpark.modelApiShellKeepsDirectory`, read per shell call (M91 lane S). */
  readonly isShellKeepsDirectoryOn?: (() => boolean) | undefined
  /** `museSpark.modelApiMcpAlwaysLoad`, read once per user turn. */
  readonly mcpAlwaysLoadServers?: (() => readonly string[] | undefined) | undefined
  /** Muse Code's memory, shared with the Memory view (M49, PLAN.md D41). */
  readonly memory: MemoryStore | undefined
  /** The command rules and permission profiles (M78, PLAN.md D49), read at each call. */
  readonly permissionSettings?: (() => PermissionSettings) | undefined
  /** The verify loop's settings and the editor's diagnostics and formatter (M68, PLAN.md D49). */
  readonly verify?: VerifyHooks | undefined
  /** Desktop trials use their own worktree-rooted editor and dispose it with the attempt host. */
  readonly createAttemptVerify?: ((workspaceRoot: string) => VerifyHooks) | undefined
  /** The runtime can share notices across aliases without changing its saved-session identity. */
  readonly workspaceEdits?: WorkspaceEdits | undefined
  /** Runtime transport owns the daily debit; other hosts supply the reserve below. */
  readonly autoCompactionAccounting?: 'transport'
  /**
  Whether automatic compaction may spend in this workspace, read at
  preparation and final send. Absent, workspace trust decides (the
  editor's Restricted Mode fence). The runtime supplies its own answer:
  its spending is authorized by the editor's per-use paid question or by
  exec's explicit flag under its run budget, and exec can never trust a
  workspace, so the trust fence would leave headless compaction
  unreachable (RVMSM101).
  */
  readonly autoCompactionTrusted?: (() => boolean) | undefined
  /** The current shared daily cap, quoted before the first charge. */
  readonly paidDailyBudgetUsd?: () => UsdAmount | Promise<UsdAmount>
  /** A person-set D78 daily limit per attempt; without either owner there is no automatic admission. */
  readonly reserveAutoCompaction?:
    ((amount: UsdAmount, signal: AbortSignal) => Promise<SpendClaim | undefined>) | undefined
  readonly sessionWorkspaceRoot?: string | undefined
  /** Runtime owners refuse a retargeted or replaced workspace before use. */
  readonly assertWorkspaceCurrent?: (() => void) | undefined

  /** The Model API bundle, dist/modelApi.js beside the running bundle (M57, PLAN.md D6). */
  readonly bundlePath: string
  /** How the bundle is loaded: Node's `require` unless a test hands in the source module. */
  readonly loadBundle?: ((file: string) => unknown) | undefined
  /** Whose settings a failed request names: VS Code's unless the ACP agent says its own (Q66). */
  readonly networkAdvice?: NetworkAdvice | undefined
  /** What a missing or damaged bundle says: reinstall the extension, unless the agent says its own. */
  readonly bundleUnavailable?: (() => string) | undefined
  /** A turn starts: its checkpoint admission, and its own recorded writes (M86). */
  readonly beforeTurnRuns?: ModelApiHostDeps['beforeTurnRuns']
  readonly afterTurnRuns?: ModelApiHostDeps['afterTurnRuns']
  /** The window's playbook, for a conversation's new child work (M116, D96.16). */
  readonly playbook?: ModelApiHostDeps['playbook']
}

const MANAGER_DISPOSED = 'The Model API backend was stopped while it was starting'

/** What differs between the window's host and a best-of-N attempt's host. */
interface HostVariant {
  readonly outputCap?: number | undefined
  readonly ownsPaidBudget?: boolean | undefined
  readonly toolAllowlist?: readonly string[] | undefined

  readonly getIdeTools?: (() => readonly McpTool[]) | undefined
  readonly verify: ModelApiBackendManagerDeps['verify']
  readonly workspaceEdits: WorkspaceEdits
  readonly sessionWorkspaceRoot: string | undefined
  readonly permissionSettings: ModelApiBackendManagerDeps['permissionSettings']
  readonly browserCheck: BrowserCheckHost | undefined
  readonly webFetch: ModelApiBackendManagerDeps['webFetch']
  readonly codeIntel: ModelApiBackendManagerDeps['codeIntel']
  readonly isRepoMapInPrompt: ModelApiBackendManagerDeps['isRepoMapInPrompt']
  readonly io: ToolIo
  readonly budgetScope?: OwnedSessionBudgetScope | undefined
  readonly admitResponseAttempt?: ResponseAttemptGuard | undefined
  readonly usageRecording?: UsageRecording | undefined
  readonly noteResponseUsage?: ((modelId: string, usage: SubagentUsage) => void) | undefined
  readonly usageKind?: ModelApiHostDeps['usageKind']
  readonly workspaceRoot: string
  readonly store: SessionStore | undefined
  readonly scheduleStore: ScheduleStore | undefined
  readonly describeEnvironment: () => Promise<EnvironmentFacts>
  readonly isPaidFeatureOn: ModelApiBackendManagerDeps['isPaidFeatureOn']
  readonly legalScan: LegalScanRunner | undefined
  readonly ideTools: readonly McpTool[] | undefined
  readonly allowsPaidUse: ModelApiBackendManagerDeps['allowsPaidUse']
  readonly isPaidUseRemembered: ModelApiBackendManagerDeps['isPaidUseRemembered']
  readonly isHooksEnabled: (() => boolean) | undefined
  readonly hookHttpAllowedHosts: (() => readonly string[]) | undefined
  readonly memory: MemoryStore | undefined
  /** The window's checkpoint turn marks (M72); an attempt works in a worktree, not the workspace. */
  readonly beforeTurnRuns: ModelApiBackendManagerDeps['beforeTurnRuns']
  readonly afterTurnRuns: ModelApiBackendManagerDeps['afterTurnRuns']
  /** The window's playbook (M116); an attempt's children are not the conversation's. */
  readonly playbook: ModelApiBackendManagerDeps['playbook']
  readonly createMcpServers: ModelApiBundleDeps['createMcpServers']
  readonly team?: TeamHostSeams | undefined
  readonly readyMessage: string
}

/**
The backend ready line: it names the provider a run actually uses (its
entry id and origin host), or the Meta backend where no provider run is
known. An origin that is not a URL reads as it came, never throwing.
*/
export function modelApiReadyMessage(
  provider: { readonly id: string; readonly origin: string } | undefined,
): string {
  if (provider === undefined)
    return 'Model API backend ready (api.meta.ai/v1, stateless reasoning replay)'
  const host = /^[a-z][a-z0-9+.-]*:\/\/([^/]+)/i.exec(provider.origin)?.[1] ?? provider.origin
  return `Model API backend ready (${provider.id} via ${host}, stateless reasoning replay)`
}

/** Runs every edit's completion after a failed begin, before its error travels on. */
function cancelExternalEdits(completions: readonly (() => void)[]): void {
  for (const complete of completions) {
    complete()
  }
}

export class ModelApiBackendManager {
  /** Runtime/activation injects the same journal into every owned host. */
  public static usageRecording: UsageRecording | undefined
  /** Where surviving hosts read their current owner after a credential change. */
  public static usageScope: UsageScopeReader | undefined
  private readonly hardware = createHardwareContexts()
  private host: ModelApiHost | undefined
  /**
  The host being built (PLAN.md D25): every caller waits for the stored
  sessions to be read, and a failed build is forgotten so the next call
  tries again instead of reusing half a host.
  */
  private building: Promise<ModelApiHost> | undefined
  /** Bumped by every dispose: a build that finishes after one is closed, not kept. */
  private generation = 0
  /** Exists before the lazy host, and is shared by all surfaces using this manager. */
  public readonly workspaceEdits: WorkspaceEdits

  public constructor(private readonly deps: ModelApiBackendManagerDeps) {
    this.workspaceEdits = deps.workspaceEdits ?? new WorkspaceEdits()
  }

  /** One build, owned by the generation it was started in. */
  private async buildOnce(generation: number): Promise<ModelApiHost> {
    let host: ModelApiHost
    try {
      host = await this.build()
    } finally {
      if (this.generation === generation) {
        this.building = undefined
      }
    }
    if (this.generation !== generation) {
      await host.close()
      throw new Error(MANAGER_DISPOSED)
    }
    this.host = host
    return host
  }

  /** The sentence a missing or damaged bundle shows, read when shown (D33). */
  private unavailableText(): string {
    return this.deps.bundleUnavailable?.() ?? UI_TEXT.modelApiBundleUnavailable
  }

  /** The bundle's factory; a missing or corrupt file is logged and refused in the user's words. */
  private loadBundle(): ModelApiBundle {
    const { bundlePath, loadBundle = requireFile } = this.deps
    let loaded: unknown
    try {
      loaded = loadBundle(bundlePath)
    } catch (error: unknown) {
      this.deps.log.error(
        `The Model API bundle ${bundlePath} could not be loaded: ${describeStoreError(error)}`,
      )
      throw new Error(this.unavailableText(), { cause: error })
    }
    if (!isModelApiBundle(loaded)) {
      this.deps.log.error(`${bundlePath} does not export the Model API backend's factory`)
      if (this.deps.loadBundle === undefined) {
        forgetFile(bundlePath)
      }
      throw new Error(this.unavailableText())
    }
    return loaded
  }

  /** One factory for both hosts: the window's and a best-of-N attempt's. */
  private async createHost(variant: HostVariant): Promise<ModelApiHost> {
    const bundle = this.loadBundle()
    const host = await bundle.createModelApiHost({
      ...(this.deps.createProviders !== undefined && {
        createProviders: this.deps.createProviders,
      }),
      uiText: UI_TEXT,
      uiLocale: uiLocale(),
      ...(this.deps.createProviderClient !== undefined && {
        createProviderClient: this.deps.createProviderClient,
      }),
      ...(ACCOUNT_REQUEST_CERTIFICATION.isComplete &&
        this.deps.createAccountRequests !== undefined && {
          createAccountRequests: this.deps.createAccountRequests,
        }),
      client: {
        ...(this.deps.paidAuthority !== undefined && { paidAuthority: this.deps.paidAuthority }),
        ...(!variant.ownsPaidBudget &&
          this.deps.reservePaidRequest !== undefined && {
            reservePaidRequest: this.deps.reservePaidRequest,
          }),
        pacingOwner: this.deps.pacingOwner ?? this,
        ...(this.deps.isRetryableFailure !== undefined && {
          isRetryableFailure: this.deps.isRetryableFailure,
        }),
        ...(this.deps.pacing !== undefined && { pacing: this.deps.pacing }),
        ...(this.deps.pacingProvider !== undefined && { pacingProvider: this.deps.pacingProvider }),
        ...(this.deps.onServiceFailure !== undefined && {
          onServiceFailure: this.deps.onServiceFailure,
        }),
        ...(this.deps.providerId !== undefined && { providerId: this.deps.providerId }),
        ...(this.deps.webSearchPriceUsd !== undefined && {
          webSearchPriceUsd: this.deps.webSearchPriceUsd,
        }),
        ...(this.deps.searchTokenCostUsd !== undefined && {
          searchTokenCostUsd: this.deps.searchTokenCostUsd,
        }),
        // The reader stays live through the plain forward: every retry read
        // uses `?.()`, so an explicit undefined behaves exactly as absent.
        personCap: this.deps.personCap,
        fetch: this.deps.fetch,
        ...(this.deps.streamIdleMs !== undefined && { streamIdleMs: this.deps.streamIdleMs }),
        baseUrl: MODEL_API_BASE_URL,
        apiKey: this.deps.getApiKey,
        ...(this.deps.getPaidApiKey !== undefined && { paidApiKey: this.deps.getPaidApiKey }),
        ...(this.deps.getBillingRoute !== undefined && {
          getBillingRoute: this.deps.getBillingRoute,
        }),
        sleep: this.deps.sleep,
        now: this.deps.now,
        random: this.deps.random,
        log: this.deps.log,
        ...(this.deps.networkAdvice !== undefined && { networkAdvice: this.deps.networkAdvice }),
      },
      host: {
        toolAllowlist: variant.toolAllowlist,
        judge: this.deps.judge,
        ...(this.deps.noteVaultTaint !== undefined && {
          noteVaultTaint: this.deps.noteVaultTaint,
        }),
        workspaceRoot: variant.workspaceRoot,
        hardwareContext: () =>
          this.deps.hardwareContext?.(variant.workspaceRoot) ??
          this.hardware(variant.workspaceRoot).current(),
        platform: process.platform,
        io: variant.io,
        contextIo: this.deps.contextIo,
        newId: this.deps.newId,
        now: this.deps.now,
        log: this.deps.log,
        // A damaged install reads the same whichever part of the backend is
        // missing: the agent's own sentence where the host set one.
        ...(this.deps.bundleUnavailable !== undefined && {
          helpersUnavailable: this.deps.bundleUnavailable,
        }),
        personalSkillsRoot: this.deps.personalSkillsRoot,
        bundledSkills: this.deps.bundledSkills,
        personalAgentsRoot: this.deps.personalAgentsRoot,
        hostKind: this.deps.hostKind,
        isWorkspaceTrusted: this.deps.isWorkspaceTrusted,
        isUnattended: () =>
          this.deps.isUnattended?.() === true || variant.workspaceRoot !== this.deps.workspaceRoot,
        isConfidentialWorkspace: this.deps.isConfidentialWorkspace,
        confirmContributorModel: this.deps.confirmContributorModel,
        store: variant.store,
        scheduleStore: variant.scheduleStore,
        ...(this.deps.uploadLedgerDir !== undefined && {
          uploadLedgerDir: this.deps.uploadLedgerDir,
        }),
        ...(this.deps.uploadExpiryDays !== undefined && {
          uploadExpiryDays: this.deps.uploadExpiryDays,
        }),
        ...(this.deps.attachedMedia !== undefined && { attachedMedia: this.deps.attachedMedia }),
        ...(this.deps.reservePaidExtra !== undefined && {
          reservePaidExtra: this.deps.reservePaidExtra,
        }),
        ...(this.deps.mediaConverterPath !== undefined && {
          mediaConverterPath: this.deps.mediaConverterPath,
        }),
        ...(this.deps.mediaAudioAction !== undefined && {
          mediaAudioAction: this.deps.mediaAudioAction,
        }),
        ...(this.deps.mediaJobExecutable !== undefined && {
          mediaJobExecutable: this.deps.mediaJobExecutable,
        }),
        ...(this.deps.mediaPrivateRoot !== undefined && {
          mediaPrivateRoot: this.deps.mediaPrivateRoot,
        }),
        subscriptionAccountId: this.deps.subscriptionAccountId,
        getAccountId: async () => {
          if (this.deps.getAccountId !== undefined) return await this.deps.getAccountId()
          if (this.deps.getBillingRoute !== undefined) {
            try {
              const route = await this.deps.getBillingRoute()
              if (route !== undefined) return route.accountId
            } catch (error: unknown) {
              this.deps.log.warn(
                `Billing route read failed (${failureForLog(error)}); trying the provider account`,
              )
              const fallback = await this.deps.getProviderAccountId?.()
              if (fallback !== undefined) return fallback
              throw error
            }
            return await this.deps.getProviderAccountId?.()
          }
          let key: string | undefined
          let refusal: Error | undefined
          try {
            key = await this.deps.getApiKey()
          } catch (error: unknown) {
            // A refused subscription key reads as no key here, so an
            // unrelated provider's own account can still make the host
            // ready; the turn path surfaces the refusal itself.
            this.deps.log.warn(`API key read failed (${failureForLog(error)}); reading as no key`)
            refusal = error instanceof Error ? error : new Error(String(error))
            key = undefined
          }
          if (key === undefined) {
            const fallback = await this.deps.getProviderAccountId?.()
            if (fallback !== undefined) return fallback
            // No provider account behind it: Meta-only use keeps the
            // refusal (with its fix) instead of a bare missing key.
            if (refusal !== undefined) throw refusal
            return
          }
          return createHash('sha256').update(key).digest('hex')
        },
        admitResponseAttempt: variant.admitResponseAttempt,
        noteResponseUsage: variant.noteResponseUsage,
        usageRecording:
          variant.usageRecording ??
          this.deps.usageRecording ??
          ModelApiBackendManager.usageRecording,
        usageScope: this.deps.usageScope ?? ModelApiBackendManager.usageScope,
        hasExternalPaidRecording: this.deps.hasExternalPaidRecording,
        usageKind: variant.usageKind,
        hasMetaCredential: this.deps.hasMetaCredential,
        isCredentialStoreDown: this.deps.isCredentialStoreDown,
        ...(this.deps.getBillingRoute !== undefined && {
          getBillingRoute: this.deps.getBillingRoute,
        }),
        ...(variant.budgetScope !== undefined && { budgetScope: variant.budgetScope }),
        describeEnvironment: variant.describeEnvironment,
        isPaidFeatureOn: variant.isPaidFeatureOn,
        notePaidUse: this.deps.notePaidUse,
        promptCacheRetention: this.deps.promptCacheRetention,
        sessionBudgetUsd: this.deps.sessionBudgetUsd,
        remainingModelCalls: this.deps.remainingModelCalls,
        showReplyUsage: this.deps.showReplyUsage,
        ...(this.deps.strictTools !== undefined && { strictTools: this.deps.strictTools }),
        ...(this.deps.parallelReads !== undefined && { parallelReads: this.deps.parallelReads }),
        ...(this.deps.webSearchMaxPerRequest !== undefined && {
          webSearchMaxPerRequest: this.deps.webSearchMaxPerRequest,
        }),
        ...(this.deps.hookMaxStopContinuations !== undefined && {
          hookMaxStopContinuations: this.deps.hookMaxStopContinuations,
        }),
        ...(this.deps.hookMaxRunningCommands !== undefined && {
          hookMaxRunningCommands: this.deps.hookMaxRunningCommands,
        }),
        ...(this.deps.subagentMaxConcurrent !== undefined && {
          subagentMaxConcurrent: this.deps.subagentMaxConcurrent,
        }),
        ...(this.deps.modelFacts !== undefined && { modelFacts: this.deps.modelFacts }),
        ...(this.deps.modelCapabilities !== undefined && {
          modelCapabilities: this.deps.modelCapabilities,
        }),
        ...(this.deps.argumentPreviewCapabilities !== undefined && {
          argumentPreviewCapabilities: this.deps.argumentPreviewCapabilities,
        }),
        ...((variant.outputCap !== undefined ||
          variant.ownsPaidBudget === true ||
          this.deps.modelOutputMaxTokens !== undefined) && {
          modelOutputMaxTokens: (modelId, resolved) =>
            variant.outputCap ??
            (variant.ownsPaidBudget
              ? TEAM_TRY_MAX_OUTPUT_TOKENS
              : (this.deps.modelOutputMaxTokens?.(modelId, resolved) ??
                MODEL_API_MAX_OUTPUT_TOKENS)),
        }),
        ...(this.deps.sideCallFormats !== undefined && {
          sideCallFormats: this.deps.sideCallFormats,
        }),
        ...(this.deps.forceSideCallTool !== undefined && {
          forceSideCallTool: this.deps.forceSideCallTool,
        }),
        ...(this.deps.repeatResultWitness !== undefined && {
          repeatResultWitness: this.deps.repeatResultWitness,
        }),
        ...(this.deps.outputContinuation !== undefined && {
          outputContinuation: this.deps.outputContinuation,
        }),

        legalScan: variant.legalScan,
        ideTools: variant.ideTools,
        // Attempt variants deliberately have no IDE tools; never hand hardware to a worker.
        getIdeTools: variant.getIdeTools,
        webFetch: variant.webFetch,
        browserCheck: variant.browserCheck,
        codeIntel: variant.codeIntel,
        isRepoMapInPrompt: variant.isRepoMapInPrompt,
        observationPacking: this.deps.isObservationPackingOn,
        fastPathOff: this.deps.isFastPathOff,
        maxToolOutputBytes: this.deps.maxToolOutputBytes,
        mcpDeferThresholdTokens: this.deps.mcpDeferThresholdTokens,
        mcpAlwaysLoadServers: this.deps.mcpAlwaysLoadServers,
        autoCompaction: this.deps.isAutoCompactionOn,
        compactionOverrides: this.deps.compactionOverrides,
        autoCompactionEvaluated: this.deps.autoCompactionEvaluated,
        shellKeepsDirectory: this.deps.isShellKeepsDirectoryOn,
        allowsPaidUse: variant.allowsPaidUse,
        allowsAccountPaidUse: this.deps.allowsPaidUse,
        isPaidUseRemembered: variant.isPaidUseRemembered,
        noteSubagentUsage: this.deps.noteSubagentUsage,
        isHooksEnabled: variant.isHooksEnabled,
        hookHttpAllowedHosts: variant.hookHttpAllowedHosts,
        isHookNetworkAllowed: this.deps.isHookNetworkAllowed,
        pluginHooks: this.deps.pluginHooks,
        memory: variant.memory,
        beforeTurnRuns: variant.beforeTurnRuns,
        afterTurnRuns: variant.afterTurnRuns,
        playbook: variant.playbook,
        noteReviewerUsage: this.deps.noteReviewerUsage,
        noteHookModelUsage: this.deps.noteHookModelUsage,
        hookModelDailyBudget: this.deps.hookModelDailyBudget,
        permissionSettings: variant.permissionSettings,
        verify: variant.verify,
        workspaceEdits: variant.workspaceEdits,
        sessionWorkspaceRoot: variant.sessionWorkspaceRoot,
        ...(variant.team !== undefined && {
          teamDecisionSource: variant.team.teamDecisionSource,
          teamRosterData: variant.team.teamRosterData,
          teamRunner: variant.team.teamRunner,
          isTeamInPlaceActive: variant.team.isTeamInPlaceActive,
        }),
      },
      autoCompaction: this.deps,
      hookSettingsPath: this.deps.hookSettingsPath,
      createMcpServers: variant.createMcpServers,
    })
    this.deps.log.info(variant.readyMessage)
    return host
  }

  private async build(): Promise<ModelApiHost> {
    const { workspaceRoot, createMcpServers } = this.deps
    if (workspaceRoot === undefined) {
      throw new Error(UI_TEXT.modelApiNeedsFolder)
    }
    return await this.createHost({
      workspaceRoot,
      verify: this.deps.verify,
      workspaceEdits: this.workspaceEdits,
      sessionWorkspaceRoot: this.deps.sessionWorkspaceRoot,
      permissionSettings: this.deps.permissionSettings,
      webFetch: this.deps.webFetch,
      browserCheck: this.deps.browserCheck,
      codeIntel: this.deps.codeIntel,
      isRepoMapInPrompt: this.deps.isRepoMapInPrompt,
      io: this.deps.io,
      store: typeof this.deps.store === 'function' ? this.deps.store() : this.deps.store,
      scheduleStore: this.deps.scheduleStore,
      describeEnvironment: this.deps.describeEnvironment,
      isPaidFeatureOn: this.deps.isPaidFeatureOn,
      legalScan: this.deps.legalScan,
      ideTools: this.deps.ideTools,
      getIdeTools: this.deps.getIdeTools,
      allowsPaidUse: this.deps.allowsPaidUse,
      isPaidUseRemembered: this.deps.isPaidUseRemembered,
      isHooksEnabled: this.deps.isHooksEnabled,
      hookHttpAllowedHosts: this.deps.hookHttpAllowedHosts,
      memory: this.deps.memory,
      beforeTurnRuns: this.deps.beforeTurnRuns,
      afterTurnRuns: this.deps.afterTurnRuns,
      playbook: this.deps.playbook,
      createMcpServers:
        createMcpServers === undefined
          ? undefined
          : (newPool) => createMcpServers(workspaceRoot, newPool),
      team: this.deps.team,
      readyMessage: modelApiReadyMessage(this.deps.readyProvider),
    })
  }

  private async worktreeHost(
    worktreeRoot: string,
    admitRequest: ResponseAttemptGuard,
    noteUsage: ((modelId: string, usage: SubagentUsage) => void) | undefined,
    budgetScope: OwnedSessionBudgetScope | undefined,
    kind: {
      readonly outputCap?: number | undefined
      readonly isIndependentPreview?: boolean
      /** Re-stamp this host's rows with the credential the attempt used (P2-4, teams only). */
      readonly restampQuota?: boolean | undefined
      readonly toolAllowlist?: readonly string[] | undefined
      readonly usageKind: 'bestOfN' | 'worker'
      readonly paidFeature: 'bestOfN' | 'teamWorkers'
      readonly budgetUnavailable: () => string
      readonly shellRefusal: string
      readonly readyMessage: string
      /** A team worker's file calls go through its task's root grant and role (RVCM963 1). */
      readonly fenceIo?: (io: ToolIo) => ToolIo
    },
  ): Promise<ModelApiHost> {
    // A finite cap requires the parent's owned journal; a temporary host
    // cannot create another allowance or save its transcript under the parent ID.
    if (
      budgetScope === undefined &&
      !kind.isIndependentPreview &&
      Usd.from(this.deps.sessionBudgetUsd()).compare(Usd.from(0)) !== 0
    ) {
      throw new Error(kind.budgetUnavailable())
    }
    const generation = this.generation
    const attemptVerify = this.deps.createAttemptVerify?.(worktreeRoot)
    // The credential the attempts use, carried from final admission (P2-4):
    // the recorder wrapper below re-stamps a bring-your-own model's rows
    // with it, never re-read after the response. One session per host, so
    // one stash per host is exact.
    const quota = teamQuotaStash()
    const attemptRecording = this.deps.usageRecording ?? ModelApiBackendManager.usageRecording
    const verify =
      attemptVerify === undefined ? undefined : { ...attemptVerify, checkCommands: () => [] }
    try {
      return await this.createHost({
        outputCap: kind.outputCap,
        ownsPaidBudget: kind.isIndependentPreview,
        toolAllowlist: kind.toolAllowlist,
        verify,
        workspaceEdits: new WorkspaceEdits(),
        sessionWorkspaceRoot: undefined,
        budgetScope,
        permissionSettings: this.deps.permissionSettings,
        webFetch: undefined,
        browserCheck: undefined,
        codeIntel: undefined,
        isRepoMapInPrompt: undefined,
        io: (kind.fenceIo ?? ((io: ToolIo) => io))({
          ...this.deps.io,
          listFiles: (signal) => this.deps.listAttemptFiles(worktreeRoot, signal),
          runShell: () => Promise.resolve(unstartedShell(kind.shellRefusal)),
        }),
        usageKind: kind.usageKind,
        noteResponseUsage: (modelId, usage) => {
          if (generation === this.generation) noteUsage?.(modelId, usage)
        },
        usageRecording:
          kind.restampQuota === true ? restampTeamQuota(attemptRecording, quota) : attemptRecording,
        admitResponseAttempt: Object.assign(
          (keyDigest: string | undefined) => {
            quota.noteAttempt(keyDigest)
            if (
              generation !== this.generation ||
              (budgetScope === undefined &&
                !kind.isIndependentPreview &&
                Usd.from(this.deps.sessionBudgetUsd()).compare(Usd.from(0)) !== 0) ||
              budgetScope?.isStillAllowed(
                keyDigest === undefined ? undefined : payerCredentialSchema.parse(keyDigest),
              ) === false
            ) {
              throw new Error(kind.budgetUnavailable())
            }
            admitRequest(keyDigest)
          },
          {
            paidFeature: kind.paidFeature,
            ...(admitRequest.paidRequest !== undefined && {
              paidRequest: admitRequest.paidRequest,
            }),
            ...(admitRequest.prepare !== undefined && { prepare: admitRequest.prepare }),
            ...(admitRequest.reserveUsage !== undefined && {
              reserveUsage: admitRequest.reserveUsage,
            }),
            onRequestStarted: () => {
              admitRequest.onRequestStarted?.()
            },
          },
        ),
        workspaceRoot: worktreeRoot,
        store: undefined,
        scheduleStore: undefined,
        describeEnvironment: () => this.deps.describeAttemptEnvironment(worktreeRoot),
        isPaidFeatureOn: () => false,
        legalScan: undefined,
        ideTools: undefined,
        allowsPaidUse: () => Promise.resolve(false),
        isPaidUseRemembered: () => false,
        isHooksEnabled: () => false,
        hookHttpAllowedHosts: undefined,
        memory: undefined,
        beforeTurnRuns: undefined,
        afterTurnRuns: undefined,
        playbook: undefined,
        createMcpServers: undefined,
        readyMessage: kind.readyMessage,
      })
    } catch (error: unknown) {
      verify?.dispose?.()
      throw error
    }
  }

  public judgeConnection(sessionId: string, turnId: string) {
    return this.host?.judgeConnection(sessionId, turnId)
  }

  /**
  A host rooted in a best-of-N worktree (M77, PLAN.md D49): the attempt's
  own conversations, confined to it. No durable sessions, no schedules, no
  MCP servers, no hooks, no memory and no paid tools: an attempt's billed
  surface is exactly the run's quoted token rates, and nothing in it can
  open the paid-use popup. No shell either, so no configured checks: a
  command's working folder confines nothing, and in Bypass or under a
  standing rule a command (or a check running files the model wrote)
  could change the main checkout (the review of PR #89). Closed by the
  run when the attempt settles.
  */
  public streamLegalExplanation(
    body: CreateResponseBody,
    signal: AbortSignal,
    guard: ResponseAttemptGuard,
  ): AsyncIterable<StreamEvent> {
    const stream = this.loadBundle().streamLegalExplanation
    if (stream === undefined) throw new Error(UI_TEXT.legalExplainUnavailable)
    return stream(
      {
        fetch: this.deps.fetch,
        baseUrl: MODEL_API_BASE_URL,
        apiKey: this.deps.getApiKey,
        sleep: this.deps.sleep,
        now: this.deps.now,
        random: this.deps.random,
        log: this.deps.log,
      },
      body,
      signal,
      guard,
      UI_TEXT,
      uiLocale(),
    )
  }

  public async buildAttemptHost(
    worktreeRoot: string,
    admitRequest: ResponseAttemptGuard,
    noteUsage?: (modelId: string, usage: SubagentUsage) => void,
    budgetScope?: OwnedSessionBudgetScope,
  ): Promise<ModelApiHost> {
    return await this.worktreeHost(worktreeRoot, admitRequest, noteUsage, budgetScope, {
      usageKind: 'bestOfN',
      paidFeature: 'bestOfN',
      budgetUnavailable: () => UI_TEXT.bestOfNBudgetUnavailable,
      shellRefusal: MODEL_TEXT.shellBestOfNAttempt,
      readyMessage: 'Model API attempt host ready in its worktree',
    })
  }

  /**
  A team worker's host (M96 lane W, C-M96-3): the same confinement as a
  best-of-N attempt (files only, rooted in the task's own copy), billed and
  recorded as the paid feature `teamWorkers`.
  */
  public async buildTeamWorkerHost(
    worktreeRoot: string,
    admitRequest: ResponseAttemptGuard,
    noteUsage: (modelId: string, usage: SubagentUsage) => void,
    budgetScope: OwnedSessionBudgetScope | undefined,
    fenceIo: (io: ToolIo) => ToolIo,
    outputCap?: number,
  ): Promise<ModelApiHost> {
    return await this.worktreeHost(worktreeRoot, admitRequest, noteUsage, budgetScope, {
      usageKind: 'worker',
      paidFeature: 'teamWorkers',
      budgetUnavailable: () => UI_TEXT.teamBudgetUnavailable,
      shellRefusal: MODEL_TEXT.shellTeamWorker,
      readyMessage: 'Model API team worker host ready in its working copy',
      fenceIo,
      outputCap,
      restampQuota: true,
    })
  }

  /** One paid planning turn, without tools or any worker dispatch. */
  public async buildTeamTryHost(root: string, guard: ResponseAttemptGuard): Promise<ModelApiHost> {
    return await this.worktreeHost(root, guard, undefined, undefined, {
      isIndependentPreview: true,
      toolAllowlist: [],
      usageKind: 'worker',
      paidFeature: 'teamWorkers',
      budgetUnavailable: () => UI_TEXT.teamBudgetUnavailable,
      shellRefusal: MODEL_TEXT.shellTeamWorker,
      readyMessage: 'Model API team planning preview ready',
      restampQuota: true,
    })
  }

  public async bestOfNBudgetScope(
    sessionId: string | undefined,
  ): Promise<OwnedSessionBudgetScope | undefined> {
    const generation = this.generation
    const scope =
      sessionId === undefined ? undefined : await this.host?.getOwnedBudgetScope(sessionId)
    if (generation !== this.generation) throw new BestOfNError('contextChanged')
    if (scope === undefined && Usd.from(this.deps.sessionBudgetUsd()).compare(Usd.from(0)) !== 0)
      throw new BestOfNError('budgetUnavailable')
    return scope
  }

  /** Hash-only identity, without starting the host or requiring a workspace. */
  public readUsageBudgets(): Promise<UsageBudgetRead[]> {
    return this.host?.readUsageBudgets() ?? Promise.resolve([])
  }

  public async accountId(): Promise<PayerCredential | undefined> {
    let key: string | undefined
    try {
      key = await (this.deps.getPaidApiKey ?? this.deps.getApiKey)()
    } catch (error: unknown) {
      // A refused subscription key reads as no key here; the turn path
      // surfaces the refusal itself, and paid scopes stay unavailable.
      this.deps.log.warn(`Paid key read failed (${failureForLog(error)}); paid scopes stay off`)
      const provider = await this.deps.getProviderAccountId?.()
      return provider === undefined ? undefined : payerCredentialSchema.parse(provider)
    }
    const provider = key === undefined ? await this.deps.getProviderAccountId?.() : undefined
    if (key !== undefined)
      return payerCredentialSchema.parse(createHash('sha256').update(key).digest('hex'))
    return provider === undefined ? undefined : payerCredentialSchema.parse(provider)
  }

  /** The host, created on first use with the stored sessions read. Rejects without a workspace. */
  public ensureHost(): Promise<ModelApiHost> {
    this.deps.assertWorkspaceCurrent?.()
    if (this.host !== undefined) {
      return Promise.resolve(this.host)
    }
    this.building ??= this.buildOnce(this.generation)
    return this.building
  }

  public get isRunning(): boolean {
    return this.host !== undefined || this.building !== undefined
  }

  /** The MCP servers as the running host has them; undefined before it is built (M50). */
  public mcpSnapshot(): McpPoolSnapshot | undefined {
    return this.host?.mcpSnapshot()
  }

  /** Accepts one server's held-back tool text on the running host (SEC-MCP-PIN). */
  public async acceptMcpTools(server: string): Promise<boolean> {
    return (await this.host?.acceptMcpTools(server)) ?? false
  }

  /** A skill file changed: the running host re-reads its catalogue. */
  public async refreshSkills(): Promise<void> {
    await this.host?.refreshSkills()
  }

  /** Host-origin writes notify without loading a backend or reading its key. */
  public captureExternalEditOwner(session: AgentSession): WorkspaceEditRecorder | undefined {
    return this.host?.externalEditRecorder(session)
  }

  /** Notices use the recorder captured before asynchronous lookup/confirmation. */
  public beginExternalEdit(
    record: WorkspaceEditRecorder | undefined,
    files: readonly EditedFile[],
  ): (wasWritten: boolean) => void {
    const completions: (() => void)[] = []
    try {
      for (const file of files) {
        completions.push(this.workspaceEdits.beginEdit(file, [file.relative]))
      }
    } catch (error: unknown) {
      cancelExternalEdits(completions)
      throw error
    }
    return (wasWritten) => {
      try {
        if (wasWritten) {
          for (const file of files) {
            record?.(file)
          }
        }
      } finally {
        for (const complete of completions) {
          complete()
        }
      }
    }
  }

  /** Closes the host; one still being built closes itself when it is ready. */
  public async dispose(): Promise<void> {
    this.generation += 1
    const { host } = this
    this.host = undefined
    this.building = undefined
    await host?.close()
  }
}
