// @vitest-environment jsdom
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { parseStoredLayoutV2 } from '../../src/shared/desktop/bridge'
import { listWorkspaceFiles, readWorkspaceFile, writeWorkspaceFile } from '../../desktop/app/files'
import { LayoutStore, writeStatusSnapshot } from '../../desktop/app/layoutStore'
import { OutputStore } from '../../desktop/app/output'
import { ProblemsStore } from '../../desktop/app/problems'
import { UI_TEXT } from '../../src/shared/constants'
import type {
  MuseDesktopBridge,
  OutputAppended,
  OutputCleared,
  ProblemsChanged,
  TerminalSessionInfo,
} from '../../src/shared/desktop/bridge'
import { DesktopApp } from '../../src/webview/desktop/DesktopApp'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()
const noop = (): void => undefined
const noopUnsubscribe = (): (() => void) => noop

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, 'museDesktop')
})

interface DesktopHarness {
  readonly workspaceDir: string
  readonly userDataDir: string
  readonly layoutStore: LayoutStore
  readonly problemsStore: ProblemsStore
  readonly outputStore: OutputStore
  readonly statusFiles: string[]
  readonly closedIds: string[]
  hasChildren: boolean
  shouldFailCreate: boolean
  emitOpened(session: TerminalSessionInfo): void
  emitExit(id: string, code: number | null): void
  flush(): Promise<void>
}

function createSubscription<T>() {
  const listeners = new Set<(frame: T) => void>()
  return {
    emit(frame: T): void {
      for (const listener of listeners) listener(frame)
    },
    subscribe(listener: (frame: T) => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

async function setupRealDesktopBridge(
  options: {
    readonly isSetupMode?: boolean
    readonly hasCorruptLayout?: boolean
    readonly failWorkspace?: string
    readonly initialTerminals?: readonly TerminalSessionInfo[]
  } = {},
): Promise<DesktopHarness> {
  const workspaceDir = await realpath(await roots.fresh('muse-desktop-ws-'))
  const userDataDir = await realpath(await roots.fresh('muse-desktop-data-'))
  await mkdir(path.join(workspaceDir, 'src'), { recursive: true })
  await writeFile(path.join(workspaceDir, 'src', 'index.ts'), 'export const a = 1\n', 'utf8')
  await writeFile(path.join(workspaceDir, 'src', 'helper.ts'), 'export const b = 2\n', 'utf8')

  const layoutStore = new LayoutStore(userDataDir)
  const problemsBus = createSubscription<ProblemsChanged>()
  const outputAppendBus = createSubscription<OutputAppended>()
  const outputClearBus = createSubscription<OutputCleared>()
  const exitBus = createSubscription<{ id: string; code: number | null }>()
  const openedBus = createSubscription<TerminalSessionInfo>()

  const problemsStore = new ProblemsStore((snapshot) => {
    problemsBus.emit(snapshot)
  })
  const outputStore = new OutputStore({
    onAppended: (frame) => {
      outputAppendBus.emit(frame)
    },
    onCleared: (frame) => {
      outputClearBus.emit(frame)
    },
  })

  const sessions = [...(options.initialTerminals ?? [])]
  let seq = sessions.length
  const statusFiles: string[] = []
  const closedIds: string[] = []
  let activeWrite: Promise<undefined> = Promise.resolve(undefined)

  async function enqueueWrite(work: () => Promise<void>): Promise<void> {
    const previous = activeWrite
    const { promise, resolve } = Promise.withResolvers<undefined>()
    activeWrite = promise
    try {
      await previous
      await work()
    } finally {
      resolve(undefined)
    }
  }

  const harness: DesktopHarness = {
    workspaceDir,
    userDataDir,
    layoutStore,
    problemsStore,
    outputStore,
    statusFiles,
    closedIds,
    hasChildren: false,
    shouldFailCreate: false,
    emitOpened(session) {
      if (sessions.every((entry) => entry.id !== session.id)) sessions.push(session)
      openedBus.emit(session)
    },
    emitExit(id, code) {
      exitBus.emit({ id, code })
    },
    flush: async () => {
      await activeWrite
    },
  }

  const bridge: MuseDesktopBridge = {
    workspace: () =>
      options.failWorkspace === undefined
        ? Promise.resolve({
            root: workspaceDir,
            name: path.basename(workspaceDir),
            setupMode: options.isSetupMode === true,
          })
        : Promise.reject(new Error(options.failWorkspace)),
    getLayout: async (key) => {
      if (options.hasCorruptLayout === true) {
        parseStoredLayoutV2({ version: 999 })
      }
      return await layoutStore.get(key)
    },
    setLayout: async (request) => {
      await enqueueWrite(() => layoutStore.set(request.key, request.layout))
    },
    listFiles: () => listWorkspaceFiles(workspaceDir),
    readFile: (relative) => readWorkspaceFile(workspaceDir, relative),
    writeFile: (relative, text) => writeWorkspaceFile(workspaceDir, relative, text),
    publishStatus: async (request) => {
      await enqueueWrite(async () => {
        const written = await writeStatusSnapshot(userDataDir, request.workspaceRoot, request.items)
        statusFiles.push(written)
      })
    },
    createTerminal: () => {
      if (harness.shouldFailCreate) {
        return Promise.reject(new Error('PTY unavailable'))
      }
      seq += 1
      const created: TerminalSessionInfo = {
        id: `term-${String(seq)}`,
        title: `shell-${String(seq)}`,
      }
      sessions.push(created)
      return Promise.resolve(created)
    },
    writeTerminal: noop,
    resizeTerminal: noop,
    closeTerminal: (id) => {
      closedIds.push(id)
      const idx = sessions.findIndex((entry) => entry.id === id)
      if (idx !== -1) sessions.splice(idx, 1)
    },
    listTerminals: () => Promise.resolve([...sessions]),
    hasTerminalChildren: (id) => Promise.resolve({ id, hasChildren: harness.hasChildren }),
    onTerminalData: noopUnsubscribe,
    onTerminalExit: (listener) => exitBus.subscribe(listener),
    onTerminalOpened: (listener) => openedBus.subscribe(listener),
    getProblems: () => Promise.resolve(problemsStore.snapshot()),
    onProblemsChanged: (listener) => problemsBus.subscribe(listener),
    getOutput: () => Promise.resolve(outputStore.snapshot()),
    clearOutput: (channel) => {
      outputStore.clear(channel)
    },
    onOutputAppended: (listener) => outputAppendBus.subscribe(listener),
    onOutputCleared: (listener) => outputClearBus.subscribe(listener),
    openWorkspace: () => Promise.resolve(),
    openExternal: () => Promise.resolve(),
    closeWindow: () => Promise.resolve(),
  }

  Reflect.set(window, 'museDesktop', bridge)
  return harness
}

describe('DesktopApp real-store workbench workflows', () => {
  it('shows the setup error view when workspace bridge initialization fails', async () => {
    await setupRealDesktopBridge({ failWorkspace: 'workspace folder unavailable' })
    render(<DesktopApp />)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('workspace folder unavailable')
  })

  it('loads real workspace files, edits & saves via Ctrl+S, uses Quick Open, and switches/closes tabs', async () => {
    const harness = await setupRealDesktopBridge()
    render(<DesktopApp />)

    // Sidebar lists real files from disk and publishes status snapshot to disk
    const indexButton = await screen.findByRole('button', { name: 'src/index.ts' })
    await waitFor(() => {
      expect(harness.statusFiles.length).toBeGreaterThan(0)
    })

    // Open src/index.ts from sidebar, modify content, and save with Ctrl+S while editor is focused
    fireEvent.click(indexButton)
    const editor = await screen.findByRole('textbox', { name: 'src/index.ts' })
    expect(editor).toHaveProperty('value', 'export const a = 1\n')

    fireEvent.focus(editor)
    fireEvent.change(editor, { target: { value: 'export const a = 42\n' } })
    expect(screen.getByLabelText(UI_TEXT.desktop.workbenchUnsaved)).toBeTruthy()

    fireEvent.keyDown(window, { key: 's', code: 'KeyS', ctrlKey: true })
    await waitFor(async () => {
      const onDisk = await readFile(path.join(harness.workspaceDir, 'src', 'index.ts'), 'utf8')
      expect(onDisk).toBe('export const a = 42\n')
    })

    // Open src/helper.ts via Quick Open (Ctrl+P -> filter -> Enter)
    fireEvent.keyDown(window, { key: 'p', code: 'KeyP', ctrlKey: true })
    const quickInput = await screen.findByRole('textbox', {
      name: UI_TEXT.desktop.workbenchQuickOpen,
    })
    fireEvent.change(quickInput, { target: { value: 'helper' } })
    fireEvent.keyDown(quickInput, { key: 'Enter' })

    const helperEditor = await screen.findByRole('textbox', { name: 'src/helper.ts' })
    expect(helperEditor).toHaveProperty('value', 'export const b = 2\n')

    // Cycle files with Ctrl+PageUp / Ctrl+PageDown and close active file with Ctrl+W
    fireEvent.keyDown(window, { key: 'PageUp', code: 'PageUp', ctrlKey: true })
    await screen.findByRole('textbox', { name: 'src/index.ts' })

    fireEvent.keyDown(window, { key: 'PageDown', code: 'PageDown', ctrlKey: true })
    await screen.findByRole('textbox', { name: 'src/helper.ts' })

    fireEvent.keyDown(window, { key: 'w', code: 'KeyW', ctrlKey: true })
    await screen.findByRole('textbox', { name: 'src/index.ts' })
    await harness.flush()
  })

  it('drives panel layout persistence, keyboard resize, Problems/Output stores, and terminal exit confirmation', async () => {
    const harness = await setupRealDesktopBridge({
      isSetupMode: true,
      hasCorruptLayout: true,
    })
    const { container } = render(<DesktopApp />)

    // Corrupt stored layout triggers layoutNotice and setupMode renders setup copy
    const status = await screen.findByRole('status')
    expect(status.textContent).toBe(UI_TEXT.desktop.workbenchLayoutUnreadable)
    expect(screen.getByText(UI_TEXT.desktop.workbenchSetupDetail)).toBeTruthy()

    // Switch to Problems view first so terminal tab chrome stays mounted without xterm canvas in jsdom
    const problemsTab = screen.getByRole('tab', {
      name: new RegExp(UI_TEXT.desktop.workbenchProblems),
    })
    fireEvent.click(problemsTab)

    // Separator keyboard resize updates layout height and persists to LayoutStore
    const separator = screen.getByRole('separator', { name: UI_TEXT.desktop.panelResizeHandle })
    fireEvent.keyDown(separator, { key: 'ArrowUp' })
    fireEvent.keyDown(separator, { key: 'ArrowDown' })
    fireEvent.keyDown(separator, { key: 'Home' })
    fireEvent.keyDown(separator, { key: 'End' })

    // Live ProblemsStore update shows badge and opens real file on click
    harness.problemsStore.replace([
      {
        path: 'src/helper.ts',
        severity: 'error',
        line: 1,
        column: 0,
        message: 'Sample error',
        source: 'ts',
      },
    ])
    const problemRow = await screen.findByText(/Sample error/)
    fireEvent.click(problemRow)
    await screen.findByRole('textbox', { name: 'src/helper.ts' })

    // Live OutputStore append + clear through Output view
    harness.outputStore.append('Build', 'compiled ok\n')
    const outputTab = screen.getByRole('tab', { name: UI_TEXT.desktop.workbenchOutput })
    fireEvent.click(outputTab)
    await screen.findByText(/compiled ok/)
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.desktop.panelClearOutput }))
    await screen.findByText(UI_TEXT.desktop.workbenchNoOutput)

    // Open a person terminal via bridge event and verify tab strip + close confirmation dialog
    harness.emitOpened({ id: 'term-0', title: 'bash' })
    await screen.findByRole('button', {
      name: `${UI_TEXT.desktop.workbenchCloseTerminal}: bash`,
    })

    // Panel commands: collapse -> footer strip expands, detach -> floating, hide/show, toggle sidebar/rail
    fireEvent.keyDown(window, { key: 'c', code: 'KeyC', ctrlKey: true, altKey: true })
    await waitFor(() => {
      expect(container.querySelector('.muse-desktop-footer')).not.toBeNull()
    })
    fireEvent.click(screen.getByRole('tab', { name: new RegExp(UI_TEXT.desktop.workbenchOutput) }))
    await waitFor(() => {
      expect(container.querySelector('.muse-desktop-terminal')).not.toBeNull()
    })

    fireEvent.keyDown(window, { key: 'd', code: 'KeyD', ctrlKey: true, altKey: true })
    await screen.findByRole('dialog', { name: UI_TEXT.desktop.panelFloating })

    fireEvent.keyDown(window, { key: 'ArrowUp', code: 'ArrowUp', ctrlKey: true, altKey: true })
    fireEvent.keyDown(window, { key: 'ArrowDown', code: 'ArrowDown', ctrlKey: true, altKey: true })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.desktop.panelOnTop }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.desktop.workbenchDockTerminal }))
    await waitFor(() => {
      expect(container.querySelector('.muse-desktop-terminal')).not.toBeNull()
    })

    // Sidebar & rail toggles via rail buttons and chords
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.desktop.workbenchToggleSidebar }))
    await waitFor(() => {
      expect(container.querySelector('.muse-desktop-sidebar')).toBeNull()
    })
    fireEvent.keyDown(window, { key: 'b', code: 'KeyB', ctrlKey: true })
    await waitFor(() => {
      expect(container.querySelector('.muse-desktop-sidebar')).not.toBeNull()
    })

    // Terminal create refusal displays fixed error banner & dismisses it
    harness.shouldFailCreate = true
    fireEvent.keyDown(window, { key: '`', code: 'Backquote', ctrlKey: true, shiftKey: true })
    const terminalErrorAlert = await screen.findByRole('alert')
    expect(terminalErrorAlert.textContent).toContain(UI_TEXT.desktop.panelTerminalCreateFailed)
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.bannerDismiss }))
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull()
    })

    // Closing a running terminal with child processes opens ExitConfirmDialog, then confirms close
    harness.hasChildren = true
    const closeBtn = screen.getByRole('button', {
      name: `${UI_TEXT.desktop.workbenchCloseTerminal}: bash`,
    })
    fireEvent.click(closeBtn)
    const confirmDialog = await screen.findByRole('alertdialog')
    expect(confirmDialog.textContent).toContain('bash')
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.desktop.panelCloseConfirm }))
    await waitFor(() => {
      expect(harness.closedIds).toContain('term-0')
    })

    // Live opened agent session + exit event closes immediately without dialog
    act(() => {
      harness.emitOpened({
        id: 'agent-1',
        title: 'Verify',
        agent: { label: 'Verify', runId: 'run-1', command: 'npm test' },
      })
    })
    const stopBtn = await screen.findByRole('button', {
      name: `${UI_TEXT.desktop.panelStop} Verify`,
    })
    act(() => {
      harness.emitExit('agent-1', 0)
    })
    fireEvent.click(stopBtn)
    await waitFor(() => {
      expect(harness.closedIds).toContain('agent-1')
    })

    // Verify LayoutStore persisted valid JSON on disk
    await harness.flush()
    const saved = await harness.layoutStore.get({ workspaceRoot: harness.workspaceDir })
    expect(saved).not.toBeNull()
    expect(saved?.version).toBe(2)
  })
})
