import { describe, expect, it } from 'vitest'
import {
  QuestionRegistry,
  questionDeferSeconds,
  type QuestionRequest,
} from '../../src/core/questions/registry'
import { questionAnswerText } from '../../src/core/questions/lateAnswer'
import { createQuestionStore } from '../../src/runtime/questions/questionStore'
import type { OpenQuestion, OpenQuestionsSnapshot } from '../../src/shared/questions'
import {
  OPEN_QUESTIONS_MAX,
  QUESTION_DEFER_DEFAULT_SECONDS,
  UI_TEXT,
} from '../../src/shared/constants'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function sampleQuestion(id: string, prompt: string): QuestionRequest {
  return {
    userInputId: id,
    itemId: `item-${id}`,
    turnId: `turn-${id}`,
    questions: [
      {
        id: 'q1',
        header: 'Confirm',
        question: prompt,
        selection: { mode: 'single', minSelections: 1, maxSelections: 1 },
        options: [
          { label: 'Yes', description: 'Proceed' },
          { label: 'No', description: 'Cancel' },
        ],
      },
    ],
  }
}

describe('QuestionRegistry real disk-store lifecycle, deferral, late delivery, and expiration', () => {
  it('validates defer seconds and runs register, defer, answer, dismiss, takeDismissals, endTurn, and remove over disk store', async () => {
    expect(questionDeferSeconds(0)).toBe(0)
    expect(questionDeferSeconds(45)).toBe(45)
    expect(questionDeferSeconds(-1)).toBe(QUESTION_DEFER_DEFAULT_SECONDS)
    expect(questionDeferSeconds(1.5)).toBe(QUESTION_DEFER_DEFAULT_SECONDS)

    const dir = await roots.fresh('muse-qreg-')
    const store = createQuestionStore(dir)
    let now = 1_700_000_000_000
    const snapshots: OpenQuestionsSnapshot[] = []
    const deferredIds: string[] = []
    const replies: { id: string; reply: unknown }[] = []
    const delivered: unknown[] = []
    const expiredBatches: (readonly OpenQuestion[])[] = []
    let failures = 0
    let deliverOutcome: 'taken' | 'notTaken' | 'uncertain' = 'taken'
    const scheduled: { delay: number; fn: () => void; isCancelled: boolean }[] = []

    const makeRegistry = () =>
      new QuestionRegistry('sess-1', 'museCode', {
        store,
        now: () => now,
        setTimer: (delay, fn) => {
          const entry = { delay, fn, isCancelled: false }
          scheduled.push(entry)
          return () => {
            entry.isCancelled = true
          }
        },
        deferQuestions: (id) => {
          deferredIds.push(id)
          return Promise.resolve()
        },
        deliver: (text) => {
          delivered.push(text)
          return Promise.resolve(deliverOutcome)
        },
        formatAnswer: questionAnswerText,
        reply: (id, reply) => {
          replies.push({ id, reply })
          return Promise.resolve()
        },
        changed: (snap) => {
          snapshots.push(snap)
        },
        failed: () => {
          failures += 1
        },
        onExpired: (expired) => {
          expiredBatches.push(expired)
        },
      })

    const reg = makeRegistry()
    await reg.ready()

    // Register waiting question, verify idempotent re-register and immediate waiting answer
    const q1 = await reg.register(sampleQuestion('u1', 'Deploy to staging?'), 30)
    expect(q1.state).toBe('waiting')
    const q1Again = await reg.register(sampleQuestion('u1', 'Deploy to staging?'), 30)
    expect(q1Again.userInputId).toBe('u1')

    const liveOutcome = await reg.answer('u1', {
      answers: [{ questionId: 'q1', selectedLabel: 'Yes' }],
    })
    expect(liveOutcome).toBe('taken')
    expect(replies).toHaveLength(1)
    expect(reg.snapshot().questions).toHaveLength(0)

    // Register second question, defer it, test notTaken rollback on late delivery, then taken
    now += 1000
    await reg.register(sampleQuestion('u2', 'Run full test suite?'), 15)
    await reg.defer('u2')
    expect(deferredIds).toContain('u2')
    expect(reg.snapshot().questions[0]?.state).toBe('open')

    // Cancelling an already-open card is refused
    await expect(reg.answer('u2', undefined)).rejects.toThrow(UI_TEXT.questionCancelFailed)

    deliverOutcome = 'notTaken'
    const rolledBack = await reg.answer('u2', {
      answers: [{ questionId: 'q1', selectedLabel: 'No' }],
    })
    expect(rolledBack).toBe('notTaken')
    expect(reg.snapshot().questions.find((q) => q.userInputId === 'u2')?.state).toBe('open')

    deliverOutcome = 'taken'
    const lateTaken = await reg.answer('u2', {
      answers: [{ questionId: 'q1', selectedLabel: 'Yes' }],
    })
    expect(lateTaken).toBe('taken')
    expect(delivered.length).toBeGreaterThanOrEqual(2)

    // Register & dismiss -> takeDismissals restores on notTaken, consumes on taken
    now += 1000
    await reg.register(sampleQuestion('u3', 'Keep temp files?'), 10)
    await reg.defer('u3')
    await reg.dismiss('u3')
    const taken1 = await reg.takeDismissals()
    expect(taken1.text).toContain('u3')
    await taken1.finish('notTaken')
    expect(reg.snapshot().questions.find((q) => q.userInputId === 'u3')?.state).toBe('dismissed')
    const taken2 = await reg.takeDismissals()
    await taken2.finish('taken')
    expect(reg.snapshot().questions.find((q) => q.userInputId === 'u3')).toBeUndefined()

    // Register & settle outcomes + endTurn (normal opens waiting and increments reminder; stopped cancels)
    now += 1000
    await reg.register(sampleQuestion('u4', 'Pick target?'), 0)
    const reminder = await reg.endTurn('turn-u4', false, false)
    expect(reminder?.userInputId).toBe('u4')
    expect(reg.snapshot().questions.find((q) => q.userInputId === 'u4')?.state).toBe('open')

    now += 1000
    await reg.register(sampleQuestion('u5', 'Stop me?'), 0)
    await reg.endTurn('turn-u5', true, false)
    expect(reg.snapshot().questions.find((q) => q.userInputId === 'u5')).toBeUndefined()

    // Overflowing OPEN_QUESTIONS_MAX expires oldest open cards and triggers onExpired
    for (let i = 0; i < OPEN_QUESTIONS_MAX + 1; i += 1) {
      now += 1000
      const id = `overflow-${String(i)}`
      await reg.register(sampleQuestion(id, `Overflow question ${String(i)}?`), 10)
      await reg.defer(id)
    }
    expect(expiredBatches.length).toBeGreaterThan(0)

    // Reopening a second registry on the same disk store reloads persisted questions cleanly
    reg.dispose()
    await expect(reg.dismiss('u4')).rejects.toThrow(UI_TEXT.questionAnswerFailed)
    const reloaded = makeRegistry()
    await reloaded.ready()
    expect(reloaded.snapshot().questions.length).toBeGreaterThan(0)
    await reloaded.remove()
    expect(reloaded.snapshot().questions).toHaveLength(0)
    expect(failures).toBe(0)
  })
})
