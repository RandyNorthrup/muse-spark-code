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
