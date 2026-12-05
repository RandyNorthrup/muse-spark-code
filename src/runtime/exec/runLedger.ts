import { UserRefusalError } from '../../core/refusal'
import { Usd, type UsdAmount } from '../../shared/usd'
import * as z from 'zod/mini'
import { modelPolicyFor, type ModelPolicy } from '../../core/backends/modelapi/modelPolicy'
import {
  EXEC_MIN_OUTPUT_TOKENS,
  EXEC_USD_DECIMALS,
  EXEC_USD_UNITS,
  MODEL_API_CONTEXT_WINDOW,
  MODEL_API_MAX_OUTPUT_TOKENS,
  PAID_PRICES_USD,
  SECONDS_PER_HOUR,
  NON_BILLABLE_HTTP_REJECTIONS,
  UI_TEXT,
} from '../../shared/constants'
import type { LastResponse, LedgerTotals, Refusal, TokenTotals } from './execProtocol'
import { fill } from '../../shared/l10n/text'

export interface TierPrice {
  readonly input: UsdAmount
  readonly cachedInput: UsdAmount
  readonly output: UsdAmount
  readonly longContextTier?:
    | {
        readonly fromTokens: number
        readonly input: UsdAmount
        readonly cachedInput: UsdAmount
        readonly output: UsdAmount
      }
    | undefined
}
/**
EXECPROV round 6: which input bound a ticket's reservation used. `exact`
is the provider's same-body count; `bytes-after-failure` is the byte bound
after an exact count was tried and failed; `bytes-over-length` is the byte
bound after an exact count larger than the request itself was rejected.
Absent is the legacy path, which never tried an exact count.
*/
export type ResponseInputBound = 'exact' | 'estimate' | 'bytes-after-failure' | 'bytes-over-length'
/**
A failed exact count's redacted HTTP facts for the info line: its status
and the envelope's `error.type`, never content. The kind is already the
log-safe word (`wireWordForLog` at capture).
*/
export interface CountFailureDetail {
  readonly status: number
  readonly kind: string
}
export interface ResponseTicket {
  readonly recordsLastResponse?: boolean
  readonly contextTokens?: number | undefined
  readonly n: number
  readonly kind: 'responses'
  readonly model: string
  readonly maxOutputTokens: number
  readonly reserveUsd: UsdAmount
  readonly price: TierPrice
  readonly inputBound?: ResponseInputBound | undefined
  /** The failed count's redacted facts, present only with `bytes-after-failure`. */
  readonly countFailure?: CountFailureDetail | undefined
}
export interface ImageTicket {
  readonly n: number
  readonly kind: 'image'
  readonly endpoint: 'images.generations' | 'images.edits'
  readonly units: 1
  readonly reserveUsd: UsdAmount
}
/**
One admitted batch transcription (M105): the reservation is the exact
bounded cost the preparation computed from the file's duration upper
bound at the voice tariff, settled from the receipt's billed seconds.
*/
export interface TranscriptionTicket {
  readonly n: number
  readonly kind: 'transcription'
  readonly reserveUsd: UsdAmount
}
export type TranscriptionSettlement =
  { kind: 'returned'; costUsd: UsdAmount } | { kind: 'refunded' } | { kind: 'unknown' }
export type ResponseSettlement =
  | {
      kind: 'eof'
      terminal: string | null
      incompleteReason: string | null
      usage: unknown
      parseInvalid: boolean
    }
  | { kind: 'http'; status: number }
  | {
      kind: 'transport'
      why: 'error' | 'aborted' | 'tooLarge' | 'malformed'
      terminal: string | null
      incompleteReason: string | null
      usage: unknown
    }
export type ImageSettlement =
  | { kind: 'returned'; count: unknown }
  | { kind: 'http'; status: number }
  | { kind: 'transport'; why: 'error' | 'aborted' | 'tooLarge' }
  | { kind: 'unparsable' }
export interface SettlementResult {
  outcome: 'priced' | 'full-reservation'
  chargedUsd: UsdAmount
  latch?: 'accounting_invalid' | 'breach'
}
/**
The run's one resolved output cap: the model policy's maximum by default
(D121: the provider's own limit is the only ceiling), the legacy default
only where the record names no maximum. An explicit `--max-output-tokens`
above a known model maximum refuses with the sentence naming that maximum;
below it the flag lowers the cap. A resolved provider policy always
replaces the cached value: the first no-arg call runs before model
resolution, when `modelPolicyFor` has no provider evidence and can only
see the global Model API cap, while the model bind (`wrap`, through
`modelOutputMaxTokens`) and every request body carry the resolved policy.
Caching that first global would pin an oversized cap — and its reservation
— onto a model whose provider maximum is lower. Before the model resolves
to a known maximum the flag only lowers the cached cap; the bind enforces
the model's own limit.
*/
export function createExecOutputCap(input: {
  readonly model: () => string | null
  readonly maxOutputTokens: number | undefined
}): (policy?: ModelPolicy) => number {
  let resolved: number | undefined
  return (policy?: ModelPolicy): number => {
    let maximum: number | undefined
    if (policy === undefined) {
      if (resolved === undefined) {
        const pre = modelPolicyFor(input.model() ?? '')
        maximum = pre.output.maxTokens
        resolved = resolveExecOutputCap(pre)
      }
    } else {
      maximum = policy.output.maxTokens
      resolved = resolveExecOutputCap(policy)
    }
    const flag = input.maxOutputTokens
    if (flag === undefined) return resolved
    if (maximum !== undefined && flag > maximum)
      throw new RangeError(fill(UI_TEXT.execOutputCapExceeded, { cap: String(maximum) }))
    return Math.min(flag, resolved)
  }
}

/**
Exec reserves the worst case before sending; its ceiling is the model
policy's maximum where the record names one, else the legacy default.
*/
export function resolveExecOutputCap(policy?: Pick<ModelPolicy, 'output'>): number {
  const maximum = policy?.output.maxTokens
  const cap = maximum ?? MODEL_API_MAX_OUTPUT_TOKENS
  if (!Number.isSafeInteger(maximum ?? cap) || cap < EXEC_MIN_OUTPUT_TOKENS)
    throw new RangeError(UI_TEXT.execRequestShape)
  return cap
}

export interface RunLedger {
  readonly outputCap: number
  admitResponse(input: {
    model: string
    maxOutputTokens: number
    price: TierPrice
    readonly contextTokens?: number | undefined
    readonly reserveUsd?: UsdAmount | undefined
    readonly inputBound?: ResponseInputBound | undefined
    readonly recordsLastResponse?: boolean
    readonly countFailure?: CountFailureDetail | undefined
  }): ResponseTicket | { refused: Refusal }
  admitImage(endpoint: 'images.generations' | 'images.edits'): ImageTicket | { refused: Refusal }
  admitTranscription(costUsd: UsdAmount): TranscriptionTicket | { refused: Refusal }
  /** Whether an admitted transcription reservation is still held (its POST may go). */
  hasActiveTranscription(): boolean
  /** A preflight refusal has no attempt to settle but remains typed in the record. */
  reject(reason: Refusal): void
  /** Withdraw a ticket that never reached dispatch, including its request count. */
  releaseResponse(ticket: ResponseTicket): void
  settleResponse(
    ticket: ResponseTicket,
    outcome: ResponseSettlement,
    pricing?: { readonly costUsd: UsdAmount | undefined },
    observe?: (outcome: LastResponse) => void,
  ): SettlementResult
  settleImage(ticket: ImageTicket, outcome: ImageSettlement): SettlementResult
  settleTranscription(
    ticket: TranscriptionTicket,
    outcome: TranscriptionSettlement,
  ): SettlementResult
  /** A trusted engine attempt never reached dispatch: release its exact claim once. */
  releaseUnsent(ticket: ResponseTicket): void
  /** Repository team policy may only lower the worker allowance within the run cap. */
  lowerWorkerCap(capUsd: UsdAmount): void
  close(): void
  readonly lastResponse: LastResponse | null
  totals(): LedgerTotals
}

type ReservationQuote = { readonly amount: bigint } | { readonly refused: Refusal }

/** The worst-case reservation for one response, before any cap admission. */
function quoteReservation(input: {
  readonly model: string
  readonly maxOutputTokens: number
  readonly price: TierPrice
  readonly contextTokens?: number | undefined
  readonly reserveUsd?: UsdAmount | undefined
  readonly outputCap: number
}): ReservationQuote {
  const { maxOutputTokens: m, price } = input
  // A configured-provider id names no static floor (the record governs its
  // shape); every other model keeps the readable minimum.
  if (
    !Number.isSafeInteger(m) ||
    m < (input.model.includes('/') ? 1 : EXEC_MIN_OUTPUT_TOKENS) ||
    m > input.outputCap
  )
    return { refused: 'request_shape' }
  try {
    if (
      input.reserveUsd === undefined &&
      Usd.from(price.cachedInput).compare(Usd.from(price.input)) > 0
    )
      return { refused: 'unpriced' }
    return {
      amount:
        input.reserveUsd === undefined
          ? charge(price, MODEL_API_CONTEXT_WINDOW - m, m)
          : units(Usd.from(input.reserveUsd).toAmount()),
    }
  } catch {
    return { refused: 'unpriced' }
  }
}

function freezeResponseTicket(
  request: {
    readonly model: string
    readonly maxOutputTokens: number
    readonly price: TierPrice
    readonly contextTokens?: number | undefined
    readonly reserveUsd?: UsdAmount | undefined
    readonly inputBound?: ResponseInputBound | undefined
    readonly countFailure?: CountFailureDetail | undefined
  },
  amount: bigint,
  n: number,
): ResponseTicket {
  return Object.freeze({
    ...request,
    price: Object.freeze({
      ...request.price,
      ...(request.price.longContextTier !== undefined && {
        longContextTier: Object.freeze({ ...request.price.longContextTier }),
      }),
    }),
    kind: 'responses',
    n,
    reserveUsd: usd(amount),
  })
}

/**
Quote the start reservation without spending, consuming this run's request
count, or admitting it against the run cap: a valid low budget stays
quotable so the caller reports its own minimum, never an unpriced model.
*/
export function previewResponseReservation(
  ledger: RunLedger,
  model: string,
  price: TierPrice,
): ResponseTicket {
  const quoted = quoteReservation({
    model,
    maxOutputTokens: ledger.outputCap,
    price,
    outputCap: ledger.outputCap,
  })
  if ('refused' in quoted) throw new Error(UI_TEXT.execModelUnpriced)
  return freezeResponseTicket({ model, maxOutputTokens: ledger.outputCap, price }, quoted.amount, 1)
}
const ZERO = 0n
const ONE = 1n
const UNIT = BigInt(EXEC_USD_UNITS)
const counter = z.number().check(z.int(), z.gte(0), z.lte(Number.MAX_SAFE_INTEGER))
const usageSchema = z.object({
  input_tokens: counter,
  output_tokens: counter,
  total_tokens: z.optional(counter),
  input_tokens_details: z.optional(z.nullable(z.object({ cached_tokens: z.optional(counter) }))),
  output_tokens_details: z.optional(
    z.nullable(z.object({ reasoning_tokens: z.optional(counter) })),
  ),
})

function units(amount: UsdAmount): bigint {
  // A person's amount is honored as given: exact BigInt micro-USD with no
  // upper bound (only the provider's own tariff bounds a run). Negative input
  // is invalid, never a cap.
  const value = Usd.from(amount).units(EXEC_USD_DECIMALS)
  // Amounts ride as exact micro-USD BigInt; only a negative amount or one
  // past integer-precise range refuses (never a spending ceiling of ours).
  if (value < ZERO || value > BigInt(Number.MAX_SAFE_INTEGER))
    throw new UserRefusalError(UI_TEXT.execNumberInvalid, 'accounting_invalid')
  return value
}
function usd(value: bigint): UsdAmount {
  return Usd.fromUnits(value, EXEC_USD_DECIMALS).toAmount()
}
function ceiling(value: bigint): bigint {
  return (value + UNIT - ONE) / UNIT
}
function charge(price: TierPrice, input: number, output: number, cached = 0): bigint {
  const effective =
    price.longContextTier !== undefined && input >= price.longContextTier.fromTokens
      ? price.longContextTier
      : price
  if (effective !== price && Usd.from(effective.cachedInput).compare(Usd.from(effective.input)) > 0)
    throw new RangeError('long-context cachedInput exceeds input')
  return ceiling(
    BigInt(input - cached) * units(effective.input) +
      BigInt(cached) * units(effective.cachedInput) +
      BigInt(output) * units(effective.output),
  )
}

export function createRunLedger(input: {
  capUsd: UsdAmount
  /** No request cap when the person set none. */
  maxRequests: number | undefined
  outputCap?: () => number
  readonly concurrent?: boolean
}): RunLedger {
  const outputCap = input.outputCap ?? (() => resolveExecOutputCap())
  const cap = units(input.capUsd)
  if (
    cap <= ZERO ||
    (input.maxRequests !== undefined &&
      (!Number.isSafeInteger(input.maxRequests) || input.maxRequests < 1))
  )
    throw new UserRefusalError(UI_TEXT.execNumberInvalid, 'accounting_invalid')
  let requests = 0
  let settled = ZERO
  let uncertain = ZERO
  const active = new Map<ResponseTicket | ImageTicket | TranscriptionTicket, bigint>()
  let reserve = ZERO
  let workerCap = cap
  let workerReserve = ZERO
  let workerSettled = ZERO
  let workerUncertain = ZERO
  let isClosed = false
  let isBreach = false
  let refusal: Refusal | null = null
  let lastResponse: LastResponse | null = null
  const tokens: TokenTotals = {
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    reasoningTokens: 0,
  }
  let imageAttempts = 0
  let imagesReturned = 0
  let imagesRefunded = 0
  let imagesUncertain = 0
  let transcriptionAttempts = 0
  let transcriptionsReturned = 0
  let transcriptionsRefunded = 0
  let transcriptionsUncertain = 0
  let transcribedSeconds = 0
  let paidSettled = ZERO
  let paidUncertain = ZERO
  const refuse = (reason: Refusal) => {
    refusal = reason
    return { refused: reason }
  }
  const admit = (amount: bigint, isWorker = false): { refused: Refusal } | undefined => {
    if (isClosed) return refuse('closed')
    if (active.size > 0 && input.concurrent !== true)
      throw new UserRefusalError(UI_TEXT.execRequestShape, 'request_shape')
    // No cap when the person set none: `requests >= undefined` is never true.
    if (input.maxRequests !== undefined && requests >= input.maxRequests) return refuse('requests')
    if (settled + uncertain + reserve + amount > cap) return refuse('budget')
    if (isWorker && workerSettled + workerUncertain + workerReserve + amount > workerCap)
      return refuse('budget')
    reserve += amount
    if (isWorker) workerReserve += amount
    requests += 1
    return undefined
  }
  const take = (ticket: ResponseTicket | ImageTicket | TranscriptionTicket): bigint => {
    const amount = active.get(ticket)
    if (amount === undefined) throw new UserRefusalError(UI_TEXT.execRequestShape, 'request_shape')
    active.delete(ticket)
    reserve -= amount
    if (ticket.kind === 'responses' && ticket.recordsLastResponse === false) workerReserve -= amount
    return amount
  }
  const finish = (
    amount: bigint,
    priced: bigint | undefined,
    latch?: SettlementResult['latch'],
    isWorker = false,
  ): SettlementResult => {
    if (latch !== undefined) {
      isClosed = true
      isBreach ||= latch === 'breach'
    }
    if (priced === undefined) uncertain += amount
    else settled += priced
    if (isWorker) {
      if (priced === undefined) workerUncertain += amount
      else workerSettled += priced
    }
    return {
      outcome: priced === undefined ? 'full-reservation' : 'priced',
      chargedUsd: usd(priced ?? amount),
      ...(latch !== undefined && { latch }),
    }
  }
  return {
    get outputCap() {
      return outputCap()
    },
    admitResponse(request) {
      const quoted = quoteReservation({ ...request, outputCap: outputCap() })
      if ('refused' in quoted) return refuse(quoted.refused)
      const rejected = admit(quoted.amount, request.recordsLastResponse === false)
      if (rejected !== undefined) return rejected
      const ticket = freezeResponseTicket(request, quoted.amount, requests)
      active.set(ticket, quoted.amount)
      if (request.recordsLastResponse !== false) lastResponse = null
      return ticket
    },
    admitImage(endpoint) {
      const amount = units(Usd.from(PAID_PRICES_USD.imageGeneration).toAmount())
      const rejected = admit(amount)
      if (rejected !== undefined) return rejected
      imageAttempts += 1
      const ticket = Object.freeze({
        kind: 'image' as const,
        endpoint,
        n: requests,
        units: 1 as const,
        reserveUsd: usd(amount),
      })
      active.set(ticket, amount)
      return ticket
    },
    admitTranscription(costUsd) {
      let amount: bigint
      try {
        amount = units(costUsd)
      } catch (error: unknown) {
        // NARROW: an amount the exact arithmetic cannot hold is unpriced;
        // anything else is not this conversion's failure.
        if (!(error instanceof UserRefusalError)) throw error
        return refuse('unpriced')
      }
      if (amount < ZERO) return refuse('unpriced')
      const rejected = admit(amount)
      if (rejected !== undefined) return rejected
      transcriptionAttempts += 1
      const ticket = Object.freeze({
        kind: 'transcription' as const,
        n: requests,
        reserveUsd: usd(amount),
      })
      active.set(ticket, amount)
      return ticket
    },
    hasActiveTranscription() {
      for (const ticket of active.keys()) if (ticket.kind === 'transcription') return true
      return false
    },
    reject(reason) {
      refuse(reason)
    },
    releaseResponse(ticket) {
      take(ticket)
      requests -= 1
    },
    settleResponse(ticket, outcome, pricing, observe) {
      const amount = take(ticket)
      const terminal = outcome.kind === 'http' ? null : outcome.terminal
      const sample = outcome.kind === 'http' ? undefined : outcome.usage
      const parsed = usageSchema.safeParse(sample)
      let validity: LastResponse['usage'] = sample == null ? 'missing' : 'invalid'
      let priced: bigint | undefined
      let latch: SettlementResult['latch']
      if (parsed.success) {
        const u = parsed.data
        const cached = u.input_tokens_details?.cached_tokens ?? 0
        const reasoning = u.output_tokens_details?.reasoning_tokens ?? 0
        const isConsistent =
          cached <= u.input_tokens &&
          reasoning <= u.output_tokens &&
          (u.total_tokens === undefined ||
            BigInt(u.total_tokens) === BigInt(u.input_tokens) + BigInt(u.output_tokens))
        if (isConsistent) {
          validity = 'valid'
          let cost =
            pricing === undefined
              ? charge(ticket.price, u.input_tokens, u.output_tokens, cached)
              : undefined
          if (pricing?.costUsd !== undefined) cost = units(pricing.costUsd)
          const contextTokens = ticket.contextTokens ?? MODEL_API_CONTEXT_WINDOW
          if (
            // A context no larger than the output limit leaves no input room
            // under context-minus-output; hold such a model to its context.
            u.input_tokens >
              (contextTokens > ticket.maxOutputTokens
                ? contextTokens - ticket.maxOutputTokens
                : contextTokens) ||
            u.output_tokens > ticket.maxOutputTokens ||
            (cost !== undefined && cost > amount)
          ) {
            latch = 'breach'
            if (cost !== undefined) priced = cost
          } else if (
            terminal !== null &&
            terminal !== 'in_progress' &&
            terminal !== 'queued' &&
            (outcome.kind !== 'eof' || !outcome.parseInvalid)
          )
            priced = cost
        }
      }
      if (outcome.kind === 'http' && NON_BILLABLE_HTTP_REJECTIONS.has(outcome.status))
        priced = pricing?.costUsd === undefined ? ZERO : units(pricing.costUsd)
      if (outcome.kind === 'eof' && outcome.parseInvalid) validity = 'invalid'
      if (validity === 'invalid' && latch === undefined) latch = 'accounting_invalid'
      if (validity === 'valid' && latch === undefined) {
        const u = parsed.success ? parsed.data : undefined
        if (u !== undefined) {
          tokens.inputTokens += u.input_tokens
          tokens.outputTokens += u.output_tokens
          tokens.cachedTokens += u.input_tokens_details?.cached_tokens ?? 0
          tokens.reasoningTokens += u.output_tokens_details?.reasoning_tokens ?? 0
        }
      }
      const result = finish(amount, priced, latch, ticket.recordsLastResponse === false)
      const responseOutcome: LastResponse = {
        n: ticket.n,
        terminal,
        incompleteReason: outcome.kind === 'http' ? null : outcome.incompleteReason,
        endedWithoutTerminal: outcome.kind === 'eof' && terminal === null,
        httpStatus: outcome.kind === 'http' ? outcome.status : null,
        transportError: outcome.kind === 'transport' ? outcome.why : null,
        usage: validity,
        settlement: result.outcome,
      }
      if (ticket.recordsLastResponse !== false) lastResponse = responseOutcome
      observe?.(responseOutcome)
      return result
    },
    settleImage(ticket, outcome) {
      const amount = take(ticket)
      let priced: bigint | undefined
      let latch: SettlementResult['latch']
      if (
        outcome.kind === 'returned' &&
        Number.isSafeInteger(outcome.count) &&
        typeof outcome.count === 'number' &&
        outcome.count >= 0
      ) {
        if (outcome.count > ticket.units) latch = 'breach'
        imagesReturned += outcome.count
        imagesRefunded += Math.max(0, ticket.units - outcome.count)
        priced = amount * BigInt(outcome.count)
      }
      if (outcome.kind === 'http' && NON_BILLABLE_HTTP_REJECTIONS.has(outcome.status)) {
        priced = ZERO
        imagesRefunded += ticket.units
      }
      if (priced === undefined) {
        imagesUncertain += ticket.units
        paidUncertain += amount
      } else paidSettled += priced
      return finish(amount, priced, latch)
    },
    settleTranscription(ticket, outcome) {
      const amount = take(ticket)
      let priced: bigint | undefined
      let latch: SettlementResult['latch']
      if (outcome.kind === 'returned') {
        // The receipt's billed seconds at the voice tariff, computed by
        // the preparation (`batchCost`); a bill past the reservation
        // is a breach, as a response past its reserve is. The seconds
        // tally reads back off that same tariff arithmetic.
        priced = units(outcome.costUsd)
        if (priced > amount) latch = 'breach'
        transcriptionsReturned += 1
        transcribedSeconds += Number(
          (priced * BigInt(SECONDS_PER_HOUR)) /
            units(Usd.from(PAID_PRICES_USD.voicePerHour).toAmount()),
        )
      } else if (outcome.kind === 'refunded') {
        priced = ZERO
        transcriptionsRefunded += 1
      }
      if (priced === undefined) {
        transcriptionsUncertain += 1
        paidUncertain += amount
      } else paidSettled += priced
      return finish(amount, priced, latch)
    },
    close() {
      isClosed = true
    },
    releaseUnsent(ticket) {
      take(ticket)
    },
    lowerWorkerCap(capUsd) {
      const lowered = units(capUsd)
      if (lowered > workerCap) throw new Error(UI_TEXT.execNumberInvalid)
      workerCap = lowered
    },
    get lastResponse() {
      return lastResponse === null ? null : { ...lastResponse }
    },
    totals() {
      return {
        capUsd: usd(cap),
        settledUsd: usd(settled),
        uncertainUsd: usd(uncertain),
        reservedUsd: usd(reserve),
        remainingUsd: usd(
          cap > settled + uncertain + reserve ? cap - settled - uncertain - reserve : ZERO,
        ),
        requests,
        tokens: { ...tokens },
        paid: {
          imageAttempts,
          imagesReturned,
          imagesRefunded,
          imagesUncertain,
          transcriptionAttempts,
          transcriptionsReturned,
          transcriptionsRefunded,
          transcriptionsUncertain,
          transcribedSeconds,
          settledUsd: usd(paidSettled),
          uncertainUsd: usd(paidUncertain),
        },
        breach: isBreach,
        refusal,
        lastResponse: lastResponse === null ? null : { ...lastResponse },
      }
    },
  }
}
