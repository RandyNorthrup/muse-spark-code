import { Buffer } from 'node:buffer'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ConfinementError,
  fingerprintConfined,
  openConfined,
  readConfinedStart,
  type ConfinedRoot,
} from '../../src/runtime/panel/git/confinedFiles'
import {
  BlobAnswers,
  blobHeaderOf,
  heldDestination,
  namedHookOverrides,
  pullRequestCheckoutConfirmation,
} from '../../src/core/git/heldCheckoutCore'
import {
  ListingRecords,
  foldName,
  heldTreeFromRecords,
  unsafePathReason,
  type HeldEntry,
} from '../../src/core/git/heldTree'
import { identityOf, lstatIdentity } from '../../src/core/fs/fileIdentity'
import { canonicalPath } from '../../src/host/canonicalPath'

const gitTempRoots: string[] = []

afterEach(async () => {
  while (gitTempRoots.length > 0) {
    const dir = gitTempRoots.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
    }
  }
})

describe('confinedFiles, heldCheckoutCore, and heldTree real-code workflows', () => {
  it('opens, reads, and fingerprints files confined by directory identity while refusing traversal and root swaps', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-confined-wf-'))
    gitTempRoots.push(dir)
    const realRoot = await canonicalPath(dir)
    const rootStats = await lstatIdentity(realRoot)
    const root: ConfinedRoot = { path: realRoot, identity: identityOf(rootStats) }

    const sub = path.join(realRoot, 'src', 'nested')
    await mkdir(sub, { recursive: true })
    const fileA = path.join(sub, 'alpha.ts')
    const fileB = path.join(realRoot, 'readme.md')
    await writeFile(fileA, 'export const alpha = 1234567890\n', 'utf8')
    await writeFile(fileB, '# Notes\n', 'utf8')

    let checks = 0
    const check = () => {
      checks += 1
    }

    // Valid confined open + read start + fingerprint across regular files, folder ('other'), and missing ('absent').
    const opened = await openConfined(root, 'src/nested/alpha.ts', check)
    expect(opened.kind).toBe('file')
    if (opened.kind === 'file') {
      await opened.handle.close()
    }
    const absent = await openConfined(root, 'src/missing.ts', check)
    expect(absent).toEqual({ kind: 'absent' })
    const folderEntry = await openConfined(root, 'src/nested', check)
    expect(folderEntry).toEqual({ kind: 'other' })

    const start = await readConfinedStart(root, 'src/nested/alpha.ts', 12, check)
    expect(start?.bytes.toString('utf8')).toBe('export const')
    expect(start?.size).toBe(Buffer.byteLength('export const alpha = 1234567890\n'))
    expect(await readConfinedStart(root, 'src/nested', 12, check)).toBeUndefined()

    const fp1 = await fingerprintConfined(
      root,
      ['src/nested/alpha.ts', 'readme.md', 'src/nested', 'does-not-exist.txt'],
      check,
    )
    expect(fp1).toHaveLength(64)
    expect(checks).toBeGreaterThan(5)

    // Modifying a file changes the confined fingerprint deterministically.
    await writeFile(fileB, '# Notes updated\n', 'utf8')
    const fp2 = await fingerprintConfined(
      root,
      ['src/nested/alpha.ts', 'readme.md', 'src/nested', 'does-not-exist.txt'],
      check,
    )
    expect(fp2).not.toBe(fp1)

    // Non-plain path components (traversal, dot, empty, NUL, Windows drive/backslash) throw ConfinementError.
    await expect(openConfined(root, '../escape.ts', check)).rejects.toBeInstanceOf(ConfinementError)
    await expect(openConfined(root, './alpha.ts', check)).rejects.toBeInstanceOf(ConfinementError)
    await expect(openConfined(root, 'src//alpha.ts', check)).rejects.toBeInstanceOf(
      ConfinementError,
    )
    await expect(openConfined(root, 'src\\alpha.ts', check, 'win32')).rejects.toBeInstanceOf(
      ConfinementError,
    )
    await expect(openConfined(root, 'C:alpha.ts', check, 'win32')).rejects.toBeInstanceOf(
      ConfinementError,
    )

    // Mismatched root identity refuses even for valid relative paths.
    const otherDir = await mkdtemp(path.join(os.tmpdir(), 'muse-confined-other-'))
    gitTempRoots.push(otherDir)
    const otherStats = await lstatIdentity(await canonicalPath(otherDir))
    const wrongRoot: ConfinedRoot = { path: realRoot, identity: identityOf(otherStats) }
    await expect(openConfined(wrongRoot, 'readme.md', check)).rejects.toBeInstanceOf(
      ConfinementError,
    )

    // Leaf where an ancestor is a regular file throws ConfinementError.
    await expect(openConfined(root, 'readme.md/child.ts', check)).rejects.toBeInstanceOf(
      ConfinementError,
    )
  })

  it('validates held PR trees, streams git cat-file --batch BlobAnswers, disables named hooks, and checks heldDestination', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-held-core-'))
    gitTempRoots.push(dir)
    const worktree = await canonicalPath(dir)

    const oidA = 'a'.repeat(40)
    const oidB = 'b'.repeat(40)
    const oidSub = 'c'.repeat(40)

    // ListingRecords splits NUL-terminated records cleanly across arbitrary byte chunk boundaries.
    const rawListing = Buffer.from(
      `100644 blob ${oidA}      5\tsrc/a.ts\0` +
        `100755 blob ${oidB}      3\tbin/run.sh\0` +
        `160000 commit ${oidSub}      -\tdeps/sub\0`,
      'utf8',
    )
    const splitter = new ListingRecords()
    const records: string[] = []
    for (let offset = 0; offset < rawListing.length; offset += 7) {
      records.push(...splitter.take(rawListing.subarray(offset, offset + 7)))
    }
    records.push(...splitter.finish())
    expect(records).toHaveLength(3)

    const parsed = heldTreeFromRecords(records, 'linux')
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) throw new Error('expected valid held tree')
    expect(parsed.entries.map((entry) => entry.kind)).toEqual(['file', 'executable', 'submodule'])

    // Unsafe paths (.git, HFS-ignored .git, Windows device/colon, case collision on win32/darwin) all refuse.
    expect(heldTreeFromRecords([`100644 blob ${oidA} 1\t.git/config`], 'linux').ok).toBe(false)
    expect(
      heldTreeFromRecords([`100644 blob ${oidA} 1\t.g\u{200C}it/hooks/pre-commit`], 'darwin').ok,
    ).toBe(false)
    expect(heldTreeFromRecords([`100644 blob ${oidA} 1\tCON.txt`], 'win32').ok).toBe(false)
    expect(
      heldTreeFromRecords(
        [`100644 blob ${oidA} 1\tSrc/File.ts`, `100644 blob ${oidB} 1\tsrc/file.ts`],
        'win32',
      ).ok,
    ).toBe(false)
    expect(foldName('Src/A.ts', 'darwin')).toBe('src/a.ts')
    expect(unsafePathReason('.git/config')).toContain('.git/config')

    // BlobAnswers streams chunked `git cat-file --batch` answers and refuses trailing/malformed bytes.
    const blobs: readonly HeldEntry[] = [
      { path: 'src/a.ts', kind: 'file', oid: oidA, size: 5 },
      { path: 'bin/run.sh', kind: 'executable', oid: oidB, size: 3 },
    ]
    const written = new Map<string, string>()
    const answers = new BlobAnswers(
      blobs,
      (entry, bytes) => {
        written.set(entry.path, bytes.toString('utf8'))
        return Promise.resolve()
      },
      () => new Error('unreadable-batch'),
    )
    const blob0 = blobs[0]
    const blob1 = blobs[1]
    if (blob0 === undefined || blob1 === undefined) throw new Error('expected two blobs')
    const batchStream = Buffer.concat([
      blobHeaderOf(blob0),
      Buffer.from('hello\n'),
      blobHeaderOf(blob1),
      Buffer.from('ok!\n'),
    ])
    for (let idx = 0; idx < batchStream.length; idx += 5) {
      await answers.take(batchStream.subarray(idx, idx + 5))
    }
    answers.finish()
    expect(written.get('src/a.ts')).toBe('hello')
    expect(written.get('bin/run.sh')).toBe('ok!')

    // Bad header or trailing garbage throws unreadable.
    const badAnswers = new BlobAnswers(
      [blob0],
      () => Promise.resolve(),
      () => new Error('unreadable-batch'),
    )
    await expect(
      badAnswers.take(Buffer.from(`${oidA} blob 5\nhelloXextra-garbage\n`)),
    ).rejects.toThrow('unreadable-batch')

    // heldDestination confines inside worktree and refuses traversal.
    const dest = await heldDestination(process.platform, worktree, 'src/a.ts', {
      realPath: canonicalPath,
    })
    expect(dest?.relative).toBe('src/a.ts')
    expect(
      await heldDestination(process.platform, worktree, '../escape.ts', {
        realPath: canonicalPath,
      }),
    ).toBeUndefined()

    // namedHookOverrides disables every configured git hook and refuses unsafe hook names containing '='.
    const overrides = namedHookOverrides(
      'core.bare\0hook.precheck.command\0hook.precheck.enabled\0hook.audit.event\0',
      ['-c', 'core.hooksPath=/dev/null'],
    )
    expect(overrides).toContain('hook.precheck.enabled=false')
    expect(overrides).toContain('hook.audit.enabled=false')
    expect(namedHookOverrides('hook.bad=name.command\0', [])).toBeUndefined()

    // pullRequestCheckoutConfirmation formats both own PR and external held PR messages.
    const pr = {
      number: 42,
      title: 'Add feature',
      author: { login: 'octocat', id: 1 },
      headRef: 'feat/x',
      headRepository: 'octocat/repo',
      baseRef: 'main',
      baseRepository: 'org/repo',
      headSha: oidA,
      url: 'https://github.com/org/repo/pull/42',
      state: 'open',
      isDraft: false,
      isMerged: false,
    }
    expect(pullRequestCheckoutConfirmation(pr, true)).toContain('octocat/repo:feat/x')
    expect(pullRequestCheckoutConfirmation(pr, false)).toContain('Add feature')
  })
})
