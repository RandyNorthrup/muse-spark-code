// M131 (PLAN.md D266): release roles, project narrowing, report shapes,
// playbook release loops (converging fix rounds, real-git ancestry discipline,
// merge splitting, verify-the-verdict, not-taken records), and M102 real-use ledger.
// Real code and real git repositories only (AGENTS.md Rule 3).

import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { builtinRoleFile, builtinRoles } from '../../src/core/team/builtInRoles'
import { buildTeamCharter } from '../../src/core/team/charter'
import { loadRoles, parseRoleFile } from '../../src/core/team/roles'
import { buildRosterStable } from '../../src/core/team/roster'
import { createTeamHostService } from '../../src/core/team/teamHost'
import type { TeamCardItem, TeamWorkerPort } from '../../src/core/team/teamHostService'
import { isCommitAncestor, TeamMergeError } from '../../src/core/team/teamMerge'
import { TeamGitError, type TeamGit } from '../../src/core/team/teamGit'
import { resolveTeamToolset } from '../../src/core/team/toolsets'
import {
  commitTaskBranch,
  publishTaskRef,
  resolveBaseCommit,
  startTeamWorkspace,
} from '../../src/core/team/teamWorkspaces'
import { resolveWorkerReport } from '../../src/core/team/workers/engineWorker'
import {
  enforceReportShape,
  extractTeamReport,
  parseVerdictLine,
  reportForStop,
  validateReportForShape,
} from '../../src/core/team/workers/report'
import { fileContextIo } from '../../src/host/backend/contextIo'
import {
  advanceFixRound,
  buildReReviewBrief,
  checkCandidateAncestry,
  classifyReleaseMergeFiles,
  orderReleaseCandidates,
  recordNotTaken,
  splitMergeShares,
  startFixRoundLoop,
  verifyVerdictAgainstTrees,
  type ReleaseCandidate,
} from '../../src/core/orchestration/playbook/releaseLoops'
import {
  admitRealUseRun,
  settleRealUseRun,
} from '../../src/core/orchestration/playbook/realUseLedger'
import {
  TEAM_BUILTIN_ROLE_IDS,
  TEAM_ROLE_TOOLSETS,
  TEAM_TOOL_GROUPS,
  TEAM_TOOL_GROUP_TOOLS,
  USAGE_JOURNAL_VERSION,
} from '../../src/shared/constants'
import type { TeamSnapshot } from '../../src/shared/team'
import { TEAM_WORKSPACE_KEYS } from '../../src/shared/teamConversation'
import { teamWorkerSchema } from '../../src/shared/teamView'
import { Usd } from '../../src/shared/usd'
import { usageRecordSchema, type UsageRecord } from '../../src/shared/usageJournal'
import { enginePortsWithoutWorker } from './helpers/realTeamGit'
import { fixtureGit } from './helpers/teamLandingFixture'
import {
  fileState,
  initRigFolders,
  realServiceDeps,
  storedTaskOf,
  toolContext,
} from './helpers/teamRealRig'

const execFileAsync = promisify(execFile)
const ALL_TOOLS = TEAM_TOOL_GROUPS.flatMap((group) => TEAM_TOOL_GROUP_TOOLS[group])
const tempDirs: string[] = []

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) await rm(dir, { recursive: true, force: true })
  }
})

const runRealGit: TeamGit = async (args, cwd) => {
  try {
    const { stdout } = await execFileAsync('git', [...args], {
      cwd,
      encoding: 'buffer',
      windowsHide: true,
    })
    return new Uint8Array(stdout)
  } catch (error: unknown) {
    const exitCode =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'number'
        ? error.code
        : 1
    const rawStderr =
      typeof error === 'object' && error !== null && 'stderr' in error ? error.stderr : ''
    let stderr = ''
    if (Buffer.isBuffer(rawStderr)) stderr = rawStderr.toString('utf8')
    else if (typeof rawStderr === 'string') stderr = rawStderr
    throw new TeamGitError(exitCode, stderr, args[0] ?? 'git')
  }
}

async function gitText(cwd: string, args: readonly string[]): Promise<string> {
  return new TextDecoder().decode(await runRealGit(args, cwd)).trim()
}

async function makeTempGitRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'muse-m131-'))
  tempDirs.push(dir)
  await runRealGit(['init', '-b', 'main'], dir)
  await runRealGit(['config', 'user.email', 'test@example.com'], dir)
  await runRealGit(['config', 'user.name', 'Muse Test'], dir)
  await writeFile(path.join(dir, 'base.txt'), 'base\n', 'utf8')
  await runRealGit(['add', 'base.txt'], dir)
  await runRealGit(['commit', '-m', 'base'], dir)
  return dir
}

function makeReportFence(payload: Record<string, unknown>): string {
  return ['```muse-team-report', JSON.stringify(payload), '```'].join('\n')
}

function roleEnvironment() {
  return {
    kind: 'known' as const,
    value: {
      session: {
        offered: ALL_TOOLS,
        delegates: [],
        webSearchAllowed: true,
        imagesAllowed: true,
      },
      approvalMode: 'allowAll' as const,
      ceilings: [],
      allowances: {},
    },
  }
}

async function writeProjectRoleWorkspace(
  roleId: string,
  agentMarkdown: string,
): Promise<{ readonly workspace: string; readonly agentsDir: string }> {
  const workspace = await realpath(await mkdtemp(path.join(tmpdir(), 'muse-m131-roles-')))
  tempDirs.push(workspace)
  const agentsDir = path.join(workspace, '.agents', 'agents')
  const roleDir = path.join(agentsDir, roleId)
  await mkdir(roleDir, { recursive: true })
  await writeFile(path.join(roleDir, 'AGENT.md'), agentMarkdown, 'utf8')
  return { workspace, agentsDir }
}

function makeUsageRecord(
  overrides: Partial<UsageRecord> & { id: string; at: number },
): UsageRecord {
  return usageRecordSchema.parse({
    v: USAGE_JOURNAL_VERSION,
    type: 'usage',
    day: '2026-12-09',
    timezoneOffsetMins: 0,
    client: 'cli',
    backend: 'modelApi',
    provider: 'meta',
    startedAt: overrides.at,
    model: 'muse-spark-1.3-contributor',
    kind: 'worker',
    tokens: { input: 1000, output: 200 },
    cost: { usd: '0.0025', certainty: 'computed' },
    outcome: 'completed',
    ...overrides,
  })
}

const RELEASE_ROLES = [
  'merge-share',
  'fix-round',
  'branch-review',
  'real-use',
  'suite-triage',
  'test-truth-audit',
  'security-audit',
  'notes-truth',
] as const

describe('M131 release roles and project narrowing', () => {
  it('loads, validates, charters and round-trips all eight release roles', () => {
    const roles = builtinRoles()
    expect(roles.map((role) => role.id)).toEqual([...TEAM_BUILTIN_ROLE_IDS])
    const byId = new Map(roles.map((role) => [role.id, role]))
    for (const id of RELEASE_ROLES) {
      const role = byId.get(id)
      expect(role).toBeDefined()
      if (role === undefined) continue
      const parsed = parseRoleFile(builtinRoleFile(id))
      expect(parsed.ok).toBe(true)
      const toolset = resolveTeamToolset(
        { groups: TEAM_ROLE_TOOLSETS[id], writePaths: role.writePaths },
        { offered: ALL_TOOLS, webSearchAllowed: true, imagesAllowed: true, delegates: [] },
      )
      const charter = buildTeamCharter(role, toolset)
      expect(charter.charter).toContain(`You are the \`${id}\` worker`)
      expect(charter.charter).toContain('Hand back: one fenced block tagged `muse-team-report`')
    }
    expect(byId.get('branch-review')?.workspace).toBe('review-fix')
    expect(byId.get('branch-review')?.report).toBe('verdict')
    expect(byId.get('merge-share')?.report).toBe('share')
    expect(byId.get('fix-round')?.report).toBe('fix')
    expect(byId.get('real-use')?.report).toBe('real-use')
    expect(byId.get('suite-triage')?.report).toBe('triage')
    expect(byId.get('test-truth-audit')?.workspace).toBe('read-only')
    expect(byId.get('security-audit')?.workspace).toBe('read-only')
    expect(byId.get('notes-truth')?.workspace).toBe('read-only')
    expect(byId.get('notes-truth')?.report).toBe('verdict')
  })

  it('refuses project copies that widen workspace or tools of release roles, while allowing narrowing', async () => {
    // Widening read-only security-audit to own-branch must refuse using real temp files and fileContextIo.
    const ws1 = await writeProjectRoleWorkspace(
      'security-audit',
      '---\nname: Security Audit\ndescription: Widened\nworkspace: own-branch\ntools: read_file, edit_file\n---\n\nAudit.\n',
    )
    const widenedReadOnly = await loadRoles(
      { io: fileContextIo, platform: process.platform },
      [{ source: 'project', directory: ws1.agentsDir, confineTo: ws1.workspace }],
      { trustedWorkspace: true, inputs: roleEnvironment() },
    )
    expect(widenedReadOnly.snapshot).toMatchObject({
      kind: 'unknown',
      issue: 'widening',
      id: 'security-audit',
    })

    // Widening own-branch fix-round to review-fix must refuse.
    const ws2 = await writeProjectRoleWorkspace(
      'fix-round',
      '---\nname: Fix Round\ndescription: Widened\nworkspace: review-fix\ntools: read_file\n---\n\nFix.\n',
    )
    const widenedToReviewFix = await loadRoles(
      { io: fileContextIo, platform: process.platform },
      [{ source: 'project', directory: ws2.agentsDir, confineTo: ws2.workspace }],
      { trustedWorkspace: true, inputs: roleEnvironment() },
    )
    expect(widenedToReviewFix.snapshot).toMatchObject({
      kind: 'unknown',
      issue: 'widening',
      id: 'fix-round',
    })

    // Widening suite-triage with web_search must refuse.
    const ws3 = await writeProjectRoleWorkspace(
      'suite-triage',
      '---\nname: Suite Triage\ndescription: Widened\nworkspace: own-branch\ntools: read_file, web_search\n---\n\nTriage.\n',
    )
    const widenedTools = await loadRoles(
      { io: fileContextIo, platform: process.platform },
      [{ source: 'project', directory: ws3.agentsDir, confineTo: ws3.workspace }],
      { trustedWorkspace: true, inputs: roleEnvironment() },
    )
    expect(widenedTools.snapshot).toMatchObject({
      kind: 'unknown',
      issue: 'widening',
      id: 'suite-triage',
    })

    // Narrowing branch-review from review-fix to read-only must succeed.
    const ws4 = await writeProjectRoleWorkspace(
      'branch-review',
      '---\nname: Branch Review\ndescription: Narrowed\nworkspace: read-only\ntools: read_file, list_files\nreport: verdict\n---\n\nRead only review.\n',
    )
    const narrowedBranchReview = await loadRoles(
      { io: fileContextIo, platform: process.platform },
      [{ source: 'project', directory: ws4.agentsDir, confineTo: ws4.workspace }],
      { trustedWorkspace: true, inputs: roleEnvironment() },
    )
    expect(narrowedBranchReview.snapshot.kind).toBe('known')
    const resolved = narrowedBranchReview.roles.find((role) => role.id === 'branch-review')
    expect(resolved?.workspace).toBe('read-only')
    expect(resolved?.tools).toEqual(['read_file', 'list_files'])
  })
})

describe('M131 five report shapes, verdict lines, roster and Agent map schema', () => {
  it('validates all five new report shapes and rejects malformed invariants', () => {
    const validVerdict = extractTeamReport(
      makeReportFence({ status: 'done', summary: 'Clean.', verdict: 'mergeable' }),
    )
    expect(validVerdict.ok).toBe(true)
    if (validVerdict.ok) {
      expect(validateReportForShape('verdict', validVerdict.report)).toEqual({ ok: true })
    }

    const badMergeable = extractTeamReport(
      makeReportFence({
        status: 'done',
        summary: 'Contradictory.',
        verdict: 'mergeable',
        blockingFindings: [{ file: 'src/a.ts', line: 5, title: 'Bug' }],
      }),
    )
    expect(badMergeable.ok).toBe(true)
    if (badMergeable.ok) {
      expect(validateReportForShape('verdict', badMergeable.report)).toEqual({
        ok: false,
        reason: 'mergeable-with-blocking-findings',
      })
    }

    const badNotMergeable = extractTeamReport(
      makeReportFence({ status: 'done', summary: 'No reasons.', verdict: 'not mergeable' }),
    )
    expect(badNotMergeable.ok).toBe(true)
    if (badNotMergeable.ok) {
      expect(validateReportForShape('verdict', badNotMergeable.report)).toEqual({
        ok: false,
        reason: 'not-mergeable-without-blocking-findings',
      })
    }

    const validShare = extractTeamReport(
      makeReportFence({
        status: 'done',
        summary: 'Joined share 1.',
        share: {
          shareId: 'share-1',
          candidates: ['pr-101', 'pr-102'],
          baseCommit: '1234567',
          regeneratedFiles: ['ROADMAP.md'],
          conflictResolutions: [{ file: 'src/a.ts', keptBothSides: true, note: 'Kept both' }],
          excludedAncestryChecked: true,
        },
      }),
    )
    expect(validShare.ok).toBe(true)
    if (validShare.ok) {
      expect(validateReportForShape('share', validShare.report)).toEqual({ ok: true })
    }

    const droppedConflictSide = extractTeamReport(
      makeReportFence({
        status: 'done',
        summary: 'Dropped ours.',
        share: {
          shareId: 'share-1',
          candidates: ['pr-101'],
          baseCommit: '1234567',
          conflictResolutions: [{ file: 'src/a.ts', keptBothSides: false, note: 'Overwrote' }],
          excludedAncestryChecked: true,
        },
      }),
    )
    expect(droppedConflictSide.ok).toBe(true)
    if (droppedConflictSide.ok) {
      expect(validateReportForShape('share', droppedConflictSide.report)).toEqual({
        ok: false,
        reason: 'conflict-dropped-side',
      })
    }

    const validFix = extractTeamReport(
      makeReportFence({
        status: 'done',
        summary: 'Fixed P1.',
        fix: {
          round: 1,
          addressedFindings: [{ findingId: 'f1', disposition: 'fixed', evidence: 'commit abc' }],
          fixRange: 'aaa1111..bbb2222',
          checksRun: [{ command: 'npm run lint', passed: true }],
        },
      }),
    )
    expect(validFix.ok).toBe(true)
    if (validFix.ok) {
      expect(validateReportForShape('fix', validFix.report)).toEqual({ ok: true })
    }

    // Triage MUST refuse skippedAnyTest: true or widenedAnyTimeout: true at the zod boundary.
    const skippedTriage = extractTeamReport(
      makeReportFence({
        status: 'done',
        summary: 'Skipped flaky test.',
        triage: {
          failingTests: ['test/a.test.ts'],
          rootCause: 'Race',
          reproductionCommand: 'npx vitest run test/a.test.ts',
          skippedAnyTest: true,
          widenedAnyTimeout: false,
        },
      }),
    )
    expect(skippedTriage.ok).toBe(false)

    const validTriage = extractTeamReport(
      makeReportFence({
        status: 'done',
        summary: 'Fixed root cause.',
        triage: {
          failingTests: ['test/a.test.ts'],
          rootCause: 'Unbounded DOM rects',
          fixApplied: 'Coalesced runs',
          reproductionCommand: 'npx vitest run test/a.test.ts',
          skippedAnyTest: false,
          widenedAnyTimeout: false,
        },
      }),
    )
    expect(validTriage.ok).toBe(true)
    if (validTriage.ok) {
      expect(validateReportForShape('triage', validTriage.report)).toEqual({ ok: true })
    }

    expect(parseVerdictLine('Review complete.\nVerdict: mergeable\n')).toBe('mergeable')
    expect(parseVerdictLine('Draft.\nVerdict: mergeable\nWait.\nVerdict: not mergeable')).toBe(
      'not mergeable',
    )
    expect(parseVerdictLine('Looks good overall.')).toBeUndefined()
  })

  it('surfaces reportShape and verdict on roster and Agent map schemas', () => {
    const stable = buildRosterStable([
      {
        roleId: 'branch-review',
        workspaceMode: 'review-fix',
        reportShape: 'verdict',
        toolGroups: ['read', 'checks', 'report'],
        pool: [],
        exhaustedPolicy: 'ask',
        whenToUse: 'Review candidate branch.',
      },
    ])
    expect(stable).toContain('- branch-review (review-fix; read, checks, report; report: verdict)')

    const parsedWorker = teamWorkerSchema.safeParse({
      taskId: 't-1',
      brief: 'Review PR #308',
      status: 'done',
      reportShape: 'verdict',
      verdict: 'mergeable',
    })
    expect(parsedWorker.success).toBe(true)
  })
})

describe('M131 playbook release loops and real-git ancestry discipline', () => {
  it('runs a converging fix-round loop to verified mergeable verdict and enforces independent review', () => {
    const loop0 = startFixRoundLoop('pr-308')
    const round1Report = {
      status: 'done' as const,
      summary: 'Found one blocking issue.',
      verdict: 'not mergeable' as const,
      blockingFindings: [{ file: 'src/a.ts', line: 12, severity: 'P1', title: 'Missing guard' }],
    }

    // Same agent reviewing its own code is refused.
    expect(
      advanceFixRound(loop0, {
        implementerId: 'agent-a',
        reviewerId: 'agent-a',
        fixRange: '1111111..2222222',
        reviewReport: round1Report,
        coveredTrees: [],
        patchRoundsMax: 0,
      }),
    ).toEqual({ ok: false, reason: 'reviewer-same-as-implementer' })

    // Round 1 produces not mergeable + re-review brief naming prior findings and fix range.
    const step1 = advanceFixRound(loop0, {
      implementerId: 'agent-a',
      reviewerId: 'agent-b',
      fixRange: '1111111..2222222',
      reviewReport: round1Report,
      coveredTrees: [],
      patchRoundsMax: 0,
    })
    expect(step1.ok).toBe(true)
    if (!step1.ok) return
    expect(step1.state.status).toBe('open')
    expect(step1.nextReReviewBrief).toContain('pr-308')
    expect(step1.nextReReviewBrief).toContain('1111111..2222222')
    expect(step1.nextReReviewBrief).toContain('src/a.ts:12: Missing guard')

    const cleanReport = {
      status: 'done' as const,
      summary: 'All checks verified.',
      verdict: 'mergeable' as const,
    }

    // Verify-the-verdict refuses mergeable when a covered tree has a stale head or failing check.
    const unverified = advanceFixRound(step1.state, {
      implementerId: 'agent-a',
      reviewerId: 'agent-b',
      fixRange: '2222222..3333333',
      reviewReport: cleanReport,
      coveredTrees: [
        {
          treeId: 'root',
          expectedHead: '3333333',
          checks: [{ command: 'npm test', head: '2222222', exitCode: 0 }],
        },
      ],
      patchRoundsMax: 0,
    })
    expect(unverified.ok).toBe(false)
    if (!unverified.ok) expect(unverified.reason).toBe('verdict-unverified')

    // Once every covered tree passes at the exact head, the loop converges.
    const step2 = advanceFixRound(step1.state, {
      implementerId: 'agent-a',
      reviewerId: 'agent-b',
      fixRange: '2222222..3333333',
      reviewReport: cleanReport,
      coveredTrees: [
        {
          treeId: 'root',
          expectedHead: '3333333',
          checks: [{ command: 'npm test', head: '3333333', exitCode: 0 }],
        },
        {
          treeId: 'acp',
          expectedHead: '3333333',
          checks: [{ command: 'npm run build', head: '3333333', exitCode: 0 }],
        },
      ],
      patchRoundsMax: 0,
    })
    expect(step2.ok).toBe(true)
    if (!step2.ok) return
    expect(step2.state.status).toBe('converged')
    expect(step2.state.verifiedTrees).toEqual(['root', 'acp'])

    // Respects the user's own patchRoundsMax when set > 0.
    const capped = advanceFixRound(step1.state, {
      implementerId: 'agent-a',
      reviewerId: 'agent-b',
      fixRange: '2222222..4444444',
      reviewReport: round1Report,
      coveredTrees: [],
      patchRoundsMax: 1,
    })
    expect(capped.ok).toBe(true)
    if (capped.ok) expect(capped.state.status).toBe('redesignRequired')

    // Standalone verifyVerdictAgainstTrees refuses empty trees and non-zero exit codes.
    expect(verifyVerdictAgainstTrees([]).ok).toBe(false)
    expect(
      verifyVerdictAgainstTrees([
        {
          treeId: 'root',
          expectedHead: 'abc1234',
          checks: [{ command: 'npm run lint', head: 'abc1234', exitCode: 1 }],
        },
      ]).ok,
    ).toBe(false)
  })

  it('orders late candidates, splits disjoint merge shares, classifies generated files and refuses excluded git ancestry', async () => {
    const repo = await makeTempGitRepo()
    const baseSha = await gitText(repo, ['rev-parse', 'HEAD'])

    // Create an excluded experimental branch.
    await runRealGit(['checkout', '-b', 'exp-excluded', baseSha], repo)
    await writeFile(path.join(repo, 'exp.txt'), 'excluded\n', 'utf8')
    await runRealGit(['add', 'exp.txt'], repo)
    await runRealGit(['commit', '-m', 'excluded work'], repo)
    const excludedSha = await gitText(repo, ['rev-parse', 'HEAD'])

    // Candidate contaminated by excluded branch ancestry.
    await runRealGit(['checkout', '-b', 'cand-bad', excludedSha], repo)
    await writeFile(path.join(repo, 'bad.txt'), 'derived from excluded\n', 'utf8')
    await runRealGit(['add', 'bad.txt'], repo)
    await runRealGit(['commit', '-m', 'contaminated candidate'], repo)
    const contaminatedSha = await gitText(repo, ['rev-parse', 'HEAD'])

    // Clean candidate branching directly from main.
    await runRealGit(['checkout', '-b', 'cand-clean', baseSha], repo)
    await writeFile(path.join(repo, 'clean.txt'), 'clean\n', 'utf8')
    await runRealGit(['add', 'clean.txt'], repo)
    await runRealGit(['commit', '-m', 'clean candidate'], repo)
    const cleanSha = await gitText(repo, ['rev-parse', 'HEAD'])

    expect(await isCommitAncestor(runRealGit, repo, excludedSha, contaminatedSha)).toBe(true)
    expect(await isCommitAncestor(runRealGit, repo, excludedSha, cleanSha)).toBe(false)
    await expect(isCommitAncestor(runRealGit, repo, 'not-a-sha', cleanSha)).rejects.toBeInstanceOf(
      TeamMergeError,
    )

    const candidates: ReleaseCandidate[] = [
      {
        id: 'pr-110',
        number: 110,
        branch: 'feat/c',
        headSha: cleanSha,
        baseSha,
        files: ['src/c.ts'],
      },
      {
        id: 'pr-105',
        number: 105,
        branch: 'feat/a',
        headSha: cleanSha,
        baseSha,
        files: ['src/a.ts'],
      },
      {
        id: 'pr-108',
        number: 108,
        branch: 'feat/b',
        headSha: cleanSha,
        baseSha,
        dependsOn: ['pr-105'],
        files: ['src/a.ts', 'src/b.ts'],
      },
      {
        id: 'pr-109',
        number: 109,
        branch: 'cand-bad',
        headSha: contaminatedSha,
        baseSha,
        files: ['bad.txt'],
      },
    ]

    const { ordered, held } = orderReleaseCandidates(candidates)
    expect(held).toEqual([])
    expect(ordered.map((c) => c.id)).toEqual(['pr-105', 'pr-108', 'pr-109', 'pr-110'])

    const excluded = [{ branch: 'exp-excluded', sha: excludedSha }]
    const isAncestor = (anc: string, desc: string) => isCommitAncestor(runRealGit, repo, anc, desc)
    const admitted: ReleaseCandidate[] = []
    let notTaken: ReturnType<typeof recordNotTaken> = []
    for (const candidate of ordered) {
      const check = await checkCandidateAncestry(candidate, excluded, isAncestor, 1_700_000_000)
      if (check.ok) {
        admitted.push(candidate)
      } else {
        notTaken = recordNotTaken(notTaken, check.notTaken)
      }
    }
    expect(admitted.map((c) => c.id)).toEqual(['pr-105', 'pr-108', 'pr-110'])
    expect(notTaken).toHaveLength(1)
    const firstNotTaken = notTaken[0]
    expect(firstNotTaken?.candidateId).toBe('pr-109')
    expect(firstNotTaken?.excludedAncestry).toEqual({ branch: 'exp-excluded', sha: excludedSha })
    if (firstNotTaken !== undefined) {
      expect(() => recordNotTaken(notTaken, firstNotTaken)).toThrow('already recorded as not taken')
    }

    const shares = splitMergeShares(admitted)
    expect(shares).toHaveLength(2)
    expect(shares[0]?.candidates.map((c) => c.id)).toEqual(['pr-105', 'pr-108'])
    expect(shares[1]?.candidates.map((c) => c.id)).toEqual(['pr-110'])

    const classified = classifyReleaseMergeFiles([
      'src/a.ts',
      'ROADMAP.md',
      'docs/ide-compatibility/host-api.md',
      'docs/reference/index.md',
    ])
    expect(classified.merge).toEqual(['src/a.ts'])
    expect(classified.regenerate).toEqual([
      { file: 'ROADMAP.md', command: 'npm run roadmap:generate' },
      {
        file: 'docs/ide-compatibility/host-api.md',
        command: 'npm run check:host-api -- --write',
      },
      { file: 'docs/reference/index.md', command: 'npm run reference:generate' },
    ])

    const brief = buildReReviewBrief({
      candidateId: 'pr-105',
      fixRange: `${baseSha.slice(0, 7)}..${cleanSha.slice(0, 7)}`,
      priorFindings: [{ file: 'src/a.ts', line: 7, severity: 'P2', title: 'Handle empty input' }],
    })
    expect(brief).toContain('Verdict: mergeable')
    expect(brief).toContain('[P2] src/a.ts:7: Handle empty input')
  })
})

describe('M131 real-use ledger (Lane V) over M102 usage journal records', () => {
  it('refuses unknown model tiers, mismatched tiers, dirty workspaces and non-positive caps', () => {
    const basePlan = {
      packedArtifact: 'muse-spark-code-0.19.3.vsix',
      workspaceClean: true,
      modelId: 'muse-spark-1.3-contributor',
      tier: 'contributor',
      statedCallCap: 2,
      statedUsdCap: Usd.from('0.05').toAmount(),
      startedAt: 1000,
    }

    expect(admitRealUseRun({ ...basePlan, workspaceClean: false }, [])).toEqual({
      ok: false,
      reason: 'workspace-not-clean',
    })
    expect(admitRealUseRun({ ...basePlan, statedUsdCap: Usd.from('0').toAmount() }, [])).toEqual({
      ok: false,
      reason: 'usd-cap-must-be-positive',
    })
    expect(admitRealUseRun({ ...basePlan, modelId: 'unknown-unlisted-model' }, [])).toEqual({
      ok: false,
      reason: 'unknown-model-tier',
    })
    expect(admitRealUseRun({ ...basePlan, tier: 'standard' }, [])).toEqual({
      ok: false,
      reason: 'model-tier-mismatch',
    })
  })

  it('reconciles actual calls and exact USD strictly from post-admission M102 journal rows', () => {
    const preBaseline = makeUsageRecord({ id: 'pre-1', at: 900 })
    const admitted = admitRealUseRun(
      {
        packedArtifact: 'muse-spark-code-0.19.3.vsix',
        workspaceClean: true,
        modelId: 'muse-spark-1.3-contributor',
        tier: 'contributor',
        statedCallCap: 2,
        statedUsdCap: Usd.from('0.01').toAmount(),
        startedAt: 1000,
      },
      [preBaseline],
    )
    expect(admitted.ok).toBe(true)
    if (!admitted.ok) return

    const call1 = makeUsageRecord({
      id: 'run-1',
      at: 1050,
      cost: { usd: Usd.from('0.0025').toAmount(), certainty: 'computed' },
    })
    const call2 = makeUsageRecord({
      id: 'run-2',
      at: 1100,
      cost: { usd: Usd.from('0.0035').toAmount(), certainty: 'computed' },
    })
    const settled = settleRealUseRun(admitted.admission, [preBaseline, call1, call2], 2)
    expect(settled).toEqual({
      ok: true,
      modelId: 'muse-spark-1.3-contributor',
      tier: 'contributor',
      statedCallCap: 2,
      statedUsdCap: '0.01',
      actualCalls: 2,
      actualUsd: '0.006',
      callCapExceeded: false,
      usdCapExceeded: false,
      reportMismatch: false,
      recordIds: ['run-1', 'run-2'],
    })

    // Detect worker under-reporting vs M102 journal.
    const mismatch = settleRealUseRun(admitted.admission, [preBaseline, call1, call2], 1)
    expect(mismatch.ok).toBe(false)
    expect(mismatch.reportMismatch).toBe(true)

    // Detect call cap and USD cap exceedance.
    const call3 = makeUsageRecord({
      id: 'run-3',
      at: 1200,
      cost: { usd: Usd.from('0.005').toAmount(), certainty: 'computed' },
    })
    const exceeded = settleRealUseRun(admitted.admission, [preBaseline, call1, call2, call3], 3)
    expect(exceeded.ok).toBe(false)
    expect(exceeded.callCapExceeded).toBe(true)
    expect(exceeded.usdCapExceeded).toBe(true)
    expect(exceeded.actualUsd).toBe('0.011')
  })
})

const ZERO_USAGE = {
  input: 0,
  cachedInput: 0,
  output: 0,
  reasoning: 0,
  modelCalls: 0,
  estimated: false,
} as const

describe('M131 production wiring in workers and TeamHostService', () => {
  it('enforces declared report shapes across resolveWorkerReport and reportForStop', () => {
    const missingVerdict = makeReportFence({ status: 'done', summary: 'Looks fine.' })
    expect(
      resolveWorkerReport({
        reportedText: undefined,
        lastMessage: missingVerdict,
        reportShape: 'verdict',
      }),
    ).toEqual({
      ok: false,
      status: 'failed',
      summary: 'verdict-missing: Looks fine.',
    })
    expect(reportForStop(missingVerdict, 'end_turn', 'verdict')).toEqual({
      ok: false,
      status: 'failed',
      summary: 'verdict-missing: Looks fine.',
    })

    const contradictory = makeReportFence({
      status: 'done',
      summary: 'Contradictory.',
      verdict: 'mergeable',
      blockingFindings: [{ file: 'src/a.ts', line: 3, title: 'Bug' }],
    })
    expect(reportForStop(contradictory, 'end_turn', 'verdict')).toEqual({
      ok: false,
      status: 'failed',
      summary: 'mergeable-with-blocking-findings: Contradictory.',
    })

    const missingShare = makeReportFence({ status: 'done', summary: 'Merged.' })
    expect(enforceReportShape(extractTeamReport(missingShare), 'share')).toEqual({
      ok: false,
      status: 'failed',
      summary: 'share-missing: Merged.',
    })

    const validVerdict = makeReportFence({
      status: 'done',
      summary: 'Clean.',
      verdict: 'mergeable',
    })
    expect(reportForStop(validVerdict, 'end_turn', 'verdict').ok).toBe(true)
  })

  it('wires shape validation, Agent map verdict projection, converging review loops, ancestry refusal and generated-file classification in TeamHostService', async () => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), 'muse-m131-host-')))
    tempDirs.push(root)
    const { repo, storage } = await initRigFolders(root)
    const baseCommit = await resolveBaseCommit(runRealGit, repo)

    // Create an excluded experimental branch in the real repository.
    await fixtureGit(repo, ['checkout', '-b', 'excluded-exp', baseCommit])
    await writeFile(path.join(repo, 'excluded.txt'), 'secret exp\n', 'utf8')
    await fixtureGit(repo, ['add', 'excluded.txt'])
    await fixtureGit(repo, ['commit', '-m', 'excluded commit'])
    const excludedSha = await gitText(repo, ['rev-parse', 'HEAD'])
    await fixtureGit(repo, ['checkout', 'main'])

    const team: TeamSnapshot = {
      roles: [
        {
          role: 'merge-share',
          workspace: 'own-branch',
          pool: [
            {
              id: 'm1',
              concurrent: 2,
              caps: [],
              agent: { kind: 'engine', agentId: 'writer-1', model: 'writer-model', pays: 'local' },
            },
          ],
        },
        {
          role: 'branch-review',
          workspace: 'review-fix',
          pool: [
            {
              id: 'r1',
              concurrent: 1,
              caps: [],
              agent: { kind: 'engine', agentId: 'rev-1', model: 'reviewer-model', pays: 'local' },
            },
          ],
        },
      ],
      intensity: 'balanced',
    }

    const stateValues = new Map<string, unknown>([[TEAM_WORKSPACE_KEYS.team, team]])
    const cards: TeamCardItem[] = []
    let reviewRound = 0
    let areChecksPassing = false
    const reviewBriefs: string[] = []
    const engine = enginePortsWithoutWorker({
      repositoryRoot: () => repo,
      storageRoot: storage,
      isTrusted: () => true,
    })

    const workers: TeamWorkerPort = {
      canRun: (agent) => agent.kind === 'engine',
      probe: () => Promise.resolve(true),
      retirement: () => ({ kind: 'userDecision' }),
      run: async (spec) => {
        if (spec.role.role === 'branch-review') {
          reviewRound += 1
          reviewBriefs.push(spec.brief)
          if (spec.brief.includes('invalid-verdict')) {
            return {
              report: { status: 'done', summary: 'Forgot verdict.' },
              usage: ZERO_USAGE,
            }
          }
          if (reviewRound === 1) {
            return {
              report: {
                status: 'done',
                summary: 'Found one blocking issue.',
                verdict: 'not mergeable',
                blockingFindings: [
                  { file: 'src/feature.ts', line: 10, severity: 'P1', title: 'Missing check' },
                ],
              },
              usage: ZERO_USAGE,
            }
          }
          return {
            report: {
              status: 'done',
              summary: 'Verified clean.',
              verdict: 'mergeable',
            },
            usage: ZERO_USAGE,
          }
        }
        const fromSha = spec.brief.includes('contaminated') ? excludedSha : baseCommit
        const workspace = await startTeamWorkspace(runRealGit, storage, process.platform, {
          repositoryRoot: repo,
          role: spec.role.role,
          taskId: spec.taskId,
          mode: 'own-branch',
          baseCommit: fromSha,
        })
        await spec.meter.noteWorkspace({
          folder: workspace.folder,
          baseCommit: fromSha,
          branch: workspace.branch,
          agentsRef: workspace.agentsRef,
        })
        await writeFile(path.join(workspace.folder, 'ROADMAP.md'), '# generated\n', 'utf8')
        await writeFile(path.join(workspace.folder, 'feature.ts'), 'export const x = 1\n', 'utf8')
        const branch = workspace.branch ?? ''
        const committed = await commitTaskBranch(runRealGit, workspace.folder, {
          branch,
          role: spec.role.role,
          taskId: spec.taskId,
          entryId: spec.entry.id,
        })
        if (committed.committed && workspace.agentsRef !== undefined) {
          await publishTaskRef(
            runRealGit,
            repo,
            workspace.folder,
            branch,
            workspace.agentsRef,
            fromSha,
          )
        }
        return {
          report: {
            status: 'done',
            summary: 'Share joined.',
            share: {
              shareId: 'share-1',
              candidates: [spec.taskId],
              baseCommit: fromSha,
              excludedAncestryChecked: true,
            },
          },
          usage: ZERO_USAGE,
          branch,
          baseCommit: fromSha,
          head: committed.head,
          changedFiles: ['ROADMAP.md', 'feature.ts'],
          folder: workspace.folder,
          agentsRef: workspace.agentsRef,
        }
      },
    }

    const real = realServiceDeps({
      orchestrator: 'orch-model',
      isTrusted: () => true,
      cards,
      state: fileState(path.join(root, 'state.json'), stateValues),
    })
    const service = createTeamHostService({
      ...real,
      paid: { allowKeyTasks: () => Promise.reject(new Error('unexpected paid popup')) },
      workers,
      merges: engine.merges,
      release: {
        excludedBranches: () => [{ branch: 'excluded-exp', sha: excludedSha }],
        coveredTrees: ({ head }) => [
          {
            treeId: 'root',
            expectedHead: head,
            checks: [
              {
                command: 'npm test',
                head,
                exitCode: areChecksPassing ? 0 : 1,
              },
            ],
          },
        ],
      },
    })
    try {
      await service.probeEntries()
      const ctx = toolContext('orch-model')

      // Roster projects reportShape for release roles.
      const roster = service.teamRosterData()
      expect(roster?.stable.find((r) => r.roleId === 'branch-review')?.reportShape).toBe('verdict')
      expect(roster?.stable.find((r) => r.roleId === 'merge-share')?.reportShape).toBe('share')

      // Direct branch-review missing a verdict fails shape validation on completion.
      const badReviewRes = await service.teamRunner.delegate(
        {
          tasks: [
            {
              role: 'branch-review',
              brief: 'invalid-verdict',
              reason: { code: 'different_model', detail: 'check shape gate' },
            },
          ],
        },
        ctx,
      )
      const badReviewId = (JSON.parse(badReviewRes.output) as { tasks: { task_id: string }[] })
        .tasks[0]?.task_id
      expect(badReviewId).toBeDefined()
      await expect
        .poll(async () => {
          const collectedRes = await service.teamRunner.collect({ task_ids: [badReviewId] }, ctx)
          const collected = JSON.parse(collectedRes.output) as {
            tasks: { state: string; failure?: string }[]
          }
          return collected.tasks[0]
        })
        .toMatchObject({ state: 'failed', failure: 'verdict-missing' })
      // Reset counter after standalone shape-gate test.
      reviewRound = 0
      reviewBriefs.length = 0

      // Delegate two merge-share candidates: one clean, one contaminated by excluded branch.
      const delegated = await service.teamRunner.delegate(
        {
          tasks: [
            {
              role: 'merge-share',
              brief: 'clean-share',
              reason: { code: 'parallel', detail: 'join clean share' },
            },
            {
              role: 'merge-share',
              brief: 'contaminated-share',
              reason: { code: 'parallel', detail: 'join contaminated share' },
            },
          ],
        },
        ctx,
      )
      const [cleanId, contaminatedId] = (
        JSON.parse(delegated.output) as { tasks: { task_id: string }[] }
      ).tasks.map((t) => t.task_id)
      expect(cleanId).toBeDefined()
      expect(contaminatedId).toBeDefined()
      if (cleanId === undefined || contaminatedId === undefined) return

      await expect
        .poll(
          () => {
            for (const id of [cleanId, contaminatedId]) {
              const saved = storedTaskOf(stateValues, id)
              if (saved?.phase === 'failed')
                throw new Error(`task ${id} failed: ${saved.failure ?? ''}`)
            }
            return service
              .tree()
              ?.roles.find((r) => r.id === 'merge-share')
              ?.unmerged.map((w) => w.taskId)
          },
          { timeout: 30_000 },
        )
        .toEqual(expect.arrayContaining([cleanId, contaminatedId]))

      // releasePlan orders candidates and splits shares.
      const plan = service.releasePlan?.()
      expect(plan?.ordered.map((c) => c.id)).toEqual([cleanId, contaminatedId])
      expect(plan?.shares.length).toBeGreaterThanOrEqual(1)

      // Tree projects reportShape on merge-share workers.
      const cleanNodeBefore = service
        .tree()
        ?.roles.find((r) => r.id === 'merge-share')
        ?.unmerged.find((w) => w.taskId === cleanId)
      expect(cleanNodeBefore?.reportShape).toBe('share')

      const collectCleanTask = async () => {
        const res = await service.teamRunner.collect({ task_ids: [cleanId] }, ctx)
        const parsed = JSON.parse(res.output) as {
          tasks: {
            state: string
            failure?: string
            review_verdict?: string
            next_rereview_brief?: string
            fix_loop?: { status: string; rounds: unknown[] }
          }[]
        }
        return parsed.tasks[0]
      }

      // Merge round 1 triggers branch-review -> returns `not mergeable`, blocks landing, records re-review brief.
      await service.teamRunner.merge({ task_id: cleanId }, ctx)
      await expect
        .poll(() => collectCleanTask(), { timeout: 30_000 })
        .toMatchObject({
          review_verdict: 'not mergeable',
          fix_loop: { status: 'open' },
        })
      // Agent map projects the not-mergeable verdict on the task node.
      expect(
        service
          .tree()
          ?.roles.find((r) => r.id === 'merge-share')
          ?.unmerged.find((w) => w.taskId === cleanId)?.verdict,
      ).toBe('not mergeable')

      // Merge round 2 sends the re-review brief, reviewer says `mergeable`, but covered tree checks are failing -> verify-the-verdict refuses convergence!
      await service.teamRunner.merge({ task_id: cleanId }, ctx)
      await expect.poll(() => reviewRound, { timeout: 30_000 }).toBe(2)
      expect(reviewBriefs[1]).toContain('src/feature.ts:10: Missing check')
      await expect
        .poll(() => collectCleanTask(), { timeout: 30_000 })
        .toMatchObject({ review_verdict: 'not mergeable', fix_loop: { status: 'open' } })

      // Merge round 3 with passing covered-tree check receipts converges and opens the merge card!
      areChecksPassing = true
      await service.teamRunner.merge({ task_id: cleanId }, ctx)
      await expect.poll(() => reviewRound, { timeout: 30_000 }).toBe(3)
      await expect
        .poll(
          () =>
            service
              .tree()
              ?.roles.find((r) => r.id === 'merge-share')
              ?.unmerged.find((w) => w.taskId === cleanId)?.verdict,
          { timeout: 30_000 },
        )
        .toBe('mergeable')

      // Now merge opens card; approving classifies ROADMAP.md for regeneration.
      const cardBefore = cards.length
      await service.teamRunner.merge({ task_id: cleanId }, ctx)
      await expect
        .poll(
          () =>
            cards
              .slice(cardBefore)
              .some((c) => c.kind === 'teamMerge' && c.status === 'inProgress'),
          { timeout: 30_000 },
        )
        .toBe(true)
      await service.decideMerge(cleanId, 'merge')
      await expect
        .poll(
          async () => {
            const task = await collectCleanTask()
            return task?.state
          },
          { timeout: 30_000 },
        )
        .toBe('merged')

      // Contaminated branch passes review, then ancestry check refuses merge and records NotTakenRecord!
      await service.teamRunner.merge({ task_id: contaminatedId }, ctx)
      await expect.poll(() => reviewRound, { timeout: 30_000 }).toBe(4)
      await expect
        .poll(
          () =>
            service
              .tree()
              ?.roles.find((r) => r.id === 'merge-share')
              ?.unmerged.find((w) => w.taskId === contaminatedId)?.verdict,
          { timeout: 30_000 },
        )
        .toBe('mergeable')
      await service.teamRunner.merge({ task_id: contaminatedId }, ctx)
      await expect.poll(() => service.notTaken?.().length ?? 0, { timeout: 30_000 }).toBe(1)
      expect(service.notTaken?.()[0]).toMatchObject({
        candidateId: contaminatedId,
        excludedAncestry: { branch: 'excluded-exp', sha: excludedSha },
      })
    } finally {
      await service.dispose({ waitForWorkers: true })
    }
    // Multi-repo real git init/worktree/merge/ancestry checks (inner polls use 30s).
  }, 30_000)

  it('invokes real-use admission before dispatch and settles against M102 usage journal after completion', async () => {
    const root = await realpath(await mkdtemp(path.join(tmpdir(), 'muse-m131-realuse-')))
    tempDirs.push(root)
    const { repo, storage } = await initRigFolders(root)
    const engine = enginePortsWithoutWorker({
      repositoryRoot: () => repo,
      storageRoot: storage,
      isTrusted: () => true,
    })

    const runScenario = async (scenario: {
      readonly modelId: string
      readonly workspaceClean: boolean
      readonly spendCap: number
      readonly journalAfter: readonly UsageRecord[]
      readonly reportedCalls: number
      readonly reportedUsd: string
    }) => {
      let workerInvocations = 0
      const team: TeamSnapshot = {
        roles: [
          {
            role: 'real-use',
            workspace: 'read-only',
            pool: [
              {
                id: 'ru1',
                concurrent: 1,
                caps: [{ measure: 'spendUsd', window: 'task', amount: scenario.spendCap }],
                agent: {
                  kind: 'engine',
                  agentId: 'ru-agent',
                  model: scenario.modelId,
                  pays: 'local',
                },
              },
            ],
          },
        ],
        intensity: 'balanced',
      }
      const baseline = [makeUsageRecord({ id: 'pre-existing', at: 500, model: scenario.modelId })]
      let hasRun = false
      const stateValues = new Map<string, unknown>([[TEAM_WORKSPACE_KEYS.team, team]])
      const real = realServiceDeps({
        orchestrator: 'orch-model',
        isTrusted: () => true,
        cards: [],
        state: fileState(path.join(root, `state-${String(Math.random())}.json`), stateValues),
      })
      const service = createTeamHostService({
        ...real,
        paid: { allowKeyTasks: () => Promise.reject(new Error('unexpected paid popup')) },
        now: () => (hasRun ? 2000 : 1000),
        workers: {
          canRun: (agent) => agent.kind === 'engine',
          probe: () => Promise.resolve(true),
          retirement: () => ({ kind: 'userDecision' }),
          run: () => {
            workerInvocations += 1
            hasRun = true
            return Promise.resolve({
              report: {
                status: 'done',
                summary: 'Real-use verified.',
                realUse: {
                  packedArtifact: 'muse-spark-code-0.20.0.vsix',
                  workspaceClean: true,
                  modelId: scenario.modelId,
                  tier: 'contributor',
                  statedCallCap: 2,
                  statedUsdCap: Usd.from(scenario.spendCap).toAmount(),
                  actualCalls: scenario.reportedCalls,
                  actualUsd: Usd.from(scenario.reportedUsd).toAmount(),
                  observed: ['chat turn completed'],
                },
              },
              usage: ZERO_USAGE,
            })
          },
        },
        merges: engine.merges,
        realUse: {
          readJournal: () =>
            Promise.resolve(hasRun ? [...baseline, ...scenario.journalAfter] : baseline),
          inspectTarget: () =>
            Promise.resolve({
              packedArtifact: 'muse-spark-code-0.20.0.vsix',
              workspaceClean: scenario.workspaceClean,
              statedCallCap: 2,
            }),
        },
      })
      try {
        await service.probeEntries()
        const ctx = toolContext('s-realuse')
        const res = await service.teamRunner.delegate(
          {
            tasks: [
              {
                role: 'real-use',
                brief: 'run packed artifact smoke check',
                reason: { code: 'parallel', detail: 'verify real-use ledger' },
              },
            ],
          },
          ctx,
        )
        const taskId = (JSON.parse(res.output) as { tasks: { task_id: string }[] }).tasks[0]
          ?.task_id
        expect(taskId).toBeDefined()
        let collected: {
          state: string
          failure?: string
          real_use_settlement?: { ok: boolean; actualCalls: number; actualUsd: string }
        } = { state: 'running' }
        await expect
          .poll(async () => {
            const collectedRes = await service.teamRunner.collect({ task_ids: [taskId] }, ctx)
            const out = JSON.parse(collectedRes.output) as { tasks: (typeof collected)[] }
            collected = out.tasks[0] ?? { state: 'running' }
            return collected.state
          })
          .not.toBe('running')
        return { workerInvocations, collected }
      } finally {
        await service.dispose({ waitForWorkers: true })
      }
    }

    // 1. Unknown model tier refuses BEFORE any worker request fires.
    const unknownTier = await runScenario({
      modelId: 'unlisted-mystery-model',
      workspaceClean: true,
      spendCap: 0.05,
      journalAfter: [],
      reportedCalls: 0,
      reportedUsd: '0',
    })
    expect(unknownTier.workerInvocations).toBe(0)
    expect(unknownTier.collected.state).toBe('failed')
    expect(unknownTier.collected.failure).toContain('unknown-model-tier')

    // 2. Dirty workspace refuses BEFORE any worker request fires.
    const dirtyWs = await runScenario({
      modelId: 'muse-spark-1.3-contributor',
      workspaceClean: false,
      spendCap: 0.05,
      journalAfter: [],
      reportedCalls: 0,
      reportedUsd: '0',
    })
    expect(dirtyWs.workerInvocations).toBe(0)
    expect(dirtyWs.collected.state).toBe('failed')
    expect(dirtyWs.collected.failure).toContain('workspace-not-clean')

    // 3. Matching M102 journal settles cleanly.
    const matched = await runScenario({
      modelId: 'muse-spark-1.3-contributor',
      workspaceClean: true,
      spendCap: 0.05,
      journalAfter: [
        makeUsageRecord({
          id: 'real-1',
          at: 1500,
          model: 'muse-spark-1.3-contributor',
          cost: { usd: Usd.from('0.0025').toAmount(), certainty: 'computed' },
        }),
      ],
      reportedCalls: 1,
      reportedUsd: '0.0025',
    })
    expect(matched.workerInvocations).toBe(1)
    expect(matched.collected.state).toBe('done')
    expect(matched.collected.real_use_settlement).toMatchObject({
      ok: true,
      actualCalls: 1,
      actualUsd: '0.0025',
    })

    // 4. Understated worker report fails post-run settlement against real M102 journal.
    const understated = await runScenario({
      modelId: 'muse-spark-1.3-contributor',
      workspaceClean: true,
      spendCap: 0.05,
      journalAfter: [
        makeUsageRecord({
          id: 'real-a',
          at: 1500,
          model: 'muse-spark-1.3-contributor',
          cost: { usd: Usd.from('0.0025').toAmount(), certainty: 'computed' },
        }),
        makeUsageRecord({
          id: 'real-b',
          at: 1600,
          model: 'muse-spark-1.3-contributor',
          cost: { usd: Usd.from('0.0025').toAmount(), certainty: 'computed' },
        }),
      ],
      reportedCalls: 1,
      reportedUsd: '0.0025',
    })
    expect(understated.workerInvocations).toBe(1)
    expect(understated.collected.state).toBe('failed')
    expect(understated.collected.failure).toContain('call-count-mismatch')
    expect(understated.collected.failure).toContain('usd-spend-mismatch')
    // Real git repo init + four end-to-end TeamHostService real-use scenarios.
  }, 30_000)
})
