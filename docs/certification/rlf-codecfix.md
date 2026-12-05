# Certification record — `RLF-CODECFIX` (`2026-12-05`)

Branch: `feat/codec-fixes-2026-12` (branched from `int/cifix-check` @ `3992ab13f056f835ce15ca8ff8f8ff8c9fb581b2`).
Date: `2026-12-05`.
Primary research reference: `2026-12-05` provider/SDK research (`research-2026-12-05.md`).
Live model attempts counted: `0` (pure codec/retry unit tests and static audits; no paid or live API traffic).

## Scope and changes

1. **Gemini malformed empty-stream retry (`src/shared/retryPolicy.ts`, `src/core/backends/modelapi/codecs/gemini.ts`):**
   - Added `errorKinds: ['MALFORMED_RESPONSE', 'MALFORMED_FUNCTION_CALL']` to `RETRY_TABLES.gemini`.
   - In `decodeGeminiStream`, when a terminal candidate arrives with `finishReason` equal to `'MALFORMED_RESPONSE'` or `'MALFORMED_FUNCTION_CALL'` and zero assistant output has been opened or emitted (`!isMessageOpen && !isReasoningOpen && !hasAnySegment && finishReason !== undefined && calls.length === 0`), `decodeGeminiStream` throws `new ModelApiError(..., 0, 'streamError', finishReason)` **before** emitting any synthetic empty assistant message item, so `CodecClient` retries under Gemini's retry bound without duplicating user-visible output.
   - When partial text, reasoning, or tool calls were already emitted, the stream still finishes with `response.failed` so partial output is never silently replayed.
   - Non-retryable finish reasons such as `SAFETY` remain `response.failed` even with empty output.

2. **OpenAI Codex hook event alignment (`src/shared/constants.ts`):**
   - Verified `openai/codex` `codex-rs/hooks/src/events/model_request.rs` and `model-request.command.input.schema.json`: Codex defines `PreModelRequest` and `PostModelRequest` (observe-only), not `ModelRequest`.
   - Updated the `AGENT_IMPORT_CODEX_EVENTS` note accordingly; neither event has a matching native Muse Code `hooks.json` name, so both remain unmapped.

3. **Audits confirming existing behavior (no code churn needed):**
   - **SSE EOF flush (`src/core/backends/modelapi/sse.ts:137-146`):** already flushes a trailing SSE block without a trailing blank line at EOF. Pinned in `test/unit/geminiMalformedRetry.test.ts`.
   - **Gemini `thoughtSignature` (`src/core/backends/modelapi/codecs/gemini.ts:133`):** already parses `thoughtSignature` as opaque `z.string()`, preserving base64url `-` and `_` verbatim. Pinned in `test/unit/geminiMalformedRetry.test.ts`.
   - **HTTP 413 payload-too-large (`src/core/context/overflow.ts:68-85`):** already enforces documented per-format HTTP 413 shapes (`test/unit/providersOverflow.test.ts:214` deliberately rejects foreign/bare 413 shapes across formats). Reverted an initial widening experiment so per-format strictness stays intact.
   - **Interactive stream idle timeout (`src/core/backends/modelapi/transport.ts:844`):** interactive Model API turns already impose no idle timeout (D121); only headless `exec` retains `EXEC_STREAM_IDLE_MS = 300_000` (left unchanged per rule 2).
   - **Groq tool schemas:** `supportsStrictTools` is already `false`, keeping optional tool arguments optional.
   - **DeepSeek mid-conversation `developer` items (`src/core/backends/modelapi/codecs/chat.ts:544`):** currently emitted as `{ role: 'system' }`. Deferred unchanged per `AGENTS.md` rule 14 pending a live DeepSeek wire capture confirming rejection or required shape.

4. **Tests (`test/unit/geminiMalformedRetry.test.ts`, 10 tests):**
   - Covers `MALFORMED_RESPONSE` and `MALFORMED_FUNCTION_CALL` retries on empty streams, partial-output `response.failed` preservation, `SAFETY` non-retryability, SSE EOF flush without trailing blank line, opaque base64url `thoughtSignature` preservation, per-format HTTP 413 classification, and unmapped Codex `PreModelRequest`/`PostModelRequest`.

## Red/green proof (AGENTS.md rule 3)

Script: `scratch/drill-codecfix.mjs` (both mutations broke the gate with exit `1` and cleanly restored):

- `CODEC-1`: temporarily removed `MALFORMED_RESPONSE` / `MALFORMED_FUNCTION_CALL` from `RETRY_TABLES.gemini` -> `exit=1 (RED OK)`, `restored=true`.
- `CODEC-2`: temporarily suppressed the empty-stream malformed `ModelApiError` throw in `decodeGeminiStream` -> `exit=1 (RED OK)`, `restored=true`.

## Local verification

- `npx prettier --write` on touched files: exit `0`.
- `npx eslint --max-warnings=0 src/shared/retryPolicy.ts src/core/backends/modelapi/codecs/gemini.ts src/shared/constants.ts test/unit/geminiMalformedRetry.test.ts`: exit `0`.
- `npx vitest run test/unit/geminiMalformedRetry.test.ts test/unit/providersOverflow.test.ts`: 2/2 suites, 59/59 tests passed.
- `npm run check:catches`: all catch sites and counts match baseline (exit `0`).
- `npm run duplication`: `0` clones across `4,611` files (exit `0`).
- `npm run typecheck:host`: exit `0`.
- `npm run typecheck:unit`: exit `0` (after adding `message: 'safety refusal'` to `RefusalCarrier` fixture in `test/unit/geminiMalformedRetry.test.ts:81`).
- Note: full `npm run build` runs in non-junctioned `mx-sec` during integration (junctioned worktrees fail `node_modules/...` bundle-split assertions).
