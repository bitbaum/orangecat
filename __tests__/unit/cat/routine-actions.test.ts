import { describe, expect, it, vi } from 'vitest';

vi.mock('@/services/companions/rules', () => ({
  getBotSettings: async () => ({ rules: null, timeZone: 'Europe/Zurich' }),
}));
vi.mock('@/services/profile/profileTimezone', () => ({ getProfileTimezone: async () => null }));

import { CAT_ACTIONS } from '@/config/cat-actions';
import { CAT_ACTION_SUMMARIES } from '@/config/cat-action-summaries';
import { ACTION_HANDLERS } from '@/services/cat/handlers';
import { generateActionDescription } from '@/services/cat/action-descriptions';
import { addCatRoutine, removeCatRoutine, routinesText } from '@/services/cat/routines';
import { beforeModel } from '@/services/turn/in-code';
import { labelForTool, DEFAULT_LABEL } from '@/lib/chat/tool-labels';

const IDS = ['routine_add', 'routine_list', 'routine_remove'];

describe('the routine actions are registered everywhere an action is', () => {
  it.each(IDS)('%s has an action, a handler, a summary, a description and a label', id => {
    expect(CAT_ACTIONS[id]?.enabled).toBe(true);
    expect(typeof ACTION_HANDLERS[id]).toBe('function');
    expect(CAT_ACTION_SUMMARIES[id]).toBeTruthy();
    expect(generateActionDescription(CAT_ACTIONS[id], {})).toBeTruthy();
    expect(labelForTool(id)).not.toBe(DEFAULT_LABEL);
  });

  it('a write waits for the person’s confirmation; the read does not', () => {
    expect(CAT_ACTIONS.routine_add.requiresConfirmation).toBe(true);
    expect(CAT_ACTIONS.routine_remove.requiresConfirmation).toBe(true);
    expect(CAT_ACTIONS.routine_list.requiresConfirmation).toBe(false);
  });

  it('"every morning at 8" routes to routine_add, never a project', async () => {
    expect(CAT_ACTIONS.routine_add.description).toMatch(/NOT create_project/);
    expect(CAT_ACTIONS.create_project.description).toContain('routine_add');
    const before = await beforeModel({} as never, {
      userId: 'u1',
      message: 'Every morning at 8, send me the weather in Zurich.',
      history: [],
    });
    expect(before?.block).toContain('routine_add');
    expect(before?.block).toContain('time = 08:00');
    expect(before?.block).toContain('Never create_project');
    expect(before?.mailAfter).toBeNull();
  });
});

function table(result: { data: unknown; error: unknown }, seen: Record<string, unknown>) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit', 'delete', 'single']) {
    q[m] = () => q;
  }
  q.insert = (v: unknown) => ((seen.insert = v), q);
  q.then = (res: (v: unknown) => void) => res(result);
  return q;
}

describe('the routine row', () => {
  it('is saved in the person’s zone with its first run ahead', async () => {
    const seen: Record<string, unknown> = {};
    let call = 0;
    const db = {
      from: () =>
        table(call++ === 0 ? { data: [], error: null } : { data: { id: 'r1' }, error: null }, seen),
    };
    const out = await addCatRoutine(
      db as never,
      'u1',
      { instruction: 'send me the weather in Zurich', time: '8', days: 'weekdays' },
      new Date('2026-11-15T10:00:00Z')
    );
    expect(out.success).toBe(true);
    expect(seen.insert).toMatchObject({
      user_id: 'u1',
      time_local: '08:00',
      zone: 'Europe/Zurich',
      days: [1, 2, 3, 4, 5],
      next_run_at: '2026-11-16T07:00:00.000Z',
    });
    expect(String((out.data as { text: string }).text)).toContain('on weekdays at 08:00');
  });

  it('refuses a routine without a time, and says which routine was stopped', async () => {
    const out = await addCatRoutine({} as never, 'u1', { instruction: 'x' });
    expect(out.success).toBe(false);
    const db = { from: () => table({ data: [{ instruction: 'weather' }], error: null }, {}) };
    expect(await removeCatRoutine(db as never, 'u1', { routine_id: 'r1' })).toMatchObject({
      success: true,
    });
    expect(routinesText([])).toBe('You have no routines yet.');
  });
});
