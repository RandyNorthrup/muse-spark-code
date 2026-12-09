import { type Stats } from 'node:fs'
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { TEAM_BLOB_PART_MAX_BYTES } from '../../shared/constants'
import { isGlobMatch } from '../backends/modelapi/globLimits'
import { isProtectedPath } from '../protectedPaths'
import { isBelow, resolveWorkspacePath } from '../workspacePath'
import { pathModule } from '../workspaceRoot'
import { checkAgentsRef, type AgentsRefCheck } from './refFence'
import { isSameTeamPath, teamProgramFreeGit } from './teamWorkspaces'
import { isTeamGitError, type TeamGit } from './teamGit'
// The team's merge (M96 lane I, PLAN.md D75): a per-file three-way merge of
// a finished task's branch into the user's working tree, with `git
// merge-file`, conflicts returned for rework, protected paths, the `write-paths`
// check, the breach check, and Undo merge.
//
// The merge brings the change in as uncommitted working-tree changes: no
// commit, no merge state, no ref change on the user's branch. It keeps the
// tree's own uncommitted changes (ours is the file as it stands), uses only
// `git merge-file` (which reads no repository attributes, drivers or
// filters, so no repository program runs), and repeats the take checks
// before writing: canonical targets, no path through a link out of the
// workspace, protected paths (asked in every mode: the merge reports them
// and writes nothing until the caller re-runs with `allowProtected`), and
// the ref fence clean. No `vscode` here.

import path from 'node:path'

/** A failure that wrote nothing has nothing to undo. */
const NO_UNDO: TeamMergeUndo = { files: [] }

/** A merge failure: the stable code travels with the error. */
export class TeamMergeError extends Error {
  public constructor(
    public readonly code:
      | 'badCommit'
      | 'unsafePath'
      | 'linkEscape'
      | 'writePaths'
      | 'protected'
      | 'refBreach'
      | 'treeChanged'
      | 'mergeFailed',
    message: string,
    public readonly files: readonly string[] = [],
    public readonly undo: TeamMergeUndo = NO_UNDO,
    public readonly rollback?: {
      readonly restored: readonly string[]
      readonly refused: readonly string[]
    },
    options?: { cause?: unknown },
  ) {
    super(message, options)
    this.name = 'TeamMergeError'
  }
}

export function isTeamMergeError(value: unknown): value is TeamMergeError {
  return value instanceof Error && value.name === 'TeamMergeError'
}

const OBJECT_ID = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i
const LOSSY_DECODER = new TextDecoder('utf-8', { fatal: false })
const NUL = 0
const LINE_FEED = 0x0a
const CARRIAGE_RETURN = 0x0d
const EXECUTABLE_BIT = 0o100
const PLAIN_FILE_MODE = 0o644
const EXECUTABLE_MASK = 0o111
const READABLE_MASK = 0o444
const PERMISSION_MASK = 0o777
/** An added file compares against a non-executable default. */
const ADDED_BASE_MODE = 0o10_0644
/** merge-file caps its positive conflict count at 127; negative errors surface as 255. */
const MAX_CONFLICT_EXIT = 127

function checkCommit(value: string, what: string): string {
  if (!OBJECT_ID.test(value)) {
    throw new TeamMergeError('badCommit', `The team merge needs a commit as ${what}`)
  }
  return value
}

/** An `agents/` ref the merge re-checks before writing. */
export interface TeamMergeAgentRef {
  readonly ref: string
  readonly expected: string | undefined
  readonly actual: string | undefined
}

export interface TeamMergeSpec {
  readonly repositoryRoot: string
  readonly baseCommit: string
  readonly branchHead: string
  /** The role's `write-paths`: absent means the role may write anywhere. */
  readonly writePaths?: readonly string[] | undefined
  readonly agentRefs: readonly TeamMergeAgentRef[]
  /** The task's separate clone: conflicts are returned there for rework. */
  readonly taskFolder?: string | undefined
}

export interface TeamMergeOptions {
  /** The user approved the protected paths (asked in every mode). */
  readonly allowProtected?: boolean | undefined
  readonly platform?: NodeJS.Platform | undefined
}

export interface TeamMergeIo {
  readonly runGit: TeamGit
  readonly realPath: (candidate: string) => Promise<string>
}

export type TeamMergeChange = 'added' | 'deleted' | 'modified'

export interface TeamMergePlannedFile {
  readonly path: string
  readonly change: TeamMergeChange
  readonly isBinary: boolean
  readonly isProtected: boolean
  readonly outsideWritePaths: boolean
}

export interface TeamMergeConflict {
  readonly path: string
  readonly isBinary: boolean
}

export interface TeamMergeUndoFile {
  readonly path: string
  /** Absent when the merge created the file. */
  readonly before: Uint8Array | undefined
  /** Absent when the merge deleted the file. */
  readonly after: Uint8Array | undefined
  readonly beforeMode: number | undefined
  readonly afterMode: number | undefined
}

export interface TeamMergeUndo {
  readonly files: readonly TeamMergeUndoFile[]
}

export interface TeamMergeResult {
  readonly status: 'merged' | 'rework'
  /** Paths written cleanly (added, updated or deleted). */
  readonly written: readonly string[]
  /** Conflicts returned to the task copy; the user tree stays untouched. */
  readonly conflicts: readonly TeamMergeConflict[]
  /** Files whose executable bit the merge flipped. */
  readonly modeChanged: readonly string[]
  /** Protected paths the user approved and the merge wrote. */
  readonly protectedWritten: readonly string[]
  /** For Undo merge (M86's rule). */
  readonly undo: TeamMergeUndo
}

interface RawChange {
  readonly path: string
  readonly change: TeamMergeChange
  readonly baseMode: number | undefined
  readonly theirsMode: number | undefined
  readonly baseSha: string
  readonly theirsSha: string
}

interface PreparedFile {
  readonly file: TeamMergePlannedFile
  readonly change: RawChange
  readonly baseBytes: Uint8Array | undefined
  readonly theirsBytes: Uint8Array | undefined
}

function hasNul(bytes: Uint8Array): boolean {
  return bytes.includes(NUL)
}

/**
Raw `--raw -z` records: `:oldmode newmode oldsha newsha STATUS`, NUL,
path, NUL. `--no-renames` is always passed, so every record is one header
and one path: anything else (a rename, a copy, a second path) is refused
rather than guessed.
*/
function parseRawDiff(output: Uint8Array): readonly RawChange[] {
  const text = LOSSY_DECODER.decode(output)
  const tokens = text.split('\0').filter((token) => token !== '')
  if (tokens.length % 2 !== 0) {
    throw new TeamMergeError('mergeFailed', 'The team merge could not read the change')
  }
  const changes: RawChange[] = []
  const RECORD = /^:(\d+) (\d+) ([a-f0-9]+) ([a-f0-9]+) ([ACDMRTUXB])$/
  for (let index = 0; index < tokens.length; index += 2) {
    const header = tokens[index] ?? ''
    const file = tokens[index + 1] ?? ''
    const match = RECORD.exec(header)
    const status = match?.[5] ?? ''
    if (match === null || file === '' || status === 'R' || status === 'C') {
      throw new TeamMergeError('mergeFailed', 'The team merge could not read the change')
    }
    const baseMode = Number.parseInt(match[1] ?? '', 8)
    const theirsMode = Number.parseInt(match[2] ?? '', 8)
    let change: TeamMergeChange = 'modified'
    if (status === 'A') {
      change = 'added'
    } else if (status === 'D') {
      change = 'deleted'
    }
    changes.push({
      path: file,
      change,
      baseMode: Number.isSafeInteger(baseMode) ? baseMode : undefined,
      theirsMode: Number.isSafeInteger(theirsMode) ? theirsMode : undefined,
      baseSha: match[3] ?? '',
      theirsSha: match[4] ?? '',
    })
  }
  return changes
}

function checkUnsafePath(file: string): void {
  if (file.includes('\0') || file.startsWith(':') || file.includes('\\')) {
    throw new TeamMergeError('unsafePath', `The team merge refused an unsafe path ${file}`, [file])
  }
}

async function confinedRelative(
  io: Pick<TeamMergeIo, 'realPath'>,
  root: string,
  file: string,
  platform: NodeJS.Platform,
): Promise<string> {
  checkUnsafePath(file)
  const p = pathModule(platform)
  const textual = resolveWorkspacePath(root, file, platform)
  if (!textual.ok) {
    throw new TeamMergeError(
      'linkEscape',
      `The team merge refused a path outside the tree ${file}`,
      [file],
    )
  }
  let realRoot: string
  try {
    realRoot = await io.realPath(root)
  } catch (error) {
    // The root cannot be resolved; the resolving failure stays as the cause.
    throw new TeamMergeError(
      'linkEscape',
      `The team merge cannot resolve its root ${file}`,
      [file],
      undefined,
      undefined,
      { cause: error },
    )
  }
  const lexicalRoot = p.resolve(root)
  const rootStat = await linkOf(lexicalRoot)
  if (rootStat?.isSymbolicLink() === true) {
    throw new TeamMergeError('linkEscape', `The team merge has a linked root ${file}`, [file])
  }
  // Check every ancestor, even when the leaf already exists. A leaf-only
  // realpath check misses an ancestor link to another in-workspace folder.
  // The root's spelling may cross a system link above it that both sides
  // share (macOS spells temporary folders under `/var`, a link to
  // `/private/var`): what must hold is no link at or below the root and a
  // canonical place inside the root's canonical path.
  let current = textual.absolute
  let nearestExisting: string | undefined
  for (;;) {
    const stat = await linkOf(current)
    if (stat !== undefined) {
      nearestExisting ??= current
      if (stat.isSymbolicLink()) {
        throw new TeamMergeError(
          'linkEscape',
          `The team merge refused a path through a link ${file}`,
          [file],
        )
      }
    }
    if (isSameTeamPath(current, lexicalRoot, platform)) {
      break
    }
    current = p.dirname(current)
  }
  if (nearestExisting !== undefined) {
    const canonical = await io.realPath(nearestExisting)
    const relative = p.relative(p.toNamespacedPath(realRoot), p.toNamespacedPath(canonical))
    if (relative !== '' && !isBelow(relative, p)) {
      throw new TeamMergeError('linkEscape', `The team merge refused an outside ancestor ${file}`, [
        file,
      ])
    }
  }
  return textual.relative
}

function isWithinWritePaths(relative: string, writePaths: readonly string[]): boolean {
  return writePaths.some((entry) => {
    const pattern = entry.replace(/\/+$/, '')
    // Retain literal directory entries; wildcard entries use charter globs.
    return /[*?{[]/.test(pattern)
      ? isGlobMatch(relative, pattern)
      : relative === pattern || relative.startsWith(`${pattern}/`)
  })
}

/** Validate modes before reading objects; links and submodules remain refused. */
function checkBlobMode(mode: number | undefined, file: string): void {
  if (mode === undefined || (mode & ~EXECUTABLE_MASK) !== ADDED_BASE_MODE) {
    throw new TeamMergeError('unsafePath', `The team merge refused a non-regular file ${file}`, [
      file,
    ])
  }
}

/** What `git cat-file --batch` answered for `names`, in their order: binary-safe, and nothing else accepted. */
export function parseBlobBatch(
  output: Buffer,
  names: readonly string[],
): ReadonlyMap<string, Buffer> {
  const blobs = new Map<string, Buffer>()
  let offset = 0
  for (const name of names) {
    const newline = output.indexOf(LINE_FEED, offset)
    const header = output.subarray(offset, newline).toString('ascii')
    const match = /^([a-f0-9]{40}|[a-f0-9]{64}) blob (0|[1-9]\d*)$/.exec(header)
    const size = Number(match?.[2])
    const end = newline + 1 + size
    if (
      newline < offset ||
      match?.[1] !== name ||
      !Number.isSafeInteger(size) ||
      end >= output.length ||
      output[end] !== LINE_FEED
    ) {
      throw new TeamMergeError('mergeFailed', 'The team merge could not read its blob batch')
    }
    blobs.set(name, output.subarray(newline + 1, end))
    offset = end + 1
  }
  if (offset !== output.length) {
    throw new TeamMergeError('mergeFailed', 'The team merge received extra blob data')
  }
  return blobs
}

/** Blobs one git process is asked for, within what a runner hands back; one too big stands alone. */
export interface BlobBatch {
  readonly oids: readonly string[]
  readonly isAlone: boolean
}

/** `oids` in batches of at most `maxBytes`, by what `git cat-file --batch-check` answered for them. */
export function blobBatches(
  answer: Uint8Array,
  oids: readonly string[],
  maxBytes: number,
): readonly BlobBatch[] {
  const lines = Buffer.from(answer).toString('utf8').trim().split('\n')
  const batches: BlobBatch[] = []
  let batch: string[] = []
  let bytes = 0
  for (const [at, oid] of oids.entries()) {
    const size = Number(/^[a-f0-9]+ blob (\d+)$/u.exec(lines[at] ?? '')?.[1])
    if (!Number.isSafeInteger(size)) {
      throw new TeamMergeError('mergeFailed', 'The team merge could not read its blob sizes')
    }
    if (size > maxBytes) {
      batches.push({ oids: [oid], isAlone: true })
      continue
    }
    if (bytes + size > maxBytes && batch.length > 0) {
      batches.push({ oids: batch, isAlone: false })
      batch = []
      bytes = 0
    }
    batch.push(oid)
    bytes += size
  }
  if (batch.length > 0) batches.push({ oids: batch, isAlone: false })
  return batches
}

/** The exact immutable blobs needed by this operation, binary-safe, however large together. */
async function readBlobs(
  runGit: TeamGit,
  root: string,
  names: readonly string[],
): Promise<ReadonlyMap<string, Uint8Array>> {
  if (names.length === 0) return new Map()
  const sizes = await runGit(['cat-file', '--batch-check'], root, names.join('\n') + '\n')
  const blobs = new Map<string, Uint8Array>()
  for (const batch of blobBatches(sizes, names, TEAM_BLOB_PART_MAX_BYTES)) {
    const output = Buffer.from(
      await runGit(['cat-file', '--batch'], root, batch.oids.join('\n') + '\n'),
    )
    for (const [name, bytes] of parseBlobBatch(output, batch.oids)) blobs.set(name, bytes)
  }
  return blobs
}

function areBytesEqual(left: Uint8Array | undefined, right: Uint8Array | undefined): boolean {
  if (left === undefined || right === undefined) {
    return left === right
  }
  if (left.length !== right.length) {
    return false
  }
  for (const [index, element] of left.entries()) {
    if (element !== right[index]) {
      return false
    }
  }
  return true
}

/**
What the merge would do, without writing: the files, which are binary,
which need the protected-path approval, and which fall outside
`write-paths`. Throws for unsafe paths, link escapes and ref breaches.
The merge flow plans through the merge port before its card is shown.
*/
export async function planTeamMerge(
  io: TeamMergeIo,
  spec: TeamMergeSpec,
  platform: NodeJS.Platform = process.platform,
): Promise<readonly TeamMergePlannedFile[]> {
  const prepared = await prepareTeamMerge(io, spec, platform)
  return prepared.map(({ file }) => file)
}

async function prepareTeamMerge(
  io: TeamMergeIo,
  spec: TeamMergeSpec,
  platform: NodeJS.Platform,
): Promise<readonly PreparedFile[]> {
  const base = checkCommit(spec.baseCommit, 'base')
  const head = checkCommit(spec.branchHead, 'branch head')
  for (const agentRef of spec.agentRefs) {
    const check: AgentsRefCheck = checkAgentsRef(agentRef.ref, agentRef.expected, agentRef.actual)
    if (check.breach) {
      throw new TeamMergeError(
        'refBreach',
        `The team merge refused a moved ref ${check.ref} (${check.oldValue} to ${check.newValue})`,
        [check.ref],
      )
    }
  }
  const raw = await io.runGit(
    [
      'diff',
      '--raw',
      '--no-abbrev',
      '-z',
      '--no-color',
      '--no-ext-diff',
      '--no-textconv',
      '--no-renames',
      base,
      head,
      '--',
    ],
    spec.repositoryRoot,
  )
  const changes = parseRawDiff(raw)
  const paths: string[] = []
  const names = new Set<string>()
  for (const change of changes) {
    paths.push(await confinedRelative(io, spec.repositoryRoot, change.path, platform))
    if (change.change !== 'added') {
      checkBlobMode(change.baseMode, change.path)
      names.add(checkCommit(change.baseSha, 'base blob'))
    }
    if (change.change === 'deleted') continue
    checkBlobMode(change.theirsMode, change.path)
    names.add(checkCommit(change.theirsSha, 'branch blob'))
  }
  const blobs = await readBlobs(io.runGit, spec.repositoryRoot, [...names])
  return changes.map((change, index) => {
    const relative = paths[index] ?? change.path
    const baseBytes = change.change === 'added' ? undefined : blobs.get(change.baseSha)
    const theirsBytes = change.change === 'deleted' ? undefined : blobs.get(change.theirsSha)
    return {
      change,
      baseBytes,
      theirsBytes,
      file: {
        path: relative,
        change: change.change,
        isBinary:
          (baseBytes !== undefined && hasNul(baseBytes)) ||
          (theirsBytes !== undefined && hasNul(theirsBytes)),
        isProtected: isProtectedPath(relative.toLowerCase()),
        outsideWritePaths:
          spec.writePaths !== undefined && !isWithinWritePaths(relative, spec.writePaths),
      },
    }
  })
}

/**
The merge itself. Re-derives the plan (a preview can go stale while the
card asks), then: `write-paths` violations refuse the whole merge; a ref
breach refuses it; protected paths refuse it unless `allowProtected`;
then derives every file through `git merge-file`. Conflicts go to the
task copy under rework; no result lands in the user tree until clean.
@unwired M96 team merge applier
*/
export async function applyTeamMerge(
  io: TeamMergeIo,
  spec: TeamMergeSpec,
  options: TeamMergeOptions = {},
): Promise<TeamMergeResult> {
  const platform = options.platform ?? process.platform
  const prepared = await prepareTeamMerge(io, spec, platform)
  const planned = prepared.map(({ file }) => file)
  const outside = planned.filter((file) => file.outsideWritePaths).map((file) => file.path)
  if (outside.length > 0) {
    throw new TeamMergeError(
      'writePaths',
      `The team merge refused files outside write-paths: ${outside.join(', ')}`,
      outside,
    )
  }
  const protectedFiles = planned.filter((file) => file.isProtected).map((file) => file.path)
  if (protectedFiles.length > 0 && options.allowProtected !== true) {
    throw new TeamMergeError(
      'protected',
      `The team merge needs approval for protected paths: ${protectedFiles.join(', ')}`,
      protectedFiles,
    )
  }
  const scratch = await mkdtemp(path.join(tmpdir(), 'muse-team-merge-'))
  const written: string[] = []
  const conflicts: TeamMergeConflict[] = []
  const modeChanged: string[] = []
  const undoFiles: TeamMergeUndoFile[] = []
  const landed: TeamMergeUndoFile[] = []
  let landingRoot = spec.repositoryRoot
  try {
    try {
      for (const file of prepared) {
        const outcome = await mergeOneFile(io, spec, file, scratch, platform)
        written.push(...outcome.written)
        conflicts.push(...outcome.conflicts)
        modeChanged.push(...outcome.modeChanged)
        undoFiles.push(...outcome.undo)
      }
      if (conflicts.length > 0) {
        const taskFolder = spec.taskFolder
        const p = pathModule(platform)
        if (
          taskFolder === undefined ||
          isSameTeamPath(taskFolder, spec.repositoryRoot, platform) ||
          isBelow(
            p.relative(p.toNamespacedPath(spec.repositoryRoot), p.toNamespacedPath(taskFolder)),
            p,
          ) ||
          isBelow(
            p.relative(p.toNamespacedPath(taskFolder), p.toNamespacedPath(spec.repositoryRoot)),
            p,
          )
        ) {
          throw new TeamMergeError(
            'mergeFailed',
            'Conflicts need the task copy for rework',
            conflicts.map((file) => file.path),
          )
        }
        const taskHead = checkCommit(
          LOSSY_DECODER.decode(
            await teamProgramFreeGit(io.runGit)(
              ['rev-parse', '--verify', 'HEAD^{commit}'],
              taskFolder,
            ),
          ).trim(),
          'task head',
        )
        if (taskHead !== spec.branchHead) {
          throw new TeamMergeError('refBreach', 'The rework task copy moved since its preview')
        }
        await checkLiveRefs(io, spec)
        landingRoot = taskFolder
        const binary = new Set(
          conflicts.filter((conflict) => conflict.isBinary).map((conflict) => conflict.path),
        )
        for (const file of undoFiles) {
          // Binary conflicts keep the worker's version intact for rework.
          if (binary.has(file.path)) {
            continue
          }
          await confinedRelative(io, taskFolder, file.path, platform)
          const taskBefore = await readWorktreeFile(taskFolder, file.path)
          const taskMode = await worktreeMode(taskFolder, file.path, platform)
          const rework = { ...file, before: taskBefore, beforeMode: taskMode }
          await landFile(io, taskFolder, rework, platform, () => {
            landed.push(rework)
          })
        }
        // A ref that moved while they went in undoes them, as any failure here does.
        await checkLiveRefs(io, spec)
        return {
          status: 'rework',
          written: [],
          conflicts,
          modeChanged: [],
          protectedWritten: [],
          undo: { files: [] },
        }
      }
      // Once before and once after the batch, whatever its size: the bytes of each file are still
      // compared at its own write, and a ref that moved in between undoes what went in.
      await checkLiveRefs(io, spec)
      for (const file of undoFiles) {
        await landFile(io, spec.repositoryRoot, file, platform, () => {
          landed.push(file)
        })
      }
      await checkLiveRefs(io, spec)
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  } catch (error: unknown) {
    const undo = { files: landed }
    const rollback = await undoTeamMerge(landingRoot, undo)
    // The merge failure reaches the caller with its code, words and files;
    // the failure itself stays as the cause.
    throw new TeamMergeError(
      isTeamMergeError(error) ? error.code : 'mergeFailed',
      error instanceof Error ? error.message : 'The team merge failed',
      isTeamMergeError(error) ? error.files : [],
      undo,
      rollback,
      { cause: error },
    )
  }
  return {
    status: 'merged',
    written,
    conflicts,
    modeChanged,
    protectedWritten: options.allowProtected === true ? protectedFiles : [],
    undo: { files: undoFiles },
  }
}

/** Re-read the real ref after asynchronous planning, around each batch of writes. */
async function checkLiveRefs(io: TeamMergeIo, spec: TeamMergeSpec): Promise<void> {
  for (const agentRef of spec.agentRefs) {
    let actual: string | undefined
    try {
      actual = checkCommit(
        LOSSY_DECODER.decode(
          await io.runGit(['rev-parse', '--verify', agentRef.ref], spec.repositoryRoot),
        ).trim(),
        'live ref',
      )
    } catch (error: unknown) {
      if (!isTeamGitError(error)) {
        throw error
      }
    }
    const check = checkAgentsRef(agentRef.ref, agentRef.expected, actual)
    if (check.breach) {
      throw new TeamMergeError(
        'refBreach',
        `The team merge refused a moved ref ${check.ref} (${check.oldValue} to ${check.newValue})`,
        [check.ref],
      )
    }
  }
}

/** Confine again at each mutation, including every parent of an existing leaf. */
async function landFile(
  io: Pick<TeamMergeIo, 'realPath'>,
  root: string,
  file: TeamMergeUndoFile,
  platform: NodeJS.Platform,
  onLanded?: () => void,
): Promise<void> {
  await confinedRelative(io, root, file.path, platform)
  const absolute = path.join(root, file.path)
  if (file.after === undefined) {
    await verifyWorktreeFile(io, root, file.path, file.before, file.beforeMode, platform)
    if ((await linkOf(absolute)) !== undefined) {
      await unlink(absolute)
      onLanded?.()
    }
    return
  }
  await mkdir(path.dirname(absolute), { recursive: true })
  // Prepare bytes and mode before touching the target. A failed write or
  // chmod cannot leave a truncated target outside the transaction journal.
  const staging = await mkdtemp(path.join(path.dirname(absolute), '.muse-team-land-'))
  try {
    const staged = path.join(staging, 'file')
    await writeFile(staged, file.after)
    if (platform !== 'win32' && file.afterMode !== undefined) {
      await chmod(staged, file.afterMode)
    }
    await verifyWorktreeFile(io, root, file.path, file.before, file.beforeMode, platform)
    await rename(staged, absolute)
    onLanded?.()
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

async function worktreeMode(
  root: string,
  file: string,
  platform: NodeJS.Platform,
): Promise<number | undefined> {
  const stat = await linkOf(path.join(root, file))
  return platform === 'win32' || stat === undefined ? undefined : stat.mode & PERMISSION_MASK
}

/** Compare-and-swap admission, also used to verify Undo's restored bytes. */
async function verifyWorktreeFile(
  io: Pick<TeamMergeIo, 'realPath'>,
  root: string,
  file: string,
  bytes: Uint8Array | undefined,
  mode: number | undefined,
  platform: NodeJS.Platform,
): Promise<void> {
  await confinedRelative(io, root, file, platform)
  if (
    !areBytesEqual(await readWorktreeFile(root, file), bytes) ||
    (await worktreeMode(root, file, platform)) !== mode
  ) {
    throw new TeamMergeError('treeChanged', `The team merge refused a changed file ${file}`, [file])
  }
}

interface FileOutcome {
  readonly written: readonly string[]
  readonly conflicts: readonly TeamMergeConflict[]
  readonly modeChanged: readonly string[]
  readonly undo: readonly TeamMergeUndoFile[]
}

/** The stat at a path; a missing path is not a link. Other errors throw. */
async function linkOf(absolute: string): Promise<Stats | undefined> {
  try {
    return await lstat(absolute)
  } catch (error: unknown) {
    // A missing path is not a link; anything else is not the absence and
    // reaches the caller.
    if (!(
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'ENOENT'
    )) {
      throw error
    }
    return undefined
  }
}

async function readWorktreeFile(root: string, relative: string): Promise<Uint8Array | undefined> {
  const absolute = path.join(root, relative)
  // A link where a file belongs would write through it: refuse, never follow.
  const link = await linkOf(absolute)
  if (link?.isSymbolicLink() === true) {
    throw new TeamMergeError('linkEscape', `The team merge refused a link ${relative}`, [relative])
  }
  try {
    return await readFile(absolute)
  } catch (error: unknown) {
    // A missing file reads absent; anything else is not the absence and
    // reaches the caller.
    if (!(
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'ENOENT'
    )) {
      throw error
    }
    return undefined
  }
}

/**
Whether the file on disk is this text in a CRLF checkout: CRLF on every line over a repository that
keeps LF, which is what Git for Windows' default `core.autocrlf` leaves there. The bytes differ on
every line and none of it is the person's edit. Mixed endings are not a checkout's: they stay as they
are and merge as they are, so a line nobody touched never changes.
*/
function isCrlfCheckout(
  onDisk: Uint8Array | undefined,
  base: Uint8Array | undefined,
  theirs: Uint8Array | undefined,
): onDisk is Uint8Array {
  if (
    onDisk === undefined ||
    hasNul(onDisk) ||
    base?.includes(CARRIAGE_RETURN) === true ||
    theirs?.includes(CARRIAGE_RETURN) === true
  )
    return false
  let lines = 0
  for (const [index, byte] of onDisk.entries()) {
    if (byte === LINE_FEED) {
      if (onDisk[index - 1] !== CARRIAGE_RETURN) return false
      lines += 1
    } else if (byte === CARRIAGE_RETURN && onDisk[index + 1] !== LINE_FEED) return false
  }
  return lines > 0
}

function withCrlf(bytes: Uint8Array): Uint8Array {
  const lines = bytes.filter((byte) => byte === LINE_FEED).length
  const written = new Uint8Array(bytes.length + lines)
  let at = 0
  for (const byte of bytes) {
    if (byte === LINE_FEED) {
      written[at] = CARRIAGE_RETURN
      at += 1
    }
    written[at] = byte
    at += 1
  }
  return written
}

async function mergeOneFile(
  io: TeamMergeIo,
  spec: TeamMergeSpec,
  prepared: PreparedFile,
  scratch: string,
  platform: NodeJS.Platform,
): Promise<FileOutcome> {
  const { file, change, baseBytes, theirsBytes } = prepared
  const theirsMode = change.change === 'deleted' ? undefined : change.theirsMode
  await confinedRelative(io, spec.repositoryRoot, file.path, platform)
  const onDisk = await readWorktreeFile(spec.repositoryRoot, file.path)
  // Merged as the repository keeps the text, handed back in the line endings it stood in.
  const isCrlf = !file.isBinary && isCrlfCheckout(onDisk, baseBytes, theirsBytes)
  const oursBytes = isCrlf ? onDisk.filter((byte) => byte !== CARRIAGE_RETURN) : onDisk
  const inTree = (bytes: Uint8Array | undefined): Uint8Array | undefined =>
    isCrlf && bytes !== undefined ? withCrlf(bytes) : bytes
  const absolute = path.join(spec.repositoryRoot, file.path)
  const oursStat = await linkOf(absolute)
  const oursMode = platform === 'win32' ? undefined : oursStat?.mode
  const beforeMode = oursMode === undefined ? undefined : oursMode & PERMISSION_MASK
  const baseMode =
    change.change === 'added' ? ADDED_BASE_MODE : (change.baseMode ?? ADDED_BASE_MODE)
  const hasModeFlip =
    platform !== 'win32' &&
    theirsMode !== undefined &&
    (baseMode & EXECUTABLE_BIT) !== (theirsMode & EXECUTABLE_BIT)
  let afterMode: number | undefined
  if (platform !== 'win32' && theirsBytes !== undefined) {
    afterMode = beforeMode
    if (afterMode === undefined) {
      // A real file creation honours the process umask without reading it
      // through Node's deprecated, process-wide read/change/restore API.
      const modeFolder = await mkdtemp(path.join(scratch, 'mode-'))
      const modeFile = path.join(modeFolder, 'file')
      await writeFile(modeFile, new Uint8Array(), { mode: PLAIN_FILE_MODE })
      const modeStat = await lstat(modeFile)
      afterMode = modeStat.mode & PERMISSION_MASK
    }
    if (hasModeFlip) {
      afterMode =
        (theirsMode & EXECUTABLE_BIT) === 0
          ? afterMode & ~EXECUTABLE_MASK
          : afterMode | ((afterMode & READABLE_MASK) >> 2)
    }
  }
  const modes = beforeMode !== afterMode && hasModeFlip ? [file.path] : []
  const outcome = (after: Uint8Array | undefined, isConflict = false): FileOutcome => ({
    written: isConflict ? [] : [file.path],
    conflicts: isConflict ? [{ path: file.path, isBinary: file.isBinary }] : [],
    modeChanged: isConflict ? [] : modes,
    undo: [
      {
        path: file.path,
        before: onDisk,
        after: inTree(after),
        beforeMode,
        afterMode: isConflict ? beforeMode : afterMode,
      },
    ],
  })
  if (areBytesEqual(oursBytes, theirsBytes)) {
    return beforeMode === afterMode
      ? { written: [], conflicts: [], modeChanged: [], undo: [] }
      : outcome(theirsBytes)
  }
  if (areBytesEqual(oursBytes, baseBytes)) {
    return outcome(theirsBytes)
  }
  if (file.isBinary) {
    return outcome(oursBytes, true)
  }

  // Three-way through `git merge-file`: exit 0 is clean, positive
  // conflict counts write markers into the first scratch file. Scratch is
  // outside any repository with a pinned style, so no repository program or
  // configuration shapes the result.
  const oursTmp = path.join(scratch, 'ours')
  const baseTmp = path.join(scratch, 'base')
  const theirsTmp = path.join(scratch, 'theirs')
  await writeFile(oursTmp, oursBytes ?? new Uint8Array())
  await writeFile(baseTmp, baseBytes ?? new Uint8Array())
  await writeFile(theirsTmp, theirsBytes ?? new Uint8Array())
  let isConflicted = false
  try {
    await io.runGit(
      [
        '-c',
        'merge.conflictstyle=merge',
        'merge-file',
        '-L',
        `ours:${file.path}`,
        '-L',
        `base:${file.path}`,
        '-L',
        `theirs:${file.path}`,
        oursTmp,
        baseTmp,
        theirsTmp,
      ],
      scratch,
    )
  } catch (error: unknown) {
    if (!isTeamGitError(error) || error.exitCode < 1 || error.exitCode > MAX_CONFLICT_EXIT) {
      throw error
    }
    isConflicted = true
  }
  const merged = await readFile(oursTmp)
  return outcome(merged, isConflicted)
}

/**
Undo merge (M86's rule): restore each touched file to its bytes before
the merge, but only while the file still holds exactly what the merge
wrote. A file the user has since edited is refused and named; the rest
still restore.
*/
export async function undoTeamMerge(
  repositoryRoot: string,
  undo: TeamMergeUndo,
): Promise<{ readonly restored: readonly string[]; readonly refused: readonly string[] }> {
  const restored: string[] = []
  const refused: string[] = []
  const io = { realPath: realpath }
  for (const file of undo.files) {
    try {
      await confinedRelative(io, repositoryRoot, file.path, process.platform)
      const current = await readWorktreeFile(repositoryRoot, file.path)
      const currentStat = await linkOf(path.join(repositoryRoot, file.path))
      const currentMode = process.platform === 'win32' ? undefined : currentStat?.mode
      if (
        !areBytesEqual(current, file.after) ||
        (currentMode === undefined ? undefined : currentMode & PERMISSION_MASK) !== file.afterMode
      ) {
        refused.push(file.path)
        continue
      }
      await landFile(
        io,
        repositoryRoot,
        {
          ...file,
          before: file.after,
          beforeMode: file.afterMode,
          after: file.before,
          afterMode: file.beforeMode,
        },
        process.platform,
      )
      await verifyWorktreeFile(
        io,
        repositoryRoot,
        file.path,
        file.before,
        file.beforeMode,
        process.platform,
      )
      restored.push(file.path)
    } catch {
      // An I/O error or read-back mismatch must not be reported as restored.
      refused.push(file.path)
    }
  }
  return { restored, refused }
}

// --- M96c lane Q: landing. M96 lane I owns review/ref/path admission. ---
export interface LandingBlob {
  readonly oid: string
  readonly mode: '100644' | '100755' | '120000'
}
export interface LandingSnapshot {
  readonly head: string
  readonly tree: string
  readonly commit: string
  readonly blobs: ReadonlyMap<string, LandingBlob>
}
export interface LandingIntent {
  readonly id: string
  readonly windowInstanceId: string
  readonly root: string
  readonly head: string
  readonly snapshotTree: string
  readonly checkIdentity: string
  readonly status: 'open' | 'landed' | 'recovered' | 'changed'
  readonly files: readonly {
    readonly path: string
    readonly before: LandingBlob | null
    readonly after: LandingBlob | null
    readonly tasks: readonly string[]
  }[]
  readonly conflicts: readonly string[]
}
/** What the tree holds at one moment under the lock, read without writing anything. */
export type LandingReading = Pick<LandingSnapshot, 'head' | 'blobs'>
export interface LandingAdmission {
  readonly id: string
  readonly snapshot: LandingSnapshot
  readonly final: LandingSnapshot
  readonly checkIdentity: string
  readonly owners: ReadonlyMap<string, readonly string[]>
}

export type LandingOutcome =
  | { readonly status: 'busy' | 'denied' | 'stale' }
  | { readonly status: 'branched'; readonly branch: string; readonly holder: unknown }
  | {
      readonly status: 'landed' | 'changed'
      readonly paths: readonly string[]
      readonly intent: LandingIntent
    }
  /** A write the system refused (on Windows, a program holding the file): what was written is back. */
  | {
      readonly status: 'held'
      readonly paths: readonly string[]
      /** Files recovery left as they are, each holding other bytes. */
      readonly kept: readonly string[]
      readonly cause: unknown
      readonly intent: LandingIntent
    }

export interface LandingLock {
  readonly path: string
  readonly isHeld: () => Promise<boolean>
  readonly release: () => Promise<boolean>
}

export interface TeamLandingDeps {
  readonly windowInstanceId: string
  readonly canonicalRoot: (root: string) => Promise<string>
  /** Lane K checks this window's durable journal, including explicit takeover. */
  readonly hasOpenLanding: (root: string) => Promise<boolean>
  readonly snapshot: (root: string) => Promise<LandingReading>
  readonly checkIdentity: () => Promise<string>
  /** Void this admission and enqueue a fresh merge/check; Pause queue can hold it. */
  readonly invalidate: (admission: LandingAdmission) => Promise<void>
  readonly knownHolder: (
    root: string,
    ownedLock?: LandingLock,
  ) => Promise<{ readonly kind: string } | undefined>
  readonly takeLock: (root: string, id: string) => Promise<LandingLock | null>
  readonly defer: (root: string, admission: LandingAdmission) => Promise<string>
  /** The ordinary landing card; mode policy belongs to the host. */
  readonly confirmLanding: (admission: LandingAdmission) => Promise<boolean>
  /** Separate explicit prompt in every mode, Bypass included. */
  readonly confirmWithoutChecks: (admission: LandingAdmission) => Promise<boolean>
  readonly prepare: (intent: LandingIntent) => Promise<void>
  readonly close: (
    intent: LandingIntent,
    status: 'landed' | 'recovered' | 'changed',
    conflicts: readonly string[],
  ) => Promise<void>
  /** After the whole batch, under the lock: throws when what it was admitted on has moved. */
  readonly checkBatch: () => Promise<void>
  /** Repeat M77 canonical/protected checks and the bytes on disk before each conditional mutation. */
  readonly replace: (
    root: string,
    file: LandingIntent['files'][number],
    canWrite: () => Promise<boolean>,
  ) => Promise<boolean>
  readonly recover: (
    intent: LandingIntent,
    canWrite: () => Promise<boolean>,
  ) => Promise<readonly string[]>
  readonly undo: (
    intent: LandingIntent,
    taskId: string | null,
    canWrite: () => Promise<boolean>,
  ) => Promise<readonly string[]>
  readonly authorizeRecovery: (intent: LandingIntent) => Promise<boolean>
}

function isSameBlob(left: LandingBlob | undefined, right: LandingBlob | undefined): boolean {
  return left === undefined || right === undefined
    ? left === right
    : left.oid === right.oid && left.mode === right.mode
}

/** The same files, the same bytes and the same modes: the one tree those can make. */
function isSameTree(left: LandingSnapshot['blobs'], right: LandingSnapshot['blobs']): boolean {
  if (left.size !== right.size) return false
  for (const [name, blob] of left) {
    if (!isSameBlob(blob, right.get(name))) return false
  }
  return true
}

/** One live window owns this instance. Git's own lock handles participating processes. */
export class TeamLanding {
  private readonly active = new Set<string>()
  public constructor(private readonly deps: TeamLandingDeps) {}

  private async rollback(
    intent: LandingIntent,
    taskId: string | null | undefined,
  ): Promise<LandingOutcome> {
    const root = await this.deps.canonicalRoot(intent.root)
    if (this.active.has(root)) return { status: 'busy' }
    this.active.add(root)
    let lock: LandingLock | null = null
    let canRelease = true
    try {
      // Nobody is asked to take over while the repository is held: nothing could follow.
      if ((await this.deps.knownHolder(root)) !== undefined) return { status: 'busy' }
      if (!(await this.deps.authorizeRecovery(intent))) return { status: 'denied' }
      if ((await this.deps.knownHolder(root)) !== undefined) return { status: 'busy' }
      lock = await this.deps.takeLock(root, intent.id)
      if (lock === null) return { status: 'busy' }
      const ownedLock = lock
      const canWrite = async (): Promise<boolean> =>
        (await this.deps.knownHolder(root, ownedLock)) === undefined
      if (!(await canWrite())) return { status: 'busy' }
      canRelease = false
      const paths =
        taskId === undefined
          ? await this.deps.recover(intent, canWrite)
          : await this.deps.undo(intent, taskId, canWrite)
      canRelease = true
      return { status: paths.length === 0 ? 'landed' : 'changed', paths, intent }
    } finally {
      if (canRelease) await lock?.release()
      this.active.delete(root)
    }
  }

  public async land(
    root: string,
    admission: LandingAdmission,
    isWithoutChecks = false,
  ): Promise<LandingOutcome> {
    const canonical = await this.deps.canonicalRoot(root)
    if (this.active.has(canonical)) return { status: 'busy' }
    this.active.add(canonical)
    let lock: LandingLock | null = null
    let canRelease = true
    try {
      if (await this.deps.hasOpenLanding(canonical)) return { status: 'busy' }
      if (
        !(await this.deps.confirmLanding(admission)) ||
        (isWithoutChecks && !(await this.deps.confirmWithoutChecks(admission)))
      )
        return { status: 'denied' }
      const holder = await this.deps.knownHolder(canonical)
      if (holder !== undefined)
        return { status: 'branched', holder, branch: await this.deps.defer(canonical, admission) }
      lock = await this.deps.takeLock(canonical, admission.id)
      if (lock === null) return { status: 'busy' }
      const ownedLock = lock
      const currentHolder = await this.deps.knownHolder(canonical, ownedLock)
      if (currentHolder !== undefined)
        return {
          status: 'branched',
          holder: currentHolder,
          branch: await this.deps.defer(canonical, admission),
        }
      const canWrite = async (): Promise<boolean> =>
        (await this.deps.knownHolder(canonical, ownedLock)) === undefined
      const fresh = await this.deps.snapshot(canonical)
      if (
        !isSameTree(fresh.blobs, admission.snapshot.blobs) ||
        fresh.head !== admission.snapshot.head ||
        (await this.deps.checkIdentity()) !== admission.checkIdentity
      ) {
        await this.deps.invalidate(admission)
        return { status: 'stale' }
      }
      const files: LandingIntent['files'][number][] = []
      const paths = new Set([...fresh.blobs.keys(), ...admission.final.blobs.keys()])
      for (const path of paths) {
        const before = fresh.blobs.get(path)
        const after = admission.final.blobs.get(path)
        if (isSameBlob(before, after)) continue
        const tasks = admission.owners.get(path)
        if (tasks === undefined || tasks.length === 0) throw new Error('missing landing file owner')
        files.push({ path, before: before ?? null, after: after ?? null, tasks })
      }
      const intent: LandingIntent = {
        id: admission.id,
        windowInstanceId: this.deps.windowInstanceId,
        root: canonical,
        head: fresh.head,
        snapshotTree: admission.snapshot.tree,
        checkIdentity: admission.checkIdentity,
        status: 'open',
        files,
        conflicts: [],
      }
      await this.deps.prepare(intent)
      canRelease = false
      const changed = new Set<string>()
      let reached: string[] = []
      try {
        for (const file of files) {
          reached = [file.path]
          if (!(await canWrite()) || !(await this.deps.replace(canonical, file, canWrite))) {
            changed.add(file.path)
            break
          }
        }
        reached = []
        await this.deps.checkBatch()
      } catch (error: unknown) {
        // This window holds the lock and knows what it wrote, so it puts that back now rather
        // than leave the repository locked for the person. A recovery that fails too keeps the
        // lock and the open intent, as a killed window's do, and says why it failed.
        const kept = await this.deps.recover(intent, canWrite)
        // What stayed in the tree is not recovered: Undo Merge still has it to put back.
        if (kept.length > 0) await this.deps.close(intent, 'changed', kept)
        canRelease = true
        return { status: 'held', paths: reached, kept, cause: error, intent }
      }
      // Include untouched dependencies as well as every landed blob and HEAD.
      const after = await this.deps.snapshot(canonical)
      if (after.head !== fresh.head) changed.add('HEAD')
      const finalPaths = new Set([...after.blobs.keys(), ...admission.final.blobs.keys()])
      for (const path of finalPaths) {
        if (!isSameBlob(after.blobs.get(path), admission.final.blobs.get(path))) changed.add(path)
      }
      const conflicts = [...changed]
      // A batch something else touched did not land, whatever reached the tree.
      await this.deps.close(intent, conflicts.length === 0 ? 'landed' : 'changed', conflicts)
      canRelease = true
      return { status: conflicts.length === 0 ? 'landed' : 'changed', paths: conflicts, intent }
    } finally {
      // A partial write or failed journal close leaves the lock and open intent for Recover.
      if (canRelease) await lock?.release()
      this.active.delete(canonical)
    }
  }

  /** Apply always rebuilds/merges/checks from a new snapshot, never reuses an old green result. */
  public async apply(
    root: string,
    id: string,
    rebuild: (id: string) => Promise<LandingAdmission>,
  ): Promise<LandingOutcome> {
    return await this.land(root, await rebuild(id))
  }

  public async recover(intent: LandingIntent): Promise<LandingOutcome> {
    return await this.rollback(intent, undefined)
  }

  public async undo(intent: LandingIntent, taskId: string | null): Promise<LandingOutcome> {
    return await this.rollback(intent, taskId)
  }
}

/**
Checks commit ancestry via `git merge-base --is-ancestor` (D266 candidate
ancestry discipline): returns `true` when `ancestor` is reachable from
`descendant`, `false` on git exit 1, and throws on any other failure so an
unreadable repository fails closed instead of silently admitting an excluded branch.
*/
export async function isCommitAncestor(
  runGit: TeamGit,
  repositoryRoot: string,
  ancestor: string,
  descendant: string,
): Promise<boolean> {
  checkCommit(ancestor, 'ancestor')
  checkCommit(descendant, 'descendant')
  try {
    await runGit(['merge-base', '--is-ancestor', ancestor, descendant], repositoryRoot)
    return true
  } catch (error: unknown) {
    if (isTeamGitError(error) && error.exitCode === 1) return false
    throw error
  }
}
// --- End lane Q region. ---
