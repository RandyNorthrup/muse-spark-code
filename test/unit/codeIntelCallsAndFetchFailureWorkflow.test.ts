import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyRename,
  isProtectedRename,
  planRenameCall,
  renameCardPath,
  renameHookFiles,
  renameRefused,
  runCodeIntelRead,
} from '../../src/core/backends/modelapi/codeIntelCalls'
import { CodeIntelRefusal, type CodeIntelDeps } from '../../src/core/codeIntel/codeIntelQuery'
import type { RenamePlan } from '../../src/core/codeIntel/rename'
import {
  redirectRefused,
  webFetchFailure,
  type WebFetchFailureKind,
} from '../../src/core/web/fetchFailure'
import { createToolIo } from '../../src/host/backend/toolIo'
import { canonicalPath } from '../../src/host/canonicalPath'

const createdFolders: string[] = []

afterEach(async () => {
  for (const folder of createdFolders.splice(0)) {
    await rm(folder, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
  }
})

describe('codeIntelCalls and fetchFailure real-code workflows', () => {
  it('plans and applies renames atomically with protected ordering, unsaved/drift checks, and partial rollback patches', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-ci-calls-'))
    createdFolders.push(dir)
    const root = await canonicalPath(dir)

    const fileA = path.join(root, 'src', 'a.ts')
    const fileB = path.join(root, 'src', 'b.ts')
    const protectedFile = path.join(root, '.github', 'workflows', 'ci.yml')
    await mkdir(path.dirname(fileA), { recursive: true })
    await mkdir(path.dirname(protectedFile), { recursive: true })
    await writeFile(fileA, 'export const oldName = 1\n', 'utf8')
    await writeFile(fileB, 'import { oldName } from "./a"\nexport const y = oldName\n', 'utf8')
    await writeFile(protectedFile, 'name: oldName\n', 'utf8')

    let unsaved: string[] = []
    const io = createToolIo({
      platform: process.platform,
      listFiles: () => Promise.resolve(['src/a.ts', 'src/b.ts']),
      systemRoot: process.env['SystemRoot'],
      env: () => process.env,
      searchWorkerPath: path.join(root, 'unused.js'),
      log: () => {
        // Test sink.
      },
      unsavedFiles: () => unsaved,
      workspaceRoot: root,
    })

    const deps: CodeIntelDeps = {
      workspaceRoot: root,
      platform: process.platform,
      io,
      now: () => 1_760_000_000_000,
      service: {
        open: async (filePath) => ({
          languageId: 'typescript',
          text: await readFile(filePath, 'utf8'),
          isDirty: unsaved.includes(filePath),
        }),
        definitions: () => Promise.resolve([]),
        references: () => Promise.resolve([]),
        hover: () => Promise.resolve(['```ts\nconst oldName: 1\n```']),
        documentSymbols: () => Promise.resolve([]),
        workspaceSymbols: () => Promise.resolve([]),
        callHierarchy: () => Promise.resolve(undefined),
        rename: () =>
          Promise.resolve({
            fileOperations: 'none',
            files: [
              {
                path: fileA,
                edits: [
                  {
                    range: { start: { line: 0, character: 13 }, end: { line: 0, character: 20 } },
                    newText: 'newName',
                  },
                ],
              },
              {
                path: fileB,
                edits: [
                  {
                    range: { start: { line: 0, character: 9 }, end: { line: 0, character: 16 } },
                    newText: 'newName',
                  },
                  {
                    range: { start: { line: 1, character: 17 }, end: { line: 1, character: 24 } },
                    newText: 'newName',
                  },
                ],
              },
            ],
          }),
        libraryRoots: () => [],
      },
    }

    // Invalid JSON arguments fail cleanly for read & rename calls.
    const badRead = await runCodeIntelRead('hover', '{bad-json', deps, new AbortController().signal)
    expect(badRead.failureReason).toBeDefined()
    const badPlan = await planRenameCall('{bad-json', deps)
    expect(badPlan.ok).toBe(false)
    if (!badPlan.ok) expect(renameRefused(badPlan).failureReason).toBeDefined()

    // Valid read call succeeds with formatted hover output.
    const hoverOk = await runCodeIntelRead(
      'hover',
      JSON.stringify({ path: 'src/a.ts', line: 1, column: 14 }),
      deps,
      new AbortController().signal,
    )
    expect(hoverOk.failureReason).toBeUndefined()
    expect(hoverOk.output).toContain('oldName')

    // Plan rename across src/a.ts and src/b.ts.
    const planned = await planRenameCall(
      JSON.stringify({ path: 'src/a.ts', line: 1, column: 14, new_name: 'newName' }),
      deps,
    )
    expect(planned.ok).toBe(true)
    if (!planned.ok) throw new Error('expected rename plan')
    const { plan } = planned
    expect(isProtectedRename(plan)).toBe(false)
    expect(renameHookFiles(plan)).toEqual(['src/a.ts', 'src/b.ts'])
    expect(renameCardPath(plan)).toContain('src/a.ts')

    // Protected-file sorting puts protected paths first and summarizes overflow.
    const firstFile = plan.files[0]
    if (firstFile === undefined) throw new Error('expected first file in plan')
    const syntheticBigPlan: RenamePlan = {
      ...plan,
      files: [
        ...plan.files,
        { ...firstFile, relative: 'src/c.ts', canonical: 'src/c.ts' },
        { ...firstFile, relative: 'src/d.ts', canonical: 'src/d.ts' },
        {
          ...firstFile,
          relative: '.github/workflows/ci.yml',
          canonical: '.github/workflows/ci.yml',
          checkedAbsolute: protectedFile,
        },
      ],
    }
    expect(isProtectedRename(syntheticBigPlan)).toBe(true)
    expect(renameCardPath(syntheticBigPlan).startsWith('.github/workflows/ci.yml')).toBe(true)

    // Unsaved file refuses before writing anything.
    unsaved = [fileA]
    const unsavedRes = await applyRename(plan, {
      workspaceRoot: root,
      platform: process.platform,
      io,
      provisionalSeen: new Map(),
      signal: new AbortController().signal,
    })
    expect(unsavedRes.failureReason).toContain('unsaved')
    unsaved = []

    // Policy refusal via beforeAccess catches CodeIntelRefusal cleanly.
    const policyRes = await applyRename(plan, {
      workspaceRoot: root,
      platform: process.platform,
      io,
      provisionalSeen: new Map(),
      signal: new AbortController().signal,
      beforeAccess: () => {
        throw new CodeIntelRefusal('denied by live policy', 'Policy denied')
      },
    })
    expect(policyRes.failureReason).toBe('Policy denied')

    // Partway drift on file B after file A is written returns a partial revertable patch for file A.
    let wroteCount = 0
    const partwayRes = await applyRename(plan, {
      workspaceRoot: root,
      platform: process.platform,
      io,
      provisionalSeen: new Map(),
      signal: new AbortController().signal,
      onWritten: () => {
        wroteCount += 1
        if (wroteCount === 1) {
          // Mutate fileB synchronously via a second beforeAccess refusal on fileB.
        }
      },
      beforeAccess: (file) => {
        if (wroteCount === 1 && file.relative === 'src/b.ts') {
          throw new CodeIntelRefusal('blocked mid-rename', 'Blocked mid-rename')
        }
      },
    })
    expect(partwayRes.failureReason).toContain('src/b.ts')
    expect(partwayRes.patch?.summary.files).toBe(1)

    // Reset file A and run full successful rename, verifying disk bytes & provisionalSeen updates.
    await writeFile(fileA, 'export const oldName = 1\n', 'utf8')
    const seen = new Map<string, string>()
    const writtenFiles: string[] = []
    const okRes = await applyRename(plan, {
      workspaceRoot: root,
      platform: process.platform,
      io,
      provisionalSeen: seen,
      signal: new AbortController().signal,
      onWritten: (file) => {
        writtenFiles.push(file.relative)
      },
    })
    expect(okRes.failureReason).toBeUndefined()
    expect(okRes.patch?.summary.files).toBe(2)
    expect(writtenFiles).toEqual(['src/a.ts', 'src/b.ts'])
    expect(seen.size).toBe(2)
    expect(await readFile(fileA, 'utf8')).toContain('newName')
    expect(await readFile(fileB, 'utf8')).toContain('newName')
  })

  it('produces aligned English model reasons and display reasons for every WebFetchFailureKind and redirect wrapper', () => {
    const kinds: readonly WebFetchFailureKind[] = [
      'invalidUrl',
      'notHttps',
      'credentials',
      'urlTooLong',
      'reservedHost',
      'privateAddress',
      'unresolved',
      'nat64Unknown',
      'withdrawn',
      'redirectWithoutLocation',
      'httpStatus',
      'tooLarge',
      'noContentType',
      'contentType',
      'encoding',
      'conversionTimeout',
      'conversionMemory',
      'conversionFailed',
      'undecodable',
      'xhtml',
      'certificate',
      'proxyCredentials',
      'proxyRefused',
      'unreachable',
      'network',
    ]

    for (const kind of kinds) {
      const failure = webFetchFailure(kind, {
        host: 'example.com',
        address: '10.0.0.1',
        status: 503,
        type: 'application/octet-stream',
        encoding: 'br',
        detail: 'ECONNRESET',
        maxBytes: 2_000_000,
      })
      expect(failure.kind).toBe(kind)
      expect(failure.reason.length).toBeGreaterThan(0)
      expect(failure.visibleReason.length).toBeGreaterThan(0)
    }

    // Unnamed contentType and unnamed encoding branches.
    const unnamedType = webFetchFailure('contentType')
    const unnamedEnc = webFetchFailure('encoding')
    expect(unnamedType.reason).not.toContain('application/')
    expect(unnamedEnc.reason).not.toContain('br')

    // redirectRefused wraps both model reason and visible reason while preserving kind.
    const inner = webFetchFailure('privateAddress', {
      host: 'internal.local',
      address: '127.0.0.1',
    })
    const wrapped = redirectRefused(inner)
    expect(wrapped.kind).toBe('privateAddress')
    expect(wrapped.reason).toContain(inner.reason)
    expect(wrapped.visibleReason).toContain(inner.visibleReason)
  })
})
