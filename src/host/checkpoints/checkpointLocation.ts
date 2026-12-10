import { stat } from 'node:fs/promises'
import path from 'node:path'
import { projectMemoryKey } from '../../core/memory/memoryLocation'
import { CHECKPOINTS_DIR, UI_TEXT } from '../../shared/constants'
import { systemPath } from '../backend/memoryIo'

export interface CheckpointLocation {
  readonly canonicalRoot: string
  readonly storageDir: string
}

export interface ResolvedCheckpointNamespace {
  readonly location: CheckpointLocation | undefined
  /**
  True when no workspace folder is open or the folder's canonical identity
  succeeded; false only when a workspace folder is open and its identity could
  not be established (fail closed).
  */
  readonly isNamespaceKnown: boolean
}

/** One physical root, across VS Code workspace identities in this global storage. */
export async function checkpointLocation(
  workspaceRoot: string | undefined,
  globalStorageDir: string,
  platform: NodeJS.Platform,
): Promise<CheckpointLocation | undefined> {
  if (workspaceRoot === undefined) {
    return undefined
  }
  const canonicalRoot = await systemPath(workspaceRoot)
  const folder = await stat(canonicalRoot)
  if (!folder.isDirectory()) {
    throw new Error(UI_TEXT.checkpointFailed)
  }
  const normalized =
    platform === 'win32'
      ? path.win32.normalize(canonicalRoot).toLowerCase()
      : path.posix.normalize(canonicalRoot)
  return {
    canonicalRoot,
    storageDir: path.join(
      globalStorageDir,
      CHECKPOINTS_DIR,
      projectMemoryKey(normalized, platform),
    ),
  }
}

/**
Resolves the window's checkpoint namespace. A folder-less window (e.g. fresh
install) has no workspace namespace to protect, so `isNamespaceKnown` stays
true while `location` is undefined (`availability` reports `noFolder`). Only a
present workspace folder whose canonical identity fails to resolve leaves
`isNamespaceKnown` false so native and turn starts fail closed.
*/
export async function resolveCheckpointNamespace(
  workspaceRoot: string | undefined,
  globalStorageDir: string,
  platform: NodeJS.Platform,
  onError?: (error: unknown) => void,
): Promise<ResolvedCheckpointNamespace> {
  if (workspaceRoot === undefined) {
    return { location: undefined, isNamespaceKnown: true }
  }
  try {
    const location = await checkpointLocation(workspaceRoot, globalStorageDir, platform)
    return { location, isNamespaceKnown: location !== undefined }
  } catch (error: unknown) {
    onError?.(error)
    return { location: undefined, isNamespaceKnown: false }
  }
}
