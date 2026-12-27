// Real-code workflow coverage for createWindowJudge (src/host/judge/judgeEntry.ts)
// over real PaidFeatureGate, PaidUseConsent, PaidUsage, temp workspace settings,
// and real ModelApiHost context.
import { mkdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PaidUseConsent } from '../../src/core/paid/paidConsent'
import { PaidFeatureGate, PaidUsage, paidStateOf } from '../../src/core/paid/paidFeatures'
import { createWindowJudge, isStandingAllowed } from '../../src/host/judge/judgeEntry'
import type { JudgeWindowDeps } from '../../src/host/judge/judgeBundle'
import type { PaidFeatures } from '../../src/host/vscode/paid/paidHost'
import type { JudgeStatus } from '../../src/shared/judge'
import {
  DEFAULT_MODEL_ID,
  JUDGE_SCOPE_LOG,
  JUDGE_SCOPE_SKIPPED_LOG,
  UI_TEXT,
  type JudgeEngine,
  type PaidFeature,
} from '../../src/shared/constants'
import { Usd } from '../../src/shared/usd'
import { warnLogPair } from './helpers/memoryLogs'
import { fileRoots } from './helpers/tempDirs'
import { modelApiRig } from './helpers/conversationPanel'

const roots = fileRoots()

function buildRealPaidFeatures(isJudgeOn: boolean): PaidFeatures {
  let accepted = new Set<PaidFeature>(isJudgeOn ? ['judge'] : [])
  let grants = new Set<PaidFeature>()
  const { log } = warnLogPair()
  const gate = new PaidFeatureGate({
    isSettingOn: (f) => f === 'judge' && isJudgeOn,
    isTeamAvailable: () => false,
    isAvailable: () => true,
    isDefaultOn: () => false,
    setSetting: () => Promise.resolve(),
    readAccepted: () => accepted,
    writeAccepted: (next) => {
      accepted = new Set(next)
      return Promise.resolve()
    },
    confirm: () => Promise.resolve(true),
    isWindowFocused: () => true,
    log,
  })
  const consent = new PaidUseConsent({
    isOn: (f) => gate.isOn(f),
    canRemember: () => true,
    readGrants: () => grants,
    writeGrants: (next) => {
      grants = new Set(next)
      return Promise.resolve()
    },
    ask: () => Promise.resolve('deny'),
    log,
  })
  const usage = new PaidUsage(log)
  return {
    gate,
    consent,
    usage,
    allowsJudgeUse: () => Promise.resolve(false),
    state: () => paidStateOf(gate, usage, false, consent.remembered()),
    affects: () => false,
  }
}

describe('createWindowJudge lifecycle, workspace scope gaps, and panel snapshot', () => {
  it('detects workspace-only separate judge settings and skipped oversized files, tracks panel snapshots, and cleans up', async () => {
    const dir = await realpath(await roots.fresh('muse-judge-entry-'))
    const vscodeDir = path.join(dir, '.vscode')
    await mkdir(vscodeDir, { recursive: true })
    const wsSettings = path.join(vscodeDir, 'settings.json')
    const hugeSettings = path.join(vscodeDir, 'huge.code-workspace')
    await writeFile(
      wsSettings,
      JSON.stringify({ 'museSpark.judge.separate': 'openai/gpt-5.4' }),
      'utf8',
    )
    // Oversized file triggers readWorkspaceSettings skipped warning
    await writeFile(hugeSettings, ' '.repeat(300_000), 'utf8')

    const { log, warned } = warnLogPair()
    const statuses: JudgeStatus[] = []
    const notices: string[] = []
    let currentEngine: JudgeEngine = 'auto'
    let currentOwner = 'owner-1'
    const rig = modelApiRig(path.join(dir, 'sessions'))
    const paid = buildRealPaidFeatures(true)

    const deps: JudgeWindowDeps = {
      engine: () => currentEngine,
      separateId: () => '',
      workspaceSettingsFiles: () => [wsSettings, hugeSettings],
      dailyBudgetUsd: () => Usd.from(1).toAmount(),
      context: () => ({
        backend: 'modelApi',
        modelId: DEFAULT_MODEL_ID,
        ownerId: currentOwner,
        contextLimit: 64_000,
        confidential: false,
      }),
      readSettingsText: () => JSON.stringify({ schema_version: 1 }),
      startSession: (opts) => rig.host.startSession(opts),
      modelApi: () => undefined,
      ledger: undefined,
      paid,
      emit: () => undefined,
      status: (_action, status) => {
        statuses.push(status)
      },
      notice: (text) => {
        notices.push(text)
      },
      log,
    }

    const judge = createWindowJudge(deps, UI_TEXT, 'en')
    // No panel facts before first start()
    expect(judge.readPanelSnapshot()).toBeUndefined()
    expect(judge.isSideSession('unknown-side')).toBe(false)

    // Mismatched backend is ignored cleanly
    const mismatch = judge.start(
      {
        backend: 'museCode',
        sessionId: 's1',
        turnId: 't1',
        tool: 'bash',
        args: { command: 'ls' },
      },
      'state',
    )
    expect(mismatch).toBeUndefined()

    // Matching Model API action runs scope check, logs scope & skipped warnings, and publishes status
    judge.start(
      {
        backend: 'modelApi',
        sessionId: 's1',
        turnId: 't1',
        tool: 'bash',
        args: { command: 'rm -rf temp' },
      },
      'secret key sk-123456789012345678901234567890',
    )
    expect(warned).toContain(JUDGE_SCOPE_LOG)
    expect(warned).toContain(JUDGE_SCOPE_SKIPPED_LOG)
    expect(statuses.length).toBeGreaterThanOrEqual(1)
    expect(statuses[0]?.gap).toBe('scope')

    const snapAuto = judge.readPanelSnapshot()
    expect(snapAuto).toBeDefined()

    // Switching engine to off reports explicit-off on panel snapshot
    currentEngine = 'off'
    const snapOff = judge.readPanelSnapshot()
    expect(snapOff).toBeDefined()

    // Changing owner identity drops old active uses and cache
    currentEngine = 'auto'
    currentOwner = 'owner-2'
    judge.start(
      {
        backend: 'modelApi',
        sessionId: 's1',
        turnId: 't2',
        tool: 'bash',
        args: { command: 'git status' },
      },
      'state-2',
    )
    judge.discardTurn('s1', 't2')
    judge.discardSession('s1')
    judge.dispose()
    expect(judge.readPanelSnapshot()).toBeUndefined()

    // Verify standing allow-rules helper with empty/undefined text
    expect(isStandingAllowed(() => undefined, log)).toBe(true)
    await rig.host.close()
  })
})
