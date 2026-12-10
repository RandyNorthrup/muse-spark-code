// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  SearchableSelect,
  type SelectOption,
} from '../../src/webview/models/components/SearchableSelect'
import { ScheduleCard } from '../../src/webview/schedules/ScheduleCard'
import { scheduleViewV2Of } from '../../src/shared/scheduleV2'
import { UI_TEXT } from '../../src/shared/constants'
import { scheduleFixture } from './helpers/scheduleFixtures'
import { Usd } from '../../src/shared/usd'

afterEach(() => {
  cleanup()
})

describe('SearchableSelect and ScheduleCard real-code React workflows', () => {
  it('filters options by query and chips, preserves custom options, handles keyboard nav, and blocks disabled choices', () => {
    const options: readonly SelectOption[] = [
      {
        value: 'openrouter',
        label: 'OpenRouter',
        description: 'Multi-provider router',
        category: 'aggregator',
      },
      {
        value: 'ollama',
        label: 'Ollama',
        description: 'Local models',
        category: 'local',
        disabled: true,
        disabledReason: 'Not detected',
      },
      {
        value: 'custom',
        label: 'Custom Server',
        description: 'OpenAI compatible',
        category: 'custom',
      },
    ]
    const chips = [
      { value: 'aggregator', label: 'Aggregator' },
      { value: 'local', label: 'Local' },
    ]
    const pickedChips: (string | undefined)[] = []
    const selected: string[] = []

    const { rerender } = render(
      <SearchableSelect
        label="Provider"
        placeholder="Search providers"
        options={options}
        chips={chips}
        activeChip={undefined}
        onChip={(chip) => {
          pickedChips.push(chip)
        }}
        onSelect={(value) => {
          selected.push(value)
        }}
        footer={<span>Footer hint</span>}
      />,
    )

    // Toggle chip on and verify active chip toggles off when re-clicked.
    fireEvent.click(screen.getByRole('button', { name: 'Local' }))
    expect(pickedChips).toEqual(['local'])

    rerender(
      <SearchableSelect
        label="Provider"
        placeholder="Search providers"
        options={options}
        chips={chips}
        activeChip="local"
        onChip={(chip) => {
          pickedChips.push(chip)
        }}
        onSelect={(value) => {
          selected.push(value)
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Local' }))
    expect(pickedChips).toEqual(['local', undefined])

    // Focus opens listbox: local + custom remain visible; OpenRouter is filtered out.
    const combo = screen.getByRole('combobox')
    fireEvent.focus(combo)
    expect(screen.getByText('Not detected')).toBeTruthy()
    expect(screen.getByText('Custom Server')).toBeTruthy()
    expect(screen.queryByText('OpenRouter')).toBeNull()

    // Pressing Enter or mousedown on disabled option does not select it.
    fireEvent.keyDown(combo, { key: 'Enter' })
    fireEvent.mouseDown(screen.getByRole('option', { name: /Ollama/ }))
    expect(selected).toEqual([])

    // ArrowDown moves to Custom Server, Enter selects it; ArrowUp wraps back; Escape closes.
    fireEvent.keyDown(combo, { key: 'ArrowDown' })
    fireEvent.keyDown(combo, { key: 'Enter' })
    expect(selected).toEqual(['custom'])
    fireEvent.keyDown(combo, { key: 'ArrowUp' })
    fireEvent.keyDown(combo, { key: 'Escape' })
    expect(combo.getAttribute('aria-expanded')).toBe('false')

    // Type-ahead to non-matching string shows panelNoMatches; mousedown on enabled option selects; blur closes.
    fireEvent.change(combo, { target: { value: 'zzzz-no-match' } })
    expect(screen.getByText(UI_TEXT.panelNoMatches)).toBeTruthy()
    fireEvent.change(combo, { target: { value: 'Custom' } })
    fireEvent.mouseDown(screen.getByRole('option', { name: /Custom Server/ }))
    expect(selected).toEqual(['custom', 'custom'])
    fireEvent.blur(combo)
    expect(combo.getAttribute('aria-expanded')).toBe('false')
  })

  it('renders ScheduleCard metadata, paused/unknown states, lazy audit disclosure, and action buttons', () => {
    const actions: string[] = []
    const auditOpens: boolean[] = []
    let retries = 0
    let edits = 0

    const view = scheduleViewV2Of(
      scheduleFixture({
        name: 'Nightly Checks',
        paused: true,
        pauseReason: 'migrationConsentRequired',
        parallel: false,
        pinned: true,
        delivery: 'interrupt',
        end: { atMs: 1_800_000_000_000, afterRuns: 5 },
        grant: {
          rules: [
            {
              id: 'rule-1',
              kind: 'path',
              glob: 'src/**',
              access: 'read',
            },
          ],
          destinationIds: ['dest-1'],
          paidCapUsd: Usd.from(0.5).toAmount(),
        },
      }),
    )

    const renderCard = (
      schedule: ReturnType<typeof scheduleViewV2Of>,
      audit: Parameters<typeof ScheduleCard>[0]['audit'],
      isUnknown: boolean,
      conversationId: string | undefined,
    ) => (
      <ScheduleCard
        schedule={schedule}
        audit={audit}
        busy={false}
        unknown={isUnknown}
        targets={[]}
        currentConversationId={conversationId}
        onRetry={() => {
          retries += 1
        }}
        onAuditOpen={(isOpen) => {
          auditOpens.push(isOpen)
        }}
        onEdit={() => {
          edits += 1
        }}
        onAction={(method) => {
          actions.push(method)
        }}
      />
    )

    const { container, rerender } = render(renderCard(view, undefined, false, 'session-1'))

    expect(screen.getByText('Nightly Checks')).toBeTruthy()
    expect(screen.getByText(UI_TEXT.scheduleV2.messages.interruptWarning)).toBeTruthy()
    expect(
      screen.getByText(UI_TEXT.scheduleV2.messages.migrationConsent, { exact: false }),
    ).toBeTruthy()
    expect(screen.getByText('dest-1')).toBeTruthy()

    // Opening audit details requests schedules/grantAudit once.
    const detailsList = container.querySelectorAll('details')
    const auditDetails = detailsList[1]
    expect(auditDetails).toBeDefined()
    if (auditDetails !== undefined) {
      auditDetails.open = true
      fireEvent(auditDetails, new Event('toggle'))
    }
    expect(auditOpens).toEqual([true])
    expect(actions).toContain('schedules/grantAudit')

    // Click Edit, Resume (since paused), Revoke, Run Now, Remove.
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.editor.edit }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.resume }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.revoke }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.runNow }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.remove }))
    expect(edits).toBe(1)
    expect(actions).toEqual([
      'schedules/grantAudit',
      'schedules/resume',
      'schedules/revokeGrant',
      'schedules/runNow',
      'schedules/remove',
    ])

    // Render unknown state + loaded audit entries + active (unpaused) Pause button.
    const reportView = scheduleViewV2Of(
      scheduleFixture({
        name: 'Fleet Report',
        paused: false,
        action: {
          kind: 'report',
          reportKind: 'fleet',
          args: {},
          format: 'markdown',
          destinations: [
            { id: 'dest-2', kind: 'browser', location: 'local', whenInactive: 'wait' },
          ],
        },
      }),
    )
    rerender(
      renderCard(
        reportView,
        [
          {
            scheduleId: 'schedule-1',
            kind: 'used',
            atMs: 1_700_000_000_000,
            ruleId: 'rule-1',
            runId: 'run-9',
            actionClass: 'edit',
          },
        ],
        true,
        undefined,
      ),
    )
    expect(screen.getByText('fleet')).toBeTruthy()
    expect(screen.getByText(/run-9/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.editor.retry }))
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.scheduleV2.labels.pause }))
    expect(retries).toBe(1)
    expect(actions.at(-1)).toBe('schedules/pause')
  })
})
