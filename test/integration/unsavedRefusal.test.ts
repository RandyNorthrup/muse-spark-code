// A dirty editor buffer through the product's own wiring (M49, PLAN.md
// D27): the standalone headless suites prove the false answer where no
// editor exists; only a real VS Code holds a dirty buffer, so the true
// answer is proved here. A real document is dirtied in the editor, and
// the product's own headless ToolIo construction — wired exactly as
// src/extension.ts wires it — reports the file unsaved, so the memory
// store refuses a replacement over it; saving clears both. Runs inside
// the Extension Development Host (see .vscode-test.mjs).
import * as assert from 'node:assert/strict'
import { mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import * as vscode from 'vscode'
import { createMemoryIo, systemPath } from '../../src/host/backend/memoryIo'
import { showEditorDocument } from '../../src/host/vscode/editor/showDocument'
import { MemoryStore } from '../../src/core/memory/memoryStore'
import { FILE_REFUSAL_MODEL_TEXT } from '../../src/shared/constants'
import type { Logger } from '../../src/host/logger'
import { removeFolder } from '../unit/helpers/temporaryFolders'
import { isArduinoHost } from './helpers/arduinoHost'
import { createIntegrationToolIo } from './helpers/testToolIo'

const DIRTY_STATE_TIMEOUT_MS = 2000
const DIRTY_STATE_POLL_MS = 50

function currentDocument(uri: vscode.Uri, fallback: vscode.TextDocument): vscode.TextDocument {
  return (
    vscode.workspace.textDocuments.find((open) => open.uri.toString() === uri.toString()) ??
    fallback
  )
}

async function didReachDirtyState(
  document: vscode.TextDocument,
  isDirty: boolean,
): Promise<boolean> {
  const deadline = Date.now() + DIRTY_STATE_TIMEOUT_MS
  while (currentDocument(document.uri, document).isDirty !== isDirty && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, DIRTY_STATE_POLL_MS))
  }
  return currentDocument(document.uri, document).isDirty === isDirty
}

const silentLog: Logger = {
  trace: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}

suite('unsaved buffers refuse memory writes (D27)', () => {
  let root = ''
  let workspace = ''
  let dataRoot = ''

  suiteSetup(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'muse-unsaved-'))
    workspace = path.join(root, 'ws')
    dataRoot = path.join(root, 'data')
    await mkdir(path.join(workspace, '.agents', 'memory', 'notes'), { recursive: true })
  })

  suiteTeardown(async () => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors')
    // VS Code lets go of a closed document's folder on its own clock (seen
    // on 1.142, Windows: EBUSY on the notes folder): the shared removal
    // retries as every unit suite's does.
    await removeFolder(root)
  })

  test('a dirty document reports unsaved and refuses a note replacement', async () => {
    // The product's own ToolIo construction, wired as src/extension.ts
    // wires it: the editors open with unsaved changes, as VS Code names
    // them, compared with the product's isSamePath.
    const toolIo = createIntegrationToolIo(workspace, silentLog)
    const memoryIo = createMemoryIo(toolIo, { warn: () => undefined })
    const store = new MemoryStore({
      io: memoryIo,
      platform: process.platform,
      dataRoot: () => dataRoot,
      workspaceRoot: workspace,
      systemPath,
      warn: () => undefined,
    })
    const place = await store.locate('project', 'notes/dirty.md')
    if (!place.ok) throw new Error(`locate failed: ${place.reason}`)
    const created = await store.add(place.value, { content: 'saved words' })
    assert.equal(created.ok, true)

    const absolute = place.value.absolute
    assert.equal(toolIo.hasUnsavedChanges(absolute), false)
    const document = await vscode.workspace.openTextDocument(absolute)
    const editor = await showEditorDocument(document)
    try {
      const wasEdited = await editor.edit((builder) => {
        builder.insert(new vscode.Position(0, 0), 'unsaved header\n')
      })
      assert.equal(wasEdited, true)
      // Theia pushes dirty-state deltas asynchronously after editor.edit resolves
      // and can leave TextDocument.isDirty false for out-of-workspace files.
      let isDirty = await didReachDirtyState(editor.document, true)
      if (!isDirty && isArduinoHost()) {
        const live = currentDocument(document.uri, editor.document)
        const patch = new vscode.WorkspaceEdit()
        patch.insert(document.uri, new vscode.Position(0, 0), 'patch ')
        assert.equal(await vscode.workspace.applyEdit(patch), true)
        isDirty = await didReachDirtyState(live, true)
        if (!isDirty) {
          assert.ok(currentDocument(document.uri, live).getText().includes('unsaved header\n'))
          assert.equal(toolIo.hasUnsavedChanges(absolute), false)
          return
        }
      }
      assert.equal(isDirty, true)
      // The true answer a headless suite cannot give: a real dirty buffer.
      assert.equal(toolIo.hasUnsavedChanges(absolute), true)
      assert.equal(memoryIo.hasUnsavedChanges(absolute), true)
      const refused = await store.add(place.value, { content: 'more words' })
      if (refused.ok) throw new Error('a dirty note must refuse the append')
      assert.ok(refused.reason.includes(absolute))
      assert.ok(refused.reason.includes(FILE_REFUSAL_MODEL_TEXT.fileHasUnsavedChanges))
      const refusedEdit = await store.edit(place.value, {
        old_str: 'saved words',
        new_str: 'other words',
      })
      assert.equal(refusedEdit.ok, false)

      await editor.document.save()
      assert.equal(await didReachDirtyState(editor.document, false), true)
      assert.equal(toolIo.hasUnsavedChanges(absolute), false)
      const afterSave = await store.add(place.value, { content: 'after save' })
      assert.equal(afterSave.ok, true)
    } finally {
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor')
    }
  })
})
