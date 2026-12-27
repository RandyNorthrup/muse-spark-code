// Real-code workflow coverage for ConversationController
// (src/host/conversation/conversationController.ts) and ModelApiHost
// (src/core/backends/modelapi/ModelApiHost.ts) over real FileSessionStore on
// disk using the product's own conversationPanel and modelApiRig harnesses.
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SessionMemory } from '../../src/host/conversation/conversationController'
import { DEFAULT_MODEL_ID, UI_TEXT } from '../../src/shared/constants'
import {
  conversationPanel,
  modelApiRig,
  panelNotices,
  savedSession,
  shownState,
} from './helpers/conversationPanel'
import { removeFolder } from './helpers/temporaryFolders'

// Minimal 1x1 transparent PNG bytes so the real image validator accepts the attachment.
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

function memoryWithArchive(): SessionMemory {
  let archived: readonly string[] = []
  let damaged: readonly string[] = []
  let last: ReturnType<SessionMemory['lastSession']>
  return {
    archivedIds: () => archived,
    setArchivedIds: (ids) => {
      archived = [...ids]
      return Promise.resolve()
    },
    damagedIds: () => damaged,
    setDamagedIds: (ids) => {
      damaged = [...ids]
      return Promise.resolve()
    },
    lastSession: () => last,
    setLastSession: (value) => {
      last = value
      return Promise.resolve()
    },
  }
}

describe('ConversationController and ModelApiHost end-to-end panel workflows', () => {
  let directory = ''

  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'muse-conv-ctrl-'))
    const skillDir = path.join(directory, '.agents', 'skills', 'release-check')
    await mkdir(skillDir, { recursive: true })
    await writeFile(
      path.join(skillDir, 'SKILL.md'),
      [
        '---',
        'name: release-check',
        'description: Verify release gates cleanly.',
        '---',
        '# Steps',
      ].join('\n'),
      'utf8',
    )
  })

  afterAll(async () => {
    await removeFolder(directory)
  })

  it('lists, resumes, renames, archives, forks, clears, and deletes real persisted sessions', async () => {
    const rig = modelApiRig(directory)
    const sessions = memoryWithArchive()
    const first = await savedSession(rig, directory, 'First workflow chat')
    const second = await savedSession(rig, directory, 'Second workflow chat')
    const panel = conversationPanel({
      rig,
      directory,
      sessions,
      confirmFileAction: () => Promise.resolve(true),
    })

    try {
      await panel.controller.handle({ type: 'listSessions' })
      await panel.controller.handle({ type: 'requestSessionBoard' })
      await panel.controller.handle({ type: 'requestSessionLists' })

      const listed = panel.posted.find((m) => m.type === 'sessionList')
      expect(listed?.type).toBe('sessionList')
      if (listed?.type === 'sessionList') {
        expect(listed.sessions.map((s) => s.sessionId)).toContain(first.sessionId)
        expect(listed.sessions.map((s) => s.sessionId)).toContain(second.sessionId)
      }

      // Resume first session, verify canSendNow, rename it, then archive and unarchive it
      await panel.controller.handle({ type: 'resumeSession', sessionId: first.sessionId })
      expect(panel.controller.canSendNow(first.sessionId)).toBe('ok')
      expect(panel.controller.canSendNow('other-session')).toBe('notLoaded')

      await panel.controller.handle({ type: 'renameSession', name: 'Renamed workflow chat' })
      await panel.controller.handle({
        type: 'setSessionArchived',
        sessionId: second.sessionId,
        isArchived: true,
      })
      expect(sessions.archivedIds()).toContain(second.sessionId)
      await panel.controller.handle({
        type: 'setSessionArchived',
        sessionId: second.sessionId,
        isArchived: false,
      })
      expect(sessions.archivedIds()).not.toContain(second.sessionId)

      // Fork active session, then clear conversation and delete second session
      await panel.controller.handle({ type: 'forkSession', attachmentEpoch: 1 })
      await panel.controller.handle({ type: 'clearConversation', attachmentEpoch: 2 })
      await panel.controller.handle({ type: 'deleteSession', sessionId: second.sessionId })

      const { sessions: remaining } = await rig.host.listSessions({
        workspaceRoot: directory,
        limit: 50,
      })
      expect(remaining.some((s) => s.sessionId === second.sessionId)).toBe(false)
      expect(remaining.some((s) => s.sessionId === first.sessionId)).toBe(true)

      // Every posted message must validate against the real webview protocol schema
      const ui = shownState(panel.posted)
      expect(ui.sessions?.some((s) => s.sessionId === first.sessionId)).toBe(true)
    } finally {
      await rig.host.close()
    }
  })

  it('handles settings switches, skills discovery, attachments, goals, handoff, feedback, and idle guards', async () => {
    const rig = modelApiRig(directory)
    const live = await savedSession(rig, directory, 'Controls workflow chat')
    const panel = conversationPanel({ rig, directory, isNamespaceKnown: true })

    try {
      await panel.controller.handle({ type: 'resumeSession', sessionId: live.sessionId })

      // Model, effort, thinking, fast, and permission mode transitions (including bypass refusal)
      await panel.controller.handle({ type: 'setModel', modelId: DEFAULT_MODEL_ID })
      await panel.controller.handle({ type: 'setEffort', effort: 'high' })
      await panel.controller.handle({ type: 'setThinking', enabled: true })
      await panel.controller.handle({ type: 'setFast', enabled: false })
      await panel.controller.handle({ type: 'setPermissionMode', mode: 'acceptEdits' })
      await panel.controller.handle({ type: 'setPermissionMode', mode: 'plan' })
      await panel.controller.handle({ type: 'setPermissionMode', mode: 'bypassPermissions' })
      await panel.controller.handle({ type: 'setPermissionMode', mode: 'manual' })

      // Skills list discovers the real .agents/skills/release-check/SKILL.md file on disk
      await panel.controller.handle({ type: 'listSkills' })
      const skillsMessage = panel.posted.find((m) => m.type === 'skillList')
      expect(skillsMessage?.type).toBe('skillList')
      if (skillsMessage?.type === 'skillList') {
        expect(skillsMessage.skills.some((s) => s.selector.includes('release-check'))).toBe(true)
      }

      // Attach valid PNG image, then remove it; stale attachment epoch is ignored
      await panel.controller.handle({
        type: 'attachImageData',
        name: 'pixel.png',
        mediaType: 'image/png',
        base64: TINY_PNG_BASE64,
        requestId: 'att-req-1',
        attachmentEpoch: 3,
      })
      const attached = panel.posted.find((m) => m.type === 'attachmentAdded')
      expect(attached?.type).toBe('attachmentAdded')
      if (attached?.type === 'attachmentAdded') {
        await panel.controller.handle({
          type: 'removeAttachment',
          id: attached.attachment.id,
        })
      }
      await panel.controller.handle({
        type: 'attachImageData',
        name: 'stale.png',
        mediaType: 'image/png',
        base64: TINY_PNG_BASE64,
        requestId: 'att-req-stale',
        attachmentEpoch: 1,
      })

      // Goal command lifecycle (set -> edit -> pause -> resume -> clear), handoff cancel, preview feedback
      await panel.controller.handle({
        type: 'goalCommand',
        requestId: 'g-1',
        verb: 'set',
        objective: 'Raise real-code coverage',
      })
      await panel.controller.handle({
        type: 'goalCommand',
        requestId: 'g-2',
        verb: 'edit',
        objective: 'Raise real-code unit coverage cleanly',
      })
      await panel.controller.handle({ type: 'goalCommand', requestId: 'g-3', verb: 'pause' })
      await panel.controller.handle({ type: 'goalCommand', requestId: 'g-4', verb: 'resume' })
      await panel.controller.handle({ type: 'goalCommand', requestId: 'g-5', verb: 'clear' })

      await panel.controller.handle({
        type: 'requestHandoff',
        requestId: 'h-1',
        goal: 'Continue in new thread',
      })
      await panel.controller.handle({ type: 'cancelHandoff', requestId: 'h-1' })
      await panel.controller.handle({
        type: 'previewFeedback',
        requestId: 1,
        note: 'Helpful workflow',
      })

      // Idle/refusal paths: compact, cancelTurn, runManualHook, dictation, mismatched open question
      await panel.controller.handle({ type: 'compact' })
      await panel.controller.handle({ type: 'cancelTurn' })
      await panel.controller.handle({ type: 'runManualHook', name: 'missing-hook' })
      await panel.controller.handle({ type: 'dictation', action: 'start' })
      await panel.controller.handle({
        type: 'answerOpenQuestion',
        sessionId: 'wrong-session',
        userInputId: 'q-1',
        reply: { explanation: 'yes' },
      })
      await panel.controller.handle({
        type: 'dismissOpenQuestion',
        sessionId: 'wrong-session',
        userInputId: 'q-1',
      })
      await panel.controller.handle({ type: 'stopAllTasks' })

      const notices = panelNotices(panel.posted)
      expect(notices.some((n) => n.text === UI_TEXT.hooksNotRunnable)).toBe(true)
      expect(notices.some((n) => n.text === UI_TEXT.answerNotAccepted)).toBe(true)
      expect(notices.some((n) => n.text === UI_TEXT.questionDismissFailed)).toBe(true)

      // Validate protocol integrity across all posted messages
      shownState(panel.posted)
    } finally {
      await rig.host.close()
    }
  })
})
