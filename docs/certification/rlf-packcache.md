# RLF-PACKCACHE — Prefix-cache-aware ObservationPack, 12h/long-context compaction rates, and provider compaction defaults

Branch `feat/pack-cache-aware`, Windows 11 Pro (Node `v24.20.0`), `2026-12-05`. Base: `int/cifix-check` (`3992ab13f056f835ce15ca8ff8f8ff8c9fb581b2`). Zero live or paid model requests.

## Motivation & primary sources (read 2026-12-05)

1. `arXiv:2611.22238` (Nov 2026, >20,000 agent runs): naive mid-prefix historical masking increases dollar spend by 38–116% under 10× prompt caching; December 2026 write-to-read ratios span 20×–80× (`muse-ember-1.0` 25×, `muse-wonder-1.0` 20×, `claude-opus-5-5` 25×/40×, `claude-fable-5-2` 50×/80×, `gpt-6.2-sol` 25×/50×).
2. Owner direction (`2026-12-05`, logged in `owner-decisions.txt`): no hardcoded compaction caps, while default compaction values follow each provider's published recommendation:
   - **Meta:** `900,000` tokens on `1,048,576` window (`https://dev.meta.ai/docs/coding-agents`, `model_auto_compact_token_limit = 900000`; scaled proportionally on smaller windows).
   - **Anthropic:** `150,000` input-token trigger, `50,000` minimum occupancy (`https://platform.claude.com/docs/en/build-with-claude/compaction-threshold`).
   - **OpenAI:** `85.5%` of context (`(context_window * 95 / 100) * 9 / 10`, `https://github.com/openai/codex/blob/main/codex-rs/protocol/src/openai_models.rs`).
   - **Gemini:** `50%` minimum occupancy and `30%` preserved tail without the `20,000`-token clamp (`https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/context/chatCompressionService.ts`).
   - Other providers (including xAI, whose `85%` value was seen only on third-party `metagrok.io` and not an official xAI doc) keep the honest fallback (`50%` min occupancy, `90%` near-window, up to `20,000` / `8%` tail).

## What changed

- `src/core/backends/modelapi/observationPacking.ts` (+ type re-export in `modelApiToolsEntry.ts`): added `PackCachePolicy` to `project(input, policy?)` and `noteSent(input, policy?)`. When `prefixCached` is `true`, outputs reaching `OBS_PACK_WHOLE_SENDS` defer mid-prefix swaps while cache is warm unless exact suffix batch break-even clears (`expectedRemainingRequests * savedTokens * readRate > postSwapSuffixTokens * (writeRate - readRate)`), checking every eligible suffix start index so a deep prefix stays intact while a cheap near-tail output can still pack. At a cold-cache boundary (`cacheCold: true`), deferred eligible outputs promote in one batch with `0` invalidated suffix tokens. Added `invalidatedTokens()` reporting suffix tokens invalidated by warm swaps honestly. Ingestion-time packing (`markEarly` and `> SHELL_PACKED_MAX_CHARS`, `sends === 0`) remains immediate with `0` invalidation. Zero-arg and `prefixCached: false` callers keep exact legacy behavior.
- `src/core/backends/modelapi/autoCompact.ts`: widened `AutoCompactModel.cacheDuration` to `'5m' | '1h' | '12h'` (using explicit `cacheWrite12h` or `OPENAI_CACHE_WRITE_12H_MULTIPLE`), fixed `rates()` to read `longContextTier`'s `cachedInput` / `cacheWrite*` rates past `fromTokens`, added `expectedRemainingRequests()`, and accepted optional `nearWindowTokens` / `minOccupancyTokens`.
- `src/core/backends/modelapi/compactionDefaults.json` & `compactionDefaults.ts`: cited provider-recommended compaction table validated via `zod/mini` and `resolveCompactionDefaults(provider, windowTokens, overrides?)` where any positive integer user override replaces the default with no hardcoded upper cap.
- `src/core/backends/modelapi/ModelApiHost.ts`: wired `packCachePolicy(resolved)` (cold check on model switch, post-compaction, or TTL expiry using `CACHE_TTL_MS_{5M,1H,12H,24H}`), keyed `projectedPackPolicy` onto the exact sent `finalInput` array passed to `noteSent`, recorded `compactionPrefix.cachedTokens` for warm-cache compaction economics (replacing hardcoded `0`), and wired `resolveCompactionDefaults` into `compactionTail()` and `maybeAutoCompact()`.
- Added machine-scoped settings `museSpark.modelApiAutoCompactThresholdTokens` and `museSpark.modelApiAutoCompactTailTokens` (`default: 0`, `minimum: 0`, no `maximum`) in `package.json`, all 15 `package.nls*.json`, `src/shared/constants.ts`, `src/host/settings.ts`, `src/host/backend/modelApiBackendManager.ts`, `src/extension.ts`, `src/shared/featureCatalog.ts`, regenerated reference (`122` settings), `README.md`, and `CHANGELOG.md`.

## Audit note: `withoutPinnedConstraints` (`ModelApiHost.ts:18982`)

Audited `withoutPinnedConstraints(current.input, this.pinnedConstraints)` during compaction. Per `PLAN.md:20590-20612`, `RLF-PINNED` is currently dormant (`IS_CONSTRAINT_PINNING_EVALUATED = false`, so `pinnedConstraints` is empty in production), and `PLAN.md:20595` explicitly mandates that pinned blocks are never sent through the summarizer, while `test/unit/constraintPins.test.ts:293` pins `replay[1].turnId === 'pinned'`. Left the contract intact rather than breaking `PLAN.md:20595`; if `RLF-PINNED` later activates via its paired eval, re-evaluate placing the pinned block at tail on second+ compactions to preserve live-prefix cache reuse.

## Tests (real code only)

- New `test/unit/packCacheAware.test.ts` (10 tests): warm refusal at 25× (`muse-ember-1.0`) and 80× (`claude-fable-5-2`), unknown-horizon deferral + cold-boundary batch promotion (`invalidatedTokens() === 0`), selective profitable trailing-suffix promotion preserving expensive deep prefix (`invalidatedTokens() > 0`), immediate ingestion-time packing (`markEarly` & `> SHELL_PACKED_MAX_CHARS`), `prefixCached: false` compatibility, `AutoCompact` `'12h'` explicit & `2.5×` rates, `longContextTier` `cachedInput` ratio check (`25`, not `75`), provider defaults citations, per-provider values (incl. Gemini `30%` tail without `20,000` clamp), and uncapped user overrides.
- Re-ran `autoCompact.test.ts` (28), `invariants.test.ts` (42), `constraintPins.test.ts` (10), `metaRequestGoldens.test.ts` (8), `manifest.test.ts` (41), `featureCatalog.test.mjs` (5): **7/7 suites, 144/144 passed**.

## Red/green drills (rule 3)

| ID     | Mutation                                                             | Filter                                     | Exit | Restored |
| ------ | -------------------------------------------------------------------- | ------------------------------------------ | ---- | -------- |
| PACK-1 | Drop `!shouldDeferWarmSwap` guard in `observationPacking.ts`         | `keeps warm historical outputs whole`      | `1`  | `true`   |
| PACK-2 | Disable `input.cacheDuration === '12h'` branch in `autoCompact.ts`   | `prices 12h cacheDuration`                 | `1`  | `true`   |
| PACK-3 | Drop `activeTier?.cachedInput` in `autoCompact.ts`                   | `uses longContextTier cachedInput`         | `1`  | `true`   |
| PACK-4 | Force `defaultTailTokens` to legacy clamp in `compactionDefaults.ts` | `returns documented defaults per provider` | `1`  | `true`   |

## Gates (final tree, exit codes)

- `prettier --write` on touched files: `0`
- `eslint --max-warnings=0` on all touched `.ts` files: `0`
- `npm run check:l10n`: `0` (302 manifest strings across 15 locales, 0 problems)
- `npm run check:reference`: `0` (95 features, 75 commands, 122 settings, 33 slash, 381 CLI)
- `npm run check:catches`: `0` (baseline matches)
- `npm run check:host-api`: `0` (0 problems)
- `npm run duplication`: `0` (0 clones / 4,612 files)
- `npm run check:no-output-cap` & `check:no-round-cap`: `0`
- `npm run typecheck:host` & `typecheck:unit`: `0`

Full non-junctioned `npm run build` runs on integration in `mx-sec`. No UI change, no new escape hatches in `src/`.
