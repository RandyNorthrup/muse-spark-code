import { readFile as fsReadFile, realpath, writeFile as fsWriteFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  classifiedToolNames,
  classifyTool,
  editSinglesOf,
  executeTool,
  parseQuestions,
  parseShellDirectoryReport,
  readFileCharacterBudget,
  shapeOf,
  shellDirectoryTrailer,
  shellOutcome,
  shellText,
  shellToolFor,
  toolDefinitions,
  type ToolContext,
} from '../../src/core/backends/modelapi/tools'
import { MODEL_API_TOOLS } from '../../src/shared/constants'
import { headlessToolIo } from './helpers/headlessToolIo'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

describe('Model API tools pure helpers and real-disk executeTool workflows', () => {
  it('classifies tools, builds definitions, computes read budgets, parses shapes/questions, and formats shell reports', () => {
    expect(classifyTool(MODEL_API_TOOLS.readFile)).toBe('read')
    expect(classifyTool(MODEL_API_TOOLS.editFile)).toBe('edit')
    expect(classifyTool(MODEL_API_TOOLS.bash)).toBe('shell')
    expect(classifyTool('nonexistent_tool')).toBeUndefined()
    expect(classifiedToolNames()).toContain(MODEL_API_TOOLS.readFile)

    expect(shellToolFor('win32').name).toBe(MODEL_API_TOOLS.powershell)
    expect(shellToolFor('linux').name).toBe(MODEL_API_TOOLS.bash)

    const defs = toolDefinitions('linux')
    const names = defs.map((d) => d.name)
    expect(names).toContain(MODEL_API_TOOLS.readFile)
    expect(names).toContain(MODEL_API_TOOLS.writeFile)
    expect(names).toContain(MODEL_API_TOOLS.bash)
    expect(names).toContain(MODEL_API_TOOLS.askUser)
    expect(names).toContain(MODEL_API_TOOLS.todoWrite)

    expect(readFileCharacterBudget(undefined)).toBeGreaterThan(0)
    expect(readFileCharacterBudget(200_000)).toBeGreaterThanOrEqual(readFileCharacterBudget(16_000))

    expect(shapeOf('\u{FEFF}hello\r\nworld\r\n')).toEqual({
      hasBom: true,
      isCrlf: true,
      hasTrailingBreak: true,
    })
    expect(shapeOf('plain\nline')).toEqual({
      hasBom: false,
      isCrlf: false,
      hasTrailingBreak: false,
    })

    const singles = editSinglesOf({
      path: 'a.ts',
      find: 'a',
      replace: 'b',
    })
    expect('singles' in singles).toBe(true)

    const trailer = shellDirectoryTrailer('linux', '/tmp/side-file', 7)
    expect(trailer).toContain('/tmp/side-file')
    expect(shellDirectoryTrailer('win32', String.raw`C:\tmp\side`, 7)).toContain('WriteAllText')
    expect(parseShellDirectoryReport('7\n/tmp/work\n', 7)).toBe('/tmp/work')
    expect(parseShellDirectoryReport('8\n/tmp/work\n', 7)).toBeUndefined()
    expect(parseShellDirectoryReport(undefined, 7)).toBeUndefined()

    const text = shellText({
      exitCode: 1,
      stdout: 'out',
      stderr: 'err',
      isTimedOut: false,
      isCancelled: false,
    })
    expect(text).toContain('out')
    expect(text).toContain('err')
    const outcome = shellOutcome(
      {
        exitCode: 0,
        stdout: 'ok',
        stderr: '',
        isTimedOut: false,
        isCancelled: false,
      },
      undefined,
    )
    expect(outcome.failureReason).toBeUndefined()

    expect(parseQuestions('{bad')).toBe('arguments are not valid JSON')
    const validQuestions = parseQuestions(
      JSON.stringify({
        questions: [
          {
            id: 'q1',
            header: 'Confirm',
            question: 'Ready?',
            selection: { mode: 'single' },
            options: [{ label: 'Yes', description: 'Go' }],
          },
        ],
      }),
    )
    expect(Array.isArray(validQuestions)).toBe(true)
  })

  it('executes write_file, read_file, edit_file, and shell tools against real temporary workspace files', async () => {
    const wsRoot = await realpath(await roots.fresh('muse-tools-ws-'))
    const io = headlessToolIo(wsRoot)
    const seen = new Map<string, string>()
    const provisionalSeen = new Map<string, string>()
    const context: ToolContext = {
      workspaceRoot: wsRoot,
      platform: process.platform,
      io,
      seen,
      provisionalSeen,
      signal: new AbortController().signal,
    }

    // Invalid JSON and unknown tool return explicit failure outcomes
    const badJson = await executeTool(MODEL_API_TOOLS.readFile, '{broken', context)
    expect(badJson.failureReason).toBeDefined()
    const unknown = await executeTool('does_not_exist', '{}', context)
    expect(unknown.failureReason).toBeDefined()

    // write_file creates a real file in the workspace
    const written = await executeTool(
      MODEL_API_TOOLS.writeFile,
      JSON.stringify({ path: 'notes.txt', content: 'line one\nline two\nline three\n' }),
      context,
    )
    expect(written.failureReason).toBeUndefined()
    const diskAfterWrite = await fsReadFile(path.join(wsRoot, 'notes.txt'), 'utf8')
    expect(diskAfterWrite).toBe('line one\nline two\nline three\n')

    // read_file reads line range from real file and refuses workspace escape
    const readRange = await executeTool(
      MODEL_API_TOOLS.readFile,
      JSON.stringify({ path: 'notes.txt', offset: 2, limit: 2 }),
      context,
    )
    expect(readRange.failureReason).toBeUndefined()
    expect(readRange.output).toContain('line two')

    const escaped = await executeTool(
      MODEL_API_TOOLS.readFile,
      JSON.stringify({ path: '../outside.txt' }),
      context,
    )
    expect(escaped.failureReason).toBeDefined()

    // edit_file updates exact match and rejects non-matching snippet
    const edited = await executeTool(
      MODEL_API_TOOLS.editFile,
      JSON.stringify({ path: 'notes.txt', find: 'line two', replace: 'line TWO' }),
      context,
    )
    expect(edited.failureReason).toBeUndefined()
    const afterEdit = await fsReadFile(path.join(wsRoot, 'notes.txt'), 'utf8')
    expect(afterEdit).toContain('line TWO')

    const missedEdit = await executeTool(
      MODEL_API_TOOLS.editFile,
      JSON.stringify({ path: 'notes.txt', find: 'not-present', replace: 'x' }),
      context,
    )
    expect(missedEdit.failureReason).toBeDefined()

    // Wrong-platform shell tool name returns unknown tool
    const wrongShell =
      process.platform === 'win32' ? MODEL_API_TOOLS.bash : MODEL_API_TOOLS.powershell
    const wrongShellRes = await executeTool(
      wrongShell,
      JSON.stringify({ command: 'echo hi' }),
      context,
    )
    expect(wrongShellRes.failureReason).toBeDefined()

    // Seed another file and run native shell command printing real output
    await fsWriteFile(path.join(wsRoot, 'marker.txt'), 'ready', 'utf8')
    const rightShell = shellToolFor(process.platform).name
    const shellRes = await executeTool(
      rightShell,
      JSON.stringify({ command: `"${process.execPath}" -e "console.log('tool-shell-ok')"` }),
      context,
    )
    expect(shellRes.failureReason).toBeUndefined()
    expect(shellRes.output).toContain('tool-shell-ok')
  })
})
