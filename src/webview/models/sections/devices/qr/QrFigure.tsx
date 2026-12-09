// M100 phase 2 (lanes U, W): the lazy QR figure. Default export so the
// panel loads this chunk only when a QR is shown. Dark modules on a fixed
// light field with a four-module quiet zone in every theme, hc-dark
// included, plus an accessible name. The selectable text fallback beside it
// is complete on its own. With no injected encoder the approved built-in
// encoder renders the text; an encoder that throws or returns a non-matrix
// renders nothing.
import type { ReactNode } from 'react'
import { DEVICE_LIMITS, UI_TEXT } from '../../../../../shared/constants'
import { isQrModuleMatrix, type QrEncoder } from './encoder'
import { qrGeneratorEncoder } from './qrGeneratorEncoder'

const FIELD = 'var(--ms-qr-field)'
const MODULE = 'var(--ms-qr-module)'
const MODULE_PX = 4
// qrcode-generator throws strings (capacity overflow, bad mode), never
// Errors: a string throw is the library refusing the text, so the figure
// keeps its text-only fallback.
function isQrRefusal(error: unknown): boolean {
  return typeof error === 'string'
}

export default function QrFigure({
  text,
  encode,
}: {
  readonly text: string
  readonly encode: QrEncoder | undefined
}) {
  const encoder = encode ?? qrGeneratorEncoder
  let matrix
  try {
    matrix = encoder(text)
  } catch (error) {
    if (isQrRefusal(error)) return null
    if (error instanceof Error && error.message === 'qr-matrix-invalid') return null
    throw error
  }
  if (!isQrModuleMatrix(matrix)) return null
  const quiet = DEVICE_LIMITS.qrQuietZoneModules
  const cells = matrix.size + quiet * 2
  const rects: ReactNode[] = []
  const pushRun = (row: number, start: number, end: number) => {
    rects.push(
      <rect
        key={`${String(row)}-${String(start)}`}
        x={start + quiet}
        y={row + quiet}
        width={end - start}
        height={1}
      />,
    )
  }
  for (const [row, line] of matrix.modules.entries()) {
    let runStart = -1
    for (const [column, dark] of line.entries()) {
      if (dark && runStart === -1) {
        runStart = column
      } else if (!dark && runStart !== -1) {
        pushRun(row, runStart, column)
        runStart = -1
      }
    }
    if (runStart !== -1) pushRun(row, runStart, line.length)
  }
  const extent = String(cells)
  return (
    <svg
      role="img"
      aria-label={UI_TEXT.devices.qrCodeName}
      viewBox={`0 0 ${extent} ${extent}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ maxWidth: '100%', height: 'auto' }}
      fill={MODULE}
      width={cells * MODULE_PX}
      height={cells * MODULE_PX}
    >
      <rect x={0} y={0} width={cells} height={cells} fill={FIELD} />
      {rects}
    </svg>
  )
}
