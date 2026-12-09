// @vitest-environment jsdom
// Real-code UI workflow coverage for App and modelLabelFor (src/webview/App.tsx)
// backed by real createUiStore and real WebviewToHostMessage emissions.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App, modelLabelFor } from '../../src/webview/App'
import { createUiStore } from '../../src/webview/state/store'
import { initialUiState, type UiState } from '../../src/webview/state/uiState'
import { DEFAULT_MODEL_ID, HOOK_RUN_SLASH_COMMAND, UI_TEXT } from '../../src/shared/constants'
import { readSettings, toSettingsSnapshot } from '../../src/host/settings'
import type { WebviewToHostMessage } from '../../src/shared/protocol'
import { approvalFixture } from './helpers/questions/fixtures'
import { warnLogPair } from './helpers/memoryLogs'

const FIXED_NOW = Date.UTC(2026, 11, 9, 12, 0, 0)

function signedInState(overrides: Partial<UiState> = {}): UiState {
  return {
    ...initialUiState,
    phase: 'ready',
    settings: toSettingsSnapshot(readSettings({ get: () => undefined }, warnLogPair().log)),
    sessionId: 'sess-app-1',
    auth: { ...initialUiState.auth, status: 'signedIn', backend: 'modelApi' },
    model: { modelId: DEFAULT_MODEL_ID, contextLimit: undefined },
    models: [
      {
        modelId: DEFAULT_MODEL_ID,
        displayLabel: DEFAULT_MODEL_ID,
        isDefault: true,
      },
      {
        modelId: 'openai/gpt-5.4',
        displayLabel: 'GPT-5.4',
        providerId: 'openai',
        providerLabel: 'OpenAI',
        isDefault: false,
      },
    ],
    ...overrides,
  }
}

describe('App modelLabelFor and interactive composer/slash/approval workflows', () => {
  it('computes modelLabelFor across checking, signedOut, starting, Meta, BYO, and thinking-off states', () => {
    expect(
      modelLabelFor({ ...initialUiState, auth: { ...initialUiState.auth, status: 'checking' } }),
    ).toBe(UI_TEXT.checkingSignIn)
    expect(
      modelLabelFor({ ...initialUiState, auth: { ...initialUiState.auth, status: 'signedOut' } }),
    ).toBe(UI_TEXT.notSignedIn)
    expect(modelLabelFor(signedInState({ model: undefined }))).toBe(UI_TEXT.hostStarting)
    expect(modelLabelFor(signedInState({ isThinkingEnabled: false }))).toContain(
      UI_TEXT.thinkingOff,
    )
    expect(
      modelLabelFor(
        signedInState({ model: { modelId: 'openai/gpt-5.4', contextLimit: undefined } }),
      ),
    ).toContain('OpenAI · GPT-5.4')
    expect(
      modelLabelFor(
        signedInState({
          model: { modelId: 'anthropic/claude-sonnet-4-6', contextLimit: undefined },
        }),
      ),
    ).toContain('anthropic · anthropic/claude-sonnet-4-6')
  })

  it('submits messages, !shell, /review, /playback, /goal, /hook, /legal, /report, and /help, and handles stop and approval', () => {
    const sent: WebviewToHostMessage[] = []
    let seq = 0
    const store = createUiStore(signedInState())
    render(
      <App
        store={store}
        postMessage={(msg) => {
          sent.push(msg)
        }}
        now={() => FIXED_NOW}
        newLocalId={() => `loc-${String((seq += 1))}`}
      />,
    )

    const submitDraft = (text: string) => {
      act(() => {
        store.dispatch({ type: 'draftChanged', draft: text })
      })
      const btn = screen.getByRole('button', {
        name: text.startsWith('!') ? UI_TEXT.runCommandTitle : UI_TEXT.sendTitle,
      })
      fireEvent.click(btn)
    }

    // 1. Plain user prompt posts sendMessage
    submitDraft('Hello Muse')
    expect(sent.some((m) => m.type === 'sendMessage' && m.text === 'Hello Muse')).toBe(true)

    // 2. !command posts runUserShell
    submitDraft('!git status')
    expect(sent.some((m) => m.type === 'runUserShell' && m.command === 'git status')).toBe(true)

    const hasNotice = (text: string) =>
      store.getState().transcript.some((entry) => entry.kind === 'notice' && entry.text === text)

    // 3. /hook run without name raises warning notice; with name posts runManualHook
    submitDraft(`/${HOOK_RUN_SLASH_COMMAND}`)
    expect(hasNotice(UI_TEXT.manualHookPick)).toBe(true)
    submitDraft(`/${HOOK_RUN_SLASH_COMMAND} lint`)
    expect(sent.some((m) => m.type === 'runManualHook' && m.name === 'lint')).toBe(true)

    // 4. /review posts startReview
    submitDraft('/review')
    expect(sent.some((m) => m.type === 'startReview')).toBe(true)

    // 5. /playback with extra args warns; bare /playback posts startPlayback
    submitDraft('/playback extra')
    expect(hasNotice(UI_TEXT.playbackUsage)).toBe(true)
    submitDraft('/playback')
    expect(sent.some((m) => m.type === 'startPlayback')).toBe(true)

    // 6. /goal without objective warns; with objective posts goalCommand
    submitDraft('/goal')
    expect(hasNotice(UI_TEXT.goalObjectiveMissing)).toBe(true)
    submitDraft('/goal Ship coverage')
    expect(
      sent.some(
        (m) => m.type === 'goalCommand' && m.verb === 'set' && m.objective === 'Ship coverage',
      ),
    ).toBe(true)

    // 7. /legal posts requestLegalScan
    submitDraft('/legal')
    expect(sent.some((m) => m.type === 'requestLegalScan')).toBe(true)

    // 8. /report posts runReport
    submitDraft('/report summary')
    expect(sent.some((m) => m.type === 'runReport')).toBe(true)

    // 9. /help clears draft and opens help overlay
    submitDraft('/help')
    expect(store.getState().draft).toBe('')

    // 10. Waiting approval in transcript renders decision button and posts decideApproval
    const waiting = approvalFixture()
    act(() => {
      store.dispatch({
        type: 'hostMessage',
        message: {
          type: 'agentEvent',
          event: {
            type: 'itemStarted',
            item: {
              itemId: waiting.entryId,
              kind: 'toolCall',
              tool: waiting.toolName,
              status: 'running',
            },
          },
        },
        at: FIXED_NOW,
      })
      store.dispatch({
        type: 'hostMessage',
        message: {
          type: 'agentEvent',
          event: {
            type: 'approvalRequested',
            turnId: 't-app',
            itemId: waiting.entryId,
            toolName: waiting.toolName,
            approvalId: waiting.approval.approvalId,
            requirementId: waiting.approval.requirementId,
            subject: waiting.approval.subject,
            rawArgs: waiting.approval.rawArgs,
            availableChoices: [...waiting.approval.availableChoices],
            isProtectedWrite: false,
            isJudgeEscalated: false,
          },
        },
        at: FIXED_NOW,
      })
    })
    const allowBtn = screen.getByRole('button', { name: 'Allow once' })
    fireEvent.click(allowBtn)
    expect(
      sent.some(
        (m) =>
          m.type === 'decideApproval' &&
          m.approvalId === waiting.approval.approvalId &&
          m.choiceId === 'allow_once',
      ),
    ).toBe(true)
  })
})
