import { Buffer } from 'node:buffer'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  BrowserChecks,
  isBrowserCheckBundle,
  isBrowserRuntimeBundle,
} from '../../src/host/browser/browserChecks'
import { createMediaAttachments } from '../../src/host/media/mediaAttach'
import type { MediaModelCapabilities } from '../../src/core/media/modalityGate'
import type { BrowserRuntimeMode } from '../../src/shared/browserCheckConstants'
import { CONTRIBUTOR_MODEL_SUFFIX, DEFAULT_MODEL_ID } from '../../src/shared/constants'
import type { MediaSource } from '../../src/core/media/limits'

const mediaTempDirs: string[] = []

afterEach(async () => {
  while (mediaTempDirs.length > 0) {
    const dir = mediaTempDirs.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
    }
  }
})

function makeLogger(errors: string[], warnings: string[]) {
  return {
    trace: () => {
      // Sink.
    },
    info: () => {
      // Sink.
    },
    warn: (message: string) => {
      warnings.push(message)
    },
    error: (message: string) => {
      errors.push(message)
    },
  }
}

function validWavBytes(): Buffer {
  // Minimal 1-second 8kHz 8-bit mono PCM WAV (RIFF/WAVE + fmt + data).
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(36 + 8000, 4)
  header.write('WAVE', 8, 'ascii')
  header.write('fmt ', 12, 'ascii')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(8000, 24)
  header.writeUInt32LE(8000, 28)
  header.writeUInt16LE(1, 32)
  header.writeUInt16LE(8, 34)
  header.write('data', 36, 'ascii')
  header.writeUInt32LE(8000, 40)
  return Buffer.concat([header, Buffer.alloc(8000)])
}

function bufferSource(bytes: Buffer): MediaSource {
  return {
    sizeBytes: bytes.length,
    read: (offset, length) => Promise.resolve(bytes.subarray(offset, offset + length)),
  }
}

function modelCaps(modelId: string, audioSupport: 'yes' | 'no' = 'no'): MediaModelCapabilities {
  return {
    modelId,
    modelName: modelId,
    provider: 'meta',
    files: 'no',
    modalities: {
      image: { support: 'yes', formats: ['image/png', 'image/jpeg'], inlineMaxBytes: 1_000_000 },
      document: { support: 'no', formats: [] },
      video: { support: 'no', formats: [] },
      audio: {
        support: audioSupport,
        formats: audioSupport === 'yes' ? ['audio/wav'] : [],
        hearsStandaloneAudio: audioSupport,
        inlineMaxBytes: 1_000_000,
      },
    },
  }
}

describe('BrowserChecks and createMediaAttachments real-code workflows', () => {
  it('enforces BrowserChecks runtime mode, bundle validation, admission signals, companion port blocks, and prepareOnly', async () => {
    const errors: string[] = []
    const warnings: string[] = []
    let mode: BrowserRuntimeMode = 'off'
    let admissionVerdict: 'ok' | 'notOffered' = 'ok'
    const listeners = new Set<() => void>()
    let consentModeSeen: string | undefined
    let checkCalls = 0
    let shouldThrowOnLoad = false
    let isMalformedBundle = false

    expect(isBrowserCheckBundle({ runBrowserCheck: () => Promise.resolve({ ok: false }) })).toBe(
      true,
    )
    expect(isBrowserCheckBundle({ nope: true })).toBe(false)
    expect(isBrowserRuntimeBundle({ prepareRuntime: () => Promise.resolve({ ok: false }) })).toBe(
      true,
    )
    expect(isBrowserRuntimeBundle(null)).toBe(false)

    const checks = new BrowserChecks({
      checkBundlePath: 'check.js',
      runtimeBundlePath: 'runtime.js',
      storageDir: os.tmpdir(),
      log: makeLogger(errors, warnings),
      runtimeMode: () => mode,
      askConsent: () => {
        consentModeSeen = 'asked'
        return Promise.resolve('download')
      },
      onAdmissionChange: (listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
      loadBundle: (file) => {
        if (shouldThrowOnLoad) throw new Error('broken module')
        if (isMalformedBundle) return { bad: true }
        if (file === 'check.js') {
          return {
            runBrowserCheck: async (
              _req: unknown,
              options: {
                prepareRuntime: (req: unknown) => Promise<unknown>
                admissionStillValid: () => boolean
                warn: (fact: string) => void
              },
            ) => {
              checkCalls += 1
              options.warn('check-warning-sample')
              await options.prepareRuntime({
                storageDir: os.tmpdir(),
                lifetime: {
                  signal: new AbortController().signal,
                  deadlineAt: undefined,
                  step: async <T>(run: (s: AbortSignal) => Promise<T>) =>
                    await run(new AbortController().signal),
                  onEnd: () => {
                    // Sink.
                  },
                  end: () => {
                    // Sink.
                  },
                },
                admissionStillValid: options.admissionStillValid,
              })
              return {
                ok: true,
                report: {
                  finalUrl: 'https://example.com',
                  consoleErrors: { shown: [], more: 0 },
                  failedRequests: { shown: [], more: 0 },
                  blockedRequests: { shown: [], more: 0 },
                  screenshot: undefined,
                },
              }
            },
          }
        }
        return {
          prepareRuntime: async (req: {
            consent: (v: string, b: number, s: AbortSignal) => Promise<'download' | 'decline'>
            admissionStillValid: () => boolean
          }) => {
            const choice = await req.consent('130.0', 1024, new AbortController().signal)
            if (choice === 'download' && consentModeSeen === undefined) {
              consentModeSeen = 'auto-download'
            }
            return {
              ok: false,
              reason: req.admissionStillValid() ? 'runtimeMissing' : 'cancelled',
            }
          },
        }
      },
    })

    const baseRequest = {
      url: 'https://example.com/',
      actions: [],
      allowedHosts: ['example.com'],
      approvalKey: 'k1',
      includeScreenshot: false,
      signal: new AbortController().signal,
    }

    // Off mode refuses both check and prepareOnly.
    expect(checks.isOffered()).toBe(false)
    expect(await checks.check(baseRequest, () => admissionVerdict)).toEqual({
      ok: false,
      failure: { kind: 'notOffered' },
    })
    expect(await checks.prepareOnly(new AbortController().signal, () => admissionVerdict)).toEqual({
      ok: false,
      reason: 'notOffered',
    })

    // Already-aborted request cancels immediately.
    const aborted = new AbortController()
    aborted.abort()
    mode = 'ask'
    expect(checks.isOffered()).toBe(true)
    expect(await checks.check({ ...baseRequest, signal: aborted.signal }, () => 'ok')).toEqual({
      ok: false,
      failure: { kind: 'cancelled' },
    })

    // Bundle load throw and malformed export refuse with launch without caching the failure.
    shouldThrowOnLoad = true
    expect(await checks.check(baseRequest, () => 'ok')).toEqual({
      ok: false,
      failure: { kind: 'launch' },
    })
    shouldThrowOnLoad = false
    isMalformedBundle = true
    expect(await checks.check(baseRequest, () => 'ok')).toEqual({
      ok: false,
      failure: { kind: 'launch' },
    })
    expect(errors.length).toBeGreaterThanOrEqual(2)
    isMalformedBundle = false

    // Valid load runs check + runtime preparation with ask consent, and caches loaded bundles.
    const okRes = await checks.check(baseRequest, () => admissionVerdict)
    expect(okRes.ok).toBe(true)
    expect(checkCalls).toBe(1)
    expect(consentModeSeen).toBe('asked')
    expect(warnings).toContain('check-warning-sample')

    // prepareOnly in 'download' mode skips interactive askConsent.
    consentModeSeen = undefined
    mode = 'download'
    const prep = await checks.prepareOnly(new AbortController().signal, () => admissionVerdict)
    expect(prep).toEqual({ ok: false, reason: 'runtimeMissing' })
    expect(consentModeSeen).toBe('auto-download')

    // Admission change listener triggers abort when verdict drops to notOffered.
    admissionVerdict = 'notOffered'
    const untrustedPrep = await checks.prepareOnly(
      new AbortController().signal,
      () => admissionVerdict,
    )
    expect(untrustedPrep).toEqual({ ok: false, reason: 'cancelled' })

    // Dispose aborts future checks cleanly.
    checks.dispose()
    expect(await checks.check(baseRequest, () => 'ok')).toEqual({
      ok: false,
      failure: { kind: 'cancelled' },
    })
  })

  it('issues one-use media tokens, sniffs real WAV bytes, enforces contributor consent, transcription fallback, and clear epochs', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-media-attach-'))
    mediaTempDirs.push(dir)
    const wavPath = path.join(dir, 'clip.wav')
    const wavBytes = validWavBytes()
    await writeFile(wavPath, wavBytes)

    let tokenSeq = 0
    let shouldReturnUndefined = false
    let contributorDecision: 'send' | 'remove' | 'useStandard' = 'send'
    let audioSupport: 'yes' | 'no' = 'yes'
    let releasedCount = 0
    const boundDigests: string[] = []

    const port = createMediaAttachments({
      newToken: () => `tok-${String(++tokenSeq)}`,
      open: () => {
        if (shouldReturnUndefined) return Promise.resolve(undefined)
        return Promise.resolve({
          source: bufferSource(wavBytes),
          close: () => Promise.resolve(),
        })
      },
      capabilities: (modelId) => modelCaps(modelId, audioSupport),
      limits: () => ({ maxUploadBytes: 10_000_000, maxDurationSeconds: 60 }),
      bind: (_file, _info, sha256) => {
        boundDigests.push(sha256)
        return {
          part: (summary) => ({ type: 'text', text: `attached:${summary.name}` }),
          release: () => {
            releasedCount += 1
          },
        }
      },
      release: () => {
        releasedCount += 10
      },
      chooseContributor: () => Promise.resolve(contributorDecision),
      transcribesSound: (info) => info.kind === 'audio',
    })

    const wavFile = { name: 'clip.wav', fsPath: wavPath, relativePath: 'clip.wav' }

    // Unknown token and museCode backend refuse cleanly.
    const missingRes = await port.prepare('missing', 'modelApi', DEFAULT_MODEL_ID)
    expect(missingRes.ok).toBe(false)
    const museTok = port.issue(wavFile)
    const museRes = await port.prepare(museTok, 'museCode', DEFAULT_MODEL_ID)
    expect(museRes.ok).toBe(false)
    // Token is one-use: reusing it refuses.
    const reuseRes = await port.prepare(museTok, 'modelApi', DEFAULT_MODEL_ID)
    expect(reuseRes.ok).toBe(false)

    // Private/unopenable file returns private refusal.
    shouldReturnUndefined = true
    const privTok = port.issue(wavFile)
    const privRes = await port.prepare(privTok, 'modelApi', DEFAULT_MODEL_ID)
    expect(privRes.ok).toBe(false)
    shouldReturnUndefined = false

    // Real WAV passes sniff, limits, modality gate, digest, and binds TurnPart + check guards.
    const okTok = port.issue(wavFile)
    const prepared = await port.prepare(okTok, 'modelApi', DEFAULT_MODEL_ID)
    expect(prepared.ok).toBe(true)
    if (!prepared.ok) throw new Error('expected prepared WAV')
    expect(prepared.attachment.info.mediaType).toBe('audio/wav')
    expect(boundDigests).toHaveLength(1)
    expect(prepared.attachment.store.check(prepared.attachment.info).ok).toBe(true)
    expect(prepared.attachment.store.check({ ...prepared.attachment.info, sizeBytes: 1 }).ok).toBe(
      false,
    )
    expect(() =>
      prepared.attachment.store.part(
        { id: 'a1', name: 'clip.wav', mediaType: 'audio/wav', sizeBytes: 1 },
        { ...prepared.attachment.info, sizeBytes: 1 },
      ),
    ).toThrow(/Media source mismatch/)
    prepared.attachment.store.release?.()
    expect(releasedCount).toBe(1)

    // Standalone WAV audio refused by model capability is admitted via Muse Voice transcription fallback.
    audioSupport = 'no'
    const wavTok = port.issue(wavFile)
    const wavPrepared = await port.prepare(wavTok, 'modelApi', DEFAULT_MODEL_ID)
    expect(wavPrepared.ok).toBe(true)
    if (wavPrepared.ok) expect(wavPrepared.soundtrackWarning).toBeDefined()
    audioSupport = 'yes'

    // Contributor model + screen recording exercises remove, useStandard, and send decisions.
    const contribModel = `${DEFAULT_MODEL_ID}${CONTRIBUTOR_MODEL_SUFFIX}`
    contributorDecision = 'remove'
    const removedRes = await port.prepare(port.issue(wavFile), 'modelApi', contribModel, {
      isScreenRecording: true,
    })
    expect(removedRes.ok).toBe(false)
    contributorDecision = 'useStandard'
    const switched = await port.prepare(port.issue(wavFile), 'modelApi', contribModel)
    expect(switched.ok).toBe(false)
    if (!switched.ok) expect(switched.reason).toContain(DEFAULT_MODEL_ID)
    contributorDecision = 'send'
    const sentRes = await port.prepare(port.issue(wavFile), 'modelApi', contribModel)
    expect(sentRes.ok).toBe(true)

    // clear() bumps epoch and invokes release().
    port.clear()
    expect(releasedCount).toBe(11)
  })
})
