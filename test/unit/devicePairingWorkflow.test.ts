import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { confirmDeviceFingerprint, createDeviceInvitation } from '../../src/core/devices/pairing'
import type { SecretStore } from '../../src/host/auth/credentialStore'
import { DevicePairing } from '../../src/host/devices/devicePairing'
import { DeviceSecrets, type DeviceExecutionHost } from '../../src/host/devices/deviceSecrets'
import { DeviceStore } from '../../src/host/devices/deviceStore'
import { DEVICE_LIMITS } from '../../src/shared/constants'
import {
  deviceCheck,
  deviceGrant,
  deviceTestExpiry,
  deviceTestNow,
  useDeviceStorageRoot,
} from './helpers/deviceFixtures'

const LOCAL_HOST: DeviceExecutionHost = {
  ui: 'desktop',
  remoteName: undefined,
  execution: 'local',
  secretLocation: 'execution-host',
}
const DEVICE_A = 'a'.repeat(32)
const DEVICE_B = 'b'.repeat(32)
const INCARNATION = '1'.repeat(32)
const ENDPOINT_A = { address: '127.0.0.1', port: 8443 }
const ENDPOINT_B = { address: '127.0.0.1', port: 9443 }

function memorySecretStore(): SecretStore {
  const map = new Map<string, string>()
  return {
    get: (key) => Promise.resolve(map.get(key)),
    store: (key, value) => {
      map.set(key, value)
      return Promise.resolve()
    },
    delete: (key) => {
      map.delete(key)
      return Promise.resolve()
    },
  }
}

describe('DevicePairing real-crypto and disk-store lifecycle workflows', () => {
  const { fixture, stores } = useDeviceStorageRoot('muse-device-pairing-')

  it('completes full pairing, grant admission, authorization, address update, pause, and unlink', async () => {
    let now = deviceTestNow
    const dir = path.join(fixture.parent, 'pairing-a')
    const store = await DeviceStore.create(dir, DEVICE_A, fixture.storage)
    stores.push(store)
    const secrets = new DeviceSecrets(memorySecretStore(), LOCAL_HOST)
    const disconnected: string[] = []
    let seq = 0
    const req = (action: Record<string, unknown>) => ({
      type: 'deviceRequest',
      viewId: '0'.repeat(32),
      requestId: (++seq).toString(16).padStart(32, '0'),
      revision: seq,
      action,
    })

    const pairing = new DevicePairing({
      store,
      secrets,
      host: LOCAL_HOST,
      now: () => now,
      receiverIncarnationId: INCARNATION,
      setup: () =>
        Promise.resolve({
          endpoint: ENDPOINT_A,
          certificateExpiresAt: deviceTestExpiry,
          listenerApplication: 'muse-spark-code',
          interfaceLabel: 'loopback',
        }),
      disconnectPair: (pairId) => {
        disconnected.push(pairId)
      },
      otherAction: (request) =>
        Promise.resolve({ viewId: request.viewId, requestId: request.requestId }),
    })

    // 1. Begin pairing and verify idempotent repeat returns the same pending invitation
    const started = await pairing.handle(req({ kind: 'pair' }))
    expect(started.failure).toBeUndefined()
    expect(started.invitation).toBeDefined()
    const repeat = await pairing.handle(req({ kind: 'pair' }))
    expect(repeat.invitation?.invitationId).toBe(started.invitation?.invitationId)

    // 2. Expiring pending invitation retires old ID and mints a fresh invitation
    now = started.invitation!.expiresAt + 1000
    const refreshed = await pairing.handle(req({ kind: 'pair' }))
    expect(refreshed.invitation).toBeDefined()
    expect(refreshed.invitation!.invitationId).not.toBe(started.invitation!.invitationId)
    const localInv = refreshed.invitation!

    // 3. Import peer invitation (rejects self-invitation; accepts distinct peer)
    const selfImport = await pairing.handle(
      req({ kind: 'importInvitation', text: DevicePairing.publicText(localInv) }),
    )
    expect(selfImport.failure).toBe('unpaired')

    const peer = createDeviceInvitation(
      ENDPOINT_B,
      DEVICE_B,
      now,
      now + DEVICE_LIMITS.invitationValidityMs * 20,
    )
    const imported = await pairing.handle(
      req({ kind: 'importInvitation', text: DevicePairing.publicText(peer.invitation) }),
    )
    expect(imported.failure).toBeUndefined()
    expect(imported.invitation?.deviceId).toBe(DEVICE_B)

    // 4. Confirm fingerprint & complete pairing with peer's real signed confirmation
    const confirmed = await pairing.handle(
      req({
        kind: 'confirmFingerprint',
        invitationId: peer.invitation.invitationId,
        fingerprint: peer.invitation.fingerprint,
      }),
    )
    expect(confirmed.failure).toBeUndefined()
    expect(confirmed.confirmation).toBeDefined()

    const peerConfirmation = confirmDeviceFingerprint(
      peer.invitation,
      localInv,
      peer.privateKeyPem,
      localInv.fingerprint,
      now,
    )
    const completed = await pairing.handle(
      req({ kind: 'importConfirmation', confirmation: peerConfirmation }),
    )
    expect(completed.failure).toBeUndefined()

    const saved = await store.read()
    expect(saved.pairs).toHaveLength(1)
    const pairId = saved.pairs[0]!.pairId

    // 5. Newly completed pair starts paused; material(requiresOffer=true) refuses 'grant'
    await expect(pairing.material(pairId, peer.invitation.fingerprint)).rejects.toThrow()

    // 6. Install grant, verify authorize succeeds, reject stale revision
    const grantV1 = deviceGrant(pairId, DEVICE_A)
    await pairing.grant(grantV1)
    const dispatch = deviceCheck(grantV1)
    const authorized = await pairing.authorize(peer.invitation.fingerprint, dispatch)
    expect(authorized).toEqual(grantV1.offer.caps)

    // Stale grant revision rejected
    await expect(pairing.grant(grantV1)).rejects.toThrow()

    // Wrong peer pin or incarnation rejected
    await expect(pairing.material(pairId, '0'.repeat(64))).rejects.toThrow()
    await expect(
      pairing.authorize(peer.invitation.fingerprint, {
        ...dispatch,
        identity: { ...dispatch.identity, receiverIncarnationId: '9'.repeat(32) },
      }),
    ).rejects.toThrow()

    // 7. setAddress updates endpoint and disconnects pair
    const newEndpoint = { address: '127.0.0.1', port: 9555 }
    const addrReply = await pairing.handle(
      req({ kind: 'setAddress', pairId, endpoint: newEndpoint }),
    )
    expect(addrReply.failure).toBeUndefined()
    const afterAddr = await store.read()
    expect(afterAddr.pairs[0]?.endpoint).toEqual(newEndpoint)

    // 8. pauseOffers blocks admission immediately
    const pauseReply = await pairing.handle(req({ kind: 'pauseOffers', pairId }))
    expect(pauseReply.failure).toBeUndefined()
    await expect(pairing.material(pairId, peer.invitation.fingerprint)).rejects.toThrow()
    expect(disconnected).toContain(pairId)

    // 9. unlink removes pair, retires key, and refuses subsequent material checks
    const unlinkReply = await pairing.handle(req({ kind: 'unlink', pairId }))
    expect(unlinkReply.failure).toBeUndefined()
    const afterUnlink = await store.read()
    expect(afterUnlink.pairs).toHaveLength(0)
    await expect(pairing.material(pairId, undefined, false)).rejects.toThrow()
  })

  it('rejects malformed frames and remote/web hosts cleanly without storing secrets', async () => {
    const dir = path.join(fixture.parent, 'pairing-remote')
    const store = await DeviceStore.create(dir, DEVICE_A, fixture.storage)
    stores.push(store)
    const remoteHost: DeviceExecutionHost = {
      ui: 'web',
      remoteName: 'ssh-remote',
      execution: 'remote',
      secretLocation: 'client',
    }
    const secrets = new DeviceSecrets(memorySecretStore(), remoteHost)
    const pairing = new DevicePairing({
      store,
      secrets,
      host: remoteHost,
      now: () => deviceTestNow,
      receiverIncarnationId: INCARNATION,
      setup: () =>
        Promise.resolve({
          endpoint: ENDPOINT_A,
          certificateExpiresAt: deviceTestExpiry,
          listenerApplication: 'muse-spark-code',
          interfaceLabel: 'loopback',
        }),
      disconnectPair: () => undefined,
      otherAction: (request) =>
        Promise.resolve({ viewId: request.viewId, requestId: request.requestId }),
    })

    expect(() => DevicePairing.publicText({ bad: true })).toThrow()
    await expect(pairing.handle({ malformed: true })).rejects.toThrow()
    const refused = await pairing.handle({
      type: 'deviceRequest',
      viewId: '0'.repeat(32),
      requestId: 'f'.repeat(32),
      revision: 1,
      action: { kind: 'pair' },
    })
    expect(refused.failure).toBe('unsupported-host')
  })
})
