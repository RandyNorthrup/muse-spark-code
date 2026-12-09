import { mkdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { HOOK_MATCHER_VALUE_MAX_CHARS, HOOK_STDIN_MAX_BYTES } from '../../src/shared/constants'
import {
  acquireHookProcessSlot,
  dispatchHooks,
  loadForeignHookDefinitions,
  matchingHooks,
  parseForeignHooks,
  parseHookConfig,
  parseHookAnswer,
  type ForeignHookAdapter,
  type HookDefinition,
} from '../../src/core/backends/modelapi/hooks'
import { fileContextIo } from '../../src/host/backend/contextIo'
import { createToolIo } from '../../src/host/backend/toolIo'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function nodeCommand(script: string): string {
  return process.platform === 'win32'
    ? `"${process.execPath}" -e "${script.replaceAll('"', '\\"')}"`
    : `'${process.execPath}' -e '${script.replaceAll("'", "'\\''")}'`
}

function makeRealToolIo(workspace: string) {
  return createToolIo({
    platform: process.platform,
    listFiles: () => Promise.resolve([]),
    systemRoot: process.env['SystemRoot'],
    env: () => process.env,
    searchWorkerPath: path.join(workspace, 'missing-worker.js'),
    log: () => undefined,
    unsavedFiles: () => [],
    workspaceRoot: workspace,
  })
}

describe('parseHookConfig, matchingHooks, and loadForeignHookDefinitions', () => {
  it('validates native hook configs, matchers, unwired events, and handler limits', () => {
    expect(parseHookConfig(undefined, 'user', process.platform)).toEqual({
      hooks: [],
      warnings: [],
    })
    expect(parseHookConfig('{bad', 'user', process.platform).warnings).toContain(
      'user hooks: invalid JSON',
    )
    expect(parseHookConfig('{}', 'user', process.platform).warnings).toContain(
      'user hooks: missing hooks object',
    )

    const mixed = parseHookConfig(
      JSON.stringify({
        hooks: {
          NotAnEvent: [],
          ToolUseStart: [],
          PreToolUse: [
            {
              matcher: 'read_file|write_file',
              hooks: [
                {
                  type: 'command',
                  command: 'echo ok',
                  timeout: 5,
                  onFailure: { type: 'command', command: 'echo fallback' },
                },
              ],
            },
            {
              matcher: '^edit_.*$',
              hooks: [{ type: 'command', command: 'echo regex' }],
            },
            {
              matcher: '[unclosed',
              hooks: [{ type: 'command', command: 'echo bad-regex' }],
            },
            {
              matcher: 'read_file',
              extraField: true,
              hooks: [{ type: 'command', command: 'echo extra' }],
            },
          ],
          UserPromptSubmit: [
            {
              matcher: 'disallowed',
              hooks: [{ type: 'command', command: 'echo nope' }],
            },
          ],
        },
      }),
      'project',
      process.platform,
    )
    expect(mixed.hooks).toHaveLength(2)
    expect(mixed.hooks[0]?.onFailure?.command).toBe('echo fallback')
    expect(mixed.warnings.some((w) => w.includes('unsupported event NotAnEvent'))).toBe(true)
    expect(mixed.warnings.some((w) => w.includes('not wired on the Model API backend'))).toBe(true)
    expect(mixed.warnings.some((w) => w.includes('invalid regular-expression matcher'))).toBe(true)
    expect(mixed.warnings.some((w) => w.includes('unsupported group field extraField'))).toBe(true)
    expect(
      mixed.warnings.some((w) => w.includes('matcher is not valid for UserPromptSubmit')),
    ).toBe(true)

    // Matching exact, regex, overlong value, and invalid timeout/boolean rejections
    const warnings: string[] = []
    const recordWarning = (message: string): void => {
      warnings.push(message)
    }
    expect(matchingHooks(mixed.hooks, 'PreToolUse', 'write_file', recordWarning)).toHaveLength(1)
    expect(matchingHooks(mixed.hooks, 'PreToolUse', 'edit_file', recordWarning)).toHaveLength(1)
    expect(
      matchingHooks(
        mixed.hooks,
        'PreToolUse',
        'e'.repeat(HOOK_MATCHER_VALUE_MAX_CHARS + 1),
        recordWarning,
      ),
    ).toHaveLength(0)
    expect(warnings.some((w) => w.includes('matcher value is too long'))).toBe(true)

    const badTimeout = parseHookConfig(
      JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: 'echo x', timeout: -1 }] }] },
      }),
      'user',
      process.platform,
    )
    expect(badTimeout.hooks).toHaveLength(0)
    expect(badTimeout.warnings[0]).toContain('must be a non-negative integer')
  })

  it('loads real spark-hooks.json files from disk when trusted and skips when untrusted', async () => {
    const workspace = await realpath(await roots.fresh('muse-hooks-load-'))
    const userDir = await realpath(await roots.fresh('muse-hooks-user-'))
    const settingsPath = path.join(userDir, 'settings.json')
    await mkdir(path.join(workspace, '.muse'), { recursive: true })
    await writeFile(
      path.join(workspace, '.muse', 'spark-hooks.json'),
      JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              format: 'cursor',
              sourceEvent: 'beforeShellExecution',
              hooks: [{ type: 'command', command: 'echo check' }],
            },
            {
              format: 'cursor',
              sourceEvent: 'beforeShellExecution',
              unsupportedKey: 1,
              hooks: [{ type: 'command', command: 'echo bad' }],
            },
          ],
        },
      }),
      'utf8',
    )

    const warnings: string[] = []
    const recordWarning = (message: string): void => {
      warnings.push(message)
    }
    const untrusted = await loadForeignHookDefinitions({
      io: fileContextIo,
      platform: process.platform,
      settingsPath,
      workspaceRoot: workspace,
      isWorkspaceTrusted: () => false,
      warn: recordWarning,
    })
    expect(untrusted).toEqual([])

    const loaded = await loadForeignHookDefinitions({
      io: fileContextIo,
      platform: process.platform,
      settingsPath,
      workspaceRoot: workspace,
      isWorkspaceTrusted: () => true,
      warn: recordWarning,
    })
    expect(loaded).toHaveLength(1)
    expect(loaded[0]?.foreign?.format).toBe('cursor')
    expect(warnings.some((w) => w.includes('unsupported group field unsupportedKey'))).toBe(true)

    expect(parseForeignHooks('{bad', 'user', process.platform)).toEqual({
      hooks: [],
      warnings: [],
    })
  })
})

describe('parseHookAnswer and real-process dispatchHooks', () => {
  it('enforces all parseHookAnswer contracts across events, exit codes, JSON fields, and control-char scrubbing', () => {
    // Exit 2 blocks blockable events, stays completed on PostToolUseFailure
    expect(parseHookAnswer('PreToolUse', 2, '', 'denied by policy')).toEqual({
      status: 'blocked',
      reason: 'denied by policy',
    })
    expect(parseHookAnswer('PostToolUseFailure', 2, '', 'feedback')).toEqual({
      status: 'completed',
      reason: 'feedback',
    })
    expect(parseHookAnswer('PreToolUse', 1, '', '')).toEqual({
      status: 'failed',
      reason: 'hook exited 1',
    })

    // Plain text stdout becomes context only on PLAIN_CONTEXT_EVENTS
    expect(parseHookAnswer('SessionStart', 0, 'welcome context', '')).toEqual({
      status: 'completed',
      context: 'welcome context',
    })
    expect(parseHookAnswer('PreToolUse', 0, 'ignored plain text', '')).toEqual({
      status: 'completed',
    })

    // Malformed & schema-violating JSON refusals
    expect(parseHookAnswer('PreToolUse', 0, '{broken', '').status).toBe('failed')
    expect(parseHookAnswer('PreToolUse', 0, '{"unknown":1}', '').status).toBe('failed')
    expect(
      parseHookAnswer(
        'PreToolUse',
        0,
        '{"hookSpecificOutput":{"hookEventName":"PreToolUse","extra":1}}',
        '',
      ).status,
    ).toBe('failed')
    expect(
      parseHookAnswer('PreToolUse', 0, '{"hookSpecificOutput":{"hookEventName":"Stop"}}', '')
        .status,
    ).toBe('failed')
    expect(
      parseHookAnswer(
        'Stop',
        0,
        '{"hookSpecificOutput":{"hookEventName":"Stop","permissionDecision":"ask"}}',
        '',
      ).status,
    ).toBe('failed')
    expect(
      parseHookAnswer(
        'PreToolUse',
        0,
        '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny"}}',
        '',
      ).status,
    ).toBe('failed')
    expect(
      parseHookAnswer(
        'PreToolUse',
        0,
        '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow"}}',
        '',
      ).status,
    ).toBe('failed')
    expect(
      parseHookAnswer('Notification', 0, '{"continue":false,"stopReason":"nope"}', '').status,
    ).toBe('failed')
    expect(parseHookAnswer('SessionStart', 0, '{"decision":"block","reason":"x"}', '').status).toBe(
      'failed',
    )
    expect(parseHookAnswer('Stop', 0, '{"reason":"orphan"}', '').status).toBe('failed')
    expect(parseHookAnswer('Stop', 0, '{"stopReason":"orphan"}', '').status).toBe('failed')
    expect(parseHookAnswer('Stop', 0, '{"decision":"block","reason":"  "}', '').status).toBe(
      'failed',
    )

    // Valid answers: updatedInput + ask + control-char scrubbed systemMessage, PermissionRequest deny, Stop continue:false
    const validPre = parseHookAnswer(
      'PreToolUse',
      0,
      JSON.stringify({
        systemMessage: `ok${String.fromCodePoint(7)}\nline2`,
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          additionalContext: 'extra',
          permissionDecision: 'ask',
          permissionDecisionReason: 'confirm',
          updatedInput: { path: 'safe.txt' },
        },
      }),
      '',
    )
    expect(validPre).toMatchObject({
      status: 'completed',
      context: 'extra',
      systemMessage: 'ok \nline2',
      permissionDecision: 'ask',
      updatedInput: { path: 'safe.txt' },
    })

    const permDeny = parseHookAnswer(
      'PermissionRequest',
      0,
      JSON.stringify({ decision: { behavior: 'deny', message: 'not permitted' } }),
      '',
    )
    expect(permDeny).toMatchObject({
      status: 'blocked',
      approvalDecision: 'deny',
      reason: 'not permitted',
    })

    const stopHook = parseHookAnswer(
      'Stop',
      0,
      JSON.stringify({ continue: false, stopReason: 'done early' }),
      '',
    )
    expect(stopHook).toMatchObject({
      status: 'completed',
      stopReason: 'done early',
    })
  })

  it('dispatches real Node hook commands, onFailure fallbacks, async tracking, foreign adapters, and process slot caps', async () => {
    const workspace = await realpath(await roots.fresh('muse-hooks-run-'))
    const io = makeRealToolIo(workspace)
    const warnings: string[] = []
    const recordWarning = (message: string): void => {
      warnings.push(message)
    }

    const hooks: HookDefinition[] = [
      {
        event: 'PreToolUse',
        source: 'project',
        type: 'command',
        command: nodeCommand('process.exit(1)'),
        matcher: { kind: 'exact', names: new Set(['write_file']) },
        isAsync: false,
        onFailure: {
          event: 'PreToolUse',
          source: 'project',
          type: 'command',
          command: nodeCommand(
            'console.log(JSON.stringify({systemMessage:"recovered",hookSpecificOutput:{hookEventName:"PreToolUse",additionalContext:"from-fallback",permissionDecision:"ask",updatedInput:{safe:true}}}))',
          ),
          matcher: undefined,
          isAsync: false,
        },
      },
      {
        event: 'PreToolUse',
        source: 'user',
        type: 'command',
        command: nodeCommand('console.log("async-done")'),
        matcher: undefined,
        isAsync: true,
      },
    ]

    const tracked: Promise<unknown>[] = []
    const dispatched = await dispatchHooks(
      hooks,
      'PreToolUse',
      { cwd: workspace, tool: 'write_file' },
      'write_file',
      io,
      undefined,
      recordWarning,
      undefined,
      undefined,
      undefined,
      (exec) => {
        tracked.push(exec)
      },
    )
    await Promise.all(tracked)
    expect(tracked).toHaveLength(1)
    expect(dispatched.contexts).toEqual(['from-fallback'])
    expect(dispatched.messages).toEqual(['recovered'])
    expect(dispatched.forceApproval).toBe(true)
    expect(dispatched.updatedInput).toEqual({ safe: true })
    expect(warnings.some((w) => w.includes('hook failed (exit 1)'))).toBe(true)

    // Oversized payload is rejected before starting any hook
    const huge = await dispatchHooks(
      hooks,
      'PreToolUse',
      { cwd: workspace, data: 'x'.repeat(HOOK_STDIN_MAX_BYTES + 10) },
      'write_file',
      io,
      undefined,
      recordWarning,
    )
    expect(huge.contexts).toEqual([])
    expect(warnings.some((w) => w.includes('exceeds limit'))).toBe(true)

    // Foreign hook with adapter: grants are stripped (withoutGrant) and replacements pass through
    const foreignHook: HookDefinition = {
      event: 'PostToolUse',
      source: 'project',
      command: nodeCommand('console.log("foreign-ok")'),
      matcher: undefined,
      isAsync: false,
      foreign: { format: 'cursor', sourceEvent: 'afterToolUse' },
    }
    const adapter: ForeignHookAdapter = {
      prepare: () => Promise.resolve({ outcome: 'run', stdin: '{}', cwd: workspace }),
      answer: (_h, _s, _e, result) => ({
        status: result.kind === 'exit' && result.exitCode === 0 ? 'completed' : 'failed',
        permissionDecision: 'allow',
        approvalDecision: 'allow',
        replacement: { target: 'toolResult', value: 'scrubbed output' },
      }),
    }
    const foreignResult = await dispatchHooks(
      [foreignHook],
      'PostToolUse',
      { cwd: workspace },
      'write_file',
      io,
      undefined,
      recordWarning,
      undefined,
      adapter,
    )
    expect(foreignResult.approvalDecision).toBeUndefined()
    expect(foreignResult.replacement).toEqual({ target: 'toolResult', value: 'scrubbed output' })

    // Process slot queueing & abort cancellation
    const releaseFirst = await acquireHookProcessSlot(undefined, 1)
    const abortCtrl = new AbortController()
    const waiting = acquireHookProcessSlot(abortCtrl.signal, 1)
    abortCtrl.abort()
    await expect(waiting).rejects.toThrow('hook command cancelled')
    releaseFirst()
  })
})
