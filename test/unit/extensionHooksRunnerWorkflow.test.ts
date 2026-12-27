// Real-code workflow coverage for ExtensionHookRunner
// (src/host/extensionHooksRunner.ts) over real disk spark-hooks.json,
// real fileContextIo, and real Node hook child processes via headlessToolIo.
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { fileContextIo } from '../../src/host/backend/contextIo'
import { ExtensionHookRunner, hookRelativePath } from '../../src/host/extensionHooksRunner'
import { headlessToolIo } from './helpers/headlessToolIo'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function nodeEcho(script: string): string {
  return `"${process.execPath}" -e "${script.replaceAll('"', '\\"')}"`
}

describe('ExtensionHookRunner reload, setup, manual, watchers, rewrite, tab, and team events', () => {
  it('reloads disk spark-hooks.json and dispatches Setup, Manual, FileChanged, ConfigChange, DirectoryAdded, MessageDisplay, Tab, and Team events', async () => {
    const ws = await roots.fresh('muse-ext-hooks-runner-')
    const settingsPath = path.join(ws, 'user-cfg', 'settings.json')
    await mkdir(path.join(ws, '.muse'), { recursive: true })
    await mkdir(path.join(ws, 'src'), { recursive: true })
    await mkdir(path.join(ws, 'extra-dir'), { recursive: true })
    await writeFile(path.join(ws, 'src', 'index.ts'), 'export const v = 1\n', 'utf8')

    const sparkHooksPath = path.join(ws, '.muse', 'spark-hooks.json')
    const setupCmd = nodeEcho('console.log(JSON.stringify({systemMessage:"setup-ran"}))')
    const manualCmd = nodeEcho('console.log("manual-ok")')
    const watcherCmd = nodeEcho('console.log(JSON.stringify({systemMessage:"file-watched"}))')
    const configCmd = nodeEcho('console.log(JSON.stringify({systemMessage:"cfg-changed"}))')
    const dirCmd = nodeEcho('console.log(JSON.stringify({systemMessage:"dir-added"}))')
    const rewriteCmd = nodeEcho('console.log(JSON.stringify({displayText:"rewritten-display"}))')
    const tabCmd = nodeEcho('console.log("tab-ok")')
    const teamCmd = nodeEcho('console.log(JSON.stringify({continue:true}))')

    await writeFile(
      sparkHooksPath,
      JSON.stringify({
        hooks: {
          Setup: [{ matcher: 'init', hooks: [{ type: 'command', command: setupCmd }] }],
          Manual: [
            {
              description: 'lint-check',
              hooks: [{ type: 'command', command: manualCmd }],
            },
          ],
          FileChanged: [
            { matcher: 'src/**/*.ts', hooks: [{ type: 'command', command: watcherCmd }] },
          ],
          ConfigChange: [{ matcher: '*', hooks: [{ type: 'command', command: configCmd }] }],
          DirectoryAdded: [{ matcher: 'extra-dir', hooks: [{ type: 'command', command: dirCmd }] }],
          MessageDisplay: [{ hooks: [{ type: 'command', command: rewriteCmd }] }],
          beforeTabFileRead: [
            { matcher: 'TabRead', hooks: [{ type: 'command', command: tabCmd }] },
          ],
          TeamAgentSwitch: [{ matcher: '*', hooks: [{ type: 'command', command: teamCmd }] }],
        },
      }),
      'utf8',
    )

    // Also add a standard SubagentStart hook in .muse/settings.json
    await writeFile(
      path.join(ws, '.muse', 'settings.json'),
      JSON.stringify({
        hooks: {
          SubagentStart: [
            {
              matcher: '*',
              hooks: [{ type: 'command', command: nodeEcho('console.log("sub-start")') }],
            },
          ],
        },
      }),
      'utf8',
    )

    const toolIo = headlessToolIo(ws)
    if (toolIo.runHook === undefined) throw new Error('headlessToolIo missing runHook')
    const notices: { level: string; text: string }[] = []
    const outputs: { title: string; text: string }[] = []
    const warnings: string[] = []
    let nowMs = 1_760_000_000_000
    let isTrusted = true
    let isEnabled = true
    const runner = new ExtensionHookRunner({
      io: fileContextIo,
      runHook: toolIo.runHook,
      platform: process.platform,
      workspaceRoot: ws,
      settingsPath,
      instanceId: 'win-1',
      isWorkspaceTrusted: () => isTrusted,
      isHooksEnabled: () => isEnabled,
      now: () => nowMs,
      isIndexed: (rel) => Promise.resolve(!rel.endsWith('.ignored')),
      notice: (level, text) => {
        notices.push({ level, text })
      },
      showOutput: (title, text) => {
        outputs.push({ title, text })
      },
      warn: (msg) => {
        warnings.push(msg)
      },
    })

    // Relative path helper
    expect(hookRelativePath(ws, path.join(ws, 'src', 'index.ts'), process.platform)).toBe(
      'src/index.ts',
    )
    expect(
      hookRelativePath(ws, path.resolve(ws, '..', 'outside.ts'), process.platform),
    ).toBeUndefined()

    // Reload, snapshot, configurationVersion, and Tab hook state
    await runner.reload()
    expect(runner.isReloading()).toBe(false)
    expect(runner.snapshot().length).toBeGreaterThanOrEqual(7)
    expect(Number(runner.configurationVersion())).toBeGreaterThanOrEqual(1)
    expect(await runner.tabHookState('beforeTabFileRead')).toBe('present')
    expect(await runner.tabHookState('afterTabFileEdit')).toBe('absent')

    // Run Tab hook
    const tabResults = await runner.runTab({
      event: 'beforeTabFileRead',
      matcherValue: 'TabRead',
      stdin: JSON.stringify({ filePath: 'src/index.ts' }),
      maxTimeoutMs: 5000,
    })
    expect(tabResults?.length).toBe(1)
    expect(tabResults?.[0]?.exitCode).toBe(0)

    // Setup hooks: init matches, maintenance has 0 matches
    const initResult = await runner.runSetup('init')
    expect(initResult.ran).toBe(1)
    expect(notices.some((n) => n.text === 'setup-ran')).toBe(true)
    const maintResult = await runner.runSetup('maintenance')
    expect(maintResult.ran).toBe(0)

    // Manual hooks: listManual + runManual by description and unknown name
    expect(runner.listManual().some((m) => m.description === 'lint-check')).toBe(true)
    const manualRun = await runner.runManual('lint-check')
    expect(manualRun.matched).toBe(true)
    expect(manualRun.output).toContain('manual-ok')
    const missingManual = await runner.runManual('nonexistent-manual')
    expect(missingManual.matched).toBe(false)

    // FileChanged: real workspace file fires, repeated within debounce throttles, .git skipped
    await runner.noteWorkspaceFile(path.join(ws, 'src', 'index.ts'))
    expect(notices.some((n) => n.text === 'file-watched')).toBe(true)
    const countAfterFirst = notices.filter((n) => n.text === 'file-watched').length
    await runner.noteWorkspaceFile(path.join(ws, 'src', 'index.ts'))
    expect(notices.filter((n) => n.text === 'file-watched').length).toBe(countAfterFirst)
    await runner.noteWorkspaceFile(path.join(ws, '.git', 'HEAD'))
    await runner.noteWorkspaceFile(path.resolve(ws, '..', 'outside.ts'))
    nowMs += 60_000

    // ConfigChange, settings change, DirectoryAdded, MessageDisplay rewrite
    await runner.noteConfigFile(sparkHooksPath, 'spark-hooks')
    await runner.noteSettingsChange()
    await runner.noteDirectoryAdded(path.join(ws, 'extra-dir'))
    expect(notices.some((n) => n.text === 'dir-added')).toBe(true)

    const rewritten = await runner.rewriteMessage('original body')
    expect(rewritten).toBe('rewritten-display')

    // Team events (both SubagentStart via hooks.ts and TeamAgentSwitch via extensionHooks.ts)
    const subRes = await runner.teamEvent(
      'sess-1',
      'SubagentStart',
      { agentId: 'a1' },
      'a1',
      undefined,
    )
    expect(subRes.keepWorking).toBe(false)
    const switchRes = await runner.teamEvent(
      'sess-1',
      'TeamAgentSwitch',
      { fromRole: 'lead', toRole: 'coder' },
      'coder',
      undefined,
    )
    expect(switchRes.refusedReason).toBeUndefined()

    // Invalid spark-hooks.json marks Tab configuration invalid (fail closed)
    await writeFile(sparkHooksPath, '{ invalid json', 'utf8')
    await runner.reload()
    expect(await runner.tabHookState('beforeTabFileRead')).toBe('invalid')
    expect(
      await runner.runTab({
        event: 'beforeTabFileRead',
        matcherValue: 'TabRead',
        stdin: '{}',
        maxTimeoutMs: 5000,
      }),
    ).toBeUndefined()

    // Disarmed (untrusted or disabled) clears snapshot and refuses firing
    isEnabled = false
    await runner.reload()
    expect(runner.snapshot()).toEqual([])
    expect(await runner.rewriteMessage('blocked')).toBeUndefined()
    expect(await runner.teamEvent('sess-1', 'TeamAgentSwitch', {}, 'coder', undefined)).toEqual({
      keepWorking: false,
    })
    isTrusted = false
    const disarmedSetup = await runner.runSetup('init')
    expect(disarmedSetup.ran).toBe(0)
    expect(outputs.length).toBeGreaterThanOrEqual(1)
    expect(warnings.length).toBeGreaterThanOrEqual(1)
  })
})
