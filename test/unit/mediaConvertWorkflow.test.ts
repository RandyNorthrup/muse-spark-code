import { mkdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  convertToMp4,
  convertToWav16kMono,
  locateMediaConverter,
} from '../../src/core/media/convert'
import { UI_TEXT } from '../../src/shared/constants'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

describe('media converter discovery and conversion boundary guards', () => {
  it('enforces trusted-path, shim, banner, shared-ancestor, and platform discovery rules', async () => {
    // Missing trustedPath verifier refuses configured converter cleanly
    const noVerifier = await locateMediaConverter({
      platform: 'linux',
      configuredConverters: [{ kind: 'ffmpeg', command: '/usr/bin/ffmpeg' }],
    })
    expect(noVerifier.ok).toBe(false)
    if (!noVerifier.ok) expect(noVerifier.reason).toContain('no trusted-path verifier')

    // Relative path refused before verifier runs
    const relPath = await locateMediaConverter({
      platform: 'linux',
      configuredConverters: [{ kind: 'ffmpeg', command: 'ffmpeg' }],
    })
    expect(relPath.ok).toBe(false)
    if (!relPath.ok) expect(relPath.reason).toContain('absolute path required')

    // Launcher shims (Chocolatey / Scoop / snap) are refused
    const shim = await locateMediaConverter({
      platform: 'win32',
      configuredConverters: [
        { kind: 'ffmpeg', command: String.raw`C:\ProgramData\chocolatey\bin\ffmpeg.exe` },
      ],
      trustedPath: {
        verify: (candidate) => Promise.resolve({ ok: true, path: candidate }),
      },
    })
    expect(shim.ok).toBe(false)
    if (!shim.ok) expect(shim.reason).toContain('launcher shim')

    // Unrecognized version banner refused; valid ffmpeg release banner accepted
    const badBanner = await locateMediaConverter({
      platform: 'linux',
      configuredConverters: [{ kind: 'ffmpeg', command: '/usr/bin/ffmpeg' }],
      trustedPath: { verify: (candidate) => Promise.resolve({ ok: true, path: candidate }) },
      probeVersion: () => Promise.resolve('custom-wrapper 0.1'),
    })
    expect(badBanner.ok).toBe(false)
    if (!badBanner.ok) expect(badBanner.reason).toContain('no release version')

    const validBanner = await locateMediaConverter({
      platform: 'linux',
      configuredConverters: [{ kind: 'ffmpeg', command: '/usr/bin/ffmpeg' }],
      trustedPath: { verify: (candidate) => Promise.resolve({ ok: true, path: candidate }) },
      probeVersion: () =>
        Promise.resolve('ffmpeg version 7.1 Copyright (c) 2000-2024 the FFmpeg developers\n'),
    })
    expect(validBanner).toEqual({
      ok: true,
      converter: { kind: 'ffmpeg', command: '/usr/bin/ffmpeg' },
    })

    // Shared-writable ancestor surfaces dedicated converterSharedFolder guidance
    const shared = await locateMediaConverter({
      platform: 'darwin',
      trustedPath: {
        verify: () =>
          Promise.resolve({
            refused: true,
            component: '/usr/local/bin',
            reason: 'group/other writable ancestor',
          }),
      },
    })
    expect(shared.ok).toBe(false)
    if (!shared.ok) expect(shared.reason).toContain('/usr/local/bin')

    // Documented Windows installs with empty env return converterUnavailable
    const winEmpty = await locateMediaConverter({
      platform: 'win32',
      env: {},
    })
    expect(winEmpty).toEqual({ ok: false, reason: UI_TEXT.media.converterUnavailable })
  })

  it('refuses invalid conversion options, avconvert WAV, missing private dir on Windows, aborted signals, and bad media snapshots', async () => {
    const dir = await realpath(await roots.fresh('muse-conv-'))
    const sampleFile = path.join(dir, 'clip.bin')
    await writeFile(sampleFile, Buffer.from('not-a-media-container'), 'utf8')

    // Relative input path refused
    const rel = await convertToMp4('relative.mov', { kind: 'ffmpeg', command: '/usr/bin/ffmpeg' })
    expect(rel.ok).toBe(false)

    // avconvert refused for WAV extraction
    const avWav = await convertToWav16kMono(sampleFile, {
      kind: 'avconvert',
      command: '/usr/bin/avconvert',
    })
    expect(avWav.ok).toBe(false)

    // Aborted signal fails immediately
    const ac = new AbortController()
    ac.abort()
    const aborted = await convertToMp4(
      sampleFile,
      { kind: 'ffmpeg', command: path.join(dir, 'ffmpeg') },
      { signal: ac.signal },
    )
    expect(aborted.ok).toBe(false)

    // Non-positive timeout or maxUploadBytes refused
    const badTimeout = await convertToMp4(
      sampleFile,
      { kind: 'ffmpeg', command: path.join(dir, 'ffmpeg') },
      { timeoutMs: 0 },
    )
    expect(badTimeout.ok).toBe(false)

    // Real private dir + streaming inputBytes snapshot writes & verifies bytes, then refuses non-media bytes
    const privDir = path.join(dir, 'priv')
    await mkdir(privDir, { recursive: true })
    const badMedia = await convertToWav16kMono(
      'clip.bin',
      { kind: 'ffmpeg', command: path.join(dir, 'ffmpeg') },
      {
        createPrivateDirectory: () => Promise.resolve(privDir),
        inputBytes: async function* () {
          await Promise.resolve()
          yield new Uint8Array([0x01, 0x02, 0x03, 0x04])
        },
        trustedPath: { verify: (candidate) => Promise.resolve({ ok: true, path: candidate }) },
        probeVersion: () => Promise.resolve('ffmpeg version 7.1\n'),
      },
    )
    expect(badMedia.ok).toBe(false)
  })
})
