import { Buffer } from 'node:buffer'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { TurnPart } from '../../src/core/agent/agentBackend'
import { ModelApiClient } from '../../src/core/backends/modelapi/client'
import { createProductionAudio } from '../../src/core/voice/productionAudio'
import type { AudioSource } from '../../src/core/voice/transcribeBatch'
import type { WorktreeRecord } from '../../src/core/worktreeConversations'
import { createToolIo } from '../../src/host/backend/toolIo'
import {
  WindowHold,
  WorktreeRegistry,
  type RegistryMemento,
} from '../../src/host/git/worktreeRegistry'
import { ideImageTools } from '../../src/host/ide/imageTools'
import { companionPcm, companionWav } from '../../src/shared/companionWav'
import {
  MODEL_API_BASE_URL,
  MODEL_TEXT,
  MUSE_VOICE_SAMPLE_RATE,
  PNG_SIGNATURE,
  UI_TEXT,
} from '../../src/shared/constants'
import { collectingLogger } from './helpers/collectingLogger'

const CAPTURED_VIDEO_MODEL = 'muse-spark-1.3-contributor'
const tempDirs: string[] = []

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

describe('productionAudio, WorktreeRegistry/WindowHold, and ideImageTools real-code workflows', () => {
  it('runs createProductionAudio across no-audio, missing-converter refusals, video fallback, and WAV transcription', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-prodaudio-'))
    tempDirs.push(dir)
    const wavBytes = companionWav(
      companionPcm([new Float32Array(MUSE_VOICE_SAMPLE_RATE)], MUSE_VOICE_SAMPLE_RATE),
    )
    const wavFile = path.join(dir, 'clip.wav')
    await writeFile(wavFile, wavBytes)

    const plainPart: TurnPart = { type: 'text', text: 'hello' }
    const mp3Part: TurnPart = { type: 'text', text: '[mp3]' }
    const videoPart: TurnPart = { type: 'text', text: '[video]' }
    const wavPart: TurnPart = { type: 'text', text: '[wav]' }

    const mp3Source: AudioSource = {
      name: 'note.mp3',
      pathToken: 'tok-mp3',
      info: { kind: 'audio', mediaType: 'audio/mpeg', sizeBytes: 1024, durationSeconds: 8 },
    }
    const videoSource: AudioSource = {
      name: 'clip.mp4',
      pathToken: 'tok-vid',
      info: {
        kind: 'video',
        mediaType: 'video/mp4',
        sizeBytes: 2048,
        durationSeconds: 8,
        hasSoundtrack: true,
      },
    }
    const wavSource: AudioSource = {
      name: 'clip.wav',
      pathToken: 'tok-wav',
      info: {
        kind: 'audio',
        mediaType: 'audio/wav',
        sizeBytes: wavBytes.byteLength,
        durationSeconds: 1,
      },
    }

    let isVoiceOn = true
    let converterPath: string | undefined
    let isLocateOk = false
    let shouldFlipVoiceOff = false
    const noted: number[] = []

    const prepare = createProductionAudio({
      attached: {
        audio: (part) => {
          if (part === mp3Part) return mp3Source
          if (part === videoPart) return videoSource
          if (part === wavPart) return wavSource
          return undefined
        },
        read: async function* () {
          await Promise.resolve()
          yield wavBytes
        },
      },
      postTranscription: ({ dispatch }) => {
        dispatch()
        return Promise.resolve(
          Response.json({ transcript: 'Heard clearly', audioDurationMs: 1000 }),
        )
      },
      converterPath: () => converterPath,
      locateConverter: () =>
        isLocateOk
          ? Promise.resolve({ ok: true, converter: { kind: 'ffmpeg', command: '/usr/bin/ffmpeg' } })
          : Promise.resolve({ ok: false, reason: 'ffmpeg not installed' }),
      isPaidFeatureOn: (feature) => feature === 'voice' && isVoiceOn,
      allowsPaidUse: () => {
        if (shouldFlipVoiceOff) isVoiceOn = false
        return Promise.resolve(true)
      },
      notePaidUse: (_feature, seconds) => {
        noted.push(seconds)
      },
      reservePaidExtra: (costUsd) =>
        Promise.resolve({
          reservedUsd: costUsd,
          check: () => undefined,
          settle: () => Promise.resolve(),
        }),
      session: undefined,
    })

    const ac = new AbortController()
    expect(
      await prepare({
        sessionId: 's1',
        turnId: 't1',
        modelId: CAPTURED_VIDEO_MODEL,
        parts: [plainPart],
        signal: ac.signal,
      }),
    ).toBeUndefined()

    await expect(
      prepare({
        sessionId: 's1',
        turnId: 't2',
        modelId: CAPTURED_VIDEO_MODEL,
        parts: [mp3Part],
        signal: ac.signal,
      }),
    ).rejects.toThrow('ffmpeg not installed')

    expect(
      await prepare({
        sessionId: 's1',
        turnId: 't3',
        modelId: CAPTURED_VIDEO_MODEL,
        parts: [videoPart],
        signal: ac.signal,
      }),
    ).toBeUndefined()

    converterPath = '/custom/ffmpeg'
    await expect(
      prepare({
        sessionId: 's1',
        turnId: 't4',
        modelId: CAPTURED_VIDEO_MODEL,
        parts: [videoPart],
        signal: ac.signal,
      }),
    ).rejects.toThrow('ffmpeg not installed')
    converterPath = undefined

    isLocateOk = true
    const transcribed = await prepare({
      sessionId: 's1',
      turnId: 't5',
      modelId: CAPTURED_VIDEO_MODEL,
      parts: [wavPart],
      signal: ac.signal,
    })
    expect(transcribed?.parts.length).toBe(1)
    expect(noted).toEqual([1])

    shouldFlipVoiceOff = true
    await expect(
      prepare({
        sessionId: 's1',
        turnId: 't6',
        modelId: CAPTURED_VIDEO_MODEL,
        parts: [wavPart],
        signal: ac.signal,
      }),
    ).rejects.toThrow(UI_TEXT.museVoiceRefused)
  })

  it('persists, completes, rolls back, and filters WorktreeRegistry records and WindowHold state', async () => {
    const store = new Map<string, unknown>()
    let shouldFailNextWrite = false
    const memento: RegistryMemento = {
      get: (key) => store.get(key),
      update: (key, value) => {
        if (shouldFailNextWrite) {
          shouldFailNextWrite = false
          return Promise.reject(new Error('memento failed'))
        }
        store.set(key, value)
        return Promise.resolve()
      },
    }
    const existingFolders = new Set<string>(['/work/pr-1'])
    const registry = new WorktreeRegistry(memento, 'linux', (folder) => existingFolders.has(folder))

    const rec1: WorktreeRecord = {
      folder: '/work/pr-1',
      repositoryRoot: '/repo',
      createdAt: 100,
      isHeld: true,
      isCheckoutPending: true,
    }
    const rec2: WorktreeRecord = {
      folder: '/work/pr-gone',
      repositoryRoot: '/repo',
      createdAt: 200,
      isHeld: false,
    }

    expect(await registry.put(rec1)).toBeUndefined()
    expect(await registry.put(rec2)).toBeUndefined()
    expect(registry.records().map((r) => r.folder)).toEqual(['/work/pr-1'])
    expect(registry.recordFor('/work/pr-1')?.isCheckoutPending).toBe(true)

    await registry.complete('/work/pr-1', 999)
    expect(registry.recordFor('/work/pr-1')?.isCheckoutPending).toBe(true)
    await registry.complete('/work/pr-1', 100)
    expect(registry.recordFor('/work/pr-1')?.isCheckoutPending).toBeUndefined()

    shouldFailNextWrite = true
    await expect(registry.put({ ...rec1, createdAt: 300 })).rejects.toThrow('memento failed')
    const replaced = await registry.put({ ...rec1, createdAt: 300 })
    expect(replaced?.createdAt).toBe(100)

    await registry.remove('/work/pr-1', 999, replaced)
    expect(registry.recordFor('/work/pr-1')?.createdAt).toBe(300)
    await registry.remove('/work/pr-1', 300, replaced)
    expect(registry.recordFor('/work/pr-1')?.createdAt).toBe(100)
    await registry.remove('/work/pr-1')
    expect(registry.recordFor('/work/pr-1')).toBeUndefined()

    const hold = new WindowHold({ folder: '/work/pr-1', pullRequest: undefined })
    expect(hold.isHeld).toBe(true)
    expect(hold.current).toEqual({ folder: '/work/pr-1', pullRequest: undefined })
    expect(hold.allowsProjectConfiguration(true)).toBe(false)
    expect(hold.allowsProjectConfiguration(false)).toBe(false)
    hold.release()
    expect(hold.isHeld).toBe(false)
    expect(hold.allowsProjectConfiguration(true)).toBe(true)
    expect(hold.allowsProjectConfiguration(false)).toBe(false)
  })

  it('enforces ideImageTools offering, key-generation pins, confirmation, and real ModelApiClient PNG writes', async () => {
    const workspaceDir = await mkdtemp(path.join(os.tmpdir(), 'muse-imgtools-'))
    tempDirs.push(workspaceDir)
    const log = collectingLogger([])
    const io = createToolIo({
      workspaceRoot: workspaceDir,
      platform: process.platform,
      listFiles: () => Promise.resolve([]),
      systemRoot: process.env['SystemRoot'],
      env: () => process.env,
      searchWorkerPath: path.join(workspaceDir, 'unused.js'),
      log: () => undefined,
      unsavedFiles: () => [],
    })

    let isOffered = false
    let keyGen = 1
    let isConfirmed = true
    let shouldBumpGenOnConfirm = false
    let billedCount = 0
    const pngBase64 = Buffer.from([...PNG_SIGNATURE, 0, 0, 0, 0]).toString('base64')
    const client = new ModelApiClient({
      fetch: () => Promise.resolve(Response.json({ data: [{ b64_json: pngBase64 }] })),
      baseUrl: MODEL_API_BASE_URL,
      apiKey: () => Promise.resolve('test-key-value'),
      now: Date.now,
      random: () => 0,
      log,
    })

    const deps = {
      isOffered: () => isOffered,
      keyGeneration: () => keyGen,
      workspace: { workspaceRoot: workspaceDir, io, platform: process.platform },
      client: () => client,
      confirm: () => {
        if (shouldBumpGenOnConfirm) keyGen += 1
        return Promise.resolve(isConfirmed)
      },
      onBilled: () => {
        billedCount += 1
      },
      log,
    }

    expect(ideImageTools({ ...deps, workspace: undefined })).toEqual([])
    expect(ideImageTools(deps)).toEqual([])

    isOffered = true
    const tools = ideImageTools(deps)
    expect(tools.length).toBe(2)
    const [genTool] = tools
    if (genTool === undefined) throw new Error('expected generate_image tool')
    const ac = new AbortController()

    await expect(genTool.call({ prompt: '', path: 'out.png' }, ac.signal)).rejects.toThrow()

    isConfirmed = false
    await expect(genTool.call({ prompt: 'a cat', path: 'out.png' }, ac.signal)).rejects.toThrow(
      MODEL_TEXT.imageDeclined,
    )

    isConfirmed = true
    shouldBumpGenOnConfirm = true
    await expect(genTool.call({ prompt: 'a cat', path: 'out.png' }, ac.signal)).rejects.toThrow(
      MODEL_TEXT.imageAccountChanged,
    )
    shouldBumpGenOnConfirm = false

    const result = await genTool.call({ prompt: 'a cat', path: 'out.png' }, ac.signal)
    expect(result).toContain('out.png')
    expect(billedCount).toBe(1)
  })
})
