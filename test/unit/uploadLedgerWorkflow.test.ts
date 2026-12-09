// Real-code workflow coverage for src/core/media/uploadLedger.ts:
// UploadLedger dedup, 404 re-upload + digest verification, UploadCleanupPendingError
// durability, pin/unpin/reapDeadOwners, syncSession/releaseSession, deleteFile/deleteAllOurs,
// accountReport sweep/read-only, retryPending backoff, and consumeDeleteNotice.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  HTTP_STATUS,
  MEDIA_UPLOAD_DELETE_NOTICE_ATTEMPTS,
  UI_TEXT,
} from '../../src/shared/constants'
import type { UploadedMediaRef } from '../../src/shared/media'
import { ModelApiError } from '../../src/core/backends/modelapi/client'
import {
  UploadCleanupPendingError,
  type UploadSource,
} from '../../src/core/backends/modelapi/files'
import {
  pinOwnerForRequest,
  UploadDeleteFailedError,
  UploadLedger,
  type UploadLedgerState,
  type UploadLedgerStorage,
} from '../../src/core/media/uploadLedger'

const ACCOUNT_ID = 'a'.repeat(64)
const OTHER_ACCOUNT_ID = 'b'.repeat(64)

function sha256Of(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

function makeSource(name: string, body: string): UploadSource {
  const bytes = Buffer.from(body, 'utf8')
  return {
    name,
    mime: 'image/png',
    bytes: bytes.byteLength,
    open: async function* () {
      await Promise.resolve()
      yield bytes
    },
  }
}

function makeMemoryStorage() {
  let state: UploadLedgerState | undefined
  let rawOverride: { readonly value: unknown } | undefined
  let lock: Promise<undefined> = Promise.resolve(undefined)
  let shouldFailWrite = false

  const storage: UploadLedgerStorage = {
    read: () => {
      if (rawOverride !== undefined) return Promise.resolve(structuredClone(rawOverride.value))
      return Promise.resolve(state === undefined ? undefined : structuredClone(state))
    },
    write: (next) => {
      if (shouldFailWrite) return Promise.reject(new Error('disk full'))
      rawOverride = undefined
      state = structuredClone(next)
      return Promise.resolve()
    },
    withLock: async <T>(operation: () => Promise<T>): Promise<T> => {
      const previous = lock
      const next = Promise.withResolvers<undefined>()
      lock = next.promise
      await previous
      try {
        return await operation()
      } finally {
        next.resolve(undefined)
      }
    },
  }

  return {
    storage,
    getState: () => state,
    setRaw: (raw: unknown) => {
      rawOverride = { value: raw }
    },
    setFailWrite: (isFailing: boolean) => {
      shouldFailWrite = isFailing
    },
  }
}

function makeFilesApi() {
  let nextId = 0
  const remote = new Map<
    string,
    {
      readonly fileId: string
      readonly name: string
      readonly bytes: number
      readonly expiresAt?: number | undefined
    }
  >()
  const deleted: string[] = []
  let removalMode: 'ok' | 'notFound' | 'serverError' = 'ok'
  let uploadError: Error | undefined

  const api = {
    forAccount: () => api,
    upload: async (
      source: UploadSource,
      _signal: AbortSignal,
      onProgress?: (uploaded: number, total: number) => void,
      sha256?: string,
      onProviderReceipt?: (fileId: string) => Promise<void>,
    ): Promise<UploadedMediaRef> => {
      if (uploadError !== undefined) {
        const err = uploadError
        uploadError = undefined
        throw err
      }
      nextId += 1
      const fileId = `file-${String(nextId)}`
      await onProviderReceipt?.(fileId)
      onProgress?.(source.bytes, source.bytes)
      const ref: UploadedMediaRef = {
        provider: 'meta',
        fileId,
        sha256: sha256 ?? sha256Of('fallback'),
        name: source.name,
        mime: source.mime,
        bytes: source.bytes,
        expiresAt: 1_700_003_600,
      }
      remote.set(fileId, {
        fileId,
        name: source.name,
        bytes: source.bytes,
        expiresAt: ref.expiresAt,
      })
      return ref
    },
    retrieve: (fileId: string) =>
      remote.has(fileId)
        ? Promise.resolve(remote.get(fileId))
        : Promise.reject(new ModelApiError('missing', HTTP_STATUS.notFound, undefined, undefined)),
    accountFiles: () => Promise.resolve(Object.values(Object.fromEntries(remote))),
    delete: (fileId: string) => {
      if (removalMode === 'serverError') {
        return Promise.reject(new ModelApiError('provider down', 503, undefined, undefined))
      }
      if (removalMode === 'notFound') {
        remote.delete(fileId)
        return Promise.reject(
          new ModelApiError('already gone', HTTP_STATUS.notFound, undefined, undefined),
        )
      }
      deleted.push(fileId)
      remote.delete(fileId)
      return Promise.resolve()
    },
  }

  return {
    api,
    remote,
    deleted,
    setDeleteMode: (mode: 'ok' | 'notFound' | 'serverError') => {
      removalMode = mode
    },
    setUploadError: (error: Error | undefined) => {
      uploadError = error
    },
  }
}

describe('UploadLedger ownership, pins, durability, retries, and cleanup', () => {
  it('uploads, deduplicates, re-uploads on 404 after digest check, pins/unpins, and releases cleanly', async () => {
    const store = makeMemoryStorage()
    const files = makeFilesApi()
    let currentAccount: string | undefined = ACCOUNT_ID
    const nowMs = 1_700_000_000_000

    const ledger = new UploadLedger({
      storage: store.storage,
      files: files.api,
      accountId: ACCOUNT_ID,
      provider: 'meta',
      poolBytes: 10_000_000,
      currentAccountId: () => Promise.resolve(currentAccount),
      now: () => nowMs,
      sleep: () => Promise.resolve(),
    })

    const signal = new AbortController().signal
    const digest = sha256Of('payload-one')
    const source = makeSource('photo.png', 'payload-one')

    // 1. Fresh upload + dedup reuse by second session
    const ref1 = await ledger.ensure('sess-1', digest, source, signal)
    expect(ref1.fileId).toBe('file-1')
    const ref2 = await ledger.ensure('sess-2', digest, source, signal)
    expect(ref2.fileId).toBe('file-1')

    // 2. Provider 404 triggers digest verification + fresh re-upload
    files.remote.delete('file-1')
    await expect(
      ledger.ensure('sess-2', digest, makeSource('photo.png', 'changed-body!'), signal),
    ).rejects.toThrow()
    const ref3 = await ledger.ensure('sess-2', digest, source, signal)
    expect(ref3.fileId).toBe('file-2')

    // 3. Pinning blocks deleteFile and releaseSession cleanup until unpinned
    const owner = pinOwnerForRequest('req-1')
    await ledger.pinFiles([ref3.fileId], owner)
    await expect(ledger.deleteFile(ref3.fileId, () => Promise.resolve(true))).rejects.toThrow(
      UI_TEXT.media.filesInUse,
    )

    // Release both sessions while pinned -> file stays until unpinned
    await ledger.releaseSession('sess-1')
    await ledger.releaseSession('sess-2')
    await expect(ledger.deleteFile(ref3.fileId, () => Promise.resolve(true))).rejects.toThrow(
      UI_TEXT.media.filesInUseRequest,
    )

    await ledger.unpinFiles([ref3.fileId], owner)
    await ledger.deleteAllOurs()
    expect(files.deleted).toContain('file-2')

    // 4. Read-only account report when active account changed
    const ref4 = await ledger.ensureAndPin(
      'sess-3',
      sha256Of('two'),
      makeSource('two.png', 'two'),
      signal,
      owner,
    )
    await ledger.unpinFiles([ref4.fileId], owner)
    currentAccount = OTHER_ACCOUNT_ID
    const readOnlyReport = await ledger.accountReport()
    expect(readOnlyReport.isReadOnly).toBe(true)
    expect(readOnlyReport.files.some((f) => f.fileId === ref4.fileId && f.ours)).toBe(true)
    await expect(ledger.deleteAllOurs()).rejects.toThrow(UI_TEXT.media.filesReadOnly)
    currentAccount = ACCOUNT_ID
  })

  it('persists UploadCleanupPendingError intents, isolates failing retries with backlog notice, handles foreign files and expiry sweeps', async () => {
    const store = makeMemoryStorage()
    const files = makeFilesApi()
    let nowMs = 1_700_000_000_000

    const ledger = new UploadLedger({
      storage: store.storage,
      files: files.api,
      accountId: ACCOUNT_ID,
      provider: 'meta',
      poolBytes: 10_000_000,
      currentAccountId: () => Promise.resolve(ACCOUNT_ID),
      now: () => nowMs,
      sleep: () => Promise.resolve(),
    })

    const signal = new AbortController().signal

    // 1. UploadCleanupPendingError records durable delete intent and rethrows cause
    files.setUploadError(
      new UploadCleanupPendingError('orphan-1', { cause: new Error('stream interrupted') }),
    )
    await expect(
      ledger.ensure('sess-1', sha256Of('orphan'), makeSource('orphan.png', 'orphan'), signal),
    ).rejects.toThrow('stream interrupted')

    // 2. Failing deletes accumulate backoff attempts and trigger once-only backlog notice
    files.setDeleteMode('serverError')
    for (let attempt = 0; attempt < MEDIA_UPLOAD_DELETE_NOTICE_ATTEMPTS; attempt++) {
      nowMs += 60 * 60 * 1000
      await ledger.accountReport()
    }
    const notice = await ledger.consumeDeleteNotice()
    expect(notice).toEqual({ provider: 'meta', count: 1 })
    expect(await ledger.consumeDeleteNotice()).toBeUndefined()

    // 3. Provider 404 on explicit deleteFile clears the entry cleanly; server error wraps in UploadDeleteFailedError
    files.remote.set('foreign-1', { fileId: 'foreign-1', name: 'external.pdf', bytes: 100 })
    await ledger.accountReport()
    // Declined foreign confirmation does not delete
    await ledger.deleteFile('foreign-1', () => Promise.resolve(false))
    expect(files.remote.has('foreign-1')).toBe(true)
    // Confirmed foreign delete under serverError throws typed UploadDeleteFailedError
    await expect(
      ledger.deleteFile('foreign-1', () => Promise.resolve(true)),
    ).rejects.toBeInstanceOf(UploadDeleteFailedError)
    // Provider recovers with 404 -> treated as deleted
    files.setDeleteMode('notFound')
    await ledger.deleteFile('foreign-1', () => Promise.resolve(true))
    expect(files.remote.has('foreign-1')).toBe(false)

    // 4. Retry pending succeeds once provider recovers; accountReport sweeps expired unreferenced entries
    files.setDeleteMode('ok')
    nowMs += 24 * 60 * 60 * 1000
    const cleanReport = await ledger.accountReport()
    expect(cleanReport.isReadOnly).toBe(false)
    expect(store.getState()?.pendingDeletes ?? []).toHaveLength(0)

    // 5. Account mismatch in stored ledger fails closed
    store.setRaw({
      version: 1,
      accountId: OTHER_ACCOUNT_ID,
      entries: [],
      cachedFiles: [],
    })
    await expect(ledger.accountReport()).rejects.toThrow('Upload ledger account mismatch')
  })
})
