import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  LegalFixPreviews,
  type LegalFixApplier,
  type LegalFixFileAccess,
  type LegalFixHostState,
} from '../../src/core/legal/fixPreviews'
import { legalFixExclusionText, legalFixRefusalText } from '../../src/core/legalFix'
import {
  LEGAL_FIX_EXCLUSIONS,
  LEGAL_FIX_FILE_READ_MAX_BYTES,
  LEGAL_FIX_PREVIEWS_MAX,
  LEGAL_FIX_REFUSALS,
  LEGAL_RESULT_VERSION,
} from '../../src/shared/constants'
import type { LegalFinding, LegalScanResult } from '../../src/shared/legal'
import type { RequestLegalFixMessage } from '../../src/shared/legalFix'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function makeFinding(overrides: Partial<LegalFinding> & { id: string }): LegalFinding {
  return {
    severity: 'blocker',
    category: 'spdxIdentifier',
    file: 'src/app.ts',
    line: 1,
    evidenceSource: 'header-check',
    confidence: 1,
    explanation: 'Missing SPDX header',
    recommendation: 'Add SPDX header',
    fixable: true,
    ...overrides,
  }
}

function makeDiskFiles(root: string): LegalFixFileAccess {
  return {
    resolveRelativePath: (relativePath) => {
      const candidate = path.resolve(root, relativePath)
      const rel = path.relative(root, candidate)
      return Promise.resolve(rel.startsWith('..') || path.isAbsolute(rel) ? undefined : candidate)
    },
    readBytes: async (absolutePath, maxBytes) => {
      try {
        const buf = await readFile(absolutePath)
        return new Uint8Array(buf.length > maxBytes ? buf.subarray(0, maxBytes) : buf)
      } catch {
        return undefined
      }
    },
  }
}

function makeFixRequest(
  findings: LegalFinding[],
  isProjectLicenseIncluded = false,
): RequestLegalFixMessage {
  return {
    type: 'requestLegalFix',
    requestId: 'req-1',
    scan: { scanId: 'scan-1', ruleVersion: 'r1', dataVersion: 'd1', scope: '' },
    findings,
    includeProjectLicense: isProjectLicenseIncluded,
  }
}

describe('LegalFixPreviews and legalFix authorization workflow over real disk files', () => {
  it('previews eligible/excluded findings, enforces rechecks on confirm, evicts past cap, and applies patches', async () => {
    const dir = await roots.fresh('legal-fix-')
    const appFile = path.join(dir, 'src-app.ts')
    const licenseFile = path.join(dir, 'LICENSE')
    const appText = 'export const ok = true\n'
    const licenseText = 'MIT License\n'
    await writeFile(appFile, appText, 'utf8')
    await writeFile(licenseFile, licenseText, 'utf8')

    const fixableFinding = makeFinding({ id: 'f-header', file: 'src-app.ts' })
    const projectLicenseFinding = makeFinding({
      id: 'f-license',
      category: 'license',
      file: 'LICENSE',
      packageName: undefined,
    })
    const vendorFinding = makeFinding({
      id: 'f-vendor',
      file: 'node_modules/pkg/index.js',
    })
    const unfixableFinding = makeFinding({
      id: 'f-unfixable',
      file: 'src-app.ts',
      fixable: false,
    })

    const scanResult: LegalScanResult = {
      version: LEGAL_RESULT_VERSION,
      ruleVersion: 'r1',
      dataVersion: 'd1',
      scope: '',
      distribution: 'Source distribution',
      exclusions: [],
      incompleteChecks: [],
      findings: [fixableFinding, projectLicenseFinding, vendorFinding, unfixableFinding],
      evidenceFiles: [
        { path: 'src-app.ts', hash: sha256(appText) },
        { path: 'LICENSE', hash: sha256(licenseText) },
      ],
    }

    let applyMode: 'applied' | 'partial' = 'applied'
    let isBadPrepare = false
    const applier: LegalFixApplier = {
      prepare: (_findings, paths) =>
        Promise.resolve(
          isBadPrepare
            ? [{ path: 'unexpected.ts', diff: '+bad' }]
            : paths.map((p) => ({ path: p, diff: `+// SPDX-License-Identifier: MIT (${p})` })),
        ),
      apply: (_findings, paths) => {
        if (applyMode === 'partial') {
          return Promise.resolve({
            applied: paths.slice(0, 1),
            failed: [{ path: 'LICENSE', reason: 'locked' }],
          })
        }
        return Promise.resolve({ applied: [...paths], failed: [] })
      },
    }

    const files = makeDiskFiles(dir)
    const state = (overrides: Partial<LegalFixHostState> = {}): LegalFixHostState => ({
      permissionMode: 'acceptEdits',
      workspacePath: dir,
      isTrusted: true,
      files,
      applier,
      ...overrides,
    })

    const previews = new LegalFixPreviews()

    // Empty selection refuses nothingSelected; missing scan refuses staleEvidence
    const emptyRes = await previews.preview(makeFixRequest([]), state())
    expect(emptyRes.refusal).toBe('nothingSelected')

    const noScanRes = await previews.preview(makeFixRequest([fixableFinding]), state())
    expect(noScanRes.refusal).toBe('staleEvidence')

    previews.setScan('scan-1', scanResult, dir)
    expect(previews.report?.ruleVersion).toBe('r1')

    // Preview separates eligible vs excluded (projectLicenseSeparate, notFixable, unknownFinding)
    const unknownFinding = makeFinding({ id: 'f-unknown', file: 'missing.ts' })
    const preview1 = await previews.preview(
      makeFixRequest([
        fixableFinding,
        projectLicenseFinding,
        vendorFinding,
        unfixableFinding,
        unknownFinding,
      ]),
      state(),
    )
    expect(preview1.refusal).toBeUndefined()
    expect(preview1.eligible).toEqual(['f-header'])
    expect(preview1.paths).toEqual(['src-app.ts'])
    expect(preview1.excluded).toEqual(
      expect.arrayContaining([
        { id: 'f-license', reason: 'projectLicenseSeparate' },
        { id: 'f-vendor', reason: 'notFixable' },
        { id: 'f-unfixable', reason: 'notFixable' },
        { id: 'f-unknown', reason: 'unknownFinding' },
      ]),
    )

    // Invalid applier prepare output refuses fixUnavailable
    isBadPrepare = true
    const badPatchPreview = await previews.preview(makeFixRequest([fixableFinding]), state())
    expect(badPatchPreview.refusal).toBe('fixUnavailable')
    isBadPrepare = false

    // Confirm succeeds once, second confirm refuses previewExpired
    const appliedRes = await previews.confirm(
      { type: 'confirmLegalFix', previewId: preview1.previewId },
      state(),
    )
    expect(appliedRes.outcome).toBe('applied')
    expect(appliedRes.applied).toEqual(['src-app.ts'])

    const replayRes = await previews.confirm(
      { type: 'confirmLegalFix', previewId: preview1.previewId },
      state(),
    )
    expect(replayRes.outcome).toBe('refused')
    expect(replayRes.refusal).toBe('previewExpired')

    // Partial apply with project license explicitly included
    const previewLic = await previews.preview(
      makeFixRequest([fixableFinding, projectLicenseFinding], true),
      state(),
    )
    expect(previewLic.eligible).toEqual(['f-header', 'f-license'])
    applyMode = 'partial'
    const partialRes = await previews.confirm(
      { type: 'confirmLegalFix', previewId: previewLic.previewId },
      state(),
    )
    expect(partialRes.outcome).toBe('partial')
    expect(partialRes.failed).toEqual([{ path: 'LICENSE', reason: 'locked' }])
    applyMode = 'applied'

    // Plan mode, untrusted workspace, workspace change, absent applier, and mutated file on disk all refuse
    const pPlan = await previews.preview(makeFixRequest([fixableFinding]), state())
    const planRes = await previews.confirm(
      { type: 'confirmLegalFix', previewId: pPlan.previewId },
      state({ permissionMode: 'plan' }),
    )
    expect(planRes.refusal).toBe('planRefusesWrites')

    const pTrust = await previews.preview(makeFixRequest([fixableFinding]), state())
    const trustRes = await previews.confirm(
      { type: 'confirmLegalFix', previewId: pTrust.previewId },
      state({ isTrusted: false }),
    )
    expect(trustRes.refusal).toBe('workspaceUntrusted')

    const pWs = await previews.preview(makeFixRequest([fixableFinding]), state())
    const wsRes = await previews.confirm(
      { type: 'confirmLegalFix', previewId: pWs.previewId },
      state({ workspacePath: path.join(dir, 'other') }),
    )
    expect(wsRes.refusal).toBe('workspaceChanged')

    const pNoApplier = await previews.preview(makeFixRequest([fixableFinding]), state())
    const noApplierRes = await previews.confirm(
      { type: 'confirmLegalFix', previewId: pNoApplier.previewId },
      state({ applier: undefined }),
    )
    expect(noApplierRes.refusal).toBe('fixUnavailable')

    // Eviction past LEGAL_FIX_PREVIEWS_MAX drops the oldest preview
    const ids: string[] = []
    for (let i = 0; i < LEGAL_FIX_PREVIEWS_MAX + 2; i += 1) {
      const p = await previews.preview(makeFixRequest([fixableFinding]), state())
      ids.push(p.previewId)
    }
    expect(previews.size).toBe(LEGAL_FIX_PREVIEWS_MAX)
    const evictedRes = await previews.confirm(
      { type: 'confirmLegalFix', previewId: ids[0] ?? '' },
      state(),
    )
    expect(evictedRes.refusal).toBe('previewExpired')

    // File modification on disk between preview and confirm refuses staleEvidence
    const latestId = ids.at(-1) ?? ''
    await writeFile(appFile, 'export const ok = false\n', 'utf8')
    const staleConfirm = await previews.confirm(
      { type: 'confirmLegalFix', previewId: latestId },
      state(),
    )
    expect(staleConfirm.refusal).toBe('staleEvidence')

    // Oversized file refuses staleEvidence on preview
    await writeFile(appFile, 'x'.repeat(LEGAL_FIX_FILE_READ_MAX_BYTES + 16), 'utf8')
    const tooLargePreview = await previews.preview(makeFixRequest([fixableFinding]), state())
    expect(tooLargePreview.refusal).toBe('staleEvidence')

    // Dispose clears stored previews and ignores future setScan
    previews.dispose()
    expect(previews.size).toBe(0)
    expect(previews.report).toBeUndefined()
    previews.setScan('scan-after-dispose', scanResult, dir)
    expect(previews.report).toBeUndefined()

    // Localized refusal and exclusion label helpers cover all words
    for (const word of LEGAL_FIX_REFUSALS) {
      expect(legalFixRefusalText(word).length).toBeGreaterThan(0)
    }
    for (const word of LEGAL_FIX_EXCLUSIONS) {
      expect(legalFixExclusionText(word).length).toBeGreaterThan(0)
    }
  })
})
