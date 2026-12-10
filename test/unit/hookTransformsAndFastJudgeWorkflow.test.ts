import { describe, expect, it } from 'vitest'
import {
  applyTransform,
  confineHookCwd,
  isAmbiguousWindowsPath,
  toolClassOf,
  type TransformContext,
} from '../../src/core/backends/modelapi/hookFormats/transforms'
import { ModelApiFastJudge } from '../../src/core/backends/modelapi/fastJudge'
import { MODEL_API_TOOLS } from '../../src/shared/constants'
import type { JudgeFastTurn } from '../../src/shared/judgeFastTurn'
import { resolveModelCapabilities } from '../../src/core/providers/capabilityRecord'
import { restoredToolText, type InputItem } from '../../src/core/backends/modelapi/schemas'

function makeContext(overrides?: Partial<TransformContext>): TransformContext {
  return {
    payload: { cwd: '/repo', tool_name: 'read_file' },
    options: { workspaceRoot: '/repo', platform: 'linux' },
    toolNames: {
      read_file: 'Read',
      $mcp: 'mcp__{server}__{tool}',
    },
    ...overrides,
  }
}

describe('hookFormats transforms and ModelApiFastJudge real-code workflows', () => {
  it('applies every hook stdin transform, path confinement, and strict Gemini tool argument validation', () => {
    // toolClassOf across every tool class.
    expect(toolClassOf('bash')).toBe('shell')
    expect(toolClassOf('powershell')).toBe('shell')
    expect(toolClassOf('read_file')).toBe('read')
    expect(toolClassOf('write_file')).toBe('write')
    expect(toolClassOf('edit_file')).toBe('edit')
    expect(toolClassOf('mcp__github__list_issues')).toBe('mcp')
    expect(toolClassOf('unknown_tool')).toBe('other')

    // isAmbiguousWindowsPath & confineHookCwd on win32 and posix.
    expect(isAmbiguousWindowsPath('D:rel', 'win32')).toBe(true)
    expect(isAmbiguousWindowsPath('\\\\server\\share', 'win32')).toBe(true)
    expect(isAmbiguousWindowsPath('\\rooted', 'win32')).toBe(true)
    expect(isAmbiguousWindowsPath('C:\\repo\\a.ts', 'win32')).toBe(false)
    expect(isAmbiguousWindowsPath('\\\\server\\share', 'linux')).toBe(false)

    expect(confineHookCwd('D:rel', 'C:\\repo', 'win32')).toBeUndefined()
    expect(confineHookCwd('\\\\srv\\share', 'C:\\repo', 'win32')).toBeUndefined()
    expect(confineHookCwd('sub\\dir', 'C:\\repo', 'win32')).toBe('sub\\dir')
    expect(confineHookCwd('.', 'C:\\repo', 'win32')).toBe('.')
    expect(confineHookCwd('..\\escape', 'C:\\repo', 'win32')).toBeUndefined()
    expect(confineHookCwd('sub/dir', undefined, 'linux')).toBe('sub/dir')
    expect(confineHookCwd('../escape', undefined, 'linux')).toBeUndefined()
    expect(confineHookCwd('/abs', undefined, 'linux')).toBeUndefined()
    expect(confineHookCwd('sub', 'relative-root', 'linux')).toBeUndefined()

    const ctx = makeContext()

    // copy, text, json, wrapArray.
    expect(applyTransform('copy', 42, ctx)).toEqual({ kind: 'value', value: 42 })
    expect(applyTransform('copy', undefined, ctx)).toEqual({ kind: 'absent' })
    expect(applyTransform('text', 'hello', ctx)).toEqual({ kind: 'value', value: 'hello' })
    expect(applyTransform('text', 123, ctx)).toEqual({ kind: 'absent' })
    expect(applyTransform('json', { ok: true }, ctx)).toEqual({
      kind: 'value',
      value: '{"ok":true}',
    })
    expect(applyTransform('json', undefined, ctx)).toEqual({ kind: 'absent' })
    expect(applyTransform('wrapArray', 'one', ctx)).toEqual({ kind: 'value', value: ['one'] })
    expect(applyTransform('wrapArray', 5, ctx)).toEqual({ kind: 'absent' })

    // absolutePath & containedCwd across linux, win32 ambiguous paths, missing root, and escapes.
    expect(applyTransform('absolutePath', 'src/a.ts', ctx)).toEqual({
      kind: 'value',
      value: '/repo/src/a.ts',
    })
    expect(applyTransform('absolutePath', '/other/b.ts', ctx)).toEqual({
      kind: 'value',
      value: '/other/b.ts',
    })
    expect(applyTransform('absolutePath', '', ctx)).toEqual({ kind: 'absent' })
    expect(
      applyTransform(
        'absolutePath',
        'rel.ts',
        makeContext({ payload: {}, options: { platform: 'linux' } }),
      ),
    ).toEqual({ kind: 'refused', reason: 'a relative path needs an absolute workspace root' })
    expect(
      applyTransform(
        'absolutePath',
        'D:relative',
        makeContext({ options: { workspaceRoot: 'C:\\repo', platform: 'win32' } }),
      ).kind,
    ).toBe('refused')

    expect(applyTransform('containedCwd', 'packages/app', ctx)).toEqual({
      kind: 'value',
      value: '/repo/packages/app',
    })
    expect(applyTransform('containedCwd', '../outside', ctx)).toEqual({
      kind: 'refused',
      reason: 'cwd is not workspace-confined',
    })
    expect(
      applyTransform(
        'containedCwd',
        'sub',
        makeContext({ payload: {}, options: { platform: 'linux' } }),
      ),
    ).toEqual({ kind: 'refused', reason: 'cwd needs an absolute workspace root' })

    // toolName, mcpServer, mcpTool.
    expect(applyTransform('toolName', 'read_file', ctx)).toEqual({ kind: 'value', value: 'Read' })
    expect(applyTransform('toolName', 'mcp__srv__run', ctx)).toEqual({
      kind: 'value',
      value: 'mcp__srv__run',
    })
    expect(applyTransform('toolName', 'custom_tool', ctx)).toEqual({
      kind: 'value',
      value: 'custom_tool',
    })
    expect(applyTransform('toolName', 99, ctx)).toEqual({ kind: 'absent' })
    expect(applyTransform('mcpServer', 'mcp__docs__search', ctx)).toEqual({
      kind: 'value',
      value: 'docs',
    })
    expect(applyTransform('mcpTool', 'mcp__docs__search', ctx)).toEqual({
      kind: 'value',
      value: 'search',
    })
    expect(applyTransform('mcpServer', 'plain_tool', ctx)).toEqual({ kind: 'absent' })

    // epochMs, isoTime, editsArray, absoluteAttachments.
    const iso = '2026-12-09T00:00:00.000Z'
    expect(applyTransform('epochMs', iso, ctx)).toEqual({ kind: 'value', value: Date.parse(iso) })
    expect(applyTransform('isoTime', Date.parse(iso), ctx)).toEqual({ kind: 'value', value: iso })
    expect(applyTransform('isoTime', 'not-a-date', ctx)).toEqual({
      kind: 'refused',
      reason: 'invalid timestamp',
    })
    expect(applyTransform('epochMs', undefined, ctx)).toEqual({ kind: 'absent' })
    expect(applyTransform('isoTime', 1e20, ctx)).toEqual({
      kind: 'refused',
      reason: 'invalid timestamp',
    })

    expect(applyTransform('editsArray', { find: 'a', replace: 'b' }, ctx)).toEqual({
      kind: 'value',
      value: [{ old_string: 'a', new_string: 'b' }],
    })
    expect(applyTransform('editsArray', { old_string: 'x', new_string: 'y' }, ctx)).toEqual({
      kind: 'value',
      value: [{ old_string: 'x', new_string: 'y' }],
    })
    expect(applyTransform('editsArray', { find: 'only' }, ctx)).toEqual({ kind: 'absent' })
    expect(applyTransform('editsArray', 'bad', ctx)).toEqual({ kind: 'absent' })

    expect(
      applyTransform('absoluteAttachments', [{ file_path: 'img.png', kind: 'image' }], ctx),
    ).toEqual({
      kind: 'value',
      value: [{ file_path: '/repo/img.png', kind: 'image' }],
    })
    expect(applyTransform('absoluteAttachments', ['not-an-obj'], ctx).kind).toBe('refused')
    expect(applyTransform('absoluteAttachments', [{ file_path: '' }], ctx).kind).toBe('refused')
    expect(applyTransform('absoluteAttachments', 'not-arr', ctx)).toEqual({ kind: 'absent' })

    // geminiToolInput across MCP, bash, read_file, write_file, search, and unsupported tools.
    expect(applyTransform('geminiToolInput', undefined, ctx)).toEqual({ kind: 'absent' })
    expect(
      applyTransform(
        'geminiToolInput',
        { query: 'x' },
        makeContext({ payload: { tool_name: 'mcp__s__t' } }),
      ),
    ).toEqual({ kind: 'value', value: { query: 'x' } })
    expect(
      applyTransform(
        'geminiToolInput',
        'not-obj',
        makeContext({ payload: { tool_name: 'mcp__s__t' } }),
      ).kind,
    ).toBe('refused')
    expect(
      applyTransform(
        'geminiToolInput',
        { command: 'ls -la', description: 'list' },
        makeContext({ payload: { tool_name: 'bash' } }),
      ),
    ).toEqual({ kind: 'value', value: { command: 'ls -la', description: 'list' } })
    expect(
      applyTransform(
        'geminiToolInput',
        { command: 'ls', extra: 1 },
        makeContext({ payload: { tool_name: 'powershell' } }),
      ).kind,
    ).toBe('refused')
    expect(
      applyTransform(
        'geminiToolInput',
        { path: 'a.ts', offset: 10, limit: 5 },
        makeContext({ payload: { tool_name: 'read_file' } }),
      ),
    ).toEqual({ kind: 'value', value: { file_path: 'a.ts', start_line: 10, end_line: 14 } })
    expect(
      applyTransform(
        'geminiToolInput',
        { path: 'a.ts', offset: Number.MAX_SAFE_INTEGER, limit: 10 },
        makeContext({ payload: { tool_name: 'read_file' } }),
      ).kind,
    ).toBe('refused')
    expect(
      applyTransform(
        'geminiToolInput',
        { path: 'a.ts', bad: true },
        makeContext({ payload: { tool_name: 'read_file' } }),
      ).kind,
    ).toBe('refused')
    expect(
      applyTransform(
        'geminiToolInput',
        { path: 'out.ts', content: 'hi' },
        makeContext({ payload: { tool_name: 'write_file' } }),
      ),
    ).toEqual({ kind: 'value', value: { file_path: 'out.ts', content: 'hi' } })
    expect(
      applyTransform(
        'geminiToolInput',
        { pattern: 'TODO' },
        makeContext({ payload: { tool_name: 'search' } }),
      ),
    ).toEqual({ kind: 'value', value: { pattern: 'TODO' } })
    expect(
      applyTransform(
        'geminiToolInput',
        { path: 'a.ts' },
        makeContext({ payload: { tool_name: 'edit_file' } }),
      ).kind,
    ).toBe('refused')
  })

  it('runs ModelApiFastJudge loop detection, triage packing, effort lowering, compaction keep ranking, and turn emission', () => {
    let isOff = false
    const pins = new Map<string, boolean>()
    const emitted: JudgeFastTurn[] = []
    const repeating: { tool: string; run: number }[] = []
    const markedEarly: string[] = []

    const judge = new ModelApiFastJudge({
      isOff: () => isOff,
      pin: (question) => pins.get(question),
      read: (turnId) => ({
        reply: `Final answer for ${turnId}`,
        outputs: [{ tool: 'bash', output: 'tool output alpha' }],
      }),
      emit: (event) => {
        emitted.push(event)
      },
      noteRepeating: (tool, run) => {
        repeating.push({ tool, run })
      },
      markEarly: (callId) => {
        markedEarly.push(callId)
      },
    })

    // Turn 1: repeated identical tool calls trigger repeat loop + noteRepeating + tail note.
    judge.start('turn-1')
    const call = { name: 'bash', arguments: '{"command":"npm test"}', call_id: 'call-1' }
    const largeOkOutput = `PASS\n${'ok line\n'.repeat(600)}`
    for (let index = 0; index < 4; index += 1) {
      judge.observeResult(
        { ...call, call_id: `call-${String(index)}` },
        largeOkOutput,
        0,
        false,
        index % 2 === 0,
      )
    }
    const notes = judge.drainTail()
    expect(notes.length).toBeGreaterThanOrEqual(1)
    expect(repeating.length).toBeGreaterThanOrEqual(1)
    expect(repeating[0]?.tool).toBe('bash')

    // Triage pin forces early packing on a non-parallel output.
    pins.set('triage.needFull', true)
    judge.observeResult(
      { name: 'read_file', arguments: '{"path":"a.ts"}', call_id: 'call-pinned' },
      'short output',
      0,
      false,
      false,
    )
    expect(markedEarly).toContain('call-pinned')
    pins.delete('triage.needFull')

    // Effort lowering: mechanical prompt with 1 edited file lowers effort along model record scale.
    const record = resolveModelCapabilities(
      {
        provider: 'meta',
        nativeModel: 'muse-ember-1.0',
        format: 'responses',
      },
      [
        {
          source: { kind: 'catalogue', at: '2026-12-09' },
          fields: {
            reasoning: {
              supported: { state: 'yes', value: true },
              effortLevels: { state: 'yes', value: ['low', 'medium', 'high'] },
            },
          },
        },
      ],
    )
    const replay: { turnId: string; item: InputItem }[] = [
      {
        turnId: 'turn-1',
        item: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: 'Fix typo in readme authentication section' }],
        },
      },
      {
        turnId: 'turn-1',
        item: {
          type: 'function_call',
          call_id: 'fc-1',
          name: MODEL_API_TOOLS.editFile,
          arguments: '{}',
        },
      },
      {
        turnId: 'turn-1',
        item: {
          type: 'function_call_output',
          call_id: 'fc-1',
          output: restoredToolText('Edited authentication typo in readme.md successfully'),
        },
      },
      {
        turnId: 'turn-0',
        item: {
          type: 'function_call_output',
          call_id: 'fc-0',
          output: restoredToolText('Unrelated build log line'),
        },
      },
    ]

    pins.set('effort.lower', true)
    expect(
      judge.effort({
        request: 'Fix typo in readme',
        turnId: 'turn-1',
        replay,
        configured: 'high',
        record,
        policyLevels: { state: 'yes', value: ['low', 'medium', 'high'] },
      }),
    ).toBe('medium')
    pins.delete('effort.lower')

    // Without a capability record, policyLevels applies; already at lowest stays unchanged.
    expect(
      judge.effort({
        request: 'Design a distributed consensus engine across 12 services',
        turnId: 'turn-1',
        replay,
        configured: 'low',
        record: undefined,
        policyLevels: { state: 'yes', value: ['low', 'medium', 'high'] },
      }),
    ).toBe('low')

    // keepForCompaction: empty request, pinned false, and ranked selection excluding held items.
    expect(judge.keepForCompaction([], replay, ' '.repeat(3))).toEqual([])
    pins.set('context.include', false)
    expect(judge.keepForCompaction([], replay, 'authentication readme')).toEqual([])
    pins.delete('context.include')
    const firstReplay = replay[0]
    if (firstReplay === undefined) throw new Error('expected first replay entry')
    const kept = judge.keepForCompaction([firstReplay], replay, 'authentication typo readme')
    expect(kept.length).toBeGreaterThanOrEqual(1)
    expect(kept.every((entry) => entry !== firstReplay)).toBe(true)

    // Ending turn emits a JudgeFastTurn record; switch off makes subsequent calls no-ops.
    judge.end('turn-1')
    expect(emitted).toHaveLength(1)

    isOff = true
    judge.observeResult(call, largeOkOutput, 0, false, true)
    expect(judge.keepForCompaction([], replay, 'authentication')).toEqual([])
  })
})
