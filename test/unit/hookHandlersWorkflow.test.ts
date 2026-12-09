import { describe, expect, it } from 'vitest'
import { parseHookAnswer } from '../../src/core/backends/modelapi/hooks'
import {
  hookHttpHeaders,
  isHttpHostAllowed,
  isLoopbackLiteral,
  runHttpHandler,
  runMcpToolHandler,
  runModelHandler,
  runTypedHandler,
  type HookAnswerParser,
  type HookHandlerPolicy,
  type HookModelPolicy,
  type TypedHandlerConfig,
} from '../../src/core/backends/modelapi/hookHandlers'
import {
  DEFAULT_MODEL_ID,
  HOOK_STDIN_MAX_BYTES,
  UI_TEXT,
  WEB_FETCH_USER_AGENT,
} from '../../src/shared/constants'

const noopSignal = new AbortController().signal

const parseAnswer: HookAnswerParser = (event, exitCode, stdout, stderr) =>
  parseHookAnswer(event === 'PreToolUse' ? 'PreToolUse' : 'PostToolUse', exitCode, stdout, stderr)

const okPost = () =>
  Promise.resolve({
    status: 200,
    headers: {},
    bodyText: JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'ask',
        permissionDecisionReason: 'Require confirmation',
      },
    }),
  })

const okTurn = () =>
  Promise.resolve({
    text: '{"decision":"block","reason":"Blocked by policy"}',
    usage: { inputTokens: 40, outputTokens: 12, cachedTokens: 0 },
  })

describe('hookHandlers HTTP, MCP tool, and paid model handler enforcement', () => {
  it('validates fixed HTTP headers, loopback literals, and host allowlist rules', () => {
    expect(hookHttpHeaders()).toEqual({
      'content-type': 'application/json',
      accept: 'application/json',
      'user-agent': WEB_FETCH_USER_AGENT,
    })

    expect(isLoopbackLiteral('127.0.0.1')).toBe(true)
    expect(isLoopbackLiteral('127.5.6.7')).toBe(true)
    expect(isLoopbackLiteral('[::1]')).toBe(true)
    expect(isLoopbackLiteral('10.0.0.1')).toBe(false)
    expect(isLoopbackLiteral('example.com')).toBe(false)

    // Empty allowlist denies everything
    expect(isHttpHostAllowed('hooks.example.com', [])).toBe(false)
    // Exact host and trailing-dot normalization
    expect(isHttpHostAllowed('Hooks.Example.COM.', ['hooks.example.com'])).toBe(true)
    // Wildcard matches subdomains only, never bare domain or IP literals
    expect(isHttpHostAllowed('api.example.com', ['*.example.com'])).toBe(true)
    expect(isHttpHostAllowed('example.com', ['*.example.com'])).toBe(false)
    expect(isHttpHostAllowed('192.168.1.1', ['192.168.1.1'])).toBe(false)
    // Loopback IP literals require an explicit exact entry
    expect(isHttpHostAllowed('127.0.0.1', ['127.0.0.1'])).toBe(true)
    expect(isHttpHostAllowed('127.0.0.1', ['*'])).toBe(false)
  })

  it('enforces all HTTP handler security guards and parses valid 200 answers via parseHookAnswer', async () => {
    const warnings: string[] = []
    const warn = (message: string) => {
      warnings.push(message)
    }
    const baseConfig: TypedHandlerConfig = {
      type: 'http',
      event: 'PreToolUse',
      source: 'user',
      httpUrl: 'https://hooks.example.com/check',
    }
    const policy: HookHandlerPolicy = {
      httpAllowlist: () => ['hooks.example.com'],
      isNetworkAllowed: () => true,
    }

    // Project scope refused
    const projectRes = await runHttpHandler(
      { ...baseConfig, source: 'project' },
      '{}',
      { httpPost: okPost },
      policy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(projectRes).toEqual({ status: 'failed', reason: UI_TEXT.hookHttpProjectRefused })

    // Invalid URL & non-HTTPS / embedded credentials refused
    const badUrl = await runHttpHandler(
      { ...baseConfig, httpUrl: 'not a url' },
      '{}',
      { httpPost: okPost },
      policy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(badUrl.status).toBe('failed')
    const plainUrl = new URL('https://hooks.example.com/check')
    plainUrl.protocol = 'http:'
    const plainHttp = await runHttpHandler(
      { ...baseConfig, httpUrl: plainUrl.href },
      '{}',
      { httpPost: okPost },
      policy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(plainHttp).toEqual({ status: 'failed', reason: UI_TEXT.hookHttpSchemeRefused })
    const credsUrl = await runHttpHandler(
      { ...baseConfig, httpUrl: 'https://user:pass@hooks.example.com/check' },
      '{}',
      { httpPost: okPost },
      policy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(credsUrl).toEqual({ status: 'failed', reason: UI_TEXT.hookHttpSchemeRefused })

    // Network posture off, non-allowlisted host, oversize payload, missing runner
    const offline = await runHttpHandler(
      baseConfig,
      '{}',
      { httpPost: okPost },
      { ...policy, isNetworkAllowed: () => false },
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(offline).toEqual({ status: 'failed', reason: UI_TEXT.hookHttpNetworkRefused })
    const unlisted = await runHttpHandler(
      baseConfig,
      '{}',
      { httpPost: okPost },
      { ...policy, httpAllowlist: () => ['other.example.com'] },
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(unlisted.status).toBe('failed')
    expect(unlisted.reason).toContain('hooks.example.com')

    const tooBig = await runHttpHandler(
      baseConfig,
      'x'.repeat(HOOK_STDIN_MAX_BYTES + 1),
      { httpPost: okPost },
      policy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(tooBig.status).toBe('failed')

    // Redirects and non-2xx statuses refused; network failure handled cleanly
    const redirectRes = await runHttpHandler(
      baseConfig,
      '{}',
      {
        httpPost: () =>
          Promise.resolve({
            status: 302,
            headers: { location: 'https://evil.example.org/steal' },
            bodyText: '',
          }),
      },
      policy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(redirectRes.status).toBe('failed')
    expect(redirectRes.reason).toContain('evil.example.org')

    const errorStatus = await runHttpHandler(
      baseConfig,
      '{}',
      { httpPost: () => Promise.resolve({ status: 500, headers: {}, bodyText: '' }) },
      policy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(errorStatus).toEqual({ status: 'failed', reason: 'http hook answered 500' })

    const postThrow = await runHttpHandler(
      baseConfig,
      '{}',
      { httpPost: () => Promise.reject(new Error('socket closed')) },
      policy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(postThrow).toEqual({ status: 'failed', reason: 'http hook request failed' })

    // Happy path parses answer via real parseHookAnswer
    const ok = await runHttpHandler(
      baseConfig,
      '{"tool":"read_file"}',
      { httpPost: okPost },
      policy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(ok.status).toBe('completed')
    expect(ok.permissionDecision).toBe('ask')
    expect(warnings.length).toBeGreaterThan(0)
  })

  it('enforces MCP tool, paid model gates, usage recording, and runTypedHandler dispatch', async () => {
    const warnings: string[] = []
    const warn = (message: string) => {
      warnings.push(message)
    }

    // Absent handlers skip with undefined
    expect(
      await runTypedHandler(
        { type: 'http', event: 'PreToolUse', source: 'user' },
        '{}',
        undefined,
        noopSignal,
        warn,
        parseAnswer,
      ),
    ).toBeUndefined()

    // MCP tool: missing names, missing tool, denied, error, and ok
    const mcpBase: TypedHandlerConfig = {
      type: 'mcp_tool',
      event: 'PreToolUse',
      source: 'user',
      mcpServer: 'guard',
      mcpTool: 'check',
    }
    const mcpEmptyTool = await runMcpToolHandler(
      { ...mcpBase, mcpTool: '' },
      '{}',
      () => Promise.resolve({ kind: 'missing' }),
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(mcpEmptyTool.status).toBe('failed')
    const mcpMissing = await runMcpToolHandler(
      mcpBase,
      '{}',
      () => Promise.resolve({ kind: 'missing' }),
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(mcpMissing.reason).toContain('guard/check')
    const mcpDenied = await runMcpToolHandler(
      mcpBase,
      '{}',
      () => Promise.resolve({ kind: 'denied' }),
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(mcpDenied.status).toBe('failed')
    const mcpOk = await runMcpToolHandler(
      mcpBase,
      '{}',
      () => Promise.resolve({ kind: 'called', text: '{}', isError: false }),
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(mcpOk.status).toBe('completed')

    // Model handler: paid off, unpriced model, missing prompt, reserved slot, denied, success + usage
    const modelBase: TypedHandlerConfig = {
      type: 'prompt',
      event: 'PreToolUse',
      source: 'user',
      modelPrompt: 'Audit the tool call.',
    }
    let runsCount = 0
    const recordedUsage: unknown[] = []
    const baseModelPolicy: HookModelPolicy = {
      isHookModelsOn: () => true,
      allowsHookModelUse: () => Promise.resolve(true),
      noteHookModelRun: () => {
        runsCount += 1
      },
      noteHookModelUsage: (modelId, usage) => {
        recordedUsage.push({ modelId, usage })
      },
      modelId: DEFAULT_MODEL_ID,
    }

    const paidOff = await runModelHandler(
      modelBase,
      '{}',
      okTurn,
      { ...baseModelPolicy, isHookModelsOn: () => false },
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(paidOff.status).toBe('blocked')
    const unpriced = await runModelHandler(
      modelBase,
      '{}',
      okTurn,
      { ...baseModelPolicy, modelId: 'unpriced-local-model' },
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(unpriced.status).toBe('blocked')
    const emptyPrompt = await runModelHandler(
      { ...modelBase, modelPrompt: '' },
      '{}',
      okTurn,
      baseModelPolicy,
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(emptyPrompt.status).toBe('failed')
    const reserved = await runModelHandler(
      modelBase,
      '{}',
      okTurn,
      { ...baseModelPolicy, isTurnCallReserved: () => true },
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(reserved.status).toBe('failed')
    const deniedModel = await runModelHandler(
      modelBase,
      '{}',
      okTurn,
      { ...baseModelPolicy, allowsHookModelUse: () => Promise.resolve(false) },
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(deniedModel.status).toBe('failed')
    expect(runsCount).toBe(0)

    const ran = await runTypedHandler(
      modelBase,
      '{"tool":"run_shell"}',
      {
        httpAllowlist: () => [],
        isNetworkAllowed: () => true,
        runModelTurn: okTurn,
        ...baseModelPolicy,
      },
      noopSignal,
      warn,
      parseAnswer,
    )
    expect(ran?.status).toBe('blocked')
    expect(ran?.reason).toBe('Blocked by policy')
    expect(runsCount).toBe(1)
    expect(recordedUsage).toHaveLength(1)
  })
})
