import { afterEach, describe, expect, it } from 'vitest'
import type { BridgeOfferedTool, BridgeToolRef } from '../../src/core/backends/modelapi/mcp/pool'
import { McpError } from '../../src/core/backends/modelapi/mcp/protocol'
import { ResourceRegistry } from '../../src/core/team/resources'
import { bridgeRunChecks, TeamMcpBridge, type TeamBridgePool } from '../../src/host/team/mcpBridge'
import {
  HTTP_STATUS,
  JSON_RPC_ERRORS,
  MODEL_API_MODEL_TEXT,
  UI_TEXT,
} from '../../src/shared/constants'
import { collectingLogger } from './helpers/collectingLogger'

const activeBridges: TeamMcpBridge[] = []

afterEach(() => {
  for (const bridge of activeBridges.splice(0)) bridge.close()
})

function createPool(): {
  readonly pool: TeamBridgePool
  readonly calls: { name: string; args: string }[]
  setFailMode(mode: 'none' | 'mcpError' | 'generic'): void
} {
  const calls: { name: string; args: string }[] = []
  let failMode: 'none' | 'mcpError' | 'generic' = 'none'
  const tools: readonly BridgeOfferedTool[] = [
    {
      functionName: 'docs__read',
      server: 'docs',
      isReadOnly: true,
      isPinnedReadOnly: true,
      tool: {
        name: 'read',
        description: 'Read docs',
        inputSchema: { type: 'object', properties: { page: { type: 'string' } } },
      },
    },
    {
      functionName: 'docs__write',
      server: 'docs',
      isReadOnly: false,
      isPinnedReadOnly: false,
      tool: {
        name: 'write',
        description: 'Write docs',
        inputSchema: { type: 'object' },
      },
    },
    {
      functionName: 'db__query',
      server: 'db',
      isReadOnly: true,
      isPinnedReadOnly: true,
      tool: {
        name: 'query',
        description: 'Query db',
        inputSchema: { type: 'object' },
      },
    },
  ]
  const refs = new Map<string, BridgeToolRef>(
    tools.map((entry) => [
      entry.functionName,
      {
        server: entry.server,
        tool: entry.tool.name,
        isReadOnly: entry.isReadOnly,
        isPinnedReadOnly: entry.isPinnedReadOnly,
        catalogueGeneration: 1,
      },
    ]),
  )
  return {
    calls,
    setFailMode(mode) {
      failMode = mode
    },
    pool: {
      snapshot: () => ({ isStarted: true, fault: undefined, servers: [] }),
      find: (name) => refs.get(name),
      bridgeTools: () => tools,
      callRaw: (functionName, argsJson) => {
        calls.push({ name: functionName, args: argsJson })
        if (failMode === 'mcpError') {
          return Promise.reject(new McpError('server rejected', -32_001))
        }
        if (failMode === 'generic') {
          return Promise.reject(new Error('socket closed'))
        }
        return Promise.resolve({
          content: [{ type: 'text', text: `ok:${functionName}:${argsJson}` }],
          isError: false,
        })
      },
    },
  }
}

interface RpcEnvelope {
  readonly result?: {
    readonly serverInfo?: { readonly name: string; readonly version: string }
    readonly tools?: readonly { readonly name: string }[]
    readonly isError?: boolean
  }
  readonly error?: { readonly code: number; readonly message: string }
}

async function postJsonRpc(
  url: string,
  headers: Readonly<Record<string, string>>,
  body: string,
): Promise<{ readonly status: number; readonly text: string; readonly json: () => RpcEnvelope }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  })
  const text = await response.text()
  return {
    status: response.status,
    text,
    json: () => JSON.parse(text) as RpcEnvelope,
  }
}

describe('TeamMcpBridge and bridgeRunChecks real loopback HTTP workflows', () => {
  it('serves JSON-RPC over loopback HTTP with token auth, role filtering, leases, cancellations, and callAs', async () => {
    const leases = new ResourceRegistry()
    leases.declare({
      name: 'docs',
      kind: 'shared',
      sharedLimit: 2,
      assignedRoles: ['reader', 'writer'],
    })
    leases.declare({ name: 'db', kind: 'exclusive', assignedRoles: ['writer'] })

    const { pool, calls, setFailMode } = createPool()
    const bridge = new TeamMcpBridge({
      pool,
      leases,
      serverOrigins: { docs: 'local', db: 'remote' },
      serverIdentities: { docs: { command: 'node' }, db: { packageName: 'pg-mcp' } },
      clientVersion: '0.19.3',
      log: collectingLogger([]),
    })
    activeBridges.push(bridge)

    // Registering before start throws
    expect(() =>
      bridge.registerCaller({
        id: 'early',
        holder: { role: 'reader', taskId: 't0', attempt: 1 },
        readOnly: true,
      }),
    ).toThrow('The team bridge is not started')

    await bridge.start()
    await bridge.start()

    expect(bridge.serverOrigin('docs')).toBe('local')
    expect(bridge.serverOrigin('db')).toBe('remote')
    expect(bridge.serverOrigin('other')).toBe('unknown')

    const readerEndpoint = bridge.registerCaller({
      id: 'reader-1',
      holder: { role: 'reader', taskId: 't1', attempt: 1 },
      readOnly: true,
    })
    const writerEndpoint = bridge.registerCaller({
      id: 'writer-1',
      holder: { role: 'writer', taskId: 't2', attempt: 1 },
      readOnly: false,
    })

    // Duplicate or empty caller id throws
    expect(() =>
      bridge.registerCaller({
        id: 'reader-1',
        holder: { role: 'reader', taskId: 't1', attempt: 1 },
        readOnly: true,
      }),
    ).toThrow()
    expect(() =>
      bridge.registerCaller({
        id: '',
        holder: { role: 'reader', taskId: 't1', attempt: 1 },
        readOnly: true,
      }),
    ).toThrow()

    // Read-only role sees only pinned read-only tools on assigned servers
    expect(bridge.listTools('reader-1').map((t) => t.name)).toEqual(['docs__read'])
    expect(bridge.listTools('writer-1').map((t) => t.name)).toEqual([
      'docs__read',
      'docs__write',
      'db__query',
    ])

    const writerEntries = bridge.serverEntriesFor('writer-1')
    expect(Object.keys(writerEntries).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'db',
      'docs',
    ])

    // HTTP method/route/auth errors
    const methodResp = await fetch(readerEndpoint.url)
    expect(methodResp.status).toBe(HTTP_STATUS.methodNotAllowed)

    const baseOrigin = new URL(readerEndpoint.url).origin
    const otherResp = await fetch(`${baseOrigin}/other`, { method: 'POST' })
    expect(otherResp.status).toBe(HTTP_STATUS.notFound)
    const deepResp = await fetch(`${baseOrigin}/mcp/a/b/c`, { method: 'POST' })
    expect(deepResp.status).toBe(HTTP_STATUS.notFound)
    const badUriResp = await fetch(`${baseOrigin}/mcp/%E0%A4%A`, { method: 'POST' })
    expect(badUriResp.status).toBe(HTTP_STATUS.notFound)
    const disallowedResp = await fetch(`${readerEndpoint.url}/db`, { method: 'POST' })
    expect(disallowedResp.status).toBe(HTTP_STATUS.notFound)
    const unauthResp = await fetch(readerEndpoint.url, { method: 'POST' })
    expect(unauthResp.status).toBe(HTTP_STATUS.unauthorized)

    // Parse error & invalid JSON-RPC request
    const parseErr = await postJsonRpc(readerEndpoint.url, readerEndpoint.headers, '{bad json')
    expect(parseErr.json().error?.code).toBe(JSON_RPC_ERRORS.parseError)
    const invReq = await postJsonRpc(
      readerEndpoint.url,
      readerEndpoint.headers,
      JSON.stringify({ nope: 1 }),
    )
    expect(invReq.json().error?.code).toBe(JSON_RPC_ERRORS.invalidRequest)

    // initialize, ping, tools/list, tools/call (valid + invalid params + read-only refusal + unknown method)
    const init = await postJsonRpc(
      readerEndpoint.url,
      readerEndpoint.headers,
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26' },
      }),
    )
    expect(init.json().result?.serverInfo).toMatchObject({ version: '0.19.3' })

    const ping = await postJsonRpc(
      readerEndpoint.url,
      readerEndpoint.headers,
      JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
    )
    expect(ping.json().result).toEqual({})

    const docsList = await postJsonRpc(
      `${writerEndpoint.url}/docs`,
      writerEndpoint.headers,
      JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' }),
    )
    const listedTools = docsList.json().result?.tools ?? []
    expect(listedTools.map((t) => t.name)).toEqual(['docs__read', 'docs__write'])

    const callOk = await postJsonRpc(
      readerEndpoint.url,
      readerEndpoint.headers,
      JSON.stringify({
        jsonrpc: '2.0',
        id: 'c1',
        method: 'tools/call',
        params: { name: 'docs__read', arguments: { page: 'intro' } },
      }),
    )
    expect(callOk.json().result?.isError).toBe(false)
    expect(calls).toHaveLength(1)

    const callBadParams = await postJsonRpc(
      readerEndpoint.url,
      readerEndpoint.headers,
      JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { bad: true } }),
    )
    expect(callBadParams.json().error?.code).toBe(JSON_RPC_ERRORS.invalidParams)

    const unknownMethod = await postJsonRpc(
      readerEndpoint.url,
      readerEndpoint.headers,
      JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'no/such' }),
    )
    expect(unknownMethod.json().error?.code).toBe(JSON_RPC_ERRORS.methodNotFound)

    // Notification (cancelled) returns 202 Accepted
    const cancelled = await postJsonRpc(
      readerEndpoint.url,
      readerEndpoint.headers,
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'notifications/cancelled',
        params: { requestId: 'c1' },
      }),
    )
    expect(cancelled.status).toBe(HTTP_STATUS.accepted)

    // callAs in-process: valid, readOnly refusal, unknown tool, invalid JSON/array args, McpError, generic error
    const ac = new AbortController()
    const inProcOk = await bridge.callAs('writer-1', 'docs__write', '{"a":1}', ac.signal)
    expect(inProcOk.isError).toBe(false)

    const roRefused = await bridge.callAs('reader-1', 'docs__write', '{}', ac.signal)
    expect(roRefused.isError).toBe(true)

    const unknownTool = await bridge.callAs('reader-1', 'db__query', '{}', ac.signal)
    expect(unknownTool.isError).toBe(true)

    const badJson = await bridge.callAs('reader-1', 'docs__read', '{oops', ac.signal)
    expect(badJson.isError).toBe(true)

    const arrayArgs = await bridge.callAs('reader-1', 'docs__read', '[1,2]', ac.signal)
    expect(arrayArgs.isError).toBe(true)

    setFailMode('mcpError')
    const mcpErr = await bridge.callAs('reader-1', 'docs__read', '', ac.signal)
    expect(mcpErr.isError).toBe(true)

    setFailMode('generic')
    const genErr = await bridge.callAs('writer-1', 'db__query', '{}', ac.signal)
    expect(genErr.isError).toBe(true)

    // Unregister caller makes its endpoint 404
    bridge.unregisterCaller('reader-1')
    bridge.unregisterCaller('reader-1')
    const afterUnreg = await postJsonRpc(
      readerEndpoint.url,
      readerEndpoint.headers,
      JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }),
    )
    expect(afterUnreg.status).toBe(HTTP_STATUS.notFound)

    // Close prevents future start
    bridge.close()
    await expect(bridge.start()).rejects.toThrow('The team bridge is closed')
  })

  it('executes bridgeRunChecks through local routing and enforces admission, trust, and unknown check guards', async () => {
    let isAllowed = true
    let isTrusted = true
    const ac = new AbortController()
    const ran: string[] = []

    const tool = bridgeRunChecks({
      checks: () => [
        { name: 'lint', command: 'echo lint', changedFiles: false, timeoutSeconds: 10 },
        { name: 'unit', command: 'echo unit', changedFiles: false, timeoutSeconds: 10 },
      ],
      platform: process.platform,
      isCurrentAndAllowed: () => isAllowed,
      makeJob: (command, timeoutMs) => ({
        runId: 'run-1',
        cwd: process.cwd(),
        command,
        timeoutMs,
        commandClass: 'tests',
        labels: [],
        preferredRunners: [],
        lockfiles: [],
        signal: ac.signal,
        onOutput: (text) => {
          ran.push(text)
        },
      }),
      pathsFor: () => Promise.resolve(['src/a.ts']),
      pack: (results, names) => Promise.resolve({ names, count: results.length }),
      runners: () => [],
      routing: {
        isTrusted: () => isTrusted,
        localLabels: [],
        sample: () => Promise.resolve(undefined),
        remote: () => Promise.resolve({ kind: 'offline' }),
        local: (job) => {
          ran.push(job.command)
          return Promise.resolve({ runId: job.runId, exitCode: 0, output: 'ok', location: 'local' })
        },
      },
      guard: (job) => Promise.resolve(job.command),
    })

    expect(tool.definition.name).toBe('run_checks')

    // Duplicate names collapse to one execution
    const packed = await tool.call({ names: ['lint', 'lint'] })
    expect(packed).toEqual({ names: ['lint'], count: 1 })
    expect(ran).toEqual(['echo lint'])

    // Unknown check refuses
    await expect(tool.call({ names: ['missing'] })).rejects.toThrow(/missing/)

    // Untrusted workspace refuses
    isTrusted = false
    await expect(tool.call({ names: ['unit'] })).rejects.toThrow(UI_TEXT.teamRunners.trustNotice)
    isTrusted = true

    // Disallowed caller refuses
    isAllowed = false
    await expect(tool.call({})).rejects.toThrow(MODEL_API_MODEL_TEXT.agentToolNotOffered)
  })
})
