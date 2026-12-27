// @vitest-environment jsdom
// Real-code UI workflow coverage for ModelsSection & DataTable
// (src/webview/models/ModelsSection.tsx, src/webview/models/components/DataTable.tsx),
// ResourceSurface (src/webview/resources/ResourceSurface.tsx), and SignIn
// (src/webview/components/SignIn.tsx).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  MUSE_INSTALL_URL,
  MUSE_TERMS_URL,
  OLLAMA_NUM_CTX_OPTIONS,
  UI_TEXT,
} from '../../src/shared/constants'
import type { ModelRow, PanelToHostMessage } from '../../src/shared/modelsPanel'
import type { SignInMethod } from '../../src/shared/protocol'
import type { ResourceStatus } from '../../src/shared/resources'
import { SignIn } from '../../src/webview/components/SignIn'
import { ModelsSection } from '../../src/webview/models/ModelsSection'
import type { ResourceSurfacePort } from '../../src/webview/resources/resourcePort'
import { ResourceSurface } from '../../src/webview/resources/ResourceSurface'
import { makeState } from './modelsPanelFixtures'

const WIZARD_LIFE = { generation: 1, isCurrent: (g: number) => g === 1 }

const MODEL_ROWS: readonly ModelRow[] = [
  {
    ref: 'openrouter/gpt-5.4',
    providerId: 'openrouter',
    modelId: 'gpt-5.4',
    label: 'GPT 5.4',
    contextTokens: 200_000,
    inputPerMillion: 2.5,
    outputPerMillion: 10,
    priceNote: 'priced',
    toolCalling: true,
    vision: true,
    reasoning: true,
    freeOrLocal: false,
    ticked: true,
    pinned: false,
    badges: {
      recommended: true,
      cheapestCapable: true,
      largestContext: true,
      isNew: true,
      deprecated: false,
      beta: true,
    },
  },
  {
    ref: 'ollama/qwen3',
    providerId: 'ollama',
    modelId: 'qwen3',
    contextTokens: 32_768,
    priceNote: 'local',
    toolCalling: true,
    vision: false,
    reasoning: true,
    freeOrLocal: true,
    ticked: false,
    pinned: true,
    numCtx: 8192,
    badges: {
      recommended: false,
      cheapestCapable: false,
      largestContext: false,
      isNew: false,
      deprecated: true,
      beta: false,
    },
  },
  {
    ref: 'free/demo',
    providerId: 'free',
    modelId: 'demo',
    priceNote: 'free',
    toolCalling: false,
    vision: false,
    reasoning: false,
    freeOrLocal: true,
    ticked: false,
    pinned: false,
    badges: {
      recommended: false,
      cheapestCapable: false,
      largestContext: false,
      isNew: false,
      deprecated: false,
      beta: false,
    },
  },
  {
    ref: 'plan/sub',
    providerId: 'chatgpt',
    modelId: 'sub',
    priceNote: 'plan',
    toolCalling: true,
    vision: false,
    reasoning: true,
    freeOrLocal: false,
    ticked: true,
    pinned: false,
    badges: {
      recommended: false,
      cheapestCapable: false,
      largestContext: false,
      isNew: false,
      deprecated: false,
      beta: false,
    },
  },
  {
    ref: 'meta/unpriced',
    providerId: 'meta',
    modelId: 'unpriced',
    priceNote: 'unpriced',
    toolCalling: true,
    vision: false,
    reasoning: false,
    freeOrLocal: false,
    ticked: true,
    pinned: false,
    badges: {
      recommended: false,
      cheapestCapable: false,
      largestContext: false,
      isNew: false,
      deprecated: false,
      beta: false,
    },
  },
]

const SAMPLE_RESOURCE_STATUS: ResourceStatus = {
  level: 'relocate',
  sample: {
    atMs: 1_760_000_000_000,
    cpuPercent: 78,
    memoryUsedPercent: 81,
    memoryAvailableBytes: 2_500_000_000,
    memoryTotalBytes: 16_000_000_000,
    gpuPercent: 60,
    diskBusyPercent: 45,
    pressure: null,
  },
  settings: {
    enabled: true,
    cpuMaxPercent: 80,
    memoryMaxPercent: 85,
    memoryMinFreeGiB: 2,
    gpuMaxPercent: 90,
    diskBusyMaxPercent: 80,
    diskMinFreeGiB: null,
    relocate: 'paired',
  },
  queued: [{ kind: 'worker', class: 'background', count: 2 }],
  overrideUntilMs: 1_760_000_900_000,
  relocation: 'noTarget',
}

describe('ModelsSection, DataTable, ResourceSurface, and SignIn UI workflows', () => {
  it('renders ModelsSection rows, sorting, keyboard grid navigation, ticking/pinning, numCtx, and scans', () => {
    const posted: PanelToHostMessage[] = []
    const view = render(
      <ModelsSection
        panelState={makeState({
          models: [...MODEL_ROWS],
          totalModels: MODEL_ROWS.length,
          scans: {
            openrouter: { providerId: 'openrouter', status: 'scanning' },
            ollama: { providerId: 'ollama', status: 'failed', detail: 'Connection refused' },
          },
        })}
        post={(m) => {
          posted.push(m)
        }}
        navigate={() => undefined}
        dispatch={() => undefined}
        wizardOpen={false}
        wizardLife={WIZARD_LIFE}
        importOpen={false}
        highlightedItem="openrouter/gpt-5.4"
      />,
    )

    // Sortable column header clicks
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.modelColumns.name }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.modelColumns.context }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.modelColumns.inputPrice }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.modelColumns.outputPrice }))

    // Keyboard navigation on grid: ArrowDown -> ArrowUp -> End -> Home -> Enter -> Escape
    const grid = screen.getByRole('grid')
    fireEvent.keyDown(grid, { key: 'ArrowDown' })
    fireEvent.keyDown(grid, { key: 'ArrowDown' })
    fireEvent.keyDown(grid, { key: 'ArrowUp' })
    fireEvent.keyDown(grid, { key: 'End' })
    fireEvent.keyDown(grid, { key: 'Home' })
    fireEvent.keyDown(grid, { key: 'Enter' })
    fireEvent.keyDown(grid, { key: 'Escape' })

    // Tick and pin checkboxes + numCtx change
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[0]!)
    fireEvent.click(checkboxes[1]!)
    const numCtxSelect = document.querySelector<HTMLSelectElement>('[id^="models-numctx-"]')
    expect(numCtxSelect).not.toBeNull()
    const nextCtx = OLLAMA_NUM_CTX_OPTIONS.find((n) => n !== 8192) ?? OLLAMA_NUM_CTX_OPTIONS[0]!
    if (numCtxSelect !== null) {
      fireEvent.change(numCtxSelect, { target: { value: String(nextCtx) } })
    }

    expect(posted.some((m) => m.type === 'models/filter')).toBe(true)
    expect(posted.some((m) => m.type === 'models/tick')).toBe(true)
    expect(posted.some((m) => m.type === 'models/pin')).toBe(true)
    expect(posted.some((m) => m.type === 'models/numCtx' && m.numCtx === nextCtx)).toBe(true)
    view.unmount()

    // Empty rows render emptyText
    const vEmpty = render(
      <ModelsSection
        panelState={makeState({ models: [], totalModels: 0 })}
        post={() => undefined}
        navigate={() => undefined}
        dispatch={() => undefined}
        wizardOpen={false}
        wizardLife={WIZARD_LIFE}
        importOpen={false}
        highlightedItem={undefined}
      />,
    )
    expect(screen.getByText(UI_TEXT.panelNoMatches)).toBeInTheDocument()
    vEmpty.unmount()
  })

  it('drives ResourceSurface pull/ack opens, readings, queued list, refused status, and action buttons', async () => {
    document.body.dataset['documentId'] = 'doc-res-1'
    let snapshot: unknown = SAMPLE_RESOURCE_STATUS
    let offer: { readonly seq: number; readonly nonce: string } | undefined
    const listeners = new Set<() => void>()
    const openMsgs: unknown[] = []
    let resumed = 0
    let openedSettings = 0
    let showed = 0

    const port: ResourceSurfacePort = {
      getSnapshot: () => snapshot,
      subscribe: (cb) => {
        listeners.add(cb)
        return () => {
          listeners.delete(cb)
        }
      },
      resume: () => {
        resumed += 1
      },
      settings: () => {
        openedSettings += 1
      },
      show: () => {
        showed += 1
      },
      opens: {
        offered: () => offer,
        send: (msg) => {
          openMsgs.push(msg)
        },
      },
    }

    const view = render(<ResourceSurface port={port} />)
    expect(openMsgs).toContainEqual({ type: 'resourcePull', nonce: 'doc-res-1' })

    // Deliver matching host offer -> opens popover automatically and sends ack
    act(() => {
      offer = { seq: 7, nonce: 'doc-res-1' }
      for (const cb of listeners) cb()
    })
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: UI_TEXT.resourceTitle })).toBeInTheDocument()
    })
    expect(openMsgs).toContainEqual({ type: 'resourceOpenAck', seq: 7, nonce: 'doc-res-1' })
    expect(screen.getByText(UI_TEXT.resourceRelocationNoTarget)).toBeInTheDocument()
    expect(screen.getByText(UI_TEXT.resourceWaiting)).toBeInTheDocument()

    // Click Resume, reopen, Settings, reopen, Show, reopen, Escape
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.resourceResumeNow }))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${UI_TEXT.resourceTitle}:`) }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.openSettings }))
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${UI_TEXT.resourceTitle}:`) }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.resourceShow }))
    expect(resumed).toBe(1)
    expect(openedSettings).toBe(1)
    expect(showed).toBe(1)

    // Invalid/refused status shows alert inside popover
    act(() => {
      snapshot = null
      for (const cb of listeners) cb()
    })
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${UI_TEXT.resourceTitle}:`) }))
    expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.resourceStatusRefused)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    view.unmount()
    delete document.body.dataset['documentId']
  })

  it('renders SignIn across noCli install confirmation, installing, signingIn device code, signedOut, and error', () => {
    const methodsClicked: SignInMethod[] = []
    const externals: string[] = []
    let installed = 0
    let cancelled = 0
    let retried = 0

    // noCli with install modal confirm
    const vNoCli = render(
      <SignIn
        status="noCli"
        detail="CLI not found"
        installCommand="npm i -g muse-code"
        onSignIn={(m) => {
          methodsClicked.push(m)
        }}
        onInstall={() => {
          installed += 1
        }}
        onCancelSignIn={() => {
          cancelled += 1
        }}
        onRetry={() => {
          retried += 1
        }}
        onOpenExternal={(u) => {
          externals.push(u)
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.installStartAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.installTermsAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.installConfirmAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.installAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.retryAction }))
    expect(installed).toBe(1)
    expect(externals).toEqual([MUSE_TERMS_URL, MUSE_INSTALL_URL])
    expect(retried).toBe(1)
    vNoCli.unmount()

    // signingIn with device code
    const vSigning = render(
      <SignIn
        status="signingIn"
        detail="Waiting for approval"
        verificationUrl="https://example.test/device"
        userCode="WXYZ-9876"
        onSignIn={() => undefined}
        onInstall={() => undefined}
        onCancelSignIn={() => {
          cancelled += 1
        }}
        onRetry={() => undefined}
        onOpenExternal={(u) => {
          externals.push(u)
        }}
      />,
    )
    expect(screen.getByText('WXYZ-9876')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.deviceCodeOpenAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.deviceCodeCancelAction }))
    expect(cancelled).toBe(1)
    vSigning.unmount()

    // error state with browser/apiKey/byo/retry buttons
    const vErr = render(
      <SignIn
        status="error"
        detail="Auth expired"
        onSignIn={(m) => {
          methodsClicked.push(m)
        }}
        onInstall={() => undefined}
        onCancelSignIn={() => undefined}
        onRetry={() => {
          retried += 1
        }}
        onOpenExternal={() => undefined}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.signInBrowser }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.signInApiKey }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.startWithOwnModel }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.retryAction }))
    expect(methodsClicked).toEqual(['browser', 'apiKey', 'byo'])
    expect(retried).toBe(2)
    vErr.unmount()
  })
})
