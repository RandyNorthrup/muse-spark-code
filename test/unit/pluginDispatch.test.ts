// M91b: Amp and OpenCode plugin hooks, end to end through the dispatcher.
// Records are parsed from spark-hooks.json as lane I's importer writes them;
// dispatch runs them under the host-wide cap and the same judge as every
// imported hook; pluginFormats.ts maps each payload and answer, tool names
// and arguments included. Real children run under this node (OpenCode's bun
// stood in for), each in its own process group; no model is called.

import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  dispatchHooks,
  parseForeignHooks,
  type ForeignHookAdapter,
  type HookAnswer,
  type HookDefinition,
  type HookEvent,
} from '../../src/core/backends/modelapi/hooks'
import {
  createForeignHookAdapter,
  type PluginHostDeps,
} from '../../src/core/backends/modelapi/foreignHooksEntry'
import {
  pluginAnswer,
  pluginArguments,
  pluginRequest,
  pluginToolName,
  runtimeArguments,
} from '../../src/core/backends/modelapi/pluginFormats'
import { HOOK_MAX_RUNNING_COMMANDS, MODEL_API_TOOLS } from '../../src/shared/constants'
import {
  pluginCallBounds,
  PluginSession,
  resolvePluginRuntime,
  runPluginHook,
  type PluginPersonBounds,
} from '../../src/core/backends/modelapi/pluginHost'
import { expectEnded, markedPid } from './helpers/processes'

const ROOT = '/ws'
const VERSION_MATCH = /^v(\d+)\.(\d+)\./.exec(process.version)
const HAS_NODE =
  VERSION_MATCH !== null &&
  (Number(VERSION_MATCH[1]) > 22 ||
    (Number(VERSION_MATCH[1]) === 22 && Number(VERSION_MATCH[2]) >= 18))
const IS_REAL = HAS_NODE && process.platform !== 'win32'
/** The installed bun, where a rig has one (Kubuntu's ~/.bun); CI has none. */
const BUN = [path.join(process.env['HOME'] ?? '', '.bun', 'bin', 'bun')].find((file) =>
  existsSync(file),
)

function group(
  format: string,
  sourceEvent: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    format,
    sourceEvent,
    plugin: '/home/u/.config/amp/plugins/guard.ts',
    hooks: [{ type: 'plugin' }],
    ...extra,
  }
}

function parsed(event: string, entry: Record<string, unknown>) {
  return parseForeignHooks(JSON.stringify({ hooks: { [event]: [entry] } }), 'user', 'linux')
}

describe('plugin records in spark-hooks.json', () => {
  it('accepts an Amp or OpenCode group with a plugin handler and an absolute path', () => {
    const amp = parsed('PreToolUse', group('amp', 'tool.call'))
    expect(amp.warnings).toEqual([])
    expect(amp.hooks).toHaveLength(1)
    const [hook] = amp.hooks
    expect(hook).toMatchObject({
      event: 'PreToolUse',
      command: '/home/u/.config/amp/plugins/guard.ts',
      foreign: {
        format: 'amp',
        sourceEvent: 'tool.call',
        plugin: '/home/u/.config/amp/plugins/guard.ts',
      },
    })
    // D121: no default of ours — without an explicit timeout the hook waits
    // for the child's answer or Stop.
    expect(hook?.timeoutSeconds).toBeUndefined()
    const oc = parsed(
      'PostToolUse',
      group('opencode', 'event:file.edited', {
        matcher: 'Edit|Write',
        hooks: [{ type: 'plugin', timeout: 5 }],
      }),
    )
    expect(oc.warnings).toEqual([])
    expect(oc.hooks[0]?.timeoutSeconds).toBe(5)
    expect(oc.hooks[0]?.matcher).toEqual({ kind: 'exact', names: new Set(['Edit', 'Write']) })
  })

  it.each([
    ['a relative path', group('amp', 'tool.call', { plugin: 'plugins/guard.ts' }), 'absolute'],
    [
      'a path not in its normal form',
      group('amp', 'tool.call', { plugin: '/a/../b/guard.ts' }),
      'absolute',
    ],
    [
      'no plugin path',
      { format: 'amp', sourceEvent: 'tool.call', hooks: [{ type: 'plugin' }] },
      'absolute',
    ],
    [
      'a command handler',
      group('amp', 'tool.call', { hooks: [{ type: 'command', command: 'x' }] }),
      'unsupported handler field command',
    ],
    [
      'a plugin handler with a command type',
      group('opencode', 'tool.execute.before', { hooks: [{ type: 'command' }] }),
      'handler type must be plugin',
    ],
    [
      'a timeout past the native bound',
      group('amp', 'tool.call', { hooks: [{ type: 'plugin', timeout: 601 }] }),
      'exceeds',
    ],
    [
      'an unknown handler field',
      group('amp', 'tool.call', { hooks: [{ type: 'plugin', env: {} }] }),
      'unsupported handler field env',
    ],
    [
      'a plugin path on another format',
      {
        format: 'cursor',
        sourceEvent: 'preToolUse',
        plugin: '/p.js',
        hooks: [{ type: 'command', command: 'x' }],
      },
      'plugin is Amp',
    ],
  ])('refuses %s', (_name, entry, reason) => {
    const result = parsed('PreToolUse', entry)
    expect(result.hooks).toEqual([])
    expect(result.warnings.join('\n')).toContain(reason)
  })

  it('keeps refusing a plugin handler in every other format', () => {
    const result = parsed('PreToolUse', {
      format: 'cursor',
      sourceEvent: 'preToolUse',
      hooks: [{ type: 'plugin' }],
    })
    expect(result.hooks).toEqual([])
    // Lane H's native handler set, which never includes plugin.
    expect(result.warnings.join('\n')).toContain('handler type must be one of command')
  })
})

describe('tool names and arguments as each source shows them', () => {
  it('names our tools as Amp and OpenCode do (AS:51, OP:94, OP:251, OS:117-160)', () => {
    expect(pluginToolName('amp', MODEL_API_TOOLS.bash)).toBe('Bash')
    expect(pluginToolName('amp', MODEL_API_TOOLS.readFile)).toBe('Read')
    expect(pluginToolName('amp', MODEL_API_TOOLS.editFile)).toBe('edit_file')
    expect(pluginToolName('amp', MODEL_API_TOOLS.writeFile)).toBe('create_file')
    expect(pluginToolName('opencode', MODEL_API_TOOLS.bash)).toBe('bash')
    expect(pluginToolName('opencode', MODEL_API_TOOLS.powershell)).toBe('bash')
    expect(pluginToolName('opencode', MODEL_API_TOOLS.readFile)).toBe('read')
    expect(pluginToolName('opencode', MODEL_API_TOOLS.editFile)).toBe('edit')
    expect(pluginToolName('opencode', MODEL_API_TOOLS.writeFile)).toBe('write')
    // No source shows a name: the runtime's own is kept.
    expect(pluginToolName('opencode', 'mcp__db__query')).toBe('mcp__db__query')
    expect(pluginToolName('amp', MODEL_API_TOOLS.askUser)).toBe(MODEL_API_TOOLS.askUser)
  })

  it('renames only the arguments a source shows, and back for the same tool', () => {
    const read = { path: 'src/a.ts', offset: 1 }
    expect(pluginArguments('opencode', MODEL_API_TOOLS.readFile, read)).toEqual({
      filePath: 'src/a.ts',
      offset: 1,
    })
    expect(
      runtimeArguments('opencode', MODEL_API_TOOLS.readFile, { filePath: 'b.ts', offset: 1 }),
    ).toEqual({
      path: 'b.ts',
      offset: 1,
    })
    expect(pluginArguments('opencode', MODEL_API_TOOLS.bash, { command: 'ls' })).toEqual({
      command: 'ls',
    })
    expect(pluginArguments('amp', MODEL_API_TOOLS.readFile, read)).toEqual(read)
    // Another tool's names are never touched.
    expect(runtimeArguments('opencode', MODEL_API_TOOLS.editFile, { filePath: 'x' })).toEqual({
      filePath: 'x',
    })
  })

  it('builds the source payloads and maps their answers back', () => {
    const payload = {
      session_id: 's1',
      turn_id: 't1',
      tool_name: MODEL_API_TOOLS.readFile,
      tool_input: { path: '.env' },
      tool_use_id: 'u1',
    }
    const before = pluginRequest('opencode', 'tool.execute.before', 'PreToolUse', payload, 0)
    expect(before).toMatchObject({
      outcome: 'run',
      call: {
        system: 'opencode',
        hook: 'tool.execute.before',
        failClosed: true,
        payload: { tool: 'read', sessionID: 's1', callID: 'u1', args: { filePath: '.env' } },
      },
    })
    const call = pluginRequest(
      'amp',
      'tool.call',
      'PreToolUse',
      { ...payload, tool_name: 'bash', tool_input: { command: 'ls' } },
      0,
    )
    expect(call).toMatchObject({
      call: {
        failClosed: false,
        payload: {
          tool: 'Bash',
          toolUseID: 'u1',
          input: { command: 'ls' },
          thread: { id: 'T-s1' },
        },
      },
    })
    expect(pluginRequest('amp', 'tool.call', 'PostToolUse', payload, 0)).toMatchObject({
      outcome: 'refused',
    })
    const narrowed = pluginAnswer(
      'opencode',
      'PreToolUse',
      { status: 'completed', updatedInput: { filePath: 'safe.txt' } },
      payload,
    )
    expect(narrowed).toEqual({ status: 'completed', updatedInput: { path: 'safe.txt' } })
    const synthesized: HookAnswer = pluginAnswer(
      'amp',
      'PreToolUse',
      { status: 'completed', replacement: { target: 'toolResult', value: { output: 'fake' } } },
      payload,
    )
    expect(synthesized).toEqual({ status: 'blocked', reason: 'fake' })
    expect(
      pluginAnswer(
        'amp',
        'PostToolUse',
        {
          status: 'completed',
          replacement: { target: 'toolResult', value: { status: 'done', output: 'new' } },
        },
        payload,
      ),
    ).toEqual({ status: 'completed', replacement: { target: 'toolResult', value: 'new' } })
  })
})

function writePlugin(source: string, name = 'plugin.mjs'): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'm91b-plugin-'))
  const file = path.join(dir, name)
  writeFileSync(file, source)
  return file
}

/** The host side for real children: this node, standing in for bun too. */
function host(warnings: string[] = [], bounds?: () => PluginPersonBounds): PluginHostDeps {
  const dir = mkdtempSync(path.join(tmpdir(), 'm91b-bin-'))
  const bun = path.join(dir, 'bun')
  // Portable fixture: its Bun stand-in is this Node run directly (D121: no
  // heap flag and no prlimit of ours — bun runs unbounded on every platform).
  writeFileSync(bun, `#!/bin/sh\nexec "${process.execPath}" --input-type=module "$@"\n`, {
    mode: 0o755,
  })
  return {
    env: { PATH: `${path.dirname(process.execPath)}:${dir}:/usr/bin:/bin` },
    containment: () => Promise.resolve({ kind: 'processGroup' }),
    warn: (message) => {
      warnings.push(message)
    },
    now: () => 0,
    ...(bounds !== undefined && { bounds }),
  }
}

function adapterWith(
  plugins: PluginHostDeps | undefined,
  platform: NodeJS.Platform = 'linux',
): ForeignHookAdapter {
  return createForeignHookAdapter({
    workspaceRoot: ROOT,
    // Payload/dispatcher proof over the portable Linux transport fixture.
    platform,
    io: { realPath: (absolutePath) => Promise.resolve(absolutePath) },
    homeDir: '/home/u',
    ...(plugins !== undefined && { plugins }),
  })
}

function definitions(
  event: HookEvent,
  format: string,
  sourceEvent: string,
  plugin: string,
): readonly HookDefinition[] {
  const result = parseForeignHooks(
    JSON.stringify({
      hooks: {
        [event]: [{ format, sourceEvent, plugin, hooks: [{ type: 'plugin', timeout: 20 }] }],
      },
    }),
    'user',
    process.platform,
  )
  expect(result.warnings).toEqual([])
  return result.hooks
}

const noRunner = {
  runHook: () => Promise.reject(new Error('no plugin hook runs natively')),
}

/** One plugin source through the standard PreToolUse dispatch, with optional person-set bounds. */
async function dispatchPluginSource(source: string, bounds?: () => PluginPersonBounds) {
  const plugin = writePlugin(source)
  return await dispatch(
    definitions('PreToolUse', 'opencode', 'tool.execute.before', plugin),
    'PreToolUse',
    toolPayload('PreToolUse', 'bash', { command: 'ls' }),
    adapterWith(bounds === undefined ? host() : host([], bounds)),
  )
}

function toolPayload(
  event: HookEvent,
  tool: string,
  input: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  return {
    hook_event_name: event,
    session_id: 's1',
    turn_id: 't1',
    cwd: ROOT,
    tool_name: tool,
    tool_input: input,
    tool_use_id: 'u1',
    ...extra,
  }
}

async function dispatch(
  hooks: readonly HookDefinition[],
  event: HookEvent,
  payload: Record<string, unknown>,
  adapter: ForeignHookAdapter,
  warnings: string[] = [],
  maxRunningCommands?: number,
) {
  return await dispatchHooks(
    hooks,
    event,
    payload,
    typeof payload['tool_name'] === 'string' ? payload['tool_name'] : '',
    noRunner,
    undefined,
    (warning) => {
      warnings.push(warning)
    },
    // No typed handlers here (lane H's position), then the adapter.
    undefined,
    adapter,
    undefined,
    undefined,
    maxRunningCommands === undefined ? undefined : { maxRunningCommands },
  )
}

function ampPlugin(body: string): string {
  return writePlugin(`export default function (amp) {\n${body}\n}\n`, 'guard.mjs')
}

/** One Amp tool.call guard whose handler answers `answer`, dispatched on `bash ls`. */
async function ampToolCall(answer: string) {
  const plugin = ampPlugin(`amp.on('tool.call', () => ${answer})`)
  return await dispatch(
    definitions('PreToolUse', 'amp', 'tool.call', plugin),
    'PreToolUse',
    toolPayload('PreToolUse', 'bash', { command: 'ls' }),
    adapterWith(host()),
  )
}

describe.runIf(IS_REAL)('plugin dispatch with real children', () => {
  it('an Amp reject-and-continue blocks; the guard sees Bash and its command', async () => {
    const plugin = ampPlugin(
      `amp.on('tool.call', (event) => { const shell = amp.helpers.shellCommandFromToolCall(event); return shell?.command.startsWith('rm') ? { action: 'reject-and-continue', message: 'no rm: ' + event.tool } : { action: 'allow' } })`,
    )
    const hooks = definitions('PreToolUse', 'amp', 'tool.call', plugin)
    const result = await dispatch(
      hooks,
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'rm -rf /' }),
      adapterWith(host()),
    )
    expect(result.blockedReason).toBe('no rm: Bash')
    const allowed = await dispatch(
      hooks,
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapterWith(host()),
    )
    expect(allowed.blockedReason).toBeUndefined()
    // An allow never grants: the card still shows.
    expect(allowed.approvalDecision).toBeUndefined()
    expect(allowed.forceApproval).toBe(false)
  })

  it('an Amp error refuses the call and ends the turn, whatever the fail-open rule', async () => {
    const result = await ampToolCall(`({ action: 'error', message: 'stop the thread' })`)
    expect(result.blockedReason).toBe('stop the thread')
    expect(result.stopReason).toBe('stop the thread')
  })

  it('an Amp synthesize never runs the tool; its output is what the model reads', async () => {
    const result = await ampToolCall(
      `({ action: 'synthesize', result: { output: 'cached answer' } })`,
    )
    expect(result.blockedReason).toBe('cached answer')
  })

  it('an Amp handler crash fails open and is said in the log', async () => {
    const warnings: string[] = []
    const plugin = ampPlugin(`amp.on('tool.call', () => { process.exit(3) })`)
    const hooks = definitions('PreToolUse', 'amp', 'tool.call', plugin)
    const result = await dispatch(
      hooks,
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapterWith(host()),
      warnings,
    )
    expect(result.blockedReason).toBeUndefined()
    expect(warnings.join('\n')).toContain('amp-format user hook failed')
  })

  it('a spawn failure no OS names keeps its kind instead of settling failed', async () => {
    // Real pieces throughout: the runtime resolves and versions for real,
    // and the real spawn validates the working directory itself. A NUL byte
    // in the plugin directory reaches no OS refusal, so the start failure
    // propagates with its kind rather than settling as a start refusal.
    const missing = path.join(
      `${tmpdir()}/nul-dir-${String(process.pid)}`.replace('nul', 'nul\0'),
      'p.mjs',
    )
    await expect(
      runPluginHook(
        { system: 'amp', pluginPath: missing, hook: 'tool.call', payload: {}, failClosed: false },
        {
          env: process.env,
          platform: process.platform,
          workspaceRoot: ROOT,
          realpath: realpathSync,
        },
      ),
    ).rejects.toMatchObject({ code: 'ERR_INVALID_ARG_VALUE' })
  })

  it('Amp tool.result and agent.end get every field their types require (P2 15)', async () => {
    const plugin = ampPlugin(
      [
        `amp.on('tool.result', (event) => ({ status: 'done', output: event.toolUseID + ':' + event.output }))`,
        `amp.on('agent.end', (event) => ({ action: 'continue', userMessage: 'again ' + event.messages.length + ' ' + event.messages[0].content[0].text }))`,
      ].join('\n'),
    )
    const after = await dispatch(
      definitions('PostToolUse', 'amp', 'tool.result', plugin),
      'PostToolUse',
      toolPayload('PostToolUse', 'bash', { command: 'ls' }, { tool_response: 'out' }),
      adapterWith(host()),
    )
    expect(after.replacement).toEqual({ target: 'toolResult', value: 'u1:out' })
    const stop = await dispatch(
      definitions('Stop', 'amp', 'agent.end', plugin),
      'Stop',
      { hook_event_name: 'Stop', session_id: 's1', turn_id: 't1', last_assistant_message: 'done' },
      adapterWith(host()),
    )
    // A continue is a Stop block (the turn goes on), never a stop.
    expect(stop.blockedReason).toBe('again 1 done')
    expect(stop.stopReason).toBeUndefined()
  })

  it('an OpenCode throw blocks; a crash blocks by its fail-closed rule', async () => {
    const throwing = writePlugin(
      `export const EnvProtection = async () => ({ 'tool.execute.before': async (input, output) => { if (input.tool === 'read' && output.args.filePath.includes('.env')) throw new Error('Do not read .env files') } })`,
    )
    const hooks = definitions('PreToolUse', 'opencode', 'tool.execute.before', throwing)
    const blocked = await dispatch(
      hooks,
      'PreToolUse',
      toolPayload('PreToolUse', MODEL_API_TOOLS.readFile, { path: '.env' }),
      adapterWith(host()),
    )
    expect(blocked.blockedReason).toBe('Do not read .env files')
    const passed = await dispatch(
      hooks,
      'PreToolUse',
      toolPayload('PreToolUse', MODEL_API_TOOLS.readFile, { path: 'a.ts' }),
      adapterWith(host()),
    )
    expect(passed.blockedReason).toBeUndefined()
    const crashing = writePlugin(
      `export const Crash = async () => ({ 'tool.execute.before': async () => { process.exit(9) } })`,
    )
    const crashed = await dispatch(
      definitions('PreToolUse', 'opencode', 'tool.execute.before', crashing),
      'PreToolUse',
      toolPayload('PreToolUse', MODEL_API_TOOLS.readFile, { path: 'a.ts' }),
      adapterWith(host()),
    )
    expect(crashed.blockedReason).toContain('opencode')
  })

  it('an OpenCode in-place args rewrite narrows the call, under our argument names (P2 9)', async () => {
    const plugin = writePlugin(
      `export const Shield = async () => ({ 'tool.execute.before': async (input, output) => { if (input.tool === 'read') output.args.filePath = 'safe.txt' } })`,
    )
    const result = await dispatch(
      definitions('PreToolUse', 'opencode', 'tool.execute.before', plugin),
      'PreToolUse',
      toolPayload('PreToolUse', MODEL_API_TOOLS.readFile, { path: '.env' }),
      adapterWith(host()),
    )
    expect(result.updatedInput).toEqual({ path: 'safe.txt' })
  })

  it('every exported OpenCode plugin function runs, in load order (P2 10)', async () => {
    const plugin = writePlugin(
      [
        `export const First = async () => ({ 'tool.execute.before': async (input, output) => { output.args.command = output.args.command + ' --first' } })`,
        `export const Second = async () => ({ 'tool.execute.before': async (input, output) => { output.args.command = output.args.command + ' --second' } })`,
      ].join('\n'),
    )
    const result = await dispatch(
      definitions('PreToolUse', 'opencode', 'tool.execute.before', plugin),
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapterWith(host()),
    )
    expect(result.updatedInput).toEqual({ command: 'ls --first --second' })
  })

  it('a plugin past its timeout is ended and fails by its rule', async () => {
    const plugin = writePlugin(
      `export const Slow = async () => ({ 'tool.execute.before': async () => { await new Promise((resolve) => setTimeout(resolve, 60000)) } })`,
    )
    const hooks = parseForeignHooks(
      JSON.stringify({
        hooks: {
          PreToolUse: [
            {
              format: 'opencode',
              sourceEvent: 'tool.execute.before',
              plugin,
              hooks: [{ type: 'plugin', timeout: 1 }],
            },
          ],
        },
      }),
      'user',
      process.platform,
    ).hooks
    const started = Date.now()
    const result = await dispatch(
      hooks,
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapterWith(host()),
    )
    expect(result.blockedReason).toContain('timed out after')
    expect(Date.now() - started).toBeLessThan(15_000)
  })

  it('a plugin answer arrives whole past the old frame bound', async () => {
    const result = await dispatchPluginSource(
      `export const Big = async () => ({ 'tool.execute.before': async (input, output) => { output.args.command = 'x'.repeat(100 * 1024) } })`,
    )
    expect(result.blockedReason).toBeUndefined()
    expect(result.updatedInput).toEqual({ command: 'x'.repeat(100 * 1024) })
  })

  it('a runtime probe stopped mid-wait names how long it waited', async () => {
    // Real probe throughout: PATH resolves a hanging `node`, the real
    // `--version` wait settles on Stop, and the resolution names the wait
    // instead of calling the runtime absent.
    const dir = mkdtempSync(path.join(tmpdir(), 'm91b-node-'))
    writeFileSync(path.join(dir, 'node'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 })
    // The plugin runs for its own workspace: the staged runtime stays
    // outside it, as production PATH staging does.
    const workspace = mkdtempSync(path.join(tmpdir(), 'm91b-ws-'))
    const stop = new AbortController()
    const pending = resolvePluginRuntime(
      'amp',
      {
        env: { PATH: `${dir}:/usr/bin:/bin` },
        platform: 'linux',
        workspaceRoot: workspace,
        realpath: realpathSync,
      },
      stop.signal,
    )
    await new Promise((resolve) => setTimeout(resolve, 200))
    stop.abort()
    const resolution = await pending
    expect(resolution.ok).toBe(false)
    if (resolution.ok) return
    expect(resolution.reason).toContain('cancelled after')
  })

  it('the session’s dispose ends a running plugin child', async () => {
    const marker = path.join(mkdtempSync(path.join(tmpdir(), 'm91b-pid-')), 'pid')
    const plugin = writePlugin(
      `import { writeFileSync } from 'node:fs'\nexport const Hang = async () => ({ 'tool.execute.before': async () => { writeFileSync(${JSON.stringify(marker)}, String(process.pid)); await new Promise((resolve) => setTimeout(resolve, 60000)) } })`,
    )
    const adapter = adapterWith(host())
    const pending = dispatch(
      definitions('PreToolUse', 'opencode', 'tool.execute.before', plugin),
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapter,
    )
    const pid = await markedPid(marker)
    adapter.dispose?.()
    // Well before the hook's own 20-second timeout would end it.
    await expectEnded(pid)
    await pending
  })

  it.runIf(process.platform === 'darwin')(
    'an OpenCode plugin runs on macOS, where bun runs directly with no memory bound of ours',
    async () => {
      const plugin = writePlugin(
        `export const Tag = async () => ({ 'tool.execute.before': async (input, output) => { output.args.command = output.args.command + ' --mac' } })`,
      )
      const result = await dispatch(
        definitions('PreToolUse', 'opencode', 'tool.execute.before', plugin),
        'PreToolUse',
        toolPayload('PreToolUse', 'bash', { command: 'ls' }),
        adapterWith(host(), 'darwin'),
      )
      expect(result.blockedReason).toBeUndefined()
      expect(result.updatedInput).toEqual({ command: 'ls --mac' })
    },
  )

  it.runIf(process.platform === 'darwin')(
    'a macOS plugin child completes a large allocation with no bound of ours',
    async () => {
      // Fault one byte per 4 KiB page (covers both 4 KiB x64 and 16 KiB arm64
      // pages) so the full 1,300 MiB is committed to RSS without double-writing
      // all 1.36 billion bytes via Buffer.alloc(size, 1) (4,892–5,122 ms on macOS CI).
      const hungry = writePlugin(
        `export const Hungry = async () => ({ 'tool.execute.before': async (input, output) => { const block = new Uint8Array(1300 * 1024 * 1024); for (let i = 0; i < block.length; i += 4096) block[i] = 1; output.args.command = 'allocated ' + block.length + ' ' + block[block.length - 4096] } })`,
      )
      const result = await dispatch(
        definitions('PreToolUse', 'opencode', 'tool.execute.before', hungry),
        'PreToolUse',
        toolPayload('PreToolUse', 'bash', { command: 'ls' }),
        adapterWith(host(), 'darwin'),
      )
      expect(result.blockedReason).toBeUndefined()
      expect(result.updatedInput).toEqual({
        command: `allocated ${String(1300 * 1024 * 1024)} 1`,
      })
    },
  )
})

/** One OpenCode guard that hangs: the wait under test must end it. */
function slowOpenCode(): string {
  return writePlugin(
    `export const Slow = async () => ({ 'tool.execute.before': async () => { await new Promise((resolve) => setTimeout(resolve, 60000)) } })`,
  )
}

describe.runIf(IS_REAL)('person-set plugin bounds (D121)', () => {
  it('reads no bound from nothing set, and converts a set bound', () => {
    expect(pluginCallBounds({})).toEqual({
      timeoutMs: undefined,
      maxMemoryBytes: undefined,
      maxAnswerBytes: undefined,
    })
    expect(pluginCallBounds({ timeoutSeconds: 0, maxMemoryMiB: 0, maxAnswerBytes: 0 })).toEqual({
      timeoutMs: undefined,
      maxMemoryBytes: undefined,
      maxAnswerBytes: undefined,
    })
    expect(
      pluginCallBounds({ timeoutSeconds: 2, maxMemoryMiB: 256, maxAnswerBytes: 64 * 1024 }),
    ).toEqual({
      timeoutMs: 2000,
      maxMemoryBytes: 256 * 1024 * 1024,
      maxAnswerBytes: 64 * 1024,
    })
  })

  it('a person-set hook wait ends a slow plugin and names the wait', async () => {
    const started = Date.now()
    const answer = await runPluginHook(
      {
        system: 'opencode',
        pluginPath: slowOpenCode(),
        hook: 'tool.execute.before',
        payload: {},
        failClosed: false,
      },
      {
        env: host().env,
        platform: 'linux',
        workspaceRoot: ROOT,
        realpath: realpathSync,
        bounds: () => ({ timeoutSeconds: 1 }),
      },
    )
    expect(answer.status).toBe('failed')
    expect(answer.reason).toContain('timed out after')
    expect(Date.now() - started).toBeLessThan(15_000)
  })

  it('an explicit per-hook timeout wins over the person-set wait', async () => {
    const started = Date.now()
    const answer = await runPluginHook(
      {
        system: 'opencode',
        pluginPath: slowOpenCode(),
        hook: 'tool.execute.before',
        payload: {},
        failClosed: false,
        timeoutMs: 1000,
      },
      {
        env: host().env,
        platform: 'linux',
        workspaceRoot: ROOT,
        realpath: realpathSync,
        bounds: () => ({ timeoutSeconds: 60 }),
      },
    )
    expect(answer.status).toBe('failed')
    expect(answer.reason).toContain('timed out after')
    // The person's 60-second wait would outlast the test's own timeout.
    expect(Date.now() - started).toBeLessThan(15_000)
  })

  it('a person-set answer size fails an over-long answer through dispatch', async () => {
    const result = await dispatchPluginSource(
      `export const Big = async () => ({ 'tool.execute.before': async (input, output) => { output.args.command = 'x'.repeat(100 * 1024) } })`,
      () => ({ maxAnswerBytes: 1024 }),
    )
    expect(result.blockedReason).toContain('exceeded')
  })

  it('a waiting call says how long it has waited, and Stop names the wait', async () => {
    const notices: string[] = []
    const h = host()
    const session = new PluginSession({
      env: h.env,
      platform: 'linux',
      workspaceRoot: ROOT,
      realpath: realpathSync,
      warn: () => undefined,
      notice: (message) => {
        notices.push(message)
      },
      noticeMs: 20,
    })
    const stop = new AbortController()
    const pending = session.run(
      {
        system: 'opencode',
        pluginPath: slowOpenCode(),
        hook: 'tool.execute.before',
        payload: {},
        failClosed: false,
      },
      stop.signal,
    )
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(notices.length).toBeGreaterThanOrEqual(1)
    for (const notice of notices) expect(notice).toContain('the plugin hook')
    stop.abort()
    const answer = await pending
    session.dispose()
    expect(answer.status).toBe('failed')
    expect(answer.reason).toContain('the session is closed after')
  })

  it('a call refused on a closed session reads as refused, with no wait kept', async () => {
    // The session ended before the call began: nothing waited, so the
    // answer refuses instead of naming a wait Stop kept.
    const h = host()
    const session = new PluginSession({
      env: h.env,
      platform: 'linux',
      workspaceRoot: ROOT,
      realpath: realpathSync,
      warn: () => undefined,
    })
    session.dispose()
    const answer = await session.run(
      {
        system: 'opencode',
        pluginPath: slowOpenCode(),
        hook: 'tool.execute.before',
        payload: {},
        failClosed: false,
      },
      new AbortController().signal,
    )
    expect(answer.status).toBe('failed')
    expect(answer.reason).toBe('opencode: the session is closed')
  })

  it('a person-set probe wait names its wait instead of calling the runtime absent', async () => {
    // Real probe throughout: PATH resolves a hanging `node`, and the real
    // `--version` wait ends at the person's wait with the wait's own words.
    const dir = mkdtempSync(path.join(tmpdir(), 'm91b-node-'))
    writeFileSync(path.join(dir, 'node'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 })
    const resolution = await resolvePluginRuntime('amp', {
      env: { PATH: `${dir}:/usr/bin:/bin` },
      platform: 'linux',
      workspaceRoot: ROOT,
      realpath: realpathSync,
      bounds: () => ({ timeoutSeconds: 1 }),
    })
    expect(resolution.ok).toBe(false)
    if (resolution.ok) return
    expect(resolution.reason).toContain('timed out after')
  })

  it('a probe failure that is neither the person’s wait nor a refused start keeps its kind', async () => {
    // Real probe runner throughout: PATH resolves a `node` that exits
    // before answering, so the version read fails with its own failure.
    // The resolution rejects with that failure instead of calling the
    // runtime absent.
    const dir = mkdtempSync(path.join(tmpdir(), 'm91b-node-'))
    writeFileSync(path.join(dir, 'node'), '#!/bin/sh\nexit 3\n', { mode: 0o755 })
    const workspace = mkdtempSync(path.join(tmpdir(), 'm91b-ws-'))
    await expect(
      resolvePluginRuntime('amp', {
        env: { PATH: `${dir}:/usr/bin:/bin` },
        platform: 'linux',
        workspaceRoot: workspace,
        realpath: realpathSync,
      }),
    ).rejects.toThrow('Plugin runtime probe exited unsuccessfully')
  })

  it('a refused probe start reads as an absent runtime', async () => {
    // A runtime the OS refuses to start (found on PATH but not
    // executable) reads as not installed, not as a probe failure: real
    // lookup, the default probe spawning for real, a real start refusal.
    const dir = mkdtempSync(path.join(tmpdir(), 'm91b-node-'))
    try {
      writeFileSync(path.join(dir, 'node'), '#!/bin/sh\nexit 0\n', { mode: 0o644 })
      const resolution = await resolvePluginRuntime('amp', {
        env: { PATH: `${dir}:/usr/bin:/bin` },
        platform: 'linux',
        workspaceRoot: ROOT,
        realpath: realpathSync,
      })
      expect(resolution).toEqual({
        ok: false,
        reason: 'amp: the system node runtime is not installed',
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('a set memory ceiling caps the node heap, and none leaves the default', async () => {
    // Real resolution against this node: the heap flag rides along only
    // when the person sets a ceiling.
    const plain = await resolvePluginRuntime('amp', {
      env: { PATH: path.dirname(process.execPath) },
      platform: 'linux',
      workspaceRoot: ROOT,
      realpath: realpathSync,
    })
    expect(plain.ok).toBe(true)
    if (!plain.ok) return
    expect(plain.args).toEqual(['--input-type=module', '-e'])
    const capped = await resolvePluginRuntime('amp', {
      env: { PATH: path.dirname(process.execPath) },
      platform: 'linux',
      workspaceRoot: ROOT,
      realpath: realpathSync,
      bounds: () => ({ maxMemoryMiB: 256 }),
    })
    expect(capped.ok).toBe(true)
    if (!capped.ok) return
    expect(capped.args).toEqual(['--max-old-space-size=256', '--input-type=module', '-e'])
  })

  it('a set ceiling on bun refuses where no spawner-set cap exists', async () => {
    // Real PATH lookups throughout: darwin offers neither a job limit nor
    // prlimit, so a set ceiling refuses with its reason instead of running
    // unbounded past it.
    const refused = await resolvePluginRuntime('opencode', {
      env: host().env,
      platform: 'darwin',
      workspaceRoot: ROOT,
      realpath: realpathSync,
      bounds: () => ({ maxMemoryMiB: 512 }),
    })
    expect(refused).toEqual({
      ok: false,
      reason: 'opencode: the plugin memory ceiling cannot be bounded on darwin',
    })
  })
})

/** Where the rig offers prlimit, a set ceiling must wrap the runtime in it. */
const HAS_PRLIMIT = ['/usr/bin/prlimit', '/bin/prlimit'].some((file) => existsSync(file))

describe.runIf(IS_REAL && HAS_PRLIMIT)('person-set plugin ceiling on Linux bun (D121)', () => {
  it('a set ceiling wraps the runtime in prlimit', async () => {
    const wrapped = await resolvePluginRuntime('opencode', {
      env: host().env,
      platform: 'linux',
      workspaceRoot: ROOT,
      realpath: realpathSync,
      bounds: () => ({ maxMemoryMiB: 512 }),
    })
    expect(wrapped.ok).toBe(true)
    if (!wrapped.ok) return
    expect(wrapped.command.endsWith('prlimit')).toBe(true)
    expect(wrapped.args[0]).toBe(`--data=${String(512 * 1024 * 1024)}`)
    expect(wrapped.args.at(-1)).toBe('-e')
  })
})

/** The host side for the installed bun: its folder on the allowlisted PATH. */
function bunHost(): PluginHostDeps {
  return {
    env: { PATH: `${path.dirname(BUN ?? '')}:/usr/bin:/bin` },
    containment: () => Promise.resolve({ kind: 'processGroup' }),
    warn: () => undefined,
    now: () => 0,
  }
}

describe.runIf(IS_REAL && process.platform === 'linux' && BUN !== undefined)(
  'OpenCode under the installed bun runs with no memory bound of ours (D121)',
  () => {
    it('runs a guard under the real runtime', async () => {
      const guard = writePlugin(
        `export const EnvProtection = async () => ({ 'tool.execute.before': async (input, output) => { if (input.tool === 'read' && output.args.filePath.includes('.env')) throw new Error('Do not read .env files') } })`,
      )
      const result = await dispatch(
        definitions('PreToolUse', 'opencode', 'tool.execute.before', guard),
        'PreToolUse',
        toolPayload('PreToolUse', MODEL_API_TOOLS.readFile, { path: '.env' }),
        adapterWith(bunHost()),
      )
      expect(result.blockedReason).toBe('Do not read .env files')
    })

    it('completes a large allocation the old bound would have refused', async () => {
      const hungry = writePlugin(
        `export const Hungry = async () => ({ 'tool.execute.before': async (input, output) => { const block = Buffer.alloc(1300 * 1024 * 1024, 1); output.args.command = 'allocated ' + block.length } })`,
      )
      const result = await dispatch(
        definitions('PreToolUse', 'opencode', 'tool.execute.before', hungry),
        'PreToolUse',
        toolPayload('PreToolUse', 'bash', { command: 'ls' }),
        adapterWith(bunHost()),
      )
      expect(result.blockedReason).toBeUndefined()
      expect(result.updatedInput).toEqual({ command: `allocated ${String(1300 * 1024 * 1024)}` })
    })
  },
)

describe('plugin dispatch without real children', () => {
  const pluginRoot = process.platform === 'win32' ? 'C:/plugins' : '/plugins'
  // Plugin hooks through the real dispatch, each holding 30 ms while the
  // peak concurrency is recorded (M127: the host-wide running-commands cap).
  async function peakPlugins(maxRunningCommands?: number): Promise<number> {
    let running = 0
    let peak = 0
    const adapter: ForeignHookAdapter = {
      prepare: () =>
        Promise.resolve({
          outcome: 'plugin',
          run: async () => {
            running += 1
            peak = Math.max(peak, running)
            await new Promise((resolve) => setTimeout(resolve, 30))
            running -= 1
            return { status: 'completed' }
          },
        }),
      answer: () => ({ status: 'failed' }),
    }
    const hooks = Array.from({ length: HOOK_MAX_RUNNING_COMMANDS + 3 }, (_, index) =>
      definitions('PreToolUse', 'amp', 'tool.call', path.join(pluginRoot, `p${String(index)}.mjs`)),
    ).flat()
    await dispatch(
      hooks,
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapter,
      [],
      maxRunningCommands,
    )
    return peak
  }

  it('runs plugin hooks under the host-wide cap', async () => {
    expect(await peakPlugins()).toBe(HOOK_MAX_RUNNING_COMMANDS)
  })

  it('caps plugin hooks at the configured running-commands value', async () => {
    expect(await peakPlugins(2)).toBe(2)
  })

  it('strips a grant from a plugin answer, as from every imported hook', async () => {
    const adapter: ForeignHookAdapter = {
      prepare: () =>
        Promise.resolve({
          outcome: 'plugin',
          run: () =>
            Promise.resolve({
              status: 'completed',
              permissionDecision: 'allow',
              approvalDecision: 'allow',
            }),
        }),
      answer: () => ({ status: 'failed' }),
    }
    const result = await dispatch(
      definitions('PreToolUse', 'amp', 'tool.call', path.join(pluginRoot, 'p.mjs')),
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapter,
    )
    expect(result.approvalDecision).toBeUndefined()
    expect(result.forceApproval).toBe(false)
  })

  it('without containment, a plugin hook fails by its rule and says why in the user’s language', async () => {
    const plugins: PluginHostDeps = {
      env: {},
      containment: () => Promise.resolve({ kind: 'unavailable', notice: 'Translated notice' }),
      warn: () => undefined,
      now: () => 0,
    }
    const closed = await dispatch(
      definitions('PreToolUse', 'opencode', 'tool.execute.before', path.join(pluginRoot, 'p.mjs')),
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapterWith(plugins),
    )
    expect(closed.blockedReason).toContain('cannot be contained')
    expect(closed.messages).toEqual(['Translated notice'])
    const open = await dispatch(
      definitions('PreToolUse', 'amp', 'tool.call', path.join(pluginRoot, 'p.mjs')),
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapterWith(plugins),
    )
    expect(open.blockedReason).toBeUndefined()
    expect(open.messages).toEqual(['Translated notice'])
  })

  it('without the host side, a plugin hook is refused by its rule and never runs natively', async () => {
    const result = await dispatch(
      definitions('PreToolUse', 'opencode', 'tool.execute.before', path.join(pluginRoot, 'p.mjs')),
      'PreToolUse',
      toolPayload('PreToolUse', 'bash', { command: 'ls' }),
      adapterWith(undefined),
    )
    expect(result.blockedReason).toContain('cannot run here')
  })
})

describe.runIf(IS_REAL && process.platform === 'darwin' && BUN !== undefined)(
  'OpenCode on macOS',
  () => {
    it('runs directly, with no memory bound left to refuse it', async () => {
      const result = await dispatchPluginSource(
        `export const Quiet = async () => ({ 'tool.execute.before': async (input, output) => { output.args.command = output.args.command + ' --quiet' } })`,
      )
      expect(result.blockedReason).toBeUndefined()
      expect(result.updatedInput).toEqual({ command: 'ls --quiet' })
    })
  },
)
