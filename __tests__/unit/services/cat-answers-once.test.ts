/**
 * One message owes at most one Cat answer.
 *
 * The Cat answered the same question twice in a row in a conversation with a
 * person (owner's phone, 2026-11-15). Two messages were queued (two tags, or
 * a tag and a follow-up); each answer was written from the whole window, so
 * both answered the newest question. An answer now records how far it read
 * (`answered_through`), and a queued message that an answer had already read
 * is done without writing anything.
 */

const llm = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('@/services/mentions/cat-think', () => ({ catThinks: llm.call }));
const written = vi.hoisted(() => ({ write: vi.fn() }));
vi.mock('@/features/messaging/server/write-message', () => ({ writeMessage: written.write }));

import { alreadyAnswered, replyToConversationMention } from '@/services/mentions/cat-reply';

interface Row {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
  metadata?: Record<string, unknown> | null;
}

/** A conversation of three: u1, u2 and the Cat. Queries are answered from `rows`. */
function admin(rows: Row[]) {
  const query = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let ascending = true;
    let max = Infinity;
    const run = () => {
      const found = rows.filter(r => filters.every(f => f(r)));
      found.sort((a, b) => a.created_at.localeCompare(b.created_at) * (ascending ? 1 : -1));
      return found.slice(0, max);
    };
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: (column: string, value: unknown) => {
        if (table === 'messages' && column !== 'conversation_id' && column !== 'is_deleted') {
          filters.push(r => (r as unknown as Record<string, unknown>)[column] === value);
        }
        return chain;
      },
      gt: (column: string, value: string) => {
        filters.push(r => (r as unknown as Record<string, string>)[column]! > value);
        return chain;
      },
      order: (_c: string, opts: { ascending: boolean }) => {
        ascending = opts.ascending;
        return chain;
      },
      limit: (n: number) => {
        max = n;
        return chain;
      },
      maybeSingle: () => Promise.resolve({ data: run()[0] ?? null, error: null }),
      upsert: () => Promise.resolve({ error: null }),
      then: (resolve: (v: unknown) => unknown) =>
        resolve(
          table === 'conversation_participants'
            ? { data: [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'cat-id' }], error: null }
            : { data: run(), error: null }
        ),
    };
    return chain;
  };
  return { from: query } as never;
}

beforeEach(() => {
  llm.call.mockReset().mockResolvedValue({ reply: 'Someone else is right.' });
  written.write.mockReset().mockResolvedValue('m-reply');
});

const asked: Row[] = [
  { id: 'q1', sender_id: 'u1', content: '@cat who is right?', created_at: '2026-11-14T06:24:00Z' },
  { id: 'q2', sender_id: 'u2', content: '@cat tell him', created_at: '2026-11-14T06:24:10Z' },
];

describe('one message, at most one Cat answer', () => {
  it('a second queued message that the first answer had read gets no second answer', async () => {
    const thread = [...asked];
    written.write.mockImplementation(async (_admin, input) => {
      thread.push({
        id: `a${thread.length}`,
        sender_id: input.senderId,
        content: input.content,
        created_at: '2026-11-14T06:25:00Z',
        metadata: input.metadata,
      });
      return 'm-reply';
    });

    const db = admin(thread);
    for (const sourceMessageId of ['q1', 'q2']) {
      await expect(
        replyToConversationMention(db, {
          conversationId: 'c1',
          requesterId: sourceMessageId === 'q1' ? 'u1' : 'u2',
          catId: 'cat-id',
          messageId: sourceMessageId,
        })
      ).resolves.toBe(true);
    }
    expect(written.write).toHaveBeenCalledTimes(1);
    expect(llm.call).toHaveBeenCalledTimes(1);
    expect(written.write.mock.calls[0]![1].metadata.answered_through).toBe('2026-11-14T06:24:10Z');
  });

  it('a message written after the answer had read the window is still answered', async () => {
    const thread: Row[] = [
      ...asked,
      {
        id: 'a1',
        sender_id: 'cat-id',
        content: 'Someone else is right.',
        created_at: '2026-11-14T06:25:00Z',
        // It had read up to q1 only; q2 arrived while it was thinking.
        metadata: { answered_through: '2026-11-14T06:24:00Z' },
      },
    ];
    await expect(
      alreadyAnswered(admin(thread), {
        conversationId: 'c1',
        catId: 'cat-id',
        sourceMessageId: 'q2',
      })
    ).resolves.toBe(false);
    await expect(
      alreadyAnswered(admin(thread), {
        conversationId: 'c1',
        catId: 'cat-id',
        sourceMessageId: 'q1',
      })
    ).resolves.toBe(true);
  });

  it('an answer from before the mark existed counts as having read what came before it', async () => {
    const thread: Row[] = [
      ...asked,
      { id: 'a1', sender_id: 'cat-id', content: 'Hi', created_at: '2026-11-14T06:25:00Z' },
    ];
    await expect(
      alreadyAnswered(admin(thread), {
        conversationId: 'c1',
        catId: 'cat-id',
        sourceMessageId: 'q2',
      })
    ).resolves.toBe(true);
  });

  it('a check that cannot run does not silence the Cat', async () => {
    const thread = [...asked];
    const db = admin(thread) as unknown as { from: (t: string) => unknown };
    const broken = {
      from: (table: string) => {
        if (table === 'messages') {
          const chain: Record<string, unknown> = {};
          for (const k of ['select', 'eq', 'gt', 'order', 'limit']) chain[k] = () => chain;
          chain.maybeSingle = () => Promise.reject(new Error('down'));
          chain.then = (resolve: (v: unknown) => unknown) => resolve({ data: thread, error: null });
          return chain;
        }
        return db.from(table);
      },
    };
    await expect(
      replyToConversationMention(broken as never, {
        conversationId: 'c1',
        requesterId: 'u1',
        catId: 'cat-id',
        messageId: 'q1',
      })
    ).resolves.toBe(true);
    expect(written.write).toHaveBeenCalledTimes(1);
  });

  it('nothing answered yet: the message is answered', async () => {
    await expect(
      alreadyAnswered(admin([...asked]), {
        conversationId: 'c1',
        catId: 'cat-id',
        sourceMessageId: 'q1',
      })
    ).resolves.toBe(false);
  });
});
