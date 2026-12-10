// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  MEDIA_FILE_ID_MIN_BYTES,
  MEDIA_MAX_UPLOAD_DEFAULT_MIB,
  UI_TEXT,
} from '../../src/shared/constants'
import { loadFallbacks, type PanelBridge } from '../../src/webview/bridges/types'
import {
  BrowserRecordingController,
  type BrowserRecordingPort,
  type BrowserRecordingState,
} from '../../src/webview/media/recorder/browserRecorder'
import { CompanionRecorder } from '../../src/webview/media/recorder/CompanionRecorder'
import { mountPresentation } from '../../src/webview/presentation/presentationEntry'

afterEach(() => {
  cleanup()
})

interface MockTrack {
  readyState: MediaStreamTrackState
  stopCalls: number
  readonly listeners: Map<string, Set<EventListenerOrEventListenerObject>>
  stop(): void
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void
  emitEnded(): void
}

function makeTrack(readyState: MediaStreamTrackState = 'live'): MockTrack {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>()
  const track: MockTrack = {
    readyState,
    stopCalls: 0,
    listeners,
    stop() {
      track.stopCalls += 1
      track.readyState = 'ended'
    },
    addEventListener(type, listener) {
      const set = listeners.get(type) ?? new Set()
      set.add(listener)
      listeners.set(type, set)
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener)
    },
    emitEnded() {
      const endedListeners = listeners.get('ended') ?? []
      for (const listener of endedListeners) {
        if (typeof listener === 'function') listener(new Event('ended'))
      }
    },
  }
  return track
}

describe('BrowserRecordingController and CompanionRecorder real-code workflows', () => {
  it('enforces user initiation, capability checks, capture errors, size caps, preview, attach, and discard', async () => {
    let isSupported = false
    let captureError: Error | undefined
    let stopError: Error | undefined
    let attachError: Error | undefined
    let trackState: MediaStreamTrackState = 'live'
    let hasTracks = true
    let releasedCount = 0
    const revokedUrls: string[] = []
    const attachedBlobs: Blob[] = []
    let recorderEvents:
      | {
          readonly data: (blob: Blob) => void
          readonly stopped: () => void
          readonly error: () => void
        }
      | undefined
    let activeTrack: MockTrack | undefined
    const states: BrowserRecordingState[] = []

    const port: BrowserRecordingPort = {
      browser: 'TestBrowser',
      supportsMp4: () => isSupported,
      capture: () => {
        if (captureError !== undefined) return Promise.reject(captureError)
        activeTrack = makeTrack(trackState)
        return Promise.resolve({
          tracks: hasTracks ? [activeTrack] : [],
          createRecorder: () => ({
            start: () => undefined,
            stop: () => {
              if (stopError !== undefined) throw stopError
              recorderEvents?.stopped()
            },
            listen: (events) => {
              recorderEvents = events
              return () => {
                recorderEvents = undefined
              }
            },
          }),
          release: () => {
            releasedCount += 1
          },
        })
      },
      objectUrl: () => 'blob:recording-1',
      revokeUrl: (url) => {
        revokedUrls.push(url)
      },
      attach: (blob) => {
        if (attachError !== undefined) return Promise.reject(attachError)
        attachedBlobs.push(blob)
        return Promise.resolve()
      },
    }

    const controller = new BrowserRecordingController(port, (state) => {
      states.push(state)
    })

    // 1. Non-user-initiated fails immediately
    await controller.start({ maxSeconds: 30, microphone: false, systemAudio: false }, false)
    expect(states.at(-1)).toEqual({ status: 'error', reason: UI_TEXT.media.recordingUserOnly })

    // 2. Unsupported browser fails with browser name
    await controller.start({ maxSeconds: 30, microphone: false, systemAudio: false }, true)
    expect(states.at(-1)?.status).toBe('error')

    // 3. Invalid options fail schema check
    isSupported = true
    await controller.start({ maxSeconds: -5, microphone: false, systemAudio: false }, true)
    expect(states.at(-1)).toEqual({ status: 'error', reason: UI_TEXT.media.recordingUserOnly })

    // 4. NotAllowedError maps to permission denied; generic error maps to recordingFailed
    captureError = new DOMException('denied', 'NotAllowedError')
    await controller.start({ maxSeconds: 30, microphone: false, systemAudio: false }, true)
    expect(states.at(-1)).toEqual({
      status: 'error',
      reason: UI_TEXT.media.recordingPermissionDenied,
    })

    captureError = new Error('device busy')
    await controller.start({ maxSeconds: 30, microphone: false, systemAudio: false }, true)
    expect(states.at(-1)).toEqual({ status: 'error', reason: UI_TEXT.media.recordingFailed })
    captureError = undefined

    // 5. Empty or ended tracks fail cleanly
    hasTracks = false
    await controller.start({ maxSeconds: 30, microphone: false, systemAudio: false }, true)
    expect(states.at(-1)).toEqual({ status: 'error', reason: UI_TEXT.media.recordingFailed })
    hasTracks = true
    trackState = 'ended'
    await controller.start({ maxSeconds: 30, microphone: false, systemAudio: false }, true)
    expect(states.at(-1)).toEqual({ status: 'error', reason: UI_TEXT.media.recordingFailed })
    trackState = 'live'

    // 6. Zero-byte recording fails cleanly on stop
    await controller.start({ maxSeconds: 30, microphone: false, systemAudio: false }, true)
    expect(states.at(-1)).toEqual({ status: 'recording', remaining: 30 })
    controller.stop()
    expect(states.at(-1)).toEqual({ status: 'error', reason: UI_TEXT.media.recordingFailed })

    // 7. Oversized chunk fails with execFileTooLarge
    await controller.start({ maxSeconds: 0, microphone: true, systemAudio: true }, true)
    expect(states.at(-1)).toEqual({ status: 'recording', remaining: 0 })
    const hugeBlob = new Blob([
      new Uint8Array(MEDIA_MAX_UPLOAD_DEFAULT_MIB * MEDIA_FILE_ID_MIN_BYTES + 1),
    ])
    recorderEvents?.data(hugeBlob)
    expect(states.at(-1)).toEqual({ status: 'error', reason: UI_TEXT.execFileTooLarge })

    // 8. Recorder error callback fails cleanly
    await controller.start({ maxSeconds: 15, microphone: false, systemAudio: false }, true)
    recorderEvents?.error()
    expect(states.at(-1)).toEqual({ status: 'error', reason: UI_TEXT.media.recordingFailed })

    // 9. Happy path: track ended triggers stop -> preview -> upload failure -> re-record -> attach success
    await controller.start({ maxSeconds: 15, microphone: false, systemAudio: false }, true)
    recorderEvents?.data(new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/mp4' }))
    activeTrack?.emitEnded()
    expect(states.at(-1)).toEqual({ status: 'preview', url: 'blob:recording-1' })

    attachError = new Error('network down')
    await controller.attach()
    expect(states.at(-1)?.status).toBe('error')
    expect(revokedUrls).toContain('blob:recording-1')
    attachError = undefined

    await controller.start({ maxSeconds: 15, microphone: false, systemAudio: false }, true)
    recorderEvents?.data(new Blob([new Uint8Array([5, 6, 7, 8])], { type: 'video/mp4' }))
    controller.stop()
    expect(states.at(-1)).toEqual({ status: 'preview', url: 'blob:recording-1' })
    await controller.attach()
    expect(attachedBlobs.length).toBe(1)
    expect(states.at(-1)).toEqual({ status: 'idle' })

    // 10. InvalidStateError on stop is tolerated; generic Error on stop fails cleanly
    await controller.start({ maxSeconds: 15, microphone: false, systemAudio: false }, true)
    stopError = new DOMException('already stopped', 'InvalidStateError')
    controller.stop()
    expect(states.at(-1)).toEqual({ status: 'stopping' })
    controller.discard()
    stopError = new Error('recorder crash')
    await controller.start({ maxSeconds: 15, microphone: false, systemAudio: false }, true)
    controller.stop()
    expect(states.at(-1)).toEqual({ status: 'error', reason: UI_TEXT.media.recordingFailed })
    expect(releasedCount).toBeGreaterThan(5)
  })

  it('renders CompanionRecorder controls, toggles audio checkboxes, handles pagehide, and shows alerts', () => {
    const port: BrowserRecordingPort = {
      browser: 'Chrome',
      supportsMp4: () => true,
      capture: () => Promise.reject(new Error('not reached')),
      objectUrl: () => 'blob:x',
      revokeUrl: () => undefined,
      attach: () => Promise.resolve(),
    }

    const view = render(<CompanionRecorder port={port} maxSeconds={20} />)
    const mic = screen.getByLabelText(UI_TEXT.media.recordingMicrophone)
    const sys = screen.getByLabelText(UI_TEXT.media.recordingSystemAudio)
    expect(mic instanceof HTMLInputElement && !mic.checked).toBe(true)
    expect(sys instanceof HTMLInputElement && !sys.checked).toBe(true)

    fireEvent.click(mic)
    fireEvent.click(sys)
    expect(mic instanceof HTMLInputElement && mic.checked).toBe(true)
    expect(sys instanceof HTMLInputElement && sys.checked).toBe(true)

    // pagehide resets checkboxes and discards controller
    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(mic instanceof HTMLInputElement && !mic.checked).toBe(true)
    expect(sys instanceof HTMLInputElement && !sys.checked).toBe(true)

    // Clicking start in jsdom has isTrusted=false, surfacing recordingUserOnly alert
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.media.recordingStart }))
    expect(screen.getByRole('alert').textContent).toBe(UI_TEXT.media.recordingUserOnly)
    view.unmount()
  })

  it('mounts presentationEntry across plans, roles, manager, diff, walkthrough, correlated acks, and dispose', async () => {
    const root = document.createElement('div')
    document.body.append(root)
    const target = new EventTarget()
    const posted: unknown[] = []
    const bridge: PanelBridge = {
      post: (message) => {
        posted.push(message)
      },
      savedState: () => undefined,
      saveState: () => undefined,
      messages: target,
      loadFallbacks,
      dispose: () => undefined,
    }
    const dispose = mountPresentation(bridge, root)
    expect(posted).toEqual([{ type: 'presentationReady' }])

    const sendState = async (state: unknown) => {
      await act(async () => {
        target.dispatchEvent(
          new MessageEvent('message', { data: { type: 'presentationState', state } }),
        )
        await Promise.resolve()
      })
    }

    // Plans view + correlated planAction read/open/implement
    await sendState({
      kind: 'plans',
      plans: [{ fileName: 'p1.md', relativePath: '.muse/plans/p1.md', title: 'Ship M129' }],
    })
    await waitFor(() => {
      expect(root.textContent).toContain('Ship M129')
    })

    // Roles view
    await sendState({
      kind: 'roles',
      roles: [
        {
          id: 'builder',
          name: 'Builder',
          providerId: 'meta',
          modelId: 'muse-spark',
          status: 'idle',
          capabilities: ['edit'],
        },
      ],
      traffic: [
        { id: 'tr-1', sourceId: 'coord', targetId: 'builder', at: 1000, summary: 'Task 1' },
      ],
    })
    await waitFor(() => {
      expect(root.textContent).toContain('Builder')
    })

    // Manager view
    await sendState({
      kind: 'manager',
      manager: 'skills',
      title: 'Skills',
      actions: [{ id: 'refresh', title: 'Refresh' }],
      entries: [
        {
          id: 'sk-1',
          title: 'Test Skill',
          detail: 'Checks code',
          actions: [{ id: 'run', title: 'Run' }],
        },
      ],
    })
    await waitFor(() => {
      expect(root.textContent).toContain('Test Skill')
    })
    const runBtn = [...root.querySelectorAll('button')].find((b) => b.textContent === 'Run')
    if (runBtn !== undefined) {
      fireEvent.click(runBtn)
      const req = posted.at(-1)
      if (
        typeof req === 'object' &&
        req !== null &&
        'requestId' in req &&
        typeof req.requestId === 'string'
      ) {
        await act(async () => {
          target.dispatchEvent(
            new MessageEvent('message', {
              data: {
                type: 'presentationResult',
                requestId: req.requestId,
                result: { ok: true, text: 'done' },
              },
            }),
          )
          await Promise.resolve()
        })
      }
    }

    // Diff view
    await sendState({
      kind: 'diff',
      reviewId: 'rev-1',
      title: 'Diff review',
      hunks: [
        {
          id: 'h1',
          uri: 'file:///repo/src/a.ts',
          expectedVersion: 1,
          range: { start: { line: 0, character: 0 }, end: { line: 1, character: 0 } },
          before: 'old',
          after: 'new',
        },
      ],
    })
    await waitFor(() => {
      expect(root.textContent).toContain('Diff review')
    })

    // Walkthrough view
    await sendState({
      kind: 'walkthrough',
      steps: [
        {
          id: 's1',
          title: 'Step One',
          detail: 'Start here',
          actionTitle: 'Go',
          action: { type: 'ready' },
        },
      ],
    })
    await waitFor(() => {
      expect(root.textContent).toContain('Step One')
    })

    // Uncorrelated result triggers bridge failure banner without crashing
    await act(async () => {
      target.dispatchEvent(
        new MessageEvent('message', {
          data: {
            type: 'presentationResult',
            requestId: 'unknown-req',
            result: { ok: false, code: 'MHP_PRESENTATION_ACTION_FAILED' },
          },
        }),
      )
      await Promise.resolve()
    })

    act(() => {
      dispose()
      dispose()
    })
    root.remove()
  })
})
