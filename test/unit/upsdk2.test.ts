// RLF-UPSDK2 (2026-12-05): verify MUSE_SHELL_DROP_META_API_KEY=1 hardening,
// @muse-code/sdk 1.4.25 schema compatibility epoch, and claude-agent-acp 0.115.0 pin.
import { EXPECTED_SCHEMA_COMPATIBILITY_EPOCH } from '@muse-code/sdk'
import { describe, expect, it } from 'vitest'
import { withMuseShellKeyDrop } from '../../src/core/backends/musecode/launch'
import { CLAUDE_AGENT_ACP_VERSION } from '../../src/core/team/claudeAgentSafety'
import { MUSE_SHELL_DROP_META_API_KEY_VARIABLE } from '../../src/shared/constants'

describe('RLF-UPSDK2 SDK upgrades and muse serve shell key drop', () => {
  it('sets MUSE_SHELL_DROP_META_API_KEY=1 on POSIX and Windows without mutating caller env', () => {
    const posixInput: NodeJS.ProcessEnv = { PATH: '/usr/bin', MUSE_SHELL_DROP_META_API_KEY: '0' }
    const posixOut = withMuseShellKeyDrop(posixInput, 'linux')
    expect(posixOut[MUSE_SHELL_DROP_META_API_KEY_VARIABLE]).toBe('1')
    expect(posixInput[MUSE_SHELL_DROP_META_API_KEY_VARIABLE]).toBe('0')

    const winInput: NodeJS.ProcessEnv = {
      Path: String.raw`C:\Windows`,
      muse_shell_drop_meta_api_key: '0',
    }
    const winOut = withMuseShellKeyDrop(winInput, 'win32')
    expect(
      winOut[MUSE_SHELL_DROP_META_API_KEY_VARIABLE] ?? winOut['muse_shell_drop_meta_api_key'],
    ).toBe('1')
  })

  it('pins compatibility epoch 0 for @muse-code/sdk 1.4.25 and claude-agent-acp 0.115.1', () => {
    expect(EXPECTED_SCHEMA_COMPATIBILITY_EPOCH).toBe(0)
    expect(CLAUDE_AGENT_ACP_VERSION).toBe('0.115.1')
  })
})
