/**
 * What a ticket's refund needs to know and do: which refunds it already has,
 * what was paid for the ticket as it stands, and cancelling it.
 */

import { DATABASE_TABLES } from '@/config/database-tables';
import { STATUS } from '@/config/database-constants';
import { looseClient } from '@/lib/supabase/untyped';
import type { AnySupabaseClient } from '@/lib/supabase/types';
import { HOLDING_STATUSES, PayoutError, type EventPayout } from './payoutEffects';

interface Clients {
  /** The organizer's own client (RLS as them). */
  supabase: AnySupabaseClient;
  admin: AnySupabaseClient;
}

export interface TicketRow {
  id: string;
  user_id: string | null;
  payment_status: string;
  transaction_id: string | null;
}
export type PaidIntent = { id: string; amount_btc: number };

/** Refunds of this ticket that hold a key, newest first: open ones and sent ones. */
export async function refundsOf(admin: AnySupabaseClient, attendeeId: string) {
  const { data, error } = await looseClient(admin)
    .from(DATABASE_TABLES.EVENT_PAYOUTS)
    .select('*')
    .eq('kind', 'refund')
    .eq('attendee_id', attendeeId)
    .in('status', HOLDING_STATUSES)
    .order('created_at', { ascending: false });
  if (error) {
    // Without knowing what was already given back, nothing is sent.
    throw new PayoutError('Could not read the earlier refunds; nothing was sent', 'invalid');
  }
  return (data ?? []) as Array<EventPayout & { effect_key: string | null }>;
}

/**
 * What the buyer paid for the ticket they hold now: their settled ticket
 * payments for this event (for a guest, the one payment that issued the
 * ticket), leaving out everything from before the last refund. Money that
 * already went back is not sent back again when the ticket is bought anew.
 */
export async function ticketPayments(
  ctx: Clients,
  eventId: string,
  ticket: TicketRow,
  refundedUpTo: string | null
): Promise<PaidIntent[]> {
  const settled = ctx.admin
    .from(DATABASE_TABLES.PAYMENT_INTENTS)
    .select('id, amount_btc, paid_at, created_at')
    .eq('entity_type', 'event')
    .eq('entity_id', eventId)
    .eq('status', STATUS.PAYMENT_INTENTS.PAID);
  const { data: intents } = ticket.user_id
    ? await settled.eq('buyer_id', ticket.user_id)
    : ticket.transaction_id
      ? await settled.eq('id', ticket.transaction_id).is('buyer_id', null)
      : { data: [] };
  const rows = (intents ?? []) as Array<
    PaidIntent & { paid_at: string | null; created_at: string | null }
  >;
  if (!refundedUpTo) {
    return rows;
  }
  const cutoff = new Date(refundedUpTo).getTime();
  return rows.filter(p => new Date(p.paid_at ?? p.created_at ?? 0).getTime() > cutoff);
}

/** Cancel the ticket, free its seat and mark its orders refunded. */
export async function cancelRefundedTicket(
  ctx: Clients,
  eventId: string,
  attendeeId: string,
  paid: PaidIntent[]
) {
  const { error } = await ctx.supabase.rpc('refund_ticket', {
    p_event_id: eventId,
    p_attendee_id: attendeeId,
  });
  if (error) {
    throw new PayoutError(error.message, 'invalid');
  }
  if (paid.length > 0) {
    await ctx.admin
      .from(DATABASE_TABLES.ORDERS)
      .update({ status: STATUS.ORDERS.REFUNDED })
      .in(
        'payment_intent_id',
        paid.map(p => p.id)
      );
  }
}
