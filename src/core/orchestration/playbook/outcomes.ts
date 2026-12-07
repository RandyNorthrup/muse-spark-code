import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
  rmSync,
  type Stats,
} from 'node:fs'
import path from 'node:path'
import {
  GIT_OUTPUT_MAX_BYTES,
  GIT_TIMEOUT_MS,
  PLAYBOOK_HOOK_NAMES,
} from '../../../shared/constants'
import {
  playbookConfigSnapshotSchema,
  type PlaybookConfigSnapshot,
  type PlaybookRecord,
  type PlaybookPushRange,
} from '../../../shared/playbook'
import { processGitPath } from '../../../host/git'
import { workspaceChildEnvironment } from '../../execGuard'
import { runTreeSync } from '../../../host/processTree'
import { createHash } from 'node:crypto'
import { type SpawnSyncOptions, type SpawnSyncReturns } from 'node:child_process'
import { tmpdir } from 'node:os'
import { UI_TEXT } from '../../../shared/l10n/text'
import { redactSecrets } from '../../../shared/redact'
import { withoutCredentials } from '../../credentialEnvironment'
import { withoutHostVariables } from '../../hostVariables'

/** Tagged effects go through the harness's ordinary tool policy. Hooks receive
their real arguments/stdin, never an altered script or a substitute command. */
export interface PlaybookHookEffect {
  readonly kind: 'git' | 'hook'
  readonly cwd: string
  readonly command: string
  readonly args: readonly string[]
}
export interface PlaybookHookAdmission {
  admit(effect: PlaybookHookEffect): boolean
  /** The harness's preprepared job/tree registry executes the
  original effect with these options and returns only after its entire
  tree is ended. Required on Windows; preferred for Linux cgroups/scopes. */
  readonly runContained?: (
    effect: PlaybookHookEffect,
    options: SpawnSyncOptions,
  ) => SpawnSyncReturns<Buffer>
}
type Work = Extract<PlaybookRecord, { kind: 'work' }>['value']
type Receipt = Extract<PlaybookRecord, { kind: 'verification' }>['value']

/** Synchronous state transition: missing receipts never emit push/done. The
owner publishes every returned record with journal CAS before admission. */
export function hasOutcomeReceipts(
  commits: readonly string[],
  digest: string,
  records: readonly PlaybookRecord[],
  scope: Receipt['scope'] = 'commit',
): boolean {
  return commits.every((commit) =>
    records.some(
      (record) =>
        record.kind === 'verification' &&
        record.value.scope === scope &&
        record.value.commit === commit &&
        record.value.hookDigest === digest &&
        record.value.result === 'pass',
    ),
  )
}

export function hookVerificationDigest(base: string, range?: PlaybookPushRange): string {
  return range
    ? createHash('sha256').update(base).update(JSON.stringify(range)).digest('hex')
    : base
}

export class PlaybookOutcomes {
  private hookFolder: string | undefined
  private hasConfiguredHooks = false
  constructor(
    private readonly workspace: string,
    private readonly admission: PlaybookHookAdmission,
  ) {}

  /**
  git resolved outside the workspace (links followed): a `git` planted in
  the repository never runs (D24). Every effect spawns this command, so
  the admission sees the absolute path it approves.
  */
  private gitCommand(): string {
    const git = processGitPath(this.workspace)
    if (git === undefined) throw new Error(UI_TEXT.playbookUnavailable)
    return git
  }

  private effect(
    kind: PlaybookHookEffect['kind'],
    cwd: string,
    args: readonly string[],
  ): PlaybookHookEffect {
    return { kind, cwd, command: this.gitCommand(), args }
  }

  private bytes(effect: PlaybookHookEffect, isMissingAllowed = false): Buffer {
    if (!this.admission.admit(effect)) throw new Error(UI_TEXT.playbookUnavailable)
    const scrubbed = withoutHostVariables(
      Object.fromEntries(
        Object.entries(withoutCredentials(process.env)).filter(
          ([name]) => !/^(?:GIT_.*|HUSKY|HUSKY_SKIP_HOOKS)$/iu.test(name),
        ),
      ),
      process.platform,
    )
    const options = {
      cwd: effect.cwd,
      // The child runs with the effect's working directory, which for a
      // linked worktree is a checkout outside the main workspace: the
      // guarded child PATH excludes both, so git's own bare-name helpers
      // (`ssh`, `git-remote-https`) never run a planting from either.
      env: workspaceChildEnvironment(
        process.platform,
        workspaceChildEnvironment(process.platform, scrubbed, {
          workspaceRoot: this.workspace,
          realpath: realpathSync,
        }),
        { workspaceRoot: effect.cwd, realpath: realpathSync },
      ),
      timeout: GIT_TIMEOUT_MS,
      maxBuffer: GIT_OUTPUT_MAX_BYTES,
      windowsHide: true,
      detached: process.platform !== 'win32',
      killSignal: 'SIGKILL' as const,
    }
    // Ref/index plumbing can invoke repository hooks too. Every Windows
    // Git child needs the prepared registry job, including worktree cleanup.
    if (process.platform === 'win32' && !this.admission.runContained)
      throw new Error(UI_TEXT.playbookUnavailable)
    const result = this.admission.runContained
      ? this.admission.runContained(effect, options)
      : runTreeSync(effect.command, effect.args, options)

    if (
      isMissingAllowed &&
      result.status === 1 &&
      result.stdout.length === 0 &&
      result.stderr.length === 0 &&
      !result.error
    )
      return Buffer.alloc(0)
    if (result.status !== 0 || result.error) {
      const stdout = Buffer.isBuffer(result.stdout) ? result.stdout.toString('utf8') : ''
      const stderr = Buffer.isBuffer(result.stderr) ? result.stderr.toString('utf8') : ''
      throw new Error(
        redactSecrets(
          `${UI_TEXT.playbookUnavailable}\n${result.error?.message ?? stdout + stderr}`,
        ),
      )
    }
    return effect.kind === 'hook' ? Buffer.concat([result.stdout, result.stderr]) : result.stdout
  }

  private run(effect: PlaybookHookEffect, isMissingAllowed = false): string {
    return this.bytes(effect, isMissingAllowed).toString('utf8')
  }

  private git(args: readonly string[], cwd = this.workspace): string {
    return this.run(this.effect('git', cwd, args)).trimEnd()
  }

  private readHookLocation(): {
    readonly hookDir: string
    readonly hooksPath: string
    readonly root: string
  } {
    const hookDir = this.git(['rev-parse', '--path-format=absolute', '--git-path', 'hooks'])
    const hooksPath = this.run(
      this.effect('git', this.workspace, ['config', '--get', '--show-origin', 'core.hooksPath']),
      true,
    ).trimEnd()
    // Wrapper directories named '_' share their containing hook set. Keep
    // that byte boundary without interpreting any wrapper/body/startup code.
    const root = hookDir.replaceAll('\\', '/').endsWith('/_') ? path.dirname(hookDir) : hookDir
    return { hookDir, hooksPath, root }
  }

  /** The checked-out branch, when there is one, and its commit: what a dispatch brief records. */
  head(): { readonly ref: string | undefined; readonly commit: string } {
    const ref = this.run(
      this.effect('git', this.workspace, ['symbolic-ref', '--quiet', 'HEAD']),
      true,
    ).trimEnd()
    return {
      ref: ref === '' ? undefined : ref,
      commit: this.git(['rev-parse', '--verify', 'HEAD^{commit}']),
    }
  }

  reachable(refs: readonly string[]): string[] {
    if (refs.length === 0 || refs.some((ref) => !ref.startsWith('refs/') || /[\s\0]/u.test(ref)))
      throw new Error(UI_TEXT.playbookUnavailable)
    const tips = refs
      .map((ref) =>
        this.run(
          this.effect('git', this.workspace, ['rev-parse', '--verify', '--quiet', ref]),
          true,
        ).trimEnd(),
      )
      .filter(Boolean)
    return tips.length > 0
      ? this.git(['rev-list', ...tips, '--'])
          .split('\n')
          .filter(Boolean)
      : []
  }

  snapshot(): string[] {
    // Shared refs plus each worktree's private namespaces. HEAD alone does
    // not expose a commit reachable only through another worktree's ref.
    const refs = this.git(['for-each-ref', '--format=%(objectname)']).split('\n').filter(Boolean)
    const worktrees = this.git(['worktree', 'list', '--porcelain', '-z']).split('\0')
    for (const entry of worktrees) {
      if (!entry.startsWith('worktree ')) continue
      refs.push(
        ...this.git(
          [
            'for-each-ref',
            '--format=%(objectname)',
            'refs/worktree/',
            'refs/bisect/',
            'refs/rewritten/',
          ],
          entry.slice('worktree '.length),
        )
          .split('\n')
          .filter(Boolean),
      )
    }
    const heads = worktrees
      .filter((line) => line.startsWith('HEAD '))
      .map((line) => line.slice('HEAD '.length))
      .filter((oid) => !/^0+$/u.test(oid))
    const tips = [...new Set([...refs, ...heads])]
    return tips.length > 0
      ? this.git(['rev-list', ...tips, '--'])
          .split('\n')
          .filter(Boolean)
      : []
  }

  pushAnchor(range: PlaybookPushRange): string | undefined {
    const update = range.updates.find((item) => !/^0+$/u.test(item.localOid))
    return update ? this.git(['rev-parse', '--verify', update.localOid + '^{commit}']) : undefined
  }

  commits(work: Work, range?: PlaybookPushRange, initialBaseline = work.baseline): string[] {
    const baseline = new Set(work.baseline)
    const commits = this.snapshot().filter((commit) => !baseline.has(commit))
    if (!range) return commits
    const tips = range.updates
      .filter((update) => !/^0+$/u.test(update.localOid))
      .map((update) => update.localOid)
    if (range.updates.length === 0) throw new Error(UI_TEXT.playbookUnavailable)
    if (tips.length === 0) return commits
    const initial = new Set(initialBaseline)
    const introduced = this.git(['rev-list', ...tips, '--'])
      .split('\n')
      .filter((commit) => commit && !initial.has(commit))
    return [...new Set([...commits, ...introduced])]
  }

  /** G17: the shared-config facts the hook digest covers, for drift reports.
  The effective hooks-path source line plus the sorted hook file list. */
  configSnapshot(): PlaybookConfigSnapshot {
    const { hookDir, hooksPath, root } = this.readHookLocation()
    const files: string[] = []
    walkHookTree(
      root,
      (entry, stat) => {
        if (!stat.isDirectory()) files.push(path.relative(hookDir, entry).replaceAll('\\', '/'))
      },
      false,
    )
    return playbookConfigSnapshotSchema.parse({
      hooksPath,
      files: files.toSorted((a, b) => a.localeCompare(b)),
    })
  }

  /** Bind receipts to the exact configured hook bytes and exact push range,
  returning both the digest and matching G17 config snapshot from one git read
  and directory walk so beginWork avoids duplicate git subprocesses and any gap
  between digest and config. Symlinks cannot silently replace the hook set. */
  digestAndConfig(range?: PlaybookPushRange): {
    readonly hookDigest: string
    readonly config: PlaybookConfigSnapshot
  } {
    const { hookDir, hooksPath, root } = this.readHookLocation()
    this.hookFolder = hookDir
    this.hasConfiguredHooks =
      hooksPath.length > 0 ||
      (existsSync(hookDir) && readdirSync(hookDir).some((name) => !name.endsWith('.sample')))
    // Earlier receipts can attest to a skipped Husky body. An epoch change
    // rejects those receipts and their frozen work digest without erasing history.
    const hash = createHash('sha256')
      .update('playbook/source-hooks/v3')
      .update(hooksPath.replaceAll('\\', '/'))
    const files: string[] = []
    walkHookTree(
      root,
      (entry, stat) => {
        const relative = path.relative(hookDir, entry).replaceAll('\\', '/')
        hash.update(relative).update(String(stat.mode))
        if (stat.isDirectory()) return
        files.push(relative)
        hash.update(readFileSync(entry))
      },
      true,
    )
    return {
      hookDigest: hookVerificationDigest(hash.digest('hex'), range),
      config: playbookConfigSnapshotSchema.parse({
        hooksPath,
        files: files.toSorted((a, b) => a.localeCompare(b)),
      }),
    }
  }

  /** Bind receipts to the exact configured hook bytes and exact push range.
  Symlinks cannot silently replace the configured hook set. */
  digest(range?: PlaybookPushRange): string {
    return this.digestAndConfig(range).hookDigest
  }

  verify(
    work: Work,
    commit: string,
    digest: string,
    at: number,
    range?: PlaybookPushRange,
  ): {
    readonly receipt: Receipt
    readonly output: string
  } {
    const scope = range ? 'push' : 'commit'
    let output = ''
    let result: Receipt['result'] = 'fail'
    const directory = mkdtempSync(path.join(tmpdir(), 'muse-playbook-hooks-'))
    const isolated = path.join(directory, 'tree')
    let isAddAttempted = false
    let rootRef: string | undefined
    try {
      const object = this.bytes(this.effect('git', this.workspace, ['cat-file', 'commit', commit]))
      const separator = object.indexOf('\n\n')
      if (separator === -1) throw new Error(UI_TEXT.playbookUnavailable)
      const headers = object.subarray(0, separator).toString('utf8').split('\n')
      const parent = headers.find((line) => line.startsWith('parent '))?.slice('parent '.length)
      const tree = headers.find((line) => line.startsWith('tree '))?.slice('tree '.length)
      isAddAttempted = true
      this.git(['worktree', 'add', '--detach', isolated, commit])
      // Stage the commit's complete tree against its first parent, exactly the
      // state that pre-commit and staged scanners are defined to inspect.
      if (!range && parent) this.git(['update-ref', 'HEAD', parent], isolated)
      else if (!range) {
        rootRef = `refs/heads/muse-playbook-verification/${work.id}/${commit}`
        this.git(['symbolic-ref', 'HEAD', rootRef], isolated)
      }
      this.git(['read-tree', commit], isolated)
      const hooks = this.hookFolder
      if (!hooks || this.digest(range) !== digest) throw new Error(UI_TEXT.playbookUnavailable)
      const message = path.join(directory, 'message')
      writeFileSync(message, object.subarray(separator + 2))
      const originalMessage = readFileSync(message)
      for (const hook of PLAYBOOK_HOOK_NAMES) {
        if ((hook === 'pre-push') !== (range !== undefined)) continue
        const args: string[] = []
        if (hook === 'commit-msg') args.push(message)
        else if (hook === 'pre-push' && range) args.push(range.remote, range.url)
        const input =
          hook === 'pre-push' && range
            ? range.updates
                .map(
                  (update) =>
                    `${update.localRef} ${update.localOid} ${update.remoteRef} ${update.remoteOid}\n`,
                )
                .join('')
            : undefined
        const stdinFile = path.join(directory, 'push-range')
        if (input !== undefined) writeFileSync(stdinFile, input)
        output += this.run(
          this.effect('hook', isolated, [
            '-c',
            `core.hooksPath=${hooks}`,
            'hook',
            'run',
            ...(this.hasConfiguredHooks ? [] : ['--ignore-missing']),
            ...(input === undefined ? [] : [`--to-stdin=${stdinFile}`]),
            hook,
            '--',
            ...args,
          ]),
        )
      }
      const head = this.run(
        this.effect('git', isolated, ['rev-parse', '--verify', '--quiet', 'HEAD']),
        true,
      ).trimEnd()
      if (
        head !== (range ? commit : (parent ?? '')) ||
        this.git(['write-tree'], isolated) !== tree ||
        this.git(['diff', '--no-ext-diff', '--no-textconv', '--exit-code'], isolated) !== '' ||
        !readFileSync(message).equals(originalMessage) ||
        this.digest(range) !== digest
      )
        throw new Error(UI_TEXT.playbookUnavailable)
      result = 'pass'
    } catch (error) {
      output += error instanceof Error ? redactSecrets(error.message) : UI_TEXT.playbookUnavailable
    } finally {
      // Git may register a worktree before post-checkout fails. Attempt Git
      // cleanup even when add did not return successfully; prune after rm.
      for (const args of [
        ...(rootRef ? [['update-ref', '-d', rootRef]] : []),
        ...(isAddAttempted ? [['worktree', 'remove', '--force', isolated]] : []),
      ]) {
        try {
          this.git(args)
        } catch (error) {
          result = 'fail'
          output +=
            error instanceof Error ? redactSecrets(error.message) : UI_TEXT.playbookUnavailable
        }
      }
      try {
        rmSync(directory, { recursive: true, force: true })
      } catch (error) {
        result = 'fail'
        output +=
          error instanceof Error ? redactSecrets(error.message) : UI_TEXT.playbookUnavailable
      }
      if (isAddAttempted) {
        try {
          this.git(['worktree', 'prune'])
        } catch (error) {
          result = 'fail'
          output +=
            error instanceof Error ? redactSecrets(error.message) : UI_TEXT.playbookUnavailable
        }
      }
    }

    return {
      receipt: {
        workId: work.id,
        moduleId: work.moduleId,
        commit,
        hookDigest: digest,
        scope,
        result,
        at,
      },
      output: redactSecrets(output),
    }
  }
}

function walkHookTree(
  root: string,
  onEntry: (entry: string, stat: Stats) => void,
  shouldRejectSymlinks: boolean,
): void {
  const visit = (entry: string): void => {
    if (!existsSync(entry)) return
    const stat = lstatSync(entry)
    if (stat.isSymbolicLink()) {
      if (shouldRejectSymlinks) throw new Error(UI_TEXT.playbookUnavailable)
      return
    }
    onEntry(entry, stat)
    if (!stat.isDirectory()) return
    const children = readdirSync(entry).toSorted((a, b) => a.localeCompare(b))
    for (const child of children) visit(path.join(entry, child))
  }
  visit(root)
}
