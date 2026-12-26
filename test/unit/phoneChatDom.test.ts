// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderPhoneChatHtml } from '../../src/host/phone/phoneCompanionPage'
import { mountPhoneChat } from '../../src/webview/phoneChat/phoneChatApp'

function mountRenderedPhoneChat(): {
  readonly posted: unknown[]
  readonly handleMessage: (raw: unknown) => void
} {
  const html = renderPhoneChatHtml('0123456789abcdef0123456789abcdef', {
    locale: 'en',
    workspaceName: 'phone-dom-workspace',
  })
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  document.documentElement.replaceWith(document.importNode(parsed.documentElement, true))
  const posted: unknown[] = []
  const mounted = mountPhoneChat({
    doc: document,
    autoConnect: false,
    postMessage: (payload) => {
      posted.push(payload)
      return Promise.resolve()
    },
  })
  expect(mounted).toBeDefined()
  if (mounted === undefined) throw new Error('phone chat failed to mount')
  return { posted, handleMessage: mounted.handleMessage }
}

describe('phone companion mobile DOM client (M132 Lane B)', () => {
  it('synchronizes openQuestions snapshots and submits multiple-selection answers with bounds', () => {
    const { posted, handleMessage } = mountRenderedPhoneChat()

    handleMessage({
      type: 'openQuestions',
      questions: [
        {
          userInputId: 'q-multi',
          questions: [
            {
              id: 'platforms',
              header: 'Platforms',
              question: 'Select two platforms',
              mode: 'multiple',
              minSelections: 2,
              maxSelections: 2,
              options: [{ label: 'Linux' }, { label: 'macOS' }, { label: 'Windows' }],
            },
          ],
        },
      ],
    })

    const card = document.querySelector<HTMLElement>('[data-user-input-id="q-multi"]')
    expect(card).not.toBeNull()
    const linuxBtn = card?.querySelector<HTMLButtonElement>('[data-question-option="Linux"]')
    const macBtn = card?.querySelector<HTMLButtonElement>('[data-question-option="macOS"]')
    const winBtn = card?.querySelector<HTMLButtonElement>('[data-question-option="Windows"]')
    const submitBtn = [...(card?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (btn) => btn.textContent === 'Submit',
    )
    expect(submitBtn?.disabled).toBe(true)

    linuxBtn?.click()
    expect(linuxBtn?.getAttribute('aria-pressed')).toBe('true')
    expect(submitBtn?.disabled).toBe(true)

    macBtn?.click()
    expect(macBtn?.getAttribute('aria-pressed')).toBe('true')
    expect(submitBtn?.disabled).toBe(false)

    // maxSelections=2 prevents selecting a third option.
    winBtn?.click()
    expect(winBtn?.getAttribute('aria-pressed')).toBe('false')

    submitBtn?.click()
    expect(posted).toEqual([
      {
        type: 'answerQuestion',
        userInputId: 'q-multi',
        answers: [{ questionId: 'platforms', selectedLabels: ['Linux', 'macOS'] }],
      },
    ])

    // Snapshot update without q-multi clears the settled card.
    handleMessage({ type: 'openQuestions', questions: [] })
    expect(document.querySelector('[data-user-input-id="q-multi"]')).toBeNull()
  })

  it('retains typed drafts, multi-select choices and input focus across streaming transcript updates', () => {
    const { posted, handleMessage } = mountRenderedPhoneChat()

    handleMessage({
      type: 'openQuestions',
      questions: [
        {
          userInputId: 'q-draft',
          questions: [
            {
              id: 'scope',
              header: 'Scope',
              question: 'Choose modules and add notes',
              mode: 'multiple',
              minSelections: 1,
              maxSelections: 3,
              options: [{ label: 'Auth' }, { label: 'Bridge' }],
            },
          ],
        },
      ],
    })

    const card = document.querySelector<HTMLElement>('[data-user-input-id="q-draft"]')
    const authBtn = card?.querySelector<HTMLButtonElement>('[data-question-option="Auth"]')
    const input = card?.querySelector<HTMLInputElement>('input.phone-answer-input')
    expect(input).not.toBeNull()

    authBtn?.click()
    if (input !== null && input !== undefined) {
      input.focus()
      input.value = 'Keep backward compat'
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }

    // Streaming items, deltas, notices and turn state must not recreate the question input.
    handleMessage({ type: 'turnState', active: true })
    handleMessage({
      type: 'item',
      item: { itemId: 'msg-1', kind: 'agentMessage', status: 'running', text: 'Checking ' },
    })
    handleMessage({ type: 'delta', itemId: 'msg-1', field: 'text', delta: 'files...' })
    handleMessage({ type: 'notice', level: 'info', text: 'Background check running' })
    handleMessage({ type: 'turnState', active: false })

    const inputAfter = document.querySelector<HTMLInputElement>(
      '[data-user-input-id="q-draft"] input.phone-answer-input',
    )
    expect(inputAfter).toBe(input)
    expect(inputAfter?.value).toBe('Keep backward compat')
    expect(document.activeElement).toBe(input)

    // Adding a second interactive card still preserves drafts in memory outside the DOM.
    handleMessage({
      type: 'question',
      userInputId: 'q-second',
      questions: [
        {
          id: 'confirm',
          header: 'Confirm',
          question: 'Continue?',
          mode: 'single',
          options: [{ label: 'Yes' }],
        },
      ],
    })
    const inputAfterReRender = document.querySelector<HTMLInputElement>(
      '[data-user-input-id="q-draft"] input.phone-answer-input',
    )
    expect(inputAfterReRender?.value).toBe('Keep backward compat')
    expect(
      document
        .querySelector<HTMLButtonElement>(
          '[data-user-input-id="q-draft"] [data-question-option="Auth"]',
        )
        ?.getAttribute('aria-pressed'),
    ).toBe('true')

    const submitBtn = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-user-input-id="q-draft"] button'),
    ].find((btn) => btn.textContent === 'Submit')
    submitBtn?.click()
    expect(posted).toEqual([
      {
        type: 'answerQuestion',
        userInputId: 'q-draft',
        answers: [
          {
            questionId: 'scope',
            selectedLabels: ['Auth'],
            freeText: 'Keep backward compat',
          },
        ],
      },
    ])
  })
})
