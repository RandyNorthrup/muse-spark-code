// dist/runtimePanel.js (M104 lane B, PLAN.md D84): `muse-spark-code-acp panel
// --stdio`, the runtime's side of an editor's Muse panel over MHP 1.6 on
// standard I/O, one newline-delimited JSON frame per line. Loaded only by
// `panel`. It serves the handshake and this agent's settings and storage (the
// same files the runtime itself reads, src/runtime/settingsStore.ts), and
// runs the conversation the editor's webview shows: the same
// `ConversationController` VS Code runs, on the backend the person's settings
// name, bound to the one workspace the process was started in.
import { realpath } from 'node:fs/promises'
import path from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { failureForLog } from '../../core/backends/musecode/logText'
import { isSamePath } from '../../core/paths'
import type { Logger } from '../../host/logger'
import {
  MHP_ERROR_CODES,
  MHP_PANEL,
  RESOURCE_MUSE_CLOSE_GRACE_MS,
  RUNTIME_PANEL_SESSION_BUNDLE_FILE,
} from '../../shared/constants'
import { MHP_METHODS, type MhpRequestMethod } from '../../shared/hostApi/methods'
import type { UiText } from '../../shared/l10n/en'
import { setUiText } from '../../shared/l10n/text'
import type { PanelOptions } from '../cliArgs'
import { RuntimeSettingsStore, RuntimeStateError } from '../settingsStore'
import { MhpServiceError, PanelConnection } from './connection'
import { streamWriter } from './delivery'
import { panelSessionLoader } from './panelBundle'
import type { PanelSession, PanelSessionDeps } from './panelSession'

/** What `panel` is given by the process: its streams, its folders and the backend it may build. */
export interface PanelRuntimeDeps extends Pick<
  PanelSessionDeps,
  'createRuntime' | 'runGit' | 'github'
> {
  readonly stdin: Readable
  readonly stdout: Writable
  readonly stderr?: Writable
  readonly table: UiText
  readonly locale: string
  readonly log: Logger
  /** The agent's data folder: its settings files and the panel's storage. */
  readonly dataFolder: string
  /** The folder holding the shipped bundles (dist/). */
  readonly distDir: string
  /** M104 lane C: opens the companion window's launch URL in the person's browser. */
  readonly openBrowser: (url: string) => Promise<void>
  /** M104 lane C: the agent's own version, for the companion host's handshake. */
  readonly version: string
}

/** A store refusal as the MHP failure the host gets: its contract code and the stable message. */
function stateFailure(error: RuntimeStateError): MhpServiceError {
  const code = {
    unknownSetting: MHP_ERROR_CODES.invalidParams,
    invalidValue: MHP_ERROR_CODES.invalidParams,
    machineSetting: MHP_ERROR_CODES.permissionDenied,
    credential: MHP_ERROR_CODES.permissionDenied,
    damaged: MHP_ERROR_CODES.internalError,
  }[error.kind]
  return new MhpServiceError(code, error.message)
}

/** `settings/*` and `storage/*` against the store; any other request is not served here. */
async function answerState(
  store: RuntimeSettingsStore,
  method: MhpRequestMethod,
  value: unknown,
): Promise<unknown> {
  switch (method) {
    case 'settings/get': {
      const params = MHP_METHODS[method].params.parse(value)
      return { value: await store.getSetting(params.key) }
    }
    case 'settings/update': {
      const params = MHP_METHODS[method].params.parse(value)
      await store.updateSetting(params.key, params.value, params.scope)
      return null
    }
    case 'storage/global.get':
    case 'storage/workspace.get': {
      const params = MHP_METHODS[method].params.parse(value)
      const scope = method === 'storage/global.get' ? 'user' : 'workspace'
      return { value: await store.getStorage(params.key, scope) }
    }
    case 'storage/global.set':
    case 'storage/workspace.set': {
      const params = MHP_METHODS[method].params.parse(value)
      const scope = method === 'storage/global.set' ? 'user' : 'workspace'
      await store.setStorage(params.key, params.value, scope)
      return null
    }
    default: {
      throw new MhpServiceError(MHP_ERROR_CODES.unsupportedCapability, 'MHP_UNSUPPORTED_CAPABILITY')
    }
  }
}

/**
The host's folder as this process's workspace: a `file:` folder whose real
path is the one the runtime was started in, or no folder at all.
*/
async function boundWorkspace(
  folders: readonly { readonly uri: string }[],
  workspace: string,
): Promise<void> {
  const [folder] = folders
  if (folder === undefined) return
  const mismatch = new MhpServiceError(
    MHP_ERROR_CODES.invalidParams,
    'MHP_WORKSPACE_BINDING_MISMATCH',
  )
  if (new URL(folder.uri).protocol !== 'file:') throw mismatch
  let root: string
  try {
    root = await realpath(fileURLToPath(folder.uri))
  } catch (error: unknown) {
    // NARROW: a folder that does not exist here is not this workspace.
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') throw mismatch
    throw error
  }
  if (!isSamePath(root, workspace, process.platform)) throw mismatch
}

// MHP's stdio framing: one JSON frame per line.
const LINE_END = '\n'

/**
Splits the host's bytes into lines, each bounded by MHP's envelope size
before it is decoded: a longer line ends the connection instead of growing
without end.
*/
function readLines(stdin: Readable, onLine: (line: string) => void, onOversized: () => void): void {
  let parts: Buffer[] = []
  let length = 0
  stdin.on('data', (chunk: Buffer) => {
    let start = 0
    for (let end = chunk.indexOf(LINE_END); end !== -1; end = chunk.indexOf(LINE_END, start)) {
      parts.push(chunk.subarray(start, end))
      const line = Buffer.concat(parts).toString('utf8').replace(/\r$/u, '')
      parts = []
      length = 0
      start = end + 1
      if (Buffer.byteLength(line) > MHP_PANEL.maximumEnvelopeBytes) {
        onOversized()
        return
      }
      if (line.trim().length > 0) onLine(line)
    }
    const rest = chunk.subarray(start)
    length += rest.length
    if (length > MHP_PANEL.maximumEnvelopeBytes) {
      onOversized()
      return
    }
    parts.push(rest)
  })
}

export interface PanelHostHooks {
  /** The transport stops its own input when the connection ends. */
  readonly onClosed?: () => void
}

export interface PanelHost {
  readonly connection: PanelConnection
  readonly workspace: string
  /** Resolves with the process exit code when the connection ends. */
  readonly closed: Promise<number>
}

/**
The store, the connection and the conversations behind every panel
transport: stdio and the companion window share this host; only the
bytes differ.
*/
export async function createPanelHost(
  options: Pick<PanelOptions, 'workspace' | 'isVerbose'>,
  deps: PanelRuntimeDeps,
  hooks: PanelHostHooks = {},
): Promise<PanelHost> {
  setUiText(deps.table, deps.locale)
  const { log } = deps
  const workspace = await realpath(path.resolve(options.workspace))
  const store = new RuntimeSettingsStore({
    dataFolder: deps.dataFolder,
    workspaceRoot: workspace,
    log,
    sleep: (ms) => delay(ms),
  })
  const loadSession = panelSessionLoader(
    path.join(deps.distDir, RUNTIME_PANEL_SESSION_BUNDLE_FILE),
    log,
  )
  let session: PanelSession | undefined
  let resolveClosed: (code: number) => void
  // eslint-disable-next-line unicorn/prefer-promise-with-resolvers -- Node 20 (VS Code 1.99's host, PLAN.md M62) lacks Promise.withResolvers (PLAN.md §8); the executor assigns the resolver synchronously, so the closed port always settles the host.
  const closed = new Promise<number>((resolve) => {
    resolveClosed = resolve
  })
  const connection: PanelConnection = new PanelConnection(
    {
      // The runtime answers the host's handshake and its settings and storage.
      capabilities: ['lifecycle', 'settings', 'storage'],
      initialize: async (params, signal) => {
        await boundWorkspace(params.folders, workspace)
        signal.throwIfAborted()
        // The conversations load once the handshake has named the workspace.
        const created = loadSession().createPanelSession({
          connection,
          store,
          workspace,
          dataFolder: deps.dataFolder,
          distDir: deps.distDir,
          isVerbose: options.isVerbose,
          createRuntime: deps.createRuntime,
          runGit: deps.runGit,
          github: deps.github,
          log,
          table: deps.table,
          locale: deps.locale,
          stopped: () => {
            connection.close(true)
          },
          methods: MHP_METHODS,
        })
        session = created
        await created.initialize(params, signal)
      },
      initialized: () => {
        session?.initialized()
      },
      request: async (method, value) => {
        if (method.startsWith('attachments/')) {
          if (session === undefined) throw new Error('MHP_NOT_INITIALIZED')
          return await session.attachments({ method, params: value })
        }
        try {
          return await answerState(store, method, value)
        } catch (error: unknown) {
          // NARROW: a store refusal answers with its contract code; anything else is reported as failed.
          if (error instanceof RuntimeStateError) throw stateFailure(error)
          throw error
        }
      },
      notify: (method, value) => {
        if (session === undefined) log.warn(`MHP_NOTIFICATION_UNSUPPORTED ${method}`)
        else session.notify(method, value)
      },
      view: (binding) => session?.view(binding),
      closed: (isFatal) => {
        // The connection is over, whatever the host still sends: stop
        // reading, or an open pipe would keep the process alive.
        hooks.onClosed?.()
        const code = isFatal ? 1 : 0
        // The conversations stop first, within the grace Muse Code is given to close (10 s, five times
        // vscode-languageclient's 2 s for a language server): a backend that hangs must not keep the process alive.
        const grace = delay(RESOURCE_MUSE_CLOSE_GRACE_MS, undefined, { ref: false })
        void Promise.race([session?.close(), grace])
          .catch((error: unknown) => {
            // REPORTED: a conversation that did not stop cleanly is logged; the process ends anyway.
            log.warn(`The panel did not stop cleanly: ${failureForLog(error)}`)
          })
          .finally(() => {
            resolveClosed(code)
          })
      },
    },
    log,
  )
  return { connection, workspace, closed }
}

/** Serves one host until it shuts down (exit 0) or the connection ends otherwise (exit 1). */
export async function runPanel(options: PanelOptions, deps: PanelRuntimeDeps): Promise<number> {
  const host = await createPanelHost(options, deps, {
    onClosed: () => {
      deps.stdin.destroy()
    },
  })
  const { connection } = host
  const { log } = deps
  connection.delivery.connect(streamWriter(connection.delivery, deps.stdout))
  readLines(
    deps.stdin,
    (line) => {
      connection.receive(line)
    },
    () => {
      log.error('MHP_PANEL_TOO_LARGE')
      connection.close(true)
    },
  )
  deps.stdin.once('end', () => {
    // The host went away: after shutdown the connection already ended (exit 0).
    connection.close(!connection.hasShutDown)
  })
  return await host.closed
}
