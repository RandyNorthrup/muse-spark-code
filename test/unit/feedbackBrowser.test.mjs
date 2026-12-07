import { readFileSync } from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { findChrome } from '../../scripts/lib/chrome.mjs'
import { waitForHarness } from '../../scripts/lib/harnessCapture.mjs'
import { prepareLang } from '../../scripts/lib/harnessLang.mjs'
import { HARNESS_PATH, LOOPBACK, serveRepo } from '../../scripts/lib/harnessServer.mjs'
import { PRODUCTION_BUILD_KEY } from './helpers/productionPackage'

// A fresh Chrome's first page pays browser-wide work once: a renderer start
// and the first font fallbacks (5.5 s on a CPU-starved Mac, CIFIX017). Keeping
// one shared context alive across cases preserves its HTTP and V8 script caches
// while every case still gets its own fresh page and deadline.
async function warmContext(context) {
  const page = await context.newPage()
  await page.setContent(
    '<!doctype html><html lang="en"><body><p style="font-family:sans-serif">Warm</p><pre style="font-family:monospace">warm()</pre><p lang="ja">温</p></body></html>',
  )
  await page.evaluate(async () => {
    await globalThis.document.fonts.ready
    return globalThis.document.body.getBoundingClientRect().height
  })
  return page
}

const runtime = {}
// The overhaul deleted the screenshot matrix (PASS 3a); the local-look
// convention (scripts/ui-look.mjs) covers light and dark, so the dialog
// suite does the same.
const themes = ['light', 'dark']
const scenes = ['feedback-narrow', 'feedback-preview-narrow', 'feedback-sent-narrow']

beforeAll(async () => {
  runtime.root = inject(PRODUCTION_BUILD_KEY)
  await prepareLang(runtime.root, 'pseudo')
  runtime.pseudoUploaded = JSON.parse(
    readFileSync(path.join(runtime.root, 'test/harness/l10n/ui.pseudo.json'), 'utf8'),
  ).feedbackUploaded
  const served = await serveRepo(runtime.root)
  runtime.server = served.server
  runtime.port = served.port
})
// Chrome's first start on a fresh runner is the slow step, so it is a hook of its
// own: run 41516831678's Windows shard 9 passed the 30 s of the hook that also wrote
// the pseudo table and started the server, and its line could not say which of them.
beforeAll(async () => {
  const chrome = findChrome()
  if (!chrome) throw new Error('Chrome is required for feedback verification')
  runtime.browser = await chromium.launch({ executablePath: path.resolve(chrome) })
})
beforeAll(async () => {
  runtime.context = await runtime.browser.newContext({ viewport: { width: 320, height: 760 } })
  runtime.page = await warmContext(runtime.context)
})
// The first real page compiles the webview bundle into the shared context's
// HTTP/script caches: a hook's deadline, not the first case's (over 5 s on
// loaded macOS runners when each case creates a fresh renderer process).
beforeAll(async () => {
  await open(scenes[0], themes[0])
  runtime.preloadedKey = `${themes[0]}/${scenes[0]}`
})
afterAll(async () => {
  await runtime.page?.close()
  await runtime.context?.close()
  await runtime.browser?.close()
  await new Promise((resolve) => runtime.server?.close(resolve) ?? resolve())
})

async function open(scene, theme, lang = '') {
  const key = `${theme}/${scene}${lang}`
  if (runtime.preloadedKey === key && !runtime.page.isClosed()) {
    runtime.preloadedKey = undefined
    return runtime.page
  }
  runtime.preloadedKey = undefined
  if (runtime.page.isClosed()) runtime.page = await runtime.context.newPage()
  const page = runtime.page
  await page.goto(
    `http://${LOOPBACK}:${runtime.port}/${HARNESS_PATH}?scenario=${scene}&theme=${theme}${lang}`,
    { waitUntil: 'domcontentloaded' },
  )
  await waitForHarness(page)
  await page.getByRole('dialog').waitFor()
  return page
}

describe('native feedback in production Chrome', () => {
  for (const theme of themes) {
    for (const scene of scenes) {
      it(`${theme}/${scene}: usable modal, trapped Tab and focus return`, async () => {
        const page = await open(scene, theme)
        const dialog = page.getByRole('dialog')
        const initial = await page.evaluate(() => {
          const modal = globalThis.document.querySelector('[role="dialog"]')
          const header = globalThis.document.querySelector('.header-area')
          const composer = globalThis.document.querySelector('.composer-area')
          return {
            modalUninert: modal !== null && modal.closest('[inert]') === null,
            focusInsideModal: modal !== null && modal.contains(globalThis.document.activeElement),
            headerInert: Boolean(header && 'inert' in header && header.inert),
            composerInert: Boolean(composer && 'inert' in composer && composer.inert),
          }
        })
        expect(initial).toEqual({
          modalUninert: true,
          focusInsideModal: true,
          headerInert: true,
          composerInert: true,
        })
        await dialog.locator('#feedback-note').click()
        expect(
          await dialog
            .locator('#feedback-note')
            .evaluate((node) => node === globalThis.document.activeElement),
        ).toBe(true)
        if (scene === 'feedback-narrow') {
          await dialog.locator('#feedback-note').fill('Keyboard and pointer feedback')
          await dialog.locator('button[type="submit"]').click()
          await dialog.getByRole('button', { name: 'Edit', exact: true }).waitFor()
          await dialog.locator('button[type="submit"]').click()
          await page.waitForFunction(
            () =>
              globalThis.document.querySelector('[role="dialog"] [role="status"]')?.textContent ===
              'Feedback uploaded.',
          )
        }
        const close = dialog.getByRole('button', { name: 'Close', exact: true })
        await close.focus()
        await page.keyboard.press('Shift+Tab')
        expect(
          await dialog
            .locator('button[type="submit"]')
            .evaluate((node) => node === globalThis.document.activeElement),
        ).toBe(true)
        await page.keyboard.press('Tab')
        expect(await close.evaluate((node) => node === globalThis.document.activeElement)).toBe(
          true,
        )
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'detached' })
        const restored = await page.evaluate(() => {
          const trigger = globalThis.document.querySelector(
            '[data-role="assistant"] .row-actions-button',
          )
          const header = globalThis.document.querySelector('.header-area')
          return {
            focusReturned: trigger !== null && trigger === globalThis.document.activeElement,
            headerInert: Boolean(header && 'inert' in header && header.inert),
          }
        })
        expect(restored).toEqual({ focusReturned: true, headerInert: false })
      })
    }
    it(`${theme}: pseudo receipt uses installed language`, async () => {
      const page = await open('feedback-sent-narrow', theme, '&lang=pseudo')
      const receipt = await page.getByRole('dialog').getByRole('status').textContent()
      expect(receipt).toBe(runtime.pseudoUploaded)
      expect(receipt).not.toBe('Feedback uploaded.')
    })
  }
})
