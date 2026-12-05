// RLF-GROKACP (2026-12-05): Grok Build (`@xai-official/grok`) native ACP v1
// preset (`grok agent --no-leader stdio`), xAI grok-4.5..4.7 Thinking-off
// refusal (never sending `reasoning.effort: "none"`), and `GROK_API_KEY`
// child-hook environment scrubbing.
import { describe, expect, it } from 'vitest'
import { effortForPolicy, modelPolicyFor } from '../../src/core/backends/modelapi/modelPolicy'
import { withoutCredentials } from '../../src/core/credentialEnvironment'
import { presetById } from '../../src/core/providers/presets'
import {
  customExternalAgents,
  EXTERNAL_PRESET_LAUNCH,
  externalAgentPresets,
} from '../../src/core/team/externalAgents'
import { ACP_PRESETS } from '../../src/core/team/workers/acpWorker'
import { acpSpawnArgs, AcpUserServersSwitchError } from '../../src/core/team/workers/workerFence'
import { THINKING_OFF_EFFORT } from '../../src/shared/constants'
import { isCredentialVariable } from '../../src/shared/credentialEnvironment'

describe('Grok Build ACP preset (RLF-GROKACP)', () => {
  it('exposes grok agent --no-leader stdio with grok login and cannot be shadowed by a custom agent', () => {
    expect(EXTERNAL_PRESET_LAUNCH.grok).toEqual({
      command: 'grok',
      defaultArgs: ['agent', '--no-leader', 'stdio'],
      label: 'Grok Build',
      signInCommand: 'grok login',
      pays: 'subscription',
    })
    const preset = externalAgentPresets().find((row) => row.agentId === 'grok')
    expect(preset).toMatchObject({
      agentId: 'grok',
      label: 'Grok Build',
      command: 'grok',
      args: ['agent', '--no-leader', 'stdio'],
      signInCommand: 'grok login',
      pays: 'subscription',
      preset: 'grok',
    })
    expect(customExternalAgents([{ name: 'grok', command: 'impostor' }])).toEqual([])
  })

  it('forbids autonomous permission modes and refuses team worker spawn until a user-MCP switch exists', () => {
    expect(ACP_PRESETS.grok.forbiddenModes).toEqual(['bypassPermissions', 'dontAsk', 'auto'])
    expect(ACP_PRESETS.grok.withoutUserServersSwitch).toBeUndefined()
    expect(ACP_PRESETS.grok.withoutUserServersMeta).toBeUndefined()
    expect(() => acpSpawnArgs({ preset: ACP_PRESETS.grok })).toThrow(AcpUserServersSwitchError)
  })

  it.each(['grok-4.5', 'grok-4.6', 'grok-4.7'])(
    'never resolves Thinking off to reasoning.effort "none" on %s',
    (modelId) => {
      const xai = presetById('xai')
      const fact = xai?.reasoningFacts?.find((row) => row.modelId === modelId)
      expect(fact?.fields.reasoning?.effortLevels).toEqual({
        state: 'yes',
        value: ['low', 'medium', 'high', 'xhigh'],
      })
      const policy = modelPolicyFor(`xai/${modelId}`, {
        capabilities: { reasoning: true, toolCalling: true },
        effortLevels: ['low', 'medium', 'high', 'xhigh'],
        defaultEffort: 'high',
      })
      expect(() => effortForPolicy(policy, THINKING_OFF_EFFORT)).toThrow()
      expect(effortForPolicy(policy, 'high')).toBe('high')
    },
  )

  it('strips GROK_API_KEY and XAI_API_KEY from child environments', () => {
    expect(isCredentialVariable('GROK_API_KEY')).toBe(true)
    expect(isCredentialVariable('XAI_API_KEY')).toBe(true)
    const cleaned: NodeJS.ProcessEnv = withoutCredentials({
      PATH: '/usr/bin',
      GROK_API_KEY: 'example-not-a-secret-grok',
      XAI_API_KEY: 'example-not-a-secret-xai',
    })
    expect(cleaned['GROK_API_KEY']).toBeUndefined()
    expect(cleaned['XAI_API_KEY']).toBeUndefined()
    expect(cleaned['PATH']).toBe('/usr/bin')
  })
})
