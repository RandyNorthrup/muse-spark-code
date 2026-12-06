// The packing store, deferred (D6 diet): `ObservationPack` and the recall
// argument parsing behind it load as `dist/modelApiTools.js` on the first
// turn of a session that packs, never at session start. The host keeps the
// packing helpers its every turn reads (`backgroundNoteId`,
// `pageRecalledText`, `RECALL_TOOL_DEFINITION`, `estimatePackTokens`) in
// `observationPack.ts`; this module holds only what a packing turn needs.
// A bundle that cannot load fails the turn that needed it, never a silent
// fallback and never a default value.
import { randomBytes } from 'node:crypto'
import * as z from 'zod/mini'

import {
  PACK_MODEL_TEXT,
  OBS_PACK_PAGE_CHARS,
  OBS_PACK_RECALL_ID_LIMIT,
  OBS_PACK_SINGLE_LINE_EXCERPT_CHARS,
  OBS_PACK_THRESHOLD_CHARS,
  OBS_PACK_WHOLE_SENDS,
  OBS_PACK_HEAD_LINES,
  OBS_PACK_MARKER_BYTES,
  OBS_PACK_TAIL_LINES,
  SHELL_PACKED_MAX_CHARS,
  UI_TEXT,
} from '../../../shared/constants'
import { fill } from '../../../shared/l10n/text'
import type { InputItem } from './schemas'
import { restoredToolText } from './schemas'
import { boundToolResultText, estimatePackTokens } from './toolResultBound'
import { backgroundNoteId } from './observationPack'

const recallOutputArgs = z.object({
  id: z.string(),
  offset: z.optional(z.number()),
  search: z.optional(z.string().check(z.minLength(1), z.maxLength(OBS_PACK_PAGE_CHARS))),
})

interface ParsedRecall {
  readonly id: string
  readonly offset: number
  readonly search: string | undefined
}

/**
The recall arguments, validated exactly as offered. Undefined when the
arguments are not JSON; an `outcome` when they parse but are invalid.
*/
function parseRecallArgs(
  argsJson: string,
): ParsedRecall | { readonly outcome: RecallOutcome } | undefined {
  let raw: unknown
  try {
    raw = JSON.parse(argsJson)
  } catch (error: unknown) {
    if (!(error instanceof SyntaxError)) throw error
    return undefined
  }
  const parsed = recallOutputArgs.safeParse(raw)
  if (!parsed.success) {
    return {
      outcome: failure(
        fill(PACK_MODEL_TEXT.packInvalidArguments, { detail: z.prettifyError(parsed.error) }),
        UI_TEXT.packRecallInvalid,
      ),
    }
  }
  return { id: parsed.data.id, offset: parsed.data.offset ?? 0, search: parsed.data.search }
}

/**
What a `recall_output` call returns; the host reports it as the tool
outcome. `output` is the model's (English, PACK_MODEL_TEXT); `visibleOutput`
and `failureReason` are the row's, in the display language, with the
recalled text itself shown as it was.
*/
export interface RecallOutcome {
  readonly output: string
  readonly visibleOutput: string
  readonly failureReason?: string
}

function failure(modelReason: string, visibleReason: string): RecallOutcome {
  return {
    output: `Error: ${modelReason}`,
    visibleOutput: visibleReason,
    failureReason: visibleReason,
  }
}

/** Fresh random hexadecimal for one recalled page's markers. */
function newMarker(): string {
  return randomBytes(OBS_PACK_MARKER_BYTES).toString('hex')
}

/**
TOOLCAP: one character page of a full result, framed exactly as a packed
page. The host serves spill files through this when the pack store holds
only the cut text (or nothing): every bounded piece stays reachable,
including inside megabyte lines that line-paged file reads cannot reach.
*/
export function pageRecalledText(
  text: string,
  tool: string | undefined,
  id: string,
  offset: number,
  search: string | undefined,
): RecallOutcome {
  const last = text.length - 1
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > last ||
    packBoundary(text, offset) !== offset
  ) {
    return failure(
      fill(PACK_MODEL_TEXT.packBadOffset, { id, last: String(last) }),
      fill(UI_TEXT.packRecallBadOffset, { id, last }),
    )
  }
  const found = search === undefined ? offset : text.indexOf(search, offset)
  if (found === -1) {
    return failure(
      fill(PACK_MODEL_TEXT.packSearchNotFound, { id, offset: String(offset) }),
      fill(UI_TEXT.packRecallNotFound, { id, offset }),
    )
  }
  const start = packBoundary(text, found)
  const total = text.length
  const end = packBoundary(text, Math.min(start + OBS_PACK_PAGE_CHARS, total))
  // The slice exactly as the tool returned it, never altered: the frame
  // around it is the store's own, its markers fresh for this page.
  const page = text.slice(start, end)
  const pageFacts = {
    id,
    source:
      tool === undefined
        ? PACK_MODEL_TEXT.packSourceUnknown
        : fill(PACK_MODEL_TEXT.packSourceTool, { tool }),
    start: String(start),
    end: String(end),
    total: String(total),
  }
  const lead =
    end >= total
      ? fill(PACK_MODEL_TEXT.packPageLast, pageFacts)
      : fill(PACK_MODEL_TEXT.packPage, { ...pageFacts, next: String(end) })
  const marker = newMarker()
  return {
    output: [
      lead,
      PACK_MODEL_TEXT.packRecalledUntrusted,
      fill(PACK_MODEL_TEXT.packRecalledOpen, { marker }),
      page,
      fill(PACK_MODEL_TEXT.packRecalledClose, { marker }),
    ].join('\n'),
    visibleOutput: `${fill(UI_TEXT.packRecalled, { id, start, end, total })}\n${page}`,
  }
}

/** The text's lines, a trailing line break not counting as a line. */
function packLines(text: string): string[] {
  const lines = text.split(/\r?\n/)
  if (lines.at(-1) === '') {
    lines.pop()
  }
  return lines
}

/** A code point past the Basic Multilingual Plane starts at `index - 1`. */
const LAST_BMP_CODE_POINT = 0xff_ff

/** `index` moved back off the middle of a surrogate pair, so no character is split. */
function packBoundary(text: string, index: number): number {
  const before = text.codePointAt(index - 1) ?? 0
  return before > LAST_BMP_CODE_POINT ? index - 1 : index
}

interface PackedOutput {
  readonly text: string
  readonly lineCount: number
  /** The tool that returned it, named by its call; undefined when that call is gone. */
  readonly tool: string | undefined
  sends: number
  isPacked: boolean
}

/**
Prefix-cache policy for mid-prefix packing (RLF-PACKCACHE, arXiv:2611.22238).
When `prefixCached` is true, already-sent tool outputs stay whole while the
cache is warm instead of mutating mid-prefix after `OBS_PACK_WHOLE_SENDS`,
unless at a cold-cache boundary or exact break-even math clears. Ingestion-time
packing (`markEarly` and `> SHELL_PACKED_MAX_CHARS`, `sends === 0`) always
runs immediately with zero prefix invalidation.
*/
export interface PackCachePolicy {
  readonly prefixCached: boolean
  /** Prefix cache is already cold (TTL expired, model switch, post-compaction). */
  readonly cacheCold?: boolean | undefined
  /** Effective per-token fresh/cache-write cost (same unit as `readRate`). */
  readonly writeRate?: number | undefined
  /** Effective per-token cached-prefix read cost (same unit as `writeRate`). */
  readonly readRate?: number | undefined
  /** Estimated remaining ordinary requests on this warm prefix, when known. */
  readonly expectedRemainingRequests?: number | undefined
}

function itemCharLength(item: InputItem): number {
  if (item.type === 'function_call_output' && typeof item.output === 'string') {
    return item.output.length
  }
  if (
    item.type === 'message' &&
    item.content.length === 1 &&
    item.content[0]?.type === 'input_text'
  ) {
    return item.content[0].text.length
  }
  return JSON.stringify(item).length
}

function isWarmSwapProfitable(
  savedTokens: number,
  postSwapSuffixTokens: number,
  policy: PackCachePolicy,
): boolean {
  const { writeRate, readRate, expectedRemainingRequests } = policy
  if (
    writeRate === undefined ||
    readRate === undefined ||
    !Number.isFinite(writeRate) ||
    !Number.isFinite(readRate) ||
    writeRate < 0 ||
    readRate < 0 ||
    savedTokens <= 0
  ) {
    return false
  }
  if (writeRate <= readRate) {
    return true
  }
  if (
    expectedRemainingRequests === undefined ||
    !Number.isFinite(expectedRemainingRequests) ||
    expectedRemainingRequests <= 0
  ) {
    return false
  }
  const perRequestSaving = savedTokens * readRate
  const rewritePenalty = postSwapSuffixTokens * (writeRate - readRate)
  return expectedRemainingRequests * perRequestSaving > rewritePenalty
}

/** One session's packed outputs and its savings ledger. */
export class ObservationPack {
  private readonly outputs = new Map<string, PackedOutput>()
  /**
  The outputs' ids in arrival order, for the unknown-id error: a list of
  its own, as the Map's key iterator has no `toArray` on Node 20 (VS Code
  1.99's host).
  */
  private readonly ids: string[] = []
  private readonly placeholders = new WeakMap<InputItem, PackedOutput>()
  private readonly wholeNotes = new WeakMap<InputItem, PackedOutput>()
  /**
  The requests already counted: an HTTP retry sends the same input again,
  and is still one request, so an output is not packed a request early.
  */
  private readonly counted = new WeakSet<readonly InputItem[]>()
  private tokensAvoided = 0
  private invalidatedSuffixTokens = 0
  /**
  D107 §6.2 (M125 lane M): outputs the fast judge triaged before their
  first send. A marked output packs on its first projection through the
  same placeholder; the mark is consumed there, so a later request packs
  by the store's own rule.
  */
  private readonly early = new Set<string>()

  private register(callId: string, text: string, tool: string | undefined): PackedOutput {
    const known = this.outputs.get(callId)
    if (known !== undefined) {
      return known
    }
    const entry: PackedOutput = {
      text,
      lineCount: packLines(text).length,
      tool,
      sends: 0,
      isPacked: false,
    }
    this.outputs.set(callId, entry)
    this.ids.push(callId)
    return entry
  }

  private placeholder(callId: string, entry: PackedOutput, original: InputItem): InputItem {
    const all = packLines(entry.text)
    let head = all.slice(0, OBS_PACK_HEAD_LINES)
    // Past the head, never overlapping it.
    let tail = all.slice(Math.max(head.length, all.length - OBS_PACK_TAIL_LINES))
    if (tail.length === 0 && head.length > 1) {
      tail = head.slice(-1)
      head = head.slice(0, -1)
    }
    let text = this.render(callId, entry, head, tail)
    // Trim the tail from its front, then the head from its back: the final
    // lines (a shell result's `[exit code N]`) stay while they fit (M101).
    // The final line is never trimmed here; the fallback below keeps it.
    while (text.length > OBS_PACK_THRESHOLD_CHARS && (head.length > 1 || tail.length > 1)) {
      if (tail.length > 1) {
        tail = tail.slice(1)
      } else {
        head = head.slice(0, -1)
      }
      text = this.render(callId, entry, head, tail)
    }
    if (text.length > OBS_PACK_THRESHOLD_CHARS) {
      // Still too long (one long line, or a long final one): an excerpt of
      // about OBS_PACK_SINGLE_LINE_EXCERPT_CHARS, keeping the final line
      // beside the first when they differ and it fits (M101).
      const last = all.at(-1) ?? ''
      const tailKept = last !== '' && all.length > 1 ? [last] : []
      const metadata = this.render(callId, entry, ['…'], tailKept)
      const available = Math.max(0, OBS_PACK_SINGLE_LINE_EXCERPT_CHARS - metadata.length)
      const first = head[0] ?? ''
      const cut = first.slice(0, packBoundary(first, Math.min(available, first.length)))
      head = [`${cut}…`]
      tail = tailKept
      text = this.render(callId, entry, head, tail)
    }
    // Packing that saves under half is not worth the recall round trip.
    if (text.length > OBS_PACK_THRESHOLD_CHARS || text.length * 2 > entry.text.length) {
      return original
    }
    // TOOLCAP: the placeholder carries at most OBS_PACK_THRESHOLD_CHARS
    // characters, so under no trimming of ours it passes the bound uncut
    // (D121). When a person's own guard would cut it, the current text rides
    // instead: it already passed the bound on entry, and the send-time
    // recovery still cuts whatever exceeds the bound on refusal.
    const branded = boundToolResultText(text, {
      maxBytes: Infinity,
      windowTokens: undefined,
    })
    if (branded.cut !== undefined) return original
    const item: InputItem = { type: 'function_call_output', call_id: callId, output: branded.text }
    this.placeholders.set(item, entry)
    return item
  }

  private render(
    callId: string,
    entry: PackedOutput,
    head: readonly string[],
    tail: readonly string[],
  ): string {
    return fill(PACK_MODEL_TEXT.packPlaceholder, {
      id: callId,
      chars: String(entry.text.length),
      lines: String(entry.lineCount),
      tokens: String(estimatePackTokens(entry.text.length)),
      headCount: String(head.length),
      tailCount: String(tail.length),
      head: head.join('\n'),
      tail: tail.join('\n'),
    })
  }

  private buildPlaceholderItem(
    item: InputItem,
    id: string,
    entry: PackedOutput,
    isNote: boolean,
  ): InputItem | undefined {
    if (isNote && item.type === 'message') {
      const part = item.content[0]
      if (part?.type !== 'input_text') return undefined
      // TOOLCAP: this note entered the replay through the session bound
      // (noteForModel binds every background note), so the brand only
      // restates what the choke measured (PLAN.md §8: TOOLCAP brand).
      const packed = this.placeholder(id, entry, {
        type: 'function_call_output',
        call_id: id,
        output: restoredToolText(part.text),
      })
      if (
        packed.type === 'function_call_output' &&
        typeof packed.output === 'string' &&
        this.placeholders.has(packed)
      ) {
        const note: InputItem = {
          ...item,
          content: [{ type: 'input_text', text: packed.output }],
        }
        this.placeholders.set(note, entry)
        return note
      }
      return undefined
    }
    const packed = this.placeholder(id, entry, item)
    return this.placeholders.has(packed) ? packed : undefined
  }

  private promoteCacheAware(
    input: readonly InputItem[],
    candidates: readonly {
      readonly index: number
      readonly entry: PackedOutput
      readonly placeholder: InputItem
      readonly savedTokens: number
      readonly placeholderTokens: number
    }[],
    unsentTailStart: number,
    policy: PackCachePolicy,
  ): void {
    if (candidates.length === 0) return
    if (policy.cacheCold === true) {
      for (const candidate of candidates) {
        candidate.entry.isPacked = true
      }
      return
    }
    const sentEnd = Math.max(-1, unsentTailStart - 1)
    const candidateByIndex = new Map(candidates.map((candidate) => [candidate.index, candidate]))
    for (let first = 0; first < candidates.length; first += 1) {
      const start = candidates[first]
      if (start === undefined) continue
      let savedTokens = 0
      for (let cursor = first; cursor < candidates.length; cursor += 1) {
        savedTokens += candidates[cursor]?.savedTokens ?? 0
      }
      let postSwapSuffixTokens = 0
      for (let pos = start.index; pos <= sentEnd; pos += 1) {
        const chosen = candidateByIndex.get(pos)
        const current = input[pos]
        if (chosen !== undefined) {
          postSwapSuffixTokens += chosen.placeholderTokens
        } else if (current !== undefined) {
          postSwapSuffixTokens += estimatePackTokens(itemCharLength(current))
        }
      }
      if (isWarmSwapProfitable(savedTokens, postSwapSuffixTokens, policy)) {
        for (let cursor = first; cursor < candidates.length; cursor += 1) {
          const promoted = candidates[cursor]
          if (promoted !== undefined) promoted.entry.isPacked = true
        }
        if (
          policy.writeRate !== undefined &&
          policy.readRate !== undefined &&
          policy.writeRate > policy.readRate
        ) {
          this.invalidatedSuffixTokens += postSwapSuffixTokens
        }
        return
      }
    }
  }

  /** Mark one output to pack before its first whole send. */
  public markEarly(callId: string): void {
    this.early.add(callId)
  }

  /**
  The request's input with packable outputs projected: whole while an
  output is still new, a placeholder once it packed. Registers outputs it
  has not seen; counting happens in `noteSent`, once per request sent.
  When `policy?.prefixCached` is true, already-sent eligible outputs pack
  only at a cold-cache boundary or when batch USD break-even clears.
  */
  public project(input: readonly InputItem[], policy?: PackCachePolicy): InputItem[] {
    // Each output's tool, named by its call in the same request.
    const tools = new Map<string, string>()
    for (const item of input) {
      if (item.type === 'function_call') {
        tools.set(item.call_id, item.name)
      }
    }
    interface Slot {
      readonly id: string
      readonly entry: PackedOutput
      readonly isNote: boolean
      readonly readyNow: boolean
    }
    const slots = new Map<number, Slot>()
    for (const [index, item] of input.entries()) {
      // Background completions are host-authored user notes, not tool
      // outputs. Keep the original note in replay and project only this
      // known kind; ordinary user messages are never packed.
      if (item.type === 'message' && item.role === 'user' && item.content.length === 1) {
        const part = item.content[0]
        if (
          part?.type === 'input_text' &&
          part.text.startsWith(PACK_MODEL_TEXT.backgroundEndedLead) &&
          part.text.length > OBS_PACK_THRESHOLD_CHARS
        ) {
          const id = backgroundNoteId(part.text)
          const entry = this.register(id, part.text, undefined)
          slots.set(index, {
            id,
            entry,
            isNote: true,
            readyNow: entry.isPacked || entry.text.length > SHELL_PACKED_MAX_CHARS,
          })
        }
        continue
      }
      if (item.type !== 'function_call_output' || typeof item.output !== 'string') {
        continue
      }
      if (item.output.length <= OBS_PACK_THRESHOLD_CHARS) {
        this.early.delete(item.call_id)
        continue
      }
      const entry = this.register(item.call_id, item.output, tools.get(item.call_id))
      if (this.early.delete(item.call_id)) entry.isPacked = true
      slots.set(index, {
        id: item.call_id,
        entry,
        isNote: false,
        readyNow: entry.isPacked || entry.text.length > SHELL_PACKED_MAX_CHARS,
      })
    }

    const built = new Map<number, InputItem>()
    if (policy?.prefixCached === true) {
      let unsentTailStart = input.length
      for (let pos = input.length - 1; pos >= 0; pos -= 1) {
        const slot = slots.get(pos)
        if (slot?.entry.sends === 0) {
          unsentTailStart = pos
        } else {
          break
        }
      }
      const candidates: {
        readonly index: number
        readonly entry: PackedOutput
        readonly placeholder: InputItem
        readonly savedTokens: number
        readonly placeholderTokens: number
      }[] = []
      for (const [index, slot] of slots) {
        if (slot.readyNow || slot.entry.sends < OBS_PACK_WHOLE_SENDS) continue
        const original = input[index]
        if (original === undefined) continue
        const placeholder = this.buildPlaceholderItem(original, slot.id, slot.entry, slot.isNote)
        if (placeholder === undefined) continue
        const placeholderTokens = estimatePackTokens(itemCharLength(placeholder))
        const savedTokens = estimatePackTokens(slot.entry.text.length) - placeholderTokens
        if (savedTokens <= 0) continue
        built.set(index, placeholder)
        candidates.push({ index, entry: slot.entry, placeholder, savedTokens, placeholderTokens })
      }
      this.promoteCacheAware(input, candidates, unsentTailStart, policy)
    }

    return input.map((item, index) => {
      const slot = slots.get(index)
      if (slot === undefined) return item
      if (slot.readyNow || slot.entry.isPacked) {
        const cached = built.get(index)
        if (cached !== undefined) return cached
        const packed = this.buildPlaceholderItem(item, slot.id, slot.entry, slot.isNote)
        if (packed !== undefined) return packed
      }
      if (slot.isNote) this.wholeNotes.set(item, slot.entry)
      return item
    })
  }

  /**
  Accounts one request actually sent, at the client's final send boundary:
  whole sends count toward the swap, packed sends add what they left out
  to the ledger. The ledger counts what the placeholder still costs out,
  so it matches the tokens left out of the request. A retried attempt of
  the same request is not counted again. When `policy?.prefixCached` is
  true, reaching `OBS_PACK_WHOLE_SENDS` leaves `isPacked` false so the next
  `project(input, policy)` promotes only on a cold boundary or break-even.
  */
  public noteSent(input: readonly InputItem[], policy?: PackCachePolicy): void {
    if (this.counted.has(input)) {
      return
    }
    this.counted.add(input)
    const shouldDeferWarmSwap = policy?.prefixCached === true
    for (const item of input) {
      const packed = this.placeholders.get(item)
      if (packed !== undefined) {
        let length = 0
        if (item.type === 'function_call_output' && typeof item.output === 'string') {
          length = item.output.length
        } else if (item.type === 'message' && item.content[0]?.type === 'input_text') {
          length = item.content[0].text.length
        }
        this.tokensAvoided += estimatePackTokens(packed.text.length) - estimatePackTokens(length)
        continue
      }
      const entry =
        this.wholeNotes.get(item) ??
        (item.type === 'function_call_output' ? this.outputs.get(item.call_id) : undefined)
      if (entry === undefined || entry.isPacked) continue
      entry.sends += 1
      if (!shouldDeferWarmSwap && entry.sends >= OBS_PACK_WHOLE_SENDS) {
        entry.isPacked = true
      }
    }
  }

  /** Whether the item is a placeholder this store made (kept out of the replay). */
  public isPlaceholder(item: InputItem): boolean {
    return this.placeholders.has(item)
  }

  /** The estimated tokens packed sends have left out this session. */
  public savings(): number {
    return this.tokensAvoided
  }

  /** Estimated cached-prefix suffix tokens invalidated by profitable warm mid-prefix swaps. */
  public invalidatedTokens(): number {
    return this.invalidatedSuffixTokens
  }

  /**
  A resumed session's ledger (its stored total) carried on. Sticky ids
  restore independently from the originals in its replay (M101).
  */
  public restoreSavings(total: number): void {
    this.tokensAvoided = total
  }

  /** Sticky swaps, kept with the replay's originals across resume and fork. */
  public packedCallIds(): string[] {
    return this.ids.filter((id) => this.outputs.get(id)?.isPacked === true)
  }

  /** Restore only ids whose packable original survives this replay or fork cut. */
  public restorePackedCallIds(ids: readonly string[], input: readonly InputItem[]): void {
    this.project(input)
    const kept = new Set(ids)
    for (const [id, entry] of this.outputs) {
      entry.isPacked = kept.has(id)
    }
  }

  /** A compaction dropped the originals from the replay: forget them, keep the ledger. */
  public reset(): void {
    this.outputs.clear()
    this.ids.length = 0
  }

  /** Pages a packed original back; the host reports the outcome as the call's result. */
  public recall(argsJson: string): RecallOutcome {
    const parsed = parseRecallArgs(argsJson)
    if (parsed === undefined) {
      return failure(PACK_MODEL_TEXT.packInvalidJson, UI_TEXT.packRecallInvalid)
    }
    if ('outcome' in parsed) return parsed.outcome
    const entry = this.outputs.get(parsed.id)
    if (entry === undefined) {
      let known = this.ids.slice(-OBS_PACK_RECALL_ID_LIMIT).join(', ')
      const omitted = this.ids.length - OBS_PACK_RECALL_ID_LIMIT
      if (omitted > 0) {
        known = fill(PACK_MODEL_TEXT.packKnownIdsMore, { known, count: String(omitted) })
      }
      return failure(
        fill(PACK_MODEL_TEXT.packUnknownId, {
          id: parsed.id,
          known: known === '' ? 'none' : known,
        }),
        fill(UI_TEXT.packRecallUnknownId, { id: parsed.id }),
      )
    }
    return pageRecalledText(entry.text, entry.tool, parsed.id, parsed.offset, parsed.search)
  }
}
