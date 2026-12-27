import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createToolIo } from '../../src/host/backend/toolIo'
import { canonicalPath } from '../../src/host/canonicalPath'
import { CheckpointStore } from '../../src/host/checkpoints/checkpointStore'
import {
  deleteRefs,
  listRecords,
  listUnits,
  readUnit,
  recordRef,
  sessionKey,
  unitRef,
} from '../../src/host/checkpoints/recordRefs'
import {
  gitPathMax,
  indexFileInstance,
  isInShadowRepository,
  isWithinFolder,
  readOptionalText,
  ShadowGit,
  ShadowPathTooLongError,
  ShadowStorageInWorkspaceError,
  withoutGitVariables,
} from '../../src/host/checkpoints/shadowGit'
import { WriteJournal } from '../../src/host/checkpoints/writeJournal'
import {
  blobsOf,
  createTurnRecording,
  innermostFolders,
} from '../../src/host/checkpoints/writeRecorder'
import { processGitProcess } from '../../src/host/git'
import type { Logger } from '../../src/host/logger'
import { bytesFingerprint } from '../../src/core/verify/fingerprint'
import type { Owner } from '../../src/core/checkpoints/toolWrites'
import { createFileExclusively } from '../../src/host/fsAtomic'

const tempFolders: string[] = []

afterEach(async () => {
  while (tempFolders.length > 0) {
    const dir = tempFolders.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
    }
  }
})

const noop = () => {
  // Test sink.
}

function silentLogger(): Logger {
  return { trace: noop, info: noop, warn: noop, error: noop }
}

async function createCheckpointFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'muse-ckpt-wf-'))
  tempFolders.push(root)
  const workspaceRoot = path.join(root, 'workspace')
  const storageRoot = path.join(root, 'storage')
  const storageDir = path.join(storageRoot, 'ns1')
  await mkdir(workspaceRoot, { recursive: true })
  await mkdir(storageDir, { recursive: true })
  const canonicalWorkspace = await canonicalPath(workspaceRoot)
  const canonicalStorage = await canonicalPath(storageDir)
  const canonicalStorageRoot = await canonicalPath(storageRoot)

  const instance = `inst-${randomUUID().slice(0, 8)}`
  let clock = 1_760_000_000_000
  let seq = 0
  let unsaved: string[] = []
  const git = processGitProcess()
  const log = silentLogger()

  const recording = createTurnRecording({
    storageDir: canonicalStorage,
    instance,
    platform: process.platform,
  })

  const store = new CheckpointStore({
    workspaceRoot: canonicalWorkspace,
    storageDir: canonicalStorage,
    storageRoot: canonicalStorageRoot,
    platform: process.platform,
    git,
    env: process.env,
    retentionDays: () => 30,
    now: () => {
      clock += 100
      return clock
    },
    newId: () => `id-${String(++seq)}`,
    pid: process.pid,
    isProcessAlive: (pid) => pid === process.pid,
    instance,
    journal: recording.journal,
    lanes: recording.lanes,
    log,
  })

  const baseIo = createToolIo({
    platform: process.platform,
    listFiles: () => Promise.resolve([]),
    systemRoot: process.env['SystemRoot'],
    env: () => process.env,
    searchWorkerPath: path.join(root, 'unused-search.js'),
    log: () => {
      // Test sink.
    },
    unsavedFiles: () => unsaved,
    workspaceRoot: canonicalWorkspace,
  })

  const recorder = recording.recorder({
    io: baseIo,
    workspaceRoot: canonicalWorkspace,
    canonicalPath,
    newId: () => `write-${String(++seq)}`,
    log,
    memory: () => ({
      writeFile: () => Promise.resolve(),
      createFile: () => Promise.resolve(),
    }),
  })

  return {
    root,
    workspaceRoot: canonicalWorkspace,
    storageDir: canonicalStorage,
    storageRoot: canonicalStorageRoot,
    instance,
    git,
    store,
    recording,
    recorder,
    setUnsaved: (paths: string[]) => {
      unsaved = paths
    },
  }
}

describe('CheckpointStore, ShadowGit, WriteRecorder, WriteJournal, and recordRefs real-code workflow', () => {
  it('records turn writes, restores files, refuses modified/unsaved/running paths, and redoes cleanly', async () => {
    const fx = await createCheckpointFixture()
    try {
      const alphaPath = path.join(fx.workspaceRoot, 'src', 'alpha.ts')
      const createdPath = path.join(fx.workspaceRoot, 'nested', 'deep', 'beta.ts')
      const reservedPath = path.join(fx.workspaceRoot, 'gamma.bin')
      const exclusivePath = path.join(fx.workspaceRoot, 'notes', 'delta.md')
      await mkdir(path.dirname(alphaPath), { recursive: true })
      await writeFile(alphaPath, 'export const alpha = 1\n', 'utf8')

      const owner1: Owner = {
        instance: fx.instance,
        sessionId: 'sess-alpha',
        unitKind: 'turn',
        unitId: 'turn-1',
      }
      expect(fx.store.instance).toBe(fx.instance)
      expect(fx.store.isStoragePath(path.join(fx.storageDir, 'shadow.git', 'config'))).toBe(true)
      expect(fx.store.storagePathProblem(path.join(fx.storageRoot, 'other', 'x'))).toBe('storage')
      expect(fx.store.storagePathProblem(alphaPath)).toBeUndefined()

      const started1 = await fx.store.startUnit(owner1)
      expect(started1.sequence).toBe(1)

      const turn1 = fx.recorder.start(owner1)
      await turn1.io.writeFile(alphaPath, 'export const alpha = 2\n', alphaPath)
      const beforeFp = bytesFingerprint(Buffer.from('export const alpha = 2\n', 'utf8'))
      if (beforeFp === undefined) throw new Error('expected bytesFingerprint')
      expect(
        await turn1.io.writeFileIfUnchanged(alphaPath, beforeFp, 'export const alpha = 3\n', {
          expectedCanonicalPath: alphaPath,
          unsavedAt: [],
        }),
      ).toBe('written')
      expect(
        await turn1.io.writeFileIfUnchanged(alphaPath, 'wrong-fp', 'ignored\n', {
          expectedCanonicalPath: alphaPath,
          unsavedAt: [],
        }),
      ).toBe('changed')

      await turn1.io.writeFile(createdPath, 'export const beta = true\n', createdPath)

      const reservation = await turn1.io.reserveFile(reservedPath, reservedPath)
      expect(await reservation.fill(Buffer.from('binary-payload'))).toBe('done')

      await fx.recorder.end(owner1)
      await fx.store.endUnit(owner1, { ranProcesses: false })

      const owner2: Owner = {
        instance: fx.instance,
        sessionId: 'sess-alpha',
        unitKind: 'turn',
        unitId: 'turn-2',
      }
      const started2 = await fx.store.startUnit(owner2)
      expect(started2.sequence).toBe(2)

      const turn2 = fx.recorder.start(owner2)
      await turn2.io.writeFile(alphaPath, 'export const alpha = 4\n', alphaPath)
      await turn2.io.writeFile(exclusivePath, '# Delta note\n', exclusivePath)
      await fx.recorder.end(owner2)
      await fx.store.endUnit(owner2, { ranProcesses: true })

      expect(await fx.store.turns('sess-alpha')).toEqual(['turn-1', 'turn-2'])
      expect(await fx.store.legacyTurns('sess-alpha')).toEqual([])

      // Unsupported backend and running turn both refuse restore cleanly.
      const wrongBackend = await fx.store.restore({
        backend: () => 'museCode',
        sessionId: 'sess-alpha',
        turnId: 'turn-2',
        transcriptTurnIds: ['turn-2'],
        unsavedPaths: () => [],
      })
      expect(wrongBackend).toEqual({ ok: false, reason: 'backendUnsupported' })

      await fx.store.markTurn('sess-alpha:turn-live', true)
      const whileRunning = await fx.store.restore({
        backend: () => 'modelApi',
        sessionId: 'sess-alpha',
        turnId: 'turn-2',
        transcriptTurnIds: ['turn-2'],
        unsavedPaths: () => [],
      })
      expect(whileRunning).toEqual({ ok: false, reason: 'turnRunning' })
      await fx.store.markTurn('sess-alpha:turn-live', false)

      // Unsaved file is refused per path while untouched files still restore.
      fx.setUnsaved([alphaPath])
      const partialRestore = await fx.store.restore({
        backend: () => 'modelApi',
        sessionId: 'sess-alpha',
        turnId: 'turn-2',
        transcriptTurnIds: ['turn-2'],
        unsavedPaths: () => [alphaPath],
      })
      expect(partialRestore.ok).toBe(true)
      if (!partialRestore.ok) throw new Error('expected partialRestore ok')
      expect(partialRestore.ranProcesses).toBe(true)
      expect(partialRestore.changed).toContain('notes/delta.md')
      expect(partialRestore.refused).toContainEqual({ path: 'src/alpha.ts', reason: 'unsaved' })
      expect(await readOptionalText(exclusivePath)).toBeUndefined()
      expect(await readFile(alphaPath, 'utf8')).toBe('export const alpha = 4\n')

      // Clear unsaved and redo that restore batch, putting delta.md back.
      fx.setUnsaved([])
      expect(partialRestore.restoreId).toBeDefined()
      const redone = await fx.store.redo({
        backend: () => 'modelApi',
        sourceSessionId: 'sess-alpha',
        restoreId: partialRestore.restoreId ?? '',
        transcriptTurnIds: () => Promise.resolve(['turn-2']),
        unsavedPaths: () => [],
      })
      expect(redone.ok).toBe(true)
      if (!redone.ok) throw new Error('expected redo ok')
      expect(redone.changed).toContain('notes/delta.md')
      expect(await readFile(exclusivePath, 'utf8')).toBe('# Delta note\n')

      // Redo from a different session refuses with redoGone.
      const wrongSessionRedo = await fx.store.redo({
        backend: () => 'modelApi',
        sourceSessionId: 'other-session',
        restoreId: partialRestore.restoreId ?? '',
        transcriptTurnIds: () => Promise.resolve(['turn-2']),
        unsavedPaths: () => [],
      })
      expect(wrongSessionRedo).toEqual({ ok: false, reason: 'redoGone' })

      // Externally modify beta.ts, then restore from turn-1: alpha/gamma/delta roll back, beta refuses.
      await writeFile(createdPath, 'user-edited-beta\n', 'utf8')
      const fullRestore = await fx.store.restore({
        backend: () => 'modelApi',
        sessionId: 'sess-alpha',
        turnId: 'turn-1',
        transcriptTurnIds: ['turn-1', 'turn-2'],
        unsavedPaths: () => [],
      })
      expect(fullRestore.ok).toBe(true)
      if (!fullRestore.ok) throw new Error('expected fullRestore ok')
      expect(fullRestore.changed).toContain('src/alpha.ts')
      expect(fullRestore.changed).toContain('gamma.bin')
      expect(fullRestore.refused).toContainEqual({
        path: 'nested/deep/beta.ts',
        reason: 'changedAfter',
      })
      expect(await readFile(alphaPath, 'utf8')).toBe('export const alpha = 1\n')
      expect(await readFile(createdPath, 'utf8')).toBe('user-edited-beta\n')

      // Archive, unforget, queueForget, and maintain lifecycle.
      await fx.store.forgetSession('sess-alpha')
      expect(await fx.store.turns('sess-alpha')).toEqual([])
      await fx.store.unforgetSession('sess-alpha')
      await fx.store.queueForget('sess-beta')
      await fx.store.maintain()

      // Native backend and unproven process safety fences.
      expect(fx.store.isNativeUnsafe).toBe(false)
      await fx.store.markNativeBackend(true)
      expect(fx.store.isNativeUnsafe).toBe(true)
      await fx.store.markUnprovenProcess()
      expect(fx.store.isNativeUnsafe).toBe(true)

      // Snapshot of own write journal reflects recorded entries.
      const snap = await fx.recording.journal.snapshot()
      expect(snap).toBeDefined()
      expect((snap?.entries.length ?? 0) > 0).toBe(true)
      const allJournals = await WriteJournal.readAll(fx.storageDir)
      expect(allJournals.has(fx.instance)).toBe(true)
      await fx.recording.journal.close()
    } finally {
      fx.store.dispose()
    }
    // Exercises ~20 sequential real git subprocesses (27.5 s measured on Windows).
  }, 60_000)

  it('enforces ShadowGit isolation, path limits, stale lock cleanup, and recordRefs operations', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'muse-shadow-wf-'))
    tempFolders.push(root)
    const workspace = path.join(root, 'ws')
    const storage = path.join(root, 'store')
    await mkdir(workspace, { recursive: true })
    await mkdir(storage, { recursive: true })

    expect(gitPathMax('win32')).toBeGreaterThan(0)
    expect(gitPathMax('darwin')).toBeGreaterThan(gitPathMax('win32'))
    expect(gitPathMax('linux')).toBeGreaterThanOrEqual(gitPathMax('darwin'))
    expect(isInShadowRepository(path.join(root, 'SHADOW.GIT', 'config'))).toBe(true)
    expect(isInShadowRepository(path.join(root, 'src', 'index.ts'))).toBe(false)
    expect(isWithinFolder(path.join(workspace, 'a', 'b.ts'), workspace)).toBe(true)
    expect(isWithinFolder(storage, workspace)).toBe(false)
    expect(indexFileInstance('work-win1.index')).toBe('win1')
    expect(indexFileInstance('other.index')).toBeUndefined()
    expect(innermostFolders('a/b/c/file.ts', 2)).toEqual(['a/b', 'a/b/c'])
    expect(
      blobsOf({ state: { present: false }, bytes: undefined }, Buffer.from('hi')),
    ).toHaveLength(1)

    const cleanedEnv = withoutGitVariables({
      PATH: '/usr/bin',
      GIT_DIR: '/bad',
      git_work_tree: '/bad2',
      HOME: '/home/u',
    })
    expect(cleanedEnv['GIT_DIR']).toBeUndefined()
    expect(cleanedEnv['git_work_tree']).toBeUndefined()
    expect(cleanedEnv['PATH']).toBe('/usr/bin')

    const controller = new AbortController()
    const git = processGitProcess()

    // Tangled storage inside workspace must fail assertSeparate.
    const tangled = new ShadowGit(
      {
        storageDir: path.join(workspace, 'nested-store'),
        top: workspace,
        platform: process.platform,
        instance: 'tangled-1',
      },
      { git, env: process.env, signal: controller.signal },
    )
    await expect(tangled.assertSeparate()).rejects.toBeInstanceOf(ShadowStorageInWorkspaceError)

    // Artificially low gitPathMax triggers ShadowPathTooLongError.
    const tooLong = new ShadowGit(
      {
        storageDir: storage,
        top: workspace,
        platform: process.platform,
        instance: 'long-1',
        gitPathMax: 45,
      },
      { git, env: process.env, signal: controller.signal },
    )
    expect(() => {
      tooLong.assertFits()
    }).toThrow(ShadowPathTooLongError)

    // Prepare real shadow repo, verify recordRefs listing/deletion and stale lock clearing.
    const shadow = new ShadowGit(
      {
        storageDir: storage,
        top: workspace,
        platform: process.platform,
        instance: 'real-1',
      },
      { git, env: process.env, signal: controller.signal },
    )
    await shadow.assertSeparate()
    shadow.assertFits()
    await shadow.prepare()

    const lockPath = path.join(storage, 'shadow.git', 'HEAD.lock')
    const staleInitDir = path.join(storage, 'init-01234567')
    await writeFile(lockPath, 'stale', 'utf8')
    await mkdir(staleInitDir, { recursive: true })
    await shadow.clearStaleLocks(Date.now() + 60_000, 1000)
    expect(await readOptionalText(lockPath)).toBeUndefined()

    expect(sessionKey('sess-1')).toHaveLength(64)
    expect(unitRef('sess-1', 7).endsWith('/7')).toBe(true)
    expect(recordRef('rec-1')).toContain('rec-1')
    expect(await listRecords(shadow)).toEqual([])
    expect(await listUnits(shadow)).toEqual([])
    await deleteRefs(shadow, [])
    await shadow.prune(0)
    expect(await readUnit(shadow, '0000000000000000000000000000000000000000')).toBeUndefined()

    // Also exercise recordNew with createFileExclusively through WriteRecorder.
    const fx = await createCheckpointFixture()
    try {
      const owner: Owner = {
        instance: fx.instance,
        sessionId: 'sess-new',
        unitKind: 'turn',
        unitId: 'turn-new',
      }
      await fx.store.startUnit(owner)
      const turn = fx.recorder.start(owner)
      const noteFile = path.join(fx.workspaceRoot, 'mem', 'note.md')
      await turn.io.writeFile(noteFile, 'memory content\n', noteFile)
      expect(await readFile(noteFile, 'utf8')).toBe('memory content\n')
      await createFileExclusively(path.join(fx.workspaceRoot, 'mem', 'note2.md'), 'exclusive\n', {
        mode: 0o600,
        warn: noop,
      })
      await fx.recorder.end(owner)
      await fx.store.endUnit(owner, { ranProcesses: false })
      expect(await fx.store.turns('sess-new')).toEqual(['turn-new'])
      await fx.recording.journal.close()
    } finally {
      fx.store.dispose()
    }
  })
})
