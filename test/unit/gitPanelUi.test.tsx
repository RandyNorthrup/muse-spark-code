// @vitest-environment jsdom
// Real-code UI and state workflow coverage for GitPanel
// (src/webview/components/GitPanel.tsx) and gitState
// (src/webview/state/gitState.ts).
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GITHUB_DEVICE_VERIFICATION_URL, UI_TEXT } from '../../src/shared/constants'
import type { GitAction, GitDraftKind, PullRequestView } from '../../src/shared/git'
import { GitPanel } from '../../src/webview/components/GitPanel'
import {
  initialGitUiState,
  withCommitForm,
  withDone,
  withDraft,
  withGitState,
  withPullRequestForm,
  type GitFormEdit,
  type GitUiState,
} from '../../src/webview/state/gitState'

interface RecordedGitCallbacks {
  readonly actions: GitAction[]
  readonly edits: GitFormEdit[]
  readonly links: string[]
  readonly copied: string[]
  readonly generated: GitDraftKind[]
  commits: number
  prs: number
  closes: number
}

function makeRecorder(): RecordedGitCallbacks {
  return {
    actions: [],
    edits: [],
    links: [],
    copied: [],
    generated: [],
    commits: 0,
    prs: 0,
    closes: 0,
  }
}

function renderGitPanel(git: GitUiState, rec: RecordedGitCallbacks) {
  return render(
    <GitPanel
      git={git}
      isInert={false}
      canGenerate={true}
      onAction={(a) => {
        rec.actions.push(a)
      }}
      onEdit={(e) => {
        rec.edits.push(e)
      }}
      onClose={() => {
        rec.closes += 1
      }}
      onCommit={() => {
        rec.commits += 1
      }}
      onCreatePullRequest={() => {
        rec.prs += 1
      }}
      onGenerate={(k) => {
        rec.generated.push(k)
      }}
      onOpenLink={(u) => {
        rec.links.push(u)
      }}
      onCopy={(t) => {
        rec.copied.push(t)
      }}
    />,
  )
}

describe('GitPanel cards, pull request states, commit and pull request forms', () => {
  it('returns null when idle and renders hold card, device-flow card, worktree, and PR strip variants', () => {
    const rec = makeRecorder()
    const empty = renderGitPanel(initialGitUiState, rec)
    expect(empty.container).toBeEmptyDOMElement()
    empty.unmount()

    // Hold card with PR + restricted mode + GitHub device-flow code + worktree PR + PR strip (failed/running checks)
    const state1 = withGitState(initialGitUiState, {
      hold: {
        isRestricted: true,
        pullRequest: {
          repository: 'owner/repo',
          number: 42,
          title: 'External feature branch',
          author: 'octocat',
          url: 'https://github.com/owner/repo/pull/42',
        },
      },
      github: {
        code: {
          userCode: 'ABCD-1234',
          verificationUri: GITHUB_DEVICE_VERIFICATION_URL,
          expiresAt: 1_760_000_000_000,
        },
      },
      worktree: { repositoryRoot: '/repo', pullRequestNumber: 42 },
      pullRequest: {
        repository: 'owner/repo',
        number: 42,
        title: 'External feature branch',
        url: 'https://github.com/owner/repo/pull/42',
        state: 'open',
        isDraft: true,
        checks: {
          passed: 2,
          failed: 1,
          running: 1,
          skipped: 1,
          cancelled: 1,
          failedNames: ['unit-tests'],
          other: ['pending-deploy'],
        },
        checkedAt: 1_760_000_000_000,
      },
    })

    const v1 = renderGitPanel(state1, rec)
    expect(screen.getByText('ABCD-1234')).toBeInTheDocument()
    expect(screen.getByText(UI_TEXT.worktreeHoldRestricted)).toBeInTheDocument()
    expect(screen.getByText(UI_TEXT.gitStateDraft)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.worktreeTrustButton }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitOpenOnGitHub }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitHubCopyCode }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitHubOpenPage }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitCancel }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitRefresh }))

    expect(rec.actions).toEqual(['trustWorktree', 'cancelGitHubSignIn', 'refreshPullRequest'])
    expect(rec.copied).toEqual(['ABCD-1234'])
    expect(rec.links).toEqual([
      'https://github.com/owner/repo/pull/42',
      GITHUB_DEVICE_VERIFICATION_URL,
    ])
    v1.unmount()

    // PR strip variants: merged, closed, open ready, unknown state, needsSignIn, and GitHub account sign out
    const variants: readonly PullRequestView[] = [
      {
        repository: 'owner/repo',
        number: 1,
        title: 'Merged PR',
        url: 'https://github.com/owner/repo/pull/1',
        state: 'closed',
        isMerged: true,
        checks: {
          passed: 3,
          failed: 0,
          running: 0,
          skipped: 0,
          cancelled: 0,
          failedNames: [],
          other: [],
        },
      },
      {
        repository: 'owner/repo',
        number: 2,
        title: 'Closed PR',
        url: 'https://github.com/owner/repo/pull/2',
        state: 'closed',
        needsSignIn: true,
      },
      {
        repository: 'owner/repo',
        number: 3,
        title: 'Unknown State PR',
        url: 'https://github.com/owner/repo/pull/3',
        state: 'queued',
        problem: 'Rate limited',
        checks: {
          passed: 0,
          failed: 0,
          running: 1,
          skipped: 0,
          cancelled: 0,
          failedNames: [],
          other: ['custom'],
        },
      },
    ]

    for (const pr of variants) {
      const rec2 = makeRecorder()
      const state = withGitState(initialGitUiState, {
        hold: { isRestricted: false },
        worktree: { branch: 'feat/demo', repositoryRoot: '/repo' },
        github: { account: { source: 'deviceFlow', login: 'octocat' } },
        pullRequest: pr,
      })
      const view = renderGitPanel(state, rec2)
      fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitHubSignOut }))
      expect(rec2.actions).toContain('signOutGitHub')
      view.unmount()
    }
  })

  it('drives CommitForm and PullRequestForm edits, drafts, submission, and gitState transitions', () => {
    const rec = makeRecorder()
    let state = withCommitForm(initialGitUiState, {
      branch: 'feat/coverage',
      staged: 1,
      unstaged: 2,
      files: [
        { path: 'src/a.ts', isStaged: true },
        { path: 'src/b.ts', isStaged: false },
      ],
      moreFiles: 3,
    })
    // Apply a model draft through real gitState reducer
    state = withDraft(state, { kind: 'commitMessage', message: 'test: cover git panel' })
    expect(state.form?.kind).toBe('commit')

    const vCommit = renderGitPanel(state, rec)
    const msgArea = screen.getByRole('textbox')
    fireEvent.change(msgArea, { target: { value: 'feat: refined commit message' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitGenerate }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitCommitAction }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitCancel }))

    expect(rec.edits).toEqual([
      { field: 'message', value: 'feat: refined commit message' },
      { field: 'includeUnstaged', value: true },
    ])
    expect(rec.generated).toEqual(['commitMessage'])
    expect(rec.commits).toBe(1)
    expect(rec.closes).toBe(1)
    vCommit.unmount()

    // Done closes the form; failure draft clears generation
    expect(withDone(state, 'commit', true).form).toBeUndefined()

    // PullRequestForm with push needed (commits count) + fork headRepository + draft fill + submit
    const recPr = makeRecorder()
    let prState = withPullRequestForm(initialGitUiState, {
      repository: 'owner/repo',
      headRepository: 'fork/repo',
      remote: 'origin',
      remoteUrl: 'https://github.com/fork/repo.git',
      head: 'feat/coverage',
      base: 'main',
      push: 'needed',
      commits: 2,
    })
    prState = withDraft(prState, {
      kind: 'pullRequest',
      title: 'Add GitPanel tests',
      body: 'Covers commit and PR forms.',
    })
    const vPr = renderGitPanel(prState, recPr)
    const inputs = screen.getAllByRole('textbox')
    fireEvent.change(inputs[0]!, { target: { value: 'develop' } })
    fireEvent.change(inputs[1]!, { target: { value: 'Updated PR title' } })
    fireEvent.change(inputs[2]!, { target: { value: 'Updated PR body' } })
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitGenerate }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.gitPrCreateDraft }))

    expect(recPr.edits).toEqual([
      { field: 'base', value: 'develop' },
      { field: 'title', value: 'Updated PR title' },
      { field: 'body', value: 'Updated PR body' },
      { field: 'isDraft', value: false },
    ])
    expect(recPr.generated).toEqual(['pullRequest'])
    expect(recPr.prs).toBe(1)
    vPr.unmount()

    // Also render push: 'behind' branch note
    const behindState = withPullRequestForm(initialGitUiState, {
      repository: 'owner/repo',
      remote: 'origin',
      remoteUrl: 'https://github.com/owner/repo.git',
      head: 'feat/behind',
      base: 'main',
      push: 'behind',
    })
    const vBehind = renderGitPanel(behindState, makeRecorder())
    expect(screen.getByText(UI_TEXT.gitPrBehind)).toBeInTheDocument()
    vBehind.unmount()
  })
})
