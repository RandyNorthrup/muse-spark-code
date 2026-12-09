import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PromptImporter, PromptSharer } from '../../src/core/prompts/promptImport'
import { PromptLibrary, type PromptVariablesPort } from '../../src/core/prompts/promptLibrary'
import { PromptStore } from '../../src/core/prompts/promptStore'
import {
  PromptCommands,
  promptContextText,
  type PromptUiPort,
} from '../../src/host/prompts/promptCommands'
import { PROMPT_WORKSPACE_FOLDER, UI_TEXT } from '../../src/shared/constants'
import { serialisePromptFile, type SavedPrompt } from '../../src/shared/prompts'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

async function makeWorkDirs(prefix: string): Promise<{ dataDir: string; workspaceDir: string }> {
  const root = await roots.fresh(prefix)
  const dataDir = path.join(root, 'data')
  const workspaceDir = path.join(root, 'ws')
  await mkdir(dataDir, { recursive: true })
  await mkdir(workspaceDir, { recursive: true })
  return { dataDir, workspaceDir }
}

function makeTemplate(id: string, title: string, body: string, tag: string): string {
  return serialisePromptFile({
    schemaVersion: 1,
    id,
    title,
    body,
    tags: [tag],
    variables: [{ name: 'topic', source: 'input' }],
    scope: 'user',
    createdAt: '2026-12-09T09:00:00.000Z',
    updatedAt: '2026-12-09T09:00:00.000Z',
    untrusted: false,
  })
}

interface ScriptedUiConfig {
  readonly picks: (string | undefined)[]
  readonly edits: ((
    draft: Parameters<PromptUiPort['edit']>[0],
    isNew: boolean,
  ) => Parameters<PromptUiPort['edit']>[0] | undefined)[]
  readonly previews: boolean[]
  readonly confirms: boolean[]
  readonly inputs: (string | undefined)[]
  readonly scopes: (SavedPrompt['scope'] | undefined)[]
}

function createPromptHarness(
  dataDir: string,
  workspaceDir: string,
  options: {
    readonly isConfidential?: boolean
    readonly canImportLinks?: boolean
    readonly selection?: string
    readonly importFiles?: Readonly<Record<string, string>>
  } = {},
) {
  let idCounter = 0
  let timeMs = Date.parse('2026-12-09T10:00:00.000Z')
  const store = new PromptStore(dataDir, workspaceDir)
  let syncedPrompts: readonly SavedPrompt[] = []
  const library = new PromptLibrary(
    store,
    {
      id: () => `prompt-${String(++idCounter)}`,
      now: () => {
        timeMs += 1000
        return new Date(timeMs).toISOString()
      },
    },
    {
      isOn: () => true,
      read: () => syncedPrompts,
      write: (prompts) => {
        syncedPrompts = [...prompts]
        return Promise.resolve()
      },
    },
  )

  const importFiles = options.importFiles ?? {}
  const importer = new PromptImporter({
    read: (source) => {
      const content = importFiles[source.location]
      return content === undefined
        ? Promise.reject(new Error(UI_TEXT.promptFileInvalid))
        : Promise.resolve(content)
    },
    isConfidentialWorkspace: () => options.isConfidential ?? false,
  })

  const released: { destination: 'copy' | 'file'; text: string; title: string }[] = []
  const sharer = new PromptSharer({
    isConfidentialWorkspace: () => options.isConfidential ?? false,
    redactRegisteredSecrets: (text) => text.replaceAll('SECRET_TOKEN', '[redacted]'),
    normalisePaths: (text) => text.replaceAll('/Users/dev', '[home]'),
    release: (destination, text, title, admit) => {
      admit()
      released.push({ destination, text, title })
      return Promise.resolve()
    },
  })

  const reports: string[] = []
  const inserted: string[] = []
  const shareHooks: string[] = []
  const uiQueue: ScriptedUiConfig = {
    picks: [],
    edits: [],
    previews: [],
    confirms: [],
    inputs: [],
    scopes: [],
  }

  const ui: PromptUiPort = {
    pick: <T extends string>(_title: string, _items: readonly { readonly id: T }[]) =>
      Promise.resolve(uiQueue.picks.shift() as T | undefined),
    edit: (draft, isNew) => {
      const handler = uiQueue.edits.shift()
      return Promise.resolve(handler === undefined ? undefined : handler(draft, isNew))
    },
    preview: () => Promise.resolve(uiQueue.previews.shift() ?? false),
    confirm: () => Promise.resolve(uiQueue.confirms.shift() ?? false),
    input: () => Promise.resolve(uiQueue.inputs.shift()),
    chooseScope: () => Promise.resolve(uiQueue.scopes.shift()),
    report: (message) => {
      reports.push(message)
      return Promise.resolve()
    },
  }

  const variables: PromptVariablesPort = {
    valueFor: (variable) => Promise.resolve(`val:${variable.name}`),
    review: () => Promise.resolve(true),
    insert: (text) => {
      inserted.push(text)
      return Promise.resolve()
    },
  }

  const commands = new PromptCommands({
    library,
    importer,
    sharer,
    ui,
    variables,
    hasWorkspace: () => true,
    editorSelection: () => options.selection,
    beforeShare: () => {
      shareHooks.push('before')
      return Promise.resolve()
    },
    afterShare: () => {
      shareHooks.push('after')
    },
    canImportLinks: options.canImportLinks ?? true,
  })

  return {
    commands,
    library,
    reports,
    inserted,
    released,
    shareHooks,
    uiQueue,
    getSynced: () => syncedPrompts,
  }
}

describe('PromptCommands and promptContextText real disk workflows', () => {
  it('validates promptContextText and executes save, use, copyToUser, share, library, and synchronise over PromptStore', async () => {
    expect(
      promptContextText({
        'museSpark.promptSource': 'composer',
        'museSpark.promptText': 'Review diff',
      }),
    ).toBe('Review diff')
    expect(
      promptContextText({
        'museSpark.promptSource': 'userMessage',
        'museSpark.promptText': 'Own message',
        'museSpark.transcriptRole': 'user',
        'museSpark.messageIsOwn': true,
      }),
    ).toBe('Own message')
    expect(
      promptContextText({
        'museSpark.promptSource': 'userMessage',
        'museSpark.promptText': 'Assistant message',
      }),
    ).toBeUndefined()
    expect(promptContextText({ bad: true })).toBeUndefined()

    const { dataDir, workspaceDir } = await makeWorkDirs('prompt-cmds-')

    const importedTemplate = makeTemplate(
      'ext-1',
      'Imported Prompt',
      'Audit {{topic}} carefully',
      'audit',
    )

    const harness = createPromptHarness(dataDir, workspaceDir, {
      selection: 'Check {{file}} for leaks',
      importFiles: {
        picker: importedTemplate,
        'https://example.test/prompt.md': importedTemplate,
      },
    })

    // Save from editor selection into workspace scope
    harness.uiQueue.edits.push((draft, isNew) => {
      expect(isNew).toBe(true)
      return { ...draft, title: 'Workspace Check', tags: ['sec'], scope: 'workspace' }
    })
    await harness.commands.save()

    // Save from composer context into user scope
    harness.uiQueue.edits.push((draft) => ({
      ...draft,
      title: 'User Note',
      tags: ['daily'],
      scope: 'user',
    }))
    await harness.commands.save({
      'museSpark.promptSource': 'composer',
      'museSpark.promptText': 'Daily status for {{selection}}',
    })

    // Blank selection refuses
    await expect(
      harness.commands.save({
        'museSpark.promptSource': 'composer',
        'museSpark.promptText': ' '.repeat(3),
      }),
    ).rejects.toThrow(UI_TEXT.promptFileInvalid)

    // Use saved prompt (index 0)
    harness.uiQueue.picks.push('0')
    await harness.commands.use()
    expect(harness.inserted).toHaveLength(1)

    // copyToUser on workspace prompt succeeds; on user prompt throws
    const listed = await harness.library.list(true)
    const wsIndex = listed.prompts.findIndex((p) => p.scope === 'workspace')
    const userIndex = listed.prompts.findIndex((p) => p.scope === 'user')
    harness.uiQueue.picks.push(String(wsIndex))
    harness.uiQueue.scopes.push('user')
    await harness.commands.copyToUser()

    harness.uiQueue.picks.push(String(userIndex))
    await expect(harness.commands.copyToUser()).rejects.toThrow(UI_TEXT.promptFileInvalid)

    // Ephemeral share from composer context (scrubs SECRET_TOKEN and /Users/dev)
    harness.uiQueue.picks.push('md')
    harness.uiQueue.previews.push(true)
    await harness.commands.share({
      'museSpark.promptSource': 'composer',
      'museSpark.promptText': 'Share Title\nInspect /Users/dev with SECRET_TOKEN',
    })
    expect(harness.released).toHaveLength(1)
    expect(harness.released[0]?.text).toContain('[redacted]')
    expect(harness.released[0]?.text).toContain('[home]')
    expect(harness.shareHooks).toEqual(['before', 'before', 'after'])

    await expect(
      harness.commands.share({ 'museSpark.promptSource': 'composer', 'museSpark.promptText': '' }),
    ).rejects.toThrow(UI_TEXT.promptFileInvalid)

    // Library menu flows: new, import (file & link), use, manage (edit, duplicate, copy, insert, share, delete)
    harness.uiQueue.picks.push('new')
    harness.uiQueue.edits.push(() => ({
      title: 'Created In Library',
      body: 'Hello {{name}}',
      tags: ['lib'],
      scope: 'workspace',
    }))
    await harness.commands.library()

    harness.uiQueue.picks.push('import', 'file')
    harness.uiQueue.scopes.push('user')
    harness.uiQueue.previews.push(true)
    await harness.commands.library()

    harness.uiQueue.picks.push('import', 'link')
    harness.uiQueue.inputs.push('https://example.test/prompt.md')
    harness.uiQueue.scopes.push('workspace')
    harness.uiQueue.previews.push(true)
    await harness.commands.library()

    harness.uiQueue.picks.push('use', '0')
    await harness.commands.library()

    const manageList = await harness.library.list(true)
    const managedWsIdx = String(manageList.prompts.findIndex((p) => p.scope === 'workspace'))

    // Manage -> edit
    harness.uiQueue.picks.push('manage', managedWsIdx, 'edit')
    harness.uiQueue.edits.push((draft, isNew) => {
      expect(isNew).toBe(false)
      return { ...draft, title: 'Edited Workspace Title' }
    })
    await harness.commands.library()

    // Manage -> duplicate & copy & run & share & delete
    harness.uiQueue.picks.push('manage', managedWsIdx, 'duplicate')
    await harness.commands.library()

    harness.uiQueue.picks.push('manage', managedWsIdx, 'copy')
    harness.uiQueue.scopes.push('user')
    await harness.commands.library()

    harness.uiQueue.picks.push('manage', managedWsIdx, 'run')
    await harness.commands.library()

    harness.uiQueue.picks.push('manage', managedWsIdx, 'share', 'file')
    harness.uiQueue.previews.push(true)
    await harness.commands.library()
    expect(harness.released.some((entry) => entry.destination === 'file')).toBe(true)

    const beforeDeleteList = await harness.library.list(true)
    const beforeDelete = beforeDeleteList.prompts.length
    harness.uiQueue.picks.push('manage', '0', 'delete')
    harness.uiQueue.confirms.push(true)
    await harness.commands.library()
    const afterDeleteList = await harness.library.list(true)
    expect(afterDeleteList.prompts.length).toBe(beforeDelete - 1)

    await harness.commands.synchronise()
    expect(harness.getSynced().length).toBeGreaterThan(0)
  })

  it('handles panel bridge actions, damaged scope reporting, and invalid payloads', async () => {
    const { dataDir, workspaceDir } = await makeWorkDirs('prompt-panel-')

    const importedTemplate = makeTemplate(
      'panel-import-1',
      'Panel Imported',
      'Body text {{topic}}',
      'panel',
    )
    const harness = createPromptHarness(dataDir, workspaceDir, {
      importFiles: { picker: importedTemplate, 'https://example.test/p.md': importedTemplate },
    })

    // saveDraft create & update
    const created = (await harness.commands.panel('saveDraft', {
      draft: { title: 'Panel Prompt', body: 'Hello {{selection}}', tags: ['ui'], scope: 'user' },
    })) as SavedPrompt
    expect(created.title).toBe('Panel Prompt')

    const updated = (await harness.commands.panel('saveDraft', {
      draft: {
        title: 'Panel Prompt v2',
        body: 'Updated {{selection}}',
        tags: ['ui'],
        scope: 'user',
      },
      previous: created,
    })) as SavedPrompt
    expect(updated.id).toBe(created.id)
    expect(updated.title).toBe('Panel Prompt v2')

    // duplicate & insert
    const duplicated = (await harness.commands.panel('duplicate', {
      prompt: updated,
      scope: 'workspace',
    })) as SavedPrompt
    expect(duplicated.scope).toBe('workspace')

    await harness.commands.panel('insert', updated)
    expect(harness.inserted).toContain('Updated val:selection')

    // importPreview + acceptImport
    harness.uiQueue.scopes.push('user')
    const preview = (await harness.commands.panel('importPreview', { kind: 'file' })) as {
      id: string
    }
    const accepted = (await harness.commands.panel('acceptImport', {
      previewId: preview.id,
    })) as SavedPrompt
    expect(accepted.title).toBe('Panel Imported')

    // sharePromptPreview + confirmPromptShare
    harness.uiQueue.picks.push('text')
    const sharePreview = (await harness.commands.panel('sharePromptPreview', updated)) as {
      id: string
      text: string
    }
    expect(sharePreview.text).toContain('Updated {{selection}}')
    await harness.commands.panel('confirmPromptShare', { previewId: sharePreview.id })
    expect(harness.released).toHaveLength(1)

    // invalidate clears pending previews
    await harness.commands.panel('invalidate', undefined)

    // remove stored prompt
    await harness.commands.panel('remove', duplicated)

    // Invalid payloads and unknown actions throw explicitly
    await expect(harness.commands.panel('saveDraft', { bad: true })).rejects.toThrow(
      UI_TEXT.promptFileInvalid,
    )
    await expect(harness.commands.panel('duplicate', { bad: true })).rejects.toThrow(
      UI_TEXT.promptFileInvalid,
    )
    await expect(harness.commands.panel('importPreview', { kind: 'invalid' })).rejects.toThrow(
      UI_TEXT.promptFileInvalid,
    )
    await expect(harness.commands.panel('acceptImport', {})).rejects.toThrow(
      UI_TEXT.promptFileInvalid,
    )
    await expect(harness.commands.panel('confirmPromptShare', {})).rejects.toThrow(
      UI_TEXT.promptFileInvalid,
    )
    await expect(harness.commands.panel('unknownAction', {})).rejects.toThrow(
      UI_TEXT.promptFileInvalid,
    )

    // Damage the workspace prompt folder by placing a corrupt .md file and confirm list & pickPrompt report it
    const wsPromptsDir = path.join(workspaceDir, ...PROMPT_WORKSPACE_FOLDER.split('/'))
    await mkdir(wsPromptsDir, { recursive: true })
    await writeFile(path.join(wsPromptsDir, 'corrupt.md'), 'not-valid-frontmatter', 'utf8')

    const listed = (await harness.commands.panel('list', undefined)) as {
      prompts: SavedPrompt[]
      error?: string
    }
    expect(listed.error).toContain(UI_TEXT.promptScopeWorkspace)

    harness.uiQueue.picks.push(undefined)
    await harness.commands.use()
    expect(harness.reports.some((msg) => msg.includes(UI_TEXT.promptScopeWorkspace))).toBe(true)
  })
})
