import { EventEmitter } from 'node:events'
import { realpathSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterEach, describe, expect, it } from 'vitest'
import { spawnHelper, startRecorder, type HelperProcess } from '../../src/host/voice/voiceProcesses'
import { createDictationSetup, createMuseVoiceSetup } from '../../src/host/voice/dictationHost'
import { LINUX_DICTATION } from '../../src/shared/linuxDictationConstants'
import { UI_TEXT } from '../../src/shared/constants'

const voiceTempDirs: string[] = []

afterEach(async () => {
  while (voiceTempDirs.length > 0) {
    const dir = voiceTempDirs.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
    }
  }
})

function silentLogger(infos: string[], warns: string[]) {
  return {
    trace: () => {
      // Sink.
    },
    info: (m: string) => {
      infos.push(m)
    },
    warn: (m: string) => {
      warns.push(m)
    },
    error: () => {
      // Sink.
    },
  }
}

class TestHelperProcess extends EventEmitter implements HelperProcess {
  private readonly stopFailListeners: ((description: string) => void)[] = []
  readonly stdin = new PassThrough()
  readonly stdout = new PassThrough()
  readonly stderr = new PassThrough()
  readonly written: string[] = []
  killedCount = 0

  constructor() {
    super()
    this.stdin.on('data', (chunk: Buffer) => {
      this.written.push(chunk.toString('utf8'))
    })
  }

  kill(): void {
    this.killedCount += 1
  }

  onStopFailed(listener: (description: string) => void): void {
    this.stopFailListeners.push(listener)
  }

  emitStopFailed(msg: string): void {
    for (const listener of this.stopFailListeners) listener(msg)
  }
}

function makeFakeHelperProcess() {
  const proc = new TestHelperProcess()
  return {
    proc,
    emitter: proc,
    written: proc.written,
    getKilled: () => proc.killedCount,
    emitStopFailed: (msg: string) => {
      proc.emitStopFailed(msg)
    },
  }
}

describe('voiceProcesses and dictationHost real-code workflows', () => {
  it('wraps HelperProcess stdin/exit/EPIPE/kill semantics and runs a real Node recorder subprocess via startRecorder', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-voice-proc-'))
    voiceTempDirs.push(dir)

    // 1. spawnHelper with injected HelperProcess covers send, stdin error -> kill + annotated exit, and duplicate exit dedup.
    const fake = makeFakeHelperProcess()
    const exits: string[] = []
    const stopFails: string[] = []
    const helper = spawnHelper({ command: process.execPath, args: ['-v'] }, () => fake.proc)
    helper.onExit((desc) => {
      exits.push(desc)
    })
    helper.onStopFailed?.((desc) => {
      stopFails.push(desc)
    })
    helper.send('start')
    expect(fake.written.join('')).toBe('start\n')
    fake.emitStopFailed('mic busy')
    expect(stopFails).toEqual(['mic busy'])

    // Stdin error records failure, kills child, stops further writes, and annotates the exit string.
    fake.proc.stdin.emit('error', new Error('EPIPE'))
    expect(fake.getKilled()).toBe(1)
    helper.send('ignored-after-error')
    expect(fake.written.join('')).toBe('start\n')
    fake.emitter.emit('exit', 1, null)
    fake.emitter.emit('exit', 0, null) // deduped
    expect(exits).toEqual(['exit code 1 (stdin: EPIPE)'])
    helper.kill()
    expect(fake.getKilled()).toBe(2)

    // 2. spawnHelper error + signal exit formatting.
    const fake2 = makeFakeHelperProcess()
    const exits2: string[] = []
    const helper2 = spawnHelper({ command: 'missing', args: [] }, () => fake2.proc)
    helper2.onExit((d) => {
      exits2.push(d)
    })
    fake2.emitter.emit('error', new Error('ENOENT'))
    expect(exits2).toEqual(['could not start: ENOENT'])

    const fake3 = makeFakeHelperProcess()
    const exits3: string[] = []
    const helper3 = spawnHelper({ command: 'x', args: [] }, () => fake3.proc)
    helper3.onExit((d) => {
      exits3.push(d)
    })
    fake3.emitter.emit('exit', null, 'SIGTERM')
    expect(exits3).toEqual(['signal SIGTERM'])

    // 3. startRecorder executes a real Node subprocess that emits stdout + stderr and exits 0.
    const stdoutChunks: Uint8Array[] = []
    const stderrTexts: string[] = []
    let didStart = false
    let recorderExit: string | undefined
    const recorderDone = new Promise<void>((resolve) => {
      const rec = startRecorder(
        process.execPath,
        ['-e', 'process.stdout.write("PCM"); process.stderr.write("rec-warn");'],
        { workspaceRoot: dir, realpath: realpathSync },
      )
      rec.onStarted(() => {
        didStart = true
      })
      rec.onData((chunk) => {
        stdoutChunks.push(chunk)
      })
      rec.onStderr((text) => {
        stderrTexts.push(text)
      })
      rec.onExit((desc) => {
        recorderExit = desc
        resolve()
      })
    })
    await recorderDone
    expect(didStart).toBe(true)
    expect(Buffer.concat(stdoutChunks).toString('utf8')).toBe('PCM')
    expect(stderrTexts.join('')).toContain('rec-warn')
    expect(recorderExit).toBe('exit code 0')
  })

  it('builds createDictationSetup (Linux disable/removal & native availability) and createMuseVoiceSetup network refusals', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-dictation-host-'))
    voiceTempDirs.push(dir)
    const infos: string[] = []
    const warns: string[] = []
    const errors: string[] = []
    const log = silentLogger(infos, warns)
    const isLinuxEnabled = false
    let configListener: (() => void) | undefined
    const removedDirs: string[] = []
    let shouldFailRemove = false

    const dummyVoice = () => ({
      createDictation: () => ({
        start: () => Promise.resolve(),
        stop: () => Promise.resolve(),
        dispose: () => {
          // Sink.
        },
      }),
      createMuseVoice: () => ({
        start: () => Promise.resolve(),
        stop: () => Promise.resolve(),
        dispose: () => {
          // Sink.
        },
      }),
    })
    const dummyLinuxVoice = () => ({
      createLinuxDictation: () => ({
        start: () => Promise.resolve(),
        stop: () => Promise.resolve(),
        dispose: () => {
          // Sink.
        },
      }),
      removeLinuxDictationModel: async (target: string) => {
        await Promise.resolve()
        if (shouldFailRemove) throw new Error('busy lock')
        removedDirs.push(target)
      },
    })

    const makeCaps = (isEnabled: () => boolean, remoteName?: string) => ({
      remoteName,
      appName: 'Visual Studio Code',
      isLinuxModelEnabled: isEnabled,
      registerConfigListener: (listener: () => void) => {
        configListener = listener
        return {
          dispose: () => {
            // Sink.
          },
        }
      },
      showError: (msg: string) => {
        errors.push(msg)
      },
      askDownloadConsent: () => Promise.resolve(true),
    })
    const linuxStorage = {
      storageRoot: dir,
      register: () => {
        // Sink.
      },
    }

    // 1. Linux disabled without existing model folder reports removed cleanly.
    const setupRemoved = createDictationSetup(
      { platform: 'linux', systemRoot: undefined, helperDir: dir },
      log,
      dummyVoice,
      dummyLinuxVoice,
      linuxStorage,
      makeCaps(() => isLinuxEnabled),
    )
    expect(setupRemoved.isAvailable).toBe(false)
    if (!setupRemoved.isAvailable) expect(setupRemoved.reason).toBe(UI_TEXT.linuxDictationRemoved)

    // 2. Linux disabled WITH existing model folder reports removal pending and triggers remove + error handling.
    const modelDir = path.join(dir, LINUX_DICTATION.directory)
    await mkdir(modelDir, { recursive: true })
    await writeFile(path.join(modelDir, 'dummy'), 'x', 'utf8')
    shouldFailRemove = true
    const setupPending = createDictationSetup(
      { platform: 'linux', systemRoot: undefined, helperDir: dir },
      log,
      dummyVoice,
      dummyLinuxVoice,
      linuxStorage,
      makeCaps(() => false),
    )
    expect(setupPending.isAvailable).toBe(false)
    if (!setupPending.isAvailable) {
      expect(setupPending.reason).toBe(UI_TEXT.linuxDictationRemovalPending)
    }
    await new Promise((resolve) => setTimeout(resolve, 15))
    expect(errors.some((e) => e.includes('busy lock'))).toBe(true)

    // Trigger config listener with removal succeeding.
    shouldFailRemove = false
    configListener?.()
    await new Promise((resolve) => setTimeout(resolve, 15))
    expect(removedDirs).toEqual([modelDir])

    // 3. Remote window reports unavailable dictation helper cleanly.
    const remoteSetup = createDictationSetup(
      { platform: 'win32', systemRoot: 'C:\\Windows', helperDir: dir },
      log,
      dummyVoice,
      dummyLinuxVoice,
      undefined,
      makeCaps(() => true, 'ssh-remote'),
    )
    expect(remoteSetup.isAvailable).toBe(false)

    // 4. createMuseVoiceSetup refuses proxy when http.proxy is configured and proxySupport is off.
    const voiceDeps = {
      apiKey: () => Promise.resolve('test-key'),
      onSeconds: () => {
        // Sink.
      },
      reserveDaily: () => Promise.resolve(undefined),
      log,
      voice: dummyVoice,
    }
    const proxyRefused = createMuseVoiceSetup(
      {
        platform: 'win32',
        systemRoot: 'C:\\Windows',
        helperDir: dir,
        workspaceRoot: dir,
        realpath: realpathSync,
      },
      voiceDeps,
      { remoteName: undefined, appName: 'Visual Studio Code' },
      { isProxySet: true, support: { proxySupport: 'off', isWebSocketSupportOn: false } },
    )
    expect(proxyRefused.isAvailable).toBe(false)
    if (!proxyRefused.isAvailable) {
      expect(proxyRefused.reason.length).toBeGreaterThan(0)
    }
  })
})
