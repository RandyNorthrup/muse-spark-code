import { spawn } from 'node:child_process'
import { readFile, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { billingKeyDigest } from '../../src/core/backends/modelapi/billingRoute'
import type { OwnedSessionBudgetScope } from '../../src/core/backends/modelapi/sessionBudget'
import { BestOfNCoordinator } from '../../src/core/bestOfN/bestOfNCoordinator'
import { isBestOfNError } from '../../src/core/bestOfN/bestOfNError'
import {
  BestOfNRunner,
  type BestOfNAttemptDriver,
  type BestOfNAttemptStart,
  type BestOfNExtensionHooks,
  type BestOfNGitGuard,
  type BestOfNRunnerDeps,
} from '../../src/core/bestOfN/bestOfNRunner'
import { defaultBestOfNRequest, type BestOfNRun } from '../../src/shared/bestOfN'
import { Usd } from '../../src/shared/usd'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()
const quiet = (): void => undefined
const ACCOUNT = billingKeyDigest('bestofn-test-account')
const MODEL_ID = 'muse-spark-1.3'

async function execGit(
  args: readonly string[],
  cwd: string,
  input?: string,
  beforeRun?: BestOfNGitGuard,
): Promise<string> {
  await beforeRun?.prepare?.()
  beforeRun?.()
  return await new Promise<string>((resolve, reject) => {
    const child = spawn('git', [...args], {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => {
      stdout.push(chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr.push(chunk)
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) {
        resolve(Buffer.concat(stdout).toString('utf8'))
        return
      }
      reject(
        new Error(
          `git ${args.join(' ')} exited ${String(code)}: ${Buffer.concat(stderr).toString('utf8').trim()}`,
        ),
      )
    })
    if (input === undefined) {
      child.stdin.end()
    } else {
      child.stdin.end(input, 'utf8')
    }
  })
}

async function createGitRepo(prefix: string): Promise<string> {
  const repoDir = await roots.fresh(prefix)
  await execGit(['init', '-b', 'main'], repoDir)
  await execGit(['config', 'user.email', 'test@example.com'], repoDir)
  await execGit(['config', 'user.name', 'Test User'], repoDir)
  await execGit(['config', 'core.autocrlf', 'false'], repoDir)
  await writeFile(path.join(repoDir, 'app.txt'), 'line 1\nline 2\n', 'utf8')
  await execGit(['add', 'app.txt'], repoDir)
  await execGit(['commit', '-m', 'initial commit'], repoDir)
  return await realpath(repoDir)
}

async function refusalOf(work: () => Promise<unknown>): Promise<string> {
  try {
    await work()
  } catch (error: unknown) {
    if (isBestOfNError(error)) {
      return error.refusal
    }
    throw error
  }
  throw new Error('expected BestOfNError')
}

async function waitFor(isReady: () => boolean): Promise<void> {
  const deadline = Date.now() + 15_000
  while (!isReady()) {
    if (Date.now() > deadline) {
      throw new Error('timed out waiting for condition')
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 20))
  }
}

interface RunnerHarnessState {
  coordinator: BestOfNCoordinator
  runId: string
  isTrusted: boolean
  backendKind: 'museCode' | 'modelApi' | 'external'
  isBestOfNOn: boolean
  isPaidAllowed: boolean
  accountId: typeof ACCOUNT | undefined
  budgetScope: OwnedSessionBudgetScope | undefined
  hasDirtyEditors: boolean
  repositoryRoot: string | undefined
  extensionHooks: BestOfNExtensionHooks | undefined
  updates: BestOfNRun[]
  paidAttemptsNoted: number[]
  attemptRequestsNoted: number
  started: BestOfNAttemptStart[]
  cancelledIds: string[]
  disposedIds: string[]
  continuedReasons: string[]
  startAttempt: (start: BestOfNAttemptStart) => Promise<BestOfNAttemptDriver>
}

function createHarness(repoDir: string | undefined, overrides: Partial<RunnerHarnessState> = {}) {
  const state: RunnerHarnessState = {
    coordinator: new BestOfNCoordinator(),
    runId: 'bon-wf-1',
    isTrusted: true,
    backendKind: 'modelApi',
    isBestOfNOn: true,
    isPaidAllowed: true,
    accountId: ACCOUNT,
    budgetScope: undefined,
    hasDirtyEditors: false,
    repositoryRoot: repoDir,
    extensionHooks: undefined,
    updates: [],
    paidAttemptsNoted: [],
    attemptRequestsNoted: 0,
    started: [],
    cancelledIds: [],
    disposedIds: [],
    continuedReasons: [],
    startAttempt: (start) => {
      state.started.push(start)
      const driver: BestOfNAttemptDriver = {
        sessionId: `sess-${start.attemptId}`,
        cancel: () => {
          state.cancelledIds.push(start.attemptId)
          return Promise.resolve()
        },
        dispose: () => {
          state.disposedIds.push(start.attemptId)
        },
        continueAttempt: (reason) => {
          state.continuedReasons.push(reason)
          return Promise.resolve()
        },
      }
      return Promise.resolve(driver)
    },
    ...overrides,
  }

  const deps: BestOfNRunnerDeps = {
    coordinator: state.coordinator,
    newRunId: () => state.runId,
    isTrusted: () => state.isTrusted,
    backendKind: () => state.backendKind,
    isBestOfNOn: () => state.isBestOfNOn,
    allowsPaidUse: () => Promise.resolve(state.isPaidAllowed),
    notePaidUse: (count) => {
      state.paidAttemptsNoted.push(count)
    },
    noteAttemptRequest: () => {
      state.attemptRequestsNoted += 1
    },
    runGit: execGit,
    getAccountId: () => Promise.resolve(state.accountId),
    getBudgetScope: () => Promise.resolve(state.budgetScope),
    hasDirtyEditors: () => state.hasDirtyEditors,
    validatePaths: () => Promise.resolve(),
    validateWorktree: () => Promise.resolve(),
    realPath: (target) => realpath(target),
    repositoryRoot: () => state.repositoryRoot,
    platform: process.platform,
    startAttempt: (start) => state.startAttempt(start),
    onUpdate: (run) => {
      state.updates.push(run)
    },
    log: { trace: quiet, info: quiet, warn: quiet, error: quiet },
    get extensionHooks() {
      return state.extensionHooks
    },
  }

  return { state, runner: new BestOfNRunner(deps) }
}

describe('BestOfNRunner pre-start validation and refusals', () => {
  it('refuses unavailable workspaces, trust, backend, paid gate, invalid requests, unknown model, consent, and account changes', async () => {
    const repo = await createGitRepo('muse-bon-val-')
    const { state, runner } = createHarness(undefined)
    const baseStart = {
      ...defaultBestOfNRequest('fix bug'),
      modelId: MODEL_ID,
      approvalMode: 'default',
      isCurrent: () => true,
    }

    const guardCases: readonly [string, () => void, string][] = [
      ['missing workspace', () => undefined, 'noWorkspace'],
      [
        'untrusted workspace',
        () => {
          state.repositoryRoot = repo
          state.isTrusted = false
        },
        'untrusted',
      ],
      [
        'non-modelApi backend',
        () => {
          state.isTrusted = true
          state.backendKind = 'museCode'
        },
        'wrongBackend',
      ],
      [
        'paid gate off',
        () => {
          state.backendKind = 'modelApi'
          state.isBestOfNOn = false
        },
        'paidOff',
      ],
    ]
    for (const [, mutate, expected] of guardCases) {
      mutate()
      expect(await refusalOf(() => runner.start(baseStart))).toBe(expected)
    }

    state.isBestOfNOn = true
    expect(await refusalOf(() => runner.start({ ...baseStart, prompt: ' '.repeat(3) }))).toBe(
      'invalid',
    )
    expect(await refusalOf(() => runner.start({ ...baseStart, modelId: 'unknown-model' }))).toBe(
      'unknownModel',
    )

    state.runId = 'not valid branch id!'
    await expect(runner.start(baseStart)).rejects.toThrow(/branch-safe/)

    state.runId = 'bon-wf-val'
    state.accountId = undefined
    expect(await refusalOf(() => runner.start(baseStart))).toBe('contextChanged')

    state.accountId = ACCOUNT
    state.budgetScope = {
      sessionId: 'sess-budget-1',
      accountId: ACCOUNT,
      capUsd: () => Usd.from(1).toAmount(),
      spentUsd: () => Usd.from(0).toAmount(),
      charge: quiet,
      isStillAllowed: () => false,
    }
    expect(await refusalOf(() => runner.start(baseStart))).toBe('contextChanged')

    state.budgetScope = undefined
    state.isPaidAllowed = false
    expect(await refusalOf(() => runner.start(baseStart))).toBe('consentDeclined')

    for (const call of [
      () => runner.cancel('bon-missing'),
      () => runner.take('bon-missing-0', 'bon-missing'),
      () => runner.worktreePathOf('bon-missing-0', 'bon-missing'),
    ]) {
      expect(await refusalOf(call)).toBe('noRun')
    }
    runner.dispose()
  })
})

describe('BestOfNRunner real-git full lifecycle', () => {
  it('runs 2 attempts in real git worktrees, enforces ceiling/hooks/diff capture, and lands the winning tree via take()', async () => {
    const repo = await createGitRepo('muse-bon-live-')
    let idleChecks = 0
    const worktreeEvents: string[] = []
    const { state, runner } = createHarness(repo, {
      runId: 'bon-live-1',
      extensionHooks: {
        fireWorktreeHook: (event, relPath) => {
          worktreeEvents.push(`${event}:${relPath}`)
          return Promise.resolve({})
        },
        fireTeammateIdle: (attemptId, siblingsRunning) => {
          idleChecks += 1
          return idleChecks === 1 && siblingsRunning > 0
            ? Promise.resolve({ keepWorking: true, reason: `polish ${attemptId}` })
            : Promise.resolve({ keepWorking: false })
        },
      },
    })

    try {
      const startedRun = await runner.start({
        ...defaultBestOfNRequest('update app text'),
        attempts: 2,
        requestCeilingPerAttempt: 2,
        modelId: MODEL_ID,
        approvalMode: 'default',
        isCurrent: () => true,
      })
      expect(startedRun.status).toBe('running')
      expect(startedRun.runAttempts).toHaveLength(2)
      expect(state.started).toHaveLength(2)
      expect(worktreeEvents.filter((entry) => entry.startsWith('WorktreeCreate:'))).toHaveLength(2)

      // Concurrent start is refused while running.
      expect(
        await refusalOf(() =>
          runner.start({
            ...defaultBestOfNRequest('another'),
            modelId: MODEL_ID,
            approvalMode: 'default',
            isCurrent: () => true,
          }),
        ),
      ).toBe('alreadyRunning')

      const attempt0 = state.started[0]
      const attempt1 = state.started[1]
      if (attempt0 === undefined || attempt1 === undefined) {
        throw new Error('expected two started attempts')
      }

      // worktreePathOf validates runId, account, and attemptId.
      const resolvedPath = await runner.worktreePathOf(attempt0.attemptId, 'bon-live-1')
      expect(resolvedPath).toBe(attempt0.worktreePath)
      expect(await refusalOf(() => runner.worktreePathOf('bon-live-1-99', 'bon-live-1'))).toBe(
        'unknownAttempt',
      )

      // Exercise synchronous admission guard, billing tally, usage, approvalDenied, and request ceiling.
      attempt0.admitRequest(ACCOUNT)
      attempt0.admitRequest.onRequestStarted?.()
      attempt0.onEvent({ type: 'requestCompleted', requestsMade: 1 })
      attempt0.onEvent({ type: 'approvalDenied' })
      attempt0.noteUsage(MODEL_ID, {
        inputTokens: 120,
        outputTokens: 40,
        cachedTokens: 0,
      })
      expect(state.paidAttemptsNoted).toEqual([1])
      expect(state.attemptRequestsNoted).toBe(1)

      // Wrong key digest refuses contextChanged.
      expect(() => {
        attempt0.admitRequest(billingKeyDigest('wrong-account'))
      }).toThrow()

      // Second request still admitted; third exceeds ceiling (2).
      attempt0.admitRequest(ACCOUNT)
      attempt0.admitRequest.onRequestStarted?.()
      expect(() => {
        attempt0.admitRequest(ACCOUNT)
      }).toThrow()

      // Edit file in Attempt 0's real git worktree.
      await writeFile(
        path.join(attempt0.worktreePath, 'app.txt'),
        'line 1\nline 2 improved\n',
        'utf8',
      )

      // First completed event triggers TeammateIdle hook -> keepWorking: true!
      attempt0.onEvent({
        type: 'completed',
        requestsMade: 2,
        ceilingReached: false,
        approvalsDenied: 1,
        terminal: 'completed',
      })
      await waitFor(() => state.continuedReasons.length === 1)
      expect(state.continuedReasons).toEqual([`polish ${attempt0.attemptId}`])

      // Taking before completion refuses attemptNotDone.
      expect(await refusalOf(() => runner.take(attempt0.attemptId, 'bon-live-1'))).toBe(
        'attemptNotDone',
      )

      // Second completed event releases attempt 0 -> real git add/write-tree/diff capture!
      attempt0.onEvent({
        type: 'completed',
        requestsMade: 2,
        ceilingReached: false,
        approvalsDenied: 1,
        terminal: 'completed',
      })
      await waitFor(
        () =>
          state.updates.at(-1)?.runAttempts[0]?.status === 'completed' &&
          state.updates.at(-1)?.runAttempts[0]?.diff !== undefined,
      )

      const latest = state.updates.at(-1)
      const winner = latest?.runAttempts[0]
      expect(winner?.files).toEqual([{ path: 'app.txt', insertions: 1, deletions: 1 }])
      expect(winner?.changedLines).toBe(2)
      expect(winner?.diff).toContain('+line 2 improved')

      // Dirty editors refuse take with targetChanged.
      state.hasDirtyEditors = true
      expect(await refusalOf(() => runner.take(attempt0.attemptId, 'bon-live-1'))).toBe(
        'targetChanged',
      )
      state.hasDirtyEditors = false

      // Dirty working tree refuses take with targetChanged.
      await writeFile(path.join(repo, 'untracked.tmp'), 'dirty\n', 'utf8')
      expect(await refusalOf(() => runner.take(attempt0.attemptId, 'bon-live-1'))).toBe(
        'targetChanged',
      )
      await execGit(['clean', '-fd'], repo)

      // Real take() applies and stages the immutable diff onto repo and cancels sibling attempt1.
      const editFlags: boolean[] = []
      const taken = await runner.take(attempt0.attemptId, 'bon-live-1', () =>
        Promise.resolve((wasWritten) => {
          editFlags.push(wasWritten)
        }),
      )
      expect(taken.takenBranch).toBe(attempt0.branch)
      expect(editFlags).toEqual([true])
      expect(state.cancelledIds).toContain(attempt1.attemptId)
      expect(await readFile(path.join(repo, 'app.txt'), 'utf8')).toBe('line 1\nline 2 improved\n')
      const staged = await execGit(['diff', '--cached', '--name-only'], repo)
      expect(staged.trim()).toBe('app.txt')

      // Second take refuses alreadyTaken.
      expect(await refusalOf(() => runner.take(attempt0.attemptId, 'bon-live-1'))).toBe(
        'alreadyTaken',
      )
    } finally {
      runner.dispose()
    }
  })

  it('handles WorktreeCreate hook failure, ceilingReached/failed events, and cancel()', async () => {
    const repo = await createGitRepo('muse-bon-edge-')
    let worktreeCreateCount = 0
    const { state, runner } = createHarness(repo, {
      runId: 'bon-edge-1',
      extensionHooks: {
        fireWorktreeHook: (event) => {
          if (event === 'WorktreeCreate') {
            worktreeCreateCount += 1
            if (worktreeCreateCount === 1) {
              return Promise.resolve({ failedReason: 'policy denied worktree 0' })
            }
          }
          return Promise.resolve({})
        },
        fireTeammateIdle: () => Promise.resolve({ keepWorking: false }),
      },
    })

    try {
      const started = await runner.start({
        ...defaultBestOfNRequest('edge check'),
        attempts: 3,
        requestCeilingPerAttempt: 2,
        modelId: MODEL_ID,
        approvalMode: 'default',
        isCurrent: () => true,
      })
      expect(started.runAttempts[0]?.status).toBe('failed')
      expect(started.runAttempts[0]?.failureReason).toBe('policy denied worktree 0')
      expect(state.started).toHaveLength(2)

      const second = state.started[0]
      const third = state.started[1]
      if (second === undefined || third === undefined) {
        throw new Error('expected two launched attempts')
      }

      // Attempt 1 ends on ceilingReached -> failed, never takeable.
      second.onEvent({
        type: 'completed',
        requestsMade: 2,
        ceilingReached: true,
        approvalsDenied: 0,
        terminal: 'completed',
        reason: 'ceiling hit',
      })
      await waitFor(() => state.updates.at(-1)?.runAttempts[1]?.status === 'failed')
      expect(state.updates.at(-1)?.runAttempts[1]?.ceilingReached).toBe(true)

      // Cancel stops remaining active attempt 2.
      const cancelled = await runner.cancel('bon-edge-1')
      expect(cancelled.runAttempts[2]?.status).toBe('cancelled')
      expect(state.cancelledIds).toContain(third.attemptId)
      expect(state.disposedIds).toContain(third.attemptId)
    } finally {
      runner.dispose()
    }
  })
})
