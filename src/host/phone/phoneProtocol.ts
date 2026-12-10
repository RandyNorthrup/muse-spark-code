// M132 (D267): strict zod schemas at the phone companion boundary (both
// between the phone browser and the loopback companion server, and between
// the VS Code QR panel and the host). Pure: no `vscode` import.

import * as z from 'zod/mini'
import { usableReply } from '../../core/turns/usableReply'
import { answerSchema, requirementRefSchema, type ItemSnapshot } from '../../shared/agentEvents'
import {
  CLARIFICATION_MAX_CHARS,
  PHONE_COMPANION_LOCAL_ID_MAX_CHARS,
  PHONE_COMPANION_MESSAGE_MAX_CHARS,
} from '../../shared/constants'
import type { HostToWebviewMessage } from '../../shared/protocol'

const nonEmptyId = z.string().check(z.minLength(1), z.maxLength(PHONE_COMPANION_LOCAL_ID_MAX_CHARS))
const textValue = z.string()

/**
Only safe conversation controls are accepted from the phone browser.
Privileged host actions (openExternal, signOut, setting edits, bypass mode
escalation, manual hooks) are deliberately outside this schema.
*/
export const phoneInboundSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ready') }),
  z.strictObject({
    type: z.literal('sendMessage'),
    localId: nonEmptyId,
    text: z.string().check(z.minLength(1), z.maxLength(PHONE_COMPANION_MESSAGE_MAX_CHARS)),
  }),
  z.strictObject({ type: z.literal('cancelTurn') }),
  z.strictObject({ type: z.literal('clearConversation') }),
  z.strictObject({
    type: z.literal('decideApproval'),
    approvalId: nonEmptyId,
    choiceId: nonEmptyId,
    requirementId: requirementRefSchema,
    feedback: z.optional(z.string().check(z.maxLength(CLARIFICATION_MAX_CHARS))),
  }),
  z.strictObject({
    type: z.literal('answerQuestion'),
    userInputId: nonEmptyId,
    answers: z.array(answerSchema),
  }),
  z.strictObject({
    type: z.literal('cancelQuestion'),
    userInputId: nonEmptyId,
  }),
  z.strictObject({
    type: z.literal('clarifyQuestion'),
    userInputId: nonEmptyId,
    text: z.string().check(z.maxLength(CLARIFICATION_MAX_CHARS)),
  }),
])

export type PhoneInboundMessage = z.infer<typeof phoneInboundSchema>

const phoneItemSchema = z.strictObject({
  itemId: textValue,
  kind: textValue,
  status: textValue,
  text: z.optional(textValue),
  tool: z.optional(textValue),
  output: z.optional(textValue),
  failureReason: z.optional(textValue),
})

export type PhoneItem = z.infer<typeof phoneItemSchema>

const phoneApprovalChoiceSchema = z.strictObject({
  choiceId: textValue,
  label: textValue,
  decision: textValue,
})

const phoneQuestionSchema = z.strictObject({
  id: textValue,
  header: textValue,
  question: textValue,
  mode: textValue,
  options: z.array(
    z.strictObject({
      label: textValue,
      description: z.optional(textValue),
    }),
  ),
})

export const phoneOutboundSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('status'),
    workspaceName: z.optional(textValue),
    title: z.optional(textValue),
    modelId: z.optional(textValue),
    authStatus: z.optional(textValue),
    authDetail: z.optional(textValue),
  }),
  z.strictObject({
    type: z.literal('history'),
    items: z.array(phoneItemSchema),
    activeTurnId: z.optional(textValue),
    title: z.optional(textValue),
  }),
  z.strictObject({ type: z.literal('cleared') }),
  z.strictObject({
    type: z.literal('turnState'),
    active: z.boolean(),
    error: z.optional(textValue),
  }),
  z.strictObject({
    type: z.literal('item'),
    item: phoneItemSchema,
  }),
  z.strictObject({
    type: z.literal('delta'),
    itemId: textValue,
    field: textValue,
    delta: textValue,
  }),
  z.strictObject({
    type: z.literal('approval'),
    approvalId: textValue,
    toolName: textValue,
    detail: textValue,
    note: z.optional(textValue),
    requirementId: requirementRefSchema,
    choices: z.array(phoneApprovalChoiceSchema),
  }),
  z.strictObject({
    type: z.literal('approvalResolved'),
    approvalId: textValue,
    decision: z.optional(textValue),
  }),
  z.strictObject({
    type: z.literal('question'),
    userInputId: textValue,
    questions: z.array(phoneQuestionSchema),
  }),
  z.strictObject({
    type: z.literal('questionSettled'),
    userInputId: textValue,
  }),
  z.strictObject({
    type: z.literal('notice'),
    level: z.enum(['info', 'warning', 'error']),
    text: textValue,
  }),
])

export type PhoneOutboundMessage = z.infer<typeof phoneOutboundSchema>

export const phoneQrWebviewMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('copyLink') }),
  z.strictObject({ type: z.literal('newLink') }),
  z.strictObject({ type: z.literal('stop') }),
  z.strictObject({ type: z.literal('restart') }),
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

function projectApproval(options: {
  readonly approvalId: string
  readonly toolName: string
  readonly subject: {
    readonly command?: string | undefined
    readonly path?: string | undefined
    readonly host?: string | undefined
    readonly target?: string | undefined
    readonly toolName?: string | undefined
  }
  readonly note?: string | undefined
  readonly requirementId: { readonly approvalId: string; readonly sourceIndex: number }
  readonly availableChoices: readonly {
    readonly choiceId: string
    readonly label: string
    readonly decision: string
  }[]
}): PhoneOutboundMessage {
  return {
    type: 'approval',
    approvalId: options.approvalId,
    toolName: options.toolName,
    detail: summarizeApprovalDetail(options.subject, options.toolName),
    ...(options.note !== undefined && { note: options.note }),
    requirementId: options.requirementId,
    choices: options.availableChoices.map((choice) => ({
      choiceId: choice.choiceId,
      label: choice.label,
      decision: choice.decision,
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
          return projectApproval({
            approvalId: event.approvalId,
            toolName: event.toolName,
            subject: event.subject,
            note: event.note,
            requirementId: event.requirementId,
            availableChoices: event.availableChoices,
          })
        }
        case 'approvalUpdated': {
          return projectApproval({
            approvalId: event.approvalId,
            toolName: event.subject.toolName ?? event.subject.kind,
            subject: event.subject,
            note: event.note,
            requirementId: event.requirementId,
            availableChoices: event.availableChoices,
          })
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
            questions: event.questions.map((question) => ({
              id: question.id,
              header: question.header,
              question: question.question,
              mode: question.selection.mode,
              options: question.options.map((option) => ({
                label: option.label,
                ...(option.description !== undefined && { description: option.description }),
              })),
            })),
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
