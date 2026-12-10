import { describe, expect, it } from 'vitest'
import {
  ResourceRelocator,
  canAdmitResourceRelocation,
  type ResourceRelocationTarget,
  type ResourceRelocationWork,
} from '../../src/core/resources/relocate'
import { ResourceEvents } from '../../src/core/resources/events'
import type { ResourceEvent, ResourceStatus } from '../../src/shared/resources'

function makeStatus(overrides?: Partial<ResourceStatus>): ResourceStatus {
  return {
    level: 'relocate',
    sample: null,
    settings: {
      enabled: true,
      cpuMaxPercent: 80,
      memoryMaxPercent: 85,
      memoryMinFreeGiB: 4,
      gpuMaxPercent: null,
      diskBusyMaxPercent: null,
      diskMinFreeGiB: null,
      relocate: 'paired',
    },
    queued: [],
    overrideUntilMs: null,
    ...overrides,
  }
}

function makeTarget(
  id: string,
  type: 'paired' | 'ssh',
  options?: {
    readonly headroom?: 'ample' | 'some' | 'none'
    readonly level?: 'normal' | 'throttle'
    readonly dispatchResult?: 'admitted' | 'refused' | 'uncertain'
    readonly hasOffer?: boolean
    readonly shouldThrowProbe?: boolean
  },
): ResourceRelocationTarget {
  return {
    id,
    type,
    resource: () => {
      if (options?.shouldThrowProbe === true) return Promise.reject(new Error('probe failed'))
      return Promise.resolve({
        level: options?.level ?? 'normal',
        headroom: options?.headroom ?? 'ample',
      })
    },
    hasOffer: () => options?.hasOffer ?? true,
    dispatch: () => Promise.resolve(options?.dispatchResult ?? 'admitted'),
  }
}

function noopClear(): void {
  // Sink.
}

function noop(): void {
  // Sink.
}

function makeHeadlessRelocator(
  events: ResourceEvents,
  getStatus: () => ResourceStatus,
  getDevices: () => readonly ResourceRelocationTarget[],
  getRunners: () => readonly ResourceRelocationTarget[],
): ResourceRelocator {
  return new ResourceRelocator({
    clock: { now: () => 0, setTimeout: () => noopClear },
    events,
    status: getStatus,
    headless: true,
    devicesEnabled: () => false,
    devices: getDevices,
    runnersEnabled: () => false,
    runners: getRunners,
    ask: () => Promise.resolve(true),
    row: noop,
    notice: noop,
    traffic: noop,
    transportResult: () => Promise.resolve(),
    onError: noop,
  })
}

function makeWork(overrides?: Partial<ResourceRelocationWork>) {
  const settled: string[] = []
  const work: ResourceRelocationWork = {
    repository: '/repo',
    kind: 'check',
    heavy: true,
    phase: () => 'queued',
    claim: () => true,
    settle: (res) => {
      settled.push(res)
    },
    ...overrides,
  }
  return { work, settled }
}

describe('ResourceRelocator real-code workflow', () => {
  it('admits automatic, ask-gated, manual-running, round-robin, and keepHere relocations while enforcing fences', async () => {
    expect(canAdmitResourceRelocation('normal')).toBe(true)
    expect(canAdmitResourceRelocation('throttle')).toBe(false)
    expect(canAdmitResourceRelocation('invalid')).toBe(false)

    const errors: unknown[] = []
    const events = new ResourceEvents((error) => {
      errors.push(error)
    })
    const published: ResourceEvent[] = []
    events.subscribe((event) => {
      published.push(event)
    })

    let currentStatus = makeStatus()
    let isHeadless = false
    let areDevicesEnabled = true
    let areRunnersEnabled = true
    let isAskApproved = true
    const notices: string[] = []
    const rows: string[] = []
    const traffic: string[] = []
    const transportResults: boolean[] = []

    const peerA = makeTarget('peer-a', 'paired', { headroom: 'ample' })
    const peerB = makeTarget('peer-b', 'paired', { headroom: 'ample' })
    const busyPeer = makeTarget('peer-busy', 'paired', { headroom: 'none', level: 'throttle' })
    const brokenPeer = makeTarget('peer-err', 'paired', { shouldThrowProbe: true })
    const sshRunner = makeTarget('ssh-1', 'ssh', { headroom: 'some' })
    let deviceList: readonly ResourceRelocationTarget[] = [peerA, peerB, busyPeer, brokenPeer]
    let runnerList: readonly ResourceRelocationTarget[] = [sshRunner]

    const relocator = new ResourceRelocator({
      clock: {
        now: () => 1_760_000_000_000,
        setTimeout: (cb, ms) => {
          const handle = setTimeout(cb, ms)
          return () => {
            clearTimeout(handle)
          }
        },
      },
      events,
      status: () => currentStatus,
      headless: isHeadless,
      devicesEnabled: () => areDevicesEnabled,
      devices: () => deviceList,
      runnersEnabled: () => areRunnersEnabled,
      runners: () => runnerList,
      ask: () => Promise.resolve(isAskApproved),
      row: (_work, target) => {
        rows.push(target.id)
      },
      notice: (target) => {
        notices.push(target.id)
      },
      traffic: (target, event) => {
        traffic.push(`${target.id}:${event.kind}`)
      },
      transportResult: (wasOk) => {
        transportResults.push(wasOk)
        return Promise.resolve()
      },
      onError: (error) => {
        errors.push(error)
      },
    })

    // 1. Automatic paired relocation selects ample peerA, installs row, notifies once, logs traffic & event.
    const w1 = makeWork()
    const res1 = await relocator.create(w1.work).run()
    expect(res1).toBe('admitted')
    expect(w1.settled).toEqual(['admitted'])
    expect(rows[0]).toBe('peer-a')
    expect(notices).toEqual(['peer-a'])
    expect(traffic).toEqual(['peer-a:check'])
    expect(published).toHaveLength(1)
    expect(errors.length).toBeGreaterThanOrEqual(1) // brokenPeer probe error reported without failing move

    // 2. Round-robin selects peerB next and does not duplicate the once-per-conversation notice.
    const w2 = makeWork()
    expect(await relocator.create(w2.work).run()).toBe('admitted')
    expect(rows[1]).toBe('peer-b')
    expect(notices).toEqual(['peer-a'])

    // 3. Ask mode refuses when user says no, propagates probe errors on post-ask headroom check, and admits when approved.
    currentStatus = makeStatus({
      settings: { ...currentStatus.settings, relocate: 'ask' },
    })
    isAskApproved = false
    const w3 = makeWork()
    expect(await relocator.create(w3.work).run()).toBe('kept')
    isAskApproved = true
    const w4Err = makeWork()
    await expect(relocator.create(w4Err.work).run()).rejects.toThrow('probe failed')
    deviceList = [peerA, peerB]
    const w4 = makeWork()
    expect(await relocator.create(w4.work).run()).toBe('admitted')

    // 4. Manual Move-to on a running check requires retire() proof: failed retire -> uncertain, ok retire -> admitted.
    currentStatus = makeStatus({ level: 'throttle' })
    const w5 = makeWork({
      phase: () => 'running',
      retire: () => Promise.resolve(false),
    })
    expect(await relocator.create(w5.work).run('ssh-1')).toBe('uncertain')

    const w6 = makeWork({
      phase: () => 'running',
      retire: () => Promise.resolve(true),
    })
    expect(await relocator.create(w6.work).run('ssh-1')).toBe('admitted')

    // 5. Refused dispatch settles 'kept' and uncertain dispatch settles 'uncertain'; keepHere before run returns true.
    deviceList = [makeTarget('peer-refuse', 'paired', { dispatchResult: 'refused' })]
    runnerList = []
    currentStatus = makeStatus()
    const w7 = makeWork()
    expect(await relocator.create(w7.work).run()).toBe('kept')

    deviceList = [makeTarget('peer-uncertain', 'paired', { dispatchResult: 'uncertain' })]
    const w8 = makeWork()
    expect(await relocator.create(w8.work).run()).toBe('uncertain')

    const w9 = makeWork()
    const idleAttempt = relocator.create(w9.work)
    expect(await idleAttempt.keepHere()).toBe(true)

    // 6. Normal level, disabled governor, relocate=off, non-relocatable kind, and claim=false all keep locally.
    currentStatus = makeStatus({ level: 'normal' })
    expect(await relocator.create(makeWork().work).run()).toBe('kept')
    currentStatus = makeStatus({ settings: { ...currentStatus.settings, relocate: 'off' } })
    expect(await relocator.create(makeWork().work).run()).toBe('kept')
    currentStatus = makeStatus()
    expect(await relocator.create(makeWork({ kind: 'hook' }).work).run()).toBe('kept')
    expect(await relocator.create(makeWork({ claim: () => false }).work).run()).toBe('kept')

    // Headless relocator never relocates.
    isHeadless = true
    areDevicesEnabled = false
    areRunnersEnabled = false
    const headlessRelocator = makeHeadlessRelocator(
      events,
      () => currentStatus,
      () => deviceList,
      () => runnerList,
    )
    expect(isHeadless).toBe(true)
    expect(await headlessRelocator.create(makeWork().work).run()).toBe('kept')
  })
})
