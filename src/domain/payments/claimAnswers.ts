/**
 * What the person paid answers to "I've paid", and how the payer hears it.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { getEntityMetadata, type EntityType } from '@/config/entity-registry';
import { ROUTES } from '@/config/routes';
import { getAdminClient } from '@/lib/supabase/admin';
import { NotificationDispatcher } from '@/services/notifications/dispatcher';
import { logger } from '@/utils/logger';
import { paidAmountLabel, paidWith } from './amountLabel';
import { payerLabel } from './payerLabel';
import type { PaymentIntent, PaymentStatusResult } from './types';

/**
 * "Not yet": the recipient looked and it is not there. Only for a payment made
 * in another app, where the payer can look too and report it again; the claim
 * is closed, and the order behind it stays unpaid.
 */
export async function sellerDenyPayment(
  paymentIntentId: string,
  sellerId: string
): Promise<PaymentStatusResult> {
  const admin = getAdminClient() as unknown as SupabaseClient;
  const { data } = await admin
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .update({ status: STATUS.PAYMENT_INTENTS.FAILED })
    .eq('id', paymentIntentId)
    .eq('seller_id', sellerId)
    .eq('payment_method', 'direct')
    .eq('status', STATUS.PAYMENT_INTENTS.BUYER_CONFIRMED)
    .select('*')
    .maybeSingle();
  if (!data) {
    throw new Error('Payment is not awaiting recipient confirmation');
  }
  await tellPayer(data as PaymentIntent, false);
  return { status: STATUS.PAYMENT_INTENTS.FAILED, paid_at: null };
}

/** The payer hears the answer, when they have an account to hear it on. Never fails the answer. */
export async function tellPayer(pi: PaymentIntent, arrived: boolean): Promise<void> {
  if (!pi.buyer_id) {
    return;
  }
  try {
    const admin = getAdminClient() as unknown as SupabaseClient;
    const [who, amount] = await Promise.all([
      payerLabel(admin, pi.seller_id),
      paidAmountLabel(pi.buyer_id, pi),
    ]);
    const listing =
      pi.entity_type && pi.entity_id
        ? `${getEntityMetadata(pi.entity_type as EntityType).publicBasePath}/${pi.entity_id}`
        : null;
    await NotificationDispatcher.dispatch({
      userId: pi.buyer_id,
      type: 'payment',
      title: arrived
        ? `${who ?? 'They'} got your ${amount}`
        : `Your ${amount} has not been seen yet`,
      message: arrived
        ? 'Your payment is confirmed.'
        : `${who ?? 'The person you paid'} looked and did not find it. Check the payment in ${paidWith(pi) ?? 'your wallet'}. If it went through, report it again.`,
      actionUrl:
        arrived && pi.intent_kind === 'purchase' && pi.entity_type !== 'event'
          ? ROUTES.DASHBOARD.ORDERS
          : (listing ?? ROUTES.REQUESTS),
      data: { paymentIntentId: pi.id, kind: 'claim_answer' },
    });
  } catch (error) {
    logger.warn('payer notification failed', { error: String(error) }, 'Payments');
  }
}
