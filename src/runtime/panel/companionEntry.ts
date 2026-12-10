// dist/runtimePanelCompanion.js (M104 lane C): `muse-spark-code-acp panel
// --companion`, the same panel host lane B serves on stdio, served to one
// browser window instead. The companion transport feeds the host a
// synthetic handshake, mints the window's binding when the session opens
// its surface, prints the launch URL and opens the person's browser. The
// window then chats over the companion server's MHP routes. Loaded only
// by `panel --companion`.
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { failureForLog } from '../../core/backends/musecode/logText'
import {
  CLI_EXIT,
  PANEL_COMPANION_LIMITS,
  RUNTIME_PANEL_TAILSCALE_BUNDLE_FILE,
} from '../../shared/constants'
import { loadUsageTable } from '../../shared/l10n/usageTable'
import type { PanelOptions } from '../cliArgs'
import { startCompanionServer } from '../companion/server'
import type { RunningTailscaleServe } from '../companion/tailscale'
import type { TailscaleCompanionBridge } from '../companion/tailscaleEntry'
import { readUsageTableFile } from '../usage/usageTableFile'
import { createPanelCompanionTransport } from './companionTransport'
import { panelTailscaleLoader } from './panelBundle'
import { createPanelHost, type PanelRuntimeDeps } from './panelEntry'
import { portablePage } from './portablePage'

/** Serves the panel to one browser window (or a private Tailscale phone browser); exits when the server or connection ends. */
export async function runPanelCompanion(
  options: PanelOptions,
  deps: PanelRuntimeDeps,
): Promise<number> {
  const { log } = deps
  const started: { server?: Awaited<ReturnType<typeof startCompanionServer>> } = {}
  const host = await createPanelHost(options, deps, {
    onClosed: () => {
      void started.server?.close()
    },
  })
  let tailscale: TailscaleCompanionBridge | undefined
  let tailscaleServe: RunningTailscaleServe | undefined
  if (options.tailscale !== undefined) {
    const loader = panelTailscaleLoader(
      path.join(deps.distDir, RUNTIME_PANEL_TAILSCALE_BUNDLE_FILE),
      log,
    )
    const prepared = await loader().prepareTailscaleCompanion({
      tailscale: options.tailscale,
      workspaceRoot: host.workspace,
      locale: deps.locale,
      table: deps.table,
    })
    if (!prepared.ok) {
      host.connection.close(false)
      await host.closed
      deps.stderr?.write(`${prepared.reason}\n`)
      log.warn(`Tailscale companion refused (${prepared.code})`)
      return CLI_EXIT.failure
    }
    tailscale = prepared.bridge
  }
  const page = await portablePage(path.join(deps.distDir, 'webview', 'portable'))
  const table = await loadUsageTable({
    language: deps.locale,
    readTableFile: (segments) => readUsageTableFile(path.dirname(deps.distDir), segments),
    warn: (message) => {
      log.warn(message)
    },
  })
  const transport = createPanelCompanionTransport({
    connection: host.connection,
    log,
    version: deps.version,
    locale: deps.locale,
    workspaceUri: pathToFileURL(host.workspace).href,
    workspaceName: path.basename(host.workspace),
    issueLaunch: (context) => {
      if (started.server === undefined) throw new Error('EPANEL_CLOSED')
      return started.server.launchUrl(context, tailscale?.origin)
    },
    retireLaunch: (context) => {
      started.server?.retireContext(context)
    },
    announce: (url) => {
      if (tailscale !== undefined && started.server !== undefined) {
        const output = tailscale.announcement(url, new URL(started.server.url).origin)
        deps.stdout.write(output, (error) => {
          if (error != null)
            log.warn(`The launch URL could not be printed: ${failureForLog(error)}`)
        })
        return
      }
      deps.stdout.write(`${url}\n`, (error) => {
        if (error != null) log.warn(`The launch URL could not be printed: ${failureForLog(error)}`)
      })
      void deps.openBrowser(url).catch((error: unknown) => {
        // REPORTED: the URL is printed above; a browser that did not open
        // is logged, and the panel keeps serving.
        log.warn(`The browser did not open: ${failureForLog(error)}`)
      })
    },
  })
  const server = await startCompanionServer({
    handler: transport.handler,
    services: transport.services,
    limits: PANEL_COMPANION_LIMITS,
    assets: page.assets,
    ...(tailscale !== undefined && { allowedOrigins: [tailscale.origin] }),
    renderPage: (nonce, context = '') => {
      const bound = transport.bindingFor(context)
      if (bound === undefined) throw new Error('MHP_SESSION_NOT_FOUND')
      return page.render(bound, nonce, {
        locale: deps.locale,
        title: deps.table.companionPanelTitle,
        uiTable: { locale: deps.locale, table: deps.table },
        usageTable: { type: 'usage/table', ...table },
      })
    },
    report: (error) => {
      log.warn(`The companion server failed a request: ${failureForLog(error)}`)
    },
  })
  started.server = server
  if (tailscale !== undefined) {
    const attached = await tailscale.attach(new URL(server.url).origin, () => {
      log.warn('tailscale serve ended unexpectedly; closing companion')
      void server.close()
    })
    if (!attached.ok) {
      await server.close()
      host.connection.close(false)
      await host.closed
      deps.stderr?.write(`${attached.reason}\n`)
      log.warn(`Tailscale serve failed (${attached.code})`)
      return CLI_EXIT.failure
    }
    tailscaleServe = attached.serve
  }
  transport.handshake()
  try {
    await server.closed
  } finally {
    await tailscaleServe?.stop()
  }
  // The server ended (signal, idle, or the connection's own close): the
  // connection ends with it, and its exit code is the process's.
  host.connection.close(false)
  return await host.closed
}
