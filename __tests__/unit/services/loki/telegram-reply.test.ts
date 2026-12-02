/**
 * The Cat's answer to a message that came from Telegram goes back there.
 *
 * The mark is on the message that asked (metadata.telegram), so an answer
 * goes where its question was asked; a message typed in OrangeCat is answered
 * in OrangeCat only. A Telegram delivery that fails never fails the answer,
 * which is already written in Messages.
 */
import { createHmac } from 'crypto';

const llm = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/services/mentions/cat-think', () => ({
  catThinks: () => llm.call(),
}));
vi.mock('@/services/mentions/cat-acts', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/mentions/cat-acts')>()),
  catActs: async () => null,
}));
vi.mock('@/features/messaging/server/attachment-media', () => ({
  mediaForAgent: async () => ({ images: [], notes: new Map(), unheard: [], spoken: new Map() }),
  unheardWords: () => 'unheard',
  withMediaNote: (content: string | null) => content ?? '',
}));
const written = vi.hoisted(() => ({ write: vi.fn(async () => 'reply-id') }));
vi.mock('@/features/messaging/server/write-message', () => ({ writeMessage: written.write }));
const sent = vi.hoisted(() => ({ send: vi.fn(async () => true) }));
vi.mock('@/services/loki/telegram-reply', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/loki/telegram-reply')>()),
  sendCatReplyToTelegram: sent.send,
}));

import { replyToConversationMention } from '@/services/mentions/cat-reply';
import { telegramMarkOf } from '@/services/loki/telegram-reply';

const { sendCatReplyToTelegram: realSend } = await vi.importActual<
  typeof import('@/services/loki/telegram-reply')
>('@/services/loki/telegram-reply');

const ACTOR = '11111111-1111-4111-8111-111111111111';

/** A conversation of one person (u1) and the Cat, whose newest message is `last`. */
function admin(last: { content: string; metadata: Record<string, unknown> | null }) {
  return {
    from: (table: string) => {
      if (table === 'conversation_participants') {
        return {
          select: () => ({
            eq: () => ({
              eq: () =>
                Promise.resolve({
                  data: [{ user_id: 'u1' }, { user_id: 'cat-id' }],
                  error: null,
                }),
            }),
          }),
          upsert: () => Promise.resolve({ error: null }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: (_c: string, id: string) => ({
              maybeSingle: () =>
                Promise.resolve({ data: { username: id === 'cat-id' ? 'cat' : 'u' }, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({
                limit: () =>
                  Promise.resolve({
                    data: [
                      {
                        id: 'm1',
                        sender_id: 'u1',
                        created_at: '2026-11-24T10:00:00Z',
                        ...last,
                      },
                    ],
                    error: null,
                  }),
              }),
            }),
          }),
        }),
      };
    },
  } as never;
}

beforeEach(() => {
  llm.call.mockReset();
  written.write.mockClear();
  sent.send.mockReset();
  sent.send.mockResolvedValue(true);
});

describe('the Cat answers back to Telegram', () => {
  it('sends the answer to Telegram when the question came from there', async () => {
    llm.call.mockResolvedValue({ reply: 'Dentist at 9, then lunch with Ana.' });
    const ok = await replyToConversationMention(
      admin({
        content: 'what is on tomorrow?',
        metadata: { telegram: { actor_id: ACTOR, message_id: 7 } },
      }),
      { conversationId: 'conv-1', requesterId: 'u1', catId: 'cat-id', messageId: 'm1' }
    );
    expect(ok).toBe(true);
    expect(written.write).toHaveBeenCalledTimes(1);
    expect(sent.send).toHaveBeenCalledWith({
      mark: { actor_id: ACTOR, message_id: 7 },
      conversationId: 'conv-1',
      text: 'Dentist at 9, then lunch with Ana.',
    });
  });

  it('keeps an answer to a question typed in OrangeCat in OrangeCat', async () => {
    llm.call.mockResolvedValue({ reply: 'Sure.' });
    await replyToConversationMention(admin({ content: 'hi', metadata: null }), {
      conversationId: 'conv-1',
      requesterId: 'u1',
      catId: 'cat-id',
      messageId: 'm1',
    });
    expect(written.write).toHaveBeenCalledTimes(1);
    expect(sent.send).not.toHaveBeenCalled();
  });

  it('still answers when Telegram delivery fails', async () => {
    llm.call.mockResolvedValue({ reply: 'Done.' });
    sent.send.mockResolvedValue(false);
    const ok = await replyToConversationMention(
      admin({ content: 'x', metadata: { telegram: { actor_id: ACTOR, message_id: 1 } } }),
      { conversationId: 'c', requesterId: 'u1', catId: 'cat-id', messageId: 'm1' }
    );
    expect(ok).toBe(true);
    expect(written.write).toHaveBeenCalledTimes(1);
  });
});

describe('telegramMarkOf', () => {
  it('reads the mark only when it names an actor', () => {
    expect(telegramMarkOf({ telegram: { actor_id: ACTOR, message_id: 3 } })).toEqual({
      actor_id: ACTOR,
      message_id: 3,
    });
    expect(telegramMarkOf({ telegram: { message_id: 3 } })).toBeNull();
    expect(telegramMarkOf({ telegram: 'yes' })).toBeNull();
    expect(telegramMarkOf(null)).toBeNull();
  });
});

describe('sendCatReplyToTelegram', () => {
  it('posts the answer signed to Loki with the conversation link, and never throws', async () => {
    const secret = 'z'.repeat(40);
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const ok = await realSend(
      { mark: { actor_id: ACTOR, message_id: 1 }, conversationId: 'conv-9', text: 'Hello' },
      { secret, fetchImpl }
    );
    expect(ok).toBe(true);
    expect(calls[0]!.url).toMatch(/\/api\/orangecat\/telegram-reply$/);
    const body = String(calls[0]!.init.body);
    const parsed = JSON.parse(body);
    expect(parsed).toMatchObject({ actorId: ACTOR, text: 'Hello' });
    expect(parsed.conversationUrl).toMatch(/\/messages\/conv-9$/);
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['x-orangecat-signature']).toBe(
      'sha256=' + createHmac('sha256', secret).update(body).digest('hex')
    );

    const down = (async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;
    await expect(
      realSend(
        { mark: { actor_id: ACTOR, message_id: 1 }, conversationId: 'c', text: 'x' },
        { secret, fetchImpl: down }
      )
    ).resolves.toBe(false);
  });
});
