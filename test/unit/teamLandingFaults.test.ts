// What an independent review of the flat-cost landing found (CC-LANDFIX, findings 3 to 6 and 8 to 11).
// Real repositories, real git, the real lifetime and helper; nothing here stands in for a program.
import { execFileSync } from 'node:child_process'
import { readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkProcessOver } from '../../src/host/team/checkProcess'
import { CheckSlots } from '../../src/host/team/checkSlots'
import { startNativeTeamLifetime } from '../../src/host/team/processLifetime'
import { StagingCopy } from '../../src/host/team/stagingCopy'
import { createTeamJournal } from '../../src/host/team/teamJournal'
import type { EngineLandingPorts } from '../../src/host/team/teamLandingEntry'
import { recoverOpenLandings } from '../../src/host/team/teamLandingEntry'
import { createWindowAuthority, createWindowIdentity } from '../../src/host/team/windowIdentity'
import { runProgram } from '../../src/host/processTree'
import { HOOK_CONFIG_MAX_BYTES, TEAM_WRITE_SET_MAX, UI_TEXT } from '../../src/shared/constants'
import { EN } from '../../src/shared/l10n/en'
import { fixtureGitEnvironment } from './helpers/fixtureGit'
import { readJobSource } from './helpers/jobSource'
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
  landingRunGit,
  landingStatuses,
  landingTask,
  productLandingPorts,
  type FixtureBytes,
  type LandingFixture,
} from './helpers/teamLandingFixture'

const fixtureFor = landingFixturesIn('asCreated')
const BATCH = ['a.txt', 'b.txt', 'c.txt']
const LONG_MS = 300_000
const quiet = new AbortController().signal
const isPosix = process.platform !== 'win32'

const batch = (size: number): readonly string[] =>
  Array.from({ length: size }, (_, at) => `file-${String(at)}.txt`)

async function bytesOf(fixture: LandingFixture, file: string): Promise<Buffer> {
  return await readFile(path.join(fixture.root, file))
}

async function textOf(fixture: LandingFixture, file: string): Promise<string> {
  const bytes = await bytesOf(fixture, file)
  return bytes.toString('utf8')
}

async function land(
  fixture: LandingFixture,
  ports: EngineLandingPorts = {},
  signal: AbortSignal = quiet,
) {
  const task = landingTask(fixture)
  const { merges } = productLandingPorts(fixture, ports)
  const outcome = await merges.merge(
    { ...task, outcome: { ...task.outcome, folder: await realpath(fixture.workerCopy) } },
    signal,
    { allowProtected: false },
  )
  return { outcome, merges }
}

const isLocked = (fixture: LandingFixture) => hasFile(path.join(fixture.root, '.git', 'index.lock'))

async function moveRef(fixture: LandingFixture): Promise<void> {
  await fixtureGit(fixture.root, ['update-ref', fixture.agentsRef, fixture.baseCommit])
}

describe("the repository's own programs", () => {
  it(
    'none runs in a landing: not a filter, nor an alias over a command that reads',
    async () => {
      const fixture = await fixtureFor('task-programs', BATCH)
      const { root } = fixture
      const ran = path.join(fixture.storage, 'a-program-ran').replaceAll('\\', '/')
      const program = `!echo ran >> '${ran}'`
      const filter = `sh -c "echo ran >> '${ran}'; cat"`
      await fixtureGit(root, ['config', 'filter.owned.clean', filter])
      await fixtureGit(root, ['config', 'filter.owned.smudge', filter])
      await fixtureGit(root, ['config', 'filter.owned.process', filter])
      await writeFile(path.join(root, '.git', 'info', 'attributes'), '* filter=owned\n')
      for (const command of [
        'rev-parse',
        'ls-tree',
        'ls-files',
        'cat-file',
        'hash-object',
        'config',
      ])
        await fixtureGit(root, ['config', `alias.${command}`, program])
      // Stat-dirty: a look at this file's state has to read it, and asks the filter.
      await writeFile(path.join(root, 'a.txt'), 'before\n')
      const { outcome } = await land(fixture)
      expect(outcome.status).toBe('merged')
      expect(await hasFile(ran)).toBe(false)
    },
    LONG_MS,
  )
})

describe('stopping a landing in the middle of its batch', () => {
  it.each([3, TEAM_WRITE_SET_MAX + 1])(
    'puts back what went in, releases the lock and closes the record, at %i files',
    async (size) => {
      const files = batch(size)
      const fixture = await fixtureFor(`task-stop-${String(size)}`, files)
      const stop = new AbortController()
      const last = files.at(-1) ?? ''
      const ports: EngineLandingPorts = {
        writePorts: {
          step: (file, step) => {
            if (file === last && step === 'staged') stop.abort(new Error('stopped by the caller'))
            return Promise.resolve()
          },
        },
      }
      await expect(land(fixture, ports, stop.signal)).rejects.toThrow('stopped by the caller')
      const left = await Promise.all(files.map((file) => textOf(fixture, file)))
      expect(new Set(left)).toEqual(new Set(['before\n']))
      expect(await isLocked(fixture)).toBe(false)
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])
      expect(await stagesIn(fixture.root)).toEqual([])
    },
    LONG_MS,
  )

  it(
    'puts back what went in when the stop comes at a guard of its last file',
    async () => {
      const fixture = await fixtureFor('task-stop-guard', BATCH)
      const stop = new AbortController()
      const ports: EngineLandingPorts = {
        // The last file's guard once the batch has begun to write: the first file has landed.
        validateTarget: async (target) => {
          if (stop.signal.aborted || path.basename(target) !== 'c.txt') return
          if ((await textOf(fixture, 'a.txt')) === 'after\n')
            stop.abort(new Error('stopped by the caller'))
        },
      }
      await expect(land(fixture, ports, stop.signal)).rejects.toThrow('stopped by the caller')
      for (const file of BATCH) expect(await textOf(fixture, file)).toBe('before\n')
      expect(await isLocked(fixture)).toBe(false)
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])
      expect(await stagesIn(fixture.root)).toEqual([])
    },
    LONG_MS,
  )
})

/** Bytes no text decoding survives: a BOM, Latin-1, a NUL, and a line ending. */
const RAW = Uint8Array.from([0xef, 0xbb, 0xbf, 0xe9, 0xff, 0x00, 0x0d, 0x0a, 0x80])

const rawBytes: FixtureBytes = (file, side) => Buffer.concat([Buffer.from(`${side} ${file} `), RAW])

describe('bytes that are not text', () => {
  it(
    'land as they are, and go back as they were',
    async () => {
      const fixture = await fixtureFor('task-raw', BATCH, rawBytes)
      const { outcome } = await land(fixture)
      expect(outcome.status).toBe('merged')
      expect(await bytesOf(fixture, 'b.txt')).toEqual(rawBytes('b.txt', 'after'))

      const back = await fixtureFor('task-raw-back', BATCH, rawBytes)
      await expect(
        land(back, {
          writePorts: {
            step: async (file, step) => {
              if (file === 'c.txt' && step === 'placed') await moveRef(back)
            },
          },
        }),
      ).rejects.toThrow(UI_TEXT.teamTrafficDetails.changedSinceOpened)
      for (const file of BATCH) expect(await bytesOf(back, file)).toEqual(rawBytes(file, 'before'))
    },
    LONG_MS,
  )

  // Windows has no such file name.
  it.runIf(isPosix)(
    'land as they are under a name no list can carry, and a tree that holds one lands',
    async () => {
      const odd = 'a\nb.bin'
      const fixture = await fixtureFor('task-odd', BATCH)
      const { root, workerCopy } = fixture
      await writeFile(path.join(workerCopy, odd), RAW)
      await fixtureGit(workerCopy, ['add', '-A'])
      await fixtureGit(workerCopy, ['commit', '-m', 'odd'])
      const headOut = await fixtureGit(workerCopy, ['rev-parse', 'HEAD'])
      await fixtureGit(root, [
        'fetch',
        '--no-tags',
        '--',
        workerCopy,
        `+${headOut.trim()}:${fixture.agentsRef}`,
      ])
      const { outcome } = await land({
        ...fixture,
        head: headOut.trim(),
        changedFiles: [...fixture.changedFiles, odd],
      })
      expect(outcome.status).toBe('merged')
      expect(await bytesOf(fixture, odd)).toEqual(Buffer.from(RAW))

      const holding = await fixtureFor('task-odd-holds', BATCH)
      await writeFile(path.join(holding.root, odd), RAW)
      const again = await land(holding)
      expect(again.outcome.status).toBe('merged')
      expect(await bytesOf(holding, odd)).toEqual(Buffer.from(RAW))
    },
    LONG_MS,
  )
})

describe('a batch of blobs, however large together', () => {
  it(
    'goes through in as many parts as it needs, and one too big for a part alone',
    async () => {
      const fixture = await fixtureFor('task-parts', ['small.txt'])
      const { root } = fixture
      const sizes = [3000, 3000, 3000, 9000]
      const oids: string[] = []
      const stored = new Map<string, Buffer>()
      for (const [at, size] of sizes.entries()) {
        const bytes = Buffer.alloc(size, 65 + at)
        const out = execFileSync('git', ['hash-object', '-w', '--stdin'], {
          cwd: root,
          input: bytes,
        })
        const oid = out.toString('utf8').trim()
        oids.push(oid)
        stored.set(oid, bytes)
      }
      const calls: (readonly string[])[] = []
      const staging = new StagingCopy(
        async (args, options) => {
          calls.push(args)
          return Buffer.from(await landingRunGit(args, options.cwd, options.input, options.env))
        },
        process.env,
        path.join(fixture.storage, 'parts-scratch'),
        4000,
      )
      const parts = await staging.blobParts(root, oids)
      for (const part of parts) {
        const read = await staging.readBlobPart(root, part)
        for (const oid of part.oids) expect(read.get(oid)).toEqual(stored.get(oid))
      }
      expect(new Set(parts.flatMap((part) => part.oids))).toEqual(new Set(oids))
      // Three that fit one at a time, and the one that fits in none by itself.
      expect(calls.filter((args) => args.includes('--batch'))).toHaveLength(3)
      expect(calls.filter((args) => args.includes('unpack-file'))).toHaveLength(1)
      expect(await readdir(path.join(fixture.storage, 'parts-scratch'))).toEqual([])
    },
    LONG_MS,
  )
})

describe('a landing past what one git process may hand back', () => {
  const BIG = ['one.bin', 'two.bin']
  const BIG_BYTES = 130 * 1024 * 1024
  const bigBytes: FixtureBytes = (file, side) => Buffer.alloc(BIG_BYTES, `${side} ${file} `)
  const expectSide = async (fixture: LandingFixture, side: 'before' | 'after') => {
    for (const file of BIG) {
      const held = await bytesOf(fixture, file)
      expect(held.equals(Buffer.from(bigBytes(file, side)))).toBe(true)
    }
  }
  const shared: { lander?: LanderBuild } = {}
  beforeAll(async () => {
    shared.lander = await buildLander()
  }, 120_000)
  afterAll(async () => {
    await shared.lander?.dispose()
  })

  it(
    'lands, and a kill at its end recovers: the record never sticks',
    async () => {
      const lander = shared.lander
      if (lander === undefined) throw new Error('the lander did not build')
      const fixture = await fixtureFor('task-big', BIG, bigBytes)
      const running = await startLander(lander, fixture, createWindowIdentity(1000), {
        file: 'two.bin',
        atRename: false,
        atStep: 'placed',
      })
      await running.stopped()
      await expectSide(fixture, 'after')
      await running.kill()
      await rm(path.join(fixture.root, '.git', 'index.lock'))
      const deps = landingDeps(
        fixture,
        landingPolicy(createWindowIdentity(2000), {
          confirmTakeover: () => Promise.resolve(true),
        }),
      )
      expect(await recoverOpenLandings(EN, 'en', deps, quiet)).toBe(1)
      await expectSide(fixture, 'before')
      expect(await isLocked(fixture)).toBe(false)
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])

      const { outcome } = await land(fixture)
      expect(outcome.status).toBe('merged')
      await expectSide(fixture, 'after')
    },
    LONG_MS,
  )
})

/** The real lifetime, with this host's load guard at the case's say. */
async function lifetimeUnder(root: string, isHostBusy: () => boolean) {
  const owner = createWindowIdentity(Date.now())
  const systemRoot = process.env['SystemRoot']
  const started = await startNativeTeamLifetime({
    journal: createTeamJournal({
      storageDirectory: path.join(root, 'lifetime'),
      authority: createWindowAuthority(owner, () => Promise.resolve()),
      owner,
      maxRecordBytes: HOOK_CONFIG_MAX_BYTES,
      platform: process.platform,
    }),
    isHostBusy,
    killGraceMs: 1000,
    ...(process.platform === 'win32' &&
      systemRoot !== undefined && {
        windows: {
          storageDir: path.join(root, 'job'),
          systemRoot,
          readJobSource,
          run: runProgram,
          log: () => undefined,
        },
      }),
  })
  return started.lifetime
}

/** Blocks this thread, as a machine under load does: timers and pipes wait together. */
function stall(ms: number): void {
  const end = performance.now() + ms
  while (performance.now() < end) {
    // Spinning on purpose: nothing else in this process may run meanwhile.
  }
}

describe('a launch under load', () => {
  it.runIf(process.platform === 'win32')(
    'counts only missed confirmations against its tries, not the waits for a busy host',
    async () => {
      const fixture = await fixtureFor('task-tries', ['a.txt'])
      const asked = { times: 0 }
      const lifetime = await lifetimeUnder(fixture.storage, () => {
        asked.times += 1
        return asked.times <= 2
      })
      const launches = { count: 0 }
      const stalled = {
        ...lifetime,
        launch: (request: Parameters<typeof lifetime.launch>[0]) => {
          launches.count += 1
          return lifetime.launch({
            ...request,
            attach: (spawned) => {
              // The first that gets as far as a launch, and misses its confirmation.
              if (asked.times === 3 || asked.times === 4) stall(5500)
              request.attach?.(spawned)
            },
          })
        },
      }
      const result = await checkProcessOver(stalled)({
        file: process.execPath,
        args: ['-e', 'process.exit(0)'],
        cwd: fixture.root,
        env: process.env,
        timeoutMs: 60_000,
      })
      expect(result.exitCode).toBe(0)
      await lifetime.dispose()
    },
    LONG_MS,
  )

  it(
    'never holds a check slot for what never launched',
    async () => {
      const fixture = await fixtureFor('task-slot', ['a.txt'])
      const { root } = fixture
      const lifetime = await lifetimeUnder(fixture.storage, () => true)
      const slots = new CheckSlots({
        file: 'git',
        run: checkProcessOver(lifetime),
        env: fixtureGitEnvironment(process.env),
        root: path.join(fixture.storage, 'slots'),
        repositoryRoot: root,
        platform: process.platform,
        count: 1,
        setupCommand: '',
        cacheKey: 'slot',
        installPaths: [],
        shell: isPosix ? '/bin/sh' : 'cmd.exe',
        shellArgs: (command) => [isPosix ? '-c' : '/c', command],
        isTrusted: () => true,
        // The slots look first and see no load; it trips by the first launch.
        isHostBusy: () => false,
      })
      const job = {
        runId: 'slot',
        cwd: fixture.workerCopy,
        command: 'true',
        commandClass: 'declared' as const,
        labels: [],
        preferredRunners: [],
        lockfiles: [],
        onOutput: () => undefined,
      }
      await expect(slots.run({ ...job, timeoutMs: 50, signal: quiet })).rejects.toThrow()
      expect(slots.states()[0]).toMatchObject({ busy: false, uncertain: false })

      const stop = new AbortController()
      const stopped = slots.run({ ...job, timeoutMs: 600_000, signal: stop.signal })
      stop.abort()
      await expect(stopped).rejects.toThrow()
      expect(slots.states()[0]).toMatchObject({ busy: false, uncertain: false })
      await lifetime.dispose()
    },
    LONG_MS,
  )
})

/** A batch whose ref moves at its end, with another window taking the tree as it rolls back. */
async function refused(taskId: string) {
  const fixture = await fixtureFor(taskId, BATCH)
  const workingTree = await realpath(fixture.root)
  const taken = { isOn: false, hasMoved: false }
  const ports: EngineLandingPorts = {
    hints: () =>
      Promise.resolve(
        taken.isOn ? [{ workingTree, windowInstanceId: 'another-window', fresh: true }] : [],
      ),
    writePorts: {
      step: async (file, step) => {
        if (file !== 'c.txt' || step !== 'placed' || taken.hasMoved) return
        taken.hasMoved = true
        await moveRef(fixture)
        taken.isOn = true
      },
    },
  }
  const { outcome, merges } = await land(fixture, ports)
  return { fixture, outcome, merges, taken }
}

describe('a roll-back that could not put everything back', () => {
  it(
    'names what stayed, and Undo Merge can still put it back',
    async () => {
      const { fixture, outcome, merges, taken } = await refused('task-kept')
      expect(outcome.status).toBe('rework')
      if (outcome.refusal?.kind !== 'changed') throw new Error('nothing named')
      expect(outcome.refusal.paths).toEqual(expect.arrayContaining(BATCH))
      for (const file of BATCH) expect(await textOf(fixture, file)).toBe('after\n')
      const [record] = await landingRecords(fixture.storage)
      expect(record?.status).toBe('changed')

      taken.isOn = false
      const undone = await merges.undo?.(fixture.taskId, outcome.refusal.landingId ?? '', quiet)
      expect(undone).toEqual({ status: 'undone', kept: [] })
      for (const file of BATCH) expect(await textOf(fixture, file)).toBe('before\n')
    },
    LONG_MS,
  )
})

describe('what a landing leaves in its storage', () => {
  it(
    'no staging copy once it has rolled back',
    async () => {
      const fixture = await fixtureFor('task-copy-gone', BATCH)
      await expect(
        land(fixture, {
          writePorts: {
            step: async (file, step) => {
              if (file === 'c.txt' && step === 'placed') await moveRef(fixture)
            },
          },
        }),
      ).rejects.toThrow(UI_TEXT.teamTrafficDetails.changedSinceOpened)
      expect(await landingStatuses(fixture.storage)).toEqual(['recovered'])
      const left = await readdir(path.join(await realpath(fixture.storage), 'landing'))
      expect(left.filter((name) => name.startsWith('staging-'))).toEqual([])
    },
    LONG_MS,
  )
})
