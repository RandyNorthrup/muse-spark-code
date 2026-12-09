// M132 (D267): terminal UTF-8 half-block QR rendering for `panel --companion
// --tailscale`. Kept apart from `tailscale.ts` so VS Code's phone companion
// bundle never pulls `qrcode-generator` into Node (the webview panel already
// reuses `qrcode-generator` from the solid webview archive).
import qrcode from 'qrcode-generator'
import { fill, UI_TEXT } from '../../shared/l10n/text'

const QR_QUIET_MODULES = 2

function isQrOverflow(cause: unknown): boolean {
  let message: string | undefined
  if (typeof cause === 'string') {
    message = cause
  } else if (cause instanceof Error) {
    message = cause.message
  }
  return message?.includes('code length overflow') ?? false
}

/**
Renders `payload` as a compact UTF-8 half-block QR code (`▀`, `▄`, `█`, ` `) with a
2-module quiet zone so a 256-bit Tailscale launch URL fits comfortably in a terminal
without wrapping. Returns undefined only if the payload exceeds QR capacity.
*/
export function renderCompactQr(payload: string): string | undefined {
  let code: ReturnType<typeof qrcode>
  try {
    code = qrcode(0, 'M')
    code.addData(payload)
    code.make()
  } catch (error: unknown) {
    // NARROW: qrcode-generator throws a string on capacity overflow; any other error propagates.
    if (isQrOverflow(error)) return undefined
    throw error
  }
  const size = code.getModuleCount()
  const isDarkModule = (row: number, column: number): boolean =>
    row >= 0 && row < size && column >= 0 && column < size && code.isDark(row, column)
  const lines: string[] = []
  const start = -QR_QUIET_MODULES
  const end = size + QR_QUIET_MODULES
  for (let row = start; row < end; row += 2) {
    let line = ''
    for (let column = start; column < end; column += 1) {
      const isTopDark = isDarkModule(row, column)
      const isBottomDark = row + 1 < end && isDarkModule(row + 1, column)
      if (isTopDark && isBottomDark) line += '█'
      else if (isTopDark) line += '▀'
      else if (isBottomDark) line += '▄'
      else line += ' '
    }
    lines.push(line)
  }
  return lines.join('\n')
}

/** Terminal announcement for a Tailscale phone companion launch URL and its QR code. */
export function formatTailscaleAnnouncement(launchUrl: string, loopbackOrigin: string): string {
  const qr = renderCompactQr(launchUrl)
  const lines = [launchUrl]
  if (qr !== undefined) {
    lines.push('', UI_TEXT.hostService.tailscaleScanPrompt, '', qr)
  }
  lines.push('', fill(UI_TEXT.hostService.tailscaleLoopbackNote, { url: loopbackOrigin }))
  return `${lines.join('\n')}\n`
}
