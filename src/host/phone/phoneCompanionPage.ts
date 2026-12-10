// M132 (D267): pure HTML document renderers for (1) the VS Code QR pairing
// WebviewPanel (assets served from the solid webview archive: phoneQr.js /
// phoneQr.css) and (2) the mobile Tailscale chat companion (assets served over
// authenticated startCompanionServer: theme.css / phoneChat.css / phoneChat.js).
// Zero raw colours, zero `qrcode-generator` in Node, strict nonce CSP.

import { escapeHtml } from '../../core/htmlText'
import type { CompanionAsset } from '../../runtime/companion/server'
import { PRODUCT_NAME } from '../../shared/constants'
import { UI_TEXT } from '../../shared/l10n/text'

const SCRIPT_UNSAFE = /[<\u{2028}\u{2029}]/gu
const SCRIPT_ESCAPES: Readonly<Record<string, string>> = {
  '<': String.raw`\u003c`,
  '\u{2028}': String.raw`\u2028`,
  '\u{2029}': String.raw`\u2029`,
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replaceAll(
    SCRIPT_UNSAFE,
    (character) => SCRIPT_ESCAPES[character] ?? character,
  )
}

export type PhoneQrPanelState =
  | { readonly kind: 'starting' }
  | {
      readonly kind: 'ready'
      readonly connected: boolean
      readonly launchUrl: string
      readonly origin: string
      readonly copied: boolean
    }
  | { readonly kind: 'stopped' }
  | { readonly kind: 'error'; readonly detail: string }

export interface PhoneQrPanelHtmlOptions {
  readonly locale: string
  readonly cspSource: string
  readonly nonce: string
  readonly styleUri: string
  readonly scriptUri: string
  readonly state: PhoneQrPanelState
}

/** Renders the VS Code WebviewPanel displaying the Tailscale QR code and session controls. */
export function renderPhoneQrPanelHtml(options: PhoneQrPanelHtmlOptions): string {
  const copy = UI_TEXT.phoneCompanion
  const csp = [
    "default-src 'none'",
    `style-src ${options.cspSource} 'nonce-${options.nonce}'`,
    `script-src 'nonce-${options.nonce}' ${options.cspSource}`,
  ].join('; ')

  let statusPill = `<span class="pill">${escapeHtml(copy.starting)}</span>`
  let body = `<section class="card"><p class="note">${escapeHtml(copy.starting)}</p></section>`

  switch (options.state.kind) {
    case 'ready': {
      statusPill = options.state.connected
        ? `<span class="pill pill-connected">${escapeHtml(copy.connected)}</span>`
        : `<span class="pill">${escapeHtml(copy.waiting)}</span>`
      body = `<section class="card">
      <p class="note">${escapeHtml(copy.scanPrompt)}</p>
      <div id="phone-qr-mount" class="qr-wrap" data-qr-value="${escapeHtml(options.state.launchUrl)}" data-qr-label="${escapeHtml(copy.qrAlt)}"></div>
      <div class="url-box" tabindex="0" aria-label="${escapeHtml(copy.title)}">${escapeHtml(options.state.launchUrl)}</div>
      <div class="actions">
        <button type="button" class="primary" data-action="copyLink">${escapeHtml(options.state.copied ? copy.linkCopied : copy.copyLink)}</button>
        <button type="button" data-action="newLink">${escapeHtml(copy.newLink)}</button>
        <button type="button" data-action="stop">${escapeHtml(copy.stopSession)}</button>
      </div>
      <p class="note">${escapeHtml(copy.securityNote)}</p>
    </section>`
      break
    }
    case 'stopped': {
      statusPill = `<span class="pill">${escapeHtml(copy.stopped)}</span>`
      body = `<section class="card">
      <p class="note">${escapeHtml(copy.stopped)}</p>
      <div class="actions">
        <button type="button" class="primary" data-action="restart">${escapeHtml(copy.restart)}</button>
      </div>
    </section>`
      break
    }
    case 'error': {
      statusPill = `<span class="pill pill-error">${escapeHtml(copy.unavailable)}</span>`
      body = `<section class="card">
      <div class="error-box" role="alert">${escapeHtml(options.state.detail)}</div>
      <div class="actions">
        <button type="button" class="primary" data-action="restart">${escapeHtml(copy.restart)}</button>
      </div>
    </section>`
      break
    }
    case 'starting': {
      break
    }
  }

  return `<!doctype html>
<html lang="${escapeHtml(options.locale)}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${escapeHtml(options.styleUri)}" nonce="${options.nonce}">
<title>${escapeHtml(copy.title)}</title>
</head>
<body>
<main>
  <header class="header">
    <h1>${escapeHtml(copy.title)}</h1>
    <div class="pill-row">
      <span class="pill">${escapeHtml(copy.badge)}</span>
      ${statusPill}
    </div>
  </header>
  ${body}
</main>
<script type="module" nonce="${options.nonce}" src="${escapeHtml(options.scriptUri)}"></script>
</body>
</html>`
}

export interface PhoneChatAssetSources {
  readonly themeCss: string
  readonly chatCss: string
  readonly chatJs: string
}

export interface PhoneChatHtmlOptions {
  readonly locale: string
  readonly workspaceName: string
}

/** Static assets served by the phone companion loopback server under authenticated launch. */
export function buildPhoneChatAssets(
  sources: PhoneChatAssetSources,
): ReadonlyMap<string, CompanionAsset> {
  return new Map<string, CompanionAsset>([
    ['/theme.css', { content: sources.themeCss, contentType: 'text/css; charset=utf-8' }],
    ['/phone.css', { content: sources.chatCss, contentType: 'text/css; charset=utf-8' }],
    ['/phone.js', { content: sources.chatJs, contentType: 'text/javascript; charset=utf-8' }],
  ])
}

/** Authenticated mobile chat document rendered after one-time launch-code exchange. */
export function renderPhoneChatHtml(nonce: string, options: PhoneChatHtmlOptions): string {
  const copy = UI_TEXT.phoneCompanion
  const title =
    options.workspaceName === '' ? PRODUCT_NAME : `${options.workspaceName} — ${PRODUCT_NAME}`
  const config = {
    workspaceName: options.workspaceName,
    copy: {
      title: copy.title,
      badge: copy.badge,
      send: copy.send,
      stop: copy.stop,
      emptyChat: copy.emptyChat,
      disconnected: copy.disconnected,
      approvalTitle: copy.approvalTitle,
      questionTitle: copy.questionTitle,
      submit: copy.submit,
      cancel: copy.cancel,
      toolRunning: copy.toolRunning,
      toolDone: copy.toolDone,
      toolFailed: copy.toolFailed,
      answerPlaceholder: copy.answerPlaceholder,
    },
  }
  return `<!doctype html>
<html lang="${escapeHtml(options.locale)}" data-ms-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="icon" href="data:,">
<title>${escapeHtml(title)}</title>
<link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/phone.css">
<script type="application/json" id="muse-phone-config" nonce="${nonce}">${safeJson(config)}</script>
</head>
<body data-bridge="companion">
<div class="phone-shell">
  <header class="phone-header">
    <div class="phone-header-title">
      <div id="phone-title" class="phone-title">${escapeHtml(options.workspaceName || copy.title)}</div>
      <div id="phone-meta" class="phone-meta">${escapeHtml(copy.badge)}</div>
    </div>
    <button id="phone-new" type="button" class="phone-btn">${escapeHtml(copy.newChat)}</button>
  </header>
  <div id="phone-banner" class="phone-banner" role="alert" hidden></div>
  <main id="phone-transcript" class="phone-transcript" aria-live="polite"></main>
  <form id="phone-composer" class="phone-composer">
    <textarea id="phone-input" class="phone-input" rows="1" enterkeyhint="send" placeholder="${escapeHtml(copy.placeholder)}" aria-label="${escapeHtml(copy.placeholder)}"></textarea>
    <button id="phone-send" type="submit" class="phone-btn phone-btn-primary">${escapeHtml(copy.send)}</button>
  </form>
</div>
<script type="module" nonce="${nonce}" src="/phone.js"></script>
</body>
</html>`
}
