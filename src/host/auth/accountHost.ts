// Muse Code's experimental account methods on a short-lived `muse serve`
// that owns no conversation (M55; PLAN.md D26, 2026-09-27): the device
// sign-in, `account/read` (which credential the CLI would use) and
// `account/logout`. The chat host is not started with `experimentalApi`, so
// these always get a process of their own, closed when they finish. The
// extension never sends its Model API key to it, and never keeps, logs or
// shows the account's `label` (an e-mail address) or `avatarUrl`.

// Type-only through the SDK's own module (see museCodeBackendManager.ts):
// activation never value-imports the package root.
import type { Connection } from '@muse-code/sdk/dist/src/connection/connection.js'
import * as z from 'zod/mini'
import { admitResource, resourceWindowsJob } from '../../core/resources/admission'
import { environmentValue } from '../../core/execGuard'
import { spawnResourceConnection } from '../resources/museResourceLaunch'
import { wireWordForLog } from '../../core/logging'
import { unlessAborted, withDeadline } from '../../core/timeouts'
import {
  MSP_CLIENT_NAME,
  MSP_HANDSHAKE_TIMEOUT_MS,
  MUSE_ACCOUNT_LOGOUT,
  MUSE_ACCOUNT_READ,
  MUSE_ACCOUNT_STATES,
  MUSE_NO_SESSION_LOG_ARG,
  MUSE_SERVE_ARGS,
} from '../../shared/constants'
import type { MuseCodeBackendManager } from '../backend/museCodeBackendManager'
import type { Logger } from '../logger'

// `AccountState` as captured (1.3.0 and 1.4.0): `label` and `avatarUrl` are
// not in the schema, so parsing drops them.
const accountStateSchema = z.object({
  state: z.string(),
  credentialRequired: z.boolean(),
})

export type AccountState = z.infer<typeof accountStateSchema>

export interface AccountSession {
  /** `closed` settles when the host's output ends: it exited or died. */
  readonly connection: Pick<Connection, 'request' | 'onNotification' | 'closed'>
  readonly close: () => Promise<unknown>
}

/** Starts one short-lived host; `signal` cancels the start. */
export type ConnectAccountHost = (signal: AbortSignal) => Promise<AccountSession>

/** The error's name only: a CLI message can carry a path or an account. */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error'
}

/** Closes a short-lived account host without letting a forced teardown mask its outcome or error. */
export async function closeAccountHost(
  close: () => Promise<unknown>,
  log: Logger,
  label = 'The Muse Code account host',
): Promise<void> {
  try {
    await close()
  } catch (error: unknown) {
    log.warn(`${label} did not close cleanly: ${errorName(error)}`)
  }
}

/** Whether a stored credential (a sign-in or a key the CLI saved) is the one in use. */
export function isStoredSignIn(account: AccountState): boolean {
  return (
    account.state === MUSE_ACCOUNT_STATES.accountLogin ||
    account.state === MUSE_ACCOUNT_STATES.apiKey
  )
}

/**
The answer every captured `account/read` after a sign-out gave
(docs/certification/sign-in-detection.md). Nothing else counts as signed
out: `envKey` masks the stored lane, and other answers were never
captured (AGENTS.md rule 13, the review of PR #49).
*/
export function isCapturedSignedOut(account: AccountState): boolean {
  return account.state === MUSE_ACCOUNT_STATES.loggedOut && account.credentialRequired
}

type AccountConnection = AccountSession['connection']

/** An account method's `AccountState` answer; undefined when it failed or came in another shape. */
async function requestAccount(
  connection: Pick<AccountConnection, 'request'>,
  method: string,
  log: Logger,
): Promise<AccountState | undefined> {
  try {
    const result = accountStateSchema.safeParse(
      await withDeadline(
        connection.request(method, {}),
        MSP_HANDSHAKE_TIMEOUT_MS,
        `Muse Code did not answer ${method} in time`,
      ),
    )
    return result.success ? result.data : undefined
  } catch (error: unknown) {
    // The host failed or did not answer in time: it said nothing, which is
    // not a state. Anything that is not an error keeps its kind.
    // read-state: cert TBL-03. "Cannot say" reads as unsigned-in here; the
    // sign-in gate re-asks rather than releasing anything on it. The kind
    // reaches the record; the words carry nothing raw.
    if (!(error instanceof Error)) throw error
    log.warn(`Muse Code did not answer ${method}: ${wireWordForLog(errorName(error))}`)
    return undefined
  }
}

/** `account/read` on an open host; undefined when the host cannot say. */
export async function readAccountState(
  connection: AccountConnection,
  log: Logger,
): Promise<AccountState | undefined> {
  return await requestAccount(connection, MUSE_ACCOUNT_READ, log)
}

/**
`use` on one short-lived host, closed afterwards; `fallback` when it
cannot start, or once `ended` aborts (the window closing), which closes
the host at once instead of waiting for its answer.
*/
async function onAccountHost<T>(
  connect: ConnectAccountHost,
  log: Logger,
  ended: AbortSignal,
  fallback: T,
  use: (connection: AccountConnection) => Promise<T>,
): Promise<T> {
  let session: AccountSession
  try {
    session = await connect(ended)
  } catch (error: unknown) {
    // A host that cannot start answers with the fallback. Anything that is
    // not an error keeps its kind.
    if (!(error instanceof Error)) throw error
    log.warn(`The Muse Code account host could not start: ${wireWordForLog(errorName(error))}`)
    return fallback
  }
  try {
    return (await unlessAborted(use(session.connection), ended)) ?? fallback
  } finally {
    await closeAccountHost(session.close, log)
  }
}

/** One short-lived host asked `account/read`; undefined when it could not start or say. */
export async function probeAccount(
  connect: ConnectAccountHost,
  log: Logger,
  ended: AbortSignal,
): Promise<AccountState | undefined> {
  return await onAccountHost(connect, log, ended, undefined, (connection) =>
    readAccountState(connection, log),
  )
}

/**
MSP `account/logout` on a short-lived host, confirmed by `account/read`:
`confirmed` only on the captured signed-out answer; `unconfirmed` when the
host could not start or refused, or answered anything else: a stored
credential, `envKey` (`META_API_KEY`, which no logout can unset, masks
the stored lane), or a state never captured.
*/
export async function logOutAccount(
  connect: ConnectAccountHost,
  log: Logger,
  ended: AbortSignal,
): Promise<'confirmed' | 'unconfirmed'> {
  return await onAccountHost<'confirmed' | 'unconfirmed'>(
    connect,
    log,
    ended,
    'unconfirmed',
    async (connection) => {
      const answer = await requestAccount(connection, MUSE_ACCOUNT_LOGOUT, log)
      const after = answer === undefined ? undefined : await readAccountState(connection, log)
      // The state word only, and only in the shape of one: its vocabulary
      // is open (the review of PR #49).
      if (after === undefined || !isCapturedSignedOut(after)) {
        log.warn(
          after?.state === MUSE_ACCOUNT_STATES.envKey
            ? 'Muse Code runs on META_API_KEY, which hides whether account/logout cleared the stored sign-in'
            : `Muse Code did not confirm account/logout (${after === undefined ? 'no answer' : wireWordForLog(after.state)})`,
        )
        return 'unconfirmed'
      }
      log.info(`Muse Code signed out through account/logout (now ${after.state})`)
      return 'confirmed'
    },
  )
}

/**
The window's short-lived `account/read` and `account/logout` hosts, which
end together when it closes (the review of PR #49): a probe still waiting,
or one Cancel left behind, is closed rather than left running, and none
starts afterwards.
*/
export class AccountHosts {
  private readonly windowClosing = new AbortController()

  public constructor(
    private readonly connect: ConnectAccountHost,
    private readonly log: Logger,
  ) {}

  public async probe(): Promise<AccountState | undefined> {
    return await probeAccount(this.connect, this.log, this.windowClosing.signal)
  }

  public async logOut(): Promise<'confirmed' | 'unconfirmed'> {
    return await logOutAccount(this.connect, this.log, this.windowClosing.signal)
  }

  public close(): void {
    this.windowClosing.abort()
  }
}

/**
The short-lived account host owns no conversation or session (M55, D26), so it
runs memory-only (`--no-session-log`, supported since Muse Code 1.3.0): it
touches no session log on disk and exits cleanly on stdin EOF on Windows Muse
Code 1.4.28+ instead of waiting out the 30 s shutdown deadline.
*/
export function accountServeArguments(args: readonly string[]): readonly string[] {
  if (args.includes(MUSE_NO_SESSION_LOG_ARG)) {
    return args
  }
  const serveIndex = args.indexOf(MUSE_SERVE_ARGS[0])
  return serveIndex === -1
    ? args
    : [...args.slice(0, serveIndex + 1), MUSE_NO_SESSION_LOG_ARG, ...args.slice(serveIndex + 1)]
}

/** Start a dedicated experimental MSP process. Keep it separate from chat. */
export async function connectAccountSession(
  backend: MuseCodeBackendManager,
  extensionVersion: string,
  log: Logger,
  workspaceRoot: string | undefined,
  signal: AbortSignal,
): Promise<AccountSession> {
  const isAborted = () => signal.aborted
  if (isAborted()) {
    throw new Error('The Muse Code account host was cancelled')
  }
  backend.invalidateLaunch()
  const resolution = backend.resolveLaunch()
  if (!resolution.ok) {
    throw new Error(resolution.reason)
  }
  await backend.admitWorkspaceHost()
  if (isAborted()) {
    throw new Error('The Muse Code account host was cancelled')
  }
  // Loaded before the lease is taken: a bundle that will not load must
  // refuse without holding resource admission.
  const bundle = backend.museCodeBundle()
  const resource = await admitResource('museServe', signal)
  const env = backend.childEnvironment()
  let isStderrReported = false
  const handshake = await spawnResourceConnection(
    bundle.spawnMspConnection,
    {
      command: resolution.launch.command,
      args: accountServeArguments(resolution.launch.args),
      ...(workspaceRoot !== undefined && { cwd: workspaceRoot }),
      env,
      refuseDeclaredBreakingSchema: true,
      onStderr: () => {
        if (isStderrReported) return
        log.warn('The Muse Code account host wrote to stderr')
        isStderrReported = true
      },
    },
    resource,
    async () => {
      const job = await resourceWindowsJob()
      return job?.assemblyPath
    },
    environmentValue(env, process.platform, 'SystemRoot'),
    async () => {
      await backend.admitWorkspaceHost()
      if (isAborted()) throw new Error('The Muse Code account host was cancelled')
    },
  )
  try {
    // Not `Promise.withResolvers`, which Node 20 lacks (PLAN.md M62).
    const spawned = await unlessAborted(
      withDeadline(
        handshake.initialize({
          clientInfo: { name: MSP_CLIENT_NAME, version: extensionVersion },
          capabilities: { experimentalApi: true, userInputDialogs: false },
        }),
        MSP_HANDSHAKE_TIMEOUT_MS,
        'The Muse Code account host did not start in time',
      ),
      signal,
    )
    if (spawned === undefined || isAborted()) {
      throw new Error('The Muse Code account host was cancelled')
    }
    if (!spawned.initializeResult.experimentalApi) {
      throw new Error('This Muse Code version does not offer its account methods')
    }
    return { connection: spawned.connection, close: () => spawned.close() }
  } catch (error: unknown) {
    await closeAccountHost(() => handshake.close(), log)
    throw error
  }
}
