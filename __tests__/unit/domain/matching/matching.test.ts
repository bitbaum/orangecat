/** Matching money: people count for more than sums, and nobody can be several people. */

const dispatch = vi.fn();
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: async (n: unknown) => dispatch(n) },
}));
vi.mock('@/services/currency/rates.server', () => ({
  convertBtcToOrNull: async (btc: number) => btc * 50_000,
}));
vi.mock('@/domain/projects/manage-access', () => ({
  canManageProject: async (i: { viewerId: string; ownerUserId: string }) =>
    i.viewerId === i.ownerUserId,
}));

import { DATABASE_TABLES as T } from '@/config/database-tables';
import { getTableName } from '@/config/entity-registry';
import { potById, potView } from '@/domain/matching/pots';
import { projectIdsIn, promiseMatching, runMatchingSweep } from '@/domain/matching/service';
import { divide, weightOf } from '@/domain/matching/shares';
import { createFakeSupabase } from '../../../../test-utils/fakeSupabase';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const during = new Date('2026-12-20T00:00:00Z');
const after = new Date('2027-01-10T00:00:00Z');

const gave = (buyer_id: string, entity_id: string, chf: number, over = {}) => ({
  buyer_id,
  entity_id,
  entity_type: 'project',
  amount_btc: 0,
  stated_amount: chf,
  stated_currency: 'CHF',
  status: 'paid',
  created_at: '2026-12-15T00:00:00Z',
  ...over,
});

function world(intents: object[], pot = {}) {
  return createFakeSupabase(
    {
      [T.MATCHING_POTS]: [
        {
          id: 'm1',
          sponsor_id: 'spo',
          amount: '100',
          currency: 'CHF',
          closes_at: '2027-01-01T00:00:00Z',
          created_at: '2026-12-10T00:00:00Z',
          ...pot,
        },
      ],
      [T.MATCHING_PROJECTS]: [P1, P2].map(project_id => ({ pot_id: 'm1', project_id })),
      [getTableName('project')]: [
        { id: P1, title: 'Garden', user_id: 'own1', actor_id: null, status: 'active' },
        { id: P2, title: 'Library', user_id: 'own2', actor_id: null, status: 'active' },
      ],
      [T.PAYMENT_INTENTS]: intents,
      [T.PROFILES]: [
        ...['spo', 'own1', 'own2', 'a', 'b', 'c', 'd'].map(id => ({
          id,
          name: id,
          username: id,
          created_at: '2026-01-01T00:00:00Z',
        })),
        { id: 'new', name: 'new', username: 'new', created_at: '2026-12-14T00:00:00Z' },
      ],
    },
    { rpc: { matching_start: { data: 'm2' } } }
  );
}
const parts = async (db: ReturnType<typeof world>, now = during) => {
  const pot = await potById(db.client, 'm1');
  const view = await potView(db.client, pot!, null, now);
  return Object.fromEntries(view.projects.map(p => [p.title, [p.people, p.share]]));
};

beforeEach(() => vi.clearAllMocks());

describe('dividing', () => {
  it('one person alone weighs nothing, whatever they give', () => {
    expect(weightOf([1_000_000])).toBe(0);
    expect(weightOf([0.1 + 0.2])).toBe(0);
    expect(divide(100, 'CHF', [[500], []])).toEqual([0, 0]);
  });

  it('ten who give 10 beat two who give 50', () => {
    const [many, few] = divide(1000, 'CHF', [Array(10).fill(10), [50, 50]]);
    expect(many).toBe(900);
    expect(few).toBe(100);
  });

  it('never adds up to more than was promised', () => {
    const three = divide(100, 'CHF', [
      [1, 1],
      [1, 1],
      [1, 1],
    ]);
    expect(three).toEqual([33.33, 33.33, 33.33]);
    expect(
      divide(0.00000005, 'BTC', [
        [1, 1],
        [1, 1],
      ])
    ).toEqual([0.00000002, 0.00000002]);
  });
});

describe('who counts', () => {
  it('two payments by one person are one person', async () => {
    const db = world([gave('a', P1, 10), gave('a', P1, 10), gave('a', P2, 5), gave('b', P2, 5)]);
    expect(await parts(db)).toEqual({ Garden: [1, 0], Library: [2, 100] });
  });

  it.each([
    ['the sponsor', gave('spo', P1, 10)],
    ['the project’s owner', gave('own1', P1, 10)],
    ['an account made after it began', gave('new', P1, 10)],
    ['a payment nobody confirmed', gave('b', P1, 10, { status: 'buyer_confirmed' })],
    ['a payment before it began', gave('b', P1, 10, { created_at: '2026-12-01T00:00:00Z' })],
    ['a payment after the last day', gave('b', P1, 10, { created_at: '2027-01-02T00:00:00Z' })],
  ])('not %s', async (_who, intent) => {
    expect((await parts(world([gave('a', P1, 10), intent]))).Garden).toEqual([1, 0]);
  });
});

describe('promising', () => {
  const ask = (projects: string[], sponsor = 'spo') =>
    promiseMatching(
      world([]).client,
      sponsor,
      { amount: 100, currency: 'CHF', closes_at: '2027-02-01T00:00:00Z', projects },
      during
    );

  it('reads links, and takes each project once', () => {
    const link = `https://example.org/projects/${P1.toUpperCase()}?x=1`;
    expect(projectIdsIn([link, P1, 'nothing', P2])).toEqual([P1, P2]);
  });

  it('needs two projects of other people that can be seen', async () => {
    expect((await ask([P1, P2])).ok).toBe(true);
    expect(await ask([P1, P1])).toMatchObject({ status: 400 });
    expect(await ask([P1, P2], 'own2')).toMatchObject({ status: 400 });
    expect(await ask([P1, '33333333-3333-4333-8333-333333333333'])).toMatchObject({ status: 400 });
  });
});

describe('when it has ended', () => {
  const two = [gave('a', P1, 10), gave('b', P1, 10)];

  it('waits for the last payments to be confirmed', async () => {
    const db = world(two);
    expect(await runMatchingSweep(db.client, new Date('2027-01-02T00:00:00Z'))).toEqual({
      settled: 0,
    });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('fixes the parts and tells the sponsor and the owner, once', async () => {
    const db = world(two);
    expect(await runMatchingSweep(db.client, after)).toEqual({ settled: 1 });
    expect(await runMatchingSweep(db.client, after)).toEqual({ settled: 0 });
    expect(dispatch.mock.calls.map(([n]) => n.userId)).toEqual(['spo', 'own1']);
    // A payment confirmed too late changes nothing any more.
    db.tables[T.PAYMENT_INTENTS].push(gave('a', P2, 90), gave('c', P2, 90));
    expect(await parts(db, after)).toEqual({ Garden: [2, 100], Library: [0, 0] });
  });

  it('asks for nothing when no project had two people', async () => {
    await runMatchingSweep(world([gave('a', P1, 10)]).client, after);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0].message).toContain('you owe nothing');
  });

  it('shows whether the sponsor has paid', async () => {
    const db = world(two);
    await runMatchingSweep(db.client, after);
    db.tables[T.PAYMENT_INTENTS].push(gave('spo', P1, 100, { created_at: '2027-01-11T00:00:00Z' }));
    const view = await potView(db.client, (await potById(db.client, 'm1'))!, 'spo', after);
    expect(view.projects.map(p => p.paid)).toEqual(['yes', 'no']);
  });
});
