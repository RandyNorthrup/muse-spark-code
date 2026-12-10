import { existsSync, realpathSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { AuthorityPort, AuthorityState } from '../../src/core/connector/registry'
import { spawnGuarded } from '../../src/core/guardedChildProcess'
import { CheckpointLease } from '../../src/host/checkpoints/checkpointLease'
import { ShadowGit } from '../../src/host/checkpoints/shadowGit'
import { createGitProcess } from '../../src/host/git'
import {
  registryHostFor,
  scopedAuthority,
  sharedWatchAuthority,
} from '../../src/runtime/connector/registryHost'
import { ConnectorStore } from '../../src/runtime/connector/store'
import {
  CONNECTOR_STRUCTURED_SINCE,
  TEAM_EXPORT_FORMAT,
  TEAM_PANEL_EXPORT_VERSION,
} from '../../src/shared/constants'
import {
  teamEditorDocumentSchema,
  teamPanelExportSchema,
  teamPanelMessageSchema,
  teamPanelOfferSchema,
  teamPanelSliceSchema,
} from '../../src/shared/teamPanelDefinition'
import { collectingLogger } from './helpers/collectingLogger'

const tempDirs: string[] = []

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

function makeGrant(workspaceDir: string) {
  return {
    schemaVersion: 1 as const,
    connectionId: 'conn-1',
    generation: 1,
    createdAt: '2026-12-09T00:00:00Z',
    revoked: false,
    scopes: ['prompts:read', 'prompts:write', 'schedules:read', 'sharing:read'] as const,
    userLibrary: false,
    paidCapMicrousd: 0 as const,
    workspaces: [{ id: 'ws-1', root: workspaceDir, label: 'ws', content: true }],
  }
}

describe('ConnectorRegistryHost, teamPanelDefinition, and CheckpointLease real-code workflows', () => {
  it('manages ConnectorRegistryHost registries, approval page lifecycle, scopedAuthority, and sharedWatchAuthority', async () => {
    const dataFolder = await mkdtemp(path.join(os.tmpdir(), 'muse-conn-host-'))
    const homeDir = await mkdtemp(path.join(os.tmpdir(), 'muse-conn-home-'))
    const workspaceDir = await mkdtemp(path.join(os.tmpdir(), 'muse-conn-ws-'))
    tempDirs.push(dataFolder, homeDir, workspaceDir)

    const grant = makeGrant(workspaceDir)
    const store = new ConnectorStore(dataFolder)
    await store.saveGrant({ ...grant, scopes: [...grant.scopes] })
    await store.setKilled(false, '2026-12-09T00:00:00Z')
    await store.prepareAudit('conn-1')

    // Test scopedAuthority + sharedWatchAuthority on an AuthorityPort
    let baseState: AuthorityState = {
      killed: false,
      grant: { ...grant, scopes: [...grant.scopes] },
    }
    let watchStarts = 0
    let watchStops = 0
    let triggerWatch: (() => void) | undefined
    const baseAuth: AuthorityPort = {
      current: () => baseState,
      refresh: () => Promise.resolve(),
      watch: (changed) => {
        watchStarts += 1
        triggerWatch = changed
        return () => {
          watchStops += 1
          triggerWatch = undefined
        }
      },
    }

    const shared = sharedWatchAuthority(baseAuth)
    let hitA = 0
    let hitB = 0
    const unsubA = shared.watch(() => {
      hitA += 1
    })
    const unsubB = shared.watch(() => {
      hitB += 1
    })
    expect(watchStarts).toBe(1)
    triggerWatch?.()
    expect([hitA, hitB]).toEqual([1, 1])
    unsubA()
    expect(watchStops).toBe(0)
    unsubB()
    expect(watchStops).toBe(1)

    const narrowed = scopedAuthority(shared, () => ['prompts:read', 'prompts:write'])
    expect(narrowed.current().grant?.scopes).toEqual(['prompts:read', 'prompts:write'])
    await narrowed.refresh()

    // When base grant is undefined, scopedAuthority returns state unchanged
    baseState = { killed: true, grant: undefined }
    expect(narrowed.current()).toEqual({ killed: true, grant: undefined })

    // Exercise ConnectorRegistryHost create, prompt list/write/preview, approval page open/failure, release, close
    const openedUrls: string[] = []
    let shouldFailNextOpen = true
    const host = registryHostFor(
      {
        dataFolder,
        homeDir,
        version: '0.19.3',
        registered: () => [],
        openBrowser: (url) => {
          openedUrls.push(url)
          if (shouldFailNextOpen) {
            shouldFailNextOpen = false
            return Promise.reject(new Error('browser failed'))
          }
          return Promise.resolve()
        },
        schedules: {
          list: () => Promise.resolve([]),
          pause: () => Promise.resolve({ ok: true }),
        },
        reports: {
          generate: () => Promise.resolve('# Report'),
        },
      },
      'conn-1',
      store,
    )

    const liveAuth = sharedWatchAuthority(store.authority('conn-1'))
    await liveAuth.refresh()
    const registry = host.create(
      scopedAuthority(liveAuth, ['prompts:read', 'prompts:write', 'sharing:read']),
    )

    // Read prompts list through host's real PromptStore wiring
    const listRes = await registry.call(
      'muse_prompt_list',
      { workspaceId: 'ws-1', scope: 'workspace' },
      CONNECTOR_STRUCTURED_SINCE,
      new AbortController().signal,
    )
    expect(listRes.isError).toBe(false)

    // Write prompt triggers showPage -> first openBrowser fails (retires page cleanly)
    const writeFail = await registry.call(
      'muse_prompt_save',
      {
        requestId: 'req-1',
        expectedGeneration: 0,
        workspaceId: 'ws-1',
        scope: 'workspace',
        title: 'Build Check',
        body: 'Run unit tests cleanly',
        tags: ['ci'],
      },
      CONNECTOR_STRUCTURED_SINCE,
      new AbortController().signal,
    )
    expect(openedUrls.length).toBe(1)
    expect(writeFail.isError).toBe(true)

    // Second write succeeds in opening real loopback approval page; approve and preview saved prompt
    const writeOk = await registry.call(
      'muse_prompt_save',
      {
        requestId: 'req-2',
        expectedGeneration: 0,
        workspaceId: 'ws-1',
        scope: 'workspace',
        title: 'Build Check',
        body: 'Run unit tests cleanly',
        tags: ['ci'],
      },
      CONNECTOR_STRUCTURED_SINCE,
      new AbortController().signal,
    )
    expect(openedUrls.length).toBe(2)
    expect(writeOk.isError).toBe(false)
    const pending = registry.pending()
    expect(pending.length).toBe(1)
    expect(registry.decide(pending[0]!.intentId, pending[0]!.digest, true)).toBe(true)

    await host.release(registry)
    await host.close()
  })

  it('validates teamPanelDefinition schemas including orchestrator-model consistency and message variants', () => {
    const validAgent = {
      kind: 'engine' as const,
      agentId: 'meta/muse-spark',
      provider: 'meta',
      model: 'meta/muse-spark',
      pays: 'key' as const,
    }
    const validDoc = {
      intensity: 'balanced' as const,
      orchestratorModel: 'meta/muse-spark',
      orchestrator: {
        agent: validAgent,
      },
      template: 'pair' as const,
      roles: [
        {
          role: 'implementer',
          workspace: 'own-branch' as const,
          tools: ['read', 'write'] as const,
          writePaths: ['src/**'],
          report: 'summary' as const,
          delegates: [],
          exhausted: 'ask' as const,
          continueOnNext: true,
          permissionMode: 'acceptEdits',
          pool: [
            {
              id: 'entry-1',
              concurrent: 2,
              caps: [{ measure: 'tokens' as const, amount: 1000, window: 'task' as const }],
            },
          ],
        },
      ],
    }
    expect(teamEditorDocumentSchema.safeParse(validDoc).success).toBe(true)

    // Mismatched orchestratorModel vs orchestrator.agent.model must fail refine
    expect(
      teamEditorDocumentSchema.safeParse({
        ...validDoc,
        orchestratorModel: 'other/model',
      }).success,
    ).toBe(false)

    // Export schema
    expect(
      teamPanelExportSchema.safeParse({
        format: TEAM_EXPORT_FORMAT,
        version: TEAM_PANEL_EXPORT_VERSION,
        document: validDoc,
      }).success,
    ).toBe(true)

    // Offer & Slice schemas
    const offer = {
      ref: 'meta/muse-spark',
      label: 'Muse Spark',
      agent: validAgent,
      worker: true,
      toolCalling: true,
      ceiling: 4,
      controls: [
        {
          key: 'effort' as const,
          label: 'Effort',
          note: 'Reasoning effort',
          kind: 'choice' as const,
          choices: ['low', 'high'],
        },
      ],
    }
    expect(teamPanelOfferSchema.safeParse(offer).success).toBe(true)
    expect(
      teamPanelSliceSchema.safeParse({
        document: validDoc,
        offers: [offer],
        roleViews: [
          {
            role: 'implementer',
            name: 'Implementer',
            generated: 'Charter',
            allowedTools: ['read', 'write'],
            issues: [],
            warnings: [],
            reasons: {},
          },
        ],
        suggestions: [{ kind: 'roleModel', role: 'implementer', reason: 'Fast model' }],
        levelCosts: { balanced: '$0.10' },
        sample: 'feature-tests',
        preview: {
          cost: '$0.10',
          switches: '0',
          steps: [{ role: 'implementer', model: 'meta/muse-spark', switched: false }],
          unstaffed: [],
        },
        dirty: false,
        hasSavedConfiguration: true,
        issues: [],
        defaultRef: 'meta/muse-spark',
        maxWorkers: 4,
      }).success,
    ).toBe(true)

    // Discriminated union panel messages
    for (const msg of [
      { type: 'roles/template', template: 'full' },
      { type: 'roles/addRole', role: 'security-audit' },
      { type: 'roles/moveEntry', role: 'implementer', entryId: 'e1', to: 0 },
      { type: 'roles/secondaryRoles', role: 'implementer', entryId: 'e1', secondaryRoles: ['qa'] },
      { type: 'agents/merge', taskId: 't1', decision: 'merge' },
      { type: 'agents/moveTask', taskId: 't1', role: 'reviewer' },
    ]) {
      expect(teamPanelMessageSchema.safeParse(msg).success).toBe(true)
    }
    expect(teamPanelMessageSchema.safeParse({ type: 'roles/unknown' }).success).toBe(false)
  })

  it('acquires, checks restricted-mode refs, recovers abandoned owners, and releases CheckpointLease on real ShadowGit', async () => {
    const baseDir = await mkdtemp(path.join(os.tmpdir(), 'muse-ckpt-lease-'))
    tempDirs.push(baseDir)
    const storageDir = path.join(baseDir, 'storage')
    const workDir = path.join(baseDir, 'work')
    await mkdir(storageDir, { recursive: true })
    await mkdir(workDir, { recursive: true })

    const controller = new AbortController()
    const git = createGitProcess({
      platform: process.platform,
      env: process.env,
      fileExists: existsSync,
      realpath: realpathSync,
      spawn: spawnGuarded,
    })
    const shadow = new ShadowGit(
      {
        storageDir,
        top: workDir,
        platform: process.platform,
        instance: 'inst-a',
      },
      { git, env: process.env, signal: controller.signal },
    )
    await shadow.prepare()

    const log = collectingLogger([])
    const goneOwners = new Set<string>()
    const leaseA = new CheckpointLease({
      storageDir,
      instance: 'inst-a',
      now: () => 1_700_000_000_000,
      isGone: (owner) => Promise.resolve(goneOwners.has(owner)),
      log,
    })
    const leaseB = new CheckpointLease({
      storageDir,
      instance: 'inst-b',
      now: () => 1_700_000_001_000,
      isGone: (owner) => Promise.resolve(goneOwners.has(owner)),
      log,
    })
    const context = { shadow, top: workDir, prefix: '' }

    expect(await leaseA.isReserved(shadow)).toBe(false)
    expect(await leaseA.isReserved()).toBe(false)

    // Acquire by A -> reserved in git and in Restricted Mode loose ref check
    const keepA = await leaseA.acquire(context)
    expect(keepA).toBeDefined()
    expect(await leaseA.isReserved(shadow)).toBe(true)
    expect(await leaseA.isReserved()).toBe(true)

    // While A is alive, B cannot take over and A cannot re-acquire
    expect(await leaseA.acquire(context)).toBeUndefined()
    expect(await leaseB.acquire(context)).toBeUndefined()

    // Once inst-a is gone, B recovers the abandoned lease and acquires cleanly
    goneOwners.add('inst-a')
    const keepB = await leaseB.acquire(context)
    expect(keepB).toBeDefined()
    expect(keepB).not.toBe(keepA)

    await leaseB.release(shadow, keepB!)
    expect(await leaseB.isReserved(shadow)).toBe(false)
    expect(await leaseB.isReserved()).toBe(false)

    // Restricted Mode also flags packed-refs presence without invoking Git
    await writeFile(path.join(storageDir, 'shadow.git', 'packed-refs'), '# pack-refs\n', 'utf8')
    expect(await leaseB.isReserved()).toBe(true)
  })
})
