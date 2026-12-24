/** "Added by …" names the program, and only a program. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const held = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => held.client }));

import { CALENDAR_COPY } from '@/components/planner/calendar/copy';
import { withMakerNames } from '@/services/planner/makers';
import { createPlannerDb } from '../../../test-utils/plannerDb';

const BOT = '11111111-1111-4111-8111-111111111111';

describe('who added it', () => {
  beforeEach(() => {
    held.client = createPlannerDb({
      oauth_clients: [{ client_id: 'dcr_1', name: 'Desk panel' }],
    }).client;
  });

  it('gives the program’s name to its own rows and to no others', async () => {
    const rows = [{ madeBy: 'me' }, { madeBy: BOT }, { madeBy: 'dcr_1' }, { madeBy: 'gone' }, {}];
    expect(await withMakerNames<{ madeBy?: string; madeByName?: string }>(rows)).toEqual([
      { madeBy: 'me' },
      { madeBy: BOT },
      { madeBy: 'dcr_1', madeByName: 'Desk panel' },
      { madeBy: 'gone' },
      {},
    ]);
  });

  it('shows the rows without names when the names cannot be read', async () => {
    held.client = null;
    expect(await withMakerNames([{ madeBy: 'dcr_1' }])).toEqual([{ madeBy: 'dcr_1' }]);
  });

  it('says it in words', () => {
    expect(CALENDAR_COPY.madeBy('me')).toBe('Added by you');
    expect(CALENDAR_COPY.madeBy('dcr_1', 'Desk panel')).toBe('Added by Desk panel');
    expect(CALENDAR_COPY.madeBy('gone')).toBe('Added by a program you connected');
    expect(CALENDAR_COPY.madeBy(BOT)).toBe('Added by one of your bots');
  });
});
