/**
 * A bot's chat on the shared chat frame: where its conversations live and how
 * a turn is sent (components/companions/talk/bot-chat.ts). The frame is the
 * Cat's too, so these two adapters are all that is the bots' own.
 */
import { describe, expect, it, vi } from 'vitest';
import type { ChatTurn } from '@bitbaum/chatkit/react';
import {
  botConversationStore,
  botTransport,
  botTurnFailure,
  shownBotTurns,
} from '@/components/companions/talk/bot-chat';
import { COMPANION_COPY } from '@/config/companions';

const BOT = '9ab72dc0-9ad8-4f1e-a496-cfa4ccbfafea';
const CONV = '11111111-2222-3333-4444-555555555555';

const answer = (data: unknown, status = 200) =>
  new Response(JSON.stringify(status < 400 ? { success: true, data } : data), { status });

/** A fetch that answers by path and method, and remembers what it was asked. */
function fakeFetch(routes: Record<string, (init?: RequestInit) => Response>) {
  const calls: { key: string; body: unknown }[] = [];
  const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(url)}`;
    calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const route = routes[key];
    if (!route) {
      throw new Error(`unexpected ${key}`);
    }
    return route(init);
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

const base = `/api/ai-assistants/${BOT}/conversations`;
const turn = (over: Partial<ChatTurn> = {}): ChatTurn =>
  ({
    conversationId: CONV,
    chatId: CONV,
    temporary: false,
    text: ' hello ',
    attachments: [],
    history: [],
    signal: new AbortController().signal,
    update: () => {},
    stopKeepsPartial: () => {},
    ...over,
  }) as ChatTurn;

describe("where a bot's conversations live", () => {
  it('lists them newest first as the server gives them, untitled ones without a name', async () => {
    const { fetcher } = fakeFetch({
      [`GET ${base}`]: () =>
        answer([
          { id: 'b', title: null, last_message_at: '2026-12-26T10:00:00Z', created_at: 'x' },
          { id: 'a', title: 'Taxes', last_message_at: null, created_at: '2026-12-25T10:00:00Z' },
        ]),
    });
    expect(await botConversationStore(BOT, {}, fetcher).list()).toEqual([
      { id: 'b', title: '', updatedAt: '2026-12-26T10:00:00Z' },
      { id: 'a', title: 'Taxes', updatedAt: '2026-12-25T10:00:00Z' },
    ]);
  });

  it('opens one with its turns, and says what the bot still waits for', async () => {
    const waiting = { id: 'w1', actionId: 'use_connection' };
    const onWaiting = vi.fn();
    const { fetcher } = fakeFetch({
      [`GET ${base}/${CONV}`]: () =>
        answer({
          title: 'Taxes',
          waiting,
          messages: [
            { id: '0', role: 'system', content: 'for the model', created_at: 't0' },
            { id: '1', role: 'user', content: 'hello', created_at: 't1' },
            { id: '2', role: 'assistant', content: 'Hi.', created_at: 't2' },
          ],
        }),
    });
    const got = await botConversationStore(BOT, { onWaiting }, fetcher).get(CONV);
    expect(got?.title).toBe('Taxes');
    expect(got?.updatedAt).toBe('t2');
    expect(got?.messages.map(m => [m.id, m.role, m.content])).toEqual([
      ['1', 'user', 'hello'],
      ['2', 'assistant', 'Hi.'],
    ]);
    expect(onWaiting).toHaveBeenCalledWith(CONV, waiting);
  });

  it('answers null for a chat that is gone, so the frame drops its row', async () => {
    const { fetcher } = fakeFetch({ [`GET ${base}/${CONV}`]: () => answer({}, 404) });
    expect(await botConversationStore(BOT, {}, fetcher).get(CONV)).toBeNull();
  });

  it('names a new chat by what was asked first, and writes no turn itself', async () => {
    const { fetcher, calls } = fakeFetch({
      [`POST ${base}`]: () => answer({ id: CONV, title: null, created_at: 't' }),
      [`PUT ${base}/${CONV}`]: () => answer({}),
    });
    const store = botConversationStore(BOT, {}, fetcher);
    expect(await store.create({ title: 'Taxes for 2026' })).toEqual({
      id: CONV,
      title: 'Taxes for 2026',
      updatedAt: 't',
    });
    expect(calls[1]).toEqual({ key: `PUT ${base}/${CONV}`, body: { title: 'Taxes for 2026' } });
    await store.append(CONV, { id: 'x', role: 'user', content: 'hello' });
    expect(calls).toHaveLength(2);
  });

  it('renames and deletes; deleting what is already gone is fine', async () => {
    const { fetcher, calls } = fakeFetch({
      [`PUT ${base}/${CONV}`]: () => answer({}),
      [`DELETE ${base}/${CONV}`]: () => answer({}, 404),
    });
    const store = botConversationStore(BOT, {}, fetcher);
    await store.rename(CONV, 'New name');
    await store.remove(CONV);
    expect(calls.map(c => c.key)).toEqual([`PUT ${base}/${CONV}`, `DELETE ${base}/${CONV}`]);
  });
});

describe('one turn with a bot', () => {
  const sent = (extra: object = {}) => ({
    userMessage: { id: 'u1', role: 'user', content: 'hello', created_at: 't1' },
    assistantMessage: { id: 'a1', role: 'assistant', content: 'Hi there.', created_at: 't2' },
    ...extra,
  });

  it('sends the words and the model picked on this device, and returns the answer', async () => {
    const onAnswered = vi.fn();
    const onWaiting = vi.fn();
    const { fetcher, calls } = fakeFetch({
      [`POST ${base}/${CONV}/messages`]: () => answer(sent()),
    });
    const hooks = { onAnswered, onWaiting, model: () => 'groq/some-model' };
    expect(await botTransport(BOT, hooks, fetcher)(turn())).toEqual({ content: 'Hi there.' });
    expect(calls[0]?.body).toEqual({ content: 'hello', model: 'groq/some-model' });
    expect(onAnswered).toHaveBeenCalledTimes(1);
    expect(onWaiting).toHaveBeenCalledWith(CONV, null);
  });

  it('hands on what the bot asks for a yes', async () => {
    const pendingAction = { id: 'w1', actionId: 'use_connection' };
    const onWaiting = vi.fn();
    const { fetcher } = fakeFetch({
      [`POST ${base}/${CONV}/messages`]: () => answer(sent({ pendingAction })),
    });
    await botTransport(BOT, { onWaiting }, fetcher)(turn());
    expect(onWaiting).toHaveBeenCalledWith(CONV, pendingAction);
  });

  it('shows every line of a turn the bot worked through in steps, in order', async () => {
    const { fetcher } = fakeFetch({
      [`POST ${base}/${CONV}/messages`]: () => answer(sent({ steps: 2 })),
      [`GET ${base}/${CONV}`]: () =>
        answer({
          messages: [
            { id: 'old', role: 'assistant', content: 'Earlier.', created_at: 't0' },
            { id: 'u1', role: 'user', content: 'hello', created_at: 't1' },
            { id: 's1', role: 'assistant', content: 'I looked it up.', created_at: 't2' },
            { id: 'a1', role: 'assistant', content: 'Hi there.', created_at: 't3' },
          ],
        }),
    });
    expect(await botTransport(BOT, {}, fetcher)(turn())).toEqual({
      content: 'I looked it up.\n\nHi there.',
    });
  });

  it('keeps the last line when the steps cannot be read', async () => {
    const { fetcher } = fakeFetch({
      [`POST ${base}/${CONV}/messages`]: () => answer(sent({ steps: 2 })),
      [`GET ${base}/${CONV}`]: () => answer({}, 500),
    });
    expect(await botTransport(BOT, {}, fetcher)(turn())).toEqual({ content: 'Hi there.' });
  });

  it('refuses a chat that keeps nothing: a bot has none', async () => {
    const { fetcher } = fakeFetch({});
    await expect(
      botTransport(BOT, {}, fetcher)(turn({ conversationId: null }))
    ).rejects.toMatchObject({ kind: 'failed' });
  });
});

describe('why a turn got no answer', () => {
  it('not enough credits: the two amounts and the way to top up, no Retry', () => {
    const e = botTurnFailure(
      402,
      { error: { details: { currentBalance: 1, requiredAmount: 5 } } },
      n => `${n} sats`
    );
    expect(e.message).toBe(
      `${COMPANION_COPY.room.notEnoughCredits} You need 5 sats and have 1 sats.`
    );
    expect(e.retry).toBe(false);
    expect(e.action?.label).toBe(COMPANION_COPY.room.topUp);
  });
  it("the day's free messages are spent: the server's sentence and the person's own key", () => {
    const e = botTurnFailure(429, { error: { message: 'Ten free messages a day.' } });
    expect(e.message).toBe('Ten free messages a day.');
    expect(e.retry).toBe(false);
    expect(e.action?.label).toBe(COMPANION_COPY.room.liftLimit);
  });
  it("anything else: try again, and never the server's raw words", () => {
    const e = botTurnFailure(500, { error: { message: 'PGRST116 relation missing' } });
    expect(e.message).toBe(COMPANION_COPY.room.sendFailed);
  });
});

describe('a stored line as the thread shows it', () => {
  it('leaves out lines for the model and keeps the order', () => {
    expect(
      shownBotTurns([
        { id: '1', role: 'system', content: 'x', created_at: 't' },
        { id: '2', role: 'user', content: 'hello', created_at: 't' },
        { id: '3', role: 'assistant', content: 'Hi.', created_at: 't' },
      ]).map(m => m.id)
    ).toEqual(['2', '3']);
  });
});
