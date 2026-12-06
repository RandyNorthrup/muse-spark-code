# Research synthesis — SDKs, providers, harnesses, and token efficiency (`2026-12-05`)

Follow-up to [synthesis-2026-11-02.md](synthesis-2026-11-02.md), 33 days later, audited directly against the `int/cifix-check` integration lineage (`2026-12-05`). Every finding below maps either to a concrete lane (§5) or an explicit "no, because" decision (§6).

## Verification note

- All npm versions come from `https://registry.npmjs.org/` (`2026-12-05`).
- `@muse-code/sdk` `1.4.14 → 1.4.25` was diffed tarball-to-tarball (`38` files, `+3,870/-298`).
- Muse Code `1.4.14–1.4.25` notes were read from `https://dev.meta.ai/docs/muse-code/changelog`.
- Meta `muse-ember-1.0` specifications and two-tier pricing were verified directly from `https://dev.meta.ai/docs/muse-ember`, `/docs/pricing-rate-limits`, `/docs/reasoning`, and `/docs/coding-agents` (`2026-12-05`).
- Provider catalog deltas came from syncing `https://models.dev/api.json` into `vendor/models-dev/snapshot.json` (`338,523` bytes, SHA-256 `304061881f0ccae863a8a2c898ba8d725666d1b88cd719109009ee1d4f6c5ccb`).
- `grok 1.0.77` (`@xai-official/grok`) ACP `initialize` handshake was captured live in an isolated empty home with zero credentials and zero model turns (`docs/certification/rlf-grokacp.md`).
- `@agentclientprotocol/claude-agent-acp@0.115.0` `--hide-claude-auth` and `strictMcpConfig` forwarding were verified directly in the unpacked npm tarball (`docs/certification/rlf-upsdk2.md`).

## 1. SDK, adapter, and CLI currency (`2026-11-02 → 2026-12-05`)

| Component                               | Prior pin | `2026-12-05` newest         | Status on `int`            | Key impact                                                                                                                                                                                                                                       |
| --------------------------------------- | --------- | --------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@muse-code/sdk`                        | `1.4.14`  | `1.4.25`                    | **Updated (`RLF-UPSDK2`)** | Fingerprint `sha256:6bf51806…2aa` (epoch `0`), `refuseDeclaredBreakingSchema: true`, `MUSE_SHELL_DROP_META_API_KEY=1`, 7 new additive RPC methods, `addNotificationListener`.                                                                    |
| `@agentclientprotocol/sdk`              | `2.4.0`   | `2.12.1`                    | **Updated (`RLF-UPSDK2`)** | Schema `v1.29.1 → v1.35.0`, EOF notification flush, SSE BOM, HTTP per-session POST ordering, relative stdio MCP rejection.                                                                                                                       |
| `@modelcontextprotocol/sdk` (test-only) | `1.32.2`  | `1.32.2` (v2 split `2.4.0`) | Kept `1.32.2`              | Keep hand-rolled MCP client (`D213`).                                                                                                                                                                                                            |
| `@agentclientprotocol/claude-agent-acp` | `0.100.0` | `0.115.0`                   | **Updated (`RLF-UPSDK2`)** | Verified `--hide-claude-auth` (`dist/hide-claude-auth.js:37,48,160`) and `...userProvidedOptions` / `strictMcpConfig` (`dist/v1/acp-agent.js:8097,8236`).                                                                                        |
| `@agentclientprotocol/codex-acp`        | `2.5.0`   | `2.13.0`                    | Tracked (user-installed)   | Replay cursors, `auth/status`, per-model reasoning efforts, bundles Codex `0.172.0`.                                                                                                                                                             |
| `@openai/codex`                         | `0.160.x` | `0.174.0`                   | Verified (`RLF-CODECFIX`)  | Code Mode, `/presets`, deferred tool indexing, and observe-only `PreModelRequest` / `PostModelRequest` hooks (verified in `codex-rs/hooks/schema/generated/model-request.command.input.schema.json`; unmapped to native Muse Code `hooks.json`). |
| `@google/gemini-cli`                    | `0.66.0`  | `0.72.0`                    | Tracked (user-installed)   | `--allowed-mcp-server-names` intact; multimodal eviction, `thoughtSignature` fixes.                                                                                                                                                              |
| `@github/copilot`                       | `1.0.105` | `1.0.121`                   | Tracked (user-installed)   | Honors `--max-ai-credits` in ACP mode.                                                                                                                                                                                                           |
| `@xai-official/grok` (Grok Build CLI)   | none      | `1.0.104`                   | **Added (`RLF-GROKACP`)**  | Native ACP v1 stdio (`grok agent --no-leader stdio`); no ambient user-MCP disable flag yet, so autonomous team-worker spawn fails closed.                                                                                                        |
| `zod`                                   | `4.6.7`   | `4.6.7`                     | Current                    | —                                                                                                                                                                                                                                                |

### Open upstream issues filed `2026-11-02` (all still open)

- `meta-models/muse-code-sdk#134` — `muse serve` refuses `-c mcpServers.<name>.enabled=false`.
- `meta-models/muse-code-sdk#51` — Session housekeeping over MSP (`archive`, `unarchive`, `delete`, search, export).
- `openai/codex#16045` — `-c 'mcp_servers={}'` silently no-ops instead of clearing MCP servers.
- `github/copilot-cli#5336` — Per-run switch to disable user MCP servers under `--acp`.

## 2. Provider, model, and pricing updates

- **Meta (`muse-ember-1.0`):** `1,048,576` context, `524,288` max output, Standard mode only (no `-contributor` variant), `minimal..max` reasoning effort (default `max`; `none` rejected with HTTP 400), two-tier pricing billed in full at the tier rate: `$0.10 / $0.004 / $0.50` per 1M `<= 200,000` input tokens (including cached), `$0.30 / $0.012 / $1.50` per 1M from `200,001` input tokens (`RLF-PROVSYNC2`).
- **Google Gemini:** `gemini-2.5-pro` and `gemini-2.5-flash` reroutes turned active `2026-12-01`; added scheduled `gemini-4-argon → gemini-4-carbon` reroute effective `2026-12-15` (`src/core/providers/geminiReroutes.json`). Added retry for empty-stream `MALFORMED_RESPONSE` / `MALFORMED_FUNCTION_CALL` candidate finishes (`RLF-CODECFIX`).
- **xAI / Grok:** `grok-4.7` flagship (`500K` ctx/out, `$2/$6`, `$0.50` cached `<200K`; `$4/$12/$1` `>=200K`), `grok-build-0.1` and `grok-imagine-image-quality` retired, `GROK_API_KEY` alias stripped by `withoutCredentials`, `auth.x.ai` `registration_endpoint` still `null`, xAI docs moved to `docs.grok.com`. `grok-4.5..4.7` already refuse Thinking-off (`reasoning.effort: "none"`) before dispatch.
- **Other providers:** `vendor/models-dev/snapshot.json` refreshed (`+144` added, `-115` removed, `~137` repriced across 15 providers, including `claude-fable-5-2`, `gpt-6.2-astra` / `gpt-6.2-sol`, `gemini-4-{hydrogen,neon,carbon}`, `glm-5.4`, Groq `gpt-oss-*` repricing, Mistral `mistral-large-latest`).

## 3. Competing harness convergence

- **Code Mode (`Pi v1.8.0`, `OpenCode v2.4.5`, `Codex rust-v0.174.0`):** three major harnesses converged on isolated sandboxed JavaScript execution to batch/filter multiple tool or MCP calls in one turn before appending a compact result to the prompt prefix. Captured as planned **D265 / M130** (`RLF-CODEMODE`).
- **MCP resilience (`OpenCode v2.4.5`):** cached pinned startup listings, lazy reconnect, retry after token refresh, and backgrounding slow MCP calls (`Muse 1.4.24`). Queued as `RLF-MCPRESILIENCE`.
- **Context folding / fork subagents:** read-only forked subagents inheriting the parent's warm prefix cache. Queued as `RLF-FORKSUBAGENT`.

## 4. Token-efficiency & prefix-cache science

Key literature:

- Yang et al., `arXiv:2611.22238` (_Context Has a Price_, Nov 2026): upfront context injection increased dollar cost 33–42% and eager historical output removal increased dollar cost 38–116% under prefix caching due to cache invalidation and compensating reads.
- _TokenPilot_ (`arXiv:2606.17016`): dual-granularity ingestion-time + cold-boundary batched eviction.
- _Production Copilot Coding Agent Traces_ (`arXiv:2608.00101`): ~90% intra-turn cache hit rate collapsing to ~55% across boundaries and raw compactions.
- _Context-Folding_ (Sun et al.): `branch`/`return` localized trajectories folded back to the parent thread.

**Fixed in `RLF-PACKCACHE`:**

1. `ObservationPack` no longer mutates warm already-sent historical tool outputs mid-prefix after 2 sends unless exact per-suffix batch USD break-even clears (`expectedRemainingRequests * savedTokens * readRate > postSwapSuffixTokens * (writeRate - readRate)`). Deferred swaps batch at cold boundaries (`cacheCold: true`) with zero invalidation; ingestion-time packing stays immediate.
2. `AutoCompact` now prices `'12h'` cache retention and long-context cache read/write tiers and reads live `cachedTokens`.
3. Default compaction triggers and tails follow primary-source provider recommendations (`src/core/backends/modelapi/compactionDefaults.json`: Meta `900,000` on 1M, Anthropic `150,000`/`50,000`, OpenAI `85.5%`, Gemini `50%`/`30%` tail with no `20,000` clamp), with uncapped machine-scoped overrides `museSpark.modelApiAutoCompactThresholdTokens` and `museSpark.modelApiAutoCompactTailTokens`.

## 5. Lane status summary

### Implemented on `int/cifix-check` (`2026-12-05`)

- `RLF-PROVSYNC2` (`docs/certification/rlf-provsync2.md`) — catalog sync, `muse-ember-1.0` two-tier pricing, `gemini-4-argon` reroute.
- `RLF-PACKCACHE` (`docs/certification/rlf-packcache.md`) — cache-aware observation packing, `12h`/long-context compaction math, cited provider compaction defaults + uncapped overrides.
- `RLF-CODECFIX` (`docs/certification/rlf-codecfix.md`) — empty Gemini malformed finish retry, Codex `PreModelRequest`/`PostModelRequest` doc alignment, codec/timeout/413 audits.
- `RLF-GROKACP` (`docs/certification/rlf-grokacp.md`) — Grok Build ACP v1 preset with fail-closed team-worker fence.
- `RLF-UPSDK2` (`docs/certification/rlf-upsdk2.md`) — `@muse-code/sdk` `1.4.25`, `@agentclientprotocol/sdk` `2.12.1`, `claude-agent-acp` `0.115.0`, `MUSE_SHELL_DROP_META_API_KEY=1`, `refuseDeclaredBreakingSchema: true`.

### Queued Tier-2 lanes (post-`0.19.1`)

- `RLF-CODEMODE` (`M130`, `D265`) — opt-in sandboxed JS Code Mode.
- `RLF-STRUCTOUT` — Anthropic `output_config.format` and Gemini `responseSchema` (requires live capture per provider).
- `RLF-MCPRESILIENCE` — cached pinned MCP listings, reconnect, and background slow MCP calls.
- `RLF-FORKSUBAGENT` — read-only forked subagents reusing parent's warm prefix cache.
- `RLF-MUSE1425` — surface captured Muse Code `1.4.14–1.4.25` MSP methods and `ItemKind` renderers.
- `RLF-DEFERCORE` — extend `M128` append-only `tool_search` deferral to rarely used built-in tools.
- `RLF-ACPV2` — ACP v1 unstable housekeeping and v2 child sessions.
- `RLF-REMOTE` — `src/runtime/node/` listener + remote companion approvals UI.
- `RLF-EVALDOLLARS` — expand paired eval to report cached-dollar cost per solved task.

## 6. Explicit "no, because" decisions

1. **No hardcoded product compaction caps** (`D121`; owner `2026-12-05`): defaults follow provider recommendations and remain uncapped when overridden.
2. **No unsandboxed in-process plugins:** preserves approval cards, `D48` paid consent, and the secret boundary (`D265` mandates isolated execution).
3. **No consumer Claude OAuth / subscription proxying (`D262`).**
4. **No upfront always-on semantic code injection** (`arXiv:2611.22238`).
5. **No gratuitous mid-session model switching** (preserves warm KV prefix cache; `D261` fallback triggers only on refusals/overloads/outages).
6. **No swapping hand-rolled MCP client for `@modelcontextprotocol/client` v2 (`D213`).**
7. **No self-rewriting harness inside the shipped product.**
8. **No opaque server-side compaction as default.**
9. **No calling `muse serve`'s `model/complete` before billed-tier safety is verified.**
10. **No Muse OS / node-image / desktop OS work while paused** (owner `2026-12-05`).
