import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import * as z from 'zod/mini'
import { processGitProcess } from '../../src/host/git'
import { canonicalPath } from '../../src/host/canonicalPath'
import {
  beginTaskCopy,
  canonicalStorage,
  endTaskCopy,
  planWorkerTask,
  removeUnreturnedCopy,
  requireRepository,
  roleGrants,
} from '../../src/host/team/taskCopy'
import {
  LandingJournal,
  hasOpenLanding,
  landingFileAccess,
  parseLandingEntry,
  pruneFinishedLandings,
  scanLandingEntries,
  wholeLanding,
  type LandingRecord,
} from '../../src/host/team/landingJournal'
import { besideStem } from '../../src/host/team/landingWrite'
import { blobId, StagingCopy } from '../../src/host/team/stagingCopy'
import { createTeamJournal } from '../../src/host/team/teamJournal'
import { createWindowAuthority } from '../../src/host/team/windowIdentity'
import { TeamGitError, type TeamGit } from '../../src/core/team/teamGit'
import type { TeamTaskSpec } from '../../src/core/team/teamHostService'
import {
  ATOMIC_TEMPORARY_SUFFIX,
  LANDING_ASIDE_SUFFIX,
  TEAM_LANDING_PART_MAX_BYTES,
} from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'

const createdRoots: string[] = []

afterEach(async () => {
  for (const folder of createdRoots.splice(0)) {
    await rm(folder, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
  }
})

function createTeamGitRunner(): TeamGit {
  const git = processGitProcess()
  return async (args, cwd, input, env) => {
    try {
      return await git(args, {
        cwd,
        env: env ?? process.env,
        ...(input !== undefined && { input }),
      })
    } catch (error: unknown) {
      if (error instanceof Error && 'exitCode' in error && typeof error.exitCode === 'number') {
        throw new TeamGitError(error.exitCode, error.message, args[0] ?? 'git')
      }
      throw error
    }
  }
}

async function initTempRepo() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'muse-team-copy-'))
  createdRoots.push(root)
  const repo = path.join(root, 'repo')
  const storage = path.join(root, 'storage')
  const scratch = path.join(root, 'scratch')
  await mkdir(repo, { recursive: true })
  await mkdir(storage, { recursive: true })
  await mkdir(scratch, { recursive: true })

  const runGit = createTeamGitRunner()
  await runGit(['init', '-b', 'main'], repo)
  await runGit(['config', 'user.name', 'Test User'], repo)
  await runGit(['config', 'user.email', 'test@example.invalid'], repo)
  await writeFile(path.join(repo, 'app.ts'), 'export const version = 1\n', 'utf8')
  await writeFile(path.join(repo, 'readme.md'), '# Demo\n', 'utf8')
  await runGit(['add', '.'], repo)
  await runGit(['commit', '-m', 'initial commit'], repo)
  const head = new TextDecoder().decode(await runGit(['rev-parse', 'HEAD'], repo)).trim()

  return {
    root,
    repo: await canonicalPath(repo),
    storage: await canonicalPath(storage),
    scratch: await canonicalPath(scratch),
    runGit,
    head,
  }
}

function makeTaskSpec(overrides?: Partial<TeamTaskSpec>): TeamTaskSpec {
  return {
    taskId: 'task-copy-1',
    role: { role: 'engineering', pool: [] },
    entry: {
      id: 'entry-1',
      concurrent: 1,
      caps: [],
      agent: {
        kind: 'engine',
        agentId: 'agent-meta-1',
        provider: 'meta',
        model: 'muse-ember-1.0',
        pays: 'subscription',
      },
    },
    brief: 'Update app version',
    files: ['app.ts'],
    parentSessionId: 'parent-1',
    meter: {
      admitRequest: () => {
        // Admitted.
      },
      reserveRequest: () => Promise.resolve(1),
      settleRequest: () => Promise.resolve(),
      noteUsage: () => Promise.resolve(),
      noteWorkspace: () => Promise.resolve(),
    },
    ...overrides,
  }
}

describe('taskCopy and landingJournal real-code workflows over git and TeamJournal', () => {
  it('manages own-branch and read-only task copies, plans charters, commits refs, and detects scratch breaches', async () => {
    const fx = await initTempRepo()
    const storage = canonicalStorage(fx.storage)
    const deps = {
      runGit: fx.runGit,
      platform: process.platform,
      repositoryRoot: () => fx.repo,
      storageRoot: fx.storage,
    }

    expect(requireRepository(deps)).toBe(fx.repo)
    expect(() => requireRepository({ repositoryRoot: () => undefined })).toThrow()

    // Unknown role without full definition and in-place mode are both refused.
    await expect(
      beginTaskCopy(deps, storage, makeTaskSpec({ role: { role: 'custom-incomplete', pool: [] } })),
    ).rejects.toThrow()
    await expect(
      beginTaskCopy(
        deps,
        storage,
        makeTaskSpec({ role: { role: 'engineering', workspace: 'in-place', pool: [] } }),
      ),
    ).rejects.toThrow()

    // Start own-branch copy for implementer, plan worker task, edit file, commit & publish ref.
    const writerSpec = makeTaskSpec({ taskId: 'task-write-1' })
    const writerCopy = await beginTaskCopy(deps, storage, writerSpec)
    expect(writerCopy.mode).toBe('own-branch')
    expect(writerCopy.isNewCopy).toBe(true)

    const grants = roleGrants(writerSpec, writerCopy.builtin)
    expect(grants.groups.length).toBeGreaterThan(0)
    const plan = planWorkerTask(writerSpec, writerCopy, ['read_file', 'edit_file', 'write_file'])
    expect(plan.task.folder).toBe(writerCopy.workspace.folder)
    expect(plan.role.workspaceMode).toBe('own-branch')
    expect(plan.prompt.charter.length).toBeGreaterThan(0)

    await writeFile(
      path.join(writerCopy.workspace.folder, 'app.ts'),
      'export const version = 2\n',
      'utf8',
    )
    const usage = {
      input: 10,
      cachedInput: 0,
      output: 5,
      reasoning: 0,
      modelCalls: 1,
      costUsd: Usd.from(0).toAmount(),
      estimated: false,
    }
    const writerOutcome = await endTaskCopy(deps, storage, {
      spec: writerSpec,
      copy: writerCopy,
      signal: new AbortController().signal,
      report: { status: 'done', summary: 'Bumped version to 2' },
      isCeilingReached: false,
      usage,
    })
    expect(writerOutcome.changedFiles).toEqual(['app.ts'])
    expect(writerOutcome.head).toBeDefined()
    expect(writerOutcome.head).not.toBe(fx.head)

    // Review copy runs read-only at the writer's branch head and catches scratch writes as a breach.
    const reviewSpec = makeTaskSpec({
      taskId: 'task-review-1',
      role: { role: 'code-review', pool: [] },
      reviewOf: writerOutcome,
    })
    const reviewCopy = await beginTaskCopy(deps, storage, reviewSpec)
    expect(reviewCopy.mode).toBe('read-only')
    const reviewPlan = planWorkerTask(reviewSpec, reviewCopy, ['read_file'])
    expect(reviewPlan.task.brief).toContain('Bumped version to 2')
    expect(reviewPlan.role.reportShape).toBe('review')

    await writeFile(path.join(reviewCopy.workspace.folder, 'breach.txt'), 'not allowed', 'utf8')
    const breachOutcome = await endTaskCopy(deps, storage, {
      spec: reviewSpec,
      copy: reviewCopy,
      signal: new AbortController().signal,
      report: { status: 'done', summary: 'Reviewed' },
      isCeilingReached: false,
      usage,
    })
    expect(breachOutcome.report.status).toBe('failed')
    expect(breachOutcome.report.summary).toContain('breach.txt')

    // Unreturned copy cleanup removes a fresh copy and leaves a reopened copy alone.
    const abortedSpec = makeTaskSpec({ taskId: 'task-abort-1' })
    const abortedCopy = await beginTaskCopy(deps, storage, abortedSpec)
    const warnings: string[] = []
    await removeUnreturnedCopy(deps, storage, {
      spec: abortedSpec,
      copy: abortedCopy,
      warn: (msg) => {
        warnings.push(msg)
      },
    })
    expect(warnings).toEqual([])
  })

  it('persists multi-part landing records, recovers/undoes files via landingFileAccess, and prunes finished landings', async () => {
    const fx = await initTempRepo()
    const git = processGitProcess()
    const staging = new StagingCopy(git, process.env, fx.scratch)
    const instanceId = randomUUID()
    const deadInstanceId = randomUUID()
    const ownOwner = { instanceId, startedAt: 1_760_000_000_000 }
    const deadOwner = { instanceId: deadInstanceId, startedAt: 1_760_000_000_000 }
    const ownJournal = createTeamJournal({
      storageDirectory: fx.storage,
      authority: createWindowAuthority(ownOwner, () => Promise.resolve()),
      owner: ownOwner,
      maxRecordBytes: TEAM_LANDING_PART_MAX_BYTES * 4,
      platform: process.platform,
    })
    const foreignJournal = createTeamJournal({
      storageDirectory: fx.storage,
      authority: createWindowAuthority(deadOwner, () => Promise.resolve()),
      owner: deadOwner,
      maxRecordBytes: TEAM_LANDING_PART_MAX_BYTES * 4,
      platform: process.platform,
    })

    const beforeBytes = Buffer.from('export const version = 1\n', 'utf8')
    const afterBytes = Buffer.from('export const version = 99\n', 'utf8')
    const beforeOid = blobId(beforeBytes, fx.head)
    const afterOid = new TextDecoder()
      .decode(await fx.runGit(['hash-object', '-w', '--stdin'], fx.repo, afterBytes))
      .trim()

    const facts = () =>
      Promise.resolve({
        head: fx.head,
        modes: new Map<string, '100644' | '100755' | '120000'>([['app.ts', '100644']]),
        usesFilesystemMode: false,
      })
    const access = landingFileAccess(fx.repo, staging, {
      validateTarget: () => Promise.resolve(),
      facts,
    })

    expect(await access.read('app.ts')).toEqual({ oid: beforeOid, mode: '100644' })
    expect(await access.standing('missing.ts')).toBeNull()

    // Replace app.ts from before -> after via landingFileAccess.
    access.expect([
      { oid: beforeOid, mode: '100644' },
      { oid: afterOid, mode: '100644' },
    ])
    expect(
      await access.replace(
        'app.ts',
        { oid: beforeOid, mode: '100644' },
        { oid: afterOid, mode: '100644' },
        () => Promise.resolve(true),
      ),
    ).toBe(true)
    expect(await readFile(path.join(fx.repo, 'app.ts'), 'utf8')).toBe('export const version = 99\n')

    // Plant orphaned temporary stage and aside files carrying landing bytes; recover cleans them and reverts app.ts.
    const appTarget = path.join(fx.repo, 'app.ts')
    const stageFile = path.join(
      path.dirname(appTarget),
      `${besideStem(appTarget)}.${randomUUID()}${ATOMIC_TEMPORARY_SUFFIX}`,
    )
    const asideFile = path.join(
      path.dirname(appTarget),
      `${besideStem(appTarget)}.${randomUUID()}${LANDING_ASIDE_SUFFIX}`,
    )
    await writeFile(stageFile, afterBytes.subarray(0, 10))
    await writeFile(asideFile, beforeBytes)

    const writtenRecords = new Map<string, LandingRecord>()
    const journal = new LandingJournal({
      read: async (id) => {
        const res = await ownJournal.read(`landing-${id}`, z.unknown())
        return res.kind === 'record' ? res.value : undefined
      },
      write: async (record) => {
        writtenRecords.set(record.id, record)
        await ownJournal.write(`landing-${record.id}`, record, z.unknown())
      },
      writePart: async (_recordId, name, entries) => {
        await ownJournal.write(name, entries, z.unknown())
      },
    })

    const intent = {
      id: 'land-1',
      windowInstanceId: 'win1',
      root: fx.repo,
      head: fx.head,
      snapshotTree: fx.head,
      checkIdentity: 'chk-1',
      status: 'open' as const,
      files: [
        {
          path: 'app.ts',
          before: { oid: beforeOid, mode: '100644' as const },
          after: { oid: afterOid, mode: '100644' as const },
          tasks: ['task-a'],
        },
      ],
      conflicts: [],
    }

    await expect(journal.prepare({ ...intent, status: 'landed' })).rejects.toThrow()
    await expect(
      journal.prepare({ ...intent, files: [...intent.files, ...intent.files] }),
    ).rejects.toThrow()

    await journal.prepare(intent)
    expect(await hasOpenLanding(ownJournal, fx.repo)).toBe(true)

    // Recover removes stage/aside files and rolls app.ts back to beforeBytes.
    const recoverConflicts = await journal.recover(intent, access, () => Promise.resolve(true))
    expect(recoverConflicts).toEqual([])
    expect(await readFile(appTarget, 'utf8')).toBe('export const version = 1\n')
    expect(await hasOpenLanding(ownJournal, fx.repo)).toBe(false)

    // Undo single-task vs shared-file conflict detection.
    await access.replace(
      'app.ts',
      { oid: beforeOid, mode: '100644' },
      { oid: afterOid, mode: '100644' },
      () => Promise.resolve(true),
    )
    const firstFile = intent.files[0]
    if (firstFile === undefined) throw new Error('expected intent file')
    const sharedIntent = {
      ...intent,
      id: 'land-shared',
      files: [{ ...firstFile, tasks: ['task-a', 'task-b'] }],
    }
    const singleUndoConflicts = await journal.undo(sharedIntent, 'task-a', access, () =>
      Promise.resolve(true),
    )
    expect(singleUndoConflicts).toEqual(['app.ts'])
    const batchUndoConflicts = await journal.undo(sharedIntent, null, access, () =>
      Promise.resolve(true),
    )
    expect(batchUndoConflicts).toEqual([])
    expect(await readFile(appTarget, 'utf8')).toBe('export const version = 1\n')

    // Multi-part splitting when conflicts exceed TEAM_LANDING_PART_MAX_BYTES, read back via wholeLanding.
    const bigConflicts = Array.from(
      { length: Math.ceil(TEAM_LANDING_PART_MAX_BYTES / 64) + 5 },
      (_, idx) => `conflict/path/${'x'.repeat(50)}-${String(idx)}.ts`,
    )
    await journal.close({ ...intent, id: 'land-big' }, 'changed', bigConflicts)
    const savedBig = writtenRecords.get('land-big')
    expect(savedBig?.conflictParts).toBeGreaterThanOrEqual(1)
    if (savedBig === undefined) throw new Error('expected savedBig record')
    const reconstructed = await wholeLanding(ownJournal, savedBig)
    expect(reconstructed.conflicts).toEqual(bigConflicts)

    // Foreign dead-window 'changed' record is pruned along with finished 'recovered' records.
    await foreignJournal.write(
      'landing-dead-1',
      parseLandingEntry('landing-dead-1', { ...intent, id: 'dead-1', status: 'changed' }),
      z.unknown(),
    )
    const scanned = await scanLandingEntries(ownJournal)
    expect(scanned.blocked).toBe(false)
    expect(scanned.entries.length).toBeGreaterThanOrEqual(3)

    await pruneFinishedLandings(scanned, new Set([instanceId]), ownJournal)
    const foreignNames = await foreignJournal.names()
    expect(foreignNames.filter((n) => n.startsWith('landing-'))).toEqual([])
    // Own 'changed' landing (land-big) stays kept for Undo Merge while 'recovered' ones were pruned.
    const remainingOwn = await ownJournal.names()
    expect(remainingOwn).toContain('landing-land-big')
    expect(remainingOwn).not.toContain('landing-land-1')
  })
})
