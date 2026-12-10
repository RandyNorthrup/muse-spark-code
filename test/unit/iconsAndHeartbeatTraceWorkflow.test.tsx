// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as Icons from '../../src/webview/components/icons'
import { HeartbeatTrace } from '../../src/webview/components/HeartbeatTrace'

afterEach(() => {
  cleanup()
})

function makeCanvas2dRecorder() {
  const ops: string[] = []
  let lastStrokeStyle = ''
  const ctx = {
    clearRect: () => {
      ops.push('clearRect')
    },
    save: () => {
      ops.push('save')
    },
    restore: () => {
      ops.push('restore')
    },
    beginPath: () => {
      ops.push('beginPath')
    },
    moveTo: () => {
      ops.push('moveTo')
    },
    lineTo: () => {
      ops.push('lineTo')
    },
    stroke: () => {
      ops.push(`stroke:${lastStrokeStyle}`)
    },
    get strokeStyle() {
      return lastStrokeStyle
    },
    set strokeStyle(val: string) {
      lastStrokeStyle = val
    },
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
  }
  return { ctx, ops }
}

describe('icons and HeartbeatTrace real-code React workflows', () => {
  it('renders every inline SVG icon in decorative and titled modes plus ProductMark, StarIcon, and ExpandChevron', () => {
    const simpleIcons = [
      Icons.ProductMark,
      Icons.HandIcon,
      Icons.PlanIcon,
      Icons.BoltIcon,
      Icons.WarningIcon,
      Icons.UploadIcon,
      Icons.AddContextIcon,
      Icons.HistoryIcon,
      Icons.BoardIcon,
      Icons.ListsIcon,
      Icons.NewConversationIcon,
      Icons.PlusIcon,
      Icons.SlashIcon,
      Icons.CodeIcon,
      Icons.LockIcon,
      Icons.SendIcon,
      Icons.StopIcon,
      Icons.ImageIcon,
      Icons.MicIcon,
      Icons.CloseIcon,
      Icons.CheckIcon,
      Icons.FolderIcon,
      Icons.BookmarkIcon,
      Icons.FileIcon,
      Icons.RewindIcon,
      Icons.BackIcon,
      Icons.ForwardIcon,
      Icons.CopyIcon,
      Icons.ReplyIcon,
      Icons.MoreIcon,
    ]

    const { container } = render(
      <div>
        {simpleIcons.map((IconComponent, idx) => (
          <span key={`d-${String(idx)}`}>
            <IconComponent />
            <IconComponent title={`Icon ${String(idx)}`} />
          </span>
        ))}
        <Icons.StarIcon />
        <Icons.StarIcon filled title="Bookmarked" />
        <Icons.ExpandChevron isOpen={false} />
        <Icons.ExpandChevron isOpen />
      </div>,
    )

    const svgs = container.querySelectorAll('svg')
    expect(svgs.length).toBe(simpleIcons.length * 2 + 4)
    expect(container.querySelectorAll('svg[aria-hidden="true"]').length).toBe(
      simpleIcons.length + 3,
    )
    expect(container.querySelectorAll('svg[role="img"]').length).toBe(simpleIcons.length + 1)
    expect(container.querySelectorAll('title').length).toBe(simpleIcons.length + 1)
    expect(container.querySelector('.chevron-open')).not.toBeNull()
    expect(container.querySelector('.product-mark')).not.toBeNull()
  })

  it('animates HeartbeatTrace over real frames, switches to reduced-motion still draw, forced-colors, and pauses when hidden', () => {
    const recorder = makeCanvas2dRecorder()
    const origGetContext = HTMLCanvasElement.prototype.getContext
    const origMatchMedia = window.matchMedia
    const origRaf = window.requestAnimationFrame
    const origCaf = window.cancelAnimationFrame

    let isReducedMotion = false
    let isForcedColors = false
    const reducedListeners = new Set<() => void>()
    const forcedListeners = new Set<() => void>()
    const rafCallbacks: { readonly id: number; readonly cb: FrameRequestCallback }[] = []
    let nextRafId = 1

    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: () => recorder.ctx,
    })
    Object.defineProperties(window, {
      matchMedia: {
        configurable: true,
        value: (query: string) => {
          const isReduced = query.includes('reduced-motion')
          const listeners = isReduced ? reducedListeners : forcedListeners
          return {
            media: query,
            get matches() {
              return isReduced ? isReducedMotion : isForcedColors
            },
            addEventListener: (_type: string, cb: () => void) => {
              listeners.add(cb)
            },
            removeEventListener: (_type: string, cb: () => void) => {
              listeners.delete(cb)
            },
          }
        },
      },
      requestAnimationFrame: {
        configurable: true,
        value: (cb: FrameRequestCallback) => {
          const id = nextRafId++
          rafCallbacks.push({ id, cb })
          return id
        },
      },
      cancelAnimationFrame: {
        configurable: true,
        value: (id: number) => {
          const idx = rafCallbacks.findIndex((entry) => entry.id === id)
          if (idx !== -1) rafCallbacks.splice(idx, 1)
        },
      },
    })

    try {
      const { container, unmount } = render(<HeartbeatTrace />)
      const canvas = container.querySelector('canvas')
      expect(canvas).not.toBeNull()
      if (canvas !== null) {
        Object.defineProperties(canvas, {
          clientWidth: { configurable: true, value: 120 },
          clientHeight: { configurable: true, value: 24 },
        })
      }
      window.dispatchEvent(new Event('resize'))

      // Pump enough animation frames so beam ticks advance, draw segments, and wrap around.
      let now = 0
      for (let step = 0; step < 30; step += 1) {
        now += 60
        const current = rafCallbacks.splice(0)
        for (const entry of current) entry.cb(now)
      }
      expect(recorder.ops.some((op) => op.startsWith('stroke:'))).toBe(true)

      // Enable forced-colors and reduced-motion -> draws still wave in CanvasText with no RAF scheduled.
      recorder.ops.length = 0
      isForcedColors = true
      isReducedMotion = true
      for (const listener of reducedListeners) listener()
      expect(recorder.ops).toContain('stroke:CanvasText')
      expect(rafCallbacks).toHaveLength(0)

      // Visibility change hidden -> stops cleanly; visible -> restarts.
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
      isReducedMotion = false
      Object.defineProperty(document, 'hidden', { configurable: true, value: false })
      document.dispatchEvent(new Event('visibilitychange'))
      expect(rafCallbacks).toHaveLength(1)

      unmount()
      expect(rafCallbacks).toHaveLength(0)
    } finally {
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        configurable: true,
        value: origGetContext,
      })
      Object.defineProperties(window, {
        matchMedia: { configurable: true, value: origMatchMedia },
        requestAnimationFrame: { configurable: true, value: origRaf },
        cancelAnimationFrame: { configurable: true, value: origCaf },
      })
      Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    }
  })
})
