import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import type { TurnPart } from '../../src/core/agent/agentBackend'
import { SessionBudgetExceededError } from '../../src/core/backends/modelapi/sessionBudget'
import { createPrepareAudioMessage } from '../../src/core/voice/audioMessagePreparation'
import type { AudioRoutingContext, AudioSource } from '../../src/core/voice/transcribeBatch'
import { voiceBatchSeams, type PaidExtraClaim } from '../../src/core/voice/voiceBatchSeams'
import { companionVoiceHandler } from '../../src/runtime/companion/voiceHandler'
import {
  companionVoiceOutputSchema,
  type CompanionVoiceOutput,
} from '../../src/shared/companionVoice'
import { companionPcm, companionWav } from '../../src/shared/companionWav'
import { MUSE_VOICE_SAMPLE_RATE, UI_TEXT, VOICE_TEXT_MAX_BYTES } from '../../src/shared/constants'
import { Usd, type UsdAmount } from '../../src/shared/usd'

function makeValidWavBase64(seconds = 1): string {
  const samples = new Float32Array(Math.round(MUSE_VOICE_SAMPLE_RATE * seconds))
  samples[0] = 0.25
  samples[1] = -0.25
  return Buffer.from(companionWav(companionPcm([samples], samples.length))).toString('base64')
}

describe('companionVoiceHandler, audioMessagePreparation, and voiceBatchSeams real-code workflows', () => {
  it('runs companionVoiceHandler across system, paid consent, cancel, error recovery, and disconnect lifecycles', async () => {
    let isCurrent = true
    let shouldFailSend = false
    const sentTexts: string[] = []
    let receivedTranscript = 'Hello from microphone'
    let canRememberNext = false
    let prepareBlocker: PromiseWithResolvers<undefined> | undefined
    const handler = companionVoiceHandler({
      createPaidWindow: () => ({
        async prepare(ask, signal) {
          signal.throwIfAborted()
          if (prepareBlocker !== undefined) {
            await prepareBlocker.promise
            signal.throwIfAborted()
            return
          }
          const answer = await ask('Muse Voice', 'Paid transcription', canRememberNext)
          if (answer === 'deny') throw new Error('denied')
        },
        transcribe(wav, signal) {
          signal.throwIfAborted()
          return Promise.resolve({ text: receivedTranscript, seconds: wav.byteLength > 0 ? 1 : 0 })
        },
      }),
      transcribeSystem: (_wav, signal) => {
        signal.throwIfAborted()
        return Promise.resolve(receivedTranscript)
      },
      send: (text, signal) => {
        signal.throwIfAborted()
        if (shouldFailSend) return Promise.reject(new Error('send failed'))
        sentTexts.push(text)
        return Promise.resolve()
      },
      isCurrent: () => isCurrent,
    })

    const controller = new AbortController()
    await expect(
      handler.post({ type: 'cancel' }, 'unknown-session', controller.signal),
    ).rejects.toThrow('EVOICE_OWNER')

    const emitted: CompanionVoiceOutput[] = []
    const unsubscribe = handler.subscribe('session-1', (message) => {
      emitted.push(companionVoiceOutputSchema.parse(message))
    })

    // System dictation full happy path: begin -> audio -> send
    await handler.post(
      { type: 'begin', id: randomUUID(), engine: 'system' },
      'session-1',
      controller.signal,
    )
    const readySystem = emitted.at(-1)
    expect(readySystem?.type).toBe('ready')
    if (readySystem?.type !== 'ready') throw new Error('expected ready')
    expect(readySystem.paid).toBe(false)

    // Duplicate begin while ticket is active emits error
    await handler.post(
      { type: 'begin', id: randomUUID(), engine: 'system' },
      'session-1',
      controller.signal,
    )
    expect(emitted.at(-1)).toEqual({ type: 'error', text: UI_TEXT.companionVoiceFailed })

    // Sending before transcript emits error
    await handler.post({ type: 'send', text: 'Premature' }, 'session-1', controller.signal)
    expect(emitted.at(-1)).toEqual({ type: 'error', text: UI_TEXT.companionVoiceFailed })

    const wavBase64 = makeValidWavBase64(1)
    await handler.post(
      { type: 'audio', ticket: readySystem.ticket, wav: wavBase64 },
      'session-1',
      controller.signal,
    )
    const transcriptSystem = emitted.at(-1)
    expect(transcriptSystem).toEqual({
      type: 'transcript',
      ticket: readySystem.ticket,
      text: 'Hello from microphone',
      paid: false,
      seconds: 1,
    })

    // Send failure restores canSend so a retry succeeds
    shouldFailSend = true
    await handler.post(
      { type: 'send', text: 'Hello from microphone' },
      'session-1',
      controller.signal,
    )
    expect(emitted.at(-1)).toEqual({ type: 'error', text: UI_TEXT.companionVoiceFailed })
    shouldFailSend = false
    await handler.post(
      { type: 'send', text: 'Hello from microphone' },
      'session-1',
      controller.signal,
    )
    expect(emitted.at(-1)).toEqual({ type: 'sent' })
    expect(sentTexts).toEqual(['Hello from microphone'])

    // Blank send rejected
    await handler.post({ type: 'send', text: ' '.repeat(3) }, 'session-1', controller.signal)
    expect(emitted.at(-1)).toEqual({ type: 'error', text: UI_TEXT.companionVoiceFailed })

    // Paid Muse Voice with inline consent emission + validation
    canRememberNext = false
    const beginPaidPromise = handler.post(
      { type: 'begin', id: randomUUID(), engine: 'museVoice' },
      'session-1',
      controller.signal,
    )
    const consentMessage = emitted.at(-1)
    expect(consentMessage?.type).toBe('consent')
    if (consentMessage?.type !== 'consent') throw new Error('expected consent')
    // Wrong id or 'always' when !canRemember throws EVOICE_CONSENT
    await expect(
      handler.post(
        { type: 'answer', id: randomUUID(), answer: 'once' },
        'session-1',
        controller.signal,
      ),
    ).rejects.toThrow('EVOICE_CONSENT')
    await expect(
      handler.post(
        { type: 'answer', id: consentMessage.id, answer: 'always' },
        'session-1',
        controller.signal,
      ),
    ).rejects.toThrow('EVOICE_CONSENT')
    // Concurrent operation while busy throws EVOICE_BUSY
    await expect(
      handler.post(
        { type: 'begin', id: randomUUID(), engine: 'system' },
        'session-1',
        controller.signal,
      ),
    ).rejects.toThrow('EVOICE_BUSY')

    await handler.post(
      { type: 'answer', id: consentMessage.id, answer: 'once' },
      'session-1',
      controller.signal,
    )
    await beginPaidPromise
    const readyPaid = emitted.at(-1)
    expect(readyPaid?.type).toBe('ready')
    if (readyPaid?.type !== 'ready') throw new Error('expected paid ready')
    expect(readyPaid.paid).toBe(true)

    // Invalid ticket emits error and clears ticket
    await handler.post(
      { type: 'audio', ticket: randomUUID(), wav: wavBase64 },
      'session-1',
      controller.signal,
    )
    expect(emitted.at(-1)).toEqual({ type: 'error', text: UI_TEXT.companionVoiceFailed })

    // Non-canonical base64 rejected as EVOICE_WAV
    await handler.post(
      { type: 'begin', id: randomUUID(), engine: 'system' },
      'session-1',
      controller.signal,
    )
    const readyBadWav = emitted.at(-1)
    if (readyBadWav?.type !== 'ready') throw new Error('expected ready')
    await handler.post(
      { type: 'audio', ticket: readyBadWav.ticket, wav: '!!!not-base64!!!' },
      'session-1',
      controller.signal,
    )
    expect(emitted.at(-1)).toEqual({ type: 'error', text: UI_TEXT.companionVoiceFailed })

    // Blank / oversized transcript rejected as EVOICE_TEXT
    receivedTranscript = ' '.repeat(3)
    await handler.post(
      { type: 'begin', id: randomUUID(), engine: 'system' },
      'session-1',
      controller.signal,
    )
    const readyBlank = emitted.at(-1)
    if (readyBlank?.type !== 'ready') throw new Error('expected ready')
    await handler.post(
      { type: 'audio', ticket: readyBlank.ticket, wav: wavBase64 },
      'session-1',
      controller.signal,
    )
    expect(emitted.at(-1)).toEqual({ type: 'error', text: UI_TEXT.companionVoiceFailed })

    receivedTranscript = 'x'.repeat(VOICE_TEXT_MAX_BYTES + 1)
    await handler.post(
      { type: 'begin', id: randomUUID(), engine: 'system' },
      'session-1',
      controller.signal,
    )
    const readyBig = emitted.at(-1)
    if (readyBig?.type !== 'ready') throw new Error('expected ready')
    await handler.post(
      { type: 'audio', ticket: readyBig.ticket, wav: wavBase64 },
      'session-1',
      controller.signal,
    )
    expect(emitted.at(-1)).toEqual({ type: 'error', text: UI_TEXT.companionVoiceFailed })

    // Custom askPaid path + paid transcribe + cancel during pending prepare
    receivedTranscript = 'Paid reply'
    let askPaidCalled = 0
    const customHandler = companionVoiceHandler({
      createPaidWindow: () => ({
        async prepare(ask, signal) {
          const answer = await ask('Muse Voice', 'Detail', true)
          if (answer !== 'once') throw new Error('denied')
          signal.throwIfAborted()
        },
        transcribe: () => Promise.resolve({ text: 'Paid reply', seconds: 2 }),
      }),
      transcribeSystem: () => Promise.resolve('unused'),
      askPaid: () => {
        askPaidCalled += 1
        return Promise.resolve('once')
      },
      send: () => Promise.resolve(),
      isCurrent: () => true,
    })
    const customEvents: CompanionVoiceOutput[] = []
    const unsubCustom = customHandler.subscribe('s-custom', (event) => {
      customEvents.push(companionVoiceOutputSchema.parse(event))
    })
    await customHandler.post(
      { type: 'begin', id: randomUUID(), engine: 'museVoice' },
      's-custom',
      controller.signal,
    )
    expect(askPaidCalled).toBe(1)
    const customReady = customEvents.at(-1)
    if (customReady?.type !== 'ready') throw new Error('expected custom ready')
    await customHandler.post(
      { type: 'audio', ticket: customReady.ticket, wav: wavBase64 },
      's-custom',
      controller.signal,
    )
    expect(customEvents.at(-1)).toEqual({
      type: 'transcript',
      ticket: customReady.ticket,
      text: 'Paid reply',
      paid: true,
      seconds: 2,
    })
    unsubCustom()

    // Cancel aborts an in-flight prepare silently (no error emitted when aborted)
    prepareBlocker = Promise.withResolvers<undefined>()
    const countBeforeCancel = emitted.length
    const cancelRun = handler.post(
      { type: 'begin', id: randomUUID(), engine: 'museVoice' },
      'session-1',
      controller.signal,
    )
    await handler.post({ type: 'cancel' }, 'session-1', controller.signal)
    prepareBlocker.resolve(undefined)
    await cancelRun
    expect(emitted.length).toBe(countBeforeCancel)
    prepareBlocker = undefined

    // Losing current ownership refuses posts
    isCurrent = false
    await expect(handler.post({ type: 'cancel' }, 'session-1', controller.signal)).rejects.toThrow(
      'EVOICE_OWNER',
    )

    unsubscribe()
    isCurrent = true
    await expect(handler.post({ type: 'cancel' }, 'session-1', controller.signal)).rejects.toThrow(
      'EVOICE_OWNER',
    )
  })

  it('runs createPrepareAudioMessage and voiceBatchSeams across transcription, video decline, stale action, and cap/refund flows', async () => {
    const audioPart: TurnPart = { type: 'text', text: '[audio-token]' }
    const videoPart: TurnPart = { type: 'text', text: '[video-token]' }
    const plainPart: TurnPart = { type: 'text', text: 'plain question' }
    const audioSource: AudioSource = {
      name: 'note.mp3',
      pathToken: 'tok-audio',
      info: { kind: 'audio', mediaType: 'audio/mpeg', sizeBytes: 2048, durationSeconds: 12 },
    }
    const videoSource: AudioSource = {
      name: 'demo.mp4',
      pathToken: 'tok-video',
      info: {
        kind: 'video',
        mediaType: 'video/mp4',
        sizeBytes: 4096,
        durationSeconds: 10,
        hasSoundtrack: true,
      },
    }

    let audioAction: 'transcribe' | 'sendAudio' = 'transcribe'
    let isNativeAudio = false
    let isConsentAllowed = true
    let shouldFlipActionDuringConsent = false
    let sessionSpent = Usd.from(0).toAmount()
    let sessionCap = Usd.from(1).toAmount()
    const chargedAmounts: (UsdAmount | undefined)[] = []
    const dailySettlements: { amount: UsdAmount; unknown: boolean | undefined }[] = []
    const paidNotes: { feature: string; seconds: number }[] = []
    let shouldFailDailyCheck = false
    let shouldFailRefund = false
    let hasReservePort = true
    const isVoiceOn = true
    let disposedCount = 0

    const makeSeams = () =>
      voiceBatchSeams({
        sessionId: 'sess-1',
        isPaidFeatureOn: (feature) => feature === 'voice' && isVoiceOn,
        allowsPaidUse: () => {
          if (shouldFlipActionDuringConsent) audioAction = 'sendAudio'
          return Promise.resolve(isConsentAllowed)
        },
        notePaidUse: (feature, seconds) => {
          paidNotes.push({ feature, seconds })
        },
        reservePaidExtra: hasReservePort
          ? (costUsd, signal) => {
              signal.throwIfAborted()
              const claim: PaidExtraClaim = {
                reservedUsd: costUsd,
                check: () => {
                  if (shouldFailDailyCheck) throw new Error('daily cap hit')
                },
                settle: (amountUsd, hasUnknownCost) => {
                  if (shouldFailRefund && amountUsd === Usd.from(0).toAmount()) {
                    return Promise.reject(new Error('ledger write failed'))
                  }
                  dailySettlements.push({ amount: amountUsd, unknown: hasUnknownCost })
                  return Promise.resolve()
                },
              }
              return Promise.resolve(claim)
            }
          : undefined,
        session: {
          capUsd: () => sessionCap,
          spentUsd: () => sessionSpent,
          charge: (costUsd) => {
            chargedAmounts.push(costUsd)
          },
        },
      })

    const buildContext = (modelId: string): AudioRoutingContext => ({
      backend: 'modelApi',
      model: {
        modelId,
        video: 'yes',
        videoFormats: ['video/mp4'],
        hearsSoundtrack: 'no',
        audio: isNativeAudio ? 'yes' : 'no',
        audioFormats: isNativeAudio ? ['audio/mpeg'] : [],
      },
      batchFormats: ['audio/wav'],
      canExtractWav: true,
      canWrapMp4: false,
      isVoiceOn,
    })

    const buildPrepare = () => {
      const seams = makeSeams()
      return createPrepareAudioMessage({
        contextFor: buildContext,
        audioAction: () => audioAction,
        conversion: {
          convert: (source) =>
            Promise.resolve({
              source: {
                ...source,
                info: {
                  kind: 'audio',
                  mediaType: 'audio/wav',
                  sizeBytes: 1024,
                  durationSeconds: source.info.durationSeconds,
                },
              },
              dispose: () => {
                disposedCount += 1
                return Promise.resolve()
              },
            }),
        },
        batch: {
          billableSecondsUpperBound: (source) => source.info.durationSeconds ?? 12,
          transcribe: (source, _signal, admission) => {
            admission.check()
            admission.dispatch()
            return Promise.resolve({
              text: 'Spoken transcript',
              billedSeconds: source.info.durationSeconds ?? 10,
            })
          },
        },
        resolveSource: (part) => {
          if (part === audioPart) return audioSource
          if (part === videoPart) return videoSource
          return undefined
        },
        assertCurrent: () => undefined,
        ...seams,
      })
    }

    const ac = new AbortController()
    // 1. Plain text only -> undefined
    expect(
      await buildPrepare()({
        sessionId: 'sess-1',
        turnId: 't1',
        modelId: 'meta/muse-spark',
        parts: [plainPart],
        signal: ac.signal,
      }),
    ).toBeUndefined()

    // 2. Standalone audio + video soundtrack happy path
    const happy = await buildPrepare()({
      sessionId: 'sess-1',
      turnId: 't2',
      modelId: 'meta/muse-spark',
      parts: [plainPart, audioPart, videoPart],
      signal: ac.signal,
    })
    expect(happy).toBeDefined()
    expect(happy?.parts.length).toBe(4) // plain + audio transcript + video visual + video transcript
    expect(happy?.parts[0]).toBe(plainPart)
    expect(happy?.parts[2]).toBe(videoPart)
    expect(paidNotes.length).toBe(2)
    expect(disposedCount).toBe(2)

    // 3. Video declined ("Send without sound") keeps video part without throwing
    isConsentAllowed = false
    const declinedVideo = await buildPrepare()({
      sessionId: 'sess-1',
      turnId: 't3',
      modelId: 'meta/muse-spark',
      parts: [videoPart],
      signal: ac.signal,
    })
    expect(declinedVideo).toBeUndefined()

    // Standalone audio declined throws refusal
    await expect(
      buildPrepare()({
        sessionId: 'sess-1',
        turnId: 't4',
        modelId: 'meta/muse-spark',
        parts: [audioPart],
        signal: ac.signal,
      }),
    ).rejects.toThrow(UI_TEXT.museVoiceRefused)

    // 4. Stale audioAction change during consent refuses (unsupported vs native audio)
    isConsentAllowed = true
    shouldFlipActionDuringConsent = true
    audioAction = 'transcribe'
    isNativeAudio = false
    await expect(
      buildPrepare()({
        sessionId: 'sess-1',
        turnId: 't5',
        modelId: 'meta/muse-spark',
        parts: [audioPart],
        signal: ac.signal,
      }),
    ).rejects.toThrow('meta/muse-spark')

    audioAction = 'transcribe'
    isNativeAudio = true
    await expect(
      buildPrepare()({
        sessionId: 'sess-1',
        turnId: 't6',
        modelId: 'meta/muse-spark',
        parts: [audioPart],
        signal: ac.signal,
      }),
    ).rejects.toThrow(UI_TEXT.museVoiceRefused)
    shouldFlipActionDuringConsent = false

    // 5. Native audio action with no transcript keeps original part
    audioAction = 'sendAudio'
    const nativeOnly = await buildPrepare()({
      sessionId: 'sess-1',
      turnId: 't7',
      modelId: 'meta/muse-spark',
      parts: [audioPart],
      signal: ac.signal,
    })
    expect(nativeOnly).toBeUndefined()
    isNativeAudio = false
    audioAction = 'transcribe'

    // 6. voiceBatchSeams direct edge cases: missing reserve port, session cap exceeded + refund, daily check failure + refund error, unknown cost settle
    hasReservePort = false
    await expect(makeSeams().reserve(Usd.from(0.1), ac.signal)).rejects.toThrow(
      UI_TEXT.paidDailyLedgerUnavailable,
    )
    hasReservePort = true

    sessionCap = Usd.from(0.05).toAmount()
    sessionSpent = Usd.from(0.04).toAmount()
    const beforeRefunds = dailySettlements.length
    await expect(makeSeams().reserve(Usd.from(0.02), ac.signal)).rejects.toBeInstanceOf(
      SessionBudgetExceededError,
    )
    expect(dailySettlements.length).toBe(beforeRefunds + 1)
    expect(dailySettlements.at(-1)?.amount).toBe(Usd.from(0).toAmount())

    // Daily check failure after session admission refunds both daily and session
    sessionCap = Usd.from(1).toAmount()
    sessionSpent = Usd.from(0).toAmount()
    shouldFailDailyCheck = true
    const chargesBefore = chargedAmounts.length
    await expect(makeSeams().reserve(Usd.from(0.02), ac.signal)).rejects.toThrow('daily cap hit')
    expect(chargedAmounts.length).toBe(chargesBefore + 1)

    // Refund rejection surfaces paidDailyLedgerUnavailable
    shouldFailRefund = true
    await expect(makeSeams().reserve(Usd.from(0.02), ac.signal)).rejects.toThrow(
      UI_TEXT.paidDailyLedgerUnavailable,
    )
    shouldFailDailyCheck = false
    shouldFailRefund = false

    // Unknown cost settle charges undefined to session and reserved amount with hasUnknownCost=true to daily
    const claim = await makeSeams().reserve(Usd.from(0.03), ac.signal)
    claim.admitSend()
    await claim.settle(undefined)
    expect(chargedAmounts.at(-1)).toBeUndefined()
    expect(dailySettlements.at(-1)).toEqual({ amount: Usd.from(0.03).toAmount(), unknown: true })
  })
})
