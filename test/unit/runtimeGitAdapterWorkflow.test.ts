// Real-repository coverage of RuntimeGit (src/runtime/panel/git/adapter.ts):
// commit flows & refusals, push to a real bare remote, draft prompt generation
// and event settlement, linked PR refresh, and session/cancel/dispose lifecycles.
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createRuntimeGit, RuntimeGit } from '../../src/runtime/panel/git/adapter'
import type { GitSurface } from '../../src/host/conversation/conversationController'
import { GitHubSignIn } from '../../src/core/git/githubSignIn'
import { createMemoryPullRequestLinkStore } from '../../src/core/git/pullRequestLinksStore'
import type { RuntimeGitDeps } from '../../src/core/git/runtimeGit'
import { UI_TEXT } from '../../src/shared/constants'
import type { HostToWebviewMessage } from '../../src/shared/protocol'
import { neverCalled, silentLogger, testGit } from './helpers/nativeGitHarness'

const scratch = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'm129-runtime-git-')))
const dataRoot = mkdtempSync(path.join(scratch, 'store-'))
const git = testGit(scratch)

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true })
})

interface PanelRecord {
  readonly surface: GitSurface
  readonly notices: { readonly level: string; readonly text: string }[]
  readonly posts: HostToWebviewMessage[]
  readonly setSession: (sessionId: string | undefined) => void
}

function createPanelRecord(): PanelRecord {
  const notices: { readonly level: string; readonly text: string }[] = []
  const posts: HostToWebviewMessage[] = []
  let activeSession: string | undefined = 'sess-1'
  const surface: GitSurface = {
    sessionId: () => activeSession,
    draftOutput: () => undefined,
    say: () => undefined,
    notice: (level, text) => {
      notices.push({ level, text })
    },
    post: (message) => {
      posts.push(message)
    },
  }
  return {
    surface,
    notices,
    posts,
    setSession: (sessionId) => {
      activeSession = sessionId
    },
  }
}

function buildGitDeps(
  repositoryRoot: string,
  options: {
    readonly confirmPush?: () => Promise<boolean>
    readonly trusted?: () => boolean
    readonly links?: ReturnType<typeof createMemoryPullRequestLinkStore>
    readonly onTrust?: () => void
  } = {},
): RuntimeGitDeps {
  return {
    repositoryRoot,
    gitPath: git.git,
    links: options.links ?? createMemoryPullRequestLinkStore(),
    isTrusted: options.trusted ?? (() => true),
    worktreeState: () => ({}),
    confirmWorktreeTrust: () => {
      options.onTrust?.()
      return Promise.resolve()
    },
    confirm: () => Promise.resolve(false),
    confirmPush: options.confirmPush ?? (() => Promise.resolve(true)),
    pickRemote: neverCalled('pickRemote'),
    userEnvironment: () => process.env,
    openInTerminal: () => Promise.resolve(),
    openFolder: neverCalled('openFolder'),
    openExternal: neverCalled('openExternal'),
    dataFolder: dataRoot,
    userAgent: 'runtime-git-workflow-test',
    signal: new AbortController().signal,
    log: silentLogger,
    github: new GitHubSignIn({
      sources: () => [],
      now: () => Date.now(),
      login: () => Promise.resolve(undefined),
      log: silentLogger,
    }),
  }
}

function makeHarness(
  repositoryRoot: string,
  options: {
    readonly confirmPush?: () => Promise<boolean>
    readonly trusted?: () => boolean
    readonly links?: ReturnType<typeof createMemoryPullRequestLinkStore>
  } = {},
) {
  const panel = createPanelRecord()
  let trustConfirmed = 0
  const deps = buildGitDeps(repositoryRoot, {
    ...options,
    onTrust: () => {
      trustConfirmed += 1
    },
  })
  const adapter = new RuntimeGit(panel.surface, deps)
  return { adapter, surface: panel, trustConfirmed: () => trustConfirmed }
}

describe('RuntimeGit real-repository workflows', () => {
  it('handles openCommit, commit refusals (empty, credentialShaped, nothingStaged), and real commits', async () => {
    const { repo } = git.makeRepository()
    const { adapter, surface } = makeHarness(repo)

    // Clean repository says nothing to commit.
    await adapter.handleAction('openCommit')
    expect(surface.notices.some((n) => n.text === UI_TEXT.gitNothingToCommit)).toBe(true)

    // Committing without an open form reports gitOperationChanged and answers gitDone(false).
    await adapter.commit('Without open form', true)
    expect(surface.notices.some((n) => n.text === UI_TEXT.gitOperationChanged)).toBe(true)
    expect(surface.posts.some((p) => p.type === 'gitDone' && !p.ok)).toBe(true)

    // Plant an untracked file and open the commit form.
    writeFileSync(path.join(repo, 'feature.txt'), 'hello world\n')
    await adapter.handleAction('openCommit')
    expect(surface.posts.some((p) => p.type === 'gitCommitForm')).toBe(true)

    // Empty message refusal.
    await adapter.commit(' '.repeat(3), true)
    expect(surface.notices.some((n) => n.text === UI_TEXT.gitCommitMessageEmpty)).toBe(true)

    // Credential-shaped message masks and returns gitDraft instead of committing.
    const syntheticToken = `ghp_${'1234567890'.repeat(3)}123456`
    await adapter.commit(`add ${syntheticToken}`, true)
    expect(surface.notices.some((n) => n.text === UI_TEXT.gitCredentialMasked)).toBe(true)
    expect(surface.posts.some((p) => p.type === 'gitDraft')).toBe(true)

    // Unstaged-only repository refuses commit when includeUnstaged is false.
    await adapter.commit('staged only attempt', false)
    expect(surface.notices.some((n) => n.text === UI_TEXT.gitNothingStaged)).toBe(true)

    // Configure local author so real `git commit` works in isolated test env.
    git.run(repo, 'config', 'user.name', 'Test User')
    git.run(repo, 'config', 'user.email', 'test@example.com')

    // Valid commit including unstaged/untracked succeeds on real git.
    await adapter.commit('Add feature file', true)
    expect(surface.posts.some((p) => p.type === 'gitDone' && p.ok)).toBe(true)
    expect(git.run(repo, 'log', '-1', '--format=%s')).toBe('Add feature file')

    adapter.dispose()
  })

  it('builds real commit and pull request draft prompts and settles plain and structured drafts', async () => {
    const { repo } = git.makeRepository()
    const { adapter, surface } = makeHarness(repo)

    // Clean repo refuses commitMessage prompt.
    await expect(adapter.promptFor('commitMessage')).rejects.toThrow(UI_TEXT.gitNothingToCommit)

    // Untracked + unstaged file builds commitMessage prompt including new file contents.
    writeFileSync(path.join(repo, 'added.ts'), 'export const answer = 42\n')
    const commitPrompt = await adapter.promptFor('commitMessage')
    expect(commitPrompt).toContain('added.ts')
    expect(commitPrompt).toContain('export const answer = 42')

    // Stage and commit on a feature branch, then build pullRequest prompt against base branch.
    const baseBranch = git.run(repo, 'branch', '--show-current')
    git.run(repo, 'checkout', '-b', 'feat/coverage')
    git.run(repo, 'add', 'added.ts')
    const stagedPrompt = await adapter.promptFor('commitMessage')
    expect(stagedPrompt).toContain('added.ts')
    git.run(
      repo,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@t',
      'commit',
      '-m',
      'Add answer constant',
    )

    // Pull request prompt refuses before the pull request form is open, and openPullRequest without a remote notices cleanly.
    await expect(adapter.promptFor('pullRequest', baseBranch)).rejects.toThrow(
      UI_TEXT.gitOpenPullRequestFirst,
    )
    await adapter.handleAction('openPullRequest')
    expect(surface.notices.some((n) => n.text === UI_TEXT.gitPushNoRemote)).toBe(true)

    // Plain commitMessage draft settlement through onEvent + generationSubmitted.
    const gen1 = adapter.generationStarting('commitMessage')
    expect(adapter.isGenerationCurrent(gen1)).toBe(true)
    adapter.onEvent({
      type: 'itemCompleted',
      item: {
        itemId: 'm1',
        kind: 'agentMessage',
        status: 'completed',
        turnId: 'turn-1',
        text: 'feat: add answer constant',
      },
    })
    adapter.onEvent({ type: 'turnCompleted', turnId: 'turn-1', terminal: 'completed' })
    adapter.generationSubmitted('turn-1', gen1)
    expect(
      surface.posts.some(
        (p) =>
          p.type === 'gitDraft' &&
          p.draft.kind === 'commitMessage' &&
          p.draft.message === 'feat: add answer constant',
      ),
    ).toBe(true)

    // Plain pullRequest draft settlement.
    const gen2 = adapter.generationStarting('pullRequest')
    adapter.generationSubmitted('turn-2', gen2)
    adapter.onEvent({
      type: 'itemCompleted',
      item: {
        itemId: 'm2',
        kind: 'agentMessage',
        status: 'completed',
        turnId: 'turn-2',
        text: 'Title: Add answer constant\n\nAdds the answer export.',
      },
    })
    adapter.onEvent({ type: 'turnCompleted', turnId: 'turn-2', terminal: 'completed' })
    expect(surface.posts.some((p) => p.type === 'gitDraft' && p.draft.kind === 'pullRequest')).toBe(
      true,
    )

    // Failed generation posts gitDraft with kind 'failed'.
    const gen3 = adapter.generationStarting('commitMessage')
    adapter.generationFailed(gen3)
    expect(
      surface.posts.some(
        (p) =>
          p.type === 'gitDraft' && p.draft.kind === 'failed' && p.draft.forKind === 'commitMessage',
      ),
    ).toBe(true)

    adapter.dispose()
  })

  it('pushes to a real bare remote, reports upToDate/declined/noRemote, and manages sessions & actions', async () => {
    const { repo } = git.makeRepository()
    const bare = mkdtempSync(path.join(scratch, 'bare-'))
    git.run(bare, 'init', '--bare', '-q')
    git.run(repo, 'remote', 'add', 'origin', bare)
    git.run(repo, 'push', '-q', '-u', 'origin', 'main')
    let shouldConfirm = false
    const links = createMemoryPullRequestLinkStore()
    await links.set(repo, 'sess-linked', {
      repository: 'RandyNorthrup/muse-spark-code',
      number: 42,
      title: 'Demo PR',
      url: 'https://github.com/RandyNorthrup/muse-spark-code/pull/42',
      linkedAt: Date.now(),
    })

    const { adapter, surface, trustConfirmed } = makeHarness(repo, {
      confirmPush: () => Promise.resolve(shouldConfirm),
      links,
    })

    // Already up-to-date right after clone/remote setup.
    await adapter.handleAction('push')
    expect(surface.notices.some((n) => n.text === UI_TEXT.gitPushUpToDate)).toBe(true)

    // Commit a new change; declined confirmPush reports gitPushDeclined without pushing.
    writeFileSync(path.join(repo, 'pushed.txt'), 'push me\n')
    git.run(repo, 'add', 'pushed.txt')
    git.run(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'Ready to push')
    await adapter.handleAction('push')
    expect(surface.notices.some((n) => n.text === UI_TEXT.gitPushDeclined)).toBe(true)

    // Accepted confirmPush actually pushes to the bare remote!
    shouldConfirm = true
    await adapter.handleAction('push')
    expect(git.run(bare, 'log', '-1', '--format=%s', 'main')).toBe('Ready to push')

    // Session link refresh, trustWorktree, signOutGitHub, cancel, and factory createRuntimeGit.
    adapter.postState(true)
    adapter.sessionChanged('sess-linked')
    await new Promise((resolve) => {
      setTimeout(resolve, 40)
    })
    expect(surface.posts.some((p) => p.type === 'gitState')).toBe(true)
    await adapter.handleAction('trustWorktree')
    expect(trustConfirmed()).toBe(1)
    await adapter.handleAction('cancelGitHubSignIn')
    await adapter.handleAction('signOutGitHub')
    await adapter.handleAction('cancel')
    adapter.sessionChanged(undefined)
    adapter.dispose()

    // Untrusted/held repository refuses actions cleanly through createRuntimeGit.
    const heldPanel = createPanelRecord()
    const heldPort = createRuntimeGit(
      heldPanel.surface,
      buildGitDeps(repo, {
        links,
        trusted: () => false,
        confirmPush: () => Promise.resolve(false),
      }),
    )
    await heldPort.handleAction('openCommit')
    expect(heldPanel.notices.some((n) => n.text === UI_TEXT.gitRestricted)).toBe(true)
    heldPort.dispose()
  })
})
