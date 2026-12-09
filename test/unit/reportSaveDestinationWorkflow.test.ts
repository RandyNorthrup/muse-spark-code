import { createHash } from 'node:crypto'
import { access, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  reportSaveName,
  ReportSaveRefusedError,
  saveReport,
  type ReportSaveAdmission,
} from '../../src/core/reporting/destinations/save'
import type {
  ReportDeliveryPayload,
  ReportDestination,
} from '../../src/core/reporting/destinations/types'
import { canonicalPath } from '../../src/host/canonicalPath'
import {
  REPORT_FILENAME_MAX_CHARS,
  REPORT_FORMAT_VERSION,
  UI_TEXT,
} from '../../src/shared/constants'
import { fileRoots } from './helpers/tempDirs'

type SaveDestination = Extract<ReportDestination, { type: 'save' }>
const roots = fileRoots()

function samplePayload(
  asOf: string,
  content: string,
  format: 'html' | 'md' | 'text' = 'md',
): ReportDeliveryPayload {
  const hash = createHash('sha256').update(`${asOf}:${content}`).digest('hex')
  return {
    format,
    locale: 'en-US',
    theme: {
      background: '#ffffff',
      foreground: '#111111',
      muted: '#666666',
      border: '#dddddd',
      accent: '#0055cc',
    },
    attachment: content,
    html: `<p>${content}</p>`,
    text: content,
    markdown: content,
    document: {
      format: REPORT_FORMAT_VERSION,
      moneyVersion: 2,
      header: {
        kind: 'project',
        scope: 'muse/core',
        asOf,
        generatorVersion: '0.19.3',
        contentHash: hash,
      },
      needsYou: {
        id: 'needsYou',
        label: 'needsYou',
        sortKey: 'key',
        columns: [{ key: 'item', label: 'issues' }],
        rows: [],
        omittedRows: 0,
      },
      sections: [],
      sources: [
        {
          id: 'git',
          status: 'ok',
          reason: null,
          observedAt: asOf,
          freshness: { state: 'fresh', ageMs: 0 },
        },
      ],
      footer: {
        rendererVersion: '0.19.3',
        icuVersion: '74.2',
        locale: 'en-US',
      },
    },
  }
}

function makeDestination(root: string, overrides: Partial<SaveDestination> = {}): SaveDestination {
  return {
    type: 'save',
    id: 'dest-1',
    root,
    storage: 'local',
    template: '{kind}-{scope}-{date}-{time}-{hash8}.{ext}',
    retention: 2,
    ...overrides,
  }
}

describe('reportSaveName and saveReport real-disk retention and manifest workflow', () => {
  it('formats valid save names and rejects unknown placeholders, reserved names, traversal, and over-length names', () => {
    const dest = makeDestination('/tmp/reports')
    const payload = samplePayload('2026-12-09T10:15:30.000Z', 'Report body', 'text')
    const rendered = reportSaveName(dest, payload)
    expect(rendered).toMatch(/^project-muse-core-2026-12-09-10-15-30\.000Z-[a-f0-9]{8}\.txt$/)

    const mdName = reportSaveName(dest, samplePayload('2026-12-09T10:15:30.000Z', 'body', 'md'))
    expect(mdName.endsWith('.md')).toBe(true)

    expect(() =>
      reportSaveName(makeDestination('/tmp', { template: '{bogus}.md' }), payload),
    ).toThrow(UI_TEXT.reportUi.saveFailed)
    expect(() =>
      reportSaveName(makeDestination('/tmp', { template: '{kind.md' }), payload),
    ).toThrow(UI_TEXT.reportUi.saveFailed)
    expect(() => reportSaveName(makeDestination('/tmp', { template: 'CON.txt' }), payload)).toThrow(
      UI_TEXT.reportUi.saveFailed,
    )
    expect(() =>
      reportSaveName(makeDestination('/tmp', { template: '../escape.md' }), payload),
    ).toThrow(UI_TEXT.reportUi.saveFailed)
    expect(() =>
      reportSaveName(
        makeDestination('/tmp', { template: `${'a'.repeat(REPORT_FILENAME_MAX_CHARS + 1)}.md` }),
        payload,
      ),
    ).toThrow(UI_TEXT.reportUi.saveFailed)
  })

  it('writes reports, updates owned files, prunes past retention, and refuses foreign, stale, tampered, or revoked saves', async () => {
    const dir = await roots.fresh('report-save-')
    const canonicalDir = await canonicalPath(dir, { followsBrokenLinks: true })
    let grantedRoots: readonly string[] | null = [canonicalDir]
    const admission: ReportSaveAdmission = {
      recheck: () => Promise.resolve(grantedRoots),
      assertCurrent: () => undefined,
    }

    const dest = makeDestination(dir, { template: '{kind}-{date}-{time}.{ext}', retention: 2 })
    const p1 = samplePayload('2026-12-09T08:00:00.000Z', 'First report')
    const p2 = samplePayload('2026-12-09T09:00:00.000Z', 'Second report')
    const p3 = samplePayload('2026-12-09T10:00:00.000Z', 'Third report')

    const path1 = await saveReport('sched-1', dest, p1, [canonicalDir], admission)
    const path2 = await saveReport('sched-1', dest, p2, [canonicalDir], admission)
    expect(await readFile(path1, 'utf8')).toBe('First report')
    expect(await readFile(path2, 'utf8')).toBe('Second report')

    // Third save exceeds retention=2 and deletes the oldest report from disk
    const path3 = await saveReport('sched-1', dest, p3, [canonicalDir], admission)
    expect(await readFile(path3, 'utf8')).toBe('Third report')
    await expect(access(path1)).rejects.toThrow()
    expect(await readFile(path2, 'utf8')).toBe('Second report')

    // Fixed-name destination supports owned newer overwrites, refuses older occurrences and external edits
    const fixedDest = makeDestination(dir, {
      id: 'dest-fixed',
      template: 'latest.{ext}',
      retention: 2,
    })
    const fixedPath = await saveReport(
      'sched-1',
      fixedDest,
      samplePayload('2026-12-09T11:00:00.000Z', 'v1'),
      [canonicalDir],
      admission,
    )
    expect(await readFile(fixedPath, 'utf8')).toBe('v1')

    await saveReport(
      'sched-1',
      fixedDest,
      samplePayload('2026-12-09T12:00:00.000Z', 'v2'),
      [canonicalDir],
      admission,
    )
    expect(await readFile(fixedPath, 'utf8')).toBe('v2')

    // Older occurrence refuses
    await expect(
      saveReport(
        'sched-1',
        fixedDest,
        samplePayload('2026-12-09T10:30:00.000Z', 'older'),
        [canonicalDir],
        admission,
      ),
    ).rejects.toThrow(UI_TEXT.reportUi.saveFailed)

    // External modification breaks owned fingerprint and refuses overwrite
    await writeFile(fixedPath, 'tampered externally', 'utf8')
    await expect(
      saveReport(
        'sched-1',
        fixedDest,
        samplePayload('2026-12-09T13:00:00.000Z', 'v3'),
        [canonicalDir],
        admission,
      ),
    ).rejects.toThrow(UI_TEXT.reportUi.saveFailed)

    // Foreign pre-existing file is refused without reading it
    const foreignDest = makeDestination(dir, { id: 'dest-foreign', template: 'foreign.{ext}' })
    await writeFile(path.join(dir, 'foreign.md'), 'secret foreign content', 'utf8')
    await expect(
      saveReport(
        'sched-1',
        foreignDest,
        samplePayload('2026-12-09T14:00:00.000Z', 'attempt'),
        [canonicalDir],
        admission,
      ),
    ).rejects.toThrow(UI_TEXT.reportUi.saveFailed)

    // Root outside allowedRoots or relative root or invalid schedule id fails closed
    await expect(
      saveReport('sched-1', makeDestination('relative/dir'), p1, [canonicalDir], admission),
    ).rejects.toThrow(UI_TEXT.reportUi.saveFailed)
    await expect(saveReport('bad id!', dest, p1, [canonicalDir], admission)).rejects.toThrow(
      UI_TEXT.reportUi.saveFailed,
    )
    await expect(
      saveReport('sched-1', dest, p1, [path.join(canonicalDir, 'other-only')], admission),
    ).rejects.toThrow(UI_TEXT.reportUi.saveFailed)

    // Revoked grant throws ReportSaveRefusedError
    grantedRoots = null
    await expect(saveReport('sched-1', dest, p3, [canonicalDir], admission)).rejects.toThrow(
      ReportSaveRefusedError,
    )
  })
})
