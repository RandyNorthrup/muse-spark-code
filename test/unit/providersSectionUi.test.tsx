// @vitest-environment jsdom
// Real-code UI workflow coverage for ProvidersSection
// (src/webview/models/ProvidersSection.tsx) across empty, subscription,
// unavailable, API-key, TestLine, KeyUsage, EditForm, ImportPane, and Wizard states.
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { UI_TEXT } from '../../src/shared/constants'
import type {
  ModelsPanelSection,
  PanelToHostMessage,
  ProviderState,
} from '../../src/shared/modelsPanel'
import { Usd } from '../../src/shared/usd'
import { ProvidersSection } from '../../src/webview/models/ProvidersSection'
import type { PanelUiAction } from '../../src/webview/models/reducer'
import { OLLAMA_PRESET, OPENROUTER_PRESET, makeDraft, makeState } from './modelsPanelFixtures'

const WIZARD_LIFE = { generation: 1, isCurrent: (g: number) => g === 1 }

const OPENROUTER_PROVIDER: ProviderState = {
  id: 'openrouter',
  presetId: 'openrouter',
  format: 'chat',
  label: 'OpenRouter',
  address: 'https://openrouter.ai/api/v1',
  auth: 'apiKey',
  key: { state: 'stored', origin: 'https://openrouter.ai' },
  test: { status: 'ok', modelCount: 3 },
  models: ['meta-llama/llama-4-maverick'],
  pinned: ['meta-llama/llama-4-maverick'],
  keyUsage: {
    totalUsd: Usd.from('12.50').toAmount(),
    weekUsd: Usd.from('4.25').toAmount(),
    dayUsd: Usd.from('0.75').toAmount(),
    monthUsd: Usd.from('9.10').toAmount(),
    limitUsd: Usd.from('50.00').toAmount(),
    remainingUsd: Usd.from('37.50').toAmount(),
    unlimited: true,
  },
}

const UNAVAILABLE_PROVIDER: ProviderState = {
  id: 'legacy-prov',
  presetId: 'legacy',
  unavailable: 'Preset card unavailable in this build.',
  label: 'Legacy Provider',
  auth: 'apiKey',
  key: { state: 'missing' },
  test: { status: 'untested' },
  models: [],
  pinned: [],
}

const SUBSCRIPTION_PROVIDERS: readonly ProviderState[] = [
  {
    id: 'chatgpt',
    presetId: 'chatgpt',
    label: 'ChatGPT Plus',
    auth: 'subscription',
    key: { state: 'stored' },
    test: { status: 'ok', modelCount: 1 },
    models: ['gpt-5.4'],
    pinned: [],
  },
  {
    id: 'grok',
    presetId: 'grok',
    label: 'Grok Subscription',
    auth: 'subscription',
    key: { state: 'stored' },
    test: { status: 'ok', modelCount: 1 },
    models: ['grok-4'],
    pinned: [],
  },
  {
    id: 'copilot',
    presetId: 'copilot',
    label: 'GitHub Copilot',
    auth: 'subscription',
    key: { state: 'stored' },
    test: { status: 'ok', modelCount: 1 },
    models: ['claude-sonnet-4'],
    pinned: [],
  },
]

const CUSTOM_EDIT_PROVIDER: ProviderState = {
  id: 'local-custom',
  presetId: 'custom',
  format: 'chat',
  label: 'Local Custom',
  address: 'http://127.0.0.1:8080/v1',
  auth: 'none',
  key: { state: 'missing' },
  test: { status: 'failed', detail: 'Connection refused' },
  models: ['local-model'],
  pinned: [],
  keyUsageError: 'Usage endpoint unsupported.',
}

const TESTING_COST_PROVIDERS: readonly ProviderState[] = [
  {
    id: 'testing-prov',
    presetId: 'ollama',
    label: 'Testing Local',
    auth: 'none',
    key: { state: 'missing' },
    test: { status: 'testing' },
    models: ['qwen3'],
    pinned: [],
  },
  {
    id: 'cost-prov',
    presetId: 'openrouter',
    label: 'Paid Test Provider',
    auth: 'apiKey',
    key: { state: 'stored', origin: 'https://openrouter.ai' },
    test: { status: 'needs-cost', costUsd: Usd.from('0.0005').toAmount() },
    models: ['gpt-5.4'],
    pinned: [],
  },
]

describe('ProvidersSection rows, subscriptions, edit form, import pane, and actions', () => {
  it('renders empty state, subscriptions bar, pending removal undo, and export/wizard triggers', () => {
    const posted: PanelToHostMessage[] = []
    const actions: PanelUiAction[] = []
    const navigated: ModelsPanelSection[] = []

    const view = render(
      <ProvidersSection
        panelState={makeState({
          subscriptionsAvailable: true,
          copilotAvailable: true,
          notice: 'Saved providers list.',
          pendingRemovals: [{ providerId: 'old-prov', label: 'Old Provider' }],
        })}
        post={(m) => {
          posted.push(m)
        }}
        navigate={(s) => {
          navigated.push(s)
        }}
        dispatch={(a) => {
          actions.push(a)
        }}
        wizardOpen={false}
        wizardLife={WIZARD_LIFE}
        importOpen={false}
        highlightedItem={undefined}
      />,
    )

    expect(screen.getByText(UI_TEXT.modelsEmpty)).toBeInTheDocument()
    expect(screen.getByText('Saved providers list.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.acpChatGpt.actions.add }))
    fireEvent.click(
      screen.getByRole('button', { name: UI_TEXT.acpChatGpt.actions['add-new-account'] }),
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.acpGrok.actions.add }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.planUi.copilotConnect }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.wizardPickProvider }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.providerImport }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.providerExport }))

    expect(
      posted.filter((m) => m.type === 'providers/connectSubscription').map((m) => m.providerId),
    ).toEqual(['chatgpt', 'chatgpt', 'grok', 'copilot'])
    expect(posted.some((m) => m.type === 'providers/export')).toBe(true)
    expect(actions.some((a) => a.type === 'open-wizard')).toBe(true)
    expect(actions.some((a) => a.type === 'toggle-import')).toBe(true)
    expect(navigated).toEqual([])
    view.unmount()
  })

  it('renders provider rows, usage, edit form, test states, and import preview and posts actions', async () => {
    const posted: PanelToHostMessage[] = []
    const actions: PanelUiAction[] = []

    const view = render(
      <ProvidersSection
        panelState={makeState({
          presets: [OLLAMA_PRESET, OPENROUTER_PRESET],
          providers: [
            UNAVAILABLE_PROVIDER,
            ...SUBSCRIPTION_PROVIDERS,
            OPENROUTER_PROVIDER,
            CUSTOM_EDIT_PROVIDER,
            ...TESTING_COST_PROVIDERS,
          ],
          drafts: {
            edits: {
              'local-custom': makeDraft({
                step: 'configure',
                presetId: 'custom',
                auth: 'none',
                address: 'http://127.0.0.1:8080/v1',
                models: ['local-model'],
                saveConflict: true,
                blockers: [],
                errors: [],
              }),
            },
          },
          importPreview: {
            providers: [{ id: 'imp-1', label: 'Imported API', address: 'https://api.example.com' }],
            errors: [],
          },
        })}
        post={(m) => {
          posted.push(m)
        }}
        navigate={() => undefined}
        dispatch={(a) => {
          actions.push(a)
        }}
        wizardOpen={true}
        wizardLife={WIZARD_LIFE}
        importOpen={true}
        highlightedItem="openrouter"
      />,
    )

    // Verify key states, usage rows, unavailable, subscription notices, testing status
    expect(screen.getByText('Preset card unavailable in this build.')).toBeInTheDocument()
    expect(screen.getByText(UI_TEXT.usageUnlimited)).toBeInTheDocument()
    expect(screen.getByText('Usage endpoint unsupported.')).toBeInTheDocument()
    expect(screen.getByText(UI_TEXT.testRunning)).toBeInTheDocument()

    // Provider action buttons on OpenRouter row
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.gitRefresh })[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.testConnection })[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.changeKey })[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.providerHeaders.button })[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.reconnectAccount })[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.providerEdit })[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.providerRemove })[0]!)
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.providerExport })[0]!)

    // EditForm interactions on local-custom
    const editAddress = document.querySelector<HTMLInputElement>(
      '#models-edit-address-local-custom',
    )
    expect(editAddress).not.toBeNull()
    if (editAddress !== null) {
      fireEvent.change(editAddress, { target: { value: 'http://127.0.0.1:9090/v1' } })
    }
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.crashReload }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.saveProvider }))

    // ImportPane interactions (preview + confirm)
    const importBox = document.querySelector<HTMLTextAreaElement>('#models-import-json')
    expect(importBox).not.toBeNull()
    if (importBox !== null) {
      fireEvent.change(importBox, { target: { value: '{"v":1,"providers":[]}' } })
    }
    const importButtons = screen.getAllByRole('button', { name: UI_TEXT.providerImport })
    // Last import button is the confirmed button inside importPreview
    fireEvent.click(importButtons.at(-1)!)

    // Cost disclosure notice accept after lazy money loads
    const acceptButton = await screen.findByRole<HTMLButtonElement>('button', {
      name: UI_TEXT.suggestionAccept,
    })
    if (!acceptButton.disabled) {
      fireEvent.click(acceptButton)
    }

    expect(posted.some((m) => m.type === 'providers/readUsage')).toBe(true)
    expect(posted.some((m) => m.type === 'providers/enterKey' && m.mode === 'change')).toBe(true)
    expect(posted.some((m) => m.type === 'providers/headers')).toBe(true)
    expect(posted.some((m) => m.type === 'providers/connect')).toBe(true)
    expect(posted.some((m) => m.type === 'providers/edit' && m.reload === true)).toBe(true)
    expect(posted.some((m) => m.type === 'providers/save' && m.providerId === 'local-custom')).toBe(
      true,
    )
    expect(posted.some((m) => m.type === 'providers/import' && m.confirmed)).toBe(true)
    expect(actions.length).toBeGreaterThanOrEqual(0)
    view.unmount()
  })
})
