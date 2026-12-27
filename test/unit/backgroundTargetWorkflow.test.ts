// Real-code workflow coverage for ScheduleAgentSession and background target helpers
// (src/host/schedules/backgroundTarget.ts) over a real ModelApiHost AgentSession.
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SteerRefusedError } from '../../src/core/agent/agentBackend'
import {
  ScheduleAgentSession,
  type ScheduleContextSubmitter,
} from '../../src/host/schedules/backgroundTarget'
import type { ScheduleRunContext } from '../../src/shared/scheduleV2'
import { UI_TEXT } from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'
import { modelApiRig, savedSession } from './helpers/conversationPanel'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function runContext(runId: string): ScheduleRunContext {
  return {
    unattended: true,
    scheduleId: 'sched-bg-1',
    runId,
    grant: {
      rules: [],
      destinationIds: [],
      paidCapUsd: Usd.from(0).toAmount(),
    },
    creator: { kind: 'user' },
    mode: 'plan',
    depth: 0,
    allowAgentReschedule: false,
  }
}

describe('ScheduleAgentSession lifecycle, idle waits, steer/send guards, and disposal over real ModelApiHost', () => {
  it('tracks open/running state, waitUntilIdle, pre-aborted queueWhenIdle, steer refusal when idle, and closed refusal after dispose', async () => {
    const dir = await realpath(await roots.fresh('muse-bg-target-'))
    const rig = modelApiRig(path.join(dir, 'sessions'))
    const session = await savedSession(rig, dir, 'Scheduled background session')

    let submitCount = 0
    const contexts: ScheduleContextSubmitter = {
      submit: async (_sess, _ctx, dispatch) => {
        submitCount += 1
        return await dispatch()
      },
    }

    const controller = new AbortController()
    const agent = new ScheduleAgentSession(
      session,
      'modelApi',
      contexts,
      undefined,
      [],
      'idle',
      controller.signal,
    )

    expect(agent.sessionId).toBe(session.sessionId)
    expect(agent.isOpen()).toBe(true)
    expect(agent.isRunning()).toBe(false)

    // Idle session resolves waitUntilIdle immediately; aborted signal resolves false
    expect(await agent.waitUntilIdle(new AbortController().signal)).toBe(true)
    const aborted = new AbortController()
    aborted.abort(new Error('skip-fire'))
    expect(await agent.waitUntilIdle(aborted.signal)).toBe(false)

    // Pre-aborted queueWhenIdle returns undefined without dispatching
    expect(
      await agent.queueWhenIdle('Run check', runContext('run-abort'), aborted.signal),
    ).toBeUndefined()
    expect(submitCount).toBe(0)

    // Steering an idle session (no activeTurnId) throws SteerRefusedError
    await expect(agent.steer('Nudge', runContext('run-steer-idle'))).rejects.toBeInstanceOf(
      SteerRefusedError,
    )

    // Withdrawing unknown queued message returns false
    expect(await agent.withdraw('unknown-run')).toBe(false)

    // Active-turn session reports isRunning()=true and rejects send() while busy
    const busyAgent = new ScheduleAgentSession(
      session,
      'modelApi',
      contexts,
      'active-turn-1',
      [],
      'running',
    )
    expect(busyAgent.isRunning()).toBe(true)
    await expect(busyAgent.send('Overlap', runContext('run-overlap'))).rejects.toThrow(
      UI_TEXT.scheduleBusy,
    )
    // Aborting waitUntilIdle on a running session resolves false cleanly
    const waitAbort = new AbortController()
    const waitPromise = busyAgent.waitUntilIdle(waitAbort.signal)
    waitAbort.abort()
    expect(await waitPromise).toBe(false)
    busyAgent.dispose()

    // Aborting the parent signal disposes the session and refuses further sends/steers
    controller.abort()
    expect(agent.isOpen()).toBe(false)
    expect(await agent.waitUntilIdle(new AbortController().signal)).toBe(false)
    await expect(agent.send('After close', runContext('run-closed'))).rejects.toThrow(
      UI_TEXT.scheduleV2.messages.targetClosed,
    )
    await expect(agent.steer('After close', runContext('run-closed-2'))).rejects.toThrow(
      UI_TEXT.scheduleV2.messages.targetClosed,
    )

    await rig.host.close()
  })
})
