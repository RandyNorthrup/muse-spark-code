import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Duplex } from 'node:stream'
import * as z from 'zod/mini'
import {
  PipeRelay,
  windowsVaultPipeName,
  type PipeRelayChild,
} from '../../../src/runtime/vault/windowsPipeRelay'
import { WINDOWS_VAULT_HOOK_TIMEOUT_MS } from '../helpers/fixtureBudget'
import {
  awaitFixtureMessage,
  bundleFixtureChild,
  sweepFixtureChildren,
  trackFixtureChild,
} from '../helpers/vault/fixtureChildren'
import {
  WINDOWS_VAULT_PIPE_FRAME,
  WINDOWS_VAULT_PIPE_HEADER_BYTES,
  WINDOWS_VAULT_PIPE_ID_OFFSET,
  WINDOWS_VAULT_PIPE_LENGTH_OFFSET,
  WINDOWS_VAULT_PIPE_RELAY_VERSION,
  isVaultPipeServerTrusted,
  windowsVaultPipeNameSchema,
  windowsVaultPipeServerResultSchema,
} from '../../../src/core/vault/broker/windowsPipe'
import { UI_TEXT } from '../../../src/shared/constants'

const EXAMPLE_PID = 4242
const STARTED_AT = 1_700_000_000_000
const EXAMPLE_EXE = String.raw`C:\Windows\System32\peer.exe`
const NEVER_OPENED_CONNECTION_ID = 99

function relayFrame(type: number, id: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(WINDOWS_VAULT_PIPE_HEADER_BYTES)
  header[0] = type
  header.writeUInt32BE(id, WINDOWS_VAULT_PIPE_ID_OFFSET)
  header.writeUInt32BE(payload.length, WINDOWS_VAULT_PIPE_LENGTH_OFFSET)
  return Buffer.concat([header, payload])
}

function noopRelayChild(): PipeRelayChild {
  return {
    stdin: {
      write: () => undefined,
      end: () => undefined,
    },
    stdout: { on: () => undefined },
    stderr: { on: () => undefined },
    on: () => undefined,
  }
}

function relayStop(): Promise<void> {
  return Promise.resolve()
}

describe('Windows pipe relay', () => {
  it('minted pipe names match the contract and never repeat', () => {
    expect(windowsVaultPipeNameSchema.safeParse(windowsVaultPipeName()).success).toBe(true)
    expect(windowsVaultPipeName()).not.toBe(windowsVaultPipeName())
  })

  it('the server trust predicate matches everything the OS reported', () => {
    const ownerSid = 'S-1-5-21-1-2-3-1001'
    const answer = windowsVaultPipeServerResultSchema.parse({
      v: 1,
      id: 1,
      result: 'ok',
      ownerSid,
      server: {
        v: 1,
        processId: EXAMPLE_PID,
        userId: ownerSid,
        startedAt: STARTED_AT,
        executable: EXAMPLE_EXE,
        remote: false,
        ownerOnlyDacl: true,
      },
    })
    expect(isVaultPipeServerTrusted(answer, ownerSid)).toBe(true)
    expect(isVaultPipeServerTrusted(answer, 'S-1-5-21-9-9-9-9999')).toBe(false)
    expect(isVaultPipeServerTrusted({ ...answer, result: 'refused', server: null }, ownerSid)).toBe(
      false,
    )
    expect(
      isVaultPipeServerTrusted({ ...answer, server: { ...answer.server, remote: true } }, ownerSid),
    ).toBe(false)
    expect(
      isVaultPipeServerTrusted(
        { ...answer, server: { ...answer.server, ownerOnlyDacl: false } },
        ownerSid,
      ),
    ).toBe(false)
  })

  it('drops late Data and End frames for closed connections while failing closed on never-opened or reused ids', async () => {
    const ownerSid = 'S-1-5-21-1-2-3-1001'
    const pipe = windowsVaultPipeName()
    const relay = new PipeRelay(noopRelayChild(), relayStop, 'serve', pipe)
    const ready = relay.awaitReady()
    relay.onStdout(
      relayFrame(
        WINDOWS_VAULT_PIPE_FRAME.ready,
        0,
        Buffer.from(JSON.stringify({ v: WINDOWS_VAULT_PIPE_RELAY_VERSION, pipe, ownerSid })),
      ),
    )
    await ready

    const accepted: Duplex[] = []
    relay.listen(pipe, (socket) => {
      accepted.push(socket)
    })

    const clientFrame = Buffer.from(
      JSON.stringify({
        v: WINDOWS_VAULT_PIPE_RELAY_VERSION,
        processId: EXAMPLE_PID,
        userId: ownerSid,
        startedAt: STARTED_AT,
        executable: EXAMPLE_EXE,
        remote: false,
        ownerOnlyDacl: true,
      }),
    )
    relay.onStdout(relayFrame(WINDOWS_VAULT_PIPE_FRAME.open, 1, clientFrame))
    relay.onStdout(relayFrame(WINDOWS_VAULT_PIPE_FRAME.open, 2, clientFrame))
    expect(accepted).toHaveLength(2)

    const [first, second] = accepted
    if (first === undefined || second === undefined) throw new Error('missing relayed sockets')

    const received: string[] = []
    second.on('data', (chunk: Buffer) => {
      received.push(chunk.toString('utf8'))
    })
    second.on('error', () => undefined)

    // Broker destroys connection 1 while helper ReadPump still has Data(1) and End(1) in flight.
    const closed = once(first, 'close')
    first.destroy()
    await closed

    relay.onStdout(relayFrame(WINDOWS_VAULT_PIPE_FRAME.data, 1, Buffer.from('late-bytes', 'utf8')))
    relay.onStdout(relayFrame(WINDOWS_VAULT_PIPE_FRAME.end, 1, Buffer.alloc(0)))
    relay.onStdout(relayFrame(WINDOWS_VAULT_PIPE_FRAME.data, 2, Buffer.from('still-live', 'utf8')))
    expect(received).toEqual(['still-live'])
    expect(second.destroyed).toBe(false)

    // A never-opened connection id fails the relay closed and tears down live connections.
    relay.onStdout(
      relayFrame(
        WINDOWS_VAULT_PIPE_FRAME.data,
        NEVER_OPENED_CONNECTION_ID,
        Buffer.from('forged', 'utf8'),
      ),
    )
    expect(second.destroyed).toBe(true)
    expect(() =>
      relay.query(WINDOWS_VAULT_PIPE_FRAME.process, {
        v: WINDOWS_VAULT_PIPE_RELAY_VERSION,
        processId: EXAMPLE_PID,
      }),
    ).toThrow(UI_TEXT.vault.noAccess)

    // Reusing an already-opened connection id also fails closed.
    const reuseRelay = new PipeRelay(noopRelayChild(), relayStop, 'serve', pipe)
    const reuseReady = reuseRelay.awaitReady()
    reuseRelay.onStdout(
      relayFrame(
        WINDOWS_VAULT_PIPE_FRAME.ready,
        0,
        Buffer.from(JSON.stringify({ v: WINDOWS_VAULT_PIPE_RELAY_VERSION, pipe, ownerSid })),
      ),
    )
    await reuseReady
    const reuseAccepted: Duplex[] = []
    reuseRelay.listen(pipe, (socket) => {
      socket.on('error', () => undefined)
      reuseAccepted.push(socket)
    })
    reuseRelay.onStdout(relayFrame(WINDOWS_VAULT_PIPE_FRAME.open, 1, clientFrame))
    const reuseClosed = once(reuseAccepted[0]!, 'close')
    reuseAccepted[0]!.destroy()
    await reuseClosed
    reuseRelay.onStdout(relayFrame(WINDOWS_VAULT_PIPE_FRAME.open, 1, clientFrame))
    expect(() =>
      reuseRelay.query(WINDOWS_VAULT_PIPE_FRAME.process, {
        v: WINDOWS_VAULT_PIPE_RELAY_VERSION,
        processId: EXAMPLE_PID,
      }),
    ).toThrow(UI_TEXT.vault.noAccess)
  })
})

const builtSchema = z.strictObject({
  built: z.literal(true),
  ownerSid: z.string().check(z.minLength(1)),
})
const resultsSchema = z.strictObject({
  results: z.strictObject({
    echo: z.string(),
    echoAgain: z.string(),
    missedDials: z.number(),
    missedInspections: z.number(),
    serverResult: z.string(),
    serverOwnerSid: z.string(),
    // The helper's whole server answer: the trust predicate runs against
    // what the helper really reported, never a weakened reading of it.
    server: windowsVaultPipeServerResultSchema,
    processResult: z.string(),
    processId: z.union([z.number(), z.null()]),
    processUserId: z.union([z.string(), z.null()]),
    serverClosed: z.literal(true),
  }),
})

// The relay speaks the real MuseSparkVaultPipe helper, which only runs on
// Windows: this suite builds that binary and proves serve, echo, owner-only
// files and identity reads against it on Windows CI, and skips elsewhere
// with this reason (no invented helper stands in for it).
const fixture = { root: '', ownerSid: '' }
const children = new Set<ChildProcess>()
describe.skipIf(process.platform !== 'win32')('Windows pipe relay against the real helper', () => {
  beforeAll(async () => {
    fixture.root = await mkdtemp(path.join(tmpdir(), 'vs-piperelay-'))
    const bundle = path.join(fixture.root, 'pipeRelayChild.cjs')
    await bundleFixtureChild('test/unit/helpers/vault/windowsPipeRelayChild.ts', bundle)
    const systemRoot = process.env['SystemRoot']
    if (!systemRoot) throw new Error('SystemRoot names the Windows system root')
    const workDir = path.join(fixture.root, 'work')
    await mkdir(workDir, { recursive: true })
    // The helper build prepares its storage dir in place: it must exist,
    // or the build falls back to the shared temp tree (and leaks the helper
    // there instead of under this fixture root).
    await mkdir(path.join(fixture.root, 'helper'), { recursive: true })
    const child = spawn(
      process.execPath,
      [
        bundle,
        JSON.stringify({
          storageDir: path.join(fixture.root, 'helper'),
          systemRoot,
          slotSource: path.resolve('native/windows/MuseSparkVault.cs'),
          pipeSource: path.resolve('native/windows/MuseSparkVaultPipe.cs'),
          workDir,
          pipe: windowsVaultPipeName(),
        }),
      ],
      { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] },
    )
    const errors = trackFixtureChild(children, child)
    // The C# compile is slow; the hook budget covers the build, never the
    // test. A child that dies building fails fast with its diagnostics.
    const built = await awaitFixtureMessage(child, errors)
    if ('diagnostics' in built)
      throw new Error(`relay fixture exited while building: ${built.diagnostics}`)
    const report = builtSchema.parse(built.message[0])
    fixture.ownerSid = report.ownerSid
  }, WINDOWS_VAULT_HOOK_TIMEOUT_MS)
  afterAll(() => sweepFixtureChildren(children, fixture.root))

  it('relays a connection, echoes bytes and answers file and identity queries', async () => {
    const [child] = [...children]
    if (child === undefined) throw new Error('relay fixture is not running')
    if (child.stdout === null || child.stderr === null)
      throw new Error('missing fixture diagnostic pipes')
    const errors: Buffer[] = []
    child.stderr.on('data', (bytes: Buffer) => {
      errors.push(bytes)
    })
    child.send('run')
    const finished = await awaitFixtureMessage(child, errors)
    if ('diagnostics' in finished)
      throw new Error(`relay fixture exited during the run: ${finished.diagnostics}`)
    const report = resultsSchema.parse(finished.message[0])
    // Every value below comes from the helper or the OS: the echo round
    // trip, the server's own owner SID against the relay's, the trust
    // predicate against the helper's real server answer (an `ok` with
    // `ownerOnlyDacl: false` fails here, as the dial would refuse it),
    // and the examined process against this fixture child.
    expect(report.results.echo).toBe('hello-relay')
    // Bytes the server wrote after its client went away left the helper
    // serving: the queries after them were answered and a new client echoed.
    expect(report.results.echoAgain).toBe('hello-again')
    // Clients that came and went at once never left the pipe without an
    // instance: every dial of the waves connected, and every server
    // inspection beside them found the pipe.
    const { missedDials, missedInspections } = report.results
    expect({ missedDials, missedInspections }).toEqual({ missedDials: 0, missedInspections: 0 })
    expect(report.results.serverResult).toBe('ok')
    expect(report.results.serverOwnerSid).toBe(fixture.ownerSid)
    expect(isVaultPipeServerTrusted(report.results.server, fixture.ownerSid)).toBe(true)
    expect(report.results.processResult).toBe('ok')
    expect(report.results.processId).toBe(child.pid)
    expect(report.results.processUserId).toBe(fixture.ownerSid)
    child.send('stop')
    const [code] = await once(child, 'exit')
    children.delete(child)
    expect(code).toBe(0)
  })
})
