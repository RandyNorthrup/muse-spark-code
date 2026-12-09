// @vitest-environment jsdom
// Real-code UI and runtime workflow coverage for PlaybookPanel
// (src/webview/playbook/PlaybookPanel.tsx), PlaybookMap & PlaybookLink
// (src/webview/playbook/PlaybookMap.tsx), and playbook CLI/command helpers
// (src/runtime/playbook/command.ts).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  changedPlaybookSettings,
  parsePlaybookCommand,
  runPlaybookCli,
  runPlaybookCommand,
  type PlaybookChange,
  type PlaybookSnapshot,
  type PlaybookSurfacePort,
} from '../../src/runtime/playbook/command'
import type { PlaybookPanelRequest } from '../../src/runtime/playbook/panelWire'
import { UI_TEXT } from '../../src/shared/constants'
import { defaultPlaybookSettings, type PlaybookRecord } from '../../src/shared/playbook'
import { PlaybookLink, PlaybookMap } from '../../src/webview/playbook/PlaybookMap'
import { PlaybookPanel } from '../../src/webview/playbook/PlaybookPanel'

const TEAM_ID = 'team-alpha'
const FIXED_AT = 1_760_000_000_000

function makeMemoryPlaybookPort(): PlaybookSurfacePort {
  let snapshot: PlaybookSnapshot = {
    settings: defaultPlaybookSettings(TEAM_ID),
    records: [],
  }
  return {
    read: () => Promise.resolve(snapshot),
    change: (change: PlaybookChange) => {
      const nextSettings = changedPlaybookSettings(snapshot.settings, change, 'owner', FIXED_AT)
      snapshot = { ...snapshot, settings: nextSettings }
      return Promise.resolve(snapshot)
    },
  }
}

function sendPlaybookEnvelope(message: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'playbook', message } }))
}

describe('PlaybookPanel, PlaybookMap, PlaybookLink, and command runtime', () => {
  it('loads snapshot, switches status/record/settings views, validates inputs, and persists rule & patchRoundsMax changes', async () => {
    const port = makeMemoryPlaybookPort()
    const view = render(<PlaybookPanel port={port} />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: UI_TEXT.playbookSettings })).toBeInTheDocument()
    })

    // Switch to record view, then settings view
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.playbookRecord }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.playbookSettings }))
    expect(screen.getByText(UI_TEXT.playbookSafetyAlwaysOn)).toBeInTheDocument()

    // Uncheck first rule without a reason -> shows required reason alert
    const firstToggle = screen.getAllByRole('checkbox')[0]!
    fireEvent.click(firstToggle)
    const saveButtons = screen.getAllByRole('button', { name: UI_TEXT.playbookSave })
    fireEvent.click(saveButtons[0]!)
    expect(screen.getByText(UI_TEXT.playbookReasonRequired)).toBeInTheDocument()

    // Enter valid reason and save -> persists via real changedPlaybookSettings and announces saved
    const reasonArea = screen.getByRole('textbox')
    fireEvent.change(reasonArea, { target: { value: 'Owner temporary override for release' } })
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.playbookSave })[0]!)
    await waitFor(() => {
      expect(screen.getByText(UI_TEXT.playbookSaved)).toBeInTheDocument()
    })

    // Invalid patchRoundsMax (-1) shows alert; valid patchRoundsMax (4) persists
    const numberInput = screen.getByRole('spinbutton')
    fireEvent.change(numberInput, { target: { value: '-1' } })
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.playbookSave }).at(-1)!)
    expect(screen.getByText(UI_TEXT.playbookPatchRoundsInvalid)).toBeInTheDocument()

    fireEvent.change(numberInput, { target: { value: '4' } })
    fireEvent.click(screen.getAllByRole('button', { name: UI_TEXT.playbookSave }).at(-1)!)
    await waitFor(() => {
      expect(screen.getByRole<HTMLInputElement>('spinbutton').value).toBe('4')
    })

    view.unmount()

    // Error state when port read rejects
    const failingPort: PlaybookSurfacePort = {
      read: () => Promise.reject(new Error('disk unreadable')),
      change: () => Promise.reject(new Error('disk unreadable')),
    }
    const vErr = render(<PlaybookPanel port={failingPort} />)
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.playbookUnavailable)
    })
    vErr.unmount()
  })

  it('toggles PlaybookMap and links host hello, bridge port, stale retry, records, and failure via PlaybookLink', async () => {
    const port = makeMemoryPlaybookPort()
    const mapView = render(
      <PlaybookMap port={port}>
        <div>Agent map child content</div>
      </PlaybookMap>,
    )
    expect(screen.getByText('Agent map child content')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.playbookSettings }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: UI_TEXT.agentBack })).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.agentBack }))
    expect(screen.getByText('Agent map child content')).toBeInTheDocument()
    mapView.unmount()

    // Drive PlaybookLink over window MessageEvents
    const posted: PlaybookPanelRequest[] = []
    const receivedPorts: (PlaybookSurfacePort | undefined)[] = []
    const receivedRecords: Readonly<Record<string, readonly PlaybookRecord[]>>[] = []

    const linkView = render(
      <PlaybookLink
        post={(m) => {
          posted.push(m)
        }}
        agents={[{ itemId: 'row-1', agentId: 'agent-1', sessionId: 'sess-1' }]}
        onPort={(p) => {
          receivedPorts.push(p)
        }}
        onRecords={(r) => {
          receivedRecords.push(r)
        }}
      />,
    )
    expect(posted[0]).toEqual({ type: 'playbookHello' })

    // Respond with hello (including spawnGap)
    act(() => {
      sendPlaybookEnvelope({ type: 'playbookHello', workspaceId: 'ws-1', spawnGap: true })
    })
    expect(screen.getByText(UI_TEXT.playbookMuseCodeStarts)).toBeInTheDocument()
    expect(receivedPorts.some((p) => p !== undefined)).toBe(true)

    const agentsReq = posted.find((m) => m.type === 'playbookAgents')
    expect(agentsReq?.type).toBe('playbookAgents')
    if (agentsReq?.type === 'playbookAgents') {
      // First report stale failure -> shows stale alert with Retry
      act(() => {
        sendPlaybookEnvelope({
          type: 'playbookAgentsFailed',
          bridgeId: agentsReq.bridgeId,
          workspaceId: agentsReq.workspaceId,
          requestId: agentsReq.requestId,
        })
      })
      expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.playbookRecordStale)

      // Then deliver real agents payload
      act(() => {
        sendPlaybookEnvelope({
          type: 'playbookAgents',
          bridgeId: agentsReq.bridgeId,
          workspaceId: agentsReq.workspaceId,
          requestId: agentsReq.requestId,
          records: { 'row-1': [] },
        })
      })
      expect(receivedRecords).toEqual([{ 'row-1': [] }])
    }

    // Finally deliver playbookFailed -> alert + Retry increments attempt
    act(() => {
      sendPlaybookEnvelope({ type: 'playbookFailed' })
    })
    expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.playbookUnavailable)
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.agentRetry }))
    expect(posted.filter((m) => m.type === 'playbookHello').length).toBeGreaterThanOrEqual(2)
    linkView.unmount()
  })

  it('parses and executes playbook CLI commands across status, settings, fallbackReviewer, and error codes', async () => {
    expect(parsePlaybookCommand([])).toEqual({ view: 'status' })
    expect(parsePlaybookCommand(['record'])).toEqual({ view: 'record' })
    expect(parsePlaybookCommand(['settings', 'patchRoundsMax', '5'])).toEqual({
      view: 'settings',
      change: { patchRoundsMax: 5 },
    })
    expect(
      parsePlaybookCommand(['settings', 'threeStrikes', 'off', 'temporary', 'override']),
    ).toEqual({
      view: 'settings',
      change: { rule: 'threeStrikes', enabled: false, reason: 'temporary override' },
    })
    expect(
      parsePlaybookCommand(['settings', 'fallbackReviewer', 'rev-2', 'classifier', 'blocked']),
    ).toEqual({
      view: 'settings',
      change: { fallbackReviewer: 'rev-2', reason: 'classifier blocked' },
    })
    expect(parsePlaybookCommand(['settings', 'fallbackReviewer', 'off'])).toEqual({
      view: 'settings',
      change: { fallbackReviewer: 'off' },
    })
    expect(parsePlaybookCommand(['unknown'])).toBeUndefined()

    const port = makeMemoryPlaybookPort()
    const stdout: string[] = []
    const stderr: string[] = []
    const cliDeps = {
      port,
      writeStdout: (t: string) => {
        stdout.push(t)
      },
      printError: (t: string) => {
        stderr.push(t)
      },
    }

    expect(await runPlaybookCli(['settings', 'patchRoundsMax', '3'], cliDeps)).toBe(0)
    expect(
      await runPlaybookCli(['settings', 'fallbackReviewer', 'rev-9', 'owner', 'choice'], cliDeps),
    ).toBe(0)
    expect(await runPlaybookCli(['settings', 'fallbackReviewer', 'off'], cliDeps)).toBe(0)
    expect(stdout.length).toBe(3)
    expect(await runPlaybookCli(['bogus-subcommand'], cliDeps)).toBe(2)
    expect(stderr.length).toBeGreaterThanOrEqual(1)

    const unavailable = await runPlaybookCommand({ view: 'status' }, undefined)
    expect(unavailable).toEqual({ ok: false, text: UI_TEXT.playbookUnavailable })
  })
})
