// dist/runtimePanelTailscale.js (M132, D267): lazy Tailscale phone chat control
// runtime loaded only when `panel --companion` is started with `--tailscale` or
// `--tailscale-origin`. Keeps `dist/runtimePanelCompanion.js` and `dist/acp.js`
// free of Tailscale CLI probing and QR generation when Tailscale is unused.
import type { UiText } from '../../shared/l10n/en'
import { setUiText } from '../../shared/l10n/text'
import type { PanelTailscaleOptions } from '../cliArgs'
import {
  probeTailscaleForServe,
  startTailscaleServe,
  verifyExplicitTailscaleOrigin,
  type RunningTailscaleServe,
} from './tailscale'
import { formatTailscaleAnnouncement } from './tailscaleQr'
import { TailscaleCompanionError, type TailscaleErrorCode } from './tailscaleOrigin'

export interface TailscaleRefusal {
  readonly ok: false
  readonly code: TailscaleErrorCode
  readonly reason: string
}

export type TailscaleAttachResult =
  TailscaleRefusal | { readonly ok: true; readonly serve: RunningTailscaleServe | undefined }

export interface TailscaleCompanionBridge {
  readonly origin: string
  attach(localOrigin: string, onUnexpectedExit: () => void): Promise<TailscaleAttachResult>
  announcement(launchUrl: string, loopbackOrigin: string): string
}

export type TailscalePrepareResult =
  TailscaleRefusal | { readonly ok: true; readonly bridge: TailscaleCompanionBridge }

/** Verifies Tailscale/Funnel state before the loopback companion server binds. */
export async function prepareTailscaleCompanion(options: {
  readonly tailscale: PanelTailscaleOptions
  readonly workspaceRoot: string
  readonly locale: string
  readonly table: UiText
}): Promise<TailscalePrepareResult> {
  setUiText(options.table, options.locale)
  const deps = { workspaceRoot: options.workspaceRoot }
  try {
    if (options.tailscale.mode === 'origin') {
      const origin = await verifyExplicitTailscaleOrigin(options.tailscale.origin, deps)
      return {
        ok: true,
        bridge: {
          origin,
          attach: () => Promise.resolve({ ok: true, serve: undefined }),
          announcement: formatTailscaleAnnouncement,
        },
      }
    }
    const { httpsPort } = options.tailscale
    const probed = await probeTailscaleForServe(httpsPort, deps)
    return {
      ok: true,
      bridge: {
        origin: probed.origin,
        attach: async (localOrigin, onUnexpectedExit): Promise<TailscaleAttachResult> => {
          try {
            const serve = await startTailscaleServe({
              binary: probed.binary,
              httpsPort,
              localOrigin,
              deps,
              onUnexpectedExit,
            })
            return { ok: true, serve }
          } catch (error: unknown) {
            if (error instanceof TailscaleCompanionError) {
              return { ok: false, code: error.code, reason: error.message }
            }
            throw error
          }
        },
        announcement: formatTailscaleAnnouncement,
      },
    }
  } catch (error: unknown) {
    if (error instanceof TailscaleCompanionError) {
      return { ok: false, code: error.code, reason: error.message }
    }
    throw error
  }
}
