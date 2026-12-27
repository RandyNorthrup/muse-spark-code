import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  backgroundProcessRunner,
  beginScheduleWake,
  nodeBackgroundFiles,
  trustedBackgroundPath,
  verifyScheduleWake,
  waitForScheduleWake,
} from '../../src/runtime/schedules/nodeBackgroundIo'
import {
  backgroundDefinitionPaths,
  backgroundRecordPath,
  backgroundRegistrationId,
} from '../../src/runtime/schedules/registration'
import type { TrustedPathVerifier } from '../../src/runtime/trustedPathPort'
import { SCHEDULE_MAX_PROMPT_CHARS, UI_TEXT } from '../../src/shared/constants'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function allowAllVerifier(): TrustedPathVerifier {
  return {
    verify: (target) => Promise.resolve({ ok: true, path: target }),
  }
}

function refuseAllVerifier(): TrustedPathVerifier {
  return {
    verify: (target) => Promise.resolve({ refused: true, component: target, reason: 'untrusted' }),
  }
}

describe('nodeBackgroundIo disk files, wake locks, trusted paths, process runner, and wake verification', () => {
  it('exercises nodeBackgroundFiles atomic read/write/hash/prepare/remove and waitForScheduleWake/beginScheduleWake', async () => {
    const root = await roots.fresh('bg-io-')
    const files = nodeBackgroundFiles(allowAllVerifier())

    // Missing file reads undefined
    const missingFile = path.join(root, 'missing.txt')
    expect(await files.read(missingFile)).toBeUndefined()
    expect(await files.hash(missingFile)).toBeUndefined()

    // Prepare creates missing nested dirs, writes UTF-8 and UTF-16LE, hashes, and removes
    const targetFile = path.join(root, 'sub', 'nested', 'def.txt')
    await files.prepare(targetFile, process.platform, 1000)
    await files.write(targetFile, 'hello schedule')
    expect(await files.read(targetFile)).toBe('hello schedule')
    expect(await files.hash(targetFile)).toBe(
      createHash('sha256').update('hello schedule').digest('hex'),
    )
    // Preparing an existing file verifies it as 'definition'
    await files.prepare(targetFile, process.platform, 1000)

    const utf16File = path.join(root, 'sub', 'task.xml')
    await files.write(utf16File, '<Task/>', 'utf16le')
    expect(await files.hash(utf16File)).toMatch(/^[a-f0-9]{64}$/)

    // Oversized file refuses
    const hugeFile = path.join(root, 'huge.txt')
    await writeFile(hugeFile, 'x'.repeat(SCHEDULE_MAX_PROMPT_CHARS + 10), 'utf8')
    await expect(files.read(hugeFile)).rejects.toThrow(UI_TEXT.scheduleV2.runtime.invalidResponse)

    await files.remove(targetFile)
    expect(await files.read(targetFile)).toBeUndefined()

    // waitForScheduleWake: absent dir returns immediately
    const dataDir = path.join(root, 'data')
    await waitForScheduleWake(dataDir, {
      now: () => 1000,
      pause: () => Promise.resolve(),
      identity: () => Promise.resolve(undefined),
    })

    // Stale lock cleaned up; .tmp ignored; active lock fails when shouldWait=false; bad name fails
    const wakeDir = path.join(dataDir, 'background-wakes')
    await mkdir(wakeDir, { recursive: true })
    await writeFile(path.join(wakeDir, '10-abc.json.tmp1.tmp'), 'ignored', 'utf8')
    await writeFile(
      path.join(wakeDir, 'stale-1.json'),
      JSON.stringify({ pid: 999, startIdentity: 'old-start' }),
      'utf8',
    )
    await waitForScheduleWake(dataDir, {
      now: () => 1000,
      pause: () => Promise.resolve(),
      identity: () => Promise.resolve('different-start'),
    })
    expect(await files.read(path.join(wakeDir, 'stale-1.json'))).toBeUndefined()

    await writeFile(
      path.join(wakeDir, 'active-1.json'),
      JSON.stringify({ pid: 42, startIdentity: 'live-start' }),
      'utf8',
    )
    await expect(
      waitForScheduleWake(
        dataDir,
        {
          now: () => 1000,
          pause: () => Promise.resolve(),
          identity: () => Promise.resolve('live-start'),
        },
        false,
      ),
    ).rejects.toThrow(UI_TEXT.scheduleV2.runtime.backgroundRearmUnavailable)
    await files.remove(path.join(wakeDir, 'active-1.json'))

    await writeFile(path.join(wakeDir, 'weird file!.txt'), 'bad', 'utf8')
    await expect(
      waitForScheduleWake(dataDir, {
        now: () => 1000,
        pause: () => Promise.resolve(),
        identity: () => Promise.resolve(undefined),
      }),
    ).rejects.toThrow(UI_TEXT.scheduleV2.runtime.invalidResponse)
    await files.remove(path.join(wakeDir, 'weird file!.txt'))

    // beginScheduleWake writes lock file and returned launcher spawns real node child & unrefs
    let launchCount = 0
    const finishWake = await beginScheduleWake(dataDir, process.execPath, targetFile, {
      identity: () => Promise.resolve('boot-id-1'),
      trustedPath: (file) => Promise.resolve(file),
      write: (file, text) => files.write(file, text),
      launch: () => {
        launchCount += 1
        return spawn(process.execPath, ['-e', ''], { stdio: 'ignore', windowsHide: true })
      },
    })
    await finishWake()
    expect(launchCount).toBe(1)
  })

  it('enforces trustedBackgroundPath, backgroundProcessRunner, and verifyScheduleWake guards', async () => {
    const root = await roots.fresh('bg-verify-')

    // Missing verifier on linux refuses; refusing verifier refuses; search-directory guards
    await expect(trustedBackgroundPath('/tmp/app', 'linux', 1000)).rejects.toThrow()
    await expect(trustedBackgroundPath(root, 'linux', 1000, refuseAllVerifier())).rejects.toThrow()
    await expect(
      trustedBackgroundPath('relative/path', 'linux', 1000, allowAllVerifier(), 'search-directory'),
    ).rejects.toThrow()
    await expect(
      trustedBackgroundPath(root, 'darwin', 1000, allowAllVerifier(), 'search-directory'),
    ).rejects.toThrow()
    expect(await trustedBackgroundPath(root, 'linux', 1000, allowAllVerifier())).toBe(root)

    // backgroundProcessRunner fails closed when SYSTEMROOT is missing or admission is unbound
    const runEmptyEnv = backgroundProcessRunner({})
    await expect(runEmptyEnv('schtasks.exe', ['/Query'])).rejects.toThrow(
      UI_TEXT.scheduleV2.runtime.unavailable,
    )
    const run = backgroundProcessRunner(process.env)
    await expect(run(process.execPath, ['-e', 'process.stdout.write("hello")'])).rejects.toThrow(
      UI_TEXT.scheduleV2.runtime.unavailable,
    )

    // verifyScheduleWake: without registrationId, root uid, mismatched registrationId, valid darwin plist
    expect(
      await verifyScheduleWake('/usr/bin/node', '/opt/agent.js', {
        platform: 'darwin',
        uid: 501,
        effectiveUid: 501,
        trustedPath: (file) => Promise.resolve(file),
      }),
    ).toEqual({ scheduledPrompts: false })

    await expect(
      verifyScheduleWake('/usr/bin/node', '/opt/agent.js', {
        platform: 'linux',
        uid: 0,
        effectiveUid: 0,
        trustedPath: (file) => Promise.resolve(file),
      }),
    ).rejects.toThrow(UI_TEXT.scheduleV2.runtime.invalidRequest)

    const homeDir = '/Users/tester'
    const dataDir = '/Users/tester/Library/Application Support/muse'
    const regId = backgroundRegistrationId(homeDir)

    await expect(
      verifyScheduleWake(
        '/usr/bin/node',
        '/opt/agent.js',
        {
          platform: 'darwin',
          uid: 501,
          effectiveUid: 501,
          homeDir,
          dataDir,
          trustedPath: (file) => Promise.resolve(file),
        },
        'wrong-id',
      ),
    ).rejects.toThrow(UI_TEXT.scheduleV2.runtime.invalidRequest)

    const defPaths = backgroundDefinitionPaths('darwin', homeDir, dataDir)
    const plistPath = defPaths[0]!
    const plistText = '<plist><dict><key>Label</key><string>test</string></dict></plist>'
    const plistHash = createHash('sha256').update(plistText).digest('hex')
    const plistBytes = Buffer.from(plistText)
    const definitionHash = createHash('sha256')
      .update(`${String(Buffer.byteLength(plistPath))}:${plistPath}${String(plistBytes.length)}:`)
      .update(plistBytes)
      .digest('hex')
    const recordPath = backgroundRecordPath('darwin', dataDir)
    const recordJson = JSON.stringify({
      moneyVersion: 2,
      id: regId,
      nextWakeAtMs: Date.parse('2026-12-10T00:00:00.000Z'),
      executable: '/usr/bin/node',
      agentFile: '/opt/agent.js',
      files: [{ path: plistPath, sha256: plistHash }],
      definitionSha256: definitionHash,
      scheduledPrompts: true,
      maxBudgetUsd: '2.5',
    })

    const auth = await verifyScheduleWake(
      '/usr/bin/node',
      '/opt/agent.js',
      {
        platform: 'darwin',
        uid: 501,
        effectiveUid: 501,
        homeDir,
        dataDir,
        trustedPath: (file) => Promise.resolve(file),
        read: (file) => {
          if (file === recordPath) return Promise.resolve(recordJson)
          if (file === plistPath) return Promise.resolve(plistText)
          return Promise.resolve(undefined)
        },
        hash: (file) => Promise.resolve(file === plistPath ? plistHash : undefined),
        run: () => Promise.resolve({ exitCode: 0, stdout: '', stderr: '' }),
      },
      regId,
    )
    expect(auth).toEqual({ scheduledPrompts: true, maxBudgetUsd: '2.5' })
  })
})
