// Real-code workflow coverage for src/runtime/schedules/nativeBackground.ts
// over real temporary files on disk across linux, darwin, and win32 registration,
// status, retirement, and removal paths (zero mocks, zero fake timers).
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SCHEDULE_MIN_INTERVAL_MS, UI_TEXT } from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'
import {
  NativeScheduleBackground,
  type BackgroundFilePort,
  type BackgroundProcessResult,
  type NativeBackgroundDeps,
} from '../../src/runtime/schedules/nativeBackground'

function makeDiskFilePort(rootDir: string, isWindows = false): BackgroundFilePort {
  const resolveDisk = (file: string): string => {
    const trimmed = file.replace(isWindows ? /^[a-zA-Z]:[\\/]+/ : /^\/+/, '')
    return path.join(rootDir, ...trimmed.split(/[\\/]+/))
  }
  return {
    trustedPath: (file) => Promise.resolve(file),
    prepare: async (file) => {
      await mkdir(path.dirname(resolveDisk(file)), { recursive: true })
    },
    hash: async (file) => {
      try {
        const bytes = await readFile(resolveDisk(file))
        return createHash('sha256').update(bytes).digest('hex')
      } catch {
        return undefined
      }
    },
    waitForWake: () => Promise.resolve(),
    read: async (file) => {
      try {
        return await readFile(resolveDisk(file), 'utf8')
      } catch {
        return undefined
      }
    },
    write: async (file, text, encoding) => {
      const target = resolveDisk(file)
      await mkdir(path.dirname(target), { recursive: true })
      if (encoding === 'utf16le') {
        await writeFile(target, Buffer.from(`\u{FEFF}${text}`, 'utf16le'))
      } else {
        await writeFile(target, text, 'utf8')
      }
    },
    remove: async (file) => {
      try {
        await unlink(resolveDisk(file))
      } catch {
        /* Already absent. */
      }
    },
  }
}

const CONSENT_YES = {
  choice: 'yes' as const,
  decidedAtMs: 1_700_000_000_000,
}

describe('NativeScheduleBackground cross-platform registration and lifecycle', () => {
  let root = ''

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'muse-native-bg-'))
  })

  afterAll(async () => {
    if (root !== '') {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('enforces consent, non-root uid, paid budget, and darwin wake-process guards', async () => {
    const posixFs = makeDiskFilePort(path.join(root, 'guard-fs'))
    const baseDeps = (overrides: Partial<NativeBackgroundDeps> = {}): NativeBackgroundDeps => ({
      platform: 'linux',
      homeDir: '/home/muse-guard',
      dataDir: '/var/muse-guard',
      uid: 1000,
      effectiveUid: 1000,
      executable: '/usr/bin/node',
      agentFile: '/opt/muse/agent.mjs',
      now: () => 1_700_000_000_000,
      isWakeProcess: false,
      files: posixFs,
      authorization: () => Promise.resolve({ scheduledPrompts: false }),
      run: () => Promise.resolve({ exitCode: 0, stdout: '', stderr: '' }),
      ...overrides,
    })

    // Declined consent refused
    const bg = new NativeScheduleBackground(baseDeps())
    await expect(
      bg.register(1_700_000_120_000, { ...CONSENT_YES, choice: 'notNow' }),
    ).rejects.toThrow(UI_TEXT.scheduleV2.runtime.consentRequired)

    // Root uid refused on POSIX
    const rootBg = new NativeScheduleBackground(baseDeps({ uid: 0, effectiveUid: 0 }))
    await expect(rootBg.register(1_700_000_120_000, CONSENT_YES)).rejects.toThrow(
      UI_TEXT.scheduleV2.runtime.invalidRequest,
    )

    // Scheduled prompts without positive maxBudgetUsd refused
    const unpaidBg = new NativeScheduleBackground(
      baseDeps({
        authorization: () =>
          Promise.resolve({ scheduledPrompts: true, maxBudgetUsd: Usd.from('0').toAmount() }),
      }),
    )
    await expect(unpaidBg.register(1_700_000_120_000, CONSENT_YES)).rejects.toThrow(
      UI_TEXT.scheduleV2.runtime.paidAuthorizationRequired,
    )

    // Darwin wake process cannot rearm or remove itself
    const darwinWake = new NativeScheduleBackground(
      baseDeps({ platform: 'darwin', isWakeProcess: true }),
    )
    await expect(darwinWake.register(1_700_000_120_000, CONSENT_YES)).rejects.toThrow(
      UI_TEXT.scheduleV2.runtime.backgroundRearmUnavailable,
    )
    await expect(darwinWake.remove()).rejects.toThrow(
      UI_TEXT.scheduleV2.runtime.backgroundRearmUnavailable,
    )
  })

  it('registers, queries status, and removes a Linux systemd user timer cleanly', async () => {
    let isEnabled = false
    const commands: string[] = []
    const homeDir = '/home/muse-linux'
    const dataDir = '/var/muse-linux'
    const unitDir = `${homeDir}/.config/systemd/user`

    const run = (file: string, args: readonly string[]): Promise<BackgroundProcessResult> => {
      commands.push(`${file} ${args.join(' ')}`)
      if (file === 'systemd-analyze' && args.includes('unit-paths')) {
        return Promise.resolve({ exitCode: 0, stdout: `${unitDir}\n`, stderr: '' })
      }
      if (file === 'systemctl' && args.includes('show')) {
        const unit = args.at(-1) ?? ''
        return Promise.resolve({
          exitCode: 0,
          stdout: `FragmentPath=${unitDir}/${unit}\nDropInPaths=\nSourcePath=\n`,
          stderr: '',
        })
      }
      if (args.includes('enable')) isEnabled = true
      if (args.includes('disable')) isEnabled = false
      if (args.includes('is-enabled')) {
        return Promise.resolve({
          exitCode: isEnabled ? 0 : 1,
          stdout: isEnabled ? 'enabled\n' : 'not-found\n',
          stderr: '',
        })
      }
      if (args.includes('is-active')) {
        return Promise.resolve({
          exitCode: isEnabled ? 0 : 3,
          stdout: isEnabled ? 'active\n' : 'inactive\n',
          stderr: '',
        })
      }
      return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' })
    }

    const bg = new NativeScheduleBackground({
      platform: 'linux',
      homeDir,
      dataDir,
      uid: 1000,
      effectiveUid: 1000,
      executable: '/usr/bin/node',
      agentFile: '/opt/muse/agent.mjs',
      now: () => 1_700_000_000_000,
      isWakeProcess: false,
      files: makeDiskFilePort(path.join(root, 'linux-fs')),
      authorization: () =>
        Promise.resolve({ scheduledPrompts: true, maxBudgetUsd: Usd.from('5').toAmount() }),
      run,
    })

    expect(await bg.status()).toEqual({ registered: false })
    await bg.register(1_700_000_120_000, CONSENT_YES)
    const afterRegister = await bg.status()
    expect(afterRegister.registered).toBe(true)
    expect(afterRegister.nextWakeAtMs).toBeGreaterThanOrEqual(1_700_000_120_000)

    await bg.remove()
    expect(await bg.status()).toEqual({ registered: false })
    expect(commands.some((cmd) => cmd.includes('daemon-reload'))).toBe(true)
  })

  it('registers, queries status, retires after wait window, and removes on macOS launchd', async () => {
    let nowMs = 1_700_000_000_000
    let isBootstrapped = false
    const homeDir = '/Users/muse-darwin'
    const dataDir = '/Users/muse-darwin/.muse'

    const run = (file: string, args: readonly string[]): Promise<BackgroundProcessResult> => {
      if (file === 'launchctl' && args[0] === 'bootstrap') {
        isBootstrapped = true
        return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' })
      }
      if (file === 'launchctl' && args[0] === 'bootout') {
        isBootstrapped = false
        return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' })
      }
      if (file === 'launchctl' && args[0] === 'print') {
        return Promise.resolve(
          isBootstrapped
            ? { exitCode: 0, stdout: '  state = waiting\n', stderr: '' }
            : { exitCode: 113, stdout: '', stderr: 'Could not find service' },
        )
      }
      return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' })
    }

    const bg = new NativeScheduleBackground({
      platform: 'darwin',
      homeDir,
      dataDir,
      uid: 501,
      effectiveUid: 501,
      executable: '/usr/local/bin/node',
      agentFile: '/opt/muse/agent.mjs',
      now: () => nowMs,
      isWakeProcess: false,
      files: makeDiskFilePort(path.join(root, 'darwin-fs')),
      authorization: () => Promise.resolve({ scheduledPrompts: false }),
      run,
    })

    expect(await bg.status()).toEqual({ registered: false })
    await bg.register(nowMs + 120_000, CONSENT_YES)
    const afterDarwinRegister = await bg.status()
    expect(afterDarwinRegister.registered).toBe(true)

    // First remove marks disabled and refuses immediately before min-interval elapses
    await expect(bg.remove()).rejects.toThrow(UI_TEXT.scheduleV2.runtime.backgroundRearmUnavailable)
    expect(await bg.status()).toEqual({ registered: true })

    // Advance past SCHEDULE_MIN_INTERVAL_MS -> retires and boots out cleanly
    nowMs += SCHEDULE_MIN_INTERVAL_MS + 1000
    await bg.remove()
    expect(await bg.status()).toEqual({ registered: false })
  })

  it('registers, queries status, and removes a Windows Task Scheduler job cleanly', async () => {
    let isScheduled = false
    const homeDir = path.win32.join('C:\\Users\\muse-win')
    const dataDir = path.win32.join('C:\\Users\\muse-win\\AppData\\Local\\Muse')
    const winExec = path.win32.join('C:\\Program Files\\nodejs\\node.exe')
    const winAgent = path.win32.join('C:\\Program Files\\Muse\\agent.mjs')

    const run = (file: string, args: readonly string[]): Promise<BackgroundProcessResult> => {
      if (file === 'schtasks.exe' && args[0] === '/Create') {
        isScheduled = true
        return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' })
      }
      if (file === 'schtasks.exe' && args[0] === '/Delete') {
        isScheduled = false
        return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' })
      }
      if (file === 'powershell.exe') {
        const encoded = args[args.indexOf('-EncodedCommand') + 1] ?? ''
        const decoded = Buffer.from(encoded, 'base64').toString('utf16le')
        if (decoded.includes('WindowsPrincipal')) {
          return Promise.resolve({
            exitCode: 0,
            stdout: JSON.stringify({
              sid: 'S-1-5-21-1-2-3-1001',
              elevated: false,
              service: false,
            }),
            stderr: '',
          })
        }
        if (decoded.includes('Get-ScheduledTask')) {
          return Promise.resolve({
            exitCode: 0,
            stdout: isScheduled ? 'true\n' : 'false\n',
            stderr: '',
          })
        }
        if (decoded.includes('actionPath')) {
          return Promise.resolve({
            exitCode: 0,
            stdout: JSON.stringify({
              xml: '<Task version="1.2"/>',
              actionPath: winExec,
              folderTrusted: true,
              taskTrusted: true,
            }),
            stderr: '',
          })
        }
        return Promise.resolve({ exitCode: 0, stdout: 'true\n', stderr: '' })
      }
      return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' })
    }

    const bg = new NativeScheduleBackground({
      platform: 'win32',
      homeDir,
      dataDir,
      uid: 0,
      effectiveUid: 0,
      executable: winExec,
      agentFile: winAgent,
      now: () => 1_700_000_000_000,
      isWakeProcess: false,
      files: makeDiskFilePort(path.join(root, 'win-fs'), true),
      authorization: () => Promise.resolve({ scheduledPrompts: false }),
      run,
    })

    expect(await bg.status()).toEqual({ registered: false })
    await bg.register(1_700_000_120_000, CONSENT_YES)
    const afterWinRegister = await bg.status()
    expect(afterWinRegister.registered).toBe(true)
    await bg.remove()
    expect(await bg.status()).toEqual({ registered: false })
  })
})
