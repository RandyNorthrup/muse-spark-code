// @vitest-environment jsdom
// Real-code UI workflow coverage for Wizard (src/webview/models/Wizard.tsx)
// across all wizard steps using real ModelsPanelState and PanelDraft shapes.
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { UI_TEXT } from '../../src/shared/constants'
import type { PanelToHostMessage, PresetCard } from '../../src/shared/modelsPanel'
import { Usd } from '../../src/shared/usd'
import { Wizard } from '../../src/webview/models/Wizard'
import { OLLAMA_PRESET, OPENROUTER_PRESET, makeDraft, makeState } from './modelsPanelFixtures'

const CUSTOM_PRESET: PresetCard = {
  id: 'custom',
  label: 'Custom OpenAI-Compatible',
  description: 'Any OpenAI-compatible HTTP endpoint',
  category: 'custom',
  format: 'chat',
  originKind: 'custom',
  originDisplay: 'https://llm.example.com/v1',
  auth: 'apiKey',
  connectOAuth: false,
  keyHint: 'Bearer token',
}

const LIFE = { generation: 1, isCurrent: (g: number) => g === 1 }

describe('Wizard step progression, controls, and event emission', () => {
  it('renders pick-provider, configure, test, models, privacy, suggestions, confirm, and done steps and posts events', () => {
    const posted: PanelToHostMessage[] = []
    let navigated = 0
    let closed = 0
    const baseState = makeState({
      presets: [OLLAMA_PRESET, OPENROUTER_PRESET, CUSTOM_PRESET],
    })

    const renderStep = (draft: ReturnType<typeof makeDraft>, state = baseState) =>
      render(
        <Wizard
          panelState={state}
          draft={draft}
          life={LIFE}
          post={(msg) => {
            posted.push(msg)
          }}
          onNavigateModels={() => {
            navigated += 1
          }}
          onClose={() => {
            closed += 1
          }}
        />,
      )

    // 1. pick-provider: shows provider chips/search/scan; Cancel closes
    const s1 = renderStep(makeDraft({ step: 'pick-provider' }))
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.wizardCancel }))
    expect(closed).toBe(1)
    expect(posted.some((m) => m.type === 'providers/wizard' && m.event === 'cancel')).toBe(true)
    s1.unmount()

    // 2. configure step for custom endpoint: Back and Continue post wizard events
    const s2 = renderStep(
      makeDraft({
        step: 'configure',
        presetId: 'custom',
        address: 'https://llm.example.com/v1',
        customFormat: 'chat',
        blockers: [],
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.wizardBack }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.wizardContinue }))
    expect(posted.some((m) => m.type === 'providers/wizard' && m.event === 'back')).toBe(true)
    expect(posted.some((m) => m.type === 'providers/wizard' && m.event === 'next')).toBe(true)
    s2.unmount()

    // 3. test step with needs-cost shows cost notice & test trigger
    const s3 = renderStep(
      makeDraft({
        step: 'test',
        presetId: 'openrouter',
        keyPresent: true,
        keyShapeOk: true,
        test: { status: 'needs-cost', costUsd: Usd.from('0.001').toAmount() },
        blockers: [],
      }),
    )
    expect(screen.getByRole('button', { name: UI_TEXT.wizardContinue })).toBeEnabled()
    s3.unmount()

    // 4. models step with scanned models list
    const s4 = renderStep(
      makeDraft({
        step: 'models',
        presetId: 'openrouter',
        models: ['qwen3-32b'],
        blockers: [],
      }),
      makeState({
        presets: [OLLAMA_PRESET, OPENROUTER_PRESET, CUSTOM_PRESET],
        models: [
          {
            ref: 'openrouter/qwen3-32b',
            providerId: 'openrouter',
            modelId: 'qwen3-32b',
            label: 'Qwen 3 32B',
            toolCalling: true,
            vision: false,
            reasoning: true,
            contextTokens: 32_768,
            freeOrLocal: false,
            ticked: true,
            pinned: false,
            priceNote: 'priced',
            badges: {
              recommended: false,
              cheapestCapable: false,
              largestContext: false,
              isNew: false,
              deprecated: false,
              beta: false,
            },
          },
        ],
      }),
    )
    expect(screen.getByText('Qwen 3 32B')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox'))
    expect(posted.some((m) => m.type === 'models/tick' && m.ref === 'openrouter/qwen3-32b')).toBe(
      true,
    )
    s4.unmount()

    // 5. privacy step (OpenRouter ZDR / no-training / any)
    const s5 = renderStep(
      makeDraft({
        step: 'privacy',
        presetId: 'openrouter',
        privacy: 'zdr',
        blockers: [],
      }),
    )
    expect(screen.getByRole('button', { name: UI_TEXT.wizardContinue })).toBeEnabled()
    s5.unmount()

    // 6. suggestions step
    const s6 = renderStep(
      makeDraft({
        step: 'suggestions',
        presetId: 'openrouter',
        models: ['qwen3-32b'],
        blockers: [],
      }),
    )
    expect(screen.getByRole('button', { name: UI_TEXT.wizardContinue })).toBeEnabled()
    s6.unmount()

    // 7. confirm step & done step
    const s7 = renderStep(
      makeDraft({
        step: 'confirm',
        presetId: 'openrouter',
        models: ['qwen3-32b'],
        blockers: [],
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.saveAndUseNow }))
    expect(posted.some((m) => m.type === 'providers/save' && m.useNow)).toBe(true)
    s7.unmount()

    const s8 = renderStep(
      makeDraft({
        step: 'done',
        presetId: 'openrouter',
        models: ['qwen3-32b'],
        blockers: [],
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.wizardBack }))
    expect(navigated).toBe(0)
    s8.unmount()
  })
})
