// Shared native team process lifetime helper for real-process unit suites.
import path from 'node:path'
import { runProgram } from '../../../src/host/processTree'
import {
  startNativeTeamLifetime,
  type TeamProcessLifetime,
} from '../../../src/host/team/processLifetime'
import { createTeamJournal } from '../../../src/host/team/teamJournal'
import { createWindowAuthority, createWindowIdentity } from '../../../src/host/team/windowIdentity'
import { HOOK_CONFIG_MAX_BYTES } from '../../../src/shared/constants'
import { readJobSource } from './jobSource'

/** Starts the real native team lifetime under `root`, storing its journal in `journalFolder`. */
export async function startTestTeamLifetime(
  root: string,
  journalFolder: string,
  isHostBusy: () => boolean = () => false,
): Promise<TeamProcessLifetime> {
  const owner = createWindowIdentity(Date.now())
  const systemRoot = process.env['SystemRoot']
  const started = await startNativeTeamLifetime({
    journal: createTeamJournal({
      storageDirectory: path.join(root, journalFolder),
      authority: createWindowAuthority(owner, () => Promise.resolve()),
      owner,
      maxRecordBytes: HOOK_CONFIG_MAX_BYTES,
      platform: process.platform,
    }),
    isHostBusy,
    killGraceMs: 1000,
    ...(process.platform === 'win32' &&
      systemRoot !== undefined && {
        windows: {
          storageDir: path.join(root, 'job'),
          systemRoot,
          readJobSource,
          run: runProgram,
          log: () => undefined,
        },
      }),
  })
  return started.lifetime
}
