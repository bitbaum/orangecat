/**
 * Opening a live call: only with the person's own bot, only on their own
 * key, with the bot's instructions and memory, and with the key in nothing
 * that leaves the server.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';

const SECRET = 'xai-the-persons-own-key';
const world = vi.hoisted(() => ({
  assistant: null as null | { id: string; title: string; system_prompt: string; user_id: string },
  keys: [] as { provider: string; key: string; lokiActorId?: string }[],
  memories: [] as { id: string; content: string; created_at: string }[],
  settings: null as null | { rules: string; timeZone: string | null },
  logged: [] as unknown[],
}));

vi.mock('@/services/ai/sendMessage-internals', () => ({
  fetchAssistant: vi.fn(async () =>
    world.assistant ? { assistant: world.assistant } : { error: { code: 'NOT_FOUND' } }
  ),
}));
vi.mock('@/services/ai/api-key-service', () => ({
  createApiKeyService: () => ({ listDecryptedKeysOrdered: async () => world.keys }),
}));
vi.mock('@/services/companions/memory', () => ({
  listCompanionMemories: vi.fn(async () => world.memories),
}));
vi.mock('@/services/companions/rules', () => ({
  getBotSettings: vi.fn(async () => world.settings),
  rulesSection: (s: { rules: string; timeZone: string }) => `RULES ${s.rules} ZONE ${s.timeZone}`,
}));
vi.mock('@/services/planner/zone', () => ({ handZone: vi.fn(async () => 'Europe/Zurich') }));
vi.mock('@/utils/logger', () => ({
  logger: {
    warn: (...args: unknown[]) => world.logged.push(args),
    error: (...args: unknown[]) => world.logged.push(args),
    info: () => undefined,
  },
}));

import { LIVE_VOICE_MANNER } from '@bitbaum/chatkit';
import { openLiveCall } from '@/services/voice/live-call';

const supabase = {} as SupabaseClient;
const ME = 'user-1';
const BOT = 'bot-1';

/** A provider: its list of models and its answer to the token request. */
function provider(options: { models?: unknown; tokenStatus?: number; down?: boolean } = {}) {
  const asked: { url: string; auth: string | null; body: unknown }[] = [];
  const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    asked.push({
      url: String(url),
      auth: headers.get('Authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    if (String(url).endsWith('/models')) {
      return new Response(
        JSON.stringify(
          options.models ?? {
            data: [{ id: 'grok-4' }, { id: 'grok-voice-3.0' }, { id: 'grok-voice-2.0' }],
          }
        )
      );
    }
    if (options.down) {
      throw new Error(`socket hang up for ${SECRET}`);
    }
    return new Response(JSON.stringify({ value: 'tok_1', expires_at: 1900000000 }), {
      status: options.tokenStatus ?? 200,
    });
  }) as unknown as typeof fetch;
  return { asked, fetcher };
}

beforeEach(() => {
  world.assistant = {
    id: BOT,
    title: 'Ada',
    system_prompt: 'You are Ada, a planner.',
    user_id: ME,
  };
  world.keys = [{ provider: 'xai', key: SECRET }];
  world.memories = [];
  world.settings = null;
  world.logged = [];
});

describe('a live call with your own bot', () => {
  it('is a ticket for the provider of your own key, with the newest speech model it lists', async () => {
    const { asked, fetcher } = provider();
    const call = await openLiveCall(supabase, ME, BOT, { fetcher, language: 'de-CH' });
    if (!('ticket' in call)) {
      throw new Error(`refused: ${call.refused}`);
    }
    expect(asked.map(a => a.url)).toEqual([
      'https://api.x.ai/v1/models',
      'https://api.x.ai/v1/realtime/client_secrets',
    ]);
    expect(asked.every(a => a.auth === `Bearer ${SECRET}`)).toBe(true);
    expect(call.ticket.url).toBe('wss://api.x.ai/v1/realtime?model=grok-voice-3.0');
    expect(call.ticket.protocols).toEqual(['xai-client-secret.tok_1']);
    expect(call.offer).toMatchObject({ available: true, providerName: 'xAI', centsPerMinute: 8 });
    // The key is in nothing that goes to the browser.
    expect(JSON.stringify(call)).not.toContain(SECRET);
  });

  it("speaks as the bot: its instructions, what it remembers, the owner's rules, and how to speak", async () => {
    world.memories = Array.from({ length: 25 }, (_, i) => ({
      id: `m${i}`,
      content: `fact ${i}`,
      created_at: '2026-12-28',
    }));
    world.settings = { rules: 'never book flights', timeZone: null };
    const { fetcher } = provider();
    const call = await openLiveCall(supabase, ME, BOT, { fetcher });
    if (!('ticket' in call)) {
      throw new Error('refused');
    }
    const said = String(call.ticket.session.instructions);
    expect(said.startsWith('You are Ada, a planner.')).toBe(true);
    expect(said).toContain('fact 0');
    expect(said).toContain('fact 19');
    // Only the newest go with a call.
    expect(said).not.toContain('fact 20');
    expect(said).toContain('RULES never book flights ZONE Europe/Zurich');
    expect(said.endsWith(LIVE_VOICE_MANNER)).toBe(true);
  });

  it("still opens when the provider's list cannot be read: the default model is asked", async () => {
    const { fetcher } = provider({ models: { nothing: true } });
    const call = await openLiveCall(supabase, ME, BOT, { fetcher });
    expect('ticket' in call && call.ticket.url).toBe(
      'wss://api.x.ai/v1/realtime?model=grok-voice-latest'
    );
  });

  it('a bot with no instructions still knows its name', async () => {
    world.assistant = { id: BOT, title: 'Ada', system_prompt: '', user_id: ME };
    const { fetcher } = provider();
    const call = await openLiveCall(supabase, ME, BOT, { fetcher });
    expect('ticket' in call && String(call.ticket.session.instructions)).toMatch(/^You are Ada\./);
  });
});

describe('no call', () => {
  it('for a bot that is not there', async () => {
    world.assistant = null;
    const { asked, fetcher } = provider();
    expect(await openLiveCall(supabase, ME, BOT, { fetcher })).toMatchObject({
      refused: 'not-found',
    });
    expect(asked).toEqual([]);
  });

  it("for somebody else's bot, and no provider is asked", async () => {
    world.assistant = { id: BOT, title: 'Ada', system_prompt: 'x', user_id: 'someone-else' };
    const { asked, fetcher } = provider();
    expect(await openLiveCall(supabase, ME, BOT, { fetcher })).toMatchObject({
      refused: 'not-yours',
    });
    expect(asked).toEqual([]);
  });

  it('without a key of your own that can hold one: nothing is asked, nothing is spent', async () => {
    world.keys = [
      { provider: 'groq', key: 'gsk_1' },
      { provider: 'openrouter', key: 'sk-or-1' },
    ];
    const { asked, fetcher } = provider();
    const call = await openLiveCall(supabase, ME, BOT, { fetcher });
    expect(call).toMatchObject({ refused: 'no-key', offer: { available: false } });
    expect(asked).toEqual([]);
  });

  it.each([
    [401, 'key'],
    [403, 'key'],
    [402, 'funds'],
    [429, 'funds'],
    [500, 'failed'],
  ] as const)('when the provider answers %i: %s', async (tokenStatus, refused) => {
    const { fetcher } = provider({ tokenStatus });
    const call = await openLiveCall(supabase, ME, BOT, { fetcher });
    expect(call).toMatchObject({ refused, offer: { providerName: 'xAI' } });
    expect(JSON.stringify(world.logged)).not.toContain(SECRET);
  });

  it('when the provider cannot be reached, and the key is in no log line', async () => {
    const { fetcher } = provider({ down: true });
    expect(await openLiveCall(supabase, ME, BOT, { fetcher })).toMatchObject({ refused: 'failed' });
    expect(world.logged.length).toBe(1);
    expect(JSON.stringify(world.logged)).not.toContain(SECRET);
  });
});
