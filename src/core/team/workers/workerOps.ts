// First-use worker operations, behind the create chunk: the abandoned
// reservation sweep and creation cleanup, the typed create refusals, and the
// governed worktree git runner. The host retains the sole root-grant
// authority; the only process this module starts is git through the governed
// contained launcher, never directly.
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import * as z from 'zod/mini'
import { lstat, mkdir, readFile, rm, rmdir } from 'node:fs/promises'
import { writeFileAtomic } from '../../fs/atomicFile'
import type { pathModule } from '../../workspaceRoot'
import {
  BYTES_PER_MIB,
  UI_TEXT,
  WORKER_FILE_PATH_TIMEOUT_MS,
  WORKER_NATIVE_REPLY_MAX_BYTES,
} from '../../../shared/constants'
import type { UiText } from '../../../shared/l10n/en'
import { fill, setUiText } from '../../../shared/l10n/text'
import { GOVERNED_COMMAND_FAILED } from '../../resources/launch'
import { execResourceFile, execResourceFileBytes } from '../../resources/launcher'
import { createdHelperFile, runNativeHelper } from '../../nativeHelper'
import { NativeHelperError, isNativeHelperError } from '../../../shared/nativeHelperError'
import { windowsJobHost } from '../../execGuard'
import { resourceWindowsJob } from '../../resources/admission'
import { scrubWorkerEnv } from './workerEnv'
import { TeamGitError, type TeamGit } from '../teamGit'
import type { WorkerFenceIo, WorkerFileHandle } from './workerFence'
import type { WorkerCreateProof } from './workerCreateEntry'
import { workerEnvironment } from './workerEnv'

type PlatformPath = ReturnType<typeof pathModule>
type SweepRun = NonNullable<WorkerFenceIo['workerNativeOperation']>

/** The lazy chunk installs the caller's language before use, like the host chunk does. */
export function installSweepText(table: UiText, locale: string): void {
  setUiText(table, locale)
}

/** A refusal this module already typed keeps its sentence on the way out. */
function markTyped(error: Error): Error {
  return Object.assign(error, { typedCreateRefusal: true })
}

function isTyped(error: unknown): error is Error {
  return (
    error instanceof Error && 'typedCreateRefusal' in error && error.typedCreateRefusal === true
  )
}

const receipt = z.strictObject({
  identity: z.string().check(z.regex(/^\d+:\d+$/)),
  createdFolders: z.number().check(z.int(), z.minimum(0)),
})

/**
The helper receipt at the trust boundary: a malformed identity or folder
count fails before any handle is opened, whether the operation came from
the production launcher or an injected one.
*/
export function parseWorkerReceipt(made: unknown): {
  readonly identity: string
  readonly createdFolders: number
} {
  return receipt.parse(made)
}

/**
The helper runs through resource admission under the contained profile, one
launch per file operation: the whole operation goes to a single helper
invocation with its arguments as an array. No compiler, pathname fallback,
credential or shell payload. A refused admission is a typed refusal.
*/
export async function nativeOperation(proof: WorkerCreateProof, op: string, identity = '') {
  const args = [
    op,
    proof.root,
    proof.rootIdentity,
    proof.ancestor,
    proof.ancestorIdentity,
    proof.remaining,
    identity,
  ]
  let file: string
  let command: readonly string[] = args
  let env: NodeJS.ProcessEnv = { LC_ALL: 'C' }
  let workspaceRoot: string | undefined
  let cwd: string | undefined
  if (process.platform === 'win32') {
    const job = await resourceWindowsJob()
    const systemRoot = process.env['SystemRoot'] ?? process.env['SYSTEMROOT']
    if (job === undefined || systemRoot === undefined)
      // Already the typed sentence: the mapper below keeps it rather than
      // remapping it to the generic proof failure.
      throw markTyped(new NativeHelperError('missing', UI_TEXT.nativeHelper.windowsJob))
    await job.verify()
    // The job helper as a program of its own (no PowerShell start), working
    // in its own folder, with no folder to look a name up in (the governed
    // launch drops the empty PATH, so the helper's block has none). It is a
    // file the product built in its own storage, so the launch guards it
    // against the working copy it acts in, never against whatever folder
    // this process happens to run in.
    const host = windowsJobHost(job.assemblyPath, systemRoot)
    file = host.file
    env = host.env
    cwd = host.cwd
    command = workerHostCommand(args)
    workspaceRoot = proof.root
  } else {
    const helper = createdHelperFile(
      path.join(__dirname, '..', 'native'),
      process.platform,
      process.arch,
    )
    if (helper === undefined)
      throw markTyped(
        new NativeHelperError(
          'missing',
          fill(UI_TEXT.nativeHelper.unsupported, {
            platform: process.platform,
            arch: process.arch,
          }),
        ),
      )
    file = helper
    if (process.platform === 'darwin') command = ['--created-directory', ...args]
  }
  try {
    const run = () =>
      execResourceFile('contained', file, command, {
        env: scrubWorkerEnv({ platform: process.platform, baseEnv: env }),
        timeout: WORKER_FILE_PATH_TIMEOUT_MS,
        maxBuffer: WORKER_NATIVE_REPLY_MAX_BYTES,
        windowsHide: true,
        ...(cwd !== undefined && { cwd }),
        ...(workspaceRoot !== undefined && { workspaceRoot }),
      })
    // The shipped POSIX helper says what is missing or cannot start; the
    // Windows job helper's refusals are typed by the mapper below.
    const { stdout } = await (process.platform === 'win32' ? run() : runNativeHelper(file, run))
    return receipt.parse(JSON.parse(stdout))
  } catch (error: unknown) {
    throw mapNativeError(error, proof.relative)
  }
}

/**
The helper's fixed refusal line, shared by the POSIX helper, the Windows
helper and both launchers: the reason after the prefix is a short code,
never a sentence and never a path.
*/
export const WORKER_REFUSAL_PREFIX = 'worker file helper refused: '

/** One refusal reason the worker file helpers can report, and the sentence it becomes. */
type WorkerRefusalSentence =
  'exists' | 'linked' | 'cannotCreate' | 'changed' | 'outside' | 'nativeFailed'

/**
Every refusal code the worker file helpers can produce, and the typed
sentence each becomes, as the mapper below reads them. The POSIX C helper and
the Windows C# helper emit exactly this vocabulary on standard error (the
Windows one through MuseSparkJobHost's `worker` command); the drift test pins
them.
*/
export const WORKER_REFUSALS: readonly {
  readonly reason: string
  readonly sentence: WorkerRefusalSentence
}[] = [
  { reason: 'target exists', sentence: 'exists' },
  { reason: 'parent unavailable or linked', sentence: 'linked' },
  { reason: 'file unavailable or linked', sentence: 'linked' },
  { reason: 'file is not single-link regular', sentence: 'linked' },
  { reason: 'parent is not a directory', sentence: 'cannotCreate' },
  { reason: 'invalid component', sentence: 'cannotCreate' },
  { reason: 'invalid filename', sentence: 'cannotCreate' },
  { reason: 'invalid request', sentence: 'cannotCreate' },
  { reason: 'invalid path', sentence: 'cannotCreate' },
  { reason: 'path too long', sentence: 'cannotCreate' },
  { reason: 'directory create failed', sentence: 'cannotCreate' },
  { reason: 'identity changed', sentence: 'changed' },
  { reason: 'root moved', sentence: 'changed' },
  { reason: 'parent moved', sentence: 'changed' },
  { reason: 'file name changed', sentence: 'changed' },
  { reason: 'directory name changed', sentence: 'changed' },
  { reason: 'reserved file changed', sentence: 'changed' },
  { reason: 'different device', sentence: 'changed' },
  { reason: 'different mount', sentence: 'changed' },
  { reason: 'root unavailable', sentence: 'changed' },
  { reason: 'parent unavailable', sentence: 'changed' },
  { reason: 'ancestor unavailable', sentence: 'changed' },
  { reason: 'handle path unavailable', sentence: 'changed' },
  { reason: 'directory unavailable', sentence: 'changed' },
  { reason: 'file unavailable', sentence: 'changed' },
  { reason: 'release failed', sentence: 'changed' },
  { reason: 'outside root', sentence: 'outside' },
  { reason: 'unknown operation', sentence: 'nativeFailed' },
  { reason: 'owner unavailable', sentence: 'nativeFailed' },
]

/**
The helper's fixed unexpected-failure line, emitted by the Windows helper's
`worker` command when it throws anything but a refusal: the marker plus the
exception's type name only (fixed vocabulary, never message text and never a
path). Anything else on the line is not this marker.
*/
export const WORKER_HELPER_FAILED_PREFIX = 'worker file helper failed: '

/**
The Windows job helper's arguments for one worker file operation: its
`worker` command, then the operation's own arguments, each one argument of
the program. No shell or script reads them: the governed launcher quotes each
for the C runtime and the helper's `Main` receives them as they were, so a
hostile name stays one value. A refusal arrives on standard error as the
helper's own line, typed exactly as on POSIX.
*/
export function workerHostCommand(args: readonly string[]): readonly string[] {
  return ['worker', ...args]
}

/** The first helper refusal reason in the output, if the helper refused. */
function refusalReason(text: string): string | undefined {
  const index = text.indexOf(WORKER_REFUSAL_PREFIX)
  return index === -1
    ? undefined
    : text
        .slice(index + WORKER_REFUSAL_PREFIX.length)
        .split('\n', 1)[0]
        ?.trim()
}

/**
A .NET exception type name is fixed vocabulary (letters, digits,
underscore, dots): anything else after the helper-failed marker is not a
kind this mapper trusts, so it falls through to the generic backstop.
*/
const HELPER_FAILURE_KIND = /^[A-Za-z_][A-Za-z0-9_.]*$/

/**
Assembly-load failure types: the Windows helper's helper-failed marker
carries the exception's type name, and these three mean the helper cannot
load what it runs on — FileNotFoundException (one of its framework
assemblies is missing), FileLoadException (found but refused: policy,
identity or lock), BadImageFormatException (not a managed assembly: corrupt
or wrong bitness). Each maps to the helper-unavailable sentence, never the
helper-failed one. Any other type keeps its kind for diagnosis: Execute
performs no assembly loads, so another type names a defect inside the
helper, and ArgumentException in particular stays visible now that the
helper validates names before its Path calls.
*/
const HELPER_UNAVAILABLE_KINDS: ReadonlySet<string> = new Set([
  'FileNotFoundException',
  'FileLoadException',
  'BadImageFormatException',
])

/** The helper exception's type name in the output, if the helper itself failed. */
function helperFailureKind(text: string): string | undefined {
  const index = text.indexOf(WORKER_HELPER_FAILED_PREFIX)
  if (index === -1) return undefined
  const kind = text
    .slice(index + WORKER_HELPER_FAILED_PREFIX.length)
    .split('\n', 1)[0]
    ?.trim()
  return kind !== undefined && kind !== '' && HELPER_FAILURE_KIND.test(kind) ? kind : undefined
}

/** One table row as the typed sentence, resolved in the installed language. */
function refusalError(sentence: WorkerRefusalSentence, display: string, cause: Error): Error {
  switch (sentence) {
    case 'exists': {
      return new Error(UI_TEXT.teamFileExists, { cause })
    }
    case 'linked': {
      return new Error(UI_TEXT.teamFileLinked, { cause })
    }
    case 'outside': {
      return new Error(UI_TEXT.teamFileOutside, { cause })
    }
    case 'changed': {
      return new Error(UI_TEXT.teamFileChanged, { cause })
    }
    case 'cannotCreate': {
      return new Error(fill(UI_TEXT.teamFileCannotCreate, { path: display }), { cause })
    }
    case 'nativeFailed': {
      return new Error(UI_TEXT.teamFileNativeFailed, { cause })
    }
  }
}

/**
Every helper or launcher failure as the typed sentence the worker reports.
The display path is always relative to the working copy as asked, never an
ancestor-relative suffix: every caller passes the copy-relative path.
*/
export function mapNativeError(error: unknown, display: string): Error {
  if (isTyped(error)) return error
  // The helper's own sentence (what is missing, what to do) is already typed.
  if (isNativeHelperError(error)) return markTyped(error)
  const cause = error instanceof Error ? error : new Error(UI_TEXT.teamFileNativeFailed)
  // Production carries the helper's words on stderr; the test fixture embeds
  // them in the message. Both are the helper's fixed refusals, never paths.
  const stderr =
    error instanceof Error && 'stderr' in error && typeof error.stderr === 'string'
      ? error.stderr
      : ''
  const text = `${stderr}\n${cause.message}`
  const reason = refusalReason(text)
  if (reason !== undefined) {
    const row = WORKER_REFUSALS.find((entry) => entry.reason === reason)
    if (row !== undefined) return markTyped(refusalError(row.sentence, display, cause))
    // An unknown refusal still maps to the named backstop, with its code
    // kept in the cause chain for the log.
    return markTyped(
      new Error(UI_TEXT.teamFileNativeFailed, {
        cause: new Error(`${WORKER_REFUSAL_PREFIX}${reason}`, { cause }),
      }),
    )
  }
  // The helper itself failed (never a refusal of the person's file): the
  // type name rides along as the kind, so the next defect of this sort shows
  // itself on the first run instead of hiding behind the generic backstop.
  // A failed assembly load is the exception: the helper never started, so
  // its load-failure types map to the helper-unavailable sentence instead.
  const kind = helperFailureKind(text)
  if (kind !== undefined)
    return markTyped(
      new Error(
        HELPER_UNAVAILABLE_KINDS.has(kind)
          ? UI_TEXT.teamFileHelperMissing
          : fill(UI_TEXT.teamFileHelperFailed, { kind }),
        { cause },
      ),
    )
  const isMissing =
    cause.message === 'Governed command unavailable' ||
    (cause.cause instanceof Error && 'code' in cause.cause && cause.cause.code === 'ENOENT')
  return markTyped(
    new Error(isMissing ? UI_TEXT.teamFileHelperMissing : UI_TEXT.teamFileNativeFailed, { cause }),
  )
}

/**
Errno failures the create path can produce, as the typed copy-relative
sentence. The path's syscalls are lstat (the pre-checks), openat (the
helper's exclusive create and the reopen) and mkdirat (the helper's folders):
EEXIST means the name is occupied, every other code below means the create
itself cannot run. Any further string-coded failure takes the same sentence
through the backstop below, so no raw Node error ever reaches the worker.
Exported for the regression test, which pins every name.
*/
export const CREATE_ERRNOS: ReadonlySet<string> = new Set([
  'ENOTDIR',
  'ENAMETOOLONG',
  'EACCES',
  'EPERM',
  'ELOOP',
  'EINVAL',
  'ENOSPC',
  'EROFS',
  'EBUSY',
  'EISDIR',
  'EFAULT',
  'EFBIG',
  'EIO',
  'EMLINK',
  'EMFILE',
  'ENFILE',
  'ENODEV',
  'ENOMEM',
  'ENXIO',
  'EOVERFLOW',
  'ETXTBSY',
])

export function typedCreateError(error: unknown, relative: string): Error {
  if (isTyped(error)) return error
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    // Every name in CREATE_ERRNOS, and any coded failure beyond them.
    return markTyped(
      new Error(
        error.code === 'EEXIST'
          ? UI_TEXT.teamFileExists
          : fill(UI_TEXT.teamFileCannotCreate, { path: relative }),
        { cause: error },
      ),
    )
  }
  return error instanceof Error ? error : new Error(UI_TEXT.teamFileNativeFailed, { cause: error })
}

/**
Counts below-ancestor folder components that do not exist, without creating
anything. `remaining` walks below the ancestor; `display` is the
copy-relative path the sentence prints when a probe itself fails.
*/
export async function countMissingFolders(
  p: PlatformPath,
  ancestorAbsolute: string,
  remaining: string,
  display: string,
): Promise<number> {
  const parts = remaining.split('/')
  parts.pop()
  let dir = ancestorAbsolute
  let missing = 0
  let hasSeenMissing = false
  for (const part of parts) {
    dir = p.join(dir, part)
    // Below a missing folder everything is missing; no check can change that.
    if (hasSeenMissing) {
      missing += 1
      continue
    }
    try {
      await lstat(dir)
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        missing += 1
        hasSeenMissing = true
      } else throw typedCreateError(error, display)
    }
  }
  return missing
}

/**
Best-effort removal of what a failed create made: the exact empty file
through the helper (which refuses anything changed or with content), then
at most createdFolders below-ancestor folders bottom-up with rmdir, each
only if still empty. Folders that predate the operation or arrived
concurrently are never ours to take. Never throws.
*/
export async function cleanupCreated(
  run: SweepRun,
  proof: WorkerCreateProof,
  absolute: string,
  identity: string | undefined,
  p: PlatformPath,
  createdFolders: number,
): Promise<void> {
  if (identity !== undefined) {
    try {
      await run(proof, 'worker-release', identity)
    } catch {
      /* Exact-state removal; refusal means changed, missing or gone. */
    }
  }
  try {
    const parts = proof.remaining.split('/')
    let dir = absolute
    const levels = Math.min(Math.max(createdFolders, 0), parts.length - 1)
    for (let count = 0; count < levels; count += 1) {
      dir = p.dirname(dir)
      try {
        await rmdir(dir)
      } catch {
        /* Still used, already gone, or out of our hands: leave it. */
      }
    }
  } catch {
    /* Never. */
  }
}

const liveHandles = new Map<string, WeakRef<WorkerFileHandle>>()

/** A created handle stays live while its reservation or writer holds it. */
export function trackCreated(identity: string, handle: WorkerFileHandle): void {
  liveHandles.set(identity, new WeakRef(handle))
}

export function forgetCreated(folder: string, relative: string, identity: string): void {
  liveHandles.delete(identity)
  void unrecordCreated(folder, relative, identity)
}

const reservationRecord = z.strictObject({
  folder: z.string(),
  reservations: z.array(z.strictObject({ relative: z.string(), identity: z.string() })),
})

const OWNER_DIR_MODE = 0o700

function reservationRecordFile(folder: string): string {
  const digest = createHash('sha256').update(folder).digest('hex')
  const suffix = process.getuid === undefined ? '' : `-${String(process.getuid())}`
  return path.join(tmpdir(), `muse-spark-code-worker-reservations${suffix}`, `${digest}.json`)
}

async function isOwnedDirectory(directory: string): Promise<boolean> {
  const info = await lstat(directory)
  return (
    info.isDirectory() &&
    !info.isSymbolicLink() &&
    (process.getuid === undefined || info.uid === process.getuid())
  )
}

async function writeReservationRecord(
  file: string,
  folder: string,
  reservations: readonly { readonly relative: string; readonly identity: string }[],
): Promise<void> {
  const directory = path.dirname(file)
  await mkdir(directory, { recursive: true, mode: OWNER_DIR_MODE })
  if (!(await isOwnedDirectory(directory))) return
  await writeFileAtomic(directory, path.basename(file), JSON.stringify({ folder, reservations }))
}

async function unrecordCreated(folder: string, relative: string, identity: string): Promise<void> {
  try {
    const file = reservationRecordFile(folder)
    if (!(await isOwnedDirectory(path.dirname(file)))) return
    const record = reservationRecord.parse(JSON.parse(await readFile(file, 'utf8')))
    if (record.folder !== folder) return
    const kept = record.reservations.filter(
      (entry) => !(entry.relative === relative && entry.identity === identity),
    )
    if (kept.length === record.reservations.length) return
    if (kept.length === 0) await rm(file)
    else await writeReservationRecord(file, folder, kept)
  } catch {
    /* Bookkeeping only; the file operation never depends on it. */
  }
}

export async function recordCreated(
  folder: string,
  relative: string,
  identity: string,
): Promise<void> {
  try {
    const file = reservationRecordFile(folder)
    let reservations: { readonly relative: string; readonly identity: string }[] = []
    try {
      if (await isOwnedDirectory(path.dirname(file))) {
        const record = reservationRecord.parse(JSON.parse(await readFile(file, 'utf8')))
        if (record.folder === folder) reservations = [...record.reservations]
      }
    } catch {
      /* A missing or foreign record starts fresh. */
    }
    if (reservations.every((entry) => entry.relative !== relative || entry.identity !== identity))
      reservations = [...reservations, { relative, identity }]
    await writeReservationRecord(file, folder, reservations)
  } catch {
    /* Bookkeeping only; the file operation never depends on it. */
  }
}

/**
Removes reservations this process recorded but never filled or released,
when the file is still the same empty single-link inode: the release
refuses anything changed or with content, and live reservations (whose
handle the process still holds) are never touched. Runs at the start of
the next file creation in the working copy. Never throws: entries it
cannot settle stay recorded for the next start.
*/
export async function sweepAbandonedReservations(
  folder: string,
  root: string,
  rootIdentity: string,
  p: PlatformPath,
  io: Pick<WorkerFenceIo, 'pathIdentity'>,
  run: SweepRun,
): Promise<void> {
  try {
    const file = reservationRecordFile(folder)
    if (!(await isOwnedDirectory(path.dirname(file)))) return
    const record = reservationRecord.parse(JSON.parse(await readFile(file, 'utf8')))
    if (record.folder !== folder || record.reservations.length === 0) return
    const kept: { readonly relative: string; readonly identity: string }[] = []
    for (const entry of record.reservations) {
      const parts = entry.relative.split('/')
      if (
        entry.relative === '' ||
        parts.includes('..') ||
        liveHandles.get(entry.identity)?.deref() !== undefined
      ) {
        kept.push(entry)
        continue
      }
      try {
        const absolute = p.join(root, ...parts)
        const ancestorAbsolute = p.dirname(absolute)
        const proof: WorkerCreateProof = {
          root,
          rootIdentity,
          ancestor: p.relative(root, ancestorAbsolute).split(p.sep).join('/'),
          ancestorIdentity: await io.pathIdentity(ancestorAbsolute),
          remaining: parts.at(-1) ?? '',
          relative: entry.relative,
        }
        await run(proof, 'worker-release', entry.identity)
      } catch (error: unknown) {
        // A helper refusal means the file is changed or has content: the
        // record goes, the file stays. Anything else stays recorded.
        const failure = error instanceof Error ? error : undefined
        const stderr =
          failure !== undefined && 'stderr' in failure && typeof failure.stderr === 'string'
            ? failure.stderr
            : ''
        if (
          !stderr.includes('worker file helper refused') &&
          !(failure?.message.includes('worker file helper refused') ?? false)
        )
          kept.push(entry)
        continue
      }
      // Released, already gone, or never ours: the record goes either way.
    }
    try {
      if (kept.length === 0) await rm(file)
      else await writeReservationRecord(file, folder, kept)
    } catch {
      /* The next start retries what this one could not settle. */
    }
  } catch {
    /* A missing record is the common case. */
  }
}

const GIT_TIMEOUT_MS = 120_000
const GIT_MAX_BUFFER_MIB = 256

/** Git ran, and this is the exit it chose. */
function isOwnGitExit(error: unknown): error is Error & { readonly code: number } {
  return (
    error instanceof Error &&
    error.message === GOVERNED_COMMAND_FAILED &&
    'code' in error &&
    typeof error.code === 'number' &&
    error.code >= 0
  )
}

/** Git commands that only read, whatever follows them. */
const READING_GIT: ReadonlySet<string> = new Set(['cat-file', 'ls-files', 'ls-tree', 'rev-parse'])

/**
How a git command launches. One that only reads is a probe, as the runtime's own git runner has it:
the same admission and the same containment, with no temp root of its own (D87.14). That root is two
thirds of a launch on Windows, and git never uses it. None of these runs a program of the repository's:
no filter, hook or driver, and an alias cannot hide a command of git's own. So not `diff-files`, which
asks the clean filter about a file whose stat is unsure. Anything else runs contained.
*/
export function gitLaunchProfile(args: readonly string[]): 'contained' | 'probe' {
  let at = 0
  while (args[at]?.startsWith('-') === true) at += args[at] === '-c' || args[at] === '-C' ? 2 : 1
  const command = args[at]
  const rest = args.slice(at + 1)
  const isReading =
    (command !== undefined && READING_GIT.has(command)) ||
    (command === 'hash-object' && !rest.includes('-w')) ||
    (command === 'config' && rest.includes('--get'))
  return isReading ? 'probe' : 'contained'
}

/** Binary-safe git through the governed contained launcher (first use loads it here). */
export function processTeamGit(platform: NodeJS.Platform): TeamGit {
  const fallbackEnv = workerEnvironment(process.env, platform)
  return async (args, cwd, input, env) => {
    try {
      const { stdout } = await execResourceFileBytes(gitLaunchProfile(args), 'git', [...args], {
        env: env ?? fallbackEnv,
        cwd,
        input,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: GIT_MAX_BUFFER_MIB * BYTES_PER_MIB,
        windowsHide: true,
      })
      return new Uint8Array(stdout)
    } catch (error: unknown) {
      // Git's own exit is a git failure, and callers read it as an answer about the repository: no
      // such ref, or it differs. Anything else answers nothing: a helper that is missing, a launch
      // the governor refused, a child stopped before it exited. It keeps its own type and words.
      if (!isOwnGitExit(error)) throw error
      const stderr = 'stderr' in error && typeof error.stderr === 'string' ? error.stderr : ''
      throw new TeamGitError(error.code, stderr, args[0] ?? 'git')
    }
  }
}
