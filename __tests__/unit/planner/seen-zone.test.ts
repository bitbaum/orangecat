/**
 * Whose clock a bot reads when it works alone, and what of its own notes a
 * person never sees.
 */
import { describe, expect, it } from 'vitest';
import { shownUserTurn } from '@/components/companions/talk/attachments';
import { visibleReply } from '@/services/companions/memory-lines';
import { handZone, plannerZone, rememberZone } from '@/services/planner/zone';
import { createPlannerDb } from '../../../test-utils/plannerDb';

describe('the person’s own clock', () => {
  it('is the zone they chose, then the browser’s, then the one seen last', async () => {
    const db = createPlannerDb();
    expect(await handZone(db.client, 'u1')).toBe('Europe/Zurich');
    await rememberZone(db.client, 'u1', 'Not/AZone');
    await rememberZone(db.client, 'u1', 'Asia/Tokyo');
    await rememberZone(db.client, 'u1', 'Asia/Tokyo');
    expect(db.table('user_ai_preferences')).toHaveLength(1);
    expect(await handZone(db.client, 'u1')).toBe('Asia/Tokyo');
    expect(await plannerZone(db.client, 'u1', 'Europe/Lisbon')).toBe('Europe/Lisbon');
    expect(await handZone(db.client, 'u2')).toBe('Europe/Zurich');
    db.table('user_ai_preferences')[0].time_zone = 'America/New_York';
    expect(await plannerZone(db.client, 'u1', 'Europe/Lisbon')).toBe('America/New_York');
  });
});

describe('what a person reads in a bot’s thread', () => {
  it('has no ids and no marks', () => {
    expect(visibleReply('It is done.\n[task: finished]')).toBe('It is done.');
    expect(visibleReply('- Milk [task_id: 1-2]\n- Bread')).toBe('- Milk\n- Bread');
    expect(shownUserTurn('Please do it.\n\n[task_id: 1-2]').content).toBe('Please do it.');
  });
});
