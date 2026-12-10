import {
  MAKER_DIGEST_RADIX,
  MAKER_REVIEW_BATCH_MS,
  MAKER_REVIEW_ELF_ENTRY_OFFSET,
  MAKER_REVIEW_ELF_HEADER_BYTES,
  MAKER_REVIEW_ELF_CLASS_OFFSET,
  MAKER_REVIEW_ELF_ENDIAN_OFFSET,
  MAKER_REVIEW_BYTE_MAX,
  MAKER_REVIEW_SUMMARY_LINE_CHARS,
  MAKER_REVIEW_YIELD_BYTES,
} from '../../shared/constants'
import type { ApprovalRequest, MakerMachineSummary } from '../../shared/makerProtocol'

const HEATERS: Readonly<Record<string, 'extruder' | 'bed' | 'chamber'>> = {
  M104: 'extruder',
  M109: 'extruder',
  M140: 'bed',
  M190: 'bed',
  M141: 'chamber',
  M191: 'chamber',
}
const PARAMETER_PATTERNS = {
  S: /S\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))/,
  R: /R\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))/,
  F: /F\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+))/,
} as const
const COMMENTS_PATTERN = /\([^)]*\)|;.*$/g
const HEADER_PATTERN = /^\s*(?:N\d+\s*)?([GMT]\d+|\$[^\s]*|[A-Z_][A-Z_0-9]*)/
const LEADING_ZERO_CODE = /^([GMT])0+(\d+)$/
const CHECKSUM_TAIL = /\*\d+\s*$/
const LITERAL_WORDS = /^(?:\s*[A-Z]\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+))*\s*$/
const SR_PARAMETER = /[SR]/g
const MOTION_HEADS: ReadonlySet<string> = new Set(['G0', 'G1', 'G2', 'G3'])
// Command-wide acknowledgement avoids firmware boolean/parameter spelling gaps.
const SAFETY_HEADS: ReadonlySet<string> = new Set([
  'M42',
  'M80',
  'M81',
  'M121',
  'M143',
  'M211',
  'M302',
  'M564',
  'M570',
  'SET_GCODE_OFFSET',
  'SET_STEPPER_CARRIAGES',
  'SET_KINEMATIC_POSITION',
  'FORCE_MOVE',
  'SET_VELOCITY_LIMIT',
  'SET_PIN',
  'SHUTDOWN_MACHINE',
])
const SAFETY_SETTING = /\$(?:20|21)\s*=\s*0\b/
const SAFETY_KEYWORD = /THERMAL_RUNAWAY|THERMAL_PROTECTION|VERIFY_HEATER/
// These firmware equivalents lack a portable heater-to-limit mapping; disclose the risk.
const UNMAPPED_TEMP_HEADS: ReadonlySet<string> = new Set([
  'G10',
  'M568',
  'SET_HEATER_TEMPERATURE',
  'TEMPERATURE_WAIT',
])
// A serial request has no analyser. An unrecognised command/macro can set
// heaters or move a machine, so absence of host analysis cannot imply safety.
const UNDERSTOOD_HEADS: ReadonlySet<string> = new Set([
  'G0',
  'G1',
  'G2',
  'G3',
  'G4',
  'G20',
  'G21',
  'G90',
  'G91',
  'M82',
  'M83',
  'M104',
  'M105',
  'M106',
  'M107',
  'M109',
  'M114',
  'M115',
  'M119',
  'M140',
  'M141',
  'M190',
  'M191',
  'M400',
  'M503',
  'STATUS',
  'HELP',
  'GET_POSITION',
  'QUERY_ENDSTOPS',
  '$$',
  '$#',
  '$G',
  '$I',
  '$N',
])
const MULTI_COMMAND = /[GM]\d+[\s\S]*?[GM]\d+/
const TIME_ESTIMATE = /^\s*;\s*TIME:\s*(\d+(?:\.\d+)?)\s*$/i

function parameter(command: string, letter: keyof typeof PARAMETER_PATTERNS): number | undefined {
  const value = PARAMETER_PATTERNS[letter].exec(command)?.[1]
  return value === undefined ? undefined : Number(value)
}

export interface PayloadHighlight {
  readonly line: number
  readonly reason: 'temperature' | 'travel' | 'safety' | 'unknown'
  readonly detail: string
}
export interface PayloadSummary {
  readonly temperatures: Readonly<Partial<Record<'extruder' | 'bed' | 'chamber', number>>>
  readonly temperatureSettings: Readonly<Record<'extruder' | 'bed' | 'chamber', readonly number[]>>
  readonly fan: number | undefined
  readonly feed: number | undefined
  readonly seconds: number | undefined
  readonly entryPoint: string | undefined
  readonly bounds: Extract<ApprovalRequest, { kind: 'machine' }>['analysis']['bounds']
  readonly highlights: readonly PayloadHighlight[]
  readonly dangers: readonly PayloadHighlight['reason'][]
}

/** Supplement the host's authoritative analysis; never classify or admit a hardware action. */
export async function summarizePayload(
  bytes: Uint8Array,
  request: ApprovalRequest | undefined,
  limits: MakerMachineSummary['limits'] | undefined,
  signal: AbortSignal,
): Promise<PayloadSummary> {
  signal.throwIfAborted()
  const text = new TextDecoder().decode(bytes)
  const temperatures: Partial<Record<'extruder' | 'bed' | 'chamber', number>> = {}
  const temperatureSettings = {
    extruder: new Set<number>(),
    bed: new Set<number>(),
    chamber: new Set<number>(),
  }
  const highlights: PayloadHighlight[] = []
  const dangers = new Set<PayloadHighlight['reason']>()
  const analysis = request?.kind === 'machine' ? request.analysis : undefined
  const unknownSet =
    analysis !== undefined && analysis.unknown.length > 0 ? new Set(analysis.unknown) : undefined
  const refusedSet =
    analysis !== undefined && analysis.refused.length > 0 ? new Set(analysis.refused) : undefined
  let fan: number | undefined
  let feed = analysis?.maxFeedMmMin
  let seconds: number | undefined
  let start = 0
  let line = 1
  const endings = /\r\n?|\n/g
  let started = performance.now()
  let processed = 0
  const bounds = analysis?.bounds
  const isTravelUnsafe =
    bounds !== undefined &&
    (limits?.travel === undefined ||
      (['x', 'y', 'z'] as const).some(
        (axis) =>
          bounds.min[axis] < (limits.travel?.min[axis] ?? 0) ||
          bounds.max[axis] > (limits.travel?.max[axis] ?? 0),
      ))
  const highlight = (reason: PayloadHighlight['reason'], lineNumber: number, detail: string) => {
    highlights.push({ line: lineNumber, reason, detail })
    dangers.add(reason)
  }
  while (start < text.length) {
    const ending = endings.exec(text)
    const end = ending?.index ?? text.length
    const step = end - start + (ending?.[0].length ?? 0)
    const raw = text.slice(start, end)
    const clipped =
      raw.length > MAKER_REVIEW_SUMMARY_LINE_CHARS
        ? raw.slice(0, MAKER_REVIEW_SUMMARY_LINE_CHARS)
        : raw
    const withoutComments =
      clipped.includes('(') || clipped.includes(';')
        ? clipped.replaceAll(COMMENTS_PATTERN, '')
        : clipped
    const command = withoutComments.toUpperCase()
    const header = HEADER_PATTERN.exec(command)
    const rawHead = header?.[1] ?? ''
    const head =
      rawHead.length > 2 && rawHead[1] === '0'
        ? rawHead.replace(LEADING_ZERO_CODE, '$1$2')
        : rawHead
    const rawTail = command.slice(header?.[0].length ?? 0)
    const tail = rawTail.includes('*') ? rawTail.replace(CHECKSUM_TAIL, '') : rawTail
    // Only complete, finite numeric words are understood. Prefixes of expressions
    // and duplicate temperature words must never stand in for their actual value.
    const hasLiteralWords = tail === '' || LITERAL_WORDS.test(tail)
    const heater = HEATERS[head]
    if (heater !== undefined) {
      const temperature = parameter(command, 'S') ?? parameter(command, 'R')
      const isLiteralTemperature =
        hasLiteralWords &&
        (tail.match(SR_PARAMETER)?.length ?? 0) === 1 &&
        temperature !== undefined &&
        Number.isFinite(temperature)
      if (isLiteralTemperature) {
        temperatureSettings[heater].add(temperature)
        temperatures[heater] = Math.max(temperatures[heater] ?? 0, temperature)
        const maximum = heater === 'chamber' ? undefined : limits?.[heater]
        if (maximum === undefined || temperature > maximum) highlight('temperature', line, head)
      } else {
        highlight('temperature', line, head)
      }
    }
    if (head === 'M106') fan = Math.max(fan ?? 0, parameter(command, 'S') ?? MAKER_REVIEW_BYTE_MAX)
    if (head === 'M107' && fan === undefined) fan = 0
    if (MOTION_HEADS.has(head)) {
      const commandedFeed = parameter(command, 'F')
      if (commandedFeed !== undefined) feed = Math.max(feed ?? 0, commandedFeed)
      if (isTravelUnsafe || bounds === undefined) highlight('travel', line, head)
    }
    if (
      SAFETY_HEADS.has(head) ||
      (command.includes('$') && SAFETY_SETTING.test(command)) ||
      (command.includes('_') && SAFETY_KEYWORD.test(command))
    )
      highlight('safety', line, head)
    if (UNMAPPED_TEMP_HEADS.has(head)) highlight('temperature', line, head)
    const isUnderstoodHead = UNDERSTOOD_HEADS.has(head)
    const isUnderstood = hasLiteralWords && isUnderstoodHead
    if (
      (request !== undefined && !isUnderstood && command.trim() !== '') ||
      unknownSet?.has(head) ||
      unknownSet?.has(rawHead) ||
      refusedSet?.has(head) ||
      refusedSet?.has(rawHead) ||
      (!(rawTail === '' && isUnderstoodHead) && MULTI_COMMAND.test(command)) ||
      raw.length > MAKER_REVIEW_SUMMARY_LINE_CHARS
    )
      highlight('unknown', line, head)
    if (raw.includes(';')) {
      const estimate = TIME_ESTIMATE.exec(raw)?.[1]
      if (estimate !== undefined) seconds = Number(estimate)
    }
    start += step
    line += 1
    processed += step
    if (processed < MAKER_REVIEW_YIELD_BYTES) {
      continue
    }

    processed = 0
    signal.throwIfAborted()
    if (performance.now() - started < MAKER_REVIEW_BATCH_MS) {
      continue
    }

    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    signal.throwIfAborted()
    started = performance.now()
  }
  signal.throwIfAborted()
  let entryPoint: string | undefined
  if (bytes.length >= MAKER_REVIEW_ELF_HEADER_BYTES && text.startsWith('\u{7F}ELF')) {
    // Read the ELF entry only when its class and endianness are explicit.
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    if (
      bytes[MAKER_REVIEW_ELF_CLASS_OFFSET] === 1 &&
      [1, 2].includes(bytes[MAKER_REVIEW_ELF_ENDIAN_OFFSET] ?? 0)
    )
      entryPoint = `0x${view.getUint32(MAKER_REVIEW_ELF_ENTRY_OFFSET, bytes[MAKER_REVIEW_ELF_ENDIAN_OFFSET] === 1).toString(MAKER_DIGEST_RADIX)}`
  }
  return {
    temperatures,
    temperatureSettings: {
      extruder: [...temperatureSettings.extruder],
      bed: [...temperatureSettings.bed],
      chamber: [...temperatureSettings.chamber],
    },
    fan,
    feed,
    seconds,
    entryPoint,
    bounds,
    highlights,
    dangers: [...dangers],
  }
}
