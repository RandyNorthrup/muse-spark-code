// Real-code workflow coverage for src/core/resources/process.ts and
// src/core/resources/admission.ts spawning real Node child processes across
// handoff, bootstrap, interactive, and contained profiles (zero mocks, zero fake timers).
import { once } from 'node:events'
import { realpathSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, describe, expect, it } from 'vitest'
import { noWorkspaceChildEnvironment } from '../../src/core/execGuard'
import { configureResources } from '../../src/core/resources/admission'
import { ResourceUnavailableError, type ResourceTempRoots } from '../../src/core/resources/launch'
import { spawnResourceProcess } from '../../src/core/resources/process'

function guardedEnv(extra?: Record<string, string>) {
  return noWorkspaceChildEnvironment(
    process.platform,
    extra === undefined ? process.env : { ...process.env, ...extra },
    realpathSync,
  )
}

const disposers: (() => void)[] = []
const createdTempDirs: string[] = []

function makeTempRoots(): ResourceTempRoots {
  return {
    create: async (owner: string) => {
      const safe = owner.replaceAll(/[^a-zA-Z0-9_-]/g, '_')
      const root = await mkdtemp(path.join(os.tmpdir(), `muse-resproc-${safe}-`))
      createdTempDirs.push(root)
      const profile = path.join(root, 'profile')
      const cache = path.join(root, 'cache')
      await mkdir(profile, { recursive: true })
      await mkdir(cache, { recursive: true })
      return {
        root,
        profile,
        cache,
        environment: { TMPDIR: root, TEMP: root, TMP: root },
        finish: async () => {
          await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
        },
      }
    },
  }
}

afterEach(async () => {
  while (disposers.length > 0) {
    disposers.pop()?.()
  }
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  }
})

describe('spawnResourceProcess real child process profiles and admission guards', () => {
  it('runs bootstrap piped processes with credential stripping, stdout capture, and emergency stop', async () => {
    disposers.push(
      configureResources({
        inspect: () => ({}),
        onError: () => undefined,
        tempRoots: makeTempRoots(),
      }),
    )

    // 1. Bootstrap prints credential-stripped env and exits 0
    const booted = await spawnResourceProcess(
      'bootstrap',
      process.execPath,
      ['-e', 'process.stdout.write(process.env.OPENAI_API_KEY ?? "stripped")'],
      {
        env: guardedEnv({ OPENAI_API_KEY: 'sk-must-not-reach-bootstrap' }),
      },
    )
    const chunks: Buffer[] = []
    booted.child.stdout.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })
    const [exitCode] = await once(booted.child, 'close')
    expect(exitCode).toBe(0)
    expect(Buffer.concat(chunks).toString('utf8')).toBe('stripped')
    expect(await booted.pid()).toBeTypeOf('number')
    expect(await booted.outcome()).toBeUndefined()

    // 2. Long-running bootstrap process terminated via stop()
    const sleeper = await spawnResourceProcess(
      'bootstrap',
      process.execPath,
      ['-e', 'setInterval(() => {}, 10000)'],
      { env: guardedEnv() },
    )
    const closed = once(sleeper.child, 'close')
    await sleeper.stop()
    await closed
  })

  it('runs handoff processes for exit-0, non-zero exit, deadline detach, spawn detach, and cancel', async () => {
    disposers.push(
      configureResources({
        inspect: () => ({}),
        onError: () => undefined,
        tempRoots: makeTempRoots(),
      }),
    )

    // 1. Clean exit-0 handoff resolves handedOff
    const okHandoff = await spawnResourceProcess(
      'handoff',
      process.execPath,
      ['-e', 'process.exit(0)'],
      { env: guardedEnv(), handoffTimeoutMs: 5000 },
    )
    await expect(okHandoff.handedOff).resolves.toBeUndefined()
    expect(await okHandoff.pid()).toBeTypeOf('number')

    // 2. Non-zero exit rejects handedOff
    const badHandoff = await spawnResourceProcess(
      'handoff',
      process.execPath,
      ['-e', 'process.exit(2)'],
      { env: guardedEnv(), handoffTimeoutMs: 5000 },
    )
    await expect(badHandoff.handedOff).rejects.toThrow('Governed handoff failed')

    // 3. Running past handoffTimeoutMs detaches cleanly as launched (stop afterwards to avoid orphan)
    const detached = await spawnResourceProcess(
      'handoff',
      process.execPath,
      ['-e', 'setTimeout(() => {}, 5000)'],
      { env: guardedEnv(), handoffTimeoutMs: 120 },
    )
    await expect(detached.handedOff).resolves.toBeUndefined()
    const detachedClosed = once(detached.child, 'close')
    await detached.stop()
    await detachedClosed

    // 4. handoffUntil: 'spawn' resolves at spawn and can be stopped cleanly
    const atSpawn = await spawnResourceProcess(
      'handoff',
      process.execPath,
      ['-e', 'setTimeout(() => {}, 5000)'],
      { env: guardedEnv(), handoffUntil: 'spawn', handoffTimeoutMs: 5000 },
    )
    await expect(atSpawn.handedOff).resolves.toBeUndefined()
    const atSpawnClosed = once(atSpawn.child, 'close')
    await atSpawn.stop()
    await atSpawnClosed

    // 5. Caller cancel aborts handoff and stops the root process
    const controller = new AbortController()
    const cancelled = await spawnResourceProcess(
      'handoff',
      process.execPath,
      ['-e', 'setTimeout(() => {}, 5000)'],
      { env: guardedEnv(), signal: controller.signal, handoffTimeoutMs: 5000 },
    )
    const cancelledClosed = once(cancelled.child, 'close')
    controller.abort(new Error('user stopped'))
    await expect(cancelled.handedOff).rejects.toThrow('user stopped')
    await cancelledClosed
  })

  it('runs interactive profile and enforces beforeSpawn / aborted / launchUnavailable guards', async () => {
    disposers.push(
      configureResources({
        inspect: () => ({}),
        onError: () => undefined,
        tempRoots: makeTempRoots(),
      }),
    )

    // 1. Interactive profile spawns and exits cleanly
    const interactive = await spawnResourceProcess(
      'interactive',
      process.execPath,
      ['-e', 'process.exit(0)'],
      { env: guardedEnv() },
    )
    const [code] = await once(interactive.child, 'exit')
    expect(code).toBe(0)
    expect(await interactive.pid()).toBeTypeOf('number')

    // 2. beforeSpawn refusal stops spawn before child starts
    await expect(
      spawnResourceProcess('bootstrap', process.execPath, ['-e', 'process.exit(0)'], {
        env: guardedEnv(),
        beforeSpawn: () => {
          throw new Error('refused by beforeSpawn')
        },
      }),
    ).rejects.toThrow('refused by beforeSpawn')

    // 3. Pre-aborted signal fails before spawning
    const aborted = new AbortController()
    aborted.abort(new Error('already cancelled'))
    await expect(
      spawnResourceProcess('bootstrap', process.execPath, ['-e', 'process.exit(0)'], {
        env: guardedEnv(),
        signal: aborted.signal,
      }),
    ).rejects.toThrow('already cancelled')

    // 4. On Windows without windowsJob configured, contained profile fails closed with launchUnavailable
    if (process.platform === 'win32') {
      await expect(
        spawnResourceProcess('contained', process.execPath, ['-e', 'process.exit(0)'], {
          env: guardedEnv(),
        }),
      ).rejects.toBeInstanceOf(ResourceUnavailableError)
    }
  })
})
