// dist/phoneCompanion.js (M132, D267): lazy VS Code Tailscale phone companion
// bundle, loaded only when the user runs `Muse Spark: Open Phone Companion
// (Tailscale)`. Installs the window's display table before rendering.

import type { UiText } from '../../shared/l10n/en'
import { setUiText } from '../../shared/l10n/text'
import {
  createPhoneCompanionPanel,
  type PhoneCompanionPanel,
  type PhoneCompanionPanelDeps,
} from '../vscode/phone/phoneCompanionPanel'

export type { PhoneCompanionPanel } from '../vscode/phone/phoneCompanionPanel'

/** Creates the window's Tailscale Phone Companion panel using the installed language table. */
export function createPhoneCompanion(
  deps: PhoneCompanionPanelDeps,
  table: UiText,
  locale: string,
): PhoneCompanionPanel {
  setUiText(table, locale)
  return createPhoneCompanionPanel(deps)
}
