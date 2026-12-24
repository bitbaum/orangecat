/**
 * What waits for a yes, and "give my list to a bot": what is asked, what a yes
 * does, and that nothing of anybody else's is in it.
 */
import { describe, expect, it, vi } from 'vitest';
import { createPlannerDb } from '../../../test-utils/plannerDb';

vi.mock('@/services/ai/sendMessage', () => ({ sendAiMessage: vi.fn() }));
vi.mock('@/services/companions/hands-server', () => ({
  handsFor: async () => ({ allowed: [{ action: { name: 'Add a to-do' } }] }),
}));

import { offerList, offerPrompt, readOffer } from '@/services/planner/offer-list';
import { TAKE_LIST, takeList, takeListSentence } from '@/services/planner/take-list';
import { readWaiting } from '@/services/planner/waiting';

const NOW = new Date('2026-12-24T10:00:00.000Z');
const LATER = '2999-01-01T00:00:00.000Z';
const listed = (id: string, title: string) => ({ id, title, due_day: null, notes: null });

describe('what waits for you', () => {
  it('names who asks, what a yes does and the to-do; not what is over or not yours', async () => {
    const card = (id: string, more: Record<string, unknown> = {}) => ({
      id,
      user_id: 'u1',
      status: 'pending',
      description: `Do ${id}`,
      conversation_id: 'c1',
      expires_at: LATER,
      created_at: NOW.toISOString(),
      ...more,
    });
    const db = createPlannerDb({
      cat_pending_actions: [
        card('a1'),
        card('a2', { conversation_id: null }),
        card('gone', { expires_at: '2020-01-01T00:00:00.000Z' }),
        card('done', { status: 'confirmed' }),
        card('theirs', { user_id: 'u2' }),
      ],
      ai_conversations: [{ id: 'c1', user_id: 'u1', assistant_id: 'b1' }],
      ai_assistants: [{ id: 'b1', user_id: 'u1', title: 'Clerk' }],
      tasks: [
        {
          id: 't1',
          created_by: 'u1',
          title: 'Domain',
          delegate_state: 'needs_you',
          delegate_waits: { kind: 'yes', action: 'a1', sentence: 'Do a1', until: LATER },
        },
      ],
    });
    const items = await readWaiting(db.client, 'u1', NOW);
    expect(items.map(i => i.id).sort()).toEqual(['a1', 'a2']);
    expect(items.find(i => i.id === 'a1')).toMatchObject({
      sentence: 'Do a1',
      bot: { id: 'b1', title: 'Clerk' },
      todo: { id: 't1', title: 'Domain' },
    });
    expect(items.find(i => i.id === 'a2')).toMatchObject({ bot: null, todo: null });
  });
});

describe('the bot reads the list', () => {
  const list = [listed('t1', 'Write to Ana'), listed('t2', 'Pick up the parcel')];

  it('is asked about each to-do by number and told not to start', () => {
    const prompt = offerPrompt(list, ['Add a to-do']);
    expect(prompt).toContain('1. Write to Ana\n2. Pick up the parcel');
    expect(prompt).toContain('Do not start any of them now');
  });

  it('is read back one by one, and one it left out counts as no', () => {
    const { can, cannot } = readOffer(list, '**1. Yes:** I draft it.\n3 yes: not on the list');
    expect(can).toMatchObject([{ id: 't1', why: expect.stringContaining('I draft it.') }]);
    expect(cannot).toMatchObject([{ id: 't2', why: 'It said nothing about this one.' }]);
  });

  it('says in the card exactly what a yes gives', () => {
    expect(takeListSentence('Clerk', ['A'])).toContain('Give Clerk 1 to-do: "A".');
  });
});

const world = () =>
  createPlannerDb({
    tasks: ['t1', 't2'].map((id, i) => ({
      id,
      created_by: 'u1',
      title: `Task ${id}`,
      created_at: `2026-12-0${i + 1}T00:00:00.000Z`,
      updated_at: NOW.toISOString(),
      is_completed: false,
      is_archived: false,
      delegate_turns: 0,
    })),
    ai_assistants: [{ id: 'b1', user_id: 'u1', title: 'Clerk' }],
    ai_conversations: [
      { id: 'c1', assistant_id: 'b1', user_id: 'u1', status: 'active', last_message_at: 'x' },
    ],
  });

describe('one yes', () => {
  it('starts nothing before it, then queues the ones it can take, once', async () => {
    const db = world();
    const send = vi.fn(async () => ({ assistantMessage: { content: '1 yes: a\n2 yes: b' } }));
    const offered = await offerList(db.client, 'u1', 'b1', 'Europe/Zurich', send as never);
    expect(offered).toMatchObject({ ok: true, botTitle: 'Clerk', notAsked: 0 });
    // Only asked: it is given no hands for this.
    expect((send.mock.calls[0] as unknown[])[7]).toEqual({ answerOnly: true });
    expect(db.table('tasks').some(t => t.delegate_state)).toBe(false);

    const card = db.table('cat_pending_actions')[0];
    expect(card.action_id).toBe(TAKE_LIST);
    Object.assign(card, { status: 'pending', expires_at: LATER });
    const yes = await takeList(db.client, 'u1', card as never, NOW);
    expect(yes).toMatchObject({ bots: ['b1'], result: { success: true } });
    expect(db.table('tasks').map(t => t.delegate_state)).toEqual(['working', 'working']);
    expect((await takeList(db.client, 'u1', card as never, NOW)).bots).toEqual([]);
  });

  it('cannot be given by somebody else', async () => {
    const db = world();
    const card = {
      id: 'x',
      user_id: 'u1',
      action_id: TAKE_LIST,
      status: 'pending',
      expires_at: LATER,
      parameters: { assistant_id: 'b1', task_ids: ['t1'] },
    };
    db.table('cat_pending_actions').push(card);
    expect((await takeList(db.client, 'u2', card, NOW)).result.success).toBe(false);
    expect(db.table('tasks')[0].delegate_state).toBeUndefined();
  });

  it('is not asked for when the allowance is used up', async () => {
    const db = world();
    const send = vi.fn(async () => ({ code: 'RATE_LIMITED', message: 'x' }));
    expect(await offerList(db.client, 'u1', 'b1', null, send as never)).toMatchObject({
      ok: false,
      reason: 'allowance',
    });
    expect(db.table('cat_pending_actions')).toHaveLength(0);
  });
});
