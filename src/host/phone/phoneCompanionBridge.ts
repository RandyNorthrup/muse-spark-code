// M132 (D267): bridges VS Code's real ChatSurface / SurfaceRegistry to
// startCompanionServer + foreground `tailscale serve`. Pure Node: no `vscode`
// import, so real-socket unit tests exercise the entire Tailscale companion flow.

import { randomUUID } from 'node:crypto'
import { failureForLog } from '../../core/backends/musecode/logText'
import {
  startCompanionServer,
  type CompanionHandler,
  type CompanionLimits,
} from '../../runtime/companion/server'
import {
  probeTailscaleForServe,
  startTailscaleServe,
  type RunningTailscaleServe,
  type TailscaleCliDeps,
} from '../../runtime/companion/tailscale'
import {
  parseTailscaleOrigin,
  TailscaleCompanionError,
  type TailscaleErrorCode,
  type TailscaleHttpsPort,
} from '../../runtime/companion/tailscaleOrigin'
import {
  PANEL_COMPANION_LIMITS,
  PHONE_COMPANION_BUFFER_LIMIT,
  TAILSCALE_DEFAULT_HTTPS_PORT,
} from '../../shared/constants'
import type { HostToWebviewMessage } from '../../shared/protocol'
import type { Logger } from '../logger'
import type { ChatSurface, ConversationMessage } from '../views/chatSurface'
import type { SurfaceRegistry } from '../vscode/views/surfaceRegistry'
import {
  buildPhoneChatAssets,
  renderPhoneChatHtml,
  type PhoneChatAssetSources,
} from './phoneCompanionPage'
import {
  createPhoneReplayState,
  phoneInboundSchema,
  phoneOutboundSchema,
  projectHostMessageForPhone,
  type PhoneInboundMessage,
  type PhoneOutboundMessage,
} from './phoneProtocol'

export interface PhoneCompanionBridgeDeps {
  readonly locale: string
  readonly workspaceName: string
  readonly workspaceRoot: string
  readonly assets: PhoneChatAssetSources
  readonly registry: SurfaceRegistry
  readonly onSurfaceReady: (surface: ChatSurface) => void
  readonly onConversationMessage: (surface: ChatSurface, message: ConversationMessage) => void
  readonly restoredSessionId?: string | undefined
  readonly log: Logger
  readonly httpsPort?: TailscaleHttpsPort | undefined
  /** Optional user-managed `https://<machine>.<tailnet>.ts.net[:port]` origin (skips spawning `tailscale serve`). */
  readonly explicitOrigin?: string | undefined
  readonly tailscaleDeps?: TailscaleCliDeps | undefined
  readonly limits?: CompanionLimits | undefined
  /** Invoked when a phone browser connects to or disconnects from the SSE stream. */
  readonly onConnectionChanged?: ((isConnected: boolean) => void) | undefined
  /** Invoked when the bridge closes (idle timeout, Tailscale exit or stop()). */
  readonly onClosed?: (() => void) | undefined
}

export interface RunningPhoneCompanionBridge {
  readonly origin: string
  readonly loopbackUrl: string
  readonly launchUrl: string
  readonly surfaceId: string
  mintNewUrl(): string
  stop(): Promise<void>
  readonly closed: Promise<void>
}

export interface PhoneCompanionRefusal {
  readonly ok: false
  readonly code: TailscaleErrorCode
  readonly reason: string
}

export type PhoneCompanionStartResult =
  PhoneCompanionRefusal | { readonly ok: true; readonly bridge: RunningPhoneCompanionBridge }

function toConversationMessage(
  message: Exclude<PhoneInboundMessage, { type: 'ready' }>,
): ConversationMessage {
  switch (message.type) {
    case 'sendMessage': {
      return {
        type: 'sendMessage',
        localId: message.localId,
        text: message.text,
        attachmentIds: [],
      }
    }
    case 'cancelTurn':
    case 'clearConversation':
    case 'decideApproval':
    case 'answerQuestion':
    case 'cancelQuestion':
    case 'clarifyQuestion': {
      return message
    }
  }
}

/** Probes Tailscale, starts the loopback companion server, attaches Tailscale Serve and registers a ChatSurface. */
export async function startPhoneCompanionBridge(
  deps: PhoneCompanionBridgeDeps,
): Promise<PhoneCompanionStartResult> {
  const httpsPort = deps.httpsPort ?? TAILSCALE_DEFAULT_HTTPS_PORT
  const cliDeps: TailscaleCliDeps = deps.tailscaleDeps ?? { workspaceRoot: deps.workspaceRoot }
  let origin: string
  let managedBinary: string | undefined
  try {
    if (deps.explicitOrigin === undefined) {
      const probed = await probeTailscaleForServe(httpsPort, cliDeps)
      origin = probed.origin
      managedBinary = probed.binary
    } else {
      origin = parseTailscaleOrigin(deps.explicitOrigin)
    }
  } catch (error: unknown) {
    if (error instanceof TailscaleCompanionError) {
      return { ok: false, code: error.code, reason: error.message }
    }
    throw error
  }

  let restoredSessionId = deps.restoredSessionId
  let emitter: ((message: PhoneOutboundMessage) => void) | undefined
  const buffered: PhoneOutboundMessage[] = []
  const replay = createPhoneReplayState()
  const surfaceId = `phone:${randomUUID()}`
  const documentId = randomUUID()
  let activeContext = randomUUID()
  let isSurfaceDisposed = false
  let hasAttachedOnce = false

  const emitToPhone = (payload: PhoneOutboundMessage): void => {
    if (emitter !== undefined) {
      emitter(payload)
      return
    }
    if (buffered.length >= PHONE_COMPANION_BUFFER_LIMIT) buffered.shift()
    buffered.push(payload)
  }

  const surface: ChatSurface = {
    id: surfaceId,
    documentId,
    post(message: HostToWebviewMessage): void {
      if (
        message.type === 'historyLoaded' ||
        message.type === 'conversationCleared' ||
        (message.type === 'sessionInfo' && message.sessionId !== undefined)
      ) {
        restoredSessionId = undefined
      }
      const projected = projectHostMessageForPhone(message)
      if (projected === undefined) return
      replay.apply(projected)
      emitToPhone(projected)
    },
    reveal(): void {
      // Phone companion renders on the remote device; nothing to focus in VS Code.
    },
    markUnread(): void {
      // Remote SSE stream delivers live updates directly.
    },
    setTitle(title: string): void {
      const frame: PhoneOutboundMessage = { type: 'status', title }
      replay.apply(frame)
      emitToPhone(frame)
    },
    reload(): void {
      // Re-scanning a fresh QR code establishes a new session.
    },
    takeRestoredSessionId: () => restoredSessionId,
    dispose(): void {
      isSurfaceDisposed = true
      emitter = undefined
      buffered.length = 0
      replay.clear()
    },
  }

  const handler: CompanionHandler<PhoneInboundMessage, PhoneOutboundMessage> = {
    inputSchema: phoneInboundSchema,
    outputSchema: phoneOutboundSchema,
    post(message: PhoneInboundMessage): Promise<void> {
      if (isSurfaceDisposed) return Promise.resolve()
      if (message.type === 'ready') {
        emitToPhone({ type: 'status', workspaceName: deps.workspaceName })
        if (hasAttachedOnce) {
          for (const frame of replay.replayFrames()) {
            emitToPhone(frame)
          }
        }
        hasAttachedOnce = true
        deps.onSurfaceReady(surface)
        return Promise.resolve()
      }
      deps.onConversationMessage(surface, toConversationMessage(message))
      return Promise.resolve()
    },
    subscribe(_sessionId, emit): () => void {
      const currentEmitter = (payload: PhoneOutboundMessage): void => {
        emit(payload)
      }
      emitter = currentEmitter
      deps.onConnectionChanged?.(true)
      for (const pending of buffered.splice(0)) {
        emit(pending)
      }
      return () => {
        if (emitter !== currentEmitter) return
        emitter = undefined
        deps.onConnectionChanged?.(false)
      }
    },
  }

  const server = await startCompanionServer({
    handler,
    limits: deps.limits ?? PANEL_COMPANION_LIMITS,
    assets: buildPhoneChatAssets(deps.assets),
    allowedOrigins: [origin],
    renderPage: (nonce) =>
      renderPhoneChatHtml(nonce, {
        locale: deps.locale,
        workspaceName: deps.workspaceName,
      }),
    report: (error) => {
      deps.log.warn(`Phone companion server error: ${failureForLog(error)}`)
    },
  })

  let serve: RunningTailscaleServe | undefined
  if (managedBinary !== undefined) {
    try {
      serve = await startTailscaleServe({
        binary: managedBinary,
        httpsPort,
        localOrigin: new URL(server.url).origin,
        deps: cliDeps,
        onUnexpectedExit: () => {
          deps.log.warn('tailscale serve ended unexpectedly; closing phone companion')
          void server.close()
        },
      })
    } catch (error: unknown) {
      await server.close()
      if (error instanceof TailscaleCompanionError) {
        return { ok: false, code: error.code, reason: error.message }
      }
      throw error
    }
  }

  const registration = deps.registry.add(surface)
  const initialLaunchUrl = server.launchUrl(activeContext, origin)
  let isStopped = false

  const teardown = async (): Promise<void> => {
    if (isStopped) return
    isStopped = true
    registration.dispose()
    surface.dispose()
    await serve?.stop()
    await server.close()
    deps.onClosed?.()
  }

  const closed = (async () => {
    await server.closed
    await teardown()
  })()

  return {
    ok: true,
    bridge: {
      origin,
      loopbackUrl: server.url,
      launchUrl: initialLaunchUrl,
      surfaceId,
      mintNewUrl(): string {
        server.retireContext(activeContext)
        buffered.length = 0
        activeContext = randomUUID()
        return server.launchUrl(activeContext, origin)
      },
      stop: teardown,
      closed,
    },
  }
}
