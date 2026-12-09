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

## Gates

- `eslint --max-warnings=0`: `0` errors across all 10 suites.
- `npm run typecheck:unit`: `0` errors.
- `npm run duplication`: `0` clones.
- All 10 suites: `46/46` passed.
