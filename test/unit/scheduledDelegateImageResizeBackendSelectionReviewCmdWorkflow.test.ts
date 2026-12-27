import { Buffer } from 'node:buffer'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  describeBackendResolution,
  isCliSignInConsulted,
  readBackendChoice,
  selectBackend,
} from '../../src/core/backendSelection'
import { resizeImage } from '../../src/core/imageResize'
import { runScheduledDelegate } from '../../src/core/team/scheduledDelegate'
import type { PlanStep, StaffedEntry, TeamTaskRecord } from '../../src/core/team/teamHost'
import type { TeamHostServiceDeps } from '../../src/core/team/teamHostService'
import type { DelegateArgs } from '../../src/core/team/teamTools'
import type { TeamSchedulingPort } from '../../src/core/team/teamScheduling'
import { PNG_SIGNATURE, UI_TEXT } from '../../src/shared/constants'
import {
  isGitReview,
  parseReviewPrompt,
  reviewCommandText,
  reviewRequestSchema,
} from '../../src/shared/reviewCommand'
import type { TeamRoleConfig } from '../../src/shared/team'

const tempDirs: string[] = []

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

function makeMinimalPng(width: number, height: number): Uint8Array {
  const buf = Buffer.alloc(24)
  Buffer.from(PNG_SIGNATURE).copy(buf, 0)
  buf.writeUInt32BE(13, 8)
  buf.write('IHDR', 12, 'ascii')
  buf.writeUInt32BE(width, 16)
  buf.writeUInt32BE(height, 20)
  return new Uint8Array(buf)
}

function makeRole(): TeamRoleConfig {
  return {
    role: 'implementer',
    workspace: 'own-branch',
    tools: ['read', 'write'],
    writePaths: ['src/**'],
    report: 'summary',
    delegates: [],
    exhausted: 'ask',
    continueOnNext: true,
    permissionMode: 'acceptEdits',
    pool: [],
  }
}

function makeStaffedEntry(): StaffedEntry {
  return {
    id: 'entry-1',
    concurrent: 1,
    caps: [],
    agent: {
      kind: 'engine',
      agentId: 'meta/muse-spark',
      provider: 'meta',
      model: 'meta/muse-spark',
      pays: 'key',
    },
    isDefault: false,
  }
}

describe('scheduledDelegate, imageResize, backendSelection, and reviewCommand real-code workflows', () => {
  it('enforces paid consent, queue publication, and catch-path rollback in runScheduledDelegate', async () => {
    const role = makeRole()
    const entry = makeStaffedEntry()
    const item = {
      role: 'implementer',
      brief: 'Fix bug',
      files: ['src/app.ts'],
      reason: { code: 'parallel' as const, detail: 'independent fix' },
      key: 'task-key-1',
    }
    const baseContext = {
      sessionId: 'sess-1',
      approvalMode: 'promptUnmatched',
      signal: new AbortController().signal,
      orchestratorModelId: 'meta/muse-spark',
    }

    let shouldAllowKeyTasks = true
    let isTrusted = true
    let shouldFailSubmit = false
    const persisted: number[] = []
    const forgotten: string[] = []
    const submitted: { id: string; sessionId: string; roleId: string }[] = []
    const warnings: string[] = []

    const scheduler: TeamSchedulingPort = {
      submit: (batch) => {
        if (shouldFailSubmit) return Promise.reject(new Error('board full'))
        submitted.push(...batch.map(({ id, sessionId, roleId }) => ({ id, sessionId, roleId })))
        return Promise.resolve()
      },
      wake: () => Promise.resolve(),
      pause: () => Promise.resolve(),
      resume: () => Promise.resolve(),
      snapshot: () => ({
        workspaceId: 'ws-1',
        windowInstanceId: 'win-1',
        paused: false,
        tasks: submitted.map((row) => ({
          id: row.id,
          workspaceId: 'ws-1',
          parentSessionId: row.sessionId,
          roleId: row.roleId,
          state: 'queued' as const,
          priority: 'normal' as const,
          size: 'S' as const,
          held: false,
          depends_on: [],
          writes: [],
          overlap: 'allow' as const,
          currentAttempt: 0,
          attempts: [],
          reassignments: 0,
          reviewRounds: 0,
          createdAt: 1_700_000_000_000,
        })),
      }),
      finish: () => Promise.resolve(),
      usage: () => Promise.resolve(),
      landed: () => Promise.resolve(),
      reschedule: () => Promise.resolve(),
      retry: () => Promise.resolve(false),
      reopenInterrupted: () => Promise.resolve(false),
      noteActivity: () => undefined,
      takeoverBoard: () => Promise.resolve(true),
      releaseOwnership: () => Promise.resolve(),
      configureSharedFiles: () => Promise.resolve(),
      writeLeases: () => [],
      retireAttempt: () => Promise.resolve('retired'),
      continueAnyway: () => Promise.resolve(),
      handOffAnyway: () => Promise.resolve(false),
      restartTeamHost: () => Promise.resolve(),
      reassignAttempt: () => Promise.resolve('reassigned'),
      dispose: () => undefined,
    }

    const makeRecord = (
      r: TeamRoleConfig,
      i: DelegateArgs['tasks'][number],
      sessionId: string,
    ): TeamTaskRecord => ({
      taskId: `t-${String(submitted.length + persisted.length + 1)}`,
      role: r,
      brief: i.brief,
      files: i.files ?? [],
      reason: i.reason.detail,
      sessionId,
      startMs: 1_700_000_000_000,
      controller: new AbortController(),
      entry: undefined,
      phase: 'queued',
      usage: {
        input: 0,
        cachedInput: 0,
        output: 0,
        reasoning: 0,
        modelCalls: 0,
        estimated: false,
      },
      claims: [],
      ordinal: 1,
      owner: undefined,
      stallReassign: false,
      isRaised: false,
      isBusy: false,
      writerModels: [],
      mergePhase: 'idle',
      consented: new Set(),
    })

    const deps: TeamHostServiceDeps = {
      state: {
        get: () => undefined,
        update: () => Promise.resolve(),
      },
      settings: {
        isTeamOn: () => true,
        isTeamWorkersOn: () => true,
        maxWorkers: () => 2,
        isTrusted: () => isTrusted,
      },
      orchestrator: {
        modelId: () => 'meta/muse-spark',
        backend: () => 'modelApi',
      },
      workers: {
        canRun: () => true,
        probe: () => Promise.resolve(true),
        run: () => Promise.reject(new Error('not run in delegate unit')),
      },
      merges: {
        merge: () => Promise.resolve({ status: 'merged', written: [], conflicts: [] }),
        plan: () => Promise.resolve([]),
        discard: () => Promise.resolve(),
        diff: () => Promise.resolve(''),
      },
      paid: {
        allowKeyTasks: () => Promise.resolve(shouldAllowKeyTasks),
      },
      cards: {
        show: () => undefined,
      },
      newId: () => 'id-1',
      now: () => 1_700_000_000_000,
      log: {
        info: () => undefined,
        warn: (msg: string) => {
          warnings.push(msg)
        },
      },
    }

    const makeApi = (sched: TeamSchedulingPort | undefined) => ({
      scheduler: sched,
      deps,
      allTasks: () => [],
      pool: () => [entry],
      isUsable: () => true,
      confirmationFor: (roleId: string, e: StaffedEntry) => ({
        role: roleId,
        provider: e.agent.provider ?? 'meta',
        modelId: e.agent.model,
        taskCeilingTokens: 50_000,
      }),
      isClosed: () => false,
      record: (r: TeamRoleConfig, i: DelegateArgs['tasks'][number], s: string) =>
        makeRecord(r, i, s),
      paidScope: (agent: StaffedEntry['agent']) => `${agent.provider ?? 'meta'}:${agent.model}`,
      persist: () => {
        persisted.push(Date.now())
        return Promise.resolve()
      },
      taskView: (task: TeamTaskRecord) => ({ taskId: task.taskId, role: task.role.role }),
      answer: (value: unknown, visibleOutput: string) => ({
        output: JSON.stringify(value),
        visibleOutput,
      }),
      refusal: (reason: string) => ({ output: reason, visibleOutput: reason }),
      describeError: (error: unknown) => (error instanceof Error ? error.message : String(error)),
      forget: (taskId: string) => {
        forgotten.push(taskId)
      },
    })

    const steps: readonly PlanStep[] = [
      { item: { ...item, role: 'missing' }, refused: 'No such role' },
      { item, role, entry, isRaised: true },
    ]

    // Missing scheduler throws teamTaskUnknown
    await expect(runScheduledDelegate(steps, baseContext, makeApi(undefined))).rejects.toThrow(
      UI_TEXT.teamTaskUnknown,
    )

    // Declined paid consent refuses before persisting or submitting
    shouldAllowKeyTasks = false
    const declined = await runScheduledDelegate(steps, baseContext, makeApi(scheduler))
    expect(declined.visibleOutput.length).toBeGreaterThan(0)
    expect(submitted.length).toBe(0)

    // Approved paid consent persists and submits cleanly
    shouldAllowKeyTasks = true
    const accepted = await runScheduledDelegate(steps, baseContext, makeApi(scheduler))
    expect(accepted.output).toContain('No such role')
    expect(submitted.length).toBe(1)

    // Submit error rolls back unsubmitted queued tasks and logs warning
    shouldFailSubmit = true
    const failed = await runScheduledDelegate(steps, baseContext, makeApi(scheduler))
    expect(failed.visibleOutput).toBe('board full')
    expect(forgotten.length).toBe(1)
    expect(warnings.length).toBe(1)

    // Untrusted workspace declines spend
    isTrusted = false
    shouldFailSubmit = false
    const untrusted = await runScheduledDelegate(steps, baseContext, makeApi(scheduler))
    expect(untrusted.visibleOutput.length).toBeGreaterThan(0)
  })

  it('validates PNG dimensions, worker results, invalid outputs, and cancellation in resizeImage', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-img-resize-'))
    tempDirs.push(dir)

    const smallPng = makeMinimalPng(100, 80)
    const largePng = makeMinimalPng(400, 300)

    // Non-image rejects invalid input
    await expect(
      resizeImage(
        new Uint8Array([1, 2, 3, 4]),
        { maxWidth: 200, maxHeight: 200 },
        new AbortController().signal,
      ),
    ).rejects.toThrow('image_resize_invalid_input')

    // Pre-aborted signal throws abort error immediately
    const aborted = new AbortController()
    aborted.abort(new Error('already aborted'))
    await expect(
      resizeImage(smallPng, { maxWidth: 200, maxHeight: 200 }, aborted.signal),
    ).rejects.toThrow('already aborted')

    // Image already within bounds returns original bytes without spawning a worker
    const unchanged = await resizeImage(
      smallPng,
      { maxWidth: 200, maxHeight: 200 },
      new AbortController().signal,
    )
    expect(unchanged).toBe(smallPng)

    // Real worker script returning a valid resized PNG succeeds
    const okWorker = path.join(dir, 'okWorker.cjs')
    await writeFile(
      okWorker,
      `const { parentPort } = require('node:worker_threads');
       const buf = Buffer.alloc(24);
       Buffer.from(${JSON.stringify([...PNG_SIGNATURE])}).copy(buf, 0);
       buf.writeUInt32BE(13, 8);
       buf.write('IHDR', 12, 'ascii');
       buf.writeUInt32BE(160, 16);
       buf.writeUInt32BE(120, 20);
       parentPort.postMessage({ ok: true, bytes: new Uint8Array(buf) });`,
      'utf8',
    )
    const resized = await resizeImage(
      largePng,
      { maxWidth: 200, maxHeight: 200 },
      new AbortController().signal,
      okWorker,
    )
    expect(resized.byteLength).toBe(24)

    // Real worker script returning oversized dimensions fails validation
    const badWorker = path.join(dir, 'badWorker.cjs')
    await writeFile(
      badWorker,
      `const { parentPort, workerData } = require('node:worker_threads');
       parentPort.postMessage({ ok: true, bytes: workerData.bytes });`,
      'utf8',
    )
    await expect(
      resizeImage(
        largePng,
        { maxWidth: 200, maxHeight: 200 },
        new AbortController().signal,
        badWorker,
      ),
    ).rejects.toThrow('image_resize_failed')

    // Real worker script exiting non-zero fails
    const crashWorker = path.join(dir, 'crashWorker.cjs')
    await writeFile(crashWorker, `process.exit(2);`, 'utf8')
    await expect(
      resizeImage(
        largePng,
        { maxWidth: 200, maxHeight: 200 },
        new AbortController().signal,
        crashWorker,
      ),
    ).rejects.toThrow('image_resize_failed')
  })

  it('resolves every BackendMode matrix cell in backendSelection without probing CLI on modelApi', async () => {
    expect(isCliSignInConsulted('modelApi')).toBe(false)
    expect(isCliSignInConsulted('museCode')).toBe(true)
    expect(isCliSignInConsulted('auto')).toBe(true)

    let cliConsulted = 0
    const choice = await readBackendChoice({
      setting: 'modelApi',
      hasCli: true,
      hasCliSession: () => {
        cliConsulted += 1
        return Promise.resolve(true)
      },
      hasStoredKey: () => Promise.resolve(true),
    })
    expect(cliConsulted).toBe(0)
    expect(choice).toEqual({ kind: 'modelApi', status: 'signedIn', methods: ['apiKey'] })

    expect(
      selectBackend({
        setting: 'museCode',
        hasCli: false,
        hasCliSession: false,
        hasStoredKey: true,
      }),
    ).toEqual({ kind: undefined, status: 'noCli', methods: [] })
    expect(
      selectBackend({
        setting: 'museCode',
        hasCli: true,
        hasCliSession: true,
        hasStoredKey: false,
      }),
    ).toEqual({ kind: 'museCode', status: 'signedIn', methods: ['browser'] })
    expect(
      selectBackend({
        setting: 'museCode',
        hasCli: true,
        hasCliSession: false,
        hasStoredKey: false,
      }),
    ).toEqual({ kind: 'museCode', status: 'signedOut', methods: ['browser'] })
    expect(
      selectBackend({
        setting: 'modelApi',
        hasCli: false,
        hasCliSession: false,
        hasStoredKey: false,
      }),
    ).toEqual({ kind: 'modelApi', status: 'signedOut', methods: ['apiKey'] })
    expect(
      selectBackend({ setting: 'auto', hasCli: true, hasCliSession: true, hasStoredKey: true }),
    ).toEqual({ kind: 'museCode', status: 'signedIn', methods: ['browser', 'apiKey'] })
    expect(
      selectBackend({ setting: 'auto', hasCli: true, hasCliSession: false, hasStoredKey: true }),
    ).toEqual({ kind: 'modelApi', status: 'signedIn', methods: ['browser', 'apiKey'] })
    expect(
      selectBackend({ setting: 'auto', hasCli: true, hasCliSession: false, hasStoredKey: false }),
    ).toEqual({ kind: 'museCode', status: 'signedOut', methods: ['browser', 'apiKey'] })
    expect(
      selectBackend({ setting: 'auto', hasCli: false, hasCliSession: false, hasStoredKey: false }),
    ).toEqual({ kind: undefined, status: 'noCli', methods: ['apiKey'] })

    expect(
      describeBackendResolution({
        setting: 'museCode',
        hasCli: false,
        hasCliSession: false,
        hasStoredKey: false,
      }),
    ).toBe('noneCliMissing')
    expect(
      describeBackendResolution({
        setting: 'museCode',
        hasCli: true,
        hasCliSession: true,
        hasStoredKey: false,
      }),
    ).toBe('museCodeSetting')
    expect(
      describeBackendResolution({
        setting: 'museCode',
        hasCli: true,
        hasCliSession: false,
        hasStoredKey: false,
      }),
    ).toBe('noneCliSignedOut')
    expect(
      describeBackendResolution({
        setting: 'modelApi',
        hasCli: false,
        hasCliSession: false,
        hasStoredKey: true,
      }),
    ).toBe('modelApiSetting')
    expect(
      describeBackendResolution({
        setting: 'modelApi',
        hasCli: false,
        hasCliSession: false,
        hasStoredKey: false,
      }),
    ).toBe('noneNoKey')
    expect(
      describeBackendResolution({
        setting: 'auto',
        hasCli: true,
        hasCliSession: true,
        hasStoredKey: false,
      }),
    ).toBe('museCodeAuto')
    expect(
      describeBackendResolution({
        setting: 'auto',
        hasCli: false,
        hasCliSession: false,
        hasStoredKey: true,
      }),
    ).toBe('modelApiAuto')
    expect(
      describeBackendResolution({
        setting: 'auto',
        hasCli: true,
        hasCliSession: false,
        hasStoredKey: false,
      }),
    ).toBe('noneCliSignedOut')
    expect(
      describeBackendResolution({
        setting: 'auto',
        hasCli: false,
        hasCliSession: false,
        hasStoredKey: false,
      }),
    ).toBe('noneCliMissing')
  })

  it('parses and formats every /review prompt grammar and rejects git-option-like revisions', () => {
    expect(parseReviewPrompt('hello world')).toBeUndefined()
    expect(parseReviewPrompt('/review')).toEqual({ scope: 'uncommitted', focus: 'general' })
    expect(parseReviewPrompt('/review security')).toEqual({
      scope: 'uncommitted',
      focus: 'security',
    })
    expect(parseReviewPrompt('/review branch')).toEqual({ scope: 'branch', focus: 'general' })
    expect(parseReviewPrompt('/review branch main')).toEqual({
      scope: 'branch',
      focus: 'general',
      base: 'main',
    })
    expect(parseReviewPrompt('/review security commit abc1234')).toEqual({
      scope: 'commit',
      focus: 'security',
      commit: 'abc1234',
    })
    // Leading dash or extra words demotes cleanly to custom text
    expect(parseReviewPrompt('/review branch --evil')).toEqual({
      scope: 'custom',
      focus: 'general',
      instructions: 'branch --evil',
    })
    expect(parseReviewPrompt('/review security branch naming in utils')).toEqual({
      scope: 'custom',
      focus: 'security',
      instructions: 'branch naming in utils',
    })

    const cases = [
      { scope: 'uncommitted' as const, focus: 'general' as const, expected: '/review', git: true },
      {
        scope: 'branch' as const,
        focus: 'security' as const,
        base: 'origin/main',
        expected: '/review security branch origin/main',
        git: true,
      },
      {
        scope: 'commit' as const,
        focus: 'general' as const,
        commit: 'HEAD~1',
        expected: '/review commit HEAD~1',
        git: true,
      },
      {
        scope: 'custom' as const,
        focus: 'security' as const,
        instructions: 'check auth flow',
        expected: '/review security check auth flow',
        git: false,
      },
    ]
    for (const c of cases) {
      expect(reviewRequestSchema.safeParse(c).success).toBe(true)
      expect(reviewCommandText(c)).toBe(c.expected)
      expect(isGitReview(c)).toBe(c.git)
    }
  })
})
