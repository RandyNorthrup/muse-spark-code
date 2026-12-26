// Lazy loader for dist/phoneCompanion.js (M132, D267). Kept tiny so the
// activation bundle carries zero Tailscale, QR or HTTP server code until
// the user explicitly runs `Muse Spark: Open Phone Companion (Tailscale)`.

import { UI_TEXT } from '../../shared/constants'
import { lazyBundleLoader } from '../lazyBundle'
import type { Logger } from '../logger'
import type * as PhoneCompanionEntry from './phoneCompanionEntry'

interface PhoneCompanionBundle {
  readonly createPhoneCompanion: typeof PhoneCompanionEntry.createPhoneCompanion
}

function isPhoneCompanionBundle(value: unknown): value is PhoneCompanionBundle {
  return (
    typeof value === 'object' &&
    value !== null &&
    'createPhoneCompanion' in value &&
    typeof value.createPhoneCompanion === 'function'
  )
}

export function phoneCompanionLoader(bundlePath: string, log: Logger): () => PhoneCompanionBundle {
  return lazyBundleLoader({
    bundlePath,
    log,
    isBundle: isPhoneCompanionBundle,
    label: 'phoneCompanion',
    unavailable: () => UI_TEXT.actionFailed,
  })
}
