// A loopback HTTP server over the repository, for the scripts that open
// test/harness/index.html in headless Chrome (the screenshots, the
// accessibility gate). Only files under the repository are served.

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { chromium } from 'playwright-core'
import { buildTrafficHarness } from '../../test/harness/buildTraffic.mjs'
import { build } from 'esbuild'
import { buildScheduleHarness } from '../../test/harness/build-schedules.mjs'
import { SCHEDULE_SCENES } from '../../test/harness/scheduleScenes.mjs'
import { desktopSceneResponse } from '../../test/desktop/harness/lib/sceneServer.mjs'
import {
  DESKTOP_SCENES as DESKTOP_SCENE_LIST,
  SCENE_READY,
} from '../../test/desktop/harness/lib/scenes.mjs'

export { DESKTOP_SCENES } from '../../test/desktop/harness/lib/scenes.mjs'

export const LOOPBACK = '127.0.0.1'
export const HARNESS_PATH = 'test/harness/index.html'
// The bundle a scenario plays in: the Models & Agents panel's own
// (`?bundle=models`, M95 lane M) for its scenarios, the chat's otherwise.
export function bundleFor(scenario) {
  if (scenario.startsWith('usage-page-')) return 'usage'
  if (scenario.startsWith('judge-setup-')) return 'judgeSetup'
  return scenario !== 'models-byo' && scenario.startsWith('models-') ? 'models' : 'main'
}
// Real time for one page; a hung browser fails rather than producing an empty result.
export const PAGE_TIMEOUT_MS = 120_000
// M111 lane QA: the desktop scenes live at /desktop-scene/<id> (their own
// pages, not ?scenario= ones); each is captured at its contract size once
// the scene marks itself ready. The registry is test/desktop/harness/.
export const DESKTOP_SIZED_SCENARIOS = Object.fromEntries(
  DESKTOP_SCENE_LIST.map((scene) => [scene.id, { width: scene.width, ready: SCENE_READY }]),
)
// Every `?scenario=` test/harness/index.html plays.
export const TRAFFIC_SCENARIOS = [
  'team-traffic',
  'team-traffic-320',
  'team-traffic-hints',
  'team-traffic-recovery',
  'runners',
]
// Scenes that end by calling scenarioDone(), so <html data-scenario-played>
// says they are finished. Tests wait for that mark only on these scenes, and
// teamHarness.test.mjs checks each of them in a real browser.
export const PLAYED_SCENARIOS = [
  'team-tree',
  'team-tree-320',
  'team-cards',
  'question',
  'legal-preview',
  'jump',
]
export const SCENARIOS = [
  'maker-approval',
  'maker-approval-narrow',
  'maker-serial-approval',
  'maker-devices',
  'maker-hardware-off',
  'maker-wizard',
  'maker-log',
  'maker-preview',
  ...[
    'empty',
    'history-off',
    'one-provider',
    'nine-providers',
    'plan-only',
    'local-only',
    'stale',
    'over-limit',
    'newer-version',
    'long-german',
    'long-russian',
    'narrow',
  ].map((name) => `usage-page-${name}`),
  'prompt-menu',
  'prompt-menu-narrow',
  'prompt-menu-toolbar',
  'prompt-library',
  'prompt-library-narrow',
  'chat-sharing',
  'chat-sharing-narrow',
  'devices-off',
  'devices-pairing',
  'devices-pairing-narrow',
  'devices-connected',
  'devices-waiting',
  'devices-uncertain-narrow',
  'devices-blocked-narrow',
  'devices-unlink-narrow',
  'devices-caps-narrow',
  'devices-incompatible',
  'devices-offline-narrow',
  'devices-paused-narrow',
  'devices-qr',
  'devices-discovery',
  'devices-owners',
  'devices-prompts-narrow',
  'devices-power',
  'devices-blocked',
  'devices-maker',
  'empty',
  'signin',
  'signin-nocli',
  'signin-install',
  'signin-waiting',
  'signin-error',
  'signin-history',
  'signin-history-narrow',
  // M95: the first-run screen with its own-model choice, in both states.
  'signin-byo',
  'signin-nocli-byo',
  'usage-install',
  'usage-install-narrow',
  'palette',
  'help',
  'help-narrow',
  'context-meter',
  'context-meter-warning',
  'context-meter-full',
  'palette-tips',
  'slash-tips',
  'stop-running',
  'models',
  // M95: the picker grouped by provider, pinned first, with its rows.
  'models-byo',
  'pill-toggle',
  'mention',
  'chips',
  'transcript',
  // RLF-PINNED: the compaction card with its pinned constraints and Unpin.
  'pinned-constraints',
  'chat-menu',
  'chat-menu-narrow',
  'chat-tool-menu',
  'chat-tool-menu-narrow',
  'shifttab',
  'filter',
  'modes',
  'modes-bypass',
  'modes-hardware',
  'attach',
  'add-context',
  'markdown',
  'tools',
  'tools-open',
  'approval',
  'approval-several',
  'approval-narrow',
  'approval-moved',
  'judge',
  'judge-narrow',
  'judge-slow',
  'judge-usage',
  'question',
  'questions-waiting',
  'questions-waiting-narrow',
  'questions-open',
  'questions-open-narrow',
  'questions-chip',
  'questions-chip-narrow',
  'questions-approval',
  'questions-approval-narrow',
  'questions-answered',
  'questions-answered-narrow',
  'questions-answered-later',
  'questions-answered-later-narrow',
  'questions-reasked',
  'questions-reasked-narrow',
  'questions-explained',
  'questions-explained-narrow',
  'questions-declined',
  'questions-declined-narrow',
  'questions-dismissed',
  'questions-dismissed-narrow',
  'questions-expired',
  'questions-expired-narrow',

  'elicitation',
  'elicitation-narrow',
  'todo',
  'todo-collapsed',
  'tasks-tab',
  'tasks-tab-ended',
  'tasks-tab-plain',
  'focus',
  'steps-summary',
  'steps-summary-open',
  'message-time',
  'queued-menu',
  'queued-menu-edit',
  'column',
  'column-narrow',
  'column-wide',
  'long',
  'editor',
  'history',
  'sequences',
  'sequences-narrow',
  'sequences-run',
  'session-lists',
  'resume',
  'narrow',
  'usage',
  'dictation',
  'rewind',
  'checkpoint-restore',
  'checkpoint-restricted',
  'checkpoint-read-only',
  'checkpoint-read-only-narrow',
  'checkpoint-legacy',
  ...TRAFFIC_SCENARIOS,
  'agents',
  'agents-off',
  // M96 lane U2: the team tree (and at 320 px), and the transcript cards.
  'team-tree',
  'team-tree-320',
  'team-cards',
  'usage-api',
  // M95: Account & usage with per-provider rows and key usage.
  'usage-providers',
  // M95b shared plan surfaces and their 320 px layouts.
  'plan-chatgpt',
  'plan-notice',
  'plan-notice-narrow',
  'plan-limit',
  'plan-limit-narrow',
  'plan-usage',
  'plan-usage-narrow',
  'plan-key',
  'copilot-plan',
  'copilot-plan-narrow',
  'reply-usage',
  'banner',
  'jump',
  'thinking',
  'tool-io',
  'tool-io-expanded',
  'status-heartbeat',
  'status-heartbeat-narrow',
  'question-filled',
  'reply-menu',
  'reply-chip',
  'feedback',
  'feedback-narrow',
  'feedback-preview',
  'feedback-preview-narrow',
  'feedback-sent',
  'feedback-sent-narrow',
  'quote-menu',
  'quote-chip',
  'approval-tool',
  'agents-details',
  'agents-result',
  'agents-closed',
  ...[
    'active',
    'approval',
    'input',
    'queued',
    'interrupted',
    'complete',
    'incomplete',
    'failed',
    'cancelled',
    'unverified',
  ].map((state) => `agent-${state}`),
  'composer-grow',
  'composer-max',
  'cancelled',
  'restored',
  'rtl',
  'history-archived',
  'history-bookmarked',
  'long-patch',
  'size-refused',
  'notice-repeat',
  'slash-palette',
  'slash-commands',
  'paid',
  'paid-usage',
  'paid-always',
  'paid-subagent-approval',
  'paid-subagent-usage',
  'paid-subagent-map',
  'paid-subagent-narrow',
  'paid-palette',
  'paid-image',
  'paid-voice',
  'muse-tools',
  'muse-web',
  'web-fetch',
  'paid-edit',
  'paid-image-cli',
  'goal',
  'diff-tally',
  'goal-edit',
  'muse-shell',
  'background-map',
  'question-explain',
  'muse-workflow',
  'muse-workflow-map',
  'schedules',
  'schedules-narrow',
  ...SCHEDULE_SCENES,
  'git-held',
  'git-commit',
  'git-pr',
  'git-pr-narrow',
  'auto-review',
  'auto-review-rule',
  'auto-review-usage',
  'tab-usage',
  'tab-usage-off',
  'share',
  'share-narrow',
  'verify',
  'board',
  'board-narrow',
  'bestofn',
  'bestofn-narrow',
  'plan',
  'plan-brief',
  'plan-narrow',
  'handoff',
  'code-intel',
  'status-heartbeat',
  'review-findings',
  'review-pane',
  'review-pane-narrow',
  'review-comment',
  // M95 lane M: the Models & Agents panel (`?bundle=models`), one per state.
  'models-empty',
  'models-pick',
  'models-configure',
  'models-errors',
  'models-credential',
  'models-credential-gemini',
  'models-table',
  'models-test',
  'models-test-cost',
  'models-test-failed',
  'models-models',
  'models-roles',
  'models-agents',
  'models-privacy',
  'models-suggestions',
  'models-confirm',
  'models-providers',
  'models-edit',
  'models-scanning',
  'models-scan-failed',
  'models-scan-diff',
  'models-table',
  'models-table-filtered',
  'models-undo',
  'models-import',
  // D241: the Vault section with one retired entry and its Undo.
  'models-vault-retired',
  'models-narrow',
  'judge-setup-scan',
  'judge-setup-recommend',
  'judge-setup-recommend-advanced',
  'judge-setup-install',
  'judge-setup-done',
  'report',
  'report-narrow',
  // Lane REPORTFLOW: the nothing-can-connect hint (axe runs it; the visual
  // manifest gains its baseline on review, never here).
  'report-connect',
  'legal',
  'legal-narrow',
  'legal-preview',
  'readme-open-question',
  'readme-help',
  'resources-throttle',
]
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.map': 'application/json',
  '.json': 'application/json',
  '.png': 'image/png',
}

// The harness bundles a server needs, built once per repository root in this
// process: a suite that opens many servers no longer rebuilds them each time.
const harnessBuilds = new Map()

async function buildHarness(repoRoot) {
  try {
    await buildTrafficHarness(repoRoot)
    return await build({
      // Capture fixtures belong to the running gate, like buildTrafficHarness;
      // a historical production revision may predate this test-only source.
      entryPoints: [
        fileURLToPath(new URL('../../test/unit/helpers/usageFixtures.ts', import.meta.url)),
      ],
      outfile: path.join(repoRoot, 'temp/harness-usage.js'),
      bundle: true,
      platform: 'browser',
      format: 'iife',
      globalName: 'museUsageHarness',
      write: false,
    })
  } catch (error) {
    // A failed build is retried by the next server instead of cached.
    harnessBuilds.delete(repoRoot)
    throw error
  }
}

function harnessBuild(repoRoot) {
  if (!harnessBuilds.has(repoRoot)) harnessBuilds.set(repoRoot, buildHarness(repoRoot))
  return harnessBuilds.get(repoRoot)
}

/** Serves `repoRoot` on an unused loopback port: `{ server, port }`. */
export async function serveRepo(repoRoot) {
  const fixture = await harnessBuild(repoRoot)
  let scheduleBuild
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', `http://${LOOPBACK}`)
    const desktopScene = await desktopSceneResponse(repoRoot, url)
    if (desktopScene !== undefined) {
      response.writeHead(desktopScene.status, { 'content-type': 'text/html; charset=utf-8' })
      response.end(desktopScene.body)
      return
    }
    if (url.pathname === '/usage-harness.js') {
      response.writeHead(200, { 'content-type': 'text/javascript' })
      response.end(fixture.outputFiles[0].contents)
      return
    }
    const target = path.resolve(repoRoot, `.${decodeURIComponent(url.pathname)}`)
    if (!target.startsWith(repoRoot)) {
      response.writeHead(403).end()
      return
    }
    try {
      if (url.pathname.endsWith('/test/harness/schedules.mjs')) {
        scheduleBuild ??= buildScheduleHarness(repoRoot)
        await scheduleBuild
      }
      const body = await readFile(target)
      const isHashedChunk = url.pathname.startsWith('/dist/webview/chunks/')
      response.writeHead(200, {
        'content-type': CONTENT_TYPES[path.extname(target)] ?? 'application/octet-stream',
        ...(isHashedChunk && { 'cache-control': 'public, max-age=300, immutable' }),
      })
      response.end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  return await new Promise((resolve) => {
    server.listen(0, LOOPBACK, () => {
      resolve({ server, port: server.address().port })
    })
  })
}

/**
The scenarios that need a viewport of their own width, and the element a
screenshot waits for: the 320 px share and report (M93) dialogs, whose
backdrops are fixed to the viewport, and chat menus, and the chat
column at 320 and 1400 px (M87), which marks the page once its geometry
checks pass or reports why they did not. The wide column keeps the
scrollbars headless Chrome otherwise hides, as its check measures one.
*/
export const SIZED_SCENARIOS = {
  'board-narrow': { width: 320, ready: '#board-listbox' },
  'bestofn-narrow': { width: 320, ready: '.bestofn-panes' },
  ...Object.fromEntries(
    TRAFFIC_SCENARIOS.map((scenario) => [
      scenario,
      { width: scenario === 'team-traffic-320' ? 320 : 690, ready: 'body[data-traffic-ready]' },
    ]),
  ),
  'share-narrow': { width: 320, ready: '[role="dialog"]' },
  'team-tree-320': { width: 320, ready: '[role="dialog"]' },
  'usage-page-narrow': { width: 320, ready: '.usage-page[aria-busy="false"]' },
  'prompt-menu-narrow': { width: 320, ready: '.popover-pointer' },
  'prompt-library-narrow': { width: 320, ready: '.prompt-library' },
  'sequences-narrow': { width: 320, ready: '.sequences-list li' },
  'chat-sharing-narrow': { width: 320, ready: '.chat-share-preview' },
  'devices-pairing-narrow': { width: 320, ready: '[data-devices-ready]' },
  'devices-uncertain-narrow': { width: 320, ready: '[data-devices-ready]' },
  'devices-blocked-narrow': { width: 320, ready: '[data-devices-ready]' },
  'devices-unlink-narrow': { width: 320, ready: '[data-devices-ready]' },
  'devices-caps-narrow': { width: 320, ready: '[data-devices-ready]' },
  'devices-offline-narrow': { width: 320, ready: '[data-devices-ready]' },
  'devices-paused-narrow': { width: 320, ready: '[data-devices-ready]' },
  'devices-prompts-narrow': { width: 320, ready: '[data-devices-ready]' },
  'questions-waiting-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-open-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-chip-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-approval-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-answered-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-answered-later-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-reasked-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-explained-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-declined-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-dismissed-narrow': { width: 320, ready: '.attention-dock, .question' },
  'questions-expired-narrow': { width: 320, ready: '.attention-dock, .question' },
  help: { width: 1000, ready: '#reference-search' },
  'help-narrow': { width: 320, ready: '#reference-search' },
  'maker-approval-narrow': { width: 320, ready: '#maker-approval-title' },
  'schedules-v2-background-narrow': { width: 320, ready: '.schedule-v2-consent' },
  'schedules-v2-list-narrow': { width: 320, ready: '[data-schedule-ready]' },
  'schedules-v2-editor-narrow': { width: 320, ready: '.schedule-v2-editor' },
  'schedules-v2-timeline-narrow': { width: 320, ready: '.schedule-v2-timeline li' },
  'schedule-settlements-narrow': { width: 320, ready: '.schedule-v2-fire' },
  'judge-narrow': { width: 320, ready: '.judge-status' },
  judge: { width: 690, ready: '.judge-status' },
  'judge-slow': { width: 690, ready: '.judge-status' },
  'judge-usage': { width: 690, ready: '[role="dialog"]' },
  'judge-setup-scan': { width: 690, ready: '.js-panel section' },
  'judge-setup-recommend': { width: 690, ready: '.js-panel section' },
  'judge-setup-recommend-advanced': { width: 690, ready: '.js-advanced[open]' },
  'judge-setup-install': { width: 690, ready: '.js-panel section' },
  'judge-setup-done': { width: 690, ready: '.js-panel section' },
  'plan-notice-narrow': { width: 320, ready: '#chatgpt-plan-title' },
  'plan-limit-narrow': { width: 320, ready: '#chatgpt-plan-title' },
  'plan-usage-narrow': { width: 320, ready: '#usage-title' },
  'copilot-plan-narrow': { width: 320, ready: '.copilot-note' },
  // M91 lane M: the MCP elicitation form at the panel's narrowest width.
  'elicitation-narrow': { width: 320, ready: 'form' },
  'legal-narrow': { width: 320, ready: '[role="dialog"]' },
  'report-narrow': { width: 320, ready: '[role="dialog"]' },
  'feedback-narrow': { width: 320, ready: '[role="dialog"]' },
  'feedback-preview-narrow': { width: 320, ready: '[role="dialog"]' },
  'feedback-sent-narrow': { width: 320, ready: '[role="dialog"]' },
  'chat-menu-narrow': { width: 320, ready: '[role="menu"]' },
  'chat-tool-menu-narrow': { width: 320, ready: '[role="menu"]' },
  'column-narrow': { width: 320, ready: '[data-column-checked], .harness-report' },
  'column-wide': {
    width: 1400,
    ready: '[data-column-checked], .harness-report',
    hasScrollbars: true,
  },
}
const VIEWPORT_HEIGHT = 760

/** Chrome's CLI clamps windows to 500 px: a sized scenario gets a real viewport of its width. */
export async function withSizedPage(chrome, profileDir, url, sized, run) {
  const deadline = performance.now() + PAGE_TIMEOUT_MS
  const remaining = () => Math.max(1, deadline - performance.now())
  const browser = await chromium.launchPersistentContext(profileDir, {
    ...(path.isAbsolute(chrome) ? { executablePath: chrome } : { channel: 'chrome' }),
    ...(sized.hasScrollbars === true && { ignoreDefaultArgs: ['--hide-scrollbars'] }),
    viewport: { width: sized.width, height: VIEWPORT_HEIGHT },
    timeout: remaining(),
  })
  try {
    browser.setDefaultTimeout(remaining())
    browser.setDefaultNavigationTimeout(remaining())
    const page = await browser.newPage()
    page.setDefaultTimeout(remaining())
    page.setDefaultNavigationTimeout(remaining())
    await page.goto(url)
    page.setDefaultTimeout(remaining())
    page.setDefaultNavigationTimeout(remaining())
    return await run(page, remaining)
  } finally {
    await browser.close()
  }
}
