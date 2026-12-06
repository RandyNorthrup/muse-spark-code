// The Gemini `generateContent` codec (PLAN.md D74, M95 lane G): the pure
// translation between the harness's canonical request and stream shapes
// (`../schemas`: `CreateResponseBody`, `StreamEvent`, `ResponseObject`) and
// Google's native `generateContent` wire
// (`docs/certification/m95-research.md` §1.6, captured 2026-10-04 in
// `docs/certification/m95-captures/gemini/`).
//
// A pure function of the canonical body: no clock, no random id (D74's
// SoL-Pi invariant 1). The transport (lane T) owns retries, the origin check,
// `redirect: 'error'` and credentials: `encodeGeminiRequest` returns only the
// path and the JSON body, never an `x-goog-api-key` header, and
// `decodeGeminiStream` reads an already-fetched byte stream. The registry and
// presets (lane P) own the origin, the model reference and the price card.

import * as z from 'zod/mini'
import {
  nativeModelMetadataSchema,
  type NativeModelMetadata,
} from '../../../providers/modelMetadata'
import { capturedCapabilities } from '../../../providers/capturedCapabilities'
import type { ModelCapabilityRecord } from '../../../providers/capabilityRecord'
import {
  EFFORT_PROVIDER_DEFAULT,
  PROVIDER_MANUAL_THINKING_BUDGET,
} from '../../../../shared/constants'
import { fill, UI_TEXT } from '../../../../shared/l10n/text'

import { ModelApiError } from '../modelApiError'
import { UserRefusalError } from '../../../refusal'
import { parseRefusalError } from '../providerRefusal'
import { CODEC_EMPTY_TOOL_OUTPUT, CODEC_IMAGE_WITHOUT_VISION } from '../../../../shared/constants'
import { ChatCodecError, cleanJsonStrings, cleanWireText, isBlankWireText } from './shared'
import type {
  CreateResponseBody,
  FunctionCallOutputItem,
  FunctionToolDefinition,
  InputContentPart,
  InputItem,
  ResponseObject,
  StreamEvent,
  Usage,
} from '../schemas'
import { parseSse } from '../sse'

// --- wire constants -----------------------------------------------------------

/** `POST {origin}/v1beta/models/{model}:streamGenerateContent?alt=sse`, streamed (research §1.6). */
export function geminiStreamPath(nativeModelId: string): string {
  return `/v1beta/models/${nativeModelId}:streamGenerateContent?alt=sse`
}

/** `GET {origin}/v1beta/models?pageSize=1000`, the free key test (captured 2026-10-04). */
export const GEMINI_MODELS_PATH = '/v1beta/models?pageSize=1000'

/**
The documented value that skips thought-signature validation for foreign
or injected history (research §1.6 [G-ts]): a replayed call the harness
never saw a signature for (another provider's turn kept across a model
switch, PLAN.md M95 acceptance 12) carries this instead of a signature,
since Gemini 3 answers an unsigned first call with a 400.
*/
export const GEMINI_SKIP_THOUGHT_SIGNATURE = 'skip_thought_signature_validator'

/** `thinkingConfig.thinkingLevel` on 3.x models (research §1.6). */
export const GEMINI_THINKING_LEVELS = ['minimal', 'low', 'medium', 'high'] as const

/**
M101 lane P1 (BYO item 11): the first generation with images in tool
results and full tool schemas (Pi `google-shared.ts`).
*/
const GEMINI_FULL_SCHEMA_GENERATION = 3
export type GeminiThinkingLevel = (typeof GEMINI_THINKING_LEVELS)[number]

function isThinkingLevel(value: string): value is GeminiThinkingLevel {
  return (GEMINI_THINKING_LEVELS as readonly string[]).includes(value)
}

/**
The harness effort tier to Gemini's thinking level. Tiers above `high`
clamp to it; `none` (Thinking off) and anything unknown send no level,
which is always valid, and leave how much the model thinks to it: lane I
owns per-model effort validity from the registry.
*/
export function geminiThinkingLevelForEffort(effort: string): GeminiThinkingLevel | undefined {
  if (isThinkingLevel(effort)) {
    return effort
  }
  return effort === 'xhigh' || effort === 'max' ? 'high' : undefined
}

/**
M101 lane P1 (BYO item 11): per-request encode options. Lane P fills
these from the model record; lane N owns the normalized catalog
generation marker (`ModelCapabilityRecord.generation`), which the codec
reads before the id heuristic below. Absent means today's behavior.
*/
export interface GeminiEncodeOptions {
  /** The model's image input; `false` sends the image-omitted placeholder (BYO item 1). */
  readonly capabilities?: { readonly vision: boolean } | undefined
  /**
  The model's Gemini generation, overriding the id heuristic below.
  Generation 3 and later sends tool-result images and full tool schemas.
  */
  readonly generation?: number | undefined
}

/**
M101 lane P1 (BYO item 11): the Gemini generation of a native model id
(`gemini-3.5-flash-lite` → 3), or undefined when the id names none.
M101-GENERATION-RECORD keeps this as the fallback for records silent on
generation only; the record's marker wins wherever evidence spoke.
*/
export function geminiGeneration(nativeModelId: string): number | undefined {
  const match = /(?:^|\/)gemini-(\d+)/.exec(nativeModelId)
  if (match?.[1] === undefined) {
    return undefined
  }
  const major = Number(match[1])
  return Number.isSafeInteger(major) ? major : undefined
}

// --- native response schemas (validated before use, AGENTS.md rule 7) --------

const geminiFunctionCallSchema = z.object({
  name: z.string(),
  args: z.optional(z.unknown()),
  id: z.optional(z.string()),
})

const geminiPartSchema = z.object({
  text: z.optional(z.string()),
  thought: z.optional(z.boolean()),
  thoughtSignature: z.optional(z.string()),
  functionCall: z.optional(geminiFunctionCallSchema),
})

const geminiCandidateSchema = z.object({
  content: z.optional(
    z.object({
      parts: z.optional(z.array(geminiPartSchema)),
      role: z.optional(z.string()),
    }),
  ),
  finishReason: z.optional(z.string()),
})

const geminiUsageSchema = z.object({
  promptTokenCount: z.optional(z.number()),
  candidatesTokenCount: z.optional(z.number()),
  totalTokenCount: z.optional(z.number()),
  cachedContentTokenCount: z.optional(z.number()),
  thoughtsTokenCount: z.optional(z.number()),
})

const geminiChunkSchema = z.object({
  candidates: z.optional(z.array(geminiCandidateSchema)),
  usageMetadata: z.optional(geminiUsageSchema),
  modelVersion: z.optional(z.string()),
  responseId: z.optional(z.string()),
})
const geminiModelsListSchema = z.object({
  models: z.array(
    z.looseObject({
      name: z.string(),
      inputTokenLimit: z.optional(z.number()),
      outputTokenLimit: z.optional(z.number()),
      supportedGenerationMethods: z.optional(z.array(z.string())),
    }),
  ),
})

// --- the tool-parameters schema subset ----------------------------------------

/**
The `functionDeclarations.parameters` keys the codec sends: the OpenAPI
3.0 subset field set. Everything else the harness or an MCP server may
put in a JSON schema (`$schema`, `additionalProperties`, `strict`,
composition keywords outside `anyOf`, …) has no representation here and is
dropped; the host's own zod parsing of the model's arguments stays the
backstop for a loosened schema. `$ref` is resolved against the parameters
root instead: external or unresolvable references throw, since silently
dropping a whole subschema would not be a schema at all.
*/
const GEMINI_SCHEMA_KEYS = new Set([
  'anyOf',
  'default',
  'description',
  'enum',
  'example',
  'format',
  'items',
  'maxItems',
  'maximum',
  'maxLength',
  'maxProperties',
  'minItems',
  'minimum',
  'minLength',
  'minProperties',
  'nullable',
  'pattern',
  'properties',
  'propertyOrdering',
  'required',
  'title',
  'type',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A `#/…` JSON pointer (`~0`/`~1` unescaped) read from `root`. */
function resolvePointer(root: unknown, pointer: string): unknown {
  let current: unknown = root
  for (const raw of pointer.split('/').slice(1)) {
    const key = raw.replaceAll('~1', '/').replaceAll('~0', '~')
    if (isRecord(current)) {
      const next: unknown = current[key]
      if (next === undefined) {
        throw new Error(`Gemini codec: unresolvable $ref '${pointer}'`)
      }
      current = next
    } else if (Array.isArray(current) && /^\d+$/.test(key)) {
      const next: unknown = current[Number(key)]
      if (next === undefined) {
        throw new Error(`Gemini codec: $ref '${pointer}' points past an array`)
      }
      current = next
    } else {
      throw new Error(`Gemini codec: unresolvable $ref '${pointer}'`)
    }
  }
  return current
}

/**
Follow local `$ref`s to the node a schema walker copies: a `$ref`
continues with its target (external and circular references throw),
while arrays, scalars and ref-less objects are returned as found, with
the chain of refs already resolved. Shared by the subset walker below
and the full-schema walker (BYO item 11).
*/
function resolveSchemaNode(
  node: unknown,
  root: unknown,
  resolving: readonly string[],
  shouldStopAtTarget = false,
): { current: unknown; seen: readonly string[] } {
  let current: unknown = node
  let seen = resolving
  for (;;) {
    if (Array.isArray(current) || !isRecord(current)) {
      return { current, seen }
    }
    const ref: unknown = current['$ref']
    if (ref === undefined) {
      return { current, seen }
    }
    if (typeof ref !== 'string') {
      throw new TypeError('Gemini codec: $ref must be a string')
    }
    if (!ref.startsWith('#/')) {
      throw new Error(`Gemini codec: external $ref '${ref}' has no Gemini form`)
    }
    if (seen.includes(ref)) {
      throw new Error(`Gemini codec: circular $ref '${ref}'`)
    }
    seen = [...seen, ref]
    current = resolvePointer(root, ref.slice(1))
    if (shouldStopAtTarget) {
      return { current, seen }
    }
  }
}

function rewriteSchemaNode(node: unknown, root: unknown, resolving: readonly string[]): unknown {
  // A `$ref` continues with its target instead of recursing: only arrays and
  // objects branch.
  const { current, seen } = resolveSchemaNode(node, root, resolving)
  if (Array.isArray(current)) {
    return current.map((entry) => rewriteSchemaNode(entry, root, seen))
  }
  if (!isRecord(current)) {
    return current
  }
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(current)) {
    if (!GEMINI_SCHEMA_KEYS.has(key)) {
      continue
    }
    if (key === 'properties' && isRecord(value)) {
      const properties: Record<string, unknown> = {}
      for (const [name, schema] of Object.entries(value)) {
        properties[name] = rewriteSchemaNode(schema, root, seen)
      }
      out[key] = properties
    } else if (key === 'items' || key === 'anyOf') {
      out[key] = rewriteSchemaNode(value, root, seen)
    } else {
      out[key] = value
    }
  }
  return out
}

/**
Rewrites a tool's `parameters` to Gemini's OpenAPI 3.0 subset, key order
and values otherwise untouched so the same canonical body always encodes
to the same bytes.
*/
export function toGeminiSchemaSubset(parameters: Record<string, unknown>): Record<string, unknown> {
  const rewritten = rewriteSchemaNode(parameters, parameters, [])
  if (!isRecord(rewritten)) {
    throw new Error('Gemini codec: tool parameters must be a schema object')
  }
  return rewritten
}

function rewriteFullSchemaNode(
  node: unknown,
  root: unknown,
  resolving: readonly string[],
): unknown {
  if (Array.isArray(node)) {
    return node.map((entry) => rewriteFullSchemaNode(entry, root, resolving))
  }
  if (!isRecord(node)) {
    return node
  }
  if (node['$ref'] !== undefined) {
    // Resolve one link at a time so chained references keep their siblings
    // too. JSON Schema 2020-12 applies both the reference and its siblings;
    // allOf keeps even conflicting constraints instead of overwriting one.
    const { current, seen } = resolveSchemaNode(node, root, resolving, true)
    const target = rewriteFullSchemaNode(current, root, seen)
    const siblings = Object.fromEntries(Object.entries(node).filter(([key]) => key !== '$ref'))
    return Object.keys(siblings).length === 0
      ? target
      : { allOf: [target, rewriteFullSchemaNode(siblings, root, resolving)] }
  }
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(node)) {
    Object.defineProperty(out, key, {
      value: rewriteFullSchemaNode(value, root, resolving),
      enumerable: true,
      configurable: true,
      writable: true,
    })
  }
  return out
}

/**
M101 lane P1 (BYO item 11): a tool's `parameters` for Gemini 3 and later,
which take the full JSON Schema (Pi `google-shared.ts`). Local `$ref`s
still resolve inline (a reference has no Gemini form); external and
circular references throw, as in the subset. Key order and values are
otherwise untouched.
*/
export function toGeminiFullSchema(parameters: Record<string, unknown>): Record<string, unknown> {
  const rewritten = rewriteFullSchemaNode(parameters, parameters, [])
  if (!isRecord(rewritten)) {
    throw new Error('Gemini codec: tool parameters must be a schema object')
  }
  return rewritten
}

// --- encode: canonical body to a native request -------------------------------

/** What the transport sends: the path below the preset's origin, and the JSON body. */
export interface GeminiNativeRequest {
  readonly path: string
  readonly body: Record<string, unknown>
}

interface GeminiContent {
  readonly role: 'user' | 'model'
  readonly parts: unknown[]
}

const DATA_URL_PATTERN = /^data:([^;,]+)?(;base64)?,(.*)$/s

/** The data URL of an inline `input_image` or `input_file` part. A file reference has no bytes here: Gemini takes it through no file-id path in this product, so it reaches the data-URL error below and is refused loudly, never sent blind (OPENAI-G15, GAPANTH-G16). */
function inlineDataUrl(part: InputContentPart): string {
  if (part.type === 'input_image' && 'image_url' in part) {
    return part.image_url
  }
  return part.type === 'input_file' && 'file_data' in part ? part.file_data : ''
}

/** An `input_image` or `input_file` data URL as Gemini's `inlineData`. */
function toInlineData(part: InputContentPart): unknown {
  const match = DATA_URL_PATTERN.exec(inlineDataUrl(part))
  if (match === null) {
    throw new Error('Gemini codec: image and file parts must be data URLs')
  }
  const mimeType = match[1]
  const data = match[3]
  return { inlineData: { ...(mimeType !== undefined && { mimeType }), data: data ?? '' } }
}

/**
A message's content parts as native parts (`output_text` is replayed
assistant text). M101 lane P1 (BYO items 1, 4, 13): blank text is
dropped, lone surrogates are removed, images ride as the image-omitted
placeholder where the model takes no images, and a replayed text part
carries back its thought signature, empty parts included (Pi #7356).
M105 lane V: video has no Gemini shape without a vendor capture behind
it (no Files id, no inline bytes), so it is refused with the model's own
reason instead of a placeholder.
*/
function toNativeParts(content: readonly InputContentPart[], build: ContentsBuild): unknown[] {
  const parts: unknown[] = []
  for (const part of content) {
    if (part.type === 'input_video') {
      throw new ChatCodecError(fill(UI_TEXT.media.videoUnknown, { model: build.model }))
    }
    // Another provider's held file has no bytes to send; like an image
    // where the model takes none, the turn keeps the placeholder.
    if (
      (part.type === 'input_image' && !('image_url' in part)) ||
      (part.type === 'input_file' && !('file_data' in part))
    ) {
      parts.push({ text: CODEC_IMAGE_WITHOUT_VISION })
    } else if (part.type === 'input_image' || part.type === 'input_file') {
      parts.push(build.vision === false ? { text: CODEC_IMAGE_WITHOUT_VISION } : toInlineData(part))
    } else if (
      !isBlankWireText(part.text) ||
      (part.type === 'output_text' && part.thoughtSignature !== undefined)
    ) {
      const text = cleanWireText(part.text)
      parts.push(
        part.type === 'output_text' && part.thoughtSignature !== undefined
          ? { text, thoughtSignature: part.thoughtSignature }
          : { text },
      )
    }
  }
  return parts
}

/**
A tool result as the `functionResponse.response` object (research §1.6):
a JSON-object string goes back as that object (the capture replays
`{"timezone": …, "time": …}` verbatim); anything else, including text
joined from content parts, as `{result}`. M101 lane P1 (BYO items 1,
11, 13): blank results ride as the empty-output marker, and on Gemini 3
and later the result's images ride inside `functionResponse.parts`
(Google's multimodal function-response contract); older models keep the
named refusal instead of a silently text-only representation.
*/
function toFunctionResponseParts(
  output: FunctionCallOutputItem['output'],
  build: ContentsBuild,
): { readonly response: Record<string, unknown>; readonly images: readonly unknown[] } {
  const images: unknown[] = []
  const texts: string[] = []
  if (typeof output === 'string') {
    texts.push(output)
  } else {
    for (const part of output) {
      if (part.type === 'input_image') {
        if (build.vision === false) {
          texts.push(CODEC_IMAGE_WITHOUT_VISION)
          continue
        }
        if (!build.isGemini3) {
          throw new ModelApiError(
            'GeminiToolResultImageUnsupported',
            0,
            'unsupported_content',
            'gemini_tool_result_image_unsupported',
          )
        }
        images.push(toInlineData(part))
      } else {
        texts.push(part.text)
      }
    }
  }
  const text = texts.join('\n')
  if (isBlankWireText(text)) {
    return { response: { result: CODEC_EMPTY_TOOL_OUTPUT }, images }
  }
  try {
    const parsed: unknown = JSON.parse(text)
    const cleaned = cleanJsonStrings(parsed)
    if (isRecord(cleaned)) {
      return { response: cleaned, images }
    }
  } catch {
    // Not a JSON object: wrapped below.
  }
  return { response: { result: cleanWireText(text) }, images }
}

/**
The canonical input as native `contents`, consecutive same-role items one
content: the harness replays assistant text, calls and results as separate
items, while Gemini groups a turn's parts under one `user` or `model`
content (the captured replay's shape). A reasoning item carrying a thought
signature arms the next call; signature-less reasoning (another provider's,
kept across a switch) and `web_search_call` items (never declared to a
BYO model, M95 acceptance 11) have no native form and stay out.
*/
interface ContentsBuild {
  readonly contents: { role: 'user' | 'model'; parts: unknown[] }[]
  readonly callNames: Map<string, string>
  pendingSignature: string | undefined
  /** The model's image input; unknown sends media as today. */
  readonly vision: boolean | undefined
  /** Whether the target model is Gemini 3 or later (BYO item 11). */
  readonly isGemini3: boolean
  /** The native model id, naming it in media refusals (M105 lane V). */
  readonly model: string
}

function pushParts(build: ContentsBuild, role: 'user' | 'model', parts: unknown[]): void {
  if (parts.length === 0) {
    return
  }
  const current = build.contents.at(-1)
  if (current?.role === role) {
    current.parts.push(...parts)
  } else {
    build.contents.push({ role, parts: [...parts] })
  }
}

function convertItem(build: ContentsBuild, item: InputItem): void {
  if (item.type === 'message') {
    // Gemini has only user/model contents (research §1.6). Developer
    // context, including the request-only progress suffix, stays last as
    // user context so it neither impersonates an answer nor alters the
    // stable systemInstruction prefix.
    pushParts(
      build,
      item.role === 'assistant' ? 'model' : 'user',
      toNativeParts(item.content, build),
    )
    return
  }
  if (item.type === 'function_call_output') {
    const name = build.callNames.get(item.call_id)
    if (name === undefined) {
      throw new Error(`Gemini codec: no function call '${item.call_id}' for its output`)
    }
    const { response, images } = toFunctionResponseParts(item.output, build)
    pushParts(build, 'user', [
      {
        functionResponse: {
          id: item.call_id,
          name,
          response,
          ...(images.length > 0 && { parts: images }),
        },
      },
    ])
    return
  }
  if (item.type === 'function_call') {
    // M101 lane P1 (BYO item 1): non-JSON arguments ride as `{}`, so one
    // bad history item never breaks a later request (Pi).
    let args: unknown
    try {
      args = cleanJsonStrings(JSON.parse(cleanWireText(item.arguments)))
    } catch (error: unknown) {
      if (!(error instanceof SyntaxError)) throw error
      args = {}
    }
    if (!isRecord(args)) {
      args = {}
    }
    // The signature goes back in the exact part it came in, unmerged
    // (research §1.6); an unsigned call takes the documented dummy so a
    // foreign step still validates.
    const thoughtSignature = build.pendingSignature ?? GEMINI_SKIP_THOUGHT_SIGNATURE
    build.pendingSignature = undefined
    pushParts(build, 'model', [
      {
        functionCall: { name: item.name, args, id: item.call_id },
        thoughtSignature,
      },
    ])
    return
  }
  if (item.type !== 'reasoning') {
    // `web_search_call` items are dropped: see above.
    return
  }
  if (typeof item.encrypted_content === 'string' && item.encrypted_content !== '') {
    build.pendingSignature = item.encrypted_content
  }
}

function toContents(
  input: readonly InputItem[],
  vision: boolean | undefined,
  isGemini3: boolean,
  model: string,
): GeminiContent[] {
  const build: ContentsBuild = {
    contents: [],
    callNames: new Map(),
    pendingSignature: undefined,
    vision,
    isGemini3,
    model,
  }
  for (const item of input) {
    if (item.type === 'function_call') {
      build.callNames.set(item.call_id, item.name)
    }
  }
  for (const item of input) {
    convertItem(build, item)
  }
  return build.contents
}

/**
The native request for one canonical body: `systemInstruction` from the
instructions (text only, research §1.6), `functionDeclarations` in the
schema subset with `AUTO` calling, the output cap plus thinking level
in `generationConfig`, and the canonical `store` (always false: new paid
projects store GenerateContent requests by default since 2026-10-26, and
a set `store` takes precedence over the project setting, so every
request opts out;
aistudio.google.com/docs/changelog#10-26-2026 and
aistudio.google.com/api-reference/generate-content/stream-generate-content,
both read 2026-11-02). Meta-only fields (`prompt_cache_key`, `include`,
`tool_choice`) are never sent.
*/
export function encodeGeminiRequest(
  body: CreateResponseBody,
  nativeModelId: string,
  settings?: GeminiEncodeOptions | ModelCapabilityRecord,
  recordOrBudget?: ModelCapabilityRecord | number,
  explicitBudget?: number,
): GeminiNativeRequest {
  const options = settings === undefined || 'identity' in settings ? undefined : settings
  let capabilityRecord = typeof recordOrBudget === 'object' ? recordOrBudget : undefined
  if (settings !== undefined && 'identity' in settings) capabilityRecord = settings
  const thinkingBudget = typeof recordOrBudget === 'number' ? recordOrBudget : explicitBudget
  // M105 lane V R2 (RVCM1054 finding 1, same class as the other encoders):
  // a held video refuses with the model's own reason before effort and
  // budget validation, so the typed refusal reaches the production client
  // for every record. The check inside `toNativeParts` stays as the
  // fail-closed conversion guard.
  for (const item of body.input) {
    if (item.type === 'message' && item.content.some((part) => part.type === 'input_video')) {
      throw new ChatCodecError(fill(UI_TEXT.media.videoUnknown, { model: nativeModelId }))
    }
  }
  // M101 lane P1 (BYO item 11): Gemini 3 and later take the full tool
  // schema; older models keep the OpenAPI 3.0 subset. M101-GENERATION-RECORD
  // (lane N): the generation comes from the caller's override, else the
  // capability record's evidence-carried marker, else the model id
  // heuristic, which stays as the fallback for silent records only.
  const generation =
    options?.generation ?? capabilityRecord?.generation ?? geminiGeneration(nativeModelId)
  const isGemini3 = generation !== undefined && generation >= GEMINI_FULL_SCHEMA_GENERATION
  const declarations = body.tools
    .filter((tool): tool is FunctionToolDefinition => tool.type === 'function')
    .map((tool) => ({
      name: tool.name,
      description: tool.description,
      ...(isGemini3
        ? { parametersJsonSchema: toGeminiFullSchema(tool.parameters) }
        : { parameters: toGeminiSchemaSubset(tool.parameters) }),
    }))
  const thinkingLevel = geminiThinkingLevelForEffort(body.reasoning.effort)
  const record = capabilityRecord ?? capturedCapabilities('gemini', nativeModelId)
  // The provider default (lane REASONSHAPESR2): no thinkingConfig at all, on
  // budget-mode models too — never an invented budget in its place.
  const isProviderDefault = body.reasoning.effort === EFFORT_PROVIDER_DEFAULT
  if (
    !isProviderDefault &&
    body.reasoning.effort !== 'none' &&
    record.reasoning.supported.state === 'no'
  )
    throw new UserRefusalError(
      `${UI_TEXT.providerCapabilityUnsupported} (gemini_reasoning_unsupported)`,
    )
  if (
    body.reasoning.effort === 'none' &&
    (record.reasoning.forced.state === 'yes' || record.reasoning.canDisable.state === 'no')
  )
    throw new UserRefusalError(
      `${UI_TEXT.providerCapabilityUnsupported} (gemini_thinking_cannot_disable)`,
    )
  const modes = record.reasoning.modes.state === 'yes' ? record.reasoning.modes.value : []
  const isBudgetUsed = modes.includes('budget')
  const budget =
    body.reasoning.effort === 'none'
      ? 0
      : (thinkingBudget ??
        Math.max(record.reasoning.budget?.min ?? 0, PROVIDER_MANUAL_THINKING_BUDGET))
  if (
    isBudgetUsed &&
    !isProviderDefault &&
    (!Number.isSafeInteger(budget) ||
      budget < (record.reasoning.budget?.min ?? 0) ||
      (body.reasoning.effort !== 'none' && budget <= 0) ||
      budget > (record.reasoning.budget?.max ?? Infinity) ||
      budget >= body.max_output_tokens)
  )
    throw new UserRefusalError(
      `${UI_TEXT.providerCapabilityUnsupported} (gemini_invalid_thinking_budget)`,
    )
  if (thinkingLevel !== undefined && !isBudgetUsed && !modes.includes('level'))
    throw new UserRefusalError(
      `${UI_TEXT.providerCapabilityUnsupported} (gemini_unknown_thinking_mode)`,
    )
  const supportedLevel =
    thinkingLevel !== undefined &&
    record.reasoning.effortLevels.state === 'yes' &&
    record.reasoning.effortLevels.value.includes(thinkingLevel)
      ? thinkingLevel
      : undefined
  const request: Record<string, unknown> = {
    ...(body.instructions !== '' && {
      systemInstruction: { parts: [{ text: cleanWireText(body.instructions) }] },
    }),
    contents: toContents(body.input, options?.capabilities?.vision, isGemini3, nativeModelId),
  }
  if (declarations.length > 0) {
    request['tools'] = [{ functionDeclarations: declarations }]
    request['toolConfig'] = { functionCallingConfig: { mode: 'AUTO' } }
  }
  // The storage opt-out rides every request (see the doc comment above).
  request['store'] = body.store
  request['generationConfig'] = {
    maxOutputTokens: body.max_output_tokens,
    ...(!isProviderDefault &&
      (isBudgetUsed
        ? { thinkingConfig: { thinkingBudget: budget, includeThoughts: true } }
        : thinkingLevel !== undefined && {
            thinkingConfig: {
              ...(supportedLevel !== undefined && { thinkingLevel: supportedLevel }),
              includeThoughts: true,
            },
          })),
  }
  return { path: geminiStreamPath(nativeModelId), body: request }
}

// --- decode: native stream to canonical events ---------------------------------

const SSE_DONE_SENTINEL = '[DONE]'

/**
One SSE frame's JSON. A malformed frame ends the turn with an error: the
reply can no longer be trusted. The error carries the frame's length, not
its text, since the frame is model output.
*/
function parseFrameJson(data: string): unknown {
  try {
    return JSON.parse(data)
  } catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error
    throw new ModelApiError(
      `Malformed stream frame (${String(data.length)} characters)`,
      0,
      undefined,
      undefined,
    )
  }
}

/** A decoded call: the wire id is kept, so replay and the prefix never shift. */
interface DecodedCall {
  readonly id: string
  readonly isPendingId: boolean
  readonly name: string
  readonly args: string
  readonly signature: string | undefined
}

/** Start a call only once its replay identity is known, including late response ids. */
function* openingCallEvents(call: DecodedCall): Generator<StreamEvent> {
  yield {
    type: 'response.output_item.added',
    item: {
      type: 'function_call',
      id: call.id,
      call_id: call.id,
      name: call.name,
      arguments: call.args,
    },
  }
  yield {
    type: 'response.function_call_arguments.delta',
    item_id: call.id,
    delta: call.args,
  }
}

/**
`usageMetadata` to canonical usage. M101 lane P1 (BYO item 7): Gemini
omits zero counts, so an absent count is zero, not unknown (Pi
`google-generative-ai.ts`). An all-absent `usageMetadata` carries no
information and keeps the previous chunk's usage instead of zeroing it.
*/
function toUsage(usage: z.infer<typeof geminiUsageSchema>): Usage | undefined {
  const { promptTokenCount, candidatesTokenCount, cachedContentTokenCount, thoughtsTokenCount } =
    usage
  const counts = [
    promptTokenCount,
    candidatesTokenCount,
    cachedContentTokenCount,
    thoughtsTokenCount,
    usage.totalTokenCount,
  ]
  if (counts.every((count) => count === undefined)) {
    return undefined
  }
  for (const count of counts) {
    if (count !== undefined && (!Number.isFinite(count) || count < 0)) {
      throw new ModelApiError(
        'Gemini stream had invalid usage',
        0,
        'invalid_usage',
        'gemini_invalid_usage',
      )
    }
  }
  const prompt = promptTokenCount ?? 0
  const candidates = candidatesTokenCount ?? 0
  const thoughts = thoughtsTokenCount ?? 0
  return {
    input_tokens: prompt,
    // Thinking is billed as output (research §1.6; captures 04 and 05).
    output_tokens: candidates + thoughts,
    total_tokens: usage.totalTokenCount ?? prompt + candidates + thoughts,
    ...(cachedContentTokenCount !== undefined && {
      input_tokens_details: { cached_tokens: cachedContentTokenCount },
    }),
    ...(thoughtsTokenCount !== undefined && {
      output_tokens_details: { reasoning_tokens: thoughtsTokenCount },
    }),
  }
}

const GEMINI_MAX_TOKENS = 'MAX_TOKENS'
const GEMINI_RETRYABLE_FINISH_REASONS = new Set(['MALFORMED_RESPONSE', 'MALFORMED_FUNCTION_CALL'])
const GEMINI_MESSAGE_ID = 'msg_1'
const GEMINI_REASONING_ID = 'rs_1'

/** A decoded text segment: Gemini signs arbitrary text parts, empty ones included. */
interface TextSegment {
  text: string
  signature: string | undefined
}

/** Segments as canonical `output_text` parts, each keeping its own signature. */
function textPartsOf(segments: readonly TextSegment[]): {
  readonly type: 'output_text'
  readonly text: string
  readonly thoughtSignature?: string
}[] {
  // No segments means no text at all: the single empty part below is the
  // long-standing shape of that message, kept byte-identical.
  return segments.length === 0
    ? [{ type: 'output_text' as const, text: '' }]
    : segments.map((segment) =>
        segment.signature === undefined
          ? { type: 'output_text' as const, text: segment.text }
          : {
              type: 'output_text' as const,
              text: segment.text,
              thoughtSignature: segment.signature,
            },
      )
}

/**
Only `STOP` completes a turn (including calls, capture 02). A missing
terminal reason is an interrupted stream; calls never override a cut or
failed finish reason.
*/
function terminalEvent(
  responseId: string,
  model: string,
  segments: readonly TextSegment[],
  thoughtText: string,
  calls: readonly DecodedCall[],
  finishReason: string | undefined,
  usage: Usage | undefined,
): StreamEvent {
  const output: ResponseObject['output'] = []
  if (thoughtText !== '') {
    output.push({
      type: 'reasoning',
      id: GEMINI_REASONING_ID,
      summary: [{ type: 'summary_text', text: thoughtText }],
    })
  }
  // M101 lane P1 (BYO item 4): a signed part keeps its message visible,
  // even when its text is empty, so the signature replays (Pi #7356).
  const text = segments.map((segment) => segment.text).join('')
  if (
    text !== '' ||
    segments.some((segment) => segment.signature !== undefined) ||
    calls.length === 0
  ) {
    output.push({
      type: 'message',
      id: GEMINI_MESSAGE_ID,
      role: 'assistant',
      ...(calls.length > 0 && text !== '' && { phase: 'commentary' }),
      content: textPartsOf(segments),
    })
  }
  for (const call of calls) {
    if (call.signature !== undefined) {
      output.push({ type: 'reasoning', id: `rs_${call.id}`, encrypted_content: call.signature })
    }
    output.push({
      type: 'function_call',
      id: call.id,
      call_id: call.id,
      name: call.name,
      arguments: call.args,
    })
  }
  const response: ResponseObject = {
    id: responseId,
    status: 'completed',
    model,
    output,
    ...(usage !== undefined && { usage }),
  }
  if (finishReason === 'STOP') {
    return { type: 'response.completed', response }
  }
  // Text before a `MAX_TOKENS` cut stays readable; the reason says it was cut.
  if (finishReason === GEMINI_MAX_TOKENS || finishReason === undefined) {
    return {
      type: 'response.incomplete',
      response: {
        ...response,
        status: 'incomplete',
        incomplete_details: {
          reason:
            finishReason === GEMINI_MAX_TOKENS
              ? 'max_output_tokens'
              : 'stream_ended_without_finish_reason',
        },
      },
    }
  }
  return {
    type: 'response.failed',
    response: {
      ...response,
      status: 'failed',
      error: { message: `Gemini stopped the turn: ${finishReason}` },
    },
  }
}

/**
One native SSE stream as canonical events ending in a canonical response,
for the qualified model reference `model`. Chunks stream whole candidates
(unsigned text accumulates across them); only the last `usageMetadata`
counts. M101 lane P1 (BYO item 4): a `thoughtSignature` on a text part
is kept on that part, empty parts included, so the replay validates the
next request (Pi #7356; capture 03's trailing empty part).
An empty stream, or one with no response id, throws: there
is no canonical response to end in.
*/
export async function* decodeGeminiStream(
  chunks: AsyncIterable<Uint8Array>,
  model: string,
): AsyncGenerator<StreamEvent> {
  let responseId: string | undefined
  let usage: Usage | undefined
  let finishReason: string | undefined
  const segments: TextSegment[] = []
  let thoughtText = ''
  const calls: DecodedCall[] = []
  let isMessageOpen = false
  let isReasoningOpen = false
  let isSeenFrame = false
  for await (const frame of parseSse(chunks)) {
    type GeminiChunk = z.infer<typeof geminiChunkSchema>
    if (frame.data.trim() === '' || frame.data === SSE_DONE_SENTINEL) {
      continue
    }
    const parsed = geminiChunkSchema.safeParse(parseFrameJson(frame.data))
    if (!parsed.success) {
      throw new ModelApiError('Gemini stream frame had no candidates', 0, undefined, undefined)
    }
    const chunk: GeminiChunk = parsed.data
    // A JSON frame with none of the response's fields is not a heartbeat
    // (Gemini sends none): the reply can no longer be trusted.
    if (
      chunk.candidates === undefined &&
      chunk.usageMetadata === undefined &&
      chunk.responseId === undefined &&
      chunk.modelVersion === undefined
    ) {
      throw new ModelApiError('Gemini stream frame had no candidates', 0, undefined, undefined)
    }
    isSeenFrame = true
    if (responseId === undefined && chunk.responseId !== undefined) {
      responseId = chunk.responseId
      const opening: ResponseObject = {
        id: responseId,
        status: 'in_progress',
        model,
        output: [],
      }
      yield { type: 'response.created', response: opening }
    }
    if (chunk.usageMetadata !== undefined) {
      const mapped = toUsage(chunk.usageMetadata)
      if (mapped !== undefined) {
        usage = mapped
      }
    }
    const candidates = chunk.candidates ?? []
    for (const candidate of candidates) {
      if (candidate.finishReason !== undefined) {
        finishReason = candidate.finishReason
      }
      const parts = candidate.content?.parts ?? []
      for (const part of parts) {
        if (part.thought === true && part.text !== undefined && part.text !== '') {
          if (!isReasoningOpen) {
            isReasoningOpen = true
            yield {
              type: 'response.output_item.added',
              item: { type: 'reasoning', id: GEMINI_REASONING_ID, summary: [] },
            }
          }
          thoughtText += part.text
          yield {
            type: 'response.reasoning_summary_text.delta',
            item_id: GEMINI_REASONING_ID,
            delta: part.text,
          }
        } else if (part.functionCall !== undefined) {
          // M101 lane P1 (BYO 3): a call the wire left unnamed takes a
          // fallback id salted by the response id. If that id arrives late,
          // defer the call's opening events until completion so all events
          // and replay items use the same final identity.
          const callId = part.functionCall.id ?? `call_${responseId ?? ''}_${String(calls.length)}`
          const call: DecodedCall = {
            id: callId,
            isPendingId: part.functionCall.id === undefined && responseId === undefined,
            name: part.functionCall.name,
            args: JSON.stringify(part.functionCall.args ?? {}),
            signature: part.thoughtSignature,
          }
          calls.push(call)
          if (!call.isPendingId) {
            yield* openingCallEvents(call)
          }
        } else if (part.text !== undefined) {
          // Unsigned text merges into one segment; a signed part (empty or
          // not) stands alone with its signature (BYO item 4).
          const signature = part.thoughtSignature
          if (signature === undefined && part.text === '') {
            continue
          }
          if (signature !== undefined) {
            segments.push({ text: part.text, signature })
          } else if (part.text !== '') {
            const last = segments.at(-1)
            if (last !== undefined && last.signature === undefined) {
              last.text += part.text
            } else {
              segments.push({ text: part.text, signature: undefined })
            }
          }
          if (part.text !== '') {
            if (!isMessageOpen) {
              isMessageOpen = true
              yield {
                type: 'response.output_item.added',
                item: { type: 'message', id: GEMINI_MESSAGE_ID, role: 'assistant', content: [] },
              }
            }
            yield {
              type: 'response.output_text.delta',
              item_id: GEMINI_MESSAGE_ID,
              delta: part.text,
            }
          }
        }
      }
    }
  }
  if (!isSeenFrame || responseId === undefined) {
    throw new ModelApiError('Gemini returned an empty stream', 0, undefined, undefined)
  }
  const hasAnySegment = segments.some(
    (segment) => segment.text !== '' || segment.signature !== undefined,
  )
  // Transient malformed candidate finish before any content arrived: throw a
  // typed `streamError` before yielding a synthetic empty message item so
  // CodecClient retries under Gemini's retry table without duplicating output.
  if (
    !isMessageOpen &&
    !isReasoningOpen &&
    !hasAnySegment &&
    finishReason !== undefined &&
    calls.length === 0 &&
    GEMINI_RETRYABLE_FINISH_REASONS.has(finishReason)
  ) {
    throw new ModelApiError(
      `Gemini stopped the turn: ${finishReason}`,
      0,
      'streamError',
      finishReason,
    )
  }
  const messageParts = textPartsOf(segments)
  const isShowsMessage = hasAnySegment || calls.length === 0
  if (isShowsMessage && !isMessageOpen) {
    isMessageOpen = true
    yield {
      type: 'response.output_item.added',
      item: { type: 'message', id: GEMINI_MESSAGE_ID, role: 'assistant', content: [] },
    }
  }
  if (isMessageOpen) {
    yield {
      type: 'response.output_item.done',
      item: {
        type: 'message',
        id: GEMINI_MESSAGE_ID,
        role: 'assistant',
        content: messageParts,
      },
    }
  }
  if (isReasoningOpen) {
    yield {
      type: 'response.output_item.done',
      item: {
        type: 'reasoning',
        id: GEMINI_REASONING_ID,
        summary: [{ type: 'summary_text', text: thoughtText }],
      },
    }
  }
  for (const [index, pending] of calls.entries()) {
    const call = pending.isPendingId
      ? { ...pending, id: `call_${responseId}_${String(index)}`, isPendingId: false }
      : pending
    calls[index] = call
    if (pending.isPendingId) {
      yield* openingCallEvents(call)
    }
    yield {
      type: 'response.output_item.done',
      item: {
        type: 'function_call',
        id: call.id,
        call_id: call.id,
        name: call.name,
        arguments: call.args,
      },
    }
  }
  yield terminalEvent(responseId, model, segments, thoughtText, calls, finishReason, usage)
}

// --- errors and the models list --------------------------------------------------

/**
The `{"error": {"code", "message", "status"}}` envelope to `ModelApiError`.
The transport reads a 4xx/5xx body by its content, not its content type: a
Gemini error arrives as JSON under `text/event-stream` (captures § Gemini).
429 and 402 both mean `RESOURCE_EXHAUSTED` (research §1.6); the status and
message keep the host's `HTTP 429:` retry legible.
*/
export function parseGeminiError(status: number, body: unknown): ModelApiError {
  const refusal = parseRefusalError(status, body)
  // Google's documented `details[].reason` (e.g. `API_KEY_INVALID`) decides
  // over the numeric echo `code`: without it a refused key reads as a bad
  // request instead of authentication.
  return new ModelApiError(refusal.message, status, refusal.kind, refusal.reason ?? refusal.code)
}

/** One `models.list` entry the preset keeps: the id with its window, when listed. */
export interface GeminiListedModel {
  readonly native?: NativeModelMetadata
  readonly id: string
  readonly inputTokenLimit: number | undefined
  readonly outputTokenLimit: number | undefined
}

/**
The models list to keepable entries: only methods that serve
`generateContent` (the capture lists `generateContent`, `countTokens`,
`createCachedContent` and `batchGenerateContent` per model), ids without
the `models/` prefix.
*/
export function parseGeminiModelsList(body: unknown): readonly GeminiListedModel[] {
  const parsed = geminiModelsListSchema.safeParse(body)
  if (!parsed.success) {
    throw new Error('Gemini codec: models list had no models')
  }
  const models: GeminiListedModel[] = []
  for (const entry of parsed.data.models) {
    if (!(entry.supportedGenerationMethods ?? []).includes('generateContent')) {
      continue
    }
    models.push({
      id: entry.name.startsWith('models/') ? entry.name.slice('models/'.length) : entry.name,
      inputTokenLimit: entry.inputTokenLimit,
      outputTokenLimit: entry.outputTokenLimit,
      native: nativeModelMetadataSchema.parse(entry),
    })
  }
  return models
}
