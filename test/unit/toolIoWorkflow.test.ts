import { Buffer } from 'node:buffer'
import { readFile, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { HOOK_STDIN_MAX_BYTES, UI_TEXT } from '../../src/shared/constants'
import { workspaceChildEnvironment } from '../../src/core/execGuard'
import { fingerprint } from '../../src/core/verify/fingerprint'
import { realpathSync } from 'node:fs'
import {
  BoundedText,
  createToolIo,
  decodeTransferBytes,
  readPickedFile,
  runCommand,
  runResourceCommand,
  toolImagePreviewIo,
} from '../../src/host/backend/toolIo'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

// Valid minimal PCM RIFF/WAVE file (44-byte header + 4 bytes of silence = 48 bytes).
const TINY_WAV = (() => {
  const buf = Buffer.alloc(48)
  buf.write('RIFF', 0, 'ascii')
  buf.writeUInt32LE(40, 4)
  buf.write('WAVE', 8, 'ascii')
  buf.write('fmt ', 12, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(8000, 24)
  buf.writeUInt32LE(16_000, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 'ascii')
  buf.writeUInt32LE(4, 40)
  return buf
})()
const TINY_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n', 'latin1')

function makeToolIo(workspace: string, unsaved: () => readonly string[] = () => []) {
  const logs: string[] = []
  const io = createToolIo({
    platform: process.platform,
    listFiles: () => Promise.resolve(['hello.txt']),
    systemRoot: process.env['SystemRoot'],
    env: () => process.env,
    searchWorkerPath: path.join(workspace, 'missing-worker.js'),
    log: (message) => {
      logs.push(message)
    },
    unsavedFiles: unsaved,
    workspaceRoot: workspace,
  })
  return { io, logs }
}

describe('BoundedText, decodeTransferBytes, readPickedFile, and toolImagePreviewIo', () => {
  it('keeps short streams intact, clips the middle with an exact count, and decodes split UTF-8', () => {
    const short = new BoundedText(20)
    const euro = Buffer.from('€', 'utf8')
    short.push(euro.subarray(0, 1))
    short.push(euro.subarray(1))
    expect(short.text()).toBe('€')

    const clipped = new BoundedText(10)
    clipped.push(Buffer.from('0123456789abcdefghij', 'utf8'))
    expect(clipped.text()).toBe('01234\n[10 characters omitted]\nfghij')
  })

  it('decodes valid UTF-8 and refuses invalid UTF-8 bytes with cause', () => {
    expect(decodeTransferBytes(Buffer.from('hello world', 'utf8'))).toBe('hello world')
    let caught: unknown
    try {
      decodeTransferBytes(new Uint8Array([0xff, 0xfe, 0xfd]))
    } catch (error: unknown) {
      caught = error
    }
    expect(caught).toBeInstanceOf(Error)
    if (!(caught instanceof Error)) return
    expect(caught.message).toBe(UI_TEXT.textFileInvalid)
    expect(caught.cause).toBeDefined()
  })

  it('reads picked files, enforces limits, recognizes PDFs, and proxies toolImagePreviewIo', async () => {
    const dir = await realpath(await roots.fresh('muse-toolio-pick-'))
    const missing = await readPickedFile(path.join(dir, 'absent.txt'), 64)
    expect(missing).toEqual({ bytes: undefined, isPdf: false, isMissing: true })

    const notePath = path.join(dir, 'note.txt')
    await writeFile(notePath, 'hello picked', 'utf8')
    const ok = await readPickedFile(notePath, 64, notePath)
    expect(ok.isMissing).toBe(false)
    expect(ok.isPdf).toBe(false)
    expect(Buffer.from(ok.bytes ?? []).toString('utf8')).toBe('hello picked')

    const tooBig = await readPickedFile(notePath, 4, notePath)
    expect(tooBig).toEqual({ bytes: undefined, isPdf: false, isMissing: false })

    const pdfPath = path.join(dir, 'doc.pdf')
    await writeFile(pdfPath, TINY_PDF)
    const pdf = await readPickedFile(pdfPath, 8, pdfPath, 1024)
    expect(pdf.isPdf).toBe(true)
    expect(pdf.bytes?.length).toBe(TINY_PDF.length)

    const { io } = makeToolIo(dir)
    const preview = toolImagePreviewIo(io, async (target) => (await io.fileSize?.(target)) ?? 0)
    expect(await preview.realPath(notePath)).toBe(notePath)
    expect(await preview.fileSize(notePath)).toBe(12)
    const previewBytes = await preview.readBytes(notePath, 64, notePath)
    expect(Buffer.from(previewBytes ?? []).toString('utf8')).toBe('hello picked')
  })
})

describe('createToolIo filesystem, media, range, and reservation workflows', () => {
  it('writes, reads, stats, checks unsaved state, splices ranges, and guards writeFileIfUnchanged', async () => {
    const workspace = await realpath(await roots.fresh('muse-toolio-fs-'))
    const unsavedPaths: string[] = []
    const { io } = makeToolIo(workspace, () => unsavedPaths)

    const nested = path.join(workspace, 'nested', 'sample.txt')
    expect(await io.pathExists(nested)).toBe(false)
    expect(await io.readFile(nested)).toBeUndefined()
    expect(await io.fileSize?.(nested)).toBeUndefined()
    expect(await io.readBytes(nested, 64)).toBeUndefined()

    await io.writeFile(nested, 'alpha\nbeta\ngamma\n', nested)
    expect(await io.pathExists(nested)).toBe(true)
    expect(await io.fileSize?.(nested, nested)).toBe(17)

    const observed: string[] = []
    const text = await io.readFile(nested, nested, undefined, (source) => {
      observed.push(source.contentHash)
    })
    expect(text).toBe('alpha\nbeta\ngamma\n')
    expect(observed).toHaveLength(1)

    await expect(io.readBytes(nested, 4, nested)).rejects.toThrow(/over the 4 allowed/)

    // Invalid UTF-8 file rejected by readFile
    const binPath = path.join(workspace, 'binary.dat')
    await writeFile(binPath, Buffer.from([0x80, 0xff, 0x00, 0xfe]))
    await expect(io.readFile(binPath, binPath)).rejects.toThrow()

    // Range read & splice via lazy toolRangeEntry
    const windowRead = await io.readFileRange?.(nested, nested, { offset: 6, length: 4 })
    expect(windowRead).toBeDefined()
    expect(Buffer.from(windowRead?.bytes ?? []).toString('utf8')).toBe('beta')
    if (windowRead !== undefined) {
      const spliced = await io.spliceFileRange?.(
        nested,
        nested,
        {
          size: windowRead.size,
          mtimeMs: windowRead.mtimeMs,
        },
        6,
        10,
        Buffer.from('BETA', 'utf8'),
        { unsavedAt: [nested] },
      )
      expect(spliced).toMatchObject({ status: 'written', size: 17 })
      expect(await io.readFile(nested, nested)).toBe('alpha\nBETA\ngamma\n')
    }

    // writeFileIfUnchanged succeeds when unchanged, refuses when unsaved or stale
    const currentText = (await io.readFile(nested, nested)) ?? ''
    const currentFp = fingerprint(currentText)
    const updated = await io.writeFileIfUnchanged(nested, currentFp, 'alpha\nGAMMA\n', {
      expectedCanonicalPath: nested,
      unsavedAt: [nested],
    })
    expect(updated).toBe('written')

    unsavedPaths.push(nested)
    expect(io.hasUnsavedChanges(nested)).toBe(true)
    const blockedByUnsaved = await io.writeFileIfUnchanged(
      nested,
      fingerprint('alpha\nGAMMA\n'),
      'blocked',
      { expectedCanonicalPath: nested, unsavedAt: [nested] },
    )
    expect(blockedByUnsaved).toBe('changed')

    // listFiles honors abort
    expect(await io.listFiles()).toEqual(['hello.txt'])
    const aborted = new AbortController()
    aborted.abort()
    await expect(io.listFiles(aborted.signal)).rejects.toThrow()
  })

  it('reserves new files exclusively, fills them once, and preserves externally modified files on release', async () => {
    const workspace = await realpath(await roots.fresh('muse-toolio-res-'))
    const { io } = makeToolIo(workspace)

    const filledPath = path.join(workspace, 'gen', 'out.bin')
    const res1 = await io.reserveFile(filledPath, filledPath)
    expect(await res1.fill(Buffer.from('payload', 'utf8'))).toBe('done')
    expect(await readFile(filledPath, 'utf8')).toBe('payload')

    // Existing file cannot be reserved again (wx)
    await expect(io.reserveFile(filledPath, filledPath)).rejects.toThrow()

    // Empty reservation removed cleanly on release
    const emptyPath = path.join(workspace, 'gen', 'empty.bin')
    const res2 = await io.reserveFile(emptyPath, emptyPath)
    expect(await res2.release()).toBe('done')
    expect(await io.pathExists(emptyPath)).toBe(false)

    // External bytes written into reserved file are preserved by release()
    const racedPath = path.join(workspace, 'gen', 'raced.bin')
    const res3 = await io.reserveFile(racedPath, racedPath)
    await writeFile(racedPath, 'user-content', 'utf8')
    expect(await res3.release()).toBe('changed')
    expect(await readFile(racedPath, 'utf8')).toBe('user-content')
  })

  it('sniffs, hashes, streams, and detects drift for readMedia()', async () => {
    const workspace = await realpath(await roots.fresh('muse-toolio-media-'))
    const { io } = makeToolIo(workspace)
    const readMedia = io.readMedia
    if (readMedia === undefined) throw new Error('expected readMedia')

    const wavPath = path.join(workspace, 'clip.wav')
    await expect(readMedia(wavPath, 0, wavPath)).rejects.toThrow(RangeError)
    expect(await readMedia(wavPath, 4096, wavPath)).toBeUndefined()

    const emptyPath = path.join(workspace, 'empty.wav')
    await writeFile(emptyPath, Buffer.alloc(0))
    await expect(readMedia(emptyPath, 4096, emptyPath)).rejects.toThrow(UI_TEXT.execFileEmpty)

    const textPath = path.join(workspace, 'plain.txt')
    await writeFile(textPath, 'just text', 'utf8')
    const other = await readMedia(textPath, 4096, textPath)
    expect(other).toMatchObject({ kind: 'other', isPdf: false })

    await writeFile(wavPath, TINY_WAV)
    await expect(readMedia(wavPath, 10, wavPath)).rejects.toThrow(UI_TEXT.execFileTooLarge)

    const sources: string[] = []
    const media = await readMedia(wavPath, 4096, wavPath, undefined, (src) => {
      sources.push(src.contentHash)
    })
    if (media === undefined || 'kind' in media) throw new Error('expected ReadMediaFile')
    expect(media.info).toMatchObject({
      kind: 'audio',
      mediaType: 'audio/wav',
      sizeBytes: TINY_WAV.length,
    })
    expect(sources).toEqual([media.sha256])

    const streamed: Buffer[] = []
    const mediaStream = media.source.open(new AbortController().signal)
    for await (const chunk of mediaStream) {
      streamed.push(Buffer.from(chunk))
    }
    expect(Buffer.concat(streamed).equals(TINY_WAV)).toBe(true)

    // Mutating the file on disk before reopening throws sourceChanged.
    await writeFile(wavPath, Buffer.concat([TINY_WAV, Buffer.from([0x00])]))
    const reopen = async () => {
      const reopenedStream = media.source.open(new AbortController().signal)
      for await (const _chunk of reopenedStream) {
        // drain
      }
    }
    await expect(reopen()).rejects.toThrow(/changed/i)
  })
})

describe('runResourceCommand, runCommand, runShell, and runHook process guards', () => {
  it('runs real Node commands, enforces output byte caps, timeouts, aborts, and missing binaries', async () => {
    const workspace = await realpath(await roots.fresh('muse-toolio-proc-'))
    const ok = await runResourceCommand(
      { command: process.execPath, args: ['-e', 'console.log("hello-toolio")'] },
      10_000,
      workspace,
    )
    expect(ok.exitCode).toBe(0)
    expect(ok.stdout.trim()).toBe('hello-toolio')

    const env = workspaceChildEnvironment(process.platform, process.env, {
      workspaceRoot: workspace,
      realpath: realpathSync,
    })
    const tree = {
      platform: process.platform,
      systemRoot: process.env['SystemRoot'],
      log: () => undefined,
    }

    // Pre-aborted signal returns isCancelled without spawning
    const aborted = new AbortController()
    aborted.abort()
    const cancelled = await runCommand({
      file: process.execPath,
      args: ['-e', 'console.log("never")'],
      cwd: workspace,
      env,
      timeoutMs: 5000,
      signal: aborted.signal,
      tree,
    })
    expect(cancelled.isCancelled).toBe(true)
    expect(cancelled.stdout).toBe('')

    // assertCanStart throwing settles as refusedShellEntry
    const refused = await runCommand({
      file: process.execPath,
      args: ['-e', 'console.log("never")'],
      cwd: workspace,
      env,
      timeoutMs: 5000,
      signal: undefined,
      tree,
      assertCanStart: () => {
        throw new Error('blocked by guard')
      },
    })
    expect(refused.exitCode).toBeNull()
    expect(refused.isWorkspaceShutdownProven).toBe(true)

    // Output exceeding maxOutputBytes terminates with isOutputTooLarge
    const flood = await runCommand({
      file: process.execPath,
      args: ['-e', 'process.stdout.write("x".repeat(4096))'],
      cwd: workspace,
      env,
      timeoutMs: 10_000,
      signal: undefined,
      tree,
      maxOutputBytes: 64,
    })
    expect(flood.isOutputTooLarge).toBe(true)

    // Real timeout kills the process tree
    const timedOut = await runCommand({
      file: process.execPath,
      args: ['-e', 'setTimeout(() => {}, 10000)'],
      cwd: workspace,
      env,
      timeoutMs: 150,
      signal: undefined,
      tree,
    })
    expect(timedOut.isTimedOut).toBe(true)

    // Missing executable reports spawn error with isWorkspaceShutdownProven
    const missingBin = await runCommand({
      file: path.join(workspace, 'does-not-exist-binary'),
      args: [],
      cwd: workspace,
      env,
      timeoutMs: 5000,
      signal: undefined,
      tree,
    })
    expect(missingBin.exitCode).toBeNull()
    expect(missingBin.isWorkspaceShutdownProven).toBe(true)
  })

  it('guards runShell secret:// & assertCanRun, runs a real shell, and enforces hook payload caps', async () => {
    const workspace = await realpath(await roots.fresh('muse-toolio-shell-'))
    const { io } = makeToolIo(workspace)

    const secretBlocked = await io.runShell('echo secret://api/key', workspace, 5000)
    expect(secretBlocked.exitCode).toBeNull()
    expect(secretBlocked.stderr).toBe(UI_TEXT.vault.noAccess)

    const guarded = await io.runShell('echo guarded', workspace, 5000, undefined, undefined, () => {
      throw new Error('denied')
    })
    expect(guarded.exitCode).toBeNull()
    expect(guarded.isWorkspaceShutdownProven).toBe(true)

    const echo = await io.runShell('echo toolio-shell-ok', workspace, 10_000)
    expect(echo.exitCode).toBe(0)
    expect(echo.stdout).toContain('toolio-shell-ok')

    const hugePayload = 'a'.repeat(HOOK_STDIN_MAX_BYTES + 1)
    const runHook = io.runHook
    if (runHook === undefined) throw new Error('expected runHook')
    await expect(runHook('echo hi', hugePayload, workspace, 5000)).rejects.toThrow(RangeError)
    if (io.runHookHttp !== undefined) {
      await expect(
        io.runHookHttp('https://example.com', hugePayload, new AbortController().signal),
      ).rejects.toThrow(RangeError)
    }

    const hookCmd =
      process.platform === 'win32'
        ? `"${process.execPath}" -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log('got:'+JSON.parse(d).ok))"`
        : `'${process.execPath}' -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log('got:'+JSON.parse(d).ok))"`
    const hookResult = await runHook(hookCmd, '{"ok":true}', workspace, 10_000)
    expect(hookResult.exitCode).toBe(0)
    expect(hookResult.stdout).toContain('got:true')
  })
})
