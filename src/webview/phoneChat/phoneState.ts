// M132 (D267): pure mobile question-draft and answer helpers shared by the
// standalone phone client bundle. Zero runtime imports.

export interface PhoneQuestionOption {
  readonly label: string
  readonly description?: string
}

export interface PhoneQuestionItem {
  readonly id: string
  readonly header: string
  readonly question: string
  readonly mode: string
  readonly minSelections?: number
  readonly maxSelections?: number
  readonly options: readonly PhoneQuestionOption[]
}

export interface PhoneQuestionDraft {
  readonly chosen: readonly string[]
  readonly freeText: string
}

export interface PhoneQuestionAnswerPayload {
  readonly questionId: string
  readonly selectedLabel?: string
  readonly selectedLabels?: readonly string[]
  readonly freeText?: string
}

export const EMPTY_PHONE_QUESTION_DRAFT: PhoneQuestionDraft = { chosen: [], freeText: '' }

function isMultipleQuestion(question: PhoneQuestionItem): boolean {
  return question.mode === 'multiple'
}

/** Toggles an option chip in a question draft while honoring single vs. multiple bounds. */
export function togglePhoneQuestionChoice(
  question: PhoneQuestionItem,
  draft: PhoneQuestionDraft,
  label: string,
): PhoneQuestionDraft {
  if (!isMultipleQuestion(question)) {
    return draft.chosen[0] === label && draft.freeText === ''
      ? EMPTY_PHONE_QUESTION_DRAFT
      : { chosen: [label], freeText: '' }
  }
  if (draft.chosen.includes(label)) {
    return {
      chosen: draft.chosen.filter((entry) => entry !== label),
      freeText: draft.freeText,
    }
  }
  const hasFree = draft.freeText.trim() !== ''
  const nextCount = draft.chosen.length + 1 + (hasFree ? 1 : 0)
  if (question.maxSelections !== undefined && nextCount > question.maxSelections) {
    return draft
  }
  return {
    chosen: [...draft.chosen, label],
    freeText: draft.freeText,
  }
}

/** Updates free-text answer input; single-select clears a prior chip when custom text is entered. */
export function setPhoneQuestionFreeText(
  question: PhoneQuestionItem,
  draft: PhoneQuestionDraft,
  freeText: string,
): PhoneQuestionDraft {
  if (isMultipleQuestion(question)) {
    return { chosen: draft.chosen, freeText }
  }
  return freeText.trim() === '' ? { chosen: draft.chosen, freeText } : { chosen: [], freeText }
}

/** Reports whether a question draft satisfies its selection mode and min/max bounds. */
export function isPhoneQuestionComplete(
  question: PhoneQuestionItem,
  draft: PhoneQuestionDraft,
): boolean {
  const trimmed = draft.freeText.trim()
  if (question.options.length === 0) {
    return trimmed !== ''
  }
  const picked = draft.chosen.length + (trimmed === '' ? 0 : 1)
  if (!isMultipleQuestion(question)) {
    return picked >= 1
  }
  const min = question.minSelections ?? 1
  if (picked < min) return false
  if (question.maxSelections !== undefined && picked > question.maxSelections) return false
  return true
}

/** Serializes a phone question draft to the controller's validated `answerSchema` shape. */
export function buildPhoneQuestionAnswer(
  question: PhoneQuestionItem,
  draft: PhoneQuestionDraft,
): PhoneQuestionAnswerPayload {
  const trimmed = draft.freeText.trim()
  if (question.options.length === 0) {
    return { questionId: question.id, freeText: trimmed }
  }
  if (isMultipleQuestion(question)) {
    return {
      questionId: question.id,
      selectedLabels: [...draft.chosen],
      ...(trimmed !== '' && { freeText: trimmed }),
    }
  }
  if (trimmed !== '') {
    return { questionId: question.id, freeText: trimmed }
  }
  return { questionId: question.id, selectedLabel: draft.chosen[0] ?? '' }
}
