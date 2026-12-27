// Real-code workflow coverage for src/core/orchestration/playbookIntegration.ts,
// src/core/orchestration/panelPlaybook.ts, src/core/orchestration/playbookBrief.ts,
// src/core/orchestration/panelLanes.ts, and src/core/orchestration/playbook/outcomes.ts
// over a real git repo and FilePlaybookJournal on disk (zero mocks).
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PLAYBOOK_FINDING_CLASSES } from '../../src/shared/constants'
import type {
  PlaybookBoard,
  PlaybookLane,
  PlaybookModule,
  PlaybookWhyNote,
} from '../../src/shared/playbook'
import { bounded, conversationAgent, moduleKeyOf } from '../../src/core/orchestration/panelLanes'
import { PanelPlaybook, reviewBlocks } from '../../src/core/orchestration/panelPlaybook'
import {
  PlaybookIntegration,
  PlaybookRefusedError,
  type PlaybookWork,
} from '../../src/core/orchestration/playbookIntegration'
import { createFileJournalPolicy } from '../../src/core/orchestration/playbook/policy'

describe('PlaybookIntegration, PanelPlaybook, and real FilePlaybookJournal orchestration workflows', () => {
  let root = ''
  let dataDir = ''
  let workspaceDir = ''
  let headCommit = ''

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'muse-playbook-wf-'))
    dataDir = path.join(root, 'agent-data')
    workspaceDir = path.join(root, 'workspace')
    await mkdir(path.join(workspaceDir, 'src', 'core', 'demo'), { recursive: true })
    await mkdir(path.join(workspaceDir, 'src', 'shared'), { recursive: true })
    await writeFile(
      path.join(workspaceDir, 'src', 'core', 'demo', 'mod.ts'),
      'export const x = 1\n',
      'utf8',
    )
    await writeFile(
      path.join(workspaceDir, 'src', 'shared', 'contracts.ts'),
      'export const contract = 1\n',
      'utf8',
    )
    const git = (args: readonly string[]) =>
      execFileSync('git', args, { cwd: workspaceDir, encoding: 'utf8', windowsHide: true }).trim()
    git(['init', '-b', 'main'])
    git(['config', 'user.email', 'playbook-test@example.com'])
    git(['config', 'user.name', 'Playbook Test'])
    git(['add', '.'])
    git(['commit', '-m', 'init'])
    headCommit = git(['rev-parse', 'HEAD'])
  })

  afterAll(async () => {
    if (root !== '') {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('orders lanes, starts/verifies/completes PlaybookWork, gates checks/releases, and runs PanelPlaybook dispatch/review', async () => {
    expect(moduleKeyOf('src/core/demo/mod.ts')).toBe('src/core/demo')
    expect(moduleKeyOf('README.md')).toBe('README.md')
    expect(bounded('short-id')).toBe('short-id')
    expect(bounded('x'.repeat(200))).toMatch(/^[a-f0-9]{64}$/)
    expect(conversationAgent('sess-1')).toBe('conversation:sess-1')

    const validBlockJson = JSON.stringify({
      findings: [],
      coverage: [...PLAYBOOK_FINDING_CLASSES],
    })
    const parsedBlocks = reviewBlocks(`Summary\n\`\`\`muse-review\n${validBlockJson}\n\`\`\`\n`)
    expect(parsedBlocks).toHaveLength(1)
    expect(() => reviewBlocks('```muse-review\n{not-valid}\n```')).toThrow()

    const nowMs = 1_700_000_000_000
    const mod: PlaybookModule = {
      id: 'mod-demo',
      key: 'src/core/demo',
      files: ['src/core/demo/mod.ts'],
      source: 'lane',
    }
    const lane0: PlaybookLane = {
      milestoneId: 'M129',
      id: '0',
      kind: 'contracts',
      module: {
        id: 'mod-contracts',
        key: 'src/shared',
        files: ['src/shared/contracts.ts'],
        source: 'lane',
      },
      starts: [],
      estimateHours: 1,
      merged: true,
      reviewed: true,
      addsTestsOrGates: false,
      drills: [],
      integrationTrunk: 'main',
      mergedTrunks: ['main'],
    }
    const laneA: PlaybookLane = {
      milestoneId: 'M129',
      id: 'A',
      kind: 'patch',
      module: mod,
      starts: ['0'],
      estimateHours: 2,
      merged: false,
      reviewed: false,
      addsTestsOrGates: false,
      drills: [],
      integrationTrunk: 'main',
      mergedTrunks: ['main'],
    }
    const board: PlaybookBoard = {
      lanes: [lane0, laneA],
      mergedPrerequisites: ['M129:0'],
      workers: [{ id: 'worker-1', available: true }],
      hasCi: true,
    }

    const notes: PlaybookWhyNote[] = []
    const hookOutputs: string[] = []
    const failures: unknown[] = []
    const policy = createFileJournalPolicy(
      {
        agentDataFolder: dataDir,
        workspaceFolder: workspaceDir,
        teamId: 'team-wf',
        laneId: 'A',
        now: () => nowMs,
      },
      {
        authorizeOverride: () => false,
        drillRequirements: { guards: () => [] },
        checkAdmission: { admit: () => true },
        hookAdmission: {
          admit: () => true,
          runContained: (effect, options) =>
            spawnSync(effect.command, effect.args, { ...options, encoding: 'buffer' }),
        },
      },
    )

    const integration = new PlaybookIntegration(
      policy,
      { readBoard: () => board },
      {
        note: (n) => {
          notes.push(n)
        },
        offerRedesign: () => undefined,
        hookOutput: (o) => {
          hookOutputs.push(o)
        },
        failure: (e) => {
          failures.push(e)
        },
      },
    )

    // 1. pick() selects lane A after prerequisite M129:0 is merged
    const picked = integration.pick()
    expect(picked?.id).toBe('A')

    // 2. check() runs admitted check with selected target
    const checkTarget = await integration.check(
      { id: 'unit-tests', heavy: false, fullGate: false },
      (target) => Promise.resolve(target),
    )
    expect(checkTarget).toBeDefined()

    // 3. PanelPlaybook dispatch runs start -> recordDispatch -> effect -> waitForCompletion -> verify -> finish
    let repoConfig = 'branch=main'
    const recordedDispatches: string[] = []
    const drifts: string[] = []
    const workSpec: PlaybookWork = {
      id: 'work-1',
      module: mod,
      lane: { milestoneId: 'M129', id: 'A' },
      refs: ['refs/heads/main'],
      requester: { agentId: 'worker-a', teamId: 'team-wf' },
      brief: {
        objective: 'Add real-code tests',
        scope: ['src/core/demo/mod.ts'],
        acceptance: ['tests pass'],
        baseCommit: headCommit,
      },
      commands: [],
    }

    const panel = new PanelPlaybook(integration, {
      dispatch: () => workSpec,
      review: () => ({
        module: mod,
        agents: {
          implementerId: 'worker-a',
          reviewerId: conversationAgent('sess-main'),
          implementerSessionId: 'sess-w1',
          reviewerSessionId: 'sess-main',
        },
      }),
      reviewParts: (parts) => parts,
      waitForCompletion: () => Promise.resolve(),
      stopReview: () => undefined,
      recordDispatch: (workId) => {
        recordedDispatches.push(workId)
      },
      snapshotRepositoryConfig: () => repoConfig,
      recordRepositoryDrift: (workId) => {
        drifts.push(workId)
      },
    })

    const dispatchRes = await panel.dispatch('subagent', 'sess-main', 'worker-a', (_sig, brief) => {
      expect(brief.text).toContain('Add real-code tests')
      return Promise.resolve('done-ok')
    })
    expect(dispatchRes).toBe('done-ok')
    expect(recordedDispatches).toHaveLength(1)

    // 4. Repository config drift during dispatch records drift and fails closed
    await expect(
      panel.dispatch('subagent', 'sess-main', 'worker-a', () => {
        repoConfig = 'branch=tampered'
        return Promise.resolve('should-fail')
      }),
    ).rejects.toThrow()
    expect(drifts).toHaveLength(1)

    // 5. PanelPlaybook review binds turn, observes muse-review block, settles via afterReview
    const review = panel.review('sess-main', ['src\\core\\demo\\mod.ts'])
    expect(review.isClosed).toBe(false)
    expect(review.parts([{ type: 'text', text: 'Review this diff' }])).toHaveLength(1)
    review.bind('turn-r1')
    review.observe({
      type: 'itemCompleted',
      item: {
        itemId: 'item-1',
        turnId: 'turn-r1',
        kind: 'agentMessage',
        status: 'completed',
        text: `\`\`\`muse-review\n${validBlockJson}\n\`\`\``,
      },
    })
    review.observe({ type: 'turnCompleted', turnId: 'turn-r1', terminal: 'completed' })
    expect(review.isClosed).toBe(true)

    // 6. release() runs through policy and verifies empty residual register
    let didRelease = false
    integration.release('M129', () => {
      didRelease = true
    })
    expect(didRelease).toBe(true)

    // Refusing blank work id throws cleanly
    expect(() => integration.start({ ...workSpec, id: ' '.repeat(3) })).toThrow()
    expect(notes.length).toBeGreaterThan(0)
    expect(hookOutputs).toEqual([])
    expect(failures).toEqual([])
    expect(PlaybookRefusedError.name).toBe('PlaybookRefusedError')
  })
})
