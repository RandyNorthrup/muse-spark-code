// The ACP agent's npm package ships exactly these dist files (PLAN.md D62):
// the agent, its headless and exec entries, the Model API backend it loads
// when that backend first starts, and every lazily loaded chunk those entries
// can reach. scripts/package-acp.mjs copies this list into the package; the
// packaged-chunks gate fails a reachable chunk missing here, so a new
// on-demand chunk cannot ship unpackaged again.
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

/**
The usage page's transitive browser assets (usage.js, usage.css and the
chunks they import), which the agent serves from its own dist/webview when
a usage page opens on that backend (src/runtime/usage/usageAcp.ts). Shared
with scripts/package-acp.mjs so the staged package and the lazy-registry
gate carry the same closure. Run from the repository root after the
production build (it reads the usage browser metafile).
*/
export function acpUsageAssets(packageRoot = process.cwd()) {
  const root = path.resolve(packageRoot, 'dist', 'webview')
  const meta = JSON.parse(
    readFileSync(path.join(packageRoot, 'dist', 'meta', 'usageWebview.json'), 'utf8'),
  )
  const pending = ['dist/webview/usage.js', 'dist/webview/usage.css']
  const files = new Set()
  while (pending.length > 0) {
    const file = pending.pop()
    if (files.has(file)) continue
    const relative = path.relative(root, path.resolve(packageRoot, file))
    if (
      relative === '' ||
      relative.startsWith('..') ||
      path.isAbsolute(relative) ||
      !['.js', '.css'].includes(path.extname(file))
    ) {
      throw new Error('Usage asset is outside the browser bundle')
    }
    const output = meta.outputs?.[file]
    if (output === undefined || !statSync(path.join(packageRoot, file)).isFile()) {
      throw new Error(`${file} is missing from the usage browser build`)
    }
    files.add(file)
    if (output.cssBundle !== undefined) pending.push(output.cssBundle)
    const imports = output.imports ?? []
    for (const imported of imports) {
      if (imported.external) throw new Error('Usage assets must be bundled locally')
      pending.push(imported.path)
    }
  }
  // M114 C: the companion page's static theme sheets ride beside the entry,
  // not inside its JavaScript graph; the built file ships too.
  const themeCss = 'dist/webview/theme.css'
  const themePath = path.join(packageRoot, themeCss)
  if (!existsSync(themePath) || !statSync(themePath).isFile())
    throw new Error(`${themeCss} is missing from the usage browser build`)
  files.add(themeCss)
  return [...files]
}

export const ACP_BUNDLES = [
  'acp.js',
  'estimator.js',
  'estimateActions.js',
  'headless.js',
  // M110-N: the isolated node runtime, loaded only for explicit node commands.
  'node.js',
  // RLF-NODESERVE: the lazy bundles `serve` requires beside node.js.
  'nodeServe.js',
  'nodeAuth.js',
  'sharingRuntime.js',
  // M124 (D106): the MCP connector ships in the ACP package; `mcp` loads it on use.
  'connector.js',
  // M124 (D106, RVM124 finding 15): the connector's storage guard, loaded by `mcp` beside it.
  'connectorStoreGuard.js',
  // M104 lane H: the language server, loaded by `lsp`; supervision, by
  // `supervise`, `stop` and the server's `muse.stop`.
  'lsp.js',
  'supervise.js',
  // M104 lane B: the runtime panel, loaded by `panel`.
  'runtimePanel.js',
  'runtimePanelSession.js',
  // M104 lane C: the panel's loopback browser companion, loaded by `panel --companion`.
  'runtimePanelCompanion.js',
  // M132 (D267): Tailscale phone chat control, loaded only with --tailscale / --tailscale-origin.
  'runtimePanelTailscale.js',
  // M104 lane B: the runtime panel runs the editor's conversation controller
  // (conversation.js) in the agent, and the chunks the controller loads on
  // use: a session export or import, the problem report, the session board
  // and the schedule surfaces.
  'conversation.js',
  'conversationTransfer.js',
  'report.js',
  // The problem report's editor-native fallback (REPORTFLOW R2), which the
  // controller loads on the first report message the dialog cannot open.
  'reportFallback.js',
  'sessionBoard.js',
  'scheduleSurfaces.js',
  // M104 lane B: edit review and `/review` in the runtime panel (the patch engine, git's material, the Plan hold).
  'review.js',
  // M104 lane B: the panel's Git and pull requests (the native route, over the editor's services).
  'nativeGit.js',
  // M104 lane B: saved plans in the runtime panel (their port, the Markdown reader, and the Plans… list in the commands chunk).
  'runtimePanelPorts.js',
  // M105 delivery d: the native panel's attachments route and port, loaded
  // on the first attachments call.
  'runtimePanelMedia.js',
  // C-M115-9: the native panel's schedules binding, loaded on the first
  // native schedule hold.
  'runtimePanelSchedules.js',
  'planMarkdown.js',
  'commands.js',
  // M124 remote (D240): the HTTPS endpoint and its OAuth server, loaded by `mcp serve-http` and `mcp client`.
  'connectorRemote.js',
  // Lazy shared method factory; receiver qualification still refuses headless hosts.
  'devices.js',
  // RLF-DEVICES: beside devices.js, which the agent never loads; the maker
  // executors run only in the editor host.
  'maker.js',
  'acpQuestions.js',
  'acpPlaybook.js',
  'acpWatchdog.js',
  'runtimeQuestions.js',
  'runtimeAccounts.js',
  'packsVerify.js',
  // M110os RLF-MUSESETUP: the first-boot setup server, loaded when the
  // first boot runs it.
  'nodeSetup.js',
  // M111 lane OB: the node crash hook, loaded at node CLI startup.
  'nodeCrashHook.js',
  // CC-INT10 (D6): the Diagnostics payload schema the catalog requires.
  'nodeDiagnostics.js',
  'vaultRuntime.js',
  // RLF-M109: the runtime key-store migration chunk, loaded by
  // vaultRuntime.js on the first unlock edge.
  'vaultRuntimeMigration.js',
  'vaultPolicy.js',
  'vaultExecHost.js',
  'planSnapshot.js',
  'accountPaid.js',
  'questionNotes.js',
  'approvalModes.js',
  // M103 (D83): the runtime maker host, its hardware guard and shell, and
  // the shared maker schemas the companion page validates with.
  'runtimeMaker.js',
  'runtimeMakerPanel.js',
  'hardwareGuard.js',
  'makerContracts.js',
  'hardwareShell.js',
  'mcpPool.js',
  'exec.js',
  // RLTESTDRIVE item 5: the live list read headless refresh on use loads.
  'providerList.js',
  'execGuard.js',
  'modelApiCodeIntel.js',
  'structuredSchema.js',
  'fontsInstall.js',
  'scheduleBackground.js',
  'modelApi.js',
  'modelApiSessions.js',
  'museCode.js',
  'resourceAdmission.js',
  'resourceGovernor.js',
  'resourceGovernorWindows.js',
  'resourceProcess.js',
  'resourceJournal.js',
  'modelApiHooks.js',
  'modelApiMcp.js',
  'modelApiAcp.js',
  'modelApiShell.js',
  // The panel's turn checkpoints: the store every runtime conversation restores through.
  'checkpointStore.js',
  'modelApiInstructions.js',
  'mcpHeaders.js',
  'teamWorkerFence.js',
  'wireLegalFix.js',
  'productionMedia.js',
  'productionAudio.js',
  'runtimeMedia.js',
  'runtimeAccounting.js',
  'providerPolicy.js',
  'runtimeEngine.js',
  'modelApiBoundaries.js',
  'vault.js',
  'vaultBoundaries.js',
  'vaultStore.js',
  'vaultPosix.js',
  'vaultWindows.js',
  'vaultRuntime.js',
  'vaultActions.js',
  'vaultBroker.js',
  'vaultBrokerBindings.js',
  'vaultExec.js',
  'estimateContracts.js',
  'legalScan.js',
  'legalFix.js',
  'providers.js',
  'auth.js',
  'subscriptions.js',
  'subscriptionCommands.js',
  'configuredProviders.js',
  'credentialLease.js',
  'providerCatalog.json',
  'providerCatalog.js',
  // What's New's release notes for /whatsnew in ACP editors (M99): data the
  // agent reads beside its bundle, never code, so no lazy-registry row.
  'whatsNew.json',
  'media.js',
  'reviewer.js',
  'modelEfforts.js',
  'judgeP2.js',
  'judgeSources.js',
  'judgeLint.js',
  'judgeHook.js',
  'judgeLocal.js',
  'judgeUses.js',
  'judgeServe.js',
  'judgeSetup.js',
  // M125 lane W: the judged-models table the setup flow validates and
  // reads beside its bundle; data, never code, so no lazy-registry row.
  'judgeModels.json',
  'team.js',
  'teamHost.js',
  // M96's engine, native-creation and worker-operation chunks: headless
  // teams (M96b) reach them through teamHost.js and execTeam.js.
  'teamEngine.js',
  'teamFileIo.js',
  'teamCreate.js',
  'teamWorkerOps.js',
  'teamMerge.js',
  'execTeam.js',
  // RLF-ACPTEAM (M96b): the ACP sessions' team binding, loaded by serve --team.
  'acpTeam.js',
  'execLedgerLease.js',
  'teamRunners.js',
  'teamScheduler.js',
  // RLF-TEAMCORE (M96c): the window scheduler and checked landing load
  // through teamHost.js on their first team action.
  'teamWindow.js',
  'teamLanding.js',
  // RLF-TEAMFIT: Traffic loads through the runners runtime on its first
  // use.
  'teamTraffic.js',
  // The `team` MCP server: the VS Code window's, and an ACP team's for its
  // Muse Code orchestrator (RLF-ACPTEAM), loaded on the first such session.
  'teamMcp.js',
  // RLF-TEAMWORKERS: the Muse Code and external-agent worker ports load through
  // the team host on the first such task (an ACP team binds them with its host).
  'teamProcess.js',
  'schedules.js',
  'scheduleDelivery.js',
  'foreignHooks.js',
  'hookRuntime.js',
  'modelApiTools.js',
  // RLLIMITS: byte-range read_file/edit_file, loaded on the first range call.
  'modelApiFileRange.js',
  'toolRange.js',
  'modelApiVerify.js',
  'modelApiImage.js',
  // M125: the B1 hold, the tool calls' run and the fast judge, each loaded on first use.
  'modelApiB1.js',
  'modelApiToolRun.js',
  'modelApiFast.js',
  'recorder.js',
  'reporting.js',
  'reportingNetwork.js',
  'reportInputs.js',
  'playbookSchedulesInputs.js',
  'reportingDestinations.js',
  'reference.js',
  'uiText.js',
  'uiTextRuntime.js',
  'uiTextHooks.js',
  'uiTextSurfaces.js',
  'uiTextDesktop.js',
  'uiTextMedia.js',
  'uiTextSettings.js',
  'extensionHooks.js',
  'validation.js',
  'validationSchema.js',
  'wire.js',
  'searchWorker.js',
  'pageWorker.js',
  'imageResizeWorker.js',
  'usageService.js',
  'usageExport.js',
  'usageCompanion.js',
  'voiceCompanion.js',
  'webFetch.js',
  'pluginHooks.js',
]
