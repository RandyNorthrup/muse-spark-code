import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Buffer } from 'node:buffer'
import { execFileSync, fork, spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import {
  link,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import * as z from 'zod/mini'
import { setTimeout as delay } from 'node:timers/promises'
import { vaultBrokerLockSchema } from '../../../src/shared/vaultProtocol'
import {
  VAULT_CLAIM_PENDING_SUFFIX,
  isVaultClaimPublishing,
  isVaultFileMissing,
  readVaultFile,
  vaultExclusiveFile,
  vaultPrivateDirectory,
} from '../../../src/core/vault/broker/files'
import {
  DICTATION_HELPER_DIR,
  UI_TEXT,
  darwinDictationHelperSegments,
} from '../../../src/shared/constants'
import { buildBrokerChildren } from '../helpers/vault/sessionBrokerBuild'
import { vaultPeerExecutable } from '../../../src/runtime/vault/posixNative'
import { stopFixtureChild } from '../helpers/vault/fixtureChildren'
import { hasBrokerSocketFit } from '../helpers/vault/socketFit'

const fixture = { root: '' }
const children = new Set<ChildProcess>()
const brokers = new Set<number>()
const hasSocketFit = hasBrokerSocketFit()
beforeAll(async () => {
  if (!hasSocketFit || process.platform === 'win32') return
  // Canonical spelling: macOS spells its temporary root through /var or
  // /tmp, both symlinks, and the store refuses symlink-spelled ancestors, so
  // the generated root resolves to its real path first (same directory).
  fixture.root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'vs-')))
  await buildBrokerChildren(fixture.root, [
    ['sessionClientChild', 'client.cjs'],
    ['sessionBrokerChild', 'vaultBroker.js'],
  ])
  // One-time OS costs belong in hooks, never in a case: the first exec of
  // each fresh helper binary pays macOS trust evaluation, and the registry
  // save behind every governed launch execs the created helper. Warm both
  // once here so no case races that cost against the test timeout.
  execFileSync(vaultPeerExecutable(fixture.root), ['identity', String(process.pid)], {
    stdio: 'ignore',
  })
  if (process.platform === 'darwin')
    execFileSync(
      path.join(fixture.root, DICTATION_HELPER_DIR, ...darwinDictationHelperSegments(process.arch)),
      ['proc-identity', String(process.pid)],
      {
        stdio: 'ignore',
      },
    )
})
afterAll(async () => {
  for (const child of children) {
    child.kill('SIGKILL')
    if (child.exitCode === null && child.signalCode === null) await once(child, 'exit')
  }
  for (const pid of brokers) {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      /* Exited. */
    }
  }
  if (!fixture.root) {
    return
  }

  await delay(200)
  await rm(fixture.root, { recursive: true, force: true })
})
function client(data: string, id: string) {
  const runtimeDir = process.env['XDG_RUNTIME_DIR']
  const tempDir = process.env['TMPDIR']
  const child = fork(
    path.join(fixture.root, 'dist', 'client.cjs'),
    [data, fixture.root, id.repeat(32)],
    {
      // The product forwards the session runtime directory and the
      // temporary root to the broker (posixClientPlatform); the fixture
      // passes the worker's own through, so the broker resolves its socket
      // base the way an installed session does instead of falling back to
      // the fixture root. Without TMPDIR, macOS's broker fell back to the
      // fixture HOME, whose socket path is too long under /var/folders.
      env: {
        HOME: fixture.root,
        ...(runtimeDir !== undefined && { XDG_RUNTIME_DIR: runtimeDir }),
        ...(tempDir !== undefined && { TMPDIR: tempDir }),
      },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    },
  )
  children.add(child)
  return Promise.resolve(child)
}
async function ready(child: ChildProcess): Promise<{ pid: number; directory: string }> {
  const messages: unknown = await once(child, 'message')
  const [message] = z
    .tuple([z.strictObject({ pid: z.number(), directory: z.string() }), z.unknown()])
    .parse(messages)
  brokers.add(message.pid)
  return message
}
async function close(child: ChildProcess) {
  const exited = once(child, 'exit')
  child.send('close')
  await exited
  children.delete(child)
}
async function status(child: ChildProcess) {
  const reply = once(child, 'message')
  child.send('status')
  const messages = await reply
  expect(messages[0]).toMatchObject({ kind: 'status' })
}
async function epochOf(runDirectory: string): Promise<number> {
  try {
    const record = z
      .strictObject({ v: z.literal(1), epoch: z.number() })
      .parse(JSON.parse(await readFile(path.join(runDirectory, 'lock-epoch.v1'), 'utf8')))
    return record.epoch
  } catch (error: unknown) {
    // No lock has bumped the epoch yet in this run folder.
    if (isVaultFileMissing(error)) return 0
    throw error
  }
}
async function cleaned(directory: string) {
  // Shutdown locks exactly once: the close-time lock advances the epoch and
  // the dispose that follows keeps it, so the record below moves by one.
  const before = await epochOf(path.dirname(directory))
  const lock = vaultBrokerLockSchema.parse(
    JSON.parse(await readFile(path.join(directory, 'broker.lock'), 'utf8')),
  )
  process.kill(lock.processId, 'SIGTERM')
  for (let count = 0; count < 100; count++) {
    const files = await readdir(directory)
    if (files.toSorted((a, b) => a.localeCompare(b)).join(',') === 'launch.lock,startup.lock') break
    await delay(10)
  }
  const files = await readdir(directory)
  expect(files.toSorted((a, b) => a.localeCompare(b))).toEqual(['launch.lock', 'startup.lock'])
  expect(await epochOf(path.dirname(directory))).toBe(before + 1)
  expect(await readdir(path.join(path.dirname(directory), 'hosts'))).toEqual([])
  for (const file of ['launch.lock', 'startup.lock']) {
    const sample = await stat(path.join(directory, file))
    expect(sample.mode & 0o777).toBe(0o600)
  }
}
describe.skipIf(!hasSocketFit || process.platform === 'win32')('session-owned POSIX broker', () => {
  it('survives orderly launcher resource shutdown and locks only after its last client leaves', async () => {
    const data = path.join(fixture.root, 'lifetime')
    const a = await client(data, 'a')
    const location = await ready(a)
    const b = await client(data, 'b')
    const other = await ready(b)
    expect(other.pid).toBe(location.pid)
    await close(a)
    await status(b)
    await close(b)
    await cleaned(location.directory)
  })
  it('connects simultaneous real clients to one broker through the kernel launch lock', async () => {
    const data = path.join(fixture.root, 'race')
    const clients = await Promise.all(['a', 'b', 'c', 'd'].map((id) => client(data, id)))
    const locations = await Promise.all(clients.map((child) => ready(child)))
    expect(new Set(locations.map((location) => location.pid)).size).toBe(1)
    // Each status is its own client's roundtrip; order between clients is not asserted.
    await Promise.all(clients.map((child) => status(child)))
    await Promise.all(clients.map((child) => close(child)))
    const location = locations[0]
    if (!location) throw new Error('missing generated location')
    await cleaned(location.directory)
  })
  it('survives its launcher dying between spawn and readiness', async () => {
    await writeFile(path.join(fixture.root, 'gate'), 'wait')
    const data = path.join(fixture.root, 'early-death')
    const a = await client(data, 'a')
    for (let count = 0; count < 100; count++) {
      try {
        brokers.add(Number(await readFile(path.join(fixture.root, 'spawned'), 'utf8')))
        break
      } catch {
        await delay(10)
      }
    }
    const exited = once(a, 'exit')
    a.kill('SIGKILL')
    await exited
    children.delete(a)
    await writeFile(path.join(fixture.root, 'gate'), 'go')
    const b = await client(data, 'b')
    const location = await ready(b)
    expect(location.pid).toBe(Number(await readFile(path.join(fixture.root, 'spawned'), 'utf8')))
    await status(b)
    expect(await readdir(path.join(path.dirname(location.directory), 'hosts'))).toEqual([
      'b'.repeat(32),
    ])
    await close(b)
    await cleaned(location.directory)
    await rm(path.join(fixture.root, 'gate'))
  })
  it('keeps readiness and diagnostics harmless when actual reading pipes close', async () => {
    const dataDir = path.join(fixture.root, 'closed-pipes', 'vault')
    const child = spawn(
      process.execPath,
      [
        path.join(fixture.root, 'dist', 'vaultBroker.js'),
        JSON.stringify({
          dataDir,
          runDirectory: path.join(dataDir, 'run'),
          installRoot: fixture.root,
          userSession: 'test',
        }),
      ],
      // The broker names its machine identity from the environment, like the
      // crash children: without one it cannot start and is refused fail-closed.
      { env: globalThis.process.env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] },
    )
    children.add(child)
    if (child.pid !== undefined) brokers.add(child.pid)
    if (child.stdout === null || child.stderr === null)
      throw new Error('missing fixture diagnostic pipes')
    child.stdout.destroy()
    child.stderr.destroy()
    const ready = await once(child, 'message')
    expect(ready[0]).toEqual({ ready: true })
    await stopFixtureChild(children, child)
    const directories = await readdir(path.join(dataDir, 'run'))
    const broker = directories.find((name) => name.startsWith('broker-'))
    if (!broker) throw new Error('missing generated broker directory')
    expect(await readdir(path.join(dataDir, 'run', broker))).toEqual(['startup.lock'])
  })
})

async function captureReadError(filePath: string): Promise<unknown> {
  try {
    await readVaultFile(filePath)
    return undefined
  } catch (error: unknown) {
    return error
  }
}

describe.skipIf(process.platform === 'win32')(
  'POSIX exclusive claim nlink publication race',
  () => {
    it('classifies an in-flight .pending hardlink as retryable publishing while refusing unrelated hardlinks', async () => {
      const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'vs-nlink-')))
      try {
        const privateDir = path.join(dir, 'run')
        await vaultPrivateDirectory(privateDir)
        const lockPath = path.join(privateDir, 'broker.lock')
        const pendingPath = `${lockPath}${VAULT_CLAIM_PENDING_SUFFIX}`
        const payload = Buffer.from('{"v":1}', 'utf8')
        await writeFile(pendingPath, payload, { mode: 0o600 })
        await link(pendingPath, lockPath)

        const publishingError = await captureReadError(lockPath)
        expect(isVaultClaimPublishing(publishingError)).toBe(true)
        expect(publishingError).toBeInstanceOf(Error)
        if (publishingError instanceof Error)
          expect(publishingError.message).toBe(UI_TEXT.vault.noAccess)

        await unlink(pendingPath)
        expect(await readVaultFile(lockPath)).toEqual(payload)

        const unrelatedAlias = `${lockPath}.alias`
        await link(lockPath, unrelatedAlias)
        const aliasError = await captureReadError(lockPath)
        expect(isVaultClaimPublishing(aliasError)).toBe(false)
        expect(aliasError).toBeInstanceOf(Error)
        if (aliasError instanceof Error) expect(aliasError.message).toBe(UI_TEXT.vault.noAccess)

        await unlink(unrelatedAlias)
        await unlink(lockPath)

        const release = await vaultExclusiveFile(lockPath, payload)
        try {
          expect(await readVaultFile(lockPath)).toEqual(payload)
        } finally {
          await release()
        }
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    })
  },
)
