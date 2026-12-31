/**
 * A send happens once per request id. The Send screen repeats the id when it
 * repeats a request, and the id is claimed before the wallet is asked, so a
 * repeat hears the first answer, or "not confirmed", and never pays again.
 * The claims run against the real idempotency service over a table in memory.
 */

import { isSendRequestId, sendOnce } from '@/domain/payments/sendOnce';
import { createAdminClient } from '@/lib/supabase/admin';
import { DATABASE_TABLES } from '@/config/database-tables';
import { createFakeSupabase, type Row } from '../../../../test-utils/fakeSupabase';
import type { Mock } from 'vitest';

vi.mock('@/utils/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn(), getAdminClient: vi.fn() }));

const CLAIMS = DATABASE_TABLES.IDEMPOTENCY_RESULTS;
const ID = '0b7f1c0e-6f0a-4f6e-9d55-1f1d5f0f8a11';
const OTHER_ID = '7a0e9b52-3c4d-4b1a-8a77-2c2e6a1b9c22';
const BODY = { recipient: 'lena', amount_btc: 0.0002 };
const PAID = { ok: true, paymentHash: 'h1', amountBtc: 0.0002, destination: 'lena' };
const UNCONFIRMED = { ok: false, reason: 'payment_unconfirmed', message: 'could not confirm' };
const REFUSED = { ok: false, reason: 'payment_failed', message: 'Not enough balance' };

let db: ReturnType<typeof createFakeSupabase>;
let insertError: Record<string, unknown>;
const send = vi.fn();

beforeEach(() => {
  send.mockReset();
  insertError = {};
  // The table's own rules: one row per (person, id, path), a day to live.
  db = createFakeSupabase(
    { [CLAIMS]: [] },
    {
      unique: {
        [CLAIMS]: (a: Row, b: Row) =>
          a.user_id === b.user_id && a.key === b.key && a.path === b.path,
      },
      defaults: {
        [CLAIMS]: () => ({ expires_at: new Date(Date.now() + 86_400_000).toISOString() }),
      },
      insertError,
    }
  );
  (createAdminClient as Mock).mockImplementation(() => db.client);
});

describe('sendOnce', () => {
  it('sends, and claims the id before the wallet is asked', async () => {
    let claimedFirst = false;
    send.mockImplementation(async () => {
      claimedFirst = db.tables[CLAIMS].some(row => row.key === ID && row.status === 'pending');
      return PAID;
    });

    await expect(sendOnce('u1', ID, BODY, send)).resolves.toEqual(PAID);

    expect(claimedFirst).toBe(true);
    expect(db.tables[CLAIMS]).toEqual([
      expect.objectContaining({ user_id: 'u1', key: ID, status: 'complete', response_body: PAID }),
    ]);
  });

  it.each([
    ['paid', PAID],
    ['not confirmed', UNCONFIRMED],
    ['refused', REFUSED],
  ])('a repeat of a request that was %s gets that answer and pays nothing', async (_l, answer) => {
    send.mockResolvedValue(answer);
    await sendOnce('u1', ID, BODY, send);

    await expect(sendOnce('u1', ID, BODY, send)).resolves.toEqual(answer);
    // The same details in another key order are the same request.
    await expect(
      sendOnce('u1', ID, { amount_btc: 0.0002, recipient: 'lena' }, send)
    ).resolves.toEqual(answer);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('two requests at once pay once: the second hears "not confirmed"', async () => {
    let second: unknown;
    send.mockImplementationOnce(async () => {
      second = await sendOnce('u1', ID, BODY, send);
      return PAID;
    });

    await expect(sendOnce('u1', ID, BODY, send)).resolves.toEqual(PAID);

    expect(second).toMatchObject({ ok: false, reason: 'payment_unconfirmed' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('a request that died on the way is not paid again by its repeat', async () => {
    send.mockRejectedValueOnce(new Error('the server went away'));
    await expect(sendOnce('u1', ID, BODY, send)).rejects.toThrow('the server went away');

    await expect(sendOnce('u1', ID, BODY, send)).resolves.toMatchObject({
      ok: false,
      reason: 'payment_unconfirmed',
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('the same id with other details pays nothing', async () => {
    send.mockResolvedValue(PAID);
    await sendOnce('u1', ID, BODY, send);

    await expect(
      sendOnce('u1', ID, { recipient: 'lena', amount_btc: 0.02 }, send)
    ).resolves.toMatchObject({ ok: false, reason: 'request_repeated' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('sends nothing when the claim cannot be written', async () => {
    insertError[CLAIMS] = { message: 'connection lost' };
    await expect(sendOnce('u1', ID, BODY, send)).resolves.toMatchObject({
      ok: false,
      reason: 'not_started',
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('sends nothing when the id is held by a claim that cannot be read', async () => {
    db.tables[CLAIMS].push({
      user_id: 'u1',
      key: ID,
      path: '/api/send',
      status: 'pending',
      expires_at: new Date(Date.now() - 1000).toISOString(),
    });
    await expect(sendOnce('u1', ID, BODY, send)).resolves.toMatchObject({
      ok: false,
      reason: 'not_started',
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('a new id is a new payment, and another person’s id is their own', async () => {
    send.mockResolvedValue(PAID);
    await sendOnce('u1', ID, BODY, send);
    await sendOnce('u1', OTHER_ID, BODY, send);
    await sendOnce('u2', ID, BODY, send);
    expect(send).toHaveBeenCalledTimes(3);
  });
});

describe('a request id', () => {
  it.each([ID, 'a'.repeat(16), 'A1_b2-C3d4e5f6g7h8'])('accepts %s', id => {
    expect(isSendRequestId(id)).toBe(true);
  });
  it.each([null, undefined, '', 'short', 'has spaces in it 1234', 'x'.repeat(129), 42])(
    'refuses %s',
    id => {
      expect(isSendRequestId(id)).toBe(false);
    }
  );
});
