/**
 * The money of a loan: lending it out and paying it back.
 *
 * Both are a payment request, so both can be paid any way the receiver takes,
 * and neither counts before the receiver has it. What a paid, declined or
 * withdrawn request does to the loan happens in the database, in the same
 * transaction (loan_follows_its_payment_request).
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { getTableName } from '@/config/entity-registry';
import { SITE_URL } from '@/config/brand';
import { buildPayUrl } from '@/config/pay';
import { createPaymentRequest } from '@/domain/payments/paymentRequestService';
import { respondToLoanOffer } from '@/domain/loans/offers';
import { getAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { logger } from '@/utils/logger';

type Failure = {
  ok: false;
  reason: 'not_found' | 'forbidden' | 'invalid_state' | 'error';
  message: string;
};
const fail = (reason: Failure['reason'], message: string): Failure => ({
  ok: false,
  reason,
  message,
});

interface LoanMoney {
  loanId: string;
  offerId: string | null;
  type: 'refinance' | 'payoff' | 'lump_sum';
  payerId: string;
  recipientId: string;
  amount: number;
  currency: string;
  note: string;
  /** The payer starts a repayment themselves; telling them about it is noise. */
  notifyPayer: boolean;
}

/** Write the payment down as not yet made, and ask for it. All or nothing. */
async function askFor(
  supabase: AnySupabaseClient,
  money: LoanMoney
): Promise<{ ok: true; requestId: string; amountBtc: number } | Failure> {
  const admin = getAdminClient();
  const { data: payer } = await fromTable(admin, DATABASE_TABLES.PROFILES)
    .select('username')
    .eq('id', money.payerId)
    .maybeSingle();
  const username = (payer as { username: string | null } | null)?.username;
  if (!username) {
    return fail('invalid_state', 'The other person has no username yet, so they cannot be asked.');
  }

  const { data: row, error } = await fromTable(admin, DATABASE_TABLES.LOAN_PAYMENTS)
    .insert({
      loan_id: money.loanId,
      offer_id: money.offerId,
      amount: money.amount,
      currency: money.currency,
      payment_type: money.type,
      payer_id: money.payerId,
      recipient_id: money.recipientId,
      status: STATUS.LOAN_PAYMENTS.PENDING,
      processed_at: null,
    })
    .select('id')
    .single();
  if (error || !row) {
    logger.error('Failed to write the loan payment', error, 'Loans');
    return fail('error', 'Could not ask for the money. Try again.');
  }
  const loanPaymentId = (row as { id: string }).id;

  const asked = await createPaymentRequest(supabase, money.recipientId, {
    payerUsername: username,
    ...(money.currency === 'BTC'
      ? { amountBtc: money.amount }
      : { ask: { amount: money.amount, currency: money.currency } }),
    note: money.note,
    sharesDetails: true,
    loan: { paymentId: loanPaymentId, notifyPayer: money.notifyPayer },
  });
  if (!asked.ok) {
    await fromTable(admin, DATABASE_TABLES.LOAN_PAYMENTS).delete().eq('id', loanPaymentId);
    return fail('invalid_state', asked.message);
  }
  return { ok: true, requestId: asked.request.id, amountBtc: Number(asked.request.amount_btc) };
}

/** The borrower takes an offer: the lender is asked for the money. */
export async function acceptLoanOffer(
  userId: string,
  offerId: string,
  supabase: AnySupabaseClient
): Promise<Awaited<ReturnType<typeof respondToLoanOffer>>> {
  const accepted = await respondToLoanOffer(userId, offerId, true, supabase);
  if (!accepted.ok) {
    return accepted;
  }
  const offer = accepted.offer as unknown as {
    loan_id: string;
    offerer_id: string;
    offer_type: 'refinance' | 'payoff';
    offer_amount: number | string;
  };
  const { data } = await supabase
    .from(getTableName('loan'))
    .select('title, currency')
    .eq('id', offer.loan_id)
    .maybeSingle();
  const loan = data as { title: string; currency: string | null } | null;

  const asked = loan
    ? await askFor(supabase, {
        loanId: offer.loan_id,
        offerId,
        type: offer.offer_type,
        payerId: offer.offerer_id,
        recipientId: userId,
        amount: Number(offer.offer_amount),
        currency: loan.currency ?? 'CHF',
        note: `Loan, ${loan.title}`,
        notifyPayer: true,
      })
    : fail('not_found', 'Loan not found');
  if (!asked.ok) {
    // Nobody was asked, so the offer is not taken: it can be accepted again.
    await fromTable(getAdminClient(), DATABASE_TABLES.LOAN_OFFERS)
      .update({ status: STATUS.LOAN_OFFERS.PENDING, accepted_at: null })
      .eq('id', offerId)
      .eq('status', STATUS.LOAN_OFFERS.ACCEPTED);
    return asked;
  }
  return accepted;
}

/** The borrower pays back some or all of it: where to pay, any way the lender takes. */
export async function startLoanRepayment(
  userId: string,
  loanId: string,
  amount: number,
  supabase: AnySupabaseClient
): Promise<{ ok: true; payPath: string } | Failure> {
  const { data } = await supabase
    .from(getTableName('loan'))
    .select('id, user_id, lender_id, title, currency, remaining_balance, status')
    .eq('id', loanId)
    .maybeSingle();
  const loan = data as {
    user_id: string;
    lender_id: string | null;
    title: string;
    currency: string | null;
    remaining_balance: number | string;
    status: string;
  } | null;
  if (!loan) {
    return fail('not_found', 'Loan not found');
  }
  if (loan.user_id !== userId) {
    return fail('forbidden', 'Only the person who owes this loan can pay it back.');
  }
  if (!loan.lender_id || loan.status !== STATUS.LOANS.ACTIVE) {
    return fail('invalid_state', 'This loan cannot be paid back here.');
  }
  if (amount > Number(loan.remaining_balance)) {
    return fail('invalid_state', 'That is more than you still owe.');
  }

  const admin = getAdminClient();
  const { data: open } = await fromTable(admin, DATABASE_TABLES.LOAN_PAYMENTS)
    .select('id')
    .eq('loan_id', loanId)
    .eq('payer_id', userId)
    .eq('status', STATUS.LOAN_PAYMENTS.PENDING);
  const openIds = ((open ?? []) as Array<{ id: string }>).map(p => p.id);
  if (openIds.length > 0) {
    // Started and never paid: replaced by this one. Said to be paid: the lender
    // is still checking, and a second one would ask for the same money twice.
    await fromTable(admin, DATABASE_TABLES.PAYMENT_REQUESTS)
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .in('loan_payment_id', openIds)
      .eq('status', 'pending')
      .is('claimed_at', null);
    const { data: checking } = await fromTable(admin, DATABASE_TABLES.PAYMENT_REQUESTS)
      .select('id')
      .in('loan_payment_id', openIds)
      .eq('status', 'pending');
    if (((checking ?? []) as unknown[]).length > 0) {
      return fail('invalid_state', 'Your last payment is still being checked by the lender.');
    }
  }

  const asked = await askFor(supabase, {
    loanId,
    offerId: null,
    type: 'lump_sum',
    payerId: userId,
    recipientId: loan.lender_id,
    amount,
    currency: loan.currency ?? 'CHF',
    note: 'Loan repayment',
    notifyPayer: false,
  });
  if (!asked.ok) {
    return asked;
  }
  const { data: lender } = await fromTable(admin, DATABASE_TABLES.PROFILES)
    .select('username')
    .eq('id', loan.lender_id)
    .maybeSingle();
  const url = new URL(
    buildPayUrl(SITE_URL, (lender as { username: string }).username, {
      amountBtc: asked.amountBtc,
      note: 'Loan repayment',
      requestId: asked.requestId,
    })
  );
  return { ok: true, payPath: `${url.pathname}${url.search}` };
}
