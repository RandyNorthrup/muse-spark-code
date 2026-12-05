import type { Stats } from 'node:fs'
import { lstat, readdir, readFile, rm, unlink } from 'node:fs/promises'
import path from 'node:path'
import * as z from 'zod/mini'
import type { BlobBatch, LandingIntent } from '../../core/team/teamMerge'
import { lstatIdentity } from '../../core/fs/fileIdentity'
import { isSamePath } from '../../core/paths'
import {
  ATOMIC_RENAME_ATTEMPTS,
  ATOMIC_RENAME_DELAY_MS,
  ATOMIC_TEMPORARY_SUFFIX,
  LANDING_ASIDE_SUFFIX,
  TEAM_LANDING_PART_MAX_BYTES,
  TEAM_SCHED_ID_MAX_CHARS,
  TEAM_WRITE_SET_MAX,
} from '../../shared/constants'
import { UI_TEXT } from '../../shared/constants'
import { canonicalPath, errnoCode, isMissingPath } from '../canonicalPath'
import { isOwnedFile } from '../fsAtomic'
import { besideStem, didLandOneFile, didPutBack, type LandingWritePorts } from './landingWrite'
import { blobId, guardMode, type LandingFacts, type StagingCopy } from './stagingCopy'
import type { JournalRead, TeamJournal } from './teamJournal'

const blobSchema = z.strictObject({
  oid: z.string().check(z.regex(/^[a-f0-9]+$/u)),
  mode: z.enum(['100644', '100755', '120000']),
})
const stageIdSchema = z.uuid()
const landingIdSchema = z
  .string()
  .check(
    z.minLength(1),
    z.maxLength(TEAM_SCHED_ID_MAX_CHARS),
    z.regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/u),
  )
const fileSchema = z.strictObject({
  path: z.string().check(
    z.minLength(1),
    z.refine(
      (name) =>
        !name.includes('\0') &&
        !name.includes(':') &&
        !name.includes('\\') &&
        !name.startsWith('/') &&
        name.split('/').every((part) => !['.', '..', '.git', ''].includes(part.toLowerCase())),
    ),
  ),
  before: z.nullable(blobSchema),
  after: z.nullable(blobSchema),
  tasks: z.array(landingIdSchema).check(z.minLength(1), z.maxLength(TEAM_WRITE_SET_MAX)),
})
const partCountSchema = z.int().check(z.gte(1))
const recordSchema = z
  .strictObject({
    id: landingIdSchema,
    windowInstanceId: landingIdSchema,
    root: z.string(),
    head: z.string(),
    snapshotTree: z.string(),
    checkIdentity: z.string(),
    status: z.enum(['open', 'landed', 'recovered', 'changed']),
    // As many as the batch changed: no bound of ours on what one landing can carry (D121). Past
    // what one small record holds, they are in parts of their own, and these say how many.
    files: z.array(fileSchema),
    conflicts: z.array(z.string()),
    fileParts: z.optional(partCountSchema),
    conflictParts: z.optional(partCountSchema),
  })
  .check(
    z.refine(
      (record) => new Set(record.files.map((file) => file.path)).size === record.files.length,
    ),
  )

export type LandingRecord = z.infer<typeof recordSchema>
export type LandingFile = z.infer<typeof fileSchema>

type LandingList = 'files' | 'conflicts'
/** Past this many entries a list goes in parts without adding up its bytes first. */
const LANDING_WHOLE_MAX_ENTRIES = 1000
const LANDING_PART_PREFIX = 'landingpart-'
const landingPartName = (id: string, list: LandingList, at: number): string =>
  `${LANDING_PART_PREFIX}${id}-${list}-${String(at)}`
const landingPartPattern = /^landingpart-(.+)-(?:files|conflicts)-\d+$/u

/** Whether a list is small enough to stay in the record itself. */
function isWithinTheRecord(entries: readonly unknown[]): boolean {
  if (entries.length > LANDING_WHOLE_MAX_ENTRIES) return false
  let bytes = 0
  for (const entry of entries) bytes += Buffer.byteLength(JSON.stringify(entry))
  return bytes <= TEAM_LANDING_PART_MAX_BYTES
}

/** A record, its lists read back from their parts: each a small read, with a turn between them. */
export async function wholeLanding(
  store: Pick<TeamJournal, 'read'>,
  record: LandingRecord,
): Promise<LandingRecord> {
  const readList = async <T>(
    list: LandingList,
    parts: number | undefined,
    schema: z.core.$ZodType<T>,
  ): Promise<T[] | undefined> => {
    if (parts === undefined) return undefined
    const entries: T[] = []
    for (let at = 0; at < parts; at += 1) {
      const part = await store.read(landingPartName(record.id, list, at), z.array(schema))
      if (part.kind !== 'record') throw new Error(UI_TEXT.teamTrafficDetails.changedSinceOpened)
      for (const entry of part.value) entries.push(entry)
    }
    return entries
  }
  const [files, conflicts] = [
    await readList('files', record.fileParts, fileSchema),
    await readList('conflicts', record.conflictParts, z.string()),
  ]
  return {
    ...record,
    ...(files !== undefined && { files }),
    ...(conflicts !== undefined && { conflicts }),
  }
}

/** One landing-* entry read across the window's and foreign journal stores. */
export interface LandingScanEntry {
  readonly name: string
  readonly raw: JournalRead<unknown>
  /** The store that owns the entry: recovery authority is its owner's. */
  readonly owner: TeamJournal['owner']
  readonly store: TeamJournal
}

export interface LandingScan {
  /** True when a foreign journal is unreadable: the caller blocks landing. */
  readonly blocked: boolean
  readonly entries: readonly LandingScanEntry[]
}

/** Reads every landing-* entry across the window's and foreign journal stores. */
export async function scanLandingEntries(journalStore: TeamJournal): Promise<LandingScan> {
  const foreign = await journalStore.otherWindows()
  if (foreign.unreadable.length > 0) return { blocked: true, entries: [] }
  const entries: LandingScanEntry[] = []
  const stores = [journalStore, ...foreign.journals]
  for (const store of stores) {
    const names = await store.names()
    for (const name of names) {
      if (!name.startsWith('landing-')) continue
      entries.push({ name, raw: await store.read(name, z.unknown()), owner: store.owner, store })
    }
  }
  return { blocked: false, entries }
}

/** What the file system answers while something holds a record: it goes next time. */
const isHeldRecord = (error: unknown): boolean =>
  ['EPERM', 'EBUSY', 'EACCES', 'ENOTEMPTY'].includes(errnoCode(error) ?? '')

/**
Removes what no one can need again: a landed or recovered record, of any window, with its parts; a
changed one only Undo Merge reads, once no fresh window can be its owner; and parts left by a window
killed before their record. Whatever cannot go now goes next time.
*/
export async function pruneFinishedLandings(
  scanned: LandingScan,
  liveWindows: ReadonlySet<string>,
  own: TeamJournal,
): Promise<void> {
  const remove = async (store: TeamJournal, name: string): Promise<void> => {
    try {
      await store.remove(name)
    } catch (error: unknown) {
      if (!isHeldRecord(error)) throw error
    }
  }
  const stores = new Map<string, TeamJournal>([[own.owner.instanceId, own]])
  const kept = new Map<string, Set<string>>()
  for (const entry of scanned.entries) {
    stores.set(entry.owner.instanceId, entry.store)
    const instance = entry.owner.instanceId
    const read = entry.raw.kind === 'record' ? recordSchema.safeParse(entry.raw.value) : undefined
    const status = read?.success === true ? read.data.status : undefined
    const isFinished =
      status === 'landed' ||
      status === 'recovered' ||
      (status === 'changed' && instance !== own.owner.instanceId && !liveWindows.has(instance))
    if (!isFinished) {
      const ids = kept.get(instance) ?? new Set<string>()
      ids.add(entry.name.slice('landing-'.length))
      kept.set(instance, ids)
      continue
    }
    await remove(entry.store, entry.name)
  }
  for (const [instance, store] of stores) {
    const names = await store.names()
    for (const name of names) {
      const id = landingPartPattern.exec(name)?.[1]
      if (id !== undefined && kept.get(instance)?.has(id) !== true) await remove(store, name)
    }
  }
}

/** Parses one scanned value as the record its name claims; malformed input throws. */
export function parseLandingEntry(name: string, value: unknown): LandingRecord {
  landingIdSchema.parse(name.slice('landing-'.length))
  return recordSchema.parse(value)
}

/*
True when an open landing for this root exists, or when the scan cannot
prove otherwise: an unreadable store or a non-record entry blocks landing.
*/
export async function hasOpenLanding(
  journalStore: TeamJournal,
  canonical: string,
): Promise<boolean> {
  const scanned = await scanLandingEntries(journalStore)
  if (scanned.blocked) return true
  for (const entry of scanned.entries) {
    if (entry.raw.kind !== 'record') return true
    const record = parseLandingEntry(entry.name, entry.raw.value)
    if (record.status === 'open' && (await canonicalPath(record.root)) === canonical) return true
  }
  return false
}

/**
Lane K supplies the window's atomic, flushed journal. Its adapter retains the
referenced before/after blobs for the record's Recover/Undo lifetime.
*/
export interface LandingJournalStore {
  readonly read: (id: string) => Promise<unknown>
  readonly write: (record: LandingRecord) => Promise<void>
  /** One part of a long list, durable before the record that counts it. */
  readonly writePart: (recordId: string, name: string, entries: readonly unknown[]) => Promise<void>
}

/** What a person put where a landing's file stood: a link on the way there, or a folder. Theirs. */
class NotALandingFile extends Error {
  public constructor() {
    super(UI_TEXT.checkpointFailed)
  }
}
const isNotALandingFile = (error: unknown): boolean => error instanceof NotALandingFile

export interface LandingFileAccess {
  /** What will be asked for: the first blob read fetches them all, in one git process. */
  readonly expect: (blobs: readonly LandingFile['before'][]) => void
  readonly read: (file: string) => Promise<LandingFile['before']>
  /** As `read`, for what must finish whatever stands there: undefined when no file of ours can. */
  readonly standing: (file: string) => Promise<LandingFile['before'] | undefined>
  /** Must compare expected bytes/mode immediately before each rename/removal. */
  readonly replace: (
    file: string,
    expected: LandingFile['before'],
    replacement: LandingFile['before'],
    canWrite: () => Promise<boolean>,
  ) => Promise<boolean>
  /** Removes what a killed write staged beside `file`; false when the tree stopped being ours. */
  readonly removeStages: (
    file: string,
    blobs: readonly LandingFile['before'][],
    canWrite: () => Promise<boolean>,
  ) => Promise<boolean>
}

function isSameBlob(left: LandingFile['before'], right: LandingFile['before']): boolean {
  return left === null || right === null
    ? left === right
    : left.oid === right.oid && left.mode === right.mode
}

export class LandingJournal {
  /** A record's files already in parts: closing it writes only what changed. */
  private readonly fileParts = new Map<string, number>()

  public constructor(private readonly store: LandingJournalStore) {}

  private async inParts(
    id: string,
    list: LandingList,
    entries: readonly unknown[],
  ): Promise<number> {
    let at = 0
    let part: unknown[] = []
    let bytes = 0
    const flush = async (): Promise<void> => {
      await this.store.writePart(id, landingPartName(id, list, at), part)
      at += 1
      part = []
      bytes = 0
    }
    for (const entry of entries) {
      const size = Buffer.byteLength(JSON.stringify(entry))
      if (part.length > 0 && bytes + size > TEAM_LANDING_PART_MAX_BYTES) await flush()
      part.push(entry)
      bytes += size
    }
    await flush()
    return at
  }

  /** The record as it goes on disk: small, whatever its landing's size, so that `close` always fits. */
  private async written(
    record: LandingIntent & { readonly fileParts?: number | undefined },
  ): Promise<void> {
    const { id, files, conflicts } = record
    const knownParts = record.fileParts ?? this.fileParts.get(id)
    const fileParts =
      knownParts === undefined && isWithinTheRecord(files)
        ? undefined
        : (knownParts ?? (await this.inParts(id, 'files', files)))
    if (fileParts !== undefined) this.fileParts.set(id, fileParts)
    const conflictParts = isWithinTheRecord(conflicts)
      ? undefined
      : await this.inParts(id, 'conflicts', conflicts)
    await this.store.write(
      recordSchema.parse({
        id,
        windowInstanceId: record.windowInstanceId,
        root: record.root,
        head: record.head,
        snapshotTree: record.snapshotTree,
        checkIdentity: record.checkIdentity,
        status: record.status,
        files: fileParts === undefined ? files : [],
        conflicts: conflictParts === undefined ? conflicts : [],
        ...(fileParts !== undefined && { fileParts }),
        ...(conflictParts !== undefined && { conflictParts }),
      }),
    )
  }

  /** All intents are durable before the first file; no completed-file inference. */
  public async prepare(record: LandingIntent): Promise<void> {
    if (record.status !== 'open') throw new Error('landing intent must be open')
    if (new Set(record.files.map((file) => file.path)).size !== record.files.length)
      throw new Error('landing intent names a file twice')
    await this.written(record)
  }

  public async close(
    record: LandingIntent,
    status: 'landed' | 'recovered' | 'changed',
    conflicts: readonly string[],
  ): Promise<void> {
    await this.written({ ...record, status, conflicts })
  }

  /** Caller holds its own index.lock and has authorized recovery of this owner. */
  public async recover(
    record: LandingIntent,
    access: LandingFileAccess,
    canWrite: () => Promise<boolean>,
  ): Promise<readonly string[]> {
    const conflicts: string[] = []
    const parsed = record
    access.expect(parsed.files.map((file) => file.before))
    for (const file of parsed.files.toReversed()) {
      const isClear = await access.removeStages(file.path, [file.before, file.after], canWrite)
      const current = await access.standing(file.path)
      if (
        !isClear ||
        current === undefined ||
        (!isSameBlob(current, file.before) &&
          (!isSameBlob(current, file.after) ||
            !(await access.replace(file.path, file.after, file.before, canWrite))))
      )
        conflicts.push(file.path)
    }
    await this.close(parsed, 'recovered', conflicts)
    return conflicts
  }

  /** A shared file needs Undo batch; an individual task cannot undo another's contribution. */
  public async undo(
    record: LandingIntent,
    taskId: string | null,
    access: LandingFileAccess,
    canWrite: () => Promise<boolean>,
  ): Promise<readonly string[]> {
    const parsed = record
    const conflicts: string[] = []
    let isWhole = true
    access.expect(parsed.files.map((file) => file.before))
    for (const file of parsed.files.toReversed()) {
      if (taskId !== null && (file.tasks.length > 1 || !file.tasks.includes(taskId)))
        isWhole = false
      if (taskId !== null && !file.tasks.includes(taskId)) continue
      // A file a stopped batch never reached holds its old bytes: there is nothing to put back.
      const current = await access.standing(file.path)
      if (current !== undefined && isSameBlob(current, file.before)) continue
      if (
        current === undefined ||
        (taskId !== null && file.tasks.length > 1) ||
        !(await access.replace(file.path, file.after, file.before, canWrite))
      )
        conflicts.push(file.path)
    }
    // Only a whole landing undone is over: another task's share of a batch stays to be undone.
    if (isWhole) await this.close(parsed, 'recovered', conflicts)
    return conflicts
  }
}

/** What stands at `at`, without following it; undefined when nothing does. */
async function lstatOrMissing(at: string): Promise<Stats | undefined> {
  try {
    return await lstat(at)
  } catch (error: unknown) {
    if (!isMissingPath(error)) throw error
    return undefined
  }
}

/** The same raw-byte conditional mutations serve landing, Recover and Undo. */
export function landingFileAccess(
  root: string,
  staging: StagingCopy,
  options: {
    /** M96 lane I supplies canonical/protected and unsaved-buffer admission. */
    readonly validateTarget: (file: string) => Promise<void>
    /** Git's modes for this one landing; the bytes are never kept, each guard reads them. */
    readonly facts: () => Promise<LandingFacts>
    readonly ports?: LandingWritePorts | undefined
  },
): LandingFileAccess {
  // One part of the blobs in memory at a time: what a batch writes can be far more than fits at once.
  const held = new Map<string, Buffer>()
  const wanted = new Set<string>()
  const partOf = new Map<string, BlobBatch>()
  const blobBytes = async (oid: string): Promise<Buffer> => {
    const kept = held.get(oid)
    if (kept !== undefined) return kept
    if (!partOf.has(oid)) {
      wanted.add(oid)
      const parts = await staging.blobParts(root, [...wanted])
      for (const part of parts) for (const id of part.oids) partOf.set(id, part)
      wanted.clear()
    }
    const part = partOf.get(oid)
    if (part === undefined) throw new Error(UI_TEXT.checkpointFailed)
    const fetched = await staging.readBlobPart(root, part)
    held.clear()
    for (const [id, bytes] of fetched) held.set(id, bytes)
    const read = held.get(oid)
    if (read === undefined) throw new Error(UI_TEXT.checkpointFailed)
    return read
  }
  /** `target` is where its spelling says, under the root: nothing links it away. */
  const assertReached = async (target: string): Promise<void> => {
    const canonicalRoot = await canonicalPath(root)
    const canonicalTarget = await canonicalPath(target)
    const relative = path.relative(canonicalRoot, canonicalTarget)
    // The canonical target must be the spelled one carried into canonical
    // space: a link at or below the root makes them differ. A system link
    // above the root (macOS spells temporary folders under `/var`, a link
    // to `/private/var`) is in both sides alike and cancels out.
    const spelled = path.join(canonicalRoot, path.relative(path.resolve(root), target))
    if (
      relative === '..' ||
      relative.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relative) ||
      !isSamePath(canonicalTarget, spelled, process.platform)
    )
      throw new NotALandingFile()
  }
  const targetOf = async (file: string): Promise<string> => {
    fileSchema.shape.path.parse(file)
    const target = path.resolve(root, file)
    await assertReached(target)
    await options.validateTarget(target)
    return target
  }
  /** What stands at `at` now, read from the disk, judged as the landing's `file`. */
  const blobAt = async (at: string, file: string): Promise<LandingFile['before']> => {
    try {
      const info = await lstat(at)
      if (!info.isFile()) throw new NotALandingFile()
      const facts = await options.facts()
      return {
        oid: blobId(await readFile(at), facts.head),
        mode: guardMode(file, info.mode, facts),
      }
    } catch (error: unknown) {
      if (isMissingPath(error)) return null
      throw error
    }
  }
  const read = async (file: string): Promise<LandingFile['before']> =>
    await blobAt(await targetOf(file), file)
  /** Whether what lies beside `target` can be reached: a link at the name itself does not stop that. */
  const isFolderReached = async (target: string): Promise<boolean> => {
    try {
      await assertReached(path.dirname(target))
      return true
    } catch (error: unknown) {
      if (!isNotALandingFile(error)) throw error
      return false
    }
  }
  /** The whole of one of `blobs`, or its start: a write killed while filling its stage. */
  const isLandingBytes = async (
    stage: string,
    blobs: readonly LandingFile['before'][],
  ): Promise<boolean> => {
    const bytes = await readFile(stage)
    for (const blob of blobs) {
      if (blob === null) continue
      const landed = await blobBytes(blob.oid)
      if (bytes.length <= landed.length && landed.subarray(0, bytes.length).equals(bytes))
        return true
    }
    return false
  }
  /**
  A file a killed landing took aside. With its name free it goes back, whatever it holds. With the
  name taken, it goes only if it holds this landing's bytes and so does the name; anything else is
  the person's and stays, to be named.
  */
  const isAsideSettled = async (
    aside: string,
    target: string,
    file: string,
    blobs: readonly LandingFile['before'][],
    canWrite: () => Promise<boolean>,
  ): Promise<boolean> => {
    const held = await lstatIdentity(aside)
    if (!held.isFile() && !held.isSymbolicLink()) return true
    if (!(await canWrite())) return false
    const standingFile = await lstatOrMissing(target)
    if (standingFile === undefined) return await didPutBack(aside, target, options.ports ?? {})
    if (held.isSymbolicLink() || !standingFile.isFile()) return false
    const standing = await blobAt(target, file)
    const isLandingBlob = (blob: LandingFile['before']): boolean =>
      blobs.some((landed) => landed !== null && landed.oid === blob?.oid)
    if (
      !isLandingBlob(await blobAt(aside, file)) ||
      !isLandingBlob(standing) ||
      !(await isOwnedFile(aside, held))
    )
      return false
    await unlink(aside)
    return true
  }
  return {
    expect: (blobs) => {
      for (const blob of blobs) {
        if (blob !== null && !partOf.has(blob.oid)) wanted.add(blob.oid)
      }
    },
    read,
    standing: async (file): Promise<LandingFile['before'] | undefined> => {
      try {
        return await read(file)
      } catch (error: unknown) {
        if (!isNotALandingFile(error)) throw error
        return undefined
      }
    },
    removeStages: async (file, blobs, canWrite) => {
      fileSchema.shape.path.parse(file)
      const target = path.resolve(root, file)
      if (!(await isFolderReached(target))) return false
      await options.validateTarget(target)
      const folder = path.dirname(target)
      // The name `writeFileIfUnchanged` gives a stage, in the target's folder:
      // no process ever finishes a dead lander's stage, and an untracked file
      // would ride every later snapshot. Only this landing's bytes go.
      const prefix = `${besideStem(target)}.`.toLowerCase()
      let names: readonly string[]
      try {
        names = await readdir(folder)
      } catch (error: unknown) {
        if (isMissingPath(error)) return true
        throw error
      }
      let isClear = true
      for (const name of names) {
        const lower = name.toLowerCase()
        if (
          lower.startsWith(prefix) &&
          lower.endsWith(LANDING_ASIDE_SUFFIX) &&
          stageIdSchema.safeParse(lower.slice(prefix.length, -LANDING_ASIDE_SUFFIX.length)).success
        ) {
          isClear =
            (await isAsideSettled(path.join(folder, name), target, file, blobs, canWrite)) &&
            isClear
          continue
        }
        if (
          !lower.startsWith(prefix) ||
          !lower.endsWith(ATOMIC_TEMPORARY_SUFFIX) ||
          !stageIdSchema.safeParse(lower.slice(prefix.length, -ATOMIC_TEMPORARY_SUFFIX.length))
            .success
        )
          continue
        const stage = path.join(folder, name)
        const held = await lstatIdentity(stage)
        if (!held.isFile() || !(await isLandingBytes(stage, blobs))) continue
        if (!(await isOwnedFile(stage, held)) || !(await canWrite())) return false
        await rm(stage, {
          force: true,
          maxRetries: ATOMIC_RENAME_ATTEMPTS,
          retryDelay: ATOMIC_RENAME_DELAY_MS,
        })
      }
      return isClear
    },
    replace: async (file, expected, replacement, canWrite) => {
      if (replacement?.mode === '120000') throw new Error(UI_TEXT.checkpointFailed)
      try {
        const target = await targetOf(file)
        if (!isSameBlob(await read(file), expected)) return false
        if (replacement === null && expected === null) return true
        return await didLandOneFile(
          {
            target,
            bytes: replacement === null ? undefined : await blobBytes(replacement.oid),
            isExecutable: replacement?.mode === '100755',
            expectsFile: expected !== null,
            holdsExpected: async (at) => isSameBlob(await blobAt(at, file), expected),
            guard: async () => isSameBlob(await read(file), expected) && (await canWrite()),
            assertBound: async () => {
              await targetOf(file)
            },
            canWrite,
          },
          options.ports,
        )
      } catch (error: unknown) {
        // A link or a folder of the person's in the file's place: a change like any other, kept.
        if (!isNotALandingFile(error)) throw error
        return false
      }
    },
  }
}
