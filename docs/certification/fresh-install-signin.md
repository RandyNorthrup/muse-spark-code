# Fresh-install Muse Code in-panel sign-in fix

2026-12-09, Windows 11 (`win32-x64`), branch `fix/fresh-install-signin`, based on `origin/main` (`da7c052e9e`). **0 model attempts, 0 paid calls, 0 credential reads, 0 network sign-in submissions.**

## Root causes reproduced on a fresh install

1. **No-folder VS Code window refused native startup (`src/extension.ts`, `src/host/checkpoints/checkpointLocation.ts`):**
   - On a fresh VS Code install (no workspace folder open, `workspaceRoot === undefined`), `checkpointLocation(undefined, ...)` returned `undefined` cleanly, but `src/extension.ts` wired `isNamespaceKnown: () => checkpointRoot !== undefined`, making `isNamespaceKnown()` return `false`.
   - Clicking **Sign in with Muse Code** ran `AuthService.signInWithCli()` -> `runDeviceSignIn()` -> `connectAccountSession()` -> `backend.admitWorkspaceHost()` -> `checkpoints.markNativeBackend()`, which threw `Error(UI_TEXT.checkpointsNativeUnsafe)` before `muse serve` could even spawn. `AuthService.signInWithCli()` caught that throw and displayed `UI_TEXT.signInFailed` (`"Could not start in-panel sign-in. Check Muse Code and try again."`).
   - The same condition also broke terminal sign-in (`runCliInTerminal`), installer launch (`runInstallerInTerminal`), `account/read` / `account/logout` probes, Muse Code chat starts, and Model API turns whenever no folder was open.
   - **Fix:** Added `resolveCheckpointNamespace` (`src/host/checkpoints/checkpointLocation.ts`) and wired it in `src/extension.ts`. A folder-less window resolves `{ location: undefined, isNamespaceKnown: true }` (`availability()` stays `'noFolder'`), while an open workspace folder whose canonical identity cannot be resolved still fails closed with `{ location: undefined, isNamespaceKnown: false }`.

2. **Short-lived account host 30 s shutdown hang and uncaught close failure on Windows Muse Code `1.4.28+` (`src/host/auth/accountHost.ts`, `src/host/auth/deviceSignIn.ts`):**
   - Live reproduction against installed `Muse Code 1.4.28 (1.4.28-R10562.1)` (`muse-bin-1.4.28-R10562.1.exe`) with fresh `globalStorage`, `agentData`, and `XDG_CONFIG_HOME`:
     - Without `--no-session-log`: `muse serve --disable-shell` answered `initialize` (`255 ms`) and `account/read` (`1 ms`), then **did not exit on `stdin` EOF**, hanging for the entire `30,000 ms` `RESOURCE_MUSE_SHUTDOWN_MS` window until `museResourceLaunch` force-stopped the Windows job (`TerminateJobObject`) and threw `Error: Muse Code shutdown force-stopped its registered tree` (`+33,954 ms`).
     - In `src/host/auth/deviceSignIn.ts`, `finally` awaited `session.close()` without catching close errors (unlike `onAccountHost` in `accountHost.ts`), so a forced teardown overwrote even a completed `'signedIn'` / `'cancelled'` / `'denied'` / `'expired'` / `'timedOut'` outcome with `UI_TEXT.signInFailed`.
     - With `--no-session-log` (supported since Muse Code `1.3.0`), `muse serve --no-session-log` answered `initialize` (`experimentalApi: true`, `sessionDurability: "ephemeral"`), `account/read`, `account/loginCancel`, and `account/loginStart` validation, touched no session log on disk, and exited cleanly with code `0` in `13–17 ms` (`muse serve: exit reason recorded: stdin_closed`).
   - **Fix:** Added `MUSE_NO_SESSION_LOG_ARG` (`--no-session-log`) and `accountServeArguments` (`src/host/auth/accountHost.ts`) for the short-lived experimental account host, and extracted `closeAccountHost` to wrap teardown across `onAccountHost`, `connectAccountSession`'s `catch`, and `deviceSignIn.ts`'s `finally`. `AuthService.signInWithCli()` now logs fixed causes via `causeForLog` (withholding raw paths/accounts).

## Live fresh-install verification (`muse-bin-1.4.28-R10562.1.exe`)

With non-existent temp `globalStorage`, fresh `agentData`, fresh `XDG_CONFIG_HOME`, and `workspaceRoot = undefined` (exact `src/extension.ts` wiring):

- `resolveCheckpointNamespace(undefined, ...)` -> `checkpointRoot=undefined`, `isNamespaceKnown=true`, `availability=noFolder` (`+1 ms`)
- `connectAccountSession` compiled both Windows job helpers fresh (`MuseSparkJob`, `MuseSparkMcpJob`) and completed MSP `initialize` (`+1,103 ms`)
- `account/read` -> `{ credentialRequired: true, state: 'loggedOut' }` (`+1,104 ms`)
- `session.close()` -> clean exit code `0` and drained Windows job in **`148 ms`** (down from `30,431 ms` + force-stop throw)

## Verification and Rule-3 red/green drills

- **Unit suites (`4/4` files, `24/24` tests):** `test/unit/freshInstallSignIn.test.ts` (`6`), `test/unit/checkpointStorageGuard.test.ts` (`3`), `test/unit/conversationCheckpoints.test.ts` (`2`), `test/unit/runtimeConversationCheckpoints.test.ts` (`13`).
- **Rule-3 drills (`test/unit/freshInstallSignIn.test.ts`, byte-exact SHA-256 restore):**
  - `SIGNIN-DRILL-1-NOFOLDER` (`src/host/checkpoints/checkpointLocation.ts`: mutate `workspaceRoot === undefined` branch back to `isNamespaceKnown: false`): `RED=1 GREEN=0 MATCH=true SHA=ff14a65862c1`
  - `SIGNIN-DRILL-2-NOSESS` (`src/host/auth/accountHost.ts`: omit `MUSE_NO_SESSION_LOG_ARG` insertion in `accountServeArguments`): `RED=1 GREEN=0 MATCH=true SHA=ed223ee62e88`
  - `SIGNIN-DRILL-3-CLOSE` (`src/host/auth/accountHost.ts`: rethrow from `closeAccountHost`): `RED=1 GREEN=0 MATCH=true SHA=ed223ee62e88`
- **Static gates:** `npm run typecheck` (`7/7` tsconfigs PASS), `eslint --max-warnings=0` (`0` errors, `0` warnings), `prettier --check` PASS, `jscpd` (`0` clones), `npm run deadcode` (`knip`, `0` issues), `check:l10n` (`0` problems), `check:reference` PASS, `check:roadmap` PASS, `check:plan` PASS, `check:catches` PASS (`All catch sites and counts match the baseline`), `check:crypto` PASS, `check:usable-reply` PASS, `check:workflow-scripts` PASS, `cycles` (`0` circular), `npm run build` PASS.
