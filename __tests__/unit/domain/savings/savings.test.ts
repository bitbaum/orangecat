/** Savings circles: whose turn, who has paid, and that nobody is asked twice. */

const dispatch = vi.fn();
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: async (n: unknown) => dispatch(n) },
}));

import { DATABASE_TABLES } from '@/config/database-tables';
import type { SavingsStep } from '@/config/savings';
import { circlesOfGroup } from '@/domain/savings/circles';
import { runSavingsSweep } from '@/domain/savings/notices';
import { createSavings, stepSavings } from '@/domain/savings/service';
import { turnDate } from '@/domain/savings/schedule';
import { createFakeSupabase, type FakeSupabaseOptions } from '../../../../test-utils/fakeSupabase';

const T = DATABASE_TABLES;
const PEOPLE = ['ana', 'ben', 'cleo'];
const RUNNING = { started_at: '2026-12-20T00:00:00Z', first_on: '2026-12-24' };
const at = (day: string) => new Date(`${day}T10:00:00Z`);

function world(circle: object = {}, payments: object[] = [], options: FakeSupabaseOptions = {}) {
  const started = 'started_at' in circle;
  return createFakeSupabase(
    {
      [T.SAVINGS_CIRCLES]: [
        {
          id: 'c1',
          group_id: 'g1',
          created_by: 'ana',
          amount: '100',
          currency: 'CHF',
          every: 'month',
          ...circle,
        },
      ],
      [T.SAVINGS_SEATS]: PEOPLE.map((user_id, i) => ({
        circle_id: 'c1',
        user_id,
        turn: started ? i + 1 : null,
        joined_at: `2026-12-0${i + 1}`,
      })),
      [T.SAVINGS_PAYMENTS]: payments.map(p => ({ circle_id: 'c1', turn: 1, ...p })),
      [T.SAVINGS_TOLD]: [],
      [T.GROUPS]: [{ id: 'g1', slug: 'friends' }],
      [T.GROUP_MEMBERS]: [...PEOPLE, 'dan'].map(user_id => ({
        id: user_id,
        group_id: 'g1',
        user_id,
      })),
      [T.PROFILES]: PEOPLE.map(id => ({ id, name: id, username: id })),
    },
    options
  );
}
type World = ReturnType<typeof world>;
const step = (db: World, userId: string, s: SavingsStep, day = '2026-12-26') =>
  stepSavings(db.client, { id: 'c1', userId, step: s }, at(day));
const told = () => dispatch.mock.calls.map(([n]) => n.userId).sort();
const stateNow = async (db: World) => (await circlesOfGroup(db.client, 'g1', 'ana'))[0].state;

beforeEach(() => vi.clearAllMocks());

it('keeps the day of the month where it exists', () => {
  const circle = {
    every: 'month' as const,
    first_on: '2027-01-31',
    started_at: 'x',
    stopped_at: null,
  };
  expect([1, 2, 3].map(t => turnDate(circle, t))).toEqual([
    '2027-01-31',
    '2027-02-28',
    '2027-03-31',
  ]);
});

describe('who may do what', () => {
  it('nobody outside the group sees it is there', async () => {
    expect(await step(world(), 'eve', { do: 'join' })).toMatchObject({ status: 404 });
  });

  it('whoever makes one is in it', async () => {
    const db = world({ stopped_at: '2026-12-01' }, [], { rpc: { savings_join: { data: null } } });
    await createSavings(db.client, {
      groupId: 'g1',
      userId: 'ben',
      amount: 50,
      currency: 'CHF',
      every: 'week',
    });
    expect(db.rpcs[0]).toMatchObject({ fn: 'savings_join', args: { p_user_id: 'ben' } });
  });

  it('only whoever made it starts or stops it', async () => {
    const db = world();
    expect(await step(db, 'ben', { do: 'start', first_on: '2027-01-01' })).toMatchObject({
      status: 404,
    });
    expect(await step(db, 'ben', { do: 'stop' })).toMatchObject({ status: 404 });
    expect(db.rpcs).toHaveLength(0);
  });

  it.each(['2026-12-25', '2027-06-01', '2027-13-45'])('does not start on %s', async first_on => {
    expect(await step(world(), 'ana', { do: 'start', first_on })).toMatchObject({ status: 400 });
  });

  it('says in words what the database refused', async () => {
    const db = world({}, [], {
      rpc: { savings_start: { error: { message: 'savings: too few' } } },
    });
    expect(await step(db, 'ana', { do: 'start', first_on: '2027-01-01' })).toMatchObject({
      status: 409,
      message: 'It takes at least 3 people.',
    });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('nobody steps out once the turns are drawn', async () => {
    const db = world(RUNNING);
    expect(await step(db, 'ben', { do: 'leave' })).toMatchObject({ status: 409 });
    expect(db.deletes).toHaveLength(0);
  });

  it('only the one whose turn it is confirms a payment', async () => {
    const db = world(RUNNING);
    const received = { do: 'received', turn: 1, user_id: 'cleo' } as const;
    expect(await step(db, 'ben', received)).toMatchObject({ status: 404 });
    expect(await step(db, 'ana', { ...received, user_id: 'ana' })).toMatchObject({ status: 404 });
    expect((await step(db, 'ana', received)).ok).toBe(true);
  });

  it('nobody pays on their own turn, and saying it again takes nothing back', async () => {
    const db = world(RUNNING, [{ user_id: 'ben', received_at: '2026-12-25' }]);
    expect(await step(db, 'ana', { do: 'paid', turn: 1 })).toMatchObject({ status: 404 });
    expect((await step(db, 'ben', { do: 'paid', turn: 1 })).ok).toBe(true);
    expect(db.tables[T.SAVINGS_PAYMENTS][0].received_at).toBe('2026-12-25');
  });
});

it('is finished only when everybody has been paid', async () => {
  const pay = (turn: number, user_id: string) => ({ turn, user_id, received_at: 'yes' });
  const every = [pay(1, 'ben'), pay(1, 'cleo'), pay(2, 'ana'), pay(2, 'cleo'), pay(3, 'ana')];
  expect(await stateNow(world(RUNNING, every))).toBe('running');
  expect(await stateNow(world(RUNNING, [...every, pay(3, 'ben')]))).toBe('done');
});

describe('the timer', () => {
  it('asks on the day, once', async () => {
    const db = world(RUNNING);
    // The table's primary key, which the double does not have.
    expect(await runSavingsSweep(db.client, at('2026-12-23'))).toEqual({ told: 0 });
    expect(await runSavingsSweep(db.client, at('2026-12-24'))).toEqual({ told: 1 });
    expect(told()).toEqual(PEOPLE);
  });

  it('sends nothing another run has already claimed', async () => {
    const db = world(RUNNING, [], { insertError: { [T.SAVINGS_TOLD]: { code: '23505' } } });
    expect(await runSavingsSweep(db.client, at('2026-12-24'))).toEqual({ told: 0 });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('reminds only those who are late', async () => {
    const db = world(RUNNING, [{ user_id: 'ben', received_at: null }]);
    await runSavingsSweep(db.client, at('2026-12-28'));
    expect(told()).toEqual(['cleo']);
  });

  it('leaves a stopped one alone', async () => {
    const db = world({ ...RUNNING, stopped_at: '2026-12-23' });
    expect(await runSavingsSweep(db.client, at('2026-12-28'))).toEqual({ told: 0 });
  });
});
