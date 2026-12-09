import {
  constants,
  openSync,
  closeSync,
  fstatSync,
  linkSync,
  writeSync,
  fsyncSync,
  renameSync,
  unlinkSync,
} from 'node:fs'
import { open, mkdir, lstat, rename, unlink, type FileHandle } from 'node:fs/promises'
import pathModule from 'node:path'
import { randomBytes } from 'node:crypto'
import { UI_TEXT, VAULT_LIMITS } from '../../../shared/constants'
import {
  handleIdentity,
  lstatIdentity,
  sameFile,
  handleIdentitySync,
  lstatIdentitySync,
} from '../../fs/fileIdentity'

const ownerFile = constants.S_IRUSR | constants.S_IWUSR
const ownerDirectory = ownerFile | constants.S_IXUSR
function checkOwner(mode: number, uid: number): void {
  if (
    (mode & (constants.S_IRWXG | constants.S_IRWXO)) !== 0 ||
    (process.getuid && uid !== process.getuid())
  )
    throw new Error(UI_TEXT.vault.noAccess)
}
export async function vaultPrivateDirectory(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: ownerDirectory })
  const sample = await lstat(path)
  if (!sample.isDirectory() || sample.isSymbolicLink()) throw new Error(UI_TEXT.vault.noAccess)
  checkOwner(sample.mode, sample.uid)
}
class VaultClaimPublishingError extends Error {
  public constructor() {
    super(UI_TEXT.vault.noAccess)
    this.name = 'VaultClaimPublishingError'
  }
}

/** True when an open vault file briefly had two links from an in-flight `.pending` claim publish. */
export function isVaultClaimPublishing(error: unknown): boolean {
  return error instanceof VaultClaimPublishingError
}

function missingVaultFileError(): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new Error(UI_TEXT.vault.noAccess)
  error.code = 'ENOENT'
  return error
}

async function isClaimPublicationInFlight(filePath: string, file: FileHandle): Promise<boolean> {
  const current = await file.stat()
  if (current.nlink === 1) return true
  if (current.nlink !== 2) return false
  try {
    return sameFile(
      await handleIdentity(file),
      await lstatIdentity(`${filePath}${VAULT_CLAIM_PENDING_SUFFIX}`),
    )
  } catch (error: unknown) {
    if (!isVaultFileMissing(error)) throw error
    const after = await file.stat()
    return after.nlink === 1
  }
}

export async function readVaultFile(
  path: string,
  maxBytes = VAULT_LIMITS.frameBytes,
): Promise<Buffer> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  let result: Buffer | undefined
  const extra = Buffer.alloc(1)
  let hasTransferred = false
  try {
    try {
      const sample = await file.stat()
      if (!sample.isFile() || sample.size > maxBytes) throw new Error(UI_TEXT.vault.noAccess)
      checkOwner(sample.mode, sample.uid)
      if (sample.nlink === 0) throw missingVaultFileError()
      if (sample.nlink !== 1) {
        if (sample.nlink === 2 && (await isClaimPublicationInFlight(path, file)))
          throw new VaultClaimPublishingError()
        throw new Error(UI_TEXT.vault.noAccess)
      }
      result = Buffer.alloc(sample.size)
      let offset = 0
      while (offset < result.length) {
        const { bytesRead } = await file.read(result, offset, result.length - offset, offset)
        if (bytesRead === 0) throw new Error(UI_TEXT.vault.noAccess)
        offset += bytesRead
      }
      const overflow = await file.read(extra, 0, 1, offset)
      if (overflow.bytesRead !== 0) throw new Error(UI_TEXT.vault.noAccess)
    } finally {
      await file.close()
    }
    hasTransferred = true
    return result
  } finally {
    extra.fill(0)
    if (!hasTransferred) result?.fill(0)
  }
}
/** Remove only the temporary this write created; a consumed rename is already gone. */
async function dropTemporary(temporary: string): Promise<void> {
  try {
    await unlink(temporary)
  } catch {
    /* The rename may already have consumed this private temporary. */
  }
}

export async function writeVaultFile(
  path: string,
  bytes: Uint8Array,
  authorize?: () => void,
): Promise<void> {
  await vaultPrivateDirectory(pathModule.dirname(path))
  const temporary = `${path}.${randomBytes(VAULT_LIMITS.idBytes).toString('hex')}.tmp`
  const file = await open(
    temporary,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    ownerFile,
  )
  try {
    await file.writeFile(bytes)
    await file.sync()
    await file.close()
    if (authorize) {
      authorize()
      renameSync(temporary, path)
    } else await rename(temporary, path)
    const directory = await open(pathModule.dirname(path), constants.O_RDONLY)
    try {
      await directory.sync()
    } finally {
      await directory.close()
    }
  } catch (error: unknown) {
    await file.close()
    await dropTemporary(temporary)
    throw error
  }
}
/** The fixed owner-only temporary an exclusive claim publishes through. */
export const VAULT_CLAIM_PENDING_SUFFIX = '.pending'
/**
Publish the complete record, or nothing a reader can see. The bytes are
written to the owner-only temporary name and synced then published with
link(), which fails when the name exists: a publisher killed before the
link leaves only the temporary (no reader opens it), killed after it
leaves the complete record, whose provably dead holder the contender
retires by rule. Never an empty or partial record (RVCM109JE P2-1).
Cleanup only the file we created; never unlink a replacement from a
competing process.
*/
export async function vaultExclusiveFile(
  path: string,
  bytes: Uint8Array,
  onReady?: () => void | Promise<void>,
): Promise<() => Promise<void>> {
  const temporary = `${path}${VAULT_CLAIM_PENDING_SUFFIX}`
  const file = await open(
    temporary,
    constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
    ownerFile,
  )
  try {
    await file.writeFile(bytes)
    await file.sync()
    // The physical publication boundary: the crash table parks here.
    await onReady?.()
    // Publish and drop the staging name back-to-back without yielding across
    // the event loop so concurrent discovery readers rarely observe nlink === 2.
    linkSync(temporary, path)
    try {
      unlinkSync(temporary)
    } catch (error: unknown) {
      if (!isVaultFileMissing(error)) throw error
    }
    // The temporary is gone before the directory sync, so a concurrent
    // reader observes the extra link only inside this link/unlink pair
    // instead of across the whole sync: a publication in flight resolves to
    // one link before any blocking call yields.
    const directory = await open(pathModule.dirname(path), constants.O_RDONLY)
    try {
      await directory.sync()
    } finally {
      await directory.close()
    }
    const identity = await handleIdentity(file)
    await file.close()
    return async () => {
      if (sameFile(identity, await lstatIdentity(path))) await unlink(path)
    }
  } catch (error: unknown) {
    // The publication path above already closed it.
    await teardownBestEffort(() => file.close())
    // Never published: nothing a reader can see remains under our name.
    await teardownBestEffort(() => unlink(temporary))
    throw error
  }
}
/** Best effort: the original failure below rules, so teardown keeps no cause. */
async function teardownBestEffort(work: () => Promise<void>): Promise<void> {
  try {
    await work()
  } catch {
    // Best effort: the original failure below rules, so teardown keeps no cause.
  }
}

export function isVaultFileMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

/** A writer owns one descriptor. Commit and close are synchronous, so neither can cross a barrier. */
export interface VaultFileWriter {
  append(bytes: Uint8Array): void
  replace(bytes: Uint8Array): void
  close(): void
}

/** The platform's half of an owner-only file writer: identity checks stay platform-owned. */
export interface PrivateWriterPorts {
  readonly current: () => number
  readonly adopt: (fd: number) => void
  readonly release: () => void
  /** How the platform opens the exclusive replace temporary; the mode stays owner-only. */
  readonly tempFlags: number
  readonly tempMode?: number
}

/**
One owner-only file writer over the platform's descriptor checks: appends
and atomic replaces are identical everywhere, while opening, revalidation
and release stay in the ports. Both the POSIX files port and the Windows
relay write this way.
*/
export function privateFileWriter(path: string, ports: PrivateWriterPorts): VaultFileWriter {
  return {
    append: (bytes) => {
      writePrivateBytes(ports.current(), bytes)
    },
    replace: (bytes) => {
      replacePrivateFile(
        path,
        bytes,
        (temporary) => openSync(temporary, ports.tempFlags, ports.tempMode),
        ports.current,
        ports.adopt,
      )
    },
    close: () => {
      ports.release()
    },
  }
}
/** Write every byte and flush: a short write is a refused write, never a partial one. */
export const writePrivateBytes = (fd: number, bytes: Uint8Array): void => {
  let offset = 0
  while (offset < bytes.byteLength) {
    const count = writeSync(fd, bytes, offset, bytes.byteLength - offset)
    if (count === 0) throw new Error(UI_TEXT.vault.noAccess)
    offset += count
  }
  fsyncSync(fd)
}

/**
Atomically replace an owner-only file: write the bytes to an exclusive
temporary beside it, flush, rename over the path and flush the directory.
The caller opens the temporary with its own flags and adopts the winning
descriptor; any failure drops the temporary and keeps the old file. Both
the POSIX files port and the Windows relay replace this way.
*/
export function replacePrivateFile(
  path: string,
  bytes: Uint8Array,
  openTemporary: (temporary: string) => number,
  current: () => number,
  adopt: (fd: number) => void,
): void {
  current()
  const temporary = `${path}.${randomBytes(VAULT_LIMITS.idBytes).toString('hex')}.tmp`
  const fd = openTemporary(temporary)
  let isAdopted = false
  try {
    writePrivateBytes(fd, bytes)
    const previous = current()
    renameSync(temporary, path)
    closeSync(previous)
    adopt(fd)
    isAdopted = true
    // A read-only directory descriptor is all the flush needs, on every platform.
    const directory = openSync(pathModule.dirname(path), constants.O_RDONLY)
    try {
      fsyncSync(directory)
    } finally {
      closeSync(directory)
    }
  } catch (error: unknown) {
    if (!isAdopted) closeSync(fd)
    try {
      unlinkSync(temporary)
    } catch {
      /* Rename may have consumed this owned file. */
    }
    throw error
  }
}
function privateWriter(path: string): VaultFileWriter {
  const flags =
    constants.O_WRONLY |
    constants.O_APPEND |
    constants.O_CREAT |
    constants.O_NOFOLLOW |
    constants.O_NONBLOCK
  let descriptor: number | null = openSync(path, flags, ownerFile)
  const initial = fstatSync(descriptor)
  if (!initial.isFile() || initial.nlink !== 1) {
    closeSync(descriptor)
    throw new Error(UI_TEXT.vault.noAccess)
  }
  try {
    checkOwner(initial.mode, initial.uid)
  } catch (error: unknown) {
    closeSync(descriptor)
    throw error
  }
  const current = (): number => {
    if (descriptor === null) throw new Error(UI_TEXT.vault.locked)
    const held = handleIdentitySync(descriptor),
      named = lstatIdentitySync(path)
    if (!sameFile(held, named)) {
      closeSync(descriptor)
      descriptor = null
      const replacement = openSync(path, flags, ownerFile),
        sample = fstatSync(replacement)
      try {
        if (!sample.isFile() || sample.nlink !== 1) throw new Error(UI_TEXT.vault.noAccess)
        checkOwner(sample.mode, sample.uid)
      } catch (error: unknown) {
        closeSync(replacement)
        throw error
      }
      descriptor = replacement
    }
    return descriptor
  }

  return privateFileWriter(path, {
    current,
    adopt: (fd) => {
      descriptor = fd
    },
    release: () => {
      if (descriptor === null) {
        return
      }

      closeSync(descriptor)
      descriptor = null
    },
    tempFlags:
      constants.O_WRONLY |
      constants.O_APPEND |
      constants.O_CREAT |
      constants.O_EXCL |
      constants.O_NOFOLLOW,
    tempMode: ownerFile,
  })
}

/** Windows supplies native owner-DACL creation/verification; there is no POSIX-mode fallback. */
export interface VaultPrivateFilesPort {
  writer(path: string): VaultFileWriter
  directory(path: string): Promise<void>
  read(path: string, maxBytes?: number): Promise<Buffer>
  replace(path: string, bytes: Uint8Array, authorize?: () => void): Promise<void>
  claim(
    path: string,
    bytes: Uint8Array,
    onReady?: () => void | Promise<void>,
  ): Promise<() => Promise<void>>
}
export class UnixVaultPrivateFiles implements VaultPrivateFilesPort {
  constructor() {
    if (process.platform === 'win32') throw new Error(UI_TEXT.vault.noAccess)
  }
  writer(path: string): VaultFileWriter {
    return privateWriter(path)
  }
  async directory(path: string): Promise<void> {
    await vaultPrivateDirectory(path)
  }
  async read(path: string, maxBytes?: number): Promise<Buffer> {
    return await readVaultFile(path, maxBytes)
  }
  async replace(path: string, bytes: Uint8Array, authorize?: () => void): Promise<void> {
    await writeVaultFile(path, bytes, authorize)
  }
  async claim(
    path: string,
    bytes: Uint8Array,
    onReady?: () => void | Promise<void>,
  ): Promise<() => Promise<void>> {
    return await vaultExclusiveFile(path, bytes, onReady)
  }
}
