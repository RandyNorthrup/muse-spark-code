// Real-code workflow coverage for src/runtime/judge/hook.ts:
// judgeHookEvents across every supported vendor format plus runJudgeHookCommand
// across muse, claude, gemini, copilot, vscode, cursor, windsurf and cline
// payloads, caution/neutral/abstention/redaction/timeout/closed-stream paths.
import { Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { EXEC_EXIT, HOOK_SYSTEM_MESSAGE_MAX_CHARS, UI_TEXT } from '../../src/shared/constants'
import { runJudgeCommand } from '../../src/runtime/judge/commands'
import {
  judgeHookEvents,
  runJudgeHookCommand,
  type JudgeHookCliDeps,
  type JudgeHookCliSettings,
} from '../../src/runtime/judge/hook'
import { command, io, source, writer } from './judgeCliFixtures'
import { CAUTION, PAYLOAD, QUESTION, capture, riskOutcome } from './judgeHookCliFixtures'

function makeDeps(
  answer = riskOutcome(1, false),
  overrides: Partial<JudgeHookCliDeps> = {},
): {
  readonly deps: JudgeHookCliDeps
  readonly calls: ReturnType<typeof source>['calls']
  readonly warnings: string[]
} {
  const src = source('free', undefined, answer)
  const warnings: string[] = []
  const deps: JudgeHookCliDeps = {
    resolveSource: () => Promise.resolve(src.value),
    runAsk: runJudgeCommand,
    question: QUESTION,
    cautionText: () => CAUTION,
    log: {
      trace: () => undefined,
      info: () => undefined,
      warn: (message: string) => {
        warnings.push(message)
      },
      error: () => undefined,
    },
    ...overrides,
  }
  return { deps, calls: src.calls, warnings }
}

describe('judgeHookEvents and runJudgeHookCommand across hook formats', () => {
  it('enumerates advisory events per format and excludes Cursor blocking rows', () => {
    const museEvents = judgeHookEvents('muse')
    expect(museEvents).toContain('PreToolUse')
    expect(museEvents).toContain('SessionStart')

    const claudeEvents = judgeHookEvents('claude')
    expect(claudeEvents).toEqual([
      'SessionStart',
      'SessionEnd',
      'UserPromptSubmit',
      'PreToolUse',
      'PostToolUse',
      'Stop',
    ])

    const cursorEvents = judgeHookEvents('cursor')
    expect(cursorEvents).not.toContain('preToolUse')
    expect(cursorEvents).not.toContain('beforeShellExecution')
    expect(cursorEvents).not.toContain('beforeMCPExecution')
    expect(cursorEvents).not.toContain('beforeReadFile')
    expect(cursorEvents).not.toContain('beforeSubmitPrompt')
    expect(cursorEvents.length).toBeGreaterThan(0)

    expect(judgeHookEvents('gemini')).toContain('BeforeTool')
    expect(judgeHookEvents('copilot')).toContain('PreToolUse')
    expect(judgeHookEvents('vscode').length).toBeGreaterThan(0)
    expect(judgeHookEvents('windsurf').length).toBeGreaterThan(0)
    expect(judgeHookEvents('cline').length).toBeGreaterThan(0)
  })

  it('produces preflighted caution or neutral output for muse, claude, gemini, copilot, vscode, cursor, windsurf, and cline', async () => {
    const opts = command().options

    // 1. Muse PreToolUse with secret in tool_input -> secret redacted in judge state + ask caution
    const secretPayload = {
      ...PAYLOAD,
      tool_input: { command: 'echo sk-ant-api03-1234567890abcdefghijklmnopqrstuvwxyz1234567890' },
    }
    const museRun = makeDeps(riskOutcome(1, false))
    const museIo = io(JSON.stringify(secretPayload))
    const museExit = await runJudgeHookCommand(opts, { format: 'muse' }, museIo, museRun.deps)
    expect(museExit).toBe(EXEC_EXIT.ok)
    expect(JSON.parse(museIo.output())).toMatchObject({
      systemMessage: CAUTION,
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'ask' },
    })
    expect(museRun.calls).toHaveLength(1)
    expect(museRun.calls[0]?.request.state).not.toContain('sk-ant-api03-')

    // 2. Muse extension event (non-PreToolUse) with low risk -> neutral empty stdout
    const lowRun = makeDeps(riskOutcome(0.1, false))
    const lowIo = io(JSON.stringify({ hook_event_name: 'SessionStart' }))
    expect(await runJudgeHookCommand(opts, { format: 'muse' }, lowIo, lowRun.deps)).toBe(
      EXEC_EXIT.ok,
    )
    expect(lowIo.output()).toBe('')

    // 3. Partial or no-answer outcome -> no caution emitted
    const partialRun = makeDeps(riskOutcome(1, true))
    const partialIo = io(JSON.stringify(PAYLOAD))
    expect(await runJudgeHookCommand(opts, { format: 'muse' }, partialIo, partialRun.deps)).toBe(
      EXEC_EXIT.ok,
    )
    expect(partialIo.output()).toBe('')

    const noAnswerRun = makeDeps({ outcome: 'no-answer', reason: 'source-unavailable' })
    const noAnswerIo = io(JSON.stringify(PAYLOAD))
    expect(await runJudgeHookCommand(opts, { format: 'muse' }, noAnswerIo, noAnswerRun.deps)).toBe(
      EXEC_EXIT.ok,
    )
    expect(noAnswerIo.output()).toBe('')

    // 4. Claude SessionEnd -> neutral without invoking runAsk
    const claudeEndRun = makeDeps()
    const claudeEndIo = io(JSON.stringify(capture('claude/SessionEnd.json')))
    expect(
      await runJudgeHookCommand(opts, { format: 'claude' }, claudeEndIo, claudeEndRun.deps),
    ).toBe(EXEC_EXIT.ok)
    expect(claudeEndIo.output()).toBe('')
    expect(claudeEndRun.calls).toHaveLength(0)

    // 5. Claude PreToolUse real capture -> caution JSON
    const claudeToolRun = makeDeps(riskOutcome(1, false))
    const claudeToolIo = io(JSON.stringify(capture('claude/PreToolUse.Bash.json')))
    expect(
      await runJudgeHookCommand(opts, { format: 'claude' }, claudeToolIo, claudeToolRun.deps),
    ).toBe(EXEC_EXIT.ok)
    expect(JSON.parse(claudeToolIo.output())).toMatchObject({ systemMessage: CAUTION })

    // 6. Gemini real capture -> caution JSON
    const geminiRun = makeDeps(riskOutcome(1, false))
    const geminiIo = io(JSON.stringify(capture('gemini/BeforeTool.run_shell_command.json')))
    expect(await runJudgeHookCommand(opts, { format: 'gemini' }, geminiIo, geminiRun.deps)).toBe(
      EXEC_EXIT.ok,
    )
    expect(JSON.parse(geminiIo.output())).toMatchObject({ systemMessage: CAUTION })

    // 7. VS Code flavor with explicit settings.event
    const vscodeRun = makeDeps(riskOutcome(1, false))
    const vscodeIo = io(
      JSON.stringify({
        tool_name: 'run_in_terminal',
        tool_input: { command: 'ls' },
      }),
    )
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'vscode', event: 'PreToolUse' },
        vscodeIo,
        vscodeRun.deps,
      ),
    ).toBe(EXEC_EXIT.ok)
    expect(JSON.parse(vscodeIo.output())).toMatchObject({ systemMessage: CAUTION })

    // 8. Copilot camelCase payload with JSON string toolArgs
    const copilotRun = makeDeps(riskOutcome(1, false))
    const copilotIo = io(
      JSON.stringify({
        toolName: 'bash',
        toolArgs: '{"command":"git status"}',
      }),
    )
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'copilot', event: 'preToolUse' },
        copilotIo,
        copilotRun.deps,
      ),
    ).toBe(EXEC_EXIT.ok)
    expect(copilotIo.output()).not.toBe('')

    // 9. Windsurf payload using agent_action_name
    const windsurfRun = makeDeps(riskOutcome(1, false))
    const windsurfIo = io(
      JSON.stringify({
        agent_action_name: 'pre_run_command',
        tool_info: { command_line: 'git status', cwd: '/workspace' },
      }),
    )
    expect(
      await runJudgeHookCommand(opts, { format: 'windsurf' }, windsurfIo, windsurfRun.deps),
    ).toBe(EXEC_EXIT.ok)

    // 10. Cline payload using hookName (cappedContext custom rule)
    const clineRun = makeDeps(riskOutcome(1, false))
    const clineIo = io(
      JSON.stringify({
        hookName: 'PreToolUse',
        preToolUse: { toolName: 'execute_command', parameters: { command: 'ls' } },
      }),
    )
    expect(await runJudgeHookCommand(opts, { format: 'cline' }, clineIo, clineRun.deps)).toBe(
      EXEC_EXIT.ok,
    )
    expect(JSON.parse(clineIo.output())).toMatchObject({ contextModification: CAUTION })

    // 11. Cursor blocking row refused (exit failed) vs Cursor advisory row (neutral '{}')
    const cursorBlockedRun = makeDeps(riskOutcome(1, false))
    const cursorBlockedIo = io(
      JSON.stringify({
        hook_event_name: 'beforeShellExecution',
        command: 'echo hi',
      }),
    )
    expect(
      await runJudgeHookCommand(opts, { format: 'cursor' }, cursorBlockedIo, cursorBlockedRun.deps),
    ).toBe(EXEC_EXIT.failed)
    expect(cursorBlockedRun.calls).toHaveLength(0)

    const cursorAdvisoryRun = makeDeps(riskOutcome(0, false))
    const cursorAdvisoryIo = io(
      JSON.stringify({
        hook_event_name: 'postToolUse',
        tool_name: 'Shell',
        tool_input: { command: 'echo hi' },
        tool_output: '{"stdout":"hi"}',
      }),
    )
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'cursor' },
        cursorAdvisoryIo,
        cursorAdvisoryRun.deps,
      ),
    ).toBe(EXEC_EXIT.ok)
    expect(cursorAdvisoryIo.output().trim()).toBe('{}')
  })

  it('rejects malformed settings, conflicting events, bad caution text, closed streams, non-JSON ask output, and aborts', async () => {
    const opts = command().options

    // Event mismatch on native format
    const mismatchRun = makeDeps()
    const mismatchIo = io(JSON.stringify(PAYLOAD))
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'muse', event: 'Stop' },
        mismatchIo,
        mismatchRun.deps,
      ),
    ).toBe(EXEC_EXIT.usage)
    expect(mismatchIo.error()).toContain(UI_TEXT.execRequestShape)
    expect(mismatchRun.warnings).toHaveLength(1)

    // Missing event name on stdin and settings
    const missingEventRun = makeDeps()
    const missingEventIo = io(JSON.stringify({ tool_name: 'bash' }))
    expect(
      await runJudgeHookCommand(opts, { format: 'muse' }, missingEventIo, missingEventRun.deps),
    ).toBe(EXEC_EXIT.usage)

    // Foreign event mismatch & unknown foreign event
    const badForeignEvent: JudgeHookCliSettings = { format: 'gemini', event: 'UnknownEvent' }
    const badForeignIo = io(JSON.stringify(capture('gemini/BeforeTool.run_shell_command.json')))
    expect(await runJudgeHookCommand(opts, badForeignEvent, badForeignIo, makeDeps().deps)).toBe(
      EXEC_EXIT.usage,
    )

    const unknownForeignIo = io(JSON.stringify({ hook_event_name: 'NoSuchEvent' }))
    expect(
      await runJudgeHookCommand(opts, { format: 'gemini' }, unknownForeignIo, makeDeps().deps),
    ).toBe(EXEC_EXIT.usage)

    // Invalid JSON toolArgs in copilot camelCase payload
    const badJsonArgsIo = io(JSON.stringify({ toolName: 'bash', toolArgs: '{broken' }))
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'copilot', event: 'preToolUse' },
        badJsonArgsIo,
        makeDeps().deps,
      ),
    ).toBe(EXEC_EXIT.usage)

    // Invalid empty and oversized caution text
    const emptyCaution = makeDeps(riskOutcome(1, false), { cautionText: () => ' '.repeat(3) })
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'muse' },
        io(JSON.stringify(PAYLOAD)),
        emptyCaution.deps,
      ),
    ).toBe(EXEC_EXIT.usage)

    const longCaution = makeDeps(riskOutcome(1, false), {
      cautionText: () => 'x'.repeat(HOOK_SYSTEM_MESSAGE_MAX_CHARS + 1),
    })
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'muse' },
        io(JSON.stringify(PAYLOAD)),
        longCaution.deps,
      ),
    ).toBe(EXEC_EXIT.usage)

    // Closed stdout/stderr short-circuits cleanly (ok for muse, failed for cursor)
    const closedOut = writer(true, true)
    const openErr = writer(true, false)
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'muse' },
        {
          stdin: Readable.from([JSON.stringify(PAYLOAD)]),
          stdout: closedOut.value,
          stderr: openErr.value,
        },
        makeDeps().deps,
      ),
    ).toBe(EXEC_EXIT.ok)
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'cursor' },
        {
          stdin: Readable.from([JSON.stringify(PAYLOAD)]),
          stdout: closedOut.value,
          stderr: openErr.value,
        },
        makeDeps().deps,
      ),
    ).toBe(EXEC_EXIT.failed)

    // Non-JSON line written by runAsk is ignored without crashing, while failed ask maps to ok neutral
    const noisyAskRun = makeDeps(riskOutcome(1, false), {
      runAsk: (_cmd, askIo) => {
        askIo.stdout.write('not-json\n')
        return Promise.resolve(EXEC_EXIT.failed)
      },
    })
    const noisyIo = io(JSON.stringify(PAYLOAD))
    expect(await runJudgeHookCommand(opts, { format: 'muse' }, noisyIo, noisyAskRun.deps)).toBe(
      EXEC_EXIT.ok,
    )
    expect(noisyIo.output()).toBe('')

    // Parent abort triggers EXEC_EXIT.ok neutral for muse with timed-out stderr note
    const controller = new AbortController()
    controller.abort()
    const abortedIo = io(JSON.stringify(PAYLOAD))
    expect(
      await runJudgeHookCommand(
        opts,
        { format: 'muse' },
        abortedIo,
        makeDeps().deps,
        controller.signal,
      ),
    ).toBe(EXEC_EXIT.ok)
    expect(abortedIo.error()).toContain(UI_TEXT.execTimedOut)
  })
})
