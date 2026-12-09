import { describe, expect, it } from 'vitest'
import { createWatchdogStore } from '../../src/core/watchdog/store'
import { createNodeScheduleFs } from '../../src/runtime/schedules/nodeScheduleFs'
import {
  parseWatchdogCommand,
  requiresWatchdogGitHub,
  runWatchdogCli,
  runWatchdogCommand,
  type WatchdogSurfacePort,
} from '../../src/runtime/watchdog/command'
import { UI_TEXT } from '../../src/shared/l10n/text'
import { collectingLogger } from './helpers/collectingLogger'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()
const REPO = 'octocat/hello-world'

async function makePort(prefix: string): Promise<{
  port: WatchdogSurfacePort
  nowMs: { value: number }
}> {
  const folder = await roots.fresh(prefix)
  const store = createWatchdogStore(createNodeScheduleFs(folder))
  const nowMs = { value: Date.UTC(2026, 9, 10, 12, 0, 0) }
  let seq = 0
  return {
    nowMs,
    port: {
      store,
      client: undefined,
      token: undefined,
      now: () => nowMs.value,
      newRunId: () => `run-${String(++seq)}`,
      isReportOnly: true,
    },
  }
}

describe('watchdog CLI parser and local store command workflows', () => {
  it('parses all command verbs, rejects malformed arguments, and classifies GitHub access', () => {
    expect(parseWatchdogCommand(['list'])).toEqual({ verb: 'list' })
    expect(parseWatchdogCommand(['list', 'extra'])).toBeUndefined()
    expect(parseWatchdogCommand(['status'])).toEqual({ verb: 'status' })
    expect(parseWatchdogCommand(['status', REPO])).toEqual({ verb: 'status', repository: REPO })
    expect(parseWatchdogCommand(['status', REPO, '7'])).toEqual({
      verb: 'status',
      repository: REPO,
      number: '7',
    })
    expect(parseWatchdogCommand(['status', REPO, '7', 'extra'])).toBeUndefined()
    expect(parseWatchdogCommand(['pause', REPO])).toEqual({ verb: 'pause', repository: REPO })
    expect(parseWatchdogCommand(['resume', REPO])).toEqual({ verb: 'resume', repository: REPO })
    expect(parseWatchdogCommand(['poll', REPO])).toEqual({ verb: 'poll', repository: REPO })
    expect(parseWatchdogCommand(['pause'])).toBeUndefined()
    expect(parseWatchdogCommand(['policy', REPO])).toEqual({ verb: 'policy', repository: REPO })
    expect(parseWatchdogCommand(['policy', REPO, 'template', 'Thanks', 'for', 'filing'])).toEqual({
      verb: 'policy',
      repository: REPO,
      key: 'template',
      value: 'Thanks for filing',
    })
    expect(parseWatchdogCommand(['policy', REPO, 'label'])).toBeUndefined()
    expect(parseWatchdogCommand(['evidence', REPO, '12'])).toEqual({
      verb: 'evidence',
      repository: REPO,
      number: '12',
    })
    expect(parseWatchdogCommand(['apply', REPO, '12', '{"verdict":"bug"}'])).toEqual({
      verb: 'apply',
      repository: REPO,
      number: '12',
      json: '{"verdict":"bug"}',
    })
    expect(parseWatchdogCommand(['decide', REPO, '12', '--approve'])).toEqual({
      verb: 'decide',
      repository: REPO,
      number: '12',
      isApproved: true,
    })
    expect(parseWatchdogCommand(['decide', REPO, '12'])).toEqual({
      verb: 'decide',
      repository: REPO,
      number: '12',
      isApproved: false,
    })
    expect(parseWatchdogCommand(['resolve', REPO, '12', '{"passed":true}', '--approve'])).toEqual({
      verb: 'resolve',
      repository: REPO,
      number: '12',
      evidence: '{"passed":true}',
      isApproved: true,
    })
    expect(parseWatchdogCommand(['unknown'])).toBeUndefined()

    expect(requiresWatchdogGitHub({ verb: 'list' })).toBe(false)
    expect(requiresWatchdogGitHub({ verb: 'policy', repository: REPO })).toBe(false)
    expect(
      requiresWatchdogGitHub({ verb: 'apply', repository: REPO, number: '1', json: '{}' }),
    ).toBe(false)
    expect(requiresWatchdogGitHub({ verb: 'poll', repository: REPO })).toBe(true)
    expect(requiresWatchdogGitHub({ verb: 'evidence', repository: REPO, number: '1' })).toBe(true)
    expect(
      requiresWatchdogGitHub({ verb: 'decide', repository: REPO, number: '1', isApproved: false }),
    ).toBe(true)
    expect(
      requiresWatchdogGitHub({
        verb: 'resolve',
        repository: REPO,
        number: '1',
        evidence: '{}',
        isApproved: false,
      }),
    ).toBe(true)
  })

  it('runs list, policy, pause/resume, status, apply, and refusal paths against a real disk store', async () => {
    const { port, nowMs } = await makePort('wd-cmd-disk-')

    // Unavailable port and bad syntax
    expect(await runWatchdogCommand({ verb: 'list' }, undefined)).toEqual({
      ok: false,
      text: UI_TEXT.watchdog.cli.unavailable,
    })
    const out: string[] = []
    const err: string[] = []
    const logs: string[] = []
    const cliDeps = {
      port,
      writeStdout: (text: string) => {
        out.push(text)
      },
      printError: (text: string) => {
        err.push(text)
      },
      log: collectingLogger(logs),
    }
    expect(await runWatchdogCli(['bogus'], cliDeps)).toBe(2)
    expect(err.at(-1)).toBe(UI_TEXT.watchdog.cli.usage)

    // Empty list & unwatched repo status
    expect(await runWatchdogCli(['list'], cliDeps)).toBe(0)
    expect(out.at(-1)).toBe(UI_TEXT.watchdog.cli.empty)
    expect(await runWatchdogCli(['status', REPO], cliDeps)).toBe(1)
    expect(err.at(-1)).toBe(UI_TEXT.watchdog.cli.notWatched)
    expect(await runWatchdogCli(['status', 'not-a-repo'], cliDeps)).toBe(1)
    expect(err.at(-1)).toBe(UI_TEXT.watchdog.cli.invalidRepository)

    // Default policy readout before repo is watched
    const defaultPolicy = await runWatchdogCommand({ verb: 'policy', repository: REPO }, port)
    expect(defaultPolicy.ok).toBe(true)
    expect(defaultPolicy.text).toContain('template: default')
    expect(defaultPolicy.text).toContain('watch-labels: none')

    // Policy mutations across all valid & invalid keys
    const labelResult = await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'label', value: 'triaged' },
      port,
    )
    expect(labelResult.ok).toBe(true)
    const templateResult = await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'template', value: 'Custom ack' },
      port,
    )
    expect(templateResult.ok).toBe(true)
    const watchLabelsResult = await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'watch-labels', value: 'bug, help wanted' },
      port,
    )
    expect(watchLabelsResult.ok).toBe(true)
    const ignoreResult = await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'ignore-authors', value: 'bot-a, bot-b' },
      port,
    )
    expect(ignoreResult.ok).toBe(true)
    const postsResult = await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'posts', value: 'ask' },
      port,
    )
    expect(postsResult.ok).toBe(true)
    const closeResult = await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'close', value: 'never' },
      port,
    )
    expect(closeResult.ok).toBe(true)
    const updatedPolicy = await runWatchdogCommand({ verb: 'policy', repository: REPO }, port)
    expect(updatedPolicy.text).toContain('label: triaged')
    expect(updatedPolicy.text).toContain('template: Custom ack')
    expect(updatedPolicy.text).toContain('watch-labels: bug,help wanted')
    expect(updatedPolicy.text).toContain('ignore-authors: bot-a,bot-b')

    // Reset template to default and watch-labels to none, plus invalid enum/unknown key
    await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'template', value: 'default' },
      port,
    )
    await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'watch-labels', value: 'none' },
      port,
    )
    const resetPolicy = await runWatchdogCommand({ verb: 'policy', repository: REPO }, port)
    expect(resetPolicy.text).toContain('template: default')
    expect(resetPolicy.text).toContain('watch-labels: none')
    const badPosts = await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'posts', value: 'bogus' },
      port,
    )
    expect(badPosts.ok).toBe(false)
    const badClose = await runWatchdogCommand(
      { verb: 'policy', repository: REPO, key: 'close', value: 'bogus' },
      port,
    )
    expect(badClose.ok).toBe(false)
    expect(
      await runWatchdogCommand({ verb: 'policy', repository: REPO, key: 'nope', value: '1' }, port),
    ).toEqual({ ok: false, text: UI_TEXT.watchdog.cli.policyUnknownKey })

    // Pause / alreadyPaused / resume / notPaused
    const notPaused = await runWatchdogCommand({ verb: 'resume', repository: REPO }, port)
    expect(notPaused.ok).toBe(false)
    const paused = await runWatchdogCommand({ verb: 'pause', repository: REPO }, port)
    expect(paused.ok).toBe(true)
    const alreadyPaused = await runWatchdogCommand({ verb: 'pause', repository: REPO }, port)
    expect(alreadyPaused.ok).toBe(false)
    const pausedList = await runWatchdogCommand({ verb: 'list' }, port)
    expect(pausedList.text).toContain(UI_TEXT.watchdog.cli.pausedWord)
    const resumed = await runWatchdogCommand({ verb: 'resume', repository: REPO }, port)
    expect(resumed.ok).toBe(true)

    // Status with 0 issues
    expect(await runWatchdogCommand({ verb: 'status', repository: REPO }, port)).toEqual({
      ok: true,
      text: UI_TEXT.watchdog.cli.noIssues,
    })

    // Seed real acknowledged issue in the disk store and apply valid triage findings
    await port.store.exclusive(REPO, (data) => ({
      data: {
        policy: data.policy,
        issues: [
          {
            repository: REPO,
            issueNumber: 42,
            issueId: 4200,
            state: 'acknowledged',
            runId: 'run-seed-1',
            seenAtMs: nowMs.value,
            ackCommentId: 1001,
            labelsApplied: ['triaged'],
            triageRound: 0,
            lastTitle: 'Panel scroll bug',
            lastTextHash: 'abc123',
            lastCommentCount: 1,
            lastIssueUpdatedAt: '2026-10-10T12:00:00Z',
            updatedAtMs: nowMs.value,
          },
        ],
      },
      result: undefined,
    }))

    expect(
      await runWatchdogCommand({ verb: 'status', repository: REPO, number: '0' }, port),
    ).toEqual({ ok: false, text: UI_TEXT.watchdog.cli.invalidIssue })
    expect(
      await runWatchdogCommand({ verb: 'status', repository: REPO, number: '99' }, port),
    ).toEqual({ ok: false, text: UI_TEXT.watchdog.cli.unknownIssue })

    const findingsJson = JSON.stringify({
      version: 1,
      verdict: 'needsInfo',
      summary: 'Missing repro steps.',
      questions: ['Which VS Code version?'],
    })
    expect(
      await runWatchdogCommand(
        { verb: 'apply', repository: REPO, number: '42', json: 'not-json' },
        port,
      ),
    ).toEqual({ ok: false, text: UI_TEXT.watchdog.triage.unreadable })
    const applied = await runWatchdogCommand(
      { verb: 'apply', repository: REPO, number: '42', json: findingsJson },
      port,
    )
    expect(applied.ok).toBe(true)

    // Applying a second time fails because state is now triaged, not acknowledged
    expect(
      await runWatchdogCommand(
        { verb: 'apply', repository: REPO, number: '42', json: findingsJson },
        port,
      ),
    ).toEqual({ ok: false, text: UI_TEXT.watchdog.cli.applyNeedsAck })

    // Repo status and single-issue detail reflect findings and questions
    const repoStatus = await runWatchdogCommand({ verb: 'status', repository: REPO }, port)
    expect(repoStatus.ok).toBe(true)
    expect(repoStatus.text).toContain('#42')
    const issueStatus = await runWatchdogCommand(
      { verb: 'status', repository: REPO, number: '42' },
      port,
    )
    expect(issueStatus.ok).toBe(true)
    expect(issueStatus.text).toContain('Missing repro steps.')
    expect(issueStatus.text).toContain('- Which VS Code version?')

    // Unsigned GitHub-requiring commands refuse cleanly with notSignedIn
    for (const command of [
      { verb: 'poll', repository: REPO } as const,
      { verb: 'evidence', repository: REPO, number: '42' } as const,
      { verb: 'decide', repository: REPO, number: '42', isApproved: false } as const,
      {
        verb: 'resolve',
        repository: REPO,
        number: '42',
        evidence: '{}',
        isApproved: false,
      } as const,
    ]) {
      expect(await runWatchdogCommand(command, port)).toEqual({
        ok: false,
        text: UI_TEXT.watchdog.cli.notSignedIn,
      })
    }

    // Unexpected store failure in CLI logs only error name and returns fixed sentence
    const brokenCode = await runWatchdogCli(['list'], {
      port: {
        ...port,
        store: {
          list: () => Promise.reject(new RangeError('disk-boom')),
          exclusive: () => Promise.reject(new RangeError('disk-boom')),
        },
      },
      writeStdout: (text) => {
        out.push(text)
      },
      printError: (text) => {
        err.push(text)
      },
      log: collectingLogger(logs),
    })
    expect(brokenCode).toBe(1)
    expect(err.at(-1)).toBe(UI_TEXT.watchdog.cli.commandFailed)
    expect(logs.some((entry) => entry.includes('RangeError'))).toBe(true)
  })
})
