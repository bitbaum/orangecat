/** Fund together: who may do and see what, and that nobody is told twice. */

const dispatch = vi.fn();
const pay = vi.fn();

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: async (n: unknown) => dispatch(n) },
}));
vi.mock('@/domain/payments/listingPay', () => ({ resolveListingPay: async () => pay() }));
vi.mock('@/domain/projects/manage-access', () => ({
  canManageProject: async (i: { viewerId: string; ownerUserId: string }) =>
    i.viewerId === i.ownerUserId,
}));
vi.mock('@/services/currency/rates.server', () => ({
  convertBtcToOrNull: async (btc: number) => btc * 50_000,
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));

import { DATABASE_TABLES } from '@/config/database-tables';
import { getTableName } from '@/config/entity-registry';
import { runTogetherSweep, tellOutcome } from '@/domain/together/notices';
import { togetherView } from '@/domain/together/rounds';
import {
  joinTogether,
  leaveTogether,
  startTogether,
  stopTogether,
} from '@/domain/together/service';
import { createFakeSupabase, type FakeSupabaseOptions } from '../../../../test-utils/fakeSupabase';

const now = new Date('2026-12-26T12:00:00Z');
const OWNER = 'mira';
const REACHED = '2026-12-20T00:00:00Z';

const promise = (user_id: string, amount: number, over = {}) => ({
  id: `p-${user_id}`,
  round_id: 'r1',
  user_id,
  amount,
  withdrawn_at: null,
  removed_at: null,
  created_at: '2026-12-10T00:00:00Z',
  ...over,
});
const paidIntent = (buyer_id: string, over = {}) => ({
  buyer_id,
  entity_type: 'project',
  entity_id: 'pr1',
  amount_btc: 0.001,
  stated_amount: 50,
  stated_currency: 'CHF',
  status: 'paid',
  created_at: '2026-12-21T00:00:00Z',
  ...over,
});

function world(
  over: { round?: object | null; project?: object; promises?: object[]; intents?: object[] } = {},
  options: FakeSupabaseOptions = {}
) {
  const round = {
    id: 'r1',
    project_id: 'pr1',
    target_amount: '100',
    currency: 'CHF',
    closes_at: '2027-01-20T00:00:00Z',
    reached_at: null,
    cancelled_at: null,
    told_at: null,
    reminded_at: null,
    created_at: '2026-12-01T00:00:00Z',
    ...over.round,
  };
  return createFakeSupabase(
    {
      [getTableName('project')]: [
        {
          id: 'pr1',
          title: 'Swing',
          user_id: OWNER,
          actor_id: null,
          status: 'active',
          currency: 'CHF',
          ...over.project,
        },
      ],
      [DATABASE_TABLES.TOGETHER_ROUNDS]: over.round === null ? [] : [round],
      [DATABASE_TABLES.TOGETHER_PROMISES]: (over.promises ?? []) as never,
      [DATABASE_TABLES.PAYMENT_INTENTS]: (over.intents ?? []) as never,
      [DATABASE_TABLES.PROFILES]: [
        { id: 'ben', name: 'Ben', username: 'ben' },
        { id: 'eva', name: null, username: 'eva' },
      ],
    },
    options
  );
}

const told = () =>
  dispatch.mock.calls.map(([n]) => n as { userId: string; title: string; message: string });

beforeEach(() => {
  vi.clearAllMocks();
  pay.mockReturnValue({ sellerReceive: null, otherMethods: [{ id: 'twint' }] });
});

describe('starting', () => {
  const start = (w: ReturnType<typeof world>, over = {}) =>
    startTogether(
      w.client,
      { projectId: 'pr1', userId: OWNER, target: 100, closesAt: '2027-01-20T23:59:59Z', ...over },
      now
    );
  const ok = { rpc: { together_start: { data: 'r2' } } };

  it('takes the project’s own currency', async () => {
    const w = world({ round: null }, ok);
    expect(await start(w)).toEqual({ ok: true, data: { id: 'r2' } });
    expect(w.rpcs[0].args).toMatchObject({ p_target: 100, p_currency: 'CHF' });
  });

  it('is the owner’s alone, on a public project somebody can pay', async () => {
    expect(await start(world({ round: null }, ok), { userId: 'ben' })).toMatchObject({
      status: 404,
    });
    const draft = world({ round: null, project: { status: 'draft' } }, ok);
    expect(await start(draft)).toMatchObject({ status: 409 });
    pay.mockReturnValue({ sellerReceive: null, otherMethods: [] });
    expect(await start(world({ round: null }, ok))).toMatchObject({ status: 409 });
  });

  it('refuses a day in the past and one far away', async () => {
    for (const closesAt of ['2026-12-26T12:30:00Z', '2028-01-01T00:00:00Z']) {
      expect(await start(world({ round: null }, ok), { closesAt })).toMatchObject({ status: 400 });
    }
  });
});

describe('joining', () => {
  const join = (w: ReturnType<typeof world>, userId = 'ben') =>
    joinTogether(w.client, { projectId: 'pr1', userId, amount: 50 });

  it('tells nobody while the amount is not reached', async () => {
    const w = world(
      { promises: [promise('ben', 50)] },
      { rpc: { together_join: { data: false } } }
    );
    expect(await join(w)).toEqual({ ok: true, data: { reached: false } });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('asks everybody to pay their own sum when it is, and tells the owner', async () => {
    const w = world(
      { round: { reached_at: REACHED }, promises: [promise('ben', 50), promise('eva', 60)] },
      { rpc: { together_join: { data: true } } }
    );
    await join(w);
    expect(told().map(n => n.userId)).toEqual(['ben', 'eva', OWNER]);
    expect(told()[0].message).toContain('CHF 50');
    expect(told()[1].message).toContain('CHF 60');
    expect(told()[2].message).toContain('CHF 110');
  });

  it('is not for the owner, who would only be filling it up', async () => {
    const w = world({}, { rpc: { together_join: { data: false } } });
    expect(await join(w, OWNER)).toMatchObject({ status: 403 });
    expect(w.rpcs).toHaveLength(0);
  });

  it('says why the database refused, and hides nothing it does not know', async () => {
    const refused = (message: string) =>
      world({}, { rpc: { together_join: { error: { message } } } });
    expect(await join(refused('together: more than half'))).toMatchObject({ status: 400 });
    expect(await join(refused('together: closed'))).toMatchObject({ status: 409 });
    await expect(join(refused('disk full'))).rejects.toMatchObject({ message: 'disk full' });
  });
});

describe('taking somebody out', () => {
  it('is the owner’s, and only for this project’s round', async () => {
    const options = { rpc: { together_leave: { data: true } } };
    const w = world({ promises: [promise('ben', 50)] }, options);
    const leave = (userId: string, promiseId: string) =>
      leaveTogether(w.client, { projectId: 'pr1', userId, promiseId });
    expect(await leave('eva', 'p-ben')).toMatchObject({ status: 404 });
    expect(await leave(OWNER, 'p-other')).toMatchObject({ status: 404 });
    expect(w.rpcs).toHaveLength(0);
    expect(await leave(OWNER, 'p-ben')).toMatchObject({ ok: true });
    expect(w.rpcs[0].args).toMatchObject({ p_user_id: 'ben', p_by_owner: true });
  });
});

describe('calling it off', () => {
  it('tells everybody who is in that they owe nothing', async () => {
    const w = world({
      promises: [promise('ben', 50), promise('eva', 10, { withdrawn_at: REACHED })],
    });
    expect(await stopTogether(w.client, { projectId: 'pr1', userId: 'ben' }, now)).toMatchObject({
      status: 404,
    });
    expect(await stopTogether(w.client, { projectId: 'pr1', userId: OWNER }, now)).toMatchObject({
      ok: true,
    });
    expect(told().map(n => n.userId)).toEqual(['ben']);
    expect(told()[0].message).toContain('owe nothing');
  });

  it('comes too late once the amount is reached', async () => {
    const w = world({ round: { reached_at: REACHED } });
    expect(await stopTogether(w.client, { projectId: 'pr1', userId: OWNER }, now)).toMatchObject({
      status: 409,
    });
  });
});

describe('telling people', () => {
  it('happens once, however often it is asked for', async () => {
    const w = world({ round: { reached_at: REACHED }, promises: [promise('ben', 50)] });
    await tellOutcome(w.client, 'r1', now);
    await tellOutcome(w.client, 'r1', now);
    expect(told()).toHaveLength(2);
  });

  it('the timer finds a day that passed, and leaves an open round alone', async () => {
    const promises = [promise('ben', 50)];
    expect(await runTogetherSweep(world({ promises }).client, now)).toEqual({
      told: 0,
      reminded: 0,
    });
    const missed = world({ round: { closes_at: '2026-12-26T00:00:00Z' }, promises });
    expect(await runTogetherSweep(missed.client, now)).toEqual({ told: 1, reminded: 0 });
    expect(told()[0]).toMatchObject({ userId: 'ben' });
    expect(told()[0].message).toContain('Nobody pays');
  });

  it('reminds once, and only those who have not paid', async () => {
    const w = world({
      round: { reached_at: REACHED, told_at: REACHED },
      promises: [
        promise('ben', 50),
        promise('eva', 50),
        promise('jon', 10, { withdrawn_at: now.toISOString() }),
      ],
      intents: [paidIntent('ben')],
    });
    expect(await runTogetherSweep(w.client, now)).toEqual({ told: 0, reminded: 1 });
    expect(await runTogetherSweep(w.client, now)).toEqual({ told: 0, reminded: 0 });
    expect(told().map(n => n.userId)).toEqual(['eva']);
  });
});

describe('what each person sees', () => {
  const reached = () =>
    world({
      round: { reached_at: REACHED },
      promises: [
        promise('ben', 50),
        promise('eva', 60),
        promise('jon', 10, { removed_at: REACHED }),
      ],
      intents: [
        paidIntent('ben'),
        // Before it was reached, and to another project: neither keeps this promise.
        paidIntent('eva', { created_at: '2026-12-01T00:00:00Z', stated_amount: 60 }),
        paidIntent('eva', { entity_id: 'pr2', stated_amount: 60 }),
      ],
    });
  const view = (w: ReturnType<typeof world>, viewerId: string | null, isOwner = false) =>
    togetherView(w.client, { projectId: 'pr1', viewerId, isOwner }, now);

  it('a stranger gets the total and a count, no names', async () => {
    expect(await view(reached(), null)).toMatchObject({
      state: 'reached',
      promised: 110,
      people: 2,
      mine: null,
      promises: null,
    });
  });

  it('a person sees their own promise and nobody else’s', async () => {
    expect(await view(reached(), 'ben')).toMatchObject({
      mine: { amount: 50, state: 'paid' },
      promises: null,
    });
    expect((await view(reached(), 'eva'))?.mine?.state).toBe('unpaid');
  });

  it('the owner sees who promised what and who has paid', async () => {
    expect((await view(reached(), OWNER, true))?.promises).toMatchObject([
      { name: 'Ben', amount: 50, state: 'paid' },
      { name: 'eva', amount: 60, state: 'unpaid' },
    ]);
  });

  it('a payment in another currency counts at what it was worth', async () => {
    const w = world({
      round: { reached_at: REACHED },
      promises: [promise('ben', 50)],
      intents: [
        paidIntent('ben', { stated_currency: null, stated_amount: null, amount_btc: 0.001 }),
      ],
    });
    expect((await view(w, 'ben'))?.mine?.state).toBe('paid');
  });

  it('a round long over leaves the page', async () => {
    expect(await view(world({ round: { closes_at: '2026-10-01T00:00:00Z' } }), null)).toBeNull();
  });
});
