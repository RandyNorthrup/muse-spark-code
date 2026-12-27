// Real-code workflow coverage for src/core/media/mediaCost.ts, attachedMedia.ts,
// limits.ts, and binary container sniffers (riff, ebml, mp3, isoBmff) (zero mocks).
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { UI_TEXT } from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'
import { AttachedMedia, reopeningSource, sourceDigest } from '../../src/core/media/attachedMedia'
import { checkMediaLimits, sniffMedia, sniffMediaBytes } from '../../src/core/media/limits'
import { MediaCostEstimator, reserveMediaRequest } from '../../src/core/media/mediaCost'
import { readWavFormat } from '../../src/core/media/sniff/riff'

function buildWavBytes(seconds: number): Uint8Array {
  const sampleRate = 8000
  const channels = 1
  const bitsPerSample = 16
  const blockAlign = (channels * bitsPerSample) / 8
  const byteRate = sampleRate * blockAlign
  const dataSize = byteRate * seconds
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0, 'latin1')
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8, 'latin1')
  buf.write('fmt ', 12, 'latin1')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20) // PCM
  buf.writeUInt16LE(channels, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(byteRate, 28)
  buf.writeUInt16LE(blockAlign, 32)
  buf.writeUInt16LE(bitsPerSample, 34)
  buf.write('data', 36, 'latin1')
  buf.writeUInt32LE(dataSize, 40)
  return new Uint8Array(buf)
}

function buildWebmHeader(): Uint8Array {
  // EBML ID (1A 45 DF A3), size (87 = 7 bytes), DocType ID (42 82), size (84 = 4), 'webm'
  return Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0x87, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d])
}

function buildMp3Bytes(): Uint8Array {
  // MPEG1 Layer III, 128 kbps, 44100 Hz, padded=0 -> frame length = floor(144 * 128000 / 44100) = 417 bytes
  const frameLen = 417
  const buf = Buffer.alloc(frameLen * 2)
  for (let i = 0; i < 2; i += 1) {
    const off = i * frameLen
    buf[off] = 0xff
    buf[off + 1] = 0xfb // MPEG1 + Layer III + no CRC
    buf[off + 2] = 0x90 // 128kbps (9) + 44100Hz (0) + no padding
    buf[off + 3] = 0x00
  }
  return new Uint8Array(buf)
}

function buildMp4Bytes(): Uint8Array {
  // ftyp box (20 bytes): isom
  const ftyp = Buffer.alloc(20)
  ftyp.writeUInt32BE(20, 0)
  ftyp.write('ftyp', 4, 'latin1')
  ftyp.write('isom', 8, 'latin1')
  ftyp.writeUInt32BE(0, 12)
  ftyp.write('isom', 16, 'latin1')

  // mvhd box (v0, 108 bytes): timescale=1000, duration=5000 (5.0s)
  const mvhd = Buffer.alloc(108)
  mvhd.writeUInt32BE(108, 0)
  mvhd.write('mvhd', 4, 'latin1')
  mvhd.writeUInt32BE(1000, 8 + 12)
  mvhd.writeUInt32BE(5000, 8 + 16)

  // tkhd box (v0, 92 bytes): width=1280<<16, height=720<<16
  const tkhd = Buffer.alloc(92)
  tkhd.writeUInt32BE(92, 0)
  tkhd.write('tkhd', 4, 'latin1')
  tkhd.writeUInt32BE(1280 * 65_536, 8 + 76)
  tkhd.writeUInt32BE(720 * 65_536, 8 + 80)

  // hdlr box (32 bytes): handler_type='vide'
  const hdlr = Buffer.alloc(32)
  hdlr.writeUInt32BE(32, 0)
  hdlr.write('hdlr', 4, 'latin1')
  hdlr.write('vide', 8 + 8, 'latin1')

  // mdia box wrapping hdlr
  const mdia = Buffer.alloc(8 + hdlr.length)
  mdia.writeUInt32BE(mdia.length, 0)
  mdia.write('mdia', 4, 'latin1')
  hdlr.copy(mdia, 8)

  // trak box wrapping tkhd + mdia
  const trak = Buffer.alloc(8 + tkhd.length + mdia.length)
  trak.writeUInt32BE(trak.length, 0)
  trak.write('trak', 4, 'latin1')
  tkhd.copy(trak, 8)
  mdia.copy(trak, 8 + tkhd.length)

  // moov box wrapping mvhd + trak
  const moov = Buffer.alloc(8 + mvhd.length + trak.length)
  moov.writeUInt32BE(moov.length, 0)
  moov.write('moov', 4, 'latin1')
  mvhd.copy(moov, 8)
  trak.copy(moov, 8 + mvhd.length)

  return new Uint8Array(Buffer.concat([ftyp, moov]))
}

describe('Media sniffers, limits, AttachedMedia token lifecycle, and MediaCostEstimator accounting', () => {
  it('sniffs WAV, WebM, MP3, and MP4 headers accurately and enforces size/format/duration limits', async () => {
    const wav = buildWavBytes(2)
    const wavInfo = sniffMediaBytes(wav)
    expect(wavInfo).toEqual({
      kind: 'audio',
      mediaType: 'audio/wav',
      sizeBytes: wav.byteLength,
      durationSeconds: 2,
    })
    expect(readWavFormat(wav)).toEqual({
      format: 1,
      channels: 1,
      sampleRate: 8000,
      bitsPerSample: 16,
    })

    const webmInfo = sniffMediaBytes(buildWebmHeader())
    expect(webmInfo?.mediaType).toBe('video/webm')
    expect(webmInfo?.durationSeconds).toBeNull()

    const mp3Info = sniffMediaBytes(buildMp3Bytes())
    expect(mp3Info?.mediaType).toBe('audio/mpeg')

    const mp4 = buildMp4Bytes()
    const mp4Sniffed = await sniffMedia({
      sizeBytes: mp4.byteLength,
      read: (offset, length) => Promise.resolve(mp4.subarray(offset, offset + length)),
    })
    expect(mp4Sniffed.ok).toBe(true)
    if (mp4Sniffed.ok) {
      expect(mp4Sniffed.info.mediaType).toBe('video/mp4')
      expect(mp4Sniffed.info.durationSeconds).toBe(5)
      if (mp4Sniffed.info.kind === 'video') {
        expect(mp4Sniffed.info.width).toBe(1280)
        expect(mp4Sniffed.info.height).toBe(720)
      }
    }

    // Invalid / unreadable media refuses cleanly
    const emptySniff = await sniffMedia({
      sizeBytes: 0,
      read: () => Promise.resolve(new Uint8Array()),
    })
    expect(emptySniff.ok).toBe(false)
    expect(sniffMediaBytes(Uint8Array.from([1, 2, 3, 4]))).toBeUndefined()

    // Limits checks: accepted, size exceeded, convertible format, unknown duration under cap, duration exceeded, invalid bounds
    if (wavInfo !== undefined) {
      expect(
        checkMediaLimits(wavInfo, { maxUploadBytes: 1_000_000, maxDurationSeconds: 10 }),
      ).toEqual({ ok: true })
      expect(checkMediaLimits(wavInfo, { maxUploadBytes: 10 }).ok).toBe(false)
      expect(checkMediaLimits(wavInfo, { maxDurationSeconds: 1 }).ok).toBe(false)
      expect(() => checkMediaLimits(wavInfo, { maxUploadBytes: -1 })).toThrow(RangeError)
    }
    if (webmInfo === undefined) return
    const conv = checkMediaLimits(webmInfo, {
      acceptedMediaTypes: ['video/mp4'],
      modelName: 'muse-ember-1.1',
      converterAvailable: true,
    })
    expect(conv.ok).toBe(false)
    if (!conv.ok) expect(conv.convertToMp4).toBe(true)
    const capUnknown = checkMediaLimits(webmInfo, {
      acceptedMediaTypes: ['video/webm'],
      capped: true,
    })
    expect(capUnknown.ok).toBe(false)
  })

  it('tracks AttachedMedia tokens across attached/claimed/inFlight states and verifies streaming digests', async () => {
    const wav = buildWavBytes(1)
    const digest = await sourceDigest({
      sizeBytes: wav.byteLength,
      read: (offset, length) => Promise.resolve(wav.subarray(offset, offset + length)),
    })
    expect(digest).toBe(createHash('sha256').update(wav).digest('hex'))

    const info = sniffMediaBytes(wav)
    expect(info).toBeDefined()
    if (info === undefined) return

    let closedCount = 0
    let shouldTamperBytes = false
    const src = reopeningSource(() =>
      Promise.resolve({
        source: {
          sizeBytes: wav.byteLength,
          read: (offset, length) => {
            const slice = new Uint8Array(wav.subarray(offset, offset + length))
            if (shouldTamperBytes && slice.length > 0) slice[0] = (slice[0] ?? 0) ^ 0xff
            return Promise.resolve(slice)
          },
        },
        close: () => {
          closedCount += 1
          return Promise.resolve()
        },
      }),
    )

    const attached = new AttachedMedia()
    const mediaRecord = { name: 'clip.wav', info, sha256: digest }
    const part = attached.register('tok-1', mediaRecord, src, 'composer-1')
    expect(attached.state('tok-1')).toBe('attached')
    expect(attached.resolve(part)).toEqual(mediaRecord)
    expect(attached.audio(part)?.pathToken).toBe('tok-1')
    expect(() => attached.register('tok-1', mediaRecord, src)).toThrow('Duplicate media path token')

    // Claim moves attached -> claimed -> inFlight; releaseOwner skips claimed tokens
    const claim = attached.claim([part])
    expect(attached.state('tok-1')).toBe('claimed')
    attached.releaseOwner('composer-1')
    expect(attached.state('tok-1')).toBe('claimed')
    claim.start()
    expect(attached.state('tok-1')).toBe('inFlight')

    // Verified stream yields exact bytes and closes handle
    const uploadSource = attached.source('tok-1', mediaRecord)
    expect(uploadSource).toBeDefined()
    if (uploadSource !== undefined) {
      let total = 0
      const uploadStream = uploadSource.open(new AbortController().signal)
      for await (const chunk of uploadStream) {
        total += chunk.byteLength
      }
      expect(total).toBe(wav.byteLength)
      expect(closedCount).toBe(1)
    }

    // Tampered file throws sourceChanged before completing stream
    shouldTamperBytes = true
    await expect(async () => {
      const tamperedStream = attached.read('tok-1', new AbortController().signal)
      for await (const _chunk of tamperedStream) {
        /* drain */
      }
    }).rejects.toThrow(UI_TEXT.media.sourceChanged.split('{', 1)[0] ?? '')
    shouldTamperBytes = false

    // Claim release removes one-use token; unattached token discarded by release()
    claim.release()
    expect(attached.state('tok-1')).toBeUndefined()

    attached.register('tok-2', mediaRecord, src, 'composer-2')
    attached.release('tok-2')
    expect(attached.state('tok-2')).toBeUndefined()
    attached.clear()
  })

  it('estimates, reserves, rebinds daily claims, settles billed usage, and persists calibration points in MediaCostEstimator', async () => {
    let stored: unknown[] = [
      {
        provider: 'meta',
        modelId: 'muse-ember-1.1',
        variant: { kind: 'video', fps: null },
        units: 10,
        inputTokens: 2000,
        captureId: 'seed-1',
        upperOnly: false,
      },
    ]
    const estimator = new MediaCostEstimator({
      read: () => stored,
      write: (next) => {
        stored = [...next]
        return Promise.resolve()
      },
      withLock: async (op) => await op(),
      safetyFactor: 1.25,
    })

    const videoItem = {
      info: {
        kind: 'video' as const,
        mediaType: 'video/mp4' as const,
        sizeBytes: 10_000,
        durationSeconds: 20,
        hasSoundtrack: true,
      },
    }

    const chip = estimator.chipEstimate(
      'meta',
      'muse-ember-1.1',
      videoItem,
      { standardInput: 2, contributorInput: 1 },
      true,
    )
    expect(chip?.estimatedInputTokens).toBe(4000)
    expect(chip?.upperBoundInputTokens).toBe(5000)

    // Oversize image / overlong video refuse under cap
    expect(() =>
      estimator.estimate(
        'meta',
        'muse-ember-1.1',
        {
          info: {
            kind: 'image',
            mediaType: 'image/png',
            sizeBytes: 1000,
            width: 5000,
            height: 4000,
          },
        },
        true,
      ),
    ).toThrow()

    const prices = {
      input: Usd.from('2').toAmount(),
      output: Usd.from('8').toAmount(),
      cachedInput: Usd.from('0.5').toAmount(),
    }
    const reserveVideo = (captureId: string, textInputTokens: number, maxOutputTokens: number) =>
      reserveMediaRequest({
        provider: 'meta',
        modelId: 'muse-ember-1.1',
        items: [videoItem],
        textInputTokens,
        maxOutputTokens,
        captureId,
        estimator,
        log: { warn: () => undefined },
        prices,
      })

    const settledAmounts: (string | undefined)[] = []
    const acct = reserveVideo('cap-live-1', 500, 1000)
    await acct.rebindDaily(() =>
      Promise.resolve({
        check: () => undefined,
        settle: (costUsd) => {
          settledAmounts.push(costUsd)
          return Promise.resolve()
        },
      }),
    )
    acct.check()
    await expect(acct.settle({ input_tokens: 4500, output_tokens: 500 })).rejects.toThrow(
      'Unsent media',
    )

    acct.started()
    await acct.settle({
      input_tokens: 4500,
      output_tokens: 500,
      input_tokens_details: { cached_tokens: 1000 },
    })
    expect(settledAmounts).toHaveLength(1)
    expect(stored).toHaveLength(2)

    // Unsent request finish() settles $0
    const acctZero = reserveVideo('cap-zero', 100, 100)
    const zeroCosts: (string | undefined)[] = []
    await acctZero.rebindDaily(() =>
      Promise.resolve({
        check: () => undefined,
        settle: (c) => {
          zeroCosts.push(c)
          return Promise.resolve()
        },
      }),
    )
    await acctZero.finish()
    expect(zeroCosts).toEqual([Usd.from(0).toAmount()])
  })
})
