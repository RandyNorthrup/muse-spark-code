import { Buffer } from 'node:buffer'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { runnerEnvironment } from '../../src/core/runners/runnerConfig'
import {
  RunnerUntrustedError,
  WindowsCommandTooLongError,
  type CheckJob,
} from '../../src/core/runners/routing'
import {
  isRunnerPolicyRefusal,
  RUNNER_EXECUTION_POLICY_MARKER,
  runnerInvocation,
  runnerSshArgs,
  runnerWindowsLaunchArgs,
  runnerWindowsRemoteCommand,
  SshRunner,
} from '../../src/host/runners/sshRunner'
import { RUNNER_WINDOWS_COMMAND_MAX_CHARS } from '../../src/shared/constants'
import type { Runner } from '../../src/shared/team'
import { checkProcess, runnerTestGit } from './helpers/runnerProcesses'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function sampleRunner(overrides: Partial<Runner> = {}): Runner {
  return {
    id: 'r-test',
    destination: 'runner@127.0.0.1',
    port: 9,
    os: 'linux',
    workFolder: '/tmp/muse-runner-work',
    maxJobs: 2,
    labels: ['fast'],
    commandClasses: ['tests'],
    setupCommand: 'true',
    cacheKey: 'cache-1',
    environmentNames: [],
    ...overrides,
  }
}

function sampleJob(cwd: string, overrides: Partial<CheckJob> = {}): CheckJob {
  const controller = new AbortController()
  return {
    runId: 'run-1',
    cwd,
    command: 'echo ok',
    commandClass: 'tests',
    labels: [],
    preferredRunners: [],
    timeoutMs: 10_000,
    lockfiles: [],
    signal: controller.signal,
    onOutput: () => undefined,
    ...overrides,
  }
}

describe('SshRunner command construction, policy-refusal markers, trust/length/lockfile/signal guards, and real offline run', () => {
  it('builds pinned SSH flags, Windows UTF-16LE encoded commands, policy markers, and OS-specific helper invocations', () => {
    const linuxRunner = sampleRunner({ os: 'linux', port: 2222 })
    const args = runnerSshArgs(linuxRunner)
    expect(args).toContain('BatchMode=yes')
    expect(args).toContain('StrictHostKeyChecking=yes')
    expect(args).toContain('ForwardAgent=no')
    expect(args).toContain('-p')
    expect(args).toContain('2222')
    expect(args.at(-1)).toBe('runner@127.0.0.1')

    const noPortArgs = runnerSshArgs(sampleRunner({ port: undefined }))
    expect(noPortArgs).not.toContain('-p')

    const winArgs = runnerWindowsLaunchArgs('Write-Output 1')
    expect(winArgs).toContain('-EncodedCommand')
    expect(winArgs).not.toContain('-Command')
    const encoded = winArgs.at(-1) ?? ''
    expect(Buffer.from(encoded, 'base64').toString('utf16le')).toBe('Write-Output 1')
    expect(runnerWindowsRemoteCommand('exit 0')).toContain('< NUL')

    expect(
      isRunnerPolicyRefusal(
        `err ${RUNNER_EXECUTION_POLICY_MARKER} category=SecurityError fqid=UnauthorizedAccess`,
      ),
    ).toBe(true)
    expect(isRunnerPolicyRefusal('ordinary stderr')).toBe(false)
    expect(isRunnerPolicyRefusal(undefined)).toBe(false)

    const linuxInvoke = runnerInvocation(linuxRunner, '/tmp/helper.sh', 'health', ['2'])
    expect(linuxInvoke).toContain('bash ')
    expect(linuxInvoke).toContain('health')

    const winRunner = sampleRunner({ os: 'win32', workFolder: String.raw`C:\runner\work` })
    const winInvoke = runnerInvocation(winRunner, String.raw`C:\runner\helper.ps1`, 'selftest', [
      '5000',
    ])
    expect(winInvoke).toContain('try { & ')
    expect(winInvoke).toContain(RUNNER_EXECUTION_POLICY_MARKER)
  })

  it('refuses untrusted workspaces, aborted signals, oversized Windows commands, and returns offline on unreachable real SSH run', async () => {
    const scratch = await roots.fresh('ssh-runner-scratch-')
    const repo = await roots.fresh('ssh-runner-repo-')
    await runnerTestGit(repo, 'init')
    await writeFile(path.join(repo, 'README.md'), 'hello\n')
    await runnerTestGit(repo, 'add', 'README.md')
    await runnerTestGit(
      repo,
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      'commit',
      '-m',
      'init',
    )

    let isTrusted = false
    const ssh = new SshRunner({
      file: 'git',
      run: checkProcess,
      env: runnerEnvironment(process.env),
      ssh: 'ssh',
      helperFolder: path.resolve('native/runner'),
      scratch,
      isTrusted: () => isTrusted,
      assertWorkingCopy: () => Promise.resolve(),
      now: () => Date.now(),
      wait: () => Promise.resolve(),
    })

    // Untrusted workspace throws RunnerUntrustedError on test/sample/end/run
    await expect(ssh.test(sampleRunner())).rejects.toThrow(RunnerUntrustedError)
    await expect(ssh.sample(sampleRunner())).rejects.toThrow(RunnerUntrustedError)
    await expect(ssh.end(sampleRunner(), '/tmp/h.sh', 'run-1')).rejects.toThrow(
      RunnerUntrustedError,
    )
    await expect(ssh.run(sampleRunner(), sampleJob(repo))).rejects.toThrow(RunnerUntrustedError)

    isTrusted = true

    // Aborted signal rejects immediately
    const aborted = new AbortController()
    aborted.abort(new DOMException('stopped', 'AbortError'))
    await expect(
      ssh.run(sampleRunner(), sampleJob(repo, { signal: aborted.signal })),
    ).rejects.toThrow()

    // Invalid runId fails schema before any process runs
    await expect(ssh.end(sampleRunner(), '/tmp/h.sh', '../bad')).rejects.toThrow()

    // Oversized Windows command throws WindowsCommandTooLongError before launching SSH
    const giantHelper = `C:\\${'a'.repeat(RUNNER_WINDOWS_COMMAND_MAX_CHARS)}.ps1`
    await expect(
      ssh.end(
        sampleRunner({ os: 'win32', workFolder: String.raw`C:\runner\work` }),
        giantHelper,
        'run-1',
      ),
    ).rejects.toThrow(WindowsCommandTooLongError)

    // Real unreachable SSH run returns { kind: 'offline' } cleanly without throwing
    const offlineRun = await ssh.run(sampleRunner(), sampleJob(repo))
    expect(offlineRun).toEqual({ kind: 'offline' })
  }, 30_000)
})
