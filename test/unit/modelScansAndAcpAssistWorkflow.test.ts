import { mkdtemp, mkdir, rm, symlink } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createModelScanner,
  diffScans,
  scanDiffLines,
  type ModelScan,
  type ScanStore,
} from '../../src/host/providers/modelScans'
import type { ProviderEntry, ProviderModelRow } from '../../src/host/providers/providerPorts'
import {
  confinedGlob,
  costField,
  foldChildCost,
  newTally,
  pathRefusal,
  settleCost,
} from '../../src/core/backends/modelapi/acpAssist'
import type { ToolContext } from '../../src/core/backends/modelapi/tools'
import { createToolIo } from '../../src/host/backend/toolIo'
import { UI_TEXT } from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'

const tempDirs: string[] = []

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
  }
})

function makeRow(id: string, priceFingerprint: string): ProviderModelRow {
  return {
    id,
    label: id,
    toolCapable: true,
    vision: false,
    reasoning: false,
    context: 128_000,
    priceFingerprint,
    isFree: false,
    isLocal: false,
  }
}

function makeProvider(id: string): ProviderEntry {
  return {
    id,
    preset: 'openrouter',
    address: 'https://openrouter.ai/api/v1',
    auth: 'apiKey',
    models: ['meta/muse'],
  }
}

function makeStore(initial: readonly ModelScan[] = []): ScanStore & {
  readSaved: () => readonly ModelScan[]
} {
  let stored: readonly ModelScan[] = [...initial]
  return {
    load: () => Promise.resolve(stored),
    save: (scans) => {
      stored = [...scans]
      return Promise.resolve()
    },
    readSaved: () => stored,
  }
}

function makeToolContext(
  workspaceRoot: string,
  realPathOverride?: ToolContext['io']['realPath'],
): ToolContext {
  const baseIo = createToolIo({
    workspaceRoot,
    platform: process.platform,
    listFiles: () => Promise.resolve([]),
    systemRoot: process.env['SystemRoot'],
    env: () => process.env,
    searchWorkerPath: path.join(workspaceRoot, 'unused.js'),
    log: () => {
      // Sink.
    },
    unsavedFiles: () => [],
  })
  return {
    workspaceRoot,
    platform: process.platform,
    seen: new Map(),
    provisionalSeen: new Map(),
    io: realPathOverride === undefined ? baseIo : { ...baseIo, realPath: realPathOverride },
  }
}

describe('modelScans and acpAssist real-code workflows', () => {
  it('diffs scans, serves fresh caches, joins concurrent scans, invalidates on staleness/catalogue, and cancels safely', async () => {
    const rowA = makeRow('alpha', '1:2')
    const rowB = makeRow('beta', '3:4')
    const rowBRepriced = makeRow('beta', '5:6')
    const rowC = makeRow('gamma', '1:1')

    const diff = diffScans([rowA, rowB], [rowBRepriced, rowC])
    expect(diff).toEqual({ added: ['gamma'], removed: ['alpha'], repriced: ['beta'] })
    expect(scanDiffLines(diff)).toHaveLength(3)
    expect(scanDiffLines({ added: [], removed: [], repriced: [] })).toEqual([])

    const store = makeStore()
    let nowMs = 10_000
    let fetchCalls = 0
    let currentRows: readonly ProviderModelRow[] = [rowA, rowB]
    let releaseFetch: (() => void) | undefined
    let shouldFailFetch = false

    const scanner = createModelScanner({
      store,
      now: () => nowMs,
      staleMs: 5000,
      credentialFor: () => Promise.resolve('secret-key'),
      fetch: {
        fetchModels: async (_entry, _cred, signal) => {
          fetchCalls += 1
          if (releaseFetch !== undefined) {
            await new Promise<void>((resolve, reject) => {
              const finish = releaseFetch
              releaseFetch = () => {
                finish?.()
                resolve()
              }
              signal?.addEventListener(
                'abort',
                () => {
                  reject(new DOMException('Aborted', 'AbortError'))
                },
                { once: true },
              )
            })
          }
          if (shouldFailFetch) throw new Error('upstream 503')
          return { rows: currentRows }
        },
      },
    })

    const provider = makeProvider('prov-1')

    // 1. Initial scan fetches, saves, and has no diff.
    const first = await scanner.scan(provider, { catalogue: 'cat-1' })
    expect(first).toEqual({ rows: [rowA, rowB], diff: undefined, fromCache: false })
    expect(fetchCalls).toBe(1)

    // 2. Fresh cache hit does not fetch again.
    nowMs = 12_000
    const cached = await scanner.scan(provider, { catalogue: 'cat-1' })
    expect(cached).toEqual({ rows: [rowA, rowB], diff: undefined, fromCache: true })
    expect(fetchCalls).toBe(1)

    // 3. Catalogue mismatch stales cache and computes diff against previous rows.
    currentRows = [rowBRepriced, rowC]
    const updated = await scanner.scan(provider, { catalogue: 'cat-2' })
    expect(updated.fromCache).toBe(false)
    expect(updated.diff).toEqual({ added: ['gamma'], removed: ['alpha'], repriced: ['beta'] })
    expect(fetchCalls).toBe(2)

    // 4. Refresh forces a live scan even while fresh; concurrent calls join the same running scan.
    let didRelease = false
    releaseFetch = () => {
      didRelease = true
    }
    const pendingA = scanner.scan(provider, { refresh: true, catalogue: 'cat-2' })
    const pendingB = scanner.scan(provider, { refresh: true, catalogue: 'cat-2' })
    expect(pendingA).toBe(pendingB)
    expect(scanner.cancelScan('missing-provider')).toBe(false)
    // Cancel in-flight scan -> returns previous cached rows without overwriting store.
    expect(scanner.cancelScan(provider.id)).toBe(true)
    const cancelledOutcome = await pendingA
    expect(cancelledOutcome.fromCache).toBe(true)
    expect(cancelledOutcome.rows).toEqual([rowBRepriced, rowC])
    expect(didRelease).toBe(false)

    // 5. Uncancelled fetch failure propagates honestly after staleness expiry.
    releaseFetch = undefined
    nowMs = 50_000
    shouldFailFetch = true
    await expect(scanner.scan(provider, { catalogue: 'cat-2' })).rejects.toThrow('upstream 503')
  })

  it('formats pathRefusal, confines globs with alias realPath fallback, and settles/folds cost tallies', async () => {
    // 1. pathRefusal covers non-outside errors, plain outside_workspace, and link-escape clause.
    const generic = pathRefusal({ reason: 'not readable' })
    expect(generic.output).toBe('Error: not readable')
    expect(generic.refusalCode).toBeUndefined()

    const outside = pathRefusal(
      { reason: 'path is outside root', code: 'outside_workspace' },
      '../etc',
    )
    expect(outside.refusalCode).toBe('outside_workspace')
    expect(outside.visibleOutput).toBe(UI_TEXT.acpOutsideWorkspaceRefused)
    expect(outside.failureReason).toContain('../etc')

    const linkEscape = pathRefusal(
      { reason: 'target leads outside the workspace through a link', code: 'outside_workspace' },
      'link/secret',
    )
    expect(linkEscape.refusalCode).toBe('outside_workspace')
    expect(linkEscape.failureReason).toContain('link/secret')

    // 2. confinedGlob on real temp directories, alias realPath resolution, outside rejection, and coded/uncoded errors.
    const root = await mkdtemp(path.join(os.tmpdir(), 'muse-acp-assist-'))
    const outsideDir = await mkdtemp(path.join(os.tmpdir(), 'muse-acp-outside-'))
    tempDirs.push(root, outsideDir)
    const subDir = path.join(root, 'src', 'core')
    await mkdir(subDir, { recursive: true })

    const ctx = makeToolContext(root)
    expect(await confinedGlob(undefined, ctx)).toEqual({ ok: true, glob: undefined })
    expect(await confinedGlob('src/**/*.ts', ctx)).toEqual({ ok: true, glob: 'src/**/*.ts' })

    // Alias spelling that fails lexical containment resolves back inside via realPath.
    const aliasCtx = makeToolContext(root, (target) => {
      if (target === root) return Promise.resolve(root)
      if (target.includes('ALIAS_ROOT')) return Promise.resolve(subDir)
      return Promise.resolve(outsideDir)
    })
    const aliasResult = await confinedGlob(path.join(outsideDir, 'ALIAS_ROOT', '*.ts'), aliasCtx)
    expect(aliasResult).toEqual({ ok: true, glob: 'src/core/*.ts' })

    // Outside realPath stays refused.
    const outsideResult = await confinedGlob(path.join(outsideDir, '*.ts'), aliasCtx)
    expect(outsideResult.ok).toBe(false)

    // Coded ENOENT error falls back to the lexical refusal; non-coded error rethrows.
    const enoentCtx = makeToolContext(root, () => {
      const err: NodeJS.ErrnoException = new Error('missing')
      err.code = 'ENOENT'
      return Promise.reject(err)
    })
    const enoentRes = await confinedGlob(path.join(outsideDir, '*.ts'), enoentCtx)
    expect(enoentRes.ok).toBe(false)

    const boomCtx = makeToolContext(root, () => Promise.reject(new Error('unexpected io crash')))
    await expect(confinedGlob(path.join(outsideDir, '*.ts'), boomCtx)).rejects.toThrow(
      'unexpected io crash',
    )

    // Optional symlink check when permitted on the host OS.
    const linkPath = path.join(root, 'linked')
    try {
      await symlink(outsideDir, linkPath, 'junction')
      const linkRes = await confinedGlob('linked/*.ts', ctx)
      expect(linkRes.ok).toBe(true)
    } catch {
      // Symlink creation may require elevation on locked-down Windows hosts.
    }

    // 3. CostTally: reported, computed, foldChildCost delta + downgrade, and unpriced hiding.
    const parent = newTally()
    expect(costField(parent)).toEqual({
      cost: { usd: Usd.from(0).toAmount(), certainty: 'reported' },
    })

    settleCost(
      parent,
      { input_tokens: 100, output_tokens: 50, provider_cost_usd: Usd.from(0.0025).toAmount() },
      Usd.from(0.0025).toAmount(),
      { policy: { pricing: { kind: 'priced' } } },
      false,
    )
    expect(costField(parent)).toEqual({
      cost: { usd: Usd.from(0.0025).toAmount(), certainty: 'reported' },
    })

    const child = newTally()
    settleCost(
      child,
      { input_tokens: 200, output_tokens: 100 },
      Usd.from(0.001).toAmount(),
      { policy: { pricing: { kind: 'priced' } } },
      false,
    )
    const mark1 = foldChildCost(parent, child, Usd.from(0).toAmount())
    expect(mark1).toBe(Usd.from(0.001).toAmount())
    expect(costField(parent)).toEqual({
      cost: { usd: Usd.from(0.0035).toAmount(), certainty: 'computed' },
    })
    // Re-folding with the returned mark adds zero delta.
    expect(foldChildCost(parent, child, mark1)).toBe(mark1)
    expect(costField(parent)).toEqual({
      cost: { usd: Usd.from(0.0035).toAmount(), certainty: 'computed' },
    })

    // Local/plan/ambiguous hides the tally so partial sums are never displayed.
    settleCost(
      child,
      { input_tokens: 10, output_tokens: 5 },
      Usd.from(0).toAmount(),
      { policy: { pricing: { kind: 'local' } } },
      false,
    )
    expect(costField(child)).toEqual({})
    foldChildCost(parent, child, mark1)
    expect(costField(parent)).toEqual({})
  })
})
