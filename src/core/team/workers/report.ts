// A worker's report: one fenced `muse-team-report` block holding JSON,
// parsed with zod as M70's `muse-review` is (M96 lane W, PLAN.md D75 and
// acceptance 18). Every boundary rule applies: a missing or invalid block
// becomes `unstructured` with the summary clipped, never an empty success,
// and `blocked` carries the questions that need the user.

import * as z from 'zod/mini'
import {
  parseReviewFindings,
  reviewFindingSchema,
  type ReviewFinding,
} from '../../../shared/reviewFindings'
import {
  WORKER_UNSTRUCTURED_SUMMARY_MAX_CHARS,
  type TeamReportShape,
} from '../../../shared/constants'
import {
  teamReportExtensionFields,
  type TeamReportStatus,
  type TeamReportVerdict,
} from '../../../shared/teamReport'
import { Usd } from '../../../shared/usd'
import { WORKER_REPORT_FENCE, WORKER_REVIEW_FENCE } from './workerTypes'

/** The terminal states D75's report shape names. */
export const WORKER_REPORT_STATUSES = ['done', 'partial', 'blocked', 'failed', 'capped'] as const

const reportSchema = /* @__PURE__ */ z
  .object({
    status: z.enum(WORKER_REPORT_STATUSES),
    summary: z.string().check(z.refine(hasVisibleText)),
    files: z.optional(z.array(z.string())),
    checks: z.optional(z.array(z.string())),
    sources: z.optional(z.array(z.string())),
    questions: z.optional(z.array(z.string().check(z.refine(hasVisibleText)))),
    next: z.optional(z.string()),
    findings: z.optional(z.array(reviewFindingSchema)),
    ...teamReportExtensionFields,
    verifiedTrees: z.optional(z.array(z.string().check(z.refine(hasVisibleText)))),
  })
  .check(z.refine((report) => report.status !== 'blocked' || (report.questions?.length ?? 0) > 0))

/** A parsed `muse-team-report` block, exactly D75's shape. */
export type WorkerReport = z.infer<typeof reportSchema>

/**
What a worker handed back: its parsed report, or `unstructured` with the
clipped summary when its last message holds no valid block.
*/
export type WorkerReportOutcome =
  | { readonly ok: true; readonly report: WorkerReport }
  | {
      readonly ok: false
      readonly status: 'unstructured' | 'capped' | 'refused' | 'cancelled' | 'failed'
      readonly summary: string
      /** Preserve the backend's original stop, including future values (D36). */
      readonly stopReason?: string
    }

function hasVisibleText(text: string): boolean {
  return text.replaceAll(/[\s\p{Cf}]/gu, '').length > 0
}

const STOP_OUTCOMES: ReadonlyMap<string, 'capped' | 'refused' | 'cancelled'> =
  /* @__PURE__ */ new Map([
    ['max_turn_requests', 'capped'],
    ['max_tokens', 'capped'],
    ['refusal', 'refused'],
    ['cancelled', 'cancelled'],
  ])

/** D261: the worker's turn ended on the provider's `refusal` stop. */
export function isRefusedReport(outcome: WorkerReportOutcome): boolean {
  return !outcome.ok && outcome.status === 'refused'
}

/** Only a completed turn may substantiate a structured report. Unknown stops fail closed. */
export function reportForStop(
  text: string,
  stopReason: string,
  shape?: TeamReportShape,
): WorkerReportOutcome {
  if (stopReason === 'end_turn') {
    const extracted = extractTeamReport(text)
    return shape === undefined ? extracted : enforceReportShape(extracted, shape)
  }
  const status = STOP_OUTCOMES.get(stopReason) ?? 'failed'
  return { ok: false, status, stopReason, summary: clipReportSummary(text) }
}

/** The summary an `unstructured` outcome keeps. */
export function clipReportSummary(text: string): string {
  const trimmed = text.trim()
  const characters = Array.from(
    new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(trimmed),
    (entry) => entry.segment,
  )
  return characters.length > WORKER_UNSTRUCTURED_SUMMARY_MAX_CHARS
    ? `${characters.slice(0, WORKER_UNSTRUCTURED_SUMMARY_MAX_CHARS).join('')}…`
    : trimmed
}

const FENCE_OPEN = '```'

/**
The last fenced block with the tag, or undefined. The worker ends its last
message with the block, so an earlier block is a draft, not the report.
*/
export function lastFencedBlock(text: string, tag: string): string | undefined {
  const lines = text.split('\n')
  let current: string[] | undefined
  let found: string | undefined
  for (const line of lines) {
    if (current === undefined) {
      if (line.trim() === `${FENCE_OPEN}${tag}`) {
        current = []
      }
      continue
    }
    if (line.trim() === FENCE_OPEN) {
      found = current.join('\n')
      current = undefined
      continue
    }
    current.push(line)
  }
  return found
}

/** Parses report JSON (the `report` tool's argument, or a block's body). */
export function parseReportJson(json: string): WorkerReport | undefined {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    // Malformed report JSON is an explicit unstructured outcome.
    return undefined
  }
  const result = reportSchema.safeParse(parsed)
  return result.success ? result.data : undefined
}

/**
Parses the worker's last message. A block that is not JSON of the report's
shape is malformed, not a narrower report: the outcome is `unstructured`
with the message clipped.
*/
export function extractTeamReport(text: string): WorkerReportOutcome {
  const block = lastFencedBlock(text, WORKER_REPORT_FENCE)
  const report = block === undefined ? undefined : parseReportJson(block)
  return report === undefined
    ? { ok: false, status: 'unstructured', summary: clipReportSummary(text) }
    : { ok: true, report }
}

/**
A `code-review` task's findings in M70's `muse-review` shape (acceptance
18): the last `muse-review` block's findings, or undefined when the
message holds no valid one.
*/
export function extractReviewFindings(text: string): readonly ReviewFinding[] | undefined {
  const block = lastFencedBlock(text, WORKER_REVIEW_FENCE)
  return block === undefined ? undefined : parseReviewFindings(block)
}

const VERDICT_LINE = /^verdict\s*:\s*(mergeable|not mergeable)\s*$/iu

/**
Machine-read verdict line (D266): reads the last standalone
`Verdict: mergeable` or `Verdict: not mergeable` line from prose.
*/
export function parseVerdictLine(text: string): TeamReportVerdict | undefined {
  let verdict: TeamReportVerdict | undefined
  for (const rawLine of text.split(/\r?\n/u)) {
    const match = VERDICT_LINE.exec(rawLine.trim())
    if (match === null) continue
    const value = match[1]?.toLowerCase()
    if (value === 'mergeable' || value === 'not mergeable') verdict = value
  }
  return verdict
}

export type ReportShapeValidation =
  { readonly ok: true } | { readonly ok: false; readonly reason: string }

export type ReportShapeSubject = Pick<
  WorkerReport,
  'verdict' | 'blockingFindings' | 'share' | 'fix' | 'realUse' | 'triage'
> & {
  readonly status: TeamReportStatus
}

function validateVerdictShape(report: ReportShapeSubject): ReportShapeValidation {
  if (report.verdict === undefined) return { ok: false, reason: 'verdict-missing' }
  const blocking = report.blockingFindings ?? []
  if (report.verdict === 'mergeable' && blocking.length > 0) {
    return { ok: false, reason: 'mergeable-with-blocking-findings' }
  }
  if (report.verdict === 'not mergeable' && blocking.length === 0) {
    return { ok: false, reason: 'not-mergeable-without-blocking-findings' }
  }
  return { ok: true }
}

function validateShareShape(report: ReportShapeSubject): ReportShapeValidation {
  if (report.share === undefined) return { ok: false, reason: 'share-missing' }
  if (!report.share.excludedAncestryChecked) {
    return { ok: false, reason: 'excluded-ancestry-unchecked' }
  }
  if (report.share.conflictResolutions?.some((entry) => !entry.keptBothSides) === true) {
    return { ok: false, reason: 'conflict-dropped-side' }
  }
  return { ok: true }
}

function validateRealUseShape(report: ReportShapeSubject): ReportShapeValidation {
  if (report.realUse === undefined) return { ok: false, reason: 'real-use-missing' }
  if (!report.realUse.workspaceClean) return { ok: false, reason: 'real-use-workspace-not-clean' }
  if (report.realUse.actualCalls > report.realUse.statedCallCap) {
    return { ok: false, reason: 'real-use-call-cap-exceeded' }
  }
  if (Usd.from(report.realUse.actualUsd).compare(Usd.from(report.realUse.statedUsdCap)) > 0) {
    return { ok: false, reason: 'real-use-usd-cap-exceeded' }
  }
  return { ok: true }
}

/** Validates a parsed report against the role's declared report shape (D75, D266). */
export function validateReportForShape(
  shape: TeamReportShape,
  report: ReportShapeSubject,
): ReportShapeValidation {
  if (
    report.status === 'blocked' ||
    report.status === 'failed' ||
    report.status === 'capped' ||
    report.status === 'unstructured'
  ) {
    return { ok: true }
  }
  switch (shape) {
    case 'summary':
    case 'review':
    case 'qa': {
      return { ok: true }
    }
    case 'verdict': {
      return validateVerdictShape(report)
    }
    case 'share': {
      return validateShareShape(report)
    }
    case 'fix': {
      return report.fix === undefined ? { ok: false, reason: 'fix-missing' } : { ok: true }
    }
    case 'real-use': {
      return validateRealUseShape(report)
    }
    case 'triage': {
      return report.triage === undefined ? { ok: false, reason: 'triage-missing' } : { ok: true }
    }
  }
}

/**
Enforces the role's declared report shape on a worker report outcome (D75, D266).
A syntactically valid report that omits required shape fields or violates a shape
invariant fails completion with an explicit named reason.
*/
export function enforceReportShape(
  outcome: WorkerReportOutcome,
  shape: TeamReportShape,
): WorkerReportOutcome {
  if (!outcome.ok) return outcome
  const checked = validateReportForShape(shape, outcome.report)
  if (checked.ok) return outcome
  return {
    ok: false,
    status: 'failed',
    summary: `${checked.reason}: ${outcome.report.summary}`,
  }
}
