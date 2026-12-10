// Fresh-install Muse Code in-panel sign-in contracts:
// 1. A folder-less VS Code window (`workspaceRoot === undefined`) has no
//    workspace checkpoint namespace to protect, so `resolveCheckpointNamespace`
//    returns `isNamespaceKnown: true` and `markNativeBackend` / `markTurn`
//    succeed while `availability()` reports `noFolder`; an open workspace whose
//    canonical root fails to resolve still fails closed (`isNamespaceKnown: false`).
// 2. The short-lived account host runs memory-only (`--no-session-log`), and a
//    non-clean shutdown never masks a sign-in outcome or startup cause.
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { causeForLog } from '../../src/core/backends/musecode/logText'
import { resolveShellSandbox, serveArguments } from '../../src/core/backends/musecode/sandbox'
import { accountServeArguments, closeAccountHost } from '../../src/host/auth/accountHost'
import { createCheckpointPort } from '../../src/host/checkpoints/checkpointHost'
import { resolveCheckpointNamespace } from '../../src/host/checkpoints/checkpointLocation'
import type { Logger } from '../../src/host/logger'
import { MUSE_NO_SESSION_LOG_ARG, UI_TEXT } from '../../src/shared/constants'
import { usingTempDir } from './helpers/temporaryFolders'

const silent = (): undefined => undefined

function captureWarnings(): { readonly log: Logger; readonly warnings: string[] } {
  const warnings: string[] = []
  return {
    warnings,
    log: {
      trace: silent,
      info: silent,
      warn: (message: string) => {
        warnings.push(message)
      },
      error: silent,
    },
  }
}

describe('fresh-install sign-in namespace and account host', () => {
  it('allows native startup and turns when no workspace folder is open', async () => {
    await usingTempDir('fresh-signin-nofolder-', async (storageDir) => {
      let didFail = false
      const resolved = await resolveCheckpointNamespace(
        undefined,
        storageDir,
        process.platform,
        () => {
          didFail = true
        },
      )
      expect(didFail).toBe(false)
      expect(resolved).toEqual({ location: undefined, isNamespaceKnown: true })

      const checkpoints = createCheckpointPort({
        isNamespaceKnown: () => resolved.isNamespaceKnown,
        store: undefined,
        isWorkspaceTrusted: () => false,
        isEnabled: () => true,
        hasGit: () => false,
      })
      expect(checkpoints.availability()).toBe('noFolder')
      await expect(checkpoints.markNativeBackend()).resolves.toBeUndefined()
      await expect(checkpoints.markTurn('turn-1', true)).resolves.toBeUndefined()
      await expect(checkpoints.markUnprovenProcess()).resolves.toBeUndefined()
    })
  })

  it('resolves a real workspace directory with a known namespace', async () => {
    await usingTempDir('fresh-signin-folder-', async (root) => {
      const workspaceDir = path.join(root, 'workspace')
      const storageDir = path.join(root, 'storage')
      await usingTempDir('fresh-signin-ws-', async (realWorkspace) => {
        const resolved = await resolveCheckpointNamespace(
          realWorkspace,
          storageDir,
          process.platform,
        )
        expect(resolved.isNamespaceKnown).toBe(true)
        expect(resolved.location).toBeDefined()
        expect(resolved.location?.storageDir.startsWith(storageDir)).toBe(true)
        expect(workspaceDir).not.toBe(realWorkspace)
      })
    })
  })

  it('fails closed when an open workspace root cannot be canonicalized or is not a directory', async () => {
    await usingTempDir('fresh-signin-broken-ws-', async (root) => {
      const storageDir = path.join(root, 'storage')
      const missingWorkspace = path.join(root, 'does-not-exist')
      const fileWorkspace = path.join(root, 'not-a-dir.txt')
      await writeFile(fileWorkspace, 'plain file', 'utf8')

      for (const badWorkspace of [missingWorkspace, fileWorkspace]) {
        const errors: unknown[] = []
        const resolved = await resolveCheckpointNamespace(
          badWorkspace,
          storageDir,
          process.platform,
          (error) => {
            errors.push(error)
          },
        )
        expect(errors).toHaveLength(1)
        expect(errors[0]).toBeInstanceOf(Error)
        expect(resolved).toEqual({ location: undefined, isNamespaceKnown: false })

        const checkpoints = createCheckpointPort({
          isNamespaceKnown: () => resolved.isNamespaceKnown,
          store: undefined,
          isWorkspaceTrusted: () => true,
          isEnabled: () => true,
          hasGit: () => true,
        })
        await expect(checkpoints.markNativeBackend()).rejects.toThrow(
          UI_TEXT.checkpointsNativeUnsafe,
        )
        await expect(checkpoints.markTurn('turn-1', true)).rejects.toThrow(
          UI_TEXT.checkpointsNativeUnsafe,
        )
        await expect(checkpoints.markUnprovenProcess()).rejects.toThrow(
          UI_TEXT.checkpointsNativeUnsafe,
        )
      }
    })
  })

  it('adds --no-session-log once to short-lived account serve arguments', () => {
    const sandboxed = resolveShellSandbox({
      mode: 'auto',
      platform: 'linux',
      workspaceRoot: undefined,
      userProfileDir: undefined,
    })
    const untrusted = serveArguments(sandboxed, false, 'default')
    expect(accountServeArguments(untrusted)).toEqual([
      'serve',
      MUSE_NO_SESSION_LOG_ARG,
      '--disable-shell',
    ])

    const trustedOff = serveArguments(
      resolveShellSandbox({
        mode: 'off',
        platform: 'win32',
        workspaceRoot: 'C:\\repo',
        userProfileDir: 'C:\\Users\\user',
      }),
      true,
      'default',
      true,
    )
    expect(accountServeArguments(trustedOff)).toEqual([
      'serve',
      MUSE_NO_SESSION_LOG_ARG,
      '--disable-sandbox',
      '--contributor-mode',
      'on',
      '--trust-workspace',
    ])

    const alreadyEphemeral = ['serve', MUSE_NO_SESSION_LOG_ARG, '--disable-shell']
    expect(accountServeArguments(alreadyEphemeral)).toBe(alreadyEphemeral)

    const nonServe = ['--version']
    expect(accountServeArguments(nonServe)).toBe(nonServe)
  })

  it('logs a short-lived account host close error without rethrowing', async () => {
    const { log, warnings } = captureWarnings()
    await expect(
      closeAccountHost(
        () => Promise.reject(new RangeError('C:\\Users\\private\\path forced stop')),
        log,
        'The Muse Code sign-in host',
      ),
    ).resolves.toBeUndefined()
    expect(warnings).toEqual(['The Muse Code sign-in host did not close cleanly: RangeError'])
  })

  it('logs fixed UI causes for sign-in failures while withholding raw paths', () => {
    expect(causeForLog(new Error(UI_TEXT.checkpointsNativeUnsafe))).toBe(
      UI_TEXT.checkpointsNativeUnsafe,
    )
    expect(causeForLog(new Error('raw C:\\Users\\private\\auth.json'))).toBe('Error')
  })
})
