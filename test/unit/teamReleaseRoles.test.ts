// M131 (PLAN.md D266): release roles, project narrowing, report shapes,
// playbook release loops (converging fix rounds, real-git ancestry discipline,
// merge splitting, verify-the-verdict, not-taken records), and M102 real-use ledger.
// Real code and real git repositories only (AGENTS.md Rule 3).

import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { builtinRoleFile, builtinRoles } from '../../src/core/team/builtInRoles'
import { buildTeamCharter } from '../../src/core/team/charter'
import { loadRoles, parseRoleFile } from '../../src/core/team/roles'
import { buildRosterStable } from '../../src/core/team/roster'
import { buildReReviewBrief } from '../../src/core/team/reviewerPick'
import { isCommitAncestor, TeamMergeError } from '../../src/core/team/teamMerge'
import { TeamGitError, type TeamGit } from '../../src/core/team/teamGit'
import { resolveTeamToolset } from '../../src/core/team/toolsets'
import {
  extractTeamReport,
  parseVerdictLine,
  validateReportForShape,
} from '../../src/core/team/workers/report'
import {
  advanceFixRound,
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
import { teamWorkerSchema } from '../../src/shared/teamView'
import { Usd } from '../../src/shared/usd'
import { usageRecordSchema, type UsageRecord } from '../../src/shared/usageJournal'

const execFileAsync = promisify(execFile)
const encoder = new TextEncoder()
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

function memoryRoleIo(files: Readonly<Record<string, string>>) {
  return {
    realPath: (absolute: string) => Promise.resolve(absolute),
    listDirectory: (absolute: string) =>
      Promise.resolve(
        Object.keys(files)
          .filter((entry) => entry.startsWith(`${absolute}/`))
          .map((entry) => entry.slice(absolute.length + 1).split('/', 1)[0] ?? ''),
      ),
    readFile: (absolute: string) =>
      Promise.resolve(files[absolute] === undefined ? undefined : encoder.encode(files[absolute])),
  }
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
    // Widening read-only security-audit to own-branch must refuse.
    const widenedReadOnly = await loadRoles(
      {
        io: memoryRoleIo({
          '/ws/.agents/agents/security-audit/AGENT.md':
            '---\nname: Security Audit\ndescription: Widened\nworkspace: own-branch\ntools: read_file, edit_file\n---\n\nAudit.\n',
        }),
        platform: 'linux',
      },
      [{ source: 'project', directory: '/ws/.agents/agents', confineTo: '/ws' }],
      { trustedWorkspace: true, inputs: roleEnvironment() },
    )
    expect(widenedReadOnly.snapshot).toMatchObject({
      kind: 'unknown',
      issue: 'widening',
      id: 'security-audit',
    })

    // Widening own-branch fix-round to review-fix must refuse.
    const widenedToReviewFix = await loadRoles(
      {
        io: memoryRoleIo({
          '/ws/.agents/agents/fix-round/AGENT.md':
            '---\nname: Fix Round\ndescription: Widened\nworkspace: review-fix\ntools: read_file\n---\n\nFix.\n',
        }),
        platform: 'linux',
      },
      [{ source: 'project', directory: '/ws/.agents/agents', confineTo: '/ws' }],
      { trustedWorkspace: true, inputs: roleEnvironment() },
    )
    expect(widenedToReviewFix.snapshot).toMatchObject({
      kind: 'unknown',
      issue: 'widening',
      id: 'fix-round',
    })

    // Widening suite-triage with web_search must refuse.
    const widenedTools = await loadRoles(
      {
        io: memoryRoleIo({
          '/ws/.agents/agents/suite-triage/AGENT.md':
            '---\nname: Suite Triage\ndescription: Widened\nworkspace: own-branch\ntools: read_file, web_search\n---\n\nTriage.\n',
        }),
        platform: 'linux',
      },
      [{ source: 'project', directory: '/ws/.agents/agents', confineTo: '/ws' }],
      { trustedWorkspace: true, inputs: roleEnvironment() },
    )
    expect(widenedTools.snapshot).toMatchObject({
      kind: 'unknown',
      issue: 'widening',
      id: 'suite-triage',
    })

    // Narrowing branch-review from review-fix to read-only must succeed.
    const narrowedBranchReview = await loadRoles(
      {
        io: memoryRoleIo({
          '/ws/.agents/agents/branch-review/AGENT.md':
            '---\nname: Branch Review\ndescription: Narrowed\nworkspace: read-only\ntools: read_file, list_files\nreport: verdict\n---\n\nRead only review.\n',
        }),
        platform: 'linux',
      },
      [{ source: 'project', directory: '/ws/.agents/agents', confineTo: '/ws' }],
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
