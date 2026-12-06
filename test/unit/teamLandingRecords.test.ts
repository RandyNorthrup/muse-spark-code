// What a landing leaves in its journal (CC-LANDFIX, finding 7). A record stays small on disk however
// large its landing, is sized before it is read, and goes once no one can need it. Real files, the
// real journal; only the number of files in a record is more than these suites would land.
import { randomUUID } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import * as z from 'zod/mini'
import type { LandingIntent } from '../../src/core/team/teamMerge'
import {
  LandingJournal,
  parseLandingEntry,
  scanLandingEntries,
  wholeLanding,
} from '../../src/host/team/landingJournal'
import { createTeamJournal, type TeamJournal } from '../../src/host/team/teamJournal'
import { createWindowAuthority, createWindowIdentity } from '../../src/host/team/windowIdentity'
import { HOOK_CONFIG_MAX_BYTES } from '../../src/shared/constants'
import { landingFixturesIn } from './helpers/teamLander'
import {
  addLandingWorker,
  landingRecords,
  landingStatuses,
  landingTask,
  productLandingPorts,
  type LandingFixture,
} from './helpers/teamLandingFixture'

const LONG_MS = 300_000
const signal = new AbortController().signal
const fixtureFor = landingFixturesIn('asCreated')
const scratches: string[] = []
afterAll(async () => {
  for (const folder of scratches.splice(0)) await rm(folder, { recursive: true, force: true })
})

async function storeIn(prefix: string) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), prefix)))
  scratches.push(root)
  const owner = createWindowIdentity(Date.now())
  const store = createTeamJournal({
    storageDirectory: root,
    owner,
    authority: createWindowAuthority(owner, () => Promise.resolve()),
    maxRecordBytes: HOOK_CONFIG_MAX_BYTES,
    platform: process.platform,
  })
  return { store, folder: path.join(root, 'team', 'journal', owner.instanceId), owner }
}

function journalOver(store: TeamJournal): LandingJournal {
  return new LandingJournal({
    read: (id) => store.read(`landing-${id}`, z.unknown()),
    write: (record) => store.write(`landing-${record.id}`, record, z.unknown()),
    writePart: (_recordId, name, entries) => store.write(name, entries, z.array(z.unknown())),
  })
}

const BLOB = { oid: 'a'.repeat(40), mode: '100644' as const }
const intentOf = (size: number, windowInstanceId: string): LandingIntent => ({
  id: randomUUID(),
  windowInstanceId,
  root: '/a/repository',
  head: 'b'.repeat(40),
  snapshotTree: 'c'.repeat(40),
  checkIdentity: 'd'.repeat(40),
  status: 'open',
  files: Array.from({ length: size }, (_, at) => ({
    path: `folder/file-${String(at)}.txt`,
    before: BLOB,
    after: BLOB,
    tasks: ['task-a'],
  })),
  conflicts: [],
})

describe('a landing record of any size', () => {
  it(
    'is small on disk, and whole when read back, its conflicts too',
    async () => {
      const { store, folder, owner } = await storeIn('muse-records-large-')
      const journal = journalOver(store)
      const intent = intentOf(30_000, owner.instanceId)
      await journal.prepare(intent)
      const conflicts = intent.files.map((file) => file.path)
      await journal.close(intent, 'changed', conflicts)

      const names = await readdir(folder)
      expect(names.length).toBeGreaterThan(2)
      for (const name of names) {
        const info = await lstat(path.join(folder, name))
        expect(info.size).toBeLessThan(HOOK_CONFIG_MAX_BYTES)
      }
      // What a scan reads is the record alone, a few lines however large the landing.
      const header = await lstat(path.join(folder, `landing-${intent.id}.json`))
      expect(header.size).toBeLessThan(2048)

      const scanned = await scanLandingEntries(store)
      const [entry] = scanned.entries
      if (entry?.raw.kind !== 'record') throw new Error('the record did not read back')
      const parsed = parseLandingEntry(entry.name, entry.raw.value)
      expect(parsed.files).toEqual([])
      const whole = await wholeLanding(entry.store, parsed)
      expect(whole.status).toBe('changed')
      expect(whole.files).toHaveLength(30_000)
      expect(whole.files[29_999]?.path).toBe('folder/file-29999.txt')
      expect(whole.conflicts).toEqual(conflicts)
    },
    LONG_MS,
  )

  it('keeps a small one whole in its one file, as it always was', async () => {
    const { store, folder, owner } = await storeIn('muse-records-small-')
    const intent = intentOf(3, owner.instanceId)
    await journalOver(store).prepare(intent)
    expect(await readdir(folder)).toEqual([`landing-${intent.id}.json`])
    const scanned = await scanLandingEntries(store)
    const [entry] = scanned.entries
    if (entry?.raw.kind !== 'record') throw new Error('the record did not read back')
    expect(parseLandingEntry(entry.name, entry.raw.value).files).toHaveLength(3)
  })
})

describe('a journal file too large to be a record', () => {
  it('is named without being read, and left where it is', async () => {
    const { store, folder } = await storeIn('muse-records-oversized-')
    await store.write('landing-first', { a: 1 }, z.unknown())
    const oversized = path.join(folder, 'landing-oversized.json')
    await writeFile(oversized, 'x'.repeat(HOOK_CONFIG_MAX_BYTES + 1))
    expect(await store.read('landing-oversized', z.unknown())).toEqual({
      kind: 'broken',
      file: oversized,
      wasMovedAside: false,
    })
    await expect(lstat(oversized)).resolves.toBeDefined()
  })

  it("is another window's unreadable evidence too, without being read", async () => {
    const { store, folder } = await storeIn('muse-records-foreign-')
    const foreign = path.join(path.dirname(folder), randomUUID())
    await mkdir(foreign, { recursive: true })
    await writeFile(path.join(foreign, 'landing-x.json'), 'x'.repeat(HOOK_CONFIG_MAX_BYTES + 1))
    const windows = await store.otherWindows()
    expect(windows.unreadable).toEqual([path.join(foreign, 'landing-x.json')])
  })
})

async function landIn(fixture: LandingFixture, ports = productLandingPorts(fixture)) {
  const task = landingTask(fixture)
  const outcome = await ports.merges.merge(
    { ...task, outcome: { ...task.outcome, folder: await realpath(fixture.workerCopy) } },
    signal,
    { allowProtected: false },
  )
  return { outcome, ports }
}

describe('a finished landing', () => {
  it(
    "goes at the next landing, in this window's store and another's",
    async () => {
      const fixture = await fixtureFor('task-prune-a', ['a.txt'])
      const first = await landIn(fixture)
      expect(first.outcome.status).toBe('merged')
      expect(await landingStatuses(fixture.storage)).toEqual(['landed'])

      // A window of its own: the first one's record is another window's now, and finished.
      const second = await addLandingWorker(fixture, 'task-prune-b', 'b.txt')
      const landed = await landIn(second)
      expect(landed.outcome.status).toBe('merged')
      const records = await landingRecords(fixture.storage)
      expect(records.map((record) => record.status)).toEqual(['landed'])
      expect(records[0]?.files.map((file) => file.path)).toEqual(['b.txt'])
    },
    LONG_MS,
  )

  it(
    'stays while Undo Merge can still want it, and its own window can',
    async () => {
      const fixture = await fixtureFor('task-prune-changed', ['a.txt', 'b.txt'])
      const stopped = productLandingPorts(fixture, {
        writePorts: {
          step: async (file, step) => {
            if (file === 'b.txt' && step === 'staged')
              await writeFile(path.join(fixture.root, 'b.txt'), 'the person\n')
          },
        },
      })
      const { outcome } = await landIn(fixture, stopped)
      if (outcome.refusal?.kind !== 'changed') throw new Error('the batch did not stop')
      await stopped.merges.recoverLandings?.(false)
      expect(await landingStatuses(fixture.storage)).toEqual(['changed'])
      const undone = await stopped.merges.undo?.(
        fixture.taskId,
        outcome.refusal.landingId ?? '',
        signal,
      )
      expect(undone?.status).toBe('undone')
    },
    LONG_MS,
  )

  it(
    'leaves no part behind, whatever was killed before its record was written',
    async () => {
      const fixture = await fixtureFor('task-prune-orphan', ['a.txt'])
      const { outcome, ports } = await landIn(fixture)
      expect(outcome.status).toBe('merged')
      const [record] = await landingRecords(fixture.storage)
      const instance = record?.windowInstanceId ?? ''
      const folder = path.join(await realpath(fixture.storage), 'team', 'journal', instance)
      const orphan = path.join(folder, `landingpart-${randomUUID()}-files-0.json`)
      await writeFile(
        orphan,
        JSON.stringify({ version: 1, owner: { instanceId: instance, startedAt: 0 }, value: [] }),
      )
      await ports.merges.recoverLandings?.(false)
      const left = await readdir(folder)
      expect(left.filter((name) => name.startsWith('landingpart-'))).toEqual([])
    },
    LONG_MS,
  )
})
