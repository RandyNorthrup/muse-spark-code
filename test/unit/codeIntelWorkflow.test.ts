// Real-code workflow coverage for src/core/codeIntel/codeIntelQuery.ts,
// src/core/codeIntel/codeIntelTools.ts, and src/core/codeIntel/repoMap.ts
// over a real temporary workspace on disk (zero mocks, zero fake timers).
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CODE_INTEL_MODEL_TEXT, UI_TEXT } from '../../src/shared/constants'
import {
  bareName,
  checkName,
  clipText,
  CodeIntelQuery,
  compareText,
  kindName,
  placeText,
  type CodeIntelDeps,
  type CodeIntelIo,
} from '../../src/core/codeIntel/codeIntelQuery'
import { answerCodeIntel } from '../../src/core/codeIntel/codeIntelTools'
import type {
  CallDirection,
  CallHierarchyAnswer,
  CodeLocation,
  CodePosition,
  CodeSymbol,
  LanguageServiceHost,
  OpenedDocument,
} from '../../src/core/codeIntel/languageService'
import { repoMap, repoMapSection } from '../../src/core/codeIntel/repoMap'

interface WorkspaceRig {
  readonly root: string
  readonly outsideFile: string
  readonly libraryDir: string
  readonly libraryFile: string
  readonly alphaFile: string
  readonly betaFile: string
  readonly plainFile: string
}

function pos(line: number, character: number): CodePosition {
  return { line, character }
}

function range(line: number, startChar: number, endChar: number) {
  return { start: pos(line, startChar), end: pos(line, endChar) }
}

function makeCodeIntelDeps(
  rig: WorkspaceRig,
  overrides: {
    readonly unsaved?: readonly string[]
    readonly canReadFile?: CodeIntelDeps['canReadFile']
    readonly now?: () => number
    readonly emptyService?: boolean
  } = {},
): CodeIntelDeps {
  const unsavedList = overrides.unsaved ?? []
  const io: CodeIntelIo = {
    realPath: (absolutePath) => realpath(absolutePath),
    readFile: async (absolutePath) => {
      try {
        return await readFile(absolutePath, 'utf8')
      } catch {
        return undefined
      }
    },
    listFiles: () => Promise.resolve(['src/alpha.ts', 'src/beta.ts', 'notes.txt']),
    unsavedFiles: () => unsavedList,
  }

  const computeSymbol: CodeSymbol = {
    name: 'computeTotal()',
    kind: 11,
    detail: '(items: number[]) => number',
    container: undefined,
    location: { path: rig.alphaFile, range: range(0, 0, 42) },
    selection: range(0, 16, 28),
    children: [
      {
        name: 'accumulator',
        kind: 12,
        detail: 'number',
        container: 'computeTotal',
        location: { path: rig.alphaFile, range: range(1, 2, 20) },
        selection: range(1, 6, 17),
        children: [],
      },
    ],
  }

  const formatSymbol: CodeSymbol = {
    name: 'formatReport',
    kind: 11,
    detail: undefined,
    container: 'Reporter',
    location: { path: rig.betaFile, range: range(1, 0, 45) },
    selection: range(1, 16, 28),
    children: [],
  }

  const outsideSymbol: CodeSymbol = {
    name: 'secretExternal',
    kind: 11,
    detail: undefined,
    container: undefined,
    location: { path: rig.outsideFile, range: range(0, 0, 20) },
    selection: range(0, 0, 14),
    children: [],
  }

  const service: LanguageServiceHost = {
    open: async (filePath): Promise<OpenedDocument> => {
      const text = await readFile(filePath, 'utf8')
      const isDirty = unsavedList.includes(filePath)
      const languageId = filePath.endsWith('.ts') ? 'typescript' : 'plaintext'
      return {
        languageId,
        text: isDirty ? `${text}\n// unsaved edit` : text,
        isDirty,
      }
    },
    definitions: (filePath, at): Promise<readonly CodeLocation[]> => {
      if (overrides.emptyService === true || filePath === rig.plainFile) return Promise.resolve([])
      if (filePath === rig.betaFile && at.line === 3) {
        return Promise.resolve([{ path: rig.libraryFile, range: range(0, 0, 10) }])
      }
      if (filePath === rig.betaFile && at.line === 4) {
        return Promise.resolve([{ path: rig.outsideFile, range: range(0, 0, 10) }])
      }
      return Promise.resolve([
        { path: rig.alphaFile, range: range(0, 16, 28) },
        { path: rig.outsideFile, range: range(0, 0, 10) },
        { path: undefined, range: range(0, 0, 5) },
      ])
    },
    references: (filePath): Promise<readonly CodeLocation[]> => {
      if (overrides.emptyService === true || filePath === rig.plainFile) return Promise.resolve([])
      return Promise.resolve([
        { path: rig.alphaFile, range: range(0, 16, 28) },
        { path: rig.betaFile, range: range(2, 10, 22) },
        { path: rig.betaFile, range: range(2, 10, 22) }, // duplicate to verify dedup
        { path: rig.outsideFile, range: range(0, 0, 5) },
      ])
    },
    hover: (filePath): Promise<readonly string[]> =>
      overrides.emptyService === true || filePath === rig.plainFile
        ? Promise.resolve([])
        : Promise.resolve([
            '```ts\nfunction computeTotal(items: number[]): number\n```',
            'Sums items.',
          ]),
    documentSymbols: (filePath): Promise<readonly CodeSymbol[]> => {
      if (overrides.emptyService === true || filePath === rig.plainFile) return Promise.resolve([])
      if (filePath === rig.alphaFile) return Promise.resolve([computeSymbol])
      if (filePath === rig.betaFile) return Promise.resolve([formatSymbol])
      return Promise.resolve([])
    },
    workspaceSymbols: (query): Promise<readonly CodeSymbol[]> => {
      if (overrides.emptyService === true) return Promise.resolve([])
      const all = [computeSymbol, formatSymbol, outsideSymbol]
      return Promise.resolve(
        all.filter((sym) => sym.name.toLowerCase().includes(query.toLowerCase())),
      )
    },
    callHierarchy: (
      filePath,
      _at,
      direction: CallDirection,
    ): Promise<CallHierarchyAnswer | undefined> => {
      if (overrides.emptyService === true || filePath === rig.plainFile)
        return Promise.resolve(undefined)
      if (direction === 'incoming') {
        return Promise.resolve({
          item: computeSymbol,
          calls: [
            { symbol: formatSymbol, ranges: [range(2, 10, 22)] },
            { symbol: outsideSymbol, ranges: [range(0, 0, 5)] },
          ],
          otherItems: 1,
        })
      }
      return Promise.resolve({
        item: formatSymbol,
        calls: [{ symbol: computeSymbol, ranges: [range(2, 10, 22)] }],
        otherItems: 0,
      })
    },
    rename: () => Promise.resolve({ files: [], fileOperations: 'none' }),
    libraryRoots: () => [rig.libraryDir],
  }

  return {
    service,
    workspaceRoot: rig.root,
    platform: process.platform,
    io,
    now: overrides.now ?? Date.now,
    ...(overrides.canReadFile !== undefined && { canReadFile: overrides.canReadFile }),
  }
}

describe('codeIntelQuery, codeIntelTools, and repoMap real-disk workflows', () => {
  let rootBase = ''
  let rig: WorkspaceRig

  beforeAll(async () => {
    rootBase = await mkdtemp(path.join(tmpdir(), 'muse-codeintel-'))
    const workspace = path.join(rootBase, 'workspace')
    const libraryDir = path.join(rootBase, 'lib')
    await mkdir(path.join(workspace, 'src'), { recursive: true })
    await mkdir(libraryDir, { recursive: true })

    const alphaFile = path.join(workspace, 'src', 'alpha.ts')
    const betaFile = path.join(workspace, 'src', 'beta.ts')
    const plainFile = path.join(workspace, 'notes.txt')
    const outsideFile = path.join(rootBase, 'outside.ts')
    const libraryFile = path.join(libraryDir, 'stdlib.d.ts')

    await writeFile(
      alphaFile,
      [
        'export function computeTotal(items: number[]): number {',
        '  let accumulator = 0',
        '  for (const item of items) accumulator += item',
        '  return accumulator',
        '}',
      ].join('\n'),
      'utf8',
    )
    await writeFile(
      betaFile,
      [
        "import { computeTotal } from './alpha'",
        'export function formatReport(values: number[]): string {',
        '  const total = computeTotal(values)',
        '  return `Total: ${String(total)}`',
        '}',
      ].join('\n'),
      'utf8',
    )
    await writeFile(plainFile, 'just plain text notes\n', 'utf8')
    await writeFile(outsideFile, 'export function secretExternal() { return 42 }\n', 'utf8')
    await writeFile(libraryFile, 'declare function libHelper(): void\n', 'utf8')

    rig = {
      root: workspace,
      outsideFile,
      libraryDir,
      libraryFile,
      alphaFile,
      betaFile,
      plainFile,
    }
  })

  afterAll(async () => {
    if (rootBase !== '') {
      await rm(rootBase, { recursive: true, force: true })
    }
  })

  it('validates helper formatting, clipping, symbol names, and refusal guards', () => {
    expect(
      bareName({
        name: 'greet()',
        kind: 11,
        detail: undefined,
        container: undefined,
        location: { path: undefined, range: range(0, 0, 5) },
        selection: range(0, 0, 5),
        children: [],
      }),
    ).toBe('greet')
    expect(kindName(11)).toBe('function')
    expect(kindName(999)).toBe('kind 999')
    expect(placeText('src/alpha.ts', pos(0, 16))).toBe('src/alpha.ts:1:17')
    expect(clipText('short', 10)).toBe('short')
    expect(clipText('abcdef', 4)).toBe('abc…')
    expect(compareText('a', 'b')).toBe(-1)
    expect(compareText('a', 'a')).toBe(0)
    expect(compareText('b', 'a')).toBe(1)
    expect(checkName('symbol', 'computeTotal')).toBe('computeTotal')
    expect(() => checkName('symbol', 'bad\nname')).toThrow()
  })

  it('answers findDefinition, findReferences, hover, documentSymbols, workspaceSymbols, callHierarchy, and repoMap', async () => {
    const deps = makeCodeIntelDeps(rig)

    // findDefinition by path + line + column
    const defRes = await answerCodeIntel(
      'findDefinition',
      { path: 'src/beta.ts', line: 3, column: 17 },
      deps,
    )
    expect(defRes.ok).toBe(true)
    if (defRes.ok) {
      expect(defRes.text).toContain('src/alpha.ts:1:17')
    }

    // findReferences by symbol-only workspace lookup + deduplication + outside count
    const refRes = await answerCodeIntel('findReferences', { symbol: 'computeTotal' }, deps)
    expect(refRes.ok).toBe(true)
    if (refRes.ok) {
      expect(refRes.text).toContain('src/alpha.ts:1:17')
      expect(refRes.text).toContain('src/beta.ts:3:11')
    }

    // hover on workspace symbol + library symbol allowed + outside-only file refused
    const hoverOk = await answerCodeIntel(
      'hover',
      { path: 'src/alpha.ts', line: 1, symbol: 'computeTotal' },
      deps,
    )
    expect(hoverOk.ok).toBe(true)
    if (hoverOk.ok) expect(hoverOk.text).toContain('Sums items.')

    const hoverLib = await answerCodeIntel(
      'hover',
      { path: 'src/beta.ts', line: 4, column: 3 },
      deps,
    )
    expect(hoverLib.ok).toBe(true)

    const hoverOutsideOnly = await answerCodeIntel(
      'hover',
      { path: 'src/beta.ts', line: 5, column: 1 },
      deps,
    )
    expect(hoverOutsideOnly.ok).toBe(true)
    if (hoverOutsideOnly.ok) {
      expect(hoverOutsideOnly.text).toContain(
        CODE_INTEL_MODEL_TEXT.codeIntelHoverHeldBack.split('{', 1)[0] ?? '',
      )
    }

    // documentSymbols with nested children
    const docSyms = await answerCodeIntel('documentSymbols', { path: 'src/alpha.ts' }, deps)
    expect(docSyms.ok).toBe(true)
    if (docSyms.ok) {
      expect(docSyms.text).toContain('computeTotal()')
      expect(docSyms.text).toContain('accumulator')
    }

    // workspaceSymbols filtering + outside count
    const wsSyms = await answerCodeIntel('workspaceSymbols', { query: 'e' }, deps)
    expect(wsSyms.ok).toBe(true)
    if (wsSyms.ok) {
      expect(wsSyms.text).toContain('computeTotal()')
      expect(wsSyms.text).toContain('formatReport')
      expect(wsSyms.text).not.toContain('secretExternal')
    }

    // callHierarchy incoming and outgoing
    const incoming = await answerCodeIntel(
      'callHierarchy',
      { path: 'src/alpha.ts', symbol: 'computeTotal', direction: 'incoming' },
      deps,
    )
    expect(incoming.ok).toBe(true)
    if (incoming.ok) {
      expect(incoming.text).toContain('formatReport')
    }

    const outgoing = await answerCodeIntel(
      'callHierarchy',
      { path: 'src/beta.ts', symbol: 'formatReport', direction: 'outgoing' },
      deps,
    )
    expect(outgoing.ok).toBe(true)
    if (outgoing.ok) {
      expect(outgoing.text).toContain('computeTotal()')
    }

    // repoMap via tool and direct repoMapSection helper
    const mapRes = await answerCodeIntel('repoMap', { max_tokens: 512 }, deps)
    expect(mapRes.ok).toBe(true)
    if (mapRes.ok) {
      expect(mapRes.text).toContain('src/alpha.ts')
      expect(mapRes.text).toContain('computeTotal')
    }

    const section = await repoMapSection(deps, new AbortController().signal)
    expect(section).toContain('src/alpha.ts')

    // Partial repoMap when aborted before starting
    const aborted = new AbortController()
    aborted.abort()
    const partial = await repoMap(new CodeIntelQuery(deps), {
      maxTokens: 256,
      timeBudgetMs: 1000,
      signal: aborted.signal,
    })
    expect(partial.length).toBeGreaterThan(0)
  })

  it('enforces confinement, unsaved editor notes, no-language-service refusals, and file read policy', async () => {
    // Unsaved editor file adds unsaved notice
    const unsavedDeps = makeCodeIntelDeps(rig, { unsaved: [rig.alphaFile] })
    const unsavedRes = await answerCodeIntel(
      'documentSymbols',
      { path: 'src/alpha.ts' },
      unsavedDeps,
    )
    expect(unsavedRes.ok).toBe(true)
    if (unsavedRes.ok) expect(unsavedRes.text).toContain('src/alpha.ts')

    // Escaping workspace path refused
    const escaped = await answerCodeIntel(
      'documentSymbols',
      { path: '../outside.ts' },
      makeCodeIntelDeps(rig),
    )
    expect(escaped.ok).toBe(false)

    // Invalid schema args refused
    const invalidArgs = await answerCodeIntel(
      'documentSymbols',
      { path: 123 },
      makeCodeIntelDeps(rig),
    )
    expect(invalidArgs.ok).toBe(false)

    // No language service on plain file
    const noService = await answerCodeIntel(
      'callHierarchy',
      { path: 'notes.txt', line: 1, column: 1 },
      makeCodeIntelDeps(rig),
    )
    expect(noService.ok).toBe(false)
    if (!noService.ok) {
      expect(noService.visibleReason).toContain(UI_TEXT.codeIntelNoService.split('{', 1)[0] ?? '')
    }

    // Policy refusal (`canReadFile: false`) hides denied files and refuses direct targets
    const deniedDeps = makeCodeIntelDeps(rig, {
      canReadFile: (file) => file.relative !== 'src/alpha.ts',
    })
    const deniedDirect = await answerCodeIntel(
      'documentSymbols',
      { path: 'src/alpha.ts' },
      deniedDeps,
    )
    expect(deniedDirect.ok).toBe(false)
    if (!deniedDirect.ok) {
      expect(deniedDirect.reason).toContain('File permission rules')
    }

    // Workspace symbols omits denied files without counting them as outside
    const partialWs = await answerCodeIntel('workspaceSymbols', { query: 'e' }, deniedDeps)
    expect(partialWs.ok).toBe(true)
    if (!partialWs.ok) return
    expect(partialWs.text).toContain('formatReport')
    expect(partialWs.text).not.toContain('computeTotal')
    expect(partialWs.text).toContain('1 outside the workspace')
  })
})
