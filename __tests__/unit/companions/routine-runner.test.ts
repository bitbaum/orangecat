/**
 * Routines that are due: each runs once, one person's failure is not another's,
 * and an owner whose routine stopped is told, once.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlannerDb } from '../../../test-utils/plannerDb';

const state = vi.hoisted(() => ({ ownKey: true }));
const send = vi.hoisted(() => vi.fn());
vi.mock('@/services/ai/sendMessage', () => ({ sendAiMessage: send }));
vi.mock('@/services/ai/api-key-service', () => ({ createApiKeyService: () => ({}) }));
vi.mock('@/services/ai/own-key', () => ({
  readOwnKey: async () => ({ hasByok: state.ownKey }),
}));
vi.mock('@/services/loki/shared-keys', () => ({ sharedLokiOwnKeys: async () => [] }));
vi.mock('@/services/loki/notify-owner', async original => ({
  ...(await original<typeof import('@/services/loki/notify-owner')>()),
  notifyOwnerViaLoki: vi.fn(async () => undefined),
}));

import { runDueRoutines } from '@/services/companions/routines';

const NOW = new Date('2026-12-24T07:05:00.000Z');
const routine = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  user_id: 'u1',
  assistant_id: 'b1',
  prompt: 'What is on today?',
  time_local: '08:00',
  zone: 'Europe/Zurich',
  every_hours: null,
  enabled: true,
  next_run_at: '2026-12-24T07:00:00.000Z',
  skipped_reason: null,
  conversation_id: null,
  ...more,
});
const world = (rows: Array<Record<string, unknown>>) =>
  createPlannerDb({
    companion_routines: rows,
    ai_assistants: [{ id: 'b1', user_id: 'u1', title: 'Clerk' }],
    ai_conversations: [
      { id: 'c1', assistant_id: 'b1', user_id: 'u1', status: 'active', last_message_at: 'x' },
      { id: 'c2', assistant_id: 'b1', user_id: 'u2', status: 'active', last_message_at: 'x' },
    ],
  });

beforeEach(() => {
  state.ownKey = true;
  send.mockReset();
  send.mockResolvedValue({ assistantMessage: { content: 'Two things.' } });
});

describe('routines that are due', () => {
  it('runs one once when two rounds start together', async () => {
    const db = world([routine('r1')]);
    await Promise.all([runDueRoutines(db.client, 50, NOW), runDueRoutines(db.client, 50, NOW)]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(db.table('companion_routines')[0].next_run_at).toBe('2026-12-25T07:00:00.000Z');
  });

  it('tells the owner once that it needs their own key, and asks no model', async () => {
    state.ownKey = false;
    const db = world([routine('r1')]);
    expect(await runDueRoutines(db.client, 50, NOW)).toMatchObject({ skipped: 1 });
    await runDueRoutines(db.client, 50, new Date('2026-12-25T07:05:00.000Z'));
    expect(send).not.toHaveBeenCalled();
    expect(db.table('notifications')).toHaveLength(1);
    expect(String(db.table('notifications')[0].message)).toContain('it needs your own AI key');
  });

  it('tells the owner when one did not work, and runs the others', async () => {
    send.mockImplementation(async (_db: unknown, userId: string) =>
      userId === 'u1' ? { code: 'AI_ERROR', message: 'x' } : { assistantMessage: { content: 'Hi' } }
    );
    const db = world([routine('r1'), routine('r2', { user_id: 'u2' })]);
    expect(await runDueRoutines(db.client, 50, NOW)).toMatchObject({ ran: 1, errors: 1 });
    const told = db.table('notifications').filter(n => n.user_id === 'u1');
    expect(told).toHaveLength(1);
    expect(String(told[0].message)).toContain('did not work this time');
  });

  it('writes to an open thread when the one it used was archived', async () => {
    const db = world([routine('r1', { conversation_id: 'old' })]);
    db.table('ai_conversations').push({
      id: 'old',
      assistant_id: 'b1',
      user_id: 'u1',
      status: 'archived',
    });
    await runDueRoutines(db.client, 50, NOW);
    expect(send.mock.calls[0]![3]).toBe('c1');
  });
});
