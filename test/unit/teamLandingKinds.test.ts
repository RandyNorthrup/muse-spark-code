// What an independent review could not run (CC-LANDFIX): a file's mode through a landing and back, a
// link the person puts in a file's place at any moment, and a real kill while a moved ref is being
// answered. Real repositories, real git, real lander processes.
import {
  chmod,
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { LandingWriteStep } from '../../src/host/team/landingWrite'
import type { EngineLandingPorts } from '../../src/host/team/teamLandingEntry'
import { recoverOpenLandings } from '../../src/host/team/teamLandingEntry'
import { createWindowIdentity } from '../../src/host/team/windowIdentity'
import { LANDING_ASIDE_SUFFIX, UI_TEXT } from '../../src/shared/constants'
import { EN } from '../../src/shared/l10n/en'
import {
  buildLander,
  hasFile,
  landingFixturesIn,
  stagesIn,
  startLander,
  type LanderBuild,
} from './helpers/teamLander'
import {
  fixtureGit,
  landingDeps,
  landingPolicy,
  landingRecords,
  landingStatuses,
  landingTask,
  productLandingPorts,
  type FixtureBytes,
  type LandingFixture,
} from './helpers/teamLandingFixture'

const LONG_MS = 300_000
const signal = new AbortController().signal
const fixtureFor = landingFixturesIn('asCreated')
const isPosix = process.platform !== 'win32'
const shared: { lander?: LanderBuild } = {}

beforeAll(async () => {
  shared.lander = await buildLander()
}, 120_000)
afterAll(async () => {
  await shared.lander?.dispose()
})

async function land(fixture: LandingFixture, ports: EngineLandingPorts = {}) {
  const task = landingTask(fixture)
  const { merges } = productLandingPorts(fixture, ports)
  const outcome = await merges.merge(
    { ...task, outcome: { ...task.outcome, folder: await realpath(fixture.workerCopy) } },
    signal,
    { allowProtected: false },
  )
  return { outcome, merges }
}

const textOf = (fixture: LandingFixture, file: string): Promise<string> =>
  readFile(path.join(fixture.root, file), 'utf8')

const moveRef = (fixture: LandingFixture): Promise<string> =>
  fixtureGit(fixture.root, ['update-ref', fixture.agentsRef, fixture.baseCommit])

/** The worker's copy committed as it stands now, and published again as its agents ref. */
async function publishAgain(fixture: LandingFixture): Promise<LandingFixture> {
  const { root, workerCopy } = fixture
  await fixtureGit(workerCopy, ['commit', '-m', 'more'])
  const headOut = await fixtureGit(workerCopy, ['rev-parse', 'HEAD'])
  const head = headOut.trim()
  await fixtureGit(root, ['fetch', '--no-tags', '--', workerCopy, `+${head}:${fixture.agentsRef}`])
  return { ...fixture, head }
}

// `changed.txt` changes bytes and mode, `script.sh` its mode alone, `plain.txt` its bytes alone.
const MODES_BATCH = ['changed.txt', 'plain.txt', 'script.sh', 'z-last.txt']
const FLIPPED = ['changed.txt', 'script.sh']
const modeBytes: FixtureBytes = (file, side) => (file === 'script.sh' ? 'same\n' : `${side}\n`)

async function flippingWorker(taskId: string): Promise<LandingFixture> {
  const fixture = await fixtureFor(taskId, MODES_BATCH, modeBytes)
  for (const file of FLIPPED) {
    await chmod(path.join(fixture.workerCopy, file), 0o755)
    await fixtureGit(fixture.workerCopy, ['update-index', '--chmod=+x', file])
  }
  return await publishAgain(fixture)
}

async function isExecutableIn(fixture: LandingFixture, file: string): Promise<boolean> {
  const info = await lstat(path.join(fixture.root, file))
  return (info.mode & 0o111) !== 0
}

/** Every file as it was, by bytes and, where the system keeps it, by mode. */
async function expectBefore(fixture: LandingFixture): Promise<void> {
  for (const file of MODES_BATCH) {
    expect({ file, bytes: await textOf(fixture, file) }).toEqual({
      file,
      bytes: modeBytes(file, 'before'),
    })
    if (isPosix)
      expect({ file, on: await isExecutableIn(fixture, file) }).toEqual({ file, on: false })
  }
}

describe("a file's mode through a landing", () => {
  it(
    'lands with its bytes or alone',
    async () => {
      const fixture = await flippingWorker('task-mode-lands')
      const { outcome } = await land(fixture)
      expect(outcome.status).toBe('merged')
      expect(await textOf(fixture, 'changed.txt')).toBe('after\n')
      expect(await textOf(fixture, 'script.sh')).toBe('same\n')
      if (isPosix) {
        expect(await isExecutableIn(fixture, 'changed.txt')).toBe(true)
        expect(await isExecutableIn(fixture, 'script.sh')).toBe(true)
        expect(await isExecutableIn(fixture, 'plain.txt')).toBe(false)
      }
      expect(await landingStatuses(fixture.storage)).toEqual(['landed'])
    },
    LONG_MS,
  )

  it(
    'goes back when a moved ref rolls the batch back',
    async () => {
      const fixture = await flippingWorker('task-mode-back')
      await expect(
        land(fixture, {
          writePorts: {
            step: async (file, step) => {
              if (file === 'z-last.txt' && step === 'placed') await moveRef(fixture)
            },
          },
        }),
      ).rejects.toThrow(UI_TEXT.teamTrafficDetails.changedSinceOpened)
      await expectBefore(fixture)
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])
    },
    LONG_MS,
  )

  it(
    'goes back with Undo Merge',
    async () => {
      const fixture = await flippingWorker('task-mode-undo')
      const { outcome, merges } = await land(fixture, {
        writePorts: {
          step: async (file, step) => {
            if (file === 'z-last.txt' && step === 'staged')
              await writeFile(path.join(fixture.root, 'z-last.txt'), 'the person\n')
          },
        },
      })
      if (outcome.refusal?.kind !== 'changed') throw new Error('the batch did not stop')
      const undone = await merges.undo?.(fixture.taskId, outcome.refusal.landingId ?? '', signal)
      expect(undone?.status).toBe('undone')
      expect(await textOf(fixture, 'z-last.txt')).toBe('the person\n')
      for (const file of [...FLIPPED, 'plain.txt']) {
        expect({ file, bytes: await textOf(fixture, file) }).toEqual({
          file,
          bytes: modeBytes(file, 'before'),
        })
        if (isPosix)
          expect({ file, on: await isExecutableIn(fixture, file) }).toEqual({ file, on: false })
      }
    },
    LONG_MS,
  )

  it(
    'goes back when a real kill stops the batch',
    async () => {
      const lander = shared.lander
      if (lander === undefined) throw new Error('the lander did not build')
      const fixture = await flippingWorker('task-mode-kill')
      const running = await startLander(lander, fixture, createWindowIdentity(1000), {
        file: 'z-last.txt',
        atRename: false,
        atStep: 'placed',
      })
      await running.stopped()
      if (isPosix) expect(await isExecutableIn(fixture, 'script.sh')).toBe(true)
      expect(await running.kill()).toEqual({ isAliveAtKill: true, signal: 'SIGKILL' })
      await recoverAfter(fixture)
      await expectBefore(fixture)
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])
      expect(await fixtureGit(fixture.root, ['status', '--porcelain'])).toBe('')
    },
    LONG_MS,
  )
})

/** The next window: the person has removed the dead lander's lock and given their Take over. */
async function recoverAfter(fixture: LandingFixture): Promise<void> {
  await rm(path.join(fixture.root, '.git', 'index.lock'))
  const deps = landingDeps(
    fixture,
    landingPolicy(createWindowIdentity(2000), { confirmTakeover: () => Promise.resolve(true) }),
  )
  expect(await recoverOpenLandings(EN, 'en', deps, signal)).toBe(1)
}

/** What the person does: `b.txt` is a link now, to a file of theirs. */
async function makeLink(fixture: LandingFixture): Promise<void> {
  const name = path.join(fixture.root, 'b.txt')
  await rm(name, { force: true })
  await symlink('keep.me', name)
}

/** What the person does: `b.txt` is a folder now, with a file of theirs in it. */
async function makeFolder(fixture: LandingFixture): Promise<void> {
  const at = path.join(fixture.root, 'b.txt')
  await rm(at, { force: true })
  await mkdir(at)
  await writeFile(path.join(at, 'inside.txt'), 'the person\n')
}

/** How a landing ended, refused in words or with an outcome. */
async function statusOf(
  attempt: Promise<{ readonly outcome: { readonly status: string } }>,
): Promise<string> {
  try {
    const { outcome } = await attempt
    return outcome.status
  } catch {
    return 'refused'
  }
}

// Windows gives a link only to a process with the right to make one, and a person's link there is not
// the same risk: the rename and hard link used on it do not follow one.
describe.runIf(isPosix)('a link the person puts in a file’s place', () => {
  const BATCH = ['a.txt', 'b.txt', 'c.txt']
  const KEPT = 'kept by the person\n'

  /** A fixture with a file of the person's that nothing lands, for a link to point at. */
  async function linkFixture(taskId: string): Promise<LandingFixture> {
    const fixture = await fixtureFor(taskId, BATCH)
    await writeFile(path.join(fixture.root, 'keep.me'), KEPT)
    return fixture
  }

  /** The link stands, what it points at holds what it did, and nothing says the batch landed. */
  async function expectLinkKept(
    fixture: LandingFixture,
    attempt: Promise<{ readonly outcome: { readonly status: string } }>,
    at: string,
  ): Promise<void> {
    const settled = await statusOf(attempt)
    expect({ at, settled }).not.toEqual({ at, settled: 'merged' })
    const info = await lstat(path.join(fixture.root, 'b.txt'))
    expect({ at, isLink: info.isSymbolicLink() }).toEqual({ at, isLink: true })
    expect(await textOf(fixture, 'keep.me')).toBe(KEPT)
    // Nothing stays stuck behind it: the lock is free and the record settled.
    expect({ at, isLocked: await hasFile(path.join(fixture.root, '.git', 'index.lock')) }).toEqual({
      at,
      isLocked: false,
    })
    const statuses = await landingStatuses(fixture.storage)
    expect({ at, statuses }).not.toEqual({ at, statuses: expect.arrayContaining(['open']) })
    expect(statuses).not.toContain('landed')
  }

  it.each(['staged', 'aside', 'compared', 'placed'] as const)(
    'stays a link when it comes at the step %s',
    async (at: LandingWriteStep) => {
      const fixture = await linkFixture(`task-link-${at}`)
      await expectLinkKept(
        fixture,
        land(fixture, {
          writePorts: {
            step: async (file, step) => {
              if (file === 'b.txt' && step === at) await makeLink(fixture)
            },
          },
        }),
        at,
      )
    },
    LONG_MS,
  )

  it(
    'stays a link when it comes just before the file goes aside, and that link goes aside',
    async () => {
      const fixture = await linkFixture('task-link-rename')
      await expectLinkKept(
        fixture,
        land(fixture, {
          writePorts: {
            rename: async (from, to) => {
              if (path.basename(from) === 'b.txt') await makeLink(fixture)
              await rename(from, to)
            },
          },
        }),
        'before the rename',
      )
    },
    LONG_MS,
  )

  it(
    'stays a link, named, when a kill leaves it aside',
    async () => {
      const lander = shared.lander
      if (lander === undefined) throw new Error('the lander did not build')
      const fixture = await linkFixture('task-link-kill')
      const running = await startLander(lander, fixture, createWindowIdentity(1000), {
        file: 'b.txt',
        atRename: false,
        atStep: 'aside',
      })
      await running.stopped()
      const names = await readdir(fixture.root)
      const aside = names.find((name) => name.endsWith(LANDING_ASIDE_SUFFIX))
      if (aside === undefined) throw new Error('nothing went aside')
      await rm(path.join(fixture.root, aside))
      await symlink('keep.me', path.join(fixture.root, aside))
      await running.kill()
      await recoverAfter(fixture)
      const info = await lstat(path.join(fixture.root, 'b.txt'))
      expect(info.isSymbolicLink()).toBe(true)
      expect(await textOf(fixture, 'keep.me')).toBe(KEPT)
      const [record] = await landingRecords(fixture.storage)
      expect(record?.conflicts).toContain('b.txt')
      expect(await textOf(fixture, 'a.txt')).toBe('before\n')
    },
    LONG_MS,
  )

  it(
    'does not stop Recover, and is named, when it comes after a kill',
    async () => {
      const lander = shared.lander
      if (lander === undefined) throw new Error('the lander did not build')
      const fixture = await linkFixture('task-link-recover')
      const running = await startLander(lander, fixture, createWindowIdentity(1000), {
        file: 'c.txt',
        atRename: false,
        atStep: 'placed',
      })
      await running.stopped()
      await running.kill()
      await makeLink(fixture)
      await recoverAfter(fixture)
      const info = await lstat(path.join(fixture.root, 'b.txt'))
      expect(info.isSymbolicLink()).toBe(true)
      expect(await textOf(fixture, 'keep.me')).toBe(KEPT)
      expect(await textOf(fixture, 'a.txt')).toBe('before\n')
      expect(await textOf(fixture, 'c.txt')).toBe('before\n')
      const [record] = await landingRecords(fixture.storage)
      expect(record).toMatchObject({ status: 'recovered', conflicts: ['b.txt'] })
    },
    LONG_MS,
  )

  it(
    'does not stop Undo Merge, and is named',
    async () => {
      const fixture = await linkFixture('task-link-undo')
      const { outcome, merges } = await land(fixture, {
        writePorts: {
          step: async (file, step) => {
            if (file === 'c.txt' && step === 'staged')
              await writeFile(path.join(fixture.root, 'c.txt'), 'the person\n')
          },
        },
      })
      if (outcome.refusal?.kind !== 'changed') throw new Error('the batch did not stop')
      await makeLink(fixture)
      const undone = await merges.undo?.(fixture.taskId, outcome.refusal.landingId ?? '', signal)
      expect(undone?.status).toBe('undone')
      expect(undone?.kept).toContain('b.txt')
      const info = await lstat(path.join(fixture.root, 'b.txt'))
      expect(info.isSymbolicLink()).toBe(true)
      expect(await textOf(fixture, 'a.txt')).toBe('before\n')
    },
    LONG_MS,
  )

  it(
    'is refused from a worker before anything is written',
    async () => {
      const fixture = await fixtureFor('task-link-worker', BATCH)
      const name = path.join(fixture.workerCopy, 'a.txt')
      await rm(name)
      await symlink('b.txt', name)
      await fixtureGit(fixture.workerCopy, ['add', '-A'])
      const published = await publishAgain(fixture)
      await expect(land(published)).rejects.toThrow()
      for (const file of BATCH) expect(await textOf(fixture, file)).toBe('before\n')
      expect(await landingStatuses(fixture.storage)).toEqual([])
    },
    LONG_MS,
  )
})

describe('a folder the person puts in a file’s place', () => {
  const BATCH = ['a.txt', 'b.txt', 'c.txt']

  it(
    'does not stop Recover, and is named, when it comes after a kill',
    async () => {
      const lander = shared.lander
      if (lander === undefined) throw new Error('the lander did not build')
      const fixture = await fixtureFor('task-folder-recover', BATCH)
      const running = await startLander(lander, fixture, createWindowIdentity(1000), {
        file: 'c.txt',
        atRename: false,
        atStep: 'placed',
      })
      await running.stopped()
      await running.kill()
      await makeFolder(fixture)
      await recoverAfter(fixture)
      expect(await textOf(fixture, 'b.txt/inside.txt')).toBe('the person\n')
      expect(await textOf(fixture, 'a.txt')).toBe('before\n')
      expect(await textOf(fixture, 'c.txt')).toBe('before\n')
      const [record] = await landingRecords(fixture.storage)
      expect(record).toMatchObject({ status: 'recovered', conflicts: ['b.txt'] })
    },
    LONG_MS,
  )

  it(
    'does not stop Undo Merge, and is named',
    async () => {
      const fixture = await fixtureFor('task-folder-undo', BATCH)
      const { outcome, merges } = await land(fixture, {
        writePorts: {
          step: async (file, step) => {
            if (file === 'c.txt' && step === 'staged')
              await writeFile(path.join(fixture.root, 'c.txt'), 'the person\n')
          },
        },
      })
      if (outcome.refusal?.kind !== 'changed') throw new Error('the batch did not stop')
      await makeFolder(fixture)
      const undone = await merges.undo?.(fixture.taskId, outcome.refusal.landingId ?? '', signal)
      expect(undone?.status).toBe('undone')
      expect(undone?.kept).toContain('b.txt')
      expect(await textOf(fixture, 'b.txt/inside.txt')).toBe('the person\n')
      expect(await textOf(fixture, 'a.txt')).toBe('before\n')
    },
    LONG_MS,
  )

  it(
    'does not stop a roll-back that meets it on the way, and is named',
    async () => {
      const fixture = await fixtureFor('task-folder-back', BATCH)
      const moved = { isDone: false }
      const { outcome } = await land(fixture, {
        writePorts: {
          step: async (file, step) => {
            if (file === 'c.txt' && step === 'placed' && !moved.isDone) {
              moved.isDone = true
              await moveRef(fixture)
            }
            if (file === 'b.txt' && step === 'staged' && moved.isDone) await makeFolder(fixture)
          },
        },
      })
      expect(outcome.refusal).toMatchObject({ kind: 'changed', paths: ['b.txt'] })
      expect(await textOf(fixture, 'b.txt/inside.txt')).toBe('the person\n')
      expect(await textOf(fixture, 'a.txt')).toBe('before\n')
      expect(await textOf(fixture, 'c.txt')).toBe('before\n')
      expect(await hasFile(path.join(fixture.root, '.git', 'index.lock'))).toBe(false)
      expect(await landingStatuses(fixture.storage)).toEqual(['changed'])
    },
    LONG_MS,
  )

  it.each(['staged', 'aside', 'compared', 'placed'] as const)(
    'stays, with nothing stuck behind it, when it comes at the step %s',
    async (at: LandingWriteStep) => {
      const fixture = await fixtureFor(`task-folder-${at}`, BATCH)
      const settled = await statusOf(
        land(fixture, {
          writePorts: {
            step: async (file, step) => {
              if (file === 'b.txt' && step === at) await makeFolder(fixture)
            },
          },
        }),
      )
      expect({ at, settled }).not.toEqual({ at, settled: 'merged' })
      expect(await textOf(fixture, 'b.txt/inside.txt')).toBe('the person\n')
      expect(await hasFile(path.join(fixture.root, '.git', 'index.lock'))).toBe(false)
      const statuses = await landingStatuses(fixture.storage)
      expect({ at, statuses }).not.toEqual({ at, statuses: expect.arrayContaining(['open']) })
      expect(statuses).not.toContain('landed')
    },
    LONG_MS,
  )
})

describe('a real kill while a moved ref is being answered', () => {
  const BATCH = ['a.txt', 'b.txt', 'c.txt']

  it(
    'after the last write, before anything looked: Recover puts it all back',
    async () => {
      const lander = shared.lander
      if (lander === undefined) throw new Error('the lander did not build')
      const fixture = await fixtureFor('task-ref-kill-end', BATCH)
      const running = await startLander(lander, fixture, createWindowIdentity(1000), {
        file: 'c.txt',
        atRename: false,
        atStep: 'placed',
      })
      await running.stopped()
      for (const file of BATCH) expect(await textOf(fixture, file)).toBe('after\n')
      await moveRef(fixture)
      expect(await running.kill()).toEqual({ isAliveAtKill: true, signal: 'SIGKILL' })
      expect(await landingStatuses(fixture.storage)).toEqual(['open'])
      await recoverAfter(fixture)
      for (const file of BATCH) expect(await textOf(fixture, file)).toBe('before\n')
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])
      expect(await fixtureGit(fixture.root, ['status', '--porcelain'])).toBe('')
    },
    LONG_MS,
  )

  it.each(['staged', 'aside', 'compared', 'placed'] as const)(
    'in the roll-back it started, at the step %s: Recover finishes it',
    async (step: LandingWriteStep) => {
      const lander = shared.lander
      if (lander === undefined) throw new Error('the lander did not build')
      const fixture = await fixtureFor(`task-ref-kill-${step}`, BATCH)
      const running = await startLander(lander, fixture, createWindowIdentity(1000), {
        file: 'c.txt',
        atRename: false,
        atStep: 'placed',
        next: { file: 'b.txt', step },
      })
      await running.stopped()
      await moveRef(fixture)
      await running.goOn()
      await running.stoppedAgain()
      expect(await hasFile(path.join(fixture.root, '.git', 'index.lock'))).toBe(true)
      expect(await running.kill()).toEqual({ isAliveAtKill: true, signal: 'SIGKILL' })
      expect(await landingStatuses(fixture.storage)).toEqual(['open'])
      await recoverAfter(fixture)
      for (const file of BATCH) expect(await textOf(fixture, file)).toBe('before\n')
      expect(await stagesIn(fixture.root)).toEqual([])
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])
      expect(await fixtureGit(fixture.root, ['status', '--porcelain'])).toBe('')
    },
    LONG_MS,
  )
})
