import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createLspTab, type LspTabSettings } from '../../src/runtime/lsp/lspTab'
import type { LspDocument } from '../../src/runtime/lsp/documents'
import type { TabAcceptedEdit, TabHookBridge } from '../../src/host/tab/tabContract'
import { TabIgnoreCache } from '../../src/host/tab/tabIgnore'
import { DEFAULT_MODEL_ID } from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'

const lspTempDirs: string[] = []

afterEach(async () => {
  while (lspTempDirs.length > 0) {
    const dir = lspTempDirs.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
    }
  }
})

function silentLogger(traces: string[], infos: string[], warns: string[]) {
  return {
    trace: (m: string) => {
      traces.push(m)
    },
    info: (m: string) => {
      infos.push(m)
    },
    warn: (m: string) => {
      warns.push(m)
    },
    error: () => {
      // Sink.
    },
  }
}

describe('createLspTab real-code workflow', () => {
  it('enforces eligibility, secrets, consent, budget, policy drift, settlement, and accept hooks across LSP completions', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-lsp-tab-'))
    lspTempDirs.push(dir)
    const workspace = await realpath(dir)
    const filePath = path.join(workspace, 'index.ts')
    await writeFile(filePath, 'const greeting = "hello"\n', 'utf8')

    const traces: string[] = []
    const infos: string[] = []
    const warns: string[] = []
    const afterEdits: TabAcceptedEdit[] = []
    const settlements: { model: string; inputTokens: number; outputTokens: number }[] = []

    let isPaidOn = true
    let isKeyStored = true
    let consentMode: 'allow' | 'deny' | 'stale' = 'allow'
    let hasBudget = true
    const hookPolicyKey = 'pol-1'
    let isHookConfigInvalid = false
    let isHookReloading = false
    let nextCompletion: string | undefined = ' + " world"'
    let shouldUsageReject = false
    let settings: LspTabSettings = {
      tabModel: DEFAULT_MODEL_ID,
      tabMaxOutputTokens: 0,
      tabLanguages: { typescript: true, plaintext: false },
      tabMultiline: 'auto',
      tabTrigger: 'automatic',
    }
    const logger = silentLogger(traces, infos, warns)

    const hooks: TabHookBridge = {
      bindPolicy: () =>
        Promise.resolve({
          key: hookPolicyKey,
          isConfigurationInvalid: isHookConfigInvalid,
          isReloading: isHookReloading,
        }),
      policyKey: () => hookPolicyKey,
      beforeRead: () => Promise.resolve(true),
      afterEdit: (input) => {
        afterEdits.push(input)
      },
      dispose: () => {
        // Sink.
      },
    }

    const makeTab = (overrides?: {
      readonly isTrusted?: boolean
      readonly tabTrigger?: 'automatic' | 'onInvoke'
    }) => {
      settings = { ...settings, tabTrigger: overrides?.tabTrigger ?? 'automatic' }
      return createLspTab({
        workspace,
        settings,
        isPaidOn: () => isPaidOn,
        isTrusted: overrides?.isTrusted ?? true,
        isKeyStored: () => Promise.resolve(isKeyStored),
        recordMaxOutputTokens: () => 256,
        consent: {
          requestUse: () =>
            Promise.resolve(
              consentMode === 'deny'
                ? undefined
                : {
                    scope: 'once' as const,
                    isCurrent: () => consentMode !== 'stale',
                  },
            ),
        },
        hooks,
        reloadHooks: () => Promise.resolve(),
        createIgnore: () =>
          new TabIgnoreCache({
            runGit: () => Promise.reject(Object.assign(new Error('not ignored'), { exitCode: 1 })),
            ignoreFileExists: () => false,
            workspaceRoots: () => [workspace],
            onIgnoreFilesChanged: () => ({
              dispose: () => {
                // Sink.
              },
            }),
            log: logger,
          }),
        ignoreFileExists: () => false,
        realPath: (target) => realpath(target),
        spend: {
          reserve: () =>
            Promise.resolve(
              hasBudget
                ? {
                    model: DEFAULT_MODEL_ID,
                    worstCaseUsd: Usd.from(0.01).toAmount(),
                    date: '2026-12-09',
                  }
                : undefined,
            ),
          settle: (res, usage) => {
            settlements.push({
              model: res.model,
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
            })
          },
          todayTotalUsd: () => Usd.from(0).toAmount(),
          todayRequests: () => settlements.length,
        },
        engine: {
          complete: () =>
            Promise.resolve({
              completion: nextCompletion,
              usage: shouldUsageReject
                ? Promise.reject(new Error('stream dropped'))
                : Promise.resolve({ inputTokens: 40, cachedTokens: 10, outputTokens: 8 }),
            }),
        },
        log: logger,
      })
    }

    const doc: LspDocument = {
      uri: `file://${filePath}`,
      path: filePath,
      languageId: 'typescript',
      version: 1,
      text: 'const greeting = "hello"\n',
    }
    const pos = { line: 0, character: 24 }
    const signal = new AbortController().signal

    const tab = makeTab()

    // 1. Happy path: serves suggestion, settles usage, and invokes afterEdit on matching accept.
    const suggestion = await tab.complete(doc, pos, false, signal)
    expect(suggestion?.text).toBe(' + " world"')
    expect(infos.some((m) => m.includes('Tab suggestion served'))).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(settlements).toHaveLength(1)
    expect(settlements[0]?.outputTokens).toBe(8)

    if (suggestion === undefined) throw new Error('expected suggestion')
    const acceptArgs = suggestion.accept
    if (typeof acceptArgs === 'object' && acceptArgs !== null) {
      tab.accepted({ ...acceptArgs, generationId: 'wrong-id' })
    }
    expect(afterEdits).toHaveLength(0)
    tab.accepted(acceptArgs)
    expect(afterEdits).toHaveLength(1)
    expect(afterEdits[0]?.newString).toBe(' + " world"')

    // 2. Quiet reasons: missing path ('scheme'), outside workspace, paid-off, language-off, hooks-invalid, reloading.
    expect(await tab.complete({ ...doc, path: undefined }, pos, false, signal)).toBeUndefined()
    expect(
      await tab.complete(
        { ...doc, path: path.join(os.tmpdir(), 'outside.ts') },
        pos,
        false,
        signal,
      ),
    ).toBeUndefined()
    isPaidOn = false
    expect(await tab.complete(doc, pos, false, signal)).toBeUndefined()
    isPaidOn = true
    expect(
      await tab.complete({ ...doc, languageId: 'plaintext' }, pos, false, signal),
    ).toBeUndefined()
    isHookConfigInvalid = true
    expect(await tab.complete(doc, pos, false, signal)).toBeUndefined()
    isHookConfigInvalid = false
    isHookReloading = true
    expect(await tab.complete(doc, pos, false, signal)).toBeUndefined()
    isHookReloading = false

    // 3. Budget refusal, no-suggestion, usage rejection warning, stale grant policy-changed.
    hasBudget = false
    expect(await tab.complete(doc, pos, false, signal)).toBeUndefined()
    hasBudget = true

    nextCompletion = undefined
    shouldUsageReject = true
    expect(await tab.complete(doc, pos, false, signal)).toBeUndefined()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(warns.some((w) => w.includes('reported no usage'))).toBe(true)
    nextCompletion = 'ok'
    shouldUsageReject = false

    consentMode = 'stale'
    expect(await tab.complete(doc, pos, false, signal)).toBeUndefined()

    // 4. Consent denial snoozes subsequent calls on this connection.
    consentMode = 'deny'
    expect(await tab.complete(doc, pos, false, signal)).toBeUndefined()
    consentMode = 'allow'
    expect(await tab.complete(doc, pos, false, signal)).toBeUndefined()
    expect(traces.some((t) => t.includes('snoozed'))).toBe(true)

    // 5. Untrusted workspace and manual trigger quiet cleanly; no-key quiets cleanly; dispose shuts down.
    const untrustedTab = makeTab({ isTrusted: false })
    expect(await untrustedTab.complete(doc, pos, false, signal)).toBeUndefined()
    const manualTab = makeTab({ tabTrigger: 'onInvoke' })
    expect(await manualTab.complete(doc, pos, false, signal)).toBeUndefined()
    isKeyStored = false
    const noKeyTab = makeTab()
    expect(await noKeyTab.complete(doc, pos, true, signal)).toBeUndefined()

    tab.dispose()
    untrustedTab.dispose()
    manualTab.dispose()
    noKeyTab.dispose()
  })
})
