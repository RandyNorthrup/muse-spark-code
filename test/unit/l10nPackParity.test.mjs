import { mkdtempSync, readFileSync, rmSync, mkdirSync, cpSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { packRuntimeArchive } from '../../scripts/lib/packageArchive.mjs'
import { UI_TEXT_REGIONS } from '../../scripts/lib/uiTextRegions.mjs'
import { loadL10n } from '../../scripts/lib/l10nSource.mjs'
import { readArchivedUiTable } from '../../src/shared/l10n/tableArchive'
import { EN } from '../../src/shared/l10n/en'
import { TABLE_LOCALES } from '../../src/shared/l10n/locales'

// Packing the real UI tables must reproduce the real locale files byte for
// byte once decoded: the package-time gate compares JSON.stringify(shipped)
// with JSON.stringify(source), so any order drift (TOOLROUNDS round 5 broke
// `npm pack` this way) fails here without running a pack. The region modules
// carry the full canonical EN: only the values matrix is asserted, and the
// regions exist so the archiver reads them exactly as in production.
const root = process.cwd()
const stage = { dir: '', archive: '', stageDir: '' }
// Packing the real tables at production brotli quality took 7.1 s on macbook;
// hosted runners with coverage need headroom past the 10 s hook default.
const PACK_SETUP_TIMEOUT_MS = 30_000
const VSIX_ONLY_EAGER_BUNDLES = ['providerPolicy.js', 'recorder.js', 'validation.js', 'wire.js']

// The first dotted path where the decoded table differs from its source, in
// key order or value, so a failure names one line instead of two whole tables.
function divergence(shipped, source, prefix = '') {
  const areBothRecords =
    typeof shipped === 'object' && shipped !== null && typeof source === 'object' && source !== null
  if (!areBothRecords)
    return JSON.stringify(shipped) === JSON.stringify(source) ? null : prefix || '<top>'
  const shippedKeys = Object.keys(shipped)
  const sourceKeys = Object.keys(source)
  const where = prefix || '<top>'
  if (shippedKeys.length !== sourceKeys.length)
    return `${where}: ${String(shippedKeys.length)} keys shipped, ${String(sourceKeys.length)} in source`
  const at = shippedKeys.findIndex((key, index) => sourceKeys[index] !== key)
  if (at !== -1)
    return `${where}: shipped "${shippedKeys[at] ?? ''}" where the source has "${sourceKeys[at] ?? ''}"`
  for (const key of shippedKeys) {
    const here = prefix === '' ? key : `${prefix}.${key}`
    const found = divergence(shipped[key], source[key], here)
    if (found !== null) return found
  }
  return null
}

beforeAll(async () => {
  stage.dir = mkdtempSync(path.join(tmpdir(), 'l10n-pack-parity-'))
  const fixture = path.join(stage.dir, 'root')
  const stageDir = path.join(stage.dir, 'stage')
  stage.stageDir = stageDir
  mkdirSync(path.join(fixture, 'dist'), { recursive: true })
  mkdirSync(path.join(stageDir, 'dist'), { recursive: true })
  const english = JSON.stringify(EN)
  for (const region of UI_TEXT_REGIONS) {
    const content = `exports.EN=${english};\n`
    writeFileSync(path.join(fixture, region.output), content)
    writeFileSync(path.join(stageDir, region.output), content)
  }
  cpSync(path.join(root, 'l10n'), path.join(fixture, 'l10n'), { recursive: true })
  writeFileSync(path.join(stageDir, 'dist', 'uiText.js'), 'exports.EN={};\n')
  const tables = TABLE_LOCALES.map((locale) => [
    locale,
    JSON.parse(readFileSync(path.join(root, 'l10n', `ui.${locale}.json`), 'utf8')),
  ])
  // Decoded tables are quality-invariant; quality 1 packs in ~1 s instead
  // of ~20 s at the production quality, inside the hook's 30 s budget.
  await packRuntimeArchive(fixture, stageDir, [], tables, 1)
  const l10n = await loadL10n(root)
  const archiveFile = path.join(stageDir, l10n.TABLE_DIRECTORY, l10n.L10N_TABLE_ARCHIVE_FILE)
  stage.archive = brotliDecompressSync(readFileSync(archiveFile)).toString('utf8')
}, PACK_SETUP_TIMEOUT_MS)

afterAll(() => rmSync(stage.dir, { recursive: true, force: true }))

describe('packaged UI tables match their sources', () => {
  it.each(TABLE_LOCALES)('decodes l10n/ui.%s.json exactly as its source', (locale) => {
    const source = JSON.parse(readFileSync(path.join(root, 'l10n', `ui.${locale}.json`), 'utf8'))
    const shipped = JSON.parse(readArchivedUiTable(stage.archive, locale))
    expect(divergence(shipped, source)).toBe(null)
  })

  it('does not duplicate English region fallbacks inside ui.tables.json.br', () => {
    const parsed = JSON.parse(stage.archive)
    expect(Object.hasOwn(parsed, 'english')).toBe(false)
    for (const region of UI_TEXT_REGIONS) {
      const staged = readFileSync(path.join(stage.stageDir, region.output), 'utf8')
      expect(staged).not.toContain('readPackedRuntime')
    }
  })

  it(
    'packs ACP-preflight bundles into runtime.bundles.json.br only when eager allows it',
    async () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'runtime-eager-parity-'))
      try {
        const fixture = path.join(dir, 'root')
        const acpStage = path.join(dir, 'acp-stage')
        const vsixStage = path.join(dir, 'vsix-stage')
        const files = [
          'dist/extension.js',
          ...VSIX_ONLY_EAGER_BUNDLES.map((name) => `dist/${name}`),
        ]
        mkdirSync(path.join(fixture, 'dist'), { recursive: true })
        cpSync(path.join(root, 'l10n'), path.join(fixture, 'l10n'), { recursive: true })
        for (const region of UI_TEXT_REGIONS)
          writeFileSync(path.join(fixture, region.output), 'exports.EN={};\n')
        for (const file of files) {
          const name = path.basename(file, '.js')
          writeFileSync(path.join(fixture, file), `exports.bundleName = ${JSON.stringify(name)};\n`)
        }
        const tables = TABLE_LOCALES.map((locale) => [
          locale,
          JSON.parse(readFileSync(path.join(root, 'l10n', `ui.${locale}.json`), 'utf8')),
        ])
        for (const targetStage of [acpStage, vsixStage]) {
          mkdirSync(path.join(targetStage, 'dist'), { recursive: true })
          writeFileSync(path.join(targetStage, 'dist', 'uiText.js'), 'exports.EN={};\n')
          for (const file of files) cpSync(path.join(fixture, file), path.join(targetStage, file))
        }
        await packRuntimeArchive(fixture, acpStage, files, tables, 1)
        await packRuntimeArchive(fixture, vsixStage, files, tables, 1, { eager: new Set() })

        const readBundles = (targetStage) =>
          JSON.parse(
            brotliDecompressSync(
              readFileSync(path.join(targetStage, 'dist', 'runtime.bundles.json.br')),
            ).toString('utf8'),
          ).bundles
        const acpBundles = readBundles(acpStage)
        const vsixBundles = readBundles(vsixStage)
        expect(Object.hasOwn(acpBundles, 'extension.js')).toBe(true)
        for (const name of VSIX_ONLY_EAGER_BUNDLES) {
          expect(Object.hasOwn(acpBundles, name)).toBe(false)
          expect(Object.hasOwn(vsixBundles, name)).toBe(true)
          const vsixStub = readFileSync(path.join(vsixStage, 'dist', name), 'utf8')
          expect(vsixStub).toContain('readPackedRuntime')
          const loaded = createRequire(path.join(vsixStage, 'dist', 'uiText.js'))(
            path.join(vsixStage, 'dist', name),
          )
          expect(loaded.bundleName).toBe(path.basename(name, '.js'))
        }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    },
    PACK_SETUP_TIMEOUT_MS,
  )
})
