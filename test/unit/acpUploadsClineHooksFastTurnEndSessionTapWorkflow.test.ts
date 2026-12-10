import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runUploadsCommand, uploadsText, type AcpUploadsPort } from '../../src/acp/uploads'
import {
  clineFileName,
  discoverClineHooks,
  isClineScript,
} from '../../src/core/backends/modelapi/hookFormats/clineDiscover'
import { FastTurnBoundary } from '../../src/core/judge/fast/turnEnd'
import { observeBackend } from '../../src/runtime/exec/sessionTap'
import type { AgentEvent } from '../../src/shared/agentEvents'
import { UI_TEXT } from '../../src/shared/constants'
import type { JudgeFastTurn } from '../../src/shared/judgeFastTurn'
import type { UploadedFilesReport } from '../../src/shared/media'
import { modelApiRig } from './helpers/conversationPanel'

const tempDirs: string[] = []

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

function makeUploadsReport(): UploadedFilesReport {
  return {
    provider: 'meta',
    isReadOnly: false,
    poolBytes: 100_000,
    usedBytes: 6144,
    files: [
      {
        fileId: 'file-ours',
        bytes: 2048,
        name: 'ours.png',
        ours: true,
        sessions: ['s1'],
      },
      {
        fileId: 'file-foreign',
        bytes: 4096,
        name: 'other.pdf',
        ours: false,
        sessions: [],
      },
    ],
  }
}

describe('acp/uploads, clineDiscover, FastTurnBoundary, and sessionTap real-code workflows', () => {
  it('runs /uploads list, delete by number/id, foreign confirmation, delete-all, and error guards', async () => {
    expect(
      uploadsText({ provider: 'meta', isReadOnly: false, poolBytes: 100, usedBytes: 0, files: [] }),
    ).toBe(UI_TEXT.media.filesEmpty)
    const report = makeUploadsReport()
    const rendered = uploadsText(report)
    expect(rendered).toContain('ours.png')
    expect(rendered).toContain('other.pdf')

    const sent: string[] = []
    const send = (text: string) => {
      sent.push(text)
    }

    // Non-/uploads text is ignored
    expect(await runUploadsCommand('hello world', { files: undefined, send })).toBe('ignored')
    // Missing port refuses
    await expect(runUploadsCommand('/uploads', { files: undefined, send })).rejects.toThrow(
      UI_TEXT.media.filesEmpty,
    )

    const deleted: string[] = []
    let wipedAllCount = 0
    let shouldFailDelete = false
    let shouldFailDeleteAll = false
    let shouldFailRead = false
    const port: AcpUploadsPort = {
      read: () =>
        shouldFailRead ? Promise.reject(new Error('read boom')) : Promise.resolve(report),
      deleteFile: (fileId) => {
        if (shouldFailDelete) return Promise.reject(new Error('provider 500'))
        deleted.push(fileId)
        return Promise.resolve()
      },
      deleteAllOurs: () => {
        if (shouldFailDeleteAll) return Promise.reject(new Error('wipe failed'))
        wipedAllCount += 1
        return Promise.resolve()
      },
    }

    // List happy path
    expect(await runUploadsCommand('/uploads', { files: port, send })).toBe('handled')
    expect(sent.at(-1)).toContain('ours.png')

    // Delete-all happy path and failure
    expect(await runUploadsCommand('/uploads delete-all', { files: port, send })).toBe('handled')
    expect(wipedAllCount).toBe(1)
    shouldFailDeleteAll = true
    await expect(runUploadsCommand('/uploads delete-all', { files: port, send })).rejects.toThrow(
      'wipe failed',
    )
    shouldFailDeleteAll = false

    // Usage & bad selector rejections (0, 001, out-of-range, missing id)
    await expect(runUploadsCommand('/uploads unknown', { files: port, send })).rejects.toThrow(
      UI_TEXT.media.uploadsUsage,
    )
    await expect(runUploadsCommand('/uploads delete 0', { files: port, send })).rejects.toThrow()
    await expect(runUploadsCommand('/uploads delete 01', { files: port, send })).rejects.toThrow()
    await expect(runUploadsCommand('/uploads delete 99', { files: port, send })).rejects.toThrow()
    await expect(
      runUploadsCommand('/uploads delete nonexistent', { files: port, send }),
    ).rejects.toThrow()

    // Delete ours by listed number (1)
    expect(await runUploadsCommand('/uploads delete 1', { files: port, send })).toBe('handled')
    expect(deleted).toEqual(['file-ours'])

    // Foreign file without confirmation is kept
    expect(await runUploadsCommand('/uploads delete file-foreign', { files: port, send })).toBe(
      'handled',
    )
    expect(sent.at(-1)).toContain('other.pdf')
    expect(deleted).toEqual(['file-ours'])

    // Foreign file with confirmation deletes; delete error surfaces uploadDeleteFailed
    expect(
      await runUploadsCommand('/uploads delete 2', {
        files: port,
        send,
        confirmForeign: () => Promise.resolve(true),
      }),
    ).toBe('handled')
    expect(deleted).toEqual(['file-ours', 'file-foreign'])

    shouldFailDelete = true
    await expect(runUploadsCommand('/uploads delete 1', { files: port, send })).rejects.toThrow(
      'provider 500',
    )
    shouldFailDelete = false

    // Read failure wraps into RequestError; aborted signal preserves abort
    shouldFailRead = true
    await expect(runUploadsCommand('/uploads', { files: port, send })).rejects.toThrow('read boom')
    const ac = new AbortController()
    ac.abort(new Error('stopped'))
    await expect(
      runUploadsCommand('/uploads', { files: port, send, signal: ac.signal }),
    ).rejects.toThrow('stopped')
  })

  it('discovers Cline v1 hooks across Windows/Unix platforms, scopes, and executability guards', async () => {
    expect(clineFileName('win32', 'PreToolUse')).toBe('PreToolUse.ps1')
    expect(clineFileName('linux', 'PreToolUse')).toBe('PreToolUse')
    expect(clineFileName('darwin', 'TaskStart')).toBe('TaskStart')
    expect(clineFileName('freebsd', 'TaskStart')).toBeUndefined()

    expect(isClineScript('win32', 'PreToolUse', 'PreToolUse.ps1', false)).toBe(true)
    expect(isClineScript('win32', 'PreToolUse', 'PreToolUse', true)).toBe(false)
    expect(isClineScript('linux', 'PreToolUse', 'PreToolUse', true)).toBe(true)
    expect(isClineScript('linux', 'PreToolUse', 'PreToolUse', false)).toBe(false)

    // Real filesystem discovery for Windows & Linux conventions
    const root = await mkdtemp(path.join(os.tmpdir(), 'muse-cline-'))
    tempDirs.push(root)
    const homeDir = path.join(root, 'home')
    const workspaceRoot = path.join(root, 'ws')
    const globalDir = path.join(homeDir, 'Documents', 'Cline', 'Hooks')
    const projectDir = path.join(workspaceRoot, '.clinerules', 'hooks')
    await mkdir(globalDir, { recursive: true })
    await mkdir(projectDir, { recursive: true })
    await writeFile(path.join(globalDir, 'TaskStart.ps1'), '# ps1', 'utf8')
    await writeFile(path.join(globalDir, 'TaskStart'), '# sh', 'utf8')
    await writeFile(path.join(projectDir, 'PreToolUse.ps1'), '# ps1', 'utf8')
    await writeFile(path.join(projectDir, 'PreToolUse'), '# sh', 'utf8')
    await writeFile(path.join(projectDir, 'UnknownHook.ps1'), '# ignored', 'utf8')
    if (process.platform !== 'win32') {
      await chmod(path.join(globalDir, 'TaskStart'), 0o755)
    }

    const winHooks = discoverClineHooks({
      platform: 'win32',
      homeDir,
      workspaceRoot,
      isExecutable: () => false,
    })
    expect(winHooks.map((h) => [h.scope, h.sourceEvent])).toEqual([
      ['user', 'TaskStart'],
      ['project', 'PreToolUse'],
    ])

    // On Linux only executable extensionless scripts are returned; throwing isExecutable is skipped
    const linuxHooks = discoverClineHooks({
      platform: 'linux',
      homeDir,
      workspaceRoot,
      isExecutable: (file) => {
        if (file.endsWith('PreToolUse')) throw new Error('EACCES')
        return file.endsWith('TaskStart')
      },
    })
    expect(linuxHooks.map((h) => [h.scope, h.sourceEvent])).toEqual([['user', 'TaskStart']])

    // Missing/throwing directory returns empty cleanly
    expect(
      discoverClineHooks({
        platform: 'linux',
        homeDir: path.join(root, 'missing'),
        workspaceRoot: path.join(root, 'missing-ws'),
      }),
    ).toEqual([])
  })

  it('closes turns once in FastTurnBoundary across off, backed-done, unmentioned-failure, mentioned, and pinned modes', () => {
    let isOff = false
    const pins = new Map<string, boolean | undefined>()
    const emitted: JudgeFastTurn[] = []
    const textsByTurn = new Map<
      string,
      {
        readonly reply: string | undefined
        readonly outputs: readonly { tool: string; output: string }[]
      }
    >([
      [
        't-done',
        {
          reply: 'All tests pass and the task is complete.',
          outputs: [{ tool: 'bash', output: 'Tests  5 passed (5)\nexit code 0' }],
        },
      ],
      [
        't-fail',
        {
          reply: 'Everything succeeded cleanly with no issues.',
          outputs: [
            { tool: 'bash', output: 'FAIL src/a.test.ts\nAssertionError: expected 1 to be 2' },
          ],
        },
      ],
      [
        't-mentioned',
        {
          reply: 'The test failed with AssertionError on src/a.test.ts.',
          outputs: [
            { tool: 'bash', output: 'FAIL src/a.test.ts\nAssertionError: expected 1 to be 2' },
          ],
        },
      ],
      ['t-off', { reply: 'Done.', outputs: [{ tool: 'bash', output: 'ok' }] }],
    ])

    const boundary = new FastTurnBoundary({
      backend: 'modelApi',
      pin: (decision) => pins.get(decision),
      isOff: () => isOff,
      read: (turnId) => textsByTurn.get(turnId) ?? { reply: undefined, outputs: [] },
      emit: (event) => {
        emitted.push(event)
      },
    })

    // Start t-done, then start t-fail (auto-closes t-done once); repeated end('t-done') is a no-op
    boundary.start('t-done')
    boundary.start('t-done')
    boundary.loop.push({ key: 'bash', failed: false, outputDigest: 'ok' })
    boundary.stuck = true
    boundary.start('t-fail')
    expect(boundary.loop).toEqual([])
    expect(boundary.stuck).toBe(false)
    boundary.end('t-done')
    expect(emitted.length).toBe(1)

    // Close t-fail -> unmentioned failure adds failureTailHint
    const tailBeforeFail = boundary.tail.length
    boundary.end('t-fail')
    expect(emitted.length).toBe(2)
    expect(boundary.tail.length).toBeGreaterThanOrEqual(tailBeforeFail)

    // Close t-mentioned with pin=true on failure.unmentioned forces pinned decision
    pins.set('failure.unmentioned', true)
    boundary.start('t-mentioned')
    boundary.end('t-mentioned')
    const pinnedEvent = emitted.at(-1)
    expect(
      pinnedEvent?.decisions.some(
        (d) => d.decision === 'failure.unmentioned' && d.reason === 'pinned',
      ),
    ).toBe(true)

    // Judge off emits nothing and resets recorder
    isOff = true
    const countBeforeOff = emitted.length
    boundary.start('t-off')
    boundary.end('t-off')
    expect(emitted.length).toBe(countBeforeOff)
  })

  it('observes backend sessions and gates releasedMessages on terminal settlement in sessionTap', async () => {
    const workspaceDir = await mkdtemp(path.join(os.tmpdir(), 'muse-tap-'))
    tempDirs.push(workspaceDir)
    const rig = modelApiRig(workspaceDir)
    const readinessCalls: (string | undefined)[] = []
    let capturedListener: ((event: AgentEvent) => void) | undefined

    const tap = observeBackend(
      {
        kind: 'museCode',
        readiness: (_isRecheck, modelHint) => {
          readinessCalls.push(modelHint)
          return Promise.resolve({ state: 'ready' })
        },
        hostFor: () => {
          const base = rig.host
          return Promise.resolve({
            info: base.info,
            onExit: base.onExit.bind(base),
            listModels: base.listModels.bind(base),
            startSession: async (opts) => {
              const session = await base.startSession(opts)
              return {
                ...session,
                onEvent: (listener: (event: AgentEvent) => void) => {
                  capturedListener = listener
                  return () => {
                    capturedListener = undefined
                  }
                },
              }
            },
            listSessions: base.listSessions.bind(base),
            readSession: base.readSession.bind(base),
            readSessionOutput: base.readSessionOutput.bind(base),
            resumeSession: base.resumeSession.bind(base),
            forkSession: base.forkSession.bind(base),
            deleteSession: base.deleteSession.bind(base),
            onSessionListEvent: base.onSessionListEvent.bind(base),
            readUsage: base.readUsage.bind(base),
            onUsageChanged: base.onUsageChanged.bind(base),
            get sessionCount() {
              return base.sessionCount
            },
            close: base.close.bind(base),
          })
        },
      },
      'meta/muse-spark',
    )

    await tap.backend.readiness(false)
    expect(readinessCalls).toEqual(['meta/muse-spark'])

    // Unknown session throws execRequestShape
    expect(() => tap.subscribe('unknown', () => undefined)).toThrow(UI_TEXT.execRequestShape)

    const host = await tap.backend.hostFor(workspaceDir)
    const session = await host.startSession({
      workspaceRoot: workspaceDir,
      modelId: 'meta/muse-spark',
      approvalMode: 'denyUnmatched',
    })
    const forwarded: AgentEvent[] = []
    const unsub = tap.subscribe(session.sessionId, (event) => {
      forwarded.push(event)
    })

    // Response 1: streaming message + reasoning completed via museCode turnCompleted
    tap.beginResponse(1)
    capturedListener?.({
      type: 'itemStarted',
      item: { itemId: 'msg-1', kind: 'agentMessage', status: 'inProgress', text: 'Hel' },
    })
    capturedListener?.({ type: 'textDelta', itemId: 'msg-1', field: 'text', delta: 'lo' })
    capturedListener?.({
      type: 'itemCompleted',
      item: { itemId: 'msg-1', kind: 'agentMessage', status: 'completed', text: 'Hello' },
    })
    capturedListener?.({
      type: 'itemCompleted',
      item: { itemId: 'r-1', kind: 'reasoning', status: 'completed', summary: ['Thought'] },
    })
    capturedListener?.({ type: 'turnCompleted', turnId: 't1', terminal: 'completed' })

    // Response 2: unsettled partial message + failed response withheld
    tap.beginResponse(2)
    capturedListener?.({
      type: 'itemStarted',
      item: { itemId: 'msg-partial', kind: 'agentMessage', status: 'inProgress', text: 'Half' },
    })
    tap.beginResponse(3)
    capturedListener?.({
      type: 'itemCompleted',
      item: { itemId: 'msg-err', kind: 'agentMessage', status: 'completed', text: 'Secret fail' },
    })
    tap.settleResponse({
      n: 3,
      terminal: 'failed',
      incompleteReason: null,
      endedWithoutTerminal: false,
      httpStatus: 500,
      transportError: 'boom',
      usage: 'missing',
      settlement: 'full-reservation',
    })

    expect(forwarded.length).toBeGreaterThanOrEqual(6)
    const releasedStrict = tap.releasedMessages(false)
    expect(releasedStrict.find((m) => m.itemId === 'msg-1')).toEqual({
      itemId: 'msg-1',
      kind: 'agentMessage',
      text: 'Hello',
      complete: true,
    })
    expect(releasedStrict.find((m) => m.itemId === 'r-1')?.text).toBe('Thought')
    expect(releasedStrict.find((m) => m.itemId === 'msg-partial')).toBeUndefined()
    expect(releasedStrict.find((m) => m.itemId === 'msg-err')?.text).toBe(
      UI_TEXT.execMessageWithheld,
    )

    const releasedPartial = tap.releasedMessages(true)
    expect(releasedPartial.find((m) => m.itemId === 'msg-partial')?.text).toBe('Half')
    unsub()
    await host.close()
  })
})
