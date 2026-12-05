# RLF-PROVSYNC2 — Provider catalog sync (2026-12-05), Gemini 4 Argon reroute, and Muse Ember 1.0

Branch `feat/provsync-2026-12`, Windows 11 Pro (Node `v24.20.0`), `2026-12-05`. Base: `int/cifix-check` (`3992ab13f056f835ce15ca8ff8f8ff8c9fb581b2`). Zero live or paid model requests.

## Primary sources read 2026-12-05

1. `models.dev/api.json` via `node scripts/sync-provider-catalog.mjs --fetch` / `--sync --date 2026-12-05 --sha256 304061881f0ccae863a8a2c898ba8d725666d1b88cd719109009ee1d4f6c5ccb` (`6,776,988` raw bytes; `338,523` sealed snapshot bytes across all 15 providers, under the 512 KiB cap).
2. `https://aistudio.google.com/docs/changelog#12-01-2026`: effective `2026-12-15`, `gemini-4-argon` leaves Google AI Studio and all API requests automatically route to `gemini-4-carbon` at Gemini 4 Carbon rates (`$4.00` input, `$0.20` cached input, `$20.00` output per 1M tokens). Verified `gemini-2.5-pro` → `gemini-3.8-flash` and `gemini-2.5-flash` → `gemini-3.5-flash-lite` became active on `2026-12-01`.
3. `https://dev.meta.ai/docs/muse-ember`: `muse-ember-1.0`, Standard mode only (no Contributor variant), `1,048,576` context window, `524,288` max output tokens, reasoning effort `"minimal"` to `"max"` (default `"max"`).
4. `https://dev.meta.ai/docs/pricing-rate-limits`: re-verified `standard` (`$1.25`/`$0.15`/`$4.25`), `contributor` (`$0.10`/`$0.002`/`$0.20`), and `wonder` (`$4.00`/`$0.20`/`$20.00`) unchanged; recorded `muse-ember-1.0` two-tier pricing (`$0.10` input / `$0.004` cached input / `$0.50` output per 1M tokens up to `200,000` input tokens including cached; `$0.30` / `$0.012` / `$1.50` per 1M billed in full for more than `200,000` input tokens, `fromTokens: 200_001`).
5. `https://dev.meta.ai/docs/reasoning`: confirmed `muse-ember-1.0` accepts `minimal` through `max` (`none` unsupported, returns HTTP 400).

## What changed

- `vendor/models-dev/snapshot.json` & `vendor/models-dev/VENDOR.json`: re-sealed at `2026-12-05` (`338,523` bytes).
- `src/core/providers/geminiReroutes.json`: added `gemini-4-argon` → `gemini-4-carbon` (`from: "2026-12-15"`, `docUrl: "https://aistudio.google.com/docs/changelog#12-01-2026"`, `readOn: "2026-12-05"`).
- `src/shared/constants.ts`: added `'muse-ember-'` to `MODEL_API_MODEL_PREFIXES`, `'muse-ember-1.0'` to `MODEL_EFFORT_LEVELS`, `MODEL_API_PRICED_MODELS.ember`, and `MODEL_API_LEGACY_CONTEXT_MODELS`; added `MODEL_API_PRICES_PER_MILLION.ember`, `MODEL_API_LONG_CONTEXT_PRICES_PER_MILLION.ember` (`fromTokens: 200_001`), and `MODEL_API_EMBER_MAX_OUTPUT_TOKENS` (`524_288`); bumped `MODEL_API_PRICES_VERIFIED_ON` to `'2026-12-05'`.
- `src/shared/paidBoundary.ts`: recognized `ember` in `modelApiPaidTier` while keeping value price imports out of the chat-startup boundary (`STARTUP017`).
- `src/shared/tokenRatePrice.ts` & `src/shared/paid.ts`: added `metaTierRatesForInput`, `metaWorstCaseTierRates`, `metaTierPrice`, and long-context display note via existing `UI_TEXT.paidProviderPriceTier` (zero new l10n keys required).
- `src/core/backends/modelapi/modelCapabilities.ts`: restricted `supportsStrictTools` to Spark tiers (`wonder` and `ember` remain off until captured live, rule 14).
- `src/core/backends/modelapi/modelPolicy.ts`, `autoCompactionAdmission.ts`, `ModelApiHost.ts`: shared `metaPriceCard(tier)` (attaching `longContextTier`) and assigned `MODEL_API_EMBER_MAX_OUTPUT_TOKENS` to `tier === 'ember'` (D121).
- `src/core/usage/insights.ts`, `journalRecord.ts`, `sessionBudget.ts`, `src/core/judge/admission.ts`, `src/core/team/teamPaid.ts`, `src/host/tab/tabConsent.ts`, `src/host/paid/accountPaidEntry.ts`, `src/runtime/exec/{runLedger,execFetch,runExec}.ts`: applied base (`<=200,000`) vs long-context (`>=200,001`) rates, conservative full-window reservation in headless exec (`$0.434573` for `100,000` max output), conservative fallback in single-arg `judgePriceOf`, team schedule ceiling quoting, and grant fingerprint inclusion (`metaTierPrice` keeps flat tiers byte-identical).
- Regenerated reference artifacts via `npm run reference:generate` (`docs/reference.md`, `docs/devices-reference.md`, `src/shared/reference/reference.generated.{json,ts}`, `src/runtime/reference.node.generated.ts`).
- Updated `CHANGELOG.md` under `[Unreleased]`.

## Tests (real code only)

- New `test/unit/modelApiEmber.test.ts` (5 tests): prefix/no-contributor check, policy + compaction `PriceCard` `longContextTier`, exact tariff flip at `200,000` vs `200,001` input tokens (cached included), `fitRequest`, `judgePriceOf` / `worstCaseJudgeCostUsd`, `quoteKeyTasksUsd`, `createRunLedger` reservation + exact settlement, `tokenRatePrice`, `524,288` max output, `minimal..max` efforts, `supportsStrictTools` omitted, and `createUsageRecord`.
- Updated `test/unit/syncProviderCatalog.test.mjs` and `test/unit/capabilityRecord.test.ts`: switched retired `openai/o3-mini` → `openai/gpt-5` (`deprecated`) and graduated `mistral/mistral-large-4` → `mistral/deepseek-v4-1-flash-1017` (`beta`).
- Updated `test/unit/geminiReroutes.test.ts`: length `5`, `gemini-2.5-pro`/`flash` active on `2026-12-05`, `gemini-4-argon` → `gemini-4-carbon` future on `2026-12-05` and active on `2026-12-15`.
- Updated `test/unit/journalRecord.test.ts` (`date: '2026-12-05'` + `muse-ember-1.0` row) and `test/unit/paletteRegistry.test.ts` (`muse-ember-1.0` tier row).

## Red/green drills (rule 3)

| ID     | Mutation                                                                  | Suite / filter                                                       | Exit | Restored |
| ------ | ------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---- | -------- |
| PROV-1 | Disable `>= longContext.fromTokens` in `src/shared/tokenRatePrice.ts`     | `test/unit/modelApiEmber.test.ts -t "switches total-request tariff"` | `1`  | `true`   |
| PROV-2 | Disable `longContextTier` branch in `src/runtime/exec/runLedger.ts`       | `test/unit/modelApiEmber.test.ts -t "applies base and long-context"` | `1`  | `true`   |
| PROV-3 | Change `gemini-4-argon` `from` to `"2026-12-01"` in `geminiReroutes.json` | `test/unit/geminiReroutes.test.ts -t "gates dated reroutes"`         | `1`  | `true`   |

## Gates (final tree, exit codes)

- `prettier --write` on all touched files: `0`
- `eslint --max-warnings=0` on all touched `.ts` / `.mjs` files: `0`
- `npm run check:catches`: `0` (all catch sites and counts match baseline)
- `npm run typecheck` (all 7 projects): `0`
- `npm run check:l10n`: `0` (0 problems)
- `npm run check:reference`: `0` (95 features, 75 commands, 120 settings, 33 slash, 381 CLI)
- `npm run check:host-api`: `0` (0 problems)
- `npm run duplication`: `0` (0 clones / 4,611 files)
- `npm run cycles`: `0` (0 / 4,921 files)
- `npm run deadcode` (`knip`): `0`
- `node scripts/sync-provider-catalog.mjs --check`: `0` (`338,523` bytes, 2 files sealed)
- Targeted unit suites (`modelApiEmber`, `modelApiWonder`, `geminiReroutes`, `syncProviderCatalog`, `capabilityRecord`, `paletteRegistry`, `effort`, `insights`, `journalRecord`, `runLedger`, `tabConsent`, `judgeAdmission`, `teamPaid`, `featureCatalog`): `0`

Full non-junctioned `npm run build` (including bundle-split verification) runs on integration in `mx-sec`. No UI change, no new escape hatches in `src/`.
