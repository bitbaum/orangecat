/**
 * Reading a conversation from outside: only the person's own, oldest first,
 * in the words the pages show, and nothing is made by looking.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({
  bot: { id: 'b1', title: 'Scout' } as { id: string; title: string } | null,
  thread: { id: 'thread-1' } as { id: string } | null,
  lines: [] as Array<{ role: string; content: string; created_at: string }>,
  wrote: 0,
  asked: [] as Array<[string, unknown]>,
}));

function table() {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'order']) {
    q[m] = (...a: unknown[]) => {
      held.asked.push([m, a]);
      return q;
    };
  }
  q.limit = () => q;
  q.insert = () => {
    held.wrote += 1;
    return q;
  };
  q.maybeSingle = async () => ({ data: held.thread, error: null });
  q.then = (done: (v: unknown) => unknown) =>
    done({ data: [...held.lines].reverse(), error: null });
  return q;
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => table() }) }));
vi.mock('@/services/planner/hand-over', () => ({
  DELEGATE_REFUSALS: { bot_not_found: 'That is not one of the person’s bots.' },
  ownBot: async () => held.bot,
}));
vi.mock('@/services/cat/conversation-history', () => ({
  resolveOwnedConversationId: async () => held.thread?.id ?? null,
  getMessagesForDisplay: async () => held.lines,
}));
vi.mock('@/services/mcp/planner/shapes', async original => ({
  ...(await original<typeof import('@/services/mcp/planner/shapes')>()),
  clockOf: async () => 'Europe/Zurich',
}));

import { conversationTool } from '@/services/mcp/planner/conversation';

const ctx = {
  caller: { userId: 'u1', actorId: 'a1', scopes: ['bots.read'] },
  request: new Request('https://orangecat.ch/api/mcp', { method: 'POST' }),
} as unknown as Parameters<typeof conversationTool.run>[1];

beforeEach(() => {
  Object.assign(held, { bot: { id: 'b1', title: 'Scout' }, thread: { id: 'thread-1' }, wrote: 0 });
  held.asked = [];
  held.lines = [
    { role: 'user', content: 'Find three venues', created_at: '2026-12-24T07:00:00Z' },
    { role: 'assistant', content: 'Three are free.', created_at: '2026-12-24T07:01:00Z' },
  ];
});

describe('orangecat_conversation', () => {
  it('reads a bot’s thread oldest first, and says who spoke', async () => {
    const res = await conversationTool.run({ bot_id: 'b1' }, ctx);
    expect(res.structuredContent).toMatchObject({
      conversation_id: 'thread-1',
      turns: [
        { from: 'me', text: 'Find three venues', at: '2026-12-24T08:00:00+01:00' },
        { from: 'bot', text: 'Three are free.' },
      ],
    });
    expect(String(res.structuredContent?.url)).toContain('/catbot?with=b1');
    expect(held.asked).toContainEqual(['eq', ['user_id', 'u1']]);
  });

  it('reads the Cat’s as cat', async () => {
    const res = await conversationTool.run({}, ctx);
    const turns = res.structuredContent?.turns as Array<{ from: string }>;
    expect(turns.map(t => t.from)).toEqual(['me', 'cat']);
  });

  it('answers with nothing, and makes nothing, where nothing was said yet', async () => {
    held.thread = null;
    const res = await conversationTool.run({ bot_id: 'b1' }, ctx);
    expect(res.structuredContent).toMatchObject({ conversation_id: null, turns: [] });
    expect(held.wrote).toBe(0);
  });

  it('refuses a bot that is not the person’s, and a conversation that is not open', async () => {
    held.bot = null;
    expect((await conversationTool.run({ bot_id: 'b9' }, ctx)).isError).toBe(true);
    held.bot = { id: 'b1', title: 'Scout' };
    held.thread = null;
    const res = await conversationTool.run(
      { bot_id: 'b1', conversation_id: '7b1e2f6c-3d4a-4c8e-9f10-5a6b7c8d9e01' },
      ctx
    );
    expect(res.isError).toBe(true);
  });

  it('is a tool that only reads', () => {
    expect(conversationTool.readOnly).toBe(true);
    expect(conversationTool.scope).toBe('bots.read');
  });
});
