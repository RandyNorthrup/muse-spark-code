import * as acp from '@agentclientprotocol/sdk/unstable'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import type { PaidGrantStore } from '../../src/acp/paid'
import { AgentWorktreeSession } from '../../src/core/bestOfN/agentWorktreeSession'
import type { WorktreeSessionEvent } from '../../src/core/bestOfN/worktreeConversationHost'
import { GitExitError } from '../../src/host/git'
import { TeamCleanup, type TeamCopy } from '../../src/host/team/teamCleanup'
import { createExecClient } from '../../src/runtime/exec/execClient'
import { createLifecycle } from '../../src/runtime/exec/execLimits'
import type { ExecSink } from '../../src/runtime/exec/execOutput'
import type { ExecDenial, ExecEventBody } from '../../src/runtime/exec/execProtocol'
import { createLspTabConsent } from '../../src/runtime/lsp/lspConsent'
import { openPanelGit } from '../../src/runtime/panel/git/panelGit'
import type { AccountEvent } from '../../src/shared/accounts'
import type { AgentEvent } from '../../src/shared/agentEvents'
import { MODEL_API_PRICED_MODELS, UI_TEXT } from '../../src/shared/constants'
import type { HostServices } from '../../src/shared/hostApi/methods'
import { EN } from '../../src/shared/l10n/en'
import { Usd } from '../../src/shared/usd'
import { collectingLogger } from './helpers/collectingLogger'
import { modelApiRig } from './helpers/conversationPanel'

const execFileAsync = promisify(execFile)
const tempDirs: string[] = []
const NOOP_DISPOSE = () => undefined
const NOOP_REGISTER = () => NOOP_DISPOSE

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

const UNUSED_HOST: HostServices = {
  request: () => Promise.reject(new Error('unused')),
  notify: () => undefined,
}

describe('openPanelGit, createExecClient, createLspTabConsent, AgentWorktreeSession, and TeamCleanup real-code workflows', () => {
  it('opens PanelGit across untrusted, non-repo, and real git repository states', async () => {
    const repoDir = await mkdtemp(path.join(os.tmpdir(), 'muse-panel-git-'))
    const plainDir = await mkdtemp(path.join(os.tmpdir(), 'muse-panel-plain-'))
    const dataFolder = await mkdtemp(path.join(os.tmpdir(), 'muse-panel-data-'))
    tempDirs.push(repoDir, plainDir, dataFolder)

    await execFileAsync('git', ['init'], { cwd: repoDir })
    const log = collectingLogger([])
    const host = UNUSED_HOST

    const runGit = async (args: readonly string[], cwd: string) => {
      try {
        const res = await execFileAsync('git', [...args], { cwd })
        return res.stdout
      } catch (error: unknown) {
        throw new GitExitError(128, String(error), args.join(' '))
      }
    }

    const secrets = {
      get: () => Promise.resolve(undefined),
      store: () => Promise.resolve(),
      delete: () => Promise.resolve(),
    }

    const basePorts = {
      host,
      workspaceRoot: repoDir,
      runGit,
      isTrusted: () => false,
      secrets,
      fetch: globalThis.fetch,
      userAgent: 'muse-spark-code/0.19.3',
      useGhLogin: () => false,
      editorLeaseOffered: false,
      links: {
        read: () => Promise.resolve(undefined),
        write: () => Promise.resolve(),
      },
      dataFolder,
      signal: new AbortController().signal,
      log,
    }

    // Untrusted workspace returns unavailable PanelGit
    const untrusted = await openPanelGit(basePorts, EN, 'en')
    expect(untrusted.isAvailable).toBe(false)
    untrusted.dispose()

    // Non-repository returns unavailable PanelGit
    const noRepo = await openPanelGit(
      { ...basePorts, workspaceRoot: plainDir, isTrusted: () => true },
      EN,
      'en',
    )
    expect(noRepo.isAvailable).toBe(false)
    noRepo.dispose()

    // Trusted real git repository returns available PanelGit and creates a conversation git adapter
    const available = await openPanelGit(
      { ...basePorts, isTrusted: () => true, editorLeaseOffered: true },
      EN,
      'en',
    )
    expect(available.isAvailable).toBe(true)
    const adapter = available.createGit({
      post: () => undefined,
      notice: () => undefined,
      say: () => undefined,
      sessionId: () => 'sess-1',
    })
    expect(typeof adapter.dispose).toBe('function')
    adapter.dispose()
    available.dispose()
  })

  it('routes ACP notifications, edit tracking, permission denials, and elicitations over real ACP connectWith in createExecClient', async () => {
    const emitted: ExecEventBody[] = []
    const denials: ExecDenial[] = []
    const filesChanged: (readonly string[])[] = []
    const accountNotices: AccountEvent[] = []
    let questionCount = 0
    let shouldFailEmit = false

    const sink: ExecSink = {
      emit: (event) => {
        if (shouldFailEmit) throw new Error('unsafe')
        emitted.push(event)
      },
      message: () => undefined,
      finish: () => Promise.resolve(),
      forceFinish: () => undefined,
      isStalled: false,
      resultExitCode: undefined,
    }

    const lifecycle = createLifecycle({
      processStartMs: Date.now(),
      timeoutMs: undefined,
      now: Date.now,
      setTimer: NOOP_REGISTER,
      onSignal: NOOP_REGISTER,
      forceFinish: () => undefined,
      exit: () => {
        throw new Error('exit')
      },
    })

    const client = createExecClient({
      sink,
      lifecycle,
      onDenial: (denial) => {
        denials.push(denial)
      },
      onQuestion: (count) => {
        questionCount += count
      },
      onFilesChanged: (paths) => {
        filesChanged.push(paths)
      },
      onAccountNotice: (event) => {
        accountNotices.push(event)
      },
    })

    let permResult1: unknown
    let permResult2: unknown
    let elicitResult: unknown

    const agent = acp
      .agent({ name: 'test-agent' })
      .onRequest('initialize', () => ({
        protocolVersion: 1,
        agentCapabilities: {},
      }))
      .onRequest('session/new', async ({ client: peer }) => {
        // Send edit tool_call + completed update
        await peer.notify('session/update', {
          sessionId: 's1',
          update: {
            sessionUpdate: 'tool_call',
            toolCallId: 'tc-1',
            kind: 'edit',
            title: 'Edit file',
            locations: [{ path: 'src/a.ts' }],
          },
        })
        await peer.notify('session/update', {
          sessionId: 's1',
          update: {
            sessionUpdate: 'tool_call_update',
            toolCallId: 'tc-1',
            status: 'completed',
            locations: [{ path: 'src/a.ts' }, { path: 'src/b.ts' }],
          },
        })
        // Send agent_message_chunk with accountNotice metadata
        await peer.notify('session/update', {
          sessionId: 's1',
          update: {
            sessionUpdate: 'agent_message_chunk',
            content: { type: 'text', text: '' },
            _meta: {
              accountNotice: {
                type: 'spread',
                provider: 'openai',
                account: 'acct-b',
                time: '2026-12-09T00:00:00Z',
                workerId: 'worker-1',
              },
            },
          },
        })
        // Send pass-through update
        await peer.notify('session/update', {
          sessionId: 's1',
          update: { sessionUpdate: 'plan', entries: [] },
        })
        // Permission requests (reject_once vs cancelled)
        permResult1 = await peer.request('session/request_permission', {
          sessionId: 's1',
          toolCall: { toolCallId: 'tc-2', kind: 'execute', locations: [{ path: 'cmd' }] },
          options: [{ optionId: 'opt-reject', kind: 'reject_once', name: 'Reject' }],
        })
        permResult2 = await peer.request('session/request_permission', {
          sessionId: 's1',
          toolCall: { toolCallId: 'tc-3', locations: [] },
          options: [{ optionId: 'opt-allow', kind: 'allow_once', name: 'Allow' }],
        })
        // Elicitation request
        elicitResult = await peer.request('elicitation/create', {
          sessionId: 's1',
          mode: 'form',
          message: 'Question?',
          requestedSchema: { type: 'object', properties: {} },
        })
        // Sink error latches internal failure
        shouldFailEmit = true
        await peer.notify('session/update', {
          sessionId: 's1',
          update: { sessionUpdate: 'plan', entries: [] },
        })
        return { sessionId: 's1' }
      })

    await client.connectWith(agent, async (connection) => {
      await connection.request('initialize', { protocolVersion: 1, clientCapabilities: {} })
      await connection.request('session/new', { cwd: process.cwd(), mcpServers: [] })
    })

    expect(filesChanged).toEqual([['src/a.ts', 'src/b.ts']])
    expect(accountNotices.length).toBe(1)
    expect(emitted.some((e) => e.type === 'update')).toBe(true)
    expect(permResult1).toEqual({ outcome: { outcome: 'selected', optionId: 'opt-reject' } })
    expect(permResult2).toEqual({ outcome: { outcome: 'cancelled' } })
    expect(denials.length).toBe(2)
    expect(elicitResult).toEqual({ action: 'cancel' })
    expect(questionCount).toBe(1)
    expect(lifecycle.cause).toEqual({ kind: 'internal' })
    lifecycle.dispose()
  })

  it('persists and validates keyed Tab consent in createLspTabConsent across malformed files, Allow once, Always, and Deny', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-lsp-consent-'))
    tempDirs.push(dir)
    const alwaysFile = path.join(dir, 'tab-always.json')
    const log = collectingLogger([])
    const stored = new Set<'tab'>()
    const notices: string[] = []
    let nextAnswer: string | undefined = UI_TEXT.allowOnce
    let isOn = true

    const grants: PaidGrantStore = {
      read: () => new Set(stored),
      add: (_ws, features) => {
        for (const f of features) if (f === 'tab') stored.add(f)
        return Promise.resolve()
      },
      forget: (features) => {
        for (const f of features) if (f === 'tab') stored.delete(f)
        return Promise.resolve()
      },
    }

    // Seed malformed JSON to cover readAlways SyntaxError recovery
    await writeFile(alwaysFile, '{bad-json', 'utf8')

    const makeConsent = (ask: () => Promise<string | undefined>) =>
      createLspTabConsent({
        workspace: dir,
        isOn: () => isOn,
        canRemember: true,
        grants,
        alwaysFile,
        budgetUsd: Usd.from(1).toAmount(),
        ask,
        notify: (text) => {
          notices.push(text)
        },
        log,
      })

    const consent = makeConsent(() => Promise.resolve(nextAnswer))
    const pricedModel = MODEL_API_PRICED_MODELS.contributor[0]

    // Allow once grants for this window
    const grantOnce = await consent.requestUse(pricedModel)
    expect(grantOnce?.scope).toBe('window')
    expect(grantOnce?.isCurrent()).toBe(true)

    // Fresh instance with Allow always persists alwaysFile
    nextAnswer = UI_TEXT.paidAllowAlways
    const consentAlways = makeConsent(() => Promise.resolve(nextAnswer))
    const grantAlways = await consentAlways.requestUse(pricedModel)
    expect(grantAlways?.scope).toBe('always')

    // Re-reading persisted alwaysFile answers without asking
    let askedAgain = 0
    const consentReused = makeConsent(() => {
      askedAgain += 1
      return Promise.resolve(UI_TEXT.paidDeny)
    })
    const grantReused = await consentReused.requestUse(pricedModel)
    expect(grantReused?.scope).toBe('always')
    expect(askedAgain).toBe(0)

    // Turning feature off denies immediately
    isOn = false
    expect(await consentReused.requestUse(pricedModel)).toBeUndefined()
    expect(notices).toEqual([])
  })

  it('translates AgentSession events, captures lastMessage, validates requirements, and fires onTerminal in AgentWorktreeSession', async () => {
    const workspaceDir = await mkdtemp(path.join(os.tmpdir(), 'muse-wt-sess-'))
    tempDirs.push(workspaceDir)
    const rig = modelApiRig(workspaceDir)
    const realSession = await rig.host.startSession({
      workspaceRoot: workspaceDir,
      modelId: 'meta/muse-spark',
      approvalMode: 'denyUnmatched',
    })

    let capturedListener: ((event: AgentEvent) => void) | undefined
    let terminalCount = 0
    const decided: unknown[] = []
    let cancelledQuestions: string | undefined
    let cancelCalls = 0
    let allowanceRead: number | undefined

    const wrapped = new AgentWorktreeSession(
      {
        sessionId: realSession.sessionId,
        modelId: realSession.modelId,
        setModelCallAllowance: (remaining) => {
          allowanceRead = remaining?.()
          realSession.setModelCallAllowance(remaining)
        },
        sendTurn: realSession.sendTurn.bind(realSession),
        steer: realSession.steer.bind(realSession),
        setModel: realSession.setModel.bind(realSession),
        setReasoningEffort: realSession.setReasoningEffort.bind(realSession),
        setApprovalMode: realSession.setApprovalMode.bind(realSession),
        compact: realSession.compact.bind(realSession),
        answerQuestions: realSession.answerQuestions.bind(realSession),
        deferQuestions: realSession.deferQuestions.bind(realSession),
        clarifyQuestions: realSession.clarifyQuestions.bind(realSession),
        moveToBackground: realSession.moveToBackground.bind(realSession),
        stopTask: realSession.stopTask.bind(realSession),
        stopAllTasks: realSession.stopAllTasks.bind(realSession),
        runUserShell: realSession.runUserShell.bind(realSession),
        controlSubagent: realSession.controlSubagent.bind(realSession),
        messageSubagent: realSession.messageSubagent.bind(realSession),
        controlGoal: realSession.controlGoal.bind(realSession),
        readOutput: realSession.readOutput.bind(realSession),
        listSkills: realSession.listSkills.bind(realSession),
        rename: realSession.rename.bind(realSession),
        dispose: realSession.dispose.bind(realSession),
        onEvent: (listener) => {
          capturedListener = listener
          return () => {
            capturedListener = undefined
          }
        },
        decideApproval: (decision) => {
          decided.push(decision)
          return Promise.resolve()
        },
        cancelQuestions: (id) => {
          cancelledQuestions = id
          return Promise.resolve()
        },
        cancel: () => {
          cancelCalls += 1
          return Promise.resolve()
        },
      },
      () => {
        terminalCount += 1
      },
    )

    expect(wrapped.sessionId).toBe(realSession.sessionId)
    wrapped.setModelCallAllowance(() => 5)
    expect(allowanceRead).toBe(5)
    expect(wrapped.lastMessage()).toBeUndefined()

    const forwarded: WorktreeSessionEvent[] = []
    const unsub = wrapped.onEvent((event) => {
      forwarded.push(event)
    })

    capturedListener?.({ type: 'turnStarted', turnId: 't1' })
    capturedListener?.({
      type: 'tokenUsage',
      inputTokens: 10,
      outputTokens: 5,
    })
    capturedListener?.({
      type: 'approvalRequested',
      approvalId: 'a1',
      itemId: 'ai-1',
      toolName: 'bash',
      rawArgs: '{"command":"ls"}',
      requirementId: { approvalId: 'a1', sourceIndex: 0 },
      subject: { kind: 'command', command: 'ls' },
      availableChoices: [],
      isJudgeEscalated: false,
      isProtectedWrite: false,
    })
    capturedListener?.({
      type: 'questionRequested',
      userInputId: 'q1',
      itemId: 'qi-1',
      questions: [],
    })
    capturedListener?.({
      type: 'itemCompleted',
      item: { itemId: 'm1', kind: 'agentMessage', status: 'completed', text: 'Final report' },
    })
    capturedListener?.({
      type: 'turnCompleted',
      turnId: 't1',
      terminal: 'completed',
      reason: 'done',
      retryable: false,
      refused: true,
    })

    expect(wrapped.lastMessage()).toBe('Final report')
    expect(terminalCount).toBe(1)
    expect(forwarded.map((e) => e.type)).toEqual([
      'turnStarted',
      'modelRequestCompleted',
      'approvalRequested',
      'questionRequested',
      'turnCompleted',
    ])

    // Invalid requirementId throws; valid requirementId delegates to session.decideApproval
    await expect(
      wrapped.decideApproval({ approvalId: 'a1', choiceId: 'deny', requirementId: null }),
    ).rejects.toThrow('A worktree decline carried no requirement')
    await wrapped.decideApproval({
      approvalId: 'a1',
      choiceId: 'deny',
      requirementId: { approvalId: 'a1', sourceIndex: 0 },
    })
    expect(decided.length).toBe(1)

    await wrapped.cancelQuestions('q1')
    expect(cancelledQuestions).toBe('q1')
    await wrapped.cancel()
    expect(cancelCalls).toBe(1)
    unsub()
  })

  it('measures diskUse and safely sweeps terminal/quarantined copies and agent refs while refusing escapes in TeamCleanup', async () => {
    const rootDir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'muse-team-clean-')))
    const outsideDir = await realpath(await mkdtemp(path.join(os.tmpdir(), 'muse-team-out-')))
    tempDirs.push(rootDir, outsideDir)

    const mergedCopyDir = path.join(rootDir, 'copy-merged')
    const activeCopyDir = path.join(rootDir, 'copy-active')
    const quarCopyDir = path.join(rootDir, 'copy-quar')
    await mkdir(path.join(mergedCopyDir, 'sub'), { recursive: true })
    await mkdir(activeCopyDir, { recursive: true })
    await mkdir(quarCopyDir, { recursive: true })
    await writeFile(path.join(mergedCopyDir, 'sub', 'a.txt'), 'hello world', 'utf8')
    await writeFile(path.join(activeCopyDir, 'b.txt'), 'active', 'utf8')
    await writeFile(path.join(quarCopyDir, 'c.txt'), 'quar', 'utf8')
    await writeFile(path.join(outsideDir, 'secret.txt'), 'keep', 'utf8')

    // Symlink inside mergedCopyDir must be unlinked without touching target outside rootDir
    try {
      await symlink(path.join(outsideDir, 'secret.txt'), path.join(mergedCopyDir, 'link.txt'))
    } catch {
      // Windows without symlink privilege: regular file path still exercises walkCopy cleanly
    }

    const removedRefs: [string, string][] = []
    let shouldConfirmQuarantine = false
    const cleanup = new TeamCleanup(rootDir, {
      mayRemove: () => Promise.resolve(true),
      hasFreshHint: () => Promise.resolve(false),
      confirmQuarantine: () => Promise.resolve(shouldConfirmQuarantine),
      removeRef: (ref, oid) => {
        removedRefs.push([ref, oid])
        return Promise.resolve()
      },
    })

    expect(await cleanup.diskUse(mergedCopyDir)).toBeGreaterThanOrEqual(11)
    // Escape outside storageRoot must throw checkpointFailed
    await expect(cleanup.diskUse(outsideDir)).rejects.toThrow(UI_TEXT.checkpointFailed)

    const copies: TeamCopy[] = [
      {
        path: mergedCopyDir,
        windowInstanceId: 'w1',
        taskId: 't1',
        outcome: 'merged',
        quarantined: false,
      },
      {
        path: activeCopyDir,
        windowInstanceId: 'w1',
        taskId: 't2',
        outcome: null,
        quarantined: false,
      },
      {
        path: quarCopyDir,
        windowInstanceId: 'w1',
        taskId: 't3',
        outcome: 'merged',
        quarantined: true,
      },
    ]
    const refs = [
      { name: 'refs/heads/agents/t1', oid: 'oid1', outcome: 'merged', owner: copies[0]! },
      { name: 'refs/heads/agents/../main', oid: 'oid2', outcome: 'merged', owner: copies[0]! },
      { name: 'refs/heads/main', oid: 'oid3', outcome: 'merged', owner: copies[0]! },
    ]

    // Startup sweep (isUserCleanup=false) removes mergedCopyDir + safe agent ref only; skips active & quarantined
    const swept1 = await cleanup.sweep(copies, refs, false)
    expect(swept1).toEqual([mergedCopyDir])
    expect(removedRefs).toEqual([['refs/heads/agents/t1', 'oid1']])

    // User cleanup with shouldConfirmQuarantine=true removes quarCopyDir cleanly
    shouldConfirmQuarantine = true
    const swept2 = await cleanup.sweep([copies[2]!], [], true)
    expect(swept2).toEqual([quarCopyDir])
  })
})
