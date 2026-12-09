// Real-code workflow coverage for src/core/backends/modelapi/mcp/connection.ts
// across legacy and modern MCP JSON-RPC 2.0 sessions, session renewal, pagination,
// x-mcp-header mirroring, multi-round-trip input_required elicitation, subscriptions,
// timeouts, and cancellation (zero mocks, zero fake timers).
import { describe, expect, it } from 'vitest'
import {
  JSON_RPC_ERRORS,
  MCP_ERROR_UNSUPPORTED_PROTOCOL_VERSION,
  MCP_META_SUBSCRIPTION_ID,
  MCP_MODERN_PROTOCOL_VERSIONS,
  MCP_PROTOCOL_VERSION,
  MCP_TRANSPORTS,
} from '../../src/shared/constants'
import type { CoreLogger } from '../../src/core/logging'
import {
  McpConnection,
  McpSessionExpiredError,
  McpTimeoutError,
  type McpTransport,
} from '../../src/core/backends/modelapi/mcp/connection'
import {
  isRequest,
  JSON_RPC_VERSION,
  McpError,
  type OutgoingMessage,
} from '../../src/core/backends/modelapi/mcp/protocol'

function makeLogger() {
  const entries: string[] = []
  const log: CoreLogger = {
    trace: (m) => {
      entries.push(`trace:${m}`)
    },
    info: (m) => {
      entries.push(`info:${m}`)
    },
    warn: (m) => {
      entries.push(`warn:${m}`)
    },
    error: (m) => {
      entries.push(`error:${m}`)
    },
  }
  return { log, entries }
}

interface WireTransport extends McpTransport {
  readonly sent: OutgoingMessage[]
  readonly sentHeaders: (Readonly<Record<string, string>> | undefined)[]
  readonly versions: string[]
  deliver(message: unknown): void
  triggerClose(reason: string): void
}

function makeWireTransport(
  onSend: (
    message: OutgoingMessage,
    transport: WireTransport,
    signal: AbortSignal,
    paramHeaders?: Readonly<Record<string, string>>,
  ) => Promise<void> | void,
  subscribe?: McpTransport['subscribe'],
): WireTransport {
  let messageListener: ((message: unknown) => void) | undefined
  let closeListener: ((reason: string) => void) | undefined
  let isClosed = false

  const transport: WireTransport = {
    sent: [],
    sentHeaders: [],
    versions: [],
    ...(subscribe !== undefined && { subscribe }),
    send: async (message, signal, paramHeaders) => {
      transport.sent.push(message)
      transport.sentHeaders.push(paramHeaders)
      await onSend(message, transport, signal, paramHeaders)
    },
    setProtocolVersion: (version) => {
      transport.versions.push(version)
    },
    onMessage: (listener) => {
      messageListener = listener
    },
    onClose: (listener) => {
      closeListener = listener
    },
    close: () => {
      isClosed = true
      return Promise.resolve()
    },
    deliver: (message) => {
      if (!isClosed) messageListener?.(message)
    },
    triggerClose: (reason) => {
      if (isClosed) return
      isClosed = true
      closeListener?.(reason)
    },
  }
  return transport
}

describe('McpConnection legacy and modern JSON-RPC 2.0 session workflows', () => {
  it('completes legacy handshake, session renewal, server ping/elicitation, pagination, timeouts, and cancellation', async () => {
    const { log, entries } = makeLogger()
    let shouldExpireNextList = true
    let listCalls = 0
    let wasPingAnswered = false
    const elicitDone = Promise.withResolvers<unknown>()
    let unofferedAnswer: unknown

    const transport = makeWireTransport((message, wire) => {
      if (!isRequest(message)) {
        if ('id' in message && message.id === 'srv-ping') wasPingAnswered = true
        if ('id' in message && message.id === 'srv-elicit') elicitDone.resolve(message)
        if ('id' in message && message.id === 'srv-roots') unofferedAnswer = message
        return
      }
      if (message.method === 'initialize') {
        queueMicrotask(() => {
          wire.deliver({
            jsonrpc: JSON_RPC_VERSION,
            id: message.id,
            result: {
              protocolVersion: MCP_PROTOCOL_VERSION,
              capabilities: { tools: { listChanged: true } },
            },
          })
        })
        return
      }
      if (message.method === 'tools/list') {
        if (shouldExpireNextList) {
          shouldExpireNextList = false
          throw new McpSessionExpiredError()
        }
        listCalls += 1
        const cursor = message.params?.['cursor']
        queueMicrotask(() => {
          if (cursor === undefined) {
            wire.deliver({
              jsonrpc: JSON_RPC_VERSION,
              id: message.id,
              result: {
                tools: [{ name: 'search', description: 'Find items' }, { bad: 'missing-name' }],
                nextCursor: 'page-2',
              },
            })
          } else {
            // Repeat cursor 'page-2' to exercise infinite-pagination guard
            wire.deliver({
              jsonrpc: JSON_RPC_VERSION,
              id: message.id,
              result: {
                tools: [{ name: 'fetch', description: 'Read item' }],
                nextCursor: 'page-2',
              },
            })
          }
        })
        return
      }
      if (message.method !== 'tools/call') return
      const toolName = message.params?.['name']
      if (toolName === 'slow') return // Never answers -> triggers timeout/abort
      queueMicrotask(() => {
        wire.deliver({
          jsonrpc: JSON_RPC_VERSION,
          id: message.id,
          result: { content: [{ type: 'text', text: 'ok-legacy' }] },
        })
      })
    })

    const conn = new McpConnection(transport, {
      name: 'legacy-srv',
      clientVersion: '1.0.0',
      log,
      transport: MCP_TRANSPORTS.stdio,
      elicitation: () => Promise.resolve({ action: 'accept', content: { token: 'abc' } }),
    })

    let toolChanges = 0
    conn.onToolsChanged(() => {
      toolChanges += 1
    })

    const version = await conn.initialize(5000)
    expect(version).toBe(MCP_PROTOCOL_VERSION)
    expect(transport.versions).toContain(MCP_PROTOCOL_VERSION)

    // Session expired on first listTools -> re-handshakes and succeeds across pages + stops on repeated cursor
    const tools = await conn.listTools(5000)
    expect(tools.map((t) => t.name)).toEqual(['search', 'fetch'])
    expect(listCalls).toBe(2)

    // Batch incoming messages: malformed frame, log notice, tools_changed, server ping, unoffered roots/list, elicitation
    transport.deliver([
      { invalid: true },
      {
        jsonrpc: JSON_RPC_VERSION,
        method: 'notifications/message',
        params: { level: 'info', data: 'ready' },
      },
      { jsonrpc: JSON_RPC_VERSION, method: 'notifications/tools/list_changed' },
      { jsonrpc: JSON_RPC_VERSION, id: 'srv-ping', method: 'ping' },
      { jsonrpc: JSON_RPC_VERSION, id: 'srv-roots', method: 'roots/list' },
      {
        jsonrpc: JSON_RPC_VERSION,
        id: 'srv-elicit',
        method: 'elicitation/create',
        params: {
          message: 'Provide token',
          requestedSchema: {
            type: 'object',
            properties: { token: { type: 'string' } },
            required: ['token'],
          },
        },
      },
      { jsonrpc: JSON_RPC_VERSION, id: 9999, result: {} }, // unsolicited response
    ])
    const elicitationAnswer = await elicitDone.promise
    expect(toolChanges).toBe(1)
    expect(wasPingAnswered).toBe(true)
    expect(JSON.stringify(unofferedAnswer)).toContain(String(JSON_RPC_ERRORS.methodNotFound))
    expect(JSON.stringify(elicitationAnswer)).toContain('"action":"accept"')

    // Successful tool call
    const called = await conn.callTool('search', { q: 'muse' }, { timeoutMs: 5000 })
    expect(called.content).toEqual([{ type: 'text', text: 'ok-legacy' }])

    // Timeout and explicit caller cancellation send notifications/cancelled on stdio
    await expect(conn.callTool('slow', {}, { timeoutMs: 30 })).rejects.toBeInstanceOf(
      McpTimeoutError,
    )
    const abort = new AbortController()
    const pendingCall = conn.callTool('slow', {}, { timeoutMs: 5000, signal: abort.signal })
    abort.abort()
    await expect(pendingCall).rejects.toThrow('the user stopped the turn')
    expect(
      transport.sent.some((m) => 'method' in m && m.method === 'notifications/cancelled'),
    ).toBe(true)

    await conn.close()
    expect(conn.isOpen).toBe(false)
    expect(entries.some((line) => line.includes('repeated a tools/list cursor'))).toBe(true)
  })

  it('handles modern corrective adoption, x-mcp-header mirrors, ttlMs staleness, MRTR input_required, and HTTP subscriptions', async () => {
    const { log } = makeLogger()
    const [modernVersion] = [...MCP_MODERN_PROTOCOL_VERSIONS]
    expect(modernVersion).toBeDefined()
    if (modernVersion === undefined) return

    let mrtrRound = 0
    let subscribeCalls = 0

    const transport = makeWireTransport(
      (message, wire) => {
        if (!isRequest(message)) return
        if (message.method === 'initialize') {
          queueMicrotask(() => {
            wire.deliver({
              jsonrpc: JSON_RPC_VERSION,
              id: message.id,
              error: {
                code: MCP_ERROR_UNSUPPORTED_PROTOCOL_VERSION,
                message: 'modern only',
                data: { supported: [modernVersion] },
              },
            })
          })
          return
        }
        if (message.method === 'server/discover') {
          queueMicrotask(() => {
            wire.deliver({
              jsonrpc: JSON_RPC_VERSION,
              id: message.id,
              result: {
                supportedVersions: [modernVersion],
                capabilities: { tools: { listChanged: true } },
              },
            })
          })
          return
        }
        if (message.method === 'tools/list') {
          queueMicrotask(() => {
            wire.deliver({
              jsonrpc: JSON_RPC_VERSION,
              id: message.id,
              result: {
                resultType: 'complete',
                ttlMs: 1,
                tools: [
                  {
                    name: 'deploy',
                    inputSchema: {
                      type: 'object',
                      properties: {
                        env: { type: 'string', 'x-mcp-header': 'Env' },
                      },
                    },
                  },
                  {
                    name: 'badHeaderTool',
                    inputSchema: {
                      type: 'object',
                      properties: {
                        bad: { type: 'number', 'x-mcp-header': 'Bad Header' },
                      },
                    },
                  },
                ],
              },
            })
          })
          return
        }
        if (message.method !== 'tools/call') return
        mrtrRound += 1
        queueMicrotask(() => {
          if (mrtrRound === 1) {
            wire.deliver({
              jsonrpc: JSON_RPC_VERSION,
              id: message.id,
              result: {
                resultType: 'input_required',
                requestState: 'state-1',
                inputRequests: {
                  confirm: {
                    method: 'elicitation/create',
                    params: {
                      message: 'Confirm env',
                      requestedSchema: {
                        type: 'object',
                        properties: { ok: { type: 'boolean' } },
                        required: ['ok'],
                      },
                    },
                  },
                },
              },
            })
          } else if (mrtrRound === 2) {
            wire.deliver({
              jsonrpc: JSON_RPC_VERSION,
              id: message.id,
              result: {
                resultType: 'complete',
                content: [{ type: 'text', text: 'deployed' }],
              },
            })
          } else {
            // Repeat same state twice to trigger repeated-state loop refusal
            wire.deliver({
              jsonrpc: JSON_RPC_VERSION,
              id: message.id,
              result: {
                resultType: 'input_required',
                requestState: 'stuck-state',
              },
            })
          }
        })
      },
      async (message, signal) => {
        subscribeCalls += 1
        const id = 'id' in message ? message.id : 0
        if (subscribeCalls === 1) {
          // Acknowledge and then drop unexpectedly -> triggers one reconnect
          transport.deliver({
            jsonrpc: JSON_RPC_VERSION,
            method: 'notifications/subscriptions/acknowledged',
            params: {
              _meta: { [MCP_META_SUBSCRIPTION_ID]: id },
              notifications: { toolsListChanged: true },
            },
          })
          await Promise.resolve()
          return
        }
        // Second subscription ends gracefully by server answer
        transport.deliver({
          jsonrpc: JSON_RPC_VERSION,
          method: 'notifications/subscriptions/acknowledged',
          params: {
            _meta: { [MCP_META_SUBSCRIPTION_ID]: id },
            notifications: { toolsListChanged: true },
          },
        })
        transport.deliver({
          jsonrpc: JSON_RPC_VERSION,
          id,
          result: {},
        })
        if (!signal.aborted) await Promise.resolve()
      },
    )

    const conn = new McpConnection(transport, {
      name: 'modern-http',
      clientVersion: '1.0.0',
      log,
      transport: MCP_TRANSPORTS.streamableHttp,
      elicitation: () => Promise.resolve({ action: 'accept', content: { ok: true } }),
    })

    // Initialize receives -32022 -> corrective modern adoption via server/discover
    expect(await conn.initialize(5000)).toBe(modernVersion)
    expect(conn.settledVersion).toEqual({ era: 'modern', version: modernVersion })

    // listTools excludes invalid header tool and mirrors valid x-mcp-header on callTool
    const tools = await conn.listTools(5000)
    expect(tools.map((t) => t.name)).toEqual(['deploy'])
    await new Promise((resolve) => setTimeout(resolve, 15))
    expect(conn.isToolListStale).toBe(true)

    const deployRes = await conn.callTool('deploy', { env: 'prod' }, { timeoutMs: 5000 })
    expect(deployRes.content).toEqual([{ type: 'text', text: 'deployed' }])
    expect(transport.sentHeaders.some((h) => h?.['Mcp-Param-Env'] === 'prod')).toBe(true)

    // Repeated MRTR requestState refuses instead of looping forever
    await expect(conn.callTool('deploy', { env: 'prod' }, { timeoutMs: 5000 })).rejects.toThrow(
      'repeated its request state',
    )

    // HTTP subscription acknowledges, reconnects on drop, then ends cleanly on server close
    conn.listenForToolChanges()
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(subscribeCalls).toBe(2)

    // Transport close rejects subsequent requests with McpError
    let closeReason = ''
    conn.onClose((reason) => {
      closeReason = reason
    })
    transport.triggerClose('eof')
    expect(closeReason).toBe('eof')
    await expect(conn.listTools(5000)).rejects.toBeInstanceOf(McpError)
  })
})
