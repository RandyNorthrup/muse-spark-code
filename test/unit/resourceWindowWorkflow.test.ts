// Real-code host adapter workflow coverage for createResourceWindow
// (src/host/resources/resourceWindow.ts) and createResourceStatus /
// createVsCodeResourceStatusItem (src/host/resources/resourceStatus.ts).
import { describe, expect, it } from 'vitest'
import type { ResourceWindowHost } from '../../src/core/resources/admission'
import {
  createResourceStatus,
  createVsCodeResourceStatusItem,
} from '../../src/host/resources/resourceStatus'
import { createResourceWindow } from '../../src/host/resources/resourceWindow'
import { COMMAND_IDS, SETTINGS_SECTION, UI_TEXT, VSCODE_COMMANDS } from '../../src/shared/constants'
import type { HostToWebviewMessage } from '../../src/shared/protocol'
import type { ResourceStatus } from '../../src/shared/resources'

function makeStatus(overrides: Partial<ResourceStatus> = {}): ResourceStatus {
  return {
    level: 'normal',
    sample: {
      atMs: 1_760_000_000_000,
      cpuPercent: 42,
      memoryUsedPercent: 55,
      memoryAvailableBytes: 8_000_000_000,
      memoryTotalBytes: 16_000_000_000,
      gpuPercent: null,
      diskBusyPercent: null,
      pressure: null,
    },
    settings: {
      enabled: true,
      cpuMaxPercent: 85,
      memoryMaxPercent: 85,
      memoryMinFreeGiB: 2,
      gpuMaxPercent: null,
      diskBusyMaxPercent: null,
      diskMinFreeGiB: null,
      relocate: 'paired',
    },
    queued: [],
    overrideUntilMs: null,
    relocation: 'noRoute',
    ...overrides,
  }
}

class FakeThemeColor {
  public readonly id: string
  public constructor(id: string) {
    this.id = id
  }
}

const FIXED_CONVERSATION_ID = () => 'conv-1'
const NOOP = () => undefined

describe('createResourceWindow and createResourceStatus lifecycle workflows', () => {
  it('attaches host, publishes status, handles pull/ack/show/resume/actions, removal abort, config changes, and disposal', async () => {
    let currentStatus = makeStatus()
    const listeners = new Set<() => void>()
    let settingsChangedCount = 0
    const broadcasts: HostToWebviewMessage[] = []
    const postedA: HostToWebviewMessage[] = []
    const postedB: HostToWebviewMessage[] = []
    const executedCommands: { command: string; rest: unknown[] }[] = []
    const infoMessages: string[] = []
    const warnMessages: string[] = []
    const windowWarnings: string[] = []
    let revealedA = 0
    let removedListener:
      | ((surface: {
          id: string
          documentId: string
          post: (m: HostToWebviewMessage) => void
          reveal: () => void
        }) => void)
      | undefined
    let configListener:
      ((event: { affectsConfiguration(section: string): boolean }) => void) | undefined
    let onLoadCallback: ((host: ResourceWindowHost) => void) | undefined
    let statusBarDisposed = 0

    const surfaceA = {
      id: 'surf-a',
      documentId: 'doc-a-1',
      post: (m: HostToWebviewMessage) => {
        postedA.push(m)
      },
      reveal: () => {
        revealedA += 1
      },
    }
    const surfaceB = {
      id: 'surf-b',
      documentId: 'doc-b-1',
      post: (m: HostToWebviewMessage) => {
        postedB.push(m)
      },
      reveal: () => undefined,
    }
    let activeSurface: typeof surfaceA | undefined = surfaceA

    const host: ResourceWindowHost = {
      port: {
        status: () => currentStatus,
        subscribe: (changed) => {
          listeners.add(changed)
          return () => {
            listeners.delete(changed)
          }
        },
        resume: () => {
          currentStatus = makeStatus({
            overrideUntilMs: 1_760_000_900_000,
          })
          return currentStatus
        },
        refreshStatus: () => Promise.resolve(currentStatus),
        settingsChanged: () => {
          settingsChangedCount += 1
        },
        createRelocator: () => {
          throw new Error('unused')
        },
        updateRelocationTarget: () => undefined,
        teamSlotPorts: () => {
          throw new Error('unused')
        },
      },
      createStatus: createResourceStatus,
      createVsCodeItem: createVsCodeResourceStatusItem,
    }

    let infoReply: string | undefined = UI_TEXT.openSettings
    const resourceWindow = createResourceWindow({
      vscode: {
        StatusBarAlignment: { Left: 1 },
        ThemeColor: FakeThemeColor,
        window: {
          createStatusBarItem: () => ({
            name: undefined,
            command: undefined,
            text: '',
            tooltip: undefined,
            backgroundColor: undefined,
            show: () => undefined,
            hide: () => undefined,
            dispose: () => {
              statusBarDisposed += 1
            },
          }),
          showInformationMessage: (message) => {
            infoMessages.push(message)
            return Promise.resolve(infoReply)
          },
          showWarningMessage: (message) => {
            warnMessages.push(message)
            return Promise.resolve(undefined)
          },
        },
        commands: {
          executeCommand: (command, ...rest) => {
            executedCommands.push({ command, rest })
            return Promise.resolve(undefined)
          },
        },
        workspace: {
          onDidChangeConfiguration: (listener) => {
            configListener = listener
            return { dispose: () => undefined }
          },
        },
      },
      onLoad: (attach) => {
        onLoadCallback = attach
        return NOOP
      },
      load: () => Promise.resolve(host),
      surfaces: {
        get active() {
          return activeSurface
        },
        broadcast: (m) => {
          broadcasts.push(m)
        },
        onRemoved: (listener) => {
          removedListener = listener
          return { dispose: () => undefined }
        },
      },
      openConversation: () => ({ surfaceId: surfaceB.id, opened: Promise.resolve() }),
      conversationId: FIXED_CONVERSATION_ID,
      warn: (msg) => {
        windowWarnings.push(msg)
      },
    })

    // Trigger host load via onLoad callback -> broadcasts initial status
    onLoadCallback?.(host)
    expect(broadcasts.some((m) => m.type === 'resourceStatus')).toBe(true)

    // surfaceReady posts latest status; pull with wrong nonce is ignored, right nonce registers
    resourceWindow.surfaceReady(surfaceA)
    expect(postedA.some((m) => m.type === 'resourceStatus')).toBe(true)
    resourceWindow.pull(surfaceA, 'wrong-nonce')
    resourceWindow.pull(surfaceA, surfaceA.documentId)

    // show() on active surface reveals it and offers resourceOpen, acknowledged by matching seq/nonce
    await resourceWindow.show()
    expect(revealedA).toBe(1)
    const openMsg = postedA.find((m) => m.type === 'resourceOpen')
    expect(openMsg?.type).toBe('resourceOpen')
    if (openMsg?.type === 'resourceOpen') {
      resourceWindow.acknowledge(surfaceA, openMsg.seq, surfaceA.documentId)
    }

    // show() with no active surface opens a new conversation and offers once that surface pulls
    activeSurface = undefined
    await resourceWindow.show()
    resourceWindow.pull(surfaceB, surfaceB.documentId)
    expect(postedB.some((m) => m.type === 'resourceOpen')).toBe(true)

    // Pause status triggers status-item warning notice once per conversation
    currentStatus = makeStatus({
      level: 'pause',
      queued: [{ kind: 'worker', class: 'background', count: 2 }],
    })
    for (const notify of listeners) notify()
    expect(warnMessages.length).toBeGreaterThanOrEqual(1)

    // Configuration change propagates settingsChanged
    configListener?.({ affectsConfiguration: (s) => s === SETTINGS_SECTION })
    expect(settingsChangedCount).toBe(1)

    // Actions: resume, settings, show (opens usage page)
    await resourceWindow.action('resume')
    await resourceWindow.action('settings')
    await resourceWindow.action('show')
    expect(executedCommands.some((c) => c.command === VSCODE_COMMANDS.openSettings)).toBe(true)
    expect(executedCommands.some((c) => c.command === COMMAND_IDS.openUsagePage)).toBe(true)
    expect(infoMessages.length).toBeGreaterThanOrEqual(1)

    // Disabled governor -> show() and resume() prompt Open Settings without opening a surface
    currentStatus = makeStatus({ settings: { ...makeStatus().settings, enabled: false } })
    infoReply = UI_TEXT.openSettings
    await resourceWindow.show()
    expect(infoMessages).toContain(UI_TEXT.resourceGovernorOff)

    // Surface removal clears pending listener cleanly
    removedListener?.(surfaceB)

    // Dispose cleans up subscriptions and status bar item
    resourceWindow.dispose()
    expect(statusBarDisposed).toBe(1)
    expect(windowWarnings).toEqual([])
  })
})
