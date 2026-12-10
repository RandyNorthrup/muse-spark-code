// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  MILLISECONDS_PER_DAY,
  MILLISECONDS_PER_HOUR,
  MILLISECONDS_PER_MINUTE,
  NODE_ZERO_DIGEST,
  UI_TEXT,
} from '../../src/shared/constants'
import { type NodeMethodName, type NodeMethodResult } from '../../src/shared/hostApi/nodeMethods'
import type { NodeAudit } from '../../src/shared/node'
import { NodePageError, validatedNodePort } from '../../src/webview/bridges/nodePort'
import { AuditPage } from '../../src/webview/node/audit/AuditPage'
import { DashboardPage } from '../../src/webview/node/dashboard/DashboardPage'
import { GitPage } from '../../src/webview/node/git/GitPage'
import {
  presentStepUp,
  runNetworkGit,
  stepUpActionDigest,
  type NodePageAuthPort,
} from '../../src/webview/node/git/network'

afterEach(() => {
  cleanup()
})

const SAMPLE_DIGEST = 'a'.repeat(64)
const SAMPLE_HEAD = 'b'.repeat(40)
const SAMPLE_REMOTE_DEST = {
  host: 'git.example.com',
  port: 22,
  user: 'git',
  repository: 'org/repo.git',
  hostKeyDigest: SAMPLE_DIGEST,
}

function runWork(work: (signal: AbortSignal) => Promise<void>): void {
  const controller = new AbortController()
  void work(controller.signal)
}

function makeAuditBase(seq: number, outcome: 'allowed' | 'denied' = 'allowed') {
  return {
    v: 1 as const,
    seq,
    time: 1_700_000_000_000 + seq * 1000,
    nodeId: SAMPLE_DIGEST,
    sessionId: 'sess-1',
    previousHash: NODE_ZERO_DIGEST,
    hash: SAMPLE_DIGEST,
    outcome,
  }
}

describe('Node DashboardPage, GitPage/network, and AuditPage real-code UI workflows', () => {
  it('renders DashboardPage metrics, uptime units, sessions, workspaces, and refresh', async () => {
    const dashboards: NodeMethodResult<'node/dashboard/read'>[] = [
      {
        nodeId: SAMPLE_DIGEST,
        version: '0.19.3',
        uptimeMs: 2 * MILLISECONDS_PER_DAY + MILLISECONDS_PER_HOUR,
        sandbox: 'shared',
        locked: false,
        keyStoreSealed: false,
        attendance: 'attended',
        sessions: [
          {
            v: 1,
            id: 's-web',
            ownerId: 'owner-1',
            surface: 'web',
            createdAt: 1_700_000_000_000,
            lastSeenAt: 1_700_000_000_000,
            idleExpiresAt: 1_700_000_060_000,
            absoluteExpiresAt: 1_700_000_120_000,
          },
          {
            v: 1,
            id: 's-tui',
            ownerId: 'owner-1',
            surface: 'tui',
            createdAt: 1_700_000_000_000,
            lastSeenAt: 1_700_000_001_000,
            idleExpiresAt: 1_700_000_061_000,
            absoluteExpiresAt: 1_700_000_120_000,
          },
          {
            v: 1,
            id: 's-ed',
            ownerId: 'owner-1',
            surface: 'editor',
            createdAt: 1_700_000_000_000,
            lastSeenAt: 1_700_000_002_000,
            idleExpiresAt: 1_700_000_062_000,
            absoluteExpiresAt: 1_700_000_120_000,
          },
        ],
        pendingChallenges: 1,
        cpuPercent: 34,
        memory: { usedBytes: 2_000_000, totalBytes: 8_000_000 },
        disk: { freeBytes: 5_000_000, totalBytes: 10_000_000 },
        workspaces: [
          { id: 'w1', label: 'Alpha', path: 'alpha', trusted: true, lastUsedAt: 1_700_000_000_000 },
          { id: 'w2', label: 'Beta', path: 'beta', trusted: false, lastUsedAt: 1_700_000_001_000 },
        ],
      },
      {
        nodeId: SAMPLE_DIGEST,
        version: '0.19.3',
        uptimeMs: 5 * MILLISECONDS_PER_MINUTE,
        sandbox: 'shared',
        locked: true,
        keyStoreSealed: true,
        attendance: 'unattended',
        sessions: [],
        pendingChallenges: 0,
        cpuPercent: 5,
        memory: { usedBytes: 1_000_000, totalBytes: 8_000_000 },
        disk: { freeBytes: 5_000_000, totalBytes: 10_000_000 },
        workspaces: [],
      },
      {
        nodeId: SAMPLE_DIGEST,
        version: '0.19.3',
        uptimeMs: 500,
        sandbox: 'shared',
        locked: false,
        keyStoreSealed: false,
        attendance: 'unattended',
        sessions: [],
        pendingChallenges: 0,
        cpuPercent: 1,
        memory: { usedBytes: 1_000_000, totalBytes: 8_000_000 },
        disk: { freeBytes: 5_000_000, totalBytes: 10_000_000 },
        workspaces: [],
      },
    ]
    let readIndex = 0
    const port = validatedNodePort({
      request(method: NodeMethodName): Promise<unknown> {
        if (method === 'node/dashboard/read') {
          const item = dashboards[Math.min(readIndex, dashboards.length - 1)]
          readIndex += 1
          return Promise.resolve(item)
        }
        return Promise.reject(new Error(`unexpected ${method}`))
      },
    })

    render(<DashboardPage port={port} run={runWork} busy={false} />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByText('0.19.3')).toBeTruthy()
    expect(screen.getByText('s-web')).toBeTruthy()
    expect(screen.getByText('s-tui')).toBeTruthy()
    expect(screen.getByText('s-ed')).toBeTruthy()
    expect(screen.getByText(/Alpha/)).toBeTruthy()
    expect(screen.getByText(/Beta/)).toBeTruthy()

    // Refresh loads locked/unattended empty state with minutes uptime
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.nodeWorkspace.refresh }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByText(UI_TEXT.nodeErrors.locked)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.nodeDashboard.noSessions)).toBeTruthy()
    expect(screen.getByText(UI_TEXT.nodeDashboard.noWorkspaces)).toBeTruthy()

    // Refresh again exercises sub-second uptime fallback
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.nodeWorkspace.refresh }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(readIndex).toBe(3)
  })

  it('exercises GitPage stage, diff, pagination, commit, branch, and verified network push + conflict guards', async () => {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
      writable: true,
    })
    const calls: string[] = []
    let currentHead = SAMPLE_HEAD
    const statusPage1: NodeMethodResult<'node/git/status'> = {
      branch: 'main',
      head: currentHead,
      changes: [{ path: 'src/a.ts', kind: 'modified' }],
      nextCursor: 'cursor-2',
      remotes: [
        { name: 'origin', destination: SAMPLE_REMOTE_DEST },
        {
          name: 'upstream',
          destination: { ...SAMPLE_REMOTE_DEST, repository: 'upstream/repo.git' },
        },
      ],
    }
    const statusPage2: NodeMethodResult<'node/git/status'> = {
      ...statusPage1,
      changes: [{ path: 'src/b.ts', kind: 'added' }],
      nextCursor: null,
    }
    const branchPage1: NodeMethodResult<'node/git/branches'> = {
      branches: [{ name: 'main', current: true }],
      nextCursor: 'b-2',
    }
    const branchPage2: NodeMethodResult<'node/git/branches'> = {
      branches: [{ name: 'feat/next', current: false }],
      nextCursor: null,
    }

    const port = validatedNodePort({
      request(method: NodeMethodName, params: unknown): Promise<unknown> {
        calls.push(method)
        const cursor =
          typeof params === 'object' && params !== null && 'cursor' in params ? params.cursor : null
        switch (method) {
          case 'node/git/status': {
            const page = cursor === null ? { ...statusPage1, head: currentHead } : statusPage2
            return Promise.resolve(page)
          }
          case 'node/git/branches': {
            return Promise.resolve(cursor === null ? branchPage1 : branchPage2)
          }
          case 'node/git/stage': {
            return Promise.resolve({ done: true })
          }
          case 'node/git/diff': {
            return Promise.resolve({
              head: currentHead,
              digest: SAMPLE_DIGEST,
              diff: '+added line',
              truncated: true,
            })
          }
          case 'node/git/commit':
          case 'node/git/branch':
          case 'node/git/push':
          case 'node/git/fetch':
          case 'node/git/pull': {
            return Promise.resolve({ head: currentHead, changed: true })
          }
          default: {
            return Promise.reject(new Error(`unexpected ${method}`))
          }
        }
      },
    })

    const auth: NodePageAuthPort = {
      verify: (action, actionDigest) =>
        Promise.resolve({
          id: 'step-up-1',
          sessionId: 'sess-1',
          action,
          actionDigest,
          verifiedAt: 1000,
          expiresAt: 61_000,
        }),
    }

    render(<GitPage port={port} auth={auth} workspaceId="ws-1" run={runWork} busy={false} />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByText('src/a.ts')).toBeTruthy()
    expect(screen.getAllByText('main').length).toBeGreaterThanOrEqual(2)

    // Load more status changes & branches
    const showMoreButtons = screen.getAllByRole('button', { name: UI_TEXT.shareShowMore })
    for (const btn of showMoreButtons) {
      fireEvent.click(btn)
      await act(async () => {
        await Promise.resolve()
      })
    }
    expect(screen.getByText('src/b.ts')).toBeTruthy()
    expect(screen.getByText('feat/next')).toBeTruthy()

    // View diff & toggle staged checkbox
    const [firstDiffButton] = screen.getAllByRole('button', { name: UI_TEXT.nodeWorkspace.diff })
    if (firstDiffButton === undefined) throw new Error('expected diff button')
    fireEvent.click(firstDiffButton)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByText('+added line')).toBeTruthy()
    expect(screen.getByText(UI_TEXT.nodeWorkspace.truncated)).toBeTruthy()
    fireEvent.click(screen.getByLabelText(UI_TEXT.gitFileStaged))
    expect(screen.queryByText('+added line')).toBeNull()

    // Stage file, commit message, create branch
    const [firstStageButton] = screen.getAllByRole('button', { name: UI_TEXT.nodeWorkspace.stage })
    if (firstStageButton === undefined) throw new Error('expected stage button')
    fireEvent.click(firstStageButton)
    await act(async () => {
      await Promise.resolve()
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.gitMessageLabel), {
      target: { value: 'feat: polish node git' },
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitCommitAction }))
    await act(async () => {
      await Promise.resolve()
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.nodeWorkspace.branchName), {
      target: { value: 'feat/new-branch' },
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.nodeWorkspace.createBranch }))
    await act(async () => {
      await Promise.resolve()
    })

    // Select remote, open confirm, cancel, reopen, confirm push with real step-up digest
    fireEvent.change(screen.getByLabelText(UI_TEXT.gitPrRemote), {
      target: { value: 'upstream' },
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitPushAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitCancel }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitPushAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.nodeLabels.stepUp }))
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(calls).toContain('node/git/stage')
    expect(calls).toContain('node/git/commit')
    expect(calls).toContain('node/git/branch')
    expect(calls).toContain('node/git/push')

    // Direct network.ts guards: stepUpActionDigest determinism, malformed proof, mismatched digest, drifted head
    const digest = await stepUpActionDigest('node/git/fetch', {
      workspaceId: 'ws-1',
      remote: 'origin',
      destination: SAMPLE_REMOTE_DEST,
      ref: 'refs/heads/main',
      expectedHead: SAMPLE_HEAD,
      stepUpId: 'pending',
      actionDigest: NODE_ZERO_DIGEST,
    })
    expect(digest).toMatch(/^[a-f0-9]{64}$/)

    const ac = new AbortController()
    await expect(
      presentStepUp(
        {
          verify: () =>
            Promise.resolve({
              id: '',
              sessionId: '',
              action: 'git.network',
              actionDigest: '',
              verifiedAt: 0,
              expiresAt: 0,
            }),
        },
        'git.network',
        digest,
        ac.signal,
      ),
    ).rejects.toBeInstanceOf(NodePageError)
    await expect(
      presentStepUp(
        {
          verify: () =>
            Promise.resolve({
              id: 'bad',
              sessionId: 'sess-1',
              action: 'git.network',
              actionDigest: NODE_ZERO_DIGEST,
              verifiedAt: 1,
              expiresAt: 2,
            }),
        },
        'git.network',
        digest,
        ac.signal,
      ),
    ).rejects.toBeInstanceOf(NodePageError)

    // Drifted head between snapshot and re-read rejects with conflict
    currentHead = 'c'.repeat(40)
    await expect(
      runNetworkGit(port, auth, 'node/git/push', 'ws-1', statusPage1, 'origin', ac.signal),
    ).rejects.toBeInstanceOf(NodePageError)
    await expect(
      runNetworkGit(port, auth, 'node/git/push', 'ws-1', statusPage1, 'missing-remote', ac.signal),
    ).rejects.toBeInstanceOf(NodePageError)
  })

  it('renders and filters all NodeAudit kinds, deduplicates paginated results, and handles empty filters', async () => {
    const page1: readonly NodeAudit[] = [
      {
        ...makeAuditBase(1, 'allowed'),
        kind: 'signin',
        action: 'enroll',
        credentialIdHash: SAMPLE_DIGEST,
      },
      {
        ...makeAuditBase(2, 'allowed'),
        kind: 'signin',
        action: 'signin',
        credentialIdHash: SAMPLE_DIGEST,
      },
      {
        ...makeAuditBase(3, 'denied'),
        kind: 'signin',
        action: 'signout',
        credentialIdHash: SAMPLE_DIGEST,
      },
      {
        ...makeAuditBase(4, 'denied'),
        kind: 'signin',
        action: 'lockout',
        credentialIdHash: SAMPLE_DIGEST,
      },
      { ...makeAuditBase(5, 'allowed'), kind: 'stepUp', actionDigest: SAMPLE_DIGEST },
      {
        ...makeAuditBase(6, 'allowed'),
        kind: 'terminal',
        terminalId: 'term-1',
        workspaceId: 'ws-1',
        phase: 'start',
        inputBytes: 12,
        outputBytes: 34,
        source: 'person',
      },
      {
        ...makeAuditBase(7, 'allowed'),
        kind: 'terminal',
        terminalId: 'term-2',
        workspaceId: 'ws-1',
        phase: 'end',
        inputBytes: 56,
        outputBytes: 78,
        source: 'model',
      },
      { ...makeAuditBase(8, 'allowed'), kind: 'key', action: 'set', keyKind: 'provider' },
      { ...makeAuditBase(9, 'allowed'), kind: 'key', action: 'unlock', keyKind: 'deploy' },
      { ...makeAuditBase(10, 'allowed'), kind: 'key', action: 'use', keyKind: 'provider' },
      { ...makeAuditBase(11, 'allowed'), kind: 'key', action: 'seal', keyKind: 'deploy' },
    ]
    const overlapEntry = page1[10]
    if (overlapEntry === undefined) throw new Error('expected overlap entry')
    const page2: readonly NodeAudit[] = [
      // Overlapping seq=11 is deduplicated
      overlapEntry,
      { ...makeAuditBase(12, 'allowed'), kind: 'node', action: 'stop' },
      { ...makeAuditBase(13, 'allowed'), kind: 'node', action: 'lock' },
      { ...makeAuditBase(14, 'allowed'), kind: 'node', action: 'unlock' },
      { ...makeAuditBase(15, 'allowed'), kind: 'node', action: 'wipe' },
      {
        ...makeAuditBase(16, 'allowed'),
        kind: 'git',
        workspaceId: 'ws-1',
        action: 'stage',
        actionDigest: SAMPLE_DIGEST,
      },
      {
        ...makeAuditBase(17, 'allowed'),
        kind: 'git',
        workspaceId: 'ws-1',
        action: 'commit',
        actionDigest: SAMPLE_DIGEST,
      },
      {
        ...makeAuditBase(18, 'allowed'),
        kind: 'git',
        workspaceId: 'ws-1',
        action: 'branch',
        actionDigest: SAMPLE_DIGEST,
      },
      {
        ...makeAuditBase(19, 'allowed'),
        kind: 'git',
        workspaceId: 'ws-1',
        action: 'fetch',
        actionDigest: SAMPLE_DIGEST,
      },
      {
        ...makeAuditBase(20, 'allowed'),
        kind: 'git',
        workspaceId: 'ws-1',
        action: 'pull',
        actionDigest: SAMPLE_DIGEST,
      },
      {
        ...makeAuditBase(21, 'allowed'),
        kind: 'git',
        workspaceId: 'ws-1',
        action: 'push',
        actionDigest: SAMPLE_DIGEST,
      },
      {
        ...makeAuditBase(22, 'allowed'),
        kind: 'approval',
        requestId: 'req-1',
        actionDigest: SAMPLE_DIGEST,
        paid: true,
      },
    ]

    const port = validatedNodePort({
      request(method: NodeMethodName, params: unknown): Promise<unknown> {
        if (method === 'node/audit/list') {
          const cursor =
            typeof params === 'object' && params !== null && 'cursor' in params
              ? params.cursor
              : null
          const result: NodeMethodResult<'node/audit/list'> =
            cursor === null
              ? { entries: [...page1], nextCursor: 'audit-page-2' }
              : { entries: [...page2], nextCursor: null }
          return Promise.resolve(result)
        }
        return Promise.reject(new Error(`unexpected ${method}`))
      },
    })

    render(<AuditPage port={port} run={runWork} busy={false} />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getAllByRole('listitem').length).toBe(11)

    // Approval filter shows empty notice before page 2 loads
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.nodeAudit.filterApproval }))
    expect(screen.getByText(UI_TEXT.nodeAudit.noEntries)).toBeTruthy()

    // Load page 2 via More button and deduplicate seq 11
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.nodeAudit.more }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByText('req-1')).toBeTruthy()

    // Cycle every filter button and verify exact filtered counts
    const expectedCounts: readonly [string, number][] = [
      [UI_TEXT.nodeAudit.filterAll, 22],
      [UI_TEXT.nodeAudit.filterSignin, 4],
      [UI_TEXT.nodeAudit.filterSignup, 1],
      [UI_TEXT.nodeAudit.filterTerminal, 2],
      [UI_TEXT.nodeAudit.filterKeys, 4],
      [UI_TEXT.nodeAudit.filterNode, 4],
      [UI_TEXT.nodeAudit.filterGit, 6],
      [UI_TEXT.nodeAudit.filterApproval, 1],
    ]
    for (const [label, count] of expectedCounts) {
      fireEvent.click(screen.getByRole('button', { name: label }))
      expect(screen.getAllByRole('listitem').length).toBe(count)
    }

    // Refresh button re-queries cursor=null without duplicating rows
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.nodeAudit.filterAll }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.nodeWorkspace.refresh }))
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getAllByRole('listitem').length).toBe(22)
  })
})
