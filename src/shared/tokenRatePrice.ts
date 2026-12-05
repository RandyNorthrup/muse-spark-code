import {
  UI_TEXT,
  MODEL_API_LONG_CONTEXT_PRICES_PER_MILLION,
  MODEL_API_PRICES_PER_MILLION,
  MODEL_API_PRICE_DECIMALS,
} from './constants'
import { fill, formatNumber } from './l10n/text'
import { formatUsd } from './l10n/exactUsd'
import type { MetaPaidTier } from './paidBoundary'

export interface MetaTokenRates {
  readonly input: (typeof MODEL_API_PRICES_PER_MILLION)[MetaPaidTier]['input']
  readonly cachedInput: (typeof MODEL_API_PRICES_PER_MILLION)[MetaPaidTier]['cachedInput']
  readonly output: (typeof MODEL_API_PRICES_PER_MILLION)[MetaPaidTier]['output']
}

export interface MetaLongContextRates extends MetaTokenRates {
  readonly fromTokens: number
}

export interface MetaTierPrice extends MetaTokenRates {
  readonly longContextTier?: MetaLongContextRates | undefined
}

/** Per-million rates for a Meta tier at a request's total input token count (cached included). */
export function metaTierRatesForInput(tier: MetaPaidTier, inputTokens: number): MetaTokenRates {
  const longContext = MODEL_API_LONG_CONTEXT_PRICES_PER_MILLION[tier]
  if (longContext !== undefined && inputTokens >= longContext.fromTokens) {
    return {
      input: longContext.input,
      cachedInput: longContext.cachedInput,
      output: longContext.output,
    }
  }
  return MODEL_API_PRICES_PER_MILLION[tier]
}

/** Highest per-million rates a Meta tier can charge when input length is not yet known. */
export function metaWorstCaseTierRates(tier: MetaPaidTier): MetaTokenRates {
  const longContext = MODEL_API_LONG_CONTEXT_PRICES_PER_MILLION[tier]
  if (longContext !== undefined) {
    return {
      input: longContext.input,
      cachedInput: longContext.cachedInput,
      output: longContext.output,
    }
  }
  return MODEL_API_PRICES_PER_MILLION[tier]
}

/** Full Meta tier tariff, attaching longContextTier only on tiered models so flat grant keys stay unchanged. */
export function metaTierPrice(tier: MetaPaidTier): MetaTierPrice {
  const base = MODEL_API_PRICES_PER_MILLION[tier]
  const longContext = MODEL_API_LONG_CONTEXT_PRICES_PER_MILLION[tier]
  return longContext === undefined ? base : { ...base, longContextTier: longContext }
}

export function tokenRatePrice(tier: MetaPaidTier): string {
  const rates = MODEL_API_PRICES_PER_MILLION[tier]
  const base = fill(UI_TEXT.paidScheduledPrice, {
    input: formatUsd(rates.input, MODEL_API_PRICE_DECIMALS),
    cached: formatUsd(rates.cachedInput, MODEL_API_PRICE_DECIMALS),
    output: formatUsd(rates.output, MODEL_API_PRICE_DECIMALS),
  })
  const longContext = MODEL_API_LONG_CONTEXT_PRICES_PER_MILLION[tier]
  return longContext === undefined
    ? base
    : `${base}. ${fill(UI_TEXT.paidProviderPriceTier, {
        threshold: formatNumber(longContext.fromTokens),
        input: formatUsd(longContext.input, MODEL_API_PRICE_DECIMALS),
        output: formatUsd(longContext.output, MODEL_API_PRICE_DECIMALS),
      })}`
}
