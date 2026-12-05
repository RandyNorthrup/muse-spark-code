# Certification record — `RLF-UPSDK2` (`2026-12-05`)

Branch: `feat/upsdk-2026-12` (branched from merged `int/cifix-check` @ `412e128e42a36634f8a8b8872e0a9ea4cfb08e5d`).
Date: `2026-12-05`.
Authority: `PLAN.md` D3 & D260 (agent SDKs, adapters, and CLIs wait for no release age).
Live model attempts counted: `0` (no real `muse` binary run, no paid/live calls).

## Dependency bumps and peer checks (AGENTS.md rule 9)

| Package                                                           | Before    | After     | Published    | Peer dependencies verified                                                                                                      |
| ----------------------------------------------------------------- | --------- | --------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `@muse-code/sdk`                                                  | `1.4.14`  | `1.4.25`  | `2026-11-21` | `@types/node >=20` (pinned `22.20.5`), 0 runtime deps                                                                           |
| `@agentclientprotocol/sdk`                                        | `2.4.0`   | `2.12.1`  | `2026-12-03` | `zod ^3.25.76 \|\| ^4.0.0` (pinned `4.6.7`); `@modelcontextprotocol/server ^2.4.0` (`optional: true` in `peerDependenciesMeta`) |
| `CLAUDE_AGENT_ACP_VERSION` (`src/core/team/claudeAgentSafety.ts`) | `0.100.0` | `0.115.0` | `2026-12-04` | User-installed CLI pin (npm `npx`), not in `node_modules`                                                                       |

Note: companion CLI references reviewed on `2026-12-05`: `codex-acp` `2.13.0`, `gemini-cli` `0.72.0` (`--allowed-mcp-server-names` intact), `copilot` `1.0.121`, `@xai-official/grok` `1.0.104` (added in `RLF-GROKACP`).

## Safety verification on `@agentclientprotocol/claude-agent-acp@0.115.0`

Unpacked the published npm tarball `agentclientprotocol-claude-agent-acp-0.115.0.tgz` (bundles `@anthropic-ai/claude-agent-sdk@0.3.333`):

- `dist/hide-claude-auth.js:37,48,160`: `HIDE_CLAUDE_AUTH_FLAG = "--hide-claude-auth"` and `CLAUDE_SUBSCRIPTION_NOT_SUPPORTED_REASON = "claude_subscription_not_supported"` `authRequired` refusal remain intact (D262).
- `dist/v1/acp-agent.js:8097,8236`: `const userProvidedOptions = sessionMeta?.claudeCode?.options` and `...userProvidedOptions` remain spread into the SDK `query()` options object, preserving `strictMcpConfig: true` ambient user-MCP isolation.

## Took / not took

- **Took:**
  - `@muse-code/sdk` `1.4.25` pin (`EXPECTED_SCHEMA_FINGERPRINT = sha256:6bf518067b065a503ea7d4f081a44fc056b532cf4b362a1894024863b25fb2aa`, `EXPECTED_SCHEMA_COMPATIBILITY_EPOCH = 0`).
  - Moved captured `1.4.14-R7309.1` (`test/fixtures/m127/initialize-1.4.14.json`, recorded `2026-11-02`, 0 model attempts) into `MSP_KNOWN_SCHEMA_FINGERPRINTS` so `1.4.14` hosts log the named-build info line rather than an unknown mismatch warning.
  - Enabled `refuseDeclaredBreakingSchema: true` on `spawnMspConnection` in `src/host/backend/museCodeBackendManager.ts` and `src/host/auth/accountHost.ts`.
  - Added `withMuseShellKeyDrop` (`src/core/backends/musecode/launch.ts`) setting `MUSE_SHELL_DROP_META_API_KEY=1` (Muse CLI `1.4.21+`) in both `MuseCodeBackendManager.childEnvironment()` and `src/runtime/backends.ts` so any ambient user `META_API_KEY` stays out of shell / `!` / Monitor child commands (`AGENTS.md` rule 8).
  - `@agentclientprotocol/sdk` `2.12.1` (schema `v1.29.1 -> v1.35.0`, EOF notification flush, SSE BOM, HTTP per-session POST ordering, relative stdio MCP rejection).
  - Updated `CLAUDE_AGENT_ACP_VERSION` to `0.115.0` and updated `PLAN.md` D3.
- **Deferred (future lanes requiring live captures / separate design):**
  - New MSP `1.4.14–1.4.25` methods (`model/complete` deferred until billed-tier safety is verified; `subagent/list`, `subagent/workStop`, `turn/modelAttemptStarted`, `session/declareExternalWait`, new `ItemKind` renderers deferred to `RLF-MUSE1425`).
  - ACP v2 beta (`v2.0.0-beta.4`) child sessions & MCP-over-ACP client serving (deferred to `RLF-ACPV2`).

## Red/green proof (`scratch/drill-upsdk2.mjs`, AGENTS.md rule 3)

- `UPSDK-1`: omitted `MUSE_SHELL_DROP_META_API_KEY=1` write in `withMuseShellKeyDrop` -> `exit=1 (RED OK)`, `restored=true`.
- `UPSDK-2`: removed captured `1.4.14-R7309.1` fingerprint from `MSP_KNOWN_SCHEMA_FINGERPRINTS` -> `exit=1 (RED OK)`, `restored=true`.

## Local verification

- `npm run security:audit`: `12 advisories, 0 exceptions` (exit `0`; all 12 are low/moderate transitive dev/test-only advisories in `@hono/node-server`, `hono`, `glob`, `minimatch`).
- `npx vitest run test/unit/museCodeLatest.test.ts test/unit/upsdk2.test.ts test/unit/team/claudeAgentSafety.test.ts test/unit/acpPresetSwitches.test.ts`: 4/4 suites, 88/88 tests passed.
- `npx eslint --max-warnings=0` across all 37 `@muse-code/sdk` / `@agentclientprotocol/sdk` files in `src/` plus touched files: exit `0` (0 warnings, 0 deprecation violations).
- `npm run typecheck:host`: exit `0`.
- Full non-junctioned `npm run build` and remaining static/typecheck gates run immediately upon merging back to `int/cifix-check` in `mx-sec`.
