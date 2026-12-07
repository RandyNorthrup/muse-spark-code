// M129 C/D/E Node build-script & inventory tests (PLAN.md D264).
import { Buffer } from 'node:buffer'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { gzipSync } from 'node:zlib'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  hasDebugFlag,
  nativeCompileFlags,
  nativeCompiler,
  nativeCompilerEnv,
  nativeLinkFlags,
  splitBuildFlags,
} from '../../scripts/lib/nativeBuildEnv.mjs'
import { normalizeTgzBuffer, parseSourceDateEpoch } from '../../scripts/lib/reproducibleTar.mjs'
import {
  buildCbom,
  checkCryptoInventory,
  CRYPTO_ASSETS,
} from '../../scripts/lib/cryptoInventory.mjs'
import { mergeLcovTexts } from '../../scripts/lib/lcovMerge.mjs'

function renderLcovSample(prefix, hits) {
  return [
    `SF:${prefix}src/core/sample.ts`,
    ...hits.map((count, index) => `DA:${String(index + 1)},${String(count)}`),
    'end_of_record',
  ].join('\n')
}

function makeTarEntry(name, body, mode, mtime, uid) {
  const payload = Buffer.from(body, 'utf8')
  const header = Buffer.alloc(512)
  header.write(name, 0, 'utf8')
  header.write(mode.toString(8).padStart(7, '0'), 100, 'ascii')
  header.write(uid.toString(8).padStart(7, '0'), 108, 'ascii')
  header.write(uid.toString(8).padStart(7, '0'), 116, 'ascii')
  header.write(payload.length.toString(8).padStart(11, '0'), 124, 'ascii')
  header.write(mtime.toString(8).padStart(11, '0'), 136, 'ascii')
  header[156] = '0'.codePointAt(0)
  header.write('ustar\0', 257, 'ascii')
  header.write('00', 263, 'ascii')
  header.write('builder', 265, 'ascii')
  header.fill(0x20, 148, 156)
  let sum = 0
  for (const byte of header) sum += byte
  header.write(sum.toString(8).padStart(6, '0'), 148, 'ascii')
  header[154] = 0
  header[155] = 0x20
  const pad = (512 - (payload.length % 512)) % 512
  return Buffer.concat([header, payload, Buffer.alloc(pad)])
}

describe('M129 D native build environment helpers', () => {
  it('honors CC, CPPFLAGS, CFLAGS, LDFLAGS, adds hardening/prefix-map, and skips -s when -g is set', () => {
    expect(nativeCompiler({})).toBe('/usr/bin/cc')
    expect(nativeCompiler({ CC: 'clang-19' })).toBe('clang-19')
    expect(splitBuildFlags('-O1 "-DNAME=a b" -g')).toEqual(['-O1', '-DNAME=a b', '-g'])
    expect(hasDebugFlag(['-O2', '-g'])).toBe(true)
    expect(hasDebugFlag(['-O2', '-ggdb'])).toBe(true)
    expect(hasDebugFlag(['-O2', '-g0'])).toBe(false)

    const release = nativeCompileFlags({
      env: {},
      cwd: '/workspace/repo',
      baseFlags: ['-Os', '-Wall'],
      stripWhenNoDebug: true,
    })
    expect(release).toContain('-s')
    expect(release).toContain('-fstack-protector-strong')
    expect(release).toContain('-D_FORTIFY_SOURCE=2')
    expect(release.some((flag) => flag.startsWith('-ffile-prefix-map='))).toBe(true)

    const debugAsan = nativeCompileFlags({
      env: {
        CPPFLAGS: '-DCUSTOM=1',
        CFLAGS: '-fsanitize=address,undefined -g -O1',
      },
      cwd: '/workspace/repo',
      baseFlags: ['-Os', '-Wall'],
      stripWhenNoDebug: true,
    })
    expect(debugAsan).not.toContain('-s')
    expect(debugAsan).not.toContain('-D_FORTIFY_SOURCE=2')
    expect(debugAsan).toContain('-DCUSTOM=1')
    expect(debugAsan).toContain('-fsanitize=address,undefined')

    const linuxLink = nativeLinkFlags({
      env: { LDFLAGS: '-fsanitize=address' },
      platform: 'linux',
      baseLinkFlags: ['-Wl,--gc-sections'],
    })
    expect(linuxLink).toContain('-Wl,-z,relro,-z,now')
    expect(linuxLink).toContain('-fsanitize=address')

    const env = nativeCompilerEnv({
      PATH: '/usr/local/bin:/usr/bin',
      CFLAGS: '-g',
      META_API_KEY: 'example-must-never-forward',
      GITHUB_TOKEN: 'example-must-never-forward',
    })
    expect(env['CFLAGS']).toBe('-g')
    expect(env['META_API_KEY']).toBeUndefined()
    expect(env['GITHUB_TOKEN']).toBeUndefined()
  })
})

describe('M129 D reproducible tar normalization and LCOV merge', () => {
  it('rewrites differently ordered and timestamped tarballs to byte-identical .tgz output', () => {
    const tarA = Buffer.concat([
      makeTarEntry('package/b.txt', 'hello-b', 0o664, 1_700_000_111, 1000),
      makeTarEntry('package/a.sh', '#!/bin/sh\n', 0o750, 1_700_000_222, 1001),
      Buffer.alloc(1024),
    ])
    const tarB = Buffer.concat([
      makeTarEntry('package/a.sh', '#!/bin/sh\n', 0o755, 1_799_999_999, 0),
      makeTarEntry('package/b.txt', 'hello-b', 0o644, 1_711_111_111, 501),
      Buffer.alloc(1024),
    ])
    const gzA = Buffer.from(gzipSync(tarA))
    const gzB = Buffer.from(gzipSync(tarB))
    gzA.writeUInt32LE(123_456_789, 4)
    gzB.writeUInt32LE(987_654_321, 4)

    const epoch = parseSourceDateEpoch('1796500000')
    const normA = normalizeTgzBuffer(gzA, epoch)
    const normB = normalizeTgzBuffer(gzB, epoch)
    expect(normA.equals(normB)).toBe(true)
    expect(normA.readUInt32LE(4)).toBe(0)
    expect(normA[9]).toBe(3)
    expect(() => parseSourceDateEpoch('not-a-timestamp')).toThrow()
  })

  it('merges sharded LCOV records using max line and branch hits', () => {
    const shard1 = [
      'SF:src/a.ts',
      'DA:1,1',
      'DA:2,0',
      'BRDA:1,0,0,1',
      'BRDA:1,0,1,-',
      'end_of_record',
    ].join('\n')
    const shard2 = [
      String.raw`SF:src\a.ts`,
      'DA:1,3',
      'DA:2,2',
      'BRDA:1,0,0,0',
      'BRDA:1,0,1,4',
      'end_of_record',
    ].join('\n')
    const merged = mergeLcovTexts([shard1, shard2])
    expect(merged.files).toBe(1)
    expect(merged.linesHit).toBe(2)
    expect(merged.linesFound).toBe(2)
    expect(merged.linePct).toBe(100)
    expect(merged.branchesHit).toBe(2)
    expect(merged.branchesFound).toBe(2)
    expect(merged.branchPct).toBe(100)
  })

  it('normalizes Linux, macOS, and Windows checkout roots onto a single relative src/ key', () => {
    const merged = mergeLcovTexts([
      'SF:/home/runner/work/muse-spark-code/muse-spark-code/src/core/a.ts\nDA:1,1\nDA:2,0\nend_of_record\n',
      'SF:D:\\a\\muse-spark-code\\muse-spark-code\\src\\core\\a.ts\nDA:1,0\nDA:2,3\nend_of_record\n',
      'SF:/Users/runner/work/muse-spark-code/muse-spark-code/src/core/a.ts\nDA:1,0\nDA:2,0\nend_of_record\n',
    ])
    expect(merged.files).toBe(1)
    expect(merged.linesFound).toBe(2)
    expect(merged.linesHit).toBe(2)
    expect(merged.linePct).toBe(100)
  })

  it('merges LCOV reports commutatively, idempotently, and monotonically across OS roots', () => {
    const lineHits = fc.array(fc.integer({ min: 0, max: 20 }), { minLength: 1, maxLength: 12 })
    fc.assert(
      fc.property(lineHits, lineHits, (hitsA, hitsB) => {
        const linux = renderLcovSample('/home/runner/work/repo/repo/', hitsA)
        const windows = renderLcovSample('D:\\a\\repo\\repo\\', hitsB)
        const ab = mergeLcovTexts([linux, windows])
        const ba = mergeLcovTexts([windows, linux])
        const aa = mergeLcovTexts([linux, linux])
        const onlyA = mergeLcovTexts([linux])
        expect(ab.files).toBe(1)
        expect(ab).toEqual(ba)
        expect(aa).toEqual(onlyA)
        expect(ab.linesHit).toBeGreaterThanOrEqual(onlyA.linesHit)
      }),
      { numRuns: 100 },
    )
  })
})

describe('M129 E CycloneDX CBOM and cryptographic inventory gate', () => {
  it('produces a deterministic CycloneDX 1.6 CBOM and passes the repository inventory gate', () => {
    const root = process.cwd()
    const first = buildCbom(root, '0.19.0')
    const second = buildCbom(root, '0.19.0')
    expect(first).toEqual(second)
    expect(first.bomFormat).toBe('CycloneDX')
    expect(first.specVersion).toBe('1.6')
    expect(first.components).toHaveLength(CRYPTO_ASSETS.length)
    expect(checkCryptoInventory(root)).toEqual([])
  })

  it('rejects weak primitives introduced under src/ in the inventory gate', () => {
    const sandbox = mkdtempSync(path.join(tmpdir(), 'muse-crypto-gate-'))
    try {
      mkdirSync(path.join(sandbox, 'docs', 'security'), { recursive: true })
      writeFileSync(
        path.join(sandbox, 'docs', 'security', 'cryptography.md'),
        CRYPTO_ASSETS.map((asset) => asset.location).join('\n'),
      )
      for (const asset of CRYPTO_ASSETS) {
        const target = path.join(sandbox, ...asset.location.split('/'))
        mkdirSync(path.dirname(target), { recursive: true })
        writeFileSync(target, '// ok\n')
      }
      mkdirSync(path.join(sandbox, 'src', 'bad'), { recursive: true })
      writeFileSync(path.join(sandbox, 'src', 'bad', 'weak.ts'), "createHash('md5')\n")
      const problems = checkCryptoInventory(sandbox)
      expect(problems.some((line) => line.includes('MD5 hash'))).toBe(true)
    } finally {
      rmSync(sandbox, { recursive: true, force: true })
    }
  })
})
