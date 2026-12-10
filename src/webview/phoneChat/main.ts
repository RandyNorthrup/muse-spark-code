// M132 (D267): standalone mobile chat client served to phones over Tailscale
// Serve via `startCompanionServer`'s authenticated `launchPage` bootstrap.
// Zero runtime imports so esbuild emits a single self-contained ES module.
import './phoneChat.css'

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
  questions: {
    id: string
    header: string
    question: string
    mode: string
    options: { label: string; description?: string }[]
  }[]
}

interface PhoneNoticeView {
  level: 'info' | 'warning' | 'error'
  text: string
}

interface PhoneConfig {
  workspaceName?: string
  copy?: Record<string, string>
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
  const parsed: PhoneQuestionView['questions'] = []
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
    const options: { label: string; description?: string }[] = []
    for (const opt of optionsRaw) {
      if (!isRecord(opt)) continue
      const label = asString(opt, 'label')
      if (label === undefined) continue
      const description = asString(opt, 'description')
      options.push({ label, ...(description !== undefined && { description }) })
    }
    parsed.push({ id, header, question, mode, options })
  }
  return { userInputId, questions: parsed }
}

function readConfig(): PhoneConfig {
  const element = document.querySelector('#muse-phone-config')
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

function startPhoneChat(): void {
  const cfg = readConfig()
  const copy = cfg.copy ?? {}
  const textOf = (key: string, fallback = ''): string => copy[key] ?? fallback

  const lightQuery = globalThis.matchMedia('(prefers-color-scheme: light)')
  const contrastQuery = globalThis.matchMedia('(prefers-contrast: more)')
  const applyTheme = (): void => {
    const isLight = lightQuery.matches
    const isHighContrast = contrastQuery.matches
    const lightTheme = isHighContrast ? 'hc-light' : 'light'
    const darkTheme = isHighContrast ? 'hc-dark' : 'dark'
    document.documentElement.dataset['msTheme'] = isLight ? lightTheme : darkTheme
  }
  applyTheme()
  lightQuery.addEventListener('change', applyTheme)
  contrastQuery.addEventListener('change', applyTheme)

  const titleEl = document.querySelector<HTMLElement>('#phone-title')
  const metaEl = document.querySelector<HTMLElement>('#phone-meta')
  const bannerEl = document.querySelector<HTMLElement>('#phone-banner')
  const listEl = document.querySelector<HTMLElement>('#phone-transcript')
  const formEl = document.querySelector('#phone-composer')
  const inputEl = document.querySelector('#phone-input')
  const sendBtn = document.querySelector('#phone-send')
  const newBtn = document.querySelector('#phone-new')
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
    return
  }

  const items = new Map<string, PhoneItemView>()
  const order: string[] = []
  const approvals = new Map<string, PhoneApprovalView>()
  const questions = new Map<string, PhoneQuestionView>()
  const notices: PhoneNoticeView[] = []
  let isTurnActive = false
  let modelId = ''
  let chatTitle = cfg.workspaceName ?? textOf('title')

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

  const render = (): void => {
    const wasNearBottom =
      listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < NEAR_BOTTOM_PX
    listEl.textContent = ''
    if (
      order.length === 0 &&
      approvals.size === 0 &&
      questions.size === 0 &&
      notices.length === 0
    ) {
      const empty = document.createElement('p')
      empty.className = 'phone-empty'
      empty.textContent = textOf('emptyChat')
      listEl.append(empty)
      return
    }
    for (const id of order) {
      const item = items.get(id)
      if (item === undefined) continue
      if (item.kind === 'userMessage' || item.kind === 'agentMessage') {
        const div = document.createElement('div')
        div.className = item.kind === 'userMessage' ? 'msg msg-user' : 'msg msg-assistant'
        div.textContent = item.text ?? ''
        listEl.append(div)
      } else if (item.kind === 'toolCall' || item.kind === 'userShell') {
        const details = document.createElement('details')
        details.className = 'msg msg-tool'
        const summary = document.createElement('summary')
        const toolStatusLabels: Readonly<Record<string, string>> = {
          failed: 'toolFailed',
          completed: 'toolDone',
        }
        const statusLabel = textOf(toolStatusLabels[item.status] ?? 'toolRunning')
        summary.textContent = `${item.tool ?? item.kind} · ${statusLabel}`
        details.append(summary)
        const body = item.failureReason ?? item.output
        if (body !== undefined && body !== '') {
          const pre = document.createElement('pre')
          pre.textContent = body
          details.append(pre)
        }
        listEl.append(details)
      }
    }
    for (const approval of approvals.values()) {
      const card = document.createElement('section')
      card.className = 'card-interactive'
      const heading = document.createElement('div')
      heading.className = 'card-title'
      heading.textContent = `${textOf('approvalTitle')}: ${approval.toolName}`
      card.append(heading)
      const detail = document.createElement('div')
      detail.className = 'card-detail'
      detail.textContent = approval.detail
      card.append(detail)
      if (approval.note !== undefined && approval.note !== '') {
        const note = document.createElement('div')
        note.className = 'phone-meta'
        note.textContent = approval.note
        card.append(note)
      }
      const actions = document.createElement('div')
      actions.className = 'card-actions'
      for (const choice of approval.choices) {
        const btn = document.createElement('button')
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
      listEl.append(card)
    }
    for (const request of questions.values()) {
      const card = document.createElement('section')
      card.className = 'card-interactive'
      const heading = document.createElement('div')
      heading.className = 'card-title'
      heading.textContent = textOf('questionTitle')
      card.append(heading)
      const inputs = new Map<string, HTMLInputElement>()
      for (const question of request.questions) {
        const prompt = document.createElement('div')
        prompt.textContent = question.question
        card.append(prompt)
        const inp = document.createElement('input')
        inp.type = 'text'
        inp.className = 'phone-answer-input'
        inp.placeholder = textOf('answerPlaceholder')
        if (question.options.length > 0) {
          const chips = document.createElement('div')
          chips.className = 'card-actions'
          for (const option of question.options) {
            const chip = document.createElement('button')
            chip.type = 'button'
            chip.className = 'phone-btn'
            chip.textContent = option.label
            chip.addEventListener('click', () => {
              inp.value = option.label
            })
            chips.append(chip)
          }
          card.append(chips)
        }
        card.append(inp)
        inputs.set(question.id, inp)
      }
      const actions = document.createElement('div')
      actions.className = 'card-actions'
      const submitBtn = document.createElement('button')
      submitBtn.type = 'button'
      submitBtn.className = 'phone-btn phone-btn-primary'
      submitBtn.textContent = textOf('submit')
      submitBtn.addEventListener('click', () => {
        const answers = request.questions.map((question) => {
          const val = (inputs.get(question.id)?.value ?? '').trim()
          const isMatched = question.options.some((option) => option.label === val)
          return isMatched
            ? { questionId: question.id, selectedLabel: val }
            : { questionId: question.id, freeText: val }
        })
        void post({ type: 'answerQuestion', userInputId: request.userInputId, answers })
      })
      const cancelBtn = document.createElement('button')
      cancelBtn.type = 'button'
      cancelBtn.className = 'phone-btn'
      cancelBtn.textContent = textOf('cancel')
      cancelBtn.addEventListener('click', () => {
        void post({ type: 'cancelQuestion', userInputId: request.userInputId })
      })
      actions.append(submitBtn, cancelBtn)
      card.append(actions)
      listEl.append(card)
    }
    for (const notice of notices) {
      const div = document.createElement('div')
      div.className = notice.level === 'error' ? 'msg msg-error' : 'msg msg-notice'
      div.textContent = notice.text
      listEl.append(div)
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
        render()
        break
      }
      case 'cleared': {
        items.clear()
        order.length = 0
        approvals.clear()
        questions.clear()
        notices.length = 0
        isTurnActive = false
        setHeader()
        render()
        break
      }
      case 'turnState': {
        isTurnActive = raw['active'] === true
        const errorText = asString(raw, 'error')
        if (errorText !== undefined) notices.push({ level: 'error', text: errorText })
        setHeader()
        render()
        break
      }
      case 'item': {
        const parsed = asItem(raw['item'])
        if (parsed !== undefined) {
          upsertItem(parsed)
          render()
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
          render()
        }
        break
      }
      case 'approval': {
        const approval = asApproval(raw)
        if (approval !== undefined) {
          approvals.set(approval.approvalId, approval)
          render()
        }
        break
      }
      case 'approvalResolved': {
        const approvalId = asString(raw, 'approvalId')
        if (approvalId !== undefined) {
          approvals.delete(approvalId)
          render()
        }
        break
      }
      case 'question': {
        const question = asQuestion(raw)
        if (question !== undefined) {
          questions.set(question.userInputId, question)
          render()
        }
        break
      }
      case 'questionSettled': {
        const userInputId = asString(raw, 'userInputId')
        if (userInputId !== undefined) {
          questions.delete(userInputId)
          render()
        }
        break
      }
      case 'notice': {
        const noticeText = asString(raw, 'text')
        const levelRaw = asString(raw, 'level')
        const level = levelRaw === 'error' || levelRaw === 'warning' ? levelRaw : 'info'
        if (noticeText !== undefined) {
          notices.push({ level, text: noticeText })
          render()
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
    render()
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

  void connect()
}

startPhoneChat()
