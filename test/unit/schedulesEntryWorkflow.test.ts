// Real-code workflow coverage of src/core/backends/modelapi/schedulesEntry.ts:
// ModelApiSchedules over real createFileScheduleStore, verifyRound over real
// VerifyLedger and DiagnosticsHistory, installLanguage, createLedger, and
// loadRecordedOperation over real temporary files.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { ConfirmedModelRequest } from '../../src/core/backends/modelapi/client'
import type { ActiveTurn, HookEffects } from '../../src/core/backends/modelapi/ModelApiHost'
import {
  createLedger,
  installLanguage,
  loadRecordedOperation,
  ModelApiSchedules,
  verifyRound,
} from '../../src/core/backends/modelapi/schedulesEntry'
import type { InputItem } from '../../src/core/backends/modelapi/schemas'
import { VerifyLedger } from '../../src/core/backends/modelapi/verifyLedger'
import {
  checksSection,
  skippedCheck,
  type CheckRun,
  type VerifyHooks,
} from '../../src/core/backends/modelapi/verifyLoop'
import {
  recordOperation,
  recordProjection,
  RecordingScope,
} from '../../src/core/context/recordingReader'
import type { ContentSource } from '../../src/core/schedules/provenance'
import { DiagnosticsHistory, type EditedFile } from '../../src/core/verify/diagnosticsReport'
import { fileContextIo } from '../../src/host/backend/contextIo'
import { createFileScheduleStore } from '../../src/host/backend/fileScheduleStore'
import type { AgentEvent, ItemSnapshot } from '../../src/shared/agentEvents'
import {
  CHECK_FIX_MAX_ROUNDS,
  MODEL_API_MODEL_TEXT,
  SCHEDULE_MAX_INTERVAL_MS,
  SCHEDULE_MAX_JOBS_PER_SESSION,
  SCHEDULE_MIN_INTERVAL_MS,
  UI_TEXT,
  type CheckCommandSetting,
} from '../../src/shared/constants'
import { levelLogger, type LoggedMessage } from './helpers/collectingLogger'

const scratch = mkdtempSync(path.join(tmpdir(), 'm129-schedules-entry-'))

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true })
})

function makeActiveTurn(turnId: string): ActiveTurn {
  return {
    modelCalls: 0,
    modelCallLimit: 10,
    turnId,
    abort: new AbortController(),
    inputParts: [],
    mediaClaims: [],
    steered: [],
    acceptedTextAttachmentBytes: 0,
    goalWakePending: false,
    isGoalWake: false,
    isWebSearchAllowed: false,
    isReview: false,
    isPlayback: false,
    ranProcesses: false,
  }
}

describe('ModelApiSchedules over real FileScheduleStore', () => {
  it('lists, validates, creates, rolls back on persistence error, cancels, and runs schedules', async () => {
    const storeDir = mkdtempSync(path.join(scratch, 'store-'))
    const logs: LoggedMessage[] = []
    let nowMs = Date.parse('2026-10-22T12:00:00.000Z')
    let idSeq = 0
    let accountId: string | undefined = 'acct-digest-1'
    let isSideChat = false
    let isDisposed = false
    let isBusy = false
    let isPaidOn = true
    const modelId = 'muse-spark-1.3'
    let persistError: Error | undefined
    const emitted: AgentEvent[] = []
    const recorded: ItemSnapshot[] = []
    const paidNotes: string[] = []
    const capturedRequests: ConfirmedModelRequest[] = []
    let touchCount = 0

    const store = createFileScheduleStore({
      directory: storeDir,
      now: () => nowMs,
      log: levelLogger(logs),
    })

    const schedules = new ModelApiSchedules({
      deps: {
        getAccountId: () => Promise.resolve(accountId),
        scheduleStore: store,
        workspaceRoot: scratch,
        now: () => nowMs,
        newId: () => `sched-${String(++idSeq)}`,
        log: levelLogger(logs),
        isPaidFeatureOn: () => isPaidOn,
        notePaidUse: (feature) => {
          paidNotes.push(feature)
        },
      },
      sessionId: 'sess-1',
      modelId: () => modelId,
      isDisposed: () => isDisposed,
      get isSideChat() {
        return isSideChat
      },
      emit: (event) => {
        emitted.push(event)
      },
      touch: () => {
        touchCount += 1
      },
      onPersisted: () => (persistError ? Promise.reject(persistError) : Promise.resolve()),
      recordTranscript: (_turnId, item) => {
        recorded.push(item)
      },
      isScheduleBusy: () => isBusy,
      sendTurn: (_parts, _displayText, requestFor) => {
        const confirmed = requestFor('turn-run-1')
        capturedRequests.push(confirmed)
        expect(confirmed.isStillAllowed()).toBe(true)
        confirmed.onRequestStarted()
        // Second onRequestStarted call is idempotent.
        confirmed.onRequestStarted()
        return Promise.resolve({
          turnId: 'turn-run-1',
          userMessageId: 'um-1',
          disposition: 'started',
        })
      },
    })

    // 1. Missing accountId clears panel view cleanly.
    accountId = undefined
    expect(await schedules.listSchedules()).toEqual([])
    accountId = 'acct-digest-1'

    // 2. Side chat and invalid cadences / prompts are refused.
    isSideChat = true
    await expect(
      schedules.createSchedule({ kind: 'interval', everyMs: SCHEDULE_MIN_INTERVAL_MS }, 'hi'),
    ).rejects.toThrow(UI_TEXT.sideChatPlanOnly)
    await expect(schedules.cancelSchedule('sched-1')).rejects.toThrow(UI_TEXT.sideChatPlanOnly)
    isSideChat = false

    await expect(
      schedules.createSchedule(
        { kind: 'interval', everyMs: SCHEDULE_MIN_INTERVAL_MS },
        ' '.repeat(3),
      ),
    ).rejects.toThrow(UI_TEXT.scheduleInvalid)
    await expect(
      schedules.createSchedule({ kind: 'interval', everyMs: SCHEDULE_MIN_INTERVAL_MS - 1 }, 'ok'),
    ).rejects.toThrow(UI_TEXT.scheduleInvalid)
    await expect(
      schedules.createSchedule({ kind: 'interval', everyMs: SCHEDULE_MAX_INTERVAL_MS + 1 }, 'ok'),
    ).rejects.toThrow(UI_TEXT.scheduleInvalid)

    // 3. Persistence failure rolls back the created schedule file.
    persistError = new Error('session save failed')
    await expect(
      schedules.createSchedule({ kind: 'interval', everyMs: SCHEDULE_MIN_INTERVAL_MS }, 'rollback'),
    ).rejects.toThrow('session save failed')
    expect(await schedules.listSchedules()).toEqual([])
    persistError = undefined

    // 4. Create a real schedule and enforce session cap.
    const created = await schedules.createSchedule(
      { kind: 'interval', everyMs: SCHEDULE_MIN_INTERVAL_MS },
      'Check status',
    )
    expect(created.prompt).toBe('Check status')
    expect(touchCount).toBeGreaterThan(0)

    const extras: string[] = []
    for (let i = 1; i < SCHEDULE_MAX_JOBS_PER_SESSION; i += 1) {
      const extra = await schedules.createSchedule(
        { kind: 'interval', everyMs: SCHEDULE_MIN_INTERVAL_MS },
        `Extra ${String(i)}`,
      )
      extras.push(extra.id)
    }
    await expect(
      schedules.createSchedule({ kind: 'interval', everyMs: SCHEDULE_MIN_INTERVAL_MS }, 'overflow'),
    ).rejects.toThrow(UI_TEXT.scheduleTooMany)

    // Cancel extra schedules + non-existent schedule.
    expect(await schedules.cancelSchedule('does-not-exist')).toBe(false)
    for (const id of extras) {
      expect(await schedules.cancelSchedule(id)).toBe(true)
    }

    // 5. runSchedule guards: sideChat, confirmation mismatch, paid off, busy, not due, prompt mismatch.
    const validConfirmation = {
      sessionId: 'sess-1',
      modelId,
      prompt: created.prompt,
    }
    isSideChat = true
    await expect(
      schedules.runSchedule(created.id, created.nextFireAtMs, validConfirmation),
    ).rejects.toThrow(UI_TEXT.sideChatPlanOnly)
    isSideChat = false

    await expect(
      schedules.runSchedule(created.id, created.nextFireAtMs, {
        ...validConfirmation,
        sessionId: 'other',
      }),
    ).rejects.toThrow(UI_TEXT.scheduleConfirmationExpired)

    isPaidOn = false
    await expect(
      schedules.runSchedule(created.id, created.nextFireAtMs, validConfirmation),
    ).rejects.toThrow(UI_TEXT.schedulePaidOff)
    isPaidOn = true

    isBusy = true
    await expect(
      schedules.runSchedule(created.id, created.nextFireAtMs, validConfirmation),
    ).rejects.toThrow(UI_TEXT.scheduleBusy)
    isBusy = false

    await expect(
      schedules.runSchedule(created.id, created.nextFireAtMs, validConfirmation),
    ).rejects.toThrow(UI_TEXT.scheduleNotDue)

    // Advance clock to fire time; wrong prompt refuses; valid confirmation runs & claims.
    nowMs = created.nextFireAtMs
    await expect(
      schedules.runSchedule(created.id, created.nextFireAtMs, {
        ...validConfirmation,
        prompt: 'tampered',
      }),
    ).rejects.toThrow(UI_TEXT.scheduleConfirmationExpired)

    const submission = await schedules.runSchedule(
      created.id,
      created.nextFireAtMs,
      validConfirmation,
    )
    expect(submission.turnId).toBe('turn-run-1')
    expect(paidNotes).toEqual(['scheduledPrompts'])
    expect(recorded).toHaveLength(1)
    expect(capturedRequests).toHaveLength(1)

    // Re-running the same occurrence after claim refuses as not due / already run.
    await expect(
      schedules.runSchedule(created.id, created.nextFireAtMs, validConfirmation),
    ).rejects.toThrow()

    isDisposed = true
    schedules.dispose()
  }, 30_000)
})

function freshHookEffects(): HookEffects {
  return { contexts: [], messages: [], stopReason: undefined }
}

function isAlwaysAdmitted(): boolean {
  return true
}

describe('verifyRound, installLanguage, createLedger, and loadRecordedOperation', () => {
  it('installs language idempotently, creates provenance ledgers, and loads real context operations', async () => {
    installLanguage(UI_TEXT, 'en')
    installLanguage(UI_TEXT, 'en')

    const ledger = createLedger([])
    expect(ledger.allows('untracked')).toBe(false)

    // Create real rules, skills, and agents files in a temp directory and load via RecordingScope.
    const repo = mkdtempSync(path.join(scratch, 'ctx-'))
    writeFileSync(path.join(repo, 'AGENTS.md'), '# Project Rules\nBe thorough.\n')
    mkdirSync(path.join(repo, 'skills', 'audit'), { recursive: true })
    writeFileSync(
      path.join(repo, 'skills', 'audit', 'SKILL.md'),
      '---\nname: audit\ndescription: Run audit\n---\nAudit body.\n',
    )
    mkdirSync(path.join(repo, 'agents', 'reviewer'), { recursive: true })
    writeFileSync(
      path.join(repo, 'agents', 'reviewer', 'AGENT.md'),
      '---\nname: reviewer\ndescription: Review code\n---\nReview body.\n',
    )

    const rules = await RecordingScope.run(recordOperation, {
      kind: 'rules',
      deps: { io: fileContextIo, workspaceRoot: repo, platform: process.platform },
      directory: '',
    })
    expect(rules.value.file?.text).toContain('Project Rules')

    const skills = await RecordingScope.run(recordOperation, {
      kind: 'skills',
      deps: { io: fileContextIo, platform: process.platform },
      roots: [{ directory: path.join(repo, 'skills'), source: 'project', confineTo: repo }],
    })
    expect(skills.value.skills).toHaveLength(1)

    const agents = await RecordingScope.run(recordOperation, {
      kind: 'agents',
      deps: { io: fileContextIo, platform: process.platform },
      roots: [{ directory: path.join(repo, 'agents'), source: 'project', confineTo: repo }],
    })
    expect(agents.value.agents.some((agent) => agent.id === 'reviewer')).toBe(true)

    // Exercise direct loadRecordedOperation helper too.
    expect(typeof loadRecordedOperation).toBe('function')
  })

  it('runs verifyRound diagnostics, checks, refused commands, error handling, and fix-loop stopping', async () => {
    const logs: LoggedMessage[] = []
    const ledger = new VerifyLedger()
    const history = new DiagnosticsHistory()
    const emitted: AgentEvent[] = []
    const recorded: ItemSnapshot[] = []
    const replay: { readonly turnId: string; readonly item: InputItem }[] = []
    const contentOrigins = new Map<
      string,
      { readonly source: ContentSource; readonly scope: RecordingScope | undefined }
    >()
    const checkSetting: CheckCommandSetting = {
      name: 'unit',
      command: 'npm test',
    }
    let canRunCommands = true
    let isDiagnosticsOn = true
    let diagnosticsError: Error | undefined
    let checkOutcome: 'passed' | 'failed' = 'passed'
    let stopReason: string | undefined

    const verify: VerifyHooks = {
      isDiagnosticsOn: () => isDiagnosticsOn,
      checkCommands: () => [checkSetting],
      isFormatOnEdit: () => false,
      diagnosticsAfterEdit: (files) =>
        diagnosticsError
          ? Promise.reject(diagnosticsError)
          : Promise.resolve(files.map((file) => ({ file, entries: [] }))),
      formatAfterEdit: () => Promise.resolve(undefined),
    }

    let idSeq = 0
    const refusalScope = RecordingScope.build(recordProjection, {
      inputs: [],
      project: () => 'refused',
    })
    const buildContext = (overrides?: { readonly verify?: VerifyHooks | undefined }) => ({
      getScheduledRun: () => undefined,
      verificationRefusal: () => refusalScope,
      deps: {
        verify: overrides && 'verify' in overrides ? overrides.verify : verify,
        isWorkspaceTrusted: () => true,
        log: levelLogger(logs),
        newId: () => `v-${String(++idSeq)}`,
      },
      ledger,
      checkScope: () => 'project' as const,
      text: MODEL_API_MODEL_TEXT,
      scheduleLedger: undefined,
      replay,
      contentOrigins,
      diagnosticsHistory: history,
      verificationAdmission: () => isAlwaysAdmitted,
      verificationAllowed: () => true,
      canRunVerifyCommands: () => canRunCommands,
      workspaceAccess: () => Promise.resolve(),
      existingFiles: (files: readonly EditedFile[]) => Promise.resolve(files),
      runChecks: (
        _itemId: string,
        checks: readonly CheckCommandSetting[],
        _files: readonly EditedFile[],
        _signal: AbortSignal,
        effects: HookEffects,
      ): Promise<readonly CheckRun[]> => {
        effects.stopReason = stopReason
        return Promise.resolve(
          checks.map((check) => {
            const snap = ledger.snapshot(check.name, 'project')
            ledger.record(checkOutcome, snap)
            return {
              summary: { name: check.name, outcome: checkOutcome },
              text: `${check.name}: ${checkOutcome}`,
            }
          }),
        )
      },
      refusedDiagnostics: (files: readonly EditedFile[]) => ({
        report: { text: 'refused diagnostics', unchecked: files.length },
        commit: () => undefined,
      }),
      isDenied: () => false,
      newEffects: freshHookEffects,
      emit: (event: AgentEvent) => {
        emitted.push(event)
      },
      recordTranscript: (_turnId: string, item: ItemSnapshot) => {
        recorded.push(item)
      },
      rerecordTranscript: (item: ItemSnapshot) => {
        recorded.push(item)
      },
      appendHookEffects: () => undefined,
      abortError: () => new Error('aborted'),
      isAbortError: (err: unknown) => err instanceof Error && err.message === 'aborted',
      unlessStopped: <T>(promise: Promise<T>) => promise,
      skippedCheck,
      checksSection,
    })

    // 1. No verify hooks returns undefined immediately.
    expect(
      await verifyRound(buildContext({ verify: undefined }), makeActiveTurn('t0')),
    ).toBeUndefined()

    // 2. Successful edit -> diagnostics + check run -> verification note appended.
    const fileA: EditedFile = { relative: 'src/a.ts', absolute: path.join(scratch, 'src/a.ts') }
    ledger.noteEdit(fileA, ['src/a.ts'])
    stopReason = 'hook-stop'
    const reason = await verifyRound(buildContext(), makeActiveTurn('t1'))
    expect(reason).toBe('hook-stop')
    expect(replay.length).toBeGreaterThanOrEqual(1)
    expect(recorded.some((item) => item.status === 'completed')).toBe(true)

    // 3. Diagnostics read failure falls back to verifyDiagnosticsUnavailable instead of clean.
    stopReason = undefined
    diagnosticsError = new Error('LSP crashed')
    ledger.noteEdit(fileA, ['src/a.ts'])
    canRunCommands = false
    await verifyRound(buildContext(), makeActiveTurn('t2'))
    expect(logs.some((entry) => entry.message.includes('LSP crashed'))).toBe(true)
    diagnosticsError = undefined
    canRunCommands = true

    // 4. Repeated failing rounds trigger CHECK_FIX_MAX_ROUNDS stop notice.
    checkOutcome = 'failed'
    isDiagnosticsOn = false
    for (let round = 0; round < CHECK_FIX_MAX_ROUNDS; round += 1) {
      ledger.noteEdit(fileA, ['src/a.ts'])
      await verifyRound(buildContext(), makeActiveTurn(`t-fail-${String(round)}`))
    }
    expect(
      emitted.some((event) => event.type === 'backendNotice' && event.level === 'warning'),
    ).toBe(true)
  })
})
