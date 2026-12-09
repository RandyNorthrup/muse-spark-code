// Where the browser check's runtime pin comes from (M81 A1, design spec v4
// §4.2), shared by the release and weekly pin check
// (scripts/check-browser-runtime-pin.mjs) and the pin's generator
// (scripts/pin-browser-runtime.mjs), so both read the same records the same
// way: Chrome for Testing's own metadata for a version and its revision, and
// ChromiumDash's Stable records (field `time`, epoch ms) for that exact
// version on each desktop platform. `dashUrl` gives the URLs the pin records
// in `publication.sources`. Each answer is parsed with its schema below
// before any field of it is read.

import { z } from 'zod'

/** Chrome for Testing's newest version on each channel, with its revision. */
export const CFT_LAST_KNOWN_GOOD =
  'https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions.json'
/** Every version Chrome for Testing has published, with its revision. */
export const CFT_KNOWN_GOOD =
  'https://googlechromelabs.github.io/chrome-for-testing/known-good-versions.json'
/** ChromiumDash's desktop platforms; the earliest of their records dates a version. */
export const DESKTOP = ['Windows', 'Linux', 'Mac']
export const VERSION_PATTERN = /^\d+\.\d+\.\d+\.\d+$/
const REVISION = z.string().regex(/^\d+$/)

/** CFT_LAST_KNOWN_GOOD's answer: the newest Stable version and its revision. */
export const LAST_KNOWN_GOOD = z.object({
  channels: z.object({
    Stable: z.object({ version: z.string().regex(VERSION_PATTERN), revision: REVISION }),
  }),
})
/** CFT_KNOWN_GOOD's answer: every published version and its revision. */
export const KNOWN_GOOD = z.object({
  versions: z.array(z.object({ version: z.string(), revision: REVISION })),
})
/** A dashUrl answer: the releases, each with its version, channel and record time. */
export const DASH_RELEASES = z.array(
  z.object({ version: z.string(), channel: z.string(), time: z.number().optional() }),
)

/** ChromiumDash's newest 200 Stable releases on one desktop platform. */
export function dashUrl(platform) {
  return `https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=${platform}&num=200`
}

function isValidTime(value) {
  return Number.isSafeInteger(value) && value > 0
}

/** The `time` of the single dated Stable record for exactly `version`, or undefined. */
export function stableRecordTime(releases, version) {
  const matches = releases.filter(
    (release) => release.version === version && release.channel === 'Stable',
  )
  return matches.length === 1 && isValidTime(matches[0].time) ? matches[0].time : undefined
}

/**
Resolves the earliest dated desktop Stable timestamp for `version` across
Windows, Linux, and Mac (M81 A1, spec §4.2), failing closed on duplicate,
undated, or missing branch data.

Chrome Desktop routinely issues split-patch Stable releases where Windows and
Mac carry a companion patch bump (for example `159.0.8154.59`) while Linux stays
on the earlier patch of the same `MAJOR.MINOR.BUILD` branch (`159.0.8154.58`),
and Chrome for Testing publishes the higher version for every platform. When at
least one desktop platform carries a single dated exact record for `version`, a
missing platform may match only its single highest dated earlier Stable sibling
in the exact same `MAJOR.MINOR.BUILD` branch; `publishedAtMs` still uses only
exact-version records (`Math.min(...exactTimes)`) so an older sibling patch can
never pull the release date earlier and conceal pin lag.
*/
export function resolveDesktopStableDate(releasesByPlatform, version) {
  if (!VERSION_PATTERN.test(version)) {
    return { ok: false, error: `invalid version ${String(version)}` }
  }
  const VERSION_SEGMENTS = 4
  const [major, minor, build, patchText] = version.split('.', VERSION_SEGMENTS)
  const branchPrefix = `${major}.${minor}.${build}.`
  const targetPatch = Number(patchText)
  const exactTimes = []
  const missingExact = []
  const matched = {}

  for (const platform of DESKTOP) {
    const releases = releasesByPlatform[platform]
    if (!Array.isArray(releases)) {
      return { ok: false, error: `missing ${platform} Stable release list` }
    }
    const exact = releases.filter(
      (release) => release.version === version && release.channel === 'Stable',
    )
    if (exact.length > 1) {
      return { ok: false, error: `multiple ${platform} Stable records for ${version}` }
    }
    if (exact.length === 1) {
      if (!isValidTime(exact[0].time)) {
        return { ok: false, error: `undated ${platform} Stable record for ${version}` }
      }
      exactTimes.push(exact[0].time)
      matched[platform] = { kind: 'exact', version, time: exact[0].time }
    } else {
      missingExact.push(platform)
    }
  }

  if (exactTimes.length === 0) {
    return { ok: false, error: `no single dated desktop Stable record for ${version}` }
  }

  for (const platform of missingExact) {
    const releases = releasesByPlatform[platform]
    const candidates = []
    for (const release of releases) {
      if (
        release.channel !== 'Stable' ||
        !release.version.startsWith(branchPrefix) ||
        !VERSION_PATTERN.test(release.version)
      ) {
        continue
      }
      const patch = Number(release.version.slice(branchPrefix.length))
      if (Number.isSafeInteger(patch) && patch < targetPatch) {
        candidates.push({ version: release.version, patch, time: release.time })
      }
    }
    if (candidates.length === 0) {
      return {
        ok: false,
        error: `no single dated ${platform} Stable record for ${version} or an earlier ${branchPrefix}* sibling`,
      }
    }
    const highestPatch = Math.max(...candidates.map((candidate) => candidate.patch))
    const top = candidates.filter((candidate) => candidate.patch === highestPatch)
    if (top.length !== 1 || !isValidTime(top[0].time)) {
      return {
        ok: false,
        error: `no single dated ${platform} Stable sibling record for ${branchPrefix}${String(highestPatch)}`,
      }
    }
    matched[platform] = { kind: 'sibling', version: top[0].version, time: top[0].time }
  }

  return { ok: true, publishedAtMs: Math.min(...exactTimes), matched }
}
