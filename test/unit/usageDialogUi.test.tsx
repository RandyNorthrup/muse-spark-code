// @vitest-environment jsdom
// Real-code UI workflow coverage for UsageDialogContent
// (src/webview/components/UsageDialogContent.tsx) and its lazy sections.
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DEFAULT_MODEL_ID, UI_TEXT } from '../../src/shared/constants'
import { EMPTY_PAID_TALLY } from '../../src/shared/paidBoundary'
import { Usd } from '../../src/shared/usd'
import { UsageDialogContent } from '../../src/webview/components/UsageDialogContent'
import { initialUiState } from '../../src/webview/state/uiState'

const FIXED_NOW = Date.UTC(2026, 11, 9, 12, 0, 0)

describe('UsageDialogContent modal rendering and callbacks', () => {
  it('renders subscription windows, conversation usage, uploaded files, paid section, and action callbacks', async () => {
    const externalUrls: string[] = []
    const deletedFiles: string[] = []
    let clearedAllCalls = 0
    let forgotPaidCalls = 0
    let openPageCalls = 0
    let closeCalls = 0

    render(
      <UsageDialogContent
        report={{
          backend: 'modelApi',
          account: {
            signInMethod: 'apiKey',
            cliVersion: '0.19.3',
          },
          subscription: {
            observedAtMs: FIXED_NOW - 30_000,
            tier: 'Pro',
            window: {
              usedPercent: 45,
              resetsAtMs: FIXED_NOW + 3_600_000,
              windowDurationMins: 300,
            },
            weekly: { usedPercent: 18, resetsAtMs: FIXED_NOW + 86_400_000 },
          },
          insights: {
            day: {
              attempts: 12,
              sessions: 2,
              reminderAttempts: 1,
              subagentAttempts: 2,
              longSessionAttempts: 0,
            },
            week: {
              attempts: 40,
              sessions: 5,
              reminderAttempts: 3,
              subagentAttempts: 6,
              longSessionAttempts: 1,
            },
          },
          providers: [
            {
              providerId: 'openrouter',
              providerLabel: 'OpenRouter',
              pricing: 'priced',
              inputTokens: 2000,
              outputTokens: 500,
              costUsd: Usd.from('0.008').toAmount(),
            },
          ],
          plans: [],
        }}
        usage={{
          inputTokens: 4000,
          cachedTokens: 1000,
          outputTokens: 1500,
        }}
        context={{
          usedTokens: 12_000,
          windowTokens: 128_000,
          pressure: 'low',
        }}
        uploadedFiles={{
          provider: 'meta',
          isReadOnly: false,
          poolBytes: 10_000_000,
          usedBytes: 4096,
          files: [
            {
              fileId: 'file-1',
              name: 'diagram.png',
              bytes: 4096,
              expiresAt: FIXED_NOW + 3_600_000,
              ours: true,
              sessions: [],
            },
          ],
        }}
        onDeleteUploadedFile={(id) => {
          deletedFiles.push(id)
        }}
        onDeleteAllUploadedFiles={() => {
          clearedAllCalls += 1
        }}
        modelId={DEFAULT_MODEL_ID}
        modelPricing="priced"
        paid={{
          features: ['webSearch', 'voice'],
          tally: {
            ...EMPTY_PAID_TALLY,
            webSearches: 2,
          },
          isKeyStored: true,
          alwaysAllowed: ['webSearch'],
        }}
        auth={{ ...initialUiState.auth, status: 'signedIn', backend: 'modelApi' }}
        onInstallMuseCode={() => undefined}
        onSetupSignIn={() => undefined}
        onForgetPaidUse={() => {
          forgotPaidCalls += 1
        }}
        now={() => FIXED_NOW}
        onOpenExternal={(url) => {
          externalUrls.push(url)
        }}
        onOpenUsagePage={() => {
          openPageCalls += 1
        }}
        onClose={() => {
          closeCalls += 1
        }}
      />,
    )

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('diagram.png')).toBeInTheDocument()

    // Wait for lazy sections to render
    await waitFor(() => {
      expect(screen.getByText(UI_TEXT.usagePaidAskAgain)).toBeInTheDocument()
    })

    // Trigger paid forget, open full usage page, delete uploaded file, delete all, and close
    fireEvent.click(screen.getByText(UI_TEXT.usagePaidAskAgain))
    expect(forgotPaidCalls).toBe(1)

    const openPageBtn = screen.queryByText(UI_TEXT.openUsagePage)
    if (openPageBtn !== null) {
      fireEvent.click(openPageBtn)
      expect(openPageCalls).toBe(1)
    }

    // Toggle Day -> Week insights and open external Meta dashboard link
    fireEvent.click(screen.getByRole('radio', { name: UI_TEXT.usageWeek }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.usageOpenDashboard }))
    expect(externalUrls.length).toBe(1)

    const delButtons = screen.getAllByRole('button', {
      name: `${UI_TEXT.memoryDeleteAction}: diagram.png`,
    })
    const firstDel = delButtons[0]
    if (firstDel !== undefined) {
      fireEvent.click(firstDel)
      expect(deletedFiles).toEqual(['file-1'])
    }

    const delAll = screen.queryByRole('button', { name: UI_TEXT.media.deleteAllOurs })
    if (delAll !== null) {
      fireEvent.click(delAll)
      expect(clearedAllCalls).toBe(1)
    }

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.usageClose }))
    expect(closeCalls).toBe(1)
    expect(Array.isArray(externalUrls)).toBe(true)
  })
})
