import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { UI_TEXT } from '../../src/shared/constants'
import {
  createImportGate,
  importFromAgents,
  type AgentImportDeps,
  type AgentImportPickItem,
  type AgentImportSourceChoice,
} from '../../src/host/commands/agentImportCommands'
import { fileImportIo, fileImportWriter, isPathPresent } from '../../src/host/importIo'
import type { Logger } from '../../src/host/logger'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()
const silent = (): void => undefined

interface ImportHarnessState {
  isWorkspaceTrusted: boolean
  isProjectHeld: boolean
  isActive: boolean
  currentRoot: string | undefined
  sourceChoice: AgentImportSourceChoice | undefined
  pickCandidates: (items: readonly AgentImportPickItem[]) => readonly string[] | undefined
  confirmImport: (message: string) => Promise<boolean>
  offerEdit: (message: string) => Promise<'edit' | 'open' | undefined>
  openTarget: (
    absolutePath: string,
    isExisting: boolean,
    isStillSafe: () => Promise<boolean>,
    canApply: () => boolean,
    text: string | undefined,
  ) => Promise<boolean>
  shouldFailLease: boolean
  previews: { title: string; markdown: string }[]
  confirmQuestions: string[]
  infos: string[]
  warnings: string[]
  logs: string[]
  openedTargets: { path: string; isExisting: boolean; text: string | undefined }[]
  projectNotices: { relative: string; wasWritten: boolean }[]
}

async function createImportHarness(overrides: Partial<ImportHarnessState> = {}) {
  const homeDir = await realpath(await roots.fresh('muse-imp-home-'))
  const workspaceRoot = await realpath(await roots.fresh('muse-imp-ws-'))
  const museSettingsFile = path.join(homeDir, '.muse', 'settings.json')
  await mkdir(path.join(homeDir, '.muse'), { recursive: true })

  const state: ImportHarnessState = {
    isWorkspaceTrusted: true,
    isProjectHeld: false,
    isActive: true,
    currentRoot: workspaceRoot,
    sourceChoice: 'all',
    pickCandidates: (items) => items.filter((item) => item.picked).map((item) => item.id),
    confirmImport: (question) => {
      state.confirmQuestions.push(question)
      return Promise.resolve(true)
    },
    offerEdit: () => Promise.resolve('edit'),
    openTarget: async (absolutePath, isExisting, isStillSafe, canApply, text) => {
      const isSafe = (await isStillSafe()) && canApply()
      state.openedTargets.push({ path: absolutePath, isExisting, text })
      return isSafe
    },
    shouldFailLease: false,
    previews: [],
    confirmQuestions: [],
    infos: [],
    warnings: [],
    logs: [],
    openedTargets: [],
    projectNotices: [],
    ...overrides,
  }

  const log: Logger = {
    trace: silent,
    info: (message) => {
      state.logs.push(`info:${message}`)
    },
    warn: (message) => {
      state.logs.push(`warn:${message}`)
    },
    error: silent,
  }

  const canEnterImport = createImportGate()
  const deps: AgentImportDeps = {
    io: fileImportIo,
    writer: fileImportWriter,
    platform: process.platform,
    homeDir,
    claudeConfigDir: undefined,
    codexHome: undefined,
    workspaceRoot,
    workspaceRoots: () => (state.currentRoot === undefined ? [] : [state.currentRoot]),
    isWorkspaceTrusted: () => state.isWorkspaceTrusted,
    isProjectHeld: () => state.isProjectHeld,
    isActive: () => state.isActive,
    museSettingsFile,
    currentRoot: () => state.currentRoot,
    beginProjectEdit: (file) => (wasWritten) => {
      state.projectNotices.push({ relative: file.relative, wasWritten })
    },
    editProject: async (work) => {
      if (state.shouldFailLease) {
        throw new Error('checkpoint lease unavailable')
      }
      return await work(silent)
    },
    beforeProjectWrite: silent,
    isPresent: isPathPresent,
    gate: canEnterImport,
    pickSource: () => Promise.resolve(state.sourceChoice),
    pickCandidates: (items) => Promise.resolve(state.pickCandidates(items)),
    openPreview: (title, markdown) => {
      state.previews.push({ title, markdown })
      return Promise.resolve()
    },
    confirmImport: (message) => state.confirmImport(message),
    offerEdit: (message) => state.offerEdit(message),
    openTarget: (absolutePath, isExisting, isStillSafe, canApply, text) =>
      state.openTarget(absolutePath, isExisting, isStillSafe, canApply, text),
    showInformation: (message) => {
      state.infos.push(message)
    },
    showWarning: (message) => {
      state.warnings.push(message)
    },
    log,
  }

  return { homeDir, workspaceRoot, museSettingsFile, state, deps, canEnterImport }
}

describe('createImportGate and importFromAgents real-disk command workflows', () => {
  it('enforces single-flight gating, empty scan notices, dismissed pickers, and untrusted/held warnings', async () => {
    const canEnter = createImportGate()
    const blocker = Promise.withResolvers<undefined>()
    const firstRun = canEnter(async () => {
      await blocker.promise
    })
    expect(await canEnter(() => Promise.resolve())).toBe(false)
    blocker.resolve(undefined)
    expect(await firstRun).toBe(true)

    // Empty scan informs user nothing was found
    const empty = await createImportHarness({ sourceChoice: 'claudeCode' })
    await importFromAgents(empty.deps)
    expect(empty.state.infos).toHaveLength(1)
    expect(empty.state.infos[0]).toContain(UI_TEXT.importSourceClaude)

    // Untrusted workspace and held PR show distinct refusal warnings
    const untrusted = await createImportHarness({
      isWorkspaceTrusted: false,
      isProjectHeld: false,
    })
    await importFromAgents(untrusted.deps)
    expect(untrusted.state.warnings).toContain(UI_TEXT.agentImportUntrusted)

    const held = await createImportHarness({
      isWorkspaceTrusted: false,
      isProjectHeld: true,
    })
    await importFromAgents(held.deps)
    expect(held.state.warnings).toContain(UI_TEXT.worktreeHeldShell)

    // Busy gate shows agentImportBusy
    const busy = await createImportHarness()
    const holdGate = Promise.withResolvers<undefined>()
    const occupying = busy.canEnterImport(async () => {
      await holdGate.promise
    })
    await importFromAgents(busy.deps)
    expect(busy.state.infos).toContain(UI_TEXT.agentImportBusy)
    holdGate.resolve(undefined)
    await occupying

    // Dismissed source picker exits silently
    const dismissed = await createImportHarness({ sourceChoice: undefined })
    await importFromAgents(dismissed.deps)
    expect(dismissed.state.infos).toHaveLength(0)
    expect(dismissed.state.warnings).toHaveLength(0)
  })

  it('scans real Claude and Cursor files, renders preview markdown, writes skills/rules, and offers config edits', async () => {
    const { homeDir, workspaceRoot, museSettingsFile, state, deps } = await createImportHarness()

    // Seed real Claude user command, project rules, user MCP server, and Cursor project hook
    await mkdir(path.join(homeDir, '.claude', 'commands'), { recursive: true })
    await writeFile(
      path.join(homeDir, '.claude', 'commands', 'release-check.md'),
      '---\ndescription: Run release check\n---\nVerify all release gates.\n',
      'utf8',
    )
    await writeFile(
      path.join(homeDir, '.claude.json'),
      JSON.stringify({
        mcpServers: {
          localdocs: { command: 'npx', args: ['-y', 'docs-mcp'] },
        },
      }),
      'utf8',
    )
    await writeFile(
      path.join(workspaceRoot, 'CLAUDE.md'),
      '# Project Guide\nKeep tests real.\n',
      'utf8',
    )
    await mkdir(path.join(workspaceRoot, '.cursor'), { recursive: true })
    await writeFile(
      path.join(workspaceRoot, '.cursor', 'hooks.json'),
      JSON.stringify({
        version: 1,
        hooks: {
          beforeShellExecution: [{ command: 'echo guard' }],
        },
      }),
      'utf8',
    )
    // Legacy mcp_servers key in settings triggers legacy key preview note
    await writeFile(museSettingsFile, JSON.stringify({ mcp_servers: {} }), 'utf8')

    // First run: user cancels confirmation -> preview shown, nothing written to disk
    state.confirmImport = (question) => {
      state.confirmQuestions.push(question)
      return Promise.resolve(false)
    }
    await importFromAgents(deps)
    expect(state.previews).toHaveLength(1)
    expect(state.previews[0]?.markdown).toContain(UI_TEXT.agentImportPreviewTitle)
    expect(state.previews[0]?.markdown).toContain(UI_TEXT.agentImportPreviewLegacyKey)
    expect(await isPathPresent(path.join(workspaceRoot, 'AGENTS.md'))).toBe(false)

    // Second run: user confirms -> creates personal skill, appends AGENTS.md, offers MCP & hook targets
    state.confirmImport = () => Promise.resolve(true)
    await importFromAgents(deps)

    const skillPath = path.join(homeDir, '.muse', 'skills', 'release-check', 'SKILL.md')
    expect(await isPathPresent(skillPath)).toBe(true)
    expect(await readFile(skillPath, 'utf8')).toContain('Verify all release gates.')

    const agentsPath = path.join(workspaceRoot, 'AGENTS.md')
    expect(await isPathPresent(agentsPath)).toBe(true)
    expect(await readFile(agentsPath, 'utf8')).toContain('Keep tests real.')
    expect(state.projectNotices).toContainEqual({ relative: 'AGENTS.md', wasWritten: true })

    expect(state.openedTargets.length).toBeGreaterThanOrEqual(2)
    expect(state.infos.some((info) => info.includes(UI_TEXT.agentImportDone))).toBe(true)

    // Third run: already imported skill & rules section are skipped, none importable when copies dismissed
    state.offerEdit = () => Promise.resolve(undefined)
    state.infos.length = 0
    state.warnings.length = 0
    await importFromAgents(deps)
    expect(state.warnings.length + state.infos.length).toBeGreaterThan(0)
  })

  it('guards against trust revocation, workspace root replacement, and checkpoint lease failures during apply', async () => {
    const { workspaceRoot, state, deps } = await createImportHarness()

    await writeFile(path.join(workspaceRoot, 'CLAUDE.md'), '# Rules\nStay safe.\n', 'utf8')

    // Trust revoked after confirmation prevents project writes
    state.confirmImport = () => {
      state.isWorkspaceTrusted = false
      return Promise.resolve(true)
    }
    await importFromAgents(deps)
    expect(state.warnings).toContain(UI_TEXT.agentImportUntrusted)
    expect(await isPathPresent(path.join(workspaceRoot, 'AGENTS.md'))).toBe(false)

    // Checkpoint lease failure warns agentImportNotApplied
    state.isWorkspaceTrusted = true
    state.shouldFailLease = true
    state.confirmImport = () => Promise.resolve(true)
    state.warnings.length = 0
    await importFromAgents(deps)
    expect(state.warnings).toContain(UI_TEXT.agentImportNotApplied)

    // Workspace root switching during confirmation skips writes as changed
    const replacementRoot = await realpath(await roots.fresh('muse-imp-other-'))
    state.shouldFailLease = false
    state.warnings.length = 0
    state.confirmImport = () => {
      state.currentRoot = replacementRoot
      return Promise.resolve(true)
    }
    await importFromAgents(deps)
    expect(state.warnings.some((w) => w.includes(UI_TEXT.agentImportSkippedChanged))).toBe(true)
    expect(await isPathPresent(path.join(workspaceRoot, 'AGENTS.md'))).toBe(false)
  })
})
