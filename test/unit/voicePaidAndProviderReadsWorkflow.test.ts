import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { paidVoiceWindow } from '../../src/runtime/companion/voicePaid'
import {
  freeProbeRefusal,
  listModelIds,
  providerListHeaders,
  readProviderJson,
} from '../../src/runtime/providerReads'
import { ApiKeyAuthSource, NoAuthSource } from '../../src/core/backends/modelapi/authSource'
import { presets } from '../../src/host/backend/providersEntry'
import type { ResolvedProvider } from '../../src/runtime/exec/providerExec'
import { UI_TEXT, type PaidFeature } from '../../src/shared/constants'
import { Usd, type UsdAmount } from '../../src/shared/usd'

function requestUrlOf(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input
  return input instanceof URL ? input.href : input.url
}

function makeValidWav(seconds: number): Buffer {
  const sampleRate = 16_000
  const dataSize = sampleRate * 2 * seconds
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0, 4, 'ascii')
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8, 4, 'ascii')
  buf.write('fmt ', 12, 4, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 4, 'ascii')
  buf.writeUInt32LE(dataSize, 40)
  return buf
}

function makeResolvedProvider(presetId: string, format?: 'anthropic' | 'chat'): ResolvedProvider {
  const preset = presets.presetById(presetId)
  if (preset === undefined) throw new Error(`Missing preset ${presetId}`)
  const address =
    preset.origin.kind === 'fixed' ? preset.origin.origin : 'https://custom.example.com/v1'
  return {
    preset,
    origin: new URL(address).origin,
    network: presetId === 'ollama' ? 'local' : 'public',
    request: undefined,
    entry: {
      id: `prov-${presetId}`,
      preset: presetId,
      address,
      auth: preset.auth,
      models: [],
      ...(format !== undefined && { format }),
    },
  }
}

describe('voicePaid and providerReads real-code workflows', () => {
  it('enforces paid voice consent, key-rotation invalidation, sessionId/duration billing, and uncertain cost settlement', async () => {
    let key: string | undefined = 'voice-key-1'
    let isOn = true
    let isCurrent = true
    const storedGrants = new Map<string, Set<PaidFeature>>()
    const settledClaims: (UsdAmount | undefined)[] = []
    const voiceUsage: { readonly seconds: number; readonly uncertain?: boolean }[] = []
    let responseMode: 'ok' | 'http500' | 'wrongSession' | 'overBound' | 'emptyTranscript' = 'ok'

    const win = paidVoiceWindow({
      getKey: () => Promise.resolve(key),
      isOn: () => isOn,
      isCurrent: () => isCurrent,
      canRemember: () => true,
      workspaceRoot: '/repo',
      grants: {
        read: (scope) => storedGrants.get(scope) ?? new Set<PaidFeature>(),
        add: (scope, features) => {
          const existing = storedGrants.get(scope) ?? new Set<PaidFeature>()
          for (const f of features) existing.add(f)
          storedGrants.set(scope, existing)
          return Promise.resolve()
        },
        forget: () => Promise.resolve(),
      },
      dailyBudgetUsd: () => Usd.from(5).toAmount(),
      reserve: (estimateUsd) =>
        Promise.resolve({
          estimateUsd,
          check: () => {
            // Valid claim.
          },
          settle: (actual) => {
            settledClaims.push(actual)
            return Promise.resolve()
          },
        }),
      usage: {
        addVoiceBatch: (seconds, meta) => {
          voiceUsage.push({
            seconds,
            ...(meta?.uncertain !== undefined && { uncertain: meta.uncertain }),
          })
        },
      },
      fetch: (input) => {
        if (responseMode === 'http500') {
          return Promise.resolve(new Response('err', { status: 500 }))
        }
        const sessionId = new URL(requestUrlOf(input)).searchParams.get('sessionId') ?? ''
        const payload = {
          sessionId: responseMode === 'wrongSession' ? 'wrong-id' : sessionId,
          transcript: responseMode === 'emptyTranscript' ? ' '.repeat(3) : 'hello from voice',
          audioDurationMs: responseMode === 'overBound' ? 5000 : 1800,
          turns: [{ turnId: 1, startMs: 0, endMs: 1800, transcript: 'hello', speaker: 'user' }],
        }
        return Promise.resolve(Response.json(payload))
      },
      log: {
        trace: () => {
          // Sink.
        },
        info: () => {
          // Sink.
        },
        warn: () => {
          // Sink.
        },
        error: () => {
          // Sink.
        },
      },
    })

    const signal = new AbortController().signal
    const wav = makeValidWav(2)

    // 1. Missing key or feature off refuses prepare.
    key = undefined
    await expect(win.prepare(() => Promise.resolve('once'), signal)).rejects.toThrow(
      UI_TEXT.museVoiceNoKey,
    )
    key = 'voice-key-1'
    isOn = false
    await expect(win.prepare(() => Promise.resolve('once'), signal)).rejects.toThrow(
      UI_TEXT.museVoiceRefused,
    )
    isOn = true

    // 2. Denied consent refuses prepare; granted 'once' allows transcribe and bills floor(1800ms) = 1s.
    await expect(win.prepare(() => Promise.resolve('deny'), signal)).rejects.toThrow(
      UI_TEXT.museVoiceRefused,
    )
    await win.prepare(() => Promise.resolve('once'), signal)
    const okResult = await win.transcribe(wav, signal)
    expect(okResult).toEqual({ text: 'hello from voice', seconds: 1 })
    expect(voiceUsage[0]).toEqual({ seconds: 1 })
    expect(settledClaims[0]).toBeDefined()

    // 3. HTTP 500 and sessionId mismatch settle unknown cost (undefined) with uncertain liability.
    responseMode = 'http500'
    await expect(win.transcribe(wav, signal)).rejects.toThrow(UI_TEXT.companionVoiceFailed)
    expect(settledClaims.at(-1)).toBeUndefined()
    expect(voiceUsage.at(-1)?.uncertain).toBe(true)

    responseMode = 'wrongSession'
    await expect(win.transcribe(wav, signal)).rejects.toThrow(UI_TEXT.companionVoiceFailed)
    expect(settledClaims.at(-1)).toBeUndefined()

    // 4. Duration exceeding audio bound refuses; empty transcript refuses.
    responseMode = 'overBound'
    await expect(win.transcribe(wav, signal)).rejects.toThrow(UI_TEXT.sessionBudgetVoiceUnavailable)

    responseMode = 'emptyTranscript'
    await expect(win.transcribe(wav, signal)).rejects.toThrow(UI_TEXT.companionVoiceFailed)

    // 5. Key rotation invalidates prior consent before transcribe dispatches.
    responseMode = 'ok'
    key = 'voice-key-2'
    await expect(win.transcribe(wav, signal)).rejects.toThrow(UI_TEXT.museVoiceRefused)

    // Window no longer current refuses cleanly.
    isCurrent = false
    await expect(win.prepare(() => Promise.resolve('once'), signal)).rejects.toThrow(
      UI_TEXT.museVoiceRefused,
    )
  })

  it('builds provider list headers, evaluates freeProbeRefusal, parses listModelIds, and runs readProviderJson', async () => {
    const openrouter = makeResolvedProvider('openrouter')
    const anthropic = makeResolvedProvider('anthropic')
    const together = makeResolvedProvider('together')
    const gemini = makeResolvedProvider('gemini')
    const ollama = makeResolvedProvider('ollama')
    const customAnthropic = makeResolvedProvider('custom', 'anthropic')

    expect(providerListHeaders(openrouter)['HTTP-Referer']).toBeDefined()
    expect(providerListHeaders(anthropic)['anthropic-version']).toBe('2026-10-21')
    expect(providerListHeaders(customAnthropic)['anthropic-version']).toBe('2026-10-21')
    expect(providerListHeaders(together)).toEqual({})

    expect(freeProbeRefusal(openrouter, undefined)).toEqual({
      ok: false,
      paid: false,
      reason: 'no-key',
    })
    expect(freeProbeRefusal(openrouter, 'key-1')).toBeUndefined()
    expect(freeProbeRefusal(ollama, undefined)).toBeUndefined()

    expect(listModelIds([{ id: 'meta/llama' }], together.preset)).toEqual(['meta/llama'])
    expect(listModelIds({ data: [{ id: 'gpt-5' }] }, openrouter.preset)).toEqual(['gpt-5'])
    expect(
      listModelIds(
        { models: [{ name: 'models/gemini-2.5-pro' }, { name: 'gemini-flash' }] },
        gemini.preset,
      ),
    ).toEqual(['gemini-2.5-pro', 'gemini-flash'])
    expect(listModelIds({ unexpected: true }, openrouter.preset)).toBeUndefined()

    const sources = { noAuth: NoAuthSource, apiKey: ApiKeyAuthSource }

    // 1. readProviderJson parses valid JSON with x-api-key header for custom anthropic.
    let sawAuthHeader: string | null = null
    const okRes = await readProviderJson(
      (_input, init) => {
        sawAuthHeader = new Headers(init?.headers).get('x-api-key')
        return Promise.resolve(Response.json({ data: [{ id: 'claude-4' }] }))
      },
      customAnthropic,
      'sk-test-key',
      'https://custom.example.com/v1/models',
      providerListHeaders(customAnthropic),
      {},
      sources,
    )
    expect('status' in okRes && okRes.status).toBe(200)
    expect(sawAuthHeader).toBe('sk-test-key')

    // 2. Damaged JSON returns { status, body: undefined } via ModelApiError catch.
    const damagedRes = await readProviderJson(
      () =>
        Promise.resolve(
          new Response('{not-json', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        ),
      ollama,
      undefined,
      'http://127.0.0.1:11434/api/tags',
      {},
      {},
      sources,
    )
    expect('status' in damagedRes && damagedRes.body).toBeUndefined()

    // 3. Transport failure returns { cause, signal }.
    const failedRes = await readProviderJson(
      () => Promise.reject(new Error('ECONNREFUSED')),
      ollama,
      undefined,
      'http://127.0.0.1:11434/api/tags',
      {},
      {},
      sources,
    )
    expect('cause' in failedRes).toBe(true)
  })
})
