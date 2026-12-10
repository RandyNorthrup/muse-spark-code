// Real-code workflow coverage for src/core/backends/modelapi/mcp/functions.ts,
// http.ts, declarations.ts, deferredTools.ts, and era.ts (zero mocks).
import { describe, expect, it } from 'vitest'
import {
  HTTP_STATUS,
  MCP_ERROR_HEADER_MISMATCH,
  MCP_ERROR_MISSING_CLIENT_CAPABILITY,
  MCP_ERROR_UNSUPPORTED_PROTOCOL_VERSION,
  MCP_META_PROTOCOL_VERSION,
  MCP_MODERN_PROTOCOL_VERSION,
  MCP_PROTOCOL_VERSION,
  MCP_TRANSPORTS,
} from '../../src/shared/constants'
import type { CoreLogger } from '../../src/core/logging'
import {
  McpConnection,
  McpSessionExpiredError,
  type McpTransport,
} from '../../src/core/backends/modelapi/mcp/connection'
import {
  McpDeclarations,
  deferThreshold,
  unconnectedMcpServers,
} from '../../src/core/backends/modelapi/mcp/declarations'
import {
  catalogServers,
  fitCatalogEntries,
  planDeferral,
  searchCatalog,
  sortedCatalog,
} from '../../src/core/backends/modelapi/mcp/deferredTools'
import { confirmModern, probeEra, probeTimeoutMs } from '../../src/core/backends/modelapi/mcp/era'
import {
  heldBackFunctionNames,
  mcpCallOutcome,
  mcpFunctionDefinition,
  mcpFunctionName,
  mcpServerPart,
} from '../../src/core/backends/modelapi/mcp/functions'
import { McpHttpTransport, modernRefusalError } from '../../src/core/backends/modelapi/mcp/http'
import {
  isRequest,
  JSON_RPC_VERSION,
  McpError,
  type OutgoingMessage,
} from '../../src/core/backends/modelapi/mcp/protocol'

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

function makeLogger() {
  const lines: string[] = []
  const log: CoreLogger = {
    trace: (m) => {
      lines.push(`trace:${m}`)
    },
    info: (m) => {
      lines.push(`info:${m}`)
    },
    warn: (m) => {
      lines.push(`warn:${m}`)
    },
    error: (m) => {
      lines.push(`error:${m}`)
    },
  }
  return { log, lines }
}

function makeProbeTransport(
  reply: (message: OutgoingMessage, deliver: (msg: unknown) => void) => Promise<void> | void,
): McpTransport {
  let listener: ((msg: unknown) => void) | undefined
  return {
    send: async (message) => {
      await reply(message, (msg) => {
        listener?.(msg)
      })
    },
    setProtocolVersion: () => undefined,
    onMessage: (cb) => {
      listener = cb
    },
    onClose: () => undefined,
    close: () => Promise.resolve(),
  }
}

describe('MCP functions, deferred declarations, Streamable HTTP transport, and era probing workflows', () => {
  it('fits MCP function names, schemas ($ref/recursion/depth), and formats mixed call outcomes', () => {
    expect(mcpServerPart('my.mcp__server!')).toBe('my_mcp_server')
    expect(mcpServerPart('___')).toBe('server')

    const taken = new Set<string>()
    const first = mcpFunctionName('github', 'list.issues', taken)
    expect(first).toBe('mcp__github__list_issues')
    taken.add(first)
    const collision = mcpFunctionName('github', 'list.issues', taken)
    expect(collision).not.toBe(first)
    expect(collision.length).toBeLessThanOrEqual(64)

    const longName = mcpFunctionName('server', 'x'.repeat(80), new Set())
    expect(longName.length).toBeLessThanOrEqual(64)

    expect(
      heldBackFunctionNames({
        servers: [{ heldBack: [{ functionName: 'mcp__s__a' }, { functionName: 'mcp__s__b' }] }],
      }),
    ).toEqual(['mcp__s__a', 'mcp__s__b'])

    // Schema fitting: local $ref inlining + recursive $ref cut + remote $ref fallback
    const fitted = mcpFunctionDefinition('mcp__s__query', {
      name: 'query',
      description: 'Run a query',
      inputSchema: {
        type: 'object',
        $defs: {
          node: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              next: { $ref: '#/$defs/node' },
            },
          },
        },
        properties: {
          root: { $ref: '#/$defs/node' },
          remote: { $ref: 'https://example.com/schema.json' },
        },
        required: ['root'],
      },
    })
    expect(fitted.definition.name).toBe('mcp__s__query')
    expect(fitted.notes.length).toBeGreaterThan(0)

    // Outcomes: text, valid PNG image, invalid base64 image, audio, resource_link, text/image/binary resources, unknown block
    const outcome = mcpCallOutcome({
      content: [
        { type: 'text', text: 'Found 1 match' },
        { type: 'image', data: ONE_PIXEL_PNG.toString('base64'), mimeType: 'image/png' },
        { type: 'image', data: 'not!valid!base64', mimeType: 'image/png' },
        { type: 'audio', data: 'AAAA', mimeType: 'audio/wav' },
        { type: 'resource_link', uri: 'file:///a.ts', name: 'a.ts', description: 'Source' },
        { type: 'resource', resource: { uri: 'memo://1', text: 'hello resource' } },
        {
          type: 'resource',
          resource: {
            uri: 'img://1',
            blob: ONE_PIXEL_PNG.toString('base64'),
            mimeType: 'image/png',
          },
        },
        {
          type: 'resource',
          resource: { uri: 'bin://1', blob: 'AAAA', mimeType: 'application/octet-stream' },
        },
        { type: 'custom_widget', payload: 123 },
      ],
    })
    expect(outcome.outputParts).toHaveLength(3) // 1 input_text + 2 valid PNG input_images
    expect(outcome.output).toContain('Found 1 match')
    expect(outcome.output).toContain('not base64')
    expect(outcome.output).toContain('[resource link] a.ts')
    expect(outcome.output).toContain('hello resource')
    expect(outcome.output).toContain('custom_widget')

    // Structured content fallback + error flag
    const structured = mcpCallOutcome({
      content: [],
      structuredContent: { total: 4 },
      isError: true,
    })
    expect(structured.output).toContain('Error:')
    expect(structured.failureReason).toContain('"total": 4')
  })

  it('builds deterministic deferred MCP catalogs, freezes per-turn declarations, and discovers via tool_search', () => {
    const taken = new Set<string>()
    const fittedGit = fitCatalogEntries(
      'github',
      [
        {
          name: 'create_issue',
          description: 'Create a repository issue',
          inputSchema: {
            type: 'object',
            properties: { title: { type: 'string' }, body: { type: 'string' } },
          },
        },
        {
          name: 'list_prs',
          description: 'List open pull requests',
          annotations: { readOnlyHint: true },
          inputSchema: { type: 'object', properties: { state: { type: 'string' } } },
        },
      ],
      taken,
    )
    const fittedDb = fitCatalogEntries(
      'postgres',
      [
        {
          name: 'run_sql',
          description: 'Execute SQL query',
          inputSchema: { type: 'object', properties: { sql: { type: 'string' } } },
        },
      ],
      taken,
    )

    const catalog = sortedCatalog([
      ...fittedDb.map((f) => f.entry),
      ...fittedGit.map((f) => f.entry),
    ])
    expect(catalog.map((e) => `${e.server}:${e.tool}`)).toEqual([
      'github:create_issue',
      'github:list_prs',
      'postgres:run_sql',
    ])
    expect(catalogServers(catalog)).toBe('github (2 tools), postgres (1 tool)')
    expect(searchCatalog(catalog, 'pull request').map((e) => e.tool)).toEqual(['list_prs'])
    expect(searchCatalog(catalog, ' '.repeat(3))).toEqual([])

    expect(deferThreshold(100)).toBe(100)
    expect(deferThreshold(0)).toBe(0)
    expect(deferThreshold(-5)).toBe(0)

    const plan = planDeferral(catalog, 1, ['mcp__github__list_prs'], new Set(['postgres']))
    expect(plan.isDeferred).toBe(true)
    expect(plan.declared.map((e) => e.functionName)).toEqual([
      'mcp__postgres__run_sql',
      'mcp__github__list_prs',
    ])
    expect(plan.deferredCount).toBe(1)

    // McpDeclarations per-turn freeze, search discovery, and unconnected server reporting
    const decls = new McpDeclarations(
      {
        catalog: () => catalog,
        snapshot: () => ({
          isStarted: true,
          fault: undefined,
          servers: [
            {
              name: 'github',
              isRequired: false,
              state: { status: 'connected', toolCount: 2, unofferedCount: 0 },
              heldBack: [],
              tools: [],
            },
            {
              name: 'slack',
              isRequired: false,
              state: { status: 'failed', reason: 'timeout' },
              heldBack: [],
              tools: [],
            },
            {
              name: 'muted',
              isRequired: false,
              state: { status: 'disabled' },
              heldBack: [],
              tools: [],
            },
          ],
        }),
      },
      () => 1,
      () => ['postgres'],
    )

    expect(unconnectedMcpServers(undefined)).toBe('')
    const turn1 = decls.beginTurn()
    expect(turn1.deferral?.isDeferred).toBe(true)
    expect(turn1.notice).toBeDefined()
    expect(decls.isUndiscovered('mcp__github__create_issue', true)).toBe(true)
    expect(decls.definitions(true)[0]?.name).toBe('tool_search')

    const found = decls.search('issue')
    expect(found.kind).toBe('searched')
    if (found.kind === 'searched') {
      expect(found.loaded.map((e) => e.tool)).toEqual(['create_issue'])
    }
    expect(decls.isUndiscovered('mcp__github__create_issue', true)).toBe(false)
    expect(decls.wasDeclared('mcp__github__create_issue')).toBe(true)

    // Second search for same tool reports already loaded; unmatched search names away servers
    const repeat = decls.search('issue')
    if (repeat.kind === 'searched') expect(repeat.loaded).toHaveLength(0)
    const miss = decls.search('nonexistent')
    if (miss.kind === 'searched') expect(miss.output).toContain('slack (failed)')
  })

  it('speaks Streamable HTTP JSON/SSE/errors/session DELETE and probes/confirms MCP protocol eras', async () => {
    const { log } = makeLogger()

    // modernRefusalError classification
    expect(
      modernRefusalError(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          error: { code: MCP_ERROR_HEADER_MISMATCH, message: 'mismatch' },
        }),
      )?.message,
    ).toContain('request headers do not match')
    expect(
      modernRefusalError(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          error: { code: MCP_ERROR_MISSING_CLIENT_CAPABILITY, message: 'cap' },
        }),
      )?.message,
    ).toContain('client capability')
    expect(
      modernRefusalError(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          error: {
            code: MCP_ERROR_UNSUPPORTED_PROTOCOL_VERSION,
            message: 'ver',
            data: { requested: '2025-01-01', supported: [MCP_MODERN_PROTOCOL_VERSION] },
          },
        }),
      )?.message,
    ).toContain(MCP_MODERN_PROTOCOL_VERSION)
    expect(modernRefusalError('plain text')).toBeUndefined()

    // Real McpHttpTransport over JSON reply, SSE reply, 401 auth refusal, 404 session expired, subscribe, and DELETE close
    const seenRequests: { method: string; headers: Headers }[] = []
    let mode: 'json' | 'sse' | 'unauth' | 'expired' | 'modern400' = 'json'
    const fakeFetch: typeof fetch = (_input, init) => {
      const method = init?.method ?? 'GET'
      const headers = new Headers(init?.headers)
      seenRequests.push({ method, headers })
      if (method === 'DELETE') {
        return Promise.resolve(new Response(null, { status: HTTP_STATUS.noContent }))
      }
      if (mode === 'unauth') {
        return Promise.resolve(
          new Response('denied', {
            status: HTTP_STATUS.unauthorized,
            headers: { 'www-authenticate': 'Bearer realm="mcp"' },
          }),
        )
      }
      if (mode === 'expired') {
        return Promise.resolve(new Response('gone', { status: HTTP_STATUS.notFound }))
      }
      if (mode === 'modern400') {
        return Promise.resolve(
          Response.json(
            {
              jsonrpc: '2.0',
              id: 1,
              error: { code: MCP_ERROR_HEADER_MISMATCH, message: 'bad' },
            },
            { status: HTTP_STATUS.badRequest },
          ),
        )
      }
      if (mode === 'sse') {
        const encoder = new TextEncoder()
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('data: not-json\n\n'))
            controller.enqueue(
              encoder.encode('data: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n'),
            )
            controller.close()
          },
        })
        return Promise.resolve(
          new Response(stream, {
            status: HTTP_STATUS.ok,
            headers: { 'content-type': 'text/event-stream' },
          }),
        )
      }
      return Promise.resolve(
        Response.json(
          { jsonrpc: '2.0', id: 1, result: { ok: true } },
          {
            status: HTTP_STATUS.ok,
            headers: { 'mcp-session-id': 'sess-http-1' },
          },
        ),
      )
    }

    const http = new McpHttpTransport({
      name: 'http-srv',
      url: 'https://mcp.example/rpc',
      headers: { Authorization: 'Bearer token' },
      fetch: fakeFetch,
      log,
    })
    http.setProtocolVersion(MCP_PROTOCOL_VERSION)
    const received: unknown[] = []
    http.onMessage((msg) => {
      received.push(msg)
    })
    http.onClose()

    await http.send(
      {
        jsonrpc: JSON_RPC_VERSION,
        id: 1,
        method: 'tools/call',
        params: {
          name: 'deploy',
          _meta: { [MCP_META_PROTOCOL_VERSION]: MCP_MODERN_PROTOCOL_VERSION },
        },
      },
      new AbortController().signal,
      { 'Mcp-Param-Env': 'prod' },
    )
    expect(received).toHaveLength(1)
    expect(seenRequests[0]?.headers.get('mcp-method')).toBe('tools/call')
    expect(seenRequests[0]?.headers.get('mcp-name')).toBe('deploy')
    expect(seenRequests[0]?.headers.get('Mcp-Param-Env')).toBe('prod')

    mode = 'sse'
    await http.send(
      { jsonrpc: JSON_RPC_VERSION, id: 2, method: 'ping' },
      new AbortController().signal,
    )
    expect(received).toHaveLength(2)

    await http.subscribe(
      { jsonrpc: JSON_RPC_VERSION, id: 3, method: 'subscriptions/listen' },
      new AbortController().signal,
    )

    mode = 'unauth'
    await expect(
      http.send({ jsonrpc: JSON_RPC_VERSION, id: 4, method: 'ping' }, new AbortController().signal),
    ).rejects.toThrow('Bearer')

    mode = 'modern400'
    await expect(
      http.send({ jsonrpc: JSON_RPC_VERSION, id: 5, method: 'ping' }, new AbortController().signal),
    ).rejects.toBeInstanceOf(McpError)

    mode = 'expired'
    await expect(
      http.send({ jsonrpc: JSON_RPC_VERSION, id: 6, method: 'ping' }, new AbortController().signal),
    ).rejects.toBeInstanceOf(McpSessionExpiredError)

    // Restore session and close -> sends DELETE
    mode = 'json'
    await http.send(
      { jsonrpc: JSON_RPC_VERSION, id: 1, method: 'ping' },
      new AbortController().signal,
    )
    await http.close()
    expect(seenRequests.some((r) => r.method === 'DELETE')).toBe(true)

    // Era probing & confirmation
    expect(probeTimeoutMs(MCP_TRANSPORTS.stdio, 100)).toBe(100)
    expect(probeTimeoutMs(MCP_TRANSPORTS.streamableHttp, undefined)).toBeGreaterThan(0)

    const makeModernTransport = (isListChanged: boolean) =>
      makeProbeTransport((msg, deliver) => {
        if (!isRequest(msg)) return
        queueMicrotask(() => {
          deliver({
            jsonrpc: JSON_RPC_VERSION,
            id: msg.id,
            result: {
              supportedVersions: [MCP_MODERN_PROTOCOL_VERSION],
              capabilities: { tools: { listChanged: isListChanged } },
            },
          })
        })
      })

    const runProbe = (name: string, openProbe: () => McpTransport) =>
      probeEra({
        name,
        transport: MCP_TRANSPORTS.stdio,
        clientVersion: '1.0.0',
        log,
        probeLog: log,
        startupTimeoutMs: 2000,
        signal: new AbortController().signal,
        openProbe,
      })

    const modernVerdict = await runProbe('mod', () => makeModernTransport(true))
    expect(modernVerdict).toEqual({
      era: 'modern',
      version: MCP_MODERN_PROTOCOL_VERSION,
      tools: { hasTools: true, listChanged: true },
    })

    // Legacy fallback on -32601
    const legacyVerdict = await runProbe('leg', () =>
      makeProbeTransport((msg, deliver) => {
        if (!isRequest(msg)) return
        queueMicrotask(() => {
          deliver({
            jsonrpc: JSON_RPC_VERSION,
            id: msg.id,
            error: { code: -32_601, message: 'Method not found' },
          })
        })
      }),
    )
    expect(legacyVerdict).toEqual({ era: 'legacy' })

    // confirmModern succeeds on modern connection
    const conn = new McpConnection(makeModernTransport(false), {
      name: 'conf',
      clientVersion: '1.0.0',
      log,
      transport: MCP_TRANSPORTS.stdio,
    })
    expect(
      await confirmModern(conn, MCP_MODERN_PROTOCOL_VERSION, {
        transport: MCP_TRANSPORTS.stdio,
        startupTimeoutMs: 2000,
        signal: new AbortController().signal,
      }),
    ).toBe(MCP_MODERN_PROTOCOL_VERSION)
    await conn.close()
  })
})
