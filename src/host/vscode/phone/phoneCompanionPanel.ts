// M132 (D267): VS Code WebviewPanel host for `Muse Spark: Open Phone Companion
// (Tailscale)`. Manages one Tailscale Serve phone companion session per window,
// displays the SVG QR code and one-time launch link, and tears down the tunnel
// and loopback server when the tab or window closes.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import * as vscode from 'vscode'
import { failureForLog } from '../../../core/backends/musecode/logText'
import { PHONE_COMPANION_VIEW_TYPE, UI_TEXT } from '../../../shared/constants'
import { createNonce } from '../../html'
import type { Logger } from '../../logger'
import {
  startPhoneCompanionBridge,
  type RunningPhoneCompanionBridge,
} from '../../phone/phoneCompanionBridge'
import { renderPhoneQrPanelHtml, type PhoneQrPanelState } from '../../phone/phoneCompanionPage'
import { phoneQrWebviewMessageSchema } from '../../phone/phoneProtocol'
import type { ChatSurface, ConversationMessage } from '../../views/chatSurface'
import type { WebviewBundleResolution } from '../../views/webviewBundle'
import type { SurfaceRegistry } from '../views/surfaceRegistry'

export interface PhoneCompanionPanelDeps {
  readonly locale: string
  readonly workspaceRoot: string
  readonly workspaceName: string
  readonly resolveWebviewBundle: () => WebviewBundleResolution
  readonly registry: SurfaceRegistry
  readonly activeSessionId: () => string | undefined
  readonly onSurfaceReady: (surface: ChatSurface) => void
  readonly onConversationMessage: (surface: ChatSurface, message: ConversationMessage) => void
  readonly log: Logger
}

export interface PhoneCompanionPanel {
  open(): Promise<void>
  dispose(): Promise<void>
}

/** Creates the window's lazy Tailscale Phone Companion controller. */
export function createPhoneCompanionPanel(deps: PhoneCompanionPanelDeps): PhoneCompanionPanel {
  let panel: vscode.WebviewPanel | undefined
  let bridge: RunningPhoneCompanionBridge | undefined
  let currentUrl = ''
  let isConnected = false
  let isCopied = false
  let generation = 0

  const render = (state: PhoneQrPanelState): void => {
    if (panel === undefined) return
    const resolved = deps.resolveWebviewBundle()
    if (!resolved.ok) {
      deps.log.error(`Phone companion webview bundle failed: ${resolved.detail}`)
      panel.webview.html = resolved.html
      return
    }
    const root = vscode.Uri.file(resolved.dir)
    const styleUri = panel.webview.asWebviewUri(vscode.Uri.joinPath(root, 'phoneQr.css')).toString()
    const scriptUri = panel.webview.asWebviewUri(vscode.Uri.joinPath(root, 'phoneQr.js')).toString()
    panel.webview.html = renderPhoneQrPanelHtml({
      locale: deps.locale,
      cspSource: panel.webview.cspSource,
      nonce: createNonce(),
      styleUri,
      scriptUri,
      state,
    })
  }

  const stopBridge = async (): Promise<void> => {
    const running = bridge
    bridge = undefined
    currentUrl = ''
    isConnected = false
    isCopied = false
    if (running !== undefined) {
      await running.stop()
    }
  }

  const startSession = async (): Promise<void> => {
    generation += 1
    const ticket = generation
    await stopBridge()
    render({ kind: 'starting' })
    const resolved = deps.resolveWebviewBundle()
    if (!resolved.ok) {
      render({ kind: 'error', detail: UI_TEXT.webviewBundleUnavailable })
      return
    }
    let assets: { themeCss: string; chatCss: string; chatJs: string }
    try {
      assets = {
        themeCss: readFileSync(path.join(resolved.dir, 'theme.css'), 'utf8'),
        chatCss: readFileSync(path.join(resolved.dir, 'phoneChat.css'), 'utf8'),
        chatJs: readFileSync(path.join(resolved.dir, 'phoneChat.js'), 'utf8'),
      }
    } catch (error: unknown) {
      deps.log.error(`Phone companion asset read failed: ${failureForLog(error)}`)
      render({ kind: 'error', detail: UI_TEXT.webviewBundleUnavailable })
      return
    }
    const started = await startPhoneCompanionBridge({
      locale: deps.locale,
      workspaceName: deps.workspaceName,
      workspaceRoot: deps.workspaceRoot,
      assets,
      registry: deps.registry,
      restoredSessionId: deps.activeSessionId(),
      onSurfaceReady: deps.onSurfaceReady,
      onConversationMessage: deps.onConversationMessage,
      log: deps.log,
      onConnectionChanged: (nextConnected) => {
        if (ticket !== generation || bridge === undefined) return
        isConnected = nextConnected
        render({
          kind: 'ready',
          connected: isConnected,
          launchUrl: currentUrl,
          origin: bridge.origin,
          copied: isCopied,
        })
      },
      onClosed: () => {
        if (ticket !== generation) return
        bridge = undefined
        currentUrl = ''
        isConnected = false
        isCopied = false
        render({ kind: 'stopped' })
      },
    })
    if (ticket !== generation || panel === undefined) {
      if (started.ok) await started.bridge.stop()
      return
    }
    if (!started.ok) {
      deps.log.warn(`Phone companion refused (${started.code})`)
      render({ kind: 'error', detail: started.reason })
      return
    }
    bridge = started.bridge
    currentUrl = started.bridge.launchUrl
    isConnected = false
    isCopied = false
    render({
      kind: 'ready',
      connected: isConnected,
      launchUrl: currentUrl,
      origin: started.bridge.origin,
      copied: isCopied,
    })
  }

  const handleAction = async (raw: unknown): Promise<void> => {
    const parsed = phoneQrWebviewMessageSchema.safeParse(raw)
    if (!parsed.success) return
    switch (parsed.data.type) {
      case 'copyLink': {
        if (currentUrl === '' || bridge === undefined) return
        await vscode.env.clipboard.writeText(currentUrl)
        isCopied = true
        render({
          kind: 'ready',
          connected: isConnected,
          launchUrl: currentUrl,
          origin: bridge.origin,
          copied: isCopied,
        })
        return
      }
      case 'newLink': {
        if (bridge === undefined) return
        currentUrl = bridge.mintNewUrl()
        isCopied = false
        render({
          kind: 'ready',
          connected: isConnected,
          launchUrl: currentUrl,
          origin: bridge.origin,
          copied: isCopied,
        })
        return
      }
      case 'stop': {
        generation += 1
        await stopBridge()
        render({ kind: 'stopped' })
        return
      }
      case 'restart': {
        await startSession()
        return
      }
    }
  }

  return {
    async open(): Promise<void> {
      if (panel !== undefined) {
        panel.reveal(undefined, false)
        if (bridge === undefined) {
          await startSession()
        }
        return
      }
      const resolved = deps.resolveWebviewBundle()
      const localResourceRoots = resolved.ok ? [vscode.Uri.file(resolved.dir)] : []
      const created = vscode.window.createWebviewPanel(
        PHONE_COMPANION_VIEW_TYPE,
        UI_TEXT.phoneCompanion.title,
        vscode.ViewColumn.Beside,
        {
          enableScripts: true,
          enableCommandUris: false,
          localResourceRoots,
        },
      )
      panel = created
      const receive = created.webview.onDidReceiveMessage((raw: unknown) => {
        void handleAction(raw).catch((error: unknown) => {
          deps.log.error(`Phone companion action failed: ${failureForLog(error)}`)
        })
      })
      created.onDidDispose(() => {
        receive.dispose()
        if (panel !== created) return
        panel = undefined
        generation += 1
        void stopBridge().catch((error: unknown) => {
          deps.log.warn(`Phone companion teardown error: ${failureForLog(error)}`)
        })
      })
      await startSession()
    },
    async dispose(): Promise<void> {
      generation += 1
      const current = panel
      panel = undefined
      await stopBridge()
      current?.dispose()
    },
  }
}
