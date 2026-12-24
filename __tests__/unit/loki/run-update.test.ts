/**
 * Loki says how a run stands. What changes, whose, and how often it is told.
 */
import { describe, expect, it } from 'vitest';
import { receiveRunUpdate, runUpdateSchema, type RunUpdate } from '@/services/loki/run-update';
import { todoOfRef, todoRef } from '@/services/loki/todo-ref';
import { createPlannerDb } from '../../../test-utils/plannerDb';

const ACTOR = '11111111-1111-4111-8111-111111111111';
const TODO = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';

const update = (over: Partial<RunUpdate> = {}): RunUpdate => ({
  actorId: ACTOR,
  issuedAt: '2026-12-24T10:00:00.000Z',
  runId: RUN,
  state: 'done',
  project: { id: 'p1', name: 'shop' },
  task: 'Fix the footer',
  summary: 'The footer shows the address.',
  url: 'https://loki.orangecat.ch/runs/1',
  ref: todoRef(TODO),
  ...over,
});

const world = (task: Record<string, unknown> = {}) =>
  createPlannerDb({
    actors: [{ id: ACTOR, user_id: 'u1', actor_type: 'user' }],
    tasks: [
      {
        id: TODO,
        created_by: 'u1',
        title: 'Footer',
        is_completed: false,
        updated_at: 'x',
        ...task,
      },
    ],
    ai_assistants: [{ id: 'b1', user_id: 'u1', title: 'Clerk' }],
  });

describe('a run update from Loki', () => {
  it('shows on the to-do it came from, and is told once', async () => {
    const db = world();
    expect(await receiveRunUpdate(db.client, update())).toMatchObject({
      ok: true,
      duplicate: false,
    });
    expect(db.table('tasks')[0]).toMatchObject({
      loki_run_id: RUN,
      loki_state: 'done',
      loki_project: 'shop',
      loki_url: 'https://loki.orangecat.ch/runs/1',
      loki_note: 'The footer shows the address.',
    });
    expect(db.table('notifications')).toHaveLength(1);
    expect(db.table('notifications')[0]).toMatchObject({
      user_id: 'u1',
      action_url: '/dashboard/tasks',
    });
    expect(await receiveRunUpdate(db.client, update())).toMatchObject({ duplicate: true });
    expect(db.table('notifications')).toHaveLength(1);
  });

  it('tells each state once, and a late "working" does not reopen an ended run', async () => {
    const db = world();
    await receiveRunUpdate(db.client, update({ state: 'working', summary: null }));
    await receiveRunUpdate(db.client, update({ state: 'done' }));
    await receiveRunUpdate(db.client, update({ state: 'needs_you' }));
    expect(db.table('notifications')).toHaveLength(2);
    expect(db.table('tasks')[0].loki_state).toBe('done');
  });

  it('follows a run that asks, goes on and asks nothing twice', async () => {
    const db = world();
    const at = (minute: number) => ({ issuedAt: `2026-12-24T10:0${minute}:00.000Z` });
    await receiveRunUpdate(db.client, update({ state: 'working', ...at(1) }));
    await receiveRunUpdate(db.client, update({ state: 'needs_you', ...at(2) }));
    // An older word that comes late changes nothing.
    await receiveRunUpdate(db.client, update({ state: 'working', ...at(1) }));
    expect(db.table('tasks')[0].loki_state).toBe('needs_you');
    // It was answered and works again: the to-do says so, without a second notice.
    await receiveRunUpdate(db.client, update({ state: 'working', ...at(3) }));
    expect(db.table('tasks')[0].loki_state).toBe('working');
    expect(db.table('notifications')).toHaveLength(2);
    await receiveRunUpdate(db.client, update({ state: 'needs_you', ...at(2) }));
    expect(db.table('tasks')[0].loki_state).toBe('working');
  });

  it('does not cover the newest run with the end of an older one', async () => {
    const sentAgain = {
      loki_run_id: 'newer',
      loki_state: 'working',
      loki_at: '2026-12-24T09:00:00.000Z',
    };
    const db = world(sentAgain);
    await receiveRunUpdate(db.client, update());
    expect(db.table('tasks')[0]).toMatchObject(sentAgain);
    // The person still hears that the older one ended.
    expect(db.table('notifications')).toHaveLength(1);
  });

  it('does not take an older run for the one that is being sent now', async () => {
    const db = world();
    await receiveRunUpdate(db.client, update({ state: 'working' }));
    const claimed = {
      loki_state: 'waiting',
      loki_run_id: null,
      loki_at: '2026-12-24T10:00:30.000Z',
    };
    Object.assign(db.table('tasks')[0], claimed);
    await receiveRunUpdate(db.client, update({ state: 'done' }));
    expect(db.table('tasks')[0]).toMatchObject(claimed);
    // The run nobody spoke of yet is the new one, and its word wins over the sender's.
    await receiveRunUpdate(db.client, update({ state: 'needs_you', runId: 'new-run' }));
    expect(db.table('tasks')[0]).toMatchObject({ loki_state: 'needs_you', loki_run_id: 'new-run' });
    expect(db.table('tasks')[0].loki_at).not.toBe(claimed.loki_at);
  });

  it('leaves somebody else’s to-do alone and still tells the person', async () => {
    const db = world({ created_by: 'someone' });
    await receiveRunUpdate(db.client, update());
    expect(db.table('tasks')[0].loki_state).toBeUndefined();
    expect(db.table('notifications')).toHaveLength(1);
    expect(db.table('notifications')[0].user_id).toBe('u1');
  });

  it('tells about a run whose ref it does not know, or that has none', async () => {
    const db = world();
    await receiveRunUpdate(db.client, update({ ref: 'something else' }));
    await receiveRunUpdate(db.client, update({ ref: null, runId: 'run-2' }));
    expect(db.table('notifications')).toHaveLength(2);
  });

  it('drops an address that is not Loki’s own', async () => {
    for (const url of [
      'https://loki.orangecat.ch.evil.example/x',
      'javascript:alert(1)',
      'https://evil.example/loki.orangecat.ch',
    ]) {
      const db = world();
      await receiveRunUpdate(db.client, update({ url }));
      expect(db.table('tasks')[0]).toMatchObject({ loki_state: 'done', loki_url: null });
    }
  });

  it('gives the bot that waited for it its next turn, with what came of it', async () => {
    const waiting = {
      delegate_assistant_id: 'b1',
      delegate_state: 'working',
      delegate_turns: 1,
      delegate_waits: { kind: 'run', runs: [{ project: 'shop', runId: RUN }], since: 'x' },
    };
    const db = world(waiting);
    const still = await receiveRunUpdate(db.client, update({ state: 'working' }));
    expect(still).toMatchObject({ bots: [] });
    const ended = await receiveRunUpdate(db.client, update());
    expect(ended).toMatchObject({ bots: ['b1'] });
    expect(db.table('tasks')[0].delegate_waits).toBeNull();
    expect(String(db.table('tasks')[0].delegate_next)).toContain('The footer shows the address.');
  });

  it('knows nobody behind a group’s actor or an unknown one', async () => {
    const db = createPlannerDb({ actors: [{ id: ACTOR, user_id: null, actor_type: 'group' }] });
    expect(await receiveRunUpdate(db.client, update())).toEqual({
      ok: false,
      code: 'unknown_actor',
    });
  });

  it('takes exactly the body that was agreed', () => {
    expect(runUpdateSchema.safeParse(update()).success).toBe(true);
    expect(runUpdateSchema.safeParse({ ...update(), state: 'paused' }).success).toBe(false);
    expect(runUpdateSchema.safeParse({ ...update(), ref: undefined }).success).toBe(false);
  });
});

describe('the ref a to-do travels with', () => {
  it('names a to-do, or nothing', () => {
    expect(todoOfRef(todoRef(TODO))).toBe(TODO);
    for (const ref of ['todo:', `todo:${TODO} or 1=1`, `task:${TODO}`, null, 7]) {
      expect(todoOfRef(ref)).toBeNull();
    }
  });
});
