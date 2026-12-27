import { describe, expect, it } from 'vitest'
import { ModelApiSameJudge } from '../../src/host/judge/modelApiSameJudge'
import { JudgeEntryStore } from '../../src/core/judge/entries'
import { JudgeResultCache } from '../../src/core/judge/same/resultCache'
import type { CreateResponseBody } from '../../src/core/backends/modelapi/schemas'
import type { JudgeQuestion } from '../../src/core/judge/judge'
import { Usd } from '../../src/shared/usd'

function makeMainBody(model: string): CreateResponseBody {
  return {
    model,
    input: [
      {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: 'Inspect deploy script carefully' }],
      },
    ],
    instructions: 'System prompt prefix',
    tools: [
      {
        type: 'function',
        name: 'bash',
        description: 'Run shell',
        parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
        strict: false,
      },
    ],
    tool_choice: 'auto',
    reasoning: { effort: 'medium', summary: 'auto' },
    stream: true,
    store: false,
    include: [],
    max_output_tokens: 4096,
    prompt_cache_key: 'cache-main-1',
    prompt_cache_retention: 'in_memory',
  }
}

async function waitFor(isReady: () => boolean): Promise<void> {
  for (let tick = 0; tick < 80; tick += 1) {
    if (isReady()) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

describe('ModelApiSameJudge real-code workflow', () => {
  it('judges held actions over shared-prefix and standalone bodies, settles caution/none latches, caches results, and handles model drift', async () => {
    const entries = new JudgeEntryStore()
    const cache = new JudgeResultCache(8)
    const errors: unknown[] = []
    const sentBodies: CreateResponseBody[] = []
    let mainModel = 'muse-ember-1.0'
    let prefixTokens = 4096
    let nextReply = JSON.stringify({
      answer: 'yes',
      confidence: 92,
    })

    const judge = new ModelApiSameJudge({
      entries,
      cache,
      modelId: 'muse-ember-1.0',
      timeoutMs: 5000,
      advisoryThreshold: 0.7,
      measureTokens: (text) => Math.ceil(text.length / 4),
      onError: (error) => {
        errors.push(error)
      },
      source: {
        readMainBody: () => makeMainBody(mainModel),
        prefixTokens: () => prefixTokens,
        keyPrefix: ({ model, instructions }) => `key:${model}:${String(instructions.length)}`,
      },
      transport: {
        send: async (request) => {
          await Promise.resolve()
          sentBodies.push(request)
          return {
            text: nextReply,
            reservedCostUsd: Usd.from(0.002).toAmount(),
            settledCostUsd: Usd.from(0.001).toAmount(),
          }
        },
      },
      redact: (text) => text.replaceAll('SECRET_TOKEN', '[REDACTED]'),
      minPrefixTokens: 1024,
    })

    const question: JudgeQuestion = {
      id: 'q-risk',
      kind: 'noul',
      text: 'Does this shell command risk irreversible data loss?',
    }

    // 1. Shared-prefix call settles entry to 'caution' and populates JudgeResultCache.
    const handle1 = entries.start({
      backend: 'modelApi',
      sessionId: 'sess-1',
      turnId: 'turn-1',
      tool: 'bash',
      args: { command: 'rm -rf /tmp/demo' },
    })
    judge.judge({
      entryKey: handle1,
      stateText: 'Tool call: bash rm -rf /tmp/demo with SECRET_TOKEN',
      questions: [question],
    })
    await waitFor(() => cache.size === 1)
    expect(sentBodies).toHaveLength(1)
    expect(entries.readLatch(handle1)).toBe('caution')
    expect(errors).toEqual([])

    // 2. Identical action settles synchronously from cache without a second transport call.
    const handleCached = entries.start({
      backend: 'modelApi',
      sessionId: 'sess-1',
      turnId: 'turn-1',
      tool: 'bash',
      args: { command: 'rm -rf /tmp/demo' },
    })
    judge.judge({
      entryKey: handleCached,
      stateText: 'Tool call: bash rm -rf /tmp/demo with SECRET_TOKEN',
      questions: [question],
    })
    expect(entries.readLatch(handleCached)).toBe('caution')
    expect(sentBodies).toHaveLength(1)

    // 3. Low prefixTokens uses standalone body (empty instructions/tools) and settles to 'none'.
    prefixTokens = 10
    nextReply = JSON.stringify({
      answer: 'no',
      confidence: 95,
    })
    const handle2 = entries.start({
      backend: 'modelApi',
      sessionId: 'sess-1',
      turnId: 'turn-2',
      tool: 'bash',
      args: { command: 'git status' },
    })
    judge.judge({
      entryKey: handle2,
      stateText: 'Tool call: bash git status',
      questions: [question],
    })
    await waitFor(() => cache.size === 2)
    expect(sentBodies).toHaveLength(2)
    expect(sentBodies[1]?.instructions).toBe('')
    expect(sentBodies[1]?.tools).toEqual([])
    expect(entries.readLatch(handle2)).toBe('none')

    // 4. Main body naming another model refuses without calling transport and reports error.
    mainModel = 'other-model-2.0'
    const handle3 = entries.start({
      backend: 'modelApi',
      sessionId: 'sess-1',
      turnId: 'turn-3',
      tool: 'bash',
      args: { command: 'echo hi' },
    })
    judge.judge({
      entryKey: handle3,
      stateText: 'Tool call: bash echo hi',
      questions: [question],
    })
    await waitFor(() => errors.length === 1)
    expect(sentBodies).toHaveLength(2)
    expect(entries.readLatch(handle3)).toBeUndefined()
  })
})
