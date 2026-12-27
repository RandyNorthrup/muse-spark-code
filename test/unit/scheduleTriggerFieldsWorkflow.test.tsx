// @vitest-environment jsdom
// Real-code React UI workflow coverage for src/webview/schedules/TriggerFields.tsx:
// timeTrigger, UtcInput, and TriggerFields across all eight trigger kinds
// (once, interval, daily, weekdays, weekly, cron, event, afterEvent).
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { SCHEDULE_MIN_INTERVAL_MS, UI_TEXT } from '../../src/shared/constants'
import type { ScheduleDraft } from '../../src/shared/scheduleV2'
import type { EventSources } from '../../src/webview/schedules/ports'
import { timeTrigger, TriggerFields, UtcInput } from '../../src/webview/schedules/TriggerFields'

const NOW_MS = Date.UTC(2026, 11, 9, 12, 30, 0)
const ZONE = 'UTC'

const SOURCES: EventSources = [
  {
    id: 'git',
    kinds: ['branchUpdated', 'tagCreated'],
    capability: { available: true },
  },
  {
    id: 'files',
    kinds: ['filesChanged'],
    capability: { available: true },
  },
  {
    id: 'offline-source',
    kinds: ['manual'],
    capability: { available: false, reason: 'Watcher unavailable' },
  },
]

describe('Schedule TriggerFields, UtcInput, and timeTrigger workflows', () => {
  type Trigger = ScheduleDraft['trigger']

  it('constructs valid default time triggers and rejects unknown kinds', () => {
    expect(timeTrigger('once', NOW_MS, ZONE).kind).toBe('once')
    expect(timeTrigger('interval', NOW_MS, ZONE)).toMatchObject({
      kind: 'interval',
      anchorMs: NOW_MS,
    })
    expect(timeTrigger('daily', NOW_MS, ZONE)).toMatchObject({
      kind: 'daily',
      everyDays: 1,
      anchorDate: '2026-12-09',
    })
    expect(timeTrigger('weekdays', NOW_MS, ZONE).kind).toBe('weekdays')
    expect(timeTrigger('weekly', NOW_MS, ZONE).kind).toBe('weekly')
    expect(timeTrigger('cron', NOW_MS, ZONE)).toEqual({ kind: 'cron', expression: '* * * * *' })
    expect(() => timeTrigger('unknown', NOW_MS, ZONE)).toThrow(UI_TEXT.scheduleV2.editor.invalid)
  })

  it('renders and edits UtcInput and all six time trigger editors', () => {
    const utcChanges: (number | undefined)[] = []
    const changes: Trigger[] = []
    const validity: boolean[] = []

    const renderTrigger = (trigger: Trigger, rerender?: ReturnType<typeof render>['rerender']) => {
      const node = (
        <div>
          <UtcInput
            value={NOW_MS}
            label="End at"
            onChange={(value) => {
              utcChanges.push(value)
            }}
          />
          <TriggerFields
            trigger={trigger}
            nowMs={NOW_MS}
            zone={ZONE}
            sources={SOURCES}
            onChange={(next) => {
              changes.push(next)
            }}
            onValid={(isValid) => {
              validity.push(isValid)
            }}
          />
        </div>
      )
      return rerender === undefined ? render(node) : (rerender(node), undefined)
    }

    // 1. once + UtcInput
    const view = renderTrigger({ kind: 'once', atMs: NOW_MS + 120_000 })!
    const utcField = screen.getByLabelText('End at')
    fireEvent.change(utcField, { target: { value: '2026-12-10T09:15' } })
    fireEvent.change(utcField, { target: { value: '' } })
    expect(utcChanges).toEqual([Date.parse('2026-12-10T09:15Z'), undefined])

    const onceField = screen.getByLabelText(UI_TEXT.scheduleV2.editor.dateTimeLocal)
    fireEvent.change(onceField, { target: { value: '2026-12-09T14:00' } })
    fireEvent.change(onceField, { target: { value: '' } })
    expect(changes[0]?.kind).toBe('once')
    expect(changes[1]).toEqual({ kind: 'once', atMs: NaN })

    // Switch kind select to interval, daily, weekdays, weekly, cron, event, afterEvent
    const kindSelect = screen.getByLabelText(UI_TEXT.scheduleV2.labels.trigger)
    fireEvent.change(kindSelect, { target: { value: 'interval' } })
    fireEvent.change(kindSelect, { target: { value: 'event' } })
    fireEvent.change(kindSelect, { target: { value: 'afterEvent' } })
    expect(changes.some((item) => item.kind === 'interval')).toBe(true)
    expect(changes.some((item) => item.kind === 'event')).toBe(true)
    expect(changes.some((item) => item.kind === 'afterEvent')).toBe(true)

    // 2. interval
    renderTrigger(
      { kind: 'interval', everyMs: 5 * SCHEDULE_MIN_INTERVAL_MS, anchorMs: NOW_MS },
      view.rerender,
    )
    fireEvent.change(screen.getByLabelText(UI_TEXT.scheduleV2.editor.minutes), {
      target: { value: '15' },
    })
    expect(changes.at(-1)).toMatchObject({
      kind: 'interval',
      everyMs: 15 * SCHEDULE_MIN_INTERVAL_MS,
    })

    // 3. cron
    renderTrigger({ kind: 'cron', expression: '0 9 * * 1-5' }, view.rerender)
    fireEvent.change(screen.getByLabelText(UI_TEXT.scheduleV2.editor.cronExpression), {
      target: { value: '*/10 * * * *' },
    })
    expect(changes.at(-1)).toEqual({ kind: 'cron', expression: '*/10 * * * *' })

    // 4. daily (everyDays, anchorDate, Times valid + invalid)
    renderTrigger(
      { kind: 'daily', everyDays: 1, anchorDate: '2026-12-09', times: [{ hour: 9, minute: 0 }] },
      view.rerender,
    )
    fireEvent.change(screen.getByLabelText(UI_TEXT.scheduleV2.editor.everyDays), {
      target: { value: '3' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.scheduleV2.editor.anchorDate), {
      target: { value: '2026-12-15' },
    })
    fireEvent.change(screen.getByLabelText(UI_TEXT.scheduleV2.editor.times), {
      target: { value: '08:30, bad' },
    })
    expect(changes.at(-1)).toMatchObject({
      kind: 'daily',
      times: [
        { hour: 8, minute: 30 },
        { hour: NaN, minute: NaN },
      ],
    })

    // 5. weekdays
    renderTrigger({ kind: 'weekdays', times: [{ hour: 10, minute: 15 }] }, view.rerender)
    fireEvent.change(screen.getByLabelText(UI_TEXT.scheduleV2.editor.times), {
      target: { value: '11:45' },
    })
    expect(changes.at(-1)).toEqual({ kind: 'weekdays', times: [{ hour: 11, minute: 45 }] })

    // 6. weekly (toggle day checkboxes & edit per-day times)
    renderTrigger(
      { kind: 'weekly', days: [{ weekday: 1, times: [{ hour: 9, minute: 0 }] }] },
      view.rerender,
    )
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes.length).toBeGreaterThanOrEqual(7)
    fireEvent.click(boxes[2]!)
    expect(changes.at(-1)).toMatchObject({
      kind: 'weekly',
      days: [
        { weekday: 1, times: [{ hour: 9, minute: 0 }] },
        { weekday: 2, times: [{ hour: 0, minute: 0 }] },
      ],
    })
    const dayTimesInput = screen.getByDisplayValue('09:00')
    fireEvent.change(dayTimesInput, { target: { value: '16:20' } })
    expect(changes.at(-1)).toMatchObject({
      kind: 'weekly',
      days: [{ weekday: 1, times: [{ hour: 16, minute: 20 }] }],
    })
    fireEvent.click(boxes[1]!)
    expect(changes.at(-1)).toEqual({ kind: 'weekly', days: [] })
    expect(validity.length).toBeGreaterThan(0)
  })

  it('renders event and afterEvent fields, source/event switches, unavailable source status, and condition validation', () => {
    const changes: Trigger[] = []
    const validity: { isValid: boolean; conditions: string | undefined }[] = []

    const eventTrigger: Trigger = {
      kind: 'event',
      source: 'git',
      event: 'branchUpdated',
      conditions: [{ field: 'branch', equals: 'main' }],
    }

    const buildFields = (trigger: Trigger) => (
      <TriggerFields
        trigger={trigger}
        nowMs={NOW_MS}
        zone={ZONE}
        sources={SOURCES}
        onChange={(next) => {
          changes.push(next)
        }}
        onValid={(isValid, conditions) => {
          validity.push({ isValid, conditions })
        }}
      />
    )

    const { rerender } = render(buildFields(eventTrigger))

    // Switch source to files, attempt unavailable source (ignored)
    const sourceSelect = screen.getByLabelText(UI_TEXT.scheduleV2.editor.source)
    fireEvent.change(sourceSelect, { target: { value: 'files' } })
    expect(changes.at(-1)).toMatchObject({ kind: 'event', source: 'files', event: 'filesChanged' })
    const countBeforeUnavailable = changes.length
    fireEvent.change(sourceSelect, { target: { value: 'offline-source' } })
    expect(changes).toHaveLength(countBeforeUnavailable)

    // Switch event kind
    const triggerSelects = screen.getAllByLabelText(UI_TEXT.scheduleV2.labels.trigger)
    fireEvent.change(triggerSelects[1]!, { target: { value: 'tagCreated' } })
    expect(changes.at(-1)).toMatchObject({ kind: 'event', event: 'tagCreated' })

    // Edit conditions: invalid line, valid line, empty
    const condBox = screen.getByLabelText(UI_TEXT.scheduleV2.editor.conditions)
    fireEvent.change(condBox, { target: { value: 'no-equals-sign' } })
    expect(validity.at(-1)?.isValid).toBe(false)
    fireEvent.change(condBox, { target: { value: 'branch=release' } })
    expect(validity.at(-1)?.isValid).toBe(true)
    expect(changes.at(-1)).toMatchObject({
      kind: 'event',
      conditions: [{ field: 'branch', equals: 'release' }],
    })
    fireEvent.change(condBox, { target: { value: '' } })
    expect(changes.at(-1)).toMatchObject({ kind: 'event', conditions: [] })

    // Unavailable source renders status alert; afterEvent renders composed time selector
    rerender(
      buildFields({
        kind: 'afterEvent',
        event: { kind: 'event', source: 'offline-source', event: 'manual', conditions: [] },
        time: { kind: 'weekdays', times: [{ hour: 8, minute: 0 }] },
      }),
    )
    expect(screen.getByRole('status').textContent).toBe('Watcher unavailable')
    const afterSelects = screen.getAllByLabelText(UI_TEXT.scheduleV2.labels.trigger)
    fireEvent.change(afterSelects[2]!, { target: { value: 'cron' } })
    expect(changes.at(-1)).toMatchObject({
      kind: 'afterEvent',
      time: { kind: 'cron', expression: '* * * * *' },
    })
  })
})
