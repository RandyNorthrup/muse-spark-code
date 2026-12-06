// What an independent review could not run (CC-LANDFIX): a file's mode through a landing and back, a
// link the person puts in a file's place at any moment, and a real kill while a moved ref is being
// answered. Real repositories, real git, real lander processes.
import {
  chmod,
  lstat,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { LandingWriteStep } from '../../src/host/team/landingWrite'
import type { EngineLandingPorts } from '../../src/host/team/teamLandingEntry'
import { LANDING_ASIDE_SUFFIX, UI_TEXT } from '../../src/shared/constants'
import {
  expectRecoveredClean,
  hasFile,
  landingFixturesIn,
  recoverAfterKill,
  startStoppedAt,
  useSharedLander,
  type RunningLander,
} from './helpers/teamLander'
import {
  fixtureGit,
  landFixture,
  landingRecords,
  landingStatuses,
  type FixtureBytes,
  type LandingFixture,
} from './helpers/teamLandingFixture'

const LONG_MS = 300_000
const signal = new AbortController().signal
const fixtureFor = landingFixturesIn('asCreated')
const isPosix = process.platform !== 'win32'
const getLander = useSharedLander()
const land = (fixture: LandingFixture, ports: EngineLandingPorts = {}) =>
  landFixture(fixture, signal, ports)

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

/** Every file in `files` as it was, by bytes and, where the system keeps it, by mode. */
async function expectBefore(
  fixture: LandingFixture,
  files: readonly string[] = MODES_BATCH,
): Promise<void> {
  for (const file of files) {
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
      await expectBefore(fixture, [...FLIPPED, 'plain.txt'])
    },
    LONG_MS,
  )

  it(
    'goes back when a real kill stops the batch',
    async () => {
      const fixture = await flippingWorker('task-mode-kill')
      const running = await startStoppedAt(getLander(), fixture, 'z-last.txt', 'placed')
      if (isPosix) expect(await isExecutableIn(fixture, 'script.sh')).toBe(true)
      expect(await running.kill()).toEqual({ isAliveAtKill: true, signal: 'SIGKILL' })
      await recoverAfterKill(fixture, signal)
      await expectBefore(fixture)
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])
      expect(await fixtureGit(fixture.root, ['status', '--porcelain'])).toBe('')
    },
    LONG_MS,
  )
})

async function expectSettledNotLanded(fixture: LandingFixture, at: string): Promise<void> {
  expect({ at, isLocked: await hasFile(path.join(fixture.root, '.git', 'index.lock')) }).toEqual({
    at,
    isLocked: false,
  })
  const statuses = await landingStatuses(fixture.storage)
  expect({ at, statuses }).not.toEqual({ at, statuses: expect.arrayContaining(['open']) })
  expect(statuses).not.toContain('landed')
}

async function recoverAfterReplacingB(
  fixture: LandingFixture,
  replaceB: (fixture: LandingFixture) => Promise<void>,
): Promise<void> {
  const running = await startStoppedAt(getLander(), fixture, 'c.txt', 'placed')
  await running.kill()
  await replaceB(fixture)
  await recoverAfterKill(fixture, signal)
  expect(await textOf(fixture, 'a.txt')).toBe('before\n')
  expect(await textOf(fixture, 'c.txt')).toBe('before\n')
  const [record] = await landingRecords(fixture.storage)
  expect(record).toMatchObject({ status: 'recovered', conflicts: ['b.txt'] })
}

async function undoAfterReplacingB(
  fixture: LandingFixture,
  replaceB: (fixture: LandingFixture) => Promise<void>,
): Promise<void> {
  const { outcome, merges } = await land(fixture, {
    writePorts: {
      step: async (file, step) => {
        if (file === 'c.txt' && step === 'staged')
          await writeFile(path.join(fixture.root, 'c.txt'), 'the person\n')
      },
    },
  })
  if (outcome.refusal?.kind !== 'changed') throw new Error('the batch did not stop')
  await replaceB(fixture)
  const undone = await merges.undo?.(fixture.taskId, outcome.refusal.landingId ?? '', signal)
  expect(undone?.status).toBe('undone')
  expect(undone?.kept).toContain('b.txt')
  expect(await textOf(fixture, 'a.txt')).toBe('before\n')
}

async function killOpenAndRecoverBatch(
  fixture: LandingFixture,
  running: RunningLander,
  files: readonly string[],
): Promise<void> {
  expect(await running.kill()).toEqual({ isAliveAtKill: true, signal: 'SIGKILL' })
  expect(await landingStatuses(fixture.storage)).toEqual(['open'])
  await recoverAfterKill(fixture, signal)
  for (const file of files) expect(await textOf(fixture, file)).toBe('before\n')
  await expectRecoveredClean(fixture)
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
    await expectSettledNotLanded(fixture, at)
  }

  async function expectLinkIntact(fixture: LandingFixture): Promise<void> {
    const info = await lstat(path.join(fixture.root, 'b.txt'))
    expect(info.isSymbolicLink()).toBe(true)
    expect(await textOf(fixture, 'keep.me')).toBe(KEPT)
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
      const fixture = await linkFixture('task-link-kill')
      const running = await startStoppedAt(getLander(), fixture, 'b.txt', 'aside')
      const names = await readdir(fixture.root)
      const aside = names.find((name) => name.endsWith(LANDING_ASIDE_SUFFIX))
      if (aside === undefined) throw new Error('nothing went aside')
      await rm(path.join(fixture.root, aside))
      await symlink('keep.me', path.join(fixture.root, aside))
      await running.kill()
      await recoverAfterKill(fixture, signal)
      await expectLinkIntact(fixture)
      const [record] = await landingRecords(fixture.storage)
      expect(record?.conflicts).toContain('b.txt')
      expect(await textOf(fixture, 'a.txt')).toBe('before\n')
    },
    LONG_MS,
  )

  it(
    'does not stop Recover, and is named, when it comes after a kill',
    async () => {
      const fixture = await linkFixture('task-link-recover')
      await recoverAfterReplacingB(fixture, makeLink)
      await expectLinkIntact(fixture)
    },
    LONG_MS,
  )

  it(
    'does not stop Undo Merge, and is named',
    async () => {
      const fixture = await linkFixture('task-link-undo')
      await undoAfterReplacingB(fixture, makeLink)
      await expectLinkIntact(fixture)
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
      const fixture = await fixtureFor('task-folder-recover', BATCH)
      await recoverAfterReplacingB(fixture, makeFolder)
      expect(await textOf(fixture, 'b.txt/inside.txt')).toBe('the person\n')
    },
    LONG_MS,
  )

  it(
    'does not stop Undo Merge, and is named',
    async () => {
      const fixture = await fixtureFor('task-folder-undo', BATCH)
      await undoAfterReplacingB(fixture, makeFolder)
      expect(await textOf(fixture, 'b.txt/inside.txt')).toBe('the person\n')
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
      await expectSettledNotLanded(fixture, at)
    },
    LONG_MS,
  )
})

describe('a real kill while a moved ref is being answered', () => {
  const BATCH = ['a.txt', 'b.txt', 'c.txt']

  it(
    'after the last write, before anything looked: Recover puts it all back',
    async () => {
      const fixture = await fixtureFor('task-ref-kill-end', BATCH)
      const running = await startStoppedAt(getLander(), fixture, 'c.txt', 'placed')
      for (const file of BATCH) expect(await textOf(fixture, file)).toBe('after\n')
      await moveRef(fixture)
      await killOpenAndRecoverBatch(fixture, running, BATCH)
    },
    LONG_MS,
  )

  it.each(['staged', 'aside', 'compared', 'placed'] as const)(
    'in the roll-back it started, at the step %s: Recover finishes it',
    async (step: LandingWriteStep) => {
      const fixture = await fixtureFor(`task-ref-kill-${step}`, BATCH)
      const running = await startStoppedAt(getLander(), fixture, 'c.txt', 'placed', {
        file: 'b.txt',
        step,
      })
      await moveRef(fixture)
      await running.goOn()
      await running.stoppedAgain()
      expect(await hasFile(path.join(fixture.root, '.git', 'index.lock'))).toBe(true)
      await killOpenAndRecoverBatch(fixture, running, BATCH)
    },
    LONG_MS,
  )
})
