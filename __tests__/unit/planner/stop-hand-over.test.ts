/**
 * Taking a to-do back from a bot: it stops, the question it waited on goes
 * with it, and nobody can do it to somebody else's.
 */
import { describe, expect, it, vi } from 'vitest';
import { createPlannerDb } from '../../../test-utils/plannerDb';

vi.mock('@/services/ai/sendMessage', () => ({ sendAiMessage: vi.fn() }));

import { settleTurn } from '@/services/planner/hand-over';
import { stopHandOver } from '@/services/planner/stop-hand-over';

const LATER = '2999-01-01T00:00:00.000Z';
const BEGAN = '2026-12-24T09:00:00.000Z';
const world = (more: Record<string, unknown> = {}) =>
  createPlannerDb({
    tasks: [
      {
        id: 't1',
        created_by: 'u1',
        title: 'Domain',
        delegate_assistant_id: 'b1',
        delegate_state: 'working',
        delegate_turn_at: BEGAN,
        ...more,
      },
    ],
    cat_pending_actions: [
      { id: 'a1', user_id: 'u1', status: 'pending', action_id: 'send_message' },
    ],
  });

describe('taking it back', () => {
  it('stops the bot, and what its turn still writes changes nothing', async () => {
    const db = world();
    const running = { ...db.table('tasks')[0] };
    expect(await stopHandOver(db.client, 'u1', 't1')).toEqual({ ok: true, stopped: 'b1' });
    expect(db.table('tasks')[0]).toMatchObject({
      delegate_assistant_id: null,
      delegate_state: null,
    });
    const stands = await settleTurn(db.client, running as never, { state: 'reported', note: 'x' });
    expect(stands).toBe(false);
    expect(db.table('tasks')[0].delegate_state).toBeNull();
  });

  it('withdraws the question it waited on', async () => {
    const db = world({
      delegate_state: 'needs_you',
      delegate_turn_at: null,
      delegate_waits: { kind: 'yes', action: 'a1', sentence: 'Send it', until: LATER },
    });
    await stopHandOver(db.client, 'u1', 't1');
    expect(db.table('cat_pending_actions')[0]).toMatchObject({
      status: 'rejected',
      outcome: { answer: 'no' },
    });
  });

  it('leaves what is finished, and what belongs to somebody else', async () => {
    const over = world({ delegate_state: 'reported' });
    expect(await stopHandOver(over.client, 'u1', 't1')).toEqual({ ok: true, stopped: null });
    expect(over.table('tasks')[0].delegate_state).toBe('reported');
    const db = world();
    expect(await stopHandOver(db.client, 'u2', 't1')).toMatchObject({
      ok: false,
      code: 'not_found',
    });
    expect(db.table('tasks')[0].delegate_state).toBe('working');
  });
});
