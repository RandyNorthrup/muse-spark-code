// Real-code workflow coverage for configured provider helpers and services
// (src/core/providers/configured.ts) against real temp providers & catalog files.
import { realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  configuredTransportLog,
  createConfiguredProviderServices,
  manualThinkingBudget,
  providerFailureReader,
  providerSendFailure,
  rerouteScanLabel,
  translateReplayOrigins,
} from '../../src/core/providers/configured'
import { ModelApiError } from '../../src/core/backends/modelapi/modelApiError'
import type { ProviderEntry } from '../../src/core/providers/providersFile'
import { PROVIDER_MANUAL_THINKING_BUDGET, UI_TEXT } from '../../src/shared/constants'
import { fill } from '../../src/shared/l10n/text'
import { levelLogger, type LoggedMessage } from './helpers/collectingLogger'
import { fileRoots } from './helpers/tempDirs'

const roots = fileRoots()

describe('configured provider pure helpers and real-disk services', () => {
  it('formats reroute labels, failure readers, send failures, transport logs, thinking budgets, and replay origins', () => {
    expect(rerouteScanLabel('m1', 'Model One', undefined, undefined)).toBe('Model One')
    expect(
      rerouteScanLabel('m1', 'Model One', undefined, {
        requested: 'm1',
        serves: 'm2',
        servesLabel: 'Model Two',
        active: true,
      }),
    ).toBe('Model Two (m1)')
    expect(
      rerouteScanLabel('m1', 'Model One', 'Requested One', {
        requested: 'm1',
        serves: 'm2',
        servesLabel: 'Model Two',
        active: false,
        from: '2027-01-15',
      }),
    ).toContain('Requested One')
    expect(
      rerouteScanLabel('m1', 'Model One', undefined, {
        requested: 'm1',
        serves: 'm2',
        servesLabel: 'Model Two',
        active: false,
      }),
    ).toBe('Model One')

    const azureEntry: ProviderEntry = {
      id: 'az1',
      preset: 'azure',
      address: 'https://example.openai.azure.com',
      auth: 'apiKey',
      models: [],
    }
    const azureReader = providerFailureReader(azureEntry, {
      label: 'Azure OpenAI',
      category: 'cloud',
      format: 'responses',
      origin: { kind: 'azure-resource' },
    })
    const az404 = azureReader.parseError(404, { error: { message: 'DeploymentNotFound' } })
    expect(az404).toBeInstanceOf(ModelApiError)
    expect(az404.status).toBe(404)

    const anthReader = providerFailureReader(
      { id: 'anth', preset: 'anthropic', auth: 'apiKey', models: [] },
      {
        label: 'Anthropic',
        category: 'cloud',
        format: 'anthropic',
        origin: { kind: 'fixed' },
      },
    )
    const anth401 = anthReader.parseError(401, {
      type: 'error',
      error: { type: 'authentication_error', message: 'invalid x-api-key' },
    })
    expect(anth401.status).toBe(401)
    expect(anthReader.refusal(anth401)).toContain('Anthropic')
    expect(
      anthReader.sendFailure(Object.assign(new Error('reset'), { code: 'ECONNRESET' })),
    ).toContain('ECONNRESET')

    const sendErr = providerSendFailure(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }))
    expect(sendErr.status).toBe(0)
    expect(sendErr.message).toBe(fill(UI_TEXT.modelApiSendFailed, { detail: 'ETIMEDOUT' }))
    expect(providerSendFailure('non-object').message).toBe(
      fill(UI_TEXT.modelApiSendFailed, { detail: 'unknown' }),
    )

    // configuredTransportLog suppresses trace and forwards info/warn/error
    const silent = configuredTransportLog(undefined)
    silent.trace('ignored')
    silent.info('ignored')
    silent.warn('ignored')
    silent.error('ignored')
    const logs: LoggedMessage[] = []
    const forwarding = configuredTransportLog(levelLogger(logs))
    forwarding.trace('never-logged')
    forwarding.info('i')
    forwarding.warn('w')
    forwarding.error('e')
    expect(logs.map((l) => l.level)).toEqual(['info', 'warn', 'error'])

    // manualThinkingBudget fits below maxOutputTokens while respecting minimum floor
    expect(manualThinkingBudget(4096, undefined)).toBe(4096)
    expect(manualThinkingBudget(16_384, 8192)).toBe(8192 - PROVIDER_MANUAL_THINKING_BUDGET)
    expect(manualThinkingBudget(4096, 512)).toBe(PROVIDER_MANUAL_THINKING_BUDGET)

    // translateReplayOrigins keeps same-provider refs and strips foreign/invalid ones
    const origins = translateReplayOrigins(
      { id: 'openai', preset: 'openai', auth: 'apiKey', models: [] },
      {
        call1: 'openai/gpt-5.4',
        call2: 'anthropic/claude-sonnet-4-6',
        call3: 'not-a-valid-ref',
      },
    )
    expect(origins['call1']).toBe('gpt-5.4')
    expect(origins['call2']).toBe('')
    expect(origins['call3']).toBe('')
  })

  it('reads real providers & catalog files from disk and rejects missing address or paid-only test without dispatch', async () => {
    const dir = await realpath(await roots.fresh('muse-cfg-prov-'))
    const configFile = path.join(dir, 'providers.json')
    const catalogFile = path.join(dir, 'catalog.json')
    await writeFile(
      configFile,
      JSON.stringify({
        v: 1,
        providers: [
          {
            id: 'openai',
            preset: 'openai',
            address: 'https://api.openai.com/v1',
            auth: 'apiKey',
            models: ['gpt-5.4'],
          },
        ],
      }),
      'utf8',
    )
    await writeFile(
      catalogFile,
      JSON.stringify({
        fetchedAt: '2026-12-01T00:00:00.000Z',
        providers: {},
      }),
      'utf8',
    )

    let wasSendCalled = false
    const services = createConfiguredProviderServices(undefined, {
      configFile,
      catalogFile,
      secrets: { get: () => Promise.resolve(undefined) },
      send: () => {
        wasSendCalled = true
        return Promise.reject(new Error('unexpected send'))
      },
    })

    // Missing address fails explicitly without dispatching
    await expect(
      services.test({ id: 'bad', preset: 'custom', auth: 'apiKey', models: [] }, 'unused-key'),
    ).rejects.toThrow()
    expect(wasSendCalled).toBe(false)

    // Paid-only preset (Azure) returns explicit refusal without dispatching
    const azureTest = await services.test(
      {
        id: 'az',
        preset: 'azure',
        address: 'https://example.openai.azure.com',
        auth: 'apiKey',
        models: [],
      },
      'unused-key',
    )
    expect(azureTest.kind).toBe('failed')
    expect(wasSendCalled).toBe(false)

    // OpenRouter PKCE exchange rejects empty code / bad verifier before any send
    await expect(services.openRouterExchange('', 'not-a-verifier')).rejects.toThrow(
      UI_TEXT.providerConnectFailed,
    )
    expect(wasSendCalled).toBe(false)

    // Registry exposes configured models from real disk files cleanly
    const listed = await services.registry.list?.()
    expect(Array.isArray(listed)).toBe(true)
  })
})
