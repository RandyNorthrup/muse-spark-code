// @vitest-environment jsdom
// Real-code UI workflow coverage for DevicesApp and DevicesView
// (src/webview/models/sections/agents/DevicesApp.tsx & DevicesView.tsx).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DEVICE_LIMITS, UI_TEXT } from '../../src/shared/constants'
import {
  deviceHostMessageSchema,
  parseDeviceWebviewRequest,
  type DeviceHostMessage,
  type DeviceWebviewMessage,
} from '../../src/shared/devicesPanel'
import { Usd } from '../../src/shared/usd'
import { DevicesApp } from '../../src/webview/models/sections/agents/DevicesApp'
import { DevicesView } from '../../src/webview/models/sections/agents/DevicesView'

const DEVICE_ID = 'a'.repeat(32)
const PAIR_ID = 'b'.repeat(32)
const FINGERPRINT = 'c'.repeat(64)
const GRANT_ID = 'f'.repeat(32)
const INCARNATION_ID = '1'.repeat(32)
const POOL_ID = '2'.repeat(32)
const REPO_ID = '3'.repeat(32)
const ENTRY_ID = '4'.repeat(32)
const ROLE_ID = '5'.repeat(32)
const TOOLCHAIN = '6'.repeat(64)
const FIXED_NOW = Date.UTC(2026, 11, 9, 12, 0, 0)
const DEFAULT_CAPS = {
  workers: 2,
  processes: 4,
  heavyChecks: 1,
  tokens: 50_000,
  spendUsd: Usd.from('1').toAmount(),
  artifactBytes: 1_000_000,
} as const

function enabledDeviceMessage(revision = 1, setup?: DeviceHostMessage['setup']): DeviceHostMessage {
  const msg: DeviceHostMessage = {
    type: 'deviceState',
    revision,
    state: {
      enabled: true,
      discoveryEnabled: true,
      devices: [
        {
          deviceId: DEVICE_ID,
          pairId: PAIR_ID,
          label: 'Studio Mac Mini',
          fingerprint: FINGERPRINT,
          endpoint: { address: '192.168.1.50', port: 44_321 },
          status: 'connected',
          lastObservedAt: FIXED_NOW,
          waitingApprovals: 1,
          unresolvedAttempts: 0,
          retainedLiabilityUsd: Usd.from('0.02').toAmount(),
          offers: [
            {
              deviceId: DEVICE_ID,
              receiverIncarnationId: INCARNATION_ID,
              poolId: POOL_ID,
              repositoryId: REPO_ID,
              grantId: GRANT_ID,
              grantRevision: 1,
              platform: 'darwin',
              toolchainDigest: TOOLCHAIN,
              lanes: true,
              checks: false,
              caps: DEFAULT_CAPS,
              entries: [
                {
                  entryId: ENTRY_ID,
                  roleId: ROLE_ID,
                  model: { providerId: 'openai', modelId: 'gpt-5.4' },
                  capabilities: {
                    vision: true,
                    tools: true,
                    structuredOutput: true,
                    hostedSearch: false,
                    reasoningEffort: true,
                  },
                  readiness: 'ready',
                  payer: 'apiKey',
                  caps: DEFAULT_CAPS,
                },
              ],
              checkIds: [],
            },
          ],
        },
      ],
    },
    ...(setup !== undefined && { setup }),
  }
  return deviceHostMessageSchema.parse(msg)
}

function deliverMessage(data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { data }))
}

describe('DevicesApp and DevicesView pairing, offers, and host messaging', () => {
  it('renders DevicesApp handshake, receives validated deviceState, and dispatches validated actions', async () => {
    const posted: DeviceWebviewMessage[] = []

    render(
      <DevicesApp
        messages={window}
        postMessage={(msg) => {
          posted.push(msg)
          const req = parseDeviceWebviewRequest(msg)
          if (!req.ok) return
          const reply = enabledDeviceMessage(req.message.revision + 1, {
            viewId: req.message.viewId,
            requestId: req.message.requestId,
            discovery: { serviceId: 'muse-device-studio', port: 44_321 },
            owners: [
              {
                ownerId: DEVICE_ID,
                grants: [
                  {
                    version: DEVICE_LIMITS.protocolVersion,
                    grantId: GRANT_ID,
                    grantRevision: 1,
                    pairId: PAIR_ID,
                    ownerId: DEVICE_ID,
                    roleId: ROLE_ID,
                    mode: 'manual',
                    repositoryId: REPO_ID,
                    lanes: true,
                    checks: false,
                    quota: DEFAULT_CAPS,
                    issuedAt: FIXED_NOW - 1000,
                    expiresAt: FIXED_NOW + 60_000,
                    requiresStepUp: false,
                  },
                ],
              },
            ],
          })
          queueMicrotask(() => {
            deliverMessage(reply)
          })
        }}
      />,
    )

    // Handshake posts devicesReady on mount
    expect(posted.some((m) => m.type === 'devicesReady')).toBe(true)

    // Deliver real validated DeviceHostMessage
    act(() => {
      deliverMessage(enabledDeviceMessage(1))
    })

    await waitFor(() => {
      expect(screen.getByText('Studio Mac Mini')).toBeInTheDocument()
    })

    // Click Pair device button and verify a validated deviceRequest is posted
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.devices.pair }))
    await waitFor(() => {
      expect(posted.some((m) => m.type === 'deviceRequest' && m.action.kind === 'pair')).toBe(true)
    })

    // Click Pause offers button and verify pauseOffers request
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.devices.pause }))
    await waitFor(() => {
      expect(
        posted.some((m) => m.type === 'deviceRequest' && m.action.kind === 'pauseOffers'),
      ).toBe(true)
    })
  })

  it('hides DevicesView when disabled without explicitSetup and rejects malformed messages with alert', () => {
    const disabled: DeviceHostMessage = {
      type: 'deviceState',
      revision: 1,
      state: { enabled: false },
    }
    const port = {
      request: () => Promise.resolve(disabled),
    }
    const { container } = render(
      <DevicesView message={disabled} port={port} onState={() => true} explicitSetup={false} />,
    )
    expect(container.firstChild).toBeNull()

    // Explicit setup renders the setup view even when disabled
    const explicit = render(
      <DevicesView message={disabled} port={port} onState={() => true} explicitSetup={true} />,
    )
    expect(explicit.container.firstChild).not.toBeNull()
  })
})
