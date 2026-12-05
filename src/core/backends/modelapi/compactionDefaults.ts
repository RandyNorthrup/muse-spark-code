// Provider-recommended compaction defaults (2026-12-05 owner rule; D121).
// No hardcoded product caps: every value here is a default grounded in a cited
// provider page or first-party reference harness, and any positive user
// override replaces it with no upper ceiling. Providers without a published
// recommendation fall back to the standing constants.
import * as z from 'zod/mini'
import {
  AUTO_COMPACTION_MIN_OCCUPANCY,
  AUTO_COMPACTION_NEAR_WINDOW,
  COMPACTION_TAIL_MAX_TOKENS,
  COMPACTION_TAIL_WINDOW_FRACTION,
} from '../../../shared/constants'
import rows from './compactionDefaults.json'

const positiveFraction = z.number().check(z.gt(0), z.lte(1))
const positiveInt = z.int().check(z.gt(0))

const compactionDefaultRowSchema = z.object({
  provider: z.string().check(z.minLength(1)),
  nearWindowTokens: z.optional(positiveInt),
  referenceWindowTokens: z.optional(positiveInt),
  nearWindowFraction: z.optional(positiveFraction),
  minOccupancyTokens: z.optional(positiveInt),
  minOccupancyFraction: z.optional(positiveFraction),
  preserveTailFraction: z.optional(positiveFraction),
  docUrl: z.url(),
  readOn: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/)),
  note: z.string().check(z.minLength(1)),
})

export type ProviderCompactionDefault = z.infer<typeof compactionDefaultRowSchema>

export const PROVIDER_COMPACTION_DEFAULTS: readonly ProviderCompactionDefault[] = Object.freeze(
  z.array(compactionDefaultRowSchema).parse(rows),
)

const byProvider = new Map<string, ProviderCompactionDefault>(
  PROVIDER_COMPACTION_DEFAULTS.map((row) => [row.provider, row]),
)

/** Optional person-configured overrides (0 or undefined = use provider default, no upper cap). */
export interface CompactionUserOverrides {
  readonly thresholdTokens?: number | undefined
  readonly tailTokens?: number | undefined
}

export interface ResolvedCompactionDefaults {
  readonly nearWindowTokens: number
  readonly minOccupancyTokens: number
  readonly preserveTailTokens: number
  readonly source: 'user' | 'provider' | 'fallback'
  readonly docUrl?: string | undefined
  readonly readOn?: string | undefined
}

function positiveOverride(value: number | undefined): number | undefined {
  return value !== undefined && Number.isSafeInteger(value) && value > 0 ? value : undefined
}

function defaultNearTokens(
  row: ProviderCompactionDefault | undefined,
  windowTokens: number,
): number {
  const fallback = Math.floor(windowTokens * AUTO_COMPACTION_NEAR_WINDOW)
  if (row === undefined) return fallback
  if (row.nearWindowTokens !== undefined) {
    return row.referenceWindowTokens !== undefined && windowTokens < row.referenceWindowTokens
      ? Math.floor(windowTokens * (row.nearWindowTokens / row.referenceWindowTokens))
      : Math.min(row.nearWindowTokens, fallback)
  }
  return row.nearWindowFraction === undefined
    ? fallback
    : Math.floor(windowTokens * row.nearWindowFraction)
}

function defaultMinTokens(
  row: ProviderCompactionDefault | undefined,
  windowTokens: number,
  nearWindowTokens: number,
): number {
  if (row?.minOccupancyTokens !== undefined) {
    return Math.min(row.minOccupancyTokens, nearWindowTokens)
  }
  const fraction = row?.minOccupancyFraction ?? AUTO_COMPACTION_MIN_OCCUPANCY
  return Math.min(Math.floor(windowTokens * fraction), nearWindowTokens)
}

function defaultTailTokens(
  row: ProviderCompactionDefault | undefined,
  windowTokens: number,
): number {
  return row?.preserveTailFraction === undefined
    ? Math.min(
        COMPACTION_TAIL_MAX_TOKENS,
        Math.floor(windowTokens * COMPACTION_TAIL_WINDOW_FRACTION),
      )
    : Math.floor(windowTokens * row.preserveTailFraction)
}

/**
Resolves the effective compaction trigger, minimum economics occupancy, and
preserved tail size for `provider` and `windowTokens`. A positive user override
always wins with no hardcoded cap.
*/
export function resolveCompactionDefaults(
  provider: string,
  windowTokens: number,
  overrides: CompactionUserOverrides = {},
): ResolvedCompactionDefaults {
  const row = byProvider.get(provider)
  const userThreshold = positiveOverride(overrides.thresholdTokens)
  const userTail = positiveOverride(overrides.tailTokens)
  const safeWindow = Number.isFinite(windowTokens) && windowTokens > 0 ? windowTokens : 0
  const nearWindowTokens = userThreshold ?? defaultNearTokens(row, safeWindow)
  const minOccupancyTokens = defaultMinTokens(row, safeWindow, nearWindowTokens)
  const preserveTailTokens = userTail ?? defaultTailTokens(row, safeWindow)
  const hasUser = userThreshold !== undefined || userTail !== undefined
  let source: ResolvedCompactionDefaults['source'] = 'provider'
  if (hasUser) {
    source = 'user'
  } else if (row === undefined) {
    source = 'fallback'
  }
  return {
    nearWindowTokens,
    minOccupancyTokens,
    preserveTailTokens,
    source,
    ...(row !== undefined && { docUrl: row.docUrl, readOn: row.readOn }),
  }
}
