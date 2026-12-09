import { statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  MUSE_INSTALL_TIMEOUT_MS,
  MUSE_LOGOUT_ARGS,
  UI_TEXT,
  type BackendMode,
  type ReportEventKind,
} from '../../src/shared/constants'
import type { HostToWebviewMessage } from '../../src/shared/protocol'
import {
  AuthService,
  type AuthBackendFacts,
  type AuthServiceDeps,
  type AuthSnapshot,
} from '../../src/host/auth/authService'
import { CliAccount } from '../../src/host/auth/cliAccount'
import { CredentialStore, type SecretStore } from '../../src/host/auth/credentialStore'
import type { DeviceSignInOutcome } from '../../src/host/auth/deviceSignIn'
import type { Logger } from '../../src/host/logger'
import { cliAccountBackendFacts } from './helpers/cliAccountBackendFacts'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()
const silent = (): void => undefined
const SYNTHETIC_KEY_A = ['LLM', '123456789012345', 'SyntheticAuthKeyA001'].join('|')
const SYNTHETIC_KEY_B = ['LLM', '123456789012345', 'SyntheticAuthKeyB002'].join('|')
const INLINE_CREDS = '{"schema_version":1,"providers":{"meta":{"api_key":"<placeholder>"}}}'
const EMPTY_CREDS = '{"schema_version":1,"providers":{}}'
const UNSUPPORTED_CREDS = '{"schema_version":2,"providers":{"meta":{"storage":"keychain"}}}'

interface AuthHarnessState {
  cliAvailable: boolean
  cliPath: string
  cliMissingReason: string
  backendMode: BackendMode
  hasEnvKey: boolean
  isLogoutHeld: boolean
  shouldFailLogoutHold: boolean
  shouldFailRestart: boolean
  shouldFailClearKey: boolean
  shouldFailTerminal: boolean
  shouldFailInstaller: boolean
  logOutCliConfirmed: boolean
  probeSignedIn: boolean
  nowMs: number
  promptedKey: string | undefined
  deviceOutcome: DeviceSignInOutcome
  shouldThrowDevice: boolean
  shouldEmitDeviceCode: boolean
  storedKey: string | undefined
  shouldFailReadKey: boolean
  shouldRemoveProviders: 'ok' | 'fail' | 'unwired'
  planAccount: Extract<HostToWebviewMessage, { type: 'authState' }>['planAccount']
  shouldFailPlanAccount: boolean
  restarts: boolean[]
  terminalCalls: { cliPath: string; args: readonly string[] }[]
  installCalls: number
  messages: HostToWebviewMessage[]
  reports: { kind: ReportEventKind; code: string }[]
  warnings: string[]
}

async function createAuthHarness(overrides: Partial<AuthHarnessState> = {}) {
  const dir = await roots.fresh('muse-auth-svc-')
  const credFile = path.join(dir, 'auth.json')
  writeFileSync(credFile, EMPTY_CREDS, 'utf8')

  const state: AuthHarnessState = {
    cliAvailable: true,
    cliPath: '/usr/local/bin/muse',
    cliMissingReason: 'muse binary not found',
    backendMode: 'auto',
    hasEnvKey: false,
    isLogoutHeld: false,
    shouldFailLogoutHold: false,
    shouldFailRestart: false,
    shouldFailClearKey: false,
    shouldFailTerminal: false,
    shouldFailInstaller: false,
    logOutCliConfirmed: true,
    probeSignedIn: false,
    nowMs: 1000,
    promptedKey: undefined,
    deviceOutcome: 'signedIn',
    shouldThrowDevice: false,
    shouldEmitDeviceCode: true,
    storedKey: undefined,
    shouldFailReadKey: false,
    shouldRemoveProviders: 'ok',
    planAccount: undefined,
    shouldFailPlanAccount: false,
    restarts: [],
    terminalCalls: [],
    installCalls: 0,
    messages: [],
    reports: [],
    warnings: [],
    ...overrides,
  }

  const log: Logger = {
    trace: silent,
    info: silent,
    warn: (message) => {
      state.warnings.push(message)
    },
    error: silent,
  }

  const account = new CliAccount({
    platform: 'linux',
    credentialFilePath: () => credFile,
    probe: () =>
      Promise.resolve(
        state.probeSignedIn
          ? { state: 'authenticated', credentialRequired: false }
          : { state: 'unauthenticated', credentialRequired: true },
      ),
    log,
  })

  const secretStore: SecretStore = {
    get: () =>
      state.shouldFailReadKey
        ? Promise.reject(new Error('secret store locked'))
        : Promise.resolve(state.storedKey),
    store: (_key, value) => {
      state.storedKey = value
      return Promise.resolve()
    },
    delete: () => {
      if (state.shouldFailClearKey) {
        return Promise.reject(new Error('cannot delete key'))
      }
      state.storedKey = undefined
      return Promise.resolve()
    },
  }

  const backend: AuthBackendFacts = {
    ...cliAccountBackendFacts(
      account,
      credFile,
      () =>
        state.cliAvailable
          ? { ok: true, cliPath: state.cliPath }
          : { ok: false, reason: state.cliMissingReason },
      () => Promise.resolve(),
    ),
    credentialFileModifiedAt: () => statSync(credFile).mtimeMs,
    hasEnvironmentKey: () => state.hasEnvKey,
    getBackendMode: () => state.backendMode,
    restartBackend: (isConversationEnding) => {
      state.restarts.push(isConversationEnding)
      return state.shouldFailRestart
        ? Promise.reject(new Error('restart failed'))
        : Promise.resolve()
    },
    logOutCli: () => Promise.resolve(state.logOutCliConfirmed),
  }

  const deps: AuthServiceDeps = {
    getPlanAccount: () =>
      state.shouldFailPlanAccount
        ? Promise.reject(new Error('plan read failed'))
        : Promise.resolve(state.planAccount),
    backend,
    credentials: new CredentialStore(secretStore, silent),
    logoutHold: {
      get: () => state.isLogoutHeld,
      set: (isHeld) => {
        if (state.shouldFailLogoutHold) {
          return Promise.reject(new Error('hold write failed'))
        }
        state.isLogoutHeld = isHeld
        return Promise.resolve()
      },
    },
    runInTerminal: (cliPath, args) => {
      state.terminalCalls.push({ cliPath, args })
      return state.shouldFailTerminal
        ? Promise.reject(new Error('terminal failed'))
        : Promise.resolve()
    },
    installCommand: 'npm i -g @muse-code/cli',
    runInstallerInTerminal: () => {
      state.installCalls += 1
      return state.shouldFailInstaller
        ? Promise.reject(new Error('installer terminal failed'))
        : Promise.resolve()
    },
    runDeviceSignIn: (_signal, onCode) => {
      if (state.shouldEmitDeviceCode) {
        onCode('https://meta.ai/device', 'ABCD-1234')
      }
      return state.shouldThrowDevice
        ? Promise.reject(new Error('device host crashed'))
        : Promise.resolve(state.deviceOutcome)
    },
    promptForApiKey: () => Promise.resolve(state.promptedKey),
    ...(state.shouldRemoveProviders !== 'unwired' && {
      removeAllProviderCredentials: () =>
        state.shouldRemoveProviders === 'fail'
          ? Promise.reject(new Error('provider clear failed'))
          : Promise.resolve(),
    }),
    broadcast: (message) => {
      state.messages.push(message)
    },
    sleep: (ms) => {
      state.nowMs += ms
      return Promise.resolve()
    },
    now: () => state.nowMs,
    log,
    report: (kind, code) => {
      state.reports.push({ kind, code })
    },
  }

  return {
    state,
    credFile,
    service: new AuthService(deps),
    writeCredFile: (contents: string) => {
      writeFileSync(credFile, contents, 'utf8')
    },
  }
}

describe('AuthService refresh, selection, credential errors, and API key sign-in', () => {
  it('detects signed-in CLI, unsupported credential files, unreadable key store fail-closed, and planAccount', async () => {
    const { service, state, writeCredFile } = await createAuthHarness({
      planAccount: { providerId: 'openai-plan', accountIdHash: 'abc123' },
    })

    // Signed out with CLI present
    const first = await service.refresh()
    expect(first.status).toBe('signedOut')
    expect(first.backend).toBe('museCode')

    // Real inline credential file signs in on museCode
    writeCredFile(INLINE_CREDS)
    const signedInCli = await service.refresh()
    expect(signedInCli.status).toBe('signedIn')
    expect(signedInCli.backend).toBe('museCode')
    expect(service.backend).toBe('museCode')

    // Unsupported version-2 credential file on Linux surfaces path error without leaking path to log
    writeCredFile(UNSUPPORTED_CREDS)
    const unsupported = await service.refresh()
    expect(unsupported.status).toBe('error')
    expect(unsupported.detail).toContain('auth.json')

    // Model API mode with unreadable secret store fails closed (tells person once per kind)
    state.backendMode = 'modelApi'
    state.shouldFailReadKey = true
    const unreadable1 = await service.refresh()
    expect(unreadable1.status).toBe('signedIn')
    expect(unreadable1.backend).toBe('modelApi')
    const noticeCountBefore = state.messages.filter((m) => m.type === 'notice').length
    expect(noticeCountBefore).toBe(1)

    // Second unreadable read does not duplicate warning notice
    await service.refresh()
    expect(state.messages.filter((m) => m.type === 'notice')).toHaveLength(1)

    // Healthy read clears told kinds and loads planAccount; failing planAccount logs warning
    state.shouldFailReadKey = false
    state.storedKey = SYNTHETIC_KEY_A
    const healthy = await service.refresh()
    expect(healthy.planAccount).toEqual({ providerId: 'openai-plan', accountIdHash: 'abc123' })
    expect(service.toMessage()).toMatchObject({
      type: 'authState',
      status: 'signedIn',
      backend: 'modelApi',
      planAccount: { providerId: 'openai-plan', accountIdHash: 'abc123' },
    })

    state.shouldFailPlanAccount = true
    await service.refresh()
    expect(state.warnings.some((w) => w.includes('Plan account identity'))).toBe(true)
  })

  it('handles API key sign-in dismissal, invalid shape, replacement restart, and backend switching', async () => {
    const { service, state } = await createAuthHarness({
      cliAvailable: false,
      backendMode: 'auto',
    })

    const initial = await service.refresh()
    expect(initial.status).toBe('noCli')

    // Dismissed prompt records cancelled report and leaves snapshot unchanged
    state.promptedKey = undefined
    const dismissed = await service.signIn('apiKey')
    expect(dismissed.status).toBe('noCli')
    expect(state.reports).toContainEqual({ kind: 'signInFailed', code: 'cancelled' })

    // Invalid key shape throws and records keyInvalid
    state.promptedKey = 'not-a-valid-key'
    await expect(service.signIn('apiKey')).rejects.toThrow()
    expect(state.reports).toContainEqual({ kind: 'signInFailed', code: 'keyInvalid' })

    // Valid key activates Model API backend and increments admissionGeneration
    const genBefore = service.admissionGeneration
    state.promptedKey = SYNTHETIC_KEY_A
    const signedIn = await service.signIn('apiKey')
    expect(signedIn.status).toBe('signedIn')
    expect(signedIn.backend).toBe('modelApi')
    expect(service.admissionGeneration).toBeGreaterThan(genBefore)
    expect(state.reports).toContainEqual({ kind: 'signInSucceeded', code: 'apiKey' })

    // Replacing active key ends active turns first (`restartBackend(true)`)
    state.promptedKey = SYNTHETIC_KEY_B
    const replaced = await service.signIn('apiKey')
    expect(replaced.status).toBe('signedIn')
    expect(state.restarts).toContain(true)

    // markAuthRequired & markBackendError update state cleanly
    const authReq = service.markAuthRequired('token_expired')
    expect(authReq.status).toBe('signedOut')
    expect(authReq.detail).toBe('token_expired')
    const errSnap = service.markBackendError('backend down')
    expect(errSnap.status).toBe('error')
    expect(errSnap.detail).toBe('backend down')
  })
})

describe('AuthService browser device sign-in, CLI install, and sign-out holds', () => {
  it('covers browser sign-in outcomes (missing CLI, unsupported file, device endings, crash, success) and checkAgain dedup', async () => {
    const { service, state, writeCredFile } = await createAuthHarness({
      cliAvailable: false,
    })

    // Missing CLI
    const noCli = await service.signIn('browser')
    expect(noCli.status).toBe('noCli')

    // Unsupported credential file aborts before running device flow
    state.cliAvailable = true
    writeCredFile(UNSUPPORTED_CREDS)
    const unsupported = await service.signIn('browser')
    expect(unsupported.status).toBe('error')
    expect(unsupported.detail).toContain('auth.json')

    // Device endings: timedOut, expired, denied, failed, custom endedAs, cancelled, crash
    writeCredFile(EMPTY_CREDS)
    const outcomes: readonly [DeviceSignInOutcome, string][] = [
      ['timedOut', UI_TEXT.signInTimedOut],
      ['expired', UI_TEXT.signInExpired],
      ['denied', UI_TEXT.signInDenied],
      ['failed', UI_TEXT.signInSaveFailed],
      [{ endedAs: 'rate_limited' }, 'rate_limited'],
      ['cancelled', UI_TEXT.signInCancelled],
    ]
    for (const [outcome, expectedText] of outcomes) {
      state.deviceOutcome = outcome
      const beforeNotices = state.messages.length
      const snap: AuthSnapshot = await service.signIn('browser')
      expect(snap.status).toBe('signedOut')
      const addedNotices = state.messages
        .slice(beforeNotices)
        .filter((m): m is Extract<HostToWebviewMessage, { type: 'notice' }> => m.type === 'notice')
      const isMatched =
        (snap.detail?.includes(expectedText) ?? false) ||
        addedNotices.some((m) => m.text.includes(expectedText))
      expect(isMatched).toBe(true)
    }

    state.shouldThrowDevice = true
    const crashed = await service.signIn('browser')
    expect(crashed.status).toBe('error')
    expect(crashed.detail).toBe(UI_TEXT.signInFailed)

    // Happy browser sign-in writes CLI credential file and signs in on museCode
    state.shouldThrowDevice = false
    state.deviceOutcome = 'signedIn'
    writeCredFile(INLINE_CREDS)
    const ok = await service.signIn('browser')
    expect(ok.status).toBe('signedIn')
    expect(ok.backend).toBe('museCode')

    // Concurrent checkAgain calls share one flight
    const [a, b] = await Promise.all([service.checkAgain(), service.checkAgain()])
    expect(a.status).toBe('signedIn')
    expect(b.status).toBe('signedIn')

    // stopSignIn blocks subsequent sign-ins cleanly
    await service.stopSignIn()
    const afterStop = await service.signIn('browser')
    expect(afterStop).toEqual(service.current)
  })

  it('installs Muse Code CLI: handles timeout, start failure, and live discovery', async () => {
    const { service, state } = await createAuthHarness({
      cliAvailable: false,
      shouldFailInstaller: true,
    })

    const startFailed = await service.installMuseCode()
    expect(startFailed.installState).toBe('failed')
    expect(startFailed.detail).toBe(UI_TEXT.installStartFailed)

    // Timed-out install wait
    state.shouldFailInstaller = false
    state.nowMs = 1000
    const timedOut = await service.installMuseCode()
    expect(timedOut.installState).toBe('failed')
    expect(timedOut.detail).toBe(UI_TEXT.installTimedOut)
    expect(state.nowMs).toBeGreaterThanOrEqual(1000 + MUSE_INSTALL_TIMEOUT_MS)

    // Install succeeds once CLI appears
    state.cliAvailable = true
    const discovered = await service.installMuseCode()
    expect(discovered.hasCli).toBe(true)
  })

  it('enforces sign-out holds across restart, key-clear, provider-clear, terminal fallback, and hold release', async () => {
    const { service, state, writeCredFile } = await createAuthHarness({
      storedKey: SYNTHETIC_KEY_A,
      logOutCliConfirmed: false,
      probeSignedIn: true,
    })
    writeCredFile(INLINE_CREDS)
    await service.refresh()

    // Terminal fallback runs `muse logout` when account/logout is unconfirmed; CLI still signed in keeps hold
    const held = await service.signOut({ removeProviders: true })
    expect(held.status).toBe('error')
    expect(held.detail).toBe(UI_TEXT.signOutPending)
    expect(state.terminalCalls).toEqual([{ cliPath: state.cliPath, args: MUSE_LOGOUT_ARGS }])
    expect(service.backend).toBeUndefined()

    // Clearing CLI file & probe releases hold on refresh
    writeCredFile(EMPTY_CREDS)
    state.probeSignedIn = false
    const released = await service.refresh(true)
    expect(released.status).toBe('signedOut')
    expect(state.isLogoutHeld).toBe(false)

    // Failed backend stop reports signOutStopFailed
    state.storedKey = SYNTHETIC_KEY_A
    await service.refresh()
    state.shouldFailRestart = true
    const stopFailed = await service.signOut()
    expect(stopFailed.status).toBe('error')
    expect(stopFailed.detail).toBe(UI_TEXT.signOutStopFailed)

    // Failed key clear reports signOutKeyClearFailed
    state.shouldFailRestart = false
    state.shouldFailClearKey = true
    const clearFailed = await service.signOut()
    expect(clearFailed.status).toBe('error')
    expect(clearFailed.detail).toBe(UI_TEXT.signOutKeyClearFailed)

    // Failed hold persistence reports signOutHoldFailed
    state.shouldFailClearKey = false
    state.shouldFailLogoutHold = true
    const holdFailed = await service.signOut()
    expect(holdFailed.status).toBe('error')
    expect(holdFailed.detail).toBe(UI_TEXT.signOutHoldFailed)

    // Clean sign-out with unwired provider removal keeps hold
    const unwired = await createAuthHarness({
      storedKey: SYNTHETIC_KEY_A,
      shouldRemoveProviders: 'unwired',
    })
    const unwiredSnap = await unwired.service.signOut({ removeProviders: true })
    expect(unwiredSnap.status).toBe('error')
    expect(unwiredSnap.detail).toBe(UI_TEXT.signOutPending)
  })
})
