import { Buffer } from 'node:buffer'
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { DeviceStorageProtection } from '../../src/core/devices/storageProtection'
import {
  checkPrivatePath,
  createStoreQueue,
  provisionStoreDirectory,
  replaceStoreFile,
  syncStoreDirectory,
  type ProtectedStoreStorage,
} from '../../src/core/fs/protectedStore'
import {
  pathIdentityRelation,
  resolvedLongPath,
  SHORT_NAME_SHAPE,
} from '../../src/core/pathIdentity'
import { LibraryFiles, type LibraryShape } from '../../src/core/prompts/libraryFiles'
import { UI_TEXT } from '../../src/shared/constants'

interface SamplePromptRow {
  readonly id: string
  readonly scope: 'user' | 'workspace'
  readonly body: string
}

const sampleShape: LibraryShape<SamplePromptRow> = {
  userSegments: ['prompts'],
  workspaceSegments: ['.muse', 'prompts'],
  fileSuffix: '.prompt.json',
  read(text: string): SamplePromptRow {
    const parsed: unknown = JSON.parse(text)
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('id' in parsed) ||
      !('scope' in parsed) ||
      !('body' in parsed) ||
      typeof parsed.id !== 'string' ||
      (parsed.scope !== 'user' && parsed.scope !== 'workspace') ||
      typeof parsed.body !== 'string'
    ) {
      throw new Error('bad row')
    }
    return { id: parsed.id, scope: parsed.scope, body: parsed.body }
  },
  serialise: (row) => JSON.stringify(row),
  scopeOf: (row) => row.scope,
  idOf: (row) => row.id,
}

const tempRoots: string[] = []

afterEach(async () => {
  for (const dir of tempRoots.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

function refuseStore(): Error {
  return new Error('STORE_REFUSED')
}

async function makeTempRoot(prefix: string): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), prefix)))
  tempRoots.push(dir)
  return dir
}

describe('protectedStore, LibraryFiles, and pathIdentity real-code workflows', () => {
  it('enforces protectedStore provisioning, private checks, atomic replace, hardlink refusal, and queue poisoning', async () => {
    const root = await makeTempRoot('muse-pstore-')
    const calls: string[] = []
    const protection: DeviceStorageProtection = {
      assertPrivate: (file, isDir) => {
        calls.push(`private:${isDir ? 'dir' : 'file'}:${path.basename(file)}`)
        return Promise.resolve()
      },
      assertSafeAncestor: (dir) => {
        calls.push(`ancestor:${path.basename(dir)}`)
        return Promise.resolve()
      },
      secureFresh: (file, isDir) => {
        calls.push(`fresh:${isDir ? 'dir' : 'file'}:${path.basename(file)}`)
        return Promise.resolve()
      },
      replace: async (stage, target) => {
        calls.push(`replace:${path.basename(target)}`)
        await rename(stage, target)
      },
      syncDirectory: (dir) => {
        calls.push(`sync:${path.basename(dir)}`)
        return Promise.resolve()
      },
    }
    const winStorage: ProtectedStoreStorage = { protection, platform: 'win32' }

    // Missing protection on win32 refuses immediately for checkPrivatePath & syncStoreDirectory
    await expect(
      checkPrivatePath(root, true, { protection: undefined, platform: 'win32' }, refuseStore),
    ).rejects.toThrow('STORE_REFUSED')
    await expect(
      syncStoreDirectory(root, { protection: undefined, platform: 'win32' }, refuseStore),
    ).rejects.toThrow('STORE_REFUSED')

    // Provision store directory under root
    const storeDir = path.join(root, 'devices')
    await provisionStoreDirectory(storeDir, winStorage, refuseStore)
    expect(await readFile(path.join(root, '.devices.initialized'), 'utf8')).toMatch(/^\d+$/)
    expect(calls.some((entry) => entry.startsWith('fresh:dir:devices'))).toBe(true)
    expect(calls.some((entry) => entry.startsWith('ancestor:'))).toBe(true)

    // File vs directory kind mismatch refuses
    await expect(checkPrivatePath(storeDir, false, winStorage, refuseStore)).rejects.toThrow(
      'STORE_REFUSED',
    )

    // First atomic write without known identity, then second write with known identity
    const firstId = await replaceStoreFile({
      directory: storeDir,
      name: 'state.json',
      bytes: Buffer.from('{"v":1}'),
      storage: winStorage,
      refuse: refuseStore,
      reassert: () => Promise.resolve(),
    })
    expect(await readFile(path.join(storeDir, 'state.json'), 'utf8')).toBe('{"v":1}')

    const secondId = await replaceStoreFile({
      directory: storeDir,
      name: 'state.json',
      bytes: Buffer.from('{"v":2}'),
      storage: winStorage,
      known: firstId,
      refuse: refuseStore,
      reassert: () => Promise.resolve(),
    })
    expect(await readFile(path.join(storeDir, 'state.json'), 'utf8')).toBe('{"v":2}')

    // Stale known identity refuses replace
    const unrelatedFile = path.join(storeDir, 'other.json')
    await writeFile(unrelatedFile, '{}', 'utf8')
    const otherId = await checkPrivatePath(unrelatedFile, false, winStorage, refuseStore)
    await expect(
      replaceStoreFile({
        directory: storeDir,
        name: 'state.json',
        bytes: Buffer.from('{"v":3}'),
        storage: winStorage,
        known: otherId,
        refuse: refuseStore,
        reassert: () => Promise.resolve(),
      }),
    ).rejects.toThrow('STORE_REFUSED')
    expect(secondId).toBeDefined()

    // Hardlink (nlink > 1) refuses checkPrivatePath
    const hardlinkPath = path.join(storeDir, 'other-hardlink.json')
    await link(unrelatedFile, hardlinkPath)
    await expect(checkPrivatePath(unrelatedFile, false, winStorage, refuseStore)).rejects.toThrow(
      'STORE_REFUSED',
    )

    // Ordered store queue: serializes work, recovers after own error, poisons after foreign error
    class OwnStoreError extends Error {}
    let poisonCatchCount = 0
    const runOrdered = createStoreQueue((error) => {
      if (error instanceof OwnStoreError) return true
      poisonCatchCount += 1
      return poisonCatchCount > 1
    })
    const order: string[] = []
    const first = runOrdered(async () => {
      order.push('a')
      await Promise.resolve()
      return 'ok-a'
    })
    const second = runOrdered(() => {
      order.push('b')
      return Promise.reject(new OwnStoreError('recoverable'))
    })
    const third = runOrdered(() => {
      order.push('c')
      return Promise.resolve('ok-c')
    })
    expect(await first).toBe('ok-a')
    await expect(second).rejects.toThrow('recoverable')
    expect(await third).toBe('ok-c')
    expect(order).toEqual(['a', 'b', 'c'])

    let didAfterPoisonRun = false
    const poisoned = runOrdered(() => Promise.reject(new Error('unexpected-io')))
    const afterPoison = runOrdered(() => {
      didAfterPoisonRun = true
      return Promise.resolve('after-poison')
    })
    await expect(poisoned).rejects.toThrow('unexpected-io')
    await expect(afterPoison).rejects.toThrow('unexpected-io')
    expect(didAfterPoisonRun).toBe(false)
  })

  it('exercises LibraryFiles scan, mutate locking, atomic commit, and damage detection on disk', async () => {
    const dataFolder = await makeTempRoot('muse-lib-user-')
    const workspaceRoot = await makeTempRoot('muse-lib-ws-')

    const noWorkspace = new LibraryFiles(dataFolder, undefined, sampleShape)
    expect(noWorkspace.hasWorkspace).toBe(false)
    await expect(noWorkspace.folder('workspace', false)).rejects.toThrow(
      UI_TEXT.promptWorkspaceRequired,
    )

    const library = new LibraryFiles(dataFolder, workspaceRoot, sampleShape)
    expect(library.hasWorkspace).toBe(true)
    expect(await library.scan('user')).toEqual([])
    expect(await library.scan('workspace')).toEqual([])

    // Mutate creates folder, acquires lock, commits row, releases lock
    const row1: SamplePromptRow = { id: 'review', scope: 'workspace', body: 'Check diff' }
    let writtenFile = ''
    await library.mutate('workspace', async (directory) => {
      writtenFile = library.fileFor(directory, row1.id)
      // Second concurrent mutate while lock is held throws promptStoreBusy
      await expect(library.mutate('workspace', () => Promise.resolve('nested'))).rejects.toThrow(
        UI_TEXT.promptStoreBusy,
      )
      await library.commit(directory, writtenFile, sampleShape.serialise(row1))
    })

    const scanned = await library.scan('workspace')
    expect(scanned).toEqual([{ value: row1, file: writtenFile }])
    expect(library.fileFor(path.dirname(writtenFile), row1.id, writtenFile)).toBe(writtenFile)

    // Expected commit matches current content and updates atomically
    const row1Updated: SamplePromptRow = { id: 'review', scope: 'workspace', body: 'Check tests' }
    await library.mutate('workspace', async (directory) => {
      await library.commit(directory, writtenFile, sampleShape.serialise(row1Updated), {
        file: writtenFile,
        serialised: sampleShape.serialise(row1),
      })
      // Mismatched expected content throws promptStoreBusy
      await expect(
        library.commit(directory, writtenFile, sampleShape.serialise(row1), {
          file: writtenFile,
          serialised: sampleShape.serialise(row1),
        }),
      ).rejects.toThrow(UI_TEXT.promptStoreBusy)
    })

    // Non-matching suffix files are ignored; duplicate IDs and wrong scopes throw promptStoreDamaged
    const wsDir = await library.folder('workspace', false)
    if (wsDir === undefined) throw new Error('expected workspace folder')
    await writeFile(path.join(wsDir, 'README.txt'), 'ignored', 'utf8')
    const scannedAfter = await library.scan('workspace')
    expect(scannedAfter.map((item) => item.value)).toEqual([row1Updated])

    const duplicateFile = path.join(wsDir, 'dup.prompt.json')
    await writeFile(duplicateFile, sampleShape.serialise(row1Updated), 'utf8')
    await expect(library.scan('workspace')).rejects.toThrow(UI_TEXT.promptStoreDamaged)
    await rm(duplicateFile)

    const wrongScopeFile = path.join(wsDir, 'wrong.prompt.json')
    await writeFile(
      wrongScopeFile,
      sampleShape.serialise({ id: 'other', scope: 'user', body: 'Mismatch' }),
      'utf8',
    )
    await expect(library.scan('workspace')).rejects.toThrow(UI_TEXT.promptStoreDamaged)
    await rm(wrongScopeFile)

    // Subdirectory named with fileSuffix triggers damaged store refusal
    const badDir = path.join(wsDir, 'dir.prompt.json')
    await mkdir(badDir)
    await expect(library.scan('workspace')).rejects.toThrow(UI_TEXT.promptStoreDamaged)
    await rm(badDir, { recursive: true })

    // File in place of folder segment throws promptStoreDamaged
    const brokenUserRoot = await makeTempRoot('muse-lib-broken-')
    await writeFile(path.join(brokenUserRoot, 'prompts'), 'not-a-dir', 'utf8')
    const brokenLib = new LibraryFiles(brokenUserRoot, undefined, sampleShape)
    await expect(brokenLib.scan('user')).rejects.toThrow(UI_TEXT.promptStoreDamaged)
  })

  it('resolves long paths and classifies inside/outside/unknown path identity relations', async () => {
    const root = await makeTempRoot('muse-pathid-')
    const workspace = path.join(root, 'workspace')
    const sibling = path.join(root, 'outside')
    await mkdir(workspace, { recursive: true })
    await mkdir(sibling, { recursive: true })
    const insideFile = path.join(workspace, 'file.txt')
    const outsideFile = path.join(sibling, 'other.txt')
    await writeFile(insideFile, 'hello', 'utf8')
    await writeFile(outsideFile, 'world', 'utf8')

    expect(SHORT_NAME_SHAPE.test('PROGRA~1')).toBe(true)
    expect(SHORT_NAME_SHAPE.test('normal')).toBe(false)
    expect(resolvedLongPath('relative/path.txt')).toBeUndefined()
    expect(resolvedLongPath(insideFile)).toContain('file.txt')
    expect(resolvedLongPath(path.join(workspace, 'future', 'nested.txt'))).toContain('nested.txt')
    expect(resolvedLongPath(path.join(workspace, 'MISSING~1', 'x.txt'))).toBeUndefined()

    expect(pathIdentityRelation(insideFile, workspace)).toBe('inside')
    expect(pathIdentityRelation(path.join(workspace, 'missing', 'leaf.ts'), workspace)).toBe(
      'inside',
    )
    expect(pathIdentityRelation(outsideFile, workspace)).toBe('outside')

    // Missing reserved folder behaves as nearest existing ancestor + reserved names
    const uncreatedWorktrees = path.join(workspace, '.held', 'wt1')
    expect(pathIdentityRelation(path.join(uncreatedWorktrees, 'a.ts'), uncreatedWorktrees)).toBe(
      'inside',
    )
    expect(
      pathIdentityRelation(path.join(workspace, '.held', 'wt2', 'a.ts'), uncreatedWorktrees),
    ).toBe('outside')

    // Cross-platform invocation falls back to textual containment
    const otherPlatform: NodeJS.Platform = process.platform === 'win32' ? 'linux' : 'win32'
    expect(
      pathIdentityRelation(
        otherPlatform === 'linux' ? '/repo/a/b.ts' : 'C:\\repo\\a\\b.ts',
        otherPlatform === 'linux' ? '/repo' : 'C:\\repo',
        otherPlatform,
      ),
    ).toBe('inside')
    expect(
      pathIdentityRelation(
        otherPlatform === 'linux' ? '/other/b.ts' : 'D:\\other\\b.ts',
        otherPlatform === 'linux' ? '/repo' : 'C:\\repo',
        otherPlatform,
      ),
    ).toBe('unknown')

    // Junction/symlink pointing from inside workspace to outside resolves to outside
    const escapeLink = path.join(workspace, 'escape-dir')
    await symlink(sibling, escapeLink, process.platform === 'win32' ? 'junction' : 'dir')
    expect(pathIdentityRelation(path.join(escapeLink, 'other.txt'), workspace)).toBe('outside')
  })
})
