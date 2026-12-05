#!/usr/bin/env node
// The bundle-split gate (M57, PLAN.md D6), part of `npm run build`. The
// Model API backend is a bundle of its own, dist/modelApi.js, which the
// activation bundle (dist/extension.js) requires the first time that backend
// starts, and which the ACP agent (dist/acp.js, D62) loads the same way from
// its own package. The production build's metafiles (dist/meta/,
// dist/meta-acp/) name every source file in each bundle; this fails when:
//
// - a file of src/core/backends/modelapi/ is on neither list below, or on
//   both, or a listed file no longer exists (a new file needs a decision);
// - a LAZY_ONLY file, or the bundle's entry, is in dist/extension.js or in
//   dist/acp.js (a second build of the backend);
// - a LAZY_ONLY file is missing from dist/modelApi.js (the entry stopped
//   carrying the backend);
// - dist/extension.js carries the plan reader (M79) or any of its Markdown
//   parser, or dist/planMarkdown.js no longer carries the reader.
// - web fetch's page converter (M69: parse5, the HTML converter and what
//   they use) is in dist/extension.js or dist/modelApi.js, or missing from
//   its worker, dist/pageWorker.js, started for each page.
// - the browser check's pipe, run, proxy, canaries and processes (M81) are
//   in dist/extension.js, dist/modelApi.js, dist/acp.js or
//   dist/browserRuntime.js, or missing from their own bundle,
//   dist/browserCheck.js, required on the first check.
// - the browser check's runtime acquisition (M81 A1: the pin manifest, the
//   downloader, the ZIP reader, hashing, staging and publication) is in any
//   bundle but dist/browserRuntime.js, or missing from it (design spec v4
//   §9.1: dist/browserCheck.js keeps its 50 KiB and never carries the
//   extractor).
// - the review (M70: git's material, the review turn's text, the Plan-mode
//   hold and edit review) is in dist/extension.js, dist/modelApi.js or
//   dist/acp.js, or missing from dist/review.js, which dist/extension.js
//   requires the first time one is used.
// - the vault's window (M109: the panel host and the broker client) is in
//   dist/extension.js, dist/modelApi.js or dist/acp.js, or missing from
//   dist/vault.js, which dist/extension.js requires on the first vault
//   command. Only types and the loader (vaultPanelBundle.ts) stay at
//   activation. The vault's explicit-action code (RVAPP-CM1091D5: the native
//   editor, the write-only crypto, the action dialogs) is in
//   dist/extension.js, dist/modelApi.js, dist/acp.js or dist/vault.js, or
//   missing from dist/vaultActions.js, which dist/vault.js requires on the
//   first action that needs it. Only types and the loader
//   (vaultActionsBundle.ts) stay in the opening bundle.
// - the Muse Code backend (PR206: the host, its notification mapping and
//   the SDK) is in dist/extension.js, or missing from dist/museCode.js,
//   which the backend manager requires the first time that backend starts.
//   Only types and the loader (museCodeBundle.ts) stay at activation; the
//   governor's spawn glue (museResourceLaunch.ts) stays too and takes its
//   spawn paths from the loaded bundle.
// - the import from other agents (M83: the scan, the converters, the file
//   access, the flow and smol-toml) is in dist/extension.js, dist/modelApi.js
//   or dist/acp.js, or missing from dist/agentImport.js.
// - the conversation Git implementation or the window's git and pull request
//   features (M71) leak back into activation, dist/modelApi.js or
//   dist/acp.js, or are missing from their checked factory bundle.
// - the bundled skills installer (M89: the copy and links for Muse Code) is
//   in dist/extension.js, dist/modelApi.js or dist/acp.js, or missing from
//   dist/bundledSkills.js, or that bundle carries its own English table.
// - code intelligence's `ide` answers (M67: the queries, the read tools, the
//   repo map and the rename), voice's drivers (M9, M35: the dictation
//   driver, Muse Voice's stream, the processes and the socket), the window's
//   web fetch (M69: each hop's checks and pins, the transport, the decoders,
//   the failures) or the Auto reviewer on Muse Code (M90: its side session,
//   with M78's reviewer core) are in dist/extension.js, or missing from
//   dist/codeIntel.js, dist/voice.js, dist/webFetch.js or
//   dist/museCodeReviewer.js.
// - What's New (M99: the page's renderer, content schema and tab) is in
//   dist/extension.js or missing from dist/whatsNew.js; or its page script,
//   dist/webview/whatsNew.js, carries any package, the display table or
//   constants.ts, or no longer carries the page script.
// - the report dialog (M93: the builder, its second scrub, the export paths
//   and the handler) or the flight recorder's journal (its policy and frame
//   mapping) is in dist/extension.js, or missing from dist/report.js or
//   dist/recorder.js. The ACP agent loads that same journal before serving.
// - a model text block beside MODEL_TEXT (MODEL_API_, CODE_INTEL_,
//   CHECKPOINT_, AGENT_IMPORT_, GIT_, REVIEW_, WEB_FETCH_, EXEC_,
//   AUTO_REVIEWER_, WINDOWS_PATH_MODEL_TEXT) is
//   in any shipped bundle but the ones declared to read it, or no longer in
//   one of those; a block is declared that this check does not guard;
//   FILE_REFUSAL_MODEL_TEXT, which activation carries by design, holds other
//   keys than its pinned ones; dist/headless.js carries MODEL_TEXT, or a
//   Node bundle that reads zod/mini from dist/validation.js carries classic
//   zod (INT0170); or a key of MODEL_TEXT, which every bundle reading any
//   key of it carries whole, is read by no source file of
//   dist/extension.js (it belongs in the block of the bundle that reads it).
// - a built bundle reads a member from a sibling bundle that the sibling does
//   not export (HOTFIX0181: 0.18.0's provider bundles called three names
//   dist/modelApi.js lacked), or dist/modelApi.js has no readable export list.
//
// Exits 1 on any problem.
//
//   node scripts/check-bundle-split.mjs

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { createRequire } from 'node:module'
import {
  BUNDLES,
  SUBSCRIPTION_ONLY,
  SUBSCRIPTION_COMMANDS_ONLY,
  DEFERRED,
  ON_FIRST_USE,
  DEFERRED_ONLY,
  MODEL_API_OPTIONAL_ONLY,
  SCHEDULES_ONLY,
  FOREIGN_HOOKS_ONLY,
  HOOK_RUNTIME_ONLY,
  PLUGIN_HOOKS_ONLY,
  MODEL_API_TOOLS_ONLY,
  MODEL_API_FILE_RANGE_ONLY,
  MODEL_API_VERIFY_ONLY,
  MODEL_API_IMAGE_ONLY,
  MODEL_API_B1_ONLY,
  MODEL_API_TOOL_RUN_ONLY,
  MODEL_API_FAST_ONLY,
  MODEL_API_SHELL_ONLY,
  MODEL_API_BOUNDARY_SOURCES,
  TOOL_EDIT_SOURCE,
  TOOL_EDIT_OWNER,
  TOOL_EDIT_READERS,
  EXEC_GUARD_BUNDLE,
  checkDeferredBundles,
  checkResourceBundles,
} from './lib/deferredBundles.mjs'
import {
  COMPUTED_LOADS,
  CROSS_BUNDLE_TARGETS,
  crossBundleFailures,
  siblingExportProblems,
} from './lib/bundleExports.mjs'
import {
  ADDITIONAL_WEBVIEW_BUDGETS,
  RESOURCE_WEBVIEW_ENTRIES,
  checkResourceWebview,
  DEFERRED_WEBVIEW_SURFACES,
  webviewStartupOutputs,
  webviewTeamOutputs,
  portableWebviewBudgetGroups,
} from './lib/webviewBundles.mjs'
import { UI_TEXT_REGIONS } from './lib/uiTextRegions.mjs'

const MODEL_API_DIR = 'src/core/backends/modelapi'
const ENTRY = 'src/host/backend/modelApiEntry.ts'
const JUDGE = { output: 'dist/judgeP2.js', metafile: 'dist/meta/judgeP2.json' }
const JUDGE_ONLY = [
  'src/runtime/judge/judgeEntry.ts',
  'src/core/judge/calibration/apply.ts',
  'src/core/judge/calibration/fit.ts',
  'src/core/judge/calibration/report.ts',
  'src/core/judge/calibration/schema.ts',
  'src/core/judge/sampling.ts',
  'src/core/judge/contrastive.ts',
  'src/runtime/judge/commands.ts',
  'src/runtime/judge/mcp.ts',
]
const JUDGE_CHILDREN = [
  {
    output: 'dist/judgeSources.js',
    metafile: 'dist/meta/judgeSources.json',
    files: [
      'src/runtime/judge/judgeSourcesEntry.ts',
      'src/core/judge/routing.ts',
      'src/core/judge/providers/run.ts',
      'src/core/judge/providers/decide.ts',
      'src/core/judge/providers/decode.ts',
      'src/core/judge/systemone/source.ts',
      'src/core/judge/systemone/wire.ts',
      'src/core/judge/systemone/policy.ts',
      'src/core/judge/systemone/side.ts',
      'src/core/judge/sides.ts',
    ],
  },
  {
    output: 'dist/judgeLocal.js',
    metafile: 'dist/meta/judgeLocal.json',
    files: [
      'src/runtime/judge/judgeLocalEntry.ts',
      'src/runtime/judge/localHelper.ts',
      'src/host/judge/local.ts',
      'src/core/judge/local/darwinPeer.ts',
      'src/core/judge/local/executable.ts',
      'src/core/judge/local/linuxPeer.ts',
      'src/core/judge/local/linuxVolume.ts',
      'src/core/judge/local/model.ts',
      'src/core/judge/local/posixPeer.ts',
      'src/core/judge/local/recommendations.ts',
      'src/core/judge/local/snapshot.ts',
      'src/core/judge/local/source.ts',
      'src/core/judge/local/transport.ts',
      'src/core/judge/local/windowsPeer.ts',
      'src/core/judge/local/wire.ts',
    ],
  },
  {
    output: 'dist/judgeUses.js',
    metafile: 'dist/meta/judgeUses.json',
    files: [
      'src/runtime/judge/judgeUsesEntry.ts',
      'src/host/judge/uses.ts',
      'src/core/judge/uses/advice.ts',
      'src/core/judge/uses/definitions.ts',
      'src/core/judge/uses/fences.ts',
    ],
  },
  {
    output: 'dist/judgeLint.js',
    metafile: 'dist/meta/judgeLint.json',
    files: [
      'src/runtime/judge/judgeLintEntry.ts',
      'src/runtime/judge/lint.ts',
      'src/host/judge/lint.ts',
      'src/core/judge/lint/cache.ts',
      'src/core/judge/lint/config.ts',
      'src/core/judge/lint/context.ts',
      'src/core/judge/lint/evals.ts',
      'src/core/judge/lint/evaluate.ts',
      'src/core/judge/lint/formats.ts',
      'src/core/judge/lint/report.ts',
      'src/core/judge/lint/rules.ts',
      'src/core/judge/lint/syntax.ts',
      'src/core/judge/lint/units.ts',
    ],
  },
  {
    output: 'dist/judgeHook.js',
    metafile: 'dist/meta/judgeHook.json',
    files: ['src/runtime/judge/judgeHookEntry.ts', 'src/runtime/judge/hook.ts'],
  },
  {
    // M98P2F: the authenticated serve factory and its token file, out of
    // the judge parent bundle into their own explicit-action child.
    // RLM98P2: the shared token lifecycle stays shared with companion voice
    // on main, so only the judge wrapper below is exclusive to this child.
    output: 'dist/judgeServe.js',
    metafile: 'dist/meta/judgeServe.json',
    files: [
      'src/runtime/judge/judgeServeEntry.ts',
      'src/runtime/judge/serve.ts',
      'src/runtime/judge/tokenFile.ts',
    ],
  },
  {
    // M125 lane W: the scan/setup/remove text steps, out of the judge
    // parent bundle into their own explicit-action child. The flow and
    // H's modules stay shared with the wizard's host controller.
    output: 'dist/judgeSetup.js',
    metafile: 'dist/meta/judgeSetup.json',
    files: ['src/runtime/judge/judgeSetupEntry.ts', 'src/runtime/judge/setupCli.ts'],
  },
]
// M91 lane W: the adapters for hooks imported in another agent's format (lane
// P's contracts and engine), dist/foreignHooks.js, loaded the first time a
// session holding one runs a hook.

// M91: the hook and MCP-form runtime, dist/hookRuntime.js (lane E's
// spark-hooks.json reader and dispatcher, lane H's typed handlers, lane M's
// form checks), loaded the first time a session needs one of them. The
// modules it re-exports stay LAZY_ONLY: dist/modelApi.js keeps their types,
// field builders and constants, and esbuild leaves the runners out of it.
// M91b: the Amp and OpenCode plugin host, its child's source and its event
// mapping, dist/pluginHooks.js, which the adapters require on the first
// plugin hook (the import bundle reads the mapping too).

// Files of type declarations only, which no bundle carries: lane P's contract
// shapes, read by the adapters' compiler and never at run time.
const TYPES_ONLY = new Set(['hookFormats/contract.ts'])
// M91 lane X's Cline discovery, which no bundle carries until its dispatcher
// wiring lands (PLAN.md M91, lane X; the lead's call).
// M105 lane W: the Files transport (lane F) and the Responses media codec
// (lane M2) ship no production construction yet; the video/audio upload
// binding (U6c, A-PAID follow-ups) lands them in dist/modelApi.js. Until
// then no bundle carries them (PLAN.md M105, lane W).
// M110r lane Y1: resumeFromCut's core (turnResilience.ts beside it) is
// proven by unit tests and the Y4 fault scenarios; its seams into the
// turn loop, compaction and usage land with their owners' review (PLAN.md
// M110, lane Y1's Touches column). Until then no bundle carries it.
const UNBUNDLED = new Set(['hookFormats/clineDiscover.ts', 'files.ts', 'resume.ts'])

// The backend's files the activation bundle may carry, each with its reason.
const ACTIVATION_ALLOWED = new Map([
  [
    'autoCompactionAdmission.ts',
    'shared paid admission bound by panel and runtime managers (M101)',
  ],
  [
    'billingRoute.ts',
    'the frozen credential route and stable sign-in identity shared by activation and Model API (D216)',
  ],
  ['schemas.ts', 'shared boundary schemas used by activation and ACP'],
  // imageGeneration.ts loads with the image chunk on the backend's first
  // image call (MODEL_API_IMAGE_ONLY); activation keeps its own copy for
  // the `ide` image tools (M44), whose MODEL_TEXT keys it reads.
  ['imageToolDefinitions.ts', "the IDE server's image tools on Muse Code (M44)"],
  ['sessionStore.ts', "the stored-session format the window's session store reads (D14)"],
  [
    'modelApiError.ts',
    'the request-error shapes the ACP agent, providers and report read without requiring the backend bundle (D6)',
  ],
  ['goalRecord.ts', "a stored session's goal (D14, M45)"],
  // C-M95-SUB: the subscription key source. Activation reads it for the
  // opt-in readiness gate; the runtime engine (serve) and the headless
  // preflight read it for the --subscription opt-in; dist/modelApi.js never
  // carries it (the manager receives the credential instead of importing
  // the source).
  [
    'subscriptionKey.ts',
    'the subscription key source activation reads for the opt-in readiness gate (C-M95-SUB)',
  ],
  // SEC-MCP-PIN: the canonical tool text and its hidden-character escaping.
  // Activation reads the escaping for the MCP servers view's review
  // document; the pool's lazy bundles carry their own copy for the pins.
  ['mcp/toolText.ts', "the MCP servers view's tool-text review at activation (SEC-MCP-PIN)"],
])

// The files that load only with the backend: the host, its tools, hooks,
// goals, subagents, memory tools, permission engine and MCP client.
const LAZY_ONLY = [
  // TRAIN14A: stored-key image/Tab HTTP calls load the same client on first use.
  'client.ts',
  'pacing.ts',
  'repeatGuard.ts',
  'toolScheduler.ts',
  'transport.ts',
  'sse.ts',
  'ndjson.ts',
  'ModelApiHost.ts',
  // Lane PROVERR: the typed provider refusal every error parser funnels
  // through. The providers, configured-providers and report bundles require
  // its API from this bundle (deferredCohort) instead of carrying a copy.
  'providerRefusal.ts',
  // M106: side answers load with the backend, reviewer, judge or Git action.
  'structuredOutput.ts',
  'modelCapabilities.ts',
  // MODELAPIDIET: argument previews load with dist/modelApiTools.js (MODEL_API_TOOLS_ONLY).
  // MODELAPIDIETR4: the declared-fields reader stays with the backend (the
  // request path snapshots offered fields on every send); the tools chunk
  // carries its own copy through argumentPreview.ts.
  'previewFields.ts',
  // M78: command policy and the paid, read-only Auto reviewer load with the backend.
  'autoReviewer.ts',
  'mediaBudget.ts',
  // commandRules.ts and shellSyntax.ts load with dist/modelApiShell.js (MODEL_API_SHELL_ONLY).
  'globLimits.ts',
  'permissionPolicy.ts',
  // M67: the code intelligence tools' Model API side (reads and the rename's write).
  'glob.ts',
  'goals.ts',
  'hooks.ts',
  'hookNames.ts',

  'extensionHooks.ts',
  // M97: the native `legal_scan` tool's Model API side (read-only, like the
  // code intelligence reads above): offered only with lane S's scanner.
  'memoryTools.ts',
  // MODELAPIDIET: the hook call fields load with dist/modelApiTools.js (MODEL_API_TOOLS_ONLY).
  // M95-I: policy stays out of activation/ACP; the provider/reviewer bundles also read it.
  'modelPolicy.ts',
  // The plan catalogue's facts type and send-path resolution beside the policy.
  'planFacts.ts',
  // M73: observation packing's store, its placeholder and recall_output.
  'observationPack.ts',
  // TOOLCAP: the one tool-result bound every result passes before the conversation.
  'toolResultBound.ts',
  'autoCompact.ts',
  // RLF-PACKCACHE: cited primary-source provider compaction defaults.
  'compactionDefaults.ts',
  // RLF-PINNED: the stated side constraints re-sent verbatim after a compaction's summary.
  'constraintPins.ts',
  'permissions.ts',
  'promptCache.ts',
  // 4-H4: every request's definition and rules token meters.
  'requestMeters.ts',
  // The built-in Reviewer's prompt and tool list (M70).
  'reviewer.ts',
  // A playback's instructions and refusal (D203): the Model API backend's no-tools turn.
  'playback.ts',
  'sessionBudget.ts',
  'subagentTools.ts',
  'toolHookPayload.ts',
  'tools.ts',
  // M81: what a browser check hands the model and the row.
  'browserCalls.ts',
  // The verify loop's tool surface (M68): its loop, ledger and history
  // load with dist/modelApiVerify.js (MODEL_API_VERIFY_ONLY).
  'verifyTools.ts',

  // M91-M: MCP forms' types and log text load with the backend; their checks
  // load with dist/hookRuntime.js, and the browser reuses value validation.
  'mcp/elicitation.ts',
  'mcp/functions.ts',

  'mcp/protocol.ts',
]

// Each metafile is read and parsed once: the checks ask for the same few
// metafiles hundreds of times, which made one run take seconds.
const metafiles = new Map()

/** Read the full graph, including re-exports that contribute no output bytes. */
function metafileOf({ metafile }) {
  if (!existsSync(metafile)) {
    throw new Error(`${metafile} is missing: run "node scripts/build.mjs --production" first`)
  }
  let parsed = metafiles.get(metafile)
  if (parsed === undefined) {
    parsed = JSON.parse(readFileSync(metafile, 'utf8'))
    metafiles.set(metafile, parsed)
  }
  return parsed
}

/** The bundle's source files and the bytes each contributed, from its metafile. */
function inputsOf({ output, metafile }) {
  const parsed = metafileOf({ metafile })
  const bundle = Object.entries(parsed.outputs).find(
    ([file]) => file.replaceAll('\\', '/') === output,
  )?.[1]
  if (bundle === undefined) {
    throw new Error(`${metafile} does not describe ${output}`)
  }
  return new Map(
    Object.entries(bundle.inputs).map(([input, { bytesInOutput }]) => [
      input.replaceAll('\\', '/'),
      bytesInOutput,
    ]),
  )
}

/** Every TypeScript file under the backend's folder, relative to it, forward slashes. */
function backendFiles() {
  return readdirSync(MODEL_API_DIR, { recursive: true })
    .map((name) => String(name).split(path.sep).join('/'))
    .filter((name) => name.endsWith('.ts'))
}

const problems = []
/**
Reports every problem, then exits 1. `console.error` line by line outruns a reader
that has fallen behind, and on POSIX `process.exit` drops what a pipe has not taken
yet: run 41578891657's report said 230 problems and stopped at the 197th. So the
report is one write, and the exit waits until it has gone.
*/
async function reportProblemsAndExit() {
  const lines = [
    `bundle split: ${String(problems.length)} problem(s); see PLAN.md D6 and M57`,
    ...problems.map((problem) => `  ${problem}`),
  ]
  await new Promise((resolve) => {
    process.stderr.write(`${lines.join('\n')}\n`, resolve)
  })
  process.exit(1)
}
const EXTRA_ONLY = new Set([
  'modelApiHooksEntry.ts',
  'modelApiMcpEntry.ts',
  'modelApiAcpEntry.ts',
  // D6 (SPLIT_PARTS): each loads beside the backend, in dist/modelApiInstructions.js.
  'modelApiInstructionsEntry.ts',
  'instructions.ts',
  'mcp/mcpHeadersEntry.ts',
])
const CONFIGURED_ONLY = ['authSource.ts', 'providerClient.ts']
const PROVIDER_ONLY = []
const onDisk = new Set(backendFiles())
const lazy = new Set(LAZY_ONLY)
for (const name of onDisk) {
  const lists =
    Number(ACTIVATION_ALLOWED.has(name)) +
    Number(lazy.has(name)) +
    // The adapter is guarded in DEFERRED's modelApiBoundaries inventory.
    Number(name === 'legalScanTool.ts') +
    Number(CONFIGURED_ONLY.includes(name)) +
    Number(EXTRA_ONLY.has(name)) +
    Number(PROVIDER_ONLY.includes(name)) +
    Number(DEFERRED_ONLY.includes(name)) +
    Number(MODEL_API_OPTIONAL_ONLY.includes(name)) +
    Number(name.startsWith('codecs/')) +
    Number(SCHEDULES_ONLY.includes(name)) +
    Number(FOREIGN_HOOKS_ONLY.includes(name)) +
    Number(HOOK_RUNTIME_ONLY.includes(name)) +
    Number(PLUGIN_HOOKS_ONLY.includes(name)) +
    Number(MODEL_API_TOOLS_ONLY.includes(name)) +
    Number(MODEL_API_FILE_RANGE_ONLY.includes(name)) +
    Number(MODEL_API_VERIFY_ONLY.includes(name)) +
    Number(MODEL_API_IMAGE_ONLY.includes(name)) +
    Number(MODEL_API_B1_ONLY.includes(name)) +
    Number(MODEL_API_TOOL_RUN_ONLY.includes(name)) +
    Number(MODEL_API_FAST_ONLY.includes(name)) +
    Number(MODEL_API_SHELL_ONLY.includes(name)) +
    Number(TYPES_ONLY.has(name)) +
    Number(UNBUNDLED.has(name))
  if (lists !== 1) {
    problems.push(
      `${MODEL_API_DIR}/${name} is on ${lists === 0 ? 'neither list' : 'both lists'} in scripts/check-bundle-split.mjs`,
    )
  }
}
for (const name of [
  ...ACTIVATION_ALLOWED.keys(),
  ...lazy,
  ...CONFIGURED_ONLY,
  ...EXTRA_ONLY,
  ...PROVIDER_ONLY,
  ...DEFERRED_ONLY,
  ...MODEL_API_OPTIONAL_ONLY,
  ...SCHEDULES_ONLY,
  ...FOREIGN_HOOKS_ONLY,
  ...HOOK_RUNTIME_ONLY,
  ...PLUGIN_HOOKS_ONLY,
  ...MODEL_API_TOOLS_ONLY,
  ...MODEL_API_FILE_RANGE_ONLY,
  ...MODEL_API_VERIFY_ONLY,
  ...MODEL_API_IMAGE_ONLY,
  ...MODEL_API_B1_ONLY,
  ...MODEL_API_TOOL_RUN_ONLY,
  ...MODEL_API_FAST_ONLY,
  ...MODEL_API_SHELL_ONLY,
  ...TYPES_ONLY,
  ...UNBUNDLED,
]) {
  if (!onDisk.has(name)) {
    problems.push(`${MODEL_API_DIR}/${name} is listed but does not exist`)
  }
}

const activation = inputsOf(BUNDLES.activation)
// D216: the frozen route belongs to the engine, never the tiny headless preflight.
const headlessRouteInputs = inputsOf({
  output: 'dist/headless.js',
  metafile: 'dist/meta-acp/headless.json',
})
if (headlessRouteInputs.has(`${MODEL_API_DIR}/billingRoute.ts`))
  problems.push(
    'dist/headless.js carries the billing route; keep it out of the headless preflight (D216)',
  )
// M118: prompt/share implementations load with their first action, never
// activation. Type-only imports contribute no runtime bytes.
for (const file of ['src/shared/prompts.ts', 'src/shared/share.ts']) {
  if (activation.has(file)) {
    problems.push(`${BUNDLES.activation.output} carries the lazy prompt/share contract ${file}`)
  }
}
const PROMPTS = { output: 'dist/prompts.js', metafile: 'dist/meta/prompts.json' }
const SHARING_RUNTIME = {
  output: 'dist/sharingRuntime.js',
  metafile: 'dist/meta/sharingRuntime.json',
}
for (const source of [
  'src/runtime/sharing/sharingEntry.ts',
  'src/runtime/sharing/commands.ts',
  'src/core/sharing/promptShare.ts',
  'src/core/sharing/chatShare.ts',
]) {
  if (!inputsOf(SHARING_RUNTIME).has(source))
    problems.push(`${SHARING_RUNTIME.output} no longer carries ${source}`)
  for (const bundle of [BUNDLES.activation, BUNDLES.acp, BUNDLES.modelApi])
    if (inputsOf(bundle).has(source))
      problems.push(`${bundle.output} carries lazy sharing implementation ${source}`)
}
// M124 (D106): the MCP connector loads only on `muse-spark-code-acp mcp`;
// dist/acp.js keeps the loader alone, and activation carries none of it.
const CONNECTOR = { output: 'dist/connector.js', metafile: 'dist/meta/connector.json' }
for (const source of [
  'src/runtime/connector/entry.ts',
  'src/core/connector/registry.ts',
  'src/core/connector/approval.ts',
  'src/core/connector/protocol.ts',
  'src/runtime/connector/approvalPage.ts',
]) {
  if (!inputsOf(CONNECTOR).has(source))
    problems.push(`${CONNECTOR.output} no longer carries ${source}`)
  for (const bundle of [BUNDLES.activation, BUNDLES.acp, BUNDLES.modelApi])
    if (inputsOf(bundle).has(source))
      problems.push(`${bundle.output} carries lazy connector implementation ${source}`)
}
// M124 remote (D240): the HTTPS endpoint and its OAuth server load only on
// `mcp serve-http` and `mcp client`; neither the stdio connector nor any
// other bundle carries them.
const CONNECTOR_REMOTE = {
  output: 'dist/connectorRemote.js',
  metafile: 'dist/meta/connectorRemote.json',
}
for (const source of [
  'src/runtime/connector/remoteEntry.ts',
  'src/runtime/connector/http.ts',
  'src/runtime/connector/oauth/server.ts',
]) {
  if (!inputsOf(CONNECTOR_REMOTE).has(source))
    problems.push(`${CONNECTOR_REMOTE.output} no longer carries ${source}`)
  for (const bundle of [BUNDLES.activation, BUNDLES.acp, BUNDLES.modelApi, CONNECTOR])
    if (inputsOf(bundle).has(source))
      problems.push(`${bundle.output} carries lazy remote connector implementation ${source}`)
}
const promptInputs = inputsOf(PROMPTS)
for (const source of [
  'src/host/vscode/prompts/promptEntry.ts',
  'src/core/prompts/promptStore.ts',
  'src/core/sharing/chatShare.ts',
  'src/host/vscode/prompts/chatSharing.ts',
]) {
  if (!promptInputs.has(source)) problems.push(`${PROMPTS.output} no longer carries ${source}`)
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
    if (inputsOf(bundle).has(source))
      problems.push(`${bundle.output} carries lazy sharing implementation ${source}`)
  }
}
const modelApi = inputsOf(BUNDLES.modelApi)
const acp = inputsOf(BUNDLES.acp)
for (const [names, owner] of [
  [CONFIGURED_ONLY, BUNDLES.configured],
  [PROVIDER_ONLY, BUNDLES.providers],
]) {
  for (const name of names) {
    const file = `${MODEL_API_DIR}/${name}`
    if (!inputsOf(owner).has(file)) problems.push(`${owner.output} no longer carries ${file}`)
    for (const parent of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
      if (inputsOf(parent).has(file))
        problems.push(`${parent.output} carries the lazy provider implementation ${file}`)
    }
  }
}
// M96 round 3a: the Node proxies defer concrete view validators to team.js.
for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
  if (inputsOf(bundle).has('src/shared/teamView.ts')) {
    problems.push(`${bundle.output} carries the eager team view validators`)
  }
}
// M96 acceptance 47: the team factory installs these validators on activation.
// A single-model user must never pay their eager loading cost in any backend.
for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
  for (const file of inputsOf(bundle).keys()) {
    if (/^src\/(core|host)\/(?:team|runners)\//.test(file)) {
      problems.push(bundle.output + ' carries ' + file + ', which loads only with the team')
    }
  }
  if (inputsOf(bundle).has('src/shared/team.ts')) {
    problems.push(`${bundle.output} carries src/shared/team.ts, which loads only with the team`)
  }
}
// The session's model text is its own object (M70 budget repair). esbuild
// keeps property names: these belong only to MODEL_API_MODEL_TEXT, which
// the activation and ACP loaders must discard with the unused export.
for (const bundle of [BUNDLES.activation, BUNDLES.acp]) {
  if (/\bcompactionPrompt:/.test(readFileSync(bundle.output, 'utf8'))) {
    problems.push(`${bundle.output} carries the Model API session's model text`)
  }
}
// M117 (D6): the estimate's fleet loads with the estimate, never at activation.
for (const file of ['src/host/estimator/fleetBinding.ts', 'src/host/estimator/localFleet.ts'])
  if (inputsOf(BUNDLES.activation).has(file))
    problems.push(`${BUNDLES.activation.output} carries ${file}, which loads only with an estimate`)
for (const bundle of DEFERRED) {
  const inputs = inputsOf(bundle)
  for (const file of bundle.files) {
    for (const parent of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
      if (inputsOf(parent).has(file)) {
        problems.push(`${parent.output} carries ${file}, which loads only on its first action`)
      }
    }
    if (!inputs.has(file)) problems.push(`${bundle.output} no longer carries ${file}`)
  }
}
const extensionHooks = inputsOf({
  output: 'dist/extensionHooks.js',
  metafile: 'dist/meta/extensionHooks.json',
})
for (const file of ['src/host/extensionHooksEntry.ts', 'src/host/extensionHooksRunner.ts']) {
  for (const [output, inputs] of [
    [BUNDLES.activation.output, activation],
    [BUNDLES.modelApi.output, modelApi],
    [BUNDLES.acp.output, acp],
  ]) {
    if (inputs.has(file)) problems.push(`${output} carries the lazy extension hook runner ${file}`)
  }
  if (!extensionHooks.has(file)) problems.push(`dist/extensionHooks.js no longer carries ${file}`)
}
// The bundles that load the backend from dist/modelApi.js rather than carry it.
const loaders = [
  [BUNDLES.activation.output, activation],
  [BUNDLES.acp.output, acp],
]
for (const name of lazy) {
  const file = `${MODEL_API_DIR}/${name}`
  for (const [output, inputs] of loaders) {
    if (inputs.has(file)) {
      problems.push(`${output} carries ${file}, which loads only with the backend`)
    }
  }
  if (!modelApi.has(file)) {
    problems.push(`${BUNDLES.modelApi.output} no longer carries ${file}`)
  }
}
for (const [output, inputs] of loaders) {
  if (inputs.has(ENTRY)) {
    problems.push(`${output} carries the Model API bundle's entry, ${ENTRY}`)
  }
}

// The plan reader (M79): the panel's Markdown parser, which dist/extension.js
// requires as dist/planMarkdown.js on the first plan action. The activation
// bundle carries neither its module, nor its entry, nor any of the parser's
// packages; the reader's bundle carries the module.
const PLAN_READER = {
  output: 'dist/planMarkdown.js',
  metafile: 'dist/meta/planMarkdown.json',
  entry: 'src/host/planMarkdownEntry.ts',
  module: 'src/core/plans/planMarkdown.ts',
}
const PARSER_PACKAGES = [
  'node_modules/micromark',
  'node_modules/mdast-util-',
  'node_modules/character-entities',
  'node_modules/decode-named-character-reference',
]
const planReader = inputsOf(PLAN_READER)
for (const file of [PLAN_READER.entry, PLAN_READER.module]) {
  if (activation.has(file)) {
    problems.push(
      `${BUNDLES.activation.output} carries ${file}, which loads only on the first plan action`,
    )
  }
}
const parserFiles = activation
  .keys()
  .filter((input) => PARSER_PACKAGES.some((prefix) => input.startsWith(prefix)))
  .toArray()
if (parserFiles.length > 0) {
  problems.push(
    `${BUNDLES.activation.output} carries the plan reader's Markdown parser (${String(parserFiles.length)} files, ${parserFiles[0]} first)`,
  )
}
if (!planReader.has(PLAN_READER.module)) {
  problems.push(`${PLAN_READER.output} no longer carries ${PLAN_READER.module}`)
}

// M125's Set Up Local Judge wizard driver (D107 lane W): the host
// requires it on the first wizard open. The activation bundle carries
// neither its entry nor the setup flows; the driver's bundle carries
// the controller.
const JUDGE_SETUP_DRIVER = {
  output: 'dist/judgeSetupDriver.js',
  metafile: 'dist/meta/judgeSetupDriver.json',
  entry: 'src/host/judgeSetup/judgeSetupDriver.ts',
  module: 'src/core/judge/setup/controller.ts',
}
const judgeSetupDriver = inputsOf(JUDGE_SETUP_DRIVER)
for (const file of [JUDGE_SETUP_DRIVER.entry, JUDGE_SETUP_DRIVER.module]) {
  if (activation.has(file)) {
    problems.push(
      `${BUNDLES.activation.output} carries ${file}, which loads only on the first wizard open`,
    )
  }
}
if (!judgeSetupDriver.has(JUDGE_SETUP_DRIVER.module)) {
  problems.push(`${JUDGE_SETUP_DRIVER.output} no longer carries ${JUDGE_SETUP_DRIVER.module}`)
}

const PAGE_WORKER = { output: 'dist/pageWorker.js', metafile: 'dist/meta/pageWorker.json' }
// What loads only on the page converter's worker, by path prefix.
const CONVERTER_ONLY = [
  'node_modules/parse5/',
  // parse5 8.1's entities 9 nests under it while unicorn 77 holds top-level entities 8.
  'node_modules/parse5/node_modules/entities/',
  'node_modules/html-encoding-sniffer/',
  'node_modules/@exodus/bytes/',
  'src/core/web/htmlToMarkdown.ts',
  'src/core/web/htmlCharset.ts',
  'src/host/web/pageWorker.ts',
]
const pageWorker = inputsOf(PAGE_WORKER)
// M72: the store and legacy reader live in their synchronous factory bundle.
// Only types, the activity port and the neutral turn key stay at activation.
const CHECKPOINT_STORE = {
  output: 'dist/checkpointStore.js',
  metafile: 'dist/meta/checkpointStore.json',
}
const CHECKPOINT_ONLY = [
  'src/host/checkpoints/checkpointStoreEntry.ts',
  'src/host/checkpoints/checkpointStore.ts',
  'src/host/checkpoints/legacyCheckpoints.ts',
  'src/host/checkpoints/checkpointArchives.ts',
  'src/host/checkpoints/checkpointFiles.ts',
  'src/host/checkpoints/checkpointRecords.ts',
  'src/host/checkpoints/checkpointRetention.ts',
  'src/host/checkpoints/recordRefs.ts',
  'src/host/checkpoints/shadowGit.ts',
  'src/core/checkpoints/gitListings.ts',
  // M86: the engine that decides a restore runs only in the store.
  'src/core/checkpoints/restoreChain.ts',
  // M86: the window's recording (its journal and the turns' recorder) is made
  // by the store's bundle at activation; the activation bundle has its types only.
  'src/host/checkpoints/writeJournal.ts',
  'src/host/checkpoints/writeRecorder.ts',
]
const checkpointStore = inputsOf(CHECKPOINT_STORE)
const HARDWARE_GUARD = { output: 'dist/hardwareGuard.js', metafile: 'dist/meta/hardwareGuard.json' }
const hardwareGuard = inputsOf(HARDWARE_GUARD)
const HARDWARE_SHELL = { output: 'dist/hardwareShell.js', metafile: 'dist/meta/hardwareShell.json' }
const hardwareShell = inputsOf(HARDWARE_SHELL)
const HOST_HARDWARE_TEXT = [
  'approvalHardwareNote',
  'hardwareShellNote',
  'hardwareProgramWarning',
  'hardwareConnectWarning',
  'hardwareActuateWarning',
  'hardwareRefused',
  'hardwareUnattended',
  'hardwareExpired',
  'hardwareBypassNotice',
]
const browserFiles = readdirSync('src/webview', { recursive: true })
for (const name of browserFiles) {
  const file = `src/webview/${name}`
  if (!/\.[cm]?[jt]sx?$/.test(file)) continue
  const source = readFileSync(file, 'utf8')
  if (HOST_HARDWARE_TEXT.some((key) => source.includes(key)))
    problems.push(`${file} reads host-only hardware text omitted from browser fallback`)
}
for (const file of [
  'src/core/maker/guardEntry.ts',
  'src/core/maker/ports.ts',
  'src/core/maker/sessionGuard.ts',
  'src/core/maker/guardSecrets.ts',
  'src/core/maker/guard/actionClass.ts',
  'src/core/agent/approvalHardware.ts',
  'src/core/agent/approvalRules.ts',
  'src/core/agent/approvalSecrets.ts',
]) {
  if (!hardwareGuard.has(file)) problems.push(`${HARDWARE_GUARD.output} no longer carries ${file}`)
  for (const [output, inputs] of [...loaders, [BUNDLES.modelApi.output, modelApi]]) {
    if (inputs.has(file))
      problems.push(
        `${output} carries ${file}, which loads only on the first hardware classification`,
      )
  }
}
for (const file of [
  'src/core/maker/shellEntry.ts',
  'src/core/maker/guard/shellParse.ts',
  'src/core/maker/guard/shellPolicy.ts',
  'src/core/maker/guard/hardwareCommands.ts',
  'src/core/maker/guard/httpCommands.ts',
]) {
  if (!hardwareShell.has(file)) problems.push(`${HARDWARE_SHELL.output} no longer carries ${file}`)
  for (const [output, inputs] of [
    ...loaders,
    [BUNDLES.modelApi.output, modelApi],
    [HARDWARE_GUARD.output, hardwareGuard],
  ])
    if (inputs.has(file)) problems.push(`${output} eagerly carries first-use shell module ${file}`)
}
// FIXM103DIET: the shell reads hasHardwareEvidence only; the shared constants
// reach it through hardwareContext's detection code and must stay out.
for (const file of ['src/shared/constants.ts', 'src/shared/browserCheckConstants.ts'])
  if (hardwareShell.has(file)) problems.push(`${HARDWARE_SHELL.output} carries unused ${file}`)
const REVIEW = { output: 'dist/review.js', metafile: 'dist/meta/review.json' }
// The English fallback is shared; installed-language state stays in each bundle.
const UI_TEXT = { output: 'dist/uiText.js', metafile: 'dist/meta/uiText.json' }
const ENGLISH_TABLE = 'src/shared/l10n/en.ts'
const AGENT_IMPORT = { output: 'dist/agentImport.js', metafile: 'dist/meta/agentImport.json' }
const CONVERSATION_GIT = {
  output: 'dist/conversationGit.js',
  metafile: 'dist/meta/conversationGit.json',
}
const MODEL_API_SESSIONS = {
  output: 'dist/modelApiSessions.js',
  metafile: 'dist/meta/modelApiSessions.json',
}
const RULES_FILE = { output: 'dist/rulesFile.js', metafile: 'dist/meta/rulesFile.json' }
const NATIVE_GIT = { output: 'dist/nativeGit.js', metafile: 'dist/meta/nativeGit.json' }
const BUNDLED_SKILLS = {
  output: 'dist/bundledSkills.js',
  metafile: 'dist/meta/bundledSkills.json',
}
// Split out of activation on 2026-10-03 (D6): each loads on its first use.
// The Model API backend keeps its own copy of code intelligence.

const uiText = inputsOf(UI_TEXT)
if (!uiText.has(ENGLISH_TABLE)) {
  problems.push(`${UI_TEXT.output} no longer carries ${ENGLISH_TABLE}`)
}
// ACTDIET: only the shared fallback may reference a generated English region.
for (const region of UI_TEXT_REGIONS) {
  const bundle = {
    output: region.output,
    metafile: `dist/meta/${path.basename(region.output, '.js')}.json`,
  }
  if (!inputsOf(bundle).has(ENGLISH_TABLE)) {
    problems.push(`${region.output} no longer carries its English region`)
  }
  const imported = `./${path.basename(region.output)}`
  const coreMeta = JSON.parse(readFileSync(UI_TEXT.metafile, 'utf8'))
  if (
    coreMeta.outputs[UI_TEXT.output].imports.every(
      (entry) => !(entry.path === imported && entry.external),
    )
  ) {
    problems.push(`${UI_TEXT.output} no longer references ${region.output}`)
  }
  for (const { output, metafile } of shippedBundles()) {
    if (output === UI_TEXT.output || output.startsWith('dist/webview/')) continue
    const meta = JSON.parse(readFileSync(metafile, 'utf8'))
    if (meta.outputs[output].imports.some((entry) => entry.path === imported)) {
      problems.push(
        `${output} directly imports ${region.output}, which only the shared fallback reads`,
      )
    }
  }
}

// M81: the browser check's pipe, run, proxy, canaries and processes live in
// their own bundle, required on the first check; activation keeps the
// loader, the tool and the lifetime both bundles' callers share.
const BROWSER_CHECK = { output: 'dist/browserCheck.js', metafile: 'dist/meta/browserCheck.json' }
const BROWSER_ONLY = [
  'src/host/browser/browserCheckEntry.ts',
  'src/host/browser/browserProcess.ts',
  'src/core/browser/browserRun.ts',
  'src/core/browser/pageCheck.ts',
  'src/core/browser/canaries.ts',
  'src/core/browser/checkProxy.ts',
  'src/core/browser/browserLaunch.ts',
  'src/core/browser/requestLog.ts',
  'src/core/browser/cdpPipe.ts',
]
// M81 A1: the runtime's acquisition, loaded only when a runtime is prepared
// or verified; no other bundle carries any of it.
const BROWSER_RUNTIME = {
  output: 'dist/browserRuntime.js',
  metafile: 'dist/meta/browserRuntime.json',
}
const RUNTIME_ONLY = [
  'src/host/browser/browserRuntimeEntry.ts',
  'src/host/browser/runtime/browserRuntime.json',
  'src/host/browser/runtime/runtimeStore.ts',
  'src/host/browser/runtime/zipExtract.ts',
  'src/core/browser/runtime/runtimeManifest.ts',
]
const browserCheck = inputsOf(BROWSER_CHECK)
const browserRuntime = inputsOf(BROWSER_RUNTIME)
for (const file of BROWSER_ONLY) {
  for (const [output, inputs] of [
    ...loaders,
    [BUNDLES.modelApi.output, modelApi],
    [BROWSER_RUNTIME.output, browserRuntime],
  ]) {
    if (inputs.has(file)) {
      problems.push(`${output} carries ${file}, which belongs to the browser check bundle`)
    }
  }
  if (!browserCheck.has(file)) {
    problems.push(`${BROWSER_CHECK.output} no longer carries ${file}`)
  }
}
for (const file of RUNTIME_ONLY) {
  for (const [output, inputs] of [
    ...loaders,
    [BUNDLES.modelApi.output, modelApi],
    [BROWSER_CHECK.output, browserCheck],
    [CHECKPOINT_STORE.output, inputsOf(CHECKPOINT_STORE)],
  ]) {
    if (inputs.has(file)) {
      problems.push(`${output} carries ${file}, which belongs to the browser runtime bundle`)
    }
  }
  if (!browserRuntime.has(file)) {
    problems.push(`${BROWSER_RUNTIME.output} no longer carries ${file}`)
  }
}
// M81 A1: the browser check and its runtime store return a closed failure
// union and show no text of their own, so neither loads the English table;
// neither may carry a copy of it either.
for (const [output, inputs] of [
  [BROWSER_RUNTIME.output, browserRuntime],
  [BROWSER_CHECK.output, browserCheck],
]) {
  if (inputs.has(ENGLISH_TABLE)) {
    problems.push(`${output} duplicates ${ENGLISH_TABLE}`)
  }
}
for (const bundle of [
  BUNDLES.activation,
  BUNDLES.modelApi,
  BUNDLES.acp,
  CHECKPOINT_STORE,
  HARDWARE_GUARD,
  HARDWARE_SHELL,
  PROMPTS,
  SHARING_RUNTIME,
  CONNECTOR,
  CONNECTOR_REMOTE,
  REVIEW,
  JUDGE,
  ...JUDGE_CHILDREN,
  ...DEFERRED,
  AGENT_IMPORT,
  CONVERSATION_GIT,
  BUNDLED_SKILLS,
  ...ON_FIRST_USE,
]) {
  const inputs = inputsOf(bundle)
  if (inputs.has(ENGLISH_TABLE)) {
    problems.push(`${bundle.output} duplicates ${ENGLISH_TABLE}`)
  }
  const { outputs } = JSON.parse(readFileSync(bundle.metafile, 'utf8'))
  if (
    bundle.uiText !== false &&
    bundle.output !== 'dist/structuredSchema.js' &&
    outputs[bundle.output].imports.every((entry) => entry.path !== './uiText.js' || !entry.external)
  ) {
    problems.push(`${bundle.output} no longer loads the shared English table`)
  }
}
for (const file of CHECKPOINT_ONLY) {
  for (const [output, inputs] of [...loaders, [BUNDLES.modelApi.output, modelApi]]) {
    if (inputs.has(file)) {
      problems.push(`${output} carries ${file}, which belongs to the checkpoint store bundle`)
    }
  }
  if (!checkpointStore.has(file)) {
    problems.push(`${CHECKPOINT_STORE.output} no longer carries ${file}`)
  }
}
// M70: git's material, the review turn's text, the Plan-mode hold and edit
// review live in a bundle the activation bundle requires on first use. Only
// types and the loader (reviewBundle.ts) stay at activation.
const REVIEW_ONLY = [
  'src/host/review/reviewEntry.ts',
  'src/host/review/reviewCollector.ts',
  'src/core/review/reviewMaterial.ts',
  'src/core/review/reviewPrompt.ts',
  'src/core/review/planModeHold.ts',
  'src/host/editor/editReview.ts',
]
const review = inputsOf(REVIEW)
for (const file of REVIEW_ONLY) {
  for (const [output, inputs] of [...loaders, [BUNDLES.modelApi.output, modelApi]]) {
    if (inputs.has(file)) {
      problems.push(`${output} carries ${file}, which belongs to the review bundle`)
    }
  }
  if (!review.has(file)) {
    problems.push(`${REVIEW.output} no longer carries ${file}`)
  }
}
// M109 lane W: the vault's window (the panel host and the native editor)
// loads on the first vault command. Only types and the loader
// (vaultPanelBundle.ts) stay at activation.
const VAULT = { output: 'dist/vault.js', metafile: 'dist/meta/vault.json' }
const VAULT_ONLY = ['src/host/vscode/vault/vaultPanelEntry.ts', 'src/host/vault/vaultPanelHost.ts']
// RVAPP-CM1091D5 BYTES: the vault's explicit-action code (the native editor,
// the write-only crypto, the action dialogs) loads on the first action that
// needs it as dist/vaultActions.js. The fault class moved to its own small
// module so ambient discovery no longer pulls the migration record schema.
const VAULT_ACTIONS = { output: 'dist/vaultActions.js', metafile: 'dist/meta/vaultActions.json' }
const VAULT_ACTIONS_ONLY = [
  'src/host/vault/vaultActionsEntry.ts',
  'src/host/vscode/vault/vaultActionDialogs.ts',
  'src/host/vault/vaultNativeEditor.ts',
  'src/core/vault/crypto.ts',
]
const vault = inputsOf(VAULT)
for (const file of VAULT_ONLY) {
  for (const [output, inputs] of [...loaders, [BUNDLES.modelApi.output, modelApi]]) {
    if (inputs.has(file)) {
      problems.push(`${output} carries ${file}, which belongs to the vault bundle`)
    }
  }
  if (!vault.has(file)) {
    problems.push(`${VAULT.output} no longer carries ${file}`)
  }
}
// C-M109-1b: portable broker composition and POSIX native adapters load in their child only.
const VAULT_BROKER = { output: 'dist/vaultBroker.js', metafile: 'dist/meta/vaultBroker.json' }
const vaultBroker = inputsOf(VAULT_BROKER)
for (const file of [
  'src/runtime/vault/vaultBrokerEntry.ts',
  'src/runtime/vault/brokerProcess.ts',
  'src/runtime/vault/posixNative.ts',
  'src/runtime/vault/slots/osStoreVaultSlot.ts',
  'src/runtime/vault/slots/linuxVaultSlots.ts',
  'src/runtime/vault/slots/macVaultSlots.ts',
  'src/runtime/vault/slots/windowsVaultSlots.ts',
]) {
  if (!vaultBroker.has(file)) problems.push(`${VAULT_BROKER.output} no longer carries ${file}`)
  for (const [output, inputs] of [...loaders, [BUNDLES.modelApi.output, modelApi]])
    if (inputs.has(file))
      problems.push(`${output} carries ${file}, which belongs to the broker child`)
}
const VAULT_BINDINGS = {
  output: 'dist/vaultBrokerBindings.js',
  metafile: 'dist/meta/vaultBrokerBindings.json',
}
const vaultBindings = inputsOf(VAULT_BINDINGS)
if (!vaultBindings.has('src/runtime/vault/brokerBindings.ts'))
  problems.push(`${VAULT_BINDINGS.output} no longer carries the installed binding factory`)
for (const [output, inputs] of [...loaders, [BUNDLES.modelApi.output, modelApi]])
  if (inputs.has('src/runtime/vault/brokerBindings.ts'))
    problems.push(`${output} carries the child-only vault binding factory`)
const VAULT_STORE = { output: 'dist/vaultStore.js', metafile: 'dist/meta/vaultStore.json' }
const vaultStore = inputsOf(VAULT_STORE)
for (const file of ['src/core/vault/store.ts', 'src/core/vault/crypto.ts']) {
  if (!vaultStore.has(file)) problems.push(`${VAULT_STORE.output} no longer carries ${file}`)
  for (const [output, inputs] of [
    [VAULT.output, vault],
    [VAULT_BROKER.output, vaultBroker],
    [VAULT_BINDINGS.output, vaultBindings],
  ])
    if (inputs.has(file))
      problems.push(`${output} duplicates the shared vault store/error identity`)
}
const VAULT_POSIX = { output: 'dist/vaultPosix.js', metafile: 'dist/meta/vaultPosix.json' }
const vaultPosix = inputsOf(VAULT_POSIX)
if (!vaultPosix.has('src/runtime/vault/posixClientPlatform.ts'))
  problems.push(`${VAULT_POSIX.output} no longer carries POSIX discovery and launch`)
for (const [output, inputs] of [...loaders, [VAULT.output, vault]])
  if (inputs.has('src/runtime/vault/posixClientPlatform.ts'))
    problems.push(`${output} duplicates the first-use POSIX vault platform`)
const VAULT_WINDOWS = { output: 'dist/vaultWindows.js', metafile: 'dist/meta/vaultWindows.json' }
const vaultWindows = inputsOf(VAULT_WINDOWS)
if (!vaultWindows.has('src/runtime/vault/windowsClientPlatform.ts'))
  problems.push(`${VAULT_WINDOWS.output} no longer carries Windows discovery and launch`)
for (const [output, inputs] of [...loaders, [VAULT.output, vault]])
  if (inputs.has('src/runtime/vault/windowsClientPlatform.ts'))
    problems.push(`${output} duplicates the first-use Windows vault platform`)
// RVAPP-CM1091D5 BYTES: the vault's explicit-action code loads on the first
// action that needs it, never with the panel, the activation or the agents.
const vaultActions = inputsOf(VAULT_ACTIONS)
for (const file of VAULT_ACTIONS_ONLY) {
  for (const [output, inputs] of [
    ...loaders,
    [BUNDLES.modelApi.output, modelApi],
    [VAULT.output, vault],
  ]) {
    if (inputs.has(file)) {
      problems.push(`${output} carries ${file}, which loads only on first action`)
    }
  }
  if (!vaultActions.has(file)) {
    problems.push(`${VAULT_ACTIONS.output} no longer carries ${file}`)
  }
}
// The migration record schema stays broker-side: the opening bundle names
// only the fault class from its own small module.
if (vault.has('src/core/vault/migrate/ports.ts')) {
  problems.push(
    `${VAULT.output} carries src/core/vault/migrate/ports.ts, which loads only broker-side`,
  )
}
// RVMEDIAV 8 (M105): the window's attached-media registry, the attach port's
// open hook and D85.7's contributor consent load with dist/mediaHost.js on
// the first attach. Activation keeps only the registry's delegating holder
// and the loader: never the entry, the registry's class (its duplicate-token
// refusal is the marker) or the consent's question (its one reader).
const MEDIA_HOST = { output: 'dist/mediaHost.js', metafile: 'dist/meta/mediaHost.json' }
const mediaHost = inputsOf(MEDIA_HOST)
if (activation.has('src/host/vscode/media/mediaHostEntry.ts'))
  problems.push(`${BUNDLES.activation.output} carries src/host/vscode/media/mediaHostEntry.ts`)
for (const file of ['src/core/media/attachedMedia.ts', 'src/core/media/contributorConsent.ts'])
  if (!mediaHost.has(file)) problems.push(`${MEDIA_HOST.output} no longer carries ${file}`)
const activationText = readFileSync(BUNDLES.activation.output, 'utf8')
if (activationText.includes('Duplicate media path token'))
  problems.push(`${BUNDLES.activation.output} carries the attached-media registry`)
if (/\.contributorQuestion\b/u.test(activationText))
  problems.push(`${BUNDLES.activation.output} carries the contributor consent`)
// The key-store migration's own chunk (D89.14 lane M, dist/vaultMigration.js)
// loads on the first unlock edge, never with the panel or at activation:
// the engine, its codecs and the first-party reader travel here.
const VAULT_MIGRATION = {
  output: 'dist/vaultMigration.js',
  metafile: 'dist/meta/vaultMigration.json',
}
const VAULT_MIGRATION_ONLY = [
  'src/host/vault/vaultMigrationEntry.ts',
  'src/host/vault/migrateCredentials.ts',
  'src/core/vault/migrate/migrate.ts',
  'src/core/vault/broker/firstParty.ts',
]
const vaultMigration = inputsOf(VAULT_MIGRATION)
for (const file of VAULT_MIGRATION_ONLY) {
  for (const [output, inputs] of [
    ...loaders,
    [BUNDLES.modelApi.output, modelApi],
    [VAULT.output, vault],
    [VAULT_ACTIONS.output, vaultActions],
  ]) {
    if (inputs.has(file)) {
      problems.push(`${output} carries ${file}, which loads only on the first unlock edge`)
    }
  }
  if (!vaultMigration.has(file)) {
    problems.push(`${VAULT_MIGRATION.output} no longer carries ${file}`)
  }
}
// M83: the import from other agents loads on the first import.
const IMPORT_ONLY = [
  'src/host/agentImportEntry.ts',
  'src/host/vscode/agentImportHost.ts',
  'src/host/commands/agentImportCommands.ts',
  'src/host/importIo.ts',
  'src/core/import/agentImport.ts',
  'src/core/import/importConvert.ts',
  'node_modules/smol-toml/',
]
const agentImport = inputsOf(AGENT_IMPORT)
function hasPrefix(inputs, prefix) {
  for (const input of inputs.keys()) {
    if (input.startsWith(prefix)) {
      return true
    }
  }
  return false
}
for (const prefix of CONVERTER_ONLY) {
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi]) {
    if (hasPrefix(inputsOf(bundle), prefix)) {
      problems.push(
        `${bundle.output} carries ${prefix}, which loads only on the page converter's worker`,
      )
    }
  }
  if (!hasPrefix(pageWorker, prefix)) {
    problems.push(`${PAGE_WORKER.output} no longer carries ${prefix}`)
  }
}

for (const prefix of IMPORT_ONLY) {
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
    if (hasPrefix(inputsOf(bundle), prefix)) {
      problems.push(`${bundle.output} carries ${prefix}, which loads only with the import`)
    }
  }
  if (!hasPrefix(agentImport, prefix)) {
    problems.push(`${AGENT_IMPORT.output} no longer carries ${prefix}`)
  }
}

// M71: the conversations' Git adapter and the window's git and pull request
// features (VS Code's git extension adapter, the GitHub client and sign-in,
// the pull request links, the checkout and its untrusted git lane, the
// prompts) load with the first conversation or pull request command.
// Activation keeps the hold, the worktree records and the checked loader.
const GIT_ONLY = [
  'src/host/git/conversationGit.ts',
  'src/host/git/conversationGitEntry.ts',
  'src/host/vscode/git/gitWindow.ts',
  'src/host/vscode/git/gitExtension.ts',
  'src/host/vscode/git/githubSession.ts',
  'src/host/git/nativeGitBundle.ts',
  'src/host/git/nativeRepository.ts',
  'src/core/git/githubSignIn.ts',
  'src/host/git/heldCheckout.ts',
  'src/host/git/pullRequestCheckout.ts',
  'src/host/git/pullRequestLinks.ts',
  'src/host/git/untrustedGit.ts',
  'src/core/git/github.ts',
  'src/core/git/githubRemote.ts',
  'src/core/git/gitText.ts',
  'src/core/git/heldTree.ts',
  'src/core/git/pullRequestRef.ts',
  'src/core/git/pushPlan.ts',
]
const conversationGit = inputsOf(CONVERSATION_GIT)
for (const file of GIT_ONLY) {
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
    if (inputsOf(bundle).has(file)) {
      problems.push(
        `${bundle.output} carries ${file}, which belongs to the conversation Git bundle`,
      )
    }
  }
  if (!conversationGit.has(file)) {
    problems.push(`${CONVERSATION_GIT.output} no longer carries ${file}`)
  }
}

// ACTBUD017: the Model API backend's session store loads when its host is
// first built; activation keeps the checked loader and the store's types.
const MODEL_API_SESSIONS_ONLY = [
  'src/host/backend/fileSessionStore.ts',
  'src/host/backend/fileSessionStoreEntry.ts',
  // PR226W1: the uploaded-files binding ships beside the store (ACTBUD017);
  // activation builds the conversation port through the sessions loader.
  'src/host/backend/uploadedFilesBinding.ts',
  'src/core/media/uploadedFiles.ts',
]
const modelApiSessions = inputsOf(MODEL_API_SESSIONS)
for (const file of MODEL_API_SESSIONS_ONLY) {
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi]) {
    if (inputsOf(bundle).has(file)) {
      problems.push(`${bundle.output} carries ${file}, which loads only with the Model API host`)
    }
  }
  if (!modelApiSessions.has(file)) {
    problems.push(`${MODEL_API_SESSIONS.output} no longer carries ${file}`)
  }
}

// M123: the native Git route (the runtime adapter, its service and lease, the
// runtime's pull requests) loads only in a host without `vscode.git`; the
// conversation Git bundle keeps its checked loader and the route's types.
const NATIVE_GIT_ONLY = [
  'src/runtime/panel/git/nativeGitEntry.ts',
  'src/runtime/panel/git/panelGit.ts',
  'src/runtime/panel/git/adapter.ts',
  'src/runtime/panel/git/service.ts',
  'src/runtime/panel/git/transaction.ts',
  'src/runtime/panel/git/confinedFiles.ts',
  'src/runtime/panel/pullRequests/pullRequests.ts',
]
const nativeGit = inputsOf(NATIVE_GIT)
for (const file of NATIVE_GIT_ONLY) {
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp, CONVERSATION_GIT]) {
    if (inputsOf(bundle).has(file)) {
      problems.push(`${bundle.output} carries ${file}, which loads only with the native Git route`)
    }
  }
  if (!nativeGit.has(file)) {
    problems.push(`${NATIVE_GIT.output} no longer carries ${file}`)
  }
}

// ACTROOM: the Create AGENTS.md command loads when that command runs;
// activation keeps the checked loader and the command's types.
const RULES_FILE_ONLY = [
  'src/host/commands/createRulesFile.ts',
  'src/host/commands/rulesFileEntry.ts',
  'src/core/context/rulesTemplate.ts',
]
// The guarded process-start layer ships beside activation (PLAN.md D24);
// every Node bundle requires it instead of carrying it.
const EXEC_GUARD_ONLY = ['src/core/execGuardEntry.ts', 'src/core/execGuard.ts']
const execGuard = inputsOf(EXEC_GUARD_BUNDLE)
for (const file of EXEC_GUARD_ONLY) {
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
    if (inputsOf(bundle).has(file)) {
      problems.push(`${bundle.output} carries ${file}, which loads only with the guarded layer`)
    }
  }
  if (!execGuard.has(file)) {
    problems.push(`${EXEC_GUARD_BUNDLE.output} no longer carries ${file}`)
  }
}
const rulesFile = inputsOf(RULES_FILE)
for (const file of RULES_FILE_ONLY) {
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
    if (inputsOf(bundle).has(file)) {
      problems.push(
        `${bundle.output} carries ${file}, which loads only with the rules-file command`,
      )
    }
  }
  if (!rulesFile.has(file)) {
    problems.push(`${RULES_FILE.output} no longer carries ${file}`)
  }
}

// M89: the bundled skills installer loads on its first install, removal or
// offer, and its two commands load with it; the activation bundle has its
// loader, its offer and its types only.
const BUNDLED_SKILLS_ONLY = [
  'src/host/skills/bundledSkillsEntry.ts',
  'src/core/skills/bundledSkillsInstall.ts',
  'src/host/skills/bundledSkillsCommands.ts',
  'src/core/context/baseAgentToolset.ts',
]
const bundledSkills = inputsOf(BUNDLED_SKILLS)
for (const file of BUNDLED_SKILLS_ONLY) {
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
    if (inputsOf(bundle).has(file)) {
      problems.push(`${bundle.output} carries ${file}, which loads only with the installer`)
    }
  }
  if (!bundledSkills.has(file)) {
    problems.push(`${BUNDLED_SKILLS.output} no longer carries ${file}`)
  }
}

// M97 lane R: the headless `legal` command lives in the ACP agent's runtime
// and must never reach activation. The scanner itself (lane S,
// src/core/legal/**) loads lazily as dist/legalScan.js; while it is absent
// the second half passes vacuously, and it starts guarding the day it lands.
const LEGAL_RUNTIME_ONLY = [
  'src/runtime/legal/legalArgs.ts',
  'src/runtime/legal/legalRegistry.ts',
  'src/runtime/legal/legalScanner.ts',
  'src/runtime/legal/runLegal.ts',
]
for (const file of LEGAL_RUNTIME_ONLY) {
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi]) {
    if (inputsOf(bundle).has(file)) {
      problems.push(`${bundle.output} carries ${file}, which belongs to the headless command`)
    }
  }
  if (!inputsOf(BUNDLES.acp).has(file)) {
    problems.push(`${BUNDLES.acp.output} no longer carries ${file}`)
  }
}
const legalScannerFiles = existsSync('src/core/legal')
  ? readdirSync('src/core/legal', { recursive: true })
      .map((name) => `src/core/legal/${String(name).split(path.sep).join('/')}`)
      .filter((name) => name.endsWith('.ts'))
  : []
const legalScanInputs = inputsOf(
  ON_FIRST_USE.find((bundle) => bundle.output === 'dist/legalScan.js'),
)
// The header-fix planner loads with dist/legalFix.js instead (guarded by its
// own DEFERRED descriptor); it must be absent here, not present.
const legalFixInputs = inputsOf(DEFERRED.find((bundle) => bundle.output === 'dist/legalFix.js'))
for (const file of legalScannerFiles) {
  // finding.ts exports only an erased type; the barrel can also be erased.
  if (
    !legalScanInputs.has(file) &&
    !legalFixInputs.has(file) &&
    !['index.ts', 'finding.ts'].includes(path.basename(file))
  )
    problems.push(`dist/legalScan.js no longer carries ${file}`)
  for (const bundle of [BUNDLES.activation, BUNDLES.modelApi, BUNDLES.acp]) {
    if (inputsOf(bundle).has(file)) {
      problems.push(`${bundle.output} carries ${file}, which loads only with the legal scan`)
    }
  }
}

// Keep Tab's full source inventory guarded when adding an engine module.
const tabFiles = ON_FIRST_USE.find((bundle) => bundle.output === 'dist/tab.js').files
for (const file of readdirSync('src/core/tab')) {
  if (file.endsWith('.ts') && !tabFiles.includes(`src/core/tab/${file}`))
    problems.push(`src/core/tab/${file} is absent from the deferred Tab inventory`)
}
problems.push(...checkDeferredBundles(inputsOf, metafileOf))

// ACTDIET: ACP shares the journal before session initialization or report reading.
const acpMeta = JSON.parse(readFileSync(BUNDLES.acp.metafile, 'utf8'))
if (
  acpMeta.outputs[BUNDLES.acp.output].imports.every(
    (entry) => !(entry.path === './recorder.js' && entry.external),
  )
) {
  problems.push(`${BUNDLES.acp.output} no longer loads the shared recorder`)
}

// M96 U2: a single-model chat fetches only the static ESM closure. Team
// renderers must occur exclusively beyond dynamic-import edges.
const webview = JSON.parse(readFileSync('dist/meta/webview.json', 'utf8'))
const initialWebview = new Set()
function visitTeamWebview(output) {
  if (initialWebview.has(output)) return
  initialWebview.add(output)
  const imports = webview.outputs[output].imports
  for (const entry of imports) {
    if (!entry.external && entry.kind === 'import-statement') visitTeamWebview(entry.path)
  }
}
visitTeamWebview('dist/webview/main.js')
const TEAM_UI_ONLY = ['src/webview/components/TeamTree.tsx', 'src/webview/components/TeamCards.tsx']
for (const file of TEAM_UI_ONLY) {
  const carrying = Object.entries(webview.outputs).filter(
    ([, output]) => (output.inputs[file]?.bytesInOutput ?? 0) > 0,
  )
  if (carrying.length === 0) problems.push(`webview no longer carries ${file}`)
  for (const [output] of carrying) {
    if (initialWebview.has(output))
      problems.push(`${output} carries ${file} in the initial webview graph`)
  }
}

// STARTUP017: exact money arithmetic loads with the lazy money chunk, never
// with chat startup. A startup importer reintroduces usd.ts through paid.ts,
// tokenRatePrice.ts, exactUsd.ts or insights.ts alike, so every one is
// guarded, not only usd.ts itself.
const MONEY_STARTUP_NEVER = [
  'src/shared/usd.ts',
  'src/shared/l10n/exactUsd.ts',
  'src/shared/tokenRatePrice.ts',
  'src/core/usage/insights.ts',
  'src/shared/paid.ts',
]
for (const file of MONEY_STARTUP_NEVER) {
  const carrying = Object.entries(webview.outputs).filter(([, output]) =>
    Object.keys(output.inputs ?? {}).some((input) => input.replaceAll('\\', '/') === file),
  )
  if (carrying.length === 0) problems.push(`webview no longer carries ${file}`)
  for (const [output] of carrying) {
    if (initialWebview.has(output))
      problems.push(`${output} carries exact-money ${file} in the initial webview graph`)
  }
}

// What's New's page script (M99) is a few lines that pass clicks back: it
// carries no package, not the display table and not constants.ts (which
// re-exports that table), only the script and its markup contract.
const WHATS_NEW_PAGE = {
  output: 'dist/webview/whatsNew.js',
  metafile: 'dist/meta/whatsNewPage.json',
  script: 'src/webview/whatsNew/whatsNewPage.ts',
  never: ['node_modules/', 'src/shared/l10n/', 'src/shared/constants.ts'],
}
const whatsNewPage = inputsOf(WHATS_NEW_PAGE)
for (const prefix of WHATS_NEW_PAGE.never) {
  if (hasPrefix(whatsNewPage, prefix)) {
    problems.push(
      `${WHATS_NEW_PAGE.output} carries ${prefix}, which What’s New’s page script never needs`,
    )
  }
}
if (!whatsNewPage.has(WHATS_NEW_PAGE.script)) {
  problems.push(`${WHATS_NEW_PAGE.output} no longer carries ${WHATS_NEW_PAGE.script}`)
}

const providers = inputsOf(BUNDLES.providers)
for (const name of onDisk) {
  if (name.startsWith('codecs/') && !providers.has(`${MODEL_API_DIR}/${name}`)) {
    problems.push(`${BUNDLES.providers.output} no longer carries ${MODEL_API_DIR}/${name}`)
  }
}

// M95: codecs belong exclusively to the separate providers bundle. Check
// every emitted JS output, including future bundles and new codec files.
for (const directory of ['dist/meta', 'dist/meta-acp']) {
  for (const name of readdirSync(directory)) {
    if (!name.endsWith('.json')) continue
    const { outputs } = JSON.parse(readFileSync(path.join(directory, name), 'utf8'))
    for (const [output, bundle] of Object.entries(outputs)) {
      if (output === BUNDLES.providers.output || !output.endsWith('.js')) continue
      for (const input of Object.keys(bundle.inputs)) {
        if (
          input.startsWith(`${MODEL_API_DIR}/codecs/`) ||
          (input.startsWith('src/core/providers/') &&
            !(
              output === 'dist/providerPolicy.js' &&
              ['credentialRecord.ts', 'endpointPolicy.ts'].some(
                (file) => input === `src/core/providers/${file}`,
              )
            ) &&
            // RLM95B (2026-10-22): the editor-chat provider validates the
            // editor's model ref with the shared parse, like providerPolicy.
            // The ref must not fork validation, and the bundle must not wait
            // on the providers bundle: the tiny module rides along.
            !(output === 'dist/editorChat.js' && input === 'src/core/providers/modelRef.ts') &&
            // RLF-M95B2 (2026-10-23): the provider's pure conversion moved
            // beside the ref parse so unit tests drive the real code. It
            // rides only in the editor-chat bundle, like the parse.
            !(output === 'dist/editorChat.js' && input === 'src/core/providers/editorChat.ts') &&
            !(output === BUNDLES.subscriptions.output && SUBSCRIPTION_ONLY.includes(input)) &&
            !(
              output === 'dist/subscriptionCommands.js' &&
              SUBSCRIPTION_COMMANDS_ONLY.includes(input)
            ) &&
            !(
              input === 'src/core/providers/configured.ts' && output === BUNDLES.configured.output
            ) &&
            // RLF-GEMPRIVACY (2026-11-02): the Gemini reroute table and
            // its pure apply function have one runtime importer,
            // configured.ts, so they ride where it rides; the scan
            // path they serve lives in this bundle.
            !(
              output === BUNDLES.configured.output &&
              ['geminiReroutes.ts', 'geminiReroutes.json'].some(
                (file) => input === `src/core/providers/${file}`,
              )
            ) &&
            // D89.14 lane M / RLF-M109: the migration codecs parse the
            // installed provider records, so both migration chunks (the
            // window's and the runtime's) carry their schemas beside the
            // engine; the runtime chunk also reads the person's
            // providers file through its real reader to list what
            // migrates, and that reader carries the capability record.
            !(
              (output === 'dist/vaultRuntimeMigration.js' || output === VAULT_MIGRATION.output) &&
              (input === 'src/core/providers/subscriptions/chatgptRecord.ts' ||
                ['modelRef.ts', 'accountCredentialRecord.ts'].some(
                  (file) => input === `src/core/providers/${file}`,
                ))
            ) &&
            !(
              output === 'dist/vaultRuntimeMigration.js' &&
              ['providersFile.ts', 'capabilityRecord.ts'].some(
                (file) => input === `src/core/providers/${file}`,
              )
            ) &&
            !(input === 'src/core/providers/priceCard.ts' && output === 'dist/usageService.js') &&
            // C-M113-2: the session and usage inputs read M102's journal
            // through its store, whose static record import carries the card.
            // Reporting never prices; the bytes ride the journal machinery.
            !(input === 'src/core/providers/priceCard.ts' && output === 'dist/reportInputs.js') &&
            // RLUSAGE: the usage export encoders read the same journal
            // store schemas; the export never prices either.
            !(input === 'src/core/providers/priceCard.ts' && output === 'dist/usageExport.js') &&
            !(
              input === 'src/core/providers/keyInspection.ts' &&
              (output === 'dist/modelsPanel.js' || output === 'dist/runtimeAccounts.js')
            ) &&
            !(
              output === 'dist/runtimeAccounts.js' &&
              ['accounts.ts', 'accountPolicy.ts', 'accountCredentialRecord.ts'].some(
                (file) => input === `src/core/providers/${file}`,
              )
            ))
        ) {
          problems.push(`${output} carries ${input}, which loads only in dist/providers.js`)
        }
      }
    }
  }
}

// Model text (PLAN.md D6, 2026-10-03). One object is carried whole by every
// bundle that reads any key of it: esbuild does not tree-shake by key. So
// text that only lazily loaded bundles read is a block of its own in
// src/shared/constants.ts, and esbuild keeps property names, so a block's
// sentinel key in a bundle's output means that bundle carries the block.
// Each sentinel must also still be in the bundles that read the block, so a
// renamed key cannot quietly turn the check off. A block's readers are
// declared; every other shipped bundle, lazily loaded ones included, must
// not carry it (the review of the diet, P2-2: a lazy bundle that read one key
// of another lazy bundle's block would carry the whole block).
/** Every JavaScript bundle the production build ships, from its metafiles. */
function shippedBundles() {
  return ['dist/meta', 'dist/meta-acp'].flatMap((dir) =>
    readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .flatMap((name) => {
        const metafile = `${dir}/${name}`
        const { outputs } = JSON.parse(readFileSync(metafile, 'utf8'))
        return Object.keys(outputs)
          .filter(
            (output) =>
              output.endsWith('.js') &&
              (!output.startsWith('dist/webview/') ||
                [
                  'dist/webview/main.js',
                  'dist/webview/models.js',
                  'dist/webview/usage.js',
                  'dist/webview/whatsNew.js',
                ].includes(output)),
          )
          .map((output) => ({ output, metafile }))
      }),
  )
}
const SHIPPED = shippedBundles()
const resourceProblems = checkResourceBundles(inputsOf, SHIPPED)
problems.push(...resourceProblems)
// Refuse an invalid boundary before the expensive source-reader scans. All
// successful runs still execute every check below, with the same thresholds.
if (resourceProblems.length > 0) await reportProblemsAndExit()
const CONSTANTS = 'src/shared/constants.ts'
// The chat ESM graph carries the review template in a shared chunk. Models
// is a separate graph and may also use constants, but never this template.
// textOf(main) checks every chunk in its graph; require its actual reader.
const webviewReview = SHIPPED.filter(
  ({ output, metafile }) =>
    output.startsWith('dist/webview/') &&
    (metafile !== 'dist/meta/webview.json' || output === 'dist/webview/main.js') &&
    Object.hasOwn(
      JSON.parse(readFileSync(metafile, 'utf8')).inputs,
      'src/webview/components/ReviewPane.tsx',
    ),
)
// M110-N: ordinary ACP and every editor keep only a checked lazy loader.
const NODE_SERVICE = { output: 'dist/node.js', metafile: 'dist/meta-acp/node.json' }
const nodeService = inputsOf(NODE_SERVICE)
const nodeRequired = [
  'main',
  'state',
  'service',
  'supervisor',
  'keyStore',
  'toolHost',
  'gitRunner',
  'binding',
  'stop',
  'listener',
]
for (const name of nodeRequired) {
  const input = `src/runtime/node/${name}.ts`
  if (!nodeService.has(input)) problems.push(`${NODE_SERVICE.output} no longer carries ${input}`)
}
// M110t TP2 (RLM110B): the pack index verifier is the node service's own
// lazy chunk (packs/verifyBundle.ts loads it on the first pack fetch), so it
// may carry exactly the verifier and nothing else of the node service.
const NODE_SERVICE_CHUNKS = new Map([
  [
    'dist/packsVerify.js',
    new Set(['src/runtime/node/packs/verify.ts', 'src/runtime/node/packs/verifyEntry.ts']),
  ],
  // M110os RLF-MUSESETUP: the first-boot setup server is the node
  // service's own lazy chunk (firstBoot/setupEntry.ts, loaded when the
  // first boot runs it), so it may carry exactly the setup and nothing
  // else of the node service.
  [
    'dist/nodeSetup.js',
    new Set([
      'src/runtime/node/firstBoot/disks.ts',
      'src/runtime/node/firstBoot/installMuseCode.ts',
      'src/runtime/node/firstBoot/pages.ts',
      'src/runtime/node/firstBoot/schemas.ts',
      'src/runtime/node/firstBoot/seed.ts',
      'src/runtime/node/firstBoot/server.ts',
      'src/runtime/node/firstBoot/setupCode.ts',
      'src/runtime/node/firstBoot/setupEntry.ts',
      'src/runtime/node/firstBoot/setupStore.ts',
      'src/runtime/node/ownerStore.ts',
    ]),
  ],
])
// RLF-NODESERVE: `serve` is its own lazy bundle (the listener's method port,
// the web pages' methods and the serve composition), and it requires the
// auth bundle beside it. node.js keeps only the checked loaders: every other
// command stays small, and no bundle carries the verifier by accident.
const NODE_SERVE = { output: 'dist/nodeServe.js', metafile: 'dist/meta-acp/nodeServe.json' }
const nodeServe = inputsOf(NODE_SERVE)
const nodeServeRequired = [
  'serveEntry',
  'serve',
  'listener',
  'listenerGuard',
  'listenerMethods',
  'listenerSocket',
  'service',
  'web/files',
  'web/terminal',
  'web/dashboard',
]
for (const name of nodeServeRequired) {
  const input = `src/runtime/node/${name}.ts`
  if (!nodeServe.has(input)) problems.push(`${NODE_SERVE.output} no longer carries ${input}`)
}
for (const input of ['src/runtime/node/serve.ts', 'src/runtime/node/serveEntry.ts']) {
  if (nodeService.has(input))
    problems.push(`${NODE_SERVICE.output} carries the lazy serve: ${input}`)
}
const NODE_AUTH = { output: 'dist/nodeAuth.js', metafile: 'dist/meta-acp/nodeAuth.json' }
const nodeAuth = inputsOf(NODE_AUTH)
const nodeAuthRequired = [
  'auth/entry',
  'auth/service',
  'auth/sessions',
  'auth/passkeys',
  'auth/challenges',
  'auth/methods',
  'tls/certificate',
]
for (const name of nodeAuthRequired) {
  const input = `src/runtime/node/${name}.ts`
  if (!nodeAuth.has(input)) problems.push(`${NODE_AUTH.output} no longer carries ${input}`)
}
for (const [bundle, inputs] of [
  [NODE_SERVICE, nodeService],
  [NODE_SERVE, nodeServe],
]) {
  for (const input of inputs.keys()) {
    if (input.startsWith('src/runtime/node/auth/') || input.startsWith('src/runtime/node/tls/'))
      problems.push(`${bundle.output} carries the lazy auth bundle: ${input}`)
  }
}
// The lazy auth bundle carries exactly auth, issuance, and the four small
// node modules they stand on (typed errors, transactions, private files,
// the committed-pair reader serve shares so issuance is not duplicated).
const NODE_AUTH_SHARED = new Set([
  'src/runtime/node/listenerGuard.ts',
  'src/runtime/node/transactions.ts',
  'src/runtime/node/privateFiles.ts',
  'src/runtime/node/committedPair.ts',
])
for (const bundle of SHIPPED) {
  if (bundle.output === NODE_SERVICE.output || bundle.output === NODE_SERVE.output) continue
  const allowed = NODE_SERVICE_CHUNKS.get(bundle.output) ?? new Set()
  for (const input of inputsOf(bundle).keys()) {
    if (input === 'src/runtime/node/bundle.ts' || !input.startsWith('src/runtime/node/')) continue
    // The lazy auth bundle carries exactly auth, issuance and the small modules they stand on.
    if (
      bundle.output === NODE_AUTH.output &&
      (input.startsWith('src/runtime/node/auth/') ||
        input.startsWith('src/runtime/node/tls/') ||
        NODE_AUTH_SHARED.has(input))
    )
      continue
    if (!allowed.has(input))
      problems.push(`${bundle.output} carries the isolated node service: ${input}`)
  }
}
if (webviewReview.length !== 1) {
  problems.push('exactly one webview graph must carry ReviewPane')
}
// The shared parser exposes conversion lazily; no other shipped bundle may
// carry the converter or its entry, even if a caller only lists tools.
for (const file of ['src/host/validationSchemaEntry.ts']) {
  for (const bundle of SHIPPED) {
    if (bundle.output !== 'dist/validationSchema.js' && inputsOf(bundle).has(file))
      problems.push(`${bundle.output} carries ${file}, which loads only for JSON Schema conversion`)
  }
  if (
    !inputsOf({
      output: 'dist/validationSchema.js',
      metafile: 'dist/meta/validationSchema.json',
    }).has(file)
  )
    problems.push(`dist/validationSchema.js no longer carries ${file}`)
}

// Phase-2 implementations belong only to the explicit-action factory. This
// includes every other lazy bundle, so an accidental import cannot hide there.
const judge = inputsOf(JUDGE)
for (const file of JUDGE_ONLY) {
  if (!judge.has(file)) problems.push(`${JUDGE.output} no longer carries ${file}`)
  for (const bundle of SHIPPED) {
    if (bundle.output !== JUDGE.output && inputsOf(bundle).has(file)) {
      problems.push(`${bundle.output} carries ${file}, which belongs to the lazy judge bundle`)
    }
  }
}
for (const child of JUDGE_CHILDREN) {
  for (const file of child.files) {
    if (!inputsOf(child).has(file)) problems.push(`${child.output} no longer carries ${file}`)
    for (const bundle of SHIPPED) {
      if (bundle.output !== child.output && inputsOf(bundle).has(file))
        problems.push(`${bundle.output} carries ${file}, which belongs to ${child.output}`)
    }
  }
}
/** The shipped bundle that `output` names; a missing one is a problem. */
function shipped(output) {
  const bundle = SHIPPED.find((entry) => entry.output === output)
  if (bundle === undefined) {
    problems.push(`${output} is not among the shipped bundles' metafiles`)
  }
  return bundle ?? { output, metafile: '' }
}
const TEXT_BLOCKS = [
  {
    block: 'SCHEDULE_MODEL_TEXT',
    sentinels: ['unattendedNote', 'eventUntrusted'],
    // SCHEDULEDELIVERY: the deferred editor delivery carries the block with
    // the unattended run; dist/schedules.js no longer does once the binding
    // loads beside it instead of inside it.
    readers: ['dist/runtimeEngine.js', 'dist/scheduleDelivery.js'],
  },
  {
    block: 'MCP_POOL_MODEL_TEXT',
    sentinels: ['mcpArgumentsNotObject', 'mcpToolUnavailable'],
    readers: ['dist/modelApi.js', 'dist/modelApiMcp.js', 'dist/mcpPool.js'],
  },
  {
    block: 'TEAM_TRY_MODEL_TEXT',
    sentinels: ['teamTryPlanningInstructions'],
    readers: ['dist/teamPanel.js'],
  },
  {
    block: 'TEAM_MODEL_TEXT',
    sentinels: ['toolTheRoleToRunEG'],
    // M120CAP: the scheduler reads team.js's teamTools, so it no longer carries the block.
    readers: [
      'dist/team.js',
      'dist/teamHost.js',
      'dist/teamPanel.js',
      'dist/teamEngine.js',
      'dist/teamProcess.js',
    ],
  },
  // CC-INT9: the process workers' words, read by the process workers' bundle
  // alone (RLF-TEAMWORKERS): the Roles panel's bundle does not carry them.
  {
    block: 'TEAM_PROCESS_MODEL_TEXT',
    sentinels: ['hostExternalNoSwitch', 'hostMuseNotFound'],
    readers: ['dist/teamProcess.js'],
  },
  // D250: the team MCP server's instructions, read by the server's own bundle
  // (RLF-TEAMFIT moved the server out of dist/teamHost.js).
  {
    block: 'TEAM_MCP_MODEL_TEXT',
    sentinels: ['mcpInstructions'],
    readers: ['dist/teamMcp.js'],
  },
  // M116 (D218): the team runner's playbook refusals, worded by the team
  // service alone.
  {
    block: 'TEAM_PLAYBOOK_MODEL_TEXT',
    sentinels: ['hostPlaybookBriefInvalid'],
    readers: ['dist/teamHost.js'],
  },
  {
    block: 'TEAM_HANDOFF_MODEL_TEXT',
    sentinels: ['handoffDataOpen'],
    // RLF-TEAMCORE: the stall handoff's three strings, split from
    // TEAM_MODEL_TEXT so the window scheduler's bundle carries only them.
    // D261: the team service words a refused task's handoff with them too.
    readers: [
      'dist/teamWindow.js',
      'dist/teamEngine.js',
      'dist/teamProcess.js',
      'dist/teamHost.js',
    ],
  },
  {
    block: 'TEAM_BOOTSTRAP_MODEL_TEXT',
    sentinels: ['undeclaredTool'],
    readers: ['dist/modelApiBoundaries.js'],
  },
  {
    block: 'LEGAL_SCAN_TOOL_MODEL_TEXT',
    sentinels: ['legalScanRestrictedMode', 'headerPolicyDescription'],
    readers: ['dist/modelApiBoundaries.js'],
  },
  {
    block: 'TOOLCHAINS_MODEL_TEXT',
    sentinels: ['toolchainsContextLine', 'noToolchains'],
    // The native toolchains tool (M110t TA) plugs into the backend's tool
    // registry, instructions and dispatch, which the backend, its code-intel
    // sidecar, its verify sidecar and its tool-run chunk each bundle.
    readers: [
      'dist/modelApi.js',
      'dist/modelApiInstructions.js',
      'dist/modelApiCodeIntel.js',
      'dist/modelApiVerify.js',
      'dist/modelApiToolRun.js',
    ],
  },
  // M96 workers are not wired into a shipped bundle yet: forbid their text everywhere.
  // C-M96-3: the engine workers' prompt assembly loads with the team host.
  {
    block: 'WORKER_MODEL_TEXT',
    sentinels: ['boundedExcerpt'],
    readers: ['dist/teamEngine.js', 'dist/teamFileIo.js', 'dist/teamProcess.js'],
  },
  {
    block: 'DEVICE_MODEL_TEXT',
    sentinels: ['deviceTaskContext', 'deviceApprovalWait'],
    readers: ['dist/devices.js'],
  },
  // RLF-DEVICES: the maker executors' loader words; only dist/devices.js
  // (the loader) reads them, never the maker bundle itself.
  {
    block: 'MAKER_MODEL_TEXT',
    sentinels: ['makerBundleUnavailable'],
    readers: ['dist/devices.js'],
  },
  {
    block: 'QUESTION_MODEL_TEXT',
    sentinels: ['deferredClarification'],
    // The two backends share one first-deferral helper; ordinary startup
    // carries neither the note nor the registry's late-delivery templates.
    readers: ['dist/questionNotes.js'],
  },
  {
    block: 'QUESTION_DELIVERY_MODEL_TEXT',
    sentinels: ['lateAnswer'],
    readers: ['dist/conversation.js', 'dist/runtimeQuestions.js'],
  },
  {
    block: 'MAKER_HOST_MODEL_TEXT',
    sentinels: ['deviceList', 'serialWrite', 'machineStop'],
    readers: ['dist/makerHost.js'],
  },
  {
    block: 'RUNTIME_MAKER_MODEL_TEXT',
    sentinels: [
      'runtimeMakerStatus',
      'runtimeMakerSend',
      'runtimeMakerStop',
      'runtimeMakerPorts',
      'runtimeMakerSerial',
    ],
    readers: ['dist/runtimeMaker.js'],
  },
  {
    block: 'CONVERSATION_MODEL_TEXT',
    sentinels: ['planBriefRequest', 'replyContextLead'],
    readers: [
      PROMPTS.output,
      SHARING_RUNTIME.output,
      // M124's prompt share preview reuses M118's share contract with it.
      CONNECTOR.output,
      CONNECTOR_REMOTE.output,
      'dist/conversation.js',
      // CONVBUDGET: the session-transfer flows read the export redactions.
      'dist/conversationTransfer.js',
      BUNDLES.modelApi.output,
      'dist/reporting.js',
      'dist/reportingNetwork.js',
      'dist/reportingDestinations.js',
      'dist/schedules.js',
    ],
  },
  {
    block: 'TAB_MODEL_TEXT',
    sentinels: ['tabSystem', 'tabUserTemplate'],
    // M104 lane H: the language server sends the same Tab request.
    readers: ['dist/tab.js', 'dist/lsp.js'],
  },
  {
    block: 'HOOK_MODEL_TEXT',
    sentinels: ['hookPromptRole', 'hookAgentRole', 'hookAnswer'],
    // Lane H's prompt and agent handlers run from the hook runtime (M91).
    readers: ['dist/hookRuntime.js'],
  },
  {
    block: 'WATCHDOG_MODEL_TEXT',
    sentinels: ['triageWho', 'triageDescription', 'triageHandBack'],
    // M115w: only the watchdog bundle reads the triage charter, for the
    // CLI's evidence verb and the agent's turn; the engine never carries it.
    readers: ['dist/acpWatchdog.js'],
  },
  {
    block: 'LEGAL_EXPLANATION_MODEL_TEXT',
    sentinels: ['legalExplanationInstructions'],
    readers: ['dist/reviewer.js'],
  },
  {
    block: 'MODEL_API_MODEL_TEXT',
    // verifyUncheckedCodeLoading lives in VERIFY_MODEL_TEXT (its own entry
    // below), not here.
    sentinels: ['compactionPrompt', 'goalUnfinishedExists', 'verifyAccessRefused'],
    // The verify chunk reads two skip/outcome keys of this block, so it
    // carries the block whole (one object is carried whole, D6).
    // RLM95: productionMedia read only the media omission sentences, now
    // MEDIA_MODEL_TEXT's own block below.
    readers: [
      'dist/modelApiInstructions.js',
      BUNDLES.modelApi.output,
      'dist/mcpPool.js',
      'dist/modelApiMcp.js',
      'dist/modelApiVerify.js',
      // The byte-range execution reads the refusal and window keys of this
      // block, so it carries the block whole (one object is carried whole, D6).
      'dist/modelApiFileRange.js',
      'dist/modelApiAcp.js',
      // The file and shell tools' execution reads its refusal keys, so the
      // tool-run chunk carries the block whole too.
      'dist/modelApiToolRun.js',
      // RLF-TEAMWORKERS3: a worker's `run_checks` (the bridge's lane O function)
      // answers in this block's own sentences, so the process-worker bundle
      // carries it whole (18.5 KiB).
      'dist/teamProcess.js',
    ],
  },
  // The verify loop's own words (M68): the loop, its ledger and the
  // diagnostics history read them through the lazy verify chunk. The two
  // skip reasons the session itself reads stay in MODEL_API_MODEL_TEXT.
  {
    block: 'VERIFY_MODEL_TEXT',
    sentinels: ['verifyChecksHeading', 'verifyUncheckedCodeLoading'],
    readers: ['dist/modelApiVerify.js'],
  },
  // RLM95: media omission sentences, split out of MODEL_API_MODEL_TEXT.
  // Both the Model API budget and the providers-bundle codecs read them,
  // so neither bundle carries the other's whole block.
  {
    block: 'MEDIA_MODEL_TEXT',
    sentinels: ['mediaLeftOut', 'imageLeftOut'],
    readers: [BUNDLES.modelApi.output, BUNDLES.providers.output, 'dist/productionMedia.js'],
  },
  // The packing store's own words (M73): the placeholder, the recalled
  // pages and the background-note lead read through the lazy tools chunk.
  // The session reads the lead too, so both bundles are declared readers.
  {
    block: 'PACK_MODEL_TEXT',
    sentinels: ['packPlaceholder', 'backgroundEndedLead'],
    readers: [BUNDLES.modelApi.output, 'dist/modelApiTools.js'],
  },
  {
    block: 'CODE_INTEL_MODEL_TEXT',
    sentinels: ['codeIntelNoSymbolNamed', 'repoMapBudgetTooSmall'],
    readers: ['dist/codeIntel.js', BUNDLES.modelApi.output, 'dist/modelApiCodeIntel.js'],
  },
  // A picked text file's template (M54): the backends' bundles and the
  // conversation carry it; activation reads it no longer (PR206). The
  // runtime media port formats picked text files over ACP/exec (M105),
  // so it reads the block too.
  {
    block: 'TEXT_ATTACHMENT_MODEL_TEXT',
    sentinels: ['attachedTextFile'],
    readers: [
      BUNDLES.modelApi.output,
      'dist/museCode.js',
      'dist/conversation.js',
      'dist/runtimeEngine.js',
      // M105 seam 5: the runtime media port formats text attachments on
      // ingest through the attached-media registry.
      'dist/runtimeMedia.js',
    ],
  },
  {
    block: 'CHECKPOINT_MODEL_TEXT',
    sentinels: ['writeNotRecorded'],
    readers: [CHECKPOINT_STORE.output],
  },
  {
    block: 'AGENT_IMPORT_MODEL_TEXT',
    sentinels: ['importedRulesHeading'],
    readers: [AGENT_IMPORT.output],
  },
  {
    block: 'GIT_MODEL_TEXT',
    sentinels: ['gitCommitInstructions', 'gitPullRequestInstructions'],
    // M123's native route builds the same drafts' prompts where vscode.git is missing.
    readers: [CONVERSATION_GIT.output, NATIVE_GIT.output],
  },
  // The review turn's text (M70): the review's bundle, the Model API's
  // built-in Reviewer. The pane's one comment template has its own block.
  {
    block: 'REVIEW_MODEL_TEXT',
    sentinels: ['reviewerRole', 'reviewMuseCodeRole'],
    readers: [REVIEW.output, BUNDLES.modelApi.output],
  },
  // The playback turn's text (D203): the review bundle builds it for the
  // panel, the Model API's built-in no-tools turn reads it, and the runtime
  // engine's ACP agent (editors and headless runs) sends it.
  {
    block: 'PLAYBACK_MODEL_TEXT',
    sentinels: ['playbackRole', 'playbackNoTools'],
    readers: [REVIEW.output, BUNDLES.modelApi.output, 'dist/runtimeEngine.js'],
  },
  // M116 K's charter is read through the existing lazy skills bundle only.
  {
    block: 'PLAYBOOK_MODEL_TEXT',
    sentinels: ['playbookReviewInstructions'],
    readers: ['dist/bundledSkills.js'],
  },
  // C-M116-6: what a model reads when the playbook does not admit the
  // subagent work it asked for. The window's lazy bundle words it for both
  // backends; neither the conversation nor the Model API bundle carries it.
  {
    block: 'PLAYBOOK_REFUSAL_MODEL_TEXT',
    sentinels: ['playbookWorkRefused', 'playbookWorkUnavailable'],
    readers: ['dist/playbook.js'],
  },
  {
    block: 'REVIEW_COMMENT_MODEL_TEXT',
    sentinels: ['reviewRemovedLine'],
    readers: webviewReview.map(({ output }) => output),
  },
  // Web fetch's own words (M69): the window's fetch, the Model API
  // backend's URL checks and the ACP agent's fetch. Keyed headless runs fetch
  // through the engine's backend, which the accounts port receives (CAPS017).
  {
    block: 'WEB_FETCH_MODEL_TEXT',
    sentinels: ['webFetchUntrusted', 'webFetchMovedOpen'],
    readers: ['dist/webFetch.js', 'dist/modelApiTools.js', 'dist/runtimeEngine.js'],
  },
  // A headless run's attached files (M80): the ACP agent's runtime only.
  {
    block: 'EXEC_MODEL_TEXT',
    sentinels: ['execUntrustedLead'],
    readers: ['dist/headless.js'],
  },
  // The Auto reviewer (M78, M90): the paid reviewer and the reviewer on Muse
  // Code. dist/modelApi.js carries autoReviewer.ts for its types and policy
  // but none of the calls that read this text.
  {
    block: 'AUTO_REVIEWER_MODEL_TEXT',
    sentinels: ['autoReviewerInstructions', 'museCodeReviewerTurn'],
    readers: ['dist/reviewer.js', 'dist/museCodeReviewer.js'],
  },
  // SECWINPATH's refusals (INT0170): src/core/windowsPathSpelling.ts reads
  // them and the Node bundles share it through dist/modelApiBoundaries.js;
  // a bundle that carried the block would have inlined the module. The
  // report engine is built without that plugin (its own shared set) and
  // inlines the module, as it inlines pathIdentity.ts.
  {
    block: 'WINDOWS_PATH_MODEL_TEXT',
    sentinels: ['windowsDeviceNamespace', 'windowsUnprovenUncPath'],
    readers: ['dist/modelApiBoundaries.js', 'dist/reporting.js'],
  },
  // The same-model Judge's sources and question load only at an eligible approval.
  {
    block: 'JUDGE_MODEL_TEXT',
    sentinels: ['judgeSystemInstruction', 'judgeStandaloneTurn'],
    readers: ['dist/judge.js', 'dist/judgeSources.js'],
  },
  {
    block: 'JUDGE_PROVIDER_MODEL_TEXT',
    sentinels: ['singleTokenInstruction'],
    readers: ['dist/judgeSources.js'],
  },
  // M125 lanes M/C: the fast judge's harness notes. The backends read
  // them through the shared application layer (the Model API backend
  // through its lazy fast chunk); the runtime engine embeds both backends,
  // so it carries the block too.
  {
    block: 'FAST_PATH_MODEL_TEXT',
    sentinels: ['fastLoopRepeat', 'fastDoneBacked'],
    readers: ['dist/modelApiFast.js', 'dist/museCode.js', 'dist/runtimeEngine.js'],
  },
  // M124: what another agent's model reads from the connector, `mcp` only.
  {
    block: 'CONNECTOR_MODEL_TEXT',
    sentinels: ['reasonNoFleetStore', 'reasonScheduleGrant'],
    readers: [CONNECTOR.output, CONNECTOR_REMOTE.output],
  },
].map((entry) => ({
  ...entry,
  readers: entry.readers.map((output) => shipped(output)),
  others: SHIPPED.filter(({ output }) => !entry.readers.includes(output)),
}))
// The refusals a file tool gives are read at activation (memoryStore,
// toolIo, fsAtomic) and by lazily loaded bundles alike, so every bundle
// that reads one carries the block by design and it takes no `others`. Its
// keys are pinned instead: a key added here rides into dist/extension.js
// and dist/acp.js, so it must be one that activation reads anyway.
const FILE_REFUSAL = {
  block: 'FILE_REFUSAL_MODEL_TEXT',
  keys: ['fileHasUnsavedChanges', 'pathChangedAfterApproval'],
}
const constantsSource = readFileSync(CONSTANTS, 'utf8')
/** The keys of one `export const NAME = { … } as const` block of constants.ts. */
function blockKeys(name) {
  const start = constantsSource.indexOf(`export const ${name} = {`)
  const end = constantsSource.indexOf('} as const', start)
  if (start === -1 || end === -1) {
    problems.push(`${CONSTANTS} no longer declares ${name}`)
    return []
  }
  return constantsSource
    .slice(start, end)
    .matchAll(/^ {2}(\w+):/gm)
    .map((match) => match[1])
    .toArray()
}
const outputText = new Map()
function textOf(output) {
  if (!outputText.has(output)) {
    const metafile = {
      'dist/webview/main.js': 'dist/meta/webview.json',
      'dist/webview/models.js': 'dist/meta/modelsWebview.json',
      'dist/webview/usage.js': 'dist/meta/usageWebview.json',
      'dist/webview/whatsNew.js': 'dist/meta/whatsNewPage.json',
    }[output]
    const files = metafile
      ? Object.keys(JSON.parse(readFileSync(metafile, 'utf8')).outputs).filter((file) =>
          file.endsWith('.js'),
        )
      : [output]
    outputText.set(output, files.map((file) => readFileSync(file, 'utf8')).join('\n'))
  }
  return outputText.get(output)
}
for (const { block, sentinels, readers, others } of TEXT_BLOCKS) {
  const keys = new Set(blockKeys(block))
  for (const sentinel of sentinels) {
    if (!keys.has(sentinel)) {
      problems.push(`${block} has no key ${sentinel}: pick another sentinel for it`)
    }
    const declared = new RegExp(`[{,]${sentinel}:`)
    for (const { output } of others) {
      if (declared.test(textOf(output))) {
        problems.push(
          `${output} carries ${block} (its key ${sentinel}), which only ${readers.map((reader) => reader.output).join(', ')} read`,
        )
      }
    }
    for (const { output } of readers) {
      if (!declared.test(textOf(output))) {
        problems.push(`${output} no longer carries ${block} (its key ${sentinel})`)
      }
    }
  }
}
// Every model text block beside MODEL_TEXT is guarded: a new one needs an
// entry above (or is FILE_REFUSAL_MODEL_TEXT, pinned below).
// The Xcode host is packaged independently. Its generator carries the whole native
// block; it must never ride into any JavaScript bundle shipped by this build.
const nativeModelBlock = 'XCODE_MODEL_TEXT'
const nativeReader = 'hosts/xcode/Scripts/nativeTables.ts'
if (!readFileSync(nativeReader, 'utf8').includes(nativeModelBlock)) {
  problems.push(`${nativeReader} no longer reads ${nativeModelBlock}`)
}
for (const key of blockKeys(nativeModelBlock)) {
  for (const { output } of SHIPPED) {
    if (new RegExp(`[{,]${key}:`).test(textOf(output))) {
      problems.push(`${output} carries ${nativeModelBlock}, which only ${nativeReader} reads`)
    }
  }
}
const guarded = new Set([
  ...TEXT_BLOCKS.map(({ block }) => block),
  FILE_REFUSAL.block,
  nativeModelBlock,
])
for (const [, block] of constantsSource.matchAll(/^export const (\w+_MODEL_TEXT) = \{/gm)) {
  if (!guarded.has(block)) {
    problems.push(
      `${CONSTANTS} declares ${block}, which scripts/check-bundle-split.mjs does not guard`,
    )
  }
}
const fileRefusalKeys = blockKeys(FILE_REFUSAL.block)
if (fileRefusalKeys.join(', ') !== FILE_REFUSAL.keys.join(', ')) {
  problems.push(
    `${FILE_REFUSAL.block} holds ${fileRefusalKeys.join(', ')}, not ${FILE_REFUSAL.keys.join(', ')}: every bundle that reads a key of it, dist/extension.js among them, carries all of it`,
  )
}
// INT0170: MODEL_TEXT is carried whole by every bundle that reads one key of
// it. The headless preflight reads none: SECWINPATH's refusals reached it as
// MODEL_TEXT through runExec.ts -> attachArgs.ts -> workspacePath.ts ->
// windowsPathSpelling.ts (+10.4 KiB). Name each source that reads it there.
const MODEL_TEXT_SENTINEL_KEY = 'memoryNoteExists'
if (!blockKeys('MODEL_TEXT').includes(MODEL_TEXT_SENTINEL_KEY)) {
  problems.push(`MODEL_TEXT has no key ${MODEL_TEXT_SENTINEL_KEY}: pick another sentinel for it`)
}
const MODEL_TEXT_SENTINEL = new RegExp(`[{,]${MODEL_TEXT_SENTINEL_KEY}:`)
for (const { output, metafile } of [
  { output: 'dist/headless.js', metafile: 'dist/meta-acp/headless.json' },
]) {
  if (!MODEL_TEXT_SENTINEL.test(textOf(output))) continue
  const readers = inputsOf({ output, metafile })
    .keys()
    .filter(
      (input) =>
        input !== CONSTANTS &&
        input.startsWith('src/') &&
        /\bMODEL_TEXT\b/.test(readFileSync(input, 'utf8')),
    )
    .toArray()
  problems.push(
    `${output} carries MODEL_TEXT whole, read by ${readers.join(', ') || 'no named source'}: give those words a block of their own`,
  )
}
// What stays in MODEL_TEXT is what dist/extension.js reads: a key no source
// file of the activation bundle reads makes every bundle carry it for
// nothing, and belongs in the block of the bundle that does read it.
const activationReads = new Set()
for (const input of activation.keys()) {
  if (input === CONSTANTS || !input.startsWith('src/')) {
    continue
  }
  const source = readFileSync(input, 'utf8')
  if (/\bMODEL_TEXT\[/.test(source)) {
    problems.push(`${input} reads MODEL_TEXT by a computed key, which this check cannot follow`)
  }
  for (const match of source.matchAll(/\bMODEL_TEXT\.(\w+)/g)) {
    activationReads.add(match[1])
  }
}
const modelTextKeys = blockKeys('MODEL_TEXT')
for (const key of modelTextKeys) {
  if (!activationReads.has(key)) {
    problems.push(
      `MODEL_TEXT.${key} is read by no source file of ${BUNDLES.activation.output}: move it to the block of the bundle that reads it`,
    )
  }
}

// All optional surfaces must remain behind dynamic imports. Every
// emitted JS chunk must be reachable and packaged; stale output is refused.
const webviewMeta = JSON.parse(readFileSync('dist/meta/webview.json', 'utf8'))
webviewMeta.outputs = Object.fromEntries(
  Object.entries(webviewMeta.outputs).map(([file, output]) => [
    file.replaceAll('\\', '/'),
    {
      ...output,
      entryPoint: output.entryPoint?.replaceAll('\\', '/'),
      inputs: Object.fromEntries(
        Object.entries(output.inputs).map(([source, details]) => [
          source.replaceAll('\\', '/'),
          details,
        ]),
      ),
      imports: output.imports.map((item) => ({ ...item, path: item.path.replaceAll('\\', '/') })),
    },
  ]),
)
const eagerWebview = new Set(webviewStartupOutputs(webviewMeta))
// M103 U: only makerEntry's lazy loader may be eager. Guard every UI helper,
// including future files, rather than relying solely on the named entry list.
for (const [file, output] of Object.entries(webviewMeta.outputs)) {
  if (eagerWebview.has(file)) {
    for (const source of Object.keys(output.inputs)) {
      if (
        source.replaceAll('\\', '/').startsWith('src/webview/maker/') ||
        source.replaceAll('\\', '/').startsWith('src/core/maker/') ||
        source.includes('maker-validation:') ||
        source.replaceAll('\\', '/').endsWith('l10n/makerEnglish.ts')
      )
        problems.push(`Maker UI must stay deferred: ${source}`)
    }
  }
}
const makerPreviewMeta = JSON.parse(readFileSync('dist/meta/makerPreview.json', 'utf8'))
for (const source of Object.keys(makerPreviewMeta.inputs)) {
  if (
    source.startsWith('src/core/') ||
    source.startsWith('src/host/') ||
    source.startsWith('src/shared/l10n/') ||
    source.startsWith('node_modules/react')
  )
    problems.push(`Maker preview must stay portable and independent: ${source}`)
}
for (const file of eagerWebview) {
  const sources = Object.keys(webviewMeta.outputs[file].inputs)
  for (const source of sources) {
    if (source.startsWith('node_modules/highlight.js/'))
      problems.push(`highlight.js must stay deferred: ${source}`)
  }
}
const reachableWebview = new Set()
const visitWebview = (file) => {
  if (reachableWebview.has(file)) return
  reachableWebview.add(file)
  const output = webviewMeta.outputs[file]
  if (!output) {
    problems.push(`Missing webview chunk ${file}`)
    return
  }
  for (const imported of output.imports) if (!imported.external) visitWebview(imported.path)
}
visitWebview('dist/webview/main.js')
problems.push(...checkResourceWebview(webviewMeta))
for (const file of Object.keys(RESOURCE_WEBVIEW_ENTRIES)) visitWebview(file)

visitWebview('dist/webview/reportingPage.js')
visitWebview('dist/webview/reportingDestinations.js')

// M104 lane D: VS Code's graph never carries the portable bridges,
// fallbacks or entries; the portable graph keeps its fallback and
// presentation surfaces out of its startup closure.
const portableOnlySources = new Set([
  'src/webview/portable.tsx',
  'src/webview/bridges/companion.ts',
  'src/webview/bridges/companionUi.ts',
  'src/webview/bridges/moduleLoader.ts',
  'src/webview/bridges/native.ts',
  'src/webview/bridges/select.ts',
  'src/webview/whatsNew/portable.ts',
])
for (const [file, output] of Object.entries(webviewMeta.outputs)) {
  for (const source of Object.keys(output.inputs)) {
    if (
      portableOnlySources.has(source) ||
      source.startsWith('src/webview/fallbacks/') ||
      source.startsWith('src/webview/presentation/')
    )
      problems.push(`VS Code's webview carries portable-only source ${source} in ${file}`)
  }
}
const portableMeta = JSON.parse(readFileSync('dist/meta/portable.json', 'utf8'))
const [portableStartupGroup] = portableWebviewBudgetGroups(portableMeta)
for (const file of portableStartupGroup.outputs) {
  const output = portableMeta.outputs[file]
  if (output === undefined) continue
  const sources = Object.keys(output.inputs ?? {})
  for (const source of sources) {
    const normal = source.replaceAll('\\', '/')
    if (
      normal.startsWith('src/webview/fallbacks/') ||
      normal.startsWith('src/webview/presentation/')
    )
      problems.push(`Portable startup carries deferred surface ${normal} in ${file}`)
  }
}
const deferredWebviewSources = [
  ...DEFERRED_WEBVIEW_SURFACES.map((surface) => `src/webview/components/${surface}.tsx`),
  ...ADDITIONAL_WEBVIEW_BUDGETS.flatMap(({ entries }) => entries),
  'src/webview/highlightRuntime.ts',
  'src/webview/components/ToolArgumentPreview.tsx',
  'src/webview/components/TeamUi.tsx',
  'src/webview/components/TeamTree.tsx',
  'src/webview/components/TeamCards.tsx',
  'src/core/prompts/promptSearch.ts',
  'src/shared/slashCommands.ts',
  // Refusal validation loads with the boundary; it stays in the unchanged deferred aggregate.
  'src/shared/estimateDiagnostic.ts',
]
for (const source of deferredWebviewSources) {
  const outputs = Object.entries(webviewMeta.outputs).filter(([, output]) =>
    Object.keys(output.inputs).some((input) => input.replaceAll('\\', '/') === source),
  )
  if (outputs.length !== 1 || eagerWebview.has(outputs[0]?.[0])) {
    problems.push(`${source} must occur in exactly one deferred webview chunk`)
  }
}
for (const [file, output] of Object.entries(webviewMeta.outputs)) {
  if (!file.endsWith('.js')) continue
  if (!reachableWebview.has(file) || !existsSync(file))
    problems.push(`Unreachable or missing webview chunk ${file}`)
  if (
    output.entryPoint &&
    output.entryPoint.replaceAll('\\', '/') !== 'src/webview/main.tsx' &&
    output.entryPoint.replaceAll('\\', '/') !== 'src/webview/models/models.tsx' &&
    output.entryPoint.replaceAll('\\', '/') !== 'src/webview/usage/usage.tsx' &&
    !deferredWebviewSources.includes(output.entryPoint.replaceAll('\\', '/'))
  ) {
    problems.push(`Unlisted deferred webview surface ${output.entryPoint}`)
  }
}
const chunks = 'dist/webview/chunks'
const otherPageChunks = new Set()
for (const [page, entry] of [
  ['modelsWebview', 'dist/webview/models.js'],
  ['usageWebview', 'dist/webview/usage.js'],
  ['whatsNewPage', 'dist/webview/whatsNew.js'],
  ['judgeSetupWebview', 'dist/webview/judgeSetup.js'],
]) {
  const meta = JSON.parse(readFileSync(`dist/meta/${page}.json`, 'utf8'))
  const reachable = new Set()
  const visit = (file) => {
    if (reachable.has(file)) return
    const output = meta.outputs[file]
    if (!output || !existsSync(file)) {
      problems.push(`Missing ${page} chunk ${file}`)
      return
    }
    reachable.add(file)
    otherPageChunks.add(file)
    for (const imported of output.imports) if (!imported.external) visit(imported.path)
  }
  visit(entry)
  for (const file of Object.keys(meta.outputs)) {
    if (file.endsWith('.js') && !reachable.has(file))
      problems.push(`Unreachable ${page} chunk ${file}`)
  }
}
const builtChunks = readdirSync(chunks).filter((name) => name.endsWith('.js'))
for (const file of builtChunks) {
  if (!reachableWebview.has(`${chunks}/${file}`) && !otherPageChunks.has(`${chunks}/${file}`))
    problems.push(`Stale webview chunk ${file}`)
}

// M96: both renderers must share one optional entry and one independent cap.
const teamUiOutputs = webviewTeamOutputs(webviewMeta)
for (const source of ['TeamUi', 'TeamTree', 'TeamCards']) {
  const carrying = teamUiOutputs.filter((file) =>
    Object.hasOwn(webviewMeta.outputs[file].inputs, `src/webview/components/${source}.tsx`),
  )
  if (carrying.length !== 1)
    problems.push(`${source} must occur in the separately budgeted team UI chunk`)
}

// HELPREF: the page/data stay lazy and share the caller's React and language.
const referencePage = JSON.parse(readFileSync('dist/meta/referencePage.json', 'utf8'))
if (!referencePage.inputs['src/webview/components/ReferencePage.tsx'])
  problems.push('Reference page is missing from its own entry')
for (const source of Object.keys(referencePage.inputs)) {
  if (source === 'src/shared/l10n/en.ts' || source.includes('node_modules/react/'))
    problems.push(`Reference page duplicates runtime: ${source}`)
}
for (const file of webviewStartupOutputs(webviewMeta)) {
  if (
    Object.keys(webviewMeta.outputs[file].inputs).some(
      (source) =>
        source === 'src/webview/components/ReferencePage.tsx' ||
        source === 'src/shared/reference/reference.generated.ts',
    )
  )
    problems.push('Reference page or data entered chat startup')
}

// TRAIN13B: Node consumers share exactly the mini-parser API they read.
const validationMeta = JSON.parse(readFileSync('dist/meta/validation.json', 'utf8'))
const validationExports = new Set(
  Object.keys(createRequire(import.meta.url)(path.resolve('dist/validation.js'))),
)
const nodeMetafiles = readdirSync('dist/meta')
  .filter(
    (name) =>
      ![
        'validation.json',
        'webview.json',
        'whatsNewPage.json',
        'referencePage.json',
        'makerPreview.json',
        'modelsWebview.json',
        'usageWebview.json',
        'voiceCompanionWebview.json',
        'resourceSurface.json',
        'resourceHistory.json',
        'reportingPageWebview.json',
        'reportingDestinationsWebview.json',
        'judgeSetupWebview.json',
        'developerOptionsWebview.json',
        // M104 lane D: the portable browser graph bundles its own parser,
        // as every webview graph above does.
        'portable.json',
      ].includes(name),
  )
  .map((name) => `dist/meta/${name}`)
nodeMetafiles.push(
  'dist/meta-acp/acp.json',
  'dist/meta-acp/acpQuestions.json',
  'dist/meta-acp/runtimeQuestions.json',
  'dist/meta-acp/node.json',
)
// INT0170: classic zod stays out of the Node bundles that read zod/mini from
// dist/validation.js. CONSENT017's paidConsent.ts imported 'zod', and
// dist/extension.js carried 444 KiB of it with its `navigator` sniff
// (extension.ts -> host/paid/paidHost.ts -> core/paid/paidConsent.ts).
// dist/structuredSchema.js shares zod/v4/core by design; the ACP engine
// carries the ACP SDK's classic zod (englishZodLocales trims its locales),
// and so does the external orchestrator's bundle (D250): it is the ACP
// client of an outside agent, loads on the first external pick only, and
// its wire schemas are the SDK's own.
const CLASSIC_ZOD_CARRIERS = new Set([
  'dist/meta/structuredSchema.json',
  'dist/meta/runtimeEngine.json',
  // RLF-TEAMWORKERS: the external-agent workers' ACP client (the same SDK
  // the ACP engine carries) imports classic zod; it loads only on the first
  // external task.
  'dist/meta/teamProcess.json',
  'dist/meta/externalOrchestrator.json',
  // RLM98P2: JSON Schema conversion loads only on explicit MCP tool listing;
  // its entry re-exports toJSONSchema from zod/v4/core by design.
  'dist/meta/validationSchema.json',
])
/** A zod module other than zod/mini's own; zod/mini's core comes from validation.js. */
function isClassicZod(input) {
  return (
    /^node_modules\/zod\//.test(input.replaceAll('\\', '/')) &&
    !input.replaceAll('\\', '/').startsWith('node_modules/zod/v4/mini/')
  )
}
const validationReaders = new Map()
for (const file of nodeMetafiles) {
  const meta = JSON.parse(readFileSync(file, 'utf8'))
  for (const [output, details] of Object.entries(meta.outputs)) {
    if (
      Object.keys(details.inputs).some((input) => input.startsWith('node_modules/zod/v4/mini/'))
    ) {
      problems.push(`${output} inlines the shared mini-parser`)
    }
    if (CLASSIC_ZOD_CARRIERS.has(file)) continue
    const classic = Object.keys(details.inputs).filter((input) => isClassicZod(input))
    if (classic.length === 0) continue
    const importers = Object.keys(details.inputs).filter(
      (input) =>
        input.startsWith('src/') &&
        (meta.inputs[input]?.imports ?? []).some(({ path: imported }) => isClassicZod(imported)),
    )
    problems.push(
      `${output} carries classic zod (${String(classic.length)} modules), imported by ${importers.join(', ') || 'no named source'}: Node bundles read zod/mini from dist/validation.js`,
    )
  }
  const sourceInputs = Object.keys(meta.inputs).filter((name) => name.startsWith('src/'))
  for (const input of sourceInputs) {
    const prior = validationReaders.get(input) ?? []
    validationReaders.set(input, [...prior, validationExports])
  }
}
for (const [input, readers] of validationReaders) {
  const text = readFileSync(input, 'utf8')
  // A file that never names the module has no alias to check; parsing every
  // source input made this the slowest part of the check.
  if (!text.includes('zod/mini')) continue
  const source = ts.createSourceFile(input, text, ts.ScriptTarget.Latest)
  const aliases = new Set()
  for (const statement of source.statements) {
    if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === 'zod/mini' &&
      statement.importClause?.namedBindings &&
      ts.isNamespaceImport(statement.importClause.namedBindings)
    ) {
      aliases.add(statement.importClause.namedBindings.name.text)
    }
  }
  const visit = (node) => {
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      aliases.has(node.expression.text) &&
      readers.some((exports) => !exports.has(node.name.text))
    ) {
      problems.push(`${input} reads zod/mini.${node.name.text}, absent from validation.js`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
}
if (
  Object.keys(validationMeta.inputs).every(
    (input) => !input.startsWith('node_modules/zod/v4/mini/'),
  )
) {
  problems.push('dist/validation.js no longer carries the mini-parser')
}
// INT0170: a bundle that loads dist/modelApiBoundaries.js reads its shared
// sources from there and carries no copy of its own. PORTS017's usdSchema.ts
// was copied into dist/modelApi.js and twelve other loaders (about 580 B each).
const boundaryOutput = 'dist/modelApiBoundaries.js'
const boundaryInputs = inputsOf({
  output: boundaryOutput,
  metafile: 'dist/meta/modelApiBoundaries.json',
})
// Pinned here as well as in the plugin's list, so dropping one from that list
// fails instead of letting the copies back in unchecked.
const boundarySources = new Set([
  ...MODEL_API_BOUNDARY_SOURCES,
  'src/core/windowsPathSpelling.ts',
  'src/shared/usdSchema.ts',
])
for (const source of boundarySources) {
  if (!boundaryInputs.has(source)) problems.push(`${boundaryOutput} no longer carries ${source}`)
}
for (const { output, metafile } of SHIPPED) {
  const details = Object.entries(JSON.parse(readFileSync(metafile, 'utf8')).outputs).find(
    ([file]) => file.replaceAll('\\', '/') === output,
  )?.[1]
  if (!details?.imports.some(({ path: imported }) => imported === './modelApiBoundaries.js'))
    continue
  for (const source of boundarySources) {
    if (Object.hasOwn(details.inputs, source)) {
      problems.push(`${output} loads ${boundaryOutput} and still carries its own copy of ${source}`)
    }
  }
}
// The file tools' edit helpers ride the chunk that runs the file tools,
// never the boundary activation loads: that chunk carries them, and the
// byte-range execution, loaded only from it, reads them there with no copy
// of its own.
const metafileFor = (output) => `dist/meta/${path.basename(output, '.js')}.json`
if (
  !inputsOf({ output: TOOL_EDIT_OWNER, metafile: metafileFor(TOOL_EDIT_OWNER) }).has(
    TOOL_EDIT_SOURCE,
  )
)
  problems.push(`${TOOL_EDIT_OWNER} no longer carries ${TOOL_EDIT_SOURCE}`)
if (boundaryInputs.has(TOOL_EDIT_SOURCE))
  problems.push(`${boundaryOutput} carries ${TOOL_EDIT_SOURCE}, which activation never runs`)
for (const reader of TOOL_EDIT_READERS) {
  const bundle = { output: reader, metafile: metafileFor(reader) }
  const details = Object.entries(metafileOf(bundle).outputs).find(
    ([file]) => file.replaceAll('\\', '/') === reader,
  )?.[1]
  if (
    !details?.imports.some(
      ({ path: imported }) => imported === `./${path.basename(TOOL_EDIT_OWNER)}`,
    )
  )
    problems.push(`${reader} no longer reads ${TOOL_EDIT_SOURCE} from ${TOOL_EDIT_OWNER}`)
  if (inputsOf(bundle).has(TOOL_EDIT_SOURCE))
    problems.push(
      `${reader} carries its own copy of ${TOOL_EDIT_SOURCE}, read from ${TOOL_EDIT_OWNER}`,
    )
}

if (
  inputsOf({ output: 'dist/modelsPanel.js', metafile: 'dist/meta/modelsPanel.json' }).has(
    'src/shared/protocol.ts',
  )
) {
  problems.push('dist/modelsPanel.js carries unrelated chat schemas')
}
// HOTFIX0181: every member a bundle reads from a sibling bundle is exported
// there, checked on the built text. A build plugin points imports of shared
// source modules at the bundle that carries them; TypeScript checks those
// imports against the source module and only the built sibling knows what it
// exports. 0.18.0 shipped dist/configuredProviders.js, dist/subscriptions.js
// and the Copilot client calling three names dist/modelApi.js did not export.
const crossBundle = siblingExportProblems(
  new Map(
    readdirSync('dist')
      .filter((name) => name.endsWith('.js'))
      .map((name) => [name, readFileSync(path.join('dist', name), 'utf8')]),
  ),
)
// A missing export fails, and so does everything that would let one pass
// unseen: a loaded sibling whose use the check cannot follow, a sibling whose
// export list is not in its text, a load by a computed name the gate was not
// told about, and either of the bundles a plugin points others at when no
// member was compared with it. Being loaded is not being checked: a target
// counts by the members compared, never by its presence
// (scripts/lib/bundleExports.mjs holds the two lists and the reasons).
for (const failure of crossBundleFailures(crossBundle, CROSS_BUNDLE_TARGETS, COMPUTED_LOADS))
  problems.push(`dist: ${failure}`)
if (problems.length > 0) await reportProblemsAndExit()
const BYTES_PER_KIB = 1024
const carried = [...activation]
  .filter(([input]) => input.startsWith(`${MODEL_API_DIR}/`))
  .toSorted(([a], [b]) => a.localeCompare(b, 'en'))
const carriedKiB = carried.reduce((sum, [, bytes]) => sum + bytes, 0) / BYTES_PER_KIB
console.log(
  `ok   ${BUNDLES.activation.output}: ${String(carried.length)} of the backend's ${String(onDisk.size)} files (${carriedKiB.toFixed(1)} KiB), all on the allowed list`,
)
for (const [input, bytes] of carried) {
  const name = input.slice(MODEL_API_DIR.length + 1)
  console.log(
    `       ${name} ${(bytes / BYTES_PER_KIB).toFixed(1)} KiB: ${ACTIVATION_ALLOWED.get(name) ?? ''}`,
  )
}
const acpCarried = acp
  .keys()
  .filter((input) => input.startsWith(`${MODEL_API_DIR}/`))
  .toArray()
console.log(
  `ok   ${BUNDLES.acp.output}: ${String(acpCarried.length)} of the backend's files, all on the allowed list`,
)
console.log(
  `ok   ${BUNDLES.modelApi.output}: carries the ${String(lazy.size)} files that load only with the backend, and no English table`,
)
console.log(
  `ok   ${PLAN_READER.output}: carries the plan reader; ${BUNDLES.activation.output} carries none of its parser`,
)
console.log(
  `ok   ${PAGE_WORKER.output}: the page converter (parse5 and its parts) loads only there, never at activation`,
)
console.log(
  `ok   ${CHECKPOINT_STORE.output}: carries the checkpoint implementation; activation keeps the port and synchronous loader`,
)
console.log(
  `ok   ${BROWSER_CHECK.output}: carries the browser check's pipe, run, proxy, canaries and processes; activation keeps the loaders and the tool`,
)
console.log(
  `ok   ${BROWSER_RUNTIME.output}: carries the runtime's acquisition (pin, download, ZIP reader, store); no other bundle does`,
)
console.log(
  `ok   ${REVIEW.output}: carries the review and edit review; ${BUNDLES.activation.output} keeps the loader`,
)
console.log(
  `ok   ${AGENT_IMPORT.output}: carries the import (scan, converters, file access, smol-toml); ${BUNDLES.activation.output} carries none of it`,
)
console.log(`ok   ${BUNDLES.providers.output}: codecs and provider core load exclusively there`)
console.log(
  `ok   model text: ${TEXT_BLOCKS.map(({ block }) => block).join(', ')} each in its readers and in no other of the ${String(SHIPPED.length)} shipped bundles; ${FILE_REFUSAL.block} pinned to ${String(FILE_REFUSAL.keys.length)} keys; ${String(modelTextKeys.length)} MODEL_TEXT keys, each read at activation, none in dist/headless.js`,
)
console.log(`ok   ${UI_TEXT.output}: Node bundles share the English fallback`)
console.log(
  `ok   cross-bundle members: ${String(crossBundle.verified.values().reduce((sum, count) => sum + count, 0))} reads of ${String(crossBundle.verified.size)} sibling bundles, each exported by the bundle read; every loaded sibling followed to its members, every export list read, ${String(crossBundle.computed.length)} of ${String(COMPUTED_LOADS.length)} listed load(s) by a computed name`,
)
console.log('ok   webview: optional surfaces and highlighting load only in guarded deferred chunks')
console.log(
  `ok   ${CONVERSATION_GIT.output}: carries the Git adapter and the window's ${String(GIT_ONLY.length - 2)} git and pull request files; activation keeps its checked loader`,
)
console.log(`ok   ${JUDGE.output}: B/D/CS/G load only on an explicit judge action`)
for (const bundle of DEFERRED) console.log(`ok   ${bundle.output}: loads only on its first action`)
for (const bundle of ON_FIRST_USE) {
  console.log(`ok   ${bundle.output}: loads only on ${bundle.use}, never at activation`)
}
console.log(`ok   ${WHATS_NEW_PAGE.output}: the page script alone, no package and no display table`)
