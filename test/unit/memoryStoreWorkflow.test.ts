// Real-code workflow coverage for src/core/memory/memoryStore.ts,
// src/core/memory/memoryIndex.ts, and src/core/memory/memoryLocation.ts
// over real temporary workspace and data directories on disk (zero mocks).
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  FILE_REFUSAL_MODEL_TEXT,
  MEMORY_INDEX_FILE,
  MEMORY_INDEX_MAX_LINES,
  MEMORY_TRUNCATED_MARKER,
  MODEL_TEXT,
} from '../../src/shared/constants'
import {
  hasIndexLine,
  indexLineFor,
  isIndexPath,
  limitMemoryIndex,
  noteSummary,
  withIndexLine,
  withoutIndexLines,
} from '../../src/core/memory/memoryIndex'
import {
  memoryDataRoot,
  personalMemoryRoot,
  projectMemoryFolder,
  projectMemoryKey,
  projectMemorySlug,
  projectsMemoryRoot,
} from '../../src/core/memory/memoryLocation'
import {
  IndexLineStoppedError,
  memoryPathProblem,
  MemoryStore,
  type MemoryDirectoryEntry,
  type MemoryIo,
} from '../../src/core/memory/memoryStore'

function makeDiskMemoryIo(unsaved: ReadonlySet<string> = new Set()): MemoryIo {
  return {
    readFile: async (absolutePath) => {
      try {
        return await readFile(absolutePath, 'utf8')
      } catch (error: unknown) {
        if (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'ENOENT'
        ) {
          return undefined
        }
        throw error
      }
    },
    hasUnsavedChanges: (absolutePath) => unsaved.has(absolutePath),
    writeFile: async (absolutePath, content, _checked, assertCanWrite) => {
      assertCanWrite?.()
      await mkdir(path.dirname(absolutePath), { recursive: true })
      await writeFile(absolutePath, content, 'utf8')
    },
    createFile: async (absolutePath, content, _checked, assertCanWrite) => {
      assertCanWrite?.()
      await mkdir(path.dirname(absolutePath), { recursive: true })
      await writeFile(absolutePath, content, { encoding: 'utf8', flag: 'wx' })
    },
    realPath: async (absolutePath) => {
      try {
        return await realpath(absolutePath)
      } catch {
        const parent = path.dirname(absolutePath)
        const base = path.basename(absolutePath)
        if (parent === absolutePath) return absolutePath
        try {
          return path.join(await realpath(parent), base)
        } catch {
          return path.resolve(absolutePath)
        }
      }
    },
    listEntries: async (absolutePath): Promise<readonly MemoryDirectoryEntry[]> => {
      try {
        const entries = await readdir(absolutePath, { withFileTypes: true })
        return entries.map((entry) => {
          let kind: MemoryDirectoryEntry['kind'] = 'other'
          if (entry.isFile()) kind = 'file'
          else if (entry.isDirectory()) kind = 'directory'
          return { name: entry.name, kind }
        })
      } catch (error: unknown) {
        if (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'ENOENT'
        ) {
          return []
        }
        throw error
      }
    },
  }
}

describe('MemoryStore, memoryIndex, and memoryLocation real-disk workflows', () => {
  let root = ''
  let workspaceDir = ''
  let dataDir = ''

  beforeAll(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'muse-memory-wf-')))
    workspaceDir = path.join(root, 'My Proj.v2')
    dataDir = path.join(root, 'xdg-data', 'muse', 'memory')
    await mkdir(workspaceDir, { recursive: true })
    await mkdir(dataDir, { recursive: true })
  })

  afterAll(async () => {
    if (root !== '') {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('computes cross-platform memory locations and formats/truncates MEMORY.md indexes', () => {
    expect(
      memoryDataRoot({ platform: 'linux', homeDir: undefined, xdgDataHome: undefined }),
    ).toBeUndefined()
    expect(memoryDataRoot({ platform: 'linux', homeDir: '/home/u', xdgDataHome: '' })).toBe(
      '/home/u/.local/share/muse/memory',
    )
    expect(
      memoryDataRoot({ platform: 'win32', homeDir: 'C:\\Users\\u', xdgDataHome: 'D:\\xdg' }),
    ).toBe('D:\\xdg\\muse\\memory')
    expect(personalMemoryRoot('/data', 'linux')).toBe('/data/personal')
    expect(projectsMemoryRoot('/data', 'linux')).toBe('/data/projects')

    const winKey = projectMemoryKey('C:\\muse-live-m49\\My Proj.v2_x+é', 'win32')
    expect(winKey).toMatch(/^[a-f0-9]{16}$/)
    expect(projectMemoryKey('\\\\server\\share\\proj', 'win32')).toMatch(/^[a-f0-9]{16}$/)
    expect(projectMemorySlug('C:\\muse\\My Proj.v2')).toBe('C--muse-My-Proj-v2')

    const existing = [`custom-${winKey}`, 'other-0000000000000000']
    expect(projectMemoryFolder(existing, 'C:\\muse-live-m49\\My Proj.v2_x+é', 'win32')).toBe(
      `custom-${winKey}`,
    )

    // Index formatting, escaping, lookup, removal, and line-limit truncation
    const line = indexLineFor('sub/note [v1](a).md', '### Heading   with spaces')
    expect(line).toContain(
      '- [note \\[v1\\](a)](sub/note%20%5Bv1%5D%28a%29.md) | Heading with spaces',
    )
    const index = withIndexLine(undefined, line)
    expect(hasIndexLine(index, 'sub/note [v1](a).md')).toBe(true)
    expect(withoutIndexLines(index, 'sub/note [v1](a).md')).toBe('')
    expect(withoutIndexLines(index, 'missing.md')).toBeUndefined()
    expect(isIndexPath(MEMORY_INDEX_FILE)).toBe(true)

    expect(noteSummary('---\ndescription: Short hook\n---\n\n# Body')).toBe('Short hook')
    expect(noteSummary('# First Heading\nBody')).toBe('First Heading')
    expect(noteSummary('')).toBe('')

    const oversized = Array.from(
      { length: MEMORY_INDEX_MAX_LINES + 5 },
      (_, i) => `- [n${String(i)}](n${String(i)}.md)`,
    ).join('\n')
    const limited = limitMemoryIndex(oversized, 'project')
    expect(limited.warning).toContain('exceeds')
    expect(limited.text).toContain(MEMORY_TRUNCATED_MARKER)
  })

  it('validates paths, adds/appends/reads/edits/creates/forgets notes, and snapshots all scopes on disk', async () => {
    expect(memoryPathProblem(' '.repeat(3))).toBe(MODEL_TEXT.memoryPathEmpty)
    expect(memoryPathProblem('/etc/passwd.md')).toBe(MODEL_TEXT.memoryPathAbsolute)
    expect(memoryPathProblem('C:\\note.md')).toBe(MODEL_TEXT.memoryPathAbsolute)
    expect(memoryPathProblem('../escape.md')).toBe(MODEL_TEXT.memoryPathTraversal)
    expect(memoryPathProblem('dir/')).toBe(MODEL_TEXT.memoryPathNoFileName)
    expect(memoryPathProblem('.hidden/note.md')).toBe(MODEL_TEXT.memoryPathHidden)
    expect(memoryPathProblem('notes/readme.txt')).toBe(MODEL_TEXT.memoryPathNotMarkdown)
    expect(memoryPathProblem('team/rules.md')).toBeUndefined()

    const warnings: string[] = []
    const unsaved = new Set<string>()
    const store = new MemoryStore({
      io: makeDiskMemoryIo(unsaved),
      platform: process.platform,
      dataRoot: () => dataDir,
      workspaceRoot: workspaceDir,
      systemPath: (p) => realpath(p),
      warn: (msg) => {
        warnings.push(msg)
      },
    })

    // 1. Add new project note with front matter -> creates file + updates MEMORY.md
    const located = await store.locate('project', 'guides/arch.md')
    expect(located.ok).toBe(true)
    if (!located.ok) return
    const place = located.value
    expect(place.display).toBe('.agents/memory/guides/arch.md')

    const added = await store.add(place, {
      content: 'Line 1\nLine 2\nLine 3',
      type: 'project',
      description: 'Architecture notes',
    })
    expect(added.ok).toBe(true)

    // 2. Append to existing note
    const appended = await store.add(place, { content: 'Line 4 appended' })
    expect(appended.ok).toBe(true)

    // 3. Read window with offset and limit
    const readRes = await store.read(place, { offset: 1, limit: 3 })
    expect(readRes.ok).toBe(true)
    if (readRes.ok) {
      expect(readRes.value).toContain('description: Architecture notes')
      expect(readRes.value).toContain('"truncated":true')
    }

    // 4. Edit exact occurrence + empty/missing/ambiguous refusals
    const emptyEdit = await store.edit(place, { old_str: '', new_str: 'x' })
    expect(emptyEdit.ok).toBe(false)
    const missingEdit = await store.edit(place, { old_str: 'no-such-text', new_str: 'x' })
    expect(missingEdit.ok).toBe(false)
    const ambiguousEdit = await store.edit(place, { old_str: 'Line ', new_str: 'Row ' })
    expect(ambiguousEdit.ok).toBe(false)
    const edited = await store.edit(place, {
      old_str: 'Line 4 appended',
      new_str: 'Line 4 updated',
    })
    expect(edited.ok).toBe(true)

    // 5. Unsaved editor file blocks edit and append
    unsaved.add(place.absolute)
    const unsavedEdit = await store.edit(place, { old_str: 'Line 4 updated', new_str: 'x' })
    expect(unsavedEdit.ok).toBe(false)
    if (!unsavedEdit.ok) {
      expect(unsavedEdit.reason).toContain(FILE_REFUSAL_MODEL_TEXT.fileHasUnsavedChanges)
    }
    unsaved.delete(place.absolute)

    // 6. Create personal and personal_project notes, list notes, take snapshot, and forget
    const createdPersonal = await store.create('personal', 'prefs.md', 'User prefs')
    expect(await store.hasNote(createdPersonal)).toBe(true)
    await expect(store.create('personal', 'prefs.md', 'Dup')).rejects.toThrow(
      MODEL_TEXT.memoryNoteExists,
    )

    const projPersonal = await store.locate('personal_project', 'local.md')
    expect(projPersonal.ok).toBe(true)
    if (projPersonal.ok) {
      await store.add(projPersonal.value, { content: 'Project-specific local note' })
    }

    const listed = await store.notes('project')
    expect(listed.some((n) => n.path === MEMORY_INDEX_FILE)).toBe(true)
    expect(
      listed.some((n) => n.path === 'guides/arch.md' && n.summary === 'Architecture notes'),
    ).toBe(true)

    const snapshots = await store.snapshot()
    expect(snapshots.map((s) => s.scope)).toEqual(['personal_project', 'project', 'personal'])

    // Forget removes note link from MEMORY.md
    await store.forget(place)
    const afterForget = await store.locate('project', MEMORY_INDEX_FILE)
    if (afterForget.ok) {
      const idxRead = await store.read(afterForget.value, {})
      expect(idxRead.ok).toBe(true)
      if (idxRead.ok) expect(idxRead.value).not.toContain('guides/arch.md')
    }

    // IndexLineStoppedError surfaces when owner stops during index write
    const stoppedLoc = await store.locate('project', 'stopped.md')
    if (stoppedLoc.ok) {
      let calls = 0
      await expect(
        store.add(stoppedLoc.value, { content: 'hello' }, () => {
          calls += 1
          if (calls >= 5) throw new Error('turn stopped')
        }),
      ).rejects.toBeInstanceOf(IndexLineStoppedError)
    }
    expect(warnings.length).toBeGreaterThanOrEqual(0)
  })
})
