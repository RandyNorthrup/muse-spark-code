import { describe, expect, it } from 'vitest'
import { recorderHelper, type RecorderProcess } from '../../src/core/voice/recorderHelper'
import {
  createUploadedFilesBinding,
  runDeleteUploadedFilesCommand,
  type UploadedFilesStamp,
} from '../../src/host/backend/uploadedFilesBinding'
import type { UploadedFilesLedger } from '../../src/core/media/uploadedFiles'
import { DICTATION_HELPER_COMMANDS } from '../../src/shared/dictationConstants'
import { MEDIA_PROVIDER_POOL_BYTES, UI_TEXT } from '../../src/shared/constants'
import type { UploadedFilesReport } from '../../src/shared/media'

function makeRecorderController() {
  let startedCb: (() => void) | undefined
  let dataCb: ((chunk: Uint8Array) => void) | undefined
  let stderrCb: ((chunk: string) => void) | undefined
  let exitCb: ((desc: string) => void) | undefined
  let errorCb: ((desc: string) => void) | undefined
  let kills = 0
  const processHandle: RecorderProcess = {
    onStarted: (cb) => {
      startedCb = cb
    },
    onData: (cb) => {
      dataCb = cb
    },
    onStderr: (cb) => {
      stderrCb = cb
    },
    onExit: (cb) => {
      exitCb = cb
    },
    onError: (cb) => {
      errorCb = cb
    },
    kill: () => {
      kills += 1
    },
  }
  return {
    processHandle,
    getKills: () => kills,
    emitStarted: () => startedCb?.(),
    emitData: (bytes: Uint8Array) => dataCb?.(bytes),
    emitStderr: (text: string) => stderrCb?.(text),
    emitExit: (desc: string) => exitCb?.(desc),
    emitError: (desc: string) => errorCb?.(desc),
  }
}

function sampleReport(isReadOnly: boolean): UploadedFilesReport {
  return {
    provider: 'meta',
    isReadOnly,
    poolBytes: MEDIA_PROVIDER_POOL_BYTES,
    usedBytes: 2048,
    files: [
      {
        fileId: 'file-1',
        name: 'clip.mp4',
        bytes: 2048,
        expiresAt: 1_700_100_000,
        ours: true,
        sessions: ['sess-1'],
      },
      {
        fileId: 'file-2',
        name: 'shared.pdf',
        bytes: 1024,
        ours: false,
        sessions: [],
      },
    ],
  }
}

describe('recorderHelper and uploadedFilesBinding real-code workflows', () => {
  it('speaks the helper line protocol over RecorderProcess, handles refused stops, stderr tails, start errors, and quit', async () => {
    const lines: unknown[] = []
    const exits: string[] = []
    let shouldThrowStart = false
    const controllers: ReturnType<typeof makeRecorderController>[] = []

    const helper = recorderHelper('arecord', () => {
      if (shouldThrowStart) throw new Error('no audio device')
      const ctrl = makeRecorderController()
      controllers.push(ctrl)
      return ctrl.processHandle
    })
    helper.stdout.on('data', (chunk) => {
      const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8')
      lines.push(JSON.parse(text.trim()))
    })
    helper.onExit((desc) => {
      exits.push(desc)
    })

    // Microtask emits ready frame.
    await Promise.resolve()
    expect(lines[0]).toEqual({ type: 'ready', language: 'pcm_s16le', recognizer: 'arecord' })

    // 1. Start failure emits error without exiting helper.
    shouldThrowStart = true
    helper.send(DICTATION_HELPER_COMMANDS.start)
    expect(lines.at(-1)).toEqual({ type: 'error', reason: 'arecord: no audio device' })
    expect(exits).toEqual([])
    shouldThrowStart = false

    // 2. Normal recording -> listening, audio base64, stop -> refused kill error keeps ownership until real exit -> stopped.
    helper.send(DICTATION_HELPER_COMMANDS.start)
    const c1 = controllers[0]
    expect(c1).toBeDefined()
    if (c1 === undefined) return
    c1.emitStarted()
    c1.emitData(new Uint8Array([1, 2, 3]))
    c1.emitStderr('alsa warning\nactual cause')
    helper.send(DICTATION_HELPER_COMMANDS.stop)
    expect(c1.getKills()).toBe(1)
    c1.emitError('EPERM')
    expect(lines.at(-1)).toEqual({ type: 'error', reason: 'arecord did not stop (EPERM)' })
    // Second start while c1 is still alive is ignored.
    helper.send(DICTATION_HELPER_COMMANDS.start)
    expect(controllers).toHaveLength(1)
    c1.emitExit('signal SIGTERM')
    expect(lines.at(-1)).toEqual({ type: 'stopped' })

    // 3. Unexpected crash reports stderr tail and exits helper once.
    helper.send(DICTATION_HELPER_COMMANDS.start)
    const c2 = controllers[1]
    expect(c2).toBeDefined()
    if (c2 === undefined) return
    c2.emitStderr('line1\ndevice unplugged')
    c2.emitExit('exit code 1')
    expect(lines.at(-1)).toEqual({
      type: 'error',
      reason: 'arecord ended (exit code 1): device unplugged',
    })
    expect(exits).toEqual(['exit code 1'])

    // 4. Quit while idle exits immediately; quit while recording waits for real exit.
    const idleExits: string[] = []
    const idleHelper = recorderHelper('parec', () => makeRecorderController().processHandle)
    idleHelper.onExit((desc) => {
      idleExits.push(desc)
    })
    idleHelper.send(DICTATION_HELPER_COMMANDS.quit)
    expect(idleExits).toEqual(['quit'])

    const liveExits: string[] = []
    let liveCtrl: ReturnType<typeof makeRecorderController> | undefined
    const liveHelper = recorderHelper('parec', () => {
      liveCtrl = makeRecorderController()
      return liveCtrl.processHandle
    })
    liveHelper.onExit((desc) => {
      liveExits.push(desc)
    })
    liveHelper.send(DICTATION_HELPER_COMMANDS.start)
    liveHelper.kill()
    expect(liveCtrl?.getKills()).toBe(1)
    expect(liveExits).toEqual([])
    liveCtrl?.emitExit('signal SIGTERM')
    expect(liveExits).toEqual(['signal SIGTERM'])
  })

  it('stamps account reads monotonically, retains last ledger on sign-out, and runs Delete Uploaded Files command safely', async () => {
    let accountId: string | undefined = 'acct-1'
    const posted: UploadedFilesStamp[] = []
    const deleted: string[] = []
    const foreignQuestions: string[] = []
    let shouldFailDelete = false

    const makeLedger = (isReadOnly: boolean): UploadedFilesLedger => ({
      accountReport: () => Promise.resolve(sampleReport(isReadOnly)),
      deleteFile: async (fileId, confirmForeign) => {
        if (fileId === 'file-2') {
          const isConfirmed = await confirmForeign('shared.pdf')
          if (!isConfirmed) return
        }
        if (shouldFailDelete) throw new Error('provider 500')
        deleted.push(fileId)
      },
      deleteAllOurs: () => Promise.resolve(),
      consumeDeleteNotice: () => Promise.resolve(undefined),
    })

    const binding = createUploadedFilesBinding({
      getAccountId: () => Promise.resolve(accountId),
      uploads: () => Promise.resolve(makeLedger(false)),
      openLastUploads: () => Promise.resolve(makeLedger(true)),
      post: (stamped) => {
        posted.push(stamped)
      },
      confirmForeign: (q) => {
        foreignQuestions.push(q)
        return Promise.resolve(true)
      },
    })

    // 1. Stamped reads advance generation monotonically and post validates + attaches stamp.
    const s1 = await binding.port.readStamped()
    expect(s1.accountId).toBe('acct-1')
    expect(s1.generation).toBe(1)
    binding.port.post(s1.report, { accountId: s1.accountId, generation: s1.generation })
    expect(posted).toHaveLength(1)
    expect(posted[0]?.generation).toBe(1)

    // Removing account falls back to openLastUploads read-only report.
    accountId = undefined
    const s2 = await binding.port.readStamped()
    expect(s2.accountId).toBeUndefined()
    expect(s2.generation).toBe(2)
    expect(s2.report.isReadOnly).toBe(true)

    // 2. runDeleteUploadedFilesCommand covers list failure, empty report, dismissed pick, delete success & failure, abort.
    const informs: string[] = []
    const fails: string[] = []
    const runDelete = (overrides: Partial<Parameters<typeof runDeleteUploadedFilesCommand>[0]>) =>
      runDeleteUploadedFilesCommand({
        list: binding.list,
        remove: binding.remove,
        confirmForeign: () => Promise.resolve(true),
        dialogs: {
          pick: () => Promise.resolve(undefined),
          inform: (m) => {
            informs.push(m)
          },
          fail: (m) => {
            fails.push(m)
          },
        },
        ...overrides,
      })

    await runDelete({ list: () => Promise.reject(new Error('disk offline')) })
    expect(fails[0]).toContain(UI_TEXT.usageUnavailable)

    await runDelete({
      list: () =>
        Promise.resolve({
          provider: 'meta',
          isReadOnly: false,
          poolBytes: MEDIA_PROVIDER_POOL_BYTES,
          usedBytes: 0,
          files: [],
        }),
    })
    expect(informs).toEqual([UI_TEXT.media.filesEmpty])

    // Dismissed picker deletes nothing.
    accountId = 'acct-1'
    await runDelete({})
    expect(deleted).toEqual([])

    // Deleting chosen files asks foreign confirmation for unowned file-2 and reports failures cleanly.
    await runDelete({
      confirmForeign: (q) => {
        foreignQuestions.push(q)
        return Promise.resolve(true)
      },
      dialogs: {
        pick: (items) => Promise.resolve(items.map((i) => i.fileId)),
        inform: (m) => {
          informs.push(m)
        },
        fail: (m) => {
          fails.push(m)
        },
      },
    })
    expect(deleted).toEqual(['file-1', 'file-2'])
    expect(foreignQuestions).toHaveLength(1)

    shouldFailDelete = true
    await runDelete({
      dialogs: {
        pick: () => Promise.resolve(['file-1']),
        inform: (m) => {
          informs.push(m)
        },
        fail: (m) => {
          fails.push(m)
        },
      },
    })
    expect(fails.at(-1)).toContain('clip.mp4')

    const aborted = new AbortController()
    aborted.abort()
    await expect(runDelete({ signal: aborted.signal })).rejects.toThrow()
  })
})
