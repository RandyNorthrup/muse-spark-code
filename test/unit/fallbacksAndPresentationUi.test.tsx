// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HostServices } from '../../src/shared/hostApi/methods'
import { EN } from '../../src/shared/l10n/en'
import { BASE_LOCALE, setUiText, UI_TEXT } from '../../src/shared/l10n/text'
import { createFallbackUi } from '../../src/webview/fallbacks/services'
import { SettingsPage } from '../../src/webview/fallbacks/SettingsPage'
import { createPresentationUi } from '../../src/webview/presentation/presentationUi'

const flushUi = async () => {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0)
    })
  })
}

beforeEach(() => {
  setUiText(EN, BASE_LOCALE)
})

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

describe('Fallback UI services, SettingsPage, and Presentation UI suites', () => {
  it('handles createFallbackUi notify, status, progress, confirm, pick, input, openExternal, clipboard, and dispose', async () => {
    const mount = document.createElement('div')
    document.body.append(mount)
    const ranCommands: string[] = []
    const ui = createFallbackUi(mount, (id) => {
      ranCommands.push(id)
    })

    // Notify + dismiss toast, status + command click, progress
    await ui.request('ui/notify', { severity: 'information', message: 'Build finished' })
    await ui.request('ui/status', {
      id: 'stat-1',
      text: 'Muse Ready',
      visible: true,
      command: 'museSpark.open',
    })
    await ui.request('ui/progress', {
      id: 'prog-1',
      title: 'Indexing',
      message: 'Scanning',
      fraction: 0.5,
      done: false,
    })
    await flushUi()

    expect(screen.getByText('Build finished')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Muse Ready' }))
    expect(ranCommands).toEqual(['museSpark.open'])

    const dismissButton = mount.querySelector<HTMLButtonElement>(':scope .fallback-toast button')
    if (dismissButton !== null) fireEvent.click(dismissButton)
    await flushUi()

    // Confirm: select choice & abort via AbortSignal
    const confirmPromise = ui.request('ui/confirm', {
      title: 'Delete file',
      message: 'Remove temp.txt?',
      choices: [
        { id: 'yes', title: 'Delete' },
        { id: 'no', title: 'Keep' },
      ],
    })
    await flushUi()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await confirmPromise).toBe('yes')

    const abortController = new AbortController()
    const abortedConfirm = ui.request(
      'ui/confirm',
      { title: 'Abort me', message: 'Pending', choices: [{ id: 'ok', title: 'OK' }] },
      abortController.signal,
    )
    await flushUi()
    abortController.abort()
    await expect(abortedConfirm).rejects.toThrow('MHP_CANCELLED')

    // Picker: multiple selection + search filter + no matches + confirm
    const pickPromise = ui.request('ui/pick', {
      title: 'Choose targets',
      multiple: true,
      items: [
        { id: 'a', title: 'Alpha' },
        { id: 'b', title: 'Beta' },
      ],
    })
    await flushUi()
    const searchInput = screen.getByLabelText<HTMLInputElement>(UI_TEXT.paletteFilterPlaceholder)
    fireEvent.change(searchInput, { target: { value: 'zzz' } })
    expect(screen.getByRole('status')).toHaveTextContent(UI_TEXT.fallbackNoMatches)
    fireEvent.change(searchInput, { target: { value: '' } })
    fireEvent.click(screen.getByLabelText('Alpha'))
    fireEvent.click(screen.getByLabelText('Beta'))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.fallbackContinue }))
    expect(await pickPromise).toEqual(['a', 'b'])

    // Input: prefilled edit and submit
    const inputPromise = ui.request('ui/input', {
      title: 'Rename',
      prompt: 'New name',
      value: 'old',
    })
    await flushUi()
    fireEvent.change(screen.getByLabelText('New name'), { target: { value: 'renamed' } })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.fallbackContinue }))
    expect(await inputPromise).toBe('renamed')

    // OpenExternal: blocked popup shows alert, Escape cancels with MHP_CANCELLED
    const originalOpenDescriptor = Object.getOwnPropertyDescriptor(window, 'open')
    Object.defineProperty(window, 'open', {
      configurable: true,
      writable: true,
      value: () => null,
    })
    try {
      const extPromise = ui.request('ui/openExternal', { uri: 'https://example.test/docs' })
      await flushUi()
      fireEvent.click(screen.getByRole('button', { name: UI_TEXT.planOpen }))
      expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.fallbackActionFailed)
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      await expect(extPromise).rejects.toThrow('MHP_CANCELLED')
    } finally {
      if (originalOpenDescriptor !== undefined) {
        Object.defineProperty(window, 'open', originalOpenDescriptor)
      }
    }

    // Clipboard unsupported in jsdom throws MHP_UNSUPPORTED_CAPABILITY
    await expect(ui.request('ui/clipboard', { text: 'hello' })).rejects.toThrow(
      'MHP_UNSUPPORTED_CAPABILITY',
    )

    // Pending prompt cancels on dispose and subsequent calls throw MHP_UI_DISPOSED
    const pendingOnDispose = ui.request('ui/input', { title: 'Closing', prompt: 'Wait' })
    await flushUi()
    act(() => {
      ui.dispose()
    })
    await expect(pendingOnDispose).rejects.toThrow('MHP_CANCELLED')
    await expect(
      ui.request('ui/notify', { severity: 'information', message: 'late' }),
    ).rejects.toThrow('MHP_UI_DISPOSED')
  })

  it('edits and saves string, numeric, and boolean settings in SettingsPage including carrier failure alerts', async () => {
    const updates: unknown[] = []
    let shouldFail = false
    const services = {
      request: (_method: string, params: unknown) => {
        if (shouldFail) return Promise.reject(new Error('MHP_SETTINGS_LOCKED'))
        updates.push(params)
        return Promise.resolve(null)
      },
    } as unknown as HostServices

    render(
      <SettingsPage
        scope="workspace"
        services={services}
        entries={[
          { key: 'model', title: 'Model', description: 'Default model', value: 'muse-spark' },
          { key: 'budget', title: 'Budget', description: 'Daily cap', value: 5 },
          { key: 'auto', title: 'Auto', description: 'Enable auto', value: false },
        ]}
      />,
    )

    const saveBtn = screen.getByRole<HTMLButtonElement>('button', { name: UI_TEXT.goalEditSave })
    expect(saveBtn.disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'muse-ember-1.1' } })
    fireEvent.change(screen.getByLabelText('Budget'), { target: { value: '10' } })
    fireEvent.click(screen.getByLabelText('Auto'))
    expect(saveBtn.disabled).toBe(false)

    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(updates).toHaveLength(3)
    })

    // Carrier failure sets role="alert"
    shouldFail = true
    fireEvent.change(screen.getByLabelText('Model'), { target: { value: 'broken' } })
    fireEvent.click(saveBtn)
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.fallbackActionFailed)
    })
  })

  it('mounts every lazy presentation surface (Plans, Roles, Diff, Manager, Walkthrough) and disposes cleanly', async () => {
    const mount = document.createElement('div')
    document.body.append(mount)
    const errors: string[] = []
    let reloadCount = 0
    const presentation = createPresentationUi(mount, {
      onReload: () => {
        reloadCount += 1
      },
      onError: (code) => {
        errors.push(code)
      },
    })

    // 1. PlanPage: read, open, implement, and carrier failure
    const planEvents: string[] = []
    let shouldFailPlanOpen = false
    act(() => {
      presentation.showPlans({
        plans: [{ fileName: 'plan-a.md', relativePath: 'plans\\plan-a.md', title: 'Release Plan' }],
        onRead: (name) => {
          planEvents.push(`read:${name}`)
          return Promise.resolve('# Plan Body\n1. Ship cleanly')
        },
        onOpen: (name) => {
          if (shouldFailPlanOpen) return Promise.reject(new Error('MHP_OPEN_FAILED'))
          planEvents.push(`open:${name}`)
          return Promise.resolve()
        },
        onImplement: (name) => {
          planEvents.push(`implement:${name}`)
          return Promise.resolve()
        },
      })
    })
    const planBtn = await screen.findByRole('button', { name: 'Release Plan' })
    fireEvent.click(planBtn)
    await waitFor(() => {
      expect(screen.getByText(/# Plan Body/)).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.planOpen }))
    await waitFor(() => {
      expect(planEvents).toContain('open:plan-a.md')
    })
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.implementPlan }))
    await waitFor(() => {
      expect(planEvents).toContain('implement:plan-a.md')
    })
    shouldFailPlanOpen = true
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.planOpen }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.fallbackActionFailed)
    })

    // 2. RoleTrafficPage
    const openedRoles: string[] = []
    act(() => {
      presentation.showRoles({
        rolesTitle: 'Team Roles',
        trafficTitle: 'Handoff Traffic',
        roles: [
          {
            id: 'r-1',
            name: 'Reviewer',
            providerId: 'meta',
            modelId: 'muse-spark',
            status: 'running',
            capabilities: ['diff', 'lint'],
          },
        ],
        traffic: [
          {
            id: 't-1',
            sourceId: 'r-1',
            targetId: 'orchestrator',
            at: Date.parse('2026-12-09T10:00:00.000Z'),
            summary: 'Checked 4 files',
          },
        ],
        onOpenRole: (id) => {
          openedRoles.push(id)
          return Promise.resolve()
        },
      })
    })
    const roleBtn = await screen.findByRole('button', { name: 'Reviewer' })
    fireEvent.click(roleBtn)
    await waitFor(() => {
      expect(openedRoles).toEqual(['r-1'])
    })
    expect(screen.getByText('Checked 4 files')).toBeTruthy()

    // 3. DiffPage
    const decisions: string[] = []
    act(() => {
      presentation.showDiff({
        title: 'Review Edit',
        hunks: [
          {
            id: 'h-1',
            uri: 'src/index.ts',
            expectedVersion: 1,
            range: { start: { line: 0, character: 0 }, end: { line: 0, character: 10 } },
            before: 'const a = 1',
            after: 'const a = 2',
          },
          {
            id: 'h-2',
            uri: 'src/util.ts',
            expectedVersion: 1,
            range: { start: { line: 0, character: 0 }, end: { line: 0, character: 3 } },
            before: 'old',
            after: 'new',
          },
        ],
        onDecide: (id, decision) => {
          decisions.push(`${String(id)}:${decision}`)
          return Promise.resolve()
        },
      })
    })
    const acceptBtns = await screen.findAllByRole('button', { name: UI_TEXT.reviewAccept })
    fireEvent.click(acceptBtns[0]!)
    const rejectBtns = screen.getAllByRole('button', { name: UI_TEXT.reject })
    fireEvent.click(rejectBtns[1]!)
    await waitFor(() => {
      expect(decisions).toEqual(['h-1:accept', 'h-2:reject'])
    })

    // 4. ManagerPage
    const managerRuns: string[] = []
    act(() => {
      presentation.showManager({
        kind: 'skills',
        actions: [
          {
            id: 'refresh',
            title: 'Reload Skills',
            run: () => {
              managerRuns.push('refresh')
              return Promise.resolve()
            },
          },
        ],
        entries: [
          {
            id: 'sk-1',
            title: 'Verify Release',
            detail: 'Checks tags and assets',
            actions: [
              {
                id: 'fail',
                title: 'Run Broken',
                run: () => Promise.reject(new Error('MHP_SKILL_FAILED')),
              },
            ],
          },
        ],
      })
    })
    const reloadBtn = await screen.findByRole('button', { name: 'Reload Skills' })
    fireEvent.click(reloadBtn)
    await waitFor(() => {
      expect(managerRuns).toEqual(['refresh'])
    })
    fireEvent.click(screen.getByRole('button', { name: 'Run Broken' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(UI_TEXT.fallbackActionFailed)
    })

    // 5. Walkthrough
    const walkthroughPosts: unknown[] = []
    act(() => {
      presentation.showWalkthrough({
        steps: [
          {
            id: 'step-1',
            title: 'Sign in',
            description: 'Connect your Meta account',
            action: { type: 'openAccount' } as unknown as Parameters<
              Parameters<typeof presentation.showWalkthrough>[0]['post']
            >[0],
            actionTitle: 'Open Account',
          },
        ],
        post: (payload) => {
          walkthroughPosts.push(payload)
        },
      })
    })
    const stepBtn = await screen.findByRole('button', { name: 'Open Account' })
    fireEvent.click(stepBtn)
    expect(walkthroughPosts).toHaveLength(1)
    expect(errors).toEqual([])
    expect(reloadCount).toBe(0)

    // Dispose guards future show calls
    act(() => {
      presentation.dispose()
      presentation.dispose()
    })
    expect(() => {
      presentation.showWalkthrough({
        steps: [],
        post: (payload) => {
          walkthroughPosts.push(payload)
        },
      })
    }).toThrow('MHP_PRESENTATION_DISPOSED')
  })
})
