# Security assurance case

This document summarizes the security assurance case for **Muse Spark Code (Unofficial)**: its threat model, trust boundaries, secure-design principles, mitigated weakness classes (CWEs), residual risks, and security review history. For vulnerability reporting, download verification, and user-facing privacy guarantees, see [SECURITY.md](../SECURITY.md). For cryptographic primitives and post-quantum readiness, see [docs/security/cryptography.md](security/cryptography.md).

## 1. System scope and assets

Muse Spark Code (Unofficial) ships in two primary packages built from one repository:

1. **VS Code extension (`muse-spark-code`)** — sidebar/panel webview UI, Node.js extension host, and platform-targeted native helpers.
2. **Portable ACP agent (`muse-spark-code-acp`)** — stdio Agent Client Protocol server and headless `exec` CLI for JetBrains, Zed, Neovim, Emacs, Vim, Jupyter, and CI runners.

Both share backend-agnostic core modules (`src/core/**`) behind `AgentHost` and `AgentSession`, speaking to either the **Muse Code CLI** (`@muse-code/sdk` over stdio MSP) or the **Meta Model API / bring-your-own-key HTTPS providers**.

### Protected assets

- **Credentials and keys:** stored Model API keys and BYO provider keys (VS Code `SecretStorage` / OS keychain), Muse Code CLI credentials, vault secrets, SSH agent keys, paired-device certificates, and loopback session tokens.
- **User workspace and host OS:** source files, protected configuration folders (`.git`, `.github/workflows`, `.claude`, `.muse`, etc.), turn-checkpoint shadow repositories, and host execution integrity.
- **User funds and spend limits:** paid metered calls (Model API turns, Tab inline completions, hosted search, voice, image generation, headless runs) gated by explicit consent and daily/run USD budgets.
- **Supply-chain artifacts:** published `.vsix` packages, `muse-spark-code-acp` `.tgz` tarballs, pinned native helpers, and the optional pinned Chrome for Testing headless shell.

## 2. Threat model

| Threat class                             | Attacker capability                                                                                                                           | Primary goal                                                                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Hostile workspace / prompt injection** | Controls repository files, rules/skills, `.mcp.json`, symlinks/junctions, Windows 8.3/device/UNC/ADS path aliases, or model-readable content. | Exfiltrate keys, write protected files, run arbitrary commands without approval, or trigger unapproved paid calls.                |
| **Hostile web page or MCP server**       | Controls fetched URL redirects/DNS/HTML or MCP server tool metadata and responses.                                                            | SSRF against loopback/private networks, XSS in webview, or tool-description rug-pull after user approval.                         |
| **Untrusted remote / paired peer**       | Sends requests over a paired-device or companion transport.                                                                                   | Escalate authority beyond local grants or bypass receiver-local approvals and paid consent.                                       |
| **Hostile external pull request**        | Submits code/workflow modifications from a fork.                                                                                              | Execute untrusted code in privileged CI workflows or leak publishing tokens.                                                      |
| **Supply-chain compromise**              | Compromises an upstream dependency, GitHub Action tag, release download, or browser runtime mirror.                                           | Inject malicious code at build, install, or runtime.                                                                              |
| **Same-user local process**              | Runs under the same OS user account as VS Code or the ACP agent.                                                                              | **Out of scope for in-memory isolation** (the OS and logged-in user account are trusted; documented explicitly in `SECURITY.md`). |

## 3. Trust boundaries and enforced controls

1. **Webview ↔ Extension host (`src/webview/**` ↔ `src/host/views/**`):**
   - Strict Content Security Policy with a fresh 24-byte random nonce (`src/host/html.ts`), blocking inline untrusted scripts and remote script origins.
   - Every `postMessage` payload is validated with a `zod` schema before dispatch.
2. **Extension host / ACP agent ↔ Muse Code CLI (`src/core/backends/musecode/**`, `src/host/backend/museCodeBackendManager.ts`):**
   - Communicates over stdio MSP via pinned `@muse-code/sdk` with schema fingerprint verification (`EXPECTED_SCHEMA_FINGERPRINT` and captured `MSP_KNOWN_SCHEMA_FINGERPRINTS`).
   - The stored Model API key is **never** passed to `muse serve` or any child process (`AGENTS.md` rule 8).
   - `credentialFile.ts` parses only structural metadata (schema version, provider presence, storage lane, boolean key presence) and opens the file with `lstatIdentitySync` + `O_NOFOLLOW` + `handleIdentitySync` + `sameFile` to defeat symlink/reparse swaps (`src/host/auth/cliAccount.ts`).
   - Unstructured CLI stderr, login messages, and protocol error strings never enter logs verbatim (`wireWordForLog`, `failureForLog`, `stderrForLog`).
3. **Host ↔ HTTPS model providers (`src/core/backends/modelapi/**`, `src/core/providers/**`):**
   - TLS 1.2+ / 1.3 with strict certificate verification (`rejectUnauthorized` is never disabled).
   - Every HTTP response and SSE event frame is parsed with `zod` before use.
   - Paid/metered operations require `PaidFeatureGate.isOn` and interactive `PaidUseConsent` (`src/core/paid/paidConsent.ts`, D48) naming the model, unit rates, and daily budget before dispatch — including in Bypass mode.
4. **Host ↔ Child processes, shells, and hooks (`src/core/credentialEnvironment.ts`, `src/core/team/workers/workerFence.ts`, `native/confine/`):**
   - `withoutCredentials` removes credential-shaped environment variables (`*_API_KEY`, `*_TOKEN`, `*_SECRET`, `*_PASSWORD`, Claude plan variables, and named hook-forbidden variables) before spawning shell commands, hooks, git, or helpers.
   - Commands spawn via argument arrays (`execFile`/`spawn`) rather than interpolated shell strings unless running the user-approved shell tool itself.
   - Protected paths and Windows refused spellings (`\\.\`, `\??\`, `\\?\UNC\`, `\\?\GLOBALROOT`, ADS `:`, trailing dots/spaces, reserved device names, 8.3 aliases resolving to protected dirs) are refused or forced to once-only manual approval.
   - File containment compares native OS file identity (POSIX device+inode, Windows volume serial+file ID) after resolving ancestors.
   - Optional Linux Landlock+seccomp and macOS Seatbelt confinement helper (`native/confine/`) compiles with `-Wall -Wextra -Werror -Wconversion -Wshadow`.
5. **Host ↔ Web fetch and browser check (`src/core/webfetch/**`, `src/host/browser/**`):**
   - Web fetch checks resolved addresses against public-IP rules and pins transport to the verified address to block SSRF and DNS rebinding.
   - Browser check runs only the pinned Chrome for Testing `chrome-headless-shell` (`src/host/browser/runtime/browserRuntime.json`), verifying origin, archive byte length, SHA-256, ZIP entry count, extracted size, per-entry CRC-32, executable SHA-256, and a 45-day freshness window (`scripts/check-browser-runtime-pin.mjs`).
6. **Host ↔ MCP servers and external ACP team workers (`src/core/mcp/**`, `src/core/team/**`):**
   - MCP server tool definitions are pinned on first listing; added or modified tools are held back until explicitly reviewed and accepted.
   - Open-world tools (`web_fetch`, browser check) declare `readOnlyHint: false, openWorldHint: true`.
   - External ACP team workers fail closed when a CLI offers no switch to disable ambient user MCP servers (`AcpUserServersSwitchError`).
   - Claude Agent runs only with `--hide-claude-auth` (minimum version floor `0.74.0`, pinned newer version) and isolated config directory so personal Claude plans are never billed (`D262`).
7. **Host ↔ Vault broker and native helpers (`src/core/vault/**`, `native/posix/vaultPeer.c`, `native/darwin/`, `native/windows/`):**
   - Secrets at rest use authenticated AES-256-GCM with versioned AAD (`{v, vaultId, id, kind, generation}`).
   - Passphrase derivation uses Argon2id (64 MiB, `t=3`, `p=4` where runtime supports `crypto.argon2`) or `scrypt` (`N=2^17, r=8, p=1`, 16-byte random salt).
   - Broker IPC authenticates peer UID/PID via OS kernel peer credentials (`native/posix/vaultPeer.c`). Linux helpers carry SHA-256 integrity pins verified at build/packaging time (`scripts/check-linux-helper-pins.mjs`).
8. **CI and release pipeline (`.github/workflows/**`):**
   - Third-party GitHub Actions are pinned to immutable 40-character commit SHAs.
   - Checkouts set `persist-credentials: false`; jobs declare minimal `permissions`.
   - Outside pull requests require full vetting under [docs/contributor-vetting.md](contributor-vetting.md) before workflow approval.
   - Automated scanners run CodeQL (6 languages, `security-extended,security-and-quality`), Semgrep, Gitleaks (history + pre-commit staged scan), OpenSSF Scorecard, GitHub Dependency Review, Dependabot, and `npm run security:audit`.
   - Releases emit `SHA256SUMS`, CycloneDX SBOMs (`dist/sbom/*.cdx.json`) and CBOM (`dist/sbom/cryptography.cdx.json`), GitHub Sigstore keyless build-provenance attestations, and npm SLSA v1 provenance.

## 4. Saltzer and Schroeder secure-design principles

| Principle                       | Repository implementation                                                                                                                                                                                                                                                           |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Economy of mechanism**        | Small, isolated entry modules (`credentialEnvironment.ts`, `paidConsent.ts`, `runtimeManifest.ts`, `workerFence.ts`); single credential-name rule shared across extension, ACP, and browser checks.                                                                                 |
| **Fail-safe defaults**          | Manual approval or Plan mode before mutations; paid features require explicit consent; external ACP team workers without a user-MCP isolation flag refuse to start; unreadable paths or unverified file identities fail closed; `.gitleaksignore` and catch-baseline drift fail CI. |
| **Complete mediation**          | Paid consent and policy epochs are re-checked after every asynchronous wait and immediately before HTTP dispatch (e.g., Tab D73 / D48); every `postMessage`, MSP frame, and HTTP payload goes through `zod` parsing; protected writes are re-checked on every approval.             |
| **Open design**                 | Full MIT source repository, public `PLAN.md` decisions and certification records, public workflows, and standard vetted cryptographic primitives (`node:crypto` AES-256-GCM, HKDF, HMAC, scrypt/Argon2id, Ed25519, TLS 1.3).                                                        |
| **Separation of privilege**     | Model API keys and Muse Code CLI credentials live on separate lanes; Claude Agent isolates API-key config from `~/.claude`; vault combines OS credential storage / hardware slot / passphrase / broker peer identity.                                                               |
| **Least privilege**             | Scoped GitHub Actions permissions; `withoutCredentials` strips env secrets from children; optional Landlock/seccomp/Seatbelt read-only confinement helper; headless CI launcher strips the API key from its own env before spawning children (`D65`).                               |
| **Least common mechanism**      | Separate per-account credential homes (`M108`); per-window/per-workspace consent keys `(feature, model, price)`; isolated shadow repositories for turn checkpoints; separate lazy bundles keeping unused code unloaded.                                                             |
| **Psychological acceptability** | Plain-language approval cards, localized UI strings (15 locales), explicit price and daily-budget popups naming the exact model and unit rate, clear error messages without opaque machine codes or leaked secrets.                                                                 |

## 5. Common weaknesses countered

| CWE                             | Weakness                            | Primary defenses                                                                                                                                                                                                                                      |
| ------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **CWE-20**                      | Improper input validation           | Mandatory `zod` schemas at `postMessage`, MSP, HTTP/SSE, settings, manifest, and MCP boundaries (`AGENTS.md` rule 7).                                                                                                                                 |
| **CWE-22**                      | Path traversal                      | Native canonical identity comparison (`device+inode` / volume serial+file ID), ancestor containment checks, refusal of Windows device/UNC/ADS/8.3 aliases (`SECURITY.md` "Windows path aliases").                                                     |
| **CWE-78**                      | OS command injection                | Direct executable invocation (`execFile`/`spawn` arg lists, no shell interpolation for git/helpers/MCP/ACP), explicit user approval and sandbox for shell tool execution.                                                                             |
| **CWE-79**                      | Cross-site scripting (XSS)          | Per-view random CSP nonce (`src/host/html.ts`), React text escaping, DOM serialization, Semgrep + CodeQL `js/xss` checks.                                                                                                                             |
| **CWE-327 / CWE-328 / CWE-916** | Weak crypto / password hashing      | AES-256-GCM, Argon2id / `scrypt` (`N=2^17`), minimum 2048-bit RSA keys for SSH import and ChatGPT JWKS, SHA-1 restricted strictly to protocol-mandated contexts (git object IDs, OpenSSH `known_hosts`, RFC 6238 TOTP, RFC 6455 WebSocket handshake). |
| **CWE-362 / CWE-367**           | Race conditions / TOCTOU            | `lstatIdentity` + `openSync(O_NOFOLLOW)` + `handleIdentity` + `sameFile` (`cliAccount.ts`, `createdRegistry.ts`), atomic staging and git lock verification on team landings (`CC-LANDFIX2`).                                                          |
| **CWE-522 / CWE-798**           | Unprotected / hardcoded credentials | VS Code `SecretStorage` / OS keychain only, zero embedded keys, `withoutCredentials` child scrubbing, Gitleaks pre-commit + full-history CI gate, GitHub secret scanning + push protection.                                                           |
| **CWE-918**                     | Server-side request forgery (SSRF)  | Public-IP validation and address-pinned HTTPS transport for web fetch; loopback proxy address rules for browser check.                                                                                                                                |

## 6. Residual risks

- **Same-user process access:** On desktop OSes, another process running as the same user (or an administrator / compromised editor) can inspect process memory or act through local OS authorities.
- **Native Muse Code tool execution timing:** When delegating shell/file tools to `muse serve`, host notification guards react to MSP frames and cannot prevent a native allow-rule configured outside the extension (`SECURITY.md` Muse Judge section).
- **External / BYO servers:** Connecting to a custom provider endpoint, third-party MCP server, or external ACP CLI shifts prompt/data handling to that service under the user's configuration.
- **Headless CI launcher initial environment:** On `muse-spark-code-acp` headless CI runs, the launcher deletes the API-key variable immediately on startup, though the process's initial OS environment record can remain visible to the same OS user (`AGENTS.md` rule 8).
- **Native helper memory safety:** Small C/C++ helpers (`native/confine/*.c`, `native/posix/vaultPeer.c`, `native/darwin/MuseSparkCreated.c`, `native/dictation-linux/helper.cpp`) are compiled with `-Wall -Wextra -Werror`, hardened flags, and tested under Linux AddressSanitizer and UndefinedBehaviorSanitizer in CI.

## 7. Security review record

| Date                        | Scope                                                                                                                                                                     | Outcome / record                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **2026-10-04 – 2026-11-02** | Windows path-alias confinement, Claude account safety (`D262`), MCP rug-pull pinning, sensitive-read defaults (`D263`), secret-scanning & credential-env rules (`D89.5`). | Certified with red/green drills (`docs/certification/sec-win-path-aliases.md`, `docs/certification/sec-win-path-aliases2.md`).                                                                                                                                                                                                                                                                                                    |
| **2026-12-05**              | Full CodeQL triage (`run 47541986485`, 100 alerts across `actions`, `c-cpp`, `csharp`, `javascript-typescript`, `python`).                                                | 3 real race/hash findings fixed on `int` (`cliAccount.ts`, `traceLogs.ts`, `createdRegistry.ts`); 97 non-issues dismissed with written reasons (`36` used in tests, `35` false positive, `26` won't fix). Zero open secret-scanning alerts. Recorded in `docs/certification/m129.md`.                                                                                                                                             |
| **2026-12-05**              | Team merge landing review (`CC-LANDFIX2`, 11 findings).                                                                                                                   | Fixed and verified with 26/26 red/green drills (`docs/certification/cc-winland.md`).                                                                                                                                                                                                                                                                                                                                              |
| **2026-12-05**              | Cryptographic & CNSA 2.0 post-quantum inventory + assurance-case review (`M129` slices C/D/E).                                                                            | Independent node login-challenge key, node `scrypt` raised to `N=2^17`, minimum 2048-bit RSA checks on imported SSH and ChatGPT JWKS keys, TLS 1.3 hybrid key-exchange support when offered by runtime OpenSSL, CycloneDX CBOM generation, repeatable packaging, and ASan/UBSan CI coverage added. See [docs/security/cryptography.md](security/cryptography.md) and [docs/openssf-best-practices.md](openssf-best-practices.md). |

Security reviews repeat before every release whenever trust boundaries, cryptography, native helpers, or permission enforcement change.
