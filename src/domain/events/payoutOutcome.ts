/**
 * A payment that could not be confirmed waits for the organizer's word.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { looseClient } from '@/lib/supabase/untyped';
import { notifyPaid, organizerEvent, type PayoutCtx } from './payouts';
import {
  PENDING_IS_STALE_AFTER_MS,
  PayoutError,
  closeClaim,
  type EventPayout,
} from './payoutEffects';
import { cancelRefundedTicket, refundsOf, ticketPayments, type TicketRow } from './refundedTickets';

/**
 * The organizer looked in their wallet and says what happened to a payment
 * that could not be confirmed. "Arrived": it is recorded as sent (a refund
 * also cancels its ticket). "Did not arrive": it is recorded as failed and
 * can be paid again. Nothing is sent from here.
 */
export async function settleUnconfirmedPayout(
  ctx: PayoutCtx,
  params: { payoutId: string; arrived: boolean }
): Promise<EventPayout> {
  const { data } = await looseClient(ctx.admin)
    .from(DATABASE_TABLES.EVENT_PAYOUTS)
    .select('*')
    .eq('id', params.payoutId)
    .maybeSingle();
  const payout = data as (EventPayout & { event_id: string }) | null;
  if (!payout) {
    throw new PayoutError('Payment not found', 'not_found');
  }
  const event = await organizerEvent(ctx, payout.event_id);
  const stale =
    payout.status === 'pending' &&
    Date.now() - new Date(payout.created_at).getTime() >= PENDING_IS_STALE_AFTER_MS;
  if (payout.status !== 'unconfirmed' && !stale) {
    throw new PayoutError(
      payout.status === 'pending'
        ? 'This payment is being sent right now'
        : 'This payment is already settled',
      'already'
    );
  }
  if (!params.arrived) {
    return closeClaim(ctx.admin, payout.id, {
      status: 'failed',
      note: 'The organizer checked their wallet: it did not arrive.',
    });
  }
  if (payout.kind === 'refund' && payout.attendee_id) {
    const { data: ticket } = await ctx.supabase
      .from(DATABASE_TABLES.EVENT_ATTENDEES)
      .select('id, user_id, payment_status, transaction_id')
      .eq('id', payout.attendee_id)
      .maybeSingle();
    if (ticket && ticket.payment_status === 'paid') {
      const sentBefore = (await refundsOf(ctx.admin, payout.attendee_id)).find(
        r => r.status === 'sent'
      );
      const paid = await ticketPayments(
        ctx,
        event.id,
        ticket as TicketRow,
        sentBefore?.created_at ?? null
      );
      await cancelRefundedTicket(ctx, event.id, payout.attendee_id, paid);
    }
  }
  const row = await closeClaim(ctx.admin, payout.id, { status: 'sent' });
  if (payout.recipient_user_id) {
    await notifyPaid(payout.recipient_user_id, event, payout.kind, 'sent');
  }
  return row;
}
