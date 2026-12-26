// M132 (D267): standalone mobile chat controller served to phones over Tailscale
// Serve via `startCompanionServer`'s authenticated `launchPage` bootstrap.
// Separates the streaming transcript feed from the interactive cards container
// so incoming deltas never wipe or blur in-progress question drafts.

import {
  buildPhoneQuestionAnswer,
  EMPTY_PHONE_QUESTION_DRAFT,
  isPhoneQuestionComplete,
  setPhoneQuestionFreeText,
  togglePhoneQuestionChoice,
  type PhoneQuestionDraft,
  type PhoneQuestionItem,
} from './phoneState'

interface PhoneItemView {
  itemId: string
  kind: string
  status: string
  text?: string
  tool?: string
  output?: string
  failureReason?: string
}

interface PhoneApprovalView {
  approvalId: string
  toolName: string
  detail: string
  note?: string
  requirementId: { approvalId: string; sourceIndex: number }
  choices: { choiceId: string; label: string; decision: string }[]
}

interface PhoneQuestionView {
  userInputId: string
  questions: PhoneQuestionItem[]
}

interface PhoneNoticeView {
  level: 'info' | 'warning' | 'error'
  text: string
}

interface PhoneConfig {
  workspaceName?: string
  copy?: Record<string, string>
}

export interface MountPhoneChatOptions {
  readonly doc?: Document
  readonly postMessage?: (payload: unknown) => Promise<void>
  readonly autoConnect?: boolean
}

export interface MountedPhoneChat {
  handleMessage(raw: unknown): void
}

const NEAR_BOTTOM_PX = 64
const SSE_DATA_PREFIX = 'data: '
const RANDOM_SLICE_END = 10
const HEX_RADIX = 16

function drainSseBuffer(buffer: string, onFrame: (parsed: unknown) => void): string {
  let rest = buffer
  for (;;) {
    const boundary = rest.indexOf('\n\n')
    if (boundary === -1) return rest
    const block = rest.slice(0, boundary)
    rest = rest.slice(boundary + 2)
    for (const line of block.split('\n')) {
      if (!line.startsWith(SSE_DATA_PREFIX)) continue
      onFrame(JSON.parse(line.slice(SSE_DATA_PREFIX.length)))
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function asString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key]
  return typeof value === 'string' ? value : undefined
}

function asNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function asItem(raw: unknown): PhoneItemView | undefined {
  if (!isRecord(raw)) return undefined
  const itemId = asString(raw, 'itemId')
  const kind = asString(raw, 'kind')
  const status = asString(raw, 'status')
  if (itemId === undefined || kind === undefined || status === undefined) return undefined
  const text = asString(raw, 'text')
  const tool = asString(raw, 'tool')
  const output = asString(raw, 'output')
  const failureReason = asString(raw, 'failureReason')
  return {
    itemId,
    kind,
    status,
    ...(text !== undefined && { text }),
    ...(tool !== undefined && { tool }),
    ...(output !== undefined && { output }),
    ...(failureReason !== undefined && { failureReason }),
  }
}

function asApproval(raw: Record<string, unknown>): PhoneApprovalView | undefined {
  const approvalId = asString(raw, 'approvalId')
  const toolName = asString(raw, 'toolName')
  const detail = asString(raw, 'detail')
  const reqRaw = raw['requirementId']
  const choicesRaw = raw['choices']
  if (
    approvalId === undefined ||
    toolName === undefined ||
    detail === undefined ||
    !isRecord(reqRaw) ||
    !Array.isArray(choicesRaw)
  ) {
    return undefined
  }
  const reqApprovalId = asString(reqRaw, 'approvalId')
  const sourceIndex = reqRaw['sourceIndex']
  if (reqApprovalId === undefined || typeof sourceIndex !== 'number') return undefined
  const choices: PhoneApprovalView['choices'] = []
  for (const entry of choicesRaw) {
    if (!isRecord(entry)) continue
    const choiceId = asString(entry, 'choiceId')
    const label = asString(entry, 'label')
    const decision = asString(entry, 'decision')
    if (choiceId !== undefined && label !== undefined && decision !== undefined) {
      choices.push({ choiceId, label, decision })
    }
  }
  const note = asString(raw, 'note')
  return {
    approvalId,
    toolName,
    detail,
    ...(note !== undefined && { note }),
    requirementId: { approvalId: reqApprovalId, sourceIndex },
    choices,
  }
}

function asQuestion(raw: Record<string, unknown>): PhoneQuestionView | undefined {
  const userInputId = asString(raw, 'userInputId')
  const listRaw = raw['questions']
  if (userInputId === undefined || !Array.isArray(listRaw)) return undefined
  const parsed: PhoneQuestionItem[] = []
  for (const entry of listRaw) {
    if (!isRecord(entry)) continue
    const id = asString(entry, 'id')
    const header = asString(entry, 'header')
    const question = asString(entry, 'question')
    const mode = asString(entry, 'mode')
    const optionsRaw = entry['options']
    if (
      id === undefined ||
      header === undefined ||
      question === undefined ||
      mode === undefined ||
      !Array.isArray(optionsRaw)
    ) {
      continue
    }
    const minSelections = asNumber(entry, 'minSelections')
    const maxSelections = asNumber(entry, 'maxSelections')
    const options: { label: string; description?: string }[] = []
    for (const opt of optionsRaw) {
      if (!isRecord(opt)) continue
      const label = asString(opt, 'label')
      if (label === undefined) continue
      const description = asString(opt, 'description')
      options.push({ label, ...(description !== undefined && { description }) })
    }
    parsed.push({
      id,
      header,
      question,
      mode,
      ...(minSelections !== undefined && { minSelections }),
      ...(maxSelections !== undefined && { maxSelections }),
      options,
    })
  }
  return { userInputId, questions: parsed }
}

function readConfig(doc: Document): PhoneConfig {
  const element = doc.querySelector('#muse-phone-config')
  if (element === null) return {}
  try {
    const parsed: unknown = JSON.parse(element.textContent || '{}')
    if (!isRecord(parsed)) return {}
    const workspaceName =
      typeof parsed['workspaceName'] === 'string' ? parsed['workspaceName'] : undefined
    const copy: Record<string, string> = {}
    if (isRecord(parsed['copy'])) {
      const entries = Object.entries(parsed['copy'])
      for (const [key, value] of entries) {
        if (typeof value === 'string') copy[key] = value
      }
    }
    return {
      ...(workspaceName !== undefined && { workspaceName }),
      copy,
    }
  } catch (error: unknown) {
    // NARROW: malformed config JSON falls back to empty defaults; other errors propagate.
    if (!(error instanceof SyntaxError)) throw error
    return {}
  }
}

function applyThemeQueries(doc: Document): void {
  if (typeof globalThis.matchMedia !== 'function') return
  const lightQuery = globalThis.matchMedia('(prefers-color-scheme: light)')
  const contrastQuery = globalThis.matchMedia('(prefers-contrast: more)')
  const applyTheme = (): void => {
    const isLight = lightQuery.matches
    const isHighContrast = contrastQuery.matches
    const lightTheme = isHighContrast ? 'hc-light' : 'light'
    const darkTheme = isHighContrast ? 'hc-dark' : 'dark'
    doc.documentElement.dataset['msTheme'] = isLight ? lightTheme : darkTheme
  }
  applyTheme()
  lightQuery.addEventListener('change', applyTheme)
  contrastQuery.addEventListener('change', applyTheme)
}

function questionDraftKey(userInputId: string, questionId: string): string {
  return `${userInputId}::${questionId}`
}

/** Mounts the mobile chat client onto the rendered companion document. */
export function mountPhoneChat(options: MountPhoneChatOptions = {}): MountedPhoneChat | undefined {
  const doc = options.doc ?? document
  const cfg = readConfig(doc)
  const copy = cfg.copy ?? {}
  const textOf = (key: string, fallback = ''): string => copy[key] ?? fallback

  applyThemeQueries(doc)

  const titleEl = doc.querySelector<HTMLElement>('#phone-title')
  const metaEl = doc.querySelector<HTMLElement>('#phone-meta')
  const bannerEl = doc.querySelector<HTMLElement>('#phone-banner')
  const listEl = doc.querySelector<HTMLElement>('#phone-transcript')
  const formEl = doc.querySelector('#phone-composer')
  const inputEl = doc.querySelector('#phone-input')
  const sendBtn = doc.querySelector('#phone-send')
  const newBtn = doc.querySelector('#phone-new')
  if (
    titleEl === null ||
    metaEl === null ||
    bannerEl === null ||
    listEl === null ||
    !(formEl instanceof HTMLFormElement) ||
    !(inputEl instanceof HTMLTextAreaElement) ||
    !(sendBtn instanceof HTMLButtonElement) ||
    !(newBtn instanceof HTMLButtonElement)
  ) {
    return undefined
  }

  // Persistent feed vs. interactive containers keep question inputs untouched
  // while items, deltas, notices and turn state stream into the transcript.
  const feedEl = doc.createElement('div')
  feedEl.className = 'phone-section'
  feedEl.dataset['phoneSection'] = 'feed'
  const interactiveEl = doc.createElement('div')
  interactiveEl.className = 'phone-section'
  interactiveEl.dataset['phoneSection'] = 'interactive'
  listEl.textContent = ''
  listEl.append(feedEl, interactiveEl)

  const items = new Map<string, PhoneItemView>()
  const order: string[] = []
  const approvals = new Map<string, PhoneApprovalView>()
  const questions = new Map<string, PhoneQuestionView>()
  const questionDrafts = new Map<string, Map<string, PhoneQuestionDraft>>()
  const notices: PhoneNoticeView[] = []
  let isTurnActive = false
  let modelId = ''
  let chatTitle = cfg.workspaceName ?? textOf('title')

  const draftFor = (userInputId: string, questionId: string): PhoneQuestionDraft =>
    questionDrafts.get(userInputId)?.get(questionId) ?? EMPTY_PHONE_QUESTION_DRAFT

  const setDraftFor = (
    userInputId: string,
    questionId: string,
    draft: PhoneQuestionDraft,
  ): void => {
    let bucket = questionDrafts.get(userInputId)
    if (bucket === undefined) {
      bucket = new Map()
      questionDrafts.set(userInputId, bucket)
    }
    bucket.set(questionId, draft)
  }

  const pruneDrafts = (): void => {
    for (const userInputId of questionDrafts.keys()) {
      if (!questions.has(userInputId)) questionDrafts.delete(userInputId)
    }
  }

  const setHeader = (): void => {
    titleEl.textContent = chatTitle || textOf('title')
    metaEl.textContent = modelId || textOf('badge')
    sendBtn.textContent = isTurnActive ? textOf('stop', 'Stop') : textOf('send', 'Send')
    sendBtn.className = isTurnActive ? 'phone-btn phone-btn-danger' : 'phone-btn phone-btn-primary'
  }

  const showBanner = (text: string): void => {
    bannerEl.textContent = text
    bannerEl.hidden = text === ''
  }

  const post = async (payload: unknown): Promise<void> => {
    if (options.postMessage !== undefined) {
      await options.postMessage(payload)
      return
    }
    const response = await globalThis.fetch('/post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Muse-Panel': '1' },
      body: JSON.stringify(payload),
    })
    if (!response.ok) showBanner(textOf('disconnected'))
  }

  const upsertItem = (item: PhoneItemView): void => {
    if (!items.has(item.itemId)) order.push(item.itemId)
    items.set(item.itemId, item)
  }

  const isNearBottom = (): boolean =>
    listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < NEAR_BOTTOM_PX

  const renderTranscript = (): void => {
    const wasNearBottom = isNearBottom()
    feedEl.textContent = ''
    if (
      order.length === 0 &&
      approvals.size === 0 &&
      questions.size === 0 &&
      notices.length === 0
    ) {
      const empty = doc.createElement('p')
      empty.className = 'phone-empty'
      empty.textContent = textOf('emptyChat')
      feedEl.append(empty)
      return
    }
    for (const id of order) {
      const item = items.get(id)
      if (item === undefined) continue
      if (item.kind === 'userMessage' || item.kind === 'agentMessage') {
        const div = doc.createElement('div')
        div.className = item.kind === 'userMessage' ? 'msg msg-user' : 'msg msg-assistant'
        div.textContent = item.text ?? ''
        feedEl.append(div)
      } else if (item.kind === 'toolCall' || item.kind === 'userShell') {
        const details = doc.createElement('details')
        details.className = 'msg msg-tool'
        const summary = doc.createElement('summary')
        const toolStatusLabels: Readonly<Record<string, string>> = {
          failed: 'toolFailed',
          completed: 'toolDone',
        }
        const statusLabel = textOf(toolStatusLabels[item.status] ?? 'toolRunning')
        summary.textContent = `${item.tool ?? item.kind} · ${statusLabel}`
        details.append(summary)
        const body = item.failureReason ?? item.output
        if (body !== undefined && body !== '') {
          const pre = doc.createElement('pre')
          pre.textContent = body
          details.append(pre)
        }
        feedEl.append(details)
      }
    }
    for (const notice of notices) {
      const div = doc.createElement('div')
      div.className = notice.level === 'error' ? 'msg msg-error' : 'msg msg-notice'
      div.textContent = notice.text
      feedEl.append(div)
    }
    if (wasNearBottom) listEl.scrollTop = listEl.scrollHeight
  }

  const renderInteractive = (): void => {
    const wasNearBottom = isNearBottom()
    const active = doc.activeElement
    const focusedDraftKey =
      active instanceof HTMLInputElement ? active.dataset['draftKey'] : undefined
    const focusedStart = active instanceof HTMLInputElement ? active.selectionStart : null
    const focusedEnd = active instanceof HTMLInputElement ? active.selectionEnd : null

    interactiveEl.textContent = ''
    for (const approval of approvals.values()) {
      const card = doc.createElement('section')
      card.className = 'card-interactive'
      const heading = doc.createElement('div')
      heading.className = 'card-title'
      heading.textContent = `${textOf('approvalTitle')}: ${approval.toolName}`
      card.append(heading)
      const detail = doc.createElement('div')
      detail.className = 'card-detail'
      detail.textContent = approval.detail
      card.append(detail)
      if (approval.note !== undefined && approval.note !== '') {
        const note = doc.createElement('div')
        note.className = 'phone-meta'
        note.textContent = approval.note
        card.append(note)
      }
      const actions = doc.createElement('div')
      actions.className = 'card-actions'
      for (const choice of approval.choices) {
        const btn = doc.createElement('button')
        btn.type = 'button'
        btn.className = choice.decision === 'allow' ? 'phone-btn phone-btn-primary' : 'phone-btn'
        btn.textContent = choice.label
        btn.addEventListener('click', () => {
          void post({
            type: 'decideApproval',
            approvalId: approval.approvalId,
            choiceId: choice.choiceId,
            requirementId: approval.requirementId,
          })
        })
        actions.append(btn)
      }
      card.append(actions)
      interactiveEl.append(card)
    }

    for (const request of questions.values()) {
      const card = doc.createElement('section')
      card.className = 'card-interactive'
      card.dataset['userInputId'] = request.userInputId
      const heading = doc.createElement('div')
      heading.className = 'card-title'
      heading.textContent = textOf('questionTitle')
      card.append(heading)

      const submitBtn = doc.createElement('button')
      submitBtn.type = 'button'
      submitBtn.className = 'phone-btn phone-btn-primary'
      submitBtn.textContent = textOf('submit')
      const refreshSubmitState = (): void => {
        submitBtn.disabled = request.questions.some(
          (question) =>
            !isPhoneQuestionComplete(question, draftFor(request.userInputId, question.id)),
        )
      }

      for (const question of request.questions) {
        const prompt = doc.createElement('div')
        prompt.textContent = question.question
        card.append(prompt)

        const inp = doc.createElement('input')
        inp.type = 'text'
        inp.className = 'phone-answer-input'
        inp.placeholder = textOf('answerPlaceholder')
        inp.dataset['draftKey'] = questionDraftKey(request.userInputId, question.id)
        inp.value = draftFor(request.userInputId, question.id).freeText

        const chipButtons: { readonly label: string; readonly btn: HTMLButtonElement }[] = []
        const syncChips = (): void => {
          const current = draftFor(request.userInputId, question.id)
          for (const entry of chipButtons) {
            const isSelected = current.chosen.includes(entry.label)
            entry.btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false')
            entry.btn.className = isSelected ? 'phone-btn phone-btn-primary' : 'phone-btn'
          }
          if (inp.value !== current.freeText) inp.value = current.freeText
          refreshSubmitState()
        }

        if (question.options.length > 0) {
          const chips = doc.createElement('div')
          chips.className = 'card-actions'
          for (const option of question.options) {
            const chip = doc.createElement('button')
            chip.type = 'button'
            chip.className = 'phone-btn'
            chip.textContent = option.label
            chip.dataset['questionOption'] = option.label
            chip.addEventListener('click', () => {
              const next = togglePhoneQuestionChoice(
                question,
                draftFor(request.userInputId, question.id),
                option.label,
              )
              setDraftFor(request.userInputId, question.id, next)
              syncChips()
            })
            chipButtons.push({ label: option.label, btn: chip })
            chips.append(chip)
          }
          card.append(chips)
        }

        inp.addEventListener('input', () => {
          const next = setPhoneQuestionFreeText(
            question,
            draftFor(request.userInputId, question.id),
            inp.value,
          )
          setDraftFor(request.userInputId, question.id, next)
          syncChips()
        })
        card.append(inp)
        syncChips()
      }

      refreshSubmitState()
      const actions = doc.createElement('div')
      actions.className = 'card-actions'
      submitBtn.addEventListener('click', () => {
        const answers = request.questions.map((question) =>
          buildPhoneQuestionAnswer(question, draftFor(request.userInputId, question.id)),
        )
        void post({ type: 'answerQuestion', userInputId: request.userInputId, answers })
      })
      const cancelBtn = doc.createElement('button')
      cancelBtn.type = 'button'
      cancelBtn.className = 'phone-btn'
      cancelBtn.textContent = textOf('cancel')
      cancelBtn.addEventListener('click', () => {
        void post({ type: 'cancelQuestion', userInputId: request.userInputId })
      })
      actions.append(submitBtn, cancelBtn)
      card.append(actions)
      interactiveEl.append(card)
    }

    if (focusedDraftKey !== undefined) {
      for (const candidate of interactiveEl.querySelectorAll<HTMLInputElement>(
        'input.phone-answer-input',
      )) {
        if (candidate.dataset['draftKey'] === focusedDraftKey) {
          candidate.focus()
          if (focusedStart !== null && focusedEnd !== null) {
            candidate.setSelectionRange(focusedStart, focusedEnd)
          }
          break
        }
      }
    }
    if (wasNearBottom) listEl.scrollTop = listEl.scrollHeight
  }

  const handleMessage = (raw: unknown): void => {
    if (!isRecord(raw)) return
    const type = asString(raw, 'type')
    if (type === undefined) return
    switch (type) {
      case 'status': {
        const nextModel = asString(raw, 'modelId')
        const nextTitle = asString(raw, 'title')
        const nextWorkspace = asString(raw, 'workspaceName')
        if (nextModel !== undefined) modelId = nextModel
        if (nextTitle !== undefined) chatTitle = nextTitle
        if (nextWorkspace !== undefined && chatTitle === '') chatTitle = nextWorkspace
        setHeader()
        break
      }
      case 'history': {
        items.clear()
        order.length = 0
        const rawItems = raw['items']
        if (Array.isArray(rawItems)) {
          for (const entry of rawItems) {
            const parsed = asItem(entry)
            if (parsed !== undefined) upsertItem(parsed)
          }
        }
        const nextTitle = asString(raw, 'title')
        if (nextTitle !== undefined) chatTitle = nextTitle
        isTurnActive = asString(raw, 'activeTurnId') !== undefined
        setHeader()
        renderTranscript()
        break
      }
      case 'cleared': {
        items.clear()
        order.length = 0
        approvals.clear()
        questions.clear()
        questionDrafts.clear()
        notices.length = 0
        isTurnActive = false
        setHeader()
        renderInteractive()
        renderTranscript()
        break
      }
      case 'turnState': {
        isTurnActive = raw['active'] === true
        const errorText = asString(raw, 'error')
        if (errorText !== undefined) notices.push({ level: 'error', text: errorText })
        setHeader()
        renderTranscript()
        break
      }
      case 'item': {
        const parsed = asItem(raw['item'])
        if (parsed !== undefined) {
          upsertItem(parsed)
          renderTranscript()
        }
        break
      }
      case 'delta': {
        const itemId = asString(raw, 'itemId')
        const delta = asString(raw, 'delta')
        const existing = itemId === undefined ? undefined : items.get(itemId)
        if (existing !== undefined && delta !== undefined) {
          if (asString(raw, 'field') === 'output') {
            existing.output = `${existing.output ?? ''}${delta}`
          } else {
            existing.text = `${existing.text ?? ''}${delta}`
          }
          renderTranscript()
        }
        break
      }
      case 'approval': {
        const approval = asApproval(raw)
        if (approval !== undefined) {
          approvals.set(approval.approvalId, approval)
          renderInteractive()
          renderTranscript()
        }
        break
      }
      case 'approvalResolved': {
        const approvalId = asString(raw, 'approvalId')
        if (approvalId !== undefined) {
          approvals.delete(approvalId)
          renderInteractive()
          renderTranscript()
        }
        break
      }
      case 'question': {
        const question = asQuestion(raw)
        if (question !== undefined) {
          questions.set(question.userInputId, question)
          renderInteractive()
          renderTranscript()
        }
        break
      }
      case 'openQuestions': {
        const rawList = raw['questions']
        if (Array.isArray(rawList)) {
          questions.clear()
          for (const entry of rawList) {
            if (!isRecord(entry)) continue
            const parsed = asQuestion(entry)
            if (parsed !== undefined) questions.set(parsed.userInputId, parsed)
          }
          pruneDrafts()
          renderInteractive()
          renderTranscript()
        }
        break
      }
      case 'questionSettled': {
        const userInputId = asString(raw, 'userInputId')
        if (userInputId !== undefined) {
          questions.delete(userInputId)
          questionDrafts.delete(userInputId)
          renderInteractive()
          renderTranscript()
        }
        break
      }
      case 'notice': {
        const noticeText = asString(raw, 'text')
        const levelRaw = asString(raw, 'level')
        const level = levelRaw === 'error' || levelRaw === 'warning' ? levelRaw : 'info'
        if (noticeText !== undefined) {
          notices.push({ level, text: noticeText })
          renderTranscript()
        }
        break
      }
      default: {
        break
      }
    }
  }

  const sendOrStop = async (): Promise<void> => {
    if (isTurnActive) {
      await post({ type: 'cancelTurn' })
      return
    }
    const text = inputEl.value.trim()
    if (text === '') return
    inputEl.value = ''
    const localId = `phone-${String(Date.now())}-${Math.random().toString(HEX_RADIX).slice(2, RANDOM_SLICE_END)}`
    await post({ type: 'sendMessage', localId, text })
  }

  formEl.addEventListener('submit', (event) => {
    event.preventDefault()
    void sendOrStop()
  })
  newBtn.addEventListener('click', () => {
    void post({ type: 'clearConversation' })
  })

  const connect = async (): Promise<void> => {
    setHeader()
    renderInteractive()
    renderTranscript()
    try {
      const response = await globalThis.fetch('/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Muse-Panel': '1' },
        body: '{}',
      })
      if (!response.ok || response.body === null) {
        showBanner(textOf('disconnected'))
        return
      }
      void post({ type: 'ready' })
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const chunk = await reader.read()
        if (chunk.done) break
        buffer = drainSseBuffer(
          buffer + decoder.decode(chunk.value, { stream: true }),
          handleMessage,
        )
      }
      showBanner(textOf('disconnected'))
    } catch (error: unknown) {
      // NARROW: network/stream interruption shows the reconnect banner; unexpected bugs propagate.
      if (error instanceof TypeError) {
        showBanner(textOf('disconnected'))
        return
      }
      if (error instanceof DOMException) {
        showBanner(textOf('disconnected'))
        return
      }
      throw error
    }
  }

  if (options.autoConnect === false) {
    setHeader()
    renderInteractive()
    renderTranscript()
  } else {
    void connect()
  }

  return { handleMessage }
}
