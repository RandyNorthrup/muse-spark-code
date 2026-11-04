// A person's save while a landing writes (CC-LANDFIX). No file system offers a conditional rename, and
// a save between the last compare and the rename was overwritten, with the landing saying `merged`.
// A file now goes aside before it is compared, and the new one takes its name only if the name is
// free. So a save at any moment is kept or named, and never overwritten. Real repositories, real git,
// the product's merges port; what a case does lands exactly where the product awaits.
import {
  link,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
  type FileHandle,
} from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { LandingWriteStep } from '../../src/host/team/landingWrite'
import type { EngineLandingPorts } from '../../src/host/team/teamLandingEntry'
import { recoverOpenLandings } from '../../src/host/team/teamLandingEntry'
import { createWindowIdentity } from '../../src/host/team/windowIdentity'
import { LANDING_ASIDE_SUFFIX } from '../../src/shared/constants'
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
  type LandingFixture,
} from './helpers/teamLandingFixture'

const signal = new AbortController().signal
const fixtureFor = landingFixturesIn('asCreated')
const BATCH = ['a.txt', 'b.txt', 'c.txt']
const SAVED = 'the person\n'

async function land(fixture: LandingFixture, ports: EngineLandingPorts) {
  const task = landingTask(fixture)
  return await productLandingPorts(fixture, ports).merges.merge(
    { ...task, outcome: { ...task.outcome, folder: await realpath(fixture.workerCopy) } },
    signal,
    { allowProtected: false },
  )
}

async function bytesIn(fixture: LandingFixture, file: string): Promise<string> {
  return await readFile(path.join(fixture.root, file), 'utf8')
}

async function asidesIn(fixture: LandingFixture): Promise<readonly string[]> {
  const names = await readdir(fixture.root)
  return names.filter((name) => name.endsWith(LANDING_ASIDE_SUFFIX))
}

/** The save is on disk, under its name or named to the person, and nothing says the batch landed. */
async function expectKept(
  fixture: LandingFixture,
  outcome: Awaited<ReturnType<typeof land>>,
  at: string,
): Promise<void> {
  expect({ at, status: outcome.status }).toEqual({ at, status: 'rework' })
  const asides = await asidesIn(fixture)
  const held = [await bytesIn(fixture, 'b.txt')]
  for (const name of asides) held.push(await bytesIn(fixture, name))
  expect({ at, held }).toEqual({ at, held: expect.arrayContaining([SAVED]) })
  if (outcome.refusal?.kind === 'changed' && asides.length === 0)
    expect({ at, paths: outcome.refusal.paths }).toEqual({
      at,
      paths: expect.arrayContaining(['b.txt']),
    })
  const records = await landingRecords(fixture.storage)
  expect(records.map((record) => record.status)).not.toContain('landed')
}

describe('a save while a landing writes', () => {
  it('is kept or named, whichever check of the holder it falls in', async () => {
    const quiet = await fixtureFor('task-hints-count', BATCH)
    const counted = { calls: 0 }
    const cleanly = await land(quiet, {
      hints: () => {
        counted.calls += 1
        return Promise.resolve([])
      },
    })
    expect(cleanly.status).toBe('merged')
    expect(counted.calls).toBeGreaterThan(4)
    for (let at = 1; at <= counted.calls; at += 1) {
      const fixture = await fixtureFor(`task-hints-${String(at)}`, BATCH)
      const calls = { count: 0 }
      const outcome = await land(fixture, {
        hints: async () => {
          calls.count += 1
          if (calls.count === at) await writeFile(path.join(fixture.root, 'b.txt'), SAVED)
          return []
        },
      })
      await expectKept(fixture, outcome, `hints call ${String(at)}`)
    }
  }, 300_000)

  /** What the person does in `b.txt` at one step of its write, and only there. */
  const atStep = (fixture: LandingFixture, at: LandingWriteStep): EngineLandingPorts => ({
    writePorts: {
      step: async (file, step) => {
        if (file === 'b.txt' && step === at)
          await writeFile(path.join(fixture.root, 'b.txt'), SAVED)
      },
    },
  })
  const STEPS: readonly LandingWriteStep[] = ['staged', 'aside', 'compared', 'placed']

  it.each(STEPS)(
    'is kept or named when it falls at the step %s',
    async (step) => {
      const fixture = await fixtureFor(`task-step-${step}`, BATCH)
      await expectKept(fixture, await land(fixture, atStep(fixture, step)), step)
    },
    120_000,
  )

  it('is kept or named when it falls just before the file goes aside', async () => {
    const fixture = await fixtureFor('task-before-rename', BATCH)
    const outcome = await land(fixture, {
      writePorts: {
        rename: async (from, to) => {
          if (path.basename(from) === 'b.txt') await writeFile(from, SAVED)
          await rename(from, to)
        },
      },
    })
    await expectKept(fixture, outcome, 'before the rename')
  }, 120_000)

  it('is kept or named when it falls just before the new file takes the name', async () => {
    const fixture = await fixtureFor('task-before-link', BATCH)
    const outcome = await land(fixture, {
      writePorts: {
        link: async (from, to) => {
          if (path.basename(to) === 'b.txt') await writeFile(to, SAVED)
          await link(from, to)
        },
      },
    })
    await expectKept(fixture, outcome, 'before the link')
  }, 120_000)

  it('keeps what a program still holding the old file writes, while it can be seen', async () => {
    for (const at of ['aside', 'compared'] as const) {
      const fixture = await fixtureFor(`task-handle-${at}`, BATCH)
      const held: { handle?: FileHandle } = {}
      const outcome = await land(fixture, {
        writePorts: {
          step: async (file, step) => {
            if (file !== 'b.txt') return
            if (step === 'staged') held.handle = await open(path.join(fixture.root, 'b.txt'), 'r+')
            if (step === at) await held.handle?.write(SAVED, 0)
          },
        },
      })
      await held.handle?.close()
      await expectKept(fixture, outcome, `a held handle at ${at}`)
    }
  }, 120_000)

  it('keeps both when what went aside changed and a save took the name meanwhile', async () => {
    const fixture = await fixtureFor('task-handle-both', BATCH)
    const held: { handle?: FileHandle } = {}
    const outcome = await land(fixture, {
      writePorts: {
        step: async (file, step) => {
          if (file !== 'b.txt') return
          if (step === 'staged') held.handle = await open(path.join(fixture.root, 'b.txt'), 'r+')
          if (step !== 'aside') return
          await held.handle?.write('a program\n', 0)
          await writeFile(path.join(fixture.root, 'b.txt'), SAVED)
        },
      },
    })
    await held.handle?.close()
    await expectKept(fixture, outcome, 'both')
    expect(await bytesIn(fixture, 'b.txt')).toBe(SAVED)
    const asides = await asidesIn(fixture)
    expect(await bytesIn(fixture, asides.join(''))).toContain('a program\n')
  }, 120_000)
})

/** A worker that removes `b.txt` and adds `new.txt`, beside a change to `a.txt`. */
async function removingWorker(taskId: string): Promise<LandingFixture> {
  const fixture = await fixtureFor(taskId, BATCH)
  const { root, workerCopy } = fixture
  await rm(path.join(workerCopy, 'b.txt'))
  await writeFile(path.join(workerCopy, 'new.txt'), 'new\n')
  await fixtureGit(workerCopy, ['add', '-A'])
  await fixtureGit(workerCopy, ['commit', '-m', 'more'])
  const headOut = await fixtureGit(workerCopy, ['rev-parse', 'HEAD'])
  const head = headOut.trim()
  await fixtureGit(root, ['fetch', '--no-tags', '--', workerCopy, `+${head}:${fixture.agentsRef}`])
  return { ...fixture, head, changedFiles: [...fixture.changedFiles, 'new.txt'] }
}

describe('a save while a landing removes or adds a file', () => {
  const STEPS: readonly LandingWriteStep[] = ['staged', 'aside', 'compared', 'placed']

  it('lands a removal and an addition with nothing in the way', async () => {
    const fixture = await removingWorker('task-removes')
    const outcome = await land(fixture, {})
    expect(outcome.status).toBe('merged')
    expect(await hasFile(path.join(fixture.root, 'b.txt'))).toBe(false)
    expect(await bytesIn(fixture, 'new.txt')).toBe('new\n')
    expect(await asidesIn(fixture)).toEqual([])
    expect(await stagesIn(fixture.root)).toEqual([])
  }, 120_000)

  it.each(STEPS)(
    'keeps a save at the step %s of a removal',
    async (at) => {
      const fixture = await removingWorker(`task-removes-${at}`)
      const outcome = await land(fixture, {
        writePorts: {
          step: async (file, step) => {
            if (file === 'b.txt' && step === at)
              await writeFile(path.join(fixture.root, 'b.txt'), SAVED)
          },
        },
      })
      await expectKept(fixture, outcome, `a removal at ${at}`)
    },
    120_000,
  )

  it('keeps a file the person made under the new name, just before the name is taken', async () => {
    const fixture = await removingWorker('task-adds')
    const outcome = await land(fixture, {
      writePorts: {
        link: async (from, to) => {
          if (path.basename(to) === 'new.txt') await writeFile(to, SAVED)
          await link(from, to)
        },
      },
    })
    expect(outcome.status).toBe('rework')
    expect(await bytesIn(fixture, 'new.txt')).toBe(SAVED)
    expect(outcome.refusal).toMatchObject({
      kind: 'changed',
      paths: expect.arrayContaining(['new.txt']),
    })
  }, 120_000)
})

describe('a landing whose file system has no hard links', () => {
  it('lands with an exclusive copy, and still never replaces a save', async () => {
    const refused = Object.assign(new Error('EPERM: no hard links here'), { code: 'EPERM' })
    const clean = await fixtureFor('task-no-links', BATCH)
    const landed = await land(clean, {
      writePorts: { link: () => Promise.reject(refused) },
    })
    expect(landed.status).toBe('merged')
    for (const file of BATCH) expect(await bytesIn(clean, file)).toBe('after\n')
    expect(await asidesIn(clean)).toEqual([])

    const fixture = await fixtureFor('task-no-links-save', BATCH)
    const outcome = await land(fixture, {
      writePorts: {
        link: async (_from, to) => {
          if (path.basename(to) === 'b.txt') await writeFile(to, SAVED)
          throw refused
        },
      },
    })
    await expectKept(fixture, outcome, 'an exclusive copy')
  }, 120_000)
})

describe('Undo Merge while the person saves', () => {
  it('keeps the save at every step of putting a file back', async () => {
    for (const at of ['staged', 'aside', 'compared', 'placed'] as const) {
      const fixture = await fixtureFor(`task-undo-save-${at}`, BATCH)
      const armed = { isOn: false }
      const stopper: EngineLandingPorts = {
        writePorts: {
          step: async (file, step) => {
            // A batch stopped at its last file, so Undo Merge has the others to put back.
            if (file === 'c.txt' && step === 'staged' && !armed.isOn)
              await writeFile(path.join(fixture.root, 'c.txt'), 'stops the batch\n')
            if (file === 'a.txt' && step === at && armed.isOn)
              await writeFile(path.join(fixture.root, 'a.txt'), SAVED)
          },
        },
      }
      const task = landingTask(fixture)
      const { merges } = productLandingPorts(fixture, stopper)
      const outcome = await merges.merge(
        { ...task, outcome: { ...task.outcome, folder: await realpath(fixture.workerCopy) } },
        signal,
        { allowProtected: false },
      )
      if (outcome.refusal?.kind !== 'changed') throw new Error('the batch did not stop')
      armed.isOn = true
      const undone = await merges.undo?.(fixture.taskId, outcome.refusal.landingId ?? '', signal)
      expect({ at, bytes: await bytesIn(fixture, 'a.txt') }).toEqual({ at, bytes: SAVED })
      // Once the old bytes stand again, a save is just the person's next save.
      if (at !== 'placed') expect(undone?.kept).toContain('a.txt')
    }
  }, 300_000)
})

const shared: { lander?: LanderBuild } = {}
beforeAll(async () => {
  shared.lander = await buildLander()
}, 120_000)
afterAll(async () => {
  await shared.lander?.dispose()
})

/** A real lander stopped at one step of writing `b.txt`, alive, with its lock held. */
async function stoppedAt(taskId: string, step: LandingWriteStep) {
  const lander = shared.lander
  if (lander === undefined) throw new Error('the lander did not build')
  const fixture = await fixtureFor(taskId, BATCH)
  const running = await startLander(lander, fixture, createWindowIdentity(1000), {
    file: 'b.txt',
    atRename: false,
    atStep: step,
  })
  await running.stopped()
  return { fixture, running }
}

/** The next window: the person has removed the dead lander's lock and given their Take over. */
async function recoverAfter(fixture: LandingFixture): Promise<void> {
  await rm(path.join(fixture.root, '.git', 'index.lock'))
  const deps = landingDeps(
    fixture,
    landingPolicy(createWindowIdentity(2000), { confirmTakeover: () => Promise.resolve(true) }),
  )
  expect(await recoverOpenLandings(EN, 'en', deps, signal)).toBe(1)
}

describe('a landing killed between the steps of one write', () => {
  it.each(['staged', 'aside', 'compared', 'placed'] as const)(
    'recovers every file from a kill at the step %s',
    async (step) => {
      const { fixture, running } = await stoppedAt(`task-kill-${step}`, step)
      expect(await running.kill()).toEqual({ isAliveAtKill: true, signal: 'SIGKILL' })
      await recoverAfter(fixture)
      for (const file of BATCH) expect(await bytesIn(fixture, file)).toBe('before\n')
      expect(await asidesIn(fixture)).toEqual([])
      expect(await stagesIn(fixture.root)).toEqual([])
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])
      expect(await fixtureGit(fixture.root, ['status', '--porcelain'])).toBe('')
    },
    120_000,
  )

  it('keeps a save that went aside with the file, and names it', async () => {
    const { fixture, running } = await stoppedAt('task-kill-aside-save', 'aside')
    const asides = await asidesIn(fixture)
    expect(asides).toHaveLength(1)
    await writeFile(path.join(fixture.root, asides.join('')), SAVED)
    await running.kill()
    await recoverAfter(fixture)
    expect(await bytesIn(fixture, 'b.txt')).toBe(SAVED)
    expect(await asidesIn(fixture)).toEqual([])
    const [record] = await landingRecords(fixture.storage)
    expect(record?.conflicts).toEqual(['b.txt'])
  }, 120_000)

  it('keeps a change to what went aside when the new file already stands, and names it', async () => {
    const { fixture, running } = await stoppedAt('task-kill-aside-after', 'placed')
    const asides = await asidesIn(fixture)
    expect(asides).toHaveLength(1)
    await writeFile(path.join(fixture.root, asides.join('')), SAVED)
    await running.kill()
    await recoverAfter(fixture)
    const [record] = await landingRecords(fixture.storage)
    expect(record?.conflicts).toEqual(['b.txt'])
    const held = await asidesIn(fixture)
    expect(await bytesIn(fixture, held.join(''))).toBe(SAVED)
  }, 120_000)

  it('keeps a save made under the free name, and what went aside, and names them', async () => {
    const { fixture, running } = await stoppedAt('task-kill-free-name', 'aside')
    await writeFile(path.join(fixture.root, 'b.txt'), SAVED)
    await running.kill()
    await recoverAfter(fixture)
    expect(await bytesIn(fixture, 'b.txt')).toBe(SAVED)
    const [record] = await landingRecords(fixture.storage)
    expect(record?.conflicts).toEqual(['b.txt'])
    const asides = await asidesIn(fixture)
    expect(asides).toHaveLength(1)
    expect(await bytesIn(fixture, asides.join(''))).toBe('before\n')
  }, 120_000)
})
