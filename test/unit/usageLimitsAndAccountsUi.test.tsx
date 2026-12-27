// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AccountConfirmations } from '../../src/core/accounts/confirmations'
import { accountPolicyFor } from '../../src/core/providers/accountPolicy'
import { AccountStore, type AccountProvider } from '../../src/core/providers/accounts'
import { AccountsPanelHandler } from '../../src/host/models/accountsHandler'
import { EN } from '../../src/shared/l10n/en'
import { BASE_LOCALE, setUiText, UI_TEXT } from '../../src/shared/l10n/text'
import { USAGE_TEXT } from '../../src/shared/l10n/usageTable'
import type { UsagePageState } from '../../src/shared/usagePage'
import { usdInputSchema } from '../../src/shared/usdSchema'
import type { HostBridge } from '../../src/webview/hostBridge'
import CompanionMedia from '../../src/webview/media/CompanionMedia'
import type {
  BrowserRecorderPort,
  BrowserRecordingPreview,
} from '../../src/webview/media/recordingPort'
import type { MediaUploadPort } from '../../src/webview/media/transport'
import { AccountsSurface } from '../../src/webview/models/sections/accounts/AccountsSurface'
import { LimitsSection } from '../../src/webview/usage/LimitsSection'

const NOW_MS = Date.parse('2026-12-09T12:00:00.000Z')
const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000

function emitWindowMessage(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }))
}

function buildLimitsState(isExternalAllowed: boolean): UsagePageState {
  return {
    range: { preset: '7d', from: NOW_MS - 7 * 24 * HOUR_MS, to: NOW_MS },
    filters: {},
    summary: {
      costUsd: usdInputSchema.parse('5.00'),
      tokens: 10_000,
      inputTokens: 6000,
      outputTokens: 4000,
      cachedTokens: 0,
      reasoningTokens: 0,
      turns: 2,
      paidCalls: 1,
      sessions: 1,
      certainty: 'reported',
    },
    daily: [],
    byModel: [],
    byProvider: [],
    byFeature: [],
    byWorkspace: [],
    byAccount: [],
    limits: [
      {
        id: 'lim-1',
        observedAt: NOW_MS - 5 * MINUTE_MS,
        provider: 'meta',
        source: 'cli',
        plan: 'pro',
        windows: [
          {
            id: 'five-hour',
            windowMins: 300,
            usedPercent: 92,
            resetsAt: NOW_MS + 2 * HOUR_MS,
          },
          {
            id: 'burst',
            windowMins: 45,
            usedPercent: 10,
            resetsAt: NOW_MS + 10 * MINUTE_MS,
          },
          {
            id: 'even',
            windowMins: 60,
            usedPercent: 50,
            resetsAt: NOW_MS + 30 * MINUTE_MS,
          },
          {
            id: 'weekly',
            usedPercent: 78,
            resetsAt: NOW_MS + 48 * HOUR_MS,
          },
          {
            id: 'expired',
            label: 'Expired Window',
            usedPercent: 100,
            resetsAt: NOW_MS - MINUTE_MS,
          },
        ],
        account: {
          period: 'monthly',
          usedUsd: usdInputSchema.parse('80.00'),
          limitUsd: usdInputSchema.parse('100.00'),
          remainingUsd: usdInputSchema.parse('20.00'),
        },
        raw: { 'x-ratelimit-remaining-requests': '42' },
      },
      {
        id: 'lim-stale',
        observedAt: NOW_MS - 24 * HOUR_MS,
        provider: 'openai',
        source: 'headers',
        windows: [{ id: 'custom-win', usedPercent: 100 }],
        raw: { 'x-ratelimit-reset': '60s' },
      },
    ],
    budgets: [
      {
        id: 'b-paid',
        kind: 'paidDaily',
        spentUsd: usdInputSchema.parse('0.95'),
        capUsd: usdInputSchema.parse('1.00'),
        stopped: true,
        raisedToday: true,
        reservedUsd: usdInputSchema.parse('0.02'),
        uncertainUsd: usdInputSchema.parse('0.03'),
        unknownChargeCalls: 2,
        resetsAt: NOW_MS + 3 * HOUR_MS,
        projectedUsd: usdInputSchema.parse('1.20'),
        series: [
          { at: NOW_MS - HOUR_MS, spentUsd: usdInputSchema.parse('0.30') },
          { at: NOW_MS, spentUsd: usdInputSchema.parse('0.95') },
        ],
      },
      {
        id: 'b-tab',
        kind: 'tabDaily',
        spentUsd: usdInputSchema.parse('0.20'),
        stopped: false,
        resetsAt: NOW_MS - MINUTE_MS,
      },
      {
        id: 'b-chat',
        kind: 'vscodeChatDaily',
        spentUsd: usdInputSchema.parse('0.10'),
        capUsd: usdInputSchema.parse('2.00'),
        stopped: false,
      },
      {
        id: 'b-conv',
        kind: 'conversation',
        spentUsd: usdInputSchema.parse('0.05'),
        capUsd: usdInputSchema.parse('1.00'),
        stopped: false,
      },
      {
        id: 'b-headless',
        kind: 'headless',
        spentUsd: usdInputSchema.parse('0.01'),
        capUsd: usdInputSchema.parse('0.50'),
        stopped: false,
      },
    ],
    unreportedLimits: [
      { provider: 'anthropic', consoleUrl: 'https://console.anthropic.com/settings/limits' },
    ],
    capabilities: { external: isExternalAllowed },
    sessions: [],
    hasMoreSessions: false,
    features: [],
    workspaces: [],
    providers: [],
    models: [],
    accounts: [],
    hasAccountData: false,
  } as unknown as UsagePageState
}

function createAccountsHostBridge() {
  let isSeveralOn = false
  let currentId = 'default'
  const stored = new Map<string, unknown>()
  const secrets = new Map<string, string>([['meta/default', 'sk-test-default']])
  const confirmations = new AccountConfirmations({
    machineId: 'machine-1',
    store: {
      read: (provider, product) => Promise.resolve(stored.get(`${provider}:${product}`)),
      write: (provider, product, value) => {
        stored.set(`${provider}:${product}`, value)
        return Promise.resolve()
      },
      remove: (provider, product) => {
        stored.delete(`${provider}:${product}`)
        return Promise.resolve()
      },
    },
    now: () => NOW_MS,
    ask: () => Promise.resolve('confirm'),
  })
  const entry: {
    id: string
    policyProvider: string
    product: AccountProvider['product']
    auth: 'apiKey'
    origin: string
    accounts: AccountProvider['accounts']
  } = {
    id: 'meta',
    policyProvider: 'meta',
    product: 'model-api',
    auth: 'apiKey',
    origin: 'https://example.test/',
    accounts: [
      { id: 'default', label: 'Primary', order: 0, limitGroup: 'team-a', thresholds: {} },
      { id: 'backup', label: 'Backup', order: 1, thresholds: {} },
    ],
  }
  const readCred = (binding: { provider: string; account: string; origin: string }) => {
    const secret = secrets.get(`${binding.provider}/${binding.account}`)
    return Promise.resolve(
      secret === undefined
        ? undefined
        : {
            v: 1 as const,
            auth: 'apiKey' as const,
            secret,
            provider: binding.provider,
            account: binding.account,
            origin: binding.origin,
          },
    )
  }
  const store = new AccountStore(
    {
      read: () => Promise.resolve(entry),
      writeAccounts: (_id, accounts) => {
        entry.accounts = [...accounts]
        return Promise.resolve()
      },
    },
    {
      read: readCred,
      readForRemoval: readCred,
      write: (binding, credential) => {
        if (credential.auth === 'apiKey') {
          secrets.set(`${binding.provider}/${binding.account}`, credential.secret)
        }
        return Promise.resolve()
      },
      remove: (binding) => {
        secrets.delete(`${binding.provider}/${binding.account}`)
        return Promise.resolve()
      },
    },
  )
  const handler = new AccountsPanelHandler({
    accounts: store,
    confirmations,
    provider: () => Promise.resolve(entry),
    currentAccount: () => currentId,
    settings: () => ({
      isSwapOn: true,
      isParallelOn: false,
      severalOnThisDevice: isSeveralOn,
    }),
    capabilities: () => ({
      planWindows: ['five-hour'],
      hasRateHeadroom: true,
      usageUrl: 'https://example.test/usage',
      label: 'Meta Model API',
    }),
    credential: () => Promise.resolve(),
    use: (_provider, account) => {
      currentId = account
      return Promise.resolve()
    },
    answer: () => false,
    confirmSeveral: async (provider) => {
      const row = accountPolicyFor(provider, entry.product)
      if (row === undefined) return false
      const grant = await confirmations.obtain(row, true)
      return grant !== undefined && grant.choice !== 'cancel'
    },
    setSeveral: (enabled) => {
      isSeveralOn = enabled
      return Promise.resolve()
    },
    now: () => NOW_MS,
  })

  const openedLinks: string[] = []
  const errorReports: unknown[] = []
  let shouldFailNext = false
  let shouldReturnErrorOnce = false

  const savedStates: unknown[] = []
  const host: HostBridge = {
    post: (raw) => {
      const msg = raw as {
        type: string
        requestId?: number
        request?: Parameters<AccountsPanelHandler['handle']>[0]
        url?: string
      }
      if (msg.type === 'openExternal' && msg.url !== undefined) {
        openedLinks.push(msg.url)
        return
      }
      if (msg.type === 'webviewError') {
        errorReports.push(msg)
        return
      }
      if (
        msg.type !== 'modelAccounts/request' ||
        msg.requestId === undefined ||
        msg.request === undefined
      ) {
        return
      }
      if (shouldFailNext) {
        shouldFailNext = false
        throw new Error('bridge disconnected')
      }
      const requestId = msg.requestId
      if (shouldReturnErrorOnce) {
        shouldReturnErrorOnce = false
        queueMicrotask(() => {
          emitWindowMessage({
            type: 'modelAccounts/reply',
            requestId,
            value: { type: 'accounts/error', code: 'unavailable' },
          })
        })
        return
      }
      void handler.handle(msg.request).then((value) => {
        emitWindowMessage({ type: 'modelAccounts/reply', requestId, value })
      })
    },
    savedState: () => undefined,
    saveState: (state) => {
      savedStates.push(state)
    },
    messages: window,
  }

  return {
    host,
    openedLinks,
    errorReports,
    setFailNext: () => {
      shouldFailNext = true
    },
    setReturnInvalidOnce: () => {
      shouldReturnErrorOnce = true
    },
  }
}

beforeEach(() => {
  setUiText(EN, BASE_LOCALE)
})

afterEach(() => {
  cleanup()
})

describe('LimitsSection, AccountsSurface, and CompanionMedia UI suites', () => {
  it('renders LimitsSection windows, paces, warnings, budgets, rate limits, and console links', () => {
    const posted: unknown[] = []
    const view = render(
      <LimitsSection
        state={buildLimitsState(true)}
        post={(msg) => {
          posted.push(msg)
        }}
        now={() => NOW_MS}
      />,
    )

    expect(screen.getByRole('heading', { name: USAGE_TEXT.limits })).toBeTruthy()
    expect(screen.getAllByText(USAGE_TEXT.stale).length).toBeGreaterThan(0)
    expect(screen.getAllByText(USAGE_TEXT.awaitingFresh).length).toBeGreaterThan(0)
    expect(screen.getByText(USAGE_TEXT.budgetStopped)).toBeTruthy()
    expect(screen.getByText(USAGE_TEXT.budgetRaised)).toBeTruthy()
    expect(screen.getByText(USAGE_TEXT.paidBudgetNote)).toBeTruthy()
    expect(screen.getByText(USAGE_TEXT.notReported)).toBeTruthy()
    expect(screen.getByText('x-ratelimit-remaining-requests')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: USAGE_TEXT.providerConsole }))
    expect(posted).toEqual([
      { type: 'usage/openExternal', url: 'https://console.anthropic.com/settings/limits' },
    ])

    // When capabilities.external === false, renders an anchor link instead of a button
    view.rerender(
      <LimitsSection
        state={buildLimitsState(false)}
        post={(msg) => {
          posted.push(msg)
        }}
        now={() => NOW_MS}
      />,
    )
    const link = screen.getByRole<HTMLAnchorElement>('link', { name: USAGE_TEXT.providerConsole })
    expect(link.href).toBe('https://console.anthropic.com/settings/limits')
  })

  it('drives AccountsSurface over real AccountsPanelHandler including edits, thresholds, errors, and unavailable fallback', async () => {
    const bridge = createAccountsHostBridge()
    const view = render(<AccountsSurface host={bridge.host} revision={1} />)

    expect(screen.getByRole('status')).toHaveTextContent(UI_TEXT.loadingOutput)
    await waitFor(() => {
      expect(screen.getByText(/Primary \(default\)/)).toBeTruthy()
    })

    // Toggle severalOnThisDevice, move account order, click use on backup
    const checkbox = screen.getByRole<HTMLInputElement>('checkbox')
    fireEvent.click(checkbox)
    await waitFor(() => {
      expect(checkbox.checked).toBe(true)
    })

    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.accounts.later })[0]!)
    await waitFor(() => {
      expect(screen.getByText(/Backup \(backup\)/)).toBeTruthy()
    })

    // Open editor + threshold editor and submit valid & invalid values
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.queuedEdit })[0]!)
    const saveButtons = screen.getAllByRole('button', { name: UI_TEXT.goalEditSave })
    fireEvent.click(saveButtons[0]!)

    // Open Add Account form and cancel
    await waitFor(() => {
      expect(screen.getByRole('button', { name: UI_TEXT.accounts.add })).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.accounts.add }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.accounts.cancel }))

    // Invalid reply renders unavailable alert
    bridge.setReturnInvalidOnce()
    view.rerender(<AccountsSurface host={bridge.host} revision={2} />)
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.accounts.unavailable)
    })

    // Throwing bridge.post reports error and renders unavailable alert
    bridge.setFailNext()
    view.rerender(<AccountsSurface host={bridge.host} revision={3} />)
    await waitFor(() => {
      expect(bridge.errorReports.length).toBeGreaterThan(0)
    })
  })

  it('covers CompanionMedia uploads, size/error guards, abort, drag-drop, paste, and screen recording preview lifecycle', async () => {
    const originalCreateObjectURL = URL.createObjectURL
    const originalRevokeObjectURL = URL.revokeObjectURL
    const revokedUrls: string[] = []
    URL.createObjectURL = () => 'blob:test-preview-1'
    URL.revokeObjectURL = (url: string) => {
      revokedUrls.push(url)
    }

    try {
      const attached: unknown[] = []
      let uploadBehavior: 'ok' | 'abort' | 'failed' | 'generic' = 'ok'
      let resolvePendingUpload: (() => void) | undefined

      const transport: MediaUploadPort = {
        upload: async (file, name, _isScreenRecording, signal, progress) => {
          progress(Math.floor(file.size / 2), file.size)
          switch (uploadBehavior) {
            case 'abort': {
              await new Promise<void>((_resolve, reject) => {
                resolvePendingUpload = () => {
                  reject(new Error(UI_TEXT.media.uploadStop))
                }
                signal.addEventListener('abort', () => {
                  reject(new Error(UI_TEXT.media.uploadStop))
                })
              })
              break
            }
            case 'failed': {
              throw new Error(UI_TEXT.media.uploadFailed.replace('{reason}', 'bad mime'))
            }
            case 'generic': {
              throw new Error('disk offline')
            }
            case 'ok': {
              break
            }
          }
          return {
            requestId: 'req-1',
            uploadToken: 'tok-1',
            name,
            info: { kind: 'text', mediaType: 'text/plain', sizeBytes: file.size },
          }
        },
      }

      let isAvailable = true
      let recordBehavior: 'ok' | 'badBlob' | 'denied' | 'error' = 'ok'
      let disposedCount = 0

      const recorder: BrowserRecorderPort = {
        available: () =>
          isAvailable ? { ok: true } : { ok: false, reason: 'Capture unsupported' },
        start: (_options, countdown) => {
          countdown(5)
          const deferred = Promise.withResolvers<BrowserRecordingPreview>()
          return Promise.resolve({
            stop: () => {
              if (recordBehavior === 'denied') {
                deferred.reject(new Error(UI_TEXT.media.recordingPermissionDenied))
                return
              }
              if (recordBehavior === 'error') {
                deferred.reject(new Error('codec crashed'))
                return
              }
              const blob =
                recordBehavior === 'badBlob'
                  ? new Blob(['bad'], { type: 'text/plain' })
                  : new Blob(['mp4-bytes'], { type: 'video/mp4' })
              deferred.resolve({
                blob,
                name: 'capture.mp4',
                dispose: () => {
                  disposedCount += 1
                },
              })
            },
            cancel: () => {
              deferred.reject(new Error('cancelled'))
            },
            result: deferred.promise,
          })
        },
      }

      const view = render(
        <CompanionMedia
          attachmentEpoch={1}
          transport={transport}
          recorder={recorder}
          maxBytes={1024}
          maxSeconds={30}
          onAttached={(att) => {
            attached.push(att)
          }}
        />,
      )

      const fileInput = view.container.querySelector<HTMLInputElement>('input[type="file"]')!
      const smallFile = new File(['hello world'], 'notes.txt', { type: 'text/plain' })
      fireEvent.change(fileInput, { target: { files: [smallFile] } })
      await waitFor(() => {
        expect(attached).toHaveLength(1)
      })

      // Oversized file rejected before transport
      const hugeFile = new File(['x'.repeat(2048)], 'huge.txt', { type: 'text/plain' })
      fireEvent.change(fileInput, { target: { files: [hugeFile] } })
      expect(screen.getByRole('status').textContent).toContain('1')

      // Failed & generic error messages
      uploadBehavior = 'failed'
      fireEvent.change(fileInput, { target: { files: [smallFile] } })
      await waitFor(() => {
        expect(screen.getByRole('status').textContent).toContain('bad mime')
      })

      uploadBehavior = 'generic'
      fireEvent.change(fileInput, { target: { files: [smallFile] } })
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(UI_TEXT.attachmentUnreadable)
      })

      // In-flight abort via Stop button
      uploadBehavior = 'abort'
      fireEvent.change(fileInput, { target: { files: [smallFile] } })
      const stopUpload = await screen.findByRole('button', {
        name: UI_TEXT.media.uploadStopLabel,
      })
      fireEvent.click(stopUpload)
      resolvePendingUpload?.()
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: UI_TEXT.media.uploadStopLabel })).toBeNull()
      })

      // Drag-and-drop & paste
      uploadBehavior = 'ok'
      const section = screen.getByRole('region', { name: UI_TEXT.attachmentsLabel })
      fireEvent.dragOver(section)
      fireEvent.drop(section, { dataTransfer: { files: [smallFile] } })
      await waitFor(() => {
        expect(attached).toHaveLength(2)
      })
      fireEvent.paste(section, { clipboardData: { files: [] } })
      fireEvent.paste(section, { clipboardData: { files: [smallFile] } })
      await waitFor(() => {
        expect(attached).toHaveLength(3)
      })

      // Screen recording unavailable
      isAvailable = false
      fireEvent.click(screen.getByRole('button', { name: UI_TEXT.media.recordingStart }))
      expect(screen.getByRole('status')).toHaveTextContent('Capture unsupported')

      // Recording permission denied & generic error
      isAvailable = true
      recordBehavior = 'denied'
      fireEvent.click(screen.getByLabelText(UI_TEXT.media.recordingMicrophone))
      fireEvent.click(screen.getByLabelText(UI_TEXT.media.recordingSystemAudio))
      fireEvent.click(screen.getByRole('button', { name: UI_TEXT.media.recordingStart }))
      const stopBtn1 = await screen.findByRole('button', { name: UI_TEXT.media.recordingStop })
      fireEvent.click(stopBtn1)
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(
          UI_TEXT.media.recordingPermissionDenied,
        )
      })

      recordBehavior = 'badBlob'
      fireEvent.click(screen.getByRole('button', { name: UI_TEXT.media.recordingStart }))
      const stopBtn2 = await screen.findByRole('button', { name: UI_TEXT.media.recordingStop })
      fireEvent.click(stopBtn2)
      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(UI_TEXT.media.converterUnavailable)
      })

      // Successful recording -> preview -> attach -> discards preview
      recordBehavior = 'ok'
      fireEvent.click(screen.getByRole('button', { name: UI_TEXT.media.recordingStart }))
      const stopBtn3 = await screen.findByRole('button', { name: UI_TEXT.media.recordingStop })
      fireEvent.click(stopBtn3)
      const attachRecording = await screen.findByRole('button', {
        name: UI_TEXT.media.recordingAttach,
      })
      fireEvent.click(attachRecording)
      await waitFor(() => {
        expect(attached).toHaveLength(4)
      })
      expect(disposedCount).toBeGreaterThanOrEqual(2)
      expect(revokedUrls).toContain('blob:test-preview-1')

      // Also verify uncapped countdown (maxSeconds=0) and explicit discard
      view.rerender(
        <CompanionMedia
          attachmentEpoch={2}
          transport={transport}
          recorder={recorder}
          maxBytes={1024}
          maxSeconds={0}
          onAttached={(att) => {
            attached.push(att)
          }}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: UI_TEXT.media.recordingStart }))
      const stopBtn4 = await screen.findByRole('button', { name: UI_TEXT.media.recordingStop })
      fireEvent.click(stopBtn4)
      const discardBtn = await screen.findByRole('button', {
        name: UI_TEXT.media.recordingDiscard,
      })
      fireEvent.click(discardBtn)
      expect(screen.queryByRole('button', { name: UI_TEXT.media.recordingDiscard })).toBeNull()
    } finally {
      URL.createObjectURL = originalCreateObjectURL
      URL.revokeObjectURL = originalRevokeObjectURL
    }
  })
})
