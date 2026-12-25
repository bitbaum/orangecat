/**
 * A request answered in an app OrangeCat cannot see into. What must hold:
 * the payer can only claim, the asker alone can say it arrived, and an
 * on-request number reaches the person asked and nobody else with the link.
 */

import {
  answerRequestClaim,
  claimRequestPaid,
  waysToAnswer,
} from '@/domain/payments/requestAnswers';
import { getAdminClient } from '@/lib/supabase/admin';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import type { Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('@/services/currency/format-for-user.server', () => ({
  formatBtcForUser: async () => 'CHF 5.00',
}));

type Row = Record<string, unknown>;
const ASKER = 'asker';
const PAYER = 'payer';
let tables: Record<string, Row[]>;

/** Enough of the query builder to honour the filters, which are the point here. */
function client() {
  return {
    from(table: string) {
      const tests: ((r: Row) => boolean)[] = [];
      let patch: Row | null = null;
      const hits = () => {
        const rows = tables[table].filter(r => tests.every(t => t(r)));
        if (patch) {
          rows.forEach(r => Object.assign(r, patch));
        }
        return rows;
      };
      const b: Record<string, unknown> = {
        select: () => b,
        order: () => b,
        update: (p: Row) => ((patch = p), b),
        eq: (k: string, v: unknown) => (tests.push(r => r[k] === v), b),
        is: (k: string, v: unknown) => (tests.push(r => r[k] === v), b),
        not: (k: string, _op: string, v: unknown) => (tests.push(r => r[k] !== v), b),
        maybeSingle: async () => ({ data: hits()[0] ?? null, error: null }),
        then: (done: (v: unknown) => unknown) => done({ data: hits(), error: null }),
      };
      return b;
    },
  };
}

const request = () => tables.payment_requests[0];
const dispatch = NotificationDispatcher.dispatch as Mock;

beforeEach(() => {
  vi.clearAllMocks();
  (getAdminClient as Mock).mockReturnValue(client());
  tables = {
    payment_requests: [
      {
        id: 'r1',
        requester_id: ASKER,
        payer_id: PAYER,
        amount_btc: 0.0001,
        ask_amount: 5,
        ask_currency: 'CHF',
        note: null,
        status: 'pending',
        claimed_at: null,
        claimed_method: null,
        shares_details: true,
      },
    ],
    payment_methods: [
      {
        id: 'm1',
        profile_id: ASKER,
        is_active: true,
        method: 'twint',
        handle: '+41790000000',
        label: null,
        visibility: 'on_request',
      },
    ],
    profiles: [
      { id: ASKER, username: 'anna', name: 'Anna' },
      { id: PAYER, username: 'ben', name: 'Ben' },
    ],
  };
});

describe('"I’ve paid" on a request', () => {
  it('tells the asker and leaves the request open', async () => {
    expect(await claimRequestPaid(PAYER, 'r1', 'twint')).toEqual({ ok: true });
    expect(request()).toMatchObject({ status: 'pending', claimed_method: 'twint' });
    expect(dispatch).toHaveBeenCalledTimes(1);
    const note = dispatch.mock.calls[0][0];
    expect(note).toMatchObject({ userId: ASKER, actionUrl: '/requests' });
    expect(note.title).toContain('Ben says they paid you');
    // That key makes the Receive screen show a receipt.
    expect(note.data).not.toHaveProperty('amount_btc');
  });

  it('a second tap does not notify again', async () => {
    await claimRequestPaid(PAYER, 'r1', 'twint');
    expect((await claimRequestPaid(PAYER, 'r1', 'twint')).ok).toBe(false);
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('is only for the person asked', async () => {
    expect((await claimRequestPaid(ASKER, 'r1', 'twint')).ok).toBe(false);
    expect((await claimRequestPaid('stranger', 'r1', 'twint')).ok).toBe(false);
    expect(request().claimed_at).toBeNull();
  });
});

describe('the asker’s answer', () => {
  it('"It arrived" marks the request paid', async () => {
    await claimRequestPaid(PAYER, 'r1', 'twint');
    expect(await answerRequestClaim(ASKER, 'r1', true)).toEqual({ ok: true });
    expect(request().status).toBe('paid');
    expect(dispatch.mock.calls[1][0].userId).toBe(PAYER);
  });

  it('"Not yet" opens it again, so the payer can claim once more', async () => {
    await claimRequestPaid(PAYER, 'r1', 'twint');
    await answerRequestClaim(ASKER, 'r1', false);
    expect(request()).toMatchObject({ status: 'pending', claimed_at: null, claimed_method: null });
    expect((await claimRequestPaid(PAYER, 'r1', 'twint')).ok).toBe(true);
  });

  it('the payer cannot confirm their own claim, and nothing unclaimed can be confirmed', async () => {
    expect((await answerRequestClaim(ASKER, 'r1', true)).ok).toBe(false);
    await claimRequestPaid(PAYER, 'r1', 'twint');
    expect((await answerRequestClaim(PAYER, 'r1', true)).ok).toBe(false);
    expect(request().status).toBe('pending');
  });
});

describe('who sees an on-request number', () => {
  const handleFor = async (viewer: string | null, requestId?: string) =>
    (await waysToAnswer(ASKER, requestId, viewer)).methods[0].handle;

  it('the person the request was sent to', async () => {
    expect(await handleFor(PAYER, 'r1')).toBe('+41790000000');
  });

  it('nobody else holding the link', async () => {
    expect(await handleFor(null, 'r1')).toBeNull();
    expect(await handleFor('stranger', 'r1')).toBeNull();
    expect(await handleFor(PAYER)).toBeNull();
  });

  it('not on a request whose asker was never told, nor once it is closed', async () => {
    request().shares_details = false;
    expect(await handleFor(PAYER, 'r1')).toBeNull();
    Object.assign(request(), { shares_details: true, status: 'cancelled' });
    expect(await handleFor(PAYER, 'r1')).toBeNull();
  });
});
