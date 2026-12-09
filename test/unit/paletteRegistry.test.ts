import { buildPalette, slashCommandsOf } from '../../src/shared/paletteRegistry'
import { paidFeaturePrice } from '../../src/shared/paid'
import { afterEach, describe, expect, it } from 'vitest'
import { EN } from '../../src/shared/l10n/en'
import { setUiText } from '../../src/shared/l10n/text'
import {
  backendLabel,
  filterPalette,
  flattenPalette,
  formatTokenWindow,
  type PaletteContext,
} from '../../src/shared/palette'
import { slashCommandsOf as referenceSlashCommandsOf } from '../../src/shared/reference/slashReference'
import { rankSlashCommands, type SlashCommand } from '../../src/shared/slashCommands'

/** Paid rows with their exact prices, as the loaded money chunk states them. */
function pricedPalette(context: PaletteContext) {
  return buildPalette(context, (feature) => paidFeaturePrice(feature))
}

const context: PaletteContext = {
  currentModel: { modelId: 'muse-spark-1.3', contextLimit: 1_007_997 },
  models: [],
  effort: 'xhigh',
  isThinkingEnabled: true,
  permissionMode: 'acceptEdits',
  isFocusView: false,
  useCtrlEnterToSend: true,
  usage: { inputTokens: 12_345, outputTokens: 678 },
  skills: [
    { selector: 'fix-bug', displayName: 'Fix bug', description: 'Fixes a bug' },
    {
      selector: 'acme:deploy',
      displayName: 'Deploy',
      description: 'Deploys',
      argumentHint: '<env>',
    },
  ],
  backend: 'museCode',
  paidFeatures: [],
  isKeyStored: false,
}

it('uses record effort tiers in the composer palette', () => {
  const groups = pricedPalette({
    ...context,
    models: [
      {
        modelId: 'muse-spark-1.3',
        displayLabel: 'Muse',
        isDefault: true,
        effortLevels: ['low', 'high'],
      },
    ],
  })
  expect(flattenPalette(groups).find((item) => item.id === 'effort')?.widget).toMatchObject({
    levels: ['low', 'high'],
  })
})

it('carries the served catalogue on the effort slider widget', () => {
  const groups = pricedPalette({
    ...context,
    models: [
      {
        modelId: 'muse-spark-1.3',
        displayLabel: 'Muse',
        isDefault: true,
        variants: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
        reasoningEffortVariants: [{ tier: 'xhigh', description: 'Deepest analysis' }],
        defaultReasoningEffort: 'max',
      },
    ],
  })
  expect(flattenPalette(groups).find((item) => item.id === 'effort')?.widget).toMatchObject({
    catalogue: {
      variants: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'],
      reasoningEffortVariants: [{ tier: 'xhigh', description: 'Deepest analysis' }],
      defaultReasoningEffort: 'max',
    },
  })
})

it('explains a refused tier on the effort row itself, where a screen reader reaches it (RVCM1063D #6)', () => {
  const groups = pricedPalette({
    ...context,
    models: [
      {
        modelId: 'muse-spark-1.3',
        displayLabel: 'Muse',
        isDefault: true,
        variants: ['low', 'high', 'turbo'],
        reasoningEffortVariants: [{ tier: 'turbo', description: 'Turbo boost' }],
        defaultReasoningEffort: 'high',
      },
    ],
  })
  const row = groups.flatMap((group) => group.items).find((item) => item.id === 'effort')
  expect(row?.isDisabled).toBe(false)
  expect(row?.detail).toContain('Turbo boost')
})

it('says why the effort row is disabled when no tier selects (RVCM1063D #6)', () => {
  const groups = pricedPalette({
    ...context,
    models: [{ modelId: 'muse-spark-1.3', displayLabel: 'Muse', isDefault: true, variants: [] }],
  })
  const row = groups.flatMap((group) => group.items).find((item) => item.id === 'effort')
  expect(row?.isDisabled).toBe(true)
  expect(row?.detail).toBe(EN.execEffortUnavailable)
})

it('disables the effort palette row when the record has no effort tiers', () => {
  const groups = pricedPalette({
    ...context,
    models: [
      { modelId: 'muse-spark-1.3', displayLabel: 'Muse', isDefault: true, effortLevels: [] },
    ],
  })
  expect(
    groups.flatMap((group) => group.items).find((item) => item.id === 'effort')?.isDisabled,
  ).toBe(true)
  expect(flattenPalette(groups).some((item) => item.id === 'effort')).toBe(false)
})

it('exposes prompt actions only with a bound host and keeps real tips', () => {
  const absent = flattenPalette(pricedPalette(context))
  expect(absent.filter((item) => item.action.type === 'promptCommand')).toEqual([])
  const bound = flattenPalette(pricedPalette({ ...context, arePromptCommandsBound: true })).filter(
    (item) => item.action.type === 'promptCommand',
  )
  expect(bound.map((item) => item.action)).toEqual([
    { type: 'promptCommand', command: 'library' },
    { type: 'promptCommand', command: 'use' },
    { type: 'promptCommand', command: 'share' },
  ])
  expect(bound.every((item) => item.tip !== undefined && item.tip.trim() !== '')).toBe(true)
})

describe('formatTokenWindow', () => {
  afterEach(() => {
    setUiText(EN, 'en')
  })

  it('formats millions, thousands and small counts', () => {
    expect(formatTokenWindow(1_007_997)).toBe('1M')
    expect(formatTokenWindow(200_000)).toBe('200K')
    expect(formatTokenWindow(12_345)).toBe('12.3K')
    expect(formatTokenWindow(512)).toBe('512')
    // Just under a million rounds to a thousand thousands: "1M", never "1,000K".
    expect(formatTokenWindow(999_950)).toBe('1M')
    expect(formatTokenWindow(999_949)).toBe('999.9K')
  })

  it('writes the digits the display language writes (M40)', () => {
    setUiText(EN, 'de')
    expect(formatTokenWindow(12_345)).toBe('12,3K')
    expect(formatTokenWindow(200_000)).toBe('200K')
  })
})

describe('the palette in the installed table (M40)', () => {
  afterEach(() => {
    setUiText(EN, 'en')
  })

  it('names the backend, the mode, the context window and the usage from the table', () => {
    setUiText(
      {
        ...EN,
        backendModelApi: 'Meta Model API (Schlüssel)',
        permissionModes: { ...EN.permissionModes, acceptEdits: 'Automatisch bearbeiten' },
        modelContextWindow: 'Kontext {tokens}',
        sessionUsageValue: '{input} ein · {output} aus',
      },
      'de',
    )
    expect(backendLabel('modelApi')).toBe('Meta Model API (Schlüssel)')
    const items = pricedPalette(context).flatMap((group) => group.items)
    expect(items.find((item) => item.id === 'switchModel')?.widget).toEqual({
      kind: 'value',
      text: 'muse-spark-1.3 (Kontext 1M)',
    })
    expect(items.find((item) => item.id === 'permissionMode')?.widget).toEqual({
      kind: 'value',
      text: 'Automatisch bearbeiten',
    })
    expect(items.find((item) => item.id === 'usage')?.widget).toEqual({
      kind: 'value',
      text: '12,3K ein · 678 aus',
    })
  })
})

/** The Customize group's row ids on a backend (M31). */
function customizeIds(backend: PaletteContext['backend']) {
  return pricedPalette({ ...context, backend })
    .find((group) => group.id === 'customize')
    ?.items.map((item) => item.id)
}

/** The MCP servers row's detail on a backend (M50). */
function mcpDetailOn(backend: PaletteContext['backend']) {
  return pricedPalette({ ...context, backend })
    .find((group) => group.id === 'customize')
    ?.items.find((item) => item.id === 'mcpServers')?.detail
}

/** The Skills group's row ids on a backend (M30). */
function skillIdsOn(backend: PaletteContext['backend']) {
  return pricedPalette({ ...context, backend })
    .find((group) => group.id === 'skills')
    ?.items.map((item) => item.id)
}

/** The export actions the slash group offers on a backend (M30). */
function exportActionsOn(backend: PaletteContext['backend']) {
  return pricedPalette({ ...context, backend })
    .find((group) => group.id === 'slash')
    ?.items.filter((item) => item.action.type === 'exportConversation')
    .map((item) => item.action)
}

/** Every action the slash group offers on a backend (M84). */
function slashActionsOn(backend: PaletteContext['backend']) {
  return (
    pricedPalette({ ...context, backend })
      .find((group) => group.id === 'slash')
      ?.items.map((item) => item.action) ?? []
  )
}

function backendRow(backend: PaletteContext['backend']) {
  return pricedPalette({ ...context, backend })
    .find((group) => group.id === 'account')
    ?.items.find((item) => item.id === 'backend')
}

function estimateRow(isAvailable?: boolean) {
  return pricedPalette({
    ...context,
    ...(isAvailable !== undefined && { estimateAvailable: isAvailable }),
  })
    .flatMap((group) => group.items)
    .find((item) => item.id === 'estimate')
}

describe('buildPalette', () => {
  it('offers deterministic reports on both backends separately from the problem report', () => {
    for (const backend of ['museCode', 'modelApi'] as const) {
      const groups = pricedPalette({ ...context, backend })
      const rows = groups.flatMap((group) => group.items)
      expect(rows.find((row) => row.id === 'showReport')).toMatchObject({
        label: EN.reportShowItem,
        slashName: 'report',
        action: { type: 'showReport' },
      })
      expect(rows.find((row) => row.id === 'issue')?.action).toEqual({ type: 'openReport' })
      expect(slashCommandsOf(groups).find((command) => command.name === 'report')?.detail).toBe(
        EN.reportSlashDescription,
      )
    }
  })

  it('offers estimate only after the local composer binding is available', () => {
    expect(estimateRow()).toBeUndefined()
    expect(estimateRow(false)).toBeUndefined()
    expect(estimateRow(true)).toMatchObject({
      slashName: 'estimate',
      label: EN.estimateTitle,
      detail: EN.estimateUsage,
      action: { type: 'insertSkill', selector: 'estimate' },
    })
  })

  it('lays out the seven Claude Code groups in order, with git and pull requests (M71), Review (M70) before Support', () => {
    expect(pricedPalette(context).map((group) => group.title)).toEqual([
      'Context',
      'Git and Pull Requests',
      'Model',
      'Customize',
      'Account & Usage',
      'Skills',
      'Slash Commands',
      'Review',
      'Support',
    ])
  })

  // M70: the review presets, the security preset and the review pane, on both backends.
  it('offers /review, the git presets, the security preset and the review pane on both backends', () => {
    for (const backend of ['museCode', 'modelApi'] as const) {
      const review = pricedPalette({ ...context, backend }).find((group) => group.id === 'review')
      expect(review?.items.map((item) => [item.id, item.action])).toEqual([
        ['review', { type: 'startReview' }],
        [
          'reviewUncommitted',
          { type: 'review', request: { scope: 'uncommitted', focus: 'general' } },
        ],
        ['reviewBranch', { type: 'review', request: { scope: 'branch', focus: 'general' } }],
        ['reviewCommit', { type: 'review', request: { scope: 'commit', focus: 'general' } }],
        [
          'reviewSecurity',
          { type: 'review', request: { scope: 'uncommitted', focus: 'security' } },
        ],
        ['reviewChanges', { type: 'openReviewPane' }],
      ])
    }
  })

  it('shows the current model, effort slider, toggles and mode as widgets', () => {
    const groups = pricedPalette(context)
    const items = groups.flatMap((group) => group.items)
    expect(items.find((item) => item.id === 'switchModel')?.widget).toEqual({
      kind: 'value',
      text: 'muse-spark-1.3 (1M context)',
    })
    expect(items.find((item) => item.id === 'effort')).toMatchObject({
      label: 'Effort (Extra High)',
      widget: {
        kind: 'slider',
        // The full UI range carries the Ultra tier (REASONSHAPES effort tiers).
        levels: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
        current: 'xhigh',
      },
      isSlider: true,
    })
    expect(items.find((item) => item.id === 'permissionMode')?.action).toEqual({
      type: 'openPermissionModes',
    })
    expect(items.find((item) => item.id === 'thinking')?.widget).toEqual({
      kind: 'toggle',
      isOn: true,
    })
    expect(items.find((item) => item.id === 'ctrlEnter')?.widget).toEqual({
      kind: 'toggle',
      isOn: true,
    })
    expect(items.find((item) => item.id === 'permissionMode')?.widget).toEqual({
      kind: 'value',
      text: 'Edit Automatically',
    })
    expect(items.find((item) => item.id === 'usage')?.widget).toEqual({
      kind: 'value',
      text: '12.3K in · 678 out',
    })
  })

  it('turns skills into slash rows with their argument hint', () => {
    const skills = pricedPalette(context).find((group) => group.id === 'skills')
    expect(skills?.items).toEqual([
      {
        id: 'manageSkills',
        tip: EN.paletteTips.manageSkills,
        label: 'Manage Skills…',
        detail: 'Turn Muse Code’s skills on or off',
        action: { type: 'manageSkills' },
      },
      {
        id: 'importSkills',
        tip: EN.paletteTips.importSkills,
        label: 'Import Skills…',
        detail: 'Copy your Claude Code or Codex skills into Muse Code',
        action: { type: 'importSkills' },
      },
      {
        id: 'skill:fix-bug',
        tip: 'Run the Fix bug skill.',
        label: '/fix-bug',
        detail: 'Fix bug',
        action: { type: 'insertSkill', selector: 'fix-bug' },
      },
      {
        id: 'skill:acme:deploy',
        tip: 'Run the Deploy skill.',
        label: '/acme:deploy',
        detail: 'Deploy — <env>',
        action: { type: 'insertSkill', selector: 'acme:deploy' },
      },
    ])
  })

  it('explains an unloaded or empty skill list with a disabled row', () => {
    const loading = pricedPalette({ ...context, skills: undefined }).find((g) => g.id === 'skills')
    expect(loading?.items.at(-1)).toMatchObject({ isDisabled: true, action: { type: 'none' } })
    const empty = pricedPalette({ ...context, skills: [] }).find((g) => g.id === 'skills')
    expect(empty?.items.at(-1)).toMatchObject({
      label: 'No skills available in this workspace',
      isDisabled: true,
    })
  })

  it('describes a missing model and usage honestly', () => {
    const groups = pricedPalette({ ...context, currentModel: undefined, usage: undefined })
    const items = groups.flatMap((group) => group.items)
    expect(items.find((item) => item.id === 'switchModel')?.widget).toEqual({
      kind: 'value',
      text: 'Starting Muse Code…',
    })
    expect(items.find((item) => item.id === 'usage')?.widget).toEqual({ kind: 'value', text: '—' })
    const noLimit = pricedPalette({
      ...context,
      currentModel: { modelId: 'm', contextLimit: undefined },
    })
    expect(noLimit.find((group) => group.id === 'model')?.items[0]?.widget).toEqual({
      kind: 'value',
      text: 'm',
    })
  })

  it('offers Resume in the Context group, opening the History dialog', () => {
    const context_group = pricedPalette(context).find((group) => group.id === 'context')
    expect(context_group?.items.find((item) => item.id === 'resume')).toMatchObject({
      label: 'Resume',
      action: { type: 'openHistory' },
    })
  })

  it('shows the backend in use under Account & Usage, opening the settings', () => {
    expect(backendRow('museCode')).toMatchObject({
      label: 'Backend',
      widget: { kind: 'value', text: 'Muse Code (Your Muse Subscription)' },
      action: { type: 'openSettings' },
    })
    expect(backendRow('modelApi')?.widget).toEqual({
      kind: 'value',
      text: 'Meta Model API (Your Key, Pay as You Go)',
    })
    expect(backendRow(undefined)?.widget).toEqual({ kind: 'value', text: '—' })
  })

  it('opens the Account & Usage dialog from its row and from /usage and /cost', () => {
    const groups = pricedPalette(context)
    const account = groups.find((group) => group.id === 'account')
    expect(account?.items[0]).toMatchObject({
      label: 'Account & Usage…',
      action: { type: 'openUsage' },
    })
    const slash = groups.find((group) => group.id === 'slash')
    expect(slash?.items.map((item) => item.label)).toEqual([
      '/hook run',
      '/agents',
      '/compact',
      '/handoff',
      '/goal',
      '/playback',
      '/legal',
      '/export',
      'Export Session Log…',
      'Export Session as JSON…',
      'Open Share File…',
      '/clear',
      '/logout',
      '/usage',
      '/cost',
    ])
    // M74: /handoff readies the prompt for the new conversation's goal.
    expect(slash?.items.find((item) => item.id === 'handoff')).toMatchObject({
      label: '/handoff',
      detail: 'Distil this conversation into a brief for a fresh one',
      action: { type: 'startHandoff' },
    })
    // D203: /playback runs at once, with no tools for its turn.
    expect(slash?.items.find((item) => item.id === 'playback')).toMatchObject({
      label: '/playback',
      detail: 'Muse states its own understanding of the goal, from memory only, with no tools',
      action: { type: 'startPlayback' },
    })
    expect(slash?.items.at(-2)?.action).toEqual({ type: 'openUsage' })
    expect(slash?.items.at(-1)?.action).toEqual({ type: 'openUsage' })
    expect(filterPalette(groups, '/cost').flatMap((group) => group.items.map((i) => i.id))).toEqual(
      ['costCommand'],
    )
  })

  it('offers worktrees in the Context group on both backends (M32)', () => {
    for (const backend of ['museCode', 'modelApi', undefined] as const) {
      const rows = pricedPalette({ ...context, backend })
        .find((group) => group.id === 'context')
        ?.items.filter((item) => item.id.endsWith('Worktree'))
        .map((item) => item.action)
      expect(rows, String(backend)).toEqual([{ type: 'newWorktree' }, { type: 'removeWorktree' }])
    }
  })

  it('offers commit, push, pull requests and the GitHub sign-in on both backends (M71, M123)', () => {
    for (const backend of ['museCode', 'modelApi', undefined] as const) {
      const rows = pricedPalette({ ...context, backend })
        .find((group) => group.id === 'git')
        ?.items.map((item) => item.action)
      expect(rows, String(backend)).toEqual([
        { type: 'gitAction', action: 'openCommit' },
        { type: 'gitAction', action: 'push' },
        { type: 'gitAction', action: 'openPullRequest' },
        { type: 'openPullRequestInConversation' },
        { type: 'gitAction', action: 'signInGitHubWithCode' },
        { type: 'gitAction', action: 'signOutGitHub' },
      ])
    }
  })

  it('offers the MCP and hooks views on Muse Code, beside the settings (M31)', () => {
    expect(customizeIds('museCode')).toEqual([
      'permissionMode',
      'focusView',
      'ctrlEnter',
      'mcpServers',
      'hooks',
      'importFromAgents',
      'memory',
      'settings',
      'keybindings',
    ])
    expect(customizeIds(undefined)).not.toContain('hooks')
    expect(customizeIds(undefined)).not.toContain('mcpServers')
  })

  it('offers the MCP view on the Model API backend too, which runs the servers (M50)', () => {
    expect(customizeIds('modelApi')).toEqual([
      'permissionMode',
      'focusView',
      'ctrlEnter',
      'mcpServers',
      'hooks',
      'importFromAgents',
      'memory',
      'settings',
      'keybindings',
    ])
    expect(mcpDetailOn('modelApi')).toBe(EN.mcpItemDetailModelApi)
    expect(mcpDetailOn('museCode')).toBe(EN.mcpItemDetail)
  })

  it('offers the import from other agents on both backends and signed out (M83)', () => {
    for (const backend of ['museCode', 'modelApi', undefined] as const) {
      const row = pricedPalette({ ...context, backend })
        .find((group) => group.id === 'customize')
        ?.items.find((item) => item.id === 'importFromAgents')
      expect(row, String(backend)).toEqual({
        id: 'importFromAgents',
        tip: EN.paletteTips.importFromAgents,
        label: EN.agentImportItem,
        detail: EN.agentImportDetailEvery,
        action: { type: 'importFromAgents' },
      })
    }
  })

  it('offers the Memory view on both backends, which share one memory (M49)', () => {
    for (const backend of ['museCode', 'modelApi', undefined] as const) {
      const row = pricedPalette({ ...context, backend })
        .find((group) => group.id === 'customize')
        ?.items.find((item) => item.id === 'memory')
      expect(row, String(backend)).toEqual({
        id: 'memory',
        tip: EN.paletteTips.memory,
        label: 'Memory…',
        slashName: 'memory',
        detail: 'The notes Muse keeps for later sessions',
        action: { type: 'showMemory' },
      })
    }
  })

  it('offers the saved plans in the Context group on both backends (M79)', () => {
    for (const backend of ['museCode', 'modelApi', undefined] as const) {
      const row = pricedPalette({ ...context, backend })
        .find((group) => group.id === 'context')
        ?.items.find((item) => item.id === 'plans')
      expect(row, String(backend)).toEqual({
        id: 'plans',
        tip: EN.paletteTips.plans,
        label: 'Plans…',
        detail: 'Saved plans in .agents/plans: open one or implement it',
        action: { type: 'showPlans' },
      })
    }
  })

  it('offers skill management on Muse Code only, where the CLI owns skills (M30)', () => {
    expect(skillIdsOn('museCode')?.slice(0, 2)).toEqual(['manageSkills', 'importSkills'])
    expect(skillIdsOn('modelApi')).toEqual(['skill:fix-bug', 'skill:acme:deploy'])
    expect(skillIdsOn(undefined)).toEqual(['skill:fix-bug', 'skill:acme:deploy'])
  })

  it('offers to continue Claude Code or Codex work where the session lists the skill (M30)', () => {
    const contextRows = (skills: PaletteContext['skills']) =>
      pricedPalette({ ...context, skills })
        .find((group) => group.id === 'context')
        ?.items.filter((item) => item.id.startsWith('continue:'))
    expect(contextRows(context.skills)).toEqual([])
    expect(contextRows(undefined)).toEqual([])
    const both = [
      { selector: 'resume-codex', displayName: 'resume-codex', description: 'c' },
      { selector: 'resume-claude', displayName: 'resume-claude', description: 'c' },
    ]
    expect(contextRows(both)).toEqual([
      {
        id: 'continue:claude',
        tip: EN.paletteTips['continue:claude'],
        label: 'Continue a Claude Code Session',
        detail: 'Pick up unfinished work in this conversation',
        action: { type: 'insertSkill', selector: 'resume-claude' },
      },
      {
        id: 'continue:codex',
        tip: EN.paletteTips['continue:codex'],
        label: 'Continue a Codex Session',
        detail: 'Pick up unfinished work in this conversation',
        action: { type: 'insertSkill', selector: 'resume-codex' },
      },
    ])
    expect(contextRows([both[0]!])?.map((item) => item.id)).toEqual(['continue:codex'])
  })

  it('exports Markdown on both backends and Muse Code’s session log on Muse Code (M30)', () => {
    expect(exportActionsOn('museCode')).toEqual([
      { type: 'exportConversation', format: 'markdown' },
      { type: 'exportConversation', format: 'sessionLog' },
      { type: 'exportConversation', format: 'json' },
    ])
    expect(exportActionsOn('modelApi')).toEqual([
      { type: 'exportConversation', format: 'markdown' },
      { type: 'exportConversation', format: 'json' },
    ])
  })

  it('lists portable JSON everywhere, the import only on the Model API backend (M84)', () => {
    expect(slashActionsOn('museCode')).toContainEqual({ type: 'openShareFile' })
    expect(slashActionsOn('museCode')).not.toContainEqual({ type: 'importSession' })
    expect(slashActionsOn('modelApi')).toContainEqual({ type: 'importSession' })
    expect(slashActionsOn('modelApi')).toContainEqual({ type: 'openShareFile' })
    expect(slashActionsOn(undefined)).toContainEqual({ type: 'openShareFile' })
    expect(slashActionsOn(undefined)).not.toContainEqual({ type: 'importSession' })
  })

  it('routes every enabled row to a real action', () => {
    const rows = flattenPalette(pricedPalette(context))
    for (const item of rows) {
      expect(item.action.type, item.id).not.toBe('none')
    }
  })
})

describe('filterPalette', () => {
  it('matches label or detail case-insensitively and drops empty groups', () => {
    const groups = pricedPalette(context)
    const filtered = filterPalette(groups, 'DEPLOY')
    expect(filtered.map((group) => group.id)).toEqual(['skills'])
    expect(filtered[0]?.items.map((item) => item.id)).toEqual(['skill:acme:deploy'])
    expect(filterPalette(groups, 'free the context window').map((g) => g.id)).toEqual(['slash'])
    expect(filterPalette(groups, 'zzz')).toEqual([])
    expect(filterPalette(groups, '  ')).toBe(groups)
  })
})

// M38: the prompt's "/" list.
describe('slashCommandsOf', () => {
  it('keeps /help local when an installed skill has the same selector', () => {
    const commands = slashCommandsOf(
      pricedPalette({
        ...context,
        skills: [{ selector: 'help', displayName: 'Help skill', description: 'Custom help' }],
      }),
    )
    expect(commands.find((command) => command.name === 'help')).toMatchObject({
      action: { type: 'openHelp' },
      detail: EN.referenceIntro,
    })
    expect(commands.filter((command) => command.name === 'help')).toHaveLength(1)
  })
  it('lists the rows with a slash name and the skills, each name once, never a disabled row', () => {
    const commands = slashCommandsOf(pricedPalette(context))
    const names = commands.map((command) => command.name)
    expect(names).toEqual([
      'resume',
      'sequences',
      'commit',
      'push',
      'pr',
      'checkout-pr',
      'github-login',
      'github-logout',
      'model',
      'permissions',
      'mcp',
      'hooks',
      'memory',
      'config',
      'usage page',
      'fix-bug',
      'acme:deploy',
      'hook run',
      'agents',
      'compact',
      'handoff',
      'goal',
      'playback',
      'legal',
      'export',
      'clear',
      'logout',
      'usage',
      'cost',
      'review',
      'security-review',
      'changes',
      'help',
      'report',
    ])
    // A row named for the prompt describes itself by its label.
    expect(commands.find((command) => command.name === 'model')).toMatchObject({
      detail: 'Switch Model…',
      action: { type: 'openModelPicker' },
    })
    expect(commands.find((command) => command.name === 'compact')?.detail).toBe(
      'Summarise older context to free the context window',
    )
    // M45: /goal readies the prompt for an objective.
    expect(commands.find((command) => command.name === 'goal')?.action).toEqual({
      type: 'startGoal',
    })
    // M97: /legal readies the prompt for a file subset, on both backends.
    expect(commands.find((command) => command.name === 'legal')).toMatchObject({
      detail: 'Scan the workspace for licensing, attribution and header findings',
      action: { type: 'startLegalScan' },
    })
    for (const backend of ['museCode', 'modelApi', undefined] as const) {
      expect(
        slashCommandsOf(pricedPalette({ ...context, backend })).some(
          (command) => command.name === 'legal',
        ),
      ).toBe(true)
    }
    expect(commands.find((command) => command.name === 'acme:deploy')?.action).toEqual({
      type: 'insertSkill',
      selector: 'acme:deploy',
    })
    // Before the session lists skills, the disabled note is no command.
    const loading = slashCommandsOf(pricedPalette({ ...context, skills: undefined }))
    expect(loading.map((command) => command.name)).not.toContain(
      'Start a conversation to load skills',
    )
    expect(loading.every((command) => command.action.type !== 'none')).toBe(true)
  })
  it('leaves Help syntax and descriptions to the reference join, outside the "/" list', () => {
    const groups = pricedPalette(context)
    const compact = slashCommandsOf(groups).find((command) => command.name === 'compact')
    expect(compact).toBeDefined()
    expect(compact).not.toHaveProperty('syntax')
    expect(compact).not.toHaveProperty('reference')
    expect(
      referenceSlashCommandsOf(groups).find((command) => command.name === 'compact'),
    ).toStrictEqual({
      ...compact,
      syntax: ['/compact'],
      reference: { museCode: { ui: 'compactDetail' }, modelApi: { ui: 'compactDetail' } },
    })
    expect(referenceSlashCommandsOf(groups).map((command) => command.name)).toEqual(
      slashCommandsOf(groups).map((command) => command.name),
    )
  })
})

function slashCommand(name: string, detail?: string): SlashCommand {
  return { name, detail, action: { type: 'compact' } }
}

describe('rankSlashCommands', () => {
  const commands = [
    slashCommand('usage', 'Show account usage'),
    slashCommand('compact', 'Summarise older context'),
    slashCommand('engineering:standup'),
    slashCommand('code-review'),
    slashCommand('clear', 'Clear Conversation'),
    slashCommand('describe-this'),
  ]
  const rank = (query: string) => rankSlashCommands(commands, query).map((entry) => entry.name)

  it('puts name prefixes first, then word starts, then anywhere in the name, then the description', () => {
    // "account" and "conversation" hold it: description matches come last.
    expect(rank('co')).toEqual(['code-review', 'compact', 'clear', 'usage'])
    expect(rank('st')).toEqual(['engineering:standup'])
    expect(rank('s')).toEqual(['engineering:standup', 'describe-this', 'usage', 'clear', 'compact'])
    expect(rank('this')).toEqual(['describe-this'])
  })

  it('ignores case and leaves out what matches nothing', () => {
    expect(rank('CL')).toEqual(['clear'])
    expect(rank('zzz')).toEqual([])
  })
})

/** The palette's paid-feature toggles (M33). */
function paidRows(groups: ReturnType<typeof buildPalette>) {
  return groups.flatMap((group) => group.items).filter((item) => item.id.startsWith('paid:'))
}

describe('buildPalette: paid features (M33, PLAN.md D30)', () => {
  it('offers no paid toggle on the Muse Code backend without a stored key', () => {
    expect(paidRows(pricedPalette(context))).toEqual([])
  })

  it('offers the key’s images, voice and legal explanation on Muse Code (M44, M97)', () => {
    const rows = paidRows(pricedPalette({ ...context, isKeyStored: true }))
    // Web Search is Muse Code's own there, on the subscription.
    // D75 also exposes the key's team setting; paid delegate consent still gates use.
    expect(rows.map((row) => row.id)).toEqual([
      'paid:imageGeneration',
      'paid:voice',
      'paid:teamWorkers',
      'paid:legalExplanation',
    ])
    expect(rows.at(-1)).toMatchObject({
      label: 'Explain Findings (Paid)',
      widget: { kind: 'toggle', isOn: false },
      action: { type: 'setPaidFeature', feature: 'legalExplanation', isOn: true },
    })
  })

  it('offers each paid feature as a toggle naming its price on the Model API backend', () => {
    const rows = paidRows(
      pricedPalette({ ...context, backend: 'modelApi', paidFeatures: ['imageGeneration'] }),
    )
    expect(rows.map((row) => [row.label, row.detail, row.widget, row.action])).toEqual([
      [
        'Automatic compaction (Paid)',
        'muse-spark-1.1, muse-spark-1.2, muse-spark-1.3: $1.250/1M input, $0.150/1M cached input, $4.250/1M output tokens\n' +
          'muse-spark-1.2-contributor, muse-spark-1.3-contributor: $0.100/1M input, $0.0020/1M cached input, $0.200/1M output tokens\n' +
          'muse-wonder-1.0: $4.000/1M input, $0.200/1M cached input, $20.000/1M output tokens\n' +
          'muse-ember-1.0: $0.100/1M input, $0.0040/1M cached input, $0.500/1M output tokens. From 200,001 input tokens: input $0.300, output $1.500 per million.\n' +
          'muse-ember-1.1: $0.070/1M input, $0.0020/1M cached input, $0.350/1M output tokens',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'autoCompaction', isOn: true },
      ],
      [
        'Web Search (Paid)',
        '$2.50 per 1,000 searches',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'webSearch', isOn: true },
      ],
      [
        'Images (Paid)',
        '$0.01 per image',
        { kind: 'toggle', isOn: true },
        { type: 'setPaidFeature', feature: 'imageGeneration', isOn: false },
      ],
      [
        'Muse Voice (Paid)',
        '$0.18 per hour of audio',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'voice', isOn: true },
      ],
      [
        'Subagents (Paid)',
        'muse-spark-1.3: $1.250 input, $0.150 cached input, $4.250 output per million tokens; billed per request until the task ends or is stopped.\n' +
          'muse-spark-1.3-contributor: $0.100 input, $0.0020 cached input, $0.200 output per million tokens; billed per request until the task ends or is stopped.',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'subagents', isOn: true },
      ],
      [
        'Scheduled Prompts (Paid)',
        'muse-spark-1.1, muse-spark-1.2, muse-spark-1.3: $1.250/1M input, $0.150/1M cached input, $4.250/1M output tokens\n' +
          'muse-spark-1.2-contributor, muse-spark-1.3-contributor: $0.100/1M input, $0.0020/1M cached input, $0.200/1M output tokens\n' +
          'muse-wonder-1.0: $4.000/1M input, $0.200/1M cached input, $20.000/1M output tokens\n' +
          'muse-ember-1.0: $0.100/1M input, $0.0040/1M cached input, $0.500/1M output tokens. From 200,001 input tokens: input $0.300, output $1.500 per million.\n' +
          'muse-ember-1.1: $0.070/1M input, $0.0020/1M cached input, $0.350/1M output tokens',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'scheduledPrompts', isOn: true },
      ],
      [
        'Auto Reviewer (Paid)',
        'muse-spark-1.1, muse-spark-1.2, muse-spark-1.3: $1.250/1M input, $0.150/1M cached input, $4.250/1M output tokens\n' +
          'muse-spark-1.2-contributor, muse-spark-1.3-contributor: $0.100/1M input, $0.0020/1M cached input, $0.200/1M output tokens\n' +
          'muse-wonder-1.0: $4.000/1M input, $0.200/1M cached input, $20.000/1M output tokens\n' +
          'muse-ember-1.0: $0.100/1M input, $0.0040/1M cached input, $0.500/1M output tokens. From 200,001 input tokens: input $0.300, output $1.500 per million.\n' +
          'muse-ember-1.1: $0.070/1M input, $0.0020/1M cached input, $0.350/1M output tokens',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'autoReviewer', isOn: true },
      ],
      [
        'Best of N (Paid)',
        'muse-spark-1.3: $1.250 input, $0.150 cached input, $4.250 output per million tokens; 3 attempts with up to 20 requests each, including retries.\n' +
          'muse-spark-1.3-contributor: $0.100 input, $0.0020 cached input, $0.200 output per million tokens; 3 attempts with up to 20 requests each, including retries.',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'bestOfN', isOn: true },
      ],
      [
        'Team Workers (Paid)',
        'muse-spark-1.1, muse-spark-1.2, muse-spark-1.3: $1.250/1M input, $0.150/1M cached input, $4.250/1M output tokens\n' +
          'muse-spark-1.2-contributor, muse-spark-1.3-contributor: $0.100/1M input, $0.0020/1M cached input, $0.200/1M output tokens\n' +
          'muse-wonder-1.0: $4.000/1M input, $0.200/1M cached input, $20.000/1M output tokens\n' +
          'muse-ember-1.0: $0.100/1M input, $0.0040/1M cached input, $0.500/1M output tokens. From 200,001 input tokens: input $0.300, output $1.500 per million.\n' +
          'muse-ember-1.1: $0.070/1M input, $0.0020/1M cached input, $0.350/1M output tokens',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'teamWorkers', isOn: true },
      ],
      [
        'Tab Completions (Paid)',
        'muse-spark-1.1, muse-spark-1.2, muse-spark-1.3: $1.250/1M input, $0.150/1M cached input, $4.250/1M output tokens\n' +
          'muse-spark-1.2-contributor, muse-spark-1.3-contributor: $0.100/1M input, $0.0020/1M cached input, $0.200/1M output tokens\n' +
          'muse-wonder-1.0: $4.000/1M input, $0.200/1M cached input, $20.000/1M output tokens\n' +
          'muse-ember-1.0: $0.100/1M input, $0.0040/1M cached input, $0.500/1M output tokens. From 200,001 input tokens: input $0.300, output $1.500 per million.\n' +
          'muse-ember-1.1: $0.070/1M input, $0.0020/1M cached input, $0.350/1M output tokens',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'tab', isOn: true },
      ],
      // M91 lane H: prompt and agent hooks, each a paid model call.
      [
        'Model Hooks (Paid)',
        '$1.250/1M input, $0.150/1M cached input, $4.250/1M output tokens\n' +
          '$0.100/1M input, $0.0020/1M cached input, $0.200/1M output tokens',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'hookModels', isOn: true },
      ],
      [
        'Judge (Paid)',
        'muse-spark-1.1, muse-spark-1.2, muse-spark-1.3: $1.250/1M input, $0.150/1M cached input, $4.250/1M output tokens\n' +
          'muse-spark-1.2-contributor, muse-spark-1.3-contributor: $0.100/1M input, $0.0020/1M cached input, $0.200/1M output tokens\n' +
          'muse-wonder-1.0: $4.000/1M input, $0.200/1M cached input, $20.000/1M output tokens\n' +
          'muse-ember-1.0: $0.100/1M input, $0.0040/1M cached input, $0.500/1M output tokens. From 200,001 input tokens: input $0.300, output $1.500 per million.\n' +
          'muse-ember-1.1: $0.070/1M input, $0.0020/1M cached input, $0.350/1M output tokens',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'judge', isOn: true },
      ],
      [
        'Explain Findings (Paid)',
        'muse-spark-1.1, muse-spark-1.2, muse-spark-1.3: $1.250/1M input, $0.150/1M cached input, $4.250/1M output tokens\n' +
          'muse-spark-1.2-contributor, muse-spark-1.3-contributor: $0.100/1M input, $0.0020/1M cached input, $0.200/1M output tokens\n' +
          'muse-wonder-1.0: $4.000/1M input, $0.200/1M cached input, $20.000/1M output tokens\n' +
          'muse-ember-1.0: $0.100/1M input, $0.0040/1M cached input, $0.500/1M output tokens. From 200,001 input tokens: input $0.300, output $1.500 per million.\n' +
          'muse-ember-1.1: $0.070/1M input, $0.0020/1M cached input, $0.350/1M output tokens',
        { kind: 'toggle', isOn: false },
        { type: 'setPaidFeature', feature: 'legalExplanation', isOn: true },
      ],
    ])
  })

  it('names paid toggles without prices until the money chunk arrives (STARTUP017)', () => {
    const rows = paidRows(
      buildPalette({ ...context, backend: 'modelApi', paidFeatures: ['voice'] }),
    )
    const tips = new Map(Object.entries(EN.paletteTips))
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      expect(row.label).toContain('(Paid)')
      expect(row.detail).toBeUndefined()
      // The static per-row tip still reads; only the exact price waits.
      expect(row.tip).toBe(tips.get(row.id))
      expect(row.widget).toEqual(expect.objectContaining({ kind: 'toggle' }))
    }
  })
})

describe('M87 palette tips', () => {
  it('covers every registry row on every backend, except loading and empty notes', () => {
    for (const backend of ['museCode', 'modelApi', undefined] as const) {
      for (const skills of [context.skills, undefined, []]) {
        const rows = pricedPalette({ ...context, backend, skills, isKeyStored: true }).flatMap(
          (group) => group.items,
        )
        expect(rows.length).toBeGreaterThan(0)
        for (const row of rows) {
          if (row.id === 'skills:loading' || row.id === 'skills:empty') continue
          expect(row.tip?.trim(), row.id).toBeTruthy()
        }
      }
    }
  })

  it.each(['', ' '.repeat(3), '  Own description.  '])(
    'names the skill for people, never its model-facing description: %j',
    (description) => {
      const groups = pricedPalette({
        ...context,
        skills: [{ selector: 'review', displayName: 'Review code', description }],
      })
      const skill = groups.flatMap((group) => group.items).find((row) => row.id === 'skill:review')
      expect(skill?.tip).toBe('Run the Review code skill.')
      expect(skill?.detail).toBe('Review code')
      expect(slashCommandsOf(groups).find((row) => row.name === 'review')?.tip).toBe(
        'Run the Review code skill.',
      )
    },
  )
})

describe('release Help and sharing menus', () => {
  it.each([false, true])(
    'offers one complete Help route with sharing bound: %s',
    (arePromptCommandsBound) => {
      const items = flattenPalette(pricedPalette({ ...context, arePromptCommandsBound }))
      const help = items.filter((item) => item.slashName === 'help' || item.label === '/help')
      expect(help).toHaveLength(1)
      expect(help[0]?.action).toEqual({ type: 'openHelp' })
      if (arePromptCommandsBound) {
        for (const id of ['shareChat', 'promptLibrary', 'promptUseSaved', 'sharePrompt'])
          expect(items.some((item) => item.id === id)).toBe(true)
      }
    },
  )
})

describe('M115 bound schedule palette', () => {
  it.each(['museCode', 'modelApi'] as const)(
    'exposes injected schedule actions on %s',
    (backend) => {
      const schedules: NonNullable<PaletteContext['schedules']> = {
        create: { type: 'startLoop' },
        list: { type: 'openHistory' },
        timeline: { type: 'showPlans' },
      }
      const groups = pricedPalette({ ...context, backend, schedules })
      const rows = groups.flatMap((group) => group.items)
      expect(rows.find((row) => row.id === 'schedule')?.action).toEqual(schedules.list)
      expect(rows.find((row) => row.id === 'schedulePrompt')?.action).toEqual(schedules.create)
      expect(rows.find((row) => row.id === 'scheduleTimeline')?.action).toEqual(schedules.timeline)
      expect(rows.find((row) => row.id === 'loop')?.action).toEqual({ type: 'startLoop' })
      const dormant = pricedPalette({
        ...context,
        backend,
        schedules: { ...schedules, isAvailable: false },
      })
      const dormantCommands = slashCommandsOf(dormant).map((command) => command.name)
      expect(dormantCommands).toContain('loop')
      expect(dormantCommands).not.toContain('schedule')
      expect(
        dormant
          .flatMap((group) => group.items)
          .filter((row) => ['schedule', 'schedulePrompt', 'scheduleTimeline'].includes(row.id)),
      ).toEqual([])
      for (const id of ['schedule', 'schedulePrompt', 'scheduleTimeline']) {
        expect(rows.find((row) => row.id === id)?.tip?.trim(), id).toBeTruthy()
      }
      expect(slashCommandsOf(groups).find((row) => row.name === 'schedule')).toBeDefined()
    },
  )
  it.each(['museCode', 'modelApi'] as const)(
    'keeps unbound scheduling actions hidden on %s',
    (backend) => {
      const rows = pricedPalette({ ...context, backend }).flatMap((group) => group.items)
      expect(
        rows.filter((row) => ['schedule', 'schedulePrompt', 'scheduleTimeline'].includes(row.id)),
      ).toEqual([])
    },
  )
})
