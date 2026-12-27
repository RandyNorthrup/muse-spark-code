// Real-code workflow coverage for src/host/models/modelsQuickPick.ts and
// src/host/models/sessionBudget.ts (zero vault/credential-store imports).
import { describe, expect, it } from 'vitest'
import { UI_TEXT } from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'
import type { PickItem } from '../../src/host/commands/pickItem'
import {
  originOf,
  runAddProviderQuickPick,
  type ProviderQuickPickUi,
} from '../../src/host/models/modelsQuickPick'
import {
  createSessionBudgetConfig,
  type SessionBudgetConfigSource,
  type SessionBudgetScope,
} from '../../src/host/models/sessionBudget'
import type {
  AddressCheck,
  KeyTestResult,
  ModelSuggestion,
  PresetInfo,
  ProviderEntry,
  ProviderModelRow,
} from '../../src/host/providers/providerPorts'
import type { WizardDraft, WizardSaveOutcome } from '../../src/host/providers/wizardSave'
import type { ProvidersHost } from '../../src/host/vscode/providers/providersHost'

const PRESETS: readonly PresetInfo[] = [
  {
    id: 'openrouter',
    name: 'OpenRouter',
    description: 'Router across models',
    kind: 'aggregator',
    origin: 'https://openrouter.ai/api/v1',
    format: 'chat',
    auth: 'apiKey',
    keyHint: 'API key',
    keyPage: 'https://openrouter.ai/keys',
    freeTest: 'modelsList',
    connectLabel: 'Connect OpenRouter account',
    localProbes: [],
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    description: 'Inference providers',
    kind: 'cloud',
    origin: 'https://router.huggingface.co/v1',
    format: 'chat',
    auth: 'apiKey',
    keyHint: 'Token',
    keyPage: 'https://huggingface.co/settings/tokens',
    freeTest: 'oneToken',
    connectLabel: 'Connect Hugging Face account',
    localProbes: [],
  },
  {
    id: 'custom',
    name: 'Custom server',
    description: 'Your own endpoint',
    kind: 'cloud',
    origin: '',
    format: 'chat',
    auth: 'apiKey',
    keyHint: 'Bearer key',
    keyPage: 'https://example.invalid/keys',
    freeTest: 'modelsList',
    localProbes: [],
  },
  {
    id: 'ollama',
    name: 'Ollama',
    description: 'Local runtime',
    kind: 'local',
    origin: '',
    format: 'ollama',
    auth: 'none',
    keyHint: '',
    keyPage: '',
    freeTest: 'none',
    localProbes: [],
  },
]

const SAMPLE_ROWS: readonly ProviderModelRow[] = [
  {
    id: 'model-a',
    label: 'Model A',
    toolCapable: true,
    vision: true,
    reasoning: false,
    context: 64_000,
    priceFingerprint: 'fp-a',
    isFree: false,
    isLocal: false,
  },
  {
    id: 'model-b',
    label: 'Model B',
    toolCapable: true,
    vision: false,
    reasoning: true,
    context: undefined,
    priceFingerprint: 'fp-b',
    isFree: true,
    isLocal: true,
  },
]

function unimplemented(): never {
  throw new Error('unexpected ProvidersHost call')
}

function makeBudget(isWorkspace = false) {
  let current: unknown = 5
  let lastScope: SessionBudgetScope = isWorkspace ? 'workspace' : 'global'
  const warnings: string[] = []
  const source: SessionBudgetConfigSource = {
    get: () => current,
    inspect: () => (isWorkspace ? { workspaceValue: current } : {}),
    update: (_section, value, scope) => {
      current = value
      lastScope = scope
      return Promise.resolve()
    },
  }
  const config = createSessionBudgetConfig(source, {
    trace: () => undefined,
    info: () => undefined,
    warn: (message: string) => {
      warnings.push(message)
    },
    error: () => undefined,
  })
  return {
    config,
    warnings,
    setCurrent: (next: unknown) => {
      current = next
    },
    getCurrent: () => current,
    getLastScope: () => lastScope,
  }
}

interface HostOptions {
  readonly addressCheck?: AddressCheck
  readonly testResult?: KeyTestResult
  readonly rows?: readonly ProviderModelRow[]
  readonly suggestion?: ModelSuggestion | undefined
  readonly oauthKey?: string | undefined
  readonly pastedKey?: string | undefined
  readonly saveHandler?: (draft: WizardDraft, callIndex: number) => WizardSaveOutcome
}

function makeProvidersHost(options: HostOptions = {}) {
  const saved: WizardDraft[] = []
  let discarded = 0
  let storedProviders: ProviderEntry[] = []

  const host: ProvidersHost = {
    providers: () => Promise.resolve(storedProviders),
    defaultModel: () => Promise.resolve(undefined),
    updateProvider: unimplemented,
    storedCredential: unimplemented,
    credentialSnapshot: unimplemented,
    preset: (id) => PRESETS.find((candidate) => candidate.id === id),
    presetIds: () => PRESETS.map((candidate) => candidate.id),
    suggestedPreset: () => undefined,
    confirmAddress: () => Promise.resolve(options.addressCheck ?? { kind: 'ok' }),
    promptForKey: () => Promise.resolve(options.pastedKey),
    manageHeaders: unimplemented,
    testCredential: () => Promise.resolve(options.testResult ?? { kind: 'ok', models: 2 }),
    testStoredCredential: unimplemented,
    providerStates: unimplemented,
    scan: unimplemented,
    scanDraft: () =>
      Promise.resolve({
        rows: options.rows ?? SAMPLE_ROWS,
        diff: undefined,
        fromCache: false,
      }),
    cancelScan: () => false,
    cachedScans: () => Promise.resolve([]),
    remove: unimplemented,
    undoRemove: unimplemented,
    completePendingRemovals: () => Promise.resolve(),
    exportConfig: unimplemented,
    previewImport: unimplemented,
    importConfig: unimplemented,
    discardOpenRouterKey: () => {
      discarded += 1
    },
    connectOpenRouter: () =>
      Promise.resolve(options.oauthKey === undefined ? undefined : { key: options.oauthKey }),
    connectHuggingFace: () =>
      Promise.resolve(options.oauthKey === undefined ? undefined : { key: options.oauthKey }),
    openRouterUsage: () => Promise.resolve(undefined),
    probe: () => Promise.resolve([]),
    suggestDefaultModel: () => options.suggestion,
    suggestSessionBudget: () => undefined,
    saveDraft: (draft) => {
      saved.push(draft)
      storedProviders = [draft.provider]
      const index = saved.length - 1
      if (options.saveHandler !== undefined) {
        return Promise.resolve(options.saveHandler(draft, index))
      }
      return Promise.resolve({
        providerId: draft.provider.id,
        modelRef: draft.defaultModel,
        composerSet: true,
        sessionBudgetUsd: draft.sessionBudgetUsd,
        receipts: [UI_TEXT.providerKeySaved],
      })
    },
  }

  return { host, saved, getDiscarded: () => discarded }
}

interface UiScript {
  readonly pickOne?: readonly (string | undefined)[]
  readonly pickMany?: readonly (readonly string[] | undefined)[]
  readonly inputText?: readonly (string | undefined)[]
  readonly confirmSave?: readonly boolean[]
}

function makeScriptedUi(script: UiScript) {
  let oneIdx = 0
  let manyIdx = 0
  let inputIdx = 0
  let confirmIdx = 0
  const errors: string[] = []
  const notices: string[] = []
  const validations: (string | undefined)[] = []

  const ui: ProviderQuickPickUi = {
    pickOne: (_items: readonly PickItem[]) => Promise.resolve(script.pickOne?.[oneIdx++]),
    pickMany: () => Promise.resolve(script.pickMany?.[manyIdx++]),
    inputText: (opts) => {
      const next = script.inputText?.[inputIdx++]
      if (next !== undefined && opts.validate !== undefined) {
        validations.push(opts.validate(next))
      }
      return Promise.resolve(next)
    },
    confirmSave: () => Promise.resolve(script.confirmSave?.[confirmIdx++] ?? false),
    showError: (message) => {
      errors.push(message)
    },
    showNotice: (message) => {
      notices.push(message)
    },
  }

  return { ui, errors, notices, validations }
}

describe('modelsQuickPick and sessionBudget workflows', () => {
  it('parses originOf for valid URLs and preserves invalid address text', () => {
    expect(originOf('https://api.example.com/v1/models')).toBe('https://api.example.com')
    expect(originOf('not a valid url')).toBe('not a valid url')
  })

  it('completes custom provider setup with token-limit validation, changed default model, and budget retry', async () => {
    const budget = makeBudget(true)
    const { host, saved } = makeProvidersHost({
      addressCheck: { kind: 'private', address: 'https://internal.local/v1' },
      testResult: { kind: 'paid', cost: '$0.0001' },
      pastedKey: 'test-key-value',
      suggestion: { value: 'model-a', reason: 'Recommended' },
      saveHandler: (draft, index) =>
        index === 0
          ? {
              providerId: draft.provider.id,
              modelRef: draft.defaultModel,
              composerSet: false,
              sessionBudgetUsd: draft.sessionBudgetUsd,
              receipts: [UI_TEXT.providerKeySaved],
              budget: {
                status: 'conflict',
                effectiveUsd: Usd.from('8').toAmount(),
                error: 'Budget changed concurrently',
              },
            }
          : {
              providerId: draft.provider.id,
              modelRef: draft.defaultModel,
              composerSet: true,
              sessionBudgetUsd: draft.sessionBudgetUsd,
              receipts: [UI_TEXT.providerKeySaved],
            },
    })

    const scripted = makeScriptedUi({
      pickOne: ['custom', 'responses', 'change', 'model-b'],
      pickMany: [['model-a', 'model-b']],
      // Address, model-a context (invalid then valid), model-a output (> max then valid),
      // model-b context, model-b output, session budget (invalid then valid 12.5)
      inputText: [
        'https://internal.local/v1',
        'bad-count',
        '64000',
        '99999',
        '8000',
        '32000',
        '4000',
        'not-usd',
        '12,5',
      ],
      confirmSave: [true, true],
    })

    const outcome = await runAddProviderQuickPick({
      providers: host,
      isRemote: false,
      ui: scripted.ui,
      sessionBudget: budget.config,
    })

    expect(outcome).toEqual({
      providerId: 'custom',
      modelRef: 'custom/model-b',
      sessionBudgetUsd: Usd.from('12.5').toAmount(),
    })
    expect(saved).toHaveLength(2)
    expect(saved[0]?.provider.privateNetwork).toBe(true)
    expect(saved[0]?.provider.format).toBe('responses')
    expect(saved[0]?.provider.modelLimits).toEqual({
      'model-a': { contextTokens: 64_000, outputTokens: 8000 },
      'model-b': { contextTokens: 32_000, outputTokens: 4000 },
    })
    expect(saved[1]?.editing).toBe(true)
    expect(scripted.errors).toContain(UI_TEXT.customLimitsOutputCap)
    expect(scripted.errors).toContain(UI_TEXT.wizardSessionBudgetInvalid)
    expect(scripted.notices.length).toBeGreaterThanOrEqual(2)
  })

  it('runs local no-auth setup with context-window prompt and handles OAuth connect + discard on cancel', async () => {
    // 1. Local no-auth server (ollama)
    const localBudget = makeBudget(false)
    const localHost = makeProvidersHost({
      rows: [SAMPLE_ROWS[0]!],
      suggestion: { value: 'model-a', reason: 'Fast local' },
    })
    const localUi = makeScriptedUi({
      pickOne: ['ollama', 'accept'],
      pickMany: [['model-a']],
      inputText: ['http://127.0.0.1:11434', '65536', '5'],
      confirmSave: [true],
    })
    const localResult = await runAddProviderQuickPick({
      providers: localHost.host,
      isRemote: false,
      ui: localUi.ui,
      sessionBudget: localBudget.config,
    })
    expect(localResult).toEqual({
      providerId: 'ollama',
      modelRef: 'ollama/model-a',
      sessionBudgetUsd: undefined,
    })
    expect(localHost.saved[0]?.provider.modelLimits?.['model-a']).toEqual({
      contextTokens: 65_536,
      outputTokens: 65_536,
    })

    // 2. OpenRouter OAuth connect where user cancels save -> discardOpenRouterKey called
    const oauthHost = makeProvidersHost({
      oauthKey: 'oauth-session-token',
      suggestion: undefined,
    })
    const oauthUi = makeScriptedUi({
      pickOne: ['openrouter', 'connect'],
      pickMany: [['model-a']],
      inputText: ['5'],
      confirmSave: [false],
    })
    expect(
      await runAddProviderQuickPick({
        providers: oauthHost.host,
        isRemote: false,
        ui: oauthUi.ui,
        sessionBudget: localBudget.config,
      }),
    ).toBeUndefined()
    expect(oauthHost.getDiscarded()).toBe(1)

    // 3. Hugging Face OAuth connect when cancelled at OAuth step
    const hfHost = makeProvidersHost({ oauthKey: undefined })
    const hfUi = makeScriptedUi({ pickOne: ['huggingface', 'connect'] })
    expect(
      await runAddProviderQuickPick({
        providers: hfHost.host,
        isRemote: true,
        ui: hfUi.ui,
        sessionBudget: localBudget.config,
      }),
    ).toBeUndefined()
  })

  it('handles address refusal, failed key test, empty scan, save notice errors, and invalid local context window', async () => {
    const budget = makeBudget(false)

    // Refused address
    const refusedHost = makeProvidersHost({ addressCheck: { kind: 'refused', detail: 'blocked' } })
    const refusedUi = makeScriptedUi({ pickOne: ['openrouter'] })
    expect(
      await runAddProviderQuickPick({
        providers: refusedHost.host,
        isRemote: false,
        ui: refusedUi.ui,
        sessionBudget: budget.config,
      }),
    ).toBeUndefined()
    expect(refusedUi.errors).toHaveLength(1)

    // Failed credential test
    const failedTestHost = makeProvidersHost({
      pastedKey: 'bad-key',
      testResult: { kind: 'failed', detail: '401 unauthorized' },
    })
    const failedTestUi = makeScriptedUi({ pickOne: ['openrouter', 'paste'] })
    expect(
      await runAddProviderQuickPick({
        providers: failedTestHost.host,
        isRemote: false,
        ui: failedTestUi.ui,
        sessionBudget: budget.config,
      }),
    ).toBeUndefined()
    expect(failedTestUi.errors[0]).toContain('401 unauthorized')

    // Empty scan
    const emptyScanHost = makeProvidersHost({ pastedKey: 'good-key', rows: [] })
    const emptyScanUi = makeScriptedUi({ pickOne: ['openrouter', 'paste'] })
    expect(
      await runAddProviderQuickPick({
        providers: emptyScanHost.host,
        isRemote: false,
        ui: emptyScanUi.ui,
        sessionBudget: budget.config,
      }),
    ).toBeUndefined()
    expect(emptyScanUi.errors).toHaveLength(1)

    // Invalid local context window
    const badLocalHost = makeProvidersHost({ rows: [SAMPLE_ROWS[0]!] })
    const badLocalUi = makeScriptedUi({
      pickOne: ['ollama'],
      pickMany: [['model-a']],
      inputText: ['http://127.0.0.1:11434', '0'],
    })
    expect(
      await runAddProviderQuickPick({
        providers: badLocalHost.host,
        isRemote: false,
        ui: badLocalUi.ui,
        sessionBudget: budget.config,
      }),
    ).toBeUndefined()
    expect(badLocalUi.errors).toContain(UI_TEXT.localContextWindowInvalid)

    // Save notice returned -> shows error and returns undefined
    const noticeHost = makeProvidersHost({
      pastedKey: 'good-key',
      saveHandler: (draft) => ({
        providerId: draft.provider.id,
        modelRef: draft.defaultModel,
        composerSet: false,
        sessionBudgetUsd: draft.sessionBudgetUsd,
        notice: 'Provider write failed',
        failedStep: 'credential',
      }),
    })
    const noticeUi = makeScriptedUi({
      pickOne: ['openrouter', 'paste'],
      pickMany: [['model-a']],
      inputText: ['5'],
      confirmSave: [true],
    })
    expect(
      await runAddProviderQuickPick({
        providers: noticeHost.host,
        isRemote: false,
        ui: noticeUi.ui,
        sessionBudget: budget.config,
      }),
    ).toBeUndefined()
    expect(noticeUi.errors).toContain('Provider write failed')
  })
})
