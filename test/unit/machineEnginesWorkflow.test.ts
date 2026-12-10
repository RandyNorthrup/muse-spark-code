import { Buffer } from 'node:buffer'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  leaseGuardedSend,
  machineEngineFor,
  makerSendResultMessage,
  makerSerialInput,
  makerSerialResultMessage,
  serialAuditAppender,
  summarizeMachines,
} from '../../src/core/maker/machineEngines'
import { DeviceLog } from '../../src/core/maker/deviceLog'
import { MachineError, type MachineRecord } from '../../src/core/maker/registry'
import type { Machine } from '../../src/core/maker/machines/machine'
import type { MakerNotice } from '../../src/shared/makerProtocol'
import { MAKER_PROTOCOL_VERSION } from '../../src/shared/constants'

const makerTempDirs: string[] = []

afterEach(async () => {
  while (makerTempDirs.length > 0) {
    const dir = makerTempDirs.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
    }
  }
})

function sampleRecord(overrides?: Partial<MachineRecord>): MachineRecord {
  return {
    registrationId: '11111111-1111-4111-8111-111111111111',
    id: 'printer-1',
    name: 'Voron 2.4',
    kind: 'moonraker',
    category: 'printer',
    endpoint: 'http://127.0.0.1:7125',
    allowPlainHttp: true,
    limits: {},
    ...overrides,
  }
}

describe('machineEngines real-code workflow', () => {
  it('builds machine engines, filters summaries, formats send/serial protocol results, and writes serial audits to real DeviceLog', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-maker-engines-'))
    makerTempDirs.push(dir)

    // summarizeMachines hides records pending credential removal.
    const active = sampleRecord()
    const removing = sampleRecord({
      registrationId: '22222222-2222-4222-8222-222222222222',
      id: 'printer-old',
      credentialPendingRemoval: true,
    })
    const summaries = summarizeMachines([active, removing])
    expect(summaries).toHaveLength(1)
    expect(summaries[0]?.id).toBe('printer-1')

    // serialAuditAppender writes real entries to DeviceLog mapping rejected/changed -> refused.
    const deviceLog = new DeviceLog(dir, undefined, {
      maxBytes: 100_000,
      maxEntryBytes: 16_384,
      now: Date.now,
      secretValues: () => Promise.resolve([]),
    })
    const appender = serialAuditAppender(() => deviceLog)
    const reqBase = {
      id: '33333333-3333-4333-8333-333333333333',
      digest: 'a'.repeat(64),
      expiresAt: Date.now() + 60_000,
      kind: 'serial' as const,
      target: { kind: 'serial' as const, port: 'COM4' },
      action: 'connect' as const,
      baud: 115_200,
      durationMs: 1000,
      dtr: false,
      rts: false,
      warnsAboutReset: true as const,
      flashIdentity: { status: 'unknown' as const },
    }
    await appender({
      request: { ...reqBase, payload: { encoding: 'hex', value: 'deadbeef' } },
      outcome: 'sent',
    })
    await appender({
      request: { ...reqBase, payload: { encoding: 'text', value: 'M105\n' } },
      outcome: 'rejected',
    })
    const entries = await deviceLog.read()
    expect(entries).toHaveLength(2)
    expect(entries[0]?.outcome).toBe('sent')
    expect(entries[1]?.outcome).toBe('refused')

    // makerSendResultMessage, makerSerialInput, and makerSerialResultMessage produce strict valid protocol frames.
    const resultId = '44444444-4444-4444-8444-444444444444'
    expect(makerSendResultMessage('sent', resultId)).toMatchObject({
      type: 'makerResult',
      outcome: 'sent',
    })
    expect(makerSendResultMessage('sentWithUnrecordedAudit', resultId)).toMatchObject({
      outcome: 'sentWithUnrecordedAudit',
    })
    expect(makerSendResultMessage('sentOutcomeUnknown', resultId)).toMatchObject({
      outcome: 'sentOutcomeUnknown',
    })

    const serialInput = makerSerialInput({
      v: MAKER_PROTOCOL_VERSION,
      type: 'makerSerial',
      id: resultId,
      operation: 'write',
      target: { kind: 'serial', port: 'COM4', vid: '2e8a', pid: '000a' },
      baud: 115_200,
      durationMs: 500,
      dtr: true,
      rts: false,
      payloadHex: 'cafe',
    })
    expect(serialInput).toMatchObject({
      operation: 'write',
      baud: 115_200,
      identity: { port: 'COM4', vid: '2e8a', pid: '000a' },
    })

    expect(
      makerSerialResultMessage(
        {
          status: 'complete',
          capture: { reason: 'duration', bytes: Buffer.from('ok') },
        },
        resultId,
      ),
    ).toMatchObject({ outcome: 'sent' })
    expect(
      makerSerialResultMessage(
        {
          status: 'complete',
          capture: { reason: 'stopped', bytes: Buffer.alloc(0) },
        },
        resultId,
      ),
    ).toMatchObject({ outcome: 'stopped' })
    expect(
      makerSerialResultMessage(
        {
          status: 'complete',
          capture: { reason: 'failed', bytes: Buffer.alloc(0) },
        },
        resultId,
      ),
    ).toMatchObject({ outcome: 'failed' })
    expect(
      makerSerialResultMessage({ status: 'refused', reason: 'approval' }, resultId),
    ).toMatchObject({ outcome: 'refused' })

    // machineEngineFor builds moonraker, octoprint, prusalink, and serial engines, and refuses missing transports.
    const notices: MakerNotice[] = []
    const host = {
      isTrusted: () => true,
      hardwareEnabled: () => true,
      isInteractive: () => true,
      confirm: (request: {
        readonly id: string
        readonly digest: string
        readonly target: {
          readonly kind: 'machine'
          readonly registrationId: string
          readonly id: string
          readonly name: string
          readonly endpoint: string
          readonly identity: string
        }
      }) =>
        Promise.resolve({
          id: request.id,
          digest: request.digest,
          target: request.target,
          decision: 'reject_once' as const,
        }),
      notify: (notice: MakerNotice) => {
        notices.push(notice)
        return Promise.resolve()
      },
    }
    const sharedCtx = {
      host,
      log: deviceLog,
      leased: new Set<string>(),
      secrets: {
        get: () => Promise.resolve(undefined),
        store: () => Promise.resolve(),
        delete: () => Promise.resolve(),
      },
      registry: {
        get: () => Promise.resolve(active),
      },
      lan: {
        classify: () => 'loopback' as const,
        resolve: () => Promise.resolve(['127.0.0.1']),
      },
      refresh: () => Promise.resolve(),
      dispatched: new Set<string>(),
    }

    const moonraker = await machineEngineFor(active, 'printer-1', sharedCtx)
    expect(moonraker.record.kind).toBe('moonraker')
    const octoprint = await machineEngineFor(
      sampleRecord({ kind: 'octoprint' }),
      'printer-1',
      sharedCtx,
    )
    expect(octoprint.record.kind).toBe('octoprint')
    await expect(
      machineEngineFor(sampleRecord({ kind: 'prusalink' }), 'printer-1', sharedCtx),
    ).rejects.toBeInstanceOf(MachineError)
    await expect(
      machineEngineFor(sampleRecord({ kind: 'grbl' }), 'printer-1', sharedCtx),
    ).rejects.toBeInstanceOf(MachineError)

    // leaseGuardedSend acquires real on-disk lease, sends payload, and invokes stop+error notice on dispatched abort.
    const leaseDir = path.join(dir, 'leases')
    let stopCalls = 0
    let cancelApprovalCalls = 0
    let shouldFailStop = false
    let shouldAbortOnSend = false
    const abortController = new AbortController()
    const dispatched = new Set<string>()
    const leased = new Set<string>()
    const fakeMachine: Machine = {
      record: active,
      requiresStatusRead: false,
      status: () =>
        Promise.resolve({
          identity: 'Voron',
          state: 'ready',
          isHomed: true,
          limits: {},
          gcode: undefined,
          blockedCommands: [],
          warnings: [],
        }),
      send: async () => {
        await Promise.resolve()
        if (shouldAbortOnSend) {
          dispatched.add(active.registrationId)
          abortController.abort()
        }
        return {
          outcome: 'sent',
          logRecorded: true,
          retryAudit: () => Promise.resolve(true),
        }
      },
      stop: async () => {
        stopCalls += 1
        await Promise.resolve()
        if (shouldFailStop) throw new Error('stop unreachable')
        return { warnings: [], logRecorded: true }
      },
    }

    const leaseDeps = {
      directory: leaseDir,
      platform: process.platform,
      timeoutMs: 2000,
      maxRecordBytes: 4096,
      listenOwnerPipe: () => Promise.resolve(() => Promise.resolve()),
      processStartTime: () => Promise.resolve('proc-start-1'),
      isOwnerDirectory: () => Promise.resolve(true),
    }

    const okSend = await leaseGuardedSend({
      lease: leaseDeps,
      holder: 'holder-1',
      engine: fakeMachine,
      payload: 'G28',
      signal: new AbortController().signal,
      host: {
        ...host,
        cancelApprovals: () => {
          cancelApprovalCalls += 1
        },
      },
      leased,
      dispatched,
    })
    expect(okSend).toEqual({ outcome: 'sent', logRecorded: true })
    expect(leased.size).toBe(0)

    // Abort after dispatch invokes stop() and publishes error notice when stop() rejects.
    shouldFailStop = true
    shouldAbortOnSend = true
    await leaseGuardedSend({
      lease: leaseDeps,
      holder: 'holder-2',
      engine: fakeMachine,
      payload: 'G1 X10',
      signal: abortController.signal,
      host: {
        ...host,
        cancelApprovals: () => {
          cancelApprovalCalls += 1
        },
      },
      leased,
      dispatched,
    })
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(cancelApprovalCalls).toBe(1)
    expect(stopCalls).toBe(1)
    expect(notices.some((n) => typeof n === 'object' && 'level' in n && n.level === 'error')).toBe(
      true,
    )
  })
})
