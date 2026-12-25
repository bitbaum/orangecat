/**
 * Answering a request outside Bitcoin: "I paid it with Twint" and "it arrived".
 *
 * OrangeCat cannot see a Twint payment land. The payer's word opens the
 * question and the asker's word closes it, as with a Lightning address that
 * cannot prove payment (paymentStatusFlow). Neither side can do the other's
 * half: every write below names whose row it may touch.
 */

import { getAdminClient } from '@/lib/supabase/admin';
import { fromTable } from '@/lib/supabase/untyped';
import { DATABASE_TABLES } from '@/config/database-tables';
import { ROUTES } from '@/config/routes';
import { PAYMENT_METHODS, isPaymentMethodId, type PaymentMethodId } from '@/config/payment-methods';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { formatBtcForUser } from '@/services/currency/format-for-user.server';
import { formatCurrency } from '@/services/currency/formatting';
import {
  listPublicPaymentMethods,
  listSharedPaymentMethods,
  type PublicPaymentMethod,
} from '@/domain/payments/paymentMethodsService';
import { logger } from '@/utils/logger';

type AnswerResult = { ok: true } | { ok: false; reason: 'not_pending'; message: string };

const NOT_OPEN: AnswerResult = {
  ok: false,
  reason: 'not_pending',
  message: 'That request is no longer open.',
};

interface AnsweredRow {
  id: string;
  requester_id: string;
  payer_id: string;
  amount_btc: number | string;
  ask_amount: number | string | null;
  ask_currency: string | null;
  note: string | null;
  claimed_method: string | null;
}
const ANSWERED =
  'id, requester_id, payer_id, amount_btc, ask_amount, ask_currency, note, claimed_method';

/** Tell one side what the other said. Never fails the answer itself. */
async function tell(
  row: AnsweredRow,
  to: 'requester' | 'payer',
  words: (who: string, amount: string) => { title: string; message: string }
): Promise<void> {
  try {
    const admin = getAdminClient();
    const [userId, otherId] =
      to === 'requester' ? [row.requester_id, row.payer_id] : [row.payer_id, row.requester_id];
    const { data } = await fromTable(admin, DATABASE_TABLES.PROFILES)
      .select('username, name')
      .eq('id', otherId)
      .maybeSingle();
    const other = data as { username?: string; name?: string } | null;
    const amount =
      row.ask_amount && row.ask_currency
        ? formatCurrency(Number(row.ask_amount), row.ask_currency)
        : await formatBtcForUser(admin, userId, Number(row.amount_btc));
    await NotificationDispatcher.dispatch({
      userId,
      type: 'payment',
      ...words(other?.name || other?.username || 'Someone', amount),
      actionUrl: ROUTES.REQUESTS,
      // No amount_btc here: that key means "money landed" to the Receive screen.
      data: { kind: 'payment_request_answer', requestId: row.id },
    });
  } catch (error) {
    logger.warn('request answer notification failed', { error: String(error) }, 'PaymentRequest');
  }
}

/** The person asked says they paid, in an app we cannot see into. */
export async function claimRequestPaid(
  payerId: string,
  requestId: string,
  method: PaymentMethodId
): Promise<AnswerResult> {
  const { data, error } = await fromTable(getAdminClient(), DATABASE_TABLES.PAYMENT_REQUESTS)
    .update({
      claimed_at: new Date().toISOString(),
      claimed_method: method,
      updated_at: new Date().toISOString(),
    })
    .eq('id', requestId)
    .eq('payer_id', payerId)
    .eq('status', 'pending')
    // The first claim is the one that notifies; a second tap changes nothing.
    .is('claimed_at', null)
    .select(ANSWERED)
    .maybeSingle();
  if (error || !data) {
    return NOT_OPEN;
  }
  await tell(data as unknown as AnsweredRow, 'requester', (who, amount) => ({
    title: `${who} says they paid you ${amount}`,
    message: `Paid with ${PAYMENT_METHODS[method].name}. Check that it arrived, then say so on the request.`,
  }));
  return { ok: true };
}

/** The asker answers a claim: it arrived, or it has not. */
export async function answerRequestClaim(
  requesterId: string,
  requestId: string,
  arrived: boolean
): Promise<AnswerResult> {
  const now = new Date().toISOString();
  const { data, error } = await fromTable(getAdminClient(), DATABASE_TABLES.PAYMENT_REQUESTS)
    .update(
      arrived
        ? { status: 'paid', paid_at: now, updated_at: now }
        : { claimed_at: null, claimed_method: null, updated_at: now }
    )
    .eq('id', requestId)
    .eq('requester_id', requesterId)
    .eq('status', 'pending')
    .not('claimed_at', 'is', null)
    .select(ANSWERED)
    .maybeSingle();
  if (error || !data) {
    return NOT_OPEN;
  }
  await tell(data as unknown as AnsweredRow, 'payer', (who, amount) =>
    arrived
      ? { title: `${who} got your ${amount}`, message: 'The request is marked paid.' }
      : {
          title: `${who} has not seen your ${amount} yet`,
          message: 'Check the payment in the app you used. The request is open again.',
        }
  );
  return { ok: true };
}

/** What the pay page needs to know when it was opened from a request. */
export interface PayerRequest {
  id: string;
  /** The way the viewer already said they paid with, while the asker checks. */
  claimedWith: string | null;
}

/**
 * The open request a link names, when the viewer is the person it was sent to,
 * and the ways they can answer it. Anyone else holding the link gets the public
 * list: an on-request number is shared with the person asked, not with a URL.
 */
export async function waysToAnswer(
  recipientId: string,
  requestId: string | undefined,
  viewerId: string | null
): Promise<{ request: PayerRequest | null; methods: PublicPaymentMethod[] }> {
  if (requestId && viewerId) {
    const { data } = await fromTable(getAdminClient(), DATABASE_TABLES.PAYMENT_REQUESTS)
      .select('id, claimed_at, claimed_method, shares_details')
      .eq('id', requestId)
      .eq('requester_id', recipientId)
      .eq('payer_id', viewerId)
      .eq('status', 'pending')
      .maybeSingle();
    const row = data as {
      id: string;
      claimed_at: string | null;
      claimed_method: string | null;
      shares_details: boolean;
    } | null;
    if (row) {
      return {
        request: {
          id: row.id,
          claimedWith:
            row.claimed_at && row.claimed_method && isPaymentMethodId(row.claimed_method)
              ? PAYMENT_METHODS[row.claimed_method].name
              : null,
        },
        methods: row.shares_details
          ? await listSharedPaymentMethods(recipientId)
          : await listPublicPaymentMethods(recipientId),
      };
    }
  }
  return { request: null, methods: await listPublicPaymentMethods(recipientId) };
}
