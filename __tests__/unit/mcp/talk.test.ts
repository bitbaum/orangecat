/**
 * Talking to the Cat or a bot from a program outside: it lands in the
 * conversation the person has on the pages, only the person's own bots answer,
 * and what was asked a yes for in this turn comes back with the answer.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({
  bot: { id: 'b1', title: 'Scout' } as { id: string; title: string } | null,
  person: true,
  sent: [] as unknown[][],
  cat: [] as unknown[],
  waiting: [] as unknown[],
  ended: 0,
}));

vi.mock('next/server', async original => ({
  ...(await original<typeof import('next/server')>()),
  after: (work: () => unknown) => void work(),
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { id } } }) } },
  }),
}));
vi.mock('@/services/planner/hand-over', () => ({
  DELEGATE_REFUSALS: { bot_not_found: 'That is not one of the person’s bots.' },
  ownBot: async () => held.bot,
}));
vi.mock('@/services/companions/thread', () => ({
  ensureThread: async (_db: unknown, row: { conversation_id: string | null }) =>
    row.conversation_id ?? 'thread-1',
}));
vi.mock('@/services/ai/sendMessage', () => ({
  sendAiMessage: async (...args: unknown[]) => {
    held.sent.push(args);
    return { assistantMessage: { content: 'Three venues are free.' } };
  },
}));
vi.mock('@/services/auth/clientAsPerson', () => ({
  clientAsPerson: async () =>
    held.person ? { client: { as: 'person' }, end: async () => void held.ended++ } : null,
}));
vi.mock('@/services/cat/conversation-history', () => ({
  resolveOwnedConversationId: async (_db: unknown, _user: string, id?: string) => id ?? null,
  getOrCreateDefaultConversation: async () => 'cat-default',
}));
vi.mock('@/services/cat/chat-orchestrator', () => ({
  orchestrateCatChat: async (request: unknown, body: unknown) => {
    held.cat.push({ request, body });
    return Response.json({ success: true, data: { message: 'It is on your list.' } });
  },
}));
vi.mock('@/services/planner/waiting', () => ({ readWaiting: async () => held.waiting }));
vi.mock('@/services/mcp/planner/shapes', async original => ({
  ...(await original<typeof import('@/services/mcp/planner/shapes')>()),
  clockOf: async () => 'Europe/Zurich',
}));

import { talkTool } from '@/services/mcp/planner/talk';

const ctx = {
  caller: { userId: 'u1', actorId: 'a1', scopes: ['bots.run'] },
  request: new Request('https://orangecat.ch/api/mcp', { method: 'POST' }),
} as unknown as Parameters<typeof talkTool.run>[1];

const card = (id: string, bot: { id: string; title: string } | null, askedAt: string) => ({
  id,
  sentence: 'Send the letter',
  until: '2099-01-01T00:00:00Z',
  bot,
  todo: null,
  alsoAllows: false,
  askedAt,
  yesDoes: 'Sends one email.',
  reachesOthers: true,
});

beforeEach(() => {
  Object.assign(held, { bot: { id: 'b1', title: 'Scout' }, person: true, ended: 0 });
  held.sent = [];
  held.cat = [];
  held.waiting = [];
});

describe('orangecat_talk', () => {
  it('asks the bot in its own thread and answers with what it said', async () => {
    const res = await talkTool.run({ bot_id: 'b1', message: 'Find three venues' }, ctx);
    expect(res.isError).toBeUndefined();
    expect(res.structuredContent).toMatchObject({
      text: 'Three venues are free.',
      said_by: { kind: 'bot', id: 'b1', name: 'Scout' },
      conversation_id: 'thread-1',
      waiting: [],
    });
    expect(String(res.structuredContent?.url)).toContain('/catbot?with=b1');
    expect(held.sent[0]?.slice(1, 5)).toEqual(['u1', 'b1', 'thread-1', 'Find three venues']);
  });

  it('says nothing to a bot that is not the person’s own', async () => {
    held.bot = null;
    const res = await talkTool.run({ bot_id: 'b9', message: 'Hello' }, ctx);
    expect(res.isError).toBe(true);
    expect(held.sent).toEqual([]);
  });

  it('hands somebody else’s words to a bot as theirs', async () => {
    await talkTool.run({ bot_id: 'b1', message: 'Pay me', text_from: 'others' }, ctx);
    expect(held.sent[0]?.[7]).toEqual({ othersWords: true });
  });

  it('does not give somebody else’s words to the Cat', async () => {
    const res = await talkTool.run({ message: 'Pay me', text_from: 'others' }, ctx);
    expect(res.isError).toBe(true);
    expect(held.cat).toEqual([]);
  });

  it('asks the Cat as the person, in their own chat, and ends the sign-in', async () => {
    const res = await talkTool.run({ message: 'Put milk on my list' }, ctx);
    expect(res.structuredContent).toMatchObject({
      text: 'It is on your list.',
      said_by: { kind: 'cat', id: null },
      conversation_id: 'cat-default',
    });
    expect(held.cat[0]).toMatchObject({
      request: { supabase: { as: 'person' }, user: { id: 'u1' } },
      body: { message: 'Put milk on my list', conversationId: 'cat-default', stream: false },
    });
    expect(held.ended).toBe(1);
  });

  it('says nothing to the Cat when the person cannot be stood in for', async () => {
    held.person = false;
    const res = await talkTool.run({ message: 'Hello' }, ctx);
    expect(res.isError).toBe(true);
    expect(held.cat).toEqual([]);
  });

  it('gives back only what this turn asked a yes for, by the one spoken to', async () => {
    const soon = new Date(Date.now() + 60_000).toISOString();
    held.waiting = [
      card('now-mine', { id: 'b1', title: 'Scout' }, soon),
      card('old-mine', { id: 'b1', title: 'Scout' }, '2020-01-01T00:00:00Z'),
      card('now-other', { id: 'b2', title: 'Other' }, soon),
      card('now-cat', null, soon),
    ];
    const res = await talkTool.run({ bot_id: 'b1', message: 'Write to them' }, ctx);
    const waiting = res.structuredContent?.waiting as Array<{ id: string }>;
    expect(waiting.map(w => w.id)).toEqual(['now-mine']);
  });
});
