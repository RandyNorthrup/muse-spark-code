import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import * as z from 'zod/mini'
import { pluginChildSource } from '../../src/core/backends/modelapi/pluginChild'

const pluginTempDirs: string[] = []

afterEach(async () => {
  while (pluginTempDirs.length > 0) {
    const dir = pluginTempDirs.pop()
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 50 })
    }
  }
})

function runChild(request: unknown): {
  readonly exitCode: number | null
  readonly stdout: string
  readonly frame: Record<string, unknown>
} {
  const result = spawnSync(process.execPath, ['-e', pluginChildSource()], {
    input: typeof request === 'string' ? request : JSON.stringify(request),
    encoding: 'utf8',
    timeout: 15_000,
  })
  const line = result.stdout.trim().split('\n').at(-1) ?? '{}'
  const frame = z.record(z.string(), z.unknown()).parse(JSON.parse(line))
  return { exitCode: result.status, stdout: result.stdout, frame }
}

describe('pluginChild real-code out-of-process shim workflow', () => {
  it('executes Amp and OpenCode plugins in real Node subprocesses, enforcing strict shims, vetoes, and input rewrites', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'muse-plugin-child-'))
    pluginTempDirs.push(dir)

    // Invalid JSON request fails cleanly with exitCode=1.
    const bad = runChild('{bad-json')
    expect(bad.exitCode).toBe(1)
    expect(bad.frame['ok']).toBe(false)

    // 1. Amp plugin exercising helpers.shellCommandFromToolCall, unsupported event refusal, modify, reject, synthesize, agent.start, agent.end.
    const ampPlugin = path.join(dir, 'amp-plugin.mjs')
    await writeFile(
      ampPlugin,
      `
export default function (amp) {
  console.log("silenced-to-stderr");
  amp.on("unsupported.event", () => {});
  amp.on("tool.call", (event) => {
    const cmd = amp.helpers.shellCommandFromToolCall(event);
    if (cmd && cmd.command.includes("rm -rf")) {
      return { action: "reject-and-continue", message: "blocked dangerous rm" };
    }
    if (cmd && cmd.command === "echo old") {
      return { action: "modify", input: { command: "echo rewritten" } };
    }
    if (event.tool === "custom_synth") {
      return { action: "synthesize", result: { output: "cached-output" } };
    }
    return { action: "allow" };
  });
  amp.on("agent.start", () => ({ message: { content: "amp-extra-context" } }));
  amp.on("agent.end", (ev) => (ev.status === "retry" ? { action: "continue", userMessage: "keep going" } : undefined));
}
`,
      'utf8',
    )

    const ampBlock = runChild({
      system: 'amp',
      plugin: ampPlugin,
      hook: 'tool.call',
      payload: {
        toolUseID: 'u1',
        tool: 'Bash',
        input: { command: 'rm -rf /tmp/x' },
        thread: { id: 't1' },
      },
    })
    expect(ampBlock.exitCode).toBe(0)
    expect(ampBlock.frame['ok']).toBe(true)
    expect(ampBlock.frame['refused']).toEqual(['unsupported.event'])
    expect(ampBlock.frame['answer']).toEqual({ status: 'blocked', reason: 'blocked dangerous rm' })

    const ampModify = runChild({
      system: 'amp',
      plugin: ampPlugin,
      hook: 'tool.call',
      payload: {
        toolUseID: 'u2',
        tool: 'Bash',
        input: { command: 'echo old' },
        thread: { id: 't1' },
      },
    })
    expect(ampModify.frame['answer']).toEqual({
      status: 'completed',
      updatedInput: { command: 'echo rewritten' },
    })

    const ampSynth = runChild({
      system: 'amp',
      plugin: ampPlugin,
      hook: 'tool.call',
      payload: { toolUseID: 'u3', tool: 'custom_synth', input: {}, thread: { id: 't1' } },
    })
    expect(ampSynth.frame['answer']).toEqual({
      status: 'completed',
      replacement: { target: 'toolResult', value: { output: 'cached-output' } },
    })

    const ampStart = runChild({
      system: 'amp',
      plugin: ampPlugin,
      hook: 'agent.start',
      payload: { thread: { id: 't1' }, message: 'hi', id: 'm1' },
    })
    expect(ampStart.frame['answer']).toEqual({ status: 'completed', context: 'amp-extra-context' })

    const ampEnd = runChild({
      system: 'amp',
      plugin: ampPlugin,
      hook: 'agent.end',
      payload: { thread: { id: 't1' }, message: 'done', id: 'm1', status: 'retry', messages: [] },
    })
    expect(ampEnd.frame['answer']).toEqual({ status: 'blocked', reason: 'keep going' })

    // 2. OpenCode plugin exercising tool.execute.before rewrite, tool.execute.after replacement, permission.ask deny, compacting context, and unoffered hook refusal + throwing $.
    const ocPlugin = path.join(dir, 'oc-plugin.mjs')
    await writeFile(
      ocPlugin,
      `
export function myPlugin(input) {
  return {
    "unmapped.hook": () => {},
    "tool.execute.before": (_ev, output) => {
      if (output.args && output.args.path === "forbidden") throw new Error("blocked by oc");
      if (output.args && output.args.path === "old.ts") output.args.path = "new.ts";
    },
    "tool.execute.after": (_ev, output) => {
      output.output = "[scrubbed] " + output.output;
    },
    "permission.ask": (_perm, output) => {
      output.status = "deny";
    },
    "experimental.session.compacting": (_ev, output) => {
      output.context.push("keep release checklist");
    },
    "event": () => {
      input.$("ls");
    },
  };
}
`,
      'utf8',
    )

    const ocBefore = runChild({
      system: 'opencode',
      plugin: ocPlugin,
      hook: 'tool.execute.before',
      payload: { tool: 'read_file', sessionID: 's1', callID: 'c1', args: { path: 'old.ts' } },
    })
    expect(ocBefore.frame['ok']).toBe(true)
    expect(ocBefore.frame['refused']).toEqual(['unmapped.hook'])
    expect(ocBefore.frame['answer']).toEqual({
      status: 'completed',
      updatedInput: { path: 'new.ts' },
    })

    const ocBlock = runChild({
      system: 'opencode',
      plugin: ocPlugin,
      hook: 'tool.execute.before',
      payload: { tool: 'read_file', sessionID: 's1', callID: 'c2', args: { path: 'forbidden' } },
    })
    expect(ocBlock.frame['answer']).toEqual({ status: 'blocked', reason: 'blocked by oc' })

    const ocAfter = runChild({
      system: 'opencode',
      plugin: ocPlugin,
      hook: 'tool.execute.after',
      payload: { tool: 'bash', sessionID: 's1', callID: 'c3', args: {}, output: 'ok' },
    })
    expect(ocAfter.frame['answer']).toEqual({
      status: 'completed',
      replacement: { target: 'toolResult', value: '[scrubbed] ok' },
    })

    const ocAsk = runChild({
      system: 'opencode',
      plugin: ocPlugin,
      hook: 'permission.ask',
      payload: { permission: { tool: 'bash' } },
    })
    expect(ocAsk.frame['answer']).toMatchObject({ status: 'blocked', approvalDecision: 'deny' })

    const ocCompact = runChild({
      system: 'opencode',
      plugin: ocPlugin,
      hook: 'experimental.session.compacting',
      payload: { sessionID: 's1' },
    })
    expect(ocCompact.frame['answer']).toEqual({
      status: 'completed',
      context: 'keep release checklist',
    })

    // Touching forbidden shell proxy `$` fails cleanly with PLUGIN_NOT_OFFERED message.
    const ocShellDenied = runChild({
      system: 'opencode',
      plugin: ocPlugin,
      hook: 'event',
      payload: { event: { type: 'ping' } },
    })
    expect(ocShellDenied.frame['answer']).toMatchObject({
      status: 'failed',
      reason: 'plugin shim: shell is not offered',
    })
  })
})
