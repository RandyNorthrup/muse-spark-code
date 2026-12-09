// @vitest-environment jsdom
// Real-code UI workflow coverage for ReferencePage
// (src/webview/components/ReferencePage.tsx), ChatShareDialog
// (src/webview/sharing/ChatShareDialog.tsx), and ReportDialog / ReportDialogHost
// (src/webview/components/ReportDialog.tsx).
import * as React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ChatShareSource } from '../../src/core/sharing/chatShare'
import { ChatShareRelease } from '../../src/core/sharing/shareRelease'
import { readSettings, toSettingsSnapshot } from '../../src/host/settings'
import { UI_TEXT } from '../../src/shared/constants'
import { fill, formatNumber } from '../../src/shared/l10n/text'
import type { WebviewToHostMessage } from '../../src/shared/protocol'
import { referenceModel } from '../../src/shared/reference/reference.generated'
import { Modal } from '../../src/webview/components/Modal'
import { createReferencePage } from '../../src/webview/components/ReferencePage'
import {
  ReportDialogHostOrLoading,
  reportDialogStatusText,
} from '../../src/webview/components/ReportDialog'
import {
  ChatShareDialog,
  type ChatShareDialogPort,
} from '../../src/webview/sharing/ChatShareDialog'
import type { ReportDialogState } from '../../src/webview/state/uiState'

const NOOP_LOG = {
  trace: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}

const DEFAULT_SETTINGS = toSettingsSnapshot(readSettings({ get: () => undefined }, NOOP_LOG))

const ReferencePage = createReferencePage({
  react: React,
  text: UI_TEXT,
  fill,
  formatNumber,
  Modal,
})

const SHARE_SOURCE: ChatShareSource = {
  sessionId: 'sess-share-1',
  title: 'Share UI test',
  exportedAt: '2026-12-09T12:00:00.000Z',
  items: [
    {
      itemId: 'm1',
      kind: 'userMessage',
      status: 'completed',
      text: 'Check path /Users/alice/project/app.ts please',
    },
    {
      itemId: 'm2',
      kind: 'agentMessage',
      status: 'completed',
      text: 'Done:\n```ts\nconst ok = true\n```',
    },
  ],
  attachments: [{ messageId: 'm1', id: 'att-1', name: 'notes.txt', content: 'attachment body' }],
}

describe('ReferencePage, ChatShareDialog, and ReportDialog modal workflows', () => {
  it('renders ReferencePage loading, error retry, full generated reference catalog, search, and actions', () => {
    const posted: WebviewToHostMessage[] = []
    let closes = 0

    // Loading state posts readReference
    const vLoad = render(
      <ReferencePage
        postMessage={(m) => {
          posted.push(m)
        }}
        values={undefined}
        settings={DEFAULT_SETTINGS}
        onClose={() => {
          closes += 1
        }}
      />,
    )
    expect(screen.getByText(UI_TEXT.loadingOutput)).toBeInTheDocument()
    expect(posted).toEqual([{ type: 'readReference' }])
    vLoad.unmount()

    // Error state offers Retry
    const vErr = render(
      <ReferencePage
        postMessage={(m) => {
          posted.push(m)
        }}
        values={{ model: '{bad', error: true, values: {}, nls: {} }}
        settings={DEFAULT_SETTINGS}
        onClose={() => {
          closes += 1
        }}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.actionFailed)
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.retryAction }))
    expect(posted.filter((m) => m.type === 'readReference').length).toBeGreaterThanOrEqual(3)
    vErr.unmount()

    // Full real referenceModel()
    const modelJson = JSON.stringify(referenceModel())
    const vFull = render(
      <ReferencePage
        postMessage={(m) => {
          posted.push(m)
        }}
        values={{ model: modelJson, values: { 'museSpark.backend': '"museCode"' }, nls: {} }}
        settings={DEFAULT_SETTINGS}
        onClose={() => {
          closes += 1
        }}
      />,
    )

    expect(screen.getAllByText(UI_TEXT.referenceIntro).length).toBeGreaterThan(0)
    // Trigger Open Setting, Run Command, and Docs buttons
    const openSettingButtons = screen.getAllByRole('button', {
      name: new RegExp(`^${UI_TEXT.referenceOpenSetting}:`),
    })
    fireEvent.click(openSettingButtons[0]!)
    const docsButtons = screen.getAllByRole('button', {
      name: new RegExp(`^${UI_TEXT.referenceDocs}:`),
    })
    fireEvent.click(docsButtons[0]!)
    const runButtons = screen.getAllByRole('button', {
      name: new RegExp(`^${UI_TEXT.referenceRun}:`),
    })
    fireEvent.click(runButtons[0]!)

    expect(posted.some((m) => m.type === 'openReferenceSetting')).toBe(true)
    expect(posted.some((m) => m.type === 'openExternal')).toBe(true)
    expect(posted.some((m) => m.type === 'runReferenceCommand')).toBe(true)

    // Filter with search box to zero matches, then clear
    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'zzzz-no-such-feature-xyz' } })
    expect(screen.getByText(UI_TEXT.referenceNoMatches)).toBeInTheDocument()
    fireEvent.change(search, { target: { value: '' } })
    expect(closes).toBe(0)
    vFull.unmount()
  })

  it('drives ChatShareDialog controls, real ChatShareRelease preview with redaction marks, and confirmed release', async () => {
    let previewSeq = 0
    const written: string[] = []
    const remembered: { mode: string; format: string }[] = []
    let closed = 0

    const release = new ChatShareRelease({
      privacy: {
        redactRegisteredSecrets: (text) => text,
        normalisePaths: (text) => text.replace('/Users/alice', '[home]'),
      },
      isConfidentialWorkspace: () => false,
      newPreviewId: () => `prev-${String((previewSeq += 1))}`,
      prepare: (preview) =>
        Promise.resolve((admit) => {
          admit()
          written.push(preview.content)
          return Promise.resolve()
        }),
    })

    const port: ChatShareDialogPort = {
      preview: (request) => Promise.resolve(release.preparePreview(SHARE_SOURCE, request)),
      confirm: (confirmed) => release.confirm(confirmed),
      invalidate: () => {
        release.invalidate()
      },
      remember: (mode, format) => {
        remembered.push({ mode, format })
      },
    }

    const view = render(
      <ChatShareDialog
        sessionId={SHARE_SOURCE.sessionId}
        messages={[
          { id: 'm1', label: '1. User' },
          { id: 'm2', label: '2. Assistant' },
        ]}
        attachments={[{ id: 'att-1', name: 'notes.txt' }]}
        initialMode="conversation"
        initialFormat="md"
        port={port}
        onClose={() => {
          closed += 1
        }}
      />,
    )

    // Switch mode to full, toggle options, pick range, switch format and destination
    fireEvent.click(screen.getByLabelText(UI_TEXT.shareFull))
    const selects = screen.getAllByRole('combobox')
    fireEvent.change(selects[0]!, { target: { value: 'json' } })
    fireEvent.change(selects[1]!, { target: { value: 'm1' } })
    fireEvent.change(selects[2]!, { target: { value: 'm2' } })
    fireEvent.click(screen.getByLabelText(UI_TEXT.shareDiffs))
    fireEvent.click(screen.getByLabelText('notes.txt'))
    fireEvent.click(screen.getByLabelText(UI_TEXT.shareBrowser))
    fireEvent.click(screen.getByLabelText(UI_TEXT.shareCopy))
    fireEvent.change(selects[0]!, { target: { value: 'md' } })

    // Preview renders exact bytes with redaction highlight, then Confirm runs sink and closes
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.sharePreview }))
    await waitFor(() => {
      expect(screen.getByText('[home]')).toBeInTheDocument()
    })
    const confirmButton = screen.getByRole('button', { name: UI_TEXT.shareConfirm })
    expect(confirmButton).toBeEnabled()
    fireEvent.click(confirmButton)
    await waitFor(() => {
      expect(written.length).toBe(1)
      expect(closed).toBe(1)
    })
    expect(remembered.length).toBeGreaterThan(0)
    view.unmount()
  })

  it('renders ReportDialogHostOrLoading, updates revisions, removes items, exports all channels, and covers status text', () => {
    const posted: WebviewToHostMessage[] = []
    let closed = 0

    // Loading view
    const vLoad = render(
      <ReportDialogHostOrLoading
        report={undefined}
        postMessage={(m) => {
          posted.push(m)
        }}
        onClose={() => {
          closed += 1
        }}
      />,
    )
    expect(screen.getByText(UI_TEXT.reportUpdating)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportCancelAction }))
    expect(closed).toBe(1)
    vLoad.unmount()

    const reportState: ReportDialogState = {
      session: 1,
      revision: 0,
      hash: 'sha256-deadbeef',
      title: 'Muse Spark Problem Report',
      text: 'Muse Spark Problem Report\nFacts included',
      description: 'Initial summary',
      includeFacts: true,
      includeEvents: true,
      items: [
        { kind: 'facts', label: 'System facts' },
        { kind: 'event', eventIndex: 0, label: 'turnFailed' },
      ],
      canUseVscodeReporter: true,
      recordingUnavailable: true,
      connectHint: true,
      rebuildFailed: false,
      exportStatus: { ok: true, via: 'copy' },
    }

    const vHost = render(
      <ReportDialogHostOrLoading
        report={reportState}
        postMessage={(m) => {
          posted.push(m)
        }}
        onClose={() => {
          closed += 1
        }}
      />,
    )

    // Connect hint sign-in buttons
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportSignInAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportAddKeyAction }))

    // Export across all 4 channels before revision advances
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportCopyAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportOpenIssueAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportSaveAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportVscodeReporterAction }))

    // Edit description, toggle facts/events, remove items -> posts updateReport with incrementing revisions
    fireEvent.change(screen.getByLabelText(UI_TEXT.reportDescriptionLabel), {
      target: { value: 'Updated issue description' },
    })
    fireEvent.click(screen.getByLabelText(UI_TEXT.reportIncludeFacts))
    fireEvent.click(screen.getByLabelText(UI_TEXT.reportIncludeEvents))
    fireEvent.click(
      screen.getByRole('button', { name: fill(UI_TEXT.reportRemoveItem, { item: 'turnFailed' }) }),
    )

    expect(posted.some((m) => m.type === 'signIn' && m.method === 'browser')).toBe(true)
    expect(posted.some((m) => m.type === 'signIn' && m.method === 'apiKey')).toBe(true)
    expect(posted.filter((m) => m.type === 'exportReport').map((m) => m.via)).toEqual([
      'copy',
      'issue',
      'save',
      'vscodeReporter',
    ])
    expect(posted.filter((m) => m.type === 'updateReport').length).toBeGreaterThanOrEqual(4)
    vHost.unmount()

    // Cover every statusText branch
    expect(reportDialogStatusText(undefined, true)).toBe(UI_TEXT.reportUpdating)
    expect(reportDialogStatusText(undefined, false, true)).toBe(UI_TEXT.reportRebuildFailed)
    expect(reportDialogStatusText(undefined, false, false)).toBeUndefined()
    expect(reportDialogStatusText({ ok: true, via: 'copy' }, false)).toBe(UI_TEXT.reportCopied)
    expect(reportDialogStatusText({ ok: true, via: 'save' }, false)).toBe(UI_TEXT.reportSaved)
    expect(reportDialogStatusText({ ok: true, via: 'issue' }, false)).toBe(
      UI_TEXT.reportIssueOpened,
    )
    expect(reportDialogStatusText({ ok: true, via: 'issue', issueFallback: true }, false)).toBe(
      UI_TEXT.reportUrlTooLong,
    )
    expect(reportDialogStatusText({ ok: true, via: 'vscodeReporter' }, false)).toBe(
      UI_TEXT.reportVscodeReporterOpened,
    )
    expect(reportDialogStatusText({ ok: false, via: 'copy', reason: 'stale' }, false)).toBe(
      UI_TEXT.reportStaleDraft,
    )
    expect(
      reportDialogStatusText({ ok: false, via: 'save', reason: 'cancelled' }, false),
    ).toBeUndefined()
    expect(reportDialogStatusText({ ok: false, via: 'copy', reason: 'copyFailed' }, false)).toBe(
      UI_TEXT.reportCopyFailed,
    )
    expect(reportDialogStatusText({ ok: false, via: 'save', reason: 'saveFailed' }, false)).toBe(
      UI_TEXT.reportSaveFailed,
    )
    expect(reportDialogStatusText({ ok: false, via: 'issue', reason: 'openFailed' }, false)).toBe(
      UI_TEXT.reportIssueOpenFailed,
    )
    expect(
      reportDialogStatusText({ ok: false, via: 'vscodeReporter', reason: 'reporterFailed' }, false),
    ).toBe(UI_TEXT.reportVscodeReporterFailed)
  })
})
