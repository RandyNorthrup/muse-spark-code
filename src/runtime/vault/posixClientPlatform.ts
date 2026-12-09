import process from 'node:process'
import path from 'node:path'
import os, { homedir } from 'node:os'
import { createConnection } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import {
  UnixVaultPrivateFiles,
  isVaultClaimPublishing,
  isVaultFileMissing,
} from '../../core/vault/broker/files'
import {
  expectedVaultSocketLocations,
  isExpectedVaultSocket,
  verifyVaultSocketFile,
} from '../../core/vault/broker/socketDirectory'
import { VaultBrokerDiscovery } from '../../core/vault/broker/discovery'
import { UnixVaultPeerVerifier } from '../../core/vault/broker/peer'
import { UI_TEXT, VAULT_BROKER_NATIVE_TIMEOUT_MS } from '../../shared/constants'
import type { VaultClientPlatform, VaultClientPlatformContext } from './clientPlatform'
import { isBrokerLockGone, launchSessionBroker, vaultInstallRoot } from './clientLaunch'
import { vaultPeerExecutable, vaultProcessIdentity, vaultSocketDescriptors } from './posixNative'
import { registerPosixVaultHost } from './posixHost'
import { holdVaultStartupLock } from './posixNative'
import { vaultBrokerDataDir } from './vaultStoreScope'

/** Installed POSIX binding; the public dispatcher owns the availability switch. */
export async function posixVaultClientPlatform(
  context: VaultClientPlatformContext,
): Promise<VaultClientPlatform> {
  // Windows waits on lane C-M109-1c's pipe helper: say the vault is off
  // here, not the generic peer-refusal sentence a person cannot act on.
  if (process.platform !== 'linux' && process.platform !== 'darwin')
    throw new Error(UI_TEXT.vault.brokerDisabled)
  const installRoot = vaultInstallRoot(context)
  const helper = vaultPeerExecutable(installRoot)
  const runDirectory = path.join(context.dataDir, 'vault', 'run')
  const userSession = `${String(process.getuid?.())}:${process.env['XDG_SESSION_ID'] ?? 'login'}`
  const identity = async (pid: number) => {
    const found = await vaultProcessIdentity(helper, pid)
    // Discovery treats a proven-dead owner as absent, allowing the startup lock's recovery.
    return found ?? { processId: pid, userId: '', startedAt: 0, executable: '' }
  }
  class PosixDiscovery extends VaultBrokerDiscovery {
    private async tryDiscoverOnce(identify: typeof identity) {
      try {
        const location = await super.discover(identify)
        if (!location) return { ok: true as const, location: null }
        // The broker record carries the socket path: speak only to a
        // socket inside this data folder's own bounded location, owned by
        // this user. A foreign record never directs this client elsewhere.
        const expected = expectedVaultSocketLocations(vaultBrokerDataDir(context.dataDir), {
          platform: process.platform,
          env: process.env,
          tmpdir: os.tmpdir(),
          homeDir: homedir(),
        })
        if (!(await isExpectedVaultSocket(location.lock.socket, expected)))
          throw new Error(UI_TEXT.vault.noAccess)
        await verifyVaultSocketFile(location.lock.socket)
        // Discovery is published before listen; a real socket connection proves readiness.
        await new Promise<void>((resolve, reject) => {
          const socket = createConnection(location.lock.socket)
          socket.once('error', reject)
          socket.once('connect', () => {
            socket.destroy()
            resolve()
          })
        })
        return { ok: true as const, location }
      } catch (error: unknown) {
        return { ok: false as const, cause: error }
      }
    }
    override async discover(identify: typeof identity) {
      const deadline = Date.now() + VAULT_BROKER_NATIVE_TIMEOUT_MS
      for (;;) {
        const attempt = await this.tryDiscoverOnce(identify)
        if (attempt.ok) return attempt.location
        const error = attempt.cause
        // Only proven death permits launch. Missing token/socket or an in-flight
        // `.pending` claim publish during live startup waits.
        // A refused dial needs no second identity probe: the lock record,
        // the owner's identity and the socket path all verified this
        // iteration before the dial, so the owner is alive and the recheck
        // below could only repeat that answer. Any other failure still
        // rechecks, so a dead or replaced owner launches its successor.
        const isRefused =
          error !== null &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'ECONNREFUSED'
        const isPublishing = isVaultClaimPublishing(error)
        if (
          !isRefused &&
          !isPublishing &&
          (await isBrokerLockGone(
            new UnixVaultPrivateFiles(),
            this.directory,
            userSession,
            async (processId) => {
              const live = await vaultProcessIdentity(helper, processId)
              return live?.startedAt
            },
          ))
        )
          return null
        const isStarting = isVaultFileMissing(error) || isRefused || isPublishing
        if (!isStarting || Date.now() >= deadline) throw error
        await delay(VAULT_BROKER_NATIVE_TIMEOUT_MS / 100)
      }
    }
  }
  const dispose = await registerPosixVaultHost(
    runDirectory,
    helper,
    context.hostId,
    context.hostSession,
  )
  const discovery = new PosixDiscovery(runDirectory, userSession)
  return {
    dispose,
    discovery,
    peers: new UnixVaultPeerVerifier(
      helper,
      async (pid) => {
        const found = await vaultProcessIdentity(helper, pid)
        if (!found) throw new Error(UI_TEXT.vault.noAccess)
        return found
      },
      vaultSocketDescriptors,
    ),
    process: {
      identity,
      launch: async () => {
        // Only OS-store transport and native module location facts reach the child.
        const env: NodeJS.ProcessEnv = { HOME: homedir(), ELECTRON_RUN_AS_NODE: '1' }
        for (const name of [
          'DBUS_SESSION_BUS_ADDRESS',
          'XDG_RUNTIME_DIR',
          'XDG_DATA_HOME',
          'TMPDIR',
        ]) {
          const value = process.env[name]
          if (value !== undefined) env[name] = value
        }
        await new UnixVaultPrivateFiles().directory(discovery.directory)
        // Clients queue on the kernel lock, then recheck the winner before spawning.
        const held = await holdVaultStartupLock(
          helper,
          path.join(discovery.directory, 'launch.lock'),
          true,
        )
        const ready = (async () => {
          try {
            await launchSessionBroker({
              script: path.join(context.distDir, 'vaultBroker.js'),
              payload: {
                dataDir: vaultBrokerDataDir(context.dataDir),
                runDirectory,
                installRoot,
                userSession,
              },
              env,
              isReady: async () => (await discovery.discover(identity)) !== null,
            })
          } finally {
            await held.release()
          }
        })()
        // A handed-off session broker belongs to no client and exposes no client stop.
        return { ready }
      },
    },
  }
}

export { setUiText } from '../../shared/l10n/text'
