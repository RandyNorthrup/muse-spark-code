// Real-code workflow coverage for src/core/connector/operations.ts,
// src/core/connector/approval.ts, and src/core/connector/audit.ts (zero mocks).
import { describe, expect, it } from 'vitest'
import { CONNECTOR_LIMITS } from '../../src/shared/constants'
import type { ConnectorCancelCause } from '../../src/shared/connector'
import { connectorTool, type ConnectorToolSpec } from '../../src/shared/connectorTools'
import {
  ApprovalLedger,
  bindingDigest,
  canonicalJson,
  type ApprovalBinding,
} from '../../src/core/connector/approval'
import { ConnectorAudit } from '../../src/core/connector/audit'
import { Operation, OperationTable } from '../../src/core/connector/operations'

const WRITE_TOOL: ConnectorToolSpec | undefined = connectorTool('muse_prompt_save')
const STOP_TOOL: ConnectorToolSpec | undefined = connectorTool('muse_stop')

describe('Connector operations state machine, approval ledger, and audit journal', () => {
  it('walks Operation transitions, writeAhead receipts, holds, cancellation, started-write protection, and OperationTable', async () => {
    let nowMs = 1_700_000_000_000
    let pendingCause: ConnectorCancelCause | undefined
    let isJournalOk = true
    const journaled: string[] = []
    const heldReleased: string[] = []

    const makeOp = (id: string, tool: ConnectorToolSpec | undefined = WRITE_TOOL) =>
      new Operation(id, tool, {
        now: () => nowMs,
        stopCause: () => pendingCause,
        journal: (_op, from, to, isRequired) => {
          journaled.push(`${from}->${to}:${String(isRequired)}`)
          return Promise.resolve(isJournalOk)
        },
        refusalOf: (cause) => ({
          reason: cause === 'expired' ? 'expired' : 'denied',
          message: `cancelled:${cause}`,
        }),
      })

    // 1. Receipted transitions require writeAhead unless toolClass is stop
    const op = makeOp('op-1')
    expect(op.move('admitted')).toBe(false)
    expect(op.move('settled', true)).toBe(false) // illegal edge received->settled
    expect(await op.writeAhead('admitted')).toBe(true)
    expect(op.move('admitted', true)).toBe(true)

    // holdWhile runs immediately when not in states, or defers until leaving
    op.holdWhile(['received'], () => {
      heldReleased.push('immediate')
    })
    op.holdWhile(['admitted', 'awaitingApproval'], () => {
      heldReleased.push('after-approval')
    })
    expect(heldReleased).toEqual(['immediate'])

    // Walk awaitingApproval -> approved -> dispatching -> settled
    expect(await op.writeAhead('awaitingApproval')).toBe(true)
    expect(op.move('awaitingApproval', true)).toBe(true)
    expect(op.view().state).toBe('awaitingApproval')

    expect(await op.writeAhead('approved')).toBe(true)
    expect(op.move('approved', true)).toBe(true)
    expect(heldReleased).toEqual(['immediate', 'after-approval'])

    expect(await op.writeAhead('dispatching')).toBe(true)
    expect(op.move('dispatching', true)).toBe(true)
    expect(op.view().state).toBe('running')

    // Started write cannot be cancelled; stop returns stopRequested
    expect(op.cancel('stop')).toBe(false)
    expect(op.stop()).toBe('stopRequested')

    // Settle and verify terminal idempotency
    op.result = { saved: true }
    expect(await op.writeAhead('settled')).toBe(true)
    expect(op.move('settled', true)).toBe(true)
    expect(op.isLive).toBe(false)
    expect(op.stop()).toBe('alreadyStopped')
    expect(op.view().state).toBe('completed')
    expect(await op.ended).toBe(op)

    // 2. Stop tool moves without writeAhead; pre-aborted signal & gate authority cancellation
    const stopOp = makeOp('op-stop', STOP_TOOL)
    expect(stopOp.move('admitted')).toBe(true)
    const controller = new AbortController()
    pendingCause = 'client'
    controller.abort()
    stopOp.attach(controller.signal)
    expect(stopOp.state).toBe('cancelled')
    stopOp.detach()

    pendingCause = 'expired'
    const expiredOp = makeOp('op-exp')
    expect(expiredOp.gate(['received'])).toBe(false)
    expect(expiredOp.view().state).toBe('expired')
    pendingCause = undefined

    // Refusal and failure helpers
    const refusedOp = makeOp('op-ref')
    expect(refusedOp.refuse({ reason: 'forbidden', message: 'no scope' }).reason).toBe('forbidden')
    const failedOp = makeOp('op-fail')
    expect(await failedOp.writeAhead('admitted')).toBe(true)
    failedOp.move('admitted', true)
    expect(failedOp.fail({ reason: 'unavailable', message: 'down' }).reason).toBe('unavailable')

    // 3. OperationTable idempotency, conflict, eviction of terminal op, and full live table
    const table = new OperationTable(2)
    expect(table.claim(op, 'req-1', 'dig-a')).toEqual({ kind: 'new' })
    expect(table.claim(makeOp('op-dup'), 'req-1', 'dig-a')).toEqual({ kind: 'same', operation: op })
    expect(table.claim(makeOp('op-bad'), 'req-1', 'dig-b')).toEqual({ kind: 'conflict' })

    const live1 = makeOp('op-live-1')
    live1.intentId = 'intent-1'
    expect(table.claim(live1, 'req-2', 'dig-2')).toEqual({ kind: 'new' })
    expect(table.byIntent('intent-1')).toBe(live1)
    expect(table.get('op-live-1')).toBe(live1)

    // Evicts terminal `op` to admit `live2`, then refuses `live3` because both entries are live
    const live2 = makeOp('op-live-2')
    expect(table.claim(live2, 'req-3', 'dig-3')).toEqual({ kind: 'new' })
    const live3 = makeOp('op-live-3')
    expect(table.claim(live3, 'req-4', 'dig-4')).toEqual({ kind: 'full' })

    // Failed writeAhead refuses transition
    isJournalOk = false
    expect(await live2.writeAhead('admitted')).toBe(false)
    expect(journaled.length).toBeGreaterThan(5)
    nowMs += 1000
  })

  it('enforces ApprovalLedger cryptographic binding, expiry, one-use consume, and bounded history', () => {
    let nowMs = 1_700_000_000_000
    const settled: string[] = []
    const ledger = new ApprovalLedger(
      () => nowMs,
      (id, outcome) => {
        settled.push(`${id}:${outcome}`)
      },
      1000,
      2,
    )

    expect(canonicalJson({ b: 1, a: [2, { d: undefined, c: 3 }] })).toBe('{"a":[2,{"c":3}],"b":1}')

    const binding: ApprovalBinding = {
      principal: 'client-a',
      grantGeneration: 1,
      workspaceId: 'ws-1',
      tool: 'muse_prompt_save',
      toolClass: 'write',
      payload: { title: 'One', body: 'Hello' },
      targetGeneration: 0,
      priceMicrousd: 0,
    }
    const view = {
      client: 'client-a',
      connectionId: 'conn-1',
      workspace: 'ws-1',
      tool: 'muse_prompt_save',
      toolClass: 'write' as const,
      generation: 0,
      priceMicrousd: 0,
      fields: [{ label: 'Title', value: 'One' }],
    }

    // 1. Open, list pending, reject wrong digest, approve, consume once, reject second consume
    const id1 = ledger.open(binding, view)
    const pending = ledger.pending()
    expect(pending).toHaveLength(1)
    const digest1 = pending[0]?.digest ?? ''
    expect(digest1).toBe(bindingDigest(binding, nowMs + 1000))
    expect(ledger.decide(id1, '0'.repeat(64), true)).toBe('refused')
    expect(ledger.decide(id1, digest1, true)).toBe('approved')
    expect(ledger.size).toBe(1)
    expect(ledger.consume(id1, binding)).toBe(true)
    expect(ledger.stateOf(id1)).toBe('consumed')
    expect(ledger.consume(id1, binding)).toBe(false)

    // 2. Changed payload on consume cancels instead of executing
    const id2 = ledger.open(binding, view)
    const d2 = ledger.pending()[0]?.digest ?? ''
    expect(ledger.decide(id2, d2, true)).toBe('approved')
    expect(ledger.consume(id2, { ...binding, payload: { title: 'Tampered', body: 'Hello' } })).toBe(
      false,
    )
    expect(ledger.stateOf(id2)).toBe('cancelled')

    // 3. Deny, expireDue, cancel, and cancelAll
    const id3 = ledger.open(binding, view)
    const d3 = ledger.pending()[0]?.digest ?? ''
    expect(ledger.decide(id3, d3, false)).toBe('denied')
    expect(ledger.stateOf(id3)).toBe('denied')
    // Bounded settled history (maxSettled = 2) evicted id1
    expect(ledger.stateOf(id1)).toBeUndefined()

    const id4 = ledger.open(binding, view)
    nowMs += 2000
    ledger.expireDue()
    expect(ledger.stateOf(id4)).toBe('expired')

    const id5 = ledger.open(binding, view)
    expect(ledger.cancel(id5)).toBe(true)
    expect(ledger.cancel('unknown')).toBe(false)

    const id6 = ledger.open(binding, view)
    expect(ledger.cancelAll()).toEqual([id6])
    expect(settled.length).toBeGreaterThanOrEqual(4)
  })

  it('records HMAC digests, durable lines, timeout hang isolation, and backlog tallying in ConnectorAudit', async () => {
    const lines: string[] = []
    let shouldFail = false
    let holdGate: Promise<undefined> | undefined

    const audit = new ConnectorAudit(
      {
        append: async (line) => {
          if (holdGate !== undefined) await holdGate
          if (shouldFail) throw new Error('disk error')
          lines.push(line)
        },
        key: () => Promise.resolve(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])),
      },
      'conn-audit-1',
      () => 1_700_000_000_000,
      (text) => text.replaceAll('secret', '[redacted]'),
      40,
    )

    // 1. Keyed HMAC digest is stable
    const h1 = await audit.digest({ b: 2, a: 1 })
    const h2 = await audit.digest({ a: 1, b: 2 })
    expect(h1).toBe(h2)
    expect(h1).toMatch(/^[a-f0-9]{64}$/)

    // 2. Durable record scrubs tool name and writes schema-valid JSONL
    expect(await audit.record({ event: 'admitted', tool: 'secret_tool' })).toBe(true)
    expect(lines[0]).toContain('[redacted]_tool')

    // 3. Failing append returns false cleanly
    shouldFail = true
    expect(await audit.record({ event: 'refused', reason: 'forbidden' })).toBe(false)
    shouldFail = false

    // 4. Hung append trips timeout, rejects further record() calls, tallies note() bursts, and flushes once released
    const gate = Promise.withResolvers<undefined>()
    holdGate = gate.promise
    const releaseHold = () => {
      gate.resolve(undefined)
    }

    const isHungRecorded = await audit.record({ event: 'dispatching' })
    expect(isHungRecorded).toBe(false)
    expect(await audit.record({ event: 'settled' })).toBe(false)

    // While hung, repeated best-effort notes tally under one key instead of queuing memory
    for (let i = 0; i < CONNECTOR_LIMITS.auditBacklog + 3; i += 1) {
      audit.note({ event: 'transport', rpcCode: -32_600, callId: `c-${String(i)}` })
    }

    holdGate = undefined
    releaseHold()
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(
      lines.some((line) => line.includes(`"count":${String(CONNECTOR_LIMITS.auditBacklog + 3)}`)),
    ).toBe(true)
  })
})
