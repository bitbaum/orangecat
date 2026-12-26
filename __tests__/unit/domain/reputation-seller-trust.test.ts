/** What a buyer reads about a seller: named friends only by their own choice. */

vi.mock('@/domain/actors', () => ({
  lookupUserActor: async () => ({ ok: true, actorId: 'a-sel' }),
}));

import { DATABASE_TABLES } from '@/config/database-tables';
import { getSellerTrust } from '@/domain/reputation/seller-trust';
import { trustLines } from '@/components/reputation/SellerRecord';
import { createFakeSupabase } from '../../../test-utils/fakeSupabase';

const review = (reviewer_actor_id: string | null, again: boolean) => ({
  reviewer_actor_id,
  answers: { would_deal_again: again },
  created_at: '2026-12-01',
});

const world = (deals = 9) =>
  createFakeSupabase(
    {
      [DATABASE_TABLES.ACTORS]: [
        { id: 'a-sel', user_id: 'sel' },
        { id: 'a-lena', user_id: 'lena' },
        { id: 'a-tom', user_id: 'tom' },
      ],
      [DATABASE_TABLES.PROFILES]: [
        { id: 'sel', name: 'Anna', username: 'anna' },
        { id: 'lena', name: 'Lena', username: 'lena' },
        { id: 'tom', name: 'Tom', username: 'tom' },
      ],
      [DATABASE_TABLES.FOLLOWS]: [{ follower_id: 'me', following_id: 'lena' }],
    },
    {
      rpc: {
        actor_track_record: {
          data: [
            {
              deals_provided: deals,
              distinct_customers: 7,
              would_deal_again_yes: 4,
              would_deal_again_of: 5,
            },
          ],
        },
        public_deal_reviews: {
          // Lena's newest word first; one unsigned.
          data: [
            review('a-lena', true),
            review(null, false),
            review('a-tom', true),
            review('a-lena', false),
          ],
        },
        people_i_know_dealt_with: { data: 4 },
      },
    }
  );

it('names the people I follow who signed a review, by their newest answer', async () => {
  const trust = await getSellerTrust(world().client, 'sel', 'me');
  expect(trust).toMatchObject({ username: 'anna', deals: 9, known: 4 });
  expect(trust?.named).toEqual([{ name: 'Lena', again: true }]);
});

it('tells a visitor and the seller nothing about who knows whom', async () => {
  for (const viewer of [null, 'sel']) {
    const w = world();
    expect(await getSellerTrust(w.client, 'sel', viewer)).toMatchObject({ known: 0, named: [] });
    expect(w.rpcs.map(r => r.fn)).not.toContain('people_i_know_dealt_with');
  }
});

it('says nothing about somebody who has sold nothing', async () => {
  expect(await getSellerTrust(world(0).client, 'sel', 'me')).toBeNull();
});

it('reads as sentences, a bad word included', () => {
  const base = {
    username: 'anna',
    deals: 1,
    customers: 1,
    again: { yes: 0, of: 0 },
    known: 0,
    named: [],
  };
  expect(trustLines(base)).toEqual(['1 paid deal with 1 person.']);
  expect(
    trustLines({
      ...base,
      known: 4,
      named: [
        { name: 'Lena', again: true },
        { name: 'Jon', again: false },
      ],
    })
  ).toEqual([
    '1 paid deal with 1 person.',
    '4 people you know have dealt with them.',
    'Lena, whom you follow, would deal with them again.',
    'Jon, whom you follow, would not deal with them again.',
  ]);
});
