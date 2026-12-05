# Certification record — `RLF-GROKACP` (`2026-12-05`)

Branch: `feat/grok-acp-preset` (branched from `int/cifix-check` @ `3992ab13f056f835ce15ca8ff8f8ff8c9fb581b2`).
Date: `2026-12-05`.
Primary research reference: `research-2026-12-05.md` (§2.1b Grok / xAI CLI & API).
Live model attempts counted: `0` (credential-free ACP `initialize` handshake only; no credentials, no prompts, no paid calls).

## Live wire capture (AGENTS.md rule 14)

- **Script:** `scratch/probe-grok-acp.mjs`
- **Workspace / environment:** isolated empty temp home `scratch/grok-empty-home` with `HOME`, `USERPROFILE`, `GROK_HOME`, and `XDG_CONFIG_HOME` pointed at that empty folder, and `XAI_API_KEY` / `GROK_API_KEY` deleted from `env`.
- **Binary:** local `grok 1.0.77` (`@xai-official/grok`, `1.0.104` on npm as of `2026-12-05`).
- **Command:** `grok agent --no-leader stdio`
- **Request:** JSON-RPC 2.0 `initialize` (`protocolVersion: 1`).
- **Captured response facts:**
  - `protocolVersion: 1`
  - `loadSession: true`
  - `sessionCapabilities: { list, resume, close }`
  - `promptCapabilities: { image: true, audio: false, embeddedContext: true }`
  - `mcpCapabilities: { http: true, sse: true }`
  - `authMethods: [{ id: "grok.com", name: "Grok", description: "Sign in with Grok" }]`
- **CLI flag check (`grok agent stdio --help`):** confirmed no `--no-user-mcp-servers` (or equivalent ambient user-MCP isolation switch) exists yet.

## Scope and changes

1. **External preset launch (`src/core/team/externalAgents.ts`):**
   - Added `'grok'` preset: command `'grok'`, `defaultArgs: ['agent', '--no-leader', 'stdio']`, label `'Grok Build'`, `signInCommand: 'grok login'`, `pays: 'subscription'`.
   - Reserved preset name cannot be shadowed by a custom external agent entry.
2. **Fail-closed team worker policy (`src/core/team/workers/acpWorker.ts`):**
   - Added `ACP_PRESETS.grok` with `forbiddenModes: ['bypassPermissions', 'dontAsk', 'auto']`.
   - Left `withoutUserServersSwitch` and `withoutUserServersMeta` undefined because `grok 1.0.77` lacks a verified ambient user-MCP suppression flag, so team worker spawn fails closed with `AcpUserServersSwitchError` (matching `codex` and `copilot`).
3. **Host install map (`src/host/team/acpProcess.ts`):**
   - Added `grok: undefined` to `ACP_PRESET_INSTALLS` (user installs the `grok` CLI themselves, matching `gemini` and `copilot`).
4. **Tests & existing safety guarantees verified (`test/unit/grokAcpPreset.test.ts` + updated preset suites):**
   - Verified preset launch fields, custom-agent shadowing protection, autonomous mode rejection, and `AcpUserServersSwitchError` fail-closed worker spawn.
   - Verified existing `xai` provider preset (`src/core/providers/presets.ts`) `grok-4.5`, `grok-4.6`, and `grok-4.7` `effortLevels: ['low', 'medium', 'high', 'xhigh']` with no `canDisable`, so `effortForPolicy(policy, THINKING_OFF_EFFORT)` refuses before dispatch instead of sending `reasoning.effort: "none"`.
   - Verified `isCredentialVariable` / `withoutCredentials` strip both `GROK_API_KEY` and `XAI_API_KEY` from child environments.
   - Updated `test/unit/team/externalAgents.test.ts`, `test/unit/acpPresetSwitches.test.ts`, `test/unit/team/claudeAgentSafety.test.ts`, and `test/unit/teamProcessWorkers.test.ts` (exhaustive preset type).

## Red/green proof (AGENTS.md rule 3)

Script: `scratch/drill-grokacp.mjs`:

- `GROK-1`: injected a synthetic `withoutUserServersSwitch: ['--fake-no-mcp']` on `ACP_PRESETS.grok` -> `exit=1 (RED OK)`, `restored=true`.
- `GROK-2`: dropped `--no-leader` from `EXTERNAL_PRESET_LAUNCH.grok.defaultArgs` -> `exit=1 (RED OK)`, `restored=true`.

## Local verification

- `npx eslint --max-warnings=0` on all touched `src/` and `test/` files: exit `0`.
- `npx vitest run test/unit/team/externalAgents.test.ts test/unit/acpPresetSwitches.test.ts test/unit/team/claudeAgentSafety.test.ts test/unit/grokAcpPreset.test.ts`: 4/4 suites, 39/39 tests passed.
- `npm run check:catches`: all catch sites and counts match baseline (exit `0`).
- `npm run duplication`: `0` clones across `4,611` files (exit `0`).
- `npm run typecheck:host`: exit `0`.
- `npm run typecheck:unit`: exit `0` (after adding `'grok'` to `processWorkerDeps`'s `presets` union in `test/unit/teamProcessWorkers.test.ts:143`).
- Full `npm run build` runs in non-junctioned `mx-sec` during integration.
