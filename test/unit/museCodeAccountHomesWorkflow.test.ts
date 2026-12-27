import { realpathSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  MuseCodeAccountHomes,
  recoverMuseCodeAccount,
  type MuseCodeHomeCapture,
} from '../../src/core/backends/musecode/accountHomes'
import { NO_WORKSPACE } from '../../src/core/executables'
import { ACCOUNT_DEFAULT_ID, UI_TEXT } from '../../src/shared/constants'
import type { SubscriptionUsage } from '../../src/shared/usage'
import { usdInputSchema } from '../../src/shared/usdSchema'

const NOW_MS = Date.parse('2026-12-09T12:00:00.000Z')
const STORAGE_ROOT = process.platform === 'win32' ? 'C:\\MuseStorage' : '/var/lib/muse-storage'

function currentCapturePlatform(): MuseCodeHomeCapture['platform'] {
  switch (process.platform) {
    case 'win32':
    case 'darwin':
    case 'linux':
    case 'android': {
      return process.platform
    }
    default: {
      return 'linux'
    }
  }
}

function validCapture(overrides: Partial<MuseCodeHomeCapture> = {}): MuseCodeHomeCapture {
  return {
    reference: 'capture-2026-12-09',
    cliVersion: '1.4.0',
    platform: currentCapturePlatform(),
    nonSecretConfiguration: ['settings', 'skills'],
    ...overrides,
  }
}

function sampleUsage(overrides: Partial<SubscriptionUsage> = {}): SubscriptionUsage {
  return {
    observedAtMs: NOW_MS - 10_000,
    tier: 'pro',
    window: {
      usedPercent: 42,
      resetsAtMs: NOW_MS + 3_600_000,
      windowDurationMins: 300,
    },
    weekly: {
      usedPercent: 18,
      resetsAtMs: NOW_MS + 86_400_000,
    },
    ...overrides,
  }
}

describe('MuseCodeAccountHomes and recoverMuseCodeAccount workflow', () => {
  it('prepares default and isolated homes, enforces capture/account guards, launches login, tracks usage limits, and invalidates cleanly', async () => {
    const accounts = new Set<string>([ACCOUNT_DEFAULT_ID, 'work-1'])
    let currentCapture: unknown = validCapture()
    let currentVersion: string | undefined = '1.4.0'
    const ensuredDirs: string[] = []
    const copiedConfigs: { account: string; configHome: string; selection: readonly string[] }[] =
      []
    const openedTerminals: {
      command: string
      args: readonly string[]
      strictEnv: true
      env: NodeJS.ProcessEnv
    }[] = []

    const homes = new MuseCodeAccountHomes({
      provider: 'meta',
      platform: process.platform,
      storageRoot: STORAGE_ROOT,
      cliVersion: () => currentVersion,
      capture: () => currentCapture,
      hasAccount: (account) => accounts.has(account),
      now: () => NOW_MS,
      ensureOwnerOnlyDirectory: (dir) => {
        ensuredDirs.push(dir)
        return Promise.resolve()
      },
      copyNonSecretConfiguration: (req) => {
        copiedConfigs.push(req)
        return Promise.resolve()
      },
      openLoginTerminal: (req) => {
        req.assertCurrent()
        openedTerminals.push({
          command: req.command,
          args: req.args,
          strictEnv: req.strictEnv,
          env: req.env,
        })
        return Promise.resolve()
      },
    })

    // Default account preserves existing CLI home (configHome === undefined)
    const defaultHome = await homes.prepare(ACCOUNT_DEFAULT_ID)
    expect(defaultHome.configHome).toBeUndefined()
    expect(ensuredDirs).toHaveLength(0)

    // Default account rejects non-empty non-secret copy selection
    await expect(homes.prepare(ACCOUNT_DEFAULT_ID, ['settings'])).rejects.toThrow(
      UI_TEXT.accounts.invalidAccount,
    )

    // Isolated account prepares owner-only directory and copies capture-verified selection
    const workHome = await homes.prepare('work-1', ['settings', 'skills'])
    expect(workHome.configHome).toBe(
      path.join(STORAGE_ROOT, 'muse-code-accounts', 'meta', 'work-1'),
    )
    expect(ensuredDirs).toEqual([workHome.configHome])
    expect(copiedConfigs).toEqual([
      {
        account: 'work-1',
        configHome: workHome.configHome ?? '',
        selection: ['settings', 'skills'],
      },
    ])

    // Unverified configuration item is refused
    await expect(homes.prepare('work-1', ['memory'])).rejects.toThrow(
      UI_TEXT.accounts.museCodeUnavailable,
    )

    // Login opens direct terminal with strictEnv and isolated environment
    const sampleLaunch = {
      command: 'muse',
      args: ['serve'],
      serveArgs: ['serve'],
      installDir: STORAGE_ROOT,
      cliPath: 'muse',
    }
    const childEnvInput = {
      platform: process.platform,
      baseEnv: { PATH: '/usr/bin', META_API_KEY: 'should-not-leak-if-filtered' },
      extraVariables: [],
      systemRoot: process.env['SystemRoot'],
      programFiles: process.env['ProgramFiles'],
      scope: { noWorkspace: NO_WORKSPACE, realpath: realpathSync },
    }
    await homes.login(workHome, sampleLaunch, childEnvInput)
    expect(openedTerminals).toHaveLength(1)
    expect(openedTerminals[0]?.command).toBe('muse')
    expect(openedTerminals[0]?.args).toEqual(['login'])
    expect(openedTerminals[0]?.env['META_API_KEY']).toBeUndefined()

    // Foreign home object or wrong platform is refused
    await expect(homes.login({ ...workHome }, sampleLaunch, childEnvInput)).rejects.toThrow(
      UI_TEXT.accounts.invalidAccount,
    )

    // Before usage observation, subscription is undefined and read returns empty snapshot
    expect(homes.subscription('work-1')).toBeUndefined()
    expect(homes.read('meta', 'work-1')).toEqual({})
    expect(() => homes.read('other-provider', 'work-1')).toThrow(UI_TEXT.accounts.invalidAccount)

    // Observe normal usage, ignore older observation, reject future timestamp
    workHome.observeUsage(sampleUsage())
    workHome.observeUsage(
      sampleUsage({
        observedAtMs: NOW_MS - 20_000,
        window: { usedPercent: 99, resetsAtMs: NOW_MS + 1000, windowDurationMins: 300 },
      }),
    )
    expect(homes.subscription('work-1')?.window.usedPercent).toBe(42)

    expect(() => {
      workHome.observeUsage(sampleUsage({ observedAtMs: NOW_MS + 5000 }))
    }).toThrow(UI_TEXT.sessionBudgetStoreUnavailable)

    // Saturated usage preserves raw percentage (>100) in subscription() while clamping and flagging blocked in read()
    const windowReset = NOW_MS + 1_800_000
    const weeklyReset = NOW_MS + 172_800_000
    workHome.observeUsage(
      sampleUsage({
        observedAtMs: NOW_MS - 1000,
        window: { usedPercent: 112, resetsAtMs: windowReset, windowDurationMins: 300 },
        weekly: { usedPercent: 105, resetsAtMs: weeklyReset },
      }),
    )
    expect(homes.subscription('work-1')?.window.usedPercent).toBe(112)
    const snapshot = homes.read('meta', 'work-1')
    expect(snapshot.planWindows?.['window']?.usedPercent).toBe(100)
    expect(snapshot.planWindows?.['window']?.windowDurationMins).toBe(300)
    expect(snapshot.planWindows?.['weekly']?.usedPercent).toBe(100)
    expect(snapshot.blocked).toEqual({
      reason: 'usageLimit',
      resetAt: new Date(weeklyReset).toISOString(),
    })

    // Invalidate aborts signal, clears usage, and breaks stale home callbacks
    homes.invalidate('work-1')
    expect(workHome.signal.aborted).toBe(true)
    expect(homes.subscription('work-1')).toBeUndefined()
    expect(() => {
      workHome.assertCurrent()
    }).toThrow(UI_TEXT.accounts.invalidAccount)

    // CLI version mismatch or invalid capture refuses prepare/read
    currentVersion = '9.9.9'
    await expect(homes.prepare('work-1')).rejects.toThrow(UI_TEXT.accounts.museCodeUnavailable)
    currentVersion = '1.4.0'
    currentCapture = { invalid: true }
    expect(() => homes.read('meta', 'work-1')).toThrow(UI_TEXT.accounts.museCodeUnavailable)
  })

  it('routes recoverMuseCodeAccount choices through upgrade, wait, cancel, denied payAsYouGo, and admitted payAsYouGo', async () => {
    let upgrades = 0
    const upgrade = () => {
      upgrades += 1
      return Promise.resolve()
    }

    expect(
      await recoverMuseCodeAccount({
        offer: () => Promise.resolve('upgrade'),
        upgrade,
      }),
    ).toBe('upgrade')
    expect(upgrades).toBe(1)

    expect(
      await recoverMuseCodeAccount({
        offer: () => Promise.resolve('wait'),
        upgrade,
      }),
    ).toBe('wait')

    // payAsYouGo without binding refuses explicitly
    await expect(
      recoverMuseCodeAccount({
        offer: () => Promise.resolve('payAsYouGo'),
        upgrade,
      }),
    ).rejects.toThrow(UI_TEXT.accounts.invalidAccount)

    const binding = {
      provider: 'meta',
      account: 'api-1',
      price: '$0.01 / 1k',
      dailyBudgetUsd: usdInputSchema.parse('5.00'),
    }

    const runPayAsYouGo = async (isAllowed: boolean) => {
      const trace: string[] = []
      const choice = await recoverMuseCodeAccount({
        offer: (q) => {
          expect(q.hasPayAsYouGo).toBe(true)
          expect(q.detail).toBe(UI_TEXT.accounts.museCodeRecovery)
          return Promise.resolve('payAsYouGo')
        },
        upgrade,
        payAsYouGo: {
          binding,
          assertCurrent: () => {
            trace.push('assert')
          },
          allows: () => {
            trace.push('allows')
            return Promise.resolve(isAllowed)
          },
          admit: async (start) => {
            trace.push('admit')
            await start()
          },
          start: () => {
            trace.push('start')
            return Promise.resolve()
          },
        },
      })
      return { choice, trace }
    }

    // Denied consent returns 'cancel' without calling admit or start
    expect(await runPayAsYouGo(false)).toEqual({ choice: 'cancel', trace: ['assert', 'allows'] })

    // Allowed consent rechecks currency before allows, before admit, and inside start
    expect(await runPayAsYouGo(true)).toEqual({
      choice: 'payAsYouGo',
      trace: ['assert', 'allows', 'assert', 'admit', 'assert', 'start'],
    })
  })
})
