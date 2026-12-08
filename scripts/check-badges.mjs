// Landing-page templates become exact static version badges in each package.
// Public image requests belong only to this check (and CI's release refresher).
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import path from 'node:path'
import { ReadmeProcessor } from '@vscode/vsce/out/package.js'
import { JSDOM } from 'jsdom'
import { fromMarkdown } from 'mdast-util-from-markdown'
import { parseFragment } from 'parse5'
import { z } from 'zod'
import { PNG } from 'pngjs'
import { isEntryPoint } from './lib/entryPoint.mjs'

const VERSION = z.string().regex(/^\d+\.\d+\.\d+$/)
const REQUEST_MS = 15_000
const RASTER = /\.(?:png|jpe?g|gif|webp|avif)$/i
const STATIC_VERSION = /^\/badge\/(Marketplace|Open%20VSX|npm|GitHub%20release)-v(.+)-[^/]+$/
const DYNAMIC_VERSION =
  /\/(?:vs-marketplace\/v|visual-studio-marketplace\/v|open-vsx\/(?:version|v)|npm\/v|github\/(?:release|v\/release))\//
const REPOSITORY_IMAGE_PREFIX =
  'https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/'
const PUBLIC_MAIN_TREE =
  'https://api.github.com/repos/RandyNorthrup/muse-spark-code/git/trees/main?recursive=1'
const MAIN_TREE = z.object({
  truncated: z.literal(false),
  tree: z.array(z.object({ path: z.string(), type: z.enum(['blob', 'tree', 'commit']) })),
})

// Hosted runners got no answer from one of these URLs for more than half a
// minute at a time (five jobs in three runs of PR #147), and the failure did
// not say which. A request that gets no answer (its deadline passes, the
// connection fails) is made again: four attempts of REQUEST_MS each, with
// these pauses before the second, third and fourth. One dead URL fails the
// check after about a minute and a half (60 s of attempts, 33 s of pauses),
// and the failure names the URL, the attempts and the time waited. An answer
// is never asked for twice: an HTTP error, a redirect away from HTTPS, a
// wrong type or wrong content fails the check at once.
const RETRY_PAUSES_MS = [3000, 10_000, 20_000]

/** No answer came: the request's own deadline, or Node's fetch failing to connect. */
function isNetworkFailure(error) {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' ||
      error.name === 'AbortError' ||
      (error instanceof TypeError && error.message === 'fetch failed'))
  )
}

function pause(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds)
  })
}

/** What the last attempt reported, with fetch's own reason when it gave one. */
function networkFailureText(error) {
  const cause = error.cause instanceof Error ? error.cause : undefined
  const reason = cause === undefined ? undefined : (cause.code ?? cause.message)
  return reason === undefined ? error.message : `${error.message} (${String(reason)})`
}

/**
One request and `read`'s use of its reply, under one deadline per attempt
(reading a body can time out as well). Whatever `read` throws about an
answer ends the check; only a network failure is tried again.
*/
async function request(fetcher, url, headers, read) {
  const started = Date.now()
  for (let attempt = 1; ; attempt += 1) {
    try {
      const reply = await fetcher(url, {
        cache: 'no-store',
        signal: globalThis.AbortSignal.timeout(REQUEST_MS),
        ...(headers !== undefined && { headers }),
      })
      return await read(reply)
    } catch (error) {
      if (!isNetworkFailure(error)) throw error
      const wait = RETRY_PAUSES_MS[attempt - 1]
      if (wait === undefined) {
        const seconds = Math.round((Date.now() - started) / 1000)
        throw new Error(
          `No answer from ${url} after ${attempt} attempts in ${seconds} s: ${networkFailureText(error)}`,
          { cause: error },
        )
      }
      await pause(wait)
    }
  }
}

// Hosted runners share an IP's unauthenticated API quota (HTTP 403 when spent),
// so CI passes its job token; it goes to this GitHub API request only, never to
// an image host.
async function publicMainFiles(fetcher, githubToken) {
  const tree = await request(
    fetcher,
    PUBLIC_MAIN_TREE,
    githubToken ? { authorization: `Bearer ${githubToken}` } : undefined,
    async (reply) => {
      if (!reply.ok) throw new Error(`Public main tree HTTP ${reply.status}`)
      return MAIN_TREE.parse(await reply.json())
    },
  )
  return new Set(tree.tree.filter((entry) => entry.type === 'blob').map((entry) => entry.path))
}

async function checkoutImage(root, url) {
  const relative = decodeURIComponent(url.slice(REPOSITORY_IMAGE_PREFIX.length))
  if (
    !/^[\w./-]+$/.test(relative) ||
    relative.split('/').some((part) => ['', '.', '..'].includes(part))
  ) {
    throw new Error(`Invalid checkout image path: ${url}`)
  }
  const bytes = await readFile(path.join(root, ...relative.split('/')))
  if (bytes.length === 0) throw new Error(`Empty checkout image: ${relative}`)
  if (/\.png$/i.test(relative)) PNG.sync.read(bytes)
  return relative
}

/** Parse real HTML/Markdown images, excluding examples in code spans/fences. */
export function readmeImageUrls(markdown) {
  const tree = fromMarkdown(markdown)
  const definitions = new Map()
  const urls = new Set()
  function walk(node, visit) {
    visit(node)
    const children = node.children ?? node.childNodes ?? []
    for (const child of children) walk(child, visit)
  }
  walk(tree, (node) => {
    if (node.type === 'definition') definitions.set(node.identifier, node.url)
  })
  walk(tree, (node) => {
    switch (node.type) {
      case 'image': {
        urls.add(node.url)
        break
      }
      case 'imageReference': {
        urls.add(definitions.get(node.identifier))
        break
      }
      case 'html': {
        walk(parseFragment(node.value), (element) => {
          if (element.tagName === 'img') {
            urls.add(element.attrs.find((attr) => attr.name === 'src')?.value ?? '')
          }
        })
        break
      }
    }
  })
  return [...urls]
}

export function isBadgeUrl(url) {
  return !RASTER.test(new URL(url).pathname)
}

export function renderPackageReadme(markdown, version) {
  const parsed = VERSION.parse(version)
  return markdown.replaceAll('{version}', () => parsed)
}

/** Validate source policy, vsce's actual pinned trust policy and public bytes. */
export async function checkReadmeBadges(documents, version, options = {}) {
  VERSION.parse(version)
  const skipReason = options.skipReason
  if (skipReason !== undefined && (typeof skipReason !== 'string' || !skipReason.trim())) {
    throw new Error('Badge network skip requires a named reason')
  }
  if (skipReason !== undefined && options.ci)
    throw new Error('Badge network skip is forbidden in CI')
  const images = new Set()
  const versionLabels = new Map()
  for (const { name, markdown, labels = [] } of documents) {
    const found = new Set()
    const trusted = []
    const markup = new JSDOM('')
    for (const source of readmeImageUrls(markdown)) {
      const url = z.url().parse(source)
      const parsed = new URL(url)
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
        throw new Error(`${name}: image must use credential-free HTTPS: ${source}`)
      }
      images.add(url)
      if (!isBadgeUrl(url)) continue
      // Force extensionless service URLs through vsce's SVG trust guard too.
      const trustTarget = new URL(url)
      if (!trustTarget.pathname.endsWith('.svg')) trustTarget.pathname += '.svg'
      // Serialised by a DOM, which escapes the attribute itself.
      const image = markup.window.document.createElement('img')
      image.setAttribute('src', trustTarget.href)
      trusted.push(image.outerHTML)
      if (labels.length === 0) continue
      if (DYNAMIC_VERSION.test(parsed.pathname)) {
        throw new Error(`${name}: dynamic version badge is forbidden: ${source}`)
      }
      const match = STATIC_VERSION.exec(parsed.pathname)
      if (match === null || parsed.hostname !== 'img.shields.io') continue
      const label = decodeURIComponent(match[1])
      if (match[2] !== version)
        throw new Error(`${name}: version mismatch: ${source}; expected ${version}`)
      found.add(label)
      versionLabels.set(url, label)
    }
    // No copied host allowlist: use the same processor that packages the VSIX.
    markup.window.close()
    await new ReadmeProcessor({}).onFile({
      path: 'extension/readme.md',
      contents: Buffer.from(trusted.join('\n')),
    })
    for (const label of labels) {
      if (!found.has(label)) throw new Error(`${name}: missing static ${label} version badge`)
    }
  }
  const checkout = new Map()
  if (options.repositoryRoot !== undefined) {
    for (const url of images) {
      if (url.startsWith(REPOSITORY_IMAGE_PREFIX) && !isBadgeUrl(url)) {
        checkout.set(url, await checkoutImage(options.repositoryRoot, url))
      }
    }
  }
  if (skipReason !== undefined) {
    return `Badges: ${images.size} HTTPS images; network skipped: ${skipReason}`
  }
  const fetcher = options.fetch ?? fetch
  const mainFiles =
    checkout.size === 0 ? new Set() : await publicMainFiles(fetcher, options.githubToken)
  let localImages = 0
  for (const url of images) {
    const relative = checkout.get(url)
    if (relative !== undefined && !mainFiles.has(relative)) {
      localImages += 1
      continue
    }
    // A badge's SVG text, read inside the attempt so its deadline covers the
    // body; undefined for a content image, whose bytes are not inspected.
    const body = await request(fetcher, url, undefined, async (reply) => {
      if (!reply.ok) throw new Error(`Badge image HTTP ${reply.status}: ${url}`)
      if (reply.url && new URL(reply.url).protocol !== 'https:') {
        throw new Error(`Badge image redirected away from HTTPS: ${url}`)
      }
      if (!isBadgeUrl(url)) {
        if (!/^image\//i.test(reply.headers.get('content-type') ?? '')) {
          throw new Error(`Content image did not return an image: ${url}`)
        }
        await reply.body?.cancel()
        return
      }
      if (!/^image\/svg\+xml\b/i.test(reply.headers.get('content-type') ?? '')) {
        throw new Error(`Badge did not return SVG: ${url}`)
      }
      return await reply.text()
    })
    if (body === undefined) continue
    if (/<!DOCTYPE/i.test(body)) throw new Error(`Badge SVG contains a doctype: ${url}`)
    const dom = new JSDOM(body, { contentType: 'image/svg+xml' })
    try {
      const svg = dom.window.document.documentElement
      if (svg.localName !== 'svg' || svg.namespaceURI !== 'http://www.w3.org/2000/svg') {
        throw new Error(`Invalid SVG badge: ${url}`)
      }
      // Each text node apart: shields.io writes the label and the value as
      // adjacent <text> nodes, so the joined textContent runs them together
      // ("Marketplacev0.14.1v0.14.1") and no version stands alone in it.
      const walker = dom.window.document.createTreeWalker(svg, dom.window.NodeFilter.SHOW_TEXT)
      const pieces = []
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        pieces.push(node.nodeValue ?? '')
      }
      const text = pieces.join(' ')
      if (/\b(?:error|not found|retired|unavailable|invalid)\b/i.test(text)) {
        throw new Error(`Badge renders an error: ${url}`)
      }
      const label = versionLabels.get(url)
      if (label !== undefined) {
        const versions = text.match(/\bv?\d+\.\d+\.\d+\b/g) ?? []
        if (
          !text.includes(label) ||
          versions.every((value) => value.replace(/^v/, '') !== version)
        ) {
          throw new Error(`Badge rendered label/version mismatch: ${url}`)
        }
      }
    } finally {
      dom.window.close()
    }
  }
  return `Badges: ${images.size} HTTPS images; SVG badges and content images verified; ${localImages} new checkout images`
}

async function main() {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  const args = process.argv.slice(2)
  let documents
  if (args.length === 0) {
    documents = [
      { name: 'README.md', markdown: readFileSync('README.md', 'utf8') },
      ...[
        ['docs/marketplace-readme.md', ['Marketplace', 'Open VSX']],
        ['docs/npm-readme.md', ['npm', 'GitHub release']],
      ].map(([name, labels]) => ({
        name,
        labels,
        markdown: renderPackageReadme(readFileSync(name, 'utf8'), version),
      })),
    ]
  } else {
    const [kind, stage] = args
    if (args.length !== 2 || !['--packaged-vsix', '--packaged-acp'].includes(kind)) {
      throw new Error('Expected --packaged-vsix <stage> or --packaged-acp <stage>')
    }
    const packagedVersion = JSON.parse(
      readFileSync(path.join(stage, 'package.json'), 'utf8'),
    ).version
    if (packagedVersion !== version) throw new Error('Staged manifest version mismatch')
    // Packaged runs check only the staged README the archive actually ships;
    // `npm run check:badges` (no flags) verifies repo README.md and templates.
    documents = [
      {
        name: path.join(stage, 'README.md'),
        markdown: readFileSync(path.join(stage, 'README.md'), 'utf8'),
        labels:
          kind === '--packaged-vsix' ? ['Marketplace', 'Open VSX'] : ['npm', 'GitHub release'],
      },
    ]
  }
  console.log(
    await checkReadmeBadges(documents, version, {
      skipReason: process.env.BADGE_CHECK_SKIP_NETWORK,
      ci: Boolean(process.env.CI),
      repositoryRoot: process.cwd(),
      githubToken: process.env.GITHUB_TOKEN,
    }),
  )
}

if (isEntryPoint(import.meta.url)) {
  try {
    await main()
  } catch (error) {
    console.error(`Badges: ${error.message}`)
    // eslint-disable-next-line unicorn/no-top-level-side-effects -- the main-guard runs this only when the file is the program, never on import; the rule does not prove reachability (PLAN §8, RLF-UNICORN79).
    process.exitCode = 1
  }
}
