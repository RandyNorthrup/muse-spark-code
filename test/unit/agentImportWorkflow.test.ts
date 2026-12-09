// Real-file coverage of scanAgentImports, planImportApply, applyImportWrites,
// exposure guards, and copyForCurrentFile over all non-plugin agent sources.

import { execFile } from 'node:child_process'
import { mkdtempSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { chmod, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyImportWrites,
  copyForCurrentFile,
  exposureRefusal,
  importDisplayPath,
  importErrorCode,
  importExposure,
  planImportApply,
  scanAgentImports,
  type ImportCandidate,
  type ImportDestinations,
  type ImportPlanState,
  type ImportScanInput,
} from '../../src/core/import/agentImport'
import { fileImportIo, fileImportWriter, isPathPresent } from '../../src/host/importIo'
import {
  AGENT_IMPORT_ROOT_CHANGED_CODE,
  RULES_FILE_MAX_BYTES,
  UI_TEXT,
  type AgentImportSource,
} from '../../src/shared/constants'
import { removeFolder } from './helpers/temporaryFolders'

const runGit = promisify(execFile)

const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) {
    await removeFolder(root)
  }
})

interface WorkspaceFixture {
  readonly root: string
  readonly homeDir: string
  readonly workspaceRoot: string
  readonly personalRoot: string
  readonly museSettingsFile: string
}

function writeTree(base: string, files: Readonly<Record<string, string>>): void {
  mkdirSync(base, { recursive: true })
  for (const [relative, content] of Object.entries(files)) {
    const target = path.join(base, relative)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, content, 'utf8')
  }
}

function createFixture(
  homeFiles: Readonly<Record<string, string>>,
  workspaceFiles: Readonly<Record<string, string>>,
): WorkspaceFixture {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'muse-agent-import-')))
  roots.push(root)
  const homeDir = path.join(root, 'home')
  const workspaceRoot = path.join(root, 'workspace')
  const personalRoot = path.join(homeDir, '.config', 'muse')
  const museSettingsFile = path.join(personalRoot, 'settings.json')
  writeTree(homeDir, homeFiles)
  writeTree(workspaceRoot, workspaceFiles)
  mkdirSync(personalRoot, { recursive: true })
  return { root, homeDir, workspaceRoot, personalRoot, museSettingsFile }
}

function scanInput(
  fixture: WorkspaceFixture,
  sources: readonly AgentImportSource[],
  overrides: Partial<ImportScanInput> = {},
): ImportScanInput {
  return {
    io: fileImportIo,
    platform: process.platform,
    homeDir: fixture.homeDir,
    claudeConfigDir: undefined,
    codexHome: undefined,
    workspaceRoot: fixture.workspaceRoot,
    isWorkspaceTrusted: () => true,
    isActive: () => true,
    sources,
    ...overrides,
  }
}

async function destinationsFor(fixture: WorkspaceFixture): Promise<ImportDestinations> {
  return {
    platform: process.platform,
    homeDir: fixture.homeDir,
    workspaceRoot: fixture.workspaceRoot,
    workspaceIdentity: await fileImportWriter.identifyRoot(fixture.workspaceRoot),
    personalRoot: fixture.personalRoot,
    museSettingsFile: fixture.museSettingsFile,
  }
}

function planState(overrides: Partial<ImportPlanState> = {}): ImportPlanState {
  return {
    io: fileImportIo,
    isPresent: isPathPresent,
    rulesFile: { status: 'missing' },
    museSettings: { status: 'missing' },
    hooksFile: 'missing',
    ...overrides,
  }
}

const VALID_AGENT = [
  '---',
  'name: reviewer',
  'description: Reviews pull requests',
  'tools: read_file, list_files',
  'model: muse-spark-1.3',
  'effort: medium',
  'permission-mode: plan',
  '---',
  'Check every boundary.',
].join('\n')

const UNSUPPORTED_AGENT = [
  '---',
  'name: exotic',
  'description: Uses unknown field',
  'unknown-guard: strict',
  '---',
  'Do something custom.',
].join('\n')

const VALID_COMMAND = [
  '---',
  'description: Run release verification',
  'argument-hint: <target>',
  '---',
  'Verify the release artifacts.',
].join('\n')

const UNSUPPORTED_COMMAND = [
  '---',
  'description: Has extra front matter',
  'allowed-tools: Bash',
  '---',
  'Run checks.',
].join('\n')

const CLINE_SCRIPT_NAME = process.platform === 'win32' ? 'PreToolUse.ps1' : 'PreToolUse'

describe('scanAgentImports across sources', () => {
  it('scans Claude Code user and project state, hooks, agents, commands, and rules', async () => {
    const fixture = createFixture(
      {
        '.claude/settings.json': JSON.stringify({
          hooks: {
            PreToolUse: [
              {
                matcher: 'Bash',
                hooks: [{ type: 'command', command: 'echo guard' }],
              },
            ],
            TaskCompleted: [
              {
                hooks: [{ type: 'command', command: 'echo task-done' }],
              },
            ],
          },
        }),
        '.claude/agents/sub/reviewer.md': VALID_AGENT,
        '.claude/agents/bad.md': UNSUPPORTED_AGENT,
        '.claude/agents/empty.md': '---\nname: empty\n---\n',
        '.claude/commands/ops/deploy.md': VALID_COMMAND,
        '.claude/commands/bad.md': UNSUPPORTED_COMMAND,
        '.claude/CLAUDE.md': 'Personal coding guidelines.',
      },
      {
        '.mcp.json': JSON.stringify({
          mcpServers: {
            repoTool: { command: 'node', args: ['tool.js'] },
          },
        }),
        '.claude/settings.json': JSON.stringify({
          hooks: {
            PostToolUse: [
              {
                matcher: 'Edit',
                hooks: [{ type: 'command', command: 'echo post' }],
              },
            ],
          },
        }),
        '.claude/settings.local.json': JSON.stringify({
          hooks: {
            Stop: [{ hooks: [{ type: 'command', command: 'echo stop' }] }],
          },
        }),
        '.claude/agents/team.md': VALID_AGENT,
        '.claude/commands/check.md': VALID_COMMAND,
        'CLAUDE.md': 'Workspace root guidelines.',
        '.claude/CLAUDE.md': 'Nested Claude guidelines.',
      },
    )
    // Plant .claude.json with both user and local-project MCP servers.
    writeFileSync(
      path.join(fixture.homeDir, '.claude.json'),
      JSON.stringify({
        mcpServers: {
          userStdio: { command: 'npx', args: ['-y', 'demo-mcp'] },
          disabledOne: { command: 'npx', enabled: false },
        },
        projects: {
          [fixture.workspaceRoot]: {
            mcpServers: {
              localHttp: { type: 'http', url: 'https://example.test/mcp' },
            },
          },
        },
      }),
      'utf8',
    )

    const scan = await scanAgentImports(scanInput(fixture, ['claudeCode']))

    const byKey = new Map(
      scan.candidates.map((candidate) => [
        `${candidate.origin}:${candidate.kind}:${candidate.label}`,
        candidate,
      ]),
    )
    expect(byKey.get('user:mcpServer:userStdio')?.target).toMatchObject({
      kind: 'server',
      name: 'userStdio',
    })
    expect(byKey.get('user:mcpServer:localHttp')?.target).toMatchObject({
      kind: 'server',
      name: 'localHttp',
    })
    expect(byKey.get('user:mcpServer:disabledOne')?.target).toEqual({
      kind: 'none',
      reason: 'disabled',
    })
    expect(byKey.get('project:mcpServer:repoTool')?.target).toEqual({
      kind: 'none',
      reason: 'projectServer',
    })
    expect(byKey.get('user:hook:PreToolUse')?.target).toMatchObject({
      kind: 'hook',
      file: 'settings',
    })
    expect(byKey.get('user:hook:TaskCompleted')?.target).toMatchObject({
      kind: 'hook',
      file: 'sparkUser',
    })
    expect(byKey.get('project:hook:PostToolUse')?.target).toMatchObject({
      kind: 'hook',
      file: 'hooks',
    })
    expect(byKey.get('project:hook:Stop')?.target).toMatchObject({
      kind: 'hook',
      file: 'hooks',
    })
    expect(byKey.get('user:agent:sub/reviewer')?.target).toMatchObject({
      kind: 'file',
      root: 'agents',
      scope: 'user',
      relativePath: 'sub-reviewer/AGENT.md',
    })
    expect(byKey.get('user:agent:exotic')?.target).toEqual({
      kind: 'none',
      reason: 'unsupported',
    })
    expect(byKey.get('user:command:ops/deploy')?.target).toMatchObject({
      kind: 'file',
      root: 'skills',
      scope: 'user',
      relativePath: 'ops-deploy/SKILL.md',
    })
    expect(byKey.get('user:command:bad')?.target).toEqual({
      kind: 'none',
      reason: 'unsupported',
    })
    expect(byKey.get('user:rules:CLAUDE.md')?.target).toEqual({
      kind: 'none',
      reason: 'userRules',
    })
    const projectRules = scan.candidates.filter(
      (candidate) => candidate.origin === 'project' && candidate.kind === 'rules',
    )
    expect(projectRules).toHaveLength(2)
    expect(projectRules.every((candidate) => candidate.target.kind === 'rules')).toBe(true)
    // Duplicate ids receive numeric suffixes (two project rules share label CLAUDE.md).
    expect(new Set(scan.candidates.map((candidate) => candidate.id)).size).toBe(
      scan.candidates.length,
    )
    expect(scan.warnings.some((warning) => warning.includes('holds nothing'))).toBe(true)
  })

  it('respects Claude disableAllHooks, custom CLAUDE_CONFIG_DIR, and warns on relative env var', async () => {
    const fixture = createFixture(
      {
        'custom-claude/.claude.json': 'not json',
        'custom-claude/settings.json': JSON.stringify({
          disableAllHooks: true,
          hooks: {
            PreToolUse: [{ hooks: [{ type: 'command', command: 'echo off' }] }],
          },
        }),
      },
      {},
    )
    const custom = await scanAgentImports(
      scanInput(fixture, ['claudeCode'], {
        claudeConfigDir: path.join(fixture.homeDir, 'custom-claude'),
      }),
    )
    expect(custom.candidates.find((c) => c.kind === 'hook')?.target).toEqual({
      kind: 'none',
      reason: 'disabled',
    })
    expect(custom.warnings.some((warning) => warning.includes('Claude Code state file'))).toBe(true)

    const relative = await scanAgentImports(
      scanInput(fixture, ['claudeCode'], { claudeConfigDir: 'relative/path' }),
    )
    expect(relative.warnings.some((warning) => warning.includes('CLAUDE_CONFIG_DIR'))).toBe(true)
  })

  it('scans Codex config.toml, hooks.json, prompts, rules, notify refusal, and hooks=false switch', async () => {
    const fixture = createFixture(
      {
        '.codex/config.toml': [
          'notify = ["echo", "done"]',
          '',
          '[mcp_servers.docs]',
          'command = "npx"',
          'args = ["-y", "docs-mcp"]',
          '',
          '[hooks]',
          '[[hooks.Stop]]',
          '[[hooks.Stop.hooks]]',
          'type = "command"',
          'command = "echo stop"',
        ].join('\n'),
        '.codex/hooks.json': JSON.stringify({
          hooks: {
            PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo pre' }] }],
          },
        }),
        '.codex/prompts/audit.md': VALID_COMMAND,
        '.codex/AGENTS.md': 'User Codex rules.',
      },
      {
        '.codex/config.toml': ['[mcp_servers.repo]', 'url = "https://example.test/codex"'].join(
          '\n',
        ),
        '.codex/hooks.json': 'not json',
      },
    )

    const scan = await scanAgentImports(scanInput(fixture, ['codex']))
    expect(
      scan.candidates.find((c) => c.kind === 'mcpServer' && c.label === 'docs')?.target,
    ).toMatchObject({ kind: 'server', name: 'docs' })
    expect(
      scan.candidates.find((c) => c.kind === 'mcpServer' && c.label === 'repo')?.target,
    ).toEqual({ kind: 'none', reason: 'projectServer' })
    expect(scan.candidates.find((c) => c.kind === 'hook' && c.label === 'notify')?.target).toEqual({
      kind: 'none',
      reason: 'notify',
    })
    expect(
      scan.candidates.find((c) => c.kind === 'hook' && c.label === 'Stop')?.target,
    ).toMatchObject({ kind: 'hook', file: 'settings' })
    expect(
      scan.candidates.find((c) => c.kind === 'hook' && c.label === 'PreToolUse')?.target,
    ).toMatchObject({ kind: 'hook', file: 'settings' })
    expect(scan.candidates.find((c) => c.kind === 'command')?.target).toMatchObject({
      kind: 'file',
      root: 'skills',
    })
    expect(scan.candidates.find((c) => c.kind === 'rules')?.target).toEqual({
      kind: 'none',
      reason: 'userRules',
    })
    expect(scan.warnings.some((warning) => warning.includes('Codex hooks file'))).toBe(true)

    const disabledFixture = createFixture(
      {
        '.codex/config.toml': '[features]\nhooks = false\n',
        '.codex/hooks.json': JSON.stringify({
          hooks: {
            Stop: [{ hooks: [{ type: 'command', command: 'echo stopped' }] }],
          },
        }),
      },
      { '.codex/config.toml': 'invalid = [' },
    )
    const disabled = await scanAgentImports(scanInput(disabledFixture, ['codex']))
    // Malformed project config.toml marks codex switch state unreadable, turning hooks unreadable.
    expect(disabled.candidates.find((c) => c.kind === 'hook')?.target).toEqual({
      kind: 'none',
      reason: 'unreadable',
    })
    expect(disabled.warnings.some((warning) => warning.includes('Codex configuration'))).toBe(true)
  })

  it('scans Cursor, Gemini, Copilot, Windsurf, Kiro, and Cline across user and project scopes', async () => {
    const fixture = createFixture(
      {
        '.cursor/mcp.json': JSON.stringify({
          mcpServers: { cursorSrv: { url: 'https://example.test/cursor' } },
        }),
        '.cursor/hooks.json': JSON.stringify({
          version: 1,
          hooks: {
            beforeShellExecution: [{ command: 'echo cursor-user' }],
          },
        }),
        '.cursor/agents/helper.md': VALID_AGENT,
        '.cursor/commands/quick.md': VALID_COMMAND,
        '.gemini/settings.json': JSON.stringify({
          hooks: {
            BeforeTool: [
              {
                matcher: 'run_shell_command',
                hooks: [{ name: 'gem-guard', type: 'command', command: 'echo gem' }],
              },
            ],
          },
        }),
        '.copilot/hooks/cli.json': JSON.stringify({
          version: 1,
          hooks: {
            preToolUse: [
              { type: 'command', bash: 'echo copilot-cli', powershell: 'echo copilot-cli' },
            ],
          },
        }),
        '.copilot/settings.json': JSON.stringify({
          hooks: {
            PreToolUse: [
              { type: 'command', command: 'echo ok' },
              { type: 'prompt', prompt: 'unsupported sibling' },
            ],
          },
        }),
        '.codeium/windsurf/hooks.json': JSON.stringify({
          hooks: {
            pre_run_command: [{ command: 'echo windsurf-user' }],
          },
        }),
        '.kiro/hooks/task.json': JSON.stringify({
          version: 'v1',
          hooks: [
            {
              name: 'pre-task',
              trigger: 'PreTaskExec',
              action: { type: 'command', command: 'echo kiro' },
            },
            {
              name: 'post-task',
              trigger: 'PostTaskExec',
              action: { type: 'command', command: 'echo kiro-post' },
            },
          ],
        }),
        '.kiro/hooks/future.json': JSON.stringify({ version: 'v99', hooks: [] }),
        '.kiro/hooks/broken.json': '{not-json',
        [path.join('Documents', 'Cline', 'Hooks', CLINE_SCRIPT_NAME)]: '#!/bin/sh\necho ok\n',
        [path.join('Documents', 'Cline', 'Hooks', 'README.txt')]: 'ignored doc',
      },
      {
        '.cursor/mcp.json': '{broken',
        '.cursor/hooks.json': JSON.stringify({ version: 99, hooks: {} }),
        '.cursor/rules/style.mdc': '---\ndescription: Style\n---\nUse strict types.',
        '.cursor/rules/empty.mdc': '---\ndescription: Empty\n---\n',
        '.cursorrules': 'Legacy Cursor rule.',
        '.gemini/settings.json': JSON.stringify({
          hooksConfig: { disabled: ['gem-guard'] },
          hooks: {
            AfterTool: [{ hooks: [{ name: 'gem-after', type: 'command', command: 'echo after' }] }],
          },
        }),
        '.github/hooks/bad-version.json': JSON.stringify({ version: 99, hooks: {} }),
        '.github/hooks/broken.json': '{bad',
        '.github/copilot/settings.json': JSON.stringify({}),
        '.devin/hooks.json': JSON.stringify({ hooks: {} }),
        '.windsurf/hooks.json': JSON.stringify({
          hooks: {
            post_write_code: [{ command: 'echo fallback' }],
          },
        }),
        '.kiro/hooks/stop.json': JSON.stringify({
          version: 'v1',
          hooks: [
            {
              name: 'stop-hook',
              trigger: 'Stop',
              action: { type: 'command', command: 'echo stop' },
            },
          ],
        }),
        [path.join('.clinerules', 'hooks', CLINE_SCRIPT_NAME)]: '#!/bin/sh\necho proj\n',
      },
    )

    if (process.platform !== 'win32') {
      await chmod(
        path.join(fixture.homeDir, 'Documents', 'Cline', 'Hooks', CLINE_SCRIPT_NAME),
        0o755,
      )
      await chmod(
        path.join(fixture.workspaceRoot, '.clinerules', 'hooks', CLINE_SCRIPT_NAME),
        0o755,
      )
    }

    const scan = await scanAgentImports(
      scanInput(fixture, ['cursor', 'gemini', 'copilot', 'windsurf', 'kiro', 'cline']),
    )

    expect(
      scan.candidates.find((c) => c.source === 'cursor' && c.kind === 'mcpServer')?.target,
    ).toMatchObject({ kind: 'server', name: 'cursorSrv' })
    expect(
      scan.candidates.find((c) => c.source === 'cursor' && c.origin === 'user' && c.kind === 'hook')
        ?.target,
    ).toMatchObject({ kind: 'hook', file: 'sparkUser' })
    expect(
      scan.candidates.find(
        (c) => c.source === 'cursor' && c.origin === 'project' && c.kind === 'hook',
      )?.target,
    ).toEqual({ kind: 'none', reason: 'unknownFormat' })
    expect(scan.candidates.filter((c) => c.source === 'cursor' && c.kind === 'rules')).toHaveLength(
      2,
    )

    // Gemini user hook 'gem-guard' was disabled by project settings' hooksConfig.disabled.
    expect(
      scan.candidates.find((c) => c.source === 'gemini' && c.origin === 'user')?.target,
    ).toEqual({ kind: 'none', reason: 'disabled' })
    expect(
      scan.candidates.find((c) => c.source === 'gemini' && c.origin === 'project')?.target,
    ).toMatchObject({ kind: 'hook', file: 'sparkProject' })

    // Copilot CLI file imports; Copilot inline settings refuses valid sibling when another entry fails.
    expect(
      scan.candidates.find((c) => c.source === 'copilot' && c.label === 'preToolUse')?.target,
    ).toMatchObject({ kind: 'hook', file: 'sparkUser' })
    expect(
      scan.candidates
        .filter((c) => c.source === 'copilot' && c.label === 'PreToolUse')
        .every((c) => c.target.kind === 'none'),
    ).toBe(true)
    expect(
      scan.candidates.find((c) => c.source === 'copilot' && c.origin === 'project')?.target,
    ).toEqual({ kind: 'none', reason: 'unknownFormat' })

    // Windsurf fell back from empty `.devin/hooks.json` to `.windsurf/hooks.json`.
    expect(
      scan.candidates.filter((c) => c.source === 'windsurf' && c.target.kind === 'hook'),
    ).toHaveLength(2)

    // Kiro PreTaskExec/PostTaskExec carry previewNote and refuse as extension-gated; Stop converts to sparkProject.
    const kiroPreTask = scan.candidates.find((c) => c.source === 'kiro' && c.label === 'pre-task')
    expect(kiroPreTask?.previewNote).toBe(UI_TEXT.agentImportKiroTaskNote)
    expect(kiroPreTask?.target).toEqual({ kind: 'none', reason: 'weaker' })
    const kiroPostTask = scan.candidates.find((c) => c.source === 'kiro' && c.label === 'post-task')
    expect(kiroPostTask?.previewNote).toBe(UI_TEXT.agentImportKiroTaskNote)
    expect(kiroPostTask?.target).toEqual({ kind: 'none', reason: 'unsupported' })
    expect(
      scan.candidates.find((c) => c.source === 'kiro' && c.label === 'future.json')?.target,
    ).toEqual({ kind: 'none', reason: 'unknownFormat' })
    expect(
      scan.candidates.find((c) => c.source === 'kiro' && c.label === 'stop-hook')?.target,
    ).toMatchObject({ kind: 'hook', file: 'sparkProject' })

    // Cline scripts scanned in both scopes.
    expect(
      scan.candidates.filter((c) => c.source === 'cline' && c.target.kind === 'hook'),
    ).toHaveLength(2)
    expect(scan.warnings.length).toBeGreaterThan(0)
  })

  it('skips project sources when untrusted, inactive, or when workspace equals homeDir', async () => {
    const fixture = createFixture(
      { '.claude/CLAUDE.md': 'User rule.' },
      { 'CLAUDE.md': 'Project rule.' },
    )
    const untrusted = await scanAgentImports(
      scanInput(fixture, ['claudeCode'], { isWorkspaceTrusted: () => false }),
    )
    expect(untrusted.candidates.every((c) => c.origin === 'user')).toBe(true)

    const sameRoot = await scanAgentImports(
      scanInput(fixture, ['claudeCode'], { workspaceRoot: fixture.homeDir }),
    )
    expect(sameRoot.candidates.every((c) => c.origin === 'user')).toBe(true)

    const inactive = await scanAgentImports(
      scanInput(fixture, ['claudeCode'], { isActive: () => false }),
    )
    expect(inactive.candidates).toEqual([])
  })

  it('does not fall back to legacy .windsurf/hooks.json when .devin/hooks.json is malformed', async () => {
    const fixture = createFixture(
      {},
      {
        '.devin/hooks.json': '{malformed',
        '.windsurf/hooks.json': JSON.stringify({
          hooks: { post_write_code: [{ command: 'echo legacy' }] },
        }),
      },
    )
    const scan = await scanAgentImports(scanInput(fixture, ['windsurf']))
    expect(scan.candidates).toEqual([])
    expect(scan.warnings.some((warning) => warning.includes('Windsurf'))).toBe(true)
  })
})

describe('planImportApply, applyImportWrites, exposure rules, and copyForCurrentFile', () => {
  it('plans and applies skills, agents, rules, and copies over a real git repository with exposure checks', async () => {
    const fixture = createFixture(
      {
        '.claude/commands/release.md': VALID_COMMAND,
        '.claude/agents/reviewer.md': VALID_AGENT,
        '.claude/settings.json': JSON.stringify({
          hooks: {
            PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo u' }] }],
          },
        }),
        '.kiro/hooks/user-stop.json': JSON.stringify({
          version: 'v1',
          hooks: [
            {
              name: 'user-stop',
              trigger: 'Stop',
              action: { type: 'command', command: 'echo kiro-user-stop' },
            },
          ],
        }),
        '.claude.json': JSON.stringify({
          mcpServers: {
            newSrv: { command: 'node', args: ['srv.js'] },
            existingSrv: { command: 'node', args: ['old.js'] },
          },
        }),
      },
      {
        '.gitignore': '.claude/settings.local.json\n',
        '.claude/commands/check.md': VALID_COMMAND,
        '.claude/settings.json': JSON.stringify({
          hooks: {
            PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'echo p' }] }],
          },
        }),
        '.claude/settings.local.json': JSON.stringify({
          hooks: {
            Stop: [{ hooks: [{ type: 'command', command: 'echo ignored-local' }] }],
          },
        }),
        '.kiro/hooks/stop.json': JSON.stringify({
          version: 'v1',
          hooks: [
            {
              name: 'repo-stop',
              trigger: 'Stop',
              action: { type: 'command', command: 'echo kiro-stop' },
            },
          ],
        }),
        'CLAUDE.md': 'Tracked workspace rules.',
      },
    )

    // Initialize a real git repository so `.claude/settings.local.json` is genuinely `project-local`
    // while tracked targets like `.muse/hooks.json` are `project-tracked`.
    await runGit('git', ['init', '--quiet'], { cwd: fixture.workspaceRoot })

    expect(
      await importExposure(path.join(fixture.workspaceRoot, '.claude', 'settings.local.json'), {
        platform: process.platform,
        homeDir: fixture.homeDir,
        workspaceRoot: fixture.workspaceRoot,
        io: fileImportIo,
      }),
    ).toBe('project-local')
    expect(
      await importExposure(path.join(fixture.workspaceRoot, 'CLAUDE.md'), {
        platform: process.platform,
        homeDir: fixture.homeDir,
        workspaceRoot: fixture.workspaceRoot,
        io: fileImportIo,
      }),
    ).toBe('project-tracked')
    expect(
      await importExposure(path.join(fixture.homeDir, '.claude.json'), {
        platform: process.platform,
        homeDir: fixture.homeDir,
        workspaceRoot: fixture.workspaceRoot,
        io: fileImportIo,
      }),
    ).toBe('personal')

    const scan = await scanAgentImports(scanInput(fixture, ['claudeCode', 'kiro']))
    const destinations = await destinationsFor(fixture)
    const plan = await planImportApply(
      scan.candidates,
      destinations,
      planState({
        museSettings: {
          status: 'read',
          text: JSON.stringify({
            mcp_servers: { existingSrv: { type: 'stdio', command: 'node' } },
          }),
        },
      }),
    )

    expect(plan.hasLegacyMcpKey).toBe(true)
    // Ignored `.claude/settings.local.json` hook must be refused from going to tracked `.muse/hooks.json`.
    expect(plan.skipped.some((entry) => entry.reason === 'ignoredToTracked')).toBe(true)
    // Already-defined MCP server is skipped as `exists`.
    expect(plan.skipped.some((entry) => entry.reason === 'exists')).toBe(true)
    // Settings, hooks, sparkUser, and sparkProject copies are produced.
    expect(new Set(plan.copies.map((copy) => copy.file))).toEqual(
      new Set(['settings', 'hooks', 'sparkUser', 'sparkProject']),
    )

    // Reconcile copyForCurrentFile for settings (adds/strips schema_version) and hooks (leaves text untouched).
    const settingsCopy = plan.copies.find((copy) => copy.file === 'settings')
    const hooksCopy = plan.copies.find((copy) => copy.file === 'hooks')
    expect(settingsCopy).toBeDefined()
    expect(hooksCopy).toBeDefined()
    if (settingsCopy !== undefined) {
      expect(copyForCurrentFile(settingsCopy, settingsCopy.isNewFile)).toBe(settingsCopy)
      const asNew = copyForCurrentFile(settingsCopy, true)
      expect(asNew.isNewFile).toBe(true)
      expect(JSON.parse(asNew.text)).toMatchObject({ schema_version: 1 })
      const asExisting = copyForCurrentFile(asNew, false)
      expect(asExisting.isNewFile).toBe(false)
      expect(JSON.parse(asExisting.text)).not.toHaveProperty('schema_version')
    }
    if (hooksCopy !== undefined) {
      const toggled = copyForCurrentFile(hooksCopy, !hooksCopy.isNewFile)
      expect(toggled.text).toBe(hooksCopy.text)
    }

    // Apply all writes to disk through real fileImportWriter.
    const editedFiles: string[] = []
    const projectChecked: string[] = []
    const applied = await applyImportWrites(plan.writes, fileImportWriter, process.platform, {
      beforeProjectWrite: (absolutePath) => {
        projectChecked.push(absolutePath)
      },
      beginProjectEdit: (file) => (wasWritten) => {
        if (wasWritten) editedFiles.push(file.relative)
      },
    })

    expect(applied.failures).toEqual([])
    expect(applied.written.length).toBe(plan.writes.length)
    expect(projectChecked.length).toBeGreaterThan(0)
    expect(editedFiles.length).toBeGreaterThan(0)

    const agentsMd = await readFile(path.join(fixture.workspaceRoot, 'AGENTS.md'), 'utf8')
    expect(agentsMd).toContain('Tracked workspace rules.')

    // Re-applying the same writes skips every file and rules section as `exists` without overwriting.
    const secondApply = await applyImportWrites(plan.writes, fileImportWriter, process.platform)
    expect(secondApply.written).toEqual([])
    expect(secondApply.failures).toEqual([])
    expect(secondApply.skipped.every((entry) => entry.reason === 'exists')).toBe(true)
  })

  it('handles plan skips (duplicate, exists, tooLarge, unreadable, outside) and apply refusals', async () => {
    const fixture = createFixture(
      {
        '.claude/commands/dup.md': VALID_COMMAND,
        '.claude/commands/existing.md': VALID_COMMAND,
      },
      {
        'CLAUDE.md': 'First project rule.',
      },
    )
    const destinations = await destinationsFor(fixture)
    // Pre-create one personal skill so `isPathPresent` skips it as `exists`.
    const existingSkillPath = path.join(fixture.personalRoot, 'skills', 'existing', 'SKILL.md')
    mkdirSync(path.dirname(existingSkillPath), { recursive: true })
    writeFileSync(existingSkillPath, 'already here', 'utf8')

    const scan = await scanAgentImports(scanInput(fixture, ['claudeCode']))
    const dupCandidate = scan.candidates.find((c) => c.label === 'dup')
    const existingCandidate = scan.candidates.find((c) => c.label === 'existing')
    const rulesCandidate = scan.candidates.find((c) => c.kind === 'rules')
    expect(dupCandidate).toBeDefined()
    expect(existingCandidate).toBeDefined()
    expect(rulesCandidate).toBeDefined()

    const selected: ImportCandidate[] = [
      ...(dupCandidate === undefined
        ? []
        : [dupCandidate, { ...dupCandidate, id: `${dupCandidate.id}:2` }]),
      ...(existingCandidate === undefined ? [] : [existingCandidate]),
      ...(rulesCandidate === undefined
        ? []
        : [rulesCandidate, { ...rulesCandidate, id: `${rulesCandidate.id}:2` }]),
    ]

    const plan = await planImportApply(selected, destinations, planState())
    expect(plan.skipped.some((entry) => entry.reason === 'duplicate')).toBe(true)
    expect(plan.skipped.some((entry) => entry.reason === 'exists')).toBe(true)

    // Oversized AGENTS.md refuses rules append with `tooLarge`.
    if (rulesCandidate !== undefined) {
      const oversizedPlan = await planImportApply(
        [rulesCandidate],
        destinations,
        planState({
          rulesFile: { status: 'read', text: 'x'.repeat(RULES_FILE_MAX_BYTES) },
        }),
      )
      expect(oversizedPlan.skipped).toEqual([
        { candidateId: rulesCandidate.id, reason: 'tooLarge' },
      ])
    }

    // Unreadable museSettings refuses settings copies; outside hooksFile refuses project hooks.
    const hookPlan = await planImportApply(
      [
        {
          id: 'srv-1',
          source: 'claudeCode',
          origin: 'user',
          kind: 'mcpServer',
          label: 's',
          originPath: path.join(fixture.homeDir, '.claude.json'),
          sourceExposure: 'personal',
          target: { kind: 'server', name: 's', entry: { type: 'stdio', command: 'node' } },
          dropped: [],
        },
        {
          id: 'hook-1',
          source: 'claudeCode',
          origin: 'project',
          kind: 'hook',
          label: 'Stop',
          originPath: path.join(fixture.workspaceRoot, '.claude', 'settings.json'),
          sourceExposure: 'project-tracked',
          target: {
            kind: 'hook',
            file: 'hooks',
            hook: { event: 'Stop', group: { hooks: [{ type: 'command', command: 'echo 1' }] } },
          },
          dropped: [],
        },
      ],
      destinations,
      planState({
        museSettings: { status: 'read', text: '{broken-json' },
        hooksFile: 'outside',
      }),
    )
    expect(hookPlan.skipped).toEqual([
      { candidateId: 'srv-1', reason: 'unreadable' },
      { candidateId: 'hook-1', reason: 'outside' },
    ])

    // `isRootCurrent: false` skips project writes with `changed`.
    const projectWrites = plan.writes.filter((write) => write.isProject)
    expect(projectWrites.length).toBeGreaterThan(0)
    const rootChanged = await applyImportWrites(projectWrites, fileImportWriter, process.platform, {
      isRootCurrent: () => Promise.resolve(false),
    })
    expect(rootChanged.written).toEqual([])
    expect(rootChanged.skipped.every((entry) => entry.reason === 'changed')).toBe(true)

    // Removing the workspace root before apply causes real `AGENT_IMPORT_ROOT_CHANGED_CODE` failure -> `changed`.
    await rm(fixture.workspaceRoot, { recursive: true, force: true })
    const gone = await applyImportWrites(projectWrites, fileImportWriter, process.platform)
    expect(gone.failures.every((failure) => failure.code === AGENT_IMPORT_ROOT_CHANGED_CODE)).toBe(
      true,
    )
    expect(gone.skipped.every((entry) => entry.reason === 'changed')).toBe(true)
  })

  it('refuses exposure escalations and reports fixed error codes and display paths', async () => {
    expect(exposureRefusal(undefined, 'personal')).toBe('outside')
    expect(exposureRefusal('personal', undefined)).toBe('outside')
    expect(exposureRefusal('personal', 'project-local')).toBe('personalToProject')
    expect(exposureRefusal('personal', 'project-tracked')).toBe('personalToProject')
    expect(exposureRefusal('project-local', 'project-tracked')).toBe('ignoredToTracked')
    expect(exposureRefusal('project-tracked', 'project-local')).toBeUndefined()
    expect(exposureRefusal('personal', 'personal')).toBeUndefined()

    expect(importErrorCode(Object.assign(new Error('denied'), { code: 'EACCES' }))).toBe('EACCES')
    expect(importErrorCode(new Error('plain'))).toBe('error')
    expect(importErrorCode('not-an-object')).toBe('error')

    const fixture = createFixture({}, {})
    expect(
      importDisplayPath(path.join(fixture.workspaceRoot, 'sub', 'a.md'), {
        platform: process.platform,
        homeDir: fixture.homeDir,
        workspaceRoot: fixture.workspaceRoot,
      }),
    ).toBe('sub/a.md')
    expect(
      importDisplayPath(path.join(fixture.homeDir, '.claude', 'CLAUDE.md'), {
        platform: process.platform,
        homeDir: fixture.homeDir,
        workspaceRoot: fixture.workspaceRoot,
      }),
    ).toBe('~/.claude/CLAUDE.md')

    // Junction pointing outside workspace is refused during project scan.
    const outsideDir = path.join(fixture.root, 'outside')
    writeTree(outsideDir, { 'secret.md': VALID_COMMAND })
    const linkParent = path.join(fixture.workspaceRoot, '.claude')
    mkdirSync(linkParent, { recursive: true })
    symlinkSync(
      outsideDir,
      path.join(linkParent, 'commands'),
      process.platform === 'win32' ? 'junction' : 'dir',
    )
    const linkScan = await scanAgentImports(scanInput(fixture, ['claudeCode']))
    expect(linkScan.candidates).toEqual([])
    expect(linkScan.warnings.some((warning) => warning.includes('leads outside'))).toBe(true)
  })
})
