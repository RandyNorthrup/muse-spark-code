// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type {
  ReportDestination,
  ReportMailConnection,
} from '../../src/core/reporting/destinations/types'
import { JUDGE_SETUP_PHASES, type JudgeSetupSnapshot } from '../../src/shared/judgeSetupSchema'
import { EN } from '../../src/shared/l10n/en'
import { BASE_LOCALE, setUiText, UI_TEXT } from '../../src/shared/l10n/text'
import { usdInputSchema } from '../../src/shared/usdSchema'
import type { HostBridge } from '../../src/webview/hostBridge'
import { JudgeSetupApp } from '../../src/webview/judgeSetup/JudgeSetupApp'
import { DestinationPicker } from '../../src/webview/reporting/destinations/DestinationPicker'
import type {
  ReportingHostMessage,
  ReportingWebviewMessage,
} from '../../src/webview/reporting/protocol'
import { ReportApp } from '../../src/webview/reporting/ReportApp'

const HASH_A = 'a'.repeat(64)
const HASH_B = 'b'.repeat(64)

function dispatchWindowMessage(data: unknown): void {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data }))
  })
}

function sampleReportingState(overrides: Partial<ReportingHostMessage> = {}): ReportingHostMessage {
  const fromHeader = {
    kind: 'project' as const,
    scope: 'workspace',
    asOf: '2026-12-09T09:00:00.000Z',
    generatorVersion: '0.19.3',
    contentHash: HASH_A,
  }
  const toHeader = {
    kind: 'project' as const,
    scope: 'workspace',
    asOf: '2026-12-09T10:00:00.000Z',
    generatorVersion: '0.19.3',
    contentHash: HASH_B,
  }
  const sampleCells = {
    status: { type: 'text' as const, value: 'ok' },
    kind: { type: 'label' as const, value: 'releases' as const },
    runs: { type: 'count' as const, value: 4 },
    score: { type: 'number' as const, value: 98.5 },
    coverage: { type: 'percent' as const, value: 80 },
    cost: {
      type: 'usd' as const,
      value: usdInputSchema.parse('1.25'),
      certainty: 'reported' as const,
    },
    unknownCost: { type: 'usd' as const, value: null, certainty: 'unknown' as const },
    elapsed: { type: 'durationMs' as const, value: 4500 },
    when: { type: 'timestamp' as const, value: '2026-12-09T10:00:00.000Z' },
    ready: { type: 'boolean' as const, value: true },
    blocked: { type: 'boolean' as const, value: false },
    notes: { type: 'textList' as const, value: ['line-1', 'line-2'] },
  }
  return {
    type: 'reportingState',
    busy: false,
    header: toHeader,
    html: '<p>Snapshot report</p>',
    history: [
      { id: 'rev-1', header: fromHeader },
      { id: 'rev-2', header: toHeader },
    ],
    diff: {
      from: fromHeader,
      to: toHeader,
      sections: [
        {
          id: 'summary',
          label: 'releases',
          unchangedRows: 2,
          added: [{ key: 'row-added', cells: sampleCells, sourceIds: ['src-1'] }],
          removed: [
            {
              key: 'row-removed',
              cells: { status: { type: 'text', value: 'old' } },
              sourceIds: ['src-1'],
            },
          ],
          changed: [
            {
              key: 'row-changed',
              before: {
                key: 'row-changed',
                cells: { status: { type: 'text', value: 'before' } },
                sourceIds: ['src-1'],
              },
              after: {
                key: 'row-changed',
                cells: { status: { type: 'text', value: 'after' } },
                sourceIds: ['src-2'],
              },
            },
          ],
        },
      ],
    },
    status: 'Ready',
    isError: false,
    ...overrides,
  }
}

beforeEach(() => {
  setUiText(EN, BASE_LOCALE)
})

afterEach(() => {
  cleanup()
})

describe('ReportApp, DestinationPicker, and JudgeSetupApp UI suites', () => {
  it('drives ReportApp handshake, actions, format change, history open, diff rendering, and alerts', () => {
    const sent: ReportingWebviewMessage[] = []
    const bridge = {
      messages: window,
      post: (msg: ReportingWebviewMessage) => {
        sent.push(msg)
      },
    }

    render(<ReportApp bridge={bridge} />)
    expect(sent).toEqual([{ type: 'reportingReady' }])
    expect(screen.getByRole('status')).toHaveTextContent(UI_TEXT.loadingOutput)

    // Invalid payload is safely ignored
    dispatchWindowMessage({ type: 'invalid' })
    expect(screen.getByRole('status')).toHaveTextContent(UI_TEXT.loadingOutput)

    // Full populated state with history + diff + sandboxed iframe
    dispatchWindowMessage(sampleReportingState())
    expect(screen.getByRole('status')).toHaveTextContent('Ready')
    expect(screen.getByText(UI_TEXT.reportLabels.diff)).toBeTruthy()
    expect(screen.getByText('row-added')).toBeTruthy()
    expect(screen.getByText('row-changed')).toBeTruthy()

    const select = screen.getByLabelText<HTMLSelectElement>(UI_TEXT.reportUi.format)
    fireEvent.change(select, { target: { value: 'html' } })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportUi.saveAs }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportUi.show }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportUi.copyMarkdown }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportUi.attach }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportUi.history }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportUi.diffPrevious }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportUi.refresh }))

    // Click first history entry
    const historyButton = screen
      .getAllByRole('button')
      .find((btn) => btn.textContent.includes('2026-12-09T09:00:00.000Z'))
    fireEvent.click(historyButton!)

    expect(sent).toContainEqual({ type: 'reportingSave', format: 'html' })
    expect(sent).toContainEqual({ type: 'reportingAction', action: 'pick' })
    expect(sent).toContainEqual({ type: 'reportingAction', action: 'copy' })
    expect(sent).toContainEqual({ type: 'reportingAction', action: 'attach' })
    expect(sent).toContainEqual({ type: 'reportingAction', action: 'history' })
    expect(sent).toContainEqual({ type: 'reportingAction', action: 'diff' })
    expect(sent).toContainEqual({ type: 'reportingAction', action: 'refresh' })
    expect(sent).toContainEqual({ type: 'reportingOpen', id: 'rev-1' })

    // Empty history & error alert state
    dispatchWindowMessage(
      sampleReportingState({ history: [], diff: null, isError: true, status: 'Report failed' }),
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Report failed')
    expect(screen.getByText(UI_TEXT.reportUi.noHistory)).toBeTruthy()
  })

  it('edits all four DestinationPicker destination types, formats, verification, and provider connects', () => {
    const connections: ReportMailConnection[] = [
      { provider: 'gmail', vaultItemId: 'mail-1' },
      { provider: 'outlook', vaultItemId: 'mail-2' },
    ]
    const choices: ReportDestination[] = [
      {
        type: 'save',
        id: 'save-1',
        root: '/tmp/reports',
        storage: 'local',
        template: '{kind}-{date}.md',
        retention: 7,
      },
      { type: 'browser', id: 'browser-1', storage: 'local' },
      {
        type: 'email',
        id: 'email-1',
        address: 'lead@Example.Test',
        connection: connections[0]!,
      },
      {
        type: 'post',
        id: 'post-1',
        target: { repository: 'RandyNorthrup/muse-spark-code', number: 307, kind: 'issueComment' },
      },
    ]

    let current: readonly ReportDestination[] = choices.slice(0, 3)
    const formats: string[] = []
    const pickedFolders: string[] = []
    const connected: string[] = []
    const verified: string[] = []

    const renderPicker = (destinations: readonly ReportDestination[]) => (
      <DestinationPicker
        destinations={destinations}
        choices={choices}
        format="md"
        connections={connections}
        verifiedRecipients={[]}
        connectableProviders={['gmail', 'outlook']}
        onChange={(next) => {
          current = next
        }}
        onFormat={(fmt) => {
          formats.push(fmt)
        }}
        onPickFolder={(id) => {
          pickedFolders.push(id)
        }}
        onConnect={(provider) => {
          connected.push(provider)
        }}
        onVerify={(id) => {
          verified.push(id)
        }}
      />
    )

    const view = render(renderPicker(current))

    // Toggle 4th choice (post) on
    const checkboxes = screen.getAllByRole<HTMLInputElement>('checkbox')
    fireEvent.click(checkboxes[3]!)
    expect(current).toHaveLength(4)

    // Rerender with all 4 destinations active
    view.rerender(renderPicker(current))

    // Format change
    fireEvent.change(screen.getByLabelText(UI_TEXT.reportUi.format), { target: { value: 'json' } })
    expect(formats).toEqual(['json'])

    // Save destination edits
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportUi.saveDestination }))
    expect(pickedFolders).toEqual(['save-1'])
    fireEvent.change(screen.getByLabelText(UI_TEXT.reportUi.nameTemplate), {
      target: { value: 'daily.md' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.reportUi.retention), {
      target: { value: '14' },
    })

    // Email destination edits & unverified warning & verify button
    expect(screen.getByText(UI_TEXT.reportUi.recipientUnverified)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(UI_TEXT.reportUi.recipient), {
      target: { value: 'owner@example.test' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.reportLabels.provider), {
      target: { value: 'mail-2' },
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.reportUi.verifyRecipient }))
    expect(verified).toEqual(['email-1'])

    // Connect buttons
    fireEvent.click(
      screen.getByRole('button', { name: `${UI_TEXT.reportLabels.provider} (Gmail)` }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: `${UI_TEXT.reportLabels.provider} (Outlook)` }),
    )
    expect(connected).toEqual(['gmail', 'outlook'])

    // Remove destination via delete button and via checkbox uncheck
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.memoryDeleteAction })[0]!)
    expect(current.some((d) => d.id === 'save-1')).toBe(false)
    fireEvent.click(checkboxes[1]!)
  })

  it('walks JudgeSetupApp and all step views from scan through recommendation, licence, install, and done', () => {
    const posted: unknown[] = []
    const reported: string[] = []
    const savedStates: unknown[] = []
    const host: HostBridge = {
      post: (msg) => {
        posted.push(msg)
      },
      savedState: () => undefined,
      saveState: (state) => {
        savedStates.push(state)
      },
      messages: window,
    }
    const pushSnapshot = (snapshot: JudgeSetupSnapshot) => {
      dispatchWindowMessage({ type: 'judgeSetup/snapshot', snapshot })
    }

    render(
      <JudgeSetupApp
        host={host}
        report={(source) => {
          reported.push(source)
        }}
      />,
    )
    expect(posted).toEqual([{ type: 'judgeSetup/ready' }])
    expect(screen.getByRole('status')).toHaveTextContent(UI_TEXT.loadingOutput)

    // Malformed message reports error
    dispatchWindowMessage({ type: 'badMessage' })
    expect(reported).toEqual(['hostMessage'])

    // Step 1: scan idle -> startScan, then running, then error -> scanAgain
    pushSnapshot({ step: 'scan', running: false, summary: [] })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.scanStart }))
    expect(posted).toContainEqual({
      type: 'judgeSetup/command',
      message: { command: 'startScan' },
    })

    pushSnapshot({ step: 'scan', running: true, summary: ['GPU: RTX 4090'] })
    expect(screen.getByRole('status')).toHaveTextContent(UI_TEXT.judgeSetupWizard.scanning)

    pushSnapshot({ step: 'scan', running: false, summary: ['CPU only'], error: 'probe timeout' })
    expect(screen.getByRole('alert')).toHaveTextContent('probe timeout')
    expect(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.scanAgain })).toBeTruthy()

    // Step 2: recommendation with fitting models + Advanced controls
    pushSnapshot({
      step: 'recommendation',
      model: 'qwen2.5:7b',
      downloadBytes: 4_500_000_000,
      backend: 'cuda',
      p95Ms: 180,
      classes: ['I', 'S'],
      fitting: ['qwen2.5:7b', 'llama3.2:3b'],
      reasons: ['Fits 24 GB VRAM'],
      cpuOnly: false,
      hosted: false,
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.judgeSetupWizard.advancedModel), {
      target: { value: 'llama3.2:3b' },
    })
    fireEvent.click(screen.getByLabelText(UI_TEXT.judgeSetupWizard.cpuOnly))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.hosted }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.skip }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.install }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.wizardBack }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.setUpLater }))

    expect(posted).toContainEqual({
      type: 'judgeSetup/command',
      message: { command: 'chooseModel', model: 'llama3.2:3b' },
    })
    expect(posted).toContainEqual({
      type: 'judgeSetup/command',
      message: { command: 'chooseCpuOnly' },
    })
    expect(posted).toContainEqual({
      type: 'judgeSetup/command',
      message: { command: 'chooseHosted' },
    })
    expect(posted).toContainEqual({
      type: 'judgeSetup/command',
      message: { command: 'chooseSkip' },
    })
    expect(posted).toContainEqual({
      type: 'judgeSetup/command',
      message: { command: 'startInstall' },
    })
    expect(posted).toContainEqual({ type: 'judgeSetup/command', message: { command: 'back' } })
    expect(posted).toContainEqual({
      type: 'judgeSetup/command',
      message: { command: 'setUpLater' },
    })

    // Recommendation with no fitting model
    pushSnapshot({
      step: 'recommendation',
      backend: 'cpu',
      classes: [],
      fitting: [],
      reasons: [],
      cpuOnly: true,
      hosted: false,
    })
    expect(screen.getByRole('status')).toHaveTextContent(UI_TEXT.judgeSetupWizard.fitsNothing)

    // Step 3: licence step with link and accept button
    pushSnapshot({
      step: 'licence',
      model: 'qwen2.5:7b',
      name: 'Apache-2.0',
      url: 'https://www.apache.org/licenses/LICENSE-2.0',
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.licenceLink }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.acceptLicence }))
    expect(posted).toContainEqual({
      type: 'judgeSetup/openExternal',
      url: 'https://www.apache.org/licenses/LICENSE-2.0',
    })
    expect(posted).toContainEqual({
      type: 'judgeSetup/command',
      message: { command: 'acceptLicence' },
    })

    // Step 4: install across all 7 phases + bounded progress + error retry
    for (const phase of JUDGE_SETUP_PHASES) {
      pushSnapshot({
        step: 'install',
        model: 'qwen2.5:7b',
        phase,
        doneBytes: 250_000,
        totalBytes: 1_000_000,
      })
      expect(screen.getByRole('progressbar')).toBeTruthy()
    }
    pushSnapshot({
      step: 'install',
      model: 'qwen2.5:7b',
      phase: 'fetch',
      error: 'checksum mismatch',
    })
    expect(screen.getByRole('alert')).toHaveTextContent('checksum mismatch')
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.tryAgain }))

    // Step 5: done step with classes, checks, smoke score, and close
    pushSnapshot({
      step: 'done',
      model: 'qwen2.5:7b',
      backend: 'cuda',
      classes: [{ timingClass: 'I', on: true, reason: '180 ms p95' }],
      checks: [{ family: 'injection', on: true, reason: '99% recall' }],
      smokeCorrect: 10,
      smokeTotal: 10,
    })
    expect(screen.getByText('180 ms p95')).toBeTruthy()
    expect(screen.getByText('99% recall')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.close }))
    expect(posted).toContainEqual({ type: 'judgeSetup/command', message: { command: 'cancel' } })
  })
})
