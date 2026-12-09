// Real-code workflow coverage of MuseVoiceStream and MuseVoiceDictation
// (src/core/voice/museVoice.ts): handshake, PCM framing, partials, final
// transcripts, error/close codes, budget/consent fences, queued starts, and dispose.
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { payerCredentialSchema } from '../../src/core/backends/modelapi/billingRoute'
import type { OwnedSessionBudgetScope } from '../../src/core/backends/modelapi/sessionBudget'
import type {
  DictationHandle,
  DictationListener,
  DictationStatus,
} from '../../src/core/voice/dictation'
import {
  MuseVoiceDictation,
  MuseVoiceStream,
  type VoiceSocket,
  type VoiceSocketHandlers,
} from '../../src/core/voice/museVoice'
import {
  MUSE_VOICE_FRAME_BYTES,
  MUSE_VOICE_IDLE_CLOSE,
  MUSE_VOICE_IDLE_ERROR,
  UI_TEXT,
  WEBSOCKET_CLOSE_NORMAL,
} from '../../src/shared/constants'
import { Usd, type UsdAmount } from '../../src/shared/usd'
import { levelLogger, type LoggedMessage } from './helpers/collectingLogger'

interface RecordedSocket {
  readonly handlers: VoiceSocketHandlers
  readonly texts: string[]
  readonly binaries: Uint8Array[]
  closed: boolean
}

function createSocketFactory(options?: {
  readonly throwOnOpen?: boolean
  readonly throwOnSendText?: boolean
  readonly throwOnSendBinary?: boolean
  readonly throwOnClose?: boolean
}): {
  readonly sockets: RecordedSocket[]
  readonly openSocket: (url: string, handlers: VoiceSocketHandlers) => VoiceSocket
} {
  const sockets: RecordedSocket[] = []
  return {
    sockets,
    openSocket: (_url, handlers) => {
      if (options?.throwOnOpen) throw new Error('socket open failed')
      const record: RecordedSocket = { handlers, texts: [], binaries: [], closed: false }
      sockets.push(record)
      return {
        sendText: (text) => {
          if (options?.throwOnSendText) throw new Error('sendText failed')
          record.texts.push(text)
        },
        sendBinary: (bytes) => {
          if (options?.throwOnSendBinary) throw new Error('sendBinary failed')
          record.binaries.push(bytes)
        },
        close: () => {
          record.closed = true
          if (options?.throwOnClose) throw new Error('close failed')
        },
      }
    },
  }
}

function makeBudgetScope(
  apiKey: string,
  options: { readonly capUsd?: string; readonly allowed?: boolean } = {},
): OwnedSessionBudgetScope & { readonly charges: (UsdAmount | undefined)[] } {
  const accountId = payerCredentialSchema.parse(createHash('sha256').update(apiKey).digest('hex'))
  const charges: (UsdAmount | undefined)[] = []
  return {
    sessionId: 'sess-voice',
    accountId,
    charges,
    capUsd: () => Usd.from(options.capUsd ?? '0').toAmount(),
    spentUsd: () => Usd.from(0).toAmount(),
    charge: (amount) => {
      charges.push(amount)
    },
    isStillAllowed: (cred) => (options.allowed ?? true) && cred === accountId,
  }
}

function createTestStream(
  openSocket: (url: string, handlers: VoiceSocketHandlers) => VoiceSocket,
  logs: LoggedMessage[],
): {
  readonly stream: MuseVoiceStream
  readonly finals: string[]
  readonly failures: string[]
} {
  const finals: string[] = []
  const failures: string[] = []
  const stream = new MuseVoiceStream(
    { url: 'wss://voice.example/ws', openSocket, log: levelLogger(logs) },
    {
      onFinal: (text) => {
        finals.push(text)
      },
      onFailed: (reason) => {
        failures.push(reason)
      },
    },
  )
  return { stream, finals, failures }
}

describe('MuseVoiceStream framing, handshake, transcripts, and error/close paths', () => {
  it('holds PCM during handshake, reframes 80ms frames + tail, and delivers final transcript with reported duration', () => {
    const logs: LoggedMessage[] = []
    const factory = createSocketFactory()
    const { stream, finals, failures } = createTestStream(factory.openSocket, logs)

    stream.start('meta-test-key')
    expect(factory.sockets).toHaveLength(1)
    const sock = factory.sockets[0]!

    // Push 1.5 frames before open -> 1 full frame held, 0.5 frame stays in tail.
    const half = Math.floor(MUSE_VOICE_FRAME_BYTES / 2)
    stream.push(new Uint8Array(MUSE_VOICE_FRAME_BYTES + half))
    sock.handlers.onOpen()
    // Calling start once past connecting is a no-op.
    stream.start('meta-test-key')
    expect(factory.sockets).toHaveLength(1)
    expect(sock.texts).toHaveLength(1)
    expect(JSON.parse(sock.texts[0]!)).toMatchObject({
      authorization: { accessToken: 'Bearer meta-test-key' },
    })

    // Handshake ack flushes held frame; partial transcript updates latest; finish sends tail + endStream.
    sock.handlers.onText(JSON.stringify({ sessionId: 'vs-1' }))
    expect(sock.binaries).toHaveLength(1)
    expect(sock.binaries[0]?.byteLength).toBe(MUSE_VOICE_FRAME_BYTES)

    // Unknown non-transcript object is ignored cleanly.
    sock.handlers.onText(JSON.stringify({ type: 'progress', pct: 50 }))
    sock.handlers.onText(
      JSON.stringify({
        type: 'transcript',
        transcript: 'hel',
        final: false,
        audioProcessedMs: 500,
      }),
    )
    stream.finish()
    expect(sock.binaries).toHaveLength(2)
    expect(sock.binaries[1]?.byteLength).toBe(half)
    expect(JSON.parse(sock.texts.at(-1)!)).toEqual({ type: 'endStream' })

    sock.handlers.onText(
      JSON.stringify({
        type: 'transcript',
        transcript: 'hello world',
        final: true,
        audioProcessedMs: 2400,
      }),
    )
    expect(finals).toEqual(['hello world'])
    expect(failures).toEqual([])
    expect(stream.hasFinalDuration).toBe(true)
    expect(stream.seconds).toBe(2)
    expect(stream.audioBytes).toBe(MUSE_VOICE_FRAME_BYTES + half)
  })

  it('delivers latest partial on normal close after finish and maps malformed, invalid-duration, error, and close frames', () => {
    const logs: LoggedMessage[] = []
    const runScenario = (
      drive: (stream: MuseVoiceStream, sock: RecordedSocket) => void,
    ): { readonly finals: string[]; readonly failures: string[] } => {
      const factory = createSocketFactory()
      const { stream, finals, failures } = createTestStream(factory.openSocket, logs)
      stream.start('k')
      const sock = factory.sockets[0]!
      sock.handlers.onOpen()
      sock.handlers.onText(JSON.stringify({ sessionId: 's' }))
      drive(stream, sock)
      stream.abort()
      return { finals, failures }
    }

    // Normal close 1000 during finishing delivers last partial.
    expect(
      runScenario((stream, sock) => {
        sock.handlers.onText(
          JSON.stringify({
            type: 'transcript',
            transcript: 'last partial',
            final: false,
            audioProcessedMs: 1000,
          }),
        )
        stream.finish()
        sock.handlers.onClose(WEBSOCKET_CLOSE_NORMAL, '')
      }),
    ).toEqual({ finals: ['last partial'], failures: [] })

    // Malformed JSON fails with museVoiceMalformed.
    expect(
      runScenario((_stream, sock) => {
        sock.handlers.onText('{not-json')
      }).failures,
    ).toEqual([UI_TEXT.museVoiceMalformed])

    // Transcript with invalid audioProcessedMs fails with museVoiceInvalidDuration.
    expect(
      runScenario((_stream, sock) => {
        sock.handlers.onText(
          JSON.stringify({
            type: 'transcript',
            transcript: 'x',
            final: true,
            audioProcessedMs: -1,
          }),
        )
      }).failures,
    ).toEqual([UI_TEXT.museVoiceInvalidDuration])

    // Idle error and generic server error.
    expect(
      runScenario((_stream, sock) => {
        sock.handlers.onText(JSON.stringify({ type: 'error', message: MUSE_VOICE_IDLE_ERROR }))
      }).failures,
    ).toEqual([UI_TEXT.museVoiceIdle])
    expect(
      runScenario((_stream, sock) => {
        sock.handlers.onText(JSON.stringify({ type: 'error', message: 'bad payload' }))
      }).failures,
    ).toEqual([`${UI_TEXT.museVoiceRefused}: bad payload`])

    // Close codes: idle close, 1008 badRequest, 1013 rateLimited, unknown code.
    expect(
      runScenario((_stream, sock) => {
        sock.handlers.onClose(1006, MUSE_VOICE_IDLE_CLOSE)
      }).failures,
    ).toEqual([UI_TEXT.museVoiceIdle])
    expect(
      runScenario((_stream, sock) => {
        sock.handlers.onClose(1008, 'invalid')
      }).failures[0],
    ).toContain(UI_TEXT.museVoiceRefused)
    expect(
      runScenario((_stream, sock) => {
        sock.handlers.onClose(1013, '')
      }).failures,
    ).toEqual([UI_TEXT.museVoiceRateLimited])
    expect(
      runScenario((_stream, sock) => {
        sock.handlers.onClose(1011, 'boom')
      }).failures[0],
    ).toContain('1011')
  })

  it('handles socket open, sendText, sendBinary, and close transport exceptions', () => {
    const logs: LoggedMessage[] = []
    const openFail = createSocketFactory({ throwOnOpen: true })
    const s1 = createTestStream(openFail.openSocket, logs)
    s1.stream.start('k')
    expect(s1.failures).toEqual(['socket open failed'])

    const sendFail = createSocketFactory({ throwOnSendText: true, throwOnClose: true })
    const s2 = createTestStream(sendFail.openSocket, logs)
    s2.stream.start('k')
    sendFail.sockets[0]!.handlers.onOpen()
    expect(s2.failures.at(-1)).toBe(UI_TEXT.museVoiceTransportFailed)

    const binFail = createSocketFactory({ throwOnSendBinary: true })
    const s3 = createTestStream(binFail.openSocket, logs)
    s3.stream.start('k')
    binFail.sockets[0]!.handlers.onOpen()
    binFail.sockets[0]!.handlers.onText(JSON.stringify({ sessionId: 's3' }))
    s3.stream.push(new Uint8Array(MUSE_VOICE_FRAME_BYTES))
    expect(s3.failures.at(-1)).toBe(UI_TEXT.museVoiceTransportFailed)
  })
})

describe('MuseVoiceDictation end-to-end recording, budget settlement, queueing, and dispose', () => {
  it('completes a recording, settles daily claim and usage notice, and handles queued press & failures', async () => {
    const logs: LoggedMessage[] = []
    const factory = createSocketFactory()
    const statuses: DictationStatus[] = []
    const transcripts: string[] = []
    const errors: string[] = []
    const usageNotes: string[] = []
    const secondsRecorded: number[] = []
    const settledClaims: (UsdAmount | undefined)[] = []
    const captureListeners: DictationListener[] = []
    let currentKey: string | undefined = 'meta-voice-key-1'
    let shouldFailDailySettle = false
    let currentScope: OwnedSessionBudgetScope | undefined

    const dictation = new MuseVoiceDictation(
      {
        url: 'wss://voice.example/ws',
        openSocket: factory.openSocket,
        apiKey: () => Promise.resolve(currentKey),
        onSeconds: (secs) => {
          secondsRecorded.push(secs)
        },
        reserveDaily: () =>
          Promise.resolve({
            check: () => undefined,
            settle: (cost) => {
              settledClaims.push(cost)
              return shouldFailDailySettle
                ? Promise.reject(new Error('disk full'))
                : Promise.resolve()
            },
          }),
        createCapture: (listener): DictationHandle => {
          captureListeners.push(listener)
          return {
            start: () => {
              listener.onStatus('listening')
            },
            stop: () => {
              listener.onStopped?.()
            },
            dispose: () => Promise.resolve(),
          }
        },
        log: levelLogger(logs),
      },
      {
        onStatus: (status) => {
          statuses.push(status)
        },
        onText: (text) => {
          transcripts.push(text)
        },
        onError: (reason) => {
          errors.push(reason)
        },
        onVoiceUsage: (note) => {
          usageNotes.push(note)
        },
        ownedBudgetScope: () => Promise.resolve(currentScope),
      },
    )

    // 1. Happy path: start -> open -> ack -> audio -> stop -> final transcript -> settle.
    dictation.start()
    await new Promise((resolve) => setTimeout(resolve, 25))
    const sock1 = factory.sockets[0]!
    const cap1 = captureListeners[0]!
    sock1.handlers.onOpen()
    sock1.handlers.onText(JSON.stringify({ sessionId: 'v-1' }))
    cap1.onAudio?.(new Uint8Array(MUSE_VOICE_FRAME_BYTES))
    dictation.stop()
    await new Promise((resolve) => setTimeout(resolve, 25))
    sock1.handlers.onText(
      JSON.stringify({
        type: 'transcript',
        transcript: '  ship it  ',
        final: true,
        audioProcessedMs: 3100,
      }),
    )
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(transcripts).toEqual(['ship it'])
    expect(secondsRecorded).toEqual([3])
    expect(usageNotes).toHaveLength(1)
    expect(settledClaims).toEqual([undefined])

    // 2. Missing key refuses with museVoiceNoKey and returns to idle.
    currentKey = undefined
    dictation.start()
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(errors.at(-1)).toBe(UI_TEXT.museVoiceNoKey)
    expect(statuses.at(-1)).toBe('idle')

    // 3. Non-zero session budget cap refuses with sessionBudgetVoiceUnavailable and refunds daily claim.
    currentKey = 'meta-voice-key-1'
    currentScope = makeBudgetScope(currentKey, { capUsd: '1.00' })
    dictation.start()
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(errors.at(-1)).toBe(UI_TEXT.sessionBudgetVoiceUnavailable)
    expect(settledClaims.at(-1)).toBe(Usd.from(0).toAmount())

    // 4. Zero session cap succeeds, and capture error fails recording cleanly + reports daily settle failure.
    currentScope = makeBudgetScope(currentKey, { capUsd: '0' })
    shouldFailDailySettle = true
    dictation.start()
    await new Promise((resolve) => setTimeout(resolve, 25))
    const capFail = captureListeners.at(-1)!
    capFail.onError('mic disconnected')
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(errors).toContain('mic disconnected')
    expect(errors).toContain(UI_TEXT.sessionBudgetStoreUnavailable)

    // 5. Stop during preparation cancels cleanly; dispose drains everything.
    shouldFailDailySettle = false
    dictation.start()
    dictation.stop()
    await dictation.dispose()
    // Start after dispose is ignored.
    const countBefore = factory.sockets.length
    dictation.start()
    expect(factory.sockets.length).toBe(countBefore)
  })
})
