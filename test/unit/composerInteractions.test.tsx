// @vitest-environment jsdom
// Real jsdom React interaction coverage of src/webview/components/Composer.tsx:
// keyboard shortcuts, slash commands, mentions, prompt menu, dictation gestures,
// banners/chips, and paste/drop file & URI handling.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { COMPOSER_MAX_ROWS, MAX_ATTACHMENT_BASE64_CHARS, UI_TEXT } from '../../src/shared/constants'
import type { SettingsSnapshot } from '../../src/shared/protocol'
import type { SlashCommand } from '../../src/shared/slashCommands'
import {
  Composer,
  rowsFor,
  type ComposerProps,
  type ImageData,
} from '../../src/webview/components/Composer'
import type { PaletteKeys } from '../../src/webview/components/Palette'

afterEach(() => {
  cleanup()
})

const BASE_SETTINGS: SettingsSnapshot = {
  preferredLocation: 'panel',
  initialPermissionMode: 'manual',
  autosave: true,
  attachOpenFile: true,
  useCtrlEnterToSend: false,
  hideOnboarding: false,
  focusView: false,
  respectGitIgnore: true,
  confidentialWorkspace: false,
  allowDangerouslySkipPermissions: false,
  archiveInactiveSessions: 14,
  modelApiReplyUsage: false,
  schedules: false,
  museCodeAutoReviewer: false,
  'estimator.optimize': 'cost',
}

const SLASH_COMMANDS: readonly SlashCommand[] = [
  { name: 'clear', detail: 'Clear chat', action: { type: 'clearConversation' } },
  { name: 'goal', detail: 'Set goal', action: { type: 'startGoal' } },
  { name: 'loop', detail: 'Start loop', action: { type: 'startLoop' } },
  { name: 'hook', detail: 'Run hook', action: { type: 'startHook' } },
  { name: 'handoff', detail: 'Handoff', action: { type: 'startHandoff' } },
  {
    name: 'review',
    detail: 'Run review skill',
    action: { type: 'insertSkill', selector: 'review' },
  },
]

function makeProps(overrides: Partial<ComposerProps> = {}): ComposerProps {
  let reqSeq = 0
  return {
    draft: '',
    placeholder: 'Ask anything',
    settings: BASE_SETTINGS,
    canSend: true,
    isRunning: false,
    modelLabel: 'Muse Spark 1.3',
    permissionMode: 'manual',
    context: undefined,
    paidBadge: undefined,
    onOpenUsage: () => undefined,
    focusRequests: 0,
    pendingInsert: undefined,
    attachments: [],
    attachmentEpoch: 1,
    attachmentSettlements: [],
    newAttachmentRequestId: () => `att-${String(++reqSeq)}`,
    mentionResults: undefined,
    editorContextLabel: undefined,
    referenceLabel: undefined,
    onDismissReference: () => undefined,
    dictation: { status: 'idle', reason: undefined, engine: 'system' },
    now: () => 1000,
    onDictation: () => undefined,
    onDismissEditorContext: () => undefined,
    onDraftChange: () => undefined,
    onInsertApplied: () => undefined,
    onSubmit: () => undefined,
    onStop: () => undefined,
    onFocusChange: () => undefined,
    onOpenPalette: () => undefined,
    onOpenModelPicker: () => undefined,
    onCyclePermissionMode: () => undefined,
    onOpenModeMenu: () => undefined,
    onOpenAttachMenu: () => undefined,
    onRemoveAttachment: () => undefined,
    onSearchMentions: () => undefined,
    onAttachImage: () => undefined,
    onRefuseFile: () => undefined,
    onDroppedUris: () => undefined,
    onCompact: () => undefined,
    banner: undefined,
    onDismissBanner: () => undefined,
    slashCommands: SLASH_COMMANDS,
    isMenuOpen: false,
    renderSlashPalette: (slot) => (
      <div role="listbox" id="palette-slot">
        <button
          type="button"
          onClick={() => {
            slot.onActiveRowChange('row-1')
            slot.onClose()
          }}
        >
          Close palette
        </button>
      </div>
    ),
    slashPaletteKeys: createRef<PaletteKeys | null>(),
    onSlashCommand: () => undefined,
    onSlashMenuOpen: () => undefined,
    ...overrides,
  }
}

describe('Composer keyboard, shell mode, chips, banner, and prompt menu', () => {
  it('computes rowsFor bounds and handles Enter, Ctrl+Enter, Shift+Tab, IME, shell mode, and Stop', () => {
    expect(rowsFor('one')).toBe(1)
    expect(rowsFor('a\nb\nc')).toBe(3)
    expect(rowsFor('line\n'.repeat(30))).toBe(COMPOSER_MAX_ROWS)
    expect(rowsFor('x', { scrollHeight: 100, rowHeight: 20 })).toBe(5)

    let submits = 0
    let stops = 0
    let cycles = 0
    const focuses: boolean[] = []
    const { rerender } = render(
      <Composer
        {...makeProps({
          draft: 'hello',
          onSubmit: () => {
            submits += 1
          },
          onStop: () => {
            stops += 1
          },
          onCyclePermissionMode: () => {
            cycles += 1
          },
          onFocusChange: (isFocused) => {
            focuses.push(isFocused)
          },
        })}
      />,
    )
    const box = screen.getByRole('textbox', { name: UI_TEXT.composerLabel })
    fireEvent.focus(box)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(submits).toBe(1)

    // Shift+Enter does not submit; IME Process key does not submit.
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(box, { key: 'Process' })
    expect(submits).toBe(1)

    // Shift+Tab cycles permission mode.
    fireEvent.keyDown(box, { key: 'Tab', shiftKey: true })
    expect(cycles).toBe(1)
    fireEvent.blur(box)
    expect(focuses).toEqual([true, false])

    // Ctrl+Enter mode ignores bare Enter and submits on Ctrl+Enter.
    rerender(
      <Composer
        {...makeProps({
          draft: '! git status',
          settings: { ...BASE_SETTINGS, useCtrlEnterToSend: true },
          onSubmit: () => {
            submits += 1
          },
        })}
      />,
    )
    expect(screen.getByText(UI_TEXT.composerShellMode)).toBeDefined()
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(submits).toBe(1)
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true })
    expect(submits).toBe(2)

    // Running state shows Stop button and queues placeholder.
    rerender(
      <Composer
        {...makeProps({
          draft: '',
          isRunning: true,
          canSend: false,
          onStop: () => {
            stops += 1
          },
        })}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.stopTitle }))
    expect(stops).toBe(1)
  })

  it('renders banner, chips, paid badge, prompt menu actions, and applies pendingInsert', async () => {
    const events: string[] = []
    let currentDraft = 'Save me'
    render(
      <Composer
        {...makeProps({
          draft: currentDraft,
          banner: 'Notice banner',
          editorContextLabel: 'src/a.ts L1-4',
          referenceLabel: 'Replying to: hi',
          paidBadge: { label: 'Paid: Search', title: 'Paid features active' },
          pendingInsert: ' @file.ts ',
          onDismissBanner: () => {
            events.push('dismissBanner')
          },
          onDismissEditorContext: () => {
            events.push('dismissEditor')
          },
          onDismissReference: () => {
            events.push('dismissRef')
          },
          onOpenUsage: () => {
            events.push('openUsage')
          },
          onOpenModelPicker: () => {
            events.push('openModel')
          },
          onOpenAttachMenu: () => {
            events.push('openAttach')
          },
          onOpenPalette: () => {
            events.push('openPalette')
          },
          onOpenModeMenu: () => {
            events.push('openMode')
          },
          onDraftChange: (next) => {
            currentDraft = next
          },
          onInsertApplied: () => {
            events.push('insertApplied')
          },
          onSavePrompt: (text) => {
            events.push(`save:${text}`)
          },
          onSharePrompt: (text) => {
            events.push(`share:${text}`)
          },
          onUseSavedPrompt: () => {
            events.push('useSaved')
          },
        })}
      />,
    )

    expect(currentDraft).toContain('@file.ts')
    expect(events).toContain('insertApplied')

    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.bannerDismiss }))
    fireEvent.click(
      screen.getByRole('button', { name: `${UI_TEXT.editorContextRemove}: src/a.ts L1-4` }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: `${UI_TEXT.referenceRemove}: Replying to: hi` }),
    )
    fireEvent.click(screen.getByText('Paid: Search'))
    fireEvent.click(
      screen.getByRole('button', { name: `${UI_TEXT.modelPillLabel}: Muse Spark 1.3` }),
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.attachTitle }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.commandsTitle }))
    fireEvent.click(
      screen.getByRole('button', {
        name: `${UI_TEXT.permissionModeTitle}: ${UI_TEXT.permissionModes.manual}`,
      }),
    )

    // Prompt toolbar button opens PopoverMenu and runs Save, Share, and Use Saved actions.
    const promptBtn = screen.getByRole('button', { name: UI_TEXT.promptLibrary })
    fireEvent.click(promptBtn)
    fireEvent.click(await screen.findByText(UI_TEXT.promptSave))
    fireEvent.click(promptBtn)
    fireEvent.click(await screen.findByText(UI_TEXT.sharePrompt))
    fireEvent.click(promptBtn)
    fireEvent.click(await screen.findByText(UI_TEXT.promptUseSaved))

    // Shift+contextmenu preserves native clipboard menu without opening the prompt popover.
    const box = screen.getByRole('textbox', { name: UI_TEXT.composerLabel })
    fireEvent.contextMenu(box, { shiftKey: true })

    expect(events).toEqual([
      'insertApplied',
      'dismissBanner',
      'dismissEditor',
      'dismissRef',
      'openUsage',
      'openModel',
      'openAttach',
      'openPalette',
      'openMode',
      'save:Save me',
      'share:Save me',
      'useSaved',
    ])
  })
})

describe('Composer slash menus, @mentions, dictation gestures, and file/URI paste & drop', () => {
  it('navigates slash palette, slash commands (Tab/Enter/Escape/loading/failed), and @mentions', () => {
    const drafts: string[] = []
    const ran: string[] = []
    let slashOpens = 0
    const mentionQueries: { id: number; query: string }[] = []
    const paletteRef = createRef<PaletteKeys | null>()
    let paletteHandled = 0
    paletteRef.current = {
      didHandleKey: () => {
        paletteHandled += 1
        return true
      },
    }

    const { rerender } = render(
      <Composer
        {...makeProps({
          draft: '/',
          slashPaletteKeys: paletteRef,
          onSlashMenuOpen: () => {
            slashOpens += 1
          },
          onDraftChange: (next) => {
            drafts.push(next)
          },
          onSlashCommand: (cmd) => {
            ran.push(cmd.name)
          },
          onSearchMentions: (id, query) => {
            mentionQueries.push({ id, query })
          },
        })}
      />,
    )
    const box = screen.getByRole('textbox', { name: UI_TEXT.composerLabel })
    if (!(box instanceof HTMLTextAreaElement)) throw new TypeError('expected textarea')
    fireEvent.focus(box)
    box.setSelectionRange(1, 1)
    fireEvent.click(box)
    expect(slashOpens).toBeGreaterThan(0)
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    expect(paletteHandled).toBe(1)

    // Loading and failed slash menu states.
    rerender(<Composer {...makeProps({ draft: '/g', slashLoadState: 'loading' })} />)
    box.setSelectionRange(2, 2)
    fireEvent.click(box)
    expect(screen.getByText(UI_TEXT.loadingOutput)).toBeDefined()

    rerender(<Composer {...makeProps({ draft: '/g', slashLoadState: 'failed' })} />)
    expect(screen.getByText(UI_TEXT.surfaceLoadFailed)).toBeDefined()

    // Ready slash commands: navigate and press Enter on goal, loop, hook, handoff, review, clear.
    for (const [query, expectedDraft] of [
      ['/go', '/goal '],
      ['/lo', '/loop '],
      ['/ho', '/hook run '],
      ['/ha', '/handoff '],
      ['/re', '/review '],
    ] as const) {
      rerender(
        <Composer
          {...makeProps({
            draft: query,
            onDraftChange: (next) => {
              drafts.push(next)
            },
          })}
        />,
      )
      box.setSelectionRange(query.length, query.length)
      fireEvent.click(box)
      fireEvent.keyDown(box, { key: 'Enter' })
      expect(drafts.at(-1)).toBe(expectedDraft)
    }

    // Tab completes plain command; Enter runs it; Escape dismisses.
    rerender(
      <Composer
        {...makeProps({
          draft: '/cl',
          onDraftChange: (next) => {
            drafts.push(next)
          },
          onSlashCommand: (cmd) => {
            ran.push(cmd.name)
          },
        })}
      />,
    )
    box.setSelectionRange(3, 3)
    fireEvent.click(box)
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'ArrowUp' })
    fireEvent.keyDown(box, { key: 'Tab' })
    expect(drafts.at(-1)).toBe('/clear')
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(ran).toEqual(['clear'])
    fireEvent.keyDown(box, { key: 'Escape' })
  })

  it('searches, navigates, selects, and dismisses @mentions', async () => {
    const drafts: string[] = []
    const mentionQueries: { id: number; query: string }[] = []
    const handleMentionSearch = (id: number, query: string) => {
      mentionQueries.push({ id, query })
    }
    const { rerender } = render(
      <Composer
        {...makeProps({
          draft: 'check @src',
          onDraftChange: (next) => {
            drafts.push(next)
          },
          onSearchMentions: handleMentionSearch,
        })}
      />,
    )
    const box = screen.getByRole('textbox', { name: UI_TEXT.composerLabel })
    if (!(box instanceof HTMLTextAreaElement)) throw new TypeError('expected textarea')
    box.setSelectionRange(10, 10)
    fireEvent.click(box)
    await waitFor(() => {
      expect(mentionQueries.some((entry) => entry.query === 'src')).toBe(true)
    })
    const activeReq = mentionQueries.at(-1)!
    rerender(
      <Composer
        {...makeProps({
          draft: 'check @src',
          mentionResults: {
            requestId: activeReq.id,
            items: [
              { path: 'src/a.ts', isFolder: false },
              { path: 'src/b.ts', isFolder: false },
            ],
          },
          onDraftChange: (next) => {
            drafts.push(next)
          },
          onSearchMentions: handleMentionSearch,
        })}
      />,
    )
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'ArrowUp' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(drafts.at(-1)).toContain('@src/a.ts')
    fireEvent.keyDown(box, { key: 'Escape' })
  })

  it('handles dictation gestures and paste/drop of URIs, private files, media, PDFs, and images', async () => {
    const actions: string[] = []
    let nowMs = 1000
    const { rerender } = render(
      <Composer
        {...makeProps({
          now: () => nowMs,
          dictation: { status: 'idle', reason: undefined, engine: 'system' },
          onDictation: (action) => {
            actions.push(action)
          },
        })}
      />,
    )
    const mic = screen.getByRole('button', { name: UI_TEXT.dictationLabel })
    const box = screen.getByRole('textbox', { name: UI_TEXT.composerLabel })

    // Pointer hold past threshold emits start then stop on window pointerup.
    fireEvent.pointerDown(mic, { button: 0 })
    nowMs = 2000
    fireEvent.pointerUp(window)
    // Secondary mouse button is ignored.
    fireEvent.pointerDown(mic, { button: 2 })
    // Mic keyboard Space press/release and Ctrl+D shortcut on textarea.
    nowMs = 3000
    fireEvent.keyDown(mic, { key: ' ' })
    nowMs = 3100
    fireEvent.keyUp(mic, { key: ' ' })
    fireEvent.keyDown(box, { key: 'd', ctrlKey: true })
    nowMs = 4500
    fireEvent.keyUp(box, { key: 'd' })
    expect(actions.length).toBeGreaterThanOrEqual(3)

    // Render unavailable, starting, listening, and paid museVoice states.
    rerender(
      <Composer
        {...makeProps({
          dictation: { status: 'unavailable', reason: 'No mic', engine: 'system' },
        })}
      />,
    )
    expect(screen.getByRole('button', { name: UI_TEXT.dictationLabel }).title).toBe('No mic')
    rerender(
      <Composer
        {...makeProps({
          dictation: { status: 'starting', reason: undefined, engine: 'museVoice' },
        })}
      />,
    )
    expect(
      screen.getByRole('textbox', { name: UI_TEXT.composerLabel }).getAttribute('placeholder'),
    ).toBe(UI_TEXT.dictationStarting)
    rerender(
      <Composer
        {...makeProps({
          dictation: { status: 'listening', reason: undefined, engine: 'museVoice' },
        })}
      />,
    )
    expect(
      screen.getByRole('textbox', { name: UI_TEXT.composerLabel }).getAttribute('placeholder'),
    ).toBe(UI_TEXT.dictationListening)

    // Paste & drop handling: URIs, private file refusal, streamed video refusal, PDF & PNG attach.
    const droppedUris: string[][] = []
    const refused: { name: string; reason: string }[] = []
    const attached: ImageData[] = []
    rerender(
      <Composer
        {...makeProps({
          onDroppedUris: (uris) => {
            droppedUris.push([...uris])
          },
          onRefuseFile: (name, reason) => {
            refused.push({ name, reason })
          },
          onAttachImage: (img) => {
            attached.push(img)
          },
        })}
      />,
    )
    fireEvent.paste(box, {
      clipboardData: {
        getData: (type: string) =>
          type === 'text/uri-list' ? 'file:///repo/README.md\nhttps://ignored.example' : '',
        files: [],
      },
    })
    expect(droppedUris).toEqual([['file:///repo/README.md']])

    const privateEnv = new File(['SECRET=1'], '.env.png', { type: 'image/png' })
    const clipMp4 = new File([new Uint8Array([0, 0, 0, 24])], 'clip.mp4', { type: 'video/mp4' })
    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], 'doc.pdf', {
      type: 'application/pdf',
    })
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'pic.png', {
      type: 'image/png',
    })
    const hugePdf = new File(['x'], 'huge.pdf', { type: 'application/pdf' })
    Object.defineProperty(hugePdf, 'size', { value: MAX_ATTACHMENT_BASE64_CHARS * 2 })

    const footer = box.closest('footer')!
    fireEvent.dragOver(footer)
    fireEvent.drop(footer, {
      dataTransfer: {
        getData: () => '',
        files: [privateEnv, clipMp4, pdfFile, pngFile, hugePdf],
      },
    })
    await waitFor(() => {
      expect(attached.length).toBeGreaterThanOrEqual(2)
    })
    expect(refused).toContainEqual({ name: '.env.png', reason: UI_TEXT.textFilePrivate })
    expect(refused).toContainEqual({ name: 'clip.mp4', reason: UI_TEXT.textFilePrivate })
    expect(refused).toContainEqual({ name: 'huge.pdf', reason: UI_TEXT.attachmentUnreadable })
    expect(
      attached.some((item) => item.name === 'doc.pdf' && item.mediaType === 'application/pdf'),
    ).toBe(true)
    expect(attached.some((item) => item.name === 'pic.png' && item.mediaType === 'image/png')).toBe(
      true,
    )
  })
})
