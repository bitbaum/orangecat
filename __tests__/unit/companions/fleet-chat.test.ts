/**
 * A fleet bot's chats on the device, and a turn to it. Nobody else keeps
 * these chats, so two things must hold: what somebody wrote while the bot had
 * one thread is not lost, and each turn carries the lines before it.
 */
import { ChatTurnError, type ChatTurn } from '@bitbaum/chatkit/react';
import {
  FLEET_CONTEXT,
  fleetChatsKey,
  fleetConversationStore,
  fleetTransport,
  lastFleetLine,
  oldFleetThreadKey,
} from '@/components/companions/talk/fleet-chat';
import { COMPANION_COPY } from '@/config/companions';

function device(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial));
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
}

const turn = (over: Partial<ChatTurn>): ChatTurn => ({
  conversationId: 'c1',
  chatId: 'c1',
  temporary: false,
  text: 'And at night?',
  attachments: [],
  history: [],
  signal: new AbortController().signal,
  update: () => {},
  stopKeepsPartial: () => {},
  ...over,
});

const answers = (body: unknown, status = 200) =>
  vi.fn(
    async (_url: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify(body), { status })
  );
const sent = (fetcher: ReturnType<typeof answers>) =>
  JSON.parse(String(fetcher.mock.calls[0][1]?.body)) as {
    messages: { role: string; content: string }[];
  };

describe("a fleet bot's chats on the device", () => {
  it('starts with none and keeps several side by side', async () => {
    const store = fleetConversationStore('diplodoctor', device());
    expect(await store.list()).toEqual([]);
    const a = await store.create({ title: 'Knee' });
    const b = await store.create({ title: 'Sleep' });
    await store.append(a.id, { id: 'm1', role: 'user', content: 'My knee hurts' });
    expect((await store.list()).map(c => c.title).sort()).toEqual(['Knee', 'Sleep']);
    expect((await store.get(a.id))?.messages.map(m => m.content)).toEqual(['My knee hurts']);
    await store.remove(b.id);
    expect((await store.list()).map(c => c.title)).toEqual(['Knee']);
  });

  it('keeps each bot apart', async () => {
    const storage = device();
    await fleetConversationStore('diplodoctor', storage).create({ title: 'Knee' });
    expect(await fleetConversationStore('aoz', storage).list()).toEqual([]);
    expect([...storage.kept.keys()].every(k => k.startsWith(fleetChatsKey('diplodoctor')))).toBe(
      true
    );
  });

  it('turns the single thread somebody already had into their first chat, once', async () => {
    const storage = device({
      [oldFleetThreadKey('diplodoctor')]: JSON.stringify([
        { id: 'u1', role: 'user', content: 'Is a fever of 39 dangerous?' },
        { id: 'a1', role: 'assistant', content: 'For an adult, usually not by itself.' },
        { id: 'a2', role: 'assistant', content: '', failed: true },
      ]),
    });
    const store = fleetConversationStore('diplodoctor', storage);
    const [chat] = await store.list();
    expect(chat.title).toBe('Is a fever of 39 dangerous?');
    expect((await store.get(chat.id))?.messages.map(m => [m.role, m.content])).toEqual([
      ['user', 'Is a fever of 39 dangerous?'],
      ['assistant', 'For an adult, usually not by itself.'],
    ]);
    expect(storage.getItem(oldFleetThreadKey('diplodoctor'))).toBeNull();
    // A second look, and a second store on the same device, add nothing.
    expect(await store.list()).toHaveLength(1);
    expect(await fleetConversationStore('diplodoctor', storage).list()).toHaveLength(1);
  });

  it('opens with nothing rather than failing on a thread it cannot read', async () => {
    const storage = device({ [oldFleetThreadKey('diplodoctor')]: '{not json' });
    expect(await fleetConversationStore('diplodoctor', storage).list()).toEqual([]);
  });

  it('works where the device keeps nothing', async () => {
    const store = fleetConversationStore('diplodoctor', null);
    const chat = await store.create({ title: 'Knee' });
    expect((await store.list())[0].id).toBe(chat.id);
  });

  it('says what was said last, for the row in the list', async () => {
    const store = fleetConversationStore('diplodoctor', device());
    expect(await lastFleetLine(store)).toBeNull();
    const chat = await store.create({ title: 'Knee' });
    await store.append(chat.id, { id: 'm1', role: 'user', content: 'My knee hurts' });
    await store.append(chat.id, { id: 'm2', role: 'assistant', content: 'Since when?' });
    expect(await lastFleetLine(store)).toBe('Since when?');
  });
});

describe('a turn to a fleet bot', () => {
  it('sends the message with the lines before it, and gives the answer with its replies', async () => {
    const fetcher = answers({ data: { text: 'Rest it.', replies: ['How long?'] } });
    const onAnswered = vi.fn();
    const result = await fleetTransport(
      'diplodoctor',
      { onAnswered },
      fetcher
    )(
      turn({
        history: [
          { id: '1', role: 'user', content: 'My knee hurts' },
          { id: '2', role: 'assistant', content: 'Since when?' },
        ],
      })
    );
    expect(String(fetcher.mock.calls[0][0])).toContain('/fleet/diplodoctor/ask');
    expect(sent(fetcher).messages).toEqual([
      { role: 'user', content: 'My knee hurts' },
      { role: 'assistant', content: 'Since when?' },
      { role: 'user', content: 'And at night?' },
    ]);
    expect(result).toEqual({ content: 'Rest it.', replies: ['How long?'] });
    expect(onAnswered).toHaveBeenCalledWith('Rest it.');
  });

  it('sends no more lines than the contract takes, the newest ones', async () => {
    const fetcher = answers({ data: { text: 'ok' } });
    const history = Array.from({ length: 40 }, (_, i) => ({
      id: String(i),
      role: i % 2 ? ('assistant' as const) : ('user' as const),
      content: `line ${i}`,
    }));
    await fleetTransport('diplodoctor', {}, fetcher)(turn({ history }));
    const { messages } = sent(fetcher);
    expect(messages).toHaveLength(FLEET_CONTEXT);
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'And at night?' });
    expect(messages[0].content).toBe('line 21');
  });

  it("shows the product's own reason when it gives one, else ours, and never a raw error", async () => {
    const said = fleetTransport(
      'diplodoctor',
      {},
      answers({ error: { message: 'x', details: { message: 'Diplodoctor is resting.' } } }, 502)
    )(turn({}));
    await expect(said).rejects.toBeInstanceOf(ChatTurnError);
    await expect(said).rejects.toThrow('Diplodoctor is resting.');
    await expect(fleetTransport('diplodoctor', {}, answers({}, 500))(turn({}))).rejects.toThrow(
      COMPANION_COPY.room.sendFailed
    );
    // 200 with no answer in it is a failure too.
    await expect(
      fleetTransport('diplodoctor', {}, answers({ success: true }))(turn({}))
    ).rejects.toThrow(COMPANION_COPY.room.sendFailed);
  });

  it('stops with the person: the request carries the turn\u2019s signal', async () => {
    const fetcher = answers({ data: { text: 'ok' } });
    const stop = new AbortController();
    await fleetTransport('diplodoctor', {}, fetcher)(turn({ signal: stop.signal }));
    expect(fetcher.mock.calls[0][1]?.signal).toBe(stop.signal);
  });
});
