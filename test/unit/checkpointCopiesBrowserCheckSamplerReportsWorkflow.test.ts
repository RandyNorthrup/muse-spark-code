import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { BrowserCheckReport, BrowserChecker } from '../../src/core/browser/browserRun'
import type { Owner, WriteRecord } from '../../src/core/checkpoints/toolWrites'
import { finalizeReport } from '../../src/core/reporting/render/canonical'
import type { ReportLocalePort } from '../../src/core/reporting/render/display'
import {
  MachineResourceSampler,
  type MachineSamplerPort,
  type ResourceOptionalProbes,
} from '../../src/core/resources/sampler/machineSampler'
import { CheckpointCopies } from '../../src/host/checkpoints/checkpointCopies'
import { WriteJournal } from '../../src/host/checkpoints/writeJournal'
import { ideBrowserCheckTools } from '../../src/host/ide/browserCheckTool'
import type { Logger } from '../../src/host/logger'
import { createReportsHost } from '../../src/runtime/reporting/reportsHost'
import {
  CHECKPOINT_BLOBS_DIR,
  CHECKPOINT_COPY_GRACE_MS,
  CHECKPOINT_JOURNAL_FILE,
  CHECKPOINT_WRITES_DIR,
  MODEL_TEXT,
  REPORT_FORMAT_VERSION,
  RESOURCE_TREE_SAMPLE_MS,
  UI_TEXT,
} from '../../src/shared/constants'
import type { ReportDocument } from '../../src/shared/reportSchema'
import type { ResourceSettings } from '../../src/shared/resources'

const tempRoots: string[] = []

afterEach(async () => {
  for (const dir of tempRoots.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

function compareStrings(a: string, b: string): number {
  return a.localeCompare(b)
}

function makeLogger(): { readonly log: Logger; readonly messages: string[] } {
  const messages: string[] = []
  const push = (level: string) => (msg: string) => {
    messages.push(`${level}:${msg}`)
  }
  return {
    messages,
    log: {
      trace: push('trace'),
      info: push('info'),
      warn: push('warn'),
      error: push('error'),
    },
  }
}

function makeReportDocument(scope: string, asOf: string, note: string): ReportDocument {
  return finalizeReport({
    format: REPORT_FORMAT_VERSION,
    moneyVersion: 2,
    header: {
      kind: 'project',
      scope,
      asOf,
      generatorVersion: '1.0.0',
      contentHash: '0'.repeat(64),
    },
    needsYou: {
      id: 'needsYou',
      label: 'needsYou',
      sortKey: 'key',
      columns: [{ key: 'status', label: 'status' }],
      rows: [],
      omittedRows: 0,
    },
    sections: [
      {
        id: 'releases',
        label: 'releases',
        sortKey: 'key',
        columns: [{ key: 'status', label: 'status' }],
        rows: [
          {
            key: 'row-1',
            cells: { status: { type: 'text', value: note } },
            sourceIds: ['src-1'],
          },
        ],
        omittedRows: 0,
      },
    ],
    sources: [
      {
        id: 'src-1',
        observedAt: asOf,
        freshness: { state: 'fresh', ageMs: 0 },
        status: 'ok',
        reason: null,
      },
    ],
    footer: { rendererVersion: '1.0.0', icuVersion: '74.1', locale: 'en-US' },
  })
}

describe('CheckpointCopies, ideBrowserCheckTools, MachineResourceSampler, and createReportsHost workflows', () => {
  it('sweeps stale unreferenced checkpoint blobs while retaining live, journaled, grace-period, and torn-tail copies', async () => {
    const storageDir = await mkdtemp(path.join(os.tmpdir(), 'muse-ckpt-copies-'))
    tempRoots.push(storageDir)
    const { log } = makeLogger()
    const copies = new CheckpointCopies(storageDir, log)

    // Missing writes dir is a clean no-op
    await copies.sweep([], [])
    expect(copies.isScanning('inst-a')).toBe(false)

    const instA = 'inst-a'
    const instTorn = 'inst-torn'
    const journalA = new WriteJournal({ storageDir, instance: instA })
    const liveOwner: Owner = { instance: instA, sessionId: 's1', unitKind: 'turn', unitId: 'u1' }
    const retiredOwner: Owner = { instance: instA, sessionId: 's1', unitKind: 'turn', unitId: 'u2' }
    const keptOid = 'a'.repeat(40)
    const liveWriteOid = 'b'.repeat(40)
    const staleOid = 'c'.repeat(40)
    const freshOid = 'd'.repeat(40)

    const intentWrite: WriteRecord = {
      id: 'w1',
      instance: instA,
      seq: 1,
      owner: liveOwner,
      path: 'src/a.ts',
      before: { present: true, oid: keptOid, mode: '100644' },
      after: { present: false },
      createdFolders: [],
      isKept: true,
    }
    const retiredWrite: WriteRecord = {
      id: 'w2',
      instance: instA,
      seq: 2,
      owner: retiredOwner,
      path: 'src/b.ts',
      before: { present: true, oid: staleOid, mode: '100644' },
      after: { present: false },
      createdFolders: [],
      isKept: true,
    }
    await journalA.appendIntent(intentWrite)
    await journalA.appendIntent(retiredWrite)
    await journalA.close()

    const blobsA = path.join(storageDir, CHECKPOINT_WRITES_DIR, instA, CHECKPOINT_BLOBS_DIR)
    await mkdir(blobsA, { recursive: true })
    const oldTime = new Date(Date.now() - CHECKPOINT_COPY_GRACE_MS - 60_000)
    for (const oid of [keptOid, liveWriteOid, staleOid, freshOid]) {
      const file = path.join(blobsA, oid)
      await writeFile(file, oid, 'utf8')
      if (oid !== freshOid) await utimes(file, oldTime, oldTime)
    }

    // Torn-tail instance retains all copies regardless of age
    const tornDir = path.join(storageDir, CHECKPOINT_WRITES_DIR, instTorn)
    const blobsTorn = path.join(tornDir, CHECKPOINT_BLOBS_DIR)
    await mkdir(blobsTorn, { recursive: true })
    await writeFile(path.join(tornDir, CHECKPOINT_JOURNAL_FILE), '{"broken":', 'utf8')
    const tornBlob = path.join(blobsTorn, 'e'.repeat(40))
    await writeFile(tornBlob, 'keep', 'utf8')
    await utimes(tornBlob, oldTime, oldTime)

    // Invalid instance folder name is skipped cleanly
    await mkdir(path.join(storageDir, CHECKPOINT_WRITES_DIR, 'bad folder!'), { recursive: true })

    const liveWrite: WriteRecord = {
      id: 'w3',
      instance: instA,
      seq: 3,
      owner: liveOwner,
      path: 'src/c.ts',
      before: { present: false },
      after: { present: true, oid: liveWriteOid, mode: '100644' },
      createdFolders: [],
      isKept: true,
    }
    await copies.sweep([retiredOwner], [liveWrite])
    await copies.close()

    const remainingRaw = await readdir(blobsA)
    const remainingA = remainingRaw.toSorted(compareStrings)
    expect(remainingA).toEqual([keptOid, liveWriteOid, freshOid].toSorted(compareStrings))
    expect(await readdir(blobsTorn)).toEqual(['e'.repeat(40)])
  })

  it('enforces ideBrowserCheckTools offering, confirmation, scope-change, cancellation, and report formatting', async () => {
    let isOffered = false
    let extraHosts: string[] = []
    let isAllowed = true
    let shouldRevokeAfterConfirm = false
    let shouldChangeHostsAfterConfirm = false
    let shouldRevokeAfterCheck = false
    const okBrowserResult: Awaited<ReturnType<BrowserChecker>> = {
      ok: true,
      report: {
        finalUrl: 'https://example.com/',
        consoleErrors: { shown: [], more: 0 },
        failedRequests: { shown: [], more: 0 },
        blockedRequests: { shown: [], more: 0 },
        screenshot: undefined,
      } satisfies BrowserCheckReport,
    }
    let checkerResult: Awaited<ReturnType<BrowserChecker>> = okBrowserResult
    const admissionSeen: string[] = []
    const { log, messages } = makeLogger()

    const deps = {
      isOffered: () => isOffered,
      extraHosts: () => extraHosts,
      confirm: () => {
        if (shouldRevokeAfterConfirm) isOffered = false
        if (shouldChangeHostsAfterConfirm) extraHosts = ['docs.example.com']
        return Promise.resolve(isAllowed)
      },
      check: (
        _request: Parameters<BrowserChecker>[0],
        admission: Parameters<BrowserChecker>[1],
      ) => {
        admissionSeen.push(admission())
        if (shouldRevokeAfterCheck) isOffered = false
        return Promise.resolve(checkerResult)
      },
      log,
    }

    expect(ideBrowserCheckTools(deps)).toEqual([])
    isOffered = true
    const tools = ideBrowserCheckTools(deps)
    expect(tools.length).toBe(1)
    const tool = tools[0]
    if (tool === undefined) throw new Error('expected browser check tool')

    const ac = new AbortController()
    // Invalid args refused before modal
    await expect(tool.call({ url: 'not-a-url' }, ac.signal)).rejects.toThrow()

    // Declined modal logs and throws declined
    isAllowed = false
    await expect(tool.call({ url: 'https://example.com/' }, ac.signal)).rejects.toThrow(
      MODEL_TEXT.browserCheckDeclined,
    )
    expect(messages.some((m) => m.includes('declined'))).toBe(true)

    // Revoked offering after confirm throws notOffered
    isAllowed = true
    shouldRevokeAfterConfirm = true
    await expect(tool.call({ url: 'https://example.com/' }, ac.signal)).rejects.toThrow(
      MODEL_TEXT.browserCheckNotOffered,
    )
    shouldRevokeAfterConfirm = false
    isOffered = true

    // Changed extraHosts after confirm throws scopeChanged
    shouldChangeHostsAfterConfirm = true
    await expect(tool.call({ url: 'https://example.com/' }, ac.signal)).rejects.toThrow(
      MODEL_TEXT.browserCheckScopeChanged,
    )
    shouldChangeHostsAfterConfirm = false
    extraHosts = []

    // Checker failure surfaces browserRefusal text
    checkerResult = { ok: false, failure: { kind: 'runtimeMissing' } }
    await expect(tool.call({ url: 'https://example.com/' }, ac.signal)).rejects.toThrow()

    // Revoked after check throws notOffered
    checkerResult = okBrowserResult
    shouldRevokeAfterCheck = true
    await expect(tool.call({ url: 'https://example.com/' }, ac.signal)).rejects.toThrow(
      MODEL_TEXT.browserCheckNotOffered,
    )
    shouldRevokeAfterCheck = false
    isOffered = true

    // Happy path formats report text
    const output = await tool.call({ url: 'https://example.com/' }, ac.signal)
    expect(output).toContain('https://example.com/')
    expect(admissionSeen).toContain('ok')
  })

  it('samples CPU, Linux/Darwin memory, PSI pressure, cached optional probes, and error fallbacks in MachineResourceSampler', async () => {
    let nowMs = 1000
    let platform: NodeJS.Platform = 'linux'
    let totalMem = 16_000_000_000
    let freeMem = 8_000_000_000
    let availMem: number | null = 6_000_000_000
    let cpuIdle = 500
    let gpuCalls = 0
    let diskCalls = 0
    let shouldFailProbeLoad = true
    const resets: string[] = []
    let disposed = 0
    let settings: ResourceSettings = {
      enabled: true,
      cpuMaxPercent: 80,
      memoryMaxPercent: 80,
      memoryMinFreeGiB: null,
      gpuMaxPercent: 85,
      diskBusyMaxPercent: 85,
      diskMinFreeGiB: null,
      relocate: 'paired',
    }

    const probes: ResourceOptionalProbes = {
      gpu: () => {
        gpuCalls += 1
        return Promise.resolve(42)
      },
      disk: () => {
        diskCalls += 1
        return Promise.resolve(18)
      },
      reset: (kind) => {
        resets.push(kind)
      },
    }

    const port: MachineSamplerPort = {
      get platform() {
        return platform
      },
      now: () => nowMs,
      cpus: () => {
        cpuIdle += 50
        return [{ times: { user: 100, nice: 0, sys: 50, idle: cpuIdle, irq: 0 } }]
      },
      totalMemory: () => totalMem,
      freeMemory: () => freeMem,
      availableMemory: () => availMem,
      dispose: () => {
        disposed += 1
      },
      read: (file) => {
        if (file === '/proc/pressure/cpu') {
          return Promise.resolve('some avg10=12.50 avg60=5.00 avg300=1.00 total=100\n')
        }
        if (file === '/proc/pressure/memory') {
          return Promise.resolve(
            'some avg10=3.00 avg60=1.00 avg300=0.50 total=10\nfull avg10=1.25 avg60=0.50 avg300=0.10 total=5\n',
          )
        }
        return Promise.reject(new Error('ENOENT'))
      },
      loadOptionalProbes: () =>
        shouldFailProbeLoad
          ? Promise.reject(new Error('probe unavailable'))
          : Promise.resolve(probes),
    }

    const sampler = new MachineResourceSampler(port, () => settings)
    // Concurrent sample() deduplicates via pending promise; probe load failure returns null and clears cache for retry
    const [s1, s1Dup] = await Promise.all([sampler.sample(), sampler.sample()])
    expect(s1).toEqual(s1Dup)
    expect(s1.gpuPercent).toBeNull()
    expect(s1.pressure?.cpuSomePercent).toBe(12.5)
    expect(s1.pressure?.memoryFullPercent).toBe(1.25)

    // Advance past disk & gpu intervals with probes working -> loads probes and caches value
    shouldFailProbeLoad = false
    nowMs += RESOURCE_TREE_SAMPLE_MS + 100
    const s2 = await sampler.sample()
    expect(s2.gpuPercent).toBe(42)
    expect(s2.diskBusyPercent).toBe(18)
    expect(gpuCalls).toBe(1)
    expect(diskCalls).toBe(1)

    // Within cache interval reuses cached GPU reading
    nowMs += 100
    const s3 = await sampler.sample()
    expect(s3.gpuPercent).toBe(42)
    expect(gpuCalls).toBe(1)

    // Disabling optional probes resets them and returns null
    settings = { ...settings, gpuMaxPercent: null, diskBusyMaxPercent: null }
    const s4 = await sampler.sample()
    expect(s4.gpuPercent).toBeNull()
    expect(s4.diskBusyPercent).toBeNull()
    expect(resets).toContain('gpu')
    expect(resets).toContain('disk')

    // Darwin branch uses availableMemory directly; zero totalMemory yields null percentages
    platform = 'darwin'
    const sDarwin = await sampler.sample()
    expect(sDarwin.pressure).toBeNull()
    expect(sDarwin.memoryAvailableBytes).toBe(availMem)

    totalMem = 0
    freeMem = 100
    availMem = 200
    const sZero = await sampler.sample()
    expect(sZero.memoryTotalBytes).toBeNull()
    expect(sZero.memoryUsedPercent).toBeNull()

    sampler.dispose()
    expect(disposed).toBe(1)
  })

  it('exercises createReportsHost run, history, get, compare, open, authorization, and integrity guards', async () => {
    const asOf1 = '2026-12-09T10:00:00Z'
    const asOf2 = '2026-12-09T11:00:00Z'
    const doc1 = makeReportDocument('workspace-alpha', asOf1, 'ok')
    const doc2 = makeReportDocument('workspace-alpha', asOf2, 'stale')
    const otherScopeDoc = makeReportDocument('workspace-beta', asOf2, 'ok')
    const savedMap = new Map<string, ReportDocument>([
      ['rep-1', doc1],
      ['rep-2', doc2],
      ['rep-other', otherScopeDoc],
    ])
    const opened: { format: string; text: string }[] = []
    let isAuthorized = true
    let hasHistory = true
    let hasGenerate = true
    let hasCompare = true
    let generateMode: 'ok' | 'notFound' | 'mismatch' = 'ok'
    let shouldTamperDiff = false
    const ac = new AbortController()

    const localePort: ReportLocalePort = {
      textForLocale: () => UI_TEXT,
    }
    const buildHost = () =>
      createReportsHost({
        workspaceKey: 'ws_alpha',
        authorize: () => Promise.resolve(isAuthorized),
        open: (text, format) => {
          opened.push({ format, text })
          return Promise.resolve()
        },
        text: UI_TEXT,
        services: {
          ...(hasGenerate && {
            generate: (options) => {
              if (generateMode === 'notFound') {
                return Promise.resolve({ status: 'notFound', id: 'missing', nearest: [] })
              }
              const doc =
                generateMode === 'mismatch'
                  ? otherScopeDoc
                  : makeReportDocument(options.scope, options.asOf, 'ok')
              return Promise.resolve({ status: 'generated', document: doc })
            },
          }),
          ...(hasHistory && {
            history: {
              list: () =>
                Promise.resolve([
                  { id: 'rep-1', header: doc1.header },
                  { id: 'rep-2', header: doc2.header },
                ]),
              get: (_kind, id) => {
                const found = savedMap.get(id)
                return found === undefined
                  ? Promise.reject(new Error('not found'))
                  : Promise.resolve(found)
              },
              save: (document) => {
                savedMap.set('rep-saved', document)
                return Promise.resolve()
              },
            },
          }),
          ...(hasCompare && {
            compare: (before, after) => ({
              from: shouldTamperDiff ? after.header : before.header,
              to: after.header,
              sections: [
                {
                  id: 'releases',
                  label: 'releases',
                  added: [],
                  removed: [],
                  changed: [],
                  unchangedRows: 1,
                },
              ],
            }),
          }),
        },
        now: () => asOf1,
        locale: 'en-US',
        theme: {
          background: '#ffffff',
          foreground: '#111111',
          muted: '#666666',
          border: '#cccccc',
          accent: '#0055cc',
        },
        localePort,
        keepHistory: true,
        readSaved: () => Promise.resolve(doc1),
        writeOut: () => Promise.resolve(),
        stdout: () => undefined,
        stderr: () => undefined,
        signal: ac.signal,
      })

    const host = buildHost()
    const runOptions = {
      kind: 'project' as const,
      asOf: asOf1,
      scope: 'workspace-alpha',
      full: false,
      network: false,
      failOn: [],
    }

    // Run happy path + saves to history
    const runOk = await host.run({ workspaceKey: 'ws_alpha', options: runOptions })
    expect(runOk.status).toBe('generated')
    expect(savedMap.has('rep-saved')).toBe(true)

    // Wrong workspace key fails authorization
    const badAuth = await host.run({ workspaceKey: 'ws_other', options: runOptions })
    expect(badAuth.status).toBe('failed')

    // notFound and mismatched document fail
    generateMode = 'notFound'
    const notFoundRun = await host.run({ workspaceKey: 'ws_alpha', options: runOptions })
    expect(notFoundRun.status).toBe('failed')
    generateMode = 'mismatch'
    const mismatchRun = await host.run({ workspaceKey: 'ws_alpha', options: runOptions })
    expect(mismatchRun.status).toBe('failed')
    generateMode = 'ok'

    // History, get, compare, open happy paths
    const listed = await host.history({ workspaceKey: 'ws_alpha', kind: 'project' })
    expect(listed.status).toBe('listed')
    if (listed.status === 'listed') expect(listed.entries.length).toBe(2)

    const retrieved = await host.get({ workspaceKey: 'ws_alpha', kind: 'project', id: 'rep-1' })
    expect(retrieved.status).toBe('retrieved')

    const compared = await host.compare({
      workspaceKey: 'ws_alpha',
      kind: 'project',
      fromId: 'rep-1',
      toId: 'rep-2',
    })
    expect(compared.status).toBe('compared')

    // Different scopes fail compare
    const badScopeCompare = await host.compare({
      workspaceKey: 'ws_alpha',
      kind: 'project',
      fromId: 'rep-1',
      toId: 'rep-other',
    })
    expect(badScopeCompare.status).toBe('failed')

    // Tampered compare diff fails
    shouldTamperDiff = true
    const tampered = await host.compare({
      workspaceKey: 'ws_alpha',
      kind: 'project',
      fromId: 'rep-1',
      toId: 'rep-2',
    })
    expect(tampered.status).toBe('failed')
    shouldTamperDiff = false

    // Open renders real markdown and passes to deps.open
    const openedRes = await host.open({ document: doc1, format: 'md' })
    expect(openedRes).toEqual({ status: 'opened' })
    expect(opened.length).toBe(1)
    expect(opened[0]?.format).toBe('md')

    // Missing services fail explicitly
    hasGenerate = false
    hasHistory = false
    hasCompare = false
    const bareHost = buildHost()
    const bareRun = await bareHost.run({ workspaceKey: 'ws_alpha', options: runOptions })
    expect(bareRun.status).toBe('failed')
    const bareHistory = await bareHost.history({ workspaceKey: 'ws_alpha', kind: 'project' })
    expect(bareHistory.status).toBe('failed')
    const bareCompare = await bareHost.compare({
      workspaceKey: 'ws_alpha',
      kind: 'project',
      fromId: 'a',
      toId: 'b',
    })
    expect(bareCompare.status).toBe('failed')
    hasGenerate = true
    hasHistory = true
    hasCompare = true

    // Aborted signal returns generic failure text
    isAuthorized = false
    const deniedGet = await host.get({ workspaceKey: 'ws_alpha', kind: 'project', id: 'rep-1' })
    expect(deniedGet.status).toBe('failed')
    isAuthorized = true
    ac.abort()
    const aborted = await host.open({ document: doc1, format: 'text' })
    expect(aborted).toEqual({ status: 'failed', reason: UI_TEXT.reportUi.generationFailed })
  })
})
