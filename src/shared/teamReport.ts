// Worker report validation is deferred with the worker, not the Roles editor.
import * as z from 'zod/mini'
import { reviewFindingSchema } from './reviewFindings'
import { usdAmountSchema } from './usdSchema'

// A worker's report status (D75). `unstructured` is assigned by the parser
// to a last message with no valid block, never sent by a worker.
export const teamReportStatuses = [
  'done',
  'partial',
  'blocked',
  'failed',
  'capped',
  'unstructured',
] as const
export const teamReportStatusSchema = /* @__PURE__ */ z.enum(teamReportStatuses)
export type TeamReportStatus = z.infer<typeof teamReportStatusSchema>

/** Machine-read merge verdict for `verdict` reports and Code Review re-review (D266). */
export const teamReportVerdicts = ['mergeable', 'not mergeable'] as const
export const teamReportVerdictSchema = /* @__PURE__ */ z.enum(teamReportVerdicts)
export type TeamReportVerdict = z.infer<typeof teamReportVerdictSchema>

const teamShareConflictSchema = /* @__PURE__ */ z.strictObject({
  file: z.string().check(z.minLength(1)),
  keptBothSides: z.boolean(),
  note: z.string().check(z.minLength(1)),
})

/** Payload for the `share` report shape (`merge-share`, D266). */
const teamShareReportSchema = /* @__PURE__ */ z.strictObject({
  shareId: z.string().check(z.minLength(1)),
  candidates: z.array(z.string().check(z.minLength(1))).check(z.minLength(1)),
  baseCommit: z.string().check(z.regex(/^[a-f\d]{7,64}$/iu)),
  resultCommit: z.optional(z.string().check(z.regex(/^[a-f\d]{7,64}$/iu))),
  regeneratedFiles: z.optional(z.array(z.string().check(z.minLength(1)))),
  conflictResolutions: z.optional(z.array(teamShareConflictSchema)),
  excludedAncestryChecked: z.boolean(),
})

const teamAddressedFindingSchema = /* @__PURE__ */ z.strictObject({
  findingId: z.string().check(z.minLength(1)),
  disposition: z.enum(['fixed', 'disputed', 'residual']),
  evidence: z.string().check(z.minLength(1)),
})

const teamExecutedCheckSchema = /* @__PURE__ */ z.strictObject({
  command: z.string().check(z.minLength(1)),
  passed: z.boolean(),
})

/** Payload for the `fix` report shape (`fix-round`, D266). */
const teamFixReportSchema = /* @__PURE__ */ z.strictObject({
  round: z.int().check(z.gte(1)),
  addressedFindings: z.array(teamAddressedFindingSchema).check(z.minLength(1)),
  fixRange: z.optional(z.string().check(z.minLength(1))),
  checksRun: z.array(teamExecutedCheckSchema),
})

/** Shared pre-run fields for `real-use` reports and Lane V ledger admission (D266). */
export const teamRealUsePlanFields = {
  packedArtifact: z.string().check(z.minLength(1)),
  workspaceClean: z.boolean(),
  modelId: z.string().check(z.minLength(1)),
  tier: z.string().check(z.minLength(1)),
  statedCallCap: z.int().check(z.gte(1)),
  statedUsdCap: usdAmountSchema,
} as const

/** Payload for the `real-use` report shape (`real-use`, D266). */
const teamRealUseReportSchema = /* @__PURE__ */ z.strictObject({
  ...teamRealUsePlanFields,
  actualCalls: z.int().check(z.gte(0)),
  actualUsd: usdAmountSchema,
  observed: z.array(z.string().check(z.minLength(1))).check(z.minLength(1)),
})

/** Payload for the `triage` report shape (`suite-triage`, D266). Never skips tests or widens timeouts. */
const teamTriageReportSchema = /* @__PURE__ */ z.strictObject({
  failingTests: z.array(z.string().check(z.minLength(1))).check(z.minLength(1)),
  rootCause: z.string().check(z.minLength(1)),
  fixApplied: z.optional(z.string().check(z.minLength(1))),
  reproductionCommand: z.string().check(z.minLength(1)),
  skippedAnyTest: z.literal(false),
  widenedAnyTimeout: z.literal(false),
})

/** Optional D266 shape payload fields shared by teamReportSchema and worker report parsing. */
export const teamReportExtensionFields = {
  verdict: z.optional(teamReportVerdictSchema),
  blockingFindings: z.optional(z.array(reviewFindingSchema)),
  verifiedTrees: z.optional(z.array(z.string().check(z.minLength(1)))),
  share: z.optional(teamShareReportSchema),
  fix: z.optional(teamFixReportSchema),
  realUse: z.optional(teamRealUseReportSchema),
  triage: z.optional(teamTriageReportSchema),
} as const

/** A report in its fenced block, parsed with zod as M70's `muse-review` is. */
export const teamReportSchema = /* @__PURE__ */ z.object({
  status: teamReportStatusSchema,
  summary: z.string().check(z.minLength(1)),
  files: z.optional(z.array(z.string())),
  checks: z.optional(z.array(z.string())),
  sources: z.optional(z.array(z.string())),
  questions: z.optional(z.array(z.string())),
  next: z.optional(z.string()),
  findings: z.optional(z.array(reviewFindingSchema)),
  ...teamReportExtensionFields,
})
export type TeamReport = z.infer<typeof teamReportSchema>
