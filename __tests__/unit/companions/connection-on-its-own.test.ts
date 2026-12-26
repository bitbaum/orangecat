/**
 * A bot and a tool of a connection its owner switched to "on its own": the
 * turn runs that call instead of showing a card, a tool that asks still gets
 * its card, and what came back is handed to the bot as outside words.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({
  queued: [] as Array<{ action: string; parameters: unknown }>,
  alone: [] as Array<Record<string, unknown>>,
  answer: { success: true, data: { displayMessage: 'Asked search of Notes\n\nTwo notes.' } } as {
    success: boolean;
    data?: unknown;
    error?: string;
  },
}));

vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn(() => ({})) }));
vi.mock('@/services/cat/pending-actions', () => ({
  createPendingAction: vi.fn(async (_s, _u, action: { id: string }, parameters: unknown) => {
    held.queued.push({ action: action.id, parameters });
    return { id: 'p1', actionId: action.id, description: 'A card', parameters };
  }),
}));
vi.mock('@/services/connections/alone', async original => ({
  ...(await original<typeof import('@/services/connections/alone')>()),
  useConnectionAlone: vi.fn(async (_userId: string, params: Record<string, unknown>) => {
    held.alone.push(params);
    return held.answer;
  }),
}));
vi.mock('@/services/companions/thread', () => ({ noteInThread: vi.fn(async () => {}) }));

import { CAT_ACTIONS } from '@/config/cat-actions';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { withProposal } from '@/services/companions/hands';
import { proposeFromReply, type Hands } from '@/services/companions/hands-server';
import { runAutoStep } from '@/services/companions/work-loop';
import { OUTSIDE_CONTENT_NOTE } from '@/services/connectors/hands';
import type { ConnectionTool, ToolMode } from '@/services/connections/store';

const tool = (name: string, mode: ToolMode, reads = true): ConnectionTool => ({
  name,
  title: name,
  about: '',
  reads,
  args: 'query: string',
  mode,
});

const hands: Hands = {
  section: 'x',
  // The hand itself is never "on its own" for a bot: only a tool's switch is.
  allowed: [{ action: CAT_ACTIONS.use_connection, grantOnConfirm: false, auto: false }],
  connections: [
    {
      id: 'c1',
      name: 'Notes',
      host: 'notes.example.com',
      hasToken: false,
      tools: [tool('search', 'auto'), tool('list', 'ask'), tool('add', 'auto', false)],
      checkedAt: null,
    },
  ],
};

const reply = (toolName: string) =>
  withProposal('I will look in your notes.', {
    action: 'use_connection',
    parameters: { connection: 'Notes', tool: toolName, arguments: '{"query":"venues"}' },
  });

/** A client whose permission check allows, with a recording action log. */
function stepClient() {
  const logged: Array<Record<string, unknown>> = [];
  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'gte', 'in', 'order', 'limit']) {
      builder[m] = vi.fn(() => builder);
    }
    builder.insert = vi.fn(async (row: Record<string, unknown>) => {
      logged.push({ table, ...row });
      return { error: null };
    });
    builder.then = (resolve: (v: unknown) => unknown) =>
      Promise.resolve({
        data: table === 'cat_permissions' ? [] : null,
        error: null,
        count: 0,
      }).then(resolve);
    return builder;
  });
  return { client: { from } as unknown as AnySupabaseClient, logged };
}

beforeEach(() => {
  held.queued = [];
  held.alone = [];
  held.answer = { success: true, data: { displayMessage: 'Asked search of Notes\n\nTwo notes.' } };
});

describe('card or run', () => {
  const db = {} as AnySupabaseClient;

  it('a tool switched to on its own is run by the turn: no card is queued', async () => {
    const out = await proposeFromReply(db, 'u1', hands, reply('search'), 'conv-1');
    expect(out.auto).toBe(true);
    expect(out.pendingAction).toBeNull();
    expect(out.proposal?.parameters).toMatchObject({ connection: 'Notes', tool: 'search' });
    expect(held.queued).toEqual([]);
  });

  it('a tool that asks gets its card, as before', async () => {
    const out = await proposeFromReply(db, 'u1', hands, reply('list'), 'conv-1');
    expect(out.auto).toBe(false);
    expect(out.pendingAction).not.toBeNull();
    expect(held.queued.map(q => q.action)).toEqual(['use_connection']);
  });

  it('a stored "on its own" on a tool that writes still gets a card', async () => {
    const out = await proposeFromReply(db, 'u1', hands, reply('add'), 'conv-1');
    expect(out.auto).toBe(false);
    expect(held.queued).toHaveLength(1);
  });

  it('a bot with no connection list gets a card for every call', async () => {
    const bare = { ...hands, connections: undefined };
    const out = await proposeFromReply(db, 'u1', bare, reply('search'), 'conv-1');
    expect(out.auto).toBe(false);
    expect(held.queued).toHaveLength(1);
  });
});

describe('the step itself', () => {
  const step = {
    action: 'use_connection',
    parameters: { connection: 'Notes', tool: 'search', arguments: '{"query":"venues"}' },
  };

  it('calls the tool, logs it, and hands the answer over as outside words', async () => {
    const { client, logged } = stepClient();
    const out = await runAutoStep(client, 'u1', 'actor-1', 'conv-1', step);
    expect(held.alone).toEqual([step.parameters]);
    expect(out.ok).toBe(true);
    expect(out.text).toContain('Two notes.');
    expect(out.text).toContain(OUTSIDE_CONTENT_NOTE);
    expect(logged.find(l => l.table === 'cat_action_log')).toMatchObject({
      action_id: 'use_connection',
      status: 'completed',
      conversation_id: 'conv-1',
    });
  });

  it('says why when the switch no longer allows it, and logs the failure', async () => {
    held.answer = {
      success: false,
      error: "search of Notes needs its owner's yes. It was not called.",
    };
    const { client, logged } = stepClient();
    const out = await runAutoStep(client, 'u1', 'actor-1', 'conv-1', step);
    expect(out).toEqual({
      ok: false,
      text: "search of Notes needs its owner's yes. It was not called.",
    });
    expect(logged.find(l => l.table === 'cat_action_log')).toMatchObject({ status: 'failed' });
  });
});
