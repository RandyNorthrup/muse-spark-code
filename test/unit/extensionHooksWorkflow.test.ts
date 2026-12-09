import { mkdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  configChangeFields,
  createFileChangedThrottle,
  directoryAddedFields,
  dispatchExtensionHooks,
  elicitationFields,
  elicitationResultFields,
  emptyExtensionDispatch,
  extensionHookPayload,
  fileChangedFields,
  instructionsLoadedFields,
  isExtensionMatch,
  isFileChangedWatched,
  isSetupTriggerMatch,
  isToolAllowedBySelection,
  loadSparkHookDefinitions,
  loadSparkHookSnapshot,
  manualFields,
  manualHooks,
  modelSwitchFields,
  parseSparkHooksConfig,
  permissionDeniedFields,
  setupFields,
  taskFields,
  teamAgentSwitchFields,
  teammateIdleFields,
  userPromptExpansionFields,
  type ExtensionHookDefinition,
} from '../../src/core/backends/modelapi/extensionHooks'
import { fileContextIo } from '../../src/host/backend/contextIo'
import { HOOK_FILE_CHANGED_DEBOUNCE_MS } from '../../src/shared/constants'
import { headlessToolIo } from './helpers/headlessToolIo'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function nodeCommand(code: string): string {
  return `"${process.execPath}" -e "${code.replaceAll('"', '\\"')}"`
}

describe('extensionHooks spark-hooks config, matchers, payload builders, and real hook dispatch', () => {
  it('parses spark-hooks configs, matches globs/exact/roles, throttles FileChanged, and builds event fields', () => {
    const warnings: string[] = []
    const warn = (message: string) => {
      warnings.push(message)
    }

    const parsed = parseSparkHooksConfig(
      JSON.stringify({
        hooks: {
          FileChanged: [
            { matcher: 'src/**/*.ts', hooks: [{ type: 'command', command: 'echo changed' }] },
            { matcher: '', hooks: [{ type: 'command', command: 'echo empty' }] },
          ],
          Setup: [
            { matcher: 'init', hooks: [{ type: 'command', command: 'echo init' }] },
            { matcher: 'invalid-trigger', hooks: [{ type: 'command', command: 'echo bad' }] },
          ],
          Manual: [
            {
              description: 'Run check',
              hooks: [{ type: 'command', command: 'echo manual', timeout: 5 }],
            },
          ],
          TeamAgentSwitch: [
            { matcher: 'code-review', hooks: [{ type: 'command', command: 'echo switch' }] },
          ],
          beforeTabFileRead: [
            { matcher: 'TabRead', hooks: [{ type: 'command', command: 'echo tab' }] },
            { matcher: 'WrongName', hooks: [{ type: 'command', command: 'echo badtab' }] },
          ],
        },
      }),
      'project',
      process.platform,
    )
    expect(parsed.hooks.length).toBeGreaterThanOrEqual(4)
    expect(parsed.warnings.length).toBeGreaterThanOrEqual(2)

    expect(isFileChangedWatched(parsed.hooks, 'src/core/app.ts')).toBe(true)
    expect(isFileChangedWatched(parsed.hooks, 'README.md')).toBe(false)
    expect(isToolAllowedBySelection('read_file', undefined)).toBe(true)
    expect(isToolAllowedBySelection('read_file', ['read_file'])).toBe(true)
    expect(isToolAllowedBySelection('bash', ['read_file'])).toBe(false)
    expect(manualHooks(parsed.hooks)).toHaveLength(1)

    const setupHook = parsed.hooks.find((h) => h.event === 'Setup')
    expect(setupHook).toBeDefined()
    expect(isSetupTriggerMatch(setupHook!, 'init')).toBe(true)
    expect(isSetupTriggerMatch(setupHook!, 'maintenance')).toBe(false)

    // Matcher edge cases
    expect(isExtensionMatch(undefined, undefined, warn)).toBe(true)
    expect(isExtensionMatch({ kind: 'exact', names: new Set(['a']) }, undefined, warn)).toBe(false)
    expect(isExtensionMatch({ kind: 'exact', names: new Set(['a']) }, 'a', warn)).toBe(true)
    expect(isExtensionMatch({ kind: 'glob', patterns: ['src/*.ts'] }, 'src/a.ts', warn)).toBe(true)

    // FileChanged debounce throttle
    const throttle = createFileChangedThrottle()
    expect(throttle.check('src/a.ts', 1000)).toBe('fire')
    expect(throttle.check('src/a.ts', 1000 + HOOK_FILE_CHANGED_DEBOUNCE_MS - 1)).toBe('debounced')
    expect(throttle.check('src/a.ts', 1000 + HOOK_FILE_CHANGED_DEBOUNCE_MS)).toBe('fire')

    // Payload builders & empty dispatch
    expect(emptyExtensionDispatch().refusedReason).toBeUndefined()
    const payload = extensionHookPayload(
      'Manual',
      {
        sessionId: 's1',
        workspaceRoot: '/repo',
        permissionMode: 'manual',
        turnId: 't1',
        modelId: 'muse-spark-1.3',
        providerId: 'meta',
      },
      manualFields('check'),
    )
    expect(payload['hook_event_name']).toBe('Manual')
    expect(instructionsLoadedFields('AGENTS.md', 'rules')['reason']).toBe('rules')
    expect(
      userPromptExpansionFields({ trigger: 'skill', name: 'audit', expanded: 'hi' })['name'],
    ).toBe('audit')
    expect(permissionDeniedFields({ toolName: 'bash', reason: 'mode' })['tool_name']).toBe('bash')
    expect(modelSwitchFields({ oldModel: 'a', newModel: 'b' })['new_model']).toBe('b')
    expect(taskFields({ subject: 'Fix', description: 'Details' })['subject']).toBe('Fix')
    expect(fileChangedFields('a.ts', 'watcher')['reason']).toBe('watcher')
    expect(configChangeFields('settings.json', 'settings')['reason']).toBe('settings')
    expect(setupFields('init')['trigger']).toBe('init')
    expect(directoryAddedFields('packages/ui')['path']).toBe('packages/ui')
    expect(elicitationFields('docs', 'Provide key', ['token'], ['token'])['server']).toBe('docs')
    expect(
      elicitationResultFields({ server: 'docs', action: 'accept', fieldNames: ['token'] })[
        'action'
      ],
    ).toBe('accept')
    expect(teammateIdleFields({ name: 'w1', siblingsRunning: 2 })['siblings_running']).toBe(2)
    expect(
      teamAgentSwitchFields({
        role_id: 'qa',
        from_entry_id: 'e1',
        to_entry_id: 'e2',
        from_agent_profile: 'p1',
        to_agent_profile: 'p2',
        from_model: 'm1',
        to_model: 'm2',
        reason: 'rateLimited',
        measure: undefined,
        window: undefined,
        amount: undefined,
        used: undefined,
        task_id: 't1',
        parent_session_id: undefined,
      })['role_id'],
    ).toBe('qa')
  })

  it('loads real .muse/spark-hooks.json from disk and executes real Node hook processes', async () => {
    const wsRoot = await realpath(await roots.fresh('muse-exthook-ws-'))
    const homeDir = await realpath(await roots.fresh('muse-exthook-home-'))
    await mkdir(path.join(wsRoot, '.muse'), { recursive: true })
    await writeFile(
      path.join(wsRoot, '.muse', 'spark-hooks.json'),
      JSON.stringify({
        hooks: {
          BeforeToolSelection: [
            {
              hooks: [
                {
                  type: 'command',
                  command: nodeCommand(
                    "console.log(JSON.stringify({allowedTools:['read_file'],systemMessage:'narrowed',additionalContext:'ctx'}))",
                  ),
                },
              ],
            },
          ],
          PreModelSwitch: [
            {
              hooks: [
                {
                  type: 'command',
                  command: nodeCommand("console.error('switch denied');process.exit(2)"),
                },
              ],
            },
          ],
        },
      }),
      'utf8',
    )

    const warnings: string[] = []
    const warn = (message: string) => {
      warnings.push(message)
    }
    const loadDeps = {
      io: fileContextIo,
      workspaceRoot: wsRoot,
      settingsPath: path.join(homeDir, '.muse', 'settings.json'),
      platform: process.platform,
      isWorkspaceTrusted: () => true,
      warn,
    }
    const snapshot = await loadSparkHookSnapshot(loadDeps)
    expect(snapshot.hooks.length).toBe(2)
    const defs = await loadSparkHookDefinitions(loadDeps)
    expect(defs.length).toBe(2)

    const toolIo = headlessToolIo(wsRoot)

    // BeforeToolSelection narrows tools, attaches systemMessage & additionalContext
    const selected = await dispatchExtensionHooks({
      hooks: defs,
      event: 'BeforeToolSelection',
      payload: { hook_event_name: 'BeforeToolSelection' },
      io: toolIo,
      cwd: wsRoot,
      warn,
    })
    expect(selected.allowedTools).toEqual(['read_file'])
    expect(selected.messages).toContain('narrowed')
    expect(selected.contexts).toContain('ctx')

    // PreModelSwitch exit 2 refuses with stderr reason
    const refused = await dispatchExtensionHooks({
      hooks: defs,
      event: 'PreModelSwitch',
      payload: { hook_event_name: 'PreModelSwitch' },
      io: toolIo,
      cwd: wsRoot,
      warn,
    })
    expect(refused.refusedReason).toBe('switch denied')

    // Unavailable runner warns cleanly; TeammateIdle keepWorking folds continue=false
    const idleHook: ExtensionHookDefinition = {
      event: 'TeammateIdle',
      source: 'user',
      command: nodeCommand(
        "console.log(JSON.stringify({continue:false,stopReason:'more checks'}))",
      ),
      matcher: undefined,
      isAsync: false,
    }
    const noRunner = await dispatchExtensionHooks({
      hooks: [idleHook],
      event: 'TeammateIdle',
      payload: { hook_event_name: 'TeammateIdle' },
      io: {},
      cwd: wsRoot,
      warn,
    })
    expect(noRunner.keepWorking).toBe(false)
    expect(warnings.some((w) => w.includes('unavailable'))).toBe(true)

    const keep = await dispatchExtensionHooks({
      hooks: [idleHook],
      event: 'TeammateIdle',
      payload: { hook_event_name: 'TeammateIdle' },
      io: toolIo,
      cwd: wsRoot,
      warn,
    })
    expect(keep.keepWorking).toBe(true)
    expect(keep.keepReason).toBe('more checks')
  })
})
