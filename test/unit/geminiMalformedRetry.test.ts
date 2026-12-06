// RLF-CODECFIX (2026-12-05): Gemini MALFORMED_RESPONSE / MALFORMED_FUNCTION_CALL
// streamError retry when no content was emitted, SSE EOF flush without trailing
// blank line, base64url thoughtSignature preservation, HTTP 413 overflow patterns,
// and Codex PreModelRequest / PostModelRequest unmapped safety.
import { describe, expect, it } from 'vitest'
import { decodeGeminiStream } from '../../src/core/backends/modelapi/codecs/gemini'
import { isModelApiError } from '../../src/core/backends/modelapi/modelApiError'
import { isRetryableStreamFailure } from '../../src/core/backends/modelapi/providerRefusal'
import { classifyContextOverflow } from '../../src/core/context/overflow'
import { convertCodexHook } from '../../src/core/import/importConvert'
import { RETRY_TABLES } from '../../src/shared/retryPolicy'

const encoder = new TextEncoder()

function chunksOf(parts: readonly string[]): AsyncIterable<Uint8Array> {
  return {
    [Symbol.asyncIterator](): AsyncIterator<Uint8Array> {
      let index = 0
      return {
        next(): Promise<IteratorResult<Uint8Array>> {
          const part = parts[index]
          if (part === undefined) return Promise.resolve({ done: true, value: undefined })
          index += 1
          return Promise.resolve({ done: false, value: encoder.encode(part) })
        },
      }
    },
  }
}

async function drain<T>(stream: AsyncIterable<T>): Promise<T[]> {
  return await Array.fromAsync(stream)
}

describe('RLF-CODECFIX: Gemini malformed retries, SSE EOF, and thoughtSignature', () => {
  it.each(['MALFORMED_RESPONSE', 'MALFORMED_FUNCTION_CALL'])(
    'throws retryable streamError for empty %s so CodecClient can retry',
    async (finishReason) => {
      const frame = `data: ${JSON.stringify({
        responseId: 'resp-malformed',
        candidates: [{ finishReason }],
      })}\n\n`
      let caught: unknown
      try {
        await drain(decodeGeminiStream(chunksOf([frame]), 'gemini/gemini-4-carbon'))
      } catch (error: unknown) {
        caught = error
      }
      expect(isModelApiError(caught)).toBe(true)
      if (!isModelApiError(caught)) throw new Error('expected ModelApiError')
      expect(caught.kind).toBe('streamError')
      expect(caught.code).toBe(finishReason)
      expect(isRetryableStreamFailure(caught, RETRY_TABLES.gemini)).toBe(true)
    },
  )

  it('keeps partial-output MALFORMED_FUNCTION_CALL as response.failed without silent duplicate retry', async () => {
    const frame = `data: ${JSON.stringify({
      responseId: 'resp-partial',
      candidates: [
        {
          content: { role: 'model', parts: [{ text: 'partial answer' }] },
          finishReason: 'MALFORMED_FUNCTION_CALL',
        },
      ],
    })}\n\n`
    const events = await drain(decodeGeminiStream(chunksOf([frame]), 'gemini/gemini-4-carbon'))
    const terminal = events.at(-1)
    expect(terminal?.type).toBe('response.failed')
  })

  it('keeps SAFETY as non-retryable response.failed even with empty output', async () => {
    const frame = `data: ${JSON.stringify({
      responseId: 'resp-safety',
      candidates: [{ finishReason: 'SAFETY' }],
    })}\n\n`
    const events = await drain(decodeGeminiStream(chunksOf([frame]), 'gemini/gemini-4-carbon'))
    expect(events.at(-1)?.type).toBe('response.failed')
    expect(
      isRetryableStreamFailure(
        { status: 0, kind: 'streamError', code: 'SAFETY', message: 'safety refusal' },
        RETRY_TABLES.gemini,
      ),
    ).toBe(false)
  })

  it('flushes final SSE block at EOF without trailing blank line and keeps base64url thoughtSignature verbatim', async () => {
    const sig = 'abc-_0123456789XYZ-_sig=='
    const trailingNoBlank = `data: ${JSON.stringify({
      responseId: 'resp-eof',
      candidates: [
        {
          content: { role: 'model', parts: [{ text: 'ok', thoughtSignature: sig }] },
          finishReason: 'STOP',
        },
      ],
    })}`
    const events = await drain(
      decodeGeminiStream(chunksOf([trailingNoBlank]), 'gemini/gemini-4-carbon'),
    )
    const terminal = events.at(-1)
    expect(terminal?.type).toBe('response.completed')
    if (terminal?.type !== 'response.completed') throw new Error('expected completed')
    const msg = terminal.response.output.find((item) => item.type === 'message')
    expect(msg).toMatchObject({
      type: 'message',
      content: [{ type: 'output_text', text: 'ok', thoughtSignature: sig }],
    })
  })
})

describe('RLF-CODECFIX: HTTP 413 overflow and Codex sampling hooks', () => {
  it.each([
    ['anthropic', { status: 413, code: 'request_too_large', message: 'too large' }],
    ['gemini', { status: 413, message: 'Payload Too Large' }],
    ['ollama', { status: 413, message: 'Request Entity Too Large' }],
  ] as const)(
    'classifies %s documented HTTP 413 shape as overflow and leaves bare 413 unclassified',
    (format, error) => {
      expect(classifyContextOverflow({ format, error })).toBe('error')
      expect(
        classifyContextOverflow({
          format,
          error: { status: 413, message: 'rejected' },
        }),
      ).toBeUndefined()
    },
  )

  it.each(['PreModelRequest', 'PostModelRequest'])(
    'keeps Codex observe-only %s unmapped instead of writing an unknown native Muse Code event',
    (event) => {
      expect(
        convertCodexHook({
          event,
          matcher: undefined,
          raw: { type: 'command', command: 'echo observe', async: true },
        }),
      ).toEqual({ ok: false, reason: 'unmapped' })
    },
  )
})
