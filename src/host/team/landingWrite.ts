// How a landing changes one file of the person's tree (CC-LANDFIX). No file system offers a
// conditional rename: a compare and a rename over the name always leave a moment in which a save is
// overwritten, with nothing left to notice it, since the tree then matches what was to land.
//
// So nothing here ever replaces a name. The file goes aside under a name of its own, atomically, and
// only then is it compared, where no one saving to its name can reach it. If it holds what the guard
// expected, the new file takes the name only if the name is still free; if it does not, it goes back
// the same way. A save before the file goes aside is what is compared. A save after takes the free
// name, and stays. Either way it is kept, or named by the reading after the batch, and never lost.
//
// What this cannot see: a program still holding the old file open that writes after the last compare.
// Its bytes go to a file about to lose its last name, as they do for any program replacing a file.
//
// On Windows a program holding the file without delete sharing refuses the rename, which is tried
// again and then fails as a held file. For the moments the name is free, a reader finds no file.

import { createHash, randomUUID } from 'node:crypto'
import {
  access,
  constants,
  copyFile,
  link,
  lstat,
  mkdir,
  open,
  readlink,
  rm,
  stat,
  symlink,
  unlink,
} from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import {
  ATOMIC_RENAME_ATTEMPTS,
  ATOMIC_RENAME_DELAY_MS,
  ATOMIC_TEMPORARY_SUFFIX,
  LANDING_ASIDE_SUFFIX,
} from '../../shared/constants'
import { errnoCode, isMissingPath } from '../canonicalPath'
import { PERMISSION_BITS, renameReplacing, withExecuteBits } from '../fsAtomic'

/** The moments between the steps: `staged`, then `aside`, `compared` and `placed`. */
export type LandingWriteStep = 'staged' | 'aside' | 'compared' | 'placed'

/** What a suite puts between the steps; the product passes none of it. */
export interface LandingWritePorts {
  readonly rename?: (from: string, to: string) => Promise<void>
  readonly link?: (existing: string, name: string) => Promise<void>
  readonly step?: (file: string, step: LandingWriteStep) => Promise<void>
}

export interface LandingWrite {
  readonly target: string
  /** The new file's bytes; absent, the file goes. */
  readonly bytes?: Uint8Array | undefined
  readonly isExecutable: boolean
  /** Whether the landing expects a file at the target at all. */
  readonly expectsFile: boolean
  /** Whether what stands at this path now holds the bytes and mode the landing expected. */
  readonly holdsExpected: (at: string) => Promise<boolean>
  /** The whole guard at the target: path, policy, bytes on disk, and the lock still this landing's. */
  readonly guard: () => Promise<boolean>
  /** The path and policy alone, once the file has gone aside; throws when they no longer hold. */
  readonly assertBound: () => Promise<void>
  readonly canWrite: () => Promise<boolean>
}

/** What a file system without hard links answers; on Windows' FAT, an invalid function reads EISDIR. */
const NO_HARD_LINK_CODES: ReadonlySet<string> = new Set([
  'EPERM',
  'ENOTSUP',
  'EOPNOTSUPP',
  'ENOSYS',
  'EISDIR',
])

/** Room left in a file name for a uuid and a suffix, under the 255 of every file system here. */
const STEM_MAX_BYTES = 200

/**
What a stage or an aside of this file starts its name with: the file's own name, or its hash where a
long name would leave no room for what follows, so a long name lands like any other.
*/
export function besideStem(target: string): string {
  const name = path.basename(target)
  return Buffer.byteLength(name) <= STEM_MAX_BYTES
    ? name
    : createHash('sha256').update(name).digest('hex')
}

const besideName = (target: string, suffix: string): string =>
  path.join(path.dirname(target), `${besideStem(target)}.${randomUUID()}${suffix}`)

const isNameTaken = (error: unknown): boolean => errnoCode(error) === 'EEXIST'
const isWithoutHardLink = (error: unknown): boolean =>
  NO_HARD_LINK_CODES.has(errnoCode(error) ?? '')

/** The guard said no while waiting to take a file aside. */
class ChangedMeanwhile extends Error {}
/** The file cannot go aside, and that is an answer: the guard said no, or it has gone. */
const isNoLongerExpected = (error: unknown): boolean =>
  error instanceof ChangedMeanwhile || isMissingPath(error)

const removeFile = (file: string): Promise<void> =>
  rm(file, { force: true, maxRetries: ATOMIC_RENAME_ATTEMPTS, retryDelay: ATOMIC_RENAME_DELAY_MS })

/** `from` under `name` too, and false rather than ever replacing what has that name. */
async function didTakeFreeName(
  from: string,
  name: string,
  ports: LandingWritePorts,
): Promise<boolean> {
  try {
    await (ports.link ?? link)(from, name)
    return true
  } catch (error: unknown) {
    if (isNameTaken(error)) return false
    if (!isWithoutHardLink(error)) throw error
  }
  // No hard links here: an exclusive copy, which still never replaces a name. A kill mid-copy leaves
  // part of a file, which Recover names rather than takes for anything.
  try {
    await copyFile(from, name, constants.COPYFILE_EXCL)
    return true
  } catch (error: unknown) {
    if (isNameTaken(error)) return false
    throw error
  }
}

/** A link the person made, as a link: a hard link to one follows it on macOS. POSIX only needs this. */
async function didTakeNameAsLink(aside: string, target: string): Promise<boolean> {
  try {
    await symlink(await readlink(aside), target)
    return true
  } catch (error: unknown) {
    if (!isNameTaken(error)) throw error
    return false
  }
}

/** The file back under its name, unless the name is taken: then it stays aside, to be named. */
export async function didPutBack(
  aside: string,
  target: string,
  ports: LandingWritePorts,
): Promise<boolean> {
  const held = await lstat(aside)
  const didTakeName =
    process.platform !== 'win32' && held.isSymbolicLink()
      ? await didTakeNameAsLink(aside, target)
      : await didTakeFreeName(aside, target, ports)
  if (didTakeName) await unlink(aside)
  return didTakeName
}

/** The new bytes beside the target, with its permissions, under a name of their own. */
async function stageBeside(write: LandingWrite, bytes: Uint8Array): Promise<string> {
  const { target } = write
  let mode: number | undefined
  if (write.expectsFile) {
    await access(target, constants.W_OK)
    const held = await stat(target)
    mode = held.mode & PERMISSION_BITS
  } else {
    await mkdir(path.dirname(target), { recursive: true })
  }
  const stage = besideName(target, ATOMIC_TEMPORARY_SUFFIX)
  const handle = await open(stage, 'wx')
  try {
    await handle.writeFile(bytes)
    if (process.platform !== 'win32') {
      const own = await handle.stat()
      await handle.chmod(withExecuteBits(mode ?? own.mode & PERMISSION_BITS, write.isExecutable))
    }
  } finally {
    await handle.close()
  }
  return stage
}

/** Takes the file aside once the guard has said yes; undefined when it says no, or it has gone. */
async function takeAside(
  write: LandingWrite,
  ports: LandingWritePorts,
): Promise<string | undefined> {
  const aside = besideName(write.target, LANDING_ASIDE_SUFFIX)
  try {
    await renameReplacing(
      write.target,
      aside,
      { sleep: delay, ...(ports.rename !== undefined && { rename: ports.rename }) },
      async () => {
        if (!(await write.guard())) throw new ChangedMeanwhile()
      },
    )
    return aside
  } catch (error: unknown) {
    if (!isNoLongerExpected(error)) throw error
    return undefined
  }
}

/** With the file aside and no one able to reach it by name. True once the new one stands. */
async function didSettleAside(
  write: LandingWrite,
  aside: string,
  stage: string | undefined,
  ports: LandingWritePorts,
): Promise<boolean> {
  const file = path.basename(write.target)
  await ports.step?.(file, 'aside')
  if (!(await write.holdsExpected(aside)) || !(await write.canWrite())) {
    await didPutBack(aside, write.target, ports)
    return false
  }
  await write.assertBound()
  await ports.step?.(file, 'compared')
  // A save took the free name: it stays, and what is aside held only what the landing expected.
  if (stage !== undefined && !(await didTakeFreeName(stage, write.target, ports))) {
    await removeFile(aside)
    return false
  }
  await ports.step?.(file, 'placed')
  // A program that held the old file open and wrote since: its bytes stay aside, and the reading
  // after the batch names them.
  if (!(await write.holdsExpected(aside))) return false
  await removeFile(aside)
  return true
}

/**
Replaces or removes one file of the person's tree, as the header says. True when the landing's change
stands; false when the file was changed, with the change kept. A failure puts the file back first.
*/
export async function didLandOneFile(
  write: LandingWrite,
  ports: LandingWritePorts = {},
): Promise<boolean> {
  const file = path.basename(write.target)
  let stage: string | undefined
  try {
    if (write.bytes !== undefined) stage = await stageBeside(write, write.bytes)
    await ports.step?.(file, 'staged')
    if (!write.expectsFile) {
      return (
        stage !== undefined &&
        (await write.guard()) &&
        (await didTakeFreeName(stage, write.target, ports))
      )
    }
    const aside = await takeAside(write, ports)
    if (aside === undefined) return false
    try {
      return await didSettleAside(write, aside, stage, ports)
    } catch (error: unknown) {
      await didPutBack(aside, write.target, ports)
      throw error
    }
  } catch (error: unknown) {
    // Gone since the first compare: there is nothing to replace, and that is a change.
    if (isMissingPath(error)) return false
    throw error
  } finally {
    if (stage !== undefined) await removeFile(stage)
  }
}
