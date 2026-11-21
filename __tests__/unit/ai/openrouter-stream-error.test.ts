import { afterEach, describe, expect, it, vi } from 'vitest';
import { OpenRouterService } from '@/services/ai/openrouter';

/** A 200 whose stream carries these SSE data lines. */
function streamOf(lines: string[]) {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new TextEncoder().encode(lines.map(l => `data: ${l}\n\n`).join('')));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

async function drain(svc: OpenRouterService) {
  const out: string[] = [];
  for await (const chunk of svc.streamChatCompletion({
    model: 'openai/gpt-oss-20b:free',
    messages: [{ role: 'user', content: 'hi' }],
  })) {
    out.push(chunk.content);
  }
  return out.join('');
}

afterEach(() => vi.unstubAllGlobals());

describe('OpenRouter refusing inside the stream (live, 2026-11-15)', () => {
  it('is an error with its code, not an empty answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        streamOf([
          JSON.stringify({
            error: { code: 429, message: 'Rate limit exceeded: free-models-per-min' },
          }),
        ])
      )
    );
    await expect(drain(new OpenRouterService('k'))).rejects.toMatchObject({
      name: 'OpenRouterAPIError',
      statusCode: 429,
      type: 'rate_limit',
    });
  });

  it('still streams an ordinary answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        streamOf([
          JSON.stringify({ choices: [{ delta: { content: '391' } }] }),
          'not json',
          '[DONE]',
        ])
      )
    );
    expect(await drain(new OpenRouterService('k'))).toBe('391');
  });
});
