import { describe, expect, it } from 'vitest'
import {
  admittedProcessLimit,
  DeviceWorkerHost,
  DeviceWorkerHostError,
  deviceWorkerRefused,
  deviceWorkerUncertain,
  parseDeviceWorkerQuery,
  selectDeviceWorkerDriver,
  type DeviceWorkerDriver,
  type DeviceWorkerJob,
  type DeviceWorkerLaunch,
} from '../../src/host/devices/deviceWorkerHost'
import type { DeviceDispatch, DeviceJournalRecord } from '../../src/shared/devices'
import { UI_TEXT } from '../../src/shared/l10n/text'
import { usdInputSchema } from '../../src/shared/usdSchema'
import { collectingLogger } from './helpers/collectingLogger'

const ID_1 = '1'.repeat(32)
const ID_2 = '2'.repeat(32)
const ID_3 = '3'.repeat(32)
const ID_4 = '4'.repeat(32)
const ID_5 = '5'.repeat(32)
const DIGEST_A = 'a'.repeat(64)
const GIT_SHA = 'b'.repeat(40)

function sampleDispatch(): DeviceDispatch {
  return {
    kind: 'check',
    identity: {
      pairId: ID_1,
      receiverIncarnationId: ID_2,
      boardId: ID_3,
      taskId: ID_4,
      attemptId: ID_5,
    },
    payloadDigest: DIGEST_A,
    repositoryId: ID_1,
    grantId: ID_2,
    grantRevision: 1,
    snapshot: {
      baseCommit: GIT_SHA,
      tree: GIT_SHA,
      manifestDigest: DIGEST_A,
    },
    caps: {
      workers: 1,
      processes: 4,
      heavyChecks: 1,
      tokens: 100_000,
      spendUsd: usdInputSchema.parse('5.00'),
      artifactBytes: 65_536,
    },
    mode: 'manual',
    checkId: ID_3,
    toolchainDigest: DIGEST_A,
  }
}

function sampleUsage() {
  return {
    settlementId: ID_4,
    payer: 'local' as const,
    certainty: 'known' as const,
    inputTokens: 0,
    outputTokens: 0,
    returnedUsd: usdInputSchema.parse('0'),
    retainedLiabilityUsd: usdInputSchema.parse('0'),
  }
}

function sampleQuery(desktop = 'WorkerDesk') {
  return {
    context: { session: 1, station: 'WinSta0', desktop },
    power: 'ac' as const,
    sleepInhibited: true,
    activeProcesses: 1,
    cpu100ns: 100,
    peakMemoryBytes: 4096,
  }
}

function sampleBoundary() {
  return {
    beforeAction: () => Promise.resolve(),
    beforePaidUse: () => Promise.resolve(),
    isCancelled: () => false,
  }
}

describe('DeviceWorkerHost preflight, driver selection, launch, retirement, and error handling', () => {
  it('validates admittedProcessLimit, parseDeviceWorkerQuery, and selectDeviceWorkerDriver', async () => {
    const dispatch = sampleDispatch()
    expect(admittedProcessLimit({ identity: dispatch.identity, caps: dispatch.caps })).toBe(4)
    expect(() =>
      admittedProcessLimit({
        identity: dispatch.identity,
        caps: { ...dispatch.caps, processes: 0 },
      }),
    ).toThrow(DeviceWorkerHostError)

    expect(parseDeviceWorkerQuery(sampleQuery()).power).toBe('ac')
    expect(deviceWorkerRefused(new Error('denied')).kind).toBe('refused')
    expect(deviceWorkerUncertain(new Error('lost')).kind).toBe('uncertain')

    const makeDriver = (platform: NodeJS.Platform): DeviceWorkerDriver => ({
      platform,
      selfTest: () => Promise.resolve(true),
      query: () => Promise.resolve(sampleQuery('TransportDesk')),
      launch: () => Promise.resolve(deviceWorkerRefused(new Error('unused'))),
    })

    const factories = {
      darwin: () => makeDriver('darwin'),
      win32: () => makeDriver('win32'),
      linux: () => makeDriver('linux'),
    }
    const linuxDriver = await selectDeviceWorkerDriver('linux', factories)
    const darwinDriver = await selectDeviceWorkerDriver('darwin', factories)
    const winDriver = await selectDeviceWorkerDriver('win32', factories)
    expect(linuxDriver.platform).toBe('linux')
    expect(darwinDriver.platform).toBe('darwin')
    expect(winDriver.platform).toBe('win32')

    await expect(selectDeviceWorkerDriver('freebsd', factories)).rejects.toThrow(
      DeviceWorkerHostError,
    )
    await expect(
      selectDeviceWorkerDriver('linux', { ...factories, linux: () => makeDriver('darwin') }),
    ).rejects.toThrow(DeviceWorkerHostError)
  })

  it('runs admit -> start -> retirement -> release and handles capacity, desktop-heap, refused, uncertain, and cancel', async () => {
    const dispatch = sampleDispatch()
    const pressureSignals: string[] = []
    const retained: DeviceJournalRecord[] = []
    let releaseCount = 0
    let pauseCount = 0
    let removals = 0
    let cancelCount = 0
    let launchBehavior:
      | 'ok'
      | 'capacity'
      | 'desktop-heap'
      | 'refused'
      | 'uncertain-reclaimed'
      | 'uncertain-stuck'
      | 'bad-win-context' = 'ok'
    let shouldFailQuery = false

    const makeHost = (platform: NodeJS.Platform) => {
      const driver: DeviceWorkerDriver = {
        platform,
        selfTest: () => Promise.resolve(true),
        query: () =>
          shouldFailQuery
            ? Promise.reject(new DeviceWorkerHostError('helper'))
            : Promise.resolve(sampleQuery('TransportDesk')),
        launch: (): Promise<DeviceWorkerLaunch> => {
          if (launchBehavior === 'refused') {
            return Promise.resolve(deviceWorkerRefused(new DeviceWorkerHostError('capacity')))
          }
          if (launchBehavior === 'uncertain-reclaimed') {
            return Promise.resolve(
              deviceWorkerUncertain(new DeviceWorkerHostError('helper'), Promise.resolve()),
            )
          }
          if (launchBehavior === 'uncertain-stuck') {
            return Promise.resolve(deviceWorkerUncertain(new DeviceWorkerHostError('helper')))
          }
          const retired = Promise.withResolvers<unknown>()
          const job: DeviceWorkerJob = {
            query: sampleQuery(
              launchBehavior === 'bad-win-context' ? 'TransportDesk' : 'IsolatedDesk',
            ),
            retirement: retired.promise,
            activate: () => {
              switch (launchBehavior) {
                case 'ok': {
                  retired.resolve({
                    exitCode: 0,
                    stdout: JSON.stringify({ usage: sampleUsage() }),
                    failure: 'none',
                  })
                  break
                }
                case 'capacity': {
                  retired.resolve({ exitCode: 1, stdout: '', failure: 'capacity' })
                  break
                }
                case 'desktop-heap': {
                  retired.resolve({ exitCode: 0xc0_00_01_42, stdout: '', failure: 'none' })
                  break
                }
                default: {
                  break
                }
              }
              return Promise.resolve()
            },
            cancel: () => {
              cancelCount += 1
              retired.resolve({ exitCode: 1, stdout: '', failure: 'unsupported-host' })
              return Promise.resolve()
            },
            remove: () => {
              removals += 1
              return Promise.resolve()
            },
          }
          return Promise.resolve({ kind: 'launched', job })
        },
      }
      return new DeviceWorkerHost({
        driver,
        environment: process.env,
        retain: (records) => {
          retained.push(...records)
          return Promise.resolve()
        },
        reserve: () =>
          Promise.resolve({
            usage: sampleUsage(),
            pause: () => {
              pauseCount += 1
              return Promise.resolve()
            },
            release: () => {
              releaseCount += 1
              return Promise.resolve()
            },
          }),
        log: collectingLogger([]),
        command: () =>
          Promise.resolve({
            executable: process.execPath,
            args: ['--version'],
            cwd: process.cwd(),
            requiredTools: [{ name: process.execPath, verify: () => Promise.resolve(true) }],
          }),
        recordEnvironment: () => Promise.resolve(),
        pressure: (signal) => {
          pressureSignals.push(signal)
        },
      })
    }

    const host = makeHost(process.platform)

    // facts() normal & error fallback
    expect(await host.facts()).toEqual({ power: 'ac', sleepInhibited: false })
    shouldFailQuery = true
    expect(await host.facts()).toEqual({ power: 'unknown', sleepInhibited: false })
    shouldFailQuery = false

    // retain() on linux queries driver
    const linuxHost = makeHost('linux')
    await linuxHost.retain([])
    expect(retained).toEqual([])

    // 1. Happy path: admit -> start -> retire -> release
    const attempt1 = await host.admit(dispatch)
    await expect(attempt1.release()).rejects.toThrow(DeviceWorkerHostError)
    await attempt1.pause()
    expect(pauseCount).toBe(1)
    await attempt1.start(sampleBoundary())
    const outcome1 = await attempt1.retirement
    expect('usage' in outcome1).toBe(true)
    await attempt1.release()
    expect(releaseCount).toBe(1)
    expect(removals).toBe(1)

    // 2. Capacity retirement
    launchBehavior = 'capacity'
    const attempt2 = await host.admit(dispatch)
    await attempt2.start(sampleBoundary())
    const outcome2 = await attempt2.retirement
    expect(outcome2).toMatchObject({
      failure: 'capacity',
      wholeMembershipExited: true,
      message: UI_TEXT.devices.capacityHelp,
    })
    await attempt2.release()

    // 3. Desktop-heap exit code triggers pressure signal
    launchBehavior = 'desktop-heap'
    const attempt3 = await host.admit(dispatch)
    await attempt3.start(sampleBoundary())
    await expect(attempt3.retirement).rejects.toThrow(UI_TEXT.devices.desktopHeap)
    expect(pressureSignals).toEqual(['desktop-heap'])

    // 4. Refused launch resolves refused=true
    launchBehavior = 'refused'
    const attempt4 = await host.admit(dispatch)
    await expect(attempt4.start(sampleBoundary())).rejects.toThrow(DeviceWorkerHostError)
    expect(await attempt4.retirement).toMatchObject({ refused: true })

    // 5. Uncertain launch with reclamation resolves refused=true; without reclamation rejects
    launchBehavior = 'uncertain-reclaimed'
    const attempt5 = await host.admit(dispatch)
    await expect(attempt5.start(sampleBoundary())).rejects.toThrow(DeviceWorkerHostError)
    expect(await attempt5.retirement).toMatchObject({ refused: true })

    launchBehavior = 'uncertain-stuck'
    const attempt6 = await host.admit(dispatch)
    await expect(attempt6.start(sampleBoundary())).rejects.toThrow(DeviceWorkerHostError)
    await expect(attempt6.retirement).rejects.toThrow(DeviceWorkerHostError)

    // 6. Cancel before start resolves refused=true and blocks subsequent start
    const attempt7 = await host.admit(dispatch)
    await attempt7.cancel()
    expect(await attempt7.retirement).toMatchObject({ refused: true })
    await expect(attempt7.start(sampleBoundary())).rejects.toThrow(DeviceWorkerHostError)

    // 7. Win32 same-desktop isolation check rejects with context error and cancels job
    const winHost = makeHost('win32')
    launchBehavior = 'bad-win-context'
    const attempt8 = await winHost.admit(dispatch)
    await expect(attempt8.start(sampleBoundary())).rejects.toThrow(DeviceWorkerHostError)
    expect(cancelCount).toBeGreaterThan(0)
  })
})
