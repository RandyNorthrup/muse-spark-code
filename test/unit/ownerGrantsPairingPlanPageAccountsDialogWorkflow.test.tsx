// @vitest-environment jsdom
import { randomUUID } from 'node:crypto'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { NODE_PROTOCOL_VERSION, UI_TEXT } from '../../src/shared/constants'
import type { DeviceOwnerGrants } from '../../src/shared/devicesPanel'
import type { AccountsPolicyQuestion, AccountsRequest } from '../../src/shared/hostApi/accounts'
import { Usd } from '../../src/shared/usd'
import { AccountsConfirmationDialog } from '../../src/webview/models/sections/accounts/AccountsConfirmationDialog'
import {
  grantRefusalText,
  OwnerGrants,
} from '../../src/webview/models/sections/devices/grants/OwnerGrants'
import { NodeBrowserAuth } from '../../src/webview/node/auth/client'
import { NodePairing } from '../../src/webview/node/auth/Pairing'
import { PlanPage } from '../../src/webview/presentation/PlanPage'

const PAIR_ID = '0123456789abcdef0123456789abcdef'
const NOOP_PROMISE = () => Promise.resolve()
const EXPIRED_RESPONDER = () => Promise.resolve(Response.json({ code: 'expired' }, { status: 401 }))

afterEach(() => {
  cleanup()
})

function makePolicyQuestion(): AccountsPolicyQuestion {
  return {
    questionId: randomUUID(),
    providerGeneration: 1,
    policy: {
      provider: 'openai',
      product: 'chatgpt-plus',
      recordVersion: '2026-12-09',
      checkedAt: '2026-12-09',
      isStale: false,
      pooling: 'confirm',
      multipleAccounts: 'conditions',
      isCredentialHeld: false,
      recovery: 'none',
      sources: [
        {
          quote: 'Users may maintain separate accounts where permitted.',
          url: 'https://example.com/policy',
          pageDate: '2026-12-01',
        },
      ],
    },
  }
}

describe('OwnerGrants, NodePairing, PlanPage, and AccountsConfirmationDialog real-code workflows', () => {
  it('renders OwnerGrants across empty, refusal variants, lanes/checks scopes, and revoke callback', () => {
    expect(grantRefusalText('grant-expired')).toBe(UI_TEXT.devices.grantExpired)
    expect(grantRefusalText('owner-mismatch')).toBe(UI_TEXT.devices.ownerMismatch)
    expect(grantRefusalText('grant-revoked')).toBe(UI_TEXT.devices.revokedHelp)
    expect(grantRefusalText('scope-denied')).toBe(UI_TEXT.devices.grantHelp)

    const revoked: [string, string][] = []
    const view = render(
      <OwnerGrants
        owners={[]}
        busy={false}
        refusal={{
          version: 1,
          pairId: PAIR_ID,
          ownerId: 'owner-1',
          reason: 'grant-expired',
          retryable: false,
        }}
        onRevoke={(ownerId, grantId) => {
          revoked.push([ownerId, grantId])
        }}
      />,
    )
    expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.devices.grantExpired)
    expect(screen.getByText(UI_TEXT.devices.noOffers)).toBeTruthy()

    const owners: DeviceOwnerGrants[] = [
      {
        ownerId: 'owner-alpha',
        grants: [
          {
            version: 1,
            grantId: '0123456789abcdef0123456789abcdef',
            grantRevision: 1,
            pairId: PAIR_ID,
            ownerId: 'owner-alpha',
            roleId: 'implementer',
            mode: 'acceptEdits',
            repositoryId: 'repo-1',
            lanes: true,
            checks: true,
            requiresStepUp: false,
            quota: {
              workers: 2,
              processes: 4,
              heavyChecks: 1,
              tokens: 50_000,
              spendUsd: Usd.from(1.25).toAmount(),
              artifactBytes: 2048,
            },
            issuedAt: 1_700_000_000_000,
            expiresAt: 1_700_003_600_000,
          },
          {
            version: 1,
            grantId: 'fedcba9876543210fedcba9876543210',
            grantRevision: 1,
            pairId: PAIR_ID,
            ownerId: 'owner-alpha',
            roleId: 'verifier',
            mode: 'plan',
            repositoryId: 'repo-2',
            lanes: false,
            checks: true,
            requiresStepUp: false,
            quota: {
              workers: 1,
              processes: 2,
              heavyChecks: 1,
              tokens: 10_000,
              spendUsd: Usd.from(0.5).toAmount(),
              artifactBytes: 1024,
            },
            issuedAt: 1_700_000_000_000,
            expiresAt: 1_700_003_600_000,
          },
          {
            version: 1,
            grantId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            grantRevision: 1,
            pairId: PAIR_ID,
            ownerId: 'owner-alpha',
            roleId: 'scout',
            mode: 'plan',
            repositoryId: 'repo-3',
            lanes: true,
            checks: false,
            requiresStepUp: false,
            quota: {
              workers: 1,
              processes: 1,
              heavyChecks: 0,
              tokens: 5000,
              spendUsd: Usd.from(0.1).toAmount(),
              artifactBytes: 512,
            },
            issuedAt: 1_700_000_000_000,
            expiresAt: 1_700_003_600_000,
          },
        ],
      },
    ]

    view.rerender(
      <OwnerGrants
        owners={owners}
        busy={false}
        refusal={undefined}
        onRevoke={(ownerId, grantId) => {
          revoked.push([ownerId, grantId])
        }}
      />,
    )
    expect(screen.getByText('owner-alpha')).toBeTruthy()
    expect(screen.getByText('repo-1')).toBeTruthy()
    expect(screen.getByText('repo-2')).toBeTruthy()
    expect(screen.getByText('repo-3')).toBeTruthy()

    const revokeButtons = screen.getAllByRole('button', { name: UI_TEXT.devices.revokeGrant })
    expect(revokeButtons.length).toBe(3)
    fireEvent.click(revokeButtons[0]!)
    expect(revoked).toEqual([['owner-alpha', '0123456789abcdef0123456789abcdef']])
  })

  it('enforces NodePairing certificate URL validation, fingerprint confirmation, enrollment, sign-in, and error classes', async () => {
    const fingerprint = 'a'.repeat(64)
    let nextResponder: () => Promise<Response> = EXPIRED_RESPONDER
    const fetchedBodies: string[] = []

    const auth = new NodeBrowserAuth('https://muse-home.local', (_url, init) => {
      if (typeof init?.body === 'string') fetchedBodies.push(init.body)
      return nextResponder()
    })

    // Cross-origin certificate URL throws forbidden
    expect(() =>
      render(
        <NodePairing
          fingerprint={fingerprint}
          name="muse-home.local"
          certificateUrl="https://evil.example/ca.pem"
          auth={auth}
          signedIn={() => undefined}
        />,
      ),
    ).toThrow(UI_TEXT.nodeErrors.forbidden)
    cleanup()

    render(
      <NodePairing
        fingerprint={fingerprint}
        name="muse-home.local"
        certificateUrl="/ca.pem"
        auth={auth}
        signedIn={() => undefined}
      />,
    )
    const checkbox = screen.getByRole('checkbox')
    const enrollBtn = screen.getByRole('button', { name: UI_TEXT.nodeLabels.enroll })
    const signInBtn = screen.getByRole('button', { name: UI_TEXT.nodeLabels.signin })
    expect(enrollBtn.hasAttribute('disabled')).toBe(true)
    expect(signInBtn.hasAttribute('disabled')).toBe(true)

    fireEvent.click(checkbox)
    const input = screen.getByLabelText(UI_TEXT.nodeLabels.setupCode)
    const validSetupCode = 'A'.repeat(43)
    fireEvent.change(input, { target: { value: validSetupCode } })
    expect(enrollBtn.hasAttribute('disabled')).toBe(false)

    // Protocol error maps to nodeErrors[code]
    fireEvent.click(enrollBtn)
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.nodeErrors.expired)
    })
    expect(fetchedBodies.at(-1)).toContain(validSetupCode)

    // Transport (TypeError), malformed JSON (SyntaxError), and insecure-context Error
    const failureResponders: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError('network')),
      () => Promise.resolve(new Response('{bad-json', { status: 200 })),
      () =>
        Promise.resolve(
          Response.json(
            {
              v: NODE_PROTOCOL_VERSION,
              id: 'challenge-id-12345',
              purpose: 'signin',
              challenge: 'abc123def456',
              rpId: 'muse-home.local',
              origin: 'https://muse-home.local',
              issuedAt: 1_700_000_000_000,
              expiresAt: 1_700_000_060_000,
            },
            { status: 200 },
          ),
        ),
    ]
    for (const responder of failureResponders) {
      nextResponder = responder
      fireEvent.click(signInBtn)
      await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.nodeAuth.trustRequired)
      })
    }
  })

  it('drives PlanPage across empty state, reading, stale-response superseding, carrier failure, open, and implement', async () => {
    const opened: string[] = []
    const implemented: string[] = []
    let shouldFailNextAction = false
    let shouldFailNextRead = false
    const pendingReads = new Map<string, (text: string) => void>()

    const view = render(
      <PlanPage
        plans={[]}
        onRead={() => Promise.resolve('')}
        onOpen={NOOP_PROMISE}
        onImplement={NOOP_PROMISE}
      />,
    )
    expect(screen.getByRole('status').textContent).toBe(UI_TEXT.plansNone)

    const plans = [
      { fileName: '01-plan.md', title: 'Alpha Plan', relativePath: 'plans\\01-plan.md' },
      { fileName: '02-plan.md', title: 'Beta Plan', relativePath: 'plans/02-plan.md' },
    ]
    view.rerender(
      <PlanPage
        plans={plans}
        onRead={(fileName) => {
          if (shouldFailNextRead) {
            shouldFailNextRead = false
            return Promise.reject(new Error('MHP_READ_FAILED'))
          }
          return new Promise<string>((resolve) => {
            pendingReads.set(fileName, resolve)
          })
        }}
        onOpen={(fileName) => {
          if (shouldFailNextAction) {
            shouldFailNextAction = false
            return Promise.reject(new Error('MHP_OPEN_FAILED'))
          }
          opened.push(fileName)
          return Promise.resolve()
        }}
        onImplement={(fileName) => {
          implemented.push(fileName)
          return Promise.resolve()
        }}
      />,
    )

    // Start read of Alpha, supersede with Beta; late Alpha reply must not replace Beta
    fireEvent.click(screen.getByRole('button', { name: 'Alpha Plan' }))
    fireEvent.click(screen.getByRole('button', { name: 'Beta Plan' }))
    await act(async () => {
      pendingReads.get('02-plan.md')?.('# Beta Plan Body')
      pendingReads.get('01-plan.md')?.('# Stale Alpha Body')
      await Promise.resolve()
    })
    expect(screen.getByText('# Beta Plan Body')).toBeTruthy()

    // Open fails with MHP carrier failure -> alert shown; retry succeeds; implement succeeds
    shouldFailNextAction = true
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.planOpen }))
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.fallbackActionFailed)
    })

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.planOpen }))
    await waitFor(() => {
      expect(opened).toEqual(['02-plan.md'])
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.implementPlan }))
    await waitFor(() => {
      expect(implemented).toEqual(['02-plan.md'])
    })

    // Read failure surfaces fallbackActionFailed
    shouldFailNextRead = true
    fireEvent.click(screen.getByRole('button', { name: 'Alpha Plan' }))
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.fallbackActionFailed)
    })
  })

  it('validates AccountsConfirmationDialog inputs and gates confirm behind acknowledgement checkbox', async () => {
    const choices: Extract<AccountsRequest, { type: 'accounts/confirm' }>[] = []
    const links: string[] = []

    const view = render(
      <AccountsConfirmationDialog
        provider="bad provider!"
        providerLabel="OpenAI"
        value={{ invalid: true }}
        onChoose={NOOP_PROMISE}
        onOpenLink={() => undefined}
      />,
    )
    expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.accounts.invalidAccount)

    const question = makePolicyQuestion()
    view.rerender(
      <AccountsConfirmationDialog
        provider="openai"
        providerLabel="OpenAI"
        value={question}
        onChoose={(request) => {
          choices.push(request)
          return Promise.resolve()
        }}
        onOpenLink={(url) => {
          links.push(url)
        }}
      />,
    )

    const confirmBtn = screen.getByRole('button', { name: UI_TEXT.accounts.confirm })
    expect(confirmBtn.hasAttribute('disabled')).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.accounts.ownCapsOnly }))
    await waitFor(() => {
      expect(choices.at(-1)?.choice).toBe('ownCapsOnly')
    })

    fireEvent.click(screen.getByRole('checkbox'))
    expect(confirmBtn.hasAttribute('disabled')).toBe(false)
    fireEvent.click(confirmBtn)
    await waitFor(() => {
      expect(choices.at(-1)).toMatchObject({
        type: 'accounts/confirm',
        provider: 'openai',
        product: 'chatgpt-plus',
        questionId: question.questionId,
        choice: 'confirm',
      })
    })

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.accounts.cancel }))
    await waitFor(() => {
      expect(choices.at(-1)?.choice).toBe('cancel')
    })
    expect(links).toEqual([])
  })
})
