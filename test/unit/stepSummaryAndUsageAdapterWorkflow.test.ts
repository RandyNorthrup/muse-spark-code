import { describe, expect, it } from 'vitest'
import {
  isFinishedStep,
  stepSummary,
  stepSummaryText,
  type StepEntry,
} from '../../src/webview/stepSummary'
import { lazyUsageAdapter, type UsageAccess } from '../../src/runtime/usage/usageAdapter'
import {
  MODEL_API_TOOLS,
  MODEL_API_WEB_SEARCH_TOOL,
  TOOL_STATUS_IN_PROGRESS,
  TOOL_STATUS_INTERRUPTED,
  UI_TEXT,
} from '../../src/shared/constants'
import { EN } from '../../src/shared/l10n/en'

function toolStep(
  tool: string,
  args: string,
  overrides?: Partial<Extract<StepEntry, { kind: 'tool' }>>,
): Extract<StepEntry, { kind: 'tool' }> {
  return {
    id: `step-${tool}-${args}`,
    kind: 'tool',
    tool,
    args,
    status: 'completed',
    output: '',
    isBackground: false,
    ...overrides,
  }
}

function makeDummyAccess(): UsageAccess {
  return {
    connect: () => ({
      receive: () => Promise.resolve(),
      dispose: () => {
        // Sink.
      },
    }),
    read: () => Promise.reject(new Error('unused')),
    usageText: () => 'summary',
    export: () => Promise.resolve(''),
  }
}

describe('stepSummary and usageAdapter real-code workflows', () => {
  it('summarizes distinct file/search/fetch targets, multi-file patches, failures, and thoughts in first-seen order', () => {
    const reasoningLive: StepEntry = {
      id: 'r1',
      kind: 'reasoning',
      parts: ['thinking...'],
      isStreaming: true,
      startedAt: 1000,
    }
    const reasoningDone: StepEntry = {
      id: 'r2',
      kind: 'reasoning',
      parts: ['done'],
      isStreaming: false,
      startedAt: 1000,
    }
    expect(isFinishedStep(reasoningLive)).toBe(false)
    expect(isFinishedStep(reasoningDone)).toBe(true)
    expect(
      isFinishedStep(toolStep(MODEL_API_TOOLS.readFile, '{}', { status: TOOL_STATUS_IN_PROGRESS })),
    ).toBe(false)
    expect(isFinishedStep(toolStep(MODEL_API_TOOLS.readFile, '{}'))).toBe(true)

    // Reasoning-only list formats as thoughtDone.
    expect(stepSummaryText(stepSummary([reasoningDone]))).toBe(UI_TEXT.thoughtDone)

    // Mixed tools covering every StepPartKind, deduped paths, multi-file patchSummary, malformed search args,
    // interrupted (not failed), and failed counts.
    const steps: readonly StepEntry[] = [
      reasoningDone,
      toolStep(MODEL_API_TOOLS.editFile, JSON.stringify({ path: 'src/a.ts' })),
      toolStep(MODEL_API_TOOLS.editFile, JSON.stringify({ path: 'src/a.ts' })), // duplicate path deduped
      toolStep(MODEL_API_TOOLS.editFile, '{}', {
        patchSummary: { files: 3, added: 10, removed: 2 },
      }),
      toolStep(MODEL_API_TOOLS.readFile, JSON.stringify({ path: 'src/b.ts' })),
      toolStep(MODEL_API_TOOLS.readFile, '{}'),
      toolStep(MODEL_API_TOOLS.search, JSON.stringify({ paths: ['src', 'test'], path: 'docs' })),
      toolStep(MODEL_API_TOOLS.listFiles, '{bad-json'),
      toolStep(MODEL_API_TOOLS.search, JSON.stringify({ pattern: 'foo' })),
      toolStep(MODEL_API_TOOLS.bash, JSON.stringify({ command: 'npm test' }), {
        status: TOOL_STATUS_INTERRUPTED,
      }),
      toolStep(MODEL_API_TOOLS.webFetch, JSON.stringify({ url: 'https://example.com' })),
      toolStep(MODEL_API_WEB_SEARCH_TOOL, JSON.stringify({ query: 'muse spark' })),
      toolStep('custom_mcp_tool', '{}', { status: 'failed' }),
    ]

    const summary = stepSummary(steps)
    expect(summary.failed).toBe(1)
    expect(summary.parts).toEqual([
      { kind: 'edited', count: 4 },
      { kind: 'read', count: 2 },
      { kind: 'searched', count: 4 },
      { kind: 'ran', count: 1 },
      { kind: 'fetched', count: 1 },
      { kind: 'searchedWeb', count: 1 },
      { kind: 'used', count: 1 },
    ])
    const text = stepSummaryText(summary)
    expect(text.length).toBeGreaterThan(0)
    expect(text[0]).toBe(text[0]?.toUpperCase())
  })

  it('loads usage service and companion bundles lazily, reuses live companion URLs, resets on close, and cleans up failures', async () => {
    const log = {
      trace: () => {
        // Sink.
      },
      info: () => {
        // Sink.
      },
      warn: () => {
        // Sink.
      },
      error: () => {
        // Sink.
      },
    }

    let accessCreations = 0
    let companionStarts = 0
    let companionCloses = 0
    const tokenHexA = 'a'.repeat(64)
    const tokenHexB = 'b'.repeat(64)
    let launchUrlValue = `http://127.0.0.1:43210/#k=${tokenHexA}`
    let shouldFailStart = false

    const adapter = lazyUsageAdapter({
      dataFolder: '/tmp/data',
      packageRoot: '/tmp/pkg',
      host: 'vscode',
      locale: 'en',
      uiText: EN,
      log,
      loadBundle: (file) => {
        if (file.endsWith('usageService.js')) {
          return {
            createUsageAccess: () => {
              accessCreations += 1
              return makeDummyAccess()
            },
            runUsageCommand: () => Promise.resolve({ exitCode: 0 }),
          }
        }
        return {
          openUsageCompanion: () => {
            companionStarts += 1
            if (shouldFailStart) return Promise.reject(new Error('port busy'))
            const closedGate = Promise.withResolvers<undefined>()
            return Promise.resolve({
              url: 'http://127.0.0.1:43210/',
              launchUrl: () => launchUrlValue,
              close: () => {
                companionCloses += 1
                closedGate.resolve(undefined)
                return Promise.resolve()
              },
              closed: (async () => {
                await closedGate.promise
              })(),
            })
          },
        }
      },
    })

    // access() caches the singleton UsageAccess; runCommand delegates cleanly.
    const a1 = adapter.access()
    const a2 = adapter.access()
    expect(a1).toBe(a2)
    expect(accessCreations).toBe(1)

    // openPage starts once and reuses the live companion URL.
    const url1 = await adapter.openPage()
    const url2 = await adapter.openPage()
    expect(url1).toBe(launchUrlValue)
    expect(url2).toBe(launchUrlValue)
    expect(companionStarts).toBe(1)

    // dispose closes the live companion and clears cache.
    await adapter.dispose()
    expect(companionCloses).toBe(1)
    await adapter.dispose() // idempotent when closed
    expect(companionCloses).toBe(1)

    // Invalid launch URL closes the started companion quietly and rejects.
    launchUrlValue = 'https://evil.example.com/usage'
    await expect(adapter.openPage()).rejects.toThrow()
    expect(companionStarts).toBe(2)
    expect(companionCloses).toBe(2)

    // Start error resets cached page promise so a later openPage retries cleanly.
    shouldFailStart = true
    await expect(adapter.openPage()).rejects.toThrow('port busy')
    shouldFailStart = false
    launchUrlValue = `http://127.0.0.1:43210/#k=${tokenHexB}`
    expect(await adapter.openPage()).toBe(launchUrlValue)
    await adapter.dispose()

    // Corrupt bundle shape fails honestly.
    const badAdapter = lazyUsageAdapter({
      dataFolder: '/tmp/data',
      packageRoot: '/tmp/pkg',
      host: 'vscode',
      locale: 'en',
      uiText: EN,
      log,
      loadBundle: () => ({ broken: true }),
    })
    expect(() => badAdapter.access()).toThrow(UI_TEXT.actionFailed)
  })
})
