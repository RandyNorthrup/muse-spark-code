# M129 — OpenSSF Silver coverage lift (real-code unit batches)

Baseline: weekly coverage run `47766134952` (`56.94%` merged lines: `109,835 / 192,912`).
All suites below run real production modules over real temporary filesystems, real `git`
repositories, real durable journals, and real PNG/PDF/MP4 bytes — zero `vi.mock`, zero fake
timers, zero stand-in modules, and zero vault/credential-store suites touched.

## Batch 1 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                         | Production target(s)                                     | Baseline lines         | Measured after                                      | Tests    |
| --------------------------------------------- | -------------------------------------------------------- | ---------------------- | --------------------------------------------------- | -------- |
| `test/unit/agentImportWorkflow.test.ts`       | `src/core/import/agentImport.ts`, `src/host/importIo.ts` | `18.1%` (`673` missed) | `84.54%` (`81.76%` `importIo.ts`)                   | 9 passed |
| `test/unit/deviceReceiverWorkflow.test.ts`    | `src/host/devices/deviceReceiver.ts`                     | `0.0%` (`362` missed)  | `87.29%`                                            | 6 passed |
| `test/unit/uiStateTransitions.test.ts`        | `src/webview/state/uiState.ts`                           | `47.5%` (`438` missed) | `49.94%` standalone across targeted uncovered cases | 6 passed |
| `test/unit/replayMediaWorkflow.test.ts`       | `src/core/media/replayMedia.ts`                          | `10.1%` (`303` missed) | `95.54%`                                            | 2 passed |
| `test/unit/runtimeGitAdapterWorkflow.test.ts` | `src/runtime/panel/git/adapter.ts`                       | `27.8%` (`402` missed) | `56.91%` standalone over real `git` repos           | 3 passed |

## Rule-3 red/green drill receipts (2026-12-09)

Each drill mutated one real production guard, ran its owning test file, observed `RED_EXIT=1`,
and restored the production file byte-exact (verified by SHA-256).

- **D1 (`src/core/import/agentImport.ts`):** disabled `personalToProject` refusal in
  `exposureRefusal` -> `test/unit/agentImportWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `50305ad7e335…`.
- **D2 (`src/host/devices/deviceReceiver.ts`):** disabled paused guard in `DeviceReceiver.dispatch`
  -> `test/unit/deviceReceiverWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `27c739c6348f…`.
- **D3 (`src/webview/state/uiState.ts`):** set `hasMovedOn: false` in `case 'approvalMovedOn'` ->
  `test/unit/uiStateTransitions.test.ts` failed (`RED_EXIT=1`); restored SHA-256 `707318afe47c…`.
- **D4 (`src/core/media/replayMedia.ts`):** disabled closed-session guard in `ReplayMedia.prepare`
  -> `test/unit/replayMediaWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `6ac41712ae47…`.
- **D5 (`src/runtime/panel/git/adapter.ts`):** suppressed `UI_TEXT.gitCredentialMasked` notice in
  `answerCommitRefusal` -> `test/unit/runtimeGitAdapterWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `22d6fc80b6c0…`.

## Batch 2 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                      | Production target(s)                                                              | Baseline lines         | Measured after                                                   | Tests    |
| ------------------------------------------ | --------------------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------- | -------- |
| `test/unit/paidFeaturesWorkflow.test.ts`   | `src/core/paid/paidFeatures.ts`                                                   | `2.1%` (`237` missed)  | `100.00%` (`100%` funcs)                                         | 4 passed |
| `test/unit/composerInteractions.test.tsx`  | `src/webview/components/Composer.tsx`                                             | `2.1%` (`413` missed)  | `83.88%`                                                         | 5 passed |
| `test/unit/museVoiceWorkflow.test.ts`      | `src/core/voice/museVoice.ts`                                                     | `13.1%` (`338` missed) | `86.63%`                                                         | 4 passed |
| `test/unit/schedulesEntryWorkflow.test.ts` | `src/core/backends/modelapi/schedulesEntry.ts`                                    | `6.3%` (`253` missed)  | `65.18%` (over real `createFileScheduleStore` & `fileContextIo`) | 3 passed |
| `test/unit/bottomPanelUi.test.tsx`         | `src/webview/desktop/panel/BottomPanel.tsx`, `OutputView.tsx`, `ProblemsView.tsx` | `0.0%` (`320` missed)  | `76.56%` (`68.75%` Output, `50.00%` Problems)                    | 4 passed |

### Batch 2 Rule-3 red/green drill receipts (2026-12-09)

- **D6 (`src/core/paid/paidFeatures.ts`):** removed `isTeamAvailable()` check for `teamWorkers` in
  `PaidFeatureGate.isOn` -> `test/unit/paidFeaturesWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `714f1cdbab41…`.
- **D7 (`src/webview/components/Composer.tsx`):** disabled `isPrivateFileName(name)` refusal in
  `attachFiles` -> `test/unit/composerInteractions.test.tsx` failed (`RED_EXIT=1`); restored
  SHA-256 `a9e3b1be0ba6…`.
- **D8 (`src/core/voice/museVoice.ts`):** disabled `MUSE_VOICE_IDLE_ERROR` mapping in
  `MuseVoiceStream.onText` -> `test/unit/museVoiceWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `93e4f545425a…`.
- **D9 (`src/core/backends/modelapi/schedulesEntry.ts`):** disabled `isSideChat` guard in
  `ModelApiSchedules.createSchedule` -> `test/unit/schedulesEntryWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `88c916070b3e…`.
- **D10 (`src/webview/desktop/panel/BottomPanel.tsx`):** removed `onCancel()` on Escape in
  `ExitConfirmDialog` -> `test/unit/bottomPanelUi.test.tsx` failed (`RED_EXIT=1`); restored
  SHA-256 `1cf038a7f976…`.

## Batch 3 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                     | Production target(s)                                                                    | Baseline lines         | Measured after                                                                                | Tests    |
| ----------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------- | -------- |
| `test/unit/judgeProvidersRun.test.ts`     | `src/core/judge/providers/run.ts`                                                       | `2.0%` (`291` missed)  | `95.95%` (`100%` funcs, using real captured Ollama fixture `localJudgeCapture.json`)          | 9 passed |
| `test/unit/bestOfNRunnerWorkflow.test.ts` | `src/core/bestOfN/bestOfNRunner.ts`                                                     | `18.5%` (`325` missed) | `81.70%` (`96.29%` funcs, over real temporary `git` repos/worktrees and `BestOfNCoordinator`) | 3 passed |
| `test/unit/toolIoWorkflow.test.ts`        | `src/host/backend/toolIo.ts`, `src/host/backend/toolRangeIo.ts`                         | `53.7%` (`247` missed) | `70.41%` (`76.92%` `toolRangeIo.ts`, over real files, WAV/PDF sniff, Node/shell/hook procs)   | 8 passed |
| `test/unit/desktopAppWorkflow.test.tsx`   | `src/webview/desktop/DesktopApp.tsx`, `desktop/app/{files,layoutStore,output,problems}` | `0.0%` (`507` missed)  | `61.53%` standalone over real `LayoutStore`, `files.ts`, `ProblemsStore`, and `OutputStore`   | 3 passed |
| `test/unit/hooksDispatchWorkflow.test.ts` | `src/core/backends/modelapi/hooks.ts`                                                   | `57.6%` (`266` missed) | `57.48%` standalone (`70.96%` funcs, over real `fileContextIo`, `createToolIo`, Node hooks)   | 4 passed |

### Batch 3 Rule-3 red/green drill receipts (2026-12-09)

- **D11 (`src/core/judge/providers/run.ts`):** disabled `isValidPriceCard(pricing.card)` guard in
  `byoPriceFingerprint` -> `test/unit/judgeProvidersRun.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `c23e07975de7…`.
- **D12 (`src/core/bestOfN/bestOfNRunner.ts`):** disabled `status !== '' || head !== run.baseRef || hasDirtyEditors()`
  guard in `BestOfNRunner.take` -> `test/unit/bestOfNRunnerWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `7d8c8b98310c…`.
- **D13 (`src/host/backend/toolIo.ts`):** disabled `command.includes('secret://')` guard in
  `createToolIo.runShell` -> `test/unit/toolIoWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `2746695dbdf7…`.
- **D14 (`src/webview/desktop/DesktopApp.tsx`):** disabled `setLayoutNotice(UI_TEXT.desktop.workbenchLayoutUnreadable)`
  on `ZodError` in `DesktopApp` -> `test/unit/desktopAppWorkflow.test.tsx` failed (`RED_EXIT=1`);
  restored SHA-256 `9a77ae9a0f9a…`.
- **D15 (`src/core/backends/modelapi/hooks.ts`):** disabled exit-code-2 block handling in
  `parseHookAnswer` -> `test/unit/hooksDispatchWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `d66ebbf2d7c6…`.

## Batch 4 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                           | Production target(s)                       | Baseline lines         | Measured after                                                                              | Tests    |
| ----------------------------------------------- | ------------------------------------------ | ---------------------- | ------------------------------------------------------------------------------------------- | -------- |
| `test/unit/authServiceWorkflow.test.ts`         | `src/host/auth/authService.ts`             | `0.0%` (`321` missed)  | `81.91%` (`92.72%` funcs, over real `CliAccount`, temp `auth.json`, Map `SecretStore`)      | 5 passed |
| `test/unit/agentImportCommandsWorkflow.test.ts` | `src/host/commands/agentImportCommands.ts` | `0.0%` (`322` missed)  | `68.94%` (`96.00%` funcs, over real `fileImportIo`, `fileImportWriter`, temp disk files)    | 3 passed |
| `test/unit/watchdogCommandWorkflow.test.ts`     | `src/runtime/watchdog/command.ts`          | `7.8%` (`200` missed)  | `71.88%` (`90.69%` funcs, over real `createWatchdogStore(createNodeScheduleFs(...))`)       | 2 passed |
| `test/unit/paidConsentWorkflow.test.ts`         | `src/core/paid/paidConsent.ts`             | `29.9%` (`218` missed) | `84.88%` (`93.61%` funcs, over real `PaidUseConsent`, `PaidAuthority`, schedule paid scope) | 2 passed |
| `test/unit/devicePairingWorkflow.test.ts`       | `src/host/devices/devicePairing.ts`        | `1.5%` (`198` missed)  | `90.54%` (`95.00%` funcs, over real `DeviceStore`, `DeviceSecrets`, real device crypto)     | 2 passed |

### Batch 4 Rule-3 red/green drill receipts (2026-12-09)

- **D16 (`src/host/auth/authService.ts`):** forced `'keyRefused'` instead of
  `MODEL_API_KEY_PATTERN.test(key.trim()) ? 'keyRefused' : 'keyInvalid'` ->
  `test/unit/authServiceWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256 `f449e75ca12a…`.
- **D17 (`src/host/commands/agentImportCommands.ts`):** disabled `if (isOpen)` re-entry guard in
  `createImportGate` -> `test/unit/agentImportCommandsWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `0de852fe97d2…`.
- **D18 (`src/runtime/watchdog/command.ts`):** forced `requiresWatchdogGitHub` to return `false` ->
  `test/unit/watchdogCommandWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256 `6009daddf620…`.
- **D19 (`src/core/paid/paidConsent.ts`):** disabled `consent.modelId !== identity.modelId` check in
  `scheduleConsentFailure` -> `test/unit/paidConsentWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `9dd6251087de…`.
- **D20 (`src/host/devices/devicePairing.ts`):** disabled stale `grantRevision` check in
  `DevicePairing.grant` -> `test/unit/devicePairingWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `571036215e2e…`.

## Batch 5 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                       | Production target(s)                          | Baseline lines         | Measured after                                                                                | Tests    |
| ------------------------------------------- | --------------------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------- | -------- |
| `test/unit/toolRowUi.test.tsx`              | `src/webview/components/ToolRow.tsx`          | `0.0%` (`180` missed)  | `63.33%` (shell/bg/stop, JSON `patchDocument`, diffs, file range, paid/outcome rendering)     | 3 passed |
| `test/unit/scheduleSurfaceUi.test.tsx`      | `src/webview/schedules/ScheduleSurface.tsx`   | `0.0%` (`172` missed)  | `72.09%` (over real disk-backed `ScheduleEngine`, `ScheduleEditor`, `ScheduleCard`, timeline) | 2 passed |
| `test/unit/gooeyMenuContentUi.test.tsx`     | `src/webview/components/GooeyMenuContent.tsx` | `0.0%` (`163` missed)  | `94.47%` (`97.43%` funcs, keyboard nav, nested bursts, hidden-anchor dismiss, focus restore)  | 2 passed |
| `test/unit/hookHandlersWorkflow.test.ts`    | `src/core/backends/modelapi/hookHandlers.ts`  | `0.0%` (`151` missed)  | `80.79%` (`100.00%` funcs, HTTP/MCP/paid-model security guards + real `parseHookAnswer`)      | 3 passed |
| `test/unit/resourceJournalWorkflow.test.ts` | `src/core/usage/resourceJournal.ts`           | `46.1%` (`194` missed) | `83.33%` (`86.44%` funcs, over real `NodeUsageFs`, live minutes, rollups, torn tails, delete) | 1 passed |

### Batch 5 Rule-3 red/green drill receipts (2026-12-09)

- **D21 (`src/webview/components/ToolRow.tsx`):** disabled `onMoveToBackground(entry.id)` click
  handler -> `test/unit/toolRowUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256 `eac609c18be1…`.
- **D22 (`src/webview/schedules/ScheduleSurface.tsx`):** cleared `setError(UI_TEXT.scheduleV2.editor.loadFailed)`
  -> `test/unit/scheduleSurfaceUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256 `8062a183d551…`.
- **D23 (`src/webview/components/GooeyMenuContent.tsx`):** removed `item.disabled === true` guard
  in `select` -> `test/unit/gooeyMenuContentUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `a91fc1356651…`.
- **D24 (`src/core/backends/modelapi/hookHandlers.ts`):** disabled `config.source !== 'user'` check
  in `runHttpHandler` -> `test/unit/hookHandlersWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `49e7e9b32763…`.
- **D25 (`src/core/usage/resourceJournal.ts`):** disabled `!Number.isFinite(reset)` fail-closed
  guard in `ResourceJournal.read` -> `test/unit/resourceJournalWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `c0b4c561bddc…`.

## Batch 6 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                        | Production target(s)                           | Baseline lines | Measured after                                                                                 | Tests    |
| -------------------------------------------- | ---------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------- | -------- |
| `test/unit/questionRegistryWorkflow.test.ts` | `src/core/questions/registry.ts`               | `49.8%`        | `86.79%` (`89.39%` funcs, over real disk `createQuestionStore`, late answers, timeouts, sweep) | 1 passed |
| `test/unit/extensionHooksWorkflow.test.ts`   | `src/core/backends/modelapi/extensionHooks.ts` | `56.6%`        | `66.85%` (`81.35%` funcs, over real `.muse/spark-hooks.json`, `headlessToolIo`, Node procs)    | 2 passed |
| `test/unit/modelApiToolsWorkflow.test.ts`    | `src/core/backends/modelapi/tools.ts`          | `52.9%`        | `55.31%` standalone (over real `headlessToolIo`, temp workspace files, native shell command)   | 2 passed |
| `test/unit/transcriptUi.test.tsx`            | `src/webview/components/Transcript.tsx`        | `40.1%`        | `58.10%` standalone (full item kinds, approvals, queued cards, plan actions, report/restart)   | 1 passed |
| `test/unit/mediaConvertWorkflow.test.ts`     | `src/core/media/convert.ts`                    | `21.3%`        | `39.32%` (real PNG/PDF/WAV/MP4 checks, trusted-path fail-closed guards, streaming conversion)  | 2 passed |

### Batch 6 Rule-3 red/green drill receipts (2026-12-09)

- **D26 (`src/core/questions/registry.ts`):** disabled `raw === undefined && entry.state !== 'waiting'`
  guard in `QuestionRegistry.answer` -> `test/unit/questionRegistryWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `af63d59ace13…`.
- **D27 (`src/core/backends/modelapi/extensionHooks.ts`):** disabled `HOOK_FILE_CHANGED_DEBOUNCE_MS`
  throttle check in `createFileChangedThrottle` -> `test/unit/extensionHooksWorkflow.test.ts`
  failed (`RED_EXIT=1`); restored SHA-256 `995550b140c3…`.
- **D28 (`src/core/backends/modelapi/tools.ts`):** disabled wrong-platform shell guard
  `name !== shellToolFor(context.platform).name` in `executeTool` ->
  `test/unit/modelApiToolsWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `ecf553cd7113…`.
- **D29 (`src/webview/components/Transcript.tsx`):** disabled `onSavePlan(entryId)` click handler ->
  `test/unit/transcriptUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256 `06584b3e2929…`.
- **D30 (`src/core/media/convert.ts`):** disabled `options.trustedPath === undefined` fail-closed
  guard -> `test/unit/mediaConvertWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `c4441bd8fe41…`.

## Batch 7 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                           | Production target(s)                                                  | Baseline lines         | Measured after                                                                                          | Tests    |
| ----------------------------------------------- | --------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/fileScheduleStoreWorkflow.test.ts`   | `src/host/backend/fileScheduleStore.ts`                               | `15.7%` (`150` missed) | `89.88%` (`92.85%` funcs, real disk `wx` claims, retention cleanup, crash fallback, migration seals)    | 2 passed |
| `test/unit/acpQuestionDeferralWorkflow.test.ts` | `src/acp/questionDeferral.ts`, `src/runtime/questions/acpRegistry.ts` | `0.0%` (`181` missed)  | `67.95%` (`80.76%` funcs; `acpRegistry.ts` `87.91%`, real disk `QuestionStore` + `ModelApiHost`)        | 1 passed |
| `test/unit/configuredProvidersWorkflow.test.ts` | `src/core/providers/configured.ts`                                    | `51.1%` (`310` missed) | `21.29%` standalone across pure helpers, PKCE/paid-test fail-closed guards, and real disk config files  | 2 passed |
| `test/unit/judgeEntryWorkflow.test.ts`          | `src/host/judge/judgeEntry.ts`                                        | `1.5%` (`256` missed)  | `36.15%` (real `PaidFeatureGate`/`PaidUseConsent`/`PaidUsage`, workspace scope gaps, panel snapshots)   | 1 passed |
| `test/unit/appPanelWorkflow.test.tsx`           | `src/webview/App.tsx`                                                 | `31.1%` (`918` missed) | `39.90%` standalone (`modelLabelFor`, `!shell`, `/hook run`, `/review`, `/playback`, `/goal`, approval) | 2 passed |

### Batch 7 Rule-3 red/green drill receipts (2026-12-09)

- **D31 (`src/host/backend/fileScheduleStore.ts`):** disabled `current.fingerprint !== entry.fingerprint`
  check in `removeVerified` -> `test/unit/fileScheduleStoreWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `5409db357c52…`.
- **D32 (`src/acp/questionDeferral.ts`):** disabled `open.length === 0` empty-list return in
  `AcpQuestionDeferral.list` -> `test/unit/acpQuestionDeferralWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `cbb537d489f8…`.
- **D33 (`src/core/providers/configured.ts`):** disabled `reroute.active` branch in
  `rerouteScanLabel` -> `test/unit/configuredProvidersWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `7348395de1ca…`.
- **D34 (`src/host/judge/judgeEntry.ts`):** disabled `JUDGE_SCOPE_LOG` warning in `scopeGap` ->
  `test/unit/judgeEntryWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256 `9e410246cfe2…`.
- **D35 (`src/webview/App.tsx`):** disabled `state.auth.status === 'checking'` branch in
  `modelLabelFor` -> `test/unit/appPanelWorkflow.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `0121cdb6f802…`.

## Batch 8 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                        | Production target(s)                                                                            | Baseline lines          | Measured after                                                                                                                    | Tests    |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/usageAppUi.test.tsx`              | `src/webview/usage/UsageApp.tsx`, `webview/usage/{Header,KpiTiles,Breakdown,Features,charts/*}` | `0.0%` (`1,400+` lines) | `UsageApp` `72.46%`, `webview/usage` `40.35%`, `webview/usage/charts` `77.12%` (over real `createUsageService` + disk journal)    | 1 passed |
| `test/unit/usageDialogUi.test.tsx`           | `src/webview/components/UsageDialogContent.tsx`                                                 | `0.0%` (`101` missed)   | `65.34%` (subscription windows, insights day/week toggle, uploaded files delete/delete-all, paid ask-again, dashboard/close)      | 1 passed |
| `test/unit/devicesViewUi.test.tsx`           | `src/webview/models/sections/agents/{DevicesApp,DevicesView,DeviceCard}.tsx`                    | `0.0%` (`224+` missed)  | `DevicesApp` `58.82%`, `DevicesView` `60.65%`, `DeviceCard` `45.76%` (real `devicesReady` handshake, validated `deviceRequest`)   | 2 passed |
| `test/unit/modelsWizardUi.test.tsx`          | `src/webview/models/Wizard.tsx`                                                                 | `7.7%` (`120` missed)   | `45.38%` (`pick-provider`, `configure`, `test`, `models`, `privacy`, `suggestions`, `confirm`, `done` steps and message dispatch) | 1 passed |
| `test/unit/backgroundTargetWorkflow.test.ts` | `src/host/schedules/backgroundTarget.ts`                                                        | `13.0%` (`154` missed)  | `28.81%` (real `ScheduleAgentSession` over real `ModelApiHost` `savedSession`, idle waits, steer/send/closed guards)              | 1 passed |

### Batch 8 Rule-3 red/green drill receipts (2026-12-09)

- **D36 (`src/webview/usage/UsageApp.tsx`):** removed initial `host.post({ type: 'usage/ready' })`
  handshake -> `test/unit/usageAppUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `7dcea6a58d8f…`.
- **D37 (`src/webview/components/UsageDialogContent.tsx`):** disabled `onForgetPaidUse` callback
  forwarding -> `test/unit/usageDialogUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `5d0dd9a9f557…`.
- **D38 (`src/webview/models/sections/agents/DevicesView.tsx`):** disabled `!explicitSetup` hide
  guard when disabled -> `test/unit/devicesViewUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `9a7dbf2d60e5…`.
- **D39 (`src/webview/models/Wizard.tsx`):** removed `providers/wizard` `cancel` post in
  `cancelWizard` -> `test/unit/modelsWizardUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `3085f89a16e2…`.
- **D40 (`src/host/schedules/backgroundTarget.ts`):** disabled `this.isRunning()` guard in
  `ScheduleAgentSession.send` -> `test/unit/backgroundTargetWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `c94bb3c8fef2…`.

## Batch 9 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                              | Production target(s)                                                                                 | Baseline lines                               | Measured after                                                                                                                               | Tests    |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/conversationControllerWorkflow.test.ts` | `src/host/conversation/conversationController.ts`, `src/core/backends/modelapi/ModelApiHost.ts`      | `27.9%` / `35.3%` (`4,041` / `4,452` missed) | `19.33%` / `19.06%` standalone (real `conversationPanel` + `modelApiRig` + disk sessions: list/resume/rename/archive/fork/delete/skills/etc) | 2 passed |
| `test/unit/providersSectionUi.test.tsx`            | `src/webview/models/ProvidersSection.tsx`                                                            | `5.0%` (`96` missed)                         | `80.19%` (empty, subscriptions bar, undo removals, unavailable/subscription/API-key rows, usage, test states, edit form, import preview)     | 2 passed |
| `test/unit/gitPanelUi.test.tsx`                    | `src/webview/components/GitPanel.tsx`, `src/webview/state/gitState.ts`                               | `0.0%` (`84` missed) / `gitState`            | `GitPanel` `96.42%` (`96.66%` funcs), `gitState` `44.44%` (hold card, device-flow card, PR strips, commit & PR forms + draft reducers)       | 2 passed |
| `test/unit/playbookPanelUi.test.tsx`               | `src/webview/playbook/{PlaybookPanel,PlaybookMap}.tsx`, `src/runtime/playbook/command.ts`            | `0.0%` (`94` / `65` missed)                  | `PlaybookMap` `100.00%`, `PlaybookPanel` `94.68%` (`100%` funcs), `command.ts` `88.37%` (`100%` funcs)                                       | 3 passed |
| `test/unit/referencePageUi.test.tsx`               | `src/webview/components/{ReferencePage,ReportDialog}.tsx`, `src/webview/sharing/ChatShareDialog.tsx` | `0.0%` (`83` / `68` / `80` missed)           | `ReferencePage` `95.18%`, `ReportDialog` `94.11%` (`100%` funcs), `ChatShareDialog` `81.25%` (real `referenceModel()` + `ChatShareRelease`)  | 3 passed |

### Batch 9 Rule-3 red/green drill receipts (2026-12-09)

- **D41 (`src/host/conversation/conversationController.ts`):** disabled `this.session?.sessionId !== sessionId`
  guard in `canSendNow` -> `test/unit/conversationControllerWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `a915f752e412…`.
- **D42 (`src/webview/models/ProvidersSection.tsx`):** removed `providers/export` post in footer button ->
  `test/unit/providersSectionUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256 `a61bddaa2501…`.
- **D43 (`src/webview/components/GitPanel.tsx`):** removed `onAction('trustWorktree')` in `HoldCard` ->
  `test/unit/gitPanelUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256 `765e0c9221ef…`.
- **D44 (`src/webview/playbook/PlaybookPanel.tsx`):** disabled `setError(!parsed.success)` validation
  in `RuleSetting` -> `test/unit/playbookPanelUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `6ae425ad42a8…`.
- **D45 (`src/webview/components/ReferencePage.tsx`):** removed `postMessage({ type: 'readReference' })`
  on mount -> `test/unit/referencePageUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `d8fbda0ec490…`.

## Batch 10 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                            | Production target(s)                                                                                              | Baseline lines         | Measured after                                                                                                                                   | Tests    |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `test/unit/extensionHooksRunnerWorkflow.test.ts` | `src/host/extensionHooksRunner.ts`                                                                                | `0.0%` (`99` missed)   | `91.91%` (`100.00%` funcs; real disk `.muse/spark-hooks.json` & `.muse/settings.json` + real `headlessToolIo` Node hook processes)               | 1 passed |
| `test/unit/browserCanariesWorkflow.test.ts`      | `src/core/browser/canaries.ts`                                                                                    | `11.0%` (`88` missed)  | `96.93%` (`97.43%` funcs; real Node loopback HTTP/TCP/UDP fixture + `phasePlan` + `phaseVerdict`)                                                | 1 passed |
| `test/unit/resourceWindowWorkflow.test.ts`       | `src/host/resources/resourceWindow.ts`, `src/host/resources/resourceStatus.ts`                                    | `0.0%` (`125` missed)  | `91.20%` (`resourceWindow.ts`), `73.33%` (`resourceStatus.ts`, real `ResourceGovernor` + `createResourceWindow`)                                 | 1 passed |
| `test/unit/modelsAndResourcesUi.test.tsx`        | `src/webview/resources/ResourceSurface.tsx`, `SignIn.tsx`, `models/components/DataTable.tsx`, `ModelsSection.tsx` | `0.0%` (`256+` missed) | `ResourceSurface` `97.26%`, `SignIn` `94.11%`, `DataTable` `94.00%` (`100%` funcs), `ModelsSection` `90.16%`                                     | 3 passed |
| `test/unit/chatDialogsAndCardsUi.test.tsx`       | `ElicitationCard`, `PlanUi`, `PromptLibrary`, `SessionBoardDialog`, `GoalPanel`, `ReviewPane`, `BestOfNDialog`    | `0.0%` (`390+` missed) | `ElicitationCard` `86.53%`, `PlanUi` `84.61%`, `PromptLibrary` `79.31%`, `SessionBoardDialog` `76.31%`, `GoalPanel` `75.86%`, `ReviewPane` `75%` | 2 passed |

### Batch 10 Rule-3 red/green drill receipts (2026-12-09)

- **D46 (`src/host/extensionHooksRunner.ts`):** disabled `this.isTabConfigurationInvalid` guard
  in `tabHookState` -> `test/unit/extensionHooksRunnerWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `b047dec41dc9…`.
- **D47 (`src/core/browser/canaries.ts`):** disabled `fixture.authorizations > 0` sign-in check in
  `phaseVerdict` -> `test/unit/browserCanariesWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `cf7c9ddfc627…`.
- **D48 (`src/host/resources/resourceWindow.ts`):** disabled `!status.settings.enabled` governor
  shutdown guard -> `test/unit/resourceWindowWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `9b296c65ec5f…`.
- **D49 (`src/webview/resources/ResourceSurface.tsx`):** removed `resourcePull` request on open
  -> `test/unit/modelsAndResourcesUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `6ff258d1f12e…`.
- **D50 (`src/webview/components/BestOfNDialog.tsx`):** removed `onStart(prompt.trim(), attempts, ceiling)`
  dispatch on submit -> `test/unit/chatDialogsAndCardsUi.test.tsx` failed (`RED_EXIT=1`);
  restored SHA-256 `a55fa81ecf8b…`.

## Batch 11 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                           | Production target(s)                                                                                                    | Baseline lines         | Measured after                                                                                                                                              | Tests    |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/promptCommandsWorkflow.test.ts`      | `src/host/prompts/promptCommands.ts`                                                                                    | `0.0%` (`145` missed)  | `98.62%` (`100%` funcs; over real disk `PromptStore`, `PromptLibrary`, `PromptImporter`, `PromptSharer`)                                                    | 2 passed |
| `test/unit/reportingAndJudgeSetupUi.test.tsx`   | `ReportApp.tsx`, `DestinationPicker.tsx`, `JudgeSetupApp.tsx`, `judgeSetup/steps.tsx`                                   | `0.0%` (`178+` missed) | `ReportApp` `100.00%`, `DestinationPicker` `100.00%`, `steps.tsx` `100.00%`, `JudgeSetupApp` `97.67%` (`100%` funcs)                                        | 3 passed |
| `test/unit/usageLimitsAndAccountsUi.test.tsx`   | `LimitsSection.tsx`, `BurnLine.tsx`, `StepLines.tsx`, `AccountsSurface.tsx`, `CompanionMedia.tsx`                       | `0.0%` (`300+` missed) | `LimitsSection` `98.36%`, `BurnLine` `100.00%`, `StepLines` `83.33%`, `AccountsSurface` `89.83%` (real `AccountsPanelHandler`), `CompanionMedia` `92.56%`   | 3 passed |
| `test/unit/fallbacksAndPresentationUi.test.tsx` | `fallbacks/{services,SettingsPage,DiffPage,ManagerPage,Walkthrough,Dialog,Picker,StatusStrip,Toasts}`, `presentation/*` | `0.0%` (`400+` missed) | `SettingsPage`/`Dialog`/`StatusStrip`/`Toasts`/`Walkthrough` `100%`, `PlanPage` `94.73%`, `RoleTrafficPage` `89.47%`, `DiffPage` `88.88%`, `services` `73%` | 3 passed |
| `test/unit/toolBodiesAndPopoverUi.test.tsx`     | `src/webview/components/ToolBodies.tsx`, `PopoverMenu.tsx`, `src/webview/desktop/panel/ProblemsView.tsx`                | `0.0%` (`149+` missed) | `ProblemsView` `100.00%`, `ToolBodies` `98.14%` (`100%` funcs), `PopoverMenu` `96.49%` (`100%` funcs)                                                       | 3 passed |

### Batch 11 Rule-3 red/green drill receipts (2026-12-09)

- **D51 (`src/host/prompts/promptCommands.ts`):** disabled assistant/non-own message refusal in
  `promptContextText` -> `test/unit/promptCommandsWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `deb4df8fdb17…`.
- **D52 (`src/webview/reporting/ReportApp.tsx`):** removed initial `bridge.post({ type: 'reportingReady' })`
  handshake -> `test/unit/reportingAndJudgeSetupUi.test.tsx` failed (`RED_EXIT=1`); restored
  SHA-256 `078f5a84bae1…`.
- **D53 (`src/webview/usage/LimitsSection.tsx`):** disabled `budget.stopped` warning banner ->
  `test/unit/usageLimitsAndAccountsUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `4ff923f5b914…`.
- **D54 (`src/webview/fallbacks/services.tsx`):** disabled `isDisposed` guard in `request` ->
  `test/unit/fallbacksAndPresentationUi.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `3f1927193b30…`.
- **D55 (`src/webview/components/ToolBodies.tsx`):** disabled empty `cron_list` `scheduleNone`
  branch in `ScheduleBody` -> `test/unit/toolBodiesAndPopoverUi.test.tsx` failed (`RED_EXIT=1`);
  restored SHA-256 `63fdd119f5d3…`.

## Batch 12 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                            | Production target(s)                        | Baseline lines        | Measured after                                                                                                                                                   | Tests    |
| ------------------------------------------------ | ------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/teamMcpBridgeWorkflow.test.ts`        | `src/host/team/mcpBridge.ts`                | `21.1%` (`95` missed) | `90.83%` (`94.11%` funcs; real loopback HTTP JSON-RPC `TeamMcpBridge`, auth/scope/readOnly guards, real `ResourceRegistry`, `bridgeRunChecks`)                   | 2 passed |
| `test/unit/deviceWorkerHostWorkflow.test.ts`     | `src/host/devices/deviceWorkerHost.ts`      | `10.4%` (`86` missed) | `85.41%` (real `DeviceWorkerHost`, `selectDeviceWorkerDriver`, `admittedProcessLimit`, capacity/desktop-heap/refused/uncertain/cancel/win32)                     | 2 passed |
| `test/unit/nodeBackgroundIoWorkflow.test.ts`     | `src/runtime/schedules/nodeBackgroundIo.ts` | `13.4%` (`88` missed) | `81.18%` (real disk `nodeBackgroundFiles`, `waitForScheduleWake`, `beginScheduleWake` real Node child, `trustedBackgroundPath`, `verifyScheduleWake`)            | 2 passed |
| `test/unit/accountRequestWriterWorkflow.test.ts` | `src/core/accounts/requestWriter.ts`        | `0.7%` (`133` missed) | `74.62%` (real `AccountRequestWriter`/`AccountPool`/`AccountRequestJournal`/`AccountStore` + real `ModelApiClient`, promise & generator leases, paid guards)     | 2 passed |
| `test/unit/egressServerWorkflow.test.ts`         | `src/runtime/node/egress/server.ts`         | `1.1%` (`177` missed) | `53.03%` (real loopback TCP `startEgressServer` CONNECT framing `400`/`405`/`431`, `unknown-source`, `deny-policy`, `deny-private`, `deny-metadata`, `.invalid`) | 1 passed |

### Batch 12 Rule-3 red/green drill receipts (2026-12-09)

- **D56 (`src/host/team/mcpBridge.ts`):** disabled `caller.readOnly && !ref.isPinnedReadOnly` write
  guard -> `test/unit/teamMcpBridgeWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `898b8587f4a2…`.
- **D57 (`src/host/devices/deviceWorkerHost.ts`):** disabled `!Number.isSafeInteger(limit) || limit < 1`
  preflight guard in `admittedProcessLimit` -> `test/unit/deviceWorkerHostWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `b4bc1ab9f4c0…`.
- **D58 (`src/runtime/schedules/nodeBackgroundIo.ts`):** disabled non-win32 root-UID refusal in
  `verifyScheduleWake` -> `test/unit/nodeBackgroundIoWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `393697dc5f1a…`.
- **D59 (`src/core/accounts/requestWriter.ts`):** disabled `wasRateLimited && cost === null` zero-cost
  refund settlement -> `test/unit/accountRequestWriterWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `c249242a3eca…`.
- **D60 (`src/runtime/node/egress/server.ts`):** disabled `method !== 'CONNECT'` `405` refusal ->
  `test/unit/egressServerWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256 `efcdcd1779b2…`.

## Batch 13 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                             | Production target(s)                                                                       | Baseline lines          | Measured after                                                                                                                                               | Tests    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `test/unit/runtimeSharingWorkflow.test.ts`        | `src/runtime/sharing/sharingEntry.ts`, `src/runtime/sharing/commands.ts`, `acp/sharing.ts` | `2.1%` / `1.8%` (`248`) | `commands.ts` `82.30%`, `sharingEntry.ts` `66.42%` (`81.57%` funcs), `acp/sharing.ts` `85.00%` (`100%` funcs; real disk `PromptStore` + atomic file release) | 2 passed |
| `test/unit/reportSaveDestinationWorkflow.test.ts` | `src/core/reporting/destinations/save.ts`                                                  | `2.0%` (`97` missed)    | `93.93%` (`100%` funcs; real disk `reportSaveName` + `saveReport` manifest creation, retention pruning, foreign/tampered/revoked refusals)                   | 2 passed |
| `test/unit/museCodeAccountHomesWorkflow.test.ts`  | `src/core/backends/musecode/accountHomes.ts`                                               | `0.0%` (`97` missed)    | `96.90%` (`100%` funcs; `MuseCodeAccountHomes` prepare/login/observeUsage/read/invalidate + `recoverMuseCodeAccount` all choices)                            | 2 passed |
| `test/unit/legalFixPreviewsWorkflow.test.ts`      | `src/core/legal/fixPreviews.ts`, `src/core/legalFix.ts`, `src/shared/legalFix.ts`          | `3.0%` (`97` missed)    | `fixPreviews.ts` `95.00%` (`100%` funcs), `core/legalFix.ts` `93.93%` (`100%` funcs), `shared/legalFix.ts` `100.00%` (real disk files)                       | 1 passed |
| `test/unit/teamMeterWorkflow.test.ts`             | `src/core/team/teamMeter.ts`                                                               | `14.7%` (`93` missed)   | `100.00%` lines, `100.00%` funcs, `98.85%` branches (`TeamMeter`, `sumTeamTotals`, `settleTeamReservation`, `checkAndReserve`)                               | 2 passed |

### Batch 13 Rule-3 red/green drill receipts (2026-12-09)

- **D61 (`src/runtime/sharing/sharingEntry.ts`):** removed preview prefix in `runtimeAcpSharing`
  -> `test/unit/runtimeSharingWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `d470a2c93088…`.
- **D62 (`src/core/reporting/destinations/save.ts`):** disabled `throw new ReportSaveRefusedError()`
  on revoked grant in `saveReport` -> `test/unit/reportSaveDestinationWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `90f76577a62b…`.
- **D63 (`src/core/backends/musecode/accountHomes.ts`):** disabled `usedPercent >= 100` saturated
  window check in `MuseCodeAccountHomes.read` -> `test/unit/museCodeAccountHomesWorkflow.test.ts`
  failed (`RED_EXIT=1`); restored SHA-256 `7d020eee8f56…`.
- **D64 (`src/core/legal/fixPreviews.ts`):** disabled `while (this.stored.size > LEGAL_FIX_PREVIEWS_MAX)`
  eviction loop in `LegalFixPreviews.preview` -> `test/unit/legalFixPreviewsWorkflow.test.ts`
  failed (`RED_EXIT=1`); restored SHA-256 `78e8d30e6091…`.
- **D65 (`src/core/team/teamMeter.ts`):** disabled local cap preflight check in `checkAndReserve`
  -> `test/unit/teamMeterWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256 `be03bdfe97ae…`.

## Batch 14 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                               | Production target(s)                    | Baseline lines         | Measured after                                                                                                                                           | Tests    |
| --------------------------------------------------- | --------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/teamLedgerWorkflow.test.ts`              | `src/host/team/teamLedger.ts`           | `36.2%` (`127` missed) | `91.45%` (`93.33%` funcs; real disk `TeamLedger`, active-task retention, truncation/corruption quarantine, `ledgerEntryId` stability)                    | 2 passed |
| `test/unit/scheduleControlWorkflow.test.ts`         | `src/runtime/schedules/control.ts`      | `15.8%` (`101` missed) | `93.33%` (`89.47%` funcs; real `createNodeScheduleFs`/`ScheduleStore`/`AuthorityStore`/`Scheduler`/`ScheduleBackgroundCoordinator`, CRUD/paid/timeline)  | 1 passed |
| `test/unit/schedulePaidBindingWorkflow.test.ts`     | `src/host/schedules/paidBinding.ts`     | `0.8%` (`118` missed)  | `91.59%` (`100%` funcs; real `ScheduleStore`/`AuthorityStore`, all 8 consent cadences, once-claim CAS, quote shift refusal, live authority/pause fences) | 2 passed |
| `test/unit/systemOneJudgeGuardsWorkflow.test.ts`    | `src/core/judge/systemone/source.ts`    | `2.0%` (`150` missed)  | `83.00%` (`88.46%` funcs; real `createSystemOneJudgeSource`, confidential/unpaid/over-budget/HTTP/empty/timeout refusals and valid judge scoring)        | 2 passed |
| `test/unit/scheduleDeliveryBindingWorkflow.test.ts` | `src/host/schedules/deliveryBinding.ts` | `0.0%` (`128` missed)  | `50.00%` (`boundTarget.ts` `24.29%`; real `ModelApiHost`/`ScheduleStore`/`AuthorityStore`, event fencing, live target binding, duplicate/inactive/abort) | 1 passed |

### Batch 14 Rule-3 red/green drill receipts (2026-12-09)

- **D66 (`src/host/team/teamLedger.ts`):** disabled active-task protection in `TeamLedger.prune`
  -> `test/unit/teamLedgerWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256 `30f3b3029f02…`.
- **D67 (`src/runtime/schedules/control.ts`):** disabled `if (job.paused) continue` skip in
  `timeline` -> `test/unit/scheduleControlWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `d8a7d267b437…`.
- **D68 (`src/host/schedules/paidBinding.ts`):** disabled paused-schedule refusal in
  `createScheduleBilling` -> `test/unit/schedulePaidBindingWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `70ec7ec88f4a…`.
- **D69 (`src/core/judge/systemone/source.ts`):** disabled `confidential-refused` guard ->
  `test/unit/systemOneJudgeGuardsWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `a6d5f940cdbf…`.
- **D70 (`src/host/schedules/deliveryBinding.ts`):** disabled duplicate `pending.has(context.runId)`
  refusal -> `test/unit/scheduleDeliveryBindingWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `87d2b36cf97e…`.

## Batch 15 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                               | Production target(s)                                                                 | Baseline lines         | Measured after                                                                                                                                                   | Tests    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/remoteAccountPoolWorkflow.test.ts`       | `src/core/team/remotePool.ts`                                                        | `25.7%` (`124` missed) | `98.20%` (`100%` funcs, `89.65%` branches; `RemoteAccountPool` selection, busy-owner/fallback/manual pinning, vendor-limit/threshold cooldowns, `RemoteUsage`)   | 2 passed |
| `test/unit/runtimeScheduleDeliveryWorkflow.test.ts` | `src/runtime/schedules/delivery.ts`                                                  | `0.0%` (`113` missed)  | `71.68%` (`createRuntimeScheduleDelivery` over real `modelApiRig` + `AuthorityStore`, signed-out/duplicate/policy/paid-refusal/budget/abort & live prompt runs)  | 1 passed |
| `test/unit/browserRuntimeStoreWorkflow.test.ts`     | `src/host/browser/runtime/runtimeStore.ts`, `src/host/browser/runtime/zipExtract.ts` | `44.3%` (`122` missed) | `runtimeStore.ts` `76.71%` (`87.5%` funcs), `zipExtract.ts` `85.32%` (real stored ZIP download/verify/extract/inspect/remove, digest/size/consent/platform fail) | 1 passed |
| `test/unit/sshRunnerGuardsWorkflow.test.ts`         | `src/host/runners/sshRunner.ts`                                                      | `25.0%` (`198` missed) | `38.72%` (`72%` funcs; `SshRunner` untrusted/invalid-config/host-key/size/Windows command-length guards, `probeRemote`, `probeReachable`, cancellation, `end`)   | 2 passed |
| `test/unit/browserCheckProxyWorkflow.test.ts`       | `src/core/browser/checkProxy.ts`, `src/core/browser/canaries.ts`                     | `36.9%` (`127` missed) | `checkProxy.ts` `77.61%`, `canaries.ts` `39.87%` (real loopback HTTP proxy, challenge/private-host/oversize-body/method/cookie/auth-header/canary enforcement)   | 1 passed |

### Batch 15 Rule-3 red/green drill receipts (2026-12-09)

- **D71 (`src/core/team/remotePool.ts`):** disabled `busyOwner` guard in `RemoteAccountPool.start`
  -> `test/unit/remoteAccountPoolWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `103e1c6a59ee…`.
- **D72 (`src/runtime/schedules/delivery.ts`):** disabled duplicate-key `live.has(key)` guard in
  `createRuntimeScheduleDelivery` -> `test/unit/runtimeScheduleDeliveryWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `05d6fae2a7c4…`.
- **D73 (`src/host/browser/runtime/runtimeStore.ts`):** disabled declared `content-length` mismatch
  guard -> `test/unit/browserRuntimeStoreWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `a12c837f3c98…`.
- **D74 (`src/host/runners/sshRunner.ts`):** disabled `isTrusted()` check in `SshRunner` ->
  `test/unit/sshRunnerGuardsWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `17680e4c53b2…`.
- **D75 (`src/core/browser/checkProxy.ts`):** disabled challenge-host block in `checkProxy` ->
  `test/unit/browserCheckProxyWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `c809c2ab05d5…`.

## Batch 16 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                              | Production target(s)                                                     | Baseline lines        | Measured after                                                                                                                                                     | Tests    |
| -------------------------------------------------- | ------------------------------------------------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `test/unit/judgeHookRuntimeWorkflow.test.ts`       | `src/runtime/judge/hook.ts`                                              | `0.0%` (`121` missed) | `95.04%` (`92.85%` funcs, `93.22%` branches; `judgeHookEvents` & `runJudgeHookCommand` across muse/claude/gemini/copilot/vscode/cursor/windsurf/cline + redaction) | 3 passed |
| `test/unit/modelsQuickPickWorkflow.test.ts`        | `src/host/models/modelsQuickPick.ts`, `src/host/models/sessionBudget.ts` | `1.9%` (`156` missed) | `modelsQuickPick.ts` `91.19%` (`100%` funcs, `82.51%` branches; custom/local/OAuth flows, token limits, budget conflict retry, discard on cancel, error refusals)  | 4 passed |
| `test/unit/questionCardWorkflow.test.tsx`          | `src/webview/components/QuestionCard.tsx`                                | `39.4%` (`83` missed) | `91.97%` (`88.00%` funcs, `85.95%` branches; multi-tab single/multiple/free-text, `maxSelections` cap, `ExplainForm`, markers, elicitation, all settled states)    | 3 passed |
| `test/unit/scheduleTriggerFieldsWorkflow.test.tsx` | `src/webview/schedules/TriggerFields.tsx`                                | `24.3%` (`81` missed) | `100.00%` lines, `100.00%` funcs, `99.15%` stmts (`timeTrigger`, `UtcInput`, all 8 trigger kinds, unavailable sources, condition validation, `afterEvent`)         | 3 passed |
| `test/unit/agentMapContentWorkflow.test.tsx`       | `src/webview/components/AgentMapContent.tsx`                             | `39.7%` (`79` missed) | `93.12%` (`92.30%` funcs; `controlsFor` all states/backends, `AgentMapContent`, `AgentControls` messaging, `AgentDetails` all entry kinds + receipt, tasks)        | 3 passed |

### Batch 16 Rule-3 red/green drill receipts (2026-12-09)

- **D76 (`src/runtime/judge/hook.ts`):** removed `redactSecrets(...)` around hook payload state in
  `runJudgeHookCommand` -> `test/unit/judgeHookRuntimeWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `c41acac4fc85…`.
- **D77 (`src/host/models/modelsQuickPick.ts`):** disabled `addressVerdict.kind === 'refused'` stop
  in `runAddProviderQuickPick` -> `test/unit/modelsQuickPickWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `d13997fec802…`.
- **D78 (`src/webview/components/QuestionCard.tsx`):** disabled `maxSelections` guard in `choose` ->
  `test/unit/questionCardWorkflow.test.tsx` failed (`RED_EXIT=1`); restored SHA-256 `46e1c75c8435…`.
- **D79 (`src/webview/schedules/TriggerFields.tsx`):** disabled unavailable-source guard in
  `EventFields` -> `test/unit/scheduleTriggerFieldsWorkflow.test.tsx` failed (`RED_EXIT=1`);
  restored SHA-256 `ac31ecbfd84d…`.
- **D80 (`src/webview/components/AgentMapContent.tsx`):** disabled `SUBAGENT_CLOSED` branch in
  `controlsFor` -> `test/unit/agentMapContentWorkflow.test.tsx` failed (`RED_EXIT=1`); restored
  SHA-256 `8c0b7a3cad47…`.

## Batch 17 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                | Production target(s)                                                                             | Baseline lines           | Measured after                                                                                                                                                                   | Tests    |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/codeIntelWorkflow.test.ts`                | `src/core/codeIntel/codeIntelQuery.ts`, `codeIntelTools.ts`, `repoMap.ts`, `codeIntelRefusal.ts` | `0.0%`–`30%` (`505` mis) | `codeIntelTools.ts` `91.54%` (`93.87%` funcs), `repoMap.ts` `88.67%`, `codeIntelQuery.ts` `82.38%` (`89.65%` funcs), `codeIntelRefusal.ts` `100%` (real disk workspace)          | 3 passed |
| `test/unit/uploadLedgerWorkflow.test.ts`             | `src/core/media/uploadLedger.ts`                                                                 | `27.8%` (`159` missed)   | `69.42%` (`72.00%` funcs; dedup, 404 re-upload + digest check, `UploadCleanupPendingError`, pins/unpins, read-only report, foreign confirm, isolated retry backoff + notice)     | 2 passed |
| `test/unit/nativeScheduleBackgroundWorkflow.test.ts` | `src/runtime/schedules/nativeBackground.ts`, `effectiveDefinition.ts`, `registration.ts`         | `22.6%` (`137` missed)   | `nativeBackground.ts` `85.45%` (`100%` funcs), `effectiveDefinition.ts` `88.31%` (`90%` funcs), `registration.ts` `87.80%` (real disk files across linux/darwin/win32)           | 4 passed |
| `test/unit/browserPageCheckWorkflow.test.ts`         | `src/core/browser/pageCheck.ts`, `src/core/browser/cdpPipe.ts`, `src/core/browser/requestLog.ts` | `9.9%` (`245` missed)    | `pageCheck.ts` `83.09%` (`92.85%` funcs), `cdpPipe.ts` `73.33%`, `requestLog.ts` `73.33%` (real NUL-delimited CDP pipes, Fetch gate, probe/actions/PNG, leak/target/nav guards)  | 3 passed |
| `test/unit/resourceProcessWorkflow.test.ts`          | `src/core/resources/process.ts`, `src/core/resources/admission.ts`                               | `30.2%` (`125` missed)   | `process.ts` `61.23%`, `admission.ts` `53.33%`, `governor.ts` `51.98%` (real Node OS child processes across bootstrap/handoff/interactive/contained profiles & admission guards) | 3 passed |

### Batch 17 Rule-3 red/green drill receipts (2026-12-09)

- **D81 (`src/core/codeIntel/codeIntelTools.ts`):** disabled `isHeldBack` outside-definition hold in
  `hover` -> `test/unit/codeIntelWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `899fa73f9d0d…`.
- **D82 (`src/core/media/uploadLedger.ts`):** removed `pinCountOf(state, entry.file.fileId) > 0` pin
  protection in `cleanup` -> `test/unit/uploadLedgerWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `24b3c9649b94…`.
- **D83 (`src/runtime/schedules/nativeBackground.ts`):** disabled `consent.choice !== 'yes'` refusal
  in `register` -> `test/unit/nativeScheduleBackgroundWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `95f6028053ab…`.
- **D84 (`src/core/browser/pageCheck.ts`):** disabled proxy endpoint verification in `#isLeak` ->
  `test/unit/browserPageCheckWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `a19ebdc9fc31…`.
- **D85 (`src/core/resources/process.ts`):** removed `withoutCredentials(options.env)` credential
  stripping on `bootstrap` spawn -> `test/unit/resourceProcessWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `78abaaba7ea3…`.

## Batch 18 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                     | Production target(s)                                                                                        | Baseline lines          | Measured after                                                                                                                                                                  | Tests    |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/memoryStoreWorkflow.test.ts`   | `src/core/memory/memoryStore.ts`, `memoryIndex.ts`, `memoryLocation.ts`                                     | `0.0%` (`750+` missed)  | `memoryLocation.ts` `93.93%`, `memoryIndex.ts` `85.33%` (`94.44%` funcs), `memoryStore.ts` `78.84%` (`86.27%` funcs; real disk workspace/personal/personal_project CRUD/index)  | 2 passed |
| `test/unit/connectorWorkflow.test.ts`     | `src/core/connector/operations.ts`, `approval.ts`, `audit.ts`                                               | `0.0%` (`550+` missed)  | `approval.ts` `100.00%` (`100%` funcs), `operations.ts` `96.15%`, `audit.ts` `95.23%` (`100%` funcs; state machine, writeAhead, started-write guard, ledger CAS, audit backlog) | 3 passed |
| `test/unit/o11yWorkflow.test.ts`          | `src/core/o11y/export.ts`, `signals.ts`, `crash.ts`, `electron.ts`                                          | `0.0%` (`850+` missed)  | `export.ts` `100.00%`, `electron.ts` `100.00%`, `crash.ts` `95.65%`, `signals.ts` `93.00%` (`100%` funcs across all 4; OTLP ingest/export round-trips, crash scrub, loopback)   | 2 passed |
| `test/unit/mcpConnectionWorkflow.test.ts` | `src/core/backends/modelapi/mcp/connection.ts`, `protocol.ts`, `changes.ts`, `headers.ts`, `elicitation.ts` | `39.4%` (`241+` missed) | `protocol.ts` `100.00%`, `changes.ts` `86.66%`, `connection.ts` `80.65%`, `headers.ts` `74.32%`, `elicitation.ts` `64.93%` (legacy/modern MCP, renewal, MRTR, HTTP subscribe)   | 2 passed |
| `test/unit/browserRunWorkflow.test.ts`    | `src/core/browser/browserRun.ts`, `browserLaunch.ts`, `workLifetime.ts`, `cdpPipe.ts`                       | `5.1%` (`204+` missed)  | `browserRun.ts` `86.97%` (`93.47%` funcs), `browserLaunch.ts` `79.22%`, `workLifetime.ts` `78.12%` (real temp folders, CDP pipes, 3 canary phases, cookie tripwire, restart)    | 2 passed |

### Batch 18 Rule-3 red/green drill receipts (2026-12-09)

- **D86 (`src/core/memory/memoryStore.ts`):** disabled `segments.includes(PARENT_SEGMENT)` path
  traversal refusal in `memoryPathProblem` -> `test/unit/memoryStoreWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `ea0b2570b54d…`.
- **D87 (`src/core/connector/operations.ts`):** disabled `isStartedWrite` protection in
  `Operation.cancel` -> `test/unit/connectorWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `4dd8820a6941…`.
- **D88 (`src/core/o11y/export.ts`):** disabled `url.protocol === 'https:'` guard in
  `o11yExportEndpoint` -> `test/unit/o11yWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `31fe70a29934…`.
- **D89 (`src/core/backends/modelapi/mcp/connection.ts`):** disabled `if (!scanned.ok)` invalid
  `x-mcp-header` tool exclusion in `listTools` -> `test/unit/mcpConnectionWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `87ba5369bc40…`.
- **D90 (`src/core/browser/browserRun.ts`):** disabled `cookies.length > 0` fresh-context cookie
  tripwire -> `test/unit/browserRunWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `270d6315d02d…`.

## Batch 19 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                              | Production target(s)                                                                                                                                            | Baseline lines            | Measured after                                                                                                                                                                                          | Tests    |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/connectorRegistryWorkflow.test.ts`      | `src/core/connector/{registry,protocol,policy,redaction,tools/prompts,tools/schedules}.ts`                                                                      | `0.0%` (`1,100+` missed)  | `redaction.ts` `100.00%`, `tools/schedules.ts` `100.00%`, `policy.ts` `90.47%`, `registry.ts` `88.26%`, `tools/prompts.ts` `87.50%`, `protocol.ts` `81.48%` (end-to-end MCP approval/poll/stop/scrub)   | 2 passed |
| `test/unit/mcpToolsAndHttpWorkflow.test.ts`        | `src/core/backends/modelapi/mcp/{functions,http,declarations,deferredTools,era}.ts`, `sse.ts`                                                                   | `0.0%`–`30%` (`900+` mis) | `deferredTools.ts` `95.34%`, `declarations.ts` `94.64%`, `protocol.ts` `86.66%`, `sse.ts` `86.15%`, `functions.ts` `82.60%`, `http.ts` `82.58%`, `era.ts` `60.46%` (HTTP JSON/SSE, deferral, era probe) | 3 passed |
| `test/unit/mediaCostAndSniffWorkflow.test.ts`      | `src/core/media/{mediaCost,attachedMedia,limits}.ts`, `src/core/media/sniff/{isoBmff,ebml,riff,mp3}.ts`                                                         | `0.0%` (`900+` missed)    | `isoBmff.ts` `100.00%`, `ebml.ts` `97.72%`, `attachedMedia.ts` `97.29%`, `riff.ts` `94.54%`, `limits.ts` `91.42%`, `mp3.ts` `85.41%`, `mediaCost.ts` `82.55%` (real container bytes, digest, reserve)   | 3 passed |
| `test/unit/o11yRingAndBrowserToolWorkflow.test.ts` | `src/core/o11y/{ringStore,readiness,reportFacts}.ts`, `src/core/browser/{browserTool,browserPolicy}.ts`                                                         | `0.0%` (`650+` missed)    | `readiness.ts` `100.00%`, `reportFacts.ts` `100.00%`, `browserTool.ts` `98.07%`, `ringStore.ts` `96.61%`, `browserPolicy.ts` `78.68%` (`100%` funcs; day files, quantization, explicit dev origin gate) | 2 passed |
| `test/unit/playbookIntegrationWorkflow.test.ts`    | `src/core/orchestration/{playbookIntegration,panelPlaybook,playbookBrief,panelLanes}.ts`, `playbook/{policy,outcomes,renamedFiles,journal,planning,modules}.ts` | `0.0%` (`1,300+` missed)  | `playbookBrief.ts` `88.88%`, `panelPlaybook.ts` `84.14%`, `renamedFiles.ts` `82.60%`, `playbookIntegration.ts` `74.22%`, `journal.ts` `73.91%`, `planning.ts` `65.78%`, `policy.ts` `54.82%` (real git) | 1 passed |

### Batch 19 Rule-3 red/green drill receipts (2026-12-09)

- **D91 (`src/core/connector/registry.ts`):** disabled `now - target.lastPolledAt < CONNECTOR_LIMITS.pollMinMs`
  poll rate-limit check in `muse_operation_get` -> `test/unit/connectorRegistryWorkflow.test.ts`
  failed (`RED_EXIT=1`); restored SHA-256 `265cd8e3eabe…`.
- **D92 (`src/core/backends/modelapi/mcp/http.ts`):** disabled HTTP `404` session-expiry guard
  (`McpSessionExpiredError`) in `refusal` -> `test/unit/mcpToolsAndHttpWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `2ae27e2d5895…`.
- **D93 (`src/core/media/attachedMedia.ts`):** removed `stateOf(entry) === 'attached'` guard in
  `releaseOwner` -> `test/unit/mediaCostAndSniffWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `2e79e142ba84…`.
- **D94 (`src/core/browser/browserPolicy.ts`):** disabled unlisted non-public host refusal in
  `placeBrowserUrl` -> `test/unit/o11yRingAndBrowserToolWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `a939d16ca0ff…`.
- **D95 (`src/core/orchestration/panelPlaybook.ts`):** disabled `configAfter !== configBefore`
  repository-config drift check in `PanelPlaybook.dispatch` ->
  `test/unit/playbookIntegrationWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `97d12a6b42cc…`.

## Batch 20 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                    | Production target(s)                                                                        | Baseline lines           | Measured after                                                                                                                                                                                   | Tests    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| `test/unit/checkpointStoreWorkflow.test.ts`              | `src/host/checkpoints/{checkpointStore,shadowGit,writeJournal,writeRecorder,recordRefs}.ts` | `0.0%` (`2,600+` missed) | `shadowGit.ts` `89.13%`, `checkpointStore.ts` `79.91%` (`83.67%` funcs), `writeJournal.ts` `75.00%`, `writeRecorder.ts` `74.90%`, `recordRefs.ts` `67.74%` (`81.48%` funcs; real git + `ToolIo`) | 2 passed |
| `test/unit/accountPaidAndFlightRecorderWorkflow.test.ts` | `src/core/paid/accountPaidConsent.ts`, `src/host/support/flightRecorder.ts`                 | `0.0%` (`900+` missed)   | `flightRecorder.ts` `99.04%` (`100%` funcs), `accountPaidConsent.ts` `93.10%` (`91.66%` funcs; CAS epoch revoke, binding drift, quotes, flight journal scrub & webview errors)                   | 2 passed |
| `test/unit/teamMergeFlowAndToolEditWorkflow.test.ts`     | `src/core/team/teamMergeFlow.ts`, `src/core/toolEdit.ts`, `src/host/backend/toolRangeIo.ts` | `0.0%`–`50%` (`950+` m.) | `teamMergeFlow.ts` `96.69%`, `toolEdit.ts` `92.55%` (`100%` funcs), `toolRangeIo.ts` `85.38%` (`100%` funcs; real disk streaming range splice, UTF-8/emoji clipping, conflict merge gates)       | 2 passed |
| `test/unit/taskCopyAndLandingJournalWorkflow.test.ts`    | `src/host/team/taskCopy.ts`, `src/host/team/landingJournal.ts`                              | `0.0%` (`1,100+` missed) | `taskCopy.ts` `94.33%` (`100%` funcs), `landingJournal.ts` `92.18%` (`93.61%` funcs; real temp git repo, `StagingCopy`, `createTeamJournal`, `createWindowAuthority`, part splits & recovery)    | 2 passed |
| `test/unit/teamTreeWorkflow.test.tsx`                    | `src/webview/components/TeamTree.tsx`                                                       | `0.0%` (`716` missed)    | `TeamTree.tsx` `97.59%` (`100%` funcs; jsdom tree navigation, expand/collapse, `F2` action focus, pause/resume/cancel/inspect/retry/merge/discard controls & live announcements)                 | 2 passed |

### Batch 20 Rule-3 red/green drill receipts (2026-12-09)

- **D96 (`src/host/checkpoints/checkpointStore.ts`):** disabled `request.backend?.() === 'modelApi'`
  backend check in `isAllowed` -> `test/unit/checkpointStoreWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `39709039d3e5…`.
- **D97 (`src/core/paid/accountPaidConsent.ts`):** disabled `StaleEpochError` CAS retry in `revoke`
  -> `test/unit/accountPaidAndFlightRecorderWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `cd9c915535f0…`.
- **D98 (`src/core/toolEdit.ts`):** disabled overlapping-range refusal (`range.start < previous.end`)
  -> `test/unit/teamMergeFlowAndToolEditWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `6ab9c3a00c28…`.
- **D99 (`src/host/team/taskCopy.ts`):** disabled `mode === 'in-place'` refusal ->
  `test/unit/taskCopyAndLandingJournalWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `a37334a20011…`.
- **D100 (`src/webview/components/TeamTree.tsx`):** disabled `node.expandable && expanded.has(node.id)`
  collapse branch -> `test/unit/teamTreeWorkflow.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `235cd57eb5a0…`.

## Batch 21 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                     | Production target(s)                                                           | Baseline lines        | Measured after                                                                                                                                                                              | Tests    |
| --------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/accountPaidEntryWorkflow.test.ts`              | `src/host/paid/accountPaidEntry.ts`, `src/host/paid/accountPaidFiles.ts`       | `0.0%` (`537` missed) | `accountPaidEntry.ts` `100.00%` (`100%` funcs), `accountPaidFiles.ts` `97.87%` (`100%` funcs; all 13 `PaidFeature` tariffs, atomic epoch CAS, quote/grant persistence, repo/subagent drift) | 2 passed |
| `test/unit/hookTransformsAndFastJudgeWorkflow.test.ts`    | `src/core/backends/modelapi/hookFormats/transforms.ts`, `fastJudge.ts`         | `0.0%` (`558` missed) | `transforms.ts` `100.00%` (`100%` funcs), `fastJudge.ts` `100.00%` (`100%` funcs; path confinement, strict Gemini tool inputs, loop/triage/effort lowering, compaction keep ranking)        | 2 passed |
| `test/unit/usageExportAndResourceRecordsWorkflow.test.ts` | `src/core/usage/usageExport.ts`, `src/core/usage/resourceRecords.ts`           | `0.0%` (`482` missed) | `resourceRecords.ts` `100.00%` (`100%` funcs), `usageExport.ts` `93.54%` (formula CSV sanitization, calls/summary CSV & JSON range guards, minute averaging, CPU delta, retryable flush)    | 2 passed |
| `test/unit/codeIntelCallsAndFetchFailureWorkflow.test.ts` | `src/core/backends/modelapi/codeIntelCalls.ts`, `src/core/web/fetchFailure.ts` | `0.0%` (`558` missed) | `fetchFailure.ts` `100.00%` (`100%` funcs), `codeIntelCalls.ts` `94.28%` (`100%` funcs; real disk atomic rename, protected path ordering, unsaved/policy/partway rollback, all 25 kinds)    | 2 passed |
| `test/unit/approvalCardAndDevicePanelWorkflow.test.tsx`   | `src/webview/components/ApprovalCard.tsx`, `src/webview/maker/DevicePanel.tsx` | `0.0%` (`516` missed) | `DevicePanel.tsx` `97.05%`, `ApprovalCard.tsx` `89.58%` (jsdom multi-stage cards, duplicate-click lock, feedback, real `createMakerStore` hardware toggle, machine status, serial hex/DTR)  | 2 passed |

### Batch 21 Rule-3 red/green drill receipts (2026-12-09)

- **D101 (`src/host/paid/accountPaidFiles.ts`):** disabled `epoch() !== fileEpoch` guard in
  `writeUnder` -> `test/unit/accountPaidEntryWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `717822b03910…`.
- **D102 (`src/core/backends/modelapi/hookFormats/transforms.ts`):** disabled `isInside` workspace
  confinement check in `containedCwd` -> `test/unit/hookTransformsAndFastJudgeWorkflow.test.ts`
  failed (`RED_EXIT=1`); restored SHA-256 `516ba3decdcf…`.
- **D103 (`src/core/usage/usageExport.ts`):** disabled spreadsheet formula prefix sanitization in
  `usageCsvCell` -> `test/unit/usageExportAndResourceRecordsWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `0b7c0567ddc9…`.
- **D104 (`src/core/backends/modelapi/codeIntelCalls.ts`):** forced `isProtectedRename` to return
  `false` -> `test/unit/codeIntelCallsAndFetchFailureWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `7186fbc6bbd0…`.
- **D105 (`src/webview/components/ApprovalCard.tsx`):** disabled `sentStage.current === sourceIndex`
  duplicate-click lock -> `test/unit/approvalCardAndDevicePanelWorkflow.test.tsx` failed
  (`RED_EXIT=1`); restored SHA-256 `e082997c86bd…`.

## Batch 22 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                   | Production target(s)                                                                    | Baseline lines        | Measured after                                                                                                                                                                          | Tests    |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/confinedFilesAndHeldTreeWorkflow.test.ts`    | `src/runtime/panel/git/confinedFiles.ts`, `src/core/git/{heldCheckoutCore,heldTree}.ts` | `0.0%` (`635` missed) | `heldCheckoutCore.ts` `93.47%` (`100%` funcs), `heldTree.ts` `92.64%`, `confinedFiles.ts` `85.56%` (`100%` funcs; real disk root-identity confinement, NUL `ls-tree`/`cat-file` stream) | 2 passed |
| `test/unit/browserChecksAndMediaAttachWorkflow.test.ts` | `src/host/browser/browserChecks.ts`, `src/host/media/mediaAttach.ts`                    | `0.0%` (`479` missed) | `mediaAttach.ts` `96.15%` (`100%` funcs), `browserChecks.ts` `93.15%` (`94.11%` funcs; lazy bundle validation, admission signals, real WAV sniff, transcription fallback, contributor)  | 2 passed |
| `test/unit/modelApiSameJudgeWorkflow.test.ts`           | `src/host/judge/modelApiSameJudge.ts`                                                   | `0.0%` (`239` missed) | `84.09%` (`91.66%` funcs; real `JudgeEntryStore` + `JudgeResultCache`, shared-prefix & standalone side requests, caution/none latch settlement, redaction, model-switch refusal)        | 1 passed |
| `test/unit/machineEnginesWorkflow.test.ts`              | `src/core/maker/machineEngines.ts`                                                      | `0.0%` (`271` missed) | `80.00%` (real `DeviceLog` serial audit appender, machine summaries, Moonraker/OctoPrint construction, strict protocol frames, real disk `claimHardwareLease` + dispatched abort stop)  | 1 passed |
| `test/unit/lspTabWorkflow.test.ts`                      | `src/runtime/lsp/lspTab.ts`                                                             | `0.0%` (`384` missed) | `91.08%` (real `TabIgnoreCache`, eligibility/secret/consent/budget/policy-drift guards, usage settlement, consent snooze, matching `afterEdit` accept hook)                             | 1 passed |

### Batch 22 Rule-3 red/green drill receipts (2026-12-09)

- **D106 (`src/runtime/panel/git/confinedFiles.ts`):** disabled root-identity check
  `chain.length === 0 && !sameFile(identity, root.identity)` ->
  `test/unit/confinedFilesAndHeldTreeWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `74191a3388af…`.
- **D107 (`src/host/media/mediaAttach.ts`):** disabled `backend !== 'modelApi'` refusal ->
  `test/unit/browserChecksAndMediaAttachWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `5a8c406578c1…`.
- **D108 (`src/host/judge/modelApiSameJudge.ts`):** disabled `main.model !== this.deps.modelId`
  model-switch guard -> `test/unit/modelApiSameJudgeWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `55dda949d744…`.
- **D109 (`src/core/maker/machineEngines.ts`):** disabled `credentialPendingRemoval !== true` filter
  in `summarizeMachines` -> `test/unit/machineEnginesWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `73f48c0b7cdd…`.
- **D110 (`src/runtime/lsp/lspTab.ts`):** disabled `isSnoozed` quiet guard ->
  `test/unit/lspTabWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256 `6cd3ae3d1ca7…`.

## Batch 23 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                      | Production target(s)                                                  | Baseline lines        | Measured after                                                                                                                                                                   | Tests    |
| ---------------------------------------------------------- | --------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/resourceRelocatorWorkflow.test.ts`              | `src/core/resources/relocate.ts`, `src/core/resources/events.ts`      | `0.0%` (`356` missed) | `relocate.ts` `90.67%` (`95.00%` funcs), `events.ts` `81.81%` (automatic/ask/manual-running/round-robin/`keepHere`, probe failure catch, `retire()` proof, refused/uncertain)    | 1 passed |
| `test/unit/legalRegistryWorkflow.test.ts`                  | `src/runtime/legal/legalRegistry.ts`                                  | `0.0%` (`374` missed) | `97.54%` (`100%` funcs; target validation, query/size bounds, npm/PyPI enrichment, 404/503/bad-JSON/network errors, interactive opt-in, disclosure consent, finding assembly)    | 2 passed |
| `test/unit/pluginChildWorkflow.test.ts`                    | `src/core/backends/modelapi/pluginChild.ts`                           | `0.0%` (`308` missed) | `100.00%` lines, `100.00%` branches, `100.00%` funcs, `100.00%` stmts (real Node subprocess execution of Amp and OpenCode plugins, strict API shims, vetoes, and input rewrites) | 1 passed |
| `test/unit/judgeSetupStepsWorkflow.test.tsx`               | `src/webview/judgeSetup/steps.tsx`                                    | `0.0%` (`285` missed) | `100.00%` lines, `100.00%` funcs, `100.00%` stmts (jsdom React `ScanStep`, `RecommendationStep`, `LicenceStep`, `InstallStep` across all 7 phases + progress/error, `DoneStep`)  | 1 passed |
| `test/unit/voiceProcessesAndDictationHostWorkflow.test.ts` | `src/host/voice/voiceProcesses.ts`, `src/host/voice/dictationHost.ts` | `0.0%` (`591` missed) | `dictationHost.ts` `66.66%`, `voiceProcesses.ts` `64.58%` (`spawnHelper` EPIPE/kill/signal/exit dedup, real Node `startRecorder`, Linux model removal, remote/proxy refusals)    | 2 passed |

### Batch 23 Rule-3 red/green drill receipts (2026-12-09)

- **D111 (`src/core/resources/relocate.ts`):** disabled `admission === 'refused'` keep guard ->
  `test/unit/resourceRelocatorWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `383175f36beb…`.
- **D112 (`src/runtime/legal/legalRegistry.ts`):** disabled interactive host-disclosure refusal
  `if (!(await deps.notice(unseen))) return offline()` -> `test/unit/legalRegistryWorkflow.test.ts`
  failed (`RED_EXIT=1`); restored SHA-256 `038fd061d57b…`.
- **D113 (`src/core/backends/modelapi/pluginChild.ts`):** disabled Amp veto short-circuit
  `if (answer.status === "blocked") return answer;` -> `test/unit/pluginChildWorkflow.test.ts`
  failed (`RED_EXIT=1`); restored SHA-256 `f85104dcb0fd…`.
- **D114 (`src/webview/judgeSetup/steps.tsx`):** forced `isBounded = false` in `InstallStep` ->
  `test/unit/judgeSetupStepsWorkflow.test.tsx` failed (`RED_EXIT=1`); restored SHA-256
  `1e60d21bf81b…`.
- **D115 (`src/host/voice/voiceProcesses.ts`):** disabled `stdinFailure !== undefined` write guard
  in `spawnHelper` -> `test/unit/voiceProcessesAndDictationHostWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `977f4c02e561…`.

## Batch 24 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                  | Production target(s)                                                                      | Baseline lines        | Measured after                                                                                                                                                                   | Tests    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/modelScansAndAcpAssistWorkflow.test.ts`     | `src/host/providers/modelScans.ts`, `src/core/backends/modelapi/acpAssist.ts`             | `0.0%` (`448` missed) | `acpAssist.ts` `100.00%` (`100%` funcs), `modelScans.ts` `95.71%` (`100%` funcs; scan diff, fresh cache, concurrent join, cancel, alias realPath glob, reported/computed tally)  | 2 passed |
| `test/unit/teamTryAndPlaybookReportsWorkflow.test.ts`  | `src/core/team/teamTry.ts`, `src/core/orchestration/playbookReports.ts`                   | `0.0%` (`424` missed) | `playbookReports.ts` `100.00%` (`100%` funcs), `teamTry.ts` `93.58%` (real `ModelApiHost`, key-digest pin, billed/ambiguous/released settle, capped scrub, residual register)    | 2 passed |
| `test/unit/isoBmffSniffWorkflow.test.ts`               | `src/core/media/sniff/isoBmff.ts`                                                         | `0.0%` (`201` missed) | `100.00%` lines, `100.00%` funcs (real binary MP4 v0, QuickTime v1 64-bit, M4A unknown duration, large 64-bit box, disjoint head+tail moov, duplicate/malformed box refusals)    | 2 passed |
| `test/unit/filterBarAndPaletteDialogWorkflow.test.tsx` | `src/webview/models/components/FilterBar.tsx`, `src/webview/components/paletteDialog.tsx` | `0.0%` (`423` missed) | `FilterBar.tsx` `100.00%` (`100%` funcs), `paletteDialog.tsx` `100.00%` (`100%` branches/funcs; search, 4 chips, 5 numeric ranges, selects, arrows/Enter/Esc/blur/nested button) | 2 passed |
| `test/unit/iconsAndHeartbeatTraceWorkflow.test.tsx`    | `src/webview/components/icons.tsx`, `src/webview/components/HeartbeatTrace.tsx`           | `0.0%` (`553` missed) | `icons.tsx` `100.00%` (`100%` branches/funcs), `HeartbeatTrace.tsx` `97.60%` (`100%` funcs; all 30+ inline SVGs, RAF wave animation, reduced-motion still draw, forced-colors)   | 2 passed |

### Batch 24 Rule-3 red/green drill receipts (2026-12-09)

- **D116 (`src/core/backends/modelapi/acpAssist.ts`):** disabled `child.certainty === undefined`
  unpriced hiding guard in `foldChildCost` -> `test/unit/modelScansAndAcpAssistWorkflow.test.ts`
  failed (`RED_EXIT=1`); restored SHA-256 `6e5b139fe3af…`.
- **D117 (`src/core/team/teamTry.ts`):** disabled `attemptDigest !== quote.digest` digest mismatch
  guard -> `test/unit/teamTryAndPlaybookReportsWorkflow.test.ts` failed (`RED_EXIT=1`); restored
  SHA-256 `806f2f87b670…`.
- **D118 (`src/core/media/sniff/isoBmff.ts`):** disabled duplicate top-level unique box guard
  `UNIQUE_TOP_LEVEL_BOXES.has(box.type) && seen.has(box.type)` ->
  `test/unit/isoBmffSniffWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256 `4fd6e5f6a31d…`.
- **D119 (`src/webview/components/paletteDialog.tsx`):** disabled nested-button click guard on
  `PaletteSessionRow` -> `test/unit/filterBarAndPaletteDialogWorkflow.test.tsx` failed
  (`RED_EXIT=1`); restored SHA-256 `591a35974ed5…`.
- **D120 (`src/webview/components/HeartbeatTrace.tsx`):** disabled `reduced.matches` reduced-motion
  guard -> `test/unit/iconsAndHeartbeatTraceWorkflow.test.tsx` failed (`RED_EXIT=1`); restored
  SHA-256 `c56b433bcca3…`.

## Batch 25 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                             | Production target(s)                                                                           | Baseline lines        | Measured after                                                                                                                                                                    | Tests    |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/webFetchToolAndNetworkFailureWorkflow.test.ts`         | `src/host/ide/webFetchTool.ts`, `src/core/networkFailure.ts`                                   | `0.0%` (`394` missed) | `webFetchTool.ts` `98.11%`, `networkFailure.ts` `98.03%` (`100%` funcs, `98.27%` branches; URL dedup, trust/cancel fences, offset clamping, TLS/proxy 407/403/unreachable/redact) | 2 passed |
| `test/unit/searchableSelectAndScheduleCardWorkflow.test.tsx`      | `src/webview/models/components/SearchableSelect.tsx`, `src/webview/schedules/ScheduleCard.tsx` | `0.0%` (`390` missed) | `SearchableSelect.tsx` `100.00%` (`100%` funcs), `ScheduleCard.tsx` `100.00%` (`100%` funcs; chip/custom filters, keyboard nav, disabled block, paused/unknown/audit/actions)     | 2 passed |
| `test/unit/stepSummaryAndUsageAdapterWorkflow.test.ts`            | `src/webview/stepSummary.ts`, `src/runtime/usage/usageAdapter.ts`                              | `0.0%` (`378` missed) | `stepSummary.ts` `98.11%` (`100%` funcs), `usageAdapter.ts` `94.28%` (`95.83%` branches; all 7 step kinds, multi-file patches, lazy companion URL validation & failure cleanup)   | 2 passed |
| `test/unit/recorderHelperAndUploadedFilesBindingWorkflow.test.ts` | `src/core/voice/recorderHelper.ts`, `src/host/backend/uploadedFilesBinding.ts`                 | `0.0%` (`390` missed) | `uploadedFilesBinding.ts` `100.00%` (`100%` funcs), `recorderHelper.ts` `93.75%` (line protocol, refused-stop ownership, stderr tail, monotonic read stamps, Delete command)      | 2 passed |
| `test/unit/voicePaidAndProviderReadsWorkflow.test.ts`             | `src/runtime/companion/voicePaid.ts`, `src/runtime/providerReads.ts`                           | `0.0%` (`405` missed) | `voicePaid.ts` `95.74%`, `providerReads.ts` `94.28%` (real WAV paid consent, key-rotation invalidation, duration bound, unknown-cost settlement, provider headers/list/read)      | 2 passed |

### Batch 25 Rule-3 red/green drill receipts (2026-12-09)

- **D121 (`src/host/ide/webFetchTool.ts`):** disabled `!isAllowed` confirmation-declined check ->
  `test/unit/webFetchToolAndNetworkFailureWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `4266539093a6…`.
- **D122 (`src/webview/models/components/SearchableSelect.tsx`):** disabled `active.disabled !== true`
  Enter guard -> `test/unit/searchableSelectAndScheduleCardWorkflow.test.tsx` failed (`RED_EXIT=1`);
  restored SHA-256 `5aa8b7dda8b1…`.
- **D123 (`src/webview/stepSummary.ts`):** disabled `isFailedStep(step)` failure tally guard ->
  `test/unit/stepSummaryAndUsageAdapterWorkflow.test.ts` failed (`RED_EXIT=1`); restored SHA-256
  `a1f70fee2037…`.
- **D124 (`src/core/voice/recorderHelper.ts`):** disabled `isStopping || isQuitting` refused-stop
  ownership guard -> `test/unit/recorderHelperAndUploadedFilesBindingWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `0dbf18f8b98a…`.
- **D125 (`src/runtime/companion/voicePaid.ts`):** disabled `receiptMs > boundMs` over-bound
  duration refusal -> `test/unit/voicePaidAndProviderReadsWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `ae8e73ae44c6…`.

## Batch 26 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                                  | Production target(s)                                                                                                                                                                                | Baseline lines        | Measured after                                                                                                                                                                          | Tests    |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/companionVoiceAndAudioPrepWorkflow.test.ts`                 | `src/runtime/companion/voiceHandler.ts`, `src/core/voice/audioMessagePreparation.ts`, `src/core/voice/voiceBatchSeams.ts`                                                                           | `0.0%` (`504` missed) | `voiceHandler.ts` `100.00%` (`100%` funcs), `voiceBatchSeams.ts` `100.00%` (`100%` funcs), `audioMessagePreparation.ts` `94.87%` (real WAV, consent, cancel, video decline, cap/refund) | 2 passed |
| `test/unit/protectedStoreAndPathIdentityWorkflow.test.ts`              | `src/core/fs/protectedStore.ts`, `src/core/prompts/libraryFiles.ts`, `src/core/pathIdentity.ts`                                                                                                     | `0.0%` (`512` missed) | `libraryFiles.ts` `94.28%` (`100%` funcs), `protectedStore.ts` `89.61%` (`100%` funcs), `pathIdentity.ts` `88.73%` (real disk provisioning, locks, hardlink/junction refusal, queue)    | 3 passed |
| `test/unit/dataTableAndDeferredSurfacesWorkflow.test.tsx`              | `src/webview/models/components/DataTable.tsx`, `src/webview/components/DeferredSurface.tsx`, `src/webview/models/DeferredSections.tsx`                                                              | `0.0%` (`528` missed) | `DeferredSurface.tsx` `100.00%` (`100%` funcs), `DataTable.tsx` `96.00%` (`100%` funcs), `DeferredSections.tsx` `79.16%` (grid keys/sort, modal/inline dismissal, height persistence)   | 3 passed |
| `test/unit/scheduleReportRunnerTrafficThemeWorkflow.test.tsx`          | `src/webview/schedules/ReportActionEditor.tsx`, `src/webview/models/sections/runners/RunnerForm.tsx`, `src/webview/components/traffic/TrafficBoard.tsx`, `src/webview/bridges/theme/themeBridge.ts` | `0.0%` (`662` missed) | `RunnerForm.tsx` `100.00%` (`100%` funcs), `TrafficBoard.tsx` `95.83%`, `themeBridge.ts` `94.80%`, `ReportActionEditor.tsx` `88.00%` (actions/args/validation/scoped CSS restore)       | 3 passed |
| `test/unit/checkpointCopiesBrowserCheckSamplerReportsWorkflow.test.ts` | `src/host/checkpoints/checkpointCopies.ts`, `src/host/ide/browserCheckTool.ts`, `src/core/resources/sampler/machineSampler.ts`, `src/runtime/reporting/reportsHost.ts`                              | `0.0%` (`649` missed) | `browserCheckTool.ts` `96.87%`, `checkpointCopies.ts` `95.45%`, `reportsHost.ts` `95.12%`, `machineSampler.ts` `94.82%` (all `100%` funcs; real journal sweep, PSI/probes, signed docs) | 4 passed |

### Batch 26 Rule-3 red/green drill receipts (2026-12-09)

- **D126 (`src/runtime/companion/voiceHandler.ts`):** disabled `ticket?.id !== input.ticket || Date.now() >= ticket.expiresAt`
  ticket check -> `test/unit/companionVoiceAndAudioPrepWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `b8b46303f7e9…`.
- **D127 (`src/core/prompts/libraryFiles.ts`):** disabled `current !== expected.serialised`
  optimistic concurrency guard -> `test/unit/protectedStoreAndPathIdentityWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `8bd481fa5fb2…`.
- **D128 (`src/webview/models/components/DataTable.tsx`):** inverted `sortDirection === 'asc'`
  `aria-sort` direction -> `test/unit/dataTableAndDeferredSurfacesWorkflow.test.tsx` failed
  (`RED_EXIT=1`); restored SHA-256 `a98a0a8c67e0…`.
- **D129 (`src/webview/bridges/theme/themeBridge.ts`):** disabled `cssWide.test(value.trim())`
  CSS-wide keyword rejection -> `test/unit/scheduleReportRunnerTrafficThemeWorkflow.test.tsx` failed
  (`RED_EXIT=1`); restored SHA-256 `22459ea2b5d1…`.
- **D130 (`src/runtime/reporting/reportsHost.ts`):** disabled workspace authorization check ->
  `test/unit/checkpointCopiesBrowserCheckSamplerReportsWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `78f9603e6a17…`.

## Batch 27 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                                        | Production target(s)                                                                                                                                                      | Baseline lines        | Measured after                                                                                                                                                                                     | Tests    |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/nodeDashboardGitAuditPagesWorkflow.test.tsx`                      | `src/webview/node/dashboard/DashboardPage.tsx`, `src/webview/node/git/GitPage.tsx`, `src/webview/node/git/network.ts`, `src/webview/node/audit/AuditPage.tsx`             | `0.0%` (`899` missed) | `AuditPage.tsx` `100.00%` (`100%` funcs), `DashboardPage.tsx` `100.00%` (`100%` funcs), `network.ts` `100.00%` (`100%` funcs), `GitPage.tsx` `97.01%` (real `validatedNodePort` + `webcrypto`)     | 3 passed |
| `test/unit/browserRecorderAndCompanionRecorderWorkflow.test.tsx`             | `src/webview/media/recorder/browserRecorder.ts`, `src/webview/media/recorder/CompanionRecorder.tsx`, `src/webview/presentation/presentationEntry.ts`                      | `0.0%` (`645` missed) | `browserRecorder.ts` `84.73%` (`94.11%` funcs), `CompanionRecorder.tsx` `67.64%`, `presentationEntry.ts` `64.44%` (user-gesture guard, chunk queue, track end, plans/roles/diff/walkthrough)       | 3 passed |
| `test/unit/shareViewAgentReceiptModelDetailPromptBridgeWorkflow.test.tsx`    | `src/webview/components/ShareView.tsx`, `src/webview/components/AgentReceiptBody.tsx`, `src/webview/usage/ModelDetail.tsx`, `src/webview/prompts/PromptLibraryBridge.tsx` | `0.0%` (`568` missed) | `AgentReceiptBody.tsx` `100.00%` (`100%` funcs), `ModelDetail.tsx` `100.00%` (`100%` funcs), `ShareView.tsx` `85.71%`, `PromptLibraryBridge.tsx` `47.72%` (pagination, attempts, pricing, prompts) | 4 passed |
| `test/unit/productionAudioWorktreeRegistryScheduledDelegateWorkflow.test.ts` | `src/core/voice/productionAudio.ts`, `src/host/git/worktreeRegistry.ts`, `src/host/ide/imageTools.ts`                                                                     | `0.0%` (`432` missed) | `worktreeRegistry.ts` `100.00%` (`100%` funcs), `imageTools.ts` `85.71%` (`100%` funcs), `productionAudio.ts` `82.85%` (real WAV/PNG, real `ModelApiClient`, hold trust fence, key-gen pins)       | 3 passed |
| `test/unit/acpUploadsClineHooksFastTurnEndSessionTapWorkflow.test.ts`        | `src/acp/uploads.ts`, `src/core/backends/modelapi/hookFormats/clineDiscover.ts`, `src/core/judge/fast/turnEnd.ts`, `src/runtime/exec/sessionTap.ts`                       | `0.0%` (`578` missed) | `uploads.ts` `100.00%`, `sessionTap.ts` `97.91%`, `turnEnd.ts` `93.18%` (`100%` funcs), `clineDiscover.ts` `87.50%` (foreign delete confirm, Cline v1 discovery, turn boundary, release gate)      | 4 passed |

### Batch 27 Rule-3 red/green drill receipts (2026-12-09)

- **D131 (`src/webview/node/audit/AuditPage.tsx`):** disabled `entry.kind === 'signin' && entry.action === 'enroll'`
  enrollment badge filter -> `test/unit/nodeDashboardGitAuditPagesWorkflow.test.tsx` failed
  (`RED_EXIT=1`); restored SHA-256 `06ab8cf59e72…`.
- **D132 (`src/webview/media/recorder/browserRecorder.ts`):** disabled `!isUserInitiated` gesture
  guard -> `test/unit/browserRecorderAndCompanionRecorderWorkflow.test.tsx` failed (`RED_EXIT=1`);
  restored SHA-256 `49d158e8af22…`.
- **D133 (`src/webview/components/ShareView.tsx`):** disabled `items.slice(0, shownCount)` pagination
  slice -> `test/unit/shareViewAgentReceiptModelDetailPromptBridgeWorkflow.test.tsx` failed
  (`RED_EXIT=1`); restored SHA-256 `6bb84cda6588…`.
- **D134 (`src/acp/uploads.ts`):** disabled `!file.ours` foreign-upload confirmation guard ->
  `test/unit/acpUploadsClineHooksFastTurnEndSessionTapWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `6ec019db1282…`.
- **D135 (`src/host/git/worktreeRegistry.ts`):** disabled `!this.isHeld` project-configuration hold
  guard -> `test/unit/productionAudioWorktreeRegistryScheduledDelegateWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `2e7451dd66cf…`.

## Batch 28 (`test/m129-silver-coverage-1`, 2026-12-09)

| Suite                                                                             | Production target(s)                                                                                                                                                                                              | Baseline lines        | Measured after                                                                                                                                                                                                | Tests    |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `test/unit/connectorRegistryHostTeamPanelCheckpointLeaseWorkflow.test.ts`         | `src/runtime/connector/registryHost.ts`, `src/shared/teamPanelDefinition.ts`, `src/host/checkpoints/checkpointLease.ts`                                                                                           | `0.0%` (`676` missed) | `teamPanelDefinition.ts` `100.00%` (`100%` funcs), `registryHost.ts` `93.15%`, `checkpointLease.ts` `77.19%` (real `ConnectorStore`, loopback approval page, `scopedAuthority`, real `ShadowGit` lease)       | 3 passed |
| `test/unit/scheduledDelegateImageResizeBackendSelectionReviewCmdWorkflow.test.ts` | `src/core/team/scheduledDelegate.ts`, `src/core/imageResize.ts`, `src/core/backendSelection.ts`, `src/shared/reviewCommand.ts`                                                                                    | `0.0%` (`518` missed) | `scheduledDelegate.ts` `100.00%`, `backendSelection.ts` `100.00%`, `reviewCommand.ts` `100.00%`, `imageResize.ts` `96.55%` (real worker threads, PNG IHDR bounds, paid consent/rollback, full backend matrix) | 4 passed |
| `test/unit/panelGitExecClientLspConsentWorktreeSessionCleanupWorkflow.test.ts`    | `src/runtime/panel/git/panelGit.ts`, `src/runtime/exec/execClient.ts`, `src/runtime/lsp/lspConsent.ts`, `src/core/bestOfN/agentWorktreeSession.ts`, `src/host/team/teamCleanup.ts`                                | `0.0%` (`754` missed) | `execClient.ts` `98.14%` (`100%` funcs), `agentWorktreeSession.ts` `93.93%`, `teamCleanup.ts` `91.66%` (`100%` funcs), `lspConsent.ts` `81.57%`, `panelGit.ts` `50.94%` (real `git`, real ACP `connectWith`)  | 5 passed |
| `test/unit/ownerGrantsPairingPlanPageAccountsDialogWorkflow.test.tsx`             | `src/webview/models/sections/devices/grants/OwnerGrants.tsx`, `src/webview/node/auth/Pairing.tsx`, `src/webview/presentation/PlanPage.tsx`, `src/webview/models/sections/accounts/AccountsConfirmationDialog.tsx` | `0.0%` (`526` missed) | `OwnerGrants.tsx` `100.00%`, `PlanPage.tsx` `100.00%`, `Pairing.tsx` `90.69%`, `AccountsConfirmationDialog.tsx` `85.18%` (real `NodeBrowserAuth`, stale-read superseding, MHP carrier failure, confirm gate)  | 4 passed |
| `test/unit/propDraftDeveloperOptionsToolBlocksWorkflow.test.tsx`                  | `src/webview/models/sections/roles/propDraft.ts`, `src/webview/developer/DeveloperOptionsPage.tsx`, `src/webview/components/ToolBlocks.tsx`                                                                       | `0.0%` (`377` missed) | `propDraft.ts` `100.00%`, `DeveloperOptionsPage.tsx` `100.00%`, `ToolBlocks.tsx` `100.00%` (all `100%` funcs; rapid local draft echoes, profile CRUD, clipped keyboard open, inline/editor diff expansion)    | 3 passed |

### Batch 28 Rule-3 red/green drill receipts (2026-12-09)

- **D136 (`src/host/checkpoints/checkpointLease.ts`):** disabled `!(await this.deps.isGone(owner))`
  live-owner guard in `recoverAbandoned` ->
  `test/unit/connectorRegistryHostTeamPanelCheckpointLeaseWorkflow.test.ts` failed (`RED_EXIT=1`);
  restored SHA-256 `2ecd816fe1d5…`.
- **D137 (`src/core/backendSelection.ts`):** forced `isCliSignInConsulted` to `true` on `modelApi`
  -> `test/unit/scheduledDelegateImageResizeBackendSelectionReviewCmdWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `171424b39c65…`.
- **D138 (`src/host/team/teamCleanup.ts`):** disabled `ref.name.includes('..')` path-traversal ref
  filter -> `test/unit/panelGitExecClientLspConsentWorktreeSessionCleanupWorkflow.test.ts` failed
  (`RED_EXIT=1`); restored SHA-256 `d707cb8822d9…`.
- **D139 (`src/webview/node/auth/Pairing.tsx`):** disabled `certificate.origin !== window.location.origin`
  same-origin certificate guard ->
  `test/unit/ownerGrantsPairingPlanPageAccountsDialogWorkflow.test.tsx` failed (`RED_EXIT=1`);
  restored SHA-256 `113c7d67279b…`.
- **D140 (`src/webview/components/ToolBlocks.tsx`):** disabled `rows.slice(0, OUTPUT_PREVIEW_LINES)`
  diff clipping -> `test/unit/propDraftDeveloperOptionsToolBlocksWorkflow.test.tsx` failed
  (`RED_EXIT=1`); restored SHA-256 `99a3e9f67f35…`.

## Gates

- `eslint --max-warnings=0`: `0` errors across all retained suites.
- `npm run typecheck:unit`: `0` errors across all retained suites.
- `npm run duplication`: `0` clones.
- `npm run check:catches`: all catch sites and counts match baseline.

## Rule-3 & CodeQL Review Audit (PR #326, 2026-12-26)

Following Codex P1 (`PRRT_kwDOUkzj5M7JOMjG`, `AGENTS.md` Rule 3) and CodeQL alert #1000 (`js/file-system-race`), a full audit of all 140 suites removed every hand-written transport, process, fetch, store, CDP, and editor-API stand-in so 100% of the retained **126 suites** run pure real code only:

- **Removed 14 stand-in suites:** `mcpConnectionWorkflow.test.ts`, `mcpToolsAndHttpWorkflow.test.ts`, `authServiceWorkflow.test.ts`, `devicePairingWorkflow.test.ts`, `voiceProcessesAndDictationHostWorkflow.test.ts`, `browserRuntimeStoreWorkflow.test.ts` (also resolves CodeQL #1000; already covered by `test/unit/runtimeStore.test.ts`), `browserPageCheckWorkflow.test.ts`, `browserRunWorkflow.test.ts`, `browserRecorderAndCompanionRecorderWorkflow.test.tsx`, `legalRegistryWorkflow.test.ts`, `resourceWindowWorkflow.test.ts`, `voicePaidAndProviderReadsWorkflow.test.ts`, `accountPaidEntryWorkflow.test.ts`, and `productionAudioWorktreeRegistryScheduledDelegateWorkflow.test.ts`.
- **Stripped stand-in blocks from 5 suites (retaining pure real-code cases):** `machineEnginesWorkflow.test.ts` (removed `fakeMachine`), `teamTryAndPlaybookReportsWorkflow.test.ts` (removed `makeTryHost`), `ownerGrantsPairingPlanPageAccountsDialogWorkflow.test.tsx` (removed `NodePairing` fake-response block), `modelScansAndAcpAssistWorkflow.test.ts` (removed `makeStore`/`fetchModels` block), and `webFetchToolAndNetworkFailureWorkflow.test.ts` (removed `ideWebFetchTools` fake-`fetchPage` block).
