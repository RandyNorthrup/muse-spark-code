// M131 Lane V (PLAN.md D266): real-use run ledger.
// States expected model, known tier, call count and exact USD cap before a
// packed-product run in an empty workspace, refuses unknown model tiers, and
// counts actual calls and spend strictly from M102 usage journal records afterward.

import * as z from 'zod/mini'
import { modelApiPaidTier } from '../../../shared/paidBoundary'
import { teamRealUsePlanFields } from '../../../shared/teamReport'
import type { UsageRecord } from '../../../shared/usageJournal'
import { Usd, type UsdAmount } from '../../../shared/usd'

export const realUsePlanSchema = /* @__PURE__ */ z.strictObject({
  ...teamRealUsePlanFields,
  startedAt: z.int().check(z.gte(0)),
})
export type RealUsePlan = z.infer<typeof realUsePlanSchema>

/** Verified baseline captured before any real-use model request is dispatched. */
export interface RealUseAdmission {
  readonly plan: RealUsePlan
  readonly verifiedTier: string
  readonly baselineRecordIds: ReadonlySet<string>
}

export type RealUseAdmissionResult =
  | { readonly ok: true; readonly admission: RealUseAdmission }
  | { readonly ok: false; readonly reason: string }

/**
Resolves a model's known billing tier from the Model API priced whitelist or an
explicit caller-supplied verified tier map. Returns undefined when unknown.
*/
export function resolveKnownModelTier(
  modelId: string,
  knownTiers?: Readonly<Record<string, string>>,
): string | undefined {
  const fromMeta = modelApiPaidTier(modelId)
  if (fromMeta !== undefined) return fromMeta
  if (knownTiers === undefined) return undefined
  const entry = Object.entries(knownTiers).find(([id]) => id === modelId)
  return entry?.[1]
}

/**
Admits a `real-use` run before any model request fires (D266):
- refuses a dirty/non-empty workspace;
- refuses zero or invalid caps;
- refuses any model whose tier is unknown or mismatches the stated tier;
- captures the M102 journal baseline ids so post-run accounting counts only new calls.
*/
export function admitRealUseRun(
  rawPlan: RealUsePlan,
  baselineJournal: readonly UsageRecord[],
  knownTiers?: Readonly<Record<string, string>>,
): RealUseAdmissionResult {
  const parsed = realUsePlanSchema.safeParse(rawPlan)
  if (!parsed.success) return { ok: false, reason: 'invalid-real-use-plan' }
  const plan = parsed.data
  if (!plan.workspaceClean) return { ok: false, reason: 'workspace-not-clean' }
  if (Usd.from(plan.statedUsdCap).compare(Usd.from(0)) <= 0) {
    return { ok: false, reason: 'usd-cap-must-be-positive' }
  }
  const verifiedTier = resolveKnownModelTier(plan.modelId, knownTiers)
  if (verifiedTier === undefined) return { ok: false, reason: 'unknown-model-tier' }
  if (verifiedTier !== plan.tier) return { ok: false, reason: 'model-tier-mismatch' }
  return {
    ok: true,
    admission: {
      plan,
      verifiedTier,
      baselineRecordIds: new Set(baselineJournal.map((record) => record.id)),
    },
  }
}

/** Settled accounting for a completed `real-use` run, counted from M102 journal rows. */
export interface RealUseSettlement {
  readonly ok: boolean
  readonly modelId: string
  readonly tier: string
  readonly statedCallCap: number
  readonly statedUsdCap: UsdAmount
  readonly actualCalls: number
  readonly actualUsd: UsdAmount
  readonly callCapExceeded: boolean
  readonly usdCapExceeded: boolean
  readonly reportMismatch: boolean
  readonly recordIds: readonly string[]
}

/**
Reconciles a completed `real-use` run strictly against the M102 usage journal
records written after admission. Never trusts self-reported counts alone.
*/
export function settleRealUseRun(
  admission: RealUseAdmission,
  postRunJournal: readonly UsageRecord[],
  workerReportedCalls?: number,
): RealUseSettlement {
  const fresh = postRunJournal.filter(
    (record) =>
      !admission.baselineRecordIds.has(record.id) &&
      record.at >= admission.plan.startedAt &&
      record.model === admission.plan.modelId,
  )
  let totalUsd = Usd.from(0)
  for (const record of fresh) {
    const amount = record.cost.usd ?? record.cost.apiEquivalentUsd
    if (amount !== undefined) totalUsd = totalUsd.add(Usd.from(amount))
  }
  const actualCalls = fresh.length
  const isCallCapExceeded = actualCalls > admission.plan.statedCallCap
  const isUsdCapExceeded = totalUsd.compare(Usd.from(admission.plan.statedUsdCap)) > 0
  const hasReportMismatch = workerReportedCalls !== undefined && workerReportedCalls !== actualCalls
  return {
    ok: !isCallCapExceeded && !isUsdCapExceeded && !hasReportMismatch,
    modelId: admission.plan.modelId,
    tier: admission.verifiedTier,
    statedCallCap: admission.plan.statedCallCap,
    statedUsdCap: admission.plan.statedUsdCap,
    actualCalls,
    actualUsd: totalUsd.toAmount(),
    callCapExceeded: isCallCapExceeded,
    usdCapExceeded: isUsdCapExceeded,
    reportMismatch: hasReportMismatch,
    recordIds: fresh.map((record) => record.id),
  }
}
