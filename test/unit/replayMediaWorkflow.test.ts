// Real-code coverage of ReplayMedia over real MediaBudget, responsesMediaCodec,
// MediaCostEstimator, real PNG/PDF/MP4 bytes, and real UploadLedger state.
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { responsesMediaCodec } from '../../src/core/backends/modelapi/codecs/responses'
import type { UploadSource } from '../../src/core/backends/modelapi/files'
import { MediaBudget } from '../../src/core/backends/modelapi/mediaBudget'
import { ModelApiError } from '../../src/core/backends/modelapi/modelApiError'
import type {
  CreateResponseBody,
  InputContentPart,
  InputItem,
} from '../../src/core/backends/modelapi/schemas'
import type { StoredReplayItem } from '../../src/core/backends/modelapi/sessionStore'
import { MediaCostEstimator, type CalibrationPoint } from '../../src/core/media/mediaCost'
import type { MediaModelCapabilities } from '../../src/core/media/modalityGate'
import { ReplayMedia, type ReplayMediaDeps } from '../../src/core/media/replayMedia'
import { HTTP_STATUS, UI_TEXT } from '../../src/shared/constants'
import type { StoredMediaPart, UploadedMediaRef } from '../../src/shared/media'
import { usdAmountSchema } from '../../src/shared/usdSchema'
import { videoFixture } from './helpers/media/fixtures'
import { pdfFixture } from './helpers/pdfFixture'

const MODEL_FULL = 'muse-spark-1.3'
const MODEL_TEXT_ONLY = 'text-only-model'
const MODEL_NO_FILES = 'inline-only-model'

function makePngBytes(): Buffer {
  // Valid PNG signature + IHDR chunk (readImageInfo parses signature + IHDR dimensions).
  const bytes = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0)
  bytes.writeUInt32BE(13, 8)
  bytes.write('IHDR', 12, 'ascii')
  bytes.writeUInt32BE(16, 16)
  bytes.writeUInt32BE(12, 20)
  bytes[24] = 8
  bytes[25] = 2
  return bytes
}

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function makeSource(name: string, mime: string, bytes: Uint8Array): UploadSource {
  return {
    name,
    mime,
    bytes: bytes.byteLength,
    open: () =>
      (async function* stream() {
        await Promise.resolve()
        yield bytes
      })(),
  }
}

function capabilitiesFor(modelId: string): MediaModelCapabilities {
  if (modelId === MODEL_TEXT_ONLY) {
    return {
      modelId,
      modelName: 'Text Only',
      provider: 'meta',
      files: 'no',
      modalities: {
        image: { support: 'no', formats: [] },
        document: { support: 'no', formats: [] },
        video: { support: 'no', formats: [] },
        audio: { support: 'no', formats: [] },
      },
    }
  }
  if (modelId === MODEL_NO_FILES) {
    return {
      modelId,
      modelName: 'Inline Only',
      provider: 'meta',
      files: 'no',
      modalities: {
        image: { support: 'yes', formats: ['image/png'], inlineMaxBytes: 1_000_000 },
        document: { support: 'yes', formats: ['application/pdf'], inlineMaxBytes: 1_000_000 },
        video: { support: 'no', formats: [] },
        audio: { support: 'no', formats: [] },
      },
    }
  }
  return {
    modelId,
    modelName: 'Muse Spark 1.3',
    provider: 'meta',
    files: 'yes',
    modalities: {
      image: {
        support: 'yes',
        formats: ['image/png'],
        inlineMaxBytes: 1_000_000,
        uploadMaxBytes: 10_000_000,
      },
      document: {
        support: 'yes',
        formats: ['application/pdf'],
        inlineMaxBytes: 1_000_000,
        uploadMaxBytes: 10_000_000,
      },
      video: {
        support: 'yes',
        formats: ['video/mp4'],
        uploadMaxBytes: 50_000_000,
        maxDurationSeconds: 120,
        hearsSoundtrack: 'no',
      },
      audio: { support: 'no', formats: [] },
    },
  }
}

function createEstimator(): MediaCostEstimator {
  const points: CalibrationPoint[] = [
    {
      provider: 'meta',
      modelId: MODEL_FULL,
      variant: { kind: 'image', detail: 'auto' },
      units: 1,
      inputTokens: 256,
      captureId: 'cap-img',
      upperOnly: false,
    },
    {
      provider: 'meta',
      modelId: MODEL_FULL,
      variant: { kind: 'document' },
      units: 2,
      inputTokens: 800,
      captureId: 'cap-pdf',
      upperOnly: false,
    },
    {
      provider: 'meta',
      modelId: MODEL_FULL,
      variant: { kind: 'video', fps: null },
      units: 10,
      inputTokens: 2000,
      captureId: 'cap-vid',
      upperOnly: false,
    },
  ]
  return new MediaCostEstimator({
    read: () => points,
    write: () => Promise.resolve(),
    safetyFactor: 1.25,
  })
}

function createMemoryLedger() {
  const provider = 'meta'
  let uploadCounter = 0
  const pinned: { readonly fileIds: readonly string[]; readonly owner: string }[] = []
  const unpinned: { readonly fileIds: readonly string[]; readonly owner: string | undefined }[] = []
  let shouldFailUnpin = false
  const ensureUpload = (
    _sessionId: string,
    sha256: string,
    source: UploadSource,
  ): Promise<UploadedMediaRef> => {
    uploadCounter += 1
    return Promise.resolve({
      fileId: `file-${provider}-${String(uploadCounter)}`,
      provider,
      sha256,
      bytes: source.bytes,
      name: source.name,
      mime: source.mime,
    })
  }
  return {
    pinned,
    unpinned,
    setFailUnpin: (shouldFail: boolean) => {
      shouldFailUnpin = shouldFail
    },
    port: {
      ensure: ensureUpload,
      ensureAndPin: async (
        sessionId: string,
        sha256: string,
        source: UploadSource,
        _signal: AbortSignal,
        owner: string,
      ) => {
        const ref = await ensureUpload(sessionId, sha256, source)
        pinned.push({ fileIds: [ref.fileId], owner })
        return ref
      },
      pinFiles: (fileIds: readonly string[], owner: string) => {
        pinned.push({ fileIds, owner })
        return Promise.resolve()
      },
      unpinFiles: (fileIds: readonly string[], owner?: string) => {
        if (shouldFailUnpin) return Promise.reject(new Error('unpin failed'))
        unpinned.push({ fileIds, owner })
        return Promise.resolve()
      },
    },
  }
}

describe('ReplayMedia workflow', () => {
  it('prices inline PNG, PDF, and MCP tool output images in budgetParts, admitInline, and reserveRequest', () => {
    const pngBytes = makePngBytes()
    const pdfBytes = pdfFixture(2)
    const imagePart: InputContentPart = {
      type: 'input_image',
      image_url: `data:image/png;base64,${pngBytes.toString('base64')}`,
      detail: 'auto',
    }
    const pdfPart: InputContentPart = {
      type: 'input_file',
      filename: 'spec.pdf',
      file_data: `data:application/pdf;base64,${Buffer.from(pdfBytes).toString('base64')}`,
    }

    const ledger = createMemoryLedger()
    const baseDepsWithoutEstimator: ReplayMediaDeps = {
      capabilities: capabilitiesFor,
      codec: responsesMediaCodec,
      ledger: () => ledger.port,
      compactionTail: (entries) => entries.map((entry) => entry.turnId),
      source: () => Promise.resolve(undefined),
      authorize: () => Promise.resolve(),
    }

    const media = new ReplayMedia('session-1', {
      ...baseDepsWithoutEstimator,
      estimator: createEstimator(),
    })
    // Inline visual admission succeeds when calibrated estimator knows the rate.
    expect(() => {
      media.admitInline(imagePart, MODEL_FULL)
      media.admitInline(pdfPart, MODEL_FULL)
    }).not.toThrow()

    const body: CreateResponseBody = {
      model: MODEL_FULL,
      instructions: '',
      tools: [],
      tool_choice: 'auto',
      reasoning: { effort: 'medium' },
      stream: true,
      store: false,
      include: [],
      max_output_tokens: 1024,
      prompt_cache_key: 'cache-key-1',
      prompt_cache_retention: 'in_memory',
      input: [
        { type: 'message', role: 'user', content: [imagePart, pdfPart] },
        { type: 'function_call_output', call_id: 'call-1', output: [imagePart] },
        { type: 'function_call', call_id: 'call-2', name: 'read_file', arguments: '{}' },
      ],
    }

    const budgeted = media.budgetParts(body)
    const pricedMediaParts = budgeted.filter((part) => typeof part === 'object')
    // 2 user visuals + 1 MCP function_call_output image -> 3 priced media bounds!
    expect(pricedMediaParts.filter((part) => part.upperBoundInputTokens > 0)).toHaveLength(3)

    const reserveInput = {
      provider: 'meta',
      modelId: MODEL_FULL,
      textInputTokens: 100,
      maxOutputTokens: 200,
      captureId: 'cap-req-1',
      log: { warn: () => undefined },
      prices: {
        input: usdAmountSchema.parse('1'),
        output: usdAmountSchema.parse('2'),
        cachedInput: usdAmountSchema.parse('0.5'),
      },
    }
    const reserved = media.reserveRequest(body, reserveInput)
    expect(reserved?.estimateUsd).toBeDefined()

    // Without an estimator, a capped session refuses inline pricing, while an uncapped session falls back cleanly.
    const cappedNoEstimator = new ReplayMedia('session-2', {
      ...baseDepsWithoutEstimator,
      isCapped: () => true,
    })
    expect(() => {
      cappedNoEstimator.admitInline(imagePart, MODEL_FULL)
    }).toThrow()
    expect(() => cappedNoEstimator.reserveRequest(body, reserveInput)).toThrow()

    const uncappedNoEstimator = new ReplayMedia('session-3', {
      ...baseDepsWithoutEstimator,
      isCapped: () => false,
    })
    expect(() => {
      uncappedNoEstimator.admitInline(imagePart, MODEL_FULL)
    }).not.toThrow()
    expect(
      uncappedNoEstimator
        .budgetParts(body)
        .filter((part) => typeof part === 'object' && part.upperBoundInputTokens > 0),
    ).toEqual([])
  })

  it('uploads, adopts, pins/unpins request brackets, prepares, projects, snapshots, restores, and recovers media', async () => {
    const clipBytes = videoFixture({ durationSeconds: 10, soundtrack: false })
    const clipSha = sha256Hex(clipBytes)
    const pngBytes = makePngBytes()
    const pngSha = sha256Hex(pngBytes)
    const ledger = createMemoryLedger()

    const clipInfo: StoredMediaPart['info'] = {
      kind: 'video',
      mediaType: 'video/mp4',
      sizeBytes: clipBytes.byteLength,
      durationSeconds: 10,
      hasSoundtrack: false,
    }
    const clipRecord: StoredMediaPart = {
      name: 'demo.mp4',
      sha256: clipSha,
      info: clipInfo,
    }
    const pngRecord: StoredMediaPart = {
      name: 'shot.png',
      sha256: pngSha,
      info: {
        kind: 'image',
        mediaType: 'image/png',
        sizeBytes: pngBytes.byteLength,
        width: 16,
        height: 12,
      },
    }

    let isClosed = false
    let sourceBytes: Uint8Array | undefined = clipBytes
    const media = new ReplayMedia('session-full', {
      estimator: createEstimator(),
      capabilities: capabilitiesFor,
      codec: responsesMediaCodec,
      ledger: (provider) => {
        if (provider !== 'meta') throw new Error('Media upload provider mismatch')
        return ledger.port
      },
      compactionTail: (entries) => entries.slice(-1).map((entry) => entry.turnId),
      attachment: (part) => {
        if (part.type === 'media' && part.token === 'tok-clip') return clipRecord
        if (part.type === 'image') return pngRecord
        return undefined
      },
      isClosed: () => isClosed,
      source: (item) => {
        if (sourceBytes !== undefined && item.name === 'demo.mp4') {
          return Promise.resolve(makeSource('demo.mp4', 'video/mp4', sourceBytes))
        }
        if (item.name === 'shot.png') {
          return Promise.resolve(makeSource('shot.png', 'image/png', pngBytes))
        }
        return Promise.resolve(undefined)
      },
      authorize: () => Promise.resolve(),
    })

    const budget = new MediaBudget()
    const signal = new AbortController().signal

    // 1. upload() outside a bracket uses ledger.ensure; inside a bracket uses ensureAndPin.
    const uploadedOutside = await media.upload(
      {
        name: 'demo.mp4',
        info: clipRecord.info,
        sha256: clipSha,
        source: makeSource('demo.mp4', 'video/mp4', clipBytes),
      },
      MODEL_FULL,
      signal,
    )
    expect(uploadedOutside.fileId).toBe('file-meta-1')
    await expect(
      media.upload(
        {
          name: 'demo.mp4',
          info: clipRecord.info,
          sha256: clipSha,
          source: makeSource('demo.mp4', 'video/mp4', clipBytes),
        },
        MODEL_TEXT_ONLY,
        signal,
      ),
    ).rejects.toThrow()

    // 2. adopt() and content() register managed parts and enforce unknown-token refusal.
    const clipTurnPart = {
      type: 'media' as const,
      token: 'tok-clip',
      name: 'demo.mp4',
      info: clipInfo,
      sha256: clipSha,
    }
    expect(() =>
      media.content(
        { ...clipTurnPart, token: 'missing', name: 'gone.mp4' },
        { type: 'input_text', text: '' },
        MODEL_FULL,
        budget,
      ),
    ).toThrow()
    const adoptedPart = media.adopt({ ...clipRecord, file: uploadedOutside }, MODEL_FULL, budget)
    const clipPart = media.content(
      clipTurnPart,
      { type: 'input_text', text: '' },
      MODEL_FULL,
      budget,
    )
    const pngInline: InputContentPart = {
      type: 'input_image',
      image_url: `data:image/png;base64,${pngBytes.toString('base64')}`,
      detail: 'auto',
    }
    const imagePart = media.content(
      {
        type: 'image',
        mediaType: 'image/png',
        base64Data: pngBytes.toString('base64'),
        width: 16,
        height: 12,
      },
      pngInline,
      MODEL_FULL,
      budget,
    )
    expect(media.transcriptMetadata([clipTurnPart])).toHaveLength(1)

    const input: InputItem[] = [
      { type: 'message', role: 'user', content: [adoptedPart, clipPart, imagePart] },
    ]
    expect(media.pending(input)).toHaveLength(3)

    // 3. beginRequest pins existing refs (and ignores unbound provider refs); prepare uploads and pins new refs; endRequest unpins (keeping failed unpins for retry).
    await media.beginRequest(input)
    const uploadedInside = await media.upload(
      {
        name: 'demo.mp4',
        info: clipRecord.info,
        sha256: clipSha,
        source: makeSource('demo.mp4', 'video/mp4', clipBytes),
      },
      MODEL_FULL,
      signal,
    )
    expect(uploadedInside.fileId).toBe('file-meta-2')
    await media.prepare(input, MODEL_FULL, signal)
    expect(media.isUploaded(clipPart)).toBe(true)

    // Project for full model encodes uploaded file_id + inline image; text-only model emits modality omission; inline-only model omits uploaded file.
    const projectedFull = media.project(input, MODEL_FULL, new MediaBudget())
    expect(projectedFull[0]).toMatchObject({
      content: [
        { type: 'input_file', file_id: 'file-meta-3' },
        { type: 'input_file', file_id: 'file-meta-4' },
        { type: 'input_image' },
      ],
    })
    const projectedTextOnly = media.project(input, MODEL_TEXT_ONLY, new MediaBudget())
    expect(projectedTextOnly[0]).toMatchObject({
      content: [{ type: 'input_text' }, { type: 'input_text' }, { type: 'input_text' }],
    })
    const projectedNoFiles = media.project(input, MODEL_NO_FILES, new MediaBudget())
    expect(projectedNoFiles[0]).toMatchObject({
      content: [{ type: 'input_text' }, { type: 'input_text' }, { type: 'input_image' }],
    })

    // retain(), delivered(), summaryInput(), snapshot(), references(), tail().
    const retained = media.retain(input[0]!, projectedFull[0]!)
    expect(retained).toEqual(input[0])
    media.delivered(input)
    expect(media.pending(input)).toEqual([])
    const summary = media.summaryInput(input)
    expect(summary[0]).toMatchObject({
      content: [{ type: 'input_text' }, { type: 'input_text' }, { type: 'input_text' }],
    })

    const storedItems: StoredReplayItem[] = [
      { turnId: 'turn-1', item: input[0]! },
      {
        turnId: 'turn-2',
        item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'later' }] },
      },
    ]
    const snapped = media.snapshot(storedItems)
    expect(snapped[0]?.media).toHaveLength(3)
    expect(media.references(storedItems).length).toBeGreaterThan(0)
    expect(media.tail(storedItems)).toHaveLength(1)

    // endRequest keeps failed unpins without throwing, then drains on retry.
    ledger.setFailUnpin(true)
    await expect(media.endRequest()).resolves.toBeUndefined()
    ledger.setFailUnpin(false)
    await media.endRequest()
    expect(ledger.unpinned.length).toBeGreaterThan(0)

    // 4. recover() re-uploads when provider returns 404 naming an active fileId, returns false for unrelated error.
    expect(await media.recover(new Error('unrelated'), input, MODEL_FULL, signal)).toBe(false)
    const missingFileError = new ModelApiError(
      'File file-meta-3 not found',
      HTTP_STATUS.notFound,
      'not_found_error',
      'file_not_found',
    )
    expect(await media.recover(missingFileError, input, MODEL_FULL, signal)).toBe(true)

    // 5. restore() rehydrates stored inline PNG from source on prepare(), and detects tampered bytes/closed session.
    const restoredMedia = new ReplayMedia('session-restored', {
      capabilities: capabilitiesFor,
      codec: responsesMediaCodec,
      ledger: () => ledger.port,
      compactionTail: () => ['missing-turn'],
      source: (item) =>
        item.name === 'shot.png'
          ? Promise.resolve(makeSource('shot.png', 'image/png', pngBytes))
          : Promise.resolve(undefined),
      authorize: () => Promise.resolve(),
      isClosed: () => isClosed,
    })
    const restoredEntries: StoredReplayItem[] = [
      {
        turnId: 'turn-r1',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: 'placeholder' }],
        },
        media: [{ index: 0, media: pngRecord }],
      },
    ]
    restoredMedia.restore(restoredEntries)
    // Before prepare(), restored inline image projects as source-unavailable text.
    expect(
      restoredMedia.project([restoredEntries[0]!.item], MODEL_NO_FILES, new MediaBudget())[0],
    ).toMatchObject({ content: [{ type: 'input_text' }] })
    // After prepare(), restored inline image is decoded back to data URL and encoded inline!
    await restoredMedia.prepare([restoredEntries[0]!.item], MODEL_NO_FILES, signal)
    expect(
      restoredMedia.project([restoredEntries[0]!.item], MODEL_NO_FILES, new MediaBudget())[0],
    ).toMatchObject({ content: [{ type: 'input_image' }] })

    // Invalid restore index & invalid compaction tail throw explicitly.
    expect(() => {
      restoredMedia.restore([
        {
          turnId: 'bad',
          item: { type: 'message', role: 'user', content: [] },
          media: [{ index: 3, media: pngRecord }],
        },
      ])
    }).toThrow('Invalid media replay index')
    expect(() => restoredMedia.tail(restoredEntries)).toThrow('Invalid media compaction tail')

    // Closed session refuses prepare().
    isClosed = true
    await expect(
      restoredMedia.prepare([restoredEntries[0]!.item], MODEL_NO_FILES, signal),
    ).rejects.toThrow(UI_TEXT.turnStoppedByRestart)

    // Missing source on upload without prior ref throws uploadExpired; assertPendingFits names attachment.
    isClosed = false
    sourceBytes = undefined
    const expiredBudget = new MediaBudget()
    const freshClip = media.adopt(clipRecord, MODEL_FULL, expiredBudget)
    await expect(
      media.prepare([{ type: 'message', role: 'user', content: [freshClip] }], MODEL_FULL, signal),
    ).rejects.toThrow()
    expect(() => {
      media.assertPendingFits(
        Array.from({ length: 51 }, () => freshClip),
        expiredBudget,
      )
    }).toThrow('demo.mp4')
  })
})
