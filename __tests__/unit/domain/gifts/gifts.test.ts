/** Gifts: who sees who asked, and that a gift is given and thanked for once. */

const dispatch = vi.fn();
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: async (n: unknown) => dispatch(n) },
}));

import { DATABASE_TABLES as T } from '@/config/database-tables';
import type { GiftStep } from '@/config/gifts';
import { giftLists, stepGift } from '@/domain/gifts/service';
import { createFakeSupabase } from '../../../../test-utils/fakeSupabase';

const GIVEN = { given_to: 'ben', given_at: '2026-12-20' };
const world = (over = {}, rpc = {}) =>
  createFakeSupabase(
    {
      [T.GIFTS]: [{ id: 'g1', giver_id: 'ana', what: 'A bike', created_at: '1', ...over }],
      [T.GIFT_ASKS]: [{ gift_id: 'g1', user_id: 'ben', note: 'For my son', created_at: '1' }],
      [T.PROFILES]: ['ana', 'ben', 'cleo'].map(id => ({ id, name: id, username: id })),
    },
    { rpc }
  );
const step = (db: ReturnType<typeof world>, userId: string, s: GiftStep) =>
  stepGift(db.client, { id: 'g1', userId, step: s });

beforeEach(() => vi.clearAllMocks());

it('shows who asked to the giver alone', async () => {
  const [mine] = (await giftLists(world().client, 'ana')).mine;
  expect(mine.asks).toMatchObject([{ name: 'ben', note: 'For my son' }]);
  const [seen] = (await giftLists(world().client, 'cleo')).open;
  expect(seen).toMatchObject({ asks: [], asked: false, givenTo: null });
  expect((await giftLists(world().client, 'ben')).open[0].asked).toBe(true);
});

it('leaves the list once it is given, and only the two of them see to whom', async () => {
  const db = world({ ...GIVEN, thanks: 'Thank you!' });
  expect((await giftLists(db.client, 'cleo')).open).toEqual([]);
  expect((await giftLists(db.client, 'ben')).toMe[0].thanks).toBe('Thank you!');
  expect((await giftLists(db.client, 'ana')).mine[0].givenTo?.name).toBe('ben');
});

it('tells the giver once about somebody who asks, not again when they change their words', async () => {
  const db = world();
  await step(db, 'cleo', { do: 'ask', note: null });
  await step(db, 'cleo', { do: 'ask', note: 'Please' });
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(dispatch.mock.calls[0][0].userId).toBe('ana');
});

it.each([
  ['ask for your own', 'ana', { do: 'ask', note: null } as const, {}, 404],
  ['ask for what is gone', 'cleo', { do: 'ask', note: null } as const, GIVEN, 409],
  ['give what is not yours', 'cleo', { do: 'give', user_id: 'ben' } as const, {}, 404],
  ['take back what is given', 'ana', { do: 'close' } as const, GIVEN, 409],
  [
    'give thanks for what went to another',
    'cleo',
    { do: 'thank', words: 'Hey' } as const,
    GIVEN,
    404,
  ],
])('nobody can %s', async (_what, userId, s, over, status) => {
  expect(await step(world(over), userId, s)).toMatchObject({ ok: false, status });
  expect(dispatch).not.toHaveBeenCalled();
});

it('tells the one who gets it, unless somebody else was quicker', async () => {
  const give = { do: 'give', user_id: 'ben' } as const;
  expect((await step(world({}, { gift_give: { data: true } }), 'ana', give)).ok).toBe(true);
  expect(dispatch.mock.calls[0][0].userId).toBe('ben');
  dispatch.mockClear();
  const late = await step(world({}, { gift_give: { data: false } }), 'ana', give);
  expect(late).toMatchObject({ status: 409 });
  expect(dispatch).not.toHaveBeenCalled();
});

it('passes a thank-you on once', async () => {
  const db = world(GIVEN);
  await step(db, 'ben', { do: 'thank', words: 'Thank you!' });
  await step(db, 'ben', { do: 'thank', words: 'Again' });
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(db.tables[T.GIFTS][0].thanks).toBe('Thank you!');
});
