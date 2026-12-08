import manifest from '../../../package.json'
import { repositoryUrl, selectWhatsNewReleases } from '../../../scripts/lib/whatsNewContent.mjs'
import {
  encodeWhatsNewContent,
  parseWhatsNewContent,
  type ReleaseNotes,
} from '../../../src/core/whatsNew/whatsNewContent'

/**
The current shipped What's New notes as the build selects and encodes them
(`selectWhatsNewReleases`): newest release always full, older window release
shortened to Highlights plus full-notes link when both full releases exceed the
76,800-byte decoded budget (measured on 0.19.1 + 0.19.0: 32,138 + 70,008 B).
*/
export function currentWhatsNewEncoding(releases: readonly ReleaseNotes[]): string {
  const selection = selectWhatsNewReleases(releases, repositoryUrl(manifest))
  const envelope = selection.shortened
    ? { schema: 1, releases: selection.releases, shortened: true }
    : { schema: 1, releases: selection.releases }
  const encoded = encodeWhatsNewContent(JSON.stringify(envelope))
  if (encoded.kind !== 'encoded')
    throw new Error(
      `The selected releases are ${String(encoded.bytes)} bytes of What’s New content; the budget is ${String(encoded.maxBytes)}`,
    )
  return encoded.text
}

/** The actual shipped round trip, shared by the C-X-1 publication regressions. */
export function currentWhatsNewText(releases: readonly ReleaseNotes[]): string {
  return JSON.stringify(parseWhatsNewContent(currentWhatsNewEncoding(releases)))
}
