// Node English fallback regions, generated from the one canonical table.
// Integration builds keep en.ts unchanged. Accessors retain the
// complete enumerable shape, while an English Node consumer loads only the
// regions whose values it reads. Serializing a full table reads every region.
import { Buffer } from 'node:buffer'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { readCompiledSource } from './compiledSources.mjs'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { brotliCompressSync, deflateSync, constants as zlibConstants } from 'node:zlib'
import ts from 'typescript'
import { loadL10n } from './l10nSource.mjs'
import { browserStartupSources } from './browserKeybindings.mjs'
import { RESOURCE_WEBVIEW_ENTRIES } from './webviewBundles.mjs'

const TABLE = 'src/shared/l10n/en.ts'

/**
English groups only the Node bundles read (the terminal's and the ACP
agent's command text). The generated reference names their commands, and a
command word that equals a group's name ("watchdog") is not a reader of the
group, so its prose stays out of the browser's closure. Without this the
issue watchdog's text (RLSCHED, merged by CC-INT2) rode the shared surface
English: 25.2 KiB against its 25 KiB cap, 23.4 KiB without it.
*/
const NODE_ONLY_TEXT_GROUPS = new Set(['watchdog'])
export const UI_TEXT_REGIONS = [
  { name: 'media', output: 'dist/uiTextMedia.js', keys: /^media$/ },
  {
    name: 'runtime',
    output: 'dist/uiTextRuntime.js',
    // The maker tools' words (M103) are read by the hardware guard, the maker
    // commands and the ACP approval, never at a bundle's start. M104 lane D's
    // host-service words, the language server's and the CLI help travel with
    // the runtime too: only the Node bundles read them. The watchdog's words
    // are terminal command text too (the `watchdog` command and its triage),
    // read only when that command runs, so they ride this region instead of
    // the core fallback (RLF-TEAMFIT).
    keys: /^(?:acp|exec|scanSecrets|watchdog$|reportUsage$|hostService$|gitWorkspaceNotRepository$|gitProgramMissing$|signOutInTerminal$|supervision$|languageServer$|referenceCliOptions$|cliHelp$|maker|hardware|approvalHardwareNote$)/,
  },
  {
    name: 'hooks',
    output: 'dist/uiTextHooks.js',
    keys: /^(?:hook|paid\w*Hook|usagePaidHook|setupHook|manualHook|plugin|extensionHook|foreignHook|agentImport)/,
  },
  // M95c part 6's request-header strings ride the optional surfaces too,
  // and so do the playbook's words (M116): read only once a playbook
  // answer, note or record is shown, never at a bundle's start.
  {
    name: 'surfaces',
    output: 'dist/uiTextSurfaces.js',
    // First-use surfaces: Tab, reports, What's New, the vault, the judge
    // setup wizard and its CLI steps, the Judge section, the judge's paid
    // asks, the device and desktop surfaces (M100), the per-provider request
    // headers editor and the playbook.
    keys: /^(?:tab|paid\w*Tab|usagePaidTab|report(?!Usage$)|whatsNew|vault$|judgeSetupWizard$|judgeSetupCli$|judgeRecommend$|judgePanel$|paidConfirmJudge\w*|devices$|phoneCompanion$|referencePhoneCompanion$|providerHeaders|playbook|fallback\w*$|presentationRolesTitle$|presentationTrafficTitle$)/,
  },
  // Muse Desktop's own surfaces (M111): the workbench, editor group and
  // bottom panel words, split from surfaces at CC-INT10 so each region
  // keeps its budget (D6).
  {
    name: 'desktop',
    output: 'dist/uiTextDesktop.js',
    keys: /^(?:desktop$|editorGroup$)/,
  },
  // M111 ST1 (D91.16): the desktop's system settings pages. Their own
  // chunk: with them the surfaces chunk stood at 26.2 KiB against its
  // 25 KiB cap, and an existing budget is never raised (D6).
  {
    name: 'settings',
    output: 'dist/uiTextSettings.js',
    keys: /^settingsSystem$/,
  },
]

/** The canonical object, parsed rather than searched through strings/comments. */
export function uiTextProperties() {
  const source = readCompiledSource(TABLE)
  const tree = ts.createSourceFile(TABLE, source, ts.ScriptTarget.Latest, true)
  const declaration = tree.statements
    .filter((statement) => ts.isVariableStatement(statement))
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find((entry) => entry.name.getText(tree) === 'EN')
  if (!declaration?.initializer || !ts.isObjectLiteralExpression(declaration.initializer)) {
    throw new Error(`${TABLE} must export the canonical EN object`)
  }
  return declaration.initializer.properties.map((property) => {
    if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) {
      throw new Error(`${TABLE} contains an unsupported English property`)
    }
    const key = property.name.text
    const regions = UI_TEXT_REGIONS.filter((region) => region.keys.test(key))
    if (regions.length > 1) throw new Error(`${TABLE}.${key} belongs to several regions`)
    return { key, source: property.getText(tree), region: regions[0]?.name }
  })
}

/** @returns {import('esbuild').Plugin} */
export function regionalUiText(name) {
  return {
    name: `regional-ui-text-${name ?? 'core'}`,
    setup(build) {
      build.onResolve({ filter: /^\.\/uiText\w+\.js$/ }, (args) =>
        UI_TEXT_REGIONS.some((region) => `./${path.basename(region.output)}` === args.path)
          ? { path: args.path, external: true }
          : undefined,
      )
      build.onLoad({ filter: /[/\\]l10n[/\\]en\.ts$/ }, (args) => {
        if (path.resolve(args.path) !== path.resolve(TABLE)) return
        const properties = uiTextProperties()
        const kept = properties.filter((property) => property.region === name)
        const base = `import { forms } from './forms'; export const EN = {${kept.map((property) => property.source).join(',')}};`
        const accessors =
          name === undefined
            ? UI_TEXT_REGIONS.map((region) => {
                const keys = properties
                  .filter((property) => property.region === region.name)
                  .map((property) => property.key)
                if (keys.length === 0) throw new Error(`Empty English region ${region.name}`)
                return `for (const key of ${JSON.stringify(keys)}) Object.defineProperty(EN, key, {enumerable: true, configurable: true, get() { return require('./${path.basename(region.output)}').EN[key] }});`
              }).join('\n')
            : ''
        return {
          contents: base + accessors,
          loader: 'ts',
          resolveDir: path.dirname(args.path),
          watchFiles: [args.path],
        }
      })
    },
  }
}

// Use the same production codec for disk builds and private in-memory fixtures.
/** @returns {import('esbuild').Plugin} */
export function compressedEnglish(file, isProduction, compressionQuality) {
  return {
    name: 'compressed-english',
    setup(build) {
      build.onEnd((result) => {
        if (!isProduction || result.errors.length > 0) return
        const outputFile = result.outputFiles?.find(
          (output) => path.resolve(output.path) === path.resolve(file),
        )
        const module = { exports: {} }
        runInNewContext(outputFile?.text ?? readFileSync(file, 'utf8'), {
          module,
          exports: module.exports,
        })
        // Data descriptors preserve the regions' first-value loading boundary.
        const data = Object.fromEntries(
          Object.entries(Object.getOwnPropertyDescriptors(Reflect.get(module.exports, 'EN')))
            .filter(([, property]) => Object.hasOwn(property, 'value'))
            .map(([key, property]) => [key, property.value]),
        )
        // The main table also carries each region's key list inside the packed
        // payload: as plain JSON beside the code the lists were 13 KB of the
        // 125 KiB cap. The region files are still required by literal path.
        const isMain = path.basename(file) === 'uiText.js'
        const regionKeys = isMain
          ? UI_TEXT_REGIONS.map((region) =>
              uiTextProperties()
                .filter((property) => property.region === region.name)
                .map((property) => property.key),
            )
          : []
        const packed = brotliCompressSync(
          JSON.stringify(isMain ? { v: data, l: regionKeys } : data),
          {
            params: { [zlibConstants.BROTLI_PARAM_QUALITY]: compressionQuality },
          },
        ).toString('base64')
        const unpack = `JSON.parse(require("node:zlib").brotliDecompressSync(Buffer.from("${packed}","base64")).toString("utf8"))`
        const getters = isMain
          ? UI_TEXT_REGIONS.map(
              (region, index) =>
                `for(const key of P.l[${index}])Object.defineProperty(exports.EN,key,{enumerable:true,configurable:true,get(){return require('./${path.basename(region.output)}').EN[key]}});`,
            ).join('\n')
          : ''
        const code = isMain
          ? `const P=${unpack};exports.EN=P.v;\n${getters}\n`
          : `exports.EN=${unpack};\n`
        if (outputFile === undefined) writeFileSync(file, code)
        else outputFile.contents = Buffer.from(code)
        const output = result.metafile?.outputs[file]
        if (output === undefined) return
        output.bytes = Buffer.byteLength(code)
        output.imports.push({ path: 'node:zlib', kind: 'require-call', external: true })
      })
    },
  }
}

/** Encode browser values with the same lossless native codec in every build. */
function inlineBrowserTable(table, compressionLevel, compressionMemoryLevel, readers) {
  const alphabet = Array.from({ length: 94 }, (_, index) => String.fromCodePoint(index + 33))
    .filter((character) => !['"', "'", '\\'].includes(character))
    .join('')
  const originalKeys = Object.keys(table)
  const lanesByKey = new Map(originalKeys.map((key, index) => [key, readers?.[index]]))
  const keys =
    readers === undefined
      ? originalKeys
      : originalKeys.toSorted(
          (left, right) =>
            lanesByKey.get(left).localeCompare(lanesByKey.get(right)) || left.localeCompare(right),
        )
  let previous = ''
  const names = keys
    .map((key) => {
      let shared = 0
      // Keep the prefix byte in ASCII, below the key delimiter.
      while (shared < 26 && shared < key.length && key[shared] === previous[shared]) shared++
      previous = key
      return String.fromCodePoint(97 + shared) + key.slice(shared)
    })
    .join('|')
  const lanes = readers === undefined ? undefined : keys.map((key) => lanesByKey.get(key)).join('')
  const compressed = deflateSync(JSON.stringify([names, keys.map((key) => table[key]), lanes]), {
    level: compressionLevel,
    memLevel: compressionMemoryLevel,
  })
  let packed = ''
  let queued = 0
  let bits = 0
  for (const byte of compressed) {
    queued |= byte << bits
    bits += 8
    if (bits <= 13) continue
    let word = queued & 8191
    const used = word > 88 ? 13 : 14
    if (used === 14) word = queued & 16_383
    queued >>= used
    bits -= used
    packed += alphabet[word % 91] + alphabet[Math.floor(word / 91)]
  }
  if (bits > 0) {
    packed += alphabet[queued % 91] + alphabet[Math.floor(queued / 91)]
  }
  return `const alphabet=${JSON.stringify(alphabet)},packed=${JSON.stringify(packed)};
const bytes=new Uint8Array(${compressed.length});
let queued=0,bits=0,pending=-1,offset=0;
for(const character of packed){const digit=alphabet.indexOf(character);if(pending<0){pending=digit}else{const word=pending+digit*91;queued|=word<<bits;bits+=(word&8191)>88?13:14;while(bits>7){bytes[offset++]=queued;queued>>=8;bits-=8}pending=-1}}
const [names,values,readers]=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).json();
let previous='';
const keys=names.split('|').map(name=>previous=previous.slice(0,name.charCodeAt(0)-97)+name.slice(1));
${
  readers === undefined
    ? 'export const EN=Object.fromEntries(keys.map((key,index)=>[key,values[index]]));export function setVaultEnglish(english){EN.vault=english}'
    : `export const EN_SHAPE=Object.fromEntries(keys.map((key,index)=>[key,values[index]]));
export const EN=Object.fromEntries(keys.flatMap((key,index)=>readers[index]==='1'?[[key,EN_SHAPE[key]]]:[]));
const lazyValues={};
export function installSurfaceEnglish(table){Object.assign(lazyValues,table)}
export function setVaultEnglish(english){installSurfaceEnglish({vault:english})}
keys.forEach((key,index)=>{if(readers[index]==='2')Object.defineProperty(EN,key,{enumerable:true,configurable:true,get(){if(!Object.hasOwn(lazyValues,key))throw new Error('English surface is not loaded: '+key);return lazyValues[key]}})});`
}`
}

/** Maker review carries its own values and never enumerates deferred getters. */
function makerBrowserEnglish(build) {
  build.onLoad({ filter: /[/\\]l10n[/\\]makerEnglish\.ts$/ }, async (args) => {
    const { EN, L10N_BROWSER_COMPRESSION_LEVEL, L10N_BROWSER_COMPRESSION_MEMORY_LEVEL } =
      await loadL10n(process.cwd())
    return {
      contents: inlineBrowserTable(
        Object.fromEntries(Object.entries(EN).filter(([key]) => key.startsWith('maker'))),
        L10N_BROWSER_COMPRESSION_LEVEL,
        L10N_BROWSER_COMPRESSION_MEMORY_LEVEL,
      ).replace('export const EN=', 'export const MAKER_EN='),
      loader: 'js',
      watchFiles: [args.path, TABLE],
    }
  })
}

/** The standalone browser fallback retains the entire canonical table. */
export const compactBrowserEnglish = {
  name: 'compact-browser-english',
  setup(build) {
    makerBrowserEnglish(build)
    build.onLoad({ filter: /[/\\]l10n[/\\]en\.ts$/ }, async (args) => {
      if (path.resolve(args.path) !== path.resolve(TABLE)) return
      const { EN, L10N_BROWSER_COMPRESSION_LEVEL, L10N_BROWSER_COMPRESSION_MEMORY_LEVEL } =
        await loadL10n(process.cwd())
      // DIET1: the complete fallback stays inline. Native DEFLATE decoding
      // completes before dependent ESM modules run (Chrome 128 and later).
      return {
        contents: inlineBrowserTable(
          EN,
          L10N_BROWSER_COMPRESSION_LEVEL,
          L10N_BROWSER_COMPRESSION_MEMORY_LEVEL,
        ),
        loader: 'js',
        watchFiles: [args.path, 'src/shared/constants.ts'],
      }
    })
  },
}

/** Browser table validation needs canonical slots and structure, never host prose. */
function browserTableContract(value) {
  return typeof value === 'string'
    ? [...new Set(value.match(/\{\w+\}/g))].join('')
    : Object.fromEntries(
        Object.entries(value).map(([key, nested]) => [key, browserTableContract(nested)]),
      )
}

/**
Collect every literal text reader in the shipped static and dynamic source graph.
`excluded` are roots that install their own deferred English when loaded
(the independent resource entries); a graph that reaches one stops there.
*/
export function browserTextKeys(entries, english, eagerSources = new Set(), excluded = new Set()) {
  const seen = new Set()
  const keys = new Set()
  const eagerKeys = new Set()
  const visit = (file) => {
    file = path.resolve(file)
    if (seen.has(file) || file === path.resolve(TABLE) || excluded.has(file)) return
    seen.add(file)
    const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    const resolve = (specifier) => {
      if (!specifier.startsWith('.')) return
      const source = path.resolve(path.dirname(file), specifier)
      const resolved = [source, `${source}.ts`, `${source}.tsx`, `${source}/index.ts`].find(
        (candidate) => /\.tsx?$/.test(candidate) && existsSync(candidate),
      )
      if (resolved !== undefined) visit(resolved)
    }
    const walk = (node) => {
      if (
        ts.isPropertyAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'UI_TEXT'
      ) {
        keys.add(node.name.text)
        if (eagerSources.has(file)) eagerKeys.add(node.name.text)
      }
      // Group names also occur as protocol/command words. Only an actual
      // UI_TEXT access makes an object-valued group a reader.
      if (ts.isStringLiteral(node) && typeof english[node.text] === 'string') {
        keys.add(node.text)
        if (eagerSources.has(file)) eagerKeys.add(node.text)
      }
      if (
        ts.isElementAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'UI_TEXT'
      ) {
        if (ts.isStringLiteral(node.argumentExpression)) keys.add(node.argumentExpression.text)
        else if (
          file !== path.resolve('src/webview/components/ReferencePage.tsx') ||
          node.argumentExpression.getText(tree) !== 'entry.usageKey'
        )
          throw new Error(`Unregistered dynamic browser text reader: ${file}`)
      }
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments[0] !== undefined &&
        ts.isStringLiteral(node.arguments[0])
      )
        resolve(node.arguments[0].text)
      ts.forEachChild(node, walk)
    }
    walk(tree)
    for (const node of tree.statements) {
      if (
        ((ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) ||
          (ts.isExportDeclaration(node) && !node.isTypeOnly)) &&
        node.moduleSpecifier !== undefined &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        resolve(node.moduleSpecifier.text)
      }
    }
  }
  for (const entry of entries) visit(entry)
  // Help resolves typed ui/usageKey references from the generated model at runtime.
  const reference = JSON.parse(
    readFileSync('src/shared/reference/reference.generated.json', 'utf8'),
  )
  const collect = (value) => {
    if (typeof value === 'string' && Object.hasOwn(english, value)) {
      if (!NODE_ONLY_TEXT_GROUPS.has(value)) keys.add(value)
    } else if (value !== null && typeof value === 'object') {
      if (Object.hasOwn(value, 'cli')) keys.add('referenceCliOptions')
      if (Object.hasOwn(value, 'tip')) keys.add('paletteTips')
      for (const nested of Object.values(value)) collect(nested)
    }
  }
  if (seen.has(path.resolve('src/webview/components/ReferencePage.tsx'))) collect(reference)
  for (const key of keys)
    if (!Object.hasOwn(english, key)) throw new Error(`Unknown browser text: ${key}`)
  return { keys, files: [...seen], eagerKeys }
}

/** Exclude synthetic probes within the project, regardless of the checkout's parent path. */
export function browserStartupRoots(entries, root = process.cwd()) {
  return entries.filter((entry) => {
    const relative = path.relative(root, path.resolve(root, entry)).replaceAll('\\', '/')
    return !relative.endsWith('/ReferencePage.tsx') && !relative.startsWith('temp/')
  })
}

function deviceLimitsDeclaration(source) {
  const tree = ts.createSourceFile('constants.ts', source, ts.ScriptTarget.Latest, true)
  const statement = tree.statements.find(
    (node) =>
      ts.isVariableStatement(node) &&
      node.declarationList.declarations.some(
        (entry) => ts.isIdentifier(entry.name) && entry.name.text === 'DEVICE_LIMITS',
      ),
  )
  if (statement === undefined) throw new Error('Missing canonical Devices limits')
  return statement.getText(tree)
}

/** Production browser readers retain their English; complete translation checks retain their contract. */
export const compactBrowserUiText = {
  name: 'compact-browser-ui-text',
  setup(build) {
    makerBrowserEnglish(build)
    let data
    build.onStart(async () => {
      const { EN, L10N_BROWSER_COMPRESSION_LEVEL, L10N_BROWSER_COMPRESSION_MEMORY_LEVEL } =
        await loadL10n(process.cwd())
      const entries = Object.values(build.initialOptions.entryPoints)
      const roots = browserStartupRoots(entries).filter(
        (entry) => !/[/\\](?:ResourceSurface|ResourcesSection)\.tsx$/.test(entry),
      )
      const eagerSources = browserStartupSources(roots).files
      const { keys, files, eagerKeys } = browserTextKeys(entries, EN, eagerSources)
      const resourceEntries = Object.values(RESOURCE_WEBVIEW_ENTRIES)
      const nonResourceKeys = browserTextKeys(
        entries.filter((entry) => !resourceEntries.includes(entry.replaceAll('\\', '/'))),
        EN,
        new Set(),
        // M107 U–C1: chat's deferred import of the chip still loads the chip's own English,
        // and the usage page's lazy history root installs browser-resource-history-english itself.
        new Set(resourceEntries.map((entry) => path.resolve(entry))),
      ).keys
      // Each independent resource root installs only the English it reads.
      const resourceKeys = browserTextKeys(
        [RESOURCE_WEBVIEW_ENTRIES['dist/webview/resourceSurface.js']],
        EN,
      ).keys
      const resourceHistoryKeys = browserTextKeys(
        [RESOURCE_WEBVIEW_ENTRIES['dist/webview/resourceHistory.js']],
        EN,
      ).keys
      const deferredKeys = [...keys].filter((key) => !eagerKeys.has(key))
      // Help-only CLI/reference prose travels with the existing Help closure.
      // Direct readers on other surfaces stay in their current fallback region.
      const helpFiles = files.filter((file) => {
        const normal = file.replaceAll('\\', '/')
        return !normal.includes('/shared/reference/') && !normal.endsWith('/ReferencePage.tsx')
      })
      // The reference model names its keys dynamically (the generated
      // textKeys list), invisible to the UI_TEXT.<key> scan above. The
      // ones no deferred load installs ride the Help closure below, or
      // the Help page reads a throwing getter for them (makerTitle,
      // run 41516831678's accessibility job).
      const referenceSchemaText = readFileSync(
        'src/shared/reference/referenceSchema.generated.ts',
        'utf8',
      )
      const textKeysStart = referenceSchemaText.indexOf('export const textKeys = [')
      const referenceTextKeys = new Set(
        referenceSchemaText
          .slice(textKeysStart, referenceSchemaText.indexOf('\n]', textKeysStart))
          .matchAll(/^ {2}'([^']+)',$/gm)
          .map((match) => match[1]),
      )
      const helpKeys = deferredKeys.filter(
        (key) =>
          /^(?:reference|acp|exec|scanSecrets|reportUsage$)/.test(key) &&
          helpFiles.every((file) => !readFileSync(file, 'utf8').includes(`UI_TEXT.${key}`)),
      )
      // M108: account and developer English load with their optional surfaces.
      // U1's role labels and pool markers travel with the team chunk too.
      const teamKeys = deferredKeys.filter((key) =>
        [
          'teamEditor',
          'teamEditorRoles',
          'teamReportShapes',
          'teamToolGroups',
          'teamPoolFree',
          'teamSetupSteps',
          'teamToolChecklist',
          'teamAddEntry',
          'teamDefaultResolves',
          'teamResetToDefault',
          'teamAccessModes',
          'teamAddCustomRole',
          'teamCapPrefillDefault',
          'teamCharterEnforced',
          'teamDefaultEntry',
          'teamEntryMissing',
          'teamImportDraft',
          'teamIntensityLevels',
          'teamIntensityTitle',
          'teamNotStaffed',
          'teamOrchestratorSlot',
          'teamPreviewFeatureTests',
          'teamPreviewResearchLibrary',
          'teamPreviewReviewBranch',
          'teamPreviewSample',
          'teamPreviewTitle',
          'teamSuggestionAccept',
          'teamSuggestionChange',
          'teamSuggestionDismiss',
          'teamTemplateDetails',
          'teamTemplates',
          'teamTryWithOrchestrator',
          'teamUsageTokens',
          // M120 lane P: the preference editor's timers, secondary roles and
          // auto-order travel with the team chunk beside U1's own keys.
          'teamBorrowTimersTitle',
          'teamBorrowDemandWait',
          'teamBorrowLookahead',
          'teamBorrowFinishGrace',
          'teamBorrowRecallWait',
          'teamBorrowCooldown',
          'teamAutoOrder',
          'teamSecondaryMain',
          'teamSecondaryTitle',
          'teamSecondaryAdd',
          'teamSecondaryRemove',
          'teamSecondaryKeys',
        ].includes(key),
      )
      const accountKeys = deferredKeys.filter((key) =>
        /^(?:accounts|developer|providerText|acpChatGpt)$/.test(key),
      )
      // STARTUP017: the schedule surfaces' English loads beside them; chat
      // startup paints restored settlement rows from scheduleSettlement alone.
      const scheduleKeys = deferredKeys.filter((key) => key === 'scheduleV2')
      // Each panel module that reads it installs it before its body runs, however
      // chat loads that module (a deferred surface, a row body or a direct import).
      const scheduleReaders = new Set(
        scheduleKeys.length === 0
          ? []
          : files.filter(
              (file) =>
                /[/\\]src[/\\]webview[/\\]/.test(file) &&
                !eagerSources.has(file) &&
                readFileSync(file, 'utf8').includes('UI_TEXT.scheduleV2'),
            ),
      )
      // M109: the vault group's English travels with the vault surface, whose
      // vaultEnglish.ts installs it before any vault render; never twice here.
      // M116: the orchestrator playbook's English loads with its deferred
      // surfaces (src/webview/playbook/), out of the shared surface closure.
      const playbookKeys = deferredKeys.filter(
        (key) =>
          key.startsWith('playbook') &&
          !helpKeys.includes(key) &&
          !accountKeys.includes(key) &&
          !scheduleKeys.includes(key) &&
          key !== 'vault' &&
          nonResourceKeys.has(key),
      )
      // Each deferred playbook module that reads it installs it before its
      // body runs, however chat loads that module (an eager reader would
      // carry the key in startup instead, so it needs no installer here).
      const playbookReaders = new Set(
        playbookKeys.length === 0
          ? []
          : files.filter(
              (file) =>
                /[/\\]src[/\\]webview[/\\]/.test(file) &&
                !eagerSources.has(file) &&
                /UI_TEXT\.playbook/.test(readFileSync(file, 'utf8')),
            ),
      )
      // JOIN0190: the ChatGPT plan sign-in's English loads with its deferred
      // readers (the models page's provider sections), out of the shared
      // surface closure, the way the playbook's English already does.
      // RLGROKAUTH's Grok sign-in English has the same reader and rides the
      // same chunk (4,394 bytes of JSON that had put the shared surface
      // closure over its 25 KiB cap).
      const chatGptKeys = deferredKeys.filter(
        (key) =>
          ['acpChatGpt', 'acpGrok'].some((name) => key === name || key.startsWith(`${name}.`)) &&
          !helpKeys.includes(key) &&
          !accountKeys.includes(key) &&
          !scheduleKeys.includes(key) &&
          !playbookKeys.includes(key) &&
          key !== 'vault' &&
          nonResourceKeys.has(key),
      )
      // JOIN0190: the team runners' English loads with its deferred readers
      // (the models page's runner sections), out of the shared surface
      // closure, the same way.
      const runnersKeys = deferredKeys.filter(
        (key) =>
          (key === 'teamRunners' || key.startsWith('teamRunners.')) &&
          !helpKeys.includes(key) &&
          !accountKeys.includes(key) &&
          !scheduleKeys.includes(key) &&
          !playbookKeys.includes(key) &&
          !chatGptKeys.includes(key) &&
          key !== 'vault' &&
          nonResourceKeys.has(key),
      )
      // Each deferred ChatGPT reader module installs it before its body
      // runs (an eager reader would carry the key in startup instead).
      const chatGptReaders = new Set(
        chatGptKeys.length === 0
          ? []
          : files.filter(
              (file) =>
                /[/\\]src[/\\]webview[/\\]/.test(file) &&
                !eagerSources.has(file) &&
                /UI_TEXT\.acp(?:ChatGpt|Grok)/.test(readFileSync(file, 'utf8')),
            ),
      )
      // Each deferred runners module installs it before its body runs.
      const runnersReaders = new Set(
        runnersKeys.length === 0
          ? []
          : files.filter(
              (file) =>
                /[/\\]src[/\\]webview[/\\]/.test(file) &&
                !eagerSources.has(file) &&
                /UI_TEXT\.teamRunners/.test(readFileSync(file, 'utf8')),
            ),
      )
      const surfaceKeys = deferredKeys.filter(
        (key) =>
          !helpKeys.includes(key) &&
          !accountKeys.includes(key) &&
          !teamKeys.includes(key) &&
          !scheduleKeys.includes(key) &&
          !playbookKeys.includes(key) &&
          !chatGptKeys.includes(key) &&
          !runnersKeys.includes(key) &&
          !key.startsWith('maker') &&
          key !== 'vault' &&
          key !== 'devices' &&
          nonResourceKeys.has(key),
      )
      // Reference-named keys no other deferred load installs (the maker
      // group above all) ride the Help closure; naming every textKey
      // there instead put the help reference budget over by 2.3 KiB.
      const coveredByDeferredLoad = new Set([
        ...surfaceKeys,
        ...accountKeys,
        ...teamKeys,
        ...scheduleKeys,
        ...playbookKeys,
        ...chatGptKeys,
        ...runnersKeys,
        ...helpKeys,
      ])
      // 'vault'/'devices' keep their own surfaces' installers (as in
      // surfaceKeys above): the Help closure never carries them.
      const referenceOnlyKeys = deferredKeys.filter(
        (key) =>
          key !== 'vault' &&
          key !== 'devices' &&
          referenceTextKeys.has(key) &&
          !coveredByDeferredLoad.has(key),
      )
      const readers = new Set([...keys].filter((key) => !deferredKeys.includes(key)))
      const contract = Object.fromEntries(
        Object.entries(EN).map(([key, value]) => [
          key,
          readers.has(key) ? value : browserTableContract(value),
        ]),
      )
      const lanes = Object.keys(EN)
        .map((key) => {
          if (readers.has(key)) return '1'
          return deferredKeys.includes(key) ? '2' : '0'
        })
        .join('')
      data = {
        EN,
        keys,
        files,
        lanes,
        deferredKeys,
        surfaceKeys,
        playbookKeys,
        playbookReaders,
        chatGptKeys,
        chatGptReaders,
        runnersKeys,
        runnersReaders,
        helpKeys: [...helpKeys, ...referenceOnlyKeys],
        accountKeys,
        teamKeys,
        scheduleKeys,
        scheduleReaders,
        resourceKeys,
        resourceHistoryKeys,
        contract,
        level: L10N_BROWSER_COMPRESSION_LEVEL,
        memoryLevel: L10N_BROWSER_COMPRESSION_MEMORY_LEVEL,
      }
    })
    // Devices' tunables stay canonical in constants.ts, but their browser
    // readers are all lazy. A separate module prevents esbuild from placing
    // their whole object beside the constants chat reads on first paint.
    const deviceLimitsNamespace = 'browser-device-limits'
    build.onResolve({ filter: /^browser-device-limits$/ }, () => ({
      path: deviceLimitsNamespace,
      namespace: deviceLimitsNamespace,
    }))
    build.onLoad({ filter: /.*/, namespace: deviceLimitsNamespace }, () => {
      const used = new Set()
      for (const file of data.files) {
        const tree = ts.createSourceFile(
          file,
          readFileSync(file, 'utf8'),
          ts.ScriptTarget.Latest,
          true,
        )
        const visit = (node) => {
          if (
            ts.isPropertyAccessExpression(node) &&
            node.expression.getText(tree) === 'DEVICE_LIMITS'
          )
            used.add(node.name.text)
          if (
            ts.isElementAccessExpression(node) &&
            node.expression.getText(tree) === 'DEVICE_LIMITS'
          )
            throw new Error(`Nonliteral browser Devices limit reader: ${file}`)
          if (ts.isIdentifier(node) && node.text === 'DEVICE_LIMITS') {
            const parent = node.parent
            const importName = ts.isImportSpecifier(parent) && parent.name.text === 'DEVICE_LIMITS'
            const declarationName = ts.isVariableDeclaration(parent) && parent.name === node
            const literalRead = ts.isPropertyAccessExpression(parent) && parent.expression === node
            if (!importName && !declarationName && !literalRead)
              throw new Error(`Unsupported browser Devices limits binding: ${file}`)
          }
          ts.forEachChild(node, visit)
        }
        visit(tree)
      }
      const declaration = deviceLimitsDeclaration(readFileSync('src/shared/constants.ts', 'utf8'))
      const tree = ts.createSourceFile(
        'device-limits.ts',
        declaration,
        ts.ScriptTarget.Latest,
        true,
      )
      const statement = tree.statements[0]
      const initializer = ts.isVariableStatement(statement)
        ? statement.declarationList.declarations[0]?.initializer
        : undefined
      const literal =
        initializer !== undefined && ts.isAsExpression(initializer)
          ? initializer.expression
          : initializer
      if (literal === undefined || !ts.isObjectLiteralExpression(literal))
        throw new Error('Devices limits must be a canonical literal object')
      const properties = literal.properties.filter(
        (property) => ts.isPropertyAssignment(property) && used.has(property.name.getText(tree)),
      )
      if (properties.length !== used.size) throw new Error('Unknown browser Devices limit reader')
      return {
        contents: `export const DEVICE_LIMITS = {${properties.map((property) => property.getText(tree)).join(',')}} as const`,
        loader: 'ts',
        watchFiles: ['src/shared/constants.ts', ...data.files],
      }
    })
    build.onResolve({ filter: /(?:^|\/)constants$/ }, (args) => {
      if (args.namespace === 'browser-device-constants' || args.importer === '') return
      const source = readFileSync(args.importer, 'utf8')
      if (!source.includes('DEVICE_LIMITS')) return
      return { path: 'browser-device-constants', namespace: 'browser-device-constants' }
    })
    build.onResolve({ filter: /\.ts$/, namespace: 'browser-device-constants' }, (args) => ({
      path: args.path,
      namespace: 'file',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-device-constants' }, () => ({
      contents:
        "export { DEVICE_LIMITS } from 'browser-device-limits';\n" +
        `export * from '${path.resolve('src/shared/constants.ts').replaceAll('\\', '/')}';`,
      loader: 'js',
    }))
    build.onLoad({ filter: /[/\\]l10n[/\\]vaultEnglish\.ts$/ }, (args) => {
      const property = uiTextProperties().find((property) => property.key === 'vault')
      if (property === undefined) throw new Error('Missing canonical vault English')
      return {
        contents:
          "import { forms } from './forms';\n" +
          readCompiledSource(args.path).replace(
            'const english = EN.vault',
            () => `const english = ${property.source.slice('vault:'.length)}`,
          ),
        loader: 'ts',
        resolveDir: path.dirname(args.path),
        watchFiles: [TABLE, args.path],
      }
    })
    build.onResolve({ filter: /^browser-table-contract$/ }, () => ({
      path: 'browser-table-contract',
      namespace: 'browser-table-contract',
    }))
    for (const namespace of [
      'browser-table-contract',
      'browser-surface-english',
      'browser-playbook-english',
      'browser-chatgpt-english',
      'browser-runners-english',
      'browser-devices-english',
      'browser-resource-english',
      'browser-resource-history-english',
      'browser-reference-english',
      'browser-account-english',
      'browser-schedule-english',
      'browser-playbook-english',
      'browser-team-english',
    ]) {
      build.onResolve({ filter: /.*/, namespace }, (args) => {
        if (args.path === path.resolve(TABLE).replaceAll('\\', '/'))
          return { path: path.resolve(TABLE), namespace: 'file' }
      })
    }
    build.onLoad({ filter: /.*/, namespace: 'browser-table-contract' }, () => ({
      contents:
        "export { EN_SHAPE as EN } from '" + path.resolve(TABLE).replaceAll('\\', '/') + "'",
      loader: 'js',
    }))
    build.onLoad({ filter: /[/\\]l10n[/\\]deferredEnglish\.ts$/ }, () => ({
      contents:
        "export async function loadDeferredEnglish() { await Promise.all([import('browser-surface-english'), import('browser-reference-english'), import('browser-account-english'), import('browser-schedule-english'), import('browser-playbook-english'), import('browser-chatgpt-english'), import('browser-runners-english'), import('browser-team-english')]) }",
      loader: 'js',
    }))
    build.onLoad({ filter: /[/\\]installTable\.ts$/ }, (args) => ({
      contents: readCompiledSource(args.path).replace(
        "import { EN, type UiText } from '../shared/l10n/en'",
        "import { EN } from 'browser-table-contract'; import type { UiText } from '../shared/l10n/en'",
      ),
      loader: 'ts',
      resolveDir: path.dirname(args.path),
      watchFiles: [args.path],
    }))
    build.onResolve({ filter: /^browser-team-english$/ }, () => ({
      path: 'browser-team-english',
      namespace: 'browser-team-english',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-team-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable(Object.fromEntries(data.teamKeys.map((key) => [key, data.EN[key]])), data.level, data.memoryLevel)}
installSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    build.onResolve({ filter: /^browser-surface-english$/ }, () => ({
      path: 'browser-surface-english',
      namespace: 'browser-surface-english',
    }))
    build.onResolve({ filter: /^browser-playbook-english$/ }, () => ({
      path: 'browser-playbook-english',
      namespace: 'browser-playbook-english',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-playbook-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable(Object.fromEntries(data.playbookKeys.map((key) => [key, data.EN[key]])), data.level, data.memoryLevel)}
installSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    build.onResolve({ filter: /^browser-chatgpt-english$/ }, () => ({
      path: 'browser-chatgpt-english',
      namespace: 'browser-chatgpt-english',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-chatgpt-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable(Object.fromEntries(data.chatGptKeys.toSorted((left, right) => (left < right ? -1 : Number(left > right))).map((key) => [key, data.EN[key]])), data.level, data.memoryLevel)}
installSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    build.onResolve({ filter: /^browser-runners-english$/ }, () => ({
      path: 'browser-runners-english',
      namespace: 'browser-runners-english',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-runners-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable(Object.fromEntries(data.runnersKeys.toSorted((left, right) => (left < right ? -1 : Number(left > right))).map((key) => [key, data.EN[key]])), data.level, data.memoryLevel)}
installSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    build.onResolve({ filter: /^browser-account-english$/ }, () => ({
      path: 'browser-account-english',
      namespace: 'browser-account-english',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-account-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';\n${inlineBrowserTable(Object.fromEntries(data.accountKeys.toSorted((left, right) => (left < right ? -1 : Number(left > right))).map((key) => [key, data.EN[key]])), data.level, data.memoryLevel)}\ninstallSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-surface-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable(Object.fromEntries(data.surfaceKeys.toSorted((left, right) => (left < right ? -1 : Number(left > right))).map((key) => [key, data.EN[key]])), data.level, data.memoryLevel)}
installSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    build.onResolve({ filter: /^browser-playbook-english$/ }, () => ({
      path: 'browser-playbook-english',
      namespace: 'browser-playbook-english',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-playbook-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable(Object.fromEntries(data.playbookKeys.toSorted((left, right) => (left < right ? -1 : Number(left > right))).map((key) => [key, data.EN[key]])), data.level, data.memoryLevel)}
installSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    build.onResolve({ filter: /^browser-devices-english$/ }, () => ({
      path: 'browser-devices-english',
      namespace: 'browser-devices-english',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-devices-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable({ devices: data.EN.devices }, data.level, data.memoryLevel)}
installSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    build.onResolve({ filter: /^browser-schedule-english$/ }, () => ({
      path: 'browser-schedule-english',
      namespace: 'browser-schedule-english',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-schedule-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable(Object.fromEntries(data.scheduleKeys.map((key) => [key, data.EN[key]])), data.level, data.memoryLevel)}
installSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    // STARTUP017: registered before the lazy() rewrite below, so a reader
    // that also declares a lazy() surface fails loudly rather than losing one.
    build.onLoad({ filter: /[/\\]webview[/\\].*\.tsx?$/ }, (args) => {
      if (!data.scheduleReaders.has(path.resolve(args.path))) return
      const source = readCompiledSource(args.path)
      if (/\blazy\(|ReferencePage/.test(source))
        throw new Error(`Unsupported lazy surface in a schedule English reader: ${args.path}`)
      return {
        contents: "await import('browser-schedule-english');\n" + source,
        loader: args.path.endsWith('.tsx') ? 'tsx' : 'ts',
        resolveDir: path.dirname(args.path),
        watchFiles: [args.path],
      }
    })
    // M116: same installer for the playbook's own English, beside the lazy()
    // rewrite below, with the same loud failure when a reader declares one.
    build.onLoad({ filter: /[/\\]webview[/\\].*\.tsx?$/ }, (args) => {
      if (!data.playbookReaders.has(path.resolve(args.path))) return
      const source = readFileSync(args.path, 'utf8')
      if (/\blazy\(|ReferencePage/.test(source))
        throw new Error(`Unsupported lazy surface in a playbook English reader: ${args.path}`)
      return {
        contents: "await import('browser-playbook-english');\n" + source,
        loader: args.path.endsWith('.tsx') ? 'tsx' : 'ts',
        resolveDir: path.dirname(args.path),
        watchFiles: [args.path],
      }
    })
    // JOIN0190: same installer for the ChatGPT sign-in's own English, with
    // the same loud failure when a reader declares one.
    build.onLoad({ filter: /[/\\]webview[/\\].*\.tsx?$/ }, (args) => {
      if (!data.chatGptReaders.has(path.resolve(args.path))) return
      const source = readFileSync(args.path, 'utf8')
      if (/\blazy\(|ReferencePage/.test(source))
        throw new Error(`Unsupported lazy surface in a ChatGPT English reader: ${args.path}`)
      return {
        contents: "await import('browser-chatgpt-english');\n" + source,
        loader: args.path.endsWith('.tsx') ? 'tsx' : 'ts',
        resolveDir: path.dirname(args.path),
        watchFiles: [args.path],
      }
    })
    // JOIN0190: same installer for the team runners' own English.
    build.onLoad({ filter: /[/\\]webview[/\\].*\.tsx?$/ }, (args) => {
      if (!data.runnersReaders.has(path.resolve(args.path))) return
      const source = readFileSync(args.path, 'utf8')
      if (/\blazy\(|ReferencePage/.test(source))
        throw new Error(`Unsupported lazy surface in a runners English reader: ${args.path}`)
      return {
        contents: "await import('browser-runners-english');\n" + source,
        loader: args.path.endsWith('.tsx') ? 'tsx' : 'ts',
        resolveDir: path.dirname(args.path),
        watchFiles: [args.path],
      }
    })
    // The resource controls and the resource history each install the
    // deferred English their own root reads.
    for (const [namespace, keys] of [
      ['browser-resource-english', () => data.resourceKeys],
      ['browser-resource-history-english', () => data.resourceHistoryKeys],
    ]) {
      build.onResolve({ filter: new RegExp(`^${namespace}$`) }, () => ({
        path: namespace,
        namespace,
      }))
      build.onLoad({ filter: /.*/, namespace }, () => ({
        contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable(
  Object.fromEntries(
    [...keys()]
      .filter((key) => data.deferredKeys.includes(key))
      .toSorted((left, right) => (left < right ? -1 : Number(left > right)))
      .map((key) => [key, data.EN[key]]),
  ),
  data.level,
  data.memoryLevel,
)}
installSurfaceEnglish(EN);`,
        loader: 'js',
      }))
    }
    // Independent resource roots install deferred English before their first render.
    build.onLoad({ filter: /[/\\](?:ResourceSurface|ResourcesSection)\.tsx$/ }, (args) => ({
      contents:
        (args.path.endsWith('ResourcesSection.tsx')
          ? "import 'browser-resource-history-english';\n"
          : "import 'browser-resource-english';\n") + readCompiledSource(args.path),
      loader: 'tsx',
      resolveDir: path.dirname(args.path),
      watchFiles: [args.path],
    }))
    build.onResolve({ filter: /^browser-reference-english$/ }, () => ({
      path: 'browser-reference-english',
      namespace: 'browser-reference-english',
    }))
    build.onLoad({ filter: /.*/, namespace: 'browser-reference-english' }, () => ({
      contents: `import { installSurfaceEnglish } from '${path.resolve(TABLE).replaceAll('\\', '/')}';
${inlineBrowserTable(Object.fromEntries(data.helpKeys.toSorted((left, right) => (left < right ? -1 : Number(left > right))).map((key) => [key, data.EN[key]])), data.level, data.memoryLevel)}
installSurfaceEnglish(EN);`,
      loader: 'js',
    }))
    build.onLoad({ filter: /[/\\]paletteRegistry\.ts$/ }, (args) => ({
      contents:
        "await Promise.all([import('browser-surface-english'), import('browser-schedule-english'), import('browser-team-english')]);\n" +
        readCompiledSource(args.path),
      loader: 'ts',
      resolveDir: path.dirname(args.path),
      watchFiles: [args.path],
    }))
    build.onLoad({ filter: /[/\\]webview[/\\].*\.tsx$/ }, (args) => {
      const source = readCompiledSource(args.path)
      if (
        args.path.replaceAll('\\', '/').endsWith('/webview/models/sections/agents/DevicesApp.tsx')
      )
        return {
          contents: "import 'browser-devices-english';\n" + source,
          loader: 'tsx',
          resolveDir: path.dirname(args.path),
          watchFiles: [args.path],
        }
      if (!source.includes('lazy') && !source.includes('ReferencePage')) return
      const tree = ts.createSourceFile(
        args.path,
        source,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      )
      const edits = []
      const visit = (node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isIdentifier(node.expression) &&
          (node.expression.text === 'lazy' ||
            (node.expression.text === 'deferred' &&
              node.arguments[0]?.getText(tree).includes("import('./components/ReferencePage')")))
        ) {
          if (
            (node.expression.text === 'lazy' && node.arguments.length !== 1) ||
            node.arguments[0] === undefined
          )
            throw new Error(`Unsupported lazy English loader: ${args.path}`)
          const argument = node.arguments[0]
          const loadEnglish =
            node.expression.text === 'lazy'
              ? "Promise.all([import('browser-surface-english'), import('browser-account-english')])"
              : "import('browser-reference-english')"
          const guarded =
            (ts.isArrowFunction(argument) || ts.isFunctionExpression(argument)) &&
            argument.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword) &&
            ts.isBlock(argument.body) &&
            argument.body.statements.length === 1 &&
            ts.isTryStatement(argument.body.statements[0])
              ? argument.body.statements[0]
              : undefined
          if (guarded?.catchClause === undefined) {
            edits.push({
              start: argument.getStart(tree),
              end: argument.end,
              source: `async () => { await ${loadEnglish}; return await (${argument.getText(tree)})() }`,
            })
          } else {
            // Keep either chunk failure inside the surface's own retry fallback.
            const start = guarded.tryBlock.getStart(tree) + 1
            edits.push({ start, end: start, source: `await ${loadEnglish};` })
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(tree)
      if (edits.length === 0) return
      let contents = source
      const ordered = edits.toSorted((left, right) => right.start - left.start)
      for (const edit of ordered)
        contents = contents.slice(0, edit.start) + edit.source + contents.slice(edit.end)
      return {
        contents,
        loader: 'tsx',
        resolveDir: path.dirname(args.path),
        watchFiles: [args.path],
      }
    })
    build.onLoad({ filter: /[/\\]l10n[/\\]en\.ts$/ }, (args) => {
      if (path.resolve(args.path) !== path.resolve(TABLE)) return
      return {
        contents: inlineBrowserTable(data.contract, data.level, data.memoryLevel, data.lanes),
        loader: 'js',
        watchFiles: [args.path, ...data.files, 'src/shared/reference/reference.generated.json'],
      }
    })
  },
}

/** Pack the complete reference only in Node production bundles. */
export function compressedReference(isProduction) {
  return {
    name: 'compressed-node-reference',
    setup(build) {
      if (!isProduction) return
      build.onLoad({ filter: /[/\\]reference\.generated\.ts$/ }, async (args) => {
        const source = readCompiledSource(args.path)
        const tree = ts.createSourceFile(args.path, source, ts.ScriptTarget.Latest, true)
        const factory = tree.statements.find(
          (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'referenceModel',
        )
        if (factory === undefined) throw new Error('Missing generated reference factory')
        const { L10N_COMPRESSION_QUALITY } = await loadL10n(process.cwd())
        const modelPath = path.join(path.dirname(args.path), 'reference.generated.json')
        const packed = brotliCompressSync(readFileSync(modelPath), {
          params: { [zlibConstants.BROTLI_PARAM_QUALITY]: L10N_COMPRESSION_QUALITY },
        }).toString('base64')
        const factorySource = `export function referenceModel() { return parseReferenceModel(JSON.parse(brotliDecompressSync(Buffer.from(${JSON.stringify(packed)}, 'base64')).toString('utf8'))) }`
        return {
          contents:
            "import { Buffer } from 'node:buffer'; import { brotliDecompressSync } from 'node:zlib';\n" +
            source.slice(0, factory.getStart(tree)) +
            factorySource +
            source.slice(factory.end),
          loader: 'ts',
          resolveDir: path.dirname(args.path),
          watchFiles: [args.path, modelPath],
        }
      })
    },
  }
}
