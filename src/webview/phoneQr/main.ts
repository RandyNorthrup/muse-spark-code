// M132 (D267): VS Code Tailscale Phone Companion QR webview script.
// Reuses `qrGeneratorEncoder` (already in the solid webview archive) so the
// Node host bundle carries zero `qrcode-generator` bytes.
import './phoneQr.css'
import { qrGeneratorEncoder } from '../models/sections/devices/qr/qrGeneratorEncoder'

const SVG_NS = 'http://www.w3.org/2000/svg'
const QUIET_ZONE = 4

interface VsCodeWebviewApi {
  postMessage(message: unknown): void
}

declare function acquireVsCodeApi(): VsCodeWebviewApi

function mountQr(): void {
  const container = document.querySelector<HTMLElement>('#phone-qr-mount')
  if (container === null) return
  const value = container.dataset['qrValue']
  if (value === undefined || value === '') return
  const label = container.dataset['qrLabel'] ?? ''
  const matrix = qrGeneratorEncoder(value)
  const total = matrix.size + QUIET_ZONE * 2
  const segments: string[] = []
  for (let row = 0; row < matrix.size; row += 1) {
    const line = matrix.modules[row]
    if (line === undefined) continue
    for (let col = 0; col < matrix.size; col += 1) {
      if (line[col] === true) {
        segments.push(`M${String(col + QUIET_ZONE)},${String(row + QUIET_ZONE)}h1v1h-1z`)
      }
    }
  }
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('class', 'qr-svg')
  svg.setAttribute('viewBox', `0 0 ${String(total)} ${String(total)}`)
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', label)
  svg.setAttribute('shape-rendering', 'crispEdges')

  const field = document.createElementNS(SVG_NS, 'rect')
  field.setAttribute('class', 'qr-field')
  field.setAttribute('width', String(total))
  field.setAttribute('height', String(total))
  svg.append(field)

  const path = document.createElementNS(SVG_NS, 'path')
  path.setAttribute('class', 'qr-module')
  path.setAttribute('d', segments.join(''))
  svg.append(path)

  container.replaceChildren(svg)
}

function wireActions(): void {
  const api = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : undefined
  if (api === undefined) return
  document.addEventListener('click', (event) => {
    const target = event.target
    const button = target instanceof Element ? target.closest('button[data-action]') : null
    if (!(button instanceof HTMLButtonElement)) return
    const action = button.dataset['action']
    if (
      action === 'copyLink' ||
      action === 'newLink' ||
      action === 'stop' ||
      action === 'restart'
    ) {
      api.postMessage({ type: action })
    }
  })
}

mountQr()
wireActions()
