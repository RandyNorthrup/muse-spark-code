// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ApprovalCard, type ApprovalDecisionInput } from '../../src/webview/components/ApprovalCard'
import { DevicePanel } from '../../src/webview/maker/DevicePanel'
import { createMakerStore } from '../../src/webview/maker/store'
import {
  BROWSER_CHECK_SUBJECT_KIND,
  BROWSER_CHECK_WIDEN_SUBJECT_KIND,
} from '../../src/shared/browserCheckConstants'
import {
  MAKER_PROTOCOL_VERSION,
  MODEL_API_SUBAGENT_TOOLS,
  UI_TEXT,
  WEB_FETCH_SUBJECT_KIND,
} from '../../src/shared/constants'
import type { MakerSurfaceMessage } from '../../src/shared/makerProtocol'
import type { PendingApproval } from '../../src/webview/state/uiState'

afterEach(() => {
  cleanup()
})

function makeApproval(overrides?: Partial<PendingApproval>): PendingApproval {
  return {
    approvalId: 'appr-1',
    requirementId: { approvalId: 'appr-1', sourceIndex: 0 },
    subject: {
      kind: 'shell',
      command: 'npm run build',
      stages: [
        {
          requirementId: { approvalId: 'appr-1', sourceIndex: 0 },
          argv: ['npm', 'run', 'build'],
          position: 1,
          totalStages: 2,
        },
        {
          requirementId: { approvalId: 'appr-1', sourceIndex: 1 },
          argv: ['npm', 'test'],
          position: 2,
          totalStages: 2,
        },
      ],
    },
    rawArgs: '{"command":"npm run build && npm test"}',
    isProtectedWrite: true,
    isJudgeEscalated: true,
    judgeCaution: true,
    note: 'Check build output first.',
    availableChoices: [
      {
        choiceId: 'allow-once',
        label: 'Allow once',
        decision: 'approved',
        scope: 'once',
        acceptsFeedback: false,
      },
      {
        choiceId: 'reject',
        label: 'Reject',
        decision: 'rejected',
        scope: 'once',
        acceptsFeedback: true,
        rulePreview: 'Deny this stage',
      },
    ],
    ...overrides,
  }
}

describe('ApprovalCard and DevicePanel real-code React workflows', () => {
  it('renders ApprovalCard subject variants, multi-stage badges, feedback submission, and duplicate-click locking', () => {
    const decisions: ApprovalDecisionInput[] = []
    const base = makeApproval()
    const { rerender } = render(
      <ApprovalCard
        approval={base}
        toolName="bash"
        onDecide={(decision) => {
          decisions.push(decision)
        }}
      />,
    )

    // Multi-stage header, flags, judge caution, note, and feedback box all render.
    expect(screen.getByText('npm run build')).toBeTruthy()
    expect(screen.getByText(UI_TEXT.approvalProtectedWrite)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.approvalJudgeEscalated)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.judgeCaution)).toBeTruthy()
    expect(screen.getByText('Check build output first.')).toBeTruthy()

    const textarea = screen.getByPlaceholderText(UI_TEXT.approvalFeedbackPlaceholder)
    fireEvent.change(textarea, { target: { value: '  please run lint first  ' } })

    // Clicking Reject sends trimmed feedback once; second rapid click before rerender is ignored.
    const rejectBtn = screen.getByRole('button', { name: 'Reject' })
    fireEvent.click(rejectBtn)
    fireEvent.click(rejectBtn)
    expect(decisions).toHaveLength(1)
    expect(decisions[0]?.choiceId).toBe('reject')
    expect(decisions[0]?.feedback).toBe('please run lint first')

    // Host locking disables buttons; clearing decidedSourceIndex unlocks the stage again.
    rerender(
      <ApprovalCard
        approval={{ ...base, decidedSourceIndex: 0 }}
        toolName="bash"
        onDecide={(decision) => {
          decisions.push(decision)
        }}
      />,
    )
    expect(screen.getByRole('button', { name: 'Allow once' }).hasAttribute('disabled')).toBe(true)

    rerender(
      <ApprovalCard
        approval={{ ...base, decidedSourceIndex: undefined, hasMovedOn: true }}
        toolName="bash"
        onDecide={(decision) => {
          decisions.push(decision)
        }}
      />,
    )
    expect(screen.getByText(UI_TEXT.promptMovedOn)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Allow once' }))
    expect(decisions).toHaveLength(2)
    expect(decisions[1]?.feedback).toBeUndefined()

    // Subagent spawn objective extraction, webFetch, browserCheck, browserCheckWiden, and tool subjects.
    rerender(
      <ApprovalCard
        approval={makeApproval({
          subject: { kind: 'tool', target: 'spawn_subagent' },
          rawArgs: JSON.stringify({ objective: 'Audit token rotation paths' }),
          isProtectedWrite: false,
          isJudgeEscalated: false,
          judgeCaution: false,
          note: undefined,
        })}
        toolName={MODEL_API_SUBAGENT_TOOLS.spawn}
        onDecide={() => {
          // Sink.
        }}
      />,
    )
    expect(screen.getByText('Audit token rotation paths')).toBeTruthy()

    rerender(
      <ApprovalCard
        approval={makeApproval({
          subject: { kind: BROWSER_CHECK_WIDEN_SUBJECT_KIND, host: 'localhost:3000' },
          rawArgs: '{invalid-json',
        })}
        toolName={MODEL_API_SUBAGENT_TOOLS.spawn}
        onDecide={() => {
          // Sink.
        }}
      />,
    )
    expect(screen.getByText(UI_TEXT.approvalBrowserCheckWidenResidual)).toBeTruthy()

    rerender(
      <ApprovalCard
        approval={makeApproval({
          subject: { kind: WEB_FETCH_SUBJECT_KIND, host: 'docs.example.com' },
        })}
        toolName="web_fetch"
        onDecide={() => {
          // Sink.
        }}
      />,
    )
    expect(screen.getByText('docs.example.com')).toBeTruthy()

    rerender(
      <ApprovalCard
        approval={makeApproval({
          subject: { kind: BROWSER_CHECK_SUBJECT_KIND, host: 'localhost:4173' },
        })}
        toolName="browser_check"
        onDecide={() => {
          // Sink.
        }}
      />,
    )
    expect(screen.getByText('localhost:4173')).toBeTruthy()
  })

  it('drives DevicePanel hardware enable/disable, machine status, presets, and serial controls over real createMakerStore', () => {
    const posted: MakerSurfaceMessage[] = []
    const store = createMakerStore({
      post: (message) => {
        posted.push(message)
      },
      savedState: () => undefined,
      saveState: () => {
        // Sink.
      },
      messages: window,
    })

    // 1. Untrusted / unattended disabled state prevents enabling hardware and adding machines.
    store.receive({
      v: MAKER_PROTOCOL_VERSION,
      type: 'makerState',
      isTrusted: false,
      hardwareEnabled: false,
      isInteractive: false,
      machines: [],
      ports: [],
    })
    let closeCount = 0
    let openedAdd = 0
    const renderPanel = () => (
      <DevicePanel
        state={store.getState()}
        send={store.send}
        onClose={() => {
          closeCount += 1
        }}
        onAdd={() => {
          openedAdd += 1
        }}
        stop={<button type="button">E-STOP</button>}
      />
    )
    const { rerender } = render(renderPanel())
    expect(screen.getByText(UI_TEXT.makerTrustRequired)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.makerUnattendedDenied)).toBeTruthy()
    expect(
      screen.getByRole('button', { name: UI_TEXT.makerEnableHardware }).hasAttribute('disabled'),
    ).toBe(true)

    // 2. Trusted interactive disabled state accepts reason and posts makerHardware enabled=true.
    store.receive({
      v: MAKER_PROTOCOL_VERSION,
      type: 'makerState',
      isTrusted: true,
      hardwareEnabled: false,
      isInteractive: true,
      machines: [],
      ports: [],
    })
    rerender(renderPanel())
    const reasonInput = screen.getByLabelText(UI_TEXT.makerHardwareReason)
    fireEvent.change(reasonInput, { target: { value: 'Bench test printer' } })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.makerEnableHardware }))
    expect(posted.some((m) => m.type === 'makerHardware' && m.enabled)).toBe(true)

    // 3. Enabled state with a machine, its status (unhomed + empty limits + warning), a serial port, and presets.
    const regId = '11111111-1111-4111-8111-111111111111'
    store.receive({
      v: MAKER_PROTOCOL_VERSION,
      type: 'makerState',
      isTrusted: true,
      hardwareEnabled: true,
      isInteractive: true,
      machines: [
        {
          registrationId: regId,
          id: 'printer-1',
          name: 'Voron 2.4',
          kind: 'moonraker',
          category: 'printer',
          endpoint: 'http://127.0.0.1:7125',
          limits: {},
        },
      ],
      ports: [
        {
          kind: 'serial',
          port: 'COM5',
          vid: '2e8a',
          pid: '000a',
          description: 'RP2040',
        },
      ],
    })
    store.receive({
      v: MAKER_PROTOCOL_VERSION,
      type: 'makerStatus',
      machineId: 'printer-1',
      status: {
        identity: 'Voron-Klipper',
        state: 'ready',
        isHomed: false,
        limits: {},
        blockedCommands: [],
        warnings: ['limitsUnavailable'],
      },
    })
    store.receive({
      v: MAKER_PROTOCOL_VERSION,
      type: 'makerPresets',
      event: {
        type: 'presetsOffered',
        title: 'Detected Maker Checks',
        kinds: ['gcode'],
        skillIds: ['maker_gcode'],
        presets: [
          {
            type: 'gcode',
            id: 'preset-gcode-1',
            kind: 'gcode',
            name: 'Inspect print.gcode',
            path: 'parts/print.gcode',
          },
        ],
        notices: ['Check bed clearance before homing.'],
        isCircuitPyRoot: false,
        hasMachineConfig: true,
      },
    })

    rerender(renderPanel())

    expect(screen.getByText('Voron 2.4')).toBeTruthy()
    expect(screen.getByText(UI_TEXT.makerNotHomed)).toBeTruthy()
    expect(screen.getAllByText(UI_TEXT.makerLimitsUnavailable).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Detected Maker Checks')).toBeTruthy()
    expect(screen.getByText('Check bed clearance before homing.')).toBeTruthy()

    // Trigger status query, preset choice, add machine, remove machine, serial read/write, and disable hardware.
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.makerStatusLabel }))
    fireEvent.click(screen.getByRole('button', { name: 'Inspect print.gcode' }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.makerAddMachine }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.makerRemoveMachine }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.makerReadSerial }))

    // Serial write stays disabled until valid even-length hex is entered.
    const writeBtn = screen.getByRole('button', { name: UI_TEXT.makerWriteSerial })
    expect(writeBtn.hasAttribute('disabled')).toBe(true)
    const hexBox = screen.getByLabelText(UI_TEXT.makerPayloadHex)
    fireEvent.change(hexBox, { target: { value: 'deadbeef' } })
    fireEvent.click(screen.getByLabelText('DTR'))
    fireEvent.click(screen.getByLabelText('RTS'))
    fireEvent.click(writeBtn)

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.makerDisableHardware }))
    expect(openedAdd).toBe(1)
    expect(closeCount).toBe(0)
    expect(posted.some((m) => m.type === 'makerStatus' && m.machineId === 'printer-1')).toBe(true)
    expect(
      posted.some((m) => m.type === 'makerChoosePreset' && m.presetId === 'preset-gcode-1'),
    ).toBe(true)
    expect(posted.some((m) => m.type === 'makerRemoveMachine' && m.machineId === 'printer-1')).toBe(
      true,
    )
    expect(posted.some((m) => m.type === 'makerSerial' && m.operation === 'read')).toBe(true)
    expect(
      posted.some(
        (m) =>
          m.type === 'makerSerial' &&
          m.operation === 'write' &&
          m.payloadHex === 'deadbeef' &&
          m.dtr &&
          m.rts,
      ),
    ).toBe(true)
    expect(posted.some((m) => m.type === 'makerHardware' && !m.enabled)).toBe(true)
    store.dispose()
  })
})
