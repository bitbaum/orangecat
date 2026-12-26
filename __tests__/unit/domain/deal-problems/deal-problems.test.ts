/** A deal that went wrong: who may read what, who may do what, and in which order. */

const dispatch = vi.fn();
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: async (n: unknown) => dispatch(n) },
}));
vi.mock('@/domain/actors', () => ({
  // One actor per person here: "a-kai" belongs to "kai".
  getUserActorIds: async (_db: unknown, userId: string) => [`a-${userId}`],
  userOfActor: async (_db: unknown, actorId: string) => actorId.slice(2),
  findActorByHandle: async (_db: unknown, name: string) =>
    name === 'nobody' ? null : { actorId: `a-${name}`, userId: name, claimed: true },
}));

import { DATABASE_TABLES } from '@/config/database-tables';
import type { DealProblemStep } from '@/config/deal-problems';
import { dealProblemView, openDealProblem, stepDealProblem } from '@/domain/deal-problems/service';
import { createFakeSupabase } from '../../../../test-utils/fakeSupabase';

const now = new Date('2026-12-26T12:00:00Z');
const STORY = 'The bike never arrived.';
const deal = {
  id: 'd1',
  title: 'A bike',
  status: 'settled',
  settled_at: '2026-12-01T00:00:00Z',
  customer_actor_id: 'a-kai',
  provider_actor_id: 'a-mira',
};
const problem = { id: 'x1', deal_id: 'd1', opened_by: 'customer', customer_story: STORY };
const NAMED = { helper_user_id: 'lea', helper_named_by: 'customer' };
const AGREED = { ...NAMED, helper_agreed_at: '2026-12-25T00:00:00Z' };
const ACCEPTED = { ...AGREED, helper_accepted_at: '2026-12-25T01:00:00Z' };

const world = (over: object | null = {}, dealOver = {}) =>
  createFakeSupabase({
    [DATABASE_TABLES.DEALS]: [{ ...deal, ...dealOver }],
    [DATABASE_TABLES.DEAL_PROBLEMS]: over ? [{ ...problem, ...over }] : [],
    [DATABASE_TABLES.PROFILES]: ['kai', 'mira', 'lea'].map(id => ({ id, name: id, username: id })),
  });
const step = (db: ReturnType<typeof world>, userId: string, s: DealProblemStep) =>
  stepDealProblem(db.client, { id: 'x1', userId, step: s }, now);
const told = () => dispatch.mock.calls.map(([n]) => n.userId).sort();

beforeEach(() => vi.clearAllMocks());

describe('opening', () => {
  it('tells the other side, and keeps the story on the side that wrote it', async () => {
    const db = world(null);
    expect(
      (await openDealProblem(db.client, { dealId: 'd1', userId: 'kai', story: STORY }, now)).ok
    ).toBe(true);
    expect(db.tables[DATABASE_TABLES.DEAL_PROBLEMS][0]).toMatchObject({
      opened_by: 'customer',
      customer_story: STORY,
    });
    expect(told()).toEqual(['mira']);
  });

  it('is a dead end for a stranger, and for a deal long past', async () => {
    const stranger = { dealId: 'd1', userId: 'eve', story: STORY };
    expect(await openDealProblem(world(null).client, stranger, now)).toMatchObject({ status: 404 });
    const old = world(null, { settled_at: '2026-01-01T00:00:00Z' });
    expect(await openDealProblem(old.client, { ...stranger, userId: 'kai' }, now)).toMatchObject({
      status: 409,
    });
  });

  it('leads to the one that is already open', async () => {
    const db = world();
    expect(
      await openDealProblem(db.client, { dealId: 'd1', userId: 'mira', story: STORY }, now)
    ).toEqual({
      ok: true,
      data: { id: 'x1' },
    });
    expect(db.inserts).toHaveLength(0);
  });
});

describe('who decides', () => {
  it('is only asked once both sides want them', async () => {
    const db = world();
    await step(db, 'kai', { do: 'name', username: 'lea' });
    expect(told()).toEqual(['mira']);
    expect(await dealProblemView(db.client, 'x1', 'lea')).toBeNull();
    dispatch.mockClear();
    await step(db, 'mira', { do: 'agree', yes: true });
    expect(told()).toEqual(['lea']);
  });

  it('cannot be agreed to by the one who suggested them', async () => {
    expect(await step(world(NAMED), 'kai', { do: 'agree', yes: true })).toMatchObject({
      status: 409,
    });
  });

  it('is never one of the two, nor somebody who does not exist', async () => {
    for (const username of ['mira', 'kai', 'nobody']) {
      expect(await step(world(), 'kai', { do: 'name', username })).toMatchObject({ status: 400 });
    }
  });

  it('reads nothing before saying yes', async () => {
    const before = await dealProblemView(world(AGREED).client, 'x1', 'lea');
    expect(before?.stories).toEqual({ customer: null, provider: null });
    expect(before?.can).toEqual(['accept']);
    const after = await dealProblemView(world(ACCEPTED).client, 'x1', 'lea');
    expect(after?.stories.customer).toBe(STORY);
  });

  it.each([
    ['the other side', 'mira', 'agree' as const, NAMED],
    ['the person asked', 'lea', 'accept' as const, AGREED],
  ])('makes room for somebody else when %s says no', async (_who, userId, what, state) => {
    const db = world(state);
    await step(db, userId, { do: what, yes: false });
    expect(db.tables[DATABASE_TABLES.DEAL_PROBLEMS][0].helper_user_id).toBeNull();
    expect((await dealProblemView(db.client, 'x1', 'kai'))?.can).toContain('name');
  });
});

describe('the decision', () => {
  const decide = { do: 'decide', decision: 'Mira sends the money back.' } as const;

  it('is told to both, and ends it', async () => {
    const db = world(ACCEPTED);
    expect((await step(db, 'lea', decide)).ok).toBe(true);
    expect(told()).toEqual(['kai', 'mira']);
    expect(await step(db, 'lea', decide)).toMatchObject({ status: 409 });
    expect((await dealProblemView(db.client, 'x1', 'kai'))?.can).toEqual([]);
  });

  it('is nobody else’s to make', async () => {
    expect(await step(world(ACCEPTED), 'kai', decide)).toMatchObject({ status: 409 });
    expect(await step(world(ACCEPTED), 'eve', decide)).toMatchObject({ status: 404 });
    expect(await step(world(AGREED), 'lea', decide)).toMatchObject({ status: 409 });
  });
});

it('only whoever opened it can say it is sorted', async () => {
  expect(await step(world(), 'mira', { do: 'sorted' })).toMatchObject({ status: 409 });
  const db = world(ACCEPTED);
  expect((await step(db, 'kai', { do: 'sorted' })).ok).toBe(true);
  expect(told()).toEqual(['lea', 'mira']);
});
