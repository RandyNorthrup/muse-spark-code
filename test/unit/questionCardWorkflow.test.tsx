// @vitest-environment jsdom
// Real-code React UI workflow coverage for src/webview/components/QuestionCard.tsx:
// single/multiple/free-text questions, maxSelections enforcement, multi-tab switching,
// ExplainForm, Countdown, QuestionMarker, QuestionOutcome, QuestionView, and settled states.
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { QuestionAnswer } from '../../src/shared/agentEvents'
import { UI_TEXT } from '../../src/shared/constants'
import type { QuestionState } from '../../src/shared/questions'
import {
  QuestionCard,
  QuestionOutcome,
  QuestionView,
} from '../../src/webview/components/QuestionCard'
import { QuestionSurface } from '../../src/webview/components/QuestionSurface'
import type { PendingElicitation, PendingQuestion } from '../../src/webview/state/uiState'
import { questionFixture } from './helpers/questions/fixtures'

const noop = (): void => undefined

function multiQuestion(): PendingQuestion {
  return {
    ...questionFixture({
      userInputId: 'q-multi',
      state: 'waiting',
      deadlineAt: Date.now() + 30_000,
      deferredAt: undefined,
      questions: [
        {
          id: 'single-q',
          header: 'Framework',
          question: 'Pick one framework',
          selection: { mode: 'single' },
          options: [
            { label: 'React', description: 'UI library' },
            { label: 'Solid', description: 'Fine-grained' },
          ],
        },
        {
          id: 'multi-q',
          header: 'Targets',
          question: 'Pick up to two targets',
          selection: { mode: 'multiple', minSelections: 1, maxSelections: 2 },
          options: [{ label: 'Web' }, { label: 'Node' }, { label: 'Desktop' }],
        },
        {
          id: 'free-q',
          header: 'Notes',
          question: 'Any extra notes?',
          selection: { mode: 'single' },
          options: [],
        },
      ],
    }),
  }
}

describe('QuestionCard, QuestionOutcome, and QuestionView workflows', () => {
  it('completes multi-tab single, multiple (with maxSelections cap), Other, and free-text answers', () => {
    const submitted: { id: string; answers: readonly QuestionAnswer[] }[] = []
    const cancelled: string[] = []

    render(
      <QuestionSurface sessionId="session-1" navigation={undefined} onDismiss={noop}>
        <QuestionCard
          question={multiQuestion()}
          isDockCard
          isDockActive
          onAnswer={(id, answers) => {
            submitted.push({ id, answers })
          }}
          onCancel={(id) => {
            cancelled.push(id)
          }}
          onClarify={noop}
        />
      </QuestionSurface>,
    )

    const submit = screen.getByRole('button', { name: UI_TEXT.questionSubmit })
    expect(submit.hasAttribute('disabled')).toBe(true)

    // Tab 1: pick radio option then switch to Other free text
    fireEvent.click(screen.getByLabelText(/React/))
    fireEvent.click(screen.getByLabelText(UI_TEXT.questionOther))
    const otherInput = screen.getByLabelText(`${UI_TEXT.questionOther}: Framework`)
    fireEvent.change(otherInput, { target: { value: 'Svelte' } })

    // Tab 2: pick Web + Node, try Desktop (blocked by maxSelections=2), toggle Node off, pick Desktop
    fireEvent.click(screen.getByRole('tab', { name: /Targets/ }))
    const webBox = screen.getByLabelText('Web')
    const nodeBox = screen.getByLabelText('Node')
    const desktopBox = screen.getByLabelText('Desktop')
    fireEvent.click(webBox)
    fireEvent.click(nodeBox)
    fireEvent.click(desktopBox)
    expect((desktopBox as HTMLInputElement).checked).toBe(false)
    fireEvent.click(nodeBox)
    fireEvent.click(desktopBox)
    expect((desktopBox as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByLabelText(UI_TEXT.questionOther))
    fireEvent.change(screen.getByLabelText(`${UI_TEXT.questionOther}: Targets`), {
      target: { value: 'CLI' },
    })

    // Tab 3: free-text only question
    fireEvent.click(screen.getByRole('tab', { name: /Notes/ }))
    fireEvent.change(screen.getByLabelText(`${UI_TEXT.questionOther}: Notes`), {
      target: { value: 'Keep bundle small' },
    })

    expect(submit.hasAttribute('disabled')).toBe(false)
    fireEvent.click(submit)
    expect(submitted).toEqual([
      {
        id: 'q-multi',
        answers: [
          { questionId: 'single-q', freeText: 'Svelte' },
          { questionId: 'multi-q', selectedLabels: ['Web', 'Desktop'], freeText: 'CLI' },
          { questionId: 'free-q', freeText: 'Keep bundle small' },
        ],
      },
    ])

    // Cancel callback fires on waiting cards
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.questionCancel }))
    expect(cancelled).toEqual(['q-multi'])
  })

  it('supports Explain Instead flow, open fold/expand controls, markers, and elicitation views', () => {
    const clarified: { id: string; text: string }[] = []
    const openQuestion: PendingQuestion = {
      ...questionFixture({ userInputId: 'q-open', state: 'open' }),
    }

    const { rerender } = render(
      <QuestionSurface sessionId="session-1" navigation={undefined} onDismiss={noop}>
        <QuestionCard
          question={openQuestion}
          isDockCard
          isDockActive
          onAnswer={noop}
          onCancel={noop}
          onClarify={(id, text) => {
            clarified.push({ id, text })
          }}
        />
      </QuestionSurface>,
    )

    // Collapse then re-expand open card via summary buttons
    const collapseButton = screen.getByRole('button', { name: UI_TEXT.questionCollapse })
    fireEvent.click(collapseButton)
    const answerButton = screen.getByRole('button', { name: UI_TEXT.questionAnswer })
    fireEvent.click(answerButton)

    // Switch to ExplainForm, go Back, then re-open and send trimmed explanation
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.questionExplain }))
    const sendButton = screen.getByRole('button', { name: UI_TEXT.questionSendExplanation })
    expect(sendButton.hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.questionBackToChoices }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.questionExplain }))
    fireEvent.change(screen.getByLabelText(UI_TEXT.questionExplainLabel), {
      target: { value: '  Use the existing module  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.questionSendExplanation }))
    expect(clarified).toEqual([{ id: 'q-open', text: 'Use the existing module' }])

    // Non-dock open question renders QuestionMarker; elicitation renders marker too
    const elicitation: PendingElicitation = {
      elicitationId: 'elic-1',
      server: 'mcp-server',
      message: 'Provide credentials',
      fields: [],
    }
    rerender(
      <QuestionSurface sessionId="session-1" navigation={undefined} onDismiss={noop}>
        <QuestionView
          question={openQuestion}
          isDockCard={false}
          onAnswer={noop}
          onCancel={noop}
          onClarify={noop}
        />
        <QuestionView elicitation={elicitation} />
      </QuestionSurface>,
    )
    expect(screen.getByRole('group', { name: 'Colour' })).toBeTruthy()
    expect(screen.getByRole('group', { name: 'mcp-server' })).toBeTruthy()
  })

  it('renders every settled QuestionCard state and QuestionOutcome variant', () => {
    const settledStates: readonly QuestionState[] = [
      'answered',
      'answeredLater',
      'answeredOnReask',
      'clarified',
      'cancelled',
      'dismissed',
      'expired',
    ]

    render(
      <div>
        {settledStates.map((state) => (
          <QuestionCard
            key={state}
            question={{ ...questionFixture({ userInputId: `q-${state}`, state }) }}
            onAnswer={noop}
            onCancel={noop}
            onClarify={noop}
          />
        ))}
        <QuestionCard
          question={{
            ...questionFixture({ userInputId: 'q-stale', state: 'open' }),
            isNoLongerOpen: true,
          }}
          onAnswer={noop}
          onCancel={noop}
          onClarify={noop}
        />
        <QuestionOutcome
          outcome={{
            outcome: 'answered',
            answers: [
              { questionId: 'a', selectedLabel: 'Blue' },
              { questionId: 'b', selectedLabels: ['Web', 'Node'] },
              { questionId: 'c', freeText: 'Custom' },
            ],
          }}
        />
        <QuestionOutcome
          outcome={{ outcome: 'clarified', answers: [], clarification: 'Clarified text' }}
        />
        <QuestionOutcome outcome={{ outcome: 'cancelled', answers: [] }} />
        <QuestionOutcome outcome={{ outcome: 'deferred', answers: [] }} />
      </div>,
    )

    expect(screen.getByText(UI_TEXT.questionNoLongerOpen)).toBeTruthy()
    expect(screen.getByText(`${UI_TEXT.questionAnswered}: Blue; Web, Node; Custom`)).toBeTruthy()
    expect(screen.getByText(`${UI_TEXT.questionClarified}: Clarified text`)).toBeTruthy()
    expect(screen.getAllByText(UI_TEXT.questionDeclined).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(UI_TEXT.questionDeferred)).toBeTruthy()
  })
})
