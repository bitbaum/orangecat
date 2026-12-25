/**
 * Payment requests are an ask addressed to a named person, so the guards that
 * matter are about authorship and honesty:
 *  - a request is written through the CALLER's client, so RLS ("you may only
 *    ask on your own behalf") is what enforces authorship — inserting through
 *    the admin client here would silently make impersonation possible;
 *  - the requester must actually be askable-of before we bother someone;
 *  - no invoice is minted at request time, because a BOLT11 dies in an hour and
 *    a request has to outlive it.
 */

import {
  createPaymentRequest,
  closePaymentRequest,
  listPaymentRequests,
} from '@/domain/payments/paymentRequestService';
import { getAdminClient } from '@/lib/supabase/admin';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { PAY_MAX_BTC } from '@/config/pay';
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));
vi.mock('@/services/notifications/dispatcher', () => ({
  NotificationDispatcher: { dispatch: vi.fn().mockResolvedValue(undefined) },
}));

// The requester has somewhere to be paid unless a test says otherwise.
const requesterWalletMock = vi.fn(async (): Promise<unknown> => ({ id: 'w-1' }));
vi.mock('@/domain/payments/walletResolutionService', () => ({
  resolveUserWallet: () => requesterWalletMock(),
}));

const otherWaysMock = vi.fn(async (): Promise<unknown[]> => []);
vi.mock('@/domain/payments/paymentMethodsService', () => ({
  listPublicPaymentMethods: () => otherWaysMock(),
}));

// 1 CHF = 0.00001 BTC; a test can say there is no rate.
const priceMock = vi.fn(async (amount: number): Promise<number | null> => amount * 0.00001);
vi.mock('@/services/currency/rates.server', () => ({
  convertToBtcOrNull: (amount: number) => priceMock(amount),
}));

const adminMock = getAdminClient as Mock;
const dispatchMock = NotificationDispatcher.dispatch as Mock;

const REQUESTER = 'requester-1';
const PAYER = 'payer-1';

/** Admin client that resolves usernames to profiles. */
function mockAdmin(profile: { id: string; username?: string } | null) {
  adminMock.mockReturnValue({
    rpc: async () => ({ data: null, error: null }),
    from: () => {
      const b: Record<string, unknown> = {};
      b.select = () => b;
      b.eq = () => b;
      b.maybeSingle = () => Promise.resolve({ data: profile });
      return b;
    },
  });
}

/** Caller-scoped client; records what was inserted and through which client. */
function makeCallerClient(inserted: Record<string, unknown>[]) {
  return {
    from: () => {
      const b: Record<string, unknown> = {};
      b.insert = (payload: Record<string, unknown>) => {
        inserted.push(payload);
        return b;
      };
      b.select = () => b;
      b.single = () =>
        Promise.resolve({
          data: { id: 'req-1', status: 'pending', amount_btc: 0.0005, ...inserted[0] },
          error: null,
        });
      return b;
    },
  } as unknown as SupabaseClient;
}

beforeEach(() => {
  vi.clearAllMocks();
  priceMock.mockImplementation(async (amount: number) => amount * 0.00001);
  requesterWalletMock.mockImplementation(async () => ({ id: 'w-1' }));
});

describe('createPaymentRequest — a requester with nowhere to be paid', () => {
  it('is refused before anyone is asked or notified', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    requesterWalletMock.mockResolvedValue(null);
    const inserted: Record<string, unknown>[] = [];
    const result = await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
      payerUsername: 'marco',
      amountBtc: 0.0005,
    });
    expect(result).toMatchObject({ ok: false, reason: 'requester_cannot_receive' });
    expect(inserted).toHaveLength(0);
    expect(dispatchMock).not.toHaveBeenCalled();
  });
});

describe('createPaymentRequest — a requester who takes Twint and no Bitcoin', () => {
  it('can ask, and shares the details only when their form said so', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    requesterWalletMock.mockResolvedValue(null);
    for (const sharesDetails of [true, undefined]) {
      otherWaysMock.mockResolvedValueOnce([{ id: 'm1' }]);
      const inserted: Record<string, unknown>[] = [];
      const result = await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
        payerUsername: 'marco',
        amountBtc: 0.0005,
        sharesDetails,
      });
      expect(result.ok).toBe(true);
      expect(inserted[0].shares_details).toBe(sharesDetails === true);
    }
  });
});

describe('createPaymentRequest — asked for in a currency', () => {
  it('keeps the ask in its currency and prices the Bitcoin itself', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    const inserted: Record<string, unknown>[] = [];
    const result = await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
      payerUsername: 'marco',
      // The browser's BTC is ignored: the server's rate is the one that counts.
      amountBtc: 9,
      ask: { amount: 20, currency: 'CHF' },
    });
    expect(result.ok).toBe(true);
    expect(inserted[0]).toMatchObject({
      ask_amount: 20,
      ask_currency: 'CHF',
      amount_btc: 0.0002,
    });
    expect(dispatchMock).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringContaining('CHF 20.00') })
    );
  });

  it('asks in BTC when no currency is named', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    const inserted: Record<string, unknown>[] = [];
    await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
      payerUsername: 'marco',
      amountBtc: 0.0005,
    });
    expect(inserted[0]).toMatchObject({ ask_amount: null, ask_currency: null });
  });

  it('refuses a currency we do not price in, and BTC dressed as a currency', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    for (const currency of ['XYZ', 'BTC']) {
      const inserted: Record<string, unknown>[] = [];
      const result = await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
        payerUsername: 'marco',
        ask: { amount: 20, currency },
      });
      expect(result).toMatchObject({ ok: false, reason: 'invalid_amount' });
      expect(inserted).toHaveLength(0);
    }
  });

  it('does not ask when there is no rate to stand behind', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    priceMock.mockResolvedValue(null);
    const inserted: Record<string, unknown>[] = [];
    const result = await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
      payerUsername: 'marco',
      ask: { amount: 20, currency: 'CHF' },
    });
    expect(result).toMatchObject({ ok: false, reason: 'no_rate' });
    expect(inserted).toHaveLength(0);
    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it('refuses an ask whose Bitcoin is outside what a pay link can carry', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    const result = await createPaymentRequest(makeCallerClient([]), REQUESTER, {
      payerUsername: 'marco',
      ask: { amount: 100_000_000, currency: 'CHF' },
    });
    expect(result).toMatchObject({ ok: false, reason: 'invalid_amount' });
  });
});

describe('createPaymentRequest', () => {
  it('writes through the caller client so RLS enforces authorship', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    const inserted: Record<string, unknown>[] = [];
    const result = await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
      payerUsername: 'marco',
      amountBtc: 0.0005,
      note: 'Dinner',
    });

    expect(result.ok).toBe(true);
    expect(inserted[0]).toMatchObject({
      requester_id: REQUESTER,
      payer_id: PAYER,
      amount_btc: 0.0005,
      note: 'Dinner',
    });
  });

  it('never mints an invoice at request time — the ask must outlive a BOLT11', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    const inserted: Record<string, unknown>[] = [];
    await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
      payerUsername: 'marco',
      amountBtc: 0.0005,
    });
    expect(Object.keys(inserted[0])).not.toContain('bolt11');
    expect(Object.keys(inserted[0])).not.toContain('paid_intent_id');
  });

  it('notifies the payer with a one-tap pay link', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    await createPaymentRequest(makeCallerClient([]), REQUESTER, {
      payerUsername: 'marco',
      amountBtc: 0.0005,
    });
    expect(dispatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: PAYER,
        type: 'payment',
        data: expect.objectContaining({ kind: 'payment_request' }),
      })
    );
  });

  it('tolerates an @ prefix on the username', async () => {
    mockAdmin({ id: PAYER, username: 'marco' });
    const inserted: Record<string, unknown>[] = [];
    const result = await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
      payerUsername: '@marco',
      amountBtc: 0.0005,
    });
    expect(result.ok).toBe(true);
    expect(inserted[0]).toMatchObject({ payer_id: PAYER });
  });

  it('refuses an unknown payer without notifying anyone', async () => {
    mockAdmin(null);
    const result = await createPaymentRequest(makeCallerClient([]), REQUESTER, {
      payerUsername: 'ghost',
      amountBtc: 0.0005,
    });
    expect(result).toMatchObject({ ok: false, reason: 'payer_not_found' });
    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it('refuses a request addressed to yourself', async () => {
    mockAdmin({ id: REQUESTER, username: 'lena' });
    const result = await createPaymentRequest(makeCallerClient([]), REQUESTER, {
      payerUsername: 'lena',
      amountBtc: 0.0005,
    });
    expect(result).toMatchObject({ ok: false, reason: 'self_request' });
    expect(dispatchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['zero', 0],
    ['negative', -1],
    ['over the cap', PAY_MAX_BTC + 1],
  ])('refuses a %s amount before touching the database', async (_label, amountBtc) => {
    mockAdmin({ id: PAYER, username: 'marco' });
    const inserted: Record<string, unknown>[] = [];
    const result = await createPaymentRequest(makeCallerClient(inserted), REQUESTER, {
      payerUsername: 'marco',
      amountBtc,
    });
    expect(result).toMatchObject({ ok: false, reason: 'invalid_amount' });
    expect(inserted).toHaveLength(0);
  });
});

describe('closePaymentRequest', () => {
  function makeUpdateClient(result: { id: string } | null) {
    const applied: Array<[string, unknown]> = [];
    const client = {
      from: () => {
        const b: Record<string, unknown> = {};
        b.update = (payload: Record<string, unknown>) => {
          applied.push(['update', payload]);
          return b;
        };
        b.eq = (col: string, val: unknown) => {
          applied.push([col, val]);
          return b;
        };
        b.select = () => b;
        b.maybeSingle = () => Promise.resolve({ data: result, error: null });
        return b;
      },
    } as unknown as SupabaseClient;
    return { client, applied };
  }

  it('only closes a request that is still pending', async () => {
    const { client, applied } = makeUpdateClient({ id: 'req-1' });
    const result = await closePaymentRequest(client, 'user-1', 'req-1', 'declined');
    expect(result.ok).toBe(true);
    expect(applied).toContainEqual(['status', 'pending']);
  });

  it('lets only the asker withdraw and only the asked decline', async () => {
    const withdrawn = makeUpdateClient({ id: 'req-1' });
    await closePaymentRequest(withdrawn.client, 'user-1', 'req-1', 'cancelled');
    expect(withdrawn.applied).toContainEqual(['requester_id', 'user-1']);
    expect(withdrawn.applied).not.toContainEqual(['payer_id', 'user-1']);

    const declined = makeUpdateClient({ id: 'req-1' });
    await closePaymentRequest(declined.client, 'user-1', 'req-1', 'declined');
    expect(declined.applied).toContainEqual(['payer_id', 'user-1']);
    expect(declined.applied).not.toContainEqual(['requester_id', 'user-1']);
  });

  it('reports an already-closed request without distinguishing why', async () => {
    const { client } = makeUpdateClient(null);
    const result = await closePaymentRequest(client, 'user-1', 'req-1', 'cancelled');
    expect(result).toMatchObject({ ok: false, reason: 'not_pending' });
  });

  it('never writes a paid status — settlement is not a party claim', async () => {
    const { client, applied } = makeUpdateClient({ id: 'req-1' });
    await closePaymentRequest(client, 'user-1', 'req-1', 'declined');
    const update = applied.find(([k]) => k === 'update')?.[1] as Record<string, unknown>;
    expect(update.status).toBe('declined');
    expect(update).not.toHaveProperty('paid_intent_id');
  });
});

describe('listPaymentRequests', () => {
  const LENA = { username: 'lena', name: 'Lena Brunner' };
  const MARCO = { username: 'marco', name: 'Marco Testi' };

  function listClient(rows: unknown[]) {
    return {
      from: () => {
        const b: Record<string, unknown> = {};
        b.select = () => b;
        b.order = () => b;
        b.limit = () => Promise.resolve({ data: rows });
        return b;
      },
    } as unknown as SupabaseClient;
  }

  it('splits rows by which side of the ask the caller is on', async () => {
    const rows = [
      { id: 'a', requester_id: REQUESTER, payer_id: PAYER },
      { id: 'b', requester_id: PAYER, payer_id: REQUESTER },
    ];

    const { incoming, outgoing } = await listPaymentRequests(listClient(rows), REQUESTER);
    expect(outgoing.map(r => r.id)).toEqual(['a']);
    expect(incoming.map(r => r.id)).toEqual(['b']);
  });

  it('names the OTHER person on each row, never the caller', async () => {
    const rows = [
      // The caller asked Marco.
      { id: 'a', requester_id: REQUESTER, payer_id: PAYER, requester: LENA, payer: MARCO },
      // Marco asked the caller.
      { id: 'b', requester_id: PAYER, payer_id: REQUESTER, requester: MARCO, payer: LENA },
    ];

    const { incoming, outgoing } = await listPaymentRequests(listClient(rows), REQUESTER);
    expect(outgoing[0].counterparty_name).toBe('Marco Testi');
    expect(outgoing[0].counterparty_username).toBe('marco');
    expect(incoming[0].counterparty_name).toBe('Marco Testi');
  });

  it('reads an embed that arrives as a one-element array', async () => {
    const rows = [
      { id: 'a', requester_id: REQUESTER, payer_id: PAYER, requester: [LENA], payer: [MARCO] },
    ];

    const { outgoing } = await listPaymentRequests(listClient(rows), REQUESTER);
    expect(outgoing[0].counterparty_username).toBe('marco');
  });

  it('falls back to the username when someone has no display name', async () => {
    const rows = [
      {
        id: 'a',
        requester_id: REQUESTER,
        payer_id: PAYER,
        requester: LENA,
        payer: { username: 'marco', name: null },
      },
    ];

    const { outgoing } = await listPaymentRequests(listClient(rows), REQUESTER);
    expect(outgoing[0].counterparty_name).toBe('marco');
  });

  it('never leaks the raw profile embeds to the client', async () => {
    const rows = [
      { id: 'a', requester_id: REQUESTER, payer_id: PAYER, requester: LENA, payer: MARCO },
    ];

    const { outgoing } = await listPaymentRequests(listClient(rows), REQUESTER);
    expect(outgoing[0]).not.toHaveProperty('requester');
    expect(outgoing[0]).not.toHaveProperty('payer');
  });
});
