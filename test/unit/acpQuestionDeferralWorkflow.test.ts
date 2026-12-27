// Real-code workflow coverage for AcpQuestionDeferral (src/acp/questionDeferral.ts)
// wired to the real createRuntimeQuestionRegistry (src/runtime/questions/acpRegistry.ts)
// over a real disk QuestionStore and real ModelApiHost AgentSession.
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AcpQuestionDeferral } from '../../src/acp/questionDeferral'
import { createRuntimeQuestionRegistry } from '../../src/runtime/questions/acpRegistry'
import type { AgentEvent } from '../../src/shared/agentEvents'
import { UI_TEXT } from '../../src/shared/constants'
import { fill } from '../../src/shared/l10n/text'
import type {
  QuestionClock,
  QuestionDelivery,
  QuestionDeliveryOutcome,
} from '../../src/shared/questions'
import { modelApiRig, savedSession } from './helpers/conversationPanel'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()
const noop = () => undefined

type QuestionRequestedEvent = Extract<AgentEvent, { type: 'questionRequested' }>

function makeQuestionEvent(id: string, prompt: string): QuestionRequestedEvent {
  return {
    type: 'questionRequested',
    userInputId: id,
    itemId: `item-${id}`,
    questions: [
      {
        id: 'choice',
        header: 'Choice',
        question: prompt,
        selection: { mode: 'single' },
        options: [{ label: 'Alpha' }, { label: 'Beta' }],
      },
    ],
  }
}

describe('AcpQuestionDeferral with real createRuntimeQuestionRegistry and disk store', () => {
  it('defers questions without forms, lists, handles /questions & /answer commands, queues idle answers, and settles on turn end', async () => {
    const dir = await realpath(await roots.fresh('muse-acp-qdef-'))
    const rig = modelApiRig(path.join(dir, 'sessions'))
    const session = await savedSession(rig, dir, 'ACP questions session')
    const notices: string[] = []
    let failureCount = 0
    let currentTurnId: string | undefined = 'turn-1'
    let isReleased = false
    const delivered: QuestionDelivery[] = []
    const timers: (() => void)[] = []
    let onTimerSet: ((cb: () => void) => void) | undefined
    let nowMs = 1_770_000_000_000
    const clock: QuestionClock = {
      now: () => nowMs,
      setTimer: (_ms, cb) => {
        timers.push(cb)
        onTimerSet?.(cb)
        return noop
      },
    }

    const holder: { deferral: AcpQuestionDeferral | undefined } = { deferral: undefined }
    const registry = createRuntimeQuestionRegistry(
      {
        session,
        clock,
        deliver: async (msg): Promise<QuestionDeliveryOutcome> => {
          delivered.push(msg)
          return holder.deferral === undefined ? 'notTaken' : await holder.deferral.deliver(msg)
        },
        notice: (text) => {
          notices.push(text)
        },
      },
      path.join(dir, 'questions'),
      'modelApi',
      () => {
        failureCount += 1
      },
    )
    await registry.load()

    const deferral = new AcpQuestionDeferral({
      registry,
      clock,
      seconds: 30,
      session,
      notice: (text) => {
        notices.push(text)
      },
      turn: () => ({
        isReleased,
        isCancelled: false,
        turnId: currentTurnId,
        starting: undefined,
      }),
      failed: () => {
        failureCount += 1
      },
    })
    holder.deferral = deferral

    // Empty list before any open question
    expect(deferral.list()).toBe(UI_TEXT.questionNoOpen)
    expect(await deferral.command('/questions')).toBe(UI_TEXT.questionNoOpen)
    expect(await deferral.command('/not-a-command')).toBe(UI_TEXT.acpQuestionAnswerUsage)

    // ask with undefined request defers immediately (even with seconds > 0)
    await deferral.ask(makeQuestionEvent('q-1', 'Pick a target?'), undefined, 'turn-1')
    expect(notices.some((n) => n.includes('1'))).toBe(true)

    const listed = await deferral.command('/questions')
    expect(listed).toContain('Pick a target?')
    expect(listed).toContain('Choice')

    // Answering unknown number reports not-found
    const missing = await deferral.command('/answer 99 yes')
    expect(missing).toBe(fill(UI_TEXT.acpQuestionNotFound, { number: '99' }))

    // Answer open question #1 while idle -> queued durably on disk!
    currentTurnId = undefined
    const queuedReply = await deferral.command('/answer 1 Alpha please')
    expect(queuedReply).toBe(UI_TEXT.acpQuestionAnswerQueued)
    expect(delivered).toHaveLength(1)

    const lease = await registry.peekQueued()
    expect(lease).toBeDefined()
    if (lease !== undefined) {
      expect(lease.parts.length).toBeGreaterThan(0)
      await registry.releaseQueued(lease.token)
      const secondLease = await registry.peekQueued()
      expect(secondLease).toBeDefined()
      if (secondLease !== undefined) {
        await registry.commitQueued(secondLease.token)
      }
    }
    deferral.sentQueued()
    expect(notices).toContain(UI_TEXT.announceLateAnswerSent)

    // Second question with a form that accepts an answer before deadline
    nowMs += 5000
    await deferral.ask(
      makeQuestionEvent('q-2', 'Choose flavour?'),
      () => Promise.resolve({ action: 'accept', content: { choice: 'Beta' } }),
      'turn-2',
    )

    // Third question with a form that stays pending while timer fires deferral, then answers late
    const formGate = Promise.withResolvers<{ action: 'accept'; content: { choice: string } }>()
    const timerReady = Promise.withResolvers<() => void>()
    onTimerSet = (cb) => {
      onTimerSet = undefined
      timerReady.resolve(cb)
    }
    const ask3 = deferral.ask(
      makeQuestionEvent('q-3', 'Late choice?'),
      () => formGate.promise,
      'turn-2',
    )
    const timer = await timerReady.promise
    timer()
    await registry.flush()
    formGate.resolve({ action: 'accept', content: { choice: 'Alpha' } })
    await ask3

    // Fourth question whose form rejects -> fails closed and increments failed counter
    await deferral.ask(
      makeQuestionEvent('q-4', 'Broken form?'),
      () => Promise.reject(new Error('client closed form')),
      'turn-3',
    )
    expect(failureCount).toBeGreaterThanOrEqual(1)

    // Turn end with cancelled vs non-cancelled, released turn deliver refusal, settled, dispose
    await deferral.turnEnded(false)
    await deferral.turnEnded(true)
    isReleased = true
    expect(
      await deferral.deliver({
        sessionId: session.sessionId,
        userInputId: 'q-9',
        text: 'late',
        displayText: 'late',
      }),
    ).toBe('notTaken')
    deferral.settled('q-2', 'answered')
    deferral.dispose()
    expect(await deferral.answer(1, 'after dispose')).toBe(
      fill(UI_TEXT.acpQuestionNotFound, { number: '1' }),
    )
    await registry.flush()
    await rig.host.close()
  })
})
