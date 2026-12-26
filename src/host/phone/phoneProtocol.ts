// M132 (D267): strict zod schemas at the phone companion boundary (both
// between the phone browser and the loopback companion server, and between
// the VS Code QR panel and the host). Pure: no `vscode` import.

import * as z from 'zod/mini'
import { usableReply } from '../../core/turns/usableReply'
import {
  answerSchema,
  requirementRefSchema,
  type ItemSnapshot,
  type Question,
} from '../../shared/agentEvents'
import {
  CLARIFICATION_MAX_CHARS,
  PHONE_COMPANION_BUFFER_LIMIT,
  PHONE_COMPANION_LOCAL_ID_MAX_CHARS,
  PHONE_COMPANION_MESSAGE_MAX_CHARS,
} from '../../shared/constants'
import type { HostToWebviewMessage } from '../../shared/protocol'

const strict = z.strictObject
const lit = z.literal
const arr = z.array
const nonEmptyId = z.string().check(z.minLength(1), z.maxLength(PHONE_COMPANION_LOCAL_ID_MAX_CHARS))
const textValue = z.string()
const optText = z.optional(textValue)
const optNum = z.optional(z.number())

/**
Only safe conversation controls are accepted from the phone browser.
Privileged host actions (openExternal, signOut, setting edits, bypass mode
escalation, manual hooks) are deliberately outside this schema.
*/
export const phoneInboundSchema = z.discriminatedUnion('type', [
  strict({ type: lit('ready') }),
  strict({
    type: lit('sendMessage'),
    localId: nonEmptyId,
    text: z.string().check(z.minLength(1), z.maxLength(PHONE_COMPANION_MESSAGE_MAX_CHARS)),
  }),
  strict({ type: lit('cancelTurn') }),
  strict({ type: lit('clearConversation') }),
  strict({
    type: lit('decideApproval'),
    approvalId: nonEmptyId,
    choiceId: nonEmptyId,
    requirementId: requirementRefSchema,
    feedback: z.optional(z.string().check(z.maxLength(CLARIFICATION_MAX_CHARS))),
  }),
  strict({
    type: lit('answerQuestion'),
    userInputId: nonEmptyId,
    answers: arr(answerSchema),
  }),
  strict({
    type: lit('cancelQuestion'),
    userInputId: nonEmptyId,
  }),
  strict({
    type: lit('clarifyQuestion'),
    userInputId: nonEmptyId,
    text: z.string().check(z.maxLength(CLARIFICATION_MAX_CHARS)),
  }),
])

export type PhoneInboundMessage = z.infer<typeof phoneInboundSchema>

const phoneItemSchema = strict({
  itemId: textValue,
  kind: textValue,
  status: textValue,
  text: optText,
  tool: optText,
  output: optText,
  failureReason: optText,
})

export type PhoneItem = z.infer<typeof phoneItemSchema>

const phoneApprovalChoiceSchema = strict({
  choiceId: textValue,
  label: textValue,
  decision: textValue,
})

const phoneQuestionSchema = strict({
  id: textValue,
  header: textValue,
  question: textValue,
  mode: textValue,
  minSelections: optNum,
  maxSelections: optNum,
  options: arr(strict({ label: textValue, description: optText })),
})

const phoneQuestionBatchSchema = strict({
  userInputId: textValue,
  questions: arr(phoneQuestionSchema),
})

export const phoneOutboundSchema = z.discriminatedUnion('type', [
  strict({
    type: lit('status'),
    workspaceName: optText,
    title: optText,
    modelId: optText,
    authStatus: optText,
    authDetail: optText,
  }),
  strict({
    type: lit('history'),
    items: arr(phoneItemSchema),
    activeTurnId: optText,
    title: optText,
  }),
  strict({ type: lit('cleared') }),
  strict({
    type: lit('turnState'),
    active: z.boolean(),
    error: optText,
  }),
  strict({
    type: lit('item'),
    item: phoneItemSchema,
  }),
  strict({
    type: lit('delta'),
    itemId: textValue,
    field: textValue,
    delta: textValue,
  }),
  strict({
    type: lit('approval'),
    approvalId: textValue,
    toolName: textValue,
    detail: textValue,
    note: optText,
    requirementId: requirementRefSchema,
    choices: arr(phoneApprovalChoiceSchema),
  }),
  strict({
    type: lit('approvalResolved'),
    approvalId: textValue,
    decision: optText,
  }),
  strict({
    type: lit('question'),
    userInputId: textValue,
    questions: arr(phoneQuestionSchema),
  }),
  strict({
    type: lit('openQuestions'),
    questions: arr(phoneQuestionBatchSchema),
  }),
  strict({
    type: lit('questionSettled'),
    userInputId: textValue,
  }),
  strict({
    type: lit('notice'),
    level: z.enum(['info', 'warning', 'error']),
    text: textValue,
  }),
])

export type PhoneOutboundMessage = z.infer<typeof phoneOutboundSchema>

export const phoneQrWebviewMessageSchema = z.discriminatedUnion('type', [
  strict({ type: lit('copyLink') }),
  strict({ type: lit('newLink') }),
  strict({ type: lit('stop') }),
  strict({ type: lit('restart') }),
])

function summarizeItem(item: ItemSnapshot): PhoneItem {
  const text = item.displayText ?? item.text ?? item.summary?.join('\n') ?? item.fallbackText
  const output = item.visibleOutput ?? item.commandText
  return {
    itemId: item.itemId,
    kind: item.kind,
    status: item.status,
    ...(text !== undefined && { text }),
    ...(item.tool !== undefined && { tool: item.tool }),
    ...(output !== undefined && { output }),
    ...(item.failureReason !== undefined && { failureReason: item.failureReason }),
  }
}

function summarizeApprovalDetail(
  subject: {
    readonly command?: string | undefined
    readonly path?: string | undefined
    readonly host?: string | undefined
    readonly target?: string | undefined
    readonly toolName?: string | undefined
  },
  fallbackToolName: string,
): string {
  return (
    subject.command ??
    subject.path ??
    subject.target ??
    subject.host ??
    subject.toolName ??
    fallbackToolName
  )
}

function projectApproval(
  approvalId: string,
  toolName: string,
  subject: {
    readonly command?: string | undefined
    readonly path?: string | undefined
    readonly host?: string | undefined
    readonly target?: string | undefined
    readonly toolName?: string | undefined
  },
  note: string | undefined,
  requirementId: { readonly approvalId: string; readonly sourceIndex: number },
  availableChoices: readonly {
    readonly choiceId: string
    readonly label: string
    readonly decision: string
  }[],
): PhoneOutboundMessage {
  return {
    type: 'approval',
    approvalId,
    toolName,
    detail: summarizeApprovalDetail(subject, toolName),
    ...(note !== undefined && { note }),
    requirementId,
    choices: availableChoices.map((choice) => ({
      choiceId: choice.choiceId,
      label: choice.label,
      decision: choice.decision,
    })),
  }
}

function projectQuestion(question: Question): z.infer<typeof phoneQuestionSchema> {
  return {
    id: question.id,
    header: question.header,
    question: question.question,
    mode: question.selection.mode,
    ...(question.selection.minSelections !== undefined && {
      minSelections: question.selection.minSelections,
    }),
    ...(question.selection.maxSelections !== undefined && {
      maxSelections: question.selection.maxSelections,
    }),
    options: question.options.map((option) => ({
      label: option.label,
      ...(option.description !== undefined && { description: option.description }),
    })),
  }
}

/** Projects a VS Code host-to-webview frame to the phone client's validated vocabulary. */
export function projectHostMessageForPhone(
  message: HostToWebviewMessage,
): PhoneOutboundMessage | undefined {
  switch (message.type) {
    case 'authState': {
      return {
        type: 'status',
        authStatus: message.status,
        ...(message.detail !== undefined && { authDetail: message.detail }),
      }
    }
    case 'sessionInfo': {
      return {
        type: 'status',
        modelId: message.modelId,
      }
    }
    case 'historyLoaded': {
      return {
        type: 'history',
        items: message.items.map((item) => summarizeItem(item)),
        ...(message.activeTurnId !== undefined && { activeTurnId: message.activeTurnId }),
        ...(message.name !== undefined && { title: message.name }),
      }
    }
    case 'conversationCleared': {
      return { type: 'cleared' }
    }
    case 'sendFailed': {
      return { type: 'notice', level: 'error', text: message.reason }
    }
    case 'notice': {
      return { type: 'notice', level: message.level, text: message.text }
    }
    case 'openQuestions': {
      return {
        type: 'openQuestions',
        questions: message.snapshot.questions
          .filter((entry) => entry.state === 'waiting' || entry.state === 'open')
          .map((entry) => ({
            userInputId: entry.userInputId,
            questions: entry.questions.map((question) => projectQuestion(question)),
          })),
      }
    }
    case 'promptDropped': {
      if (message.approvalId !== undefined) {
        return { type: 'approvalResolved', approvalId: message.approvalId }
      }
      if (message.userInputId !== undefined) {
        return { type: 'questionSettled', userInputId: message.userInputId }
      }
      return undefined
    }
    case 'agentEvent': {
      const event = message.event
      switch (event.type) {
        case 'turnStarted': {
          return { type: 'turnState', active: true }
        }
        case 'turnCompleted': {
          const isError = event.terminal !== 'cancelled' && !usableReply(event, true).usable
          return {
            type: 'turnState',
            active: false,
            ...(isError && event.reason !== undefined && { error: event.reason }),
          }
        }
        case 'itemStarted':
        case 'itemUpdated':
        case 'itemCompleted': {
          return { type: 'item', item: summarizeItem(event.item) }
        }
        case 'textDelta': {
          return {
            type: 'delta',
            itemId: event.itemId,
            field: event.field,
            delta: event.delta,
          }
        }
        case 'modelChanged': {
          return { type: 'status', modelId: event.modelId }
        }
        case 'sessionNamed': {
          return { type: 'status', title: event.name }
        }
        case 'approvalRequested': {
          return projectApproval(
            event.approvalId,
            event.toolName,
            event.subject,
            event.note,
            event.requirementId,
            event.availableChoices,
          )
        }
        case 'approvalUpdated': {
          return projectApproval(
            event.approvalId,
            event.subject.toolName ?? event.subject.kind,
            event.subject,
            event.note,
            event.requirementId,
            event.availableChoices,
          )
        }
        case 'approvalResolved': {
          return {
            type: 'approvalResolved',
            approvalId: event.approvalId,
            decision: event.decision,
          }
        }
        case 'questionRequested': {
          return {
            type: 'question',
            userInputId: event.userInputId,
            questions: event.questions.map((question) => projectQuestion(question)),
          }
        }
        case 'questionSettled': {
          return { type: 'questionSettled', userInputId: event.userInputId }
        }
        case 'backendNotice': {
          return { type: 'notice', level: event.level, text: event.text }
        }
        default: {
          return undefined
        }
      }
    }
    default: {
      return undefined
    }
  }
}

export interface PhoneReplayState {
  apply(frame: PhoneOutboundMessage): void
  replayFrames(): PhoneOutboundMessage[]
  clear(): void
}

/** Tracks live projected conversation state so a replacement phone receives full history on attach. */
export function createPhoneReplayState(): PhoneReplayState {
  type PhoneApprovalFrame = Extract<PhoneOutboundMessage, { type: 'approval' }>
  type PhoneNoticeFrame = Extract<PhoneOutboundMessage, { type: 'notice' }>
  type PhoneQuestionBatch = z.infer<typeof phoneQuestionBatchSchema>
  const items = new Map<string, PhoneItem>()
  const approvals = new Map<string, PhoneApprovalFrame>()
  const questions = new Map<string, PhoneQuestionBatch>()
  const notices: PhoneNoticeFrame[] = []
  let hasHistory = false
  let isTurnActive = false
  let activeTurnId: string | undefined
  let status: { title?: string; modelId?: string; authStatus?: string; authDetail?: string } = {}

  const pushNotice = (notice: PhoneNoticeFrame): void => {
    if (notices.length >= PHONE_COMPANION_BUFFER_LIMIT) notices.shift()
    notices.push(notice)
  }

  const resetTranscript = (): void => {
    items.clear()
    approvals.clear()
    questions.clear()
    notices.length = 0
    hasHistory = false
    isTurnActive = false
    activeTurnId = undefined
    delete status.title
  }

  return {
    apply(frame: PhoneOutboundMessage): void {
      switch (frame.type) {
        case 'status': {
          if (frame.title !== undefined) status.title = frame.title
          if (frame.modelId !== undefined) status.modelId = frame.modelId
          if (frame.authStatus !== undefined) status.authStatus = frame.authStatus
          if (frame.authDetail !== undefined) status.authDetail = frame.authDetail
          break
        }
        case 'history': {
          items.clear()
          for (const entry of frame.items) items.set(entry.itemId, { ...entry })
          hasHistory = true
          if (frame.title !== undefined) status.title = frame.title
          activeTurnId = frame.activeTurnId
          isTurnActive = frame.activeTurnId !== undefined
          break
        }
        case 'cleared': {
          resetTranscript()
          break
        }
        case 'turnState': {
          isTurnActive = frame.active
          if (!frame.active) {
            activeTurnId = undefined
            if (frame.error !== undefined) {
              pushNotice({ type: 'notice', level: 'error', text: frame.error })
            }
          }
          break
        }
        case 'item': {
          items.set(frame.item.itemId, { ...frame.item })
          break
        }
        case 'delta': {
          const existing = items.get(frame.itemId)
          if (existing === undefined) break
          items.set(
            frame.itemId,
            frame.field === 'output'
              ? { ...existing, output: `${existing.output ?? ''}${frame.delta}` }
              : { ...existing, text: `${existing.text ?? ''}${frame.delta}` },
          )
          break
        }
        case 'approval': {
          approvals.set(frame.approvalId, frame)
          break
        }
        case 'approvalResolved': {
          approvals.delete(frame.approvalId)
          break
        }
        case 'question': {
          questions.set(frame.userInputId, {
            userInputId: frame.userInputId,
            questions: frame.questions,
          })
          break
        }
        case 'openQuestions': {
          questions.clear()
          for (const entry of frame.questions) questions.set(entry.userInputId, entry)
          break
        }
        case 'questionSettled': {
          questions.delete(frame.userInputId)
          break
        }
        case 'notice': {
          pushNotice(frame)
          break
        }
      }
    },
    replayFrames(): PhoneOutboundMessage[] {
      const frames: PhoneOutboundMessage[] = []
      if (Object.keys(status).length > 0) frames.push({ type: 'status', ...status })
      if (hasHistory || items.size > 0) {
        frames.push({
          type: 'history',
          items: Array.from(items.values(), (item) => ({ ...item })),
          ...(status.title !== undefined && { title: status.title }),
          ...(isTurnActive && { activeTurnId: activeTurnId ?? 'active' }),
        })
      } else if (isTurnActive) {
        frames.push({ type: 'turnState', active: true })
      }
      frames.push(...approvals.values())
      if (questions.size > 0) {
        frames.push({
          type: 'openQuestions',
          questions: Array.from(questions.values(), (batch) => ({
            userInputId: batch.userInputId,
            questions: [...batch.questions],
          })),
        })
      }
      frames.push(...notices)
      return frames
    },
    clear(): void {
      resetTranscript()
      status = {}
    },
  }
}
