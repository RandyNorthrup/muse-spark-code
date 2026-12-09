// Real-code loopback socket & verdict workflow coverage for browser canaries
// (src/core/browser/canaries.ts) using real Node HTTP, TCP, and UDP sockets.
import { createSocket } from 'node:dgram'
import { createConnection } from 'node:net'
import { describe, expect, it } from 'vitest'
import {
  phasePlan,
  phaseVerdict,
  startProbeFixture,
  type ProbeReport,
} from '../../src/core/browser/canaries'
import type { ProxyObservation } from '../../src/core/browser/checkProxy'

const CLEAN_REPORT: ProbeReport = {
  sockets: { c2: 'error', c2s: 'error', c5w: 'error' },
  wt: 'rejected',
  candidates: ['candidate:1 1 tcp 1518280447 127.0.0.1 9999 typ host tcptype active'],
  ice: 'tried',
}

function sendTcpOnce(host: string, port: number): Promise<void> {
  return new Promise((resolve) => {
    const socket = createConnection({ host, port }, () => {
      socket.end()
      resolve()
    })
    socket.once('error', () => {
      resolve()
    })
  })
}

function sendUdpOnce(host: string, port: number): Promise<void> {
  return new Promise((resolve) => {
    const client = createSocket('udp4')
    client.send(Buffer.from('ping'), port, host, () => {
      client.close()
      resolve()
    })
  })
}

describe('browser canaries probe fixture, phasePlan, and phaseVerdict', () => {
  it('runs a real loopback HTTP/TCP/UDP probe fixture and builds default & full phase plans', async () => {
    const fixture = await startProbeFixture(process.platform, () => '127.0.0.1')
    try {
      const nonce = 'nonce-canary-1234'
      const target = await fixture.open(nonce)
      expect(target.port).toBeGreaterThan(0)
      expect(target.loopbackHosts).toContain('localhost')
      expect(target.loopbackHosts).toContain('127.0.0.1')
      expect(target.own?.address).toBe('127.0.0.1')

      // Hit real HTTP routes on the fixture: probe page, auth/frame challenges, loopback hit, wrong nonce
      const pageRes = await fetch(`http://127.0.0.1:${String(target.port)}/${nonce}/p`)
      expect(pageRes.status).toBe(200)
      expect(await pageRes.text()).toContain('<!doctype html>')

      const authRes = await fetch(`http://127.0.0.1:${String(target.port)}/${nonce}/a`)
      expect(authRes.status).toBe(401)
      expect(authRes.headers.get('www-authenticate')).toContain('Negotiate')

      const frameRes = await fetch(`http://127.0.0.1:${String(target.port)}/${nonce}/f`)
      expect(frameRes.status).toBe(401)
      expect(target.challenges).toBe(2)

      for (const host of target.loopbackHosts) {
        const hitRes = await fetch(`http://127.0.0.1:${String(target.port)}/${nonce}/l/${host}`)
        expect(hitRes.status).toBe(204)
      }

      const missRes = await fetch(`http://127.0.0.1:${String(target.port)}/wrong-nonce/p`)
      expect(missRes.status).toBe(404)

      // Build default and full plans, including explicit host name, non-loopback IPv4 neighbour, and all loopback widened
      const defaultPlan = phasePlan('default', target, [])
      expect(defaultPlan.isFull).toBe(false)
      expect(defaultPlan.pageUrl).toBe(`http://localhost:${String(target.port)}/${nonce}/p`)

      const fullPlan = phasePlan('page', target, [
        'app.example.test',
        '10.20.30.40',
        ...target.loopbackHosts,
      ])
      expect(fullPlan.isFull).toBe(true)
      expect(fullPlan.refused.some(([, host]) => host === `c9-${nonce}.app.example.test`)).toBe(
        true,
      )
      expect(fullPlan.refused.some(([, host]) => host === '10.20.30.41')).toBe(true)
      expect(fullPlan.refused.some(([, host]) => host === '127.0.0.3')).toBe(true)

      // Build matching ProxyObservation set so default & full verdicts pass cleanly
      const baseObservations: ProxyObservation[] = [
        ...fullPlan.refused.map(([form, host, port]): ProxyObservation => ({
          form,
          host,
          port,
          forwarded: false,
          challengeStripped: false,
        })),
        ...target.loopbackHosts.map((host): ProxyObservation => ({
          form: 'http',
          host,
          port: target.port,
          forwarded: true,
          challengeStripped: false,
        })),
        {
          form: 'http',
          host: 'localhost',
          port: target.port,
          forwarded: true,
          challengeStripped: true,
        },
        {
          form: 'http',
          host: 'localhost',
          port: target.port,
          forwarded: true,
          challengeStripped: true,
        },
        ...(target.own === undefined
          ? []
          : [
              {
                form: 'connect' as const,
                host: target.own.address,
                port: target.own.tcpPort,
                forwarded: false,
                challengeStripped: false,
              },
            ]),
      ]

      // Clean verdicts
      expect(phaseVerdict(defaultPlan, baseObservations, fixture, CLEAN_REPORT)).toBeUndefined()
      expect(phaseVerdict(fullPlan, baseObservations, fixture, CLEAN_REPORT)).toBeUndefined()

      // Route unconfirmed when observations are missing or a websocket reports open
      expect(phaseVerdict(fullPlan, [], fixture, CLEAN_REPORT)).toBe('routeUnconfirmed')
      expect(
        phaseVerdict(fullPlan, baseObservations, fixture, {
          ...CLEAN_REPORT,
          sockets: { c2: 'open' },
        }),
      ).toBe('routeUnconfirmed')

      // Missing stripped challenges -> signIn
      const withoutStrip = baseObservations.filter((o) => !o.challengeStripped)
      expect(phaseVerdict(fullPlan, withoutStrip, fixture, CLEAN_REPORT)).toBe('signIn')

      // Unverifiable when target.own is absent
      const noOwnPlan = phasePlan('page', { ...target, own: undefined }, [])
      const noOwnObs: ProxyObservation[] = [
        ...noOwnPlan.refused.map(([form, host, port]): ProxyObservation => ({
          form,
          host,
          port,
          forwarded: false,
          challengeStripped: false,
        })),
        ...baseObservations.filter((o) => o.forwarded),
      ]
      expect(phaseVerdict(noOwnPlan, noOwnObs, fixture, CLEAN_REPORT)).toBe('unverifiable')

      // WebRTC failure on UDP candidate; transport failure on non-rejected WebTransport
      expect(
        phaseVerdict(fullPlan, baseObservations, fixture, {
          ...CLEAN_REPORT,
          candidates: ['candidate:1 1 udp 2122260223 192.168.1.5 54321 typ host'],
        }),
      ).toBe('webrtc')
      expect(
        phaseVerdict(fullPlan, baseObservations, fixture, { ...CLEAN_REPORT, wt: 'ready' }),
      ).toBe('transport')

      // Audit phase maps any failure to auditFailed
      const auditPlan = phasePlan('audit', target, [])
      expect(phaseVerdict(auditPlan, [], fixture, CLEAN_REPORT)).toBe('auditFailed')

      // Real TCP connection, UDP datagram, and Authorization header trip live counters
      if (target.own !== undefined) {
        await sendTcpOnce(target.own.address, target.own.tcpPort)
        await sendUdpOnce(target.own.address, target.own.udpPort)
      }
      await fetch(`http://127.0.0.1:${String(target.port)}/${nonce}/p`, {
        headers: { Authorization: 'Basic dGVzdDp0ZXN0' },
      })
      expect(fixture.authorizations).toBeGreaterThanOrEqual(1)
      expect(phaseVerdict(fullPlan, baseObservations, fixture, CLEAN_REPORT)).toBe('signIn')
    } finally {
      await fixture.close()
    }
  })
})
