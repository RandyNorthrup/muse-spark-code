import { Buffer } from 'node:buffer'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  BOM,
  clip,
  clipMiddle,
  codePointBoundary,
  editRefusal,
  errorMessage,
  failure,
  fileText,
  locateHead,
  matchRange,
  modelText,
  patchOutcome,
  resolveEditRanges,
  toLf,
  touchedBy,
  writeAdmission,
} from '../../src/core/toolEdit'
import {
  runMergeFlow,
  undoMergeLanding,
  type TeamMergeFlowApi,
} from '../../src/core/team/teamMergeFlow'
import type { StaffedEntry, TeamTaskRecord } from '../../src/core/team/teamHost'
import type { TeamCardItem, TeamMergeRefusal } from '../../src/core/team/teamHostService'
import { createToolIo } from '../../src/host/backend/toolIo'
import { createFileRangeIo } from '../../src/host/backend/toolRangeIo'
import { canonicalPath, isMissingPath } from '../../src/host/canonicalPath'
import { renameReplacing } from '../../src/host/fsAtomic'
import { handleIdentity } from '../../src/core/fs/fileIdentity'
import { TOOL_OUTPUT_MAX_CHARS, UI_TEXT } from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'

const tempDirs: string[] = []

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
    }
  }
})

function sampleUsage() {
  return {
    input: 100,
    cachedInput: 0,
    output: 50,
    reasoning: 0,
    modelCalls: 1,
    costUsd: Usd.from(0.01).toAmount(),
    estimated: false,
  }
}

function sampleTask(overrides?: Partial<TeamTaskRecord>): TeamTaskRecord {
  return {
    taskId: 'task-1',
    role: { role: 'engineering', workspace: 'own-branch', pool: [] },
    brief: 'Implement feature X',
    files: ['src/app.ts'],
    reason: 'feature work',
    sessionId: 'sess-1',
    startMs: 1_760_000_000_000,
    controller: new AbortController(),
    entry: undefined,
    phase: 'done',
    usage: sampleUsage(),
    claims: [],
    ordinal: 1,
    owner: undefined,
    stallReassign: false,
    isRaised: false,
    writerModels: ['muse-ember-1.0'],
    mergePhase: 'idle',
    consented: new Set(),
    isBusy: false,
    outcome: {
      report: { status: 'done', summary: 'Implemented feature X' },
      usage: sampleUsage(),
      branch: 'agents/engineering/task-1',
      baseCommit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      head: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      changedFiles: ['src/app.ts', '.github/workflows/ci.yml'],
    },
    ...overrides,
  }
}

function makeMergeApi(options?: {
  readonly shouldOnlyReview?: boolean
  readonly reviewerPays?: 'key' | 'subscription'
  readonly allowKey?: boolean
  readonly runningReview?: TeamTaskRecord
  readonly mergeResult?: {
    readonly status: 'merged' | 'rework'
    readonly written: readonly string[]
    readonly conflicts: readonly string[]
    readonly refusal?: TeamMergeRefusal
  }
  readonly undoResult?: {
    readonly status: 'undone' | 'busy' | 'denied'
    readonly kept: readonly string[]
  }
  readonly onCardOpen?: (task: TeamTaskRecord) => void
}) {
  const cards: TeamCardItem[] = []
  const refusals = new Map<string, TeamMergeRefusal | undefined>()
  const launched: TeamTaskRecord[] = []
  const forgotten: string[] = []
  const discarded: string[] = []
  const landed: string[] = []

  const reviewerEntry: StaffedEntry = {
    id: 'rev-entry-1',
    concurrent: 1,
    caps: [],
    isDefault: false,
    agent: {
      kind: 'engine',
      agentId: 'agent-rev-1',
      provider: 'openai',
      model: 'gpt-5.4',
      pays: options?.reviewerPays ?? 'subscription',
    },
  }
  const sameModelEntry: StaffedEntry = {
    id: 'rev-entry-same',
    concurrent: 1,
    caps: [],
    isDefault: true,
    agent: {
      kind: 'engine',
      agentId: 'agent-same-1',
      provider: 'meta',
      model: 'muse-ember-1.0',
      pays: 'subscription',
    },
  }

  let currentTask: TeamTaskRecord | undefined
  const api: TeamMergeFlowApi = {
    shouldOnlyReview: options?.shouldOnlyReview,
    record: (role, item, sessionId) =>
      sampleTask({
        taskId: 'rev-task-1',
        role,
        brief: item.brief,
        files: item.files ?? [],
        sessionId,
        phase: 'starting',
        outcome: undefined,
      }),
    admit: () => ({
      release: () => {
        // Released.
      },
    }),
    launch: async (task) => {
      await Promise.resolve()
      launched.push(task)
    },
    landed: async (taskId) => {
      await Promise.resolve()
      landed.push(taskId)
    },
    persist: () => Promise.resolve(),
    changed: () => {
      // Observed.
    },
    discard: async (task) => {
      await Promise.resolve()
      discarded.push(task.taskId)
    },
    exclusive: async (_task, work) => await work(),
    checkOwner: () => {
      // Owned.
    },
    confirmReview: () => ({
      role: 'code-review',
      provider: 'openai',
      modelId: 'gpt-5.4',
      taskCeilingTokens: 64_000,
    }),
    agentScope: (agent) => `${agent.provider ?? 'none'}:${agent.model}`,
    forget: (taskId) => {
      forgotten.push(taskId)
    },
    reviewStaff: () => ({
      role: { role: 'code-review', workspace: 'read-only', pool: [] },
      entries: [sameModelEntry, reviewerEntry],
    }),
    hasReviewRoom: () => true,
    findRunningReview: () => options?.runningReview,
    answer: (value, visible) => ({ output: JSON.stringify(value), visibleOutput: visible }),
    refusal: (reason) => ({ output: `Refused: ${reason}`, visibleOutput: reason, isError: true }),
    noteMergeRefusal: (taskId, refusal) => {
      refusals.set(taskId, refusal)
    },
    noteCardOpen: () => {
      if (currentTask !== undefined) options?.onCardOpen?.(currentTask)
    },
    describeError: (error) => (error instanceof Error ? error.message : String(error)),
    paid: {
      allowKeyTasks: () => Promise.resolve(options?.allowKey ?? true),
    },
    cards: {
      show: (_sessionId, item) => {
        cards.push(item)
      },
    },
    merges: {
      plan: () =>
        Promise.resolve([
          {
            path: 'src/app.ts',
            change: 'modified',
            isBinary: false,
            isProtected: false,
            outsideWritePaths: false,
          },
          {
            path: '.github/workflows/ci.yml',
            change: 'modified',
            isBinary: false,
            isProtected: true,
            outsideWritePaths: false,
          },
        ]),
      merge: () =>
        Promise.resolve(
          options?.mergeResult ?? {
            status: 'merged',
            written: ['src/app.ts', '.github/workflows/ci.yml'],
            conflicts: [],
          },
        ),
      discard: () => Promise.resolve(),
      diff: () => Promise.resolve(''),
      undo: () => Promise.resolve(options?.undoResult ?? { status: 'undone', kept: [] }),
    },
    text: {
      brief: (id, role, brief) => `Review ${id} (${role}): ${brief}`,
      reason: 'independent model review',
      running: (id) => `Review ${id} already running`,
      started: (id) => `Started review ${id}`,
      paidDeclined: 'Paid review declined',
      mergeNotReady: 'Merge not ready',
      mergeCancelled: 'Merge cancelled',
    },
  }

  return {
    api,
    cards,
    refusals,
    launched,
    forgotten,
    discarded,
    landed,
    bindTask: (task: TeamTaskRecord) => {
      currentTask = task
    },
  }
}

describe('teamMergeFlow, toolEdit, and toolRangeIo real-code workflows', () => {
  it('orchestrates review-before-merge, merge card decisions, discard, cancel, and undoMergeLanding', async () => {
    const context = {
      sessionId: 'sess-1',
      signal: new AbortController().signal,
      approvalMode: 'manual',
    }

    // 1. Unreviewed branch starts a different-model review task.
    const reviewTask = sampleTask()
    const reviewHarness = makeMergeApi()
    const started = await runMergeFlow(reviewTask, context, reviewHarness.api)
    expect(started.visibleOutput).toBe('Started review rev-task-1')
    expect(reviewHarness.launched).toHaveLength(1)
    expect(reviewHarness.launched[0]?.consented.has('openai:gpt-5.4')).toBe(true)

    // 2. Paid-key review declined cleans up and forgets review task.
    const declinedHarness = makeMergeApi({ reviewerPays: 'key', allowKey: false })
    const declined = await runMergeFlow(sampleTask(), context, declinedHarness.api)
    expect(declined.visibleOutput).toBe('Paid review declined')
    expect(declinedHarness.forgotten).toEqual(['rev-task-1'])

    // 3. Already-running review defers merge.
    const runningHarness = makeMergeApi({
      runningReview: sampleTask({ taskId: 'rev-running-9' }),
    })
    const runningResult = await runMergeFlow(sampleTask(), context, runningHarness.api)
    expect(runningResult.visibleOutput).toBe('Review rev-running-9 already running')

    // 4. Reviewed branch with shouldOnlyReview returns review state without opening merge card.
    const reviewedTask = sampleTask({
      reviewedHead: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      review: 'reviewed',
      reviewSummary: 'Looks solid',
      reviewVerdict: 'pass',
      reviewFindings: [{ severity: 'low', file: 'src/app.ts', line: 12, title: 'Nit' }],
    })
    const onlyReviewHarness = makeMergeApi({ shouldOnlyReview: true })
    const onlyReviewRes = await runMergeFlow(reviewedTask, context, onlyReviewHarness.api)
    expect(onlyReviewRes.visibleOutput).toBe(UI_TEXT.teamTaskStates.review)

    // 5. Reviewed branch accepted via merge card lands cleanly with protected paths flagged.
    const acceptTask = sampleTask({
      reviewedHead: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      review: 'reviewed',
      reviewSummary: 'Checked',
    })
    const acceptHarness = makeMergeApi({
      onCardOpen: (task) => {
        task.awaiting?.('merge')
      },
    })
    acceptHarness.bindTask(acceptTask)
    const accepted = await runMergeFlow(acceptTask, context, acceptHarness.api)
    expect(accepted.visibleOutput).toBe(UI_TEXT.teamWorkerMerged)
    expect(acceptTask.phase).toBe('merged')
    expect(acceptHarness.landed).toEqual(['task-1'])
    expect(acceptHarness.cards).toHaveLength(2)

    // 6. Reviewed branch discarded calls discard and marks done.
    const discardTask = sampleTask({
      reviewedHead: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    })
    const discardHarness = makeMergeApi({
      onCardOpen: (task) => {
        task.awaiting?.('discard')
      },
    })
    discardHarness.bindTask(discardTask)
    const discarded = await runMergeFlow(discardTask, context, discardHarness.api)
    expect(discarded.visibleOutput).toBe(UI_TEXT.teamWorkerDiscarded)
    expect(discardHarness.discarded).toEqual(['task-1'])

    // 7. Changed-during-landing records refusal and supports undoMergeLanding (clean and partial).
    const changedTask = sampleTask({
      reviewedHead: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    })
    const changedRefusal: TeamMergeRefusal = {
      kind: 'changed',
      landingId: 'land-42',
      paths: ['src/app.ts'],
    }
    const changedHarness = makeMergeApi({
      mergeResult: {
        status: 'rework',
        written: [],
        conflicts: ['src/app.ts'],
        refusal: changedRefusal,
      },
      undoResult: { status: 'undone', kept: ['src/app.ts'] },
      onCardOpen: (task) => {
        task.awaiting?.('merge')
      },
    })
    changedHarness.bindTask(changedTask)
    const rework = await runMergeFlow(changedTask, context, changedHarness.api)
    expect(rework.visibleOutput).toBe(UI_TEXT.teamMergeRework)
    let isSettled = false
    await undoMergeLanding(changedTask, changedRefusal, changedHarness.api, () => {
      isSettled = true
    })
    expect(isSettled).toBe(true)
    expect(changedTask.mergePhase).toBe('idle')
    await expect(
      undoMergeLanding(changedTask, { kind: 'busy' }, changedHarness.api, () => {
        // Never called.
      }),
    ).rejects.toThrow()

    // 8. Aborted signal during merge card refuses with mergeCancelled.
    const abortController = new AbortController()
    const cancelTask = sampleTask({
      reviewedHead: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    })
    const cancelHarness = makeMergeApi({
      onCardOpen: () => {
        abortController.abort()
      },
    })
    cancelHarness.bindTask(cancelTask)
    const cancelled = await runMergeFlow(
      cancelTask,
      { sessionId: 'sess-1', signal: abortController.signal, approvalMode: 'manual' },
      cancelHarness.api,
    )
    expect(cancelled.visibleOutput).toBe('Merge cancelled')
  })

  it('matches exact and fuzzy edits, validates workspace paths, clips surrogates, and streams range splices on disk', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-edit-range-'))
    tempDirs.push(dir)
    const canonicalDir = await canonicalPath(dir)

    // Text shape round-trip with BOM + CRLF.
    const shape = { hasBom: true, isCrlf: true, hasTrailingBreak: true }
    const rawCrlf = `${BOM}line1\r\nline2\r\n`
    expect(toLf(rawCrlf)).toBe(`${BOM}line1\nline2\n`)
    expect(modelText(rawCrlf, shape)).toBe('line1\nline2\n')
    expect(fileText('line1\nline2\n', shape)).toBe(rawCrlf)
    expect(errorMessage(new Error('boom'))).toBe('boom')
    expect(errorMessage('plain')).toBe('plain')
    expect(failure('bad', 'Bad visible').failureReason).toBe('Bad visible')

    // matchRange: exact, ambiguous, fuzzy Unicode quotes/dashes/trailing spaces, notFound.
    const source =
      'const title = \u{201C}Hello \u{2014} world\u{201D}' +
      ' '.repeat(3) +
      '\nconst count = 1\nconst dup = 0\nconst dup = 0\n'
    expect(await matchRange(source, 'const count = 1', undefined)).toEqual({
      start: source.indexOf('const count = 1'),
      end: source.indexOf('const count = 1') + 'const count = 1'.length,
    })
    expect(await matchRange(source, 'const dup = 0', undefined)).toEqual({ refusal: 'ambiguous' })
    const fuzzy = await matchRange(source, 'const title = "Hello - world"\n', undefined)
    expect('start' in fuzzy).toBe(true)
    expect(await matchRange(source, 'missing line', undefined)).toEqual({ refusal: 'notFound' })

    // resolveEditRanges: ordered multi-edit and overlap refusal.
    const resolved = await resolveEditRanges(
      'alpha\nbeta\ngamma\n',
      { hasBom: false, isCrlf: false, hasTrailingBreak: true },
      [
        { find: 'gamma', replace: 'GAMMA' },
        { find: 'alpha', replace: 'ALPHA' },
      ],
      true,
      undefined,
      (prefix, isRepeated) => failure(`${prefix}${isRepeated ? 'dup' : 'miss'}`),
      'overlap',
    )
    expect(resolved.ok).toBe(true)
    if (resolved.ok) expect(resolved.ranges.map((r) => r.replace)).toEqual(['ALPHA', 'GAMMA'])

    const overlapped = await resolveEditRanges(
      'abcdef',
      { hasBom: false, isCrlf: false, hasTrailingBreak: false },
      [
        { find: 'abcd', replace: 'X' },
        { find: 'cdef', replace: 'Y' },
      ],
      true,
      undefined,
      (prefix) => failure(prefix),
      'overlap-error',
    )
    expect(overlapped.ok).toBe(false)

    // patchOutcome + surrogate-safe clip & clipMiddle.
    const patched = patchOutcome('src/a.ts', 'one\n', 'two\n', 'Edited src/a.ts', 'ok')
    expect(patched.patch?.summary).toEqual({ files: 1, added: 1, removed: 1 })
    const createdPatch = patchOutcome('src/new.ts', undefined, 'fresh\n', 'Created', 'ok')
    expect(createdPatch.patch?.document).toContain('"created":true')

    const emoji = '\u{1F680}'
    expect(codePointBoundary(`a${emoji}b`, 2)).toBe(1)
    expect(clip('short')).toBe('short')
    const longEmoji = emoji.repeat(Math.ceil(TOOL_OUTPUT_MAX_CHARS / 2) + 100)
    expect(clip(longEmoji).length).toBeLessThan(longEmoji.length)
    expect(clipMiddle('abcdefghij', 10)).toBe('abcdefghij')
    expect(clipMiddle('abcdefghijklmnopqrstuvwxyz0123456789', 20)).toContain('…')

    // locateHead + editRefusal + writeAdmission against real workspace + ToolIo.
    const sampleFile = path.join(canonicalDir, 'hello.txt')
    await writeFile(sampleFile, 'hello\n', 'utf8')
    let unsaved: string[] = []
    const io = createToolIo({
      platform: process.platform,
      listFiles: () => Promise.resolve([]),
      systemRoot: process.env['SystemRoot'],
      env: () => process.env,
      searchWorkerPath: path.join(canonicalDir, 'unused.js'),
      log: () => {
        // Test sink.
      },
      unsavedFiles: () => unsaved,
      workspaceRoot: canonicalDir,
    })
    const toolContext = {
      workspaceRoot: canonicalDir,
      platform: process.platform,
      io,
      seen: new Map<string, string>(),
      provisionalSeen: new Map<string, string>(),
      files: {
        denyGlobs: [],
        isDenyAll: false,
        extraRoots: [],
        isDenied: (names: readonly string[]) => names.some((n) => n.endsWith('secret.env')),
        sensitiveGlobs: null,
        isSensitive: () => false,
      },
    }
    const located = await locateHead('hello.txt', toolContext, 'denied')
    expect(located.ok).toBe(true)
    if (located.ok) {
      expect(touchedBy(located).complete).toBe(true)
      expect(editRefusal(located, toolContext)).toBeUndefined()
      unsaved = [located.absolute]
      expect(editRefusal(located, toolContext)).toBeDefined()
      expect(() => {
        writeAdmission(located, toolContext)()
      }).toThrow()
      unsaved = []
    }
    const denied = await locateHead('secret.env', toolContext, 'denied-by-policy')
    expect(denied.ok).toBe(false)
    const outside = await locateHead('../escape.txt', toolContext, 'denied')
    expect(outside.ok).toBe(false)

    // createFileRangeIo: UTF-8 multi-byte + CRLF boundary alignment and streaming splice on disk.
    const rangeFile = path.join(canonicalDir, 'range.txt')
    await writeFile(rangeFile, `${BOM}caf\u{00E9}\r\nsecond\r\nthird\r\n`, 'utf8')
    const rangeIo = createFileRangeIo({
      uiText: UI_TEXT,
      uiLocale: 'en',
      platform: process.platform,
      sleep: () => Promise.resolve(),
      checkOpenedFile: async (_abs, handle) => await handleIdentity(handle),
      isMissingFile: isMissingPath,
      renameReplacing,
      hasUnsavedChanges: (target) => unsaved.includes(target),
    })

    expect(
      await rangeIo.readFileRange(path.join(canonicalDir, 'missing.txt'), undefined, {
        offset: 0,
        length: 10,
      }),
    ).toBeUndefined()

    const headWindow = await rangeIo.readFileRange(rangeFile, rangeFile, { offset: 0, length: 9 })
    expect(headWindow).toBeDefined()
    expect(headWindow?.hasBom).toBe(true)
    expect(headWindow?.isCrlf).toBe(true)
    expect(Buffer.from(headWindow?.bytes ?? new Uint8Array()).toString('utf8')).toContain('café')

    // Read starting mid-UTF-8 character aligns backwards cleanly.
    const midWindow = await rangeIo.readFileRange(rangeFile, rangeFile, { offset: 7, length: 6 })
    expect(midWindow).toBeDefined()
    expect(midWindow?.offset).toBeLessThanOrEqual(6)

    // Splice replaces "second" with "UPDATED" atomically.
    const beforeStat = await stat(rangeFile)
    const fullBytes = await readFile(rangeFile)
    const startIdx = fullBytes.indexOf('second')
    const spliced = await rangeIo.spliceFileRange(
      rangeFile,
      rangeFile,
      { size: beforeStat.size, mtimeMs: beforeStat.mtimeMs },
      startIdx,
      startIdx + 'second'.length,
      Buffer.from('UPDATED', 'utf8'),
      { unsavedAt: [] },
    )
    expect(spliced.status).toBe('written')
    expect(await readFile(rangeFile, 'utf8')).toBe(`${BOM}caf\u{00E9}\r\nUPDATED\r\nthird\r\n`)

    // Stale metadata and unsaved paths both return 'changed' without writing.
    const stale = await rangeIo.spliceFileRange(
      rangeFile,
      rangeFile,
      { size: 1, mtimeMs: 1 },
      0,
      1,
      Buffer.from('X'),
      { unsavedAt: [] },
    )
    expect(stale).toEqual({ status: 'changed' })

    const afterStat = await stat(rangeFile)
    unsaved = [rangeFile]
    const unsavedSplice = await rangeIo.spliceFileRange(
      rangeFile,
      rangeFile,
      { size: afterStat.size, mtimeMs: afterStat.mtimeMs },
      0,
      3,
      Buffer.from('X'),
      { unsavedAt: [rangeFile] },
    )
    expect(unsavedSplice).toEqual({ status: 'changed' })
    unsaved = []

    await expect(
      rangeIo.spliceFileRange(
        rangeFile,
        rangeFile,
        { size: afterStat.size, mtimeMs: afterStat.mtimeMs },
        0,
        afterStat.size + 10,
        Buffer.from('X'),
        { unsavedAt: [] },
      ),
    ).rejects.toThrow(/outside/)
  })
})
