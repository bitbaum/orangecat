/**
 * A live call from the browser's side: how a ticket is asked for, the
 * sentence for each way there is none, the line that says what a call costs,
 * and how a spoken line is kept.
 */
import { describe, expect, it, vi } from 'vitest';
import { LiveVoiceUnavailable } from '@bitbaum/chatkit/react';
import { botConversationStore } from '@/components/companions/talk/bot-chat';
import {
  liveCallConnect,
  liveCallNote,
  liveCallRefusal,
  readLiveCallOffer,
} from '@/components/companions/talk/live-call';
import { API_ROUTES } from '@/config/api-routes';
import { COMPANION_COPY } from '@/config/companions';

const BOT = 'c0ffee00-0000-4000-8000-000000000001';
const CONV = 'c0ffee00-0000-4000-8000-000000000002';
const copy = COMPANION_COPY.talk.live;
const ticket = {
  provider: 'xai',
  url: 'wss://api.x.ai/v1/realtime?model=grok-voice-latest',
  protocols: ['xai-client-secret.tok'],
  session: {},
};

function server(status: number, body: unknown) {
  const asked: { url: string; method: string; body: unknown }[] = [];
  const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    asked.push({
      url: String(url),
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { asked, fetcher };
}
const never = new AbortController().signal;

describe('asking for a call', () => {
  it("posts to the bot's own route and hands back the ticket", async () => {
    const { asked, fetcher } = server(200, { success: true, data: { ticket } });
    expect(await liveCallConnect(BOT, fetcher)(never)).toEqual(ticket);
    expect(asked[0]).toMatchObject({
      url: API_ROUTES.AI_ASSISTANTS.LIVE_CALL(BOT),
      method: 'POST',
    });
  });

  it.each([
    ['no-key', undefined, copy.noKey],
    ['key', 'xAI', copy.keyRefused('xAI')],
    ['funds', 'OpenAI', copy.noFunds('OpenAI')],
    ['not-yours', undefined, copy.notYours],
    ['failed', 'xAI', copy.failed],
    [undefined, undefined, copy.failed],
  ])('says why there is none (%s)', async (reason, provider, words) => {
    const { fetcher } = server(409, {
      success: false,
      error: { code: 'LIVE_CALL_REFUSED', details: { reason, provider } },
    });
    const error = await liveCallConnect(BOT, fetcher)(never).catch(e => e);
    expect(error).toBeInstanceOf(LiveVoiceUnavailable);
    expect((error as Error).message).toBe(words);
  });

  it('a server that cannot be reached is a plain sentence, never an error code', async () => {
    const down = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const error = await liveCallConnect(BOT, down)(never).catch(e => e);
    expect(error).toBeInstanceOf(LiveVoiceUnavailable);
    expect((error as Error).message).toBe(copy.failed);
  });

  it('a key the provider refused without a name still reads as a sentence', () => {
    expect(liveCallRefusal('key', undefined)).toBe(copy.keyRefused(copy.theProvider));
  });
});

describe('what a call costs, in words', () => {
  it('a price a minute where the provider has one, by use where it has none', () => {
    expect(
      liveCallNote({ available: true, provider: 'xai', providerName: 'xAI', centsPerMinute: 8 })
    ).toBe(copy.notePerMinute('xAI', 8));
    expect(
      liveCallNote({
        available: true,
        provider: 'openai',
        providerName: 'OpenAI',
        centsPerMinute: null,
      })
    ).toBe(copy.noteByUse('OpenAI'));
    // The words say who bills, so nobody thinks it is free or billed here.
    expect(copy.notePerMinute('xAI', 8)).toMatch(/your own xAI key/);
    expect(copy.notePerMinute('xAI', 8)).toMatch(/8 cents a minute/);
  });

  it('the offer is read once from its own route, and a failure is no offer', async () => {
    const offer = { available: true, provider: 'xai', providerName: 'xAI', centsPerMinute: 8 };
    const { asked, fetcher } = server(200, { success: true, data: offer });
    expect(await readLiveCallOffer(fetcher)).toEqual(offer);
    expect(asked[0].url).toBe(API_ROUTES.VOICE.LIVE);
    expect(await readLiveCallOffer(server(500, {}).fetcher)).toBeNull();
    const down = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await readLiveCallOffer(down)).toBeNull();
  });
});

describe('keeping what was said', () => {
  it('a spoken line is handed to the server, with who said it', async () => {
    const { asked, fetcher } = server(200, { success: true, data: { id: 'm1' } });
    const store = botConversationStore(BOT, {}, fetcher);
    await store.append(CONV, { id: 'x', role: 'assistant', content: 'At five.', spoken: true });
    expect(asked).toEqual([
      {
        url: API_ROUTES.AI_ASSISTANTS.SPOKEN(BOT, CONV),
        method: 'POST',
        body: { role: 'assistant', content: 'At five.' },
      },
    ]);
  });

  it('a typed turn is not: its own route stored it already', async () => {
    const { asked, fetcher } = server(200, {});
    const store = botConversationStore(BOT, {}, fetcher);
    await store.append(CONV, { id: 'x', role: 'user', content: 'typed' });
    expect(asked).toEqual([]);
  });

  it('a line the server did not keep is a failure the chat can show', async () => {
    const store = botConversationStore(BOT, {}, server(500, {}).fetcher);
    await expect(
      store.append(CONV, { id: 'x', role: 'user', content: 'lost', spoken: true })
    ).rejects.toThrow();
  });
});
