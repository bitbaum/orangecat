/**
 * One switch for what a bot may do with its owner's to-dos and calendar, and
 * the one line that says what it does alone.
 */
import { describe, expect, it } from 'vitest';
import {
  botsThatPlanAlone,
  getHandGrants,
  plannerAlone,
  setHandGrant,
  setPlannerAlone,
} from '@/services/companions/hand-grants';
import { ownersGreeting } from '@/config/companions';
import { mayDoLine } from '@/services/companions/hand-rows';
import { createPlannerDb } from '../../../test-utils/plannerDb';

describe('"without asking" for to-dos and calendar', () => {
  it('goes on and off as one, and leaves a hand that was taken away', async () => {
    const db = createPlannerDb();
    const grants = () => getHandGrants(db.client, 'u1', 'b1');
    expect(plannerAlone(await grants())).toBe(false);
    await setHandGrant(db.client, 'u1', 'b1', 'calendar_remove', 'off');
    await setPlannerAlone(db.client, 'u1', 'b1', true);
    expect(plannerAlone(await grants())).toBe(true);
    expect((await grants()).get('calendar_remove')).toBe('off');
    expect((await grants()).get('create_task')).toBe('auto');
    // Nothing that reaches other people came with it.
    expect((await grants()).get('send_task_to_loki')).toBeUndefined();
    await setPlannerAlone(db.client, 'u1', 'b1', false);
    expect(plannerAlone(await grants())).toBe(false);
  });
});

describe('what it may do, in one line', () => {
  const row = (id: string, mode: 'auto' | 'ask' | 'off', readOnly = false) => ({
    id,
    mode,
    readOnly,
  });

  it('says it does nothing alone until something is switched on', () => {
    expect(mayDoLine([row('create_task', 'ask')])).toMatch(/^It does nothing on its own\./);
  });

  it('names what is on, and promises only what holds', () => {
    const planner = mayDoLine([row('create_task', 'auto'), row('send_task_to_loki', 'ask')]);
    expect(planner).toContain('change your to-dos and calendar');
    expect(planner).toContain('nothing reaches other people or costs money without your yes');
    const loki = mayDoLine([row('create_task', 'auto'), row('send_task_to_loki', 'auto')]);
    expect(loki).toContain('start work in your Loki');
    expect(loki).not.toContain('costs money');
  });
});

describe('what a new bot says about it', () => {
  it('is said to its maker while it is so, and is no part of the bot itself', async () => {
    const db = createPlannerDb();
    await setPlannerAlone(db.client, 'u1', 'b1', true);
    expect([...(await botsThatPlanAlone(db.client, 'u1'))]).toEqual(['b1']);
    expect([...(await botsThatPlanAlone(db.client, 'u2'))]).toEqual([]);
    await setHandGrant(db.client, 'u1', 'b1', 'create_task', 'ask');
    expect([...(await botsThatPlanAlone(db.client, 'u1'))]).toEqual([]);

    expect(ownersGreeting('Hi.', false)).toBe('Hi.');
    expect(ownersGreeting('Hi.', true)).toMatch(/^Hi\.\n\nI may change your to-dos/);
    expect(ownersGreeting(null, false)).toBeNull();
  });
});
