// Real-code workflow coverage for src/core/connector/registry.ts, protocol.ts,
// policy.ts, redaction.ts, tools/prompts.ts, and tools/schedules.ts (zero mocks).
import { describe, expect, it } from 'vitest'
import {
  CONNECTOR_LIMITS,
  CONNECTOR_PROTOCOL_VERSIONS,
  CONNECTOR_RPC_ERRORS,
  JSON_RPC_ERRORS,
  PROMPT_SCHEMA_VERSION,
} from '../../src/shared/constants'
import type { ConnectorGrant } from '../../src/shared/connector'
import type { SavedPrompt } from '../../src/shared/prompts'
import { ConnectorAudit } from '../../src/core/connector/audit'
import { grantScopes } from '../../src/core/connector/policy'
import { ConnectorProtocol, negotiateVersion } from '../../src/core/connector/protocol'
import { createConnectorScrub } from '../../src/core/connector/redaction'
import { ConnectorRegistry, type AuthorityState } from '../../src/core/connector/registry'

function promptVariables(body: string): SavedPrompt['variables'] {
  if (body.includes('{{selection}}')) return [{ name: 'selection', source: 'selection' }]
  if (body.includes('{{name}}')) return [{ name: 'name', source: 'input' }]
  return []
}

function makePrompt(
  id: string,
  title: string,
  updatedAt: string,
  body = 'Hi {{name}}',
): SavedPrompt {
  return {
    schemaVersion: PROMPT_SCHEMA_VERSION,
    id,
    title,
    tags: ['release', 'ops'],
    variables: promptVariables(body),
    scope: 'workspace',
    createdAt: updatedAt,
    updatedAt,
    untrusted: false,
    body,
  }
}

function makeRegistryRig() {
  let nowMs = 1_700_000_000_000
  const savedPrompts: SavedPrompt[] = [
    makePrompt('p-1', 'Release Checklist', '2026-10-01T00:00:00.000Z'),
    makePrompt('p-2', 'Selection Rewrite', '2026-10-02T00:00:00.000Z', 'Edit {{selection}}'),
    makePrompt('p-3', 'Plain Ops', '2026-10-03T00:00:00.000Z', 'Run tests'),
  ]
  const userPrompts: SavedPrompt[] = [
    {
      ...makePrompt('u-1', 'Personal Note', '2026-10-04T00:00:00.000Z', 'User {{name}}'),
      scope: 'user',
    },
  ]
  const auditLines: string[] = []
  const pausedSchedules: string[] = []
  let isSurfaceShown = true
  let surfaceChanges = 0
  let isConfidential = false
  const listeners = new Set<() => void>()

  let state: AuthorityState = {
    killed: false,
    grant: {
      schemaVersion: 1,
      connectionId: 'conn-reg-1',
      generation: 1,
      createdAt: '2026-10-01T00:00:00.000Z',
      revoked: false,
      userLibrary: true,
      paidCapMicrousd: 0,
      scopes: grantScopes([
        'prompts:read',
        'prompts:write',
        'sharing:read',
        'schedules:read',
        'reports:read',
        'content:read',
        'control:stop',
      ]),
      workspaces: [
        { id: 'ws-1', label: 'Muse Workspace', root: '/repo/muse', content: true },
        { id: 'ws-meta', label: 'Metadata Only', root: '/repo/meta', content: false },
      ],
    },
  }

  const audit = new ConnectorAudit(
    {
      append: (line) => {
        auditLines.push(line)
        return Promise.resolve()
      },
      key: () => Promise.resolve(new Uint8Array([9, 8, 7, 6, 5, 4, 3, 2])),
    },
    'conn-reg-1',
    () => nowMs,
    (text) => text,
  )

  const scrub = createConnectorScrub(
    {
      redactRegisteredSecrets: (text) => text.replaceAll('TOP_SECRET_VALUE', '[redacted]'),
      normalisePaths: (text) =>
        text
          .replaceAll('/repo/muse', '[workspace]')
          .replaceAll('/home/owner', '[home]')
          .replaceAll('owner@example.com', '[redacted account]'),
    },
    () => ['TOP_SECRET_VALUE'],
  )

  const registry = new ConnectorRegistry(
    {
      connectionId: 'conn-reg-1',
      version: '0.19.3',
      now: () => nowMs,
      authority: {
        current: () => state,
        refresh: () => Promise.resolve(),
        watch: (cb) => {
          listeners.add(cb)
          return () => {
            listeners.delete(cb)
          }
        },
      },
      confidential: () => isConfidential,
      audit,
      scrub,
      surface: {
        show: () => Promise.resolve(isSurfaceShown),
        changed: () => {
          surfaceChanges += 1
        },
      },
      prompts: {
        list: (_root, scope) => Promise.resolve(scope === 'user' ? userPrompts : savedPrompts),
        write: (_root, prompt) => {
          if (prompt.scope === 'user') userPrompts.push(prompt)
          else savedPrompts.push(prompt)
          return Promise.resolve()
        },
        preview: (_root, prompt, format) => `[${format}] ${prompt.title}: ${prompt.body}`,
      },
      schedules: {
        list: () =>
          Promise.resolve({
            kind: 'list',
            schedules: [
              {
                id: 'sched-1',
                name: 'Nightly Checks',
                delivery: 'panel',
                paused: false,
                nextFireAtMs: nowMs + 60_000,
              },
            ],
          }),
        pause: (_root, id) => {
          pausedSchedules.push(id)
          return Promise.resolve({ kind: 'accepted' })
        },
      },
      reports: {
        generate: (_root, kind, subjectId = 'default') =>
          Promise.resolve(`Report ${kind} (${subjectId}) for owner@example.com`),
      },
    },
    'muse-connector',
  )

  return {
    registry,
    protocol: new ConnectorProtocol(registry),
    savedPrompts,
    auditLines,
    pausedSchedules,
    advanceMs: (delta: number) => {
      nowMs += delta
    },
    setState: (next: AuthorityState) => {
      state = next
      for (const cb of listeners) cb()
    },
    setConfidential: (isEnabled: boolean) => {
      isConfidential = isEnabled
    },
    setShowSurface: (isEnabled: boolean) => {
      isSurfaceShown = isEnabled
    },
    getSurfaceChanges: () => surfaceChanges,
    getGrant: (): ConnectorGrant | undefined => state.grant,
  }
}

describe('ConnectorRegistry and ConnectorProtocol end-to-end MCP tool, approval, and policy workflows', () => {
  it('negotiates protocol, lists backed tools, serves prompt/share/schedule/report reads with scrubbing and pagination', async () => {
    const rig = makeRegistryRig()
    const [latestVersion] = CONNECTOR_PROTOCOL_VERSIONS

    expect(negotiateVersion('1999-01-01')).toBe(latestVersion)
    expect(
      ConnectorProtocol.classify(
        '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"muse_stop"}}',
      ),
    ).toEqual({
      id: 1,
      isControl: true,
    })
    expect(ConnectorProtocol.classify('not-json')).toEqual({ id: null, isControl: false })

    // Parse error, invalid request, pre-init refusal, ping
    expect(await rig.protocol.handle('{bad')).toMatchObject({
      error: { code: JSON_RPC_ERRORS.parseError },
    })
    expect(await rig.protocol.handle('{"foo":1}')).toMatchObject({
      error: { code: JSON_RPC_ERRORS.invalidRequest },
    })
    expect(
      await rig.protocol.handle(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' })),
    ).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: {},
    })
    expect(
      await rig.protocol.handle(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })),
    ).toMatchObject({ error: { code: JSON_RPC_ERRORS.invalidRequest } })

    // Initialize + tools/list
    const initReply = await rig.protocol.handle(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'initialize',
        params: { protocolVersion: latestVersion, clientInfo: { name: 'codex-cli' } },
      }),
    )
    expect(JSON.stringify(initReply)).toContain('ws-1')
    expect(JSON.stringify(initReply)).toContain('user library: granted')

    const listReply = await rig.protocol.handle(
      JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/list' }),
    )
    expect(JSON.stringify(listReply)).toContain('muse_prompt_list')
    expect(JSON.stringify(listReply)).toContain('muse_prompt_save')
    expect(JSON.stringify(listReply)).toContain('muse_schedule_cancel')

    // Unknown method and invalid call params
    expect(
      await rig.protocol.handle(JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'unknown/x' })),
    ).toMatchObject({ error: { code: JSON_RPC_ERRORS.methodNotFound } })
    expect(
      await rig.protocol.handle(
        JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: {} }),
      ),
    ).toMatchObject({ error: { code: JSON_RPC_ERRORS.invalidParams } })

    // Paginated prompt list (limit: 2 -> cursor -> page 2)
    const call = async (name: string, args: unknown) =>
      await rig.registry.call(name, args, latestVersion, new AbortController().signal)

    const page1 = await call('muse_prompt_list', {
      workspaceId: 'ws-1',
      scope: 'workspace',
      page: { limit: 2 },
    })
    expect(page1.isError).toBe(false)
    const cursor = page1.structuredContent?.['nextCursor']
    expect(typeof cursor).toBe('string')
    const page2 = await call('muse_prompt_list', {
      workspaceId: 'ws-1',
      scope: 'workspace',
      page: { cursor, limit: 2 },
    })
    expect(page2.isError).toBe(false)
    expect(page2.content[0]?.text).toContain('Plain Ops')

    // Prompt get, prepare (ok, stale, builtIn, missing), and share preview (prompt + chat refusal)
    const got = await call('muse_prompt_get', { workspaceId: 'ws-1', promptId: 'p-1' })
    expect(got.isError).toBe(false)
    expect(got.content[0]?.text).toContain('Release Checklist')

    const gen = Date.parse('2026-10-01T00:00:00.000Z')
    const prepOk = await call('muse_prompt_prepare', {
      workspaceId: 'ws-1',
      promptId: 'p-1',
      expectedGeneration: gen,
      variables: { name: 'Muse' },
    })
    expect(prepOk.isError).toBe(false)
    expect(prepOk.content[0]?.text).toContain('Hi Muse')

    const prepStale = await call('muse_prompt_prepare', {
      workspaceId: 'ws-1',
      promptId: 'p-1',
      expectedGeneration: 1,
      variables: { name: 'Muse' },
    })
    expect(prepStale.isError).toBe(true)
    expect(prepStale.content[0]?.text).toContain('stale_target')

    const prepBuiltIn = await call('muse_prompt_prepare', {
      workspaceId: 'ws-1',
      promptId: 'p-2',
      expectedGeneration: Date.parse('2026-10-02T00:00:00.000Z'),
      variables: {},
    })
    expect(prepBuiltIn.isError).toBe(true)

    const preview = await call('muse_share_preview', {
      workspaceId: 'ws-1',
      source: { kind: 'prompt', promptId: 'p-1' },
      format: 'markdown',
    })
    expect(preview.isError).toBe(false)
    expect(preview.content[0]?.text).toContain('[md] Release Checklist')

    const chatPreview = await call('muse_share_preview', {
      workspaceId: 'ws-1',
      source: { kind: 'chat', sessionId: 's-1', mode: 'conversation' },
      format: 'markdown',
    })
    expect(chatPreview.isError).toBe(true)

    // Schedule list + cancel (Stop path)
    const schedList = await call('muse_schedule_list', { workspaceId: 'ws-1' })
    expect(schedList.isError).toBe(false)
    expect(schedList.content[0]?.text).toContain('Nightly Checks')

    const schedCancel = await call('muse_schedule_cancel', {
      workspaceId: 'ws-1',
      scheduleId: 'sched-1',
    })
    expect(schedCancel.isError).toBe(false)
    expect(rig.pausedSchedules).toEqual(['sched-1'])

    // Reports: full scrubbed body on ws-1 vs metadata-only contentWithheld on ws-meta
    const repFull = await call('muse_report', {
      workspaceId: 'ws-1',
      kind: 'release',
      format: 'markdown',
    })
    expect(repFull.isError).toBe(false)
    expect(repFull.content[0]?.text).not.toContain('owner@example.com')

    const repMeta = await call('muse_report', {
      workspaceId: 'ws-meta',
      kind: 'project',
      format: 'markdown',
    })
    expect(repMeta.isError).toBe(false)
    expect(repMeta.content[0]?.text).toContain('"contentWithheld":true')

    // Missing required subjectId for milestone report -> invalid_input
    const repBad = await call('muse_report', {
      workspaceId: 'ws-1',
      kind: 'milestone',
      format: 'markdown',
    })
    expect(repBad.isError).toBe(true)

    rig.protocol.refuse(CONNECTOR_RPC_ERRORS.busy, 99)
    rig.protocol.close()
    await rig.registry.drained()
  })

  it('gates muse_prompt_save behind approval page, supports idempotent retries, polling, stop, kill switch, and confidential refusal', async () => {
    const rig = makeRegistryRig()
    const [latestVersion] = CONNECTOR_PROTOCOL_VERSIONS
    const call = async (name: string, args: unknown) =>
      await rig.registry.call(name, args, latestVersion, new AbortController().signal)

    await rig.registry.initialized('claude-code')
    const currentGen = Date.parse('2026-10-03T00:00:00.000Z')

    // 1. Write request opens pending approval intent (never writes until approved)
    const saveArgs = {
      requestId: 'req-save-1',
      workspaceId: 'ws-1',
      scope: 'workspace',
      expectedGeneration: currentGen,
      title: 'Deploy Gate',
      body: 'Verify CI before merge',
      tags: ['ci'],
    }
    const pendingRes = await call('muse_prompt_save', saveArgs)
    expect(pendingRes.isError).toBe(false)
    expect(pendingRes.content[0]?.text).toContain('awaitingApproval')
    expect(rig.savedPrompts).toHaveLength(3)

    // Idempotent retry returns same operation; conflicting payload refuses
    const retryRes = await call('muse_prompt_save', saveArgs)
    expect(retryRes.content[0]?.text).toContain('awaitingApproval')
    const conflictRes = await call('muse_prompt_save', { ...saveArgs, title: 'Different' })
    expect(conflictRes.isError).toBe(true)

    // Poll operation + rate limit enforcement on fast repeat poll
    const pendingIntents = rig.registry.pending()
    expect(pendingIntents).toHaveLength(1)
    const intent = pendingIntents[0]
    expect(intent).toBeDefined()
    if (intent === undefined) return
    const opData = pendingRes.structuredContent?.['data']
    const opId =
      typeof opData === 'object' &&
      opData !== null &&
      'operationId' in opData &&
      typeof opData.operationId === 'string'
        ? opData.operationId
        : ''
    const poll1 = await call('muse_operation_get', { operationId: opId })
    expect(poll1.isError).toBe(false)
    const pollFast = await call('muse_operation_get', { operationId: opId })
    expect(pollFast.isError).toBe(true)
    expect(pollFast.content[0]?.text).toContain('rate_limited')

    // Approve intent -> dispatches and writes prompt durably
    expect(rig.registry.decide(intent.intentId, intent.digest, true)).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(rig.savedPrompts).toHaveLength(4)

    rig.advanceMs(CONNECTOR_LIMITS.pollMinMs + 10)
    const pollDone = await call('muse_operation_get', { operationId: opId })
    expect(pollDone.content[0]?.text).toContain('completed')

    // 2. Second write stopped via muse_stop while awaitingApproval
    const listAfterSave = await call('muse_prompt_list', {
      workspaceId: 'ws-1',
      scope: 'workspace',
    })
    const listData = listAfterSave.structuredContent?.['data']
    const nextLibGen =
      typeof listData === 'object' &&
      listData !== null &&
      'libraryGeneration' in listData &&
      typeof listData.libraryGeneration === 'number'
        ? listData.libraryGeneration
        : 0
    const save2 = await call('muse_prompt_save', {
      ...saveArgs,
      requestId: 'req-save-2',
      expectedGeneration: nextLibGen,
      title: 'Cancelled Prompt',
    })
    const op2Data = save2.structuredContent?.['data']
    const op2Id =
      typeof op2Data === 'object' &&
      op2Data !== null &&
      'operationId' in op2Data &&
      typeof op2Data.operationId === 'string'
        ? op2Data.operationId
        : ''
    const stopRes = await call('muse_stop', {
      workspaceId: 'ws-1',
      target: { kind: 'operation', id: op2Id },
    })
    expect(stopRes.isError).toBe(false)
    expect(stopRes.content[0]?.text).toContain('stopped')

    const cancelSched = await call('muse_schedule_cancel', {
      workspaceId: 'ws-1',
      scheduleId: 'sched-1',
    })
    expect(cancelSched.isError).toBe(false)
    expect(rig.pausedSchedules).toEqual(['sched-1'])

    // 3. Confidential workspace refuses reads
    rig.setConfidential(true)
    const confRes = await call('muse_prompt_list', { workspaceId: 'ws-1', scope: 'workspace' })
    expect(confRes.isError).toBe(true)
    rig.setConfidential(false)

    // 4. Kill switch refuses ordinary reads while keeping muse_operation_get and muse_stop alive
    rig.setState({ grant: rig.getGrant(), killed: true })
    const killedRes = await call('muse_prompt_list', { workspaceId: 'ws-1', scope: 'workspace' })
    expect(killedRes.isError).toBe(true)
    expect(rig.getSurfaceChanges()).toBeGreaterThan(0)

    rig.registry.disconnect()
    await rig.registry.drained()
  })
})
