import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { sniffIsoBmff } from '../../src/core/media/sniff/isoBmff'

function box(type: string, body: Buffer): Buffer {
  const header = Buffer.alloc(8)
  header.writeUInt32BE(8 + body.length, 0)
  header.write(type, 4, 4, 'latin1')
  return Buffer.concat([header, body])
}

function largeBox(type: string, body: Buffer, overrideSize?: bigint): Buffer {
  const header = Buffer.alloc(16)
  header.writeUInt32BE(1, 0)
  header.write(type, 4, 4, 'latin1')
  header.writeBigUInt64BE(overrideSize ?? BigInt(16 + body.length), 8)
  return Buffer.concat([header, body])
}

function ftypBox(major: string, compat: readonly string[] = []): Buffer {
  const body = Buffer.alloc(8 + compat.length * 4)
  body.write(major, 0, 4, 'latin1')
  body.writeUInt32BE(0, 4)
  for (const [index, brand] of compat.entries()) {
    body.write(brand, 8 + index * 4, 4, 'latin1')
  }
  return box('ftyp', body)
}

function mvhdV0(timescale: number, ticks: number): Buffer {
  const body = Buffer.alloc(24)
  body[0] = 0
  body.writeUInt32BE(timescale, 12)
  body.writeUInt32BE(ticks, 16)
  return box('mvhd', body)
}

function mvhdV1(timescale: number, ticks: bigint): Buffer {
  const body = Buffer.alloc(36)
  body[0] = 1
  body.writeUInt32BE(timescale, 20)
  body.writeBigUInt64BE(ticks, 24)
  return box('mvhd', body)
}

function tkhdV0(width: number, height: number): Buffer {
  const body = Buffer.alloc(84)
  body[0] = 0
  body.writeUInt32BE(width * 65_536, 76)
  body.writeUInt32BE(height * 65_536, 80)
  return box('tkhd', body)
}

function tkhdV1(width: number, height: number): Buffer {
  const body = Buffer.alloc(96)
  body[0] = 1
  body.writeUInt32BE(width * 65_536, 88)
  body.writeUInt32BE(height * 65_536, 92)
  return box('tkhd', body)
}

function hdlrBox(handler: string): Buffer {
  const body = Buffer.alloc(16)
  body.write(handler, 8, 4, 'latin1')
  return box('hdlr', body)
}

function trakBox(handler: string, tkhd?: Buffer): Buffer {
  const mdia = box('mdia', hdlrBox(handler))
  return box('trak', tkhd === undefined ? mdia : Buffer.concat([tkhd, mdia]))
}

describe('isoBmff real binary container sniffing workflow', () => {
  it('sniffs MP4 video+audio (v0), QuickTime (v1 64-bit), M4A audio-only, large boxes, and disjoint tail moov', () => {
    // 1. Standard MP4 (isom) with v0 mvhd, video tkhd (1920x1080), and accompanying audio track.
    const mp4 = Buffer.concat([
      ftypBox('isom', ['iso2', 'mp41']),
      box(
        'moov',
        Buffer.concat([mvhdV0(1000, 12_500), trakBox('vide', tkhdV0(1920, 1080)), trakBox('soun')]),
      ),
      box('mdat', Buffer.from([1, 2, 3, 4])),
    ])
    expect(sniffIsoBmff(mp4)).toEqual({
      kind: 'video',
      mediaType: 'video/mp4',
      sizeBytes: mp4.length,
      durationSeconds: 12.5,
      hasSoundtrack: true,
      width: 1920,
      height: 1080,
    })

    // 2. QuickTime (.mov via 'qt  ' brand) using v1 64-bit mvhd + tkhd and size=0 to-EOF mdat.
    const eofMdat = Buffer.alloc(12)
    eofMdat.writeUInt32BE(0, 0)
    eofMdat.write('mdat', 4, 4, 'latin1')
    const mov = Buffer.concat([
      ftypBox('qt  ', ['qt  ']),
      box('moov', Buffer.concat([mvhdV1(600, 1800n), trakBox('vide', tkhdV1(1280, 720))])),
      eofMdat,
    ])
    expect(sniffIsoBmff(mov)).toEqual({
      kind: 'video',
      mediaType: 'video/quicktime',
      sizeBytes: mov.length,
      durationSeconds: 3,
      hasSoundtrack: false,
      width: 1280,
      height: 720,
    })

    // 3. M4A audio-only with unknown v0 duration sentinel (0xffffffff) -> durationSeconds: null.
    const m4a = Buffer.concat([
      ftypBox('M4A ', ['isom']),
      box('moov', Buffer.concat([mvhdV0(48_000, 0xff_ff_ff_ff), trakBox('soun')])),
    ])
    expect(sniffIsoBmff(m4a)).toEqual({
      kind: 'audio',
      mediaType: 'audio/mp4',
      sizeBytes: m4a.length,
      durationSeconds: null,
    })

    // 4. Disjoint head + tail windows where a huge 64-bit largeBox mdat sits between ftyp and tail moov.
    const ftyp = ftypBox('mp42')
    const mdatPayloadBytes = 10_000
    const mdatHeader = largeBox('mdat', Buffer.alloc(0), BigInt(16 + mdatPayloadBytes))
    const head = Buffer.concat([ftyp, mdatHeader, Buffer.alloc(32)])
    const tailMoov = box(
      'moov',
      Buffer.concat([mvhdV0(100, 250), trakBox('vide', tkhdV0(640, 480))]),
    )
    const totalSize = ftyp.length + 16 + mdatPayloadBytes + tailMoov.length
    expect(sniffIsoBmff(head, totalSize, tailMoov)).toEqual({
      kind: 'video',
      mediaType: 'video/mp4',
      sizeBytes: totalSize,
      durationSeconds: 2.5,
      hasSoundtrack: false,
      width: 640,
      height: 480,
    })
  })

  it('refuses malformed headers, unknown brands, duplicate unique boxes, missing handlers, and empty containers', () => {
    // Missing ftyp, unaligned ftyp body, unknown brand.
    expect(sniffIsoBmff(Buffer.from('not-an-mp4'))).toBeUndefined()
    expect(sniffIsoBmff(box('ftyp', Buffer.alloc(10)))).toBeUndefined()
    expect(sniffIsoBmff(ftypBox('xxxx'))).toBeUndefined()

    // Duplicate top-level moov is refused.
    const singleMoov = box('moov', Buffer.concat([mvhdV0(100, 100), trakBox('soun')]))
    expect(sniffIsoBmff(Buffer.concat([ftypBox('isom'), singleMoov, singleMoov]))).toBeUndefined()

    // Duplicate unique metadata box (mvhd) inside moov is refused.
    const dupMvhd = Buffer.concat([
      ftypBox('isom'),
      box('moov', Buffer.concat([mvhdV0(100, 100), mvhdV0(100, 200), trakBox('soun')])),
    ])
    expect(sniffIsoBmff(dupMvhd)).toBeUndefined()

    // Track missing hdlr or moov with neither video nor audio tracks is refused.
    const noHdlr = Buffer.concat([
      ftypBox('isom'),
      box('moov', Buffer.concat([mvhdV0(100, 100), box('trak', box('mdia', Buffer.alloc(0)))])),
    ])
    expect(sniffIsoBmff(noHdlr)).toBeUndefined()

    const noMediaTracks = Buffer.concat([
      ftypBox('isom'),
      box('moov', Buffer.concat([mvhdV0(100, 100), trakBox('hint')])),
    ])
    expect(sniffIsoBmff(noMediaTracks)).toBeUndefined()

    // Truncated trailing bytes or out-of-window cursor is refused.
    const trailingGarbage = Buffer.concat([ftypBox('isom'), singleMoov, Buffer.from([1, 2, 3])])
    expect(sniffIsoBmff(trailingGarbage)).toBeUndefined()
  })
})
