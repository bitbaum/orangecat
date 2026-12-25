/**
 * Accepting a loan offer used to write "completed" the same second, with nothing
 * sent. It now asks the lender for the money; what a paid request does to the
 * loan is the database's job (loan_follows_its_payment_request).
 */
const createPaymentRequest = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn() }));
vi.mock('@/domain/payments/paymentRequestService', () => ({
  createPaymentRequest: (...a: unknown[]) => createPaymentRequest(...a),
}));

import type { Mock } from 'vitest';
import { DATABASE_TABLES } from '@/config/database-tables';
import { getTableName } from '@/config/entity-registry';
import { acceptLoanOffer, startLoanRepayment } from '@/domain/loans/money';
import { refuseOpenDebt } from '@/lib/loans/open-debt';
import { getAdminClient } from '@/lib/supabase/admin';
import { createFakeSupabase } from '../../../../test-utils/fakeSupabase';

const loan = {
  id: 'l1',
  user_id: 'anna',
  lender_id: 'ben',
  title: 'Bike',
  currency: 'CHF',
  remaining_balance: 300,
  status: 'active',
};

function world(open: { claimed_at: string | null } | null = null) {
  const db = createFakeSupabase({
    [getTableName('loan')]: [loan],
    [DATABASE_TABLES.LOAN_OFFERS]: [
      {
        id: 'o1',
        loan_id: 'l1',
        offerer_id: 'ben',
        offer_type: 'refinance',
        offer_amount: 300,
        status: 'pending',
        loans: { user_id: 'anna' },
      },
    ],
    [DATABASE_TABLES.PROFILES]: [
      { id: 'ben', username: 'ben' },
      { id: 'anna', username: 'anna' },
    ],
    [DATABASE_TABLES.LOAN_PAYMENTS]: open
      ? [{ id: 'old', loan_id: 'l1', payer_id: 'anna', status: 'pending' }]
      : [],
    [DATABASE_TABLES.PAYMENT_REQUESTS]: open
      ? [{ id: 'r0', loan_payment_id: 'old', status: 'pending', ...open }]
      : [],
  });
  (getAdminClient as Mock).mockReturnValue(db.client);
  return db;
}

beforeEach(() => {
  vi.clearAllMocks();
  createPaymentRequest.mockResolvedValue({ ok: true, request: { id: 'r1', amount_btc: 0.003 } });
});

describe('accepting an offer', () => {
  it('asks the lender for the money and records nothing as paid', async () => {
    const db = world();
    expect((await acceptLoanOffer('anna', 'o1', db.client)).ok).toBe(true);
    expect(db.tables[DATABASE_TABLES.LOAN_PAYMENTS]).toMatchObject([
      { payer_id: 'ben', recipient_id: 'anna', amount: 300, status: 'pending' },
    ]);
    expect(createPaymentRequest.mock.calls[0].slice(1)).toMatchObject([
      'anna',
      { payerUsername: 'ben', ask: { amount: 300, currency: 'CHF' }, sharesDetails: true },
    ]);
  });

  it('leaves the offer open when the borrower has no way to be paid', async () => {
    const db = world();
    createPaymentRequest.mockResolvedValue({ ok: false, message: 'Add a way to be paid first' });
    expect(await acceptLoanOffer('anna', 'o1', db.client)).toMatchObject({
      ok: false,
      message: 'Add a way to be paid first',
    });
    expect(db.tables[DATABASE_TABLES.LOAN_OFFERS][0].status).toBe('pending');
    expect(db.tables[DATABASE_TABLES.LOAN_PAYMENTS]).toHaveLength(0);
  });

  it('is the borrower’s to do', async () => {
    const db = world();
    expect((await acceptLoanOffer('ben', 'o1', db.client)).ok).toBe(false);
    expect(createPaymentRequest).not.toHaveBeenCalled();
  });
});

describe('paying back', () => {
  it('opens the lender’s pay page and does not notify the borrower about their own payment', async () => {
    const db = world();
    const result = await startLoanRepayment('anna', 'l1', 100, db.client);
    expect(result).toMatchObject({ ok: true, payPath: expect.stringMatching(/^\/pay\/ben\?.*r1/) });
    expect(createPaymentRequest.mock.calls[0][2].loan.notifyPayer).toBe(false);
  });

  it.each([
    ['more than is owed', 'anna', 301],
    ['somebody else’s loan', 'ben', 100],
  ])('refuses %s', async (_, who, amount) => {
    const db = world();
    expect((await startLoanRepayment(who, 'l1', amount, db.client)).ok).toBe(false);
    expect(createPaymentRequest).not.toHaveBeenCalled();
  });

  it('replaces one that was started, but not one the lender is checking', async () => {
    const started = world({ claimed_at: null });
    expect((await startLoanRepayment('anna', 'l1', 100, started.client)).ok).toBe(true);
    expect(started.tables[DATABASE_TABLES.PAYMENT_REQUESTS][0].status).toBe('cancelled');

    const claimed = world({ claimed_at: '2026-12-26' });
    expect((await startLoanRepayment('anna', 'l1', 100, claimed.client)).ok).toBe(false);
    expect(claimed.tables[DATABASE_TABLES.PAYMENT_REQUESTS][0].status).toBe('pending');
  });
});

describe('a debt that is still open', () => {
  it('cannot be edited or deleted; a paid one, or a listing, can', () => {
    expect(() => refuseOpenDebt(loan)).toThrow(/not paid back/);
    expect(() => refuseOpenDebt({ ...loan, remaining_balance: 0 })).not.toThrow();
    expect(() => refuseOpenDebt({ ...loan, lender_id: null })).not.toThrow();
  });
});
