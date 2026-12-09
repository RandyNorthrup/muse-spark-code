# Certification record — `0.19.2` hotfix (`2026-12-08`)

Branch: `fix/0.19.2-hotfix` (cut from `main` `746dfcf980`).

## 1. Double-scrollbar / unpinned chat fix (`src/webview/styles.css`)

- **Reproduced before fix (headless Chrome, real built bundle `dist/webview/main.js`):**
  - `palette` (`760 px` viewport): `documentElement.scrollHeight = 2634`, `window.scrollY = 80`, `.header-area` scrolled off-screen to `top: -80`, `.app` `scrollHeight = 2634` (`overflow: visible`), `.palette` `scrollHeight = 2419` (`overflow: visible`), `ul.palette-list` `2383 px` leaking directly into viewport scroll.
- **After fix (`src/webview/styles.css`):**
  - Scoped `:has(.app)` viewport lock (`html:has(.app), body:has(.app) { overflow: hidden; overscroll-behavior: none; }`, `:where(body:has(.app) > div:has(> .app)) { height: 100%; overflow: clip; }`), `.app { height: 100%; min-height: 0; overflow: clip; }`, `.header-area` and `.composer-area` `flex-shrink: 0`, `.body` `min-height: 0; overscroll-behavior: contain;`, `.palette` `overflow: hidden;`, `.palette-body` `flex: 1 1 auto; min-height: 0; overscroll-behavior: contain;`, `.mention-menu` `overscroll-behavior: contain;`. Non-chat surfaces (`tasks`, `devices`, `reporting`) keep normal page scrolling.
  - Verified in headless Chrome across `palette`, `palette-tips`, `transcript`, `stop-running`, `approval-several`, `questions-open`, `models-byo`, `signin-history` (all `scrollY = 0`, `documentElement.scrollHeight = innerHeight`, `headerTop = 0`, `composerBot = innerHeight`) plus an injected 40-message transcript at `360×420` (`main.body` `clientHeight = 289`, `scrollHeight = 2706`, `scrollTop = 2417`; `window.scrollTo(0, 500)` remained pinned at `scrollY = 0`).
- **Local visual looks (`npm run ui:look`, gitignored under `temp/ui-look/`):**
  - `temp/ui-look/palette.light.png` & `temp/ui-look/palette.dark.png`: header pinned at top, command palette cleanly bounded above composer with shadow intact, no outer scrollbar.
  - `temp/ui-look/transcript.light.png` & `temp/ui-look/transcript.dark.png`: header pinned at top, composer pinned flush at bottom with rounded focus ring intact and no blank gap beneath.

## 2. Meta `muse-ember-1.1`, provider catalog (`2026-12-08`), and SDK updates

- **Official Meta source check (`2026-12-08`):** fetched `https://dev.meta.ai/docs/models`, `https://dev.meta.ai/docs/muse-ember`, `https://dev.meta.ai/docs/pricing-rate-limits`, and `https://dev.meta.ai/docs/reasoning`.
  - `muse-ember-1.1`: Standard mode only (no Contributor variant on Model API), `1,048,576` context, `524,288` max output, reasoning effort `minimal`..`max` (default `max`), flat published pricing `$0.07` input / `$0.002` cached input / `$0.35` output per 1M tokens (no `>200K` long-context surcharge). Free promo week runs `2026-12-08` through `2026-12-15` 23:59 PT (150 RPM, 3M TPM); standard rates remain on the price card so hard caps and consent do not under-reserve after the promo ends.
- **Red-then-green proof (`AGENTS.md` rule 3):**
  - Ran `npx vitest run test/unit/modelApiEmber.test.ts -t "muse-ember-1.1"` before editing `src/`: **2 failed** (`AssertionError: expected undefined to be 'ember11'` at line 223; `Error: No verified price is available for this model` at `insights.ts:259`).
  - After updating `src/shared/constants.ts`, `src/shared/paidBoundary.ts`, `src/shared/paid.ts`, `src/core/backends/modelapi/modelPolicy.ts`, and `src/host/vscode/models/modelsPanelEntry.ts`: `modelApiEmber.test.ts` passed (`7/7`).
  - Per Codex review thread `PRRT_kwDOUkzj5M7Bf9uW` (`AGENTS.md` no-invented-provider-input rule), removed the synthesized `ledger.settleResponse` provider usage payload from `test/unit/modelApiEmber.test.ts` (retaining pure tariff/policy/reservation checks including `reserveUsd: '0.101401'`) and logged the pending owner-authorized Standard-tier `muse-ember-1.1` wire capture in `docs/real-life/unproven.md` (since `muse-ember-1.1` has no `-contributor` tier on Model API).
- **Live packed-product receipt (`Real use` `48193230476`, `2026-12-08`, `3/3 PASS`):**
  - Ref: `f6022795b769615a3db0d3a49c3a028592c04ff7` (`src/`, `vendor/`, and `package.json` unchanged afterward), `muse-spark-code-acp-0.19.1-linux-x64.tgz` (`SHA-256: bca2674138886cced1c1c35bd2ebb6a0d90e99be9524ddaacf9773669bd219cb`), recipe `docs/real-use/rc-2026-10-17.json`, model `muse-spark-1.3-contributor`, stated `6` calls / `$1.00` cap, `check RU` green (no startup trap, token sentinel, or key shape).
  - `one-word` (`plan`, `4456 ms`): `PASS`, `completed`, exit `0`, `1` req (`2,899` in / `236` out / `203` reasoning), `$0.000338` settled (`isUpperBound: false`, `settlement: priced`), `"quince"`.
  - `write-file` (`acceptEdits`, `8985 ms`): `PASS`, `completed`, exit `0`, `2` reqs (`6,108` in / `5,602` cached / `271` out / `181` reasoning), `$0.000117` settled (`isUpperBound: false`, `settlement: priced`), `"wrote hello.txt"`.
  - `below-minimum` (`plan`, `1718 ms`, cap `$0.01`): `PASS`, `budget_exceeded`, exit `5`, `0` reqs, `$0`, `"This run requires at least $0.117965."`.
  - Total: `3/6` calls, `$0.000455` settled (logged in `spend-ledger.txt`, cumulative `$0.000893` of `$60.00` authorized cap).
- **Provider catalog (`vendor/models-dev/snapshot.json`):** synced to `2026-12-08` (`https://models.dev/api.json`, `6,887,118` B download, `SHA-256: 682a8c4da92125953d94da6f4ce4600a0bbfebacd73f0136f1e1026d5ded6183`, sealed snapshot `341,146` B, `--check` pass).
- **Agent SDKs (D260):**
  - `@agentclientprotocol/sdk`: `2.12.1 → 2.13.2` (`0` audit advisories; `acpTeamContracts.test.ts` `55/55`).
  - `@agentclientprotocol/claude-agent-acp` pin: `0.115.0 → 0.115.1` (`dist/hide-claude-auth.js:37,48,160` verified `--hide-claude-auth` and `claude_subscription_not_supported`).
  - `@muse-code/sdk`: intentionally retained at `1.4.25` for this hotfix because `1.4.28` added a strict `package.json` `exports` map blocking subpath imports (`./dist/src/connection/*`, `./dist/src/fingerprint.js`, `./dist/src/msp.js`) and omitting `ChildStdioTransport` from its barrel (without `sideEffects: false`); upstream tracker: `https://github.com/meta-models/muse-code-sdk/issues`.

## 3. Archiving M110 (Muse Node) & M111 (Muse Desktop)

- Archived via `node scripts/plan-archive.mjs move --batch ... --allow-fact-change` from commit `746dfcf98`:
  - `milestones-746dfcf98-26301` (`M110`, lines `26301-27171`, `136,717` B, `sha256: f8cb40e427c302af2ddb30edeec013dc3243ec03d26d354b9403cdd628413149`)
  - `milestones-746dfcf98-27175` (`M111`, lines `27175-28008`, `122,561` B, `sha256: 1409b9c964fdf25ff8b66fdff6f889ed19756c8db89e0217b9e9b311b25efabd`)
  - Byte-identical reassembly verified (`sha256: e802b6c39fac7f37b360d9585f38a1d0b4cc57894347b5f58b5ba5460a75f606`); `PLAN.md` dropped from `3,460,742` B (`82.5%`) to `3,202,253` B (`76.3%`, `362,905` B room under `85%` gate), `0` format drift.
- Removed `M110` and `M111` from public `ROADMAP.md` (`public: false` in `docs/roadmap/entries.json`), removed `node-image` from `release.yml` (`actions: read` exact assertion `8 → 7` in `test/unit/manifest.test.ts`), removed non-required `desktop` smoke job from `ci.yml`, and set `desktop.yml`, `node-image.yml`, `node-os.yml`, and `node-packs.yml` to manual `workflow_dispatch` only.

## 4. PR `#302` CI fixes (`48194329336` / capacity `48194625818` on `e62939a4f4`)

- **`test/unit/estimatorPlanSnapshotRealPlan.test.ts` (7/41 failed on ubuntu shard 6, windows shard 11, macos shard 11):**
  - Cause: archiving `M110` (43 lanes) and `M111` (54 lanes) left 3 active `Starts` cells in `PLAN.md` citing individual archived lane IDs (`M114:D` line 27351, `M114:N` line 27352, `M117:P` line 28770) and `test/fixtures/estimator/plan-prerequisites.json` at `415` declarations (`318` active + `97` archived).
  - Fix: pointed `M114:D`, `M114:N`, and `M117:P` `Starts` cells at whole-milestone stubs (`after M111 (archived 2026-12-08)`, `after M110 (archived 2026-12-08)`, `after M96 and M109 and M110 (M110 archived 2026-12-08)` — matching `M116:I`, `M124:R`, `M124:O`), pruned only the `97` `M110:*`/`M111:*` entries and their references in `M114:D`, `M114:N`, `M116:I`, `M117:P`, `M124:R`, `M124:O` from `test/fixtures/estimator/plan-prerequisites.json` (`415 → 318`), and updated the count comment in `estimatorPlanSnapshotRealPlan.test.ts`.
  - Red → green: observed `7` failures (`unknown-prerequisite: M110:*, M111:*` and `318 vs 415`) on CI `48194625818`; after fix, `estimatorPlanSnapshotRealPlan.test.ts` passed `41/41` (`4041 ms`), `estimatorPlanSnapshot.test.ts` passed `32/32`, `plan:archive status` passed (`149`/`332`/`188` blocks intact), `check:plan` reported `0 drift`, and `check:roadmap` reported `268 entries; ROADMAP.md is current`.
- **`test/unit/resourceHandoffDeadline.test.ts` (1/3 failed on windows shard 13, `5955 ms`):**
  - Cause: the first `runHandoff` timed a cold admission (first-call lazy loader / Windows job-helper startup), allowing `admissionMs` to exceed `warmAdmission + SLOW_ADAPTER_MS / 2` so `timeoutMs = admissionMs + 1500` fired after the `3000 ms` warm adapter had already written `marker` and exited `0` (total `5955 ms`).
  - Fix: run one unmeasured cold warmup call before timing warm `admissionMs`, and size the adapter's marker delay to `deadlineMs + SLOW_ADAPTER_MS / 2` so a faster second-run admission cannot finish before `deadlineMs` (no production or runner timeout raised).
  - Red → green (`AGENTS.md` rule 3): omitting `timeoutMs: deadlineMs` in `resourceHandoffDeadline.test.ts` failed `detaches at an explicit deadline` (`DRILL_EXIT=1`, `AssertionError: expected true to be false`, `4133 ms`); restored, `resourceHandoffDeadline.test.ts` passed `3/3` (`8057 ms`, `detaches at an explicit deadline` `4377 ms`).
- **Scope note:** zero `src/`, `vendor/`, or `package.json` edits; live `Real use` receipt `48193230476` remains byte-identical on product code.

## 5. Unpublished `v0.19.2` & split-patch Chrome pin check (`0.19.3`)

- **Refusal (`Release` run `48214918715`, job `148000180206`, `2026-12-09T02:48:53Z`):**
  - Tag `v0.19.2` (`84026755dc` → `a1fff74dfc`, PR `#303`, `rule2-gate.mjs release` `10/10` attempt-1 green) stopped in `tag checks` at `node scripts/check-browser-runtime-pin.mjs`: `no single dated Linux Stable record for 159.0.8154.59`. Zero channels published (`GitHub Release`, `Marketplace`, `Open VSX`, `npm` all skipped). Tag `v0.19.2` stays untouched per `docs/RELEASING.md`; release advances to `0.19.3`.
- **Measured ChromiumDash cause (`2026-12-09T02:53Z`):**
  - Pinned runtime: `158.0.8127.107` (`2026-12-01T19:42:46.722Z`, expires `2027-01-15`).
  - Chrome for Testing Stable: `159.0.8154.59` (`r1739869`, all 6 `chrome-headless-shell` archives published; `.58` not listed in `known-good-versions.json`).
  - ChromiumDash Stable: `Windows` `159.0.8154.59` (`2026-12-02T20:41:25.576Z`, 1 hit), `Mac` `159.0.8154.59` (`2026-12-02T20:41:25.313Z`, 1 hit), `Linux` `159.0.8154.58` (`2026-12-08T19:47:09.111Z`, 0 hits for `.59`). Nine of the latest 12 Windows Stable entries in ChromiumDash have `0` Linux rows (standard Chrome Desktop split-patch numbering: e.g. `159.0.8154.58/.59`, `158.0.8127.107/.108/.109`, `158.0.8127.88/.89/.90/.91`).
- **Fix (`scripts/lib/browserRuntimeSources.mjs`, `scripts/check-browser-runtime-pin.mjs`, `docs/RELEASING.md`):**
  - Added `resolveDesktopStableDate(releasesByPlatform, version)` requiring exact single dated Stable records on at least one desktop platform and, for any platform lacking an exact record, requiring a single highest dated earlier Stable sibling in the exact same `MAJOR.MINOR.BUILD` branch. `publishedAtMs` uses only exact-version desktop records (`Math.min(...exactTimes)`), so an older sibling can never shrink pin lag. `EXPIRY_DAYS = 45` and `LAG_DAYS = 14` are unchanged.
  - Added `node scripts/check-browser-runtime-pin.mjs` to `docs/RELEASING.md`'s pre-tag command pair.
- **Live check & fail-closed drills (`2026-12-09T02:58Z`, real ChromiumDash responses):**
  - `node scripts/check-browser-runtime-pin.mjs` → `ok   159.0.8154.59 is 1.041 days newer than the pinned 158.0.8127.107 (at most 14); split-patch sibling(s): Linux 159.0.8154.58` (`exit 0`).
  - Live exact `158.0.8127.107`: exact on all 3 platforms (`1796154166722`).
  - Duplicate exact Windows row: refused (`multiple Windows Stable records for 159.0.8154.59`).
  - Undated exact Mac row: refused (`undated Mac Stable record for 159.0.8154.59`).
  - Missing Linux `159.0.8154.*` branch: refused (`no single dated Linux Stable record for 159.0.8154.59 or an earlier 159.0.8154.* sibling`).
  - Zero exact across all 3 platforms (`159.0.8154.99`): refused (`no single dated desktop Stable record for 159.0.8154.99`).
  - Duplicate Linux sibling row: refused (`no single dated Linux Stable sibling record for 159.0.8154.58`).
  - Mutated older Linux sibling timestamp (`1000`): `publishedAtMs` remained unchanged at `1796244085313` (cannot shrink lag).
- **Scope note:** zero `src/`, `vendor/`, or runtime dependency changes; `browserRuntime.json` stays on `158.0.8127.107`; live `Real use` receipt `48193230476` stays byte-identical on product code.
- **PR `#304` CI fix (`48217858900` / capacity `48218045872`, `macos-latest` shard 5 only; all other shards & checks green, `0` review threads):**
  - `test/unit/devicesPhase2Harness.test.mjs > fits a 177-module QR` hit `READY_TIMEOUT_MS = 2000` (`2672 ms`, preceded by `1361–1833 ms` across the 6 `SCENES`).
  - Profiled in real headless Chrome: `waitFor` took `1408 ms` locally (`74/74` content-hashed `/dist/webview/chunks/*.js` served uncached with `transferSize > 0` because `serveRepo` sent no `cache-control` and every test created/destroyed a fresh `BrowserContext` via `browser.newPage()`, plus `test/harness/index.html:7784` waited a dead `SETTLE_MS = 300 ms` even though `.devices-view` was already rendered `1 ms` after `webviewReady` and Devices steps already probe immediately with `whenReplied(..., 0)`).
  - Fix (`READY_TIMEOUT_MS = 2000` unchanged; zero `src/` edits): share one warmed `BrowserContext` across `beforeAll` warmup and `RVM100P2U` readiness tests (`RVM100W` keeps isolated `browser.newPage()` contexts for chunk-refusal/reload tests), add `cache-control: public, max-age=300, immutable` only on content-hashed `/dist/webview/chunks/` in `scripts/lib/harnessServer.mjs`, and pass `0` initial settle for `devices-*` in `test/harness/index.html`.
  - Measured result (real Chrome): probe `waitFor` dropped `1408 ms → 866–893 ms` (`74/74` chunks cached); `devicesPhase2Harness.test.mjs` passed `10/10` with every `RVM100P2U` test faster (`1106→792`, `1038→711`, `998→750`, `1030→711`, `1021→683`, `1050→737`, `1520→1129 ms`). Confirmed on macOS CI shard 5 (`48222250844`): total suite time cut in half (`36,165 → 17,364 ms`), `fits a 177-module QR` `2,672 ms (TIMEOUT) → 1,059 ms` (`10/10 PASS`).
- **PR `#304` second CI fixes (`48221951253` / capacity `48222250844` on `338bf2828d`):**
  - **CodeQL `#996` / `#997` (`test/harness/index.html`, `js/unvalidated-dynamic-method-call`):** replaced `steps[scenario]` computed property lookup (`Object.hasOwn` fixed `#996` but CodeQL raised `#997` on the computed lookup itself) with `findStep(name)` scanning `Object.entries(steps)` by strict key equality `key === name && typeof fn === 'function'` (zero dynamic property access; verified in real Chrome: `?scenario=toString` and `?scenario=__proto__` ignored with `0` errors; `?scenario=devices-qr` passes under `2000 ms`). All unit test shards on Ubuntu, Windows, and macOS (including `osImageBuild.test.mjs`, `teamPlaybookIntegration.test.ts`, and `devicesPhase2Harness.test.mjs`) already passed on `72f2c5a3c7` (`48228837733`).
  - **`test/unit/osImageBuild.test.mjs` (`ubuntu-latest` shard 8, `stages Pi firmware through a minted-key signed index and real gpgv`):** `openpgpMpi(bytes)` did not strip leading `0x00` octets per RFC 4880 §3.2; when `crypto.sign` minted a 256-byte RSA-2048 signature starting with `0x00` (`~1/256` per signature, `3` signatures per run ≈ `1.17%`), `body.length` (`256`) exceeded `ceil(bits / 8)` (`<= 255`) and real `gpgv` rejected the malformed MPI packet. Stripped leading `0x00` octets in `openpgpMpi` (`6/6` RFC 4880 §3.2 leading-zero vectors verified exact) and added `result.stderr` to `expect(result.status, result.stderr).toBe(0)`.
  - **`test/unit/teamPlaybookIntegration.test.ts` (`macos-latest` shard 9, `starts team work against the real policy and journals its brief`, `6236 ms` vs `5000 ms` while cases 2–3 took `31–50 ms`):** warmed one scratch `createTeamPlaybookIntegration` `start()`/`cancel()` + `FilePlaybookJournal.read()` inside `beforeAll` (non-Windows; `GOVERNED_ROUND_TIMEOUT_MS` unchanged, case `5000 ms` timeout unchanged).
