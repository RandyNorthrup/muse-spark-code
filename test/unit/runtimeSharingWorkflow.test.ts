import { createHash } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isAcpSharingFailure, SHARING_FAILURE_CODES } from '../../src/acp/sharing'
import { PromptStore } from '../../src/core/prompts/promptStore'
import {
  buildChatShare,
  renderChatShare,
  type ChatShareSource,
} from '../../src/core/sharing/chatShare'
import { createChatSharePrivacy } from '../../src/core/sharing/privacy'
import { canonicalPath } from '../../src/host/canonicalPath'
import { writeFileAtomically } from '../../src/host/fsAtomic'
import { parseSharingArgs, SharingArgumentError } from '../../src/runtime/sharing/args'
import {
  runSharingCommand,
  SharingCommands,
  type SharingContext,
} from '../../src/runtime/sharing/commands'
import {
  isAffirmativeAnswer,
  runRuntimeSharing,
  runtimeAcpSharing,
  type RuntimeSharingPorts,
} from '../../src/runtime/sharing/sharingEntry'
import { EXEC_EXIT, PROMPT_FILE_MODE, UI_TEXT } from '../../src/shared/constants'
import { EN } from '../../src/shared/l10n/en'
import { redactSecrets } from '../../src/shared/redact'
import { shareRequestSchema, type ShareRequest } from '../../src/shared/share'
import { collectingLogger } from './helpers/collectingLogger'
import { fileRoots } from './helpers/tempDirs'

const EXPORTED_AT = '2026-12-09T12:00:00.000Z'
const REGISTERED_SECRET = 'sk-registered-share-secret-token-987654'
const roots = fileRoots()

function sampleChatSource(sessionId: string, exportedAt: string): ChatShareSource {
  return {
    sessionId,
    title: 'Release check',
    exportedAt,
    items: [
      {
        itemId: 'm1',
        kind: 'userMessage',
        status: 'completed',
        text: `Verify build using ${REGISTERED_SECRET}`,
      },
      {
        itemId: 'm2',
        kind: 'agentMessage',
        status: 'completed',
        text: 'All release checks passed.',
      },
    ],
  }
}

function makeFolders(baseDir: string) {
  return {
    platform: process.platform,
    homeDir: path.join(baseDir, 'home'),
    env: {
      LOCALAPPDATA: path.join(baseDir, 'appdata'),
      XDG_DATA_HOME: path.join(baseDir, 'xdg-data'),
    },
  }
}

describe('runtime sharing entry and command workflow over real disk stores', () => {
  it('handles affirmative answers, ACP prompt save/list/use/share, and runtime CLI share file release', async () => {
    expect(isAffirmativeAnswer('y')).toBe(true)
    expect(isAffirmativeAnswer('  YES  ')).toBe(true)
    expect(isAffirmativeAnswer('n')).toBe(false)
    expect(isAffirmativeAnswer(undefined)).toBe(false)

    const baseDir = await roots.fresh('sharing-entry-')
    const workspaceDir = path.join(baseDir, 'workspace')
    await mkdir(workspaceDir, { recursive: true })
    const folders = makeFolders(baseDir)
    const ports: RuntimeSharingPorts = {
      folders,
      registeredSecrets: () => Promise.resolve([REGISTERED_SECRET]),
      read: (_cwd, sessionId, exportedAt) =>
        sessionId === 'empty-session'
          ? Promise.reject(new Error(UI_TEXT.exportNothing))
          : Promise.resolve(sampleChatSource(sessionId, exportedAt)),
    }

    const acp = runtimeAcpSharing(ports, EN, 'en')
    expect(acp.commands().map((c) => c.name)).toEqual(['help', 'share', 'prompt'])

    const ac = new AbortController()
    const ctx = {
      cwd: workspaceDir,
      sessionId: 'sess-1',
      isActive: () => !ac.signal.aborted,
      signal: ac.signal,
    }

    const helpText = await acp.execute('/help', ctx)
    expect(helpText.length).toBeGreaterThan(0)

    const savedVarsOut = await acp.execute(
      '/prompt save --title "Deploy Check" --tag ops --scope workspace -- Check {{service}} before release',
      ctx,
    )
    expect(savedVarsOut).toContain('Deploy Check')
    const varsIdMatch = /\(([^)]+)\)/.exec(savedVarsOut)
    expect(varsIdMatch).not.toBeNull()
    const varsPromptId = varsIdMatch?.[1] ?? ''

    const savedPlainOut = await acp.execute(
      '/prompt save --title "Plain Note" --scope user -- Run final smoke test',
      ctx,
    )
    const plainIdMatch = /\(([^)]+)\)/.exec(savedPlainOut)
    const plainPromptId = plainIdMatch?.[1] ?? ''

    const listedOut = await acp.execute('/prompt list --search deploy --tag ops', ctx)
    expect(listedOut).toContain('Deploy Check')
    expect(listedOut).not.toContain('Plain Note')

    // Plain prompt prepares cleanly; variable prompt without preparePrompt refuses as invalidRequest
    const plainPrepared = await acp.execute(`/prompt use ${plainPromptId} --scope user`, ctx)
    expect(plainPrepared).toContain('Run final smoke test')

    let caughtVarError: unknown
    try {
      await acp.execute(`/prompt use ${varsPromptId} --scope workspace`, ctx)
    } catch (error: unknown) {
      caughtVarError = error
    }
    expect(isAcpSharingFailure(caughtVarError)).toBe(true)
    if (isAcpSharingFailure(caughtVarError)) {
      expect(caughtVarError.code).toBe(SHARING_FAILURE_CODES.invalidRequest)
    }

    // ACP chat share returns scrubbed preview + cancelled text (no release confirmation on ACP)
    const chatPreviewOut = await acp.execute('/share chat --mode conversation --format md', ctx)
    expect(chatPreviewOut).toContain('All release checks passed.')
    expect(chatPreviewOut).not.toContain(REGISTERED_SECRET)

    // ACP saved prompt share renders JSON preview
    const promptPreviewOut = await acp.execute(
      `/prompt share ${varsPromptId} --scope workspace --format json`,
      ctx,
    )
    expect(promptPreviewOut).toContain('Deploy Check')

    // Mismatched session id fails with invalidParams
    let mismatchError: unknown
    try {
      await acp.execute('/share chat other-session', ctx)
    } catch (error: unknown) {
      mismatchError = error
    }
    expect(isAcpSharingFailure(mismatchError)).toBe(true)
    if (isAcpSharingFailure(mismatchError)) {
      expect(mismatchError.code).toBe(SHARING_FAILURE_CODES.invalidParams)
    }

    // Runtime CLI execution over the same real disk store
    const logs: string[] = []
    const logger = collectingLogger(logs)

    expect(
      await runRuntimeSharing(
        parseSharingArgs(['prompts', 'list', '--cwd', workspaceDir, '--json']),
        ports,
        EN,
        'en',
        logger,
      ),
    ).toBe(EXEC_EXIT.ok)

    // Scripted variable + explicit --confirm prints prepared text and exits ok
    expect(
      await runRuntimeSharing(
        parseSharingArgs([
          'prompts',
          'use',
          varsPromptId,
          '--scope',
          'workspace',
          '--cwd',
          workspaceDir,
          '--var',
          'service=billing',
          '--confirm',
          '--json',
        ]),
        ports,
        EN,
        'en',
        logger,
      ),
    ).toBe(EXEC_EXIT.ok)

    // Without --confirm on non-TTY stdin, prompt use cancels with denied exit code
    expect(
      await runRuntimeSharing(
        parseSharingArgs([
          'prompts',
          'use',
          varsPromptId,
          '--scope',
          'workspace',
          '--cwd',
          workspaceDir,
          '--var',
          'service=billing',
        ]),
        ports,
        EN,
        'en',
        logger,
      ),
    ).toBe(EXEC_EXIT.denied)

    // Compute exact deterministic previewId for atomic file release through runRuntimeSharing
    const outFile = 'release-share.md'
    const shareCmd = parseSharingArgs([
      'share',
      'chat',
      'sess-1',
      '--cwd',
      workspaceDir,
      '--destination',
      'file',
      '--out',
      outFile,
      '--exported-at',
      EXPORTED_AT,
      '--json',
    ])
    expect(await runRuntimeSharing(shareCmd, ports, EN, 'en', logger)).toBe(EXEC_EXIT.denied)

    const privacy = createChatSharePrivacy({
      workspaceRoots: [workspaceDir],
      home: folders.homeDir,
      userName: userInfo().username,
      redactRegisteredSecrets: (text) => redactSecrets(text, [REGISTERED_SECRET]),
    })
    const expectedRequest = shareCmd.command === 'share' ? shareCmd.request : undefined
    expect(expectedRequest?.target).toBe('chat')
    if (expectedRequest?.target === 'chat') {
      const canonicalRequest = shareRequestSchema.parse(expectedRequest)
      const expectedDoc = buildChatShare(
        sampleChatSource('sess-1', EXPORTED_AT),
        canonicalRequest,
        privacy,
      )
      const expectedContent = renderChatShare(expectedDoc, canonicalRequest.format)
      const previewId = createHash('sha256')
        .update(
          JSON.stringify({
            cwd: path.resolve(workspaceDir),
            allowedRoot: path.resolve(workspaceDir),
            out: outFile,
            request: canonicalRequest,
            exportedAt: EXPORTED_AT,
            content: expectedContent,
          }),
        )
        .digest('hex')

      const confirmedCmd = parseSharingArgs([
        'share',
        'chat',
        'sess-1',
        '--cwd',
        workspaceDir,
        '--destination',
        'file',
        '--out',
        outFile,
        '--exported-at',
        EXPORTED_AT,
        '--confirm',
        previewId,
        '--json',
      ])
      expect(await runRuntimeSharing(confirmedCmd, ports, EN, 'en', logger)).toBe(EXEC_EXIT.ok)
      const diskBytes = await readFile(path.join(workspaceDir, outFile), 'utf8')
      expect(diskBytes).toContain('All release checks passed.')
      expect(diskBytes).not.toContain(REGISTERED_SECRET)
    }

    // Defined refusal (exportNothing) maps cleanly to EXEC_EXIT.denied
    expect(
      await runRuntimeSharing(
        parseSharingArgs(['share', 'chat', 'empty-session', '--cwd', workspaceDir]),
        ports,
        EN,
        'en',
        logger,
      ),
    ).toBe(EXEC_EXIT.denied)
    expect(logs.some((line) => line.includes('sharing command failed'))).toBe(true)
  })

  it('enforces SharingCommands confidentiality, confirmation bounds, traversal confinement, and insert flow', async () => {
    const baseDir = await roots.fresh('sharing-cmds-')
    const workspaceDir = path.join(baseDir, 'ws')
    await mkdir(workspaceDir, { recursive: true })
    const dataRoot = path.join(baseDir, 'data')
    let isConfidential = false
    const inserted: { text: string; chat: string }[] = []

    const commands = new SharingCommands({
      folders: makeFolders(baseDir),
      now: () => EXPORTED_AT,
      storageFor: () => new PromptStore(dataRoot, workspaceDir),
      io: { realPath: (file) => canonicalPath(file, { followsBrokenLinks: true }) },
      isConfidentialWorkspace: () => isConfidential,
      renderPreview: (_cwd, request, exportedAt) => {
        if (request.target !== 'chat') throw new Error(UI_TEXT.promptFileInvalid)
        const privacy = createChatSharePrivacy({
          workspaceRoots: [workspaceDir],
          home: path.join(baseDir, 'home'),
          userName: 'tester',
          redactRegisteredSecrets: (text) => text,
        })
        const doc = buildChatShare(
          sampleChatSource(request.sessionId, exportedAt),
          request,
          privacy,
        )
        return Promise.resolve({
          document: doc,
          content: renderChatShare(doc, request.format),
          redactions: [],
        })
      },
      release: async (preview, out) => {
        if (out === undefined) throw new Error(UI_TEXT.shareCancelled)
        await writeFileAtomically(out, preview.content, {
          mode: PROMPT_FILE_MODE,
          sleep: () => Promise.resolve(),
        })
      },
    })

    const ac = new AbortController()
    const baseContext: SharingContext = {
      cwd: workspaceDir,
      isActive: () => !ac.signal.aborted,
      signal: ac.signal,
      readBody: () => Promise.resolve('Review {{target}} now'),
      ui: {
        showPreview: () => Promise.resolve(),
        preparePrompt: (prompt) => Promise.resolve(prompt.body.replace('{{target}}', 'PR-1')),
        insertPrompt: (req, text) => {
          inserted.push({ text, chat: req.chat })
          return Promise.resolve()
        },
      },
    }

    const saved = await runSharingCommand(
      parseSharingArgs(['prompts', 'save', '--title', 'PR Review', '--scope', 'workspace']),
      commands,
      baseContext,
    )
    expect(saved.kind).toBe('saved')
    expect(saved.exitCode).toBe(EXEC_EXIT.ok)
    const promptId = saved.kind === 'saved' ? saved.prompt.id : ''

    const used = await runSharingCommand(
      parseSharingArgs(['prompts', 'use', promptId, '--scope', 'workspace', '--chat', 'new']),
      commands,
      baseContext,
    )
    expect(used.kind).toBe('inserted')
    expect(inserted).toEqual([{ text: 'Review PR-1 now', chat: 'new' }])

    // Preview then confirm with traversal --out is cancelled cleanly
    const baseReq: ShareRequest = {
      target: 'chat',
      sessionId: 'sess-2',
      mode: 'conversation',
      format: 'md',
      destination: 'file',
      options: { codeBlocks: true, attachmentNames: true, diffs: false, attachmentContents: [] },
    }
    const previewOnly = await commands.execute(
      {
        command: 'share',
        cwd: undefined,
        json: false,
        request: baseReq,
        exportedAt: EXPORTED_AT,
        confirmation: undefined,
        out: '../outside.md',
        destinationExplicit: true,
      },
      baseContext,
    )
    expect(previewOnly.kind).toBe('cancelled')
    const previewId = previewOnly.kind === 'cancelled' ? previewOnly.preview?.previewId : undefined
    expect(previewId).toBeDefined()

    const traversal = await commands.execute(
      {
        command: 'share',
        cwd: undefined,
        json: false,
        request: baseReq,
        exportedAt: EXPORTED_AT,
        confirmation: previewId,
        out: '../outside.md',
        destinationExplicit: true,
      },
      baseContext,
    )
    expect(traversal.kind).toBe('cancelled')
    if (traversal.kind === 'cancelled') {
      expect(traversal.message).toContain('--out')
    }

    // Confirm without --exported-at rejects with SharingArgumentError
    await expect(
      commands.execute(
        {
          command: 'share',
          cwd: undefined,
          json: false,
          request: baseReq,
          exportedAt: undefined,
          confirmation: previewId,
          out: 'safe.md',
          destinationExplicit: true,
        },
        baseContext,
      ),
    ).rejects.toThrow(SharingArgumentError)

    // Confirm without explicit destination cancels cleanly
    const missingDest = await commands.execute(
      {
        command: 'share',
        cwd: undefined,
        json: false,
        request: baseReq,
        exportedAt: EXPORTED_AT,
        confirmation: previewId,
        out: 'safe.md',
        destinationExplicit: false,
      },
      baseContext,
    )
    expect(missingDest.kind).toBe('cancelled')

    // Confidential workspace refuses share immediately
    isConfidential = true
    await expect(
      commands.execute(
        {
          command: 'share',
          cwd: undefined,
          json: false,
          request: baseReq,
          exportedAt: EXPORTED_AT,
          confirmation: undefined,
          out: 'safe.md',
          destinationExplicit: true,
        },
        baseContext,
      ),
    ).rejects.toThrow(UI_TEXT.shareConfidential)
  })
})
